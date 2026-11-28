/**
 * The sync cycle, independent of React and of the transport:
 *  - connect: open (or create) the encrypted vault in the sync folder;
 *  - syncOnce: pull batches not seen yet → decrypt → merge; then push this
 *    device's changes since the last push as one new encrypted batch.
 */
import type { Database } from '../domain/types';
import { createVault, type DataKey, decryptText, encryptText, parseVault, unlockWithPassphrase, unlockWithRecoveryKey, type Vault } from '../domain/sync/crypto';
import { compareHLC, type HLC, hlcDevice } from '../domain/sync/hlc';
import { changesSince, type FieldChange, fullState, type SyncMeta } from '../domain/sync/replica';
import { BATCH_SUFFIX, isSyncFile, SNAPSHOT_SUFFIX, SyncError, type SyncTransport } from './transport';

export const VAULT_PATH = 'vault.json';

export interface SyncCursor {
  /** Newest own stamp already pushed. */
  pushedThrough: HLC | null;
  /** Batch files already merged (or written) by this device. */
  seen: string[];
}

export const EMPTY_CURSOR: SyncCursor = { pushedThrough: null, seen: [] };

interface BatchBody {
  v: 1;
  device: string;
  changes: FieldChange[];
}

/** A snapshot: every field of every record with its stamp, grouped by record to keep it compact. */
interface SnapshotBody {
  v: 1;
  kind: 'snapshot';
  device: string;
  records: Record<string, Record<string, [value: unknown, hlc: HLC]>>;
}

/** Write a snapshot (and clean up) once this many batches have piled up since the newest snapshot. */
export const COMPACT_AFTER_BATCHES = 50;

const stampOf = (name: string) => name.slice(0, name.lastIndexOf('.'));

function toSnapshot(device: string, changes: FieldChange[]): SnapshotBody {
  const records: SnapshotBody['records'] = {};
  for (const c of changes) (records[c.key] ??= {})[c.field] = [c.value, c.hlc];
  return { v: 1, kind: 'snapshot', device, records };
}

function fromSnapshot(body: SnapshotBody): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [key, fields] of Object.entries(body.records)) for (const [field, [value, hlc]] of Object.entries(fields)) out.push({ key, field, value, hlc });
  return out;
}

export type Unlock = { passphrase: string } | { recoveryKey: string };

/**
 * Opens the vault in the sync folder. If there is none yet and `create` is
 * given, creates one with that passphrase and returns its recovery key.
 */
export async function connect(
  transport: SyncTransport,
  secret: Unlock | { create: string },
  iterations?: number,
): Promise<{ key: DataKey; vault: Vault; recoveryKey?: string; created: boolean }> {
  await transport.init();
  const existing = await transport.getFile(VAULT_PATH);
  if (existing) {
    if ('create' in secret) throw new SyncError('This folder already has a FocusFlow sync vault. Enter its passphrase to join it.');
    const vault = parseVault(existing);
    const key = 'passphrase' in secret ? await unlockWithPassphrase(vault, secret.passphrase) : await unlockWithRecoveryKey(vault, secret.recoveryKey);
    return { key, vault, created: false };
  }
  if (!('create' in secret)) throw new SyncError('There’s no FocusFlow sync data in this folder yet. Choose “Set up new sync” to start one.');
  const { vault, recoveryKey, dataKey } = await createVault(secret.create, iterations);
  await transport.putFile(VAULT_PATH, JSON.stringify(vault, null, 2));
  // If another device created a vault at the same moment, the last write won: use whichever is there.
  const stored = parseVault((await transport.getFile(VAULT_PATH)) ?? '');
  if (stored.createdAt !== vault.createdAt || stored.passphrase.salt !== vault.passphrase.salt) {
    return { key: await unlockWithPassphrase(stored, secret.create), vault: stored, created: false };
  }
  return { key: dataKey, vault, recoveryKey, created: true };
}

export interface SyncResult {
  cursor: SyncCursor;
  pulledBatches: number;
  pulledChanges: number;
  pushedChanges: number;
  /** Name of the snapshot written by this run, if it compacted the folder. */
  compacted: string | null;
  /** Files removed after compacting. */
  deleted: number;
}

