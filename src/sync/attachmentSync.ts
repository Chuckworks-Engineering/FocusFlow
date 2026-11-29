/**
 * Attachment files in the sync folder (React-free, like engine.ts):
 *  - upload: every attachment this device has the file for, and the folder doesn't;
 *  - fetch: download one file on demand (when it's opened elsewhere);
 *  - clean up: files of attachments deleted more than the grace period ago,
 *    in the folder and on this device. A file whose record hasn't arrived yet
 *    is never deleted (it may belong to another device's newer change).
 */
import { attachmentFileFate, attachmentFileName, attachmentIdOf } from '../domain/attachments';
import { type DataKey, decryptBytes, encryptBytes } from '../domain/sync/crypto';
import type { SyncMeta } from '../domain/sync/replica';
import type { Database, ID } from '../domain/types';
import type { BlobStore } from '../attachments/types';
import { AttachmentsUnsupported, SyncError, type SyncTransport } from './transport';

export interface AttachmentSyncResult {
  uploaded: number;
  deletedRemote: number;
  deletedLocal: number;
  /** Set when the folder can't hold attachments (old server); data sync still works. */
  unsupported: string | null;
  /** Uploads that failed (e.g. a file too large for the server); others still went through. */
  failed: { id: ID; message: string }[];
}

export const filePath = (id: ID) => `files/${attachmentFileName(id)}`;

/** Uploads the server refused as too large (this session): not read and encrypted again every sync. */
const refused = new Map<ID, string>();
/** Forgets refused uploads (tests; a new server). */
export function resetRefusedUploads() {
  refused.clear();
}

export async function syncAttachments(opts: {
  transport: SyncTransport;
  key: DataKey;
  db: Database;
  meta: SyncMeta;
  store: BlobStore;
  nowMs: number;
}): Promise<AttachmentSyncResult> {
  const { transport, key, db, meta, store, nowMs } = opts;
  const result: AttachmentSyncResult = { uploaded: 0, deletedRemote: 0, deletedLocal: 0, unsupported: null, failed: [] };

  result.deletedLocal = await cleanLocalAttachments(db, meta, store, nowMs);

  let remote: string[];
  try {
    remote = await transport.listAttachments();
  } catch (e) {
    if (e instanceof AttachmentsUnsupported) return { ...result, unsupported: e.message };
    throw e;
  }
  const remoteIds = new Set(remote.map(attachmentIdOf).filter((x): x is ID => !!x));

  for (const id of Object.keys(db.attachments ?? {})) {
    if (remoteIds.has(id) || attachmentFileFate(db, meta, id, nowMs) !== 'keep') continue;
    const why = refused.get(id);
    if (why) {
      result.failed.push({ id, message: why });
      continue;
    }
    const bytes = await store.get(id);
    if (!bytes) continue; // another device added it and will upload it
    try {
      const name = attachmentFileName(id);
      await transport.putFile(filePath(id), await encryptBytes(key, name, bytes));
      result.uploaded++;
    } catch (e) {
      if (e instanceof SyncError && e.status === 413) {
        const message = 'The file is too large for the sync server.';
        refused.set(id, message);
        result.failed.push({ id, message });
        continue;
      }
      if (e instanceof SyncError && e.status === 400) return { ...result, unsupported: new AttachmentsUnsupported().message };
      throw e;
    }
  }

  for (const id of remoteIds) {
    if (attachmentFileFate(db, meta, id, nowMs) !== 'delete') continue;
    try {
      await transport.deleteFile(filePath(id));
      result.deletedRemote++;
    } catch {
      // Best effort: it's tried again on the next sync.
    }
  }
  return result;
}

/** Removes files on this device whose attachments were deleted long enough ago. Returns how many. */
export async function cleanLocalAttachments(db: Database, meta: SyncMeta | null, store: BlobStore, nowMs: number): Promise<number> {
  let n = 0;
  for (const id of await store.list()) {
    if (attachmentFileFate(db, meta, id, nowMs) !== 'delete') continue;
    await store.delete(id);
    n++;
  }
  return n;
}

/** Downloads one attachment's file into the store. Throws a readable SyncError if it isn't in the folder (yet). */
export async function fetchAttachment(opts: { transport: SyncTransport; key: DataKey; id: ID; store: BlobStore }): Promise<void> {
  const { transport, key, id, store } = opts;
  const payload = await transport.getFile(filePath(id));
  if (payload === null) throw new SyncError('This file hasn’t been uploaded yet. Sync the device it was added on, then try again.');
  await store.put(id, await decryptBytes(key, attachmentFileName(id), payload));
}
