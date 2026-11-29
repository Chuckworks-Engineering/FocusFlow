import { describe, expect, it } from 'vitest';
import type { BlobStore, PickedFile } from '../../attachments/types';
import { addAttachment, ATTACHMENT_GRACE_MS, deleteAttachment } from '../../domain/attachments';
import * as ops from '../../domain/ops';
import { applyRemoteChanges, initSyncMeta, recordLocalChanges, type SyncMeta } from '../../domain/sync/replica';
import { type Database, emptyDatabase } from '../../domain/types';
import { fetchAttachment, filePath, resetRefusedUploads, syncAttachments } from '../attachmentSync';
import { connect, EMPTY_CURSOR, type SyncCursor, syncOnce } from '../engine';
import { AttachmentsUnsupported, MemoryTransport, SyncError, type SyncTransport } from '../transport';

const ITER = 1000;

class MemoryBlobs implements BlobStore {
  files = new Map<string, Uint8Array>();
  async has(id: string) {
    return this.files.has(id);
  }
  async get(id: string) {
    return this.files.get(id) ?? null;
  }
  async put(id: string, bytes: Uint8Array) {
    this.files.set(id, bytes);
  }
  async delete(id: string) {
    this.files.delete(id);
  }
  async list() {
    return [...this.files.keys()];
  }
  async putPicked(_id: string, _p: PickedFile): Promise<number> {
    throw new Error('not used');
  }
}

class Device {
  db: Database = emptyDatabase();
  meta: SyncMeta;
  cursor: SyncCursor = EMPTY_CURSOR;
  key!: Uint8Array;
  blobs = new MemoryBlobs();
  now = Date.UTC(2026, 10, 29, 9);
  constructor(
    id: string,
    readonly transport: SyncTransport,
  ) {
    this.meta = initSyncMeta(this.db, id);
  }
  edit(fn: (db: Database) => Database) {
    this.now += 1000;
    const next = fn(this.db);
    this.meta = recordLocalChanges(this.meta, this.db, next, this.now);
    this.db = next;
  }
  async sync() {
    const r = await syncOnce({
      transport: this.transport,
      key: this.key,
      cursor: this.cursor,
      compactAfter: Infinity,
      read: () => ({ db: this.db, meta: this.meta }),
      apply: (changes) => {
        const m = applyRemoteChanges(this.db, this.meta, changes, (this.now += 10));
        this.db = m.db;
        this.meta = m.meta;
      },
    });
    this.cursor = r.cursor;
    return syncAttachments({ transport: this.transport, key: this.key, db: this.db, meta: this.meta, store: this.blobs, nowMs: this.now });
  }
}

async function pair(transport: SyncTransport = new MemoryTransport()) {
  const a = new Device('devA', transport);
  const b = new Device('devB', transport);
  a.key = (await connect(transport, { create: 'pass phrase' }, ITER)).key;
  b.key = (await connect(transport, { passphrase: 'pass phrase' })).key;
  return { a, b, transport };
}

/** Adds a task with one attachment on `d`, storing its bytes like the app does. */
function attach(d: Device, bytes: Uint8Array, name = 'scan.pdf') {
  let taskId = '';
  let attId = '';
  d.edit((db) => {
    const [n, id] = ops.createTask(db, { title: 'Pay invoice' });
    taskId = id;
    return n;
  });
  d.edit((db) => {
    const [n, id] = addAttachment(db, 'task', taskId, { name, mime: 'application/pdf', size: bytes.length });
    attId = id;
    return n;
  });
  d.blobs.files.set(attId, bytes);
  return { taskId, attId };
}

