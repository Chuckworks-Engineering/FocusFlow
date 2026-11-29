/**
 * The replicated state behind sync: per-field "last writer wins" registers
 * stamped with hybrid logical clocks (see hlc.ts).
 *
 * - The Database stays the app's working copy; SyncMeta sits beside it and
 *   holds, for every field of every record, the stamp of its last change.
 * - Local edits are captured by diffing the database before and after each
 *   change (`recordLocalChanges`), so ops, undo/redo and imports need no
 *   sync awareness.
 * - Existence is a field too (`_exists`). Deleting sets it to false; an undo
 *   or re-creation sets it to true and re-sends every field, so the record
 *   comes back intact on devices that had dropped it. Deleted records keep
 *   their last values in a graveyard so merges stay order-independent.
 * - Merging (`applyRemoteChanges`) keeps, per field, the change with the
 *   higher stamp, so the result is the same whatever order changes arrive
 *   in, and duplicates are harmless.
 *
 * Consequences (documented in docs/SYNC_DESIGN.md):
 *  - A delete wins over edits made elsewhere before the delete was seen.
 *  - Two devices changing the same field: the later stamp wins. Array fields
 *    (e.g. tagIds) are replaced as a whole.
 */
import type { Database, ID } from '../types';
import { compareHLC, formatHLC, type HLC, hlcDevice, parseHLC, receive, tick } from './hlc';

export const COLLECTIONS = ['tasks', 'projects', 'folders', 'tags', 'perspectives', 'notes', 'devices', 'attachments'] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** `${collection}/${id}`, or SETTINGS_KEY for the settings object. */
export type RecordKey = string;
export const SETTINGS_KEY: RecordKey = 'settings/settings';
export const EXISTS = '_exists';

export interface FieldChange {
  key: RecordKey;
  field: string;
  value: unknown;
  hlc: HLC;
}

export interface SyncMeta {
  version: 1;
  deviceId: string;
  /** Latest stamp issued or seen by this device. */
  clock: HLC;
  /** Stamp of the last change to each field of each record (including `_exists`). */
  clocks: Record<RecordKey, Record<string, HLC>>;
  /**
   * Last known field values of deleted records, and of records in collections
   * this version doesn't know (kept as-is, so snapshots written by this
   * version still carry data that newer versions understand).
   */
  graveyard: Record<RecordKey, Record<string, unknown>>;
}

const keyOf = (collection: Collection, id: ID): RecordKey => `${collection}/${id}`;

/** A collection viewed as plain field maps (records are plain JSON objects). */
const records = (db: Database, c: Collection) => db[c] as unknown as Record<ID, Record<string, unknown>>;

function splitKey(key: RecordKey): [Collection, ID] {
  const i = key.indexOf('/');
  return [key.slice(0, i) as Collection, key.slice(i + 1)];
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** JSON-safe value (undefined becomes null). */
const norm = (v: unknown) => (v === undefined ? null : v);

interface RawChange {
  key: RecordKey;
  field: string;
  value: unknown;
}

/** Field-level differences between two databases. */
export function diffDatabases(prev: Database, next: Database): { changes: RawChange[]; deleted: Map<RecordKey, Record<string, unknown>> } {
  const changes: RawChange[] = [];
  const deleted = new Map<RecordKey, Record<string, unknown>>();
  for (const c of COLLECTIONS) {
    const P = records(prev, c);
    const N = records(next, c);
    if (P === N) continue;
    for (const id of Object.keys(N)) {
      const a = P[id];
      const b = N[id];
      if (a === b) continue;
      const key = keyOf(c, id);
      if (!a) {
        changes.push({ key, field: EXISTS, value: true });
        for (const f of Object.keys(b)) if (f !== 'id') changes.push({ key, field: f, value: norm(b[f]) });
        continue;
      }
      for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (f !== 'id' && !sameValue(a[f], b[f])) changes.push({ key, field: f, value: norm(b[f]) });
      }
    }
    for (const id of Object.keys(P)) {
      if (N[id]) continue;
      const key = keyOf(c, id);
      changes.push({ key, field: EXISTS, value: false });
      const { id: _id, ...fields } = P[id];
      deleted.set(key, fields);
    }
  }
  if (prev.settings !== next.settings) {
    const a = prev.settings as unknown as Record<string, unknown>;
    const b = next.settings as unknown as Record<string, unknown>;
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!sameValue(a[f], b[f])) changes.push({ key: SETTINGS_KEY, field: f, value: norm(b[f]) });
    }
  }
  return { changes, deleted };
}

