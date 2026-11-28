import { describe, expect, it } from 'vitest';
import * as ops from '../../ops';
import { createNote, deleteNote, updateNote } from '../../notes';
import { buildIndex } from '../../status';
import { type Database, emptyDatabase } from '../../types';
import { applyRemoteChanges, changesSince, EXISTS, type FieldChange, initSyncMeta, latestOwnStamp, recordLocalChanges, SETTINGS_KEY, type SyncMeta, trimTombstones, fullState } from '../replica';

const T0 = Date.UTC(2026, 10, 27, 10);

/** A simulated device: its database, its sync metadata and its own clock. */
class Device {
  db: Database;
  meta: SyncMeta;
  now: number;
  constructor(id: string, db: Database = emptyDatabase(), now = T0) {
    this.db = db;
    this.meta = initSyncMeta(db, id);
    this.now = now;
  }
  edit(fn: (db: Database, now: Date) => Database) {
    this.now += 1000;
    const next = fn(this.db, new Date(this.now));
    this.meta = recordLocalChanges(this.meta, this.db, next, this.now);
    this.db = next;
  }
  /** Everything this device has changed (a full push). */
  outgoing(): FieldChange[] {
    return changesSince(this.db, this.meta, null);
  }
  receive(changes: FieldChange[]) {
    this.now += 10;
    const r = applyRemoteChanges(this.db, this.meta, changes, this.now);
    this.db = r.db;
    this.meta = r.meta;
  }
}

function syncAll(...devices: Device[]) {
  const all = devices.flatMap((d) => d.outgoing());
  for (const d of devices) d.receive(all);
}

const canon = (db: Database) => JSON.stringify(db, Object.keys(db).sort());
const titles = (db: Database) => Object.values(db.tasks).map((t) => t.title).sort();

describe('capturing local changes', () => {
  it('stamps created records with every field and _exists, edits with only the changed fields', () => {
    const a = new Device('A');
    let id = '';
    a.edit((db, now) => {
      const [next, tid] = ops.createTask(db, { title: 'Hello' }, now);
      id = tid;
      return next;
    });
    const created = a.outgoing().filter((c) => c.key === `tasks/${id}`);
    expect(created.find((c) => c.field === EXISTS)?.value).toBe(true);
    expect(created.find((c) => c.field === 'title')?.value).toBe('Hello');
    const since = latestOwnStamp(a.meta);
    a.edit((db, now) => ops.updateTask(db, id, { flagged: true }, now));
    expect(changesSince(a.db, a.meta, since).map((c) => c.field).sort()).toEqual(['flagged', 'modifiedAt']);
  });

  it('a delete records _exists=false and keeps the values; undoing it re-sends every field', () => {
    const a = new Device('A');
    let id = '';
    a.edit((db, now) => {
      const [next, tid] = ops.createTask(db, { title: 'Keep me' }, now);
      id = tid;
      return next;
    });
    const before = a.db;
    a.edit((db) => ops.deleteTask(db, id));
    expect(a.meta.graveyard[`tasks/${id}`]).toMatchObject({ title: 'Keep me', [EXISTS]: false });
    const since = latestOwnStamp(a.meta);
    a.edit(() => before); // undo
    const resent = changesSince(a.db, a.meta, since).filter((c) => c.key === `tasks/${id}`).map((c) => c.field);
    expect(resent).toContain(EXISTS);
    expect(resent).toContain('title');
    expect(a.meta.graveyard[`tasks/${id}`]).toBeUndefined();
  });

  it('settings changes are captured', () => {
    const a = new Device('A');
    a.edit((db) => ({ ...db, settings: { ...db.settings, dueSoonDays: 5 } }));
    expect(a.outgoing().some((c) => c.key === SETTINGS_KEY && c.field === 'dueSoonDays' && c.value === 5)).toBe(true);
  });
});