describe('attachment files in the sync folder', () => {
  it('uploads encrypted, and another device downloads the file when it opens it', async () => {
    const { a, b, transport } = await pair();
    const bytes = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
    const { attId } = attach(a, bytes);

    const r = await a.sync();
    expect(r.uploaded).toBe(1);
    const stored = (transport as MemoryTransport).files.get(filePath(attId))!;
    expect(stored).toBeTruthy();
    // Not the plain bytes (the folder only holds ciphertext).
    expect(stored).not.toContain(Buffer.from(bytes.subarray(0, 64)).toString('base64'));

    // A second sync doesn't upload it again.
    expect((await a.sync()).uploaded).toBe(0);

    await b.sync();
    expect(b.db.attachments[attId]).toBeDefined();
    expect(await b.blobs.has(attId)).toBe(false); // downloaded only on demand
    await fetchAttachment({ transport, key: b.key, id: attId, store: b.blobs });
    expect(await b.blobs.get(attId)).toEqual(bytes);
    // B doesn't upload what's already there.
    expect((await b.sync()).uploaded).toBe(0);
  });

  it('a file not uploaded yet gives a readable error', async () => {
    const { a, b, transport } = await pair();
    const { attId } = attach(a, new Uint8Array([1, 2, 3]));
    // A pushes the record but its upload hasn't happened (simulate by removing the file afterwards).
    await a.sync();
    await transport.deleteFile(filePath(attId));
    await b.sync();
    await expect(fetchAttachment({ transport, key: b.key, id: attId, store: b.blobs })).rejects.toThrow('hasn’t been uploaded yet');
  });

  it('deleting an attachment removes its file everywhere only after the grace period', async () => {
    const { a, b, transport } = await pair();
    const { attId } = attach(a, new Uint8Array([9, 9, 9]));
    await a.sync();
    await b.sync();
    await fetchAttachment({ transport, key: b.key, id: attId, store: b.blobs });

    a.edit((db) => deleteAttachment(db, attId));
    await a.sync();
    expect(await transport.getFile(filePath(attId))).not.toBeNull();
    expect(await a.blobs.has(attId)).toBe(true); // undo still possible

    a.now += ATTACHMENT_GRACE_MS + 1000;
    const r = await a.sync();
    expect(r.deletedRemote).toBe(1);
    expect(r.deletedLocal).toBe(1);
    expect(await transport.getFile(filePath(attId))).toBeNull();

    b.now = a.now;
    expect((await b.sync()).deletedLocal).toBe(1);
    expect(await b.blobs.has(attId)).toBe(false);
  });

  it('never deletes a file whose record this device hasn’t received', async () => {
    const { a, b, transport } = await pair();
    const { attId } = attach(a, new Uint8Array([4, 5, 6]));
    await a.sync();
    // B syncs attachments without having pulled the record (as if the record's batch arrived later).
    const r = await syncAttachments({ transport, key: b.key, db: b.db, meta: b.meta, store: b.blobs, nowMs: b.now + 100 * ATTACHMENT_GRACE_MS });
    expect(r.deletedRemote).toBe(0);
    expect(await transport.getFile(filePath(attId))).not.toBeNull();
  });

  it('an old server without attachment storage: data sync goes on, with a note', async () => {
    class OldServer extends MemoryTransport {
      async listAttachments(): Promise<string[]> {
        throw new AttachmentsUnsupported();
      }
    }
    const { a } = await pair(new OldServer());
    attach(a, new Uint8Array([1]));
    const r = await a.sync();
    expect(r.unsupported).toMatch(/Update the FocusFlow server/);
  });

  it('a file the server refuses as too large is reported, others still upload', async () => {
    class SmallServer extends MemoryTransport {
      async putFile(path: string, body: string) {
        if (path.startsWith('files/') && body.length > 1000) throw new SyncError('Too large', 413);
        return super.putFile(path, body);
      }
    }
    resetRefusedUploads();
    const server = new SmallServer();
    const puts: string[] = [];
    const put = server.putFile.bind(server);
    server.putFile = async (path: string, body: string) => {
      puts.push(path);
      return put(path, body);
    };
    const { a } = await pair(server);
    const big = attach(a, new Uint8Array(4000));
    attach(a, new Uint8Array(10), 'small.txt');
    const r = await a.sync();
    expect(r.uploaded).toBe(1);
    expect(r.failed).toEqual([{ id: big.attId, message: 'The file is too large for the sync server.' }]);
    // The next sync doesn't read and send the refused file again, but still reports it.
    const tries = puts.filter((p) => p === filePath(big.attId)).length;
    const r2 = await a.sync();
    expect(r2.failed).toHaveLength(1);
    expect(puts.filter((p) => p === filePath(big.attId)).length).toBe(tries);
  });
});