/** Starting metadata for an existing database: every field stamped at its record's modifiedAt. */
export function initSyncMeta(db: Database, deviceId: string): SyncMeta {
  const clocks: SyncMeta['clocks'] = {};
  let maxWall = 0;
  for (const c of COLLECTIONS) {
    for (const rec of Object.values(db[c]) as unknown as Record<string, unknown>[]) {
      const wall = Date.parse(String(rec.modifiedAt ?? '')) || 0;
      maxWall = Math.max(maxWall, wall);
      const stamp = formatHLC(wall, 0, deviceId);
      const fields: Record<string, HLC> = { [EXISTS]: stamp };
      for (const f of Object.keys(rec)) if (f !== 'id') fields[f] = stamp;
      clocks[keyOf(c, rec.id as ID)] = fields;
    }
  }
  const settingsStamp = formatHLC(0, 0, deviceId);
  clocks[SETTINGS_KEY] = Object.fromEntries(Object.keys(db.settings).map((f) => [f, settingsStamp]));
  return { version: 1, deviceId, clock: formatHLC(maxWall, 0, deviceId), clocks, graveyard: {} };
}

/** Stamps the differences between `prev` and `next` as this device's changes. */
export function recordLocalChanges(meta: SyncMeta, prev: Database, next: Database, nowMs: number): SyncMeta {
  if (prev === next) return meta;
  const { changes, deleted } = diffDatabases(prev, next);
  if (changes.length === 0) return meta;
  const stamp = tick(meta.clock, nowMs, meta.deviceId);
  const clocks = { ...meta.clocks };
  const graveyard = { ...meta.graveyard };
  for (const ch of changes) {
    clocks[ch.key] = { ...clocks[ch.key], [ch.field]: stamp };
    if (ch.field === EXISTS && ch.value === true) delete graveyard[ch.key];
  }
  for (const [key, fields] of deleted) graveyard[key] = { ...fields, [EXISTS]: false };
  return { ...meta, clock: stamp, clocks, graveyard };
}

function readField(db: Database, meta: SyncMeta, key: RecordKey, field: string): unknown {
  if (key === SETTINGS_KEY) return norm((db.settings as unknown as Record<string, unknown>)[field]);
  const [c, id] = splitKey(key);
  const known = (COLLECTIONS as readonly string[]).includes(c);
  const alive = known && db[c] ? records(db, c)[id] : undefined;
  if (field === EXISTS) return known ? !!alive : norm(meta.graveyard[key]?.[EXISTS]);
  return norm(alive ? alive[field] : meta.graveyard[key]?.[field]);
}

/**
 * Changes made on `deviceId` (default: this device) after `since` (exclusive),
 * with their current values. Used to push local changes.
 */
export function changesSince(db: Database, meta: SyncMeta, since: HLC | null, deviceId: string = meta.deviceId): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [key, fields] of Object.entries(meta.clocks)) {
    for (const [field, hlc] of Object.entries(fields)) {
      if (hlcDevice(hlc) !== deviceId) continue;
      if (since && compareHLC(hlc, since) <= 0) continue;
      out.push({ key, field, value: readField(db, meta, key, field), hlc });
    }
  }
  return out.sort((a, b) => compareHLC(a.hlc, b.hlc));
}

/**
 * Every stamped field of every record (from any device), with its current
 * value: the whole replicated state, for snapshots.
 */
export function fullState(db: Database, meta: SyncMeta): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [key, fields] of Object.entries(meta.clocks)) {
    for (const [field, hlc] of Object.entries(fields)) out.push({ key, field, value: readField(db, meta, key, field), hlc });
  }
  return out;
}

/** The newest stamp this device has issued (to remember what has been pushed). */
export function latestOwnStamp(meta: SyncMeta): HLC | null {
  let best: HLC | null = null;
  for (const fields of Object.values(meta.clocks)) {
    for (const hlc of Object.values(fields)) {
      if (hlcDevice(hlc) === meta.deviceId && (!best || hlc > best)) best = hlc;
    }
  }
  return best;
}