/**
 * One sync cycle. `apply` merges remote changes into the app state (and
 * persists it); `read` returns the current state for pushing.
 *
 * Compaction: when many batches have accumulated since the newest snapshot,
 * the device writes a snapshot of its whole state and then deletes only the
 * files it has itself merged (their contents are all in that snapshot). It
 * never deletes a file it hasn't merged, so concurrent compaction by several
 * devices can't lose anything: merging is idempotent, and any file one device
 * removes is covered by the snapshot it wrote first.
 */
export async function syncOnce(opts: {
  transport: SyncTransport;
  key: DataKey;
  cursor: SyncCursor;
  read: () => { db: Database; meta: SyncMeta };
  apply: (changes: FieldChange[]) => void;
  /** Batches since the newest snapshot that trigger compaction (default COMPACT_AFTER_BATCHES; Infinity turns it off). */
  compactAfter?: number;
}): Promise<SyncResult> {
  const { transport, key } = opts;
  const compactAfter = opts.compactAfter ?? COMPACT_AFTER_BATCHES;
  const me = opts.read().meta.deviceId;

  // Pull: snapshots and batches not merged yet (order doesn't matter: merging is order-independent).
  const names = (await transport.listBatches()).filter(isSyncFile).sort();
  const listed = new Set(names);
  // Forget files that no longer exist, so the cursor doesn't grow forever.
  const seen = new Set(opts.cursor.seen.filter((n) => listed.has(n)));
  const incoming: FieldChange[] = [];
  let pulledBatches = 0;
  for (const name of names) {
    if (seen.has(name)) continue;
    // Our own files are already in our data.
    if (hlcDevice(stampOf(name)) === me) {
      seen.add(name);
      continue;
    }
    const payload = await transport.getFile(`batches/${name}`);
    if (payload === null) continue; // removed by another device's compaction meanwhile
    const body = JSON.parse(await decryptText(key, name, payload)) as BatchBody | SnapshotBody;
    if (body.v !== 1) throw new SyncError(`${name} isn’t a sync file this version understands.`);
    if (name.endsWith(SNAPSHOT_SUFFIX)) {
      if (!('records' in body) || typeof body.records !== 'object') throw new SyncError(`${name} isn’t a snapshot this version understands.`);
      incoming.push(...fromSnapshot(body));
    } else {
      if (!('changes' in body) || !Array.isArray(body.changes)) throw new SyncError(`${name} isn’t a batch this version understands.`);
      incoming.push(...body.changes);
    }
    seen.add(name);
    pulledBatches++;
  }
  if (incoming.length) opts.apply(incoming);

  // Push.
  const { db, meta } = opts.read();
  const outgoing = changesSince(db, meta, opts.cursor.pushedThrough);
  let pushedThrough = opts.cursor.pushedThrough;
  if (outgoing.length) {
    const newest = outgoing.reduce((m, c) => (compareHLC(c.hlc, m) > 0 ? c.hlc : m), outgoing[0].hlc);
    const name = `${newest}${BATCH_SUFFIX}`;
    const body: BatchBody = { v: 1, device: me, changes: outgoing };
    await transport.putFile(`batches/${name}`, await encryptText(key, name, JSON.stringify(body)));
    seen.add(name);
    names.push(name);
    pushedThrough = newest;
  }

  // Compact.
  let compacted: string | null = null;
  let deleted = 0;
  const newestSnapshot = names.filter((n) => n.endsWith(SNAPSHOT_SUFFIX)).sort().pop();
  const pending = names.filter((n) => n.endsWith(BATCH_SUFFIX) && (!newestSnapshot || n > newestSnapshot)).length;
  if (pending >= compactAfter) {
    const state = opts.read();
    const all = fullState(state.db, state.meta);
    compacted = `${state.meta.clock}${SNAPSHOT_SUFFIX}`;
    await transport.putFile(`batches/${compacted}`, await encryptText(key, compacted, JSON.stringify(toSnapshot(me, all))));
    // Only now that the snapshot is stored, remove what it covers: files this device merged.
    for (const name of [...seen]) {
      if (name === compacted) continue;
      try {
        await transport.deleteFile(`batches/${name}`);
        seen.delete(name);
        deleted++;
      } catch {
        // Best effort: a server that can't delete just keeps the file (it's skipped as seen).
      }
    }
    seen.add(compacted);
  }

  return {
    cursor: { pushedThrough, seen: [...seen] },
    pulledBatches,
    pulledChanges: incoming.length,
    pushedChanges: outgoing.length,
    compacted,
    deleted,
  };
}