describe('merging', () => {
  function pair() {
    const a = new Device('A');
    let id = '';
    a.edit((db, now) => {
      const [next, tid] = ops.createTask(db, { title: 'Shared' }, now);
      id = tid;
      return next;
    });
    const b = new Device('B', emptyDatabase(), T0 + 500);
    b.receive(a.outgoing());
    return { a, b, id };
  }

  it('a record created on one device appears on another', () => {
    const { b, id } = pair();
    expect(b.db.tasks[id].title).toBe('Shared');
  });

  it('concurrent edits to different fields both survive', () => {
    const { a, b, id } = pair();
    a.edit((db, now) => ops.updateTask(db, id, { title: 'Renamed on A' }, now));
    b.edit((db, now) => ops.updateTask(db, id, { flagged: true }, now));
    syncAll(a, b);
    for (const d of [a, b]) {
      expect(d.db.tasks[id].title).toBe('Renamed on A');
      expect(d.db.tasks[id].flagged).toBe(true);
    }
    expect(canon(a.db)).toBe(canon(b.db));
  });

  it('concurrent edits to the same field: the later stamp wins on both', () => {
    const { a, b, id } = pair();
    a.edit((db, now) => ops.updateTask(db, id, { title: 'A' }, now));
    b.now = a.now + 5000;
    b.edit((db, now) => ops.updateTask(db, id, { title: 'B (later)' }, now));
    syncAll(a, b);
    expect(a.db.tasks[id].title).toBe('B (later)');
    expect(b.db.tasks[id].title).toBe('B (later)');
  });

  it('a delete wins over an edit made elsewhere before the delete was seen', () => {
    const { a, b, id } = pair();
    a.edit((db) => ops.deleteTask(db, id));
    b.edit((db, now) => ops.updateTask(db, id, { title: 'Edited meanwhile' }, now));
    syncAll(a, b);
    expect(a.db.tasks[id]).toBeUndefined();
    expect(b.db.tasks[id]).toBeUndefined();
  });

  it('undoing a delete brings the record back everywhere, including on a device that dropped it', () => {
    const { a, b, id } = pair();
    const before = a.db;
    a.edit((db) => ops.deleteTask(db, id));
    syncAll(a, b);
    expect(b.db.tasks[id]).toBeUndefined();
    a.edit(() => before);
    syncAll(a, b);
    expect(b.db.tasks[id]?.title).toBe('Shared');
  });

  it('is idempotent and ignores stale changes', () => {
    const { a, b, id } = pair();
    const old = a.outgoing();
    a.edit((db, now) => ops.updateTask(db, id, { title: 'New' }, now));
    syncAll(a, b);
    b.receive(old); // stale + duplicate
    b.receive(old);
    expect(b.db.tasks[id].title).toBe('New');
  });

  it('a device with a wildly fast clock does not prevent later edits elsewhere from winning', () => {
    const { a, b, id } = pair();
    b.now = a.now + 10 * 365 * 86400000; // ten years ahead
    b.edit((db, now) => ops.updateTask(db, id, { title: 'From the future' }, now));
    a.receive(b.outgoing());
    a.edit((db, now) => ops.updateTask(db, id, { title: 'After seeing it' }, now));
    b.receive(a.outgoing());
    expect(b.db.tasks[id].title).toBe('After seeing it');
  });

  it('completing the same repeating action on two devices yields one next occurrence', () => {
    const a = new Device('A');
    let id = '';
    a.edit((db, now) => {
      const [next, tid] = ops.createTask(db, { title: 'Water plants', dueDate: new Date(T0).toISOString(), repeat: { method: 'fixed', unit: 'day', interval: 3 } }, now);
      id = tid;
      return next;
    });
    const b = new Device('B');
    b.receive(a.outgoing());
    a.edit((db, now) => ops.completeTask(db, id, now));
    b.edit((db, now) => ops.completeTask(db, id, now));
    syncAll(a, b);
    const open = (d: Device) => Object.values(d.db.tasks).filter((t) => t.title === 'Water plants' && !t.completedAt);
    expect(open(a)).toHaveLength(1);
    expect(open(b)).toHaveLength(1);
    expect(canon(a.db)).toBe(canon(b.db));
  });

  it('merged parent cycles and orphans still display (cycle broken at the smallest id; orphans become top-level)', () => {
    const a = new Device('A');
    let x = '';
    let y = '';
    a.edit((db, now) => {
      let next: Database;
      [next, x] = ops.createTask(db, { title: 'X' }, now);
      [next, y] = ops.createTask(next, { title: 'Y' }, now);
      return next;
    });
    const b = new Device('B');
    b.receive(a.outgoing());
    a.edit((db, now) => ops.moveTask(db, x, { projectId: null, parentId: y }, now)); // X under Y
    b.edit((db, now) => ops.moveTask(db, y, { projectId: null, parentId: x }, now)); // Y under X
    syncAll(a, b);
    expect(a.db.tasks[x].parentId).toBe(y);
    expect(a.db.tasks[y].parentId).toBe(x);
    const ix = buildIndex(a.db, new Date(a.now));
    const shown: string[] = [];
    const walk = (list: { id: string }[]) => list.forEach((t) => (shown.push(t.id), walk(ix.childrenOfTask.get(t.id) ?? [])));
    walk(ix.inboxRoots);
    expect(shown.sort()).toEqual([x, y].sort());
    expect(ix.status(x).remaining && ix.status(y).remaining).toBe(true);
  });
});