// Minimal complete records, so a record whose fields are still arriving never breaks the UI.
const DEFAULTS: Record<Collection, Record<string, unknown>> = {
  tasks: {
    title: '', note: '', tagIds: [], flagged: false, deferDate: null, dueDate: null, estimatedMinutes: null,
    repeat: null, completedAt: null, droppedAt: null, completeWithLastAction: true, projectId: null,
    parentId: null, order: 0, childOrdering: 'parallel', createdAt: '', modifiedAt: '',
  },
  projects: {
    title: '', note: '', tagIds: [], flagged: false, deferDate: null, dueDate: null, estimatedMinutes: null,
    repeat: null, completedAt: null, droppedAt: null, completeWithLastAction: false, folderId: null, order: 0,
    status: 'active', type: 'parallel', reviewIntervalDays: 7, lastReviewedAt: null, nextReviewAt: null,
    createdAt: '', modifiedAt: '',
  },
  folders: { title: '', parentId: null, order: 0, status: 'active', createdAt: '', modifiedAt: '' },
  tags: { title: '', parentId: null, order: 0, status: 'active', createdAt: '', modifiedAt: '' },
  perspectives: {
    title: '', icon: 'telescope', color: '#1F6F80', order: 0, availability: 'available',
    filter: { kind: 'group', match: 'all', rules: [] }, groupBy: 'none', sortBy: 'due', createdAt: '', modifiedAt: '',
  },
  notes: { title: '', body: '', pinned: false, createdAt: '', modifiedAt: '' },
  devices: { name: '', platform: '', createdAt: '', modifiedAt: '' },
  attachments: { ownerKind: 'task', ownerId: '', name: '', mime: 'application/octet-stream', size: 0, createdAt: '', modifiedAt: '' },
};

/**
 * After an upgrade that adds a collection (e.g. notes): records of it that an
 * older version kept aside as "unknown" (in the graveyard, still alive) move
 * into the database, so they show up and sync normally.
 */
export function adoptKnownRecords(db: Database, meta: SyncMeta): { db: Database; meta: SyncMeta } {
  let next: Database | null = null;
  let graveyard: SyncMeta['graveyard'] | null = null;
  for (const [key, fields] of Object.entries(meta.graveyard)) {
    if (fields[EXISTS] !== true) continue;
    const [c, id] = splitKey(key);
    if (!(COLLECTIONS as readonly string[]).includes(c)) continue;
    next ??= { ...db };
    graveyard ??= { ...meta.graveyard };
    const coll = { ...(records(next, c) as Record<ID, unknown>) };
    const { [EXISTS]: _e, id: _id, ...rest } = fields;
    coll[id] = { ...DEFAULTS[c], ...rest, id };
    (next as unknown as Record<string, unknown>)[c] = coll;
    delete graveyard[key];
  }
  return next ? { db: next, meta: { ...meta, graveyard: graveyard! } } : { db, meta };
}

/**
 * Merges remote changes: per field, the higher stamp wins. Order-independent
 * and idempotent. Changes from this device's own id are applied the same way
 * (e.g. after reinstalling and pulling its old changes back).
 */
export function applyRemoteChanges(
  db: Database,
  meta: SyncMeta,
  changes: FieldChange[],
  nowMs: number,
): { db: Database; meta: SyncMeta; applied: number } {
  let clock = meta.clock;
  const clocks = { ...meta.clocks };
  const copied = new Set<RecordKey>();
  const pending = new Map<RecordKey, Record<string, unknown>>();
  for (const ch of changes) {
    clock = receive(clock, ch.hlc, nowMs, meta.deviceId);
    const current = clocks[ch.key]?.[ch.field];
    if (current && compareHLC(current, ch.hlc) >= 0) continue;
    if (!copied.has(ch.key)) {
      clocks[ch.key] = { ...clocks[ch.key] };
      copied.add(ch.key);
    }
    clocks[ch.key][ch.field] = ch.hlc;
    const p = pending.get(ch.key) ?? {};
    p[ch.field] = ch.value;
    pending.set(ch.key, p);
  }
  if (pending.size === 0) return { db, meta: clock === meta.clock ? meta : { ...meta, clock }, applied: 0 };

  const next: Database = { ...db };
  const touched = new Set<Collection>();
  const graveyard = { ...meta.graveyard };
  for (const [key, fields] of pending) {
    if (key === SETTINGS_KEY) {
      const { [EXISTS]: _e, ...rest } = fields;
      next.settings = { ...next.settings, ...rest } as Database['settings'];
      continue;
    }
    const [c, id] = splitKey(key);
    if (!(COLLECTIONS as readonly string[]).includes(c)) {
      // A collection from a newer version: keep its values untouched (see SyncMeta.graveyard).
      graveyard[key] = { ...graveyard[key], ...fields };
      continue;
    }
    if (!touched.has(c)) {
      (next as unknown as Record<string, unknown>)[c] = { ...db[c] };
      touched.add(c);
    }
    const coll = records(next, c);
    const alive = coll[id];
    const merged: Record<string, unknown> = { ...(alive ?? graveyard[key] ?? {}), ...fields };
    const exists = EXISTS in fields ? fields[EXISTS] === true : !!alive;
    delete merged[EXISTS];
    delete merged.id;
    if (exists) {
      coll[id] = { ...DEFAULTS[c], ...merged, id };
      delete graveyard[key];
    } else {
      delete coll[id];
      graveyard[key] = { ...merged, [EXISTS]: false };
    }
  }
  return { db: next, meta: { ...meta, clock, clocks, graveyard }, applied: [...pending.values()].reduce((n, f) => n + Object.keys(f).length, 0) };
}

