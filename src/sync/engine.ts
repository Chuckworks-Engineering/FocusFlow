/**
 * The sync cycle, independent of React and of the transport:
 *  - connect: open (or create) the encrypted vault in the sync folder;
 *  - syncOnce: pull batches not seen yet → decrypt → merge; then push this
 *    device's changes since the last push as one new encrypted batch.
 */
import type { Database } from '../domain/types';
import { createVault, type DataKey, decryptText, encryptText, parseVault, unlockWithPassphrase, unlockWithRecoveryKey, type Vault } from '../domain/sync/crypto';
import { compareHLC, type HLC, hlcDevice } from '../domain/sync/hlc';
import { changesSince, type FieldChange, type SyncMeta } from '../domain/sync/replica';
import { BATCH_SUFFIX, SyncError, type SyncTransport } from './transport';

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
}

/**
 * One sync cycle. `apply` merges remote changes into the app state (and
 * persists it); `read` returns the current state for pushing.
 */
export async function syncOnce(opts: {
  transport: SyncTransport;
  key: DataKey;
  cursor: SyncCursor;
  read: () => { db: Database; meta: SyncMeta };
  apply: (changes: FieldChange[]) => void;
}): Promise<SyncResult> {
  const { transport, key } = opts;
  const seen = new Set(opts.cursor.seen);
  const me = opts.read().meta.deviceId;

  // Pull.
  const names = (await transport.listBatches()).filter((n) => n.endsWith(BATCH_SUFFIX)).sort();
  const incoming: FieldChange[] = [];
  let pulledBatches = 0;
  for (const name of names) {
    if (seen.has(name)) continue;
    const stamp = name.slice(0, -BATCH_SUFFIX.length);
    // Our own earlier batches are already in our data.
    if (hlcDevice(stamp) === me) {
      seen.add(name);
      continue;
    }
    const payload = await transport.getFile(`batches/${name}`);
    if (payload === null) continue;
    const body = JSON.parse(await decryptText(key, name, payload)) as BatchBody;
    if (body.v !== 1 || !Array.isArray(body.changes)) throw new SyncError(`${name} isn’t a batch this version understands.`);
    incoming.push(...body.changes);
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
    pushedThrough = newest;
  }
  return {
    cursor: { pushedThrough, seen: [...seen] },
    pulledBatches,
    pulledChanges: incoming.length,
    pushedChanges: outgoing.length,
  };
}