describe('convergence (randomized)', () => {
  /** Small deterministic PRNG (mulberry32) so failures are reproducible. */
  function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomEdit(r: () => number, d: Device) {
    const pick = <T,>(xs: T[]): T | undefined => (xs.length ? xs[Math.floor(r() * xs.length)] : undefined);
    const tasks = Object.keys(d.db.tasks);
    const projects = Object.keys(d.db.projects);
    const tags = Object.keys(d.db.tags);
    const roll = r();
    d.edit((db, now) => {
      if (roll < 0.18 || tasks.length === 0) return ops.createTask(db, { title: `t${Math.floor(r() * 1000)}`, projectId: pick(projects) ?? null, parentId: r() < 0.2 ? pick(tasks) ?? null : null }, now)[0];
      if (roll < 0.26) return ops.createProject(db, { title: `p${Math.floor(r() * 1000)}`, type: r() < 0.5 ? 'sequential' : 'parallel' }, now)[0];
      if (roll < 0.3) return ops.createTag(db, `g${Math.floor(r() * 1000)}`, r() < 0.3 ? pick(tags) ?? null : null, now)[0];
      const t = pick(tasks)!;
      if (roll < 0.45) return ops.updateTask(db, t, { title: `r${Math.floor(r() * 1000)}`, flagged: r() < 0.5 }, now);
      if (roll < 0.52) return ops.updateTask(db, t, { tagIds: tags.filter(() => r() < 0.3) }, now);
      if (roll < 0.6) return ops.moveTask(db, t, { projectId: pick(projects) ?? null, parentId: r() < 0.3 ? pick(tasks) ?? null : null, index: Math.floor(r() * 5) }, now);
      if (roll < 0.66) return ops.indentTask(db, t, now);
      if (roll < 0.7) return ops.outdentTask(db, t, now);
      if (roll < 0.76) return ops.shiftTask(db, t, r() < 0.5 ? -1 : 1, now);
      if (roll < 0.84) return ops.toggleTaskComplete(db, t, now);
      if (roll < 0.9) return ops.deleteTask(db, t);
      if (roll < 0.94 && projects.length) return ops.deleteProject(db, pick(projects)!);
      if (roll < 0.93 && tags.length) return ops.deleteTag(db, pick(tags)!);
      const notes = Object.keys(db.notes);
      const nroll = r();
      if (nroll < 0.25) return { ...db, settings: { ...db.settings, dueSoonDays: 1 + Math.floor(r() * 5) } };
      if (nroll < 0.55 || notes.length === 0) return createNote(db, { title: `n${Math.floor(r() * 1000)}`, body: `b${Math.floor(r() * 1000)}` }, now)[0];
      const n = notes[Math.floor(r() * notes.length)];
      if (nroll < 0.85) return updateNote(db, n, r() < 0.5 ? { body: `e${Math.floor(r() * 1000)}` } : { pinned: r() < 0.5, title: `t${Math.floor(r() * 1000)}` }, now);
      return deleteNote(db, n);
    });
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %i: three devices with skewed clocks converge whatever the delivery order', (seed) => {
    const r = rng(seed);
    const devices = [new Device('A', emptyDatabase(), T0), new Device('B', emptyDatabase(), T0 - 3600_000), new Device('C', emptyDatabase(), T0 + 120_000)];
    // Every change ever made, as a pool that gets delivered partially, out of order and with duplicates.
    for (let round = 0; round < 12; round++) {
      for (const d of devices) for (let i = 0; i < 6; i++) randomEdit(r, d);
      for (const d of devices) {
        const pool = devices.filter((o) => o !== d).flatMap((o) => o.outgoing());
        const subset = pool.filter(() => r() < 0.6).sort(() => r() - 0.5);
        d.receive(subset);
      }
    }
    // Final full exchange, delivered in a different random order to each device.
    const all = devices.flatMap((d) => d.outgoing());
    for (const d of devices) d.receive([...all].sort(() => r() - 0.5));
    const [a, b, c] = devices;
    expect(canon(b.db)).toBe(canon(a.db));
    expect(canon(c.db)).toBe(canon(a.db));
    expect(JSON.stringify(b.meta.clocks, Object.keys(b.meta.clocks).sort())).toBe(JSON.stringify(a.meta.clocks, Object.keys(a.meta.clocks).sort()));
    // Whatever the merged state, the app can still build its index and views without hanging.
    const ix = buildIndex(a.db, new Date(a.now));
    for (const t of Object.values(a.db.tasks)) ix.status(t.id);
    expect(titles(a.db).length).toBeGreaterThanOrEqual(0);
  });
  it.each([11, 12, 13, 14, 15, 16])('seed %i: devices that trim old tombstones mid-way still converge on the same data', (seed) => {
    const r = rng(seed);
    const devices = [new Device('A', emptyDatabase(), T0), new Device('B', emptyDatabase(), T0 - 3600_000), new Device('C', emptyDatabase(), T0 + 120_000)];
    let trimmed = 0;
    for (let round = 0; round < 12; round++) {
      for (const d of devices) for (let i = 0; i < 6; i++) randomEdit(r, d);
      for (const d of devices) {
        const pool = devices.filter((o) => o !== d).flatMap((o) => o.outgoing());
        d.receive(pool.filter(() => r() < 0.6).sort(() => r() - 0.5));
        // Trimming as aggressively as possible (every tombstone, at random moments).
        if (r() < 0.4) {
          const before = d.meta;
          d.meta = trimTombstones(d.meta, d.now, 0);
          if (d.meta !== before) trimmed++;
        }
      }
    }
    const all = devices.flatMap((d) => d.outgoing());
    for (const d of devices) d.receive([...all].sort(() => r() - 0.5));
    expect(trimmed).toBeGreaterThan(0);
    const [a, b, c] = devices;
    expect(canon(b.db)).toBe(canon(a.db));
    expect(canon(c.db)).toBe(canon(a.db));
  });
});