/** Deleted records older than this keep only their deletion stamp. */
export const TOMBSTONE_TRIM_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Shrinks old tombstones: a record deleted more than `maxAgeMs` ago keeps only
 * its `_exists: false` stamp (enough to stay deleted everywhere), not its last
 * values and per-field stamps. Visible data is unaffected: a later re-creation
 * re-sends every field, and stray edits to a deleted record can't revive it.
 */
export function trimTombstones(meta: SyncMeta, nowMs: number, maxAgeMs: number = TOMBSTONE_TRIM_MS): SyncMeta {
  let clocks: SyncMeta['clocks'] | null = null;
  let graveyard: SyncMeta['graveyard'] | null = null;
  for (const [key, dead] of Object.entries(meta.graveyard)) {
    const stamp = meta.clocks[key]?.[EXISTS];
    // Only deleted records (not records of unknown collections kept for newer versions).
    if (dead[EXISTS] !== false || !stamp || nowMs - parseHLC(stamp).wall < maxAgeMs) continue;
    const fields = meta.clocks[key];
    if (Object.keys(fields).length === 1 && Object.keys(dead).length === 1) continue; // already trimmed
    clocks ??= { ...meta.clocks };
    graveyard ??= { ...meta.graveyard };
    clocks[key] = { [EXISTS]: stamp };
    graveyard[key] = { [EXISTS]: false };
  }
  return clocks ? { ...meta, clocks, graveyard: graveyard! } : meta;
}

/** A device id for a fresh install. */
/** When and on which device a record was last changed (its newest field stamp), or null if unstamped. */
export function lastChange(meta: SyncMeta, collection: Collection, id: ID): { device: string; at: Date } | null {
  const stamps = meta.clocks[keyOf(collection, id)];
  if (!stamps) return null;
  let newest: HLC | null = null;
  for (const h of Object.values(stamps)) if (!newest || compareHLC(h, newest) > 0) newest = h;
  if (!newest) return null;
  const { wall, device } = parseHLC(newest);
  return wall > 0 ? { device, at: new Date(wall) } : null;
}

export function newDeviceId(random: () => number = Math.random): string {
  return Array.from({ length: 12 }, () => Math.floor(random() * 36).toString(36)).join('');
}


/**
 * Stamps any live records (or settings fields) that have no stamps yet, e.g.
 * if the app stopped between saving the data and saving the metadata.
 */
export function coverUnstamped(meta: SyncMeta, db: Database, nowMs: number): SyncMeta {
  const prev: Database = { ...db };
  let missing = false;
  for (const c of COLLECTIONS) {
    const coll = db[c] as Record<ID, unknown>;
    const kept: Record<ID, unknown> = {};
    for (const id of Object.keys(coll)) {
      if (meta.clocks[keyOf(c, id)]?.[EXISTS]) kept[id] = coll[id];
      else missing = true;
    }
    (prev as unknown as Record<string, unknown>)[c] = kept;
  }
  const settingsClocks = meta.clocks[SETTINGS_KEY] ?? {};
  const unstampedSettings = Object.keys(db.settings).filter((f) => !settingsClocks[f]);
  if (unstampedSettings.length) {
    missing = true;
    const s = { ...db.settings } as unknown as Record<string, unknown>;
    for (const f of unstampedSettings) delete s[f];
    prev.settings = s as unknown as Database['settings'];
  }
  return missing ? recordLocalChanges(meta, prev, db, nowMs) : meta;
}