describe('forward compatibility', () => {
  it('keeps records of collections from newer versions and passes them on unchanged (incl. in snapshots)', () => {
    const old = new Device('OLD');
    const later = [
      { key: 'attachments/a1', field: EXISTS, value: true, hlc: `${String(T0 + 5000).padStart(15, '0')}-00000-NEW` },
      { key: 'attachments/a1', field: 'title', value: 'receipt.pdf', hlc: `${String(T0 + 5000).padStart(15, '0')}-00000-NEW` },
      { key: 'attachments/a1', field: 'size', value: 1234, hlc: `${String(T0 + 5000).padStart(15, '0')}-00000-NEW` },
    ];
    old.receive(later);
    // This version doesn't show it, but holds on to it…
    expect((old.db as unknown as Record<string, unknown>).attachments).toBeUndefined();
    // …and re-emits exactly what it received when writing its whole state.
    const state = fullState(old.db, old.meta).filter((c) => c.key === 'attachments/a1');
    expect(state.sort((a, b) => a.field.localeCompare(b.field))).toEqual([...later].sort((a, b) => a.field.localeCompare(b.field)));
    // Trimming tombstones leaves it alone.
    expect(trimTombstones(old.meta, T0 + 400 * 86400_000, 0).graveyard['attachments/a1']).toEqual(old.meta.graveyard['attachments/a1']);
  });
});

describe('trimming tombstones', () => {
  it('keeps only the deletion stamp of records deleted long enough ago; recent ones and live records are untouched', () => {
    const d = new Device('A');
    let old = '';
    let recent = '';
    let alive = '';
    d.edit((db, now) => {
      const [db1, a] = ops.createTask(db, { title: 'old' }, now);
      const [db2, b] = ops.createTask(db1, { title: 'recent' }, now);
      const [db3, c] = ops.createTask(db2, { title: 'alive' }, now);
      old = a;
      recent = b;
      alive = c;
      return db3;
    });
    d.edit((db) => ops.deleteTask(db, old));
    d.now += 40 * 86400_000;
    d.edit((db) => ops.deleteTask(db, recent));
    const m = trimTombstones(d.meta, d.now);
    expect(m.clocks[`tasks/${old}`]).toEqual({ [EXISTS]: d.meta.clocks[`tasks/${old}`][EXISTS] });
    expect(m.graveyard[`tasks/${old}`]).toEqual({ [EXISTS]: false });
    expect(m.clocks[`tasks/${recent}`]).toEqual(d.meta.clocks[`tasks/${recent}`]);
    expect(m.graveyard[`tasks/${recent}`]).toEqual(d.meta.graveyard[`tasks/${recent}`]);
    expect(m.clocks[`tasks/${alive}`]).toEqual(d.meta.clocks[`tasks/${alive}`]);
    // Idempotent, and returns the same object when there's nothing to do.
    expect(trimTombstones(m, d.now)).toBe(m);
    // The deletion still reaches a device that had the record.
    const other = new Device('B');
    other.receive(d.outgoing().filter((c) => c.key === `tasks/${old}`));
    other.receive(changesSince(d.db, m, null));
    expect(other.db.tasks[old]).toBeUndefined();
  });
});
