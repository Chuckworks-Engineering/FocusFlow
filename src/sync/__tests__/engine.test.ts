import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as ops from '../../domain/ops';
import { applyRemoteChanges, initSyncMeta, recordLocalChanges, type FieldChange, type SyncMeta } from '../../domain/sync/replica';
import { type Database, emptyDatabase } from '../../domain/types';
import { decryptText } from '../../domain/sync/crypto';
import { connect, EMPTY_CURSOR, type SyncCursor, syncOnce, VAULT_PATH } from '../engine';
import { MemoryTransport, SyncError, type SyncTransport } from '../transport';
import { parsePropfindHrefs, WebDavTransport } from '../webdav';

const ITER = 1000; // fast KDF for tests; same format

/** A simulated app instance: its data, sync metadata, key and cursor. */
class Client {
  db: Database = emptyDatabase();
  meta: SyncMeta;
  cursor: SyncCursor = EMPTY_CURSOR;
  key!: Uint8Array;
  now = Date.UTC(2026, 10, 28, 9);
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
  compactAfter = Infinity;
  async sync() {
    const r = await syncOnce({
      compactAfter: this.compactAfter,
      transport: this.transport,
      key: this.key,
      cursor: this.cursor,
      read: () => ({ db: this.db, meta: this.meta }),
      apply: (changes: FieldChange[]) => {
        const m = applyRemoteChanges(this.db, this.meta, changes, (this.now += 10));
        this.db = m.db;
        this.meta = m.meta;
      },
    });
    this.cursor = r.cursor;
    return r;
  }
}

const titles = (db: Database) => Object.values(db.tasks).map((t) => t.title).sort();

describe('sync engine (in-memory folder)', () => {
  it('first device creates the vault; others join with the passphrase; data flows both ways, encrypted', async () => {
    const folder = new MemoryTransport();
    const a = new Client('devA', folder);
    const b = new Client('devB', folder);
    const created = await connect(folder, { create: 'open sesame' }, ITER);
    expect(created.created).toBe(true);
    expect(created.recoveryKey).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){7}$/);
    a.key = created.key;
    b.key = (await connect(folder, { passphrase: 'open sesame' })).key;

    a.edit((db) => ops.createTask(db, { title: 'Buy milk' })[0]);
    const r1 = await a.sync();
    expect(r1.pushedChanges).toBeGreaterThan(0);
    // Nothing readable on the "server".
    for (const [path, body] of folder.files) if (path !== VAULT_PATH) expect(body).not.toContain('Buy milk');

    const r2 = await b.sync();
    expect(r2.pulledBatches).toBe(1);
    expect(titles(b.db)).toEqual(['Buy milk']);

    b.edit((db) => ops.createTask(db, { title: 'Call mum' })[0]);
    await b.sync();
    await a.sync();
    expect(titles(a.db)).toEqual(['Buy milk', 'Call mum']);
  });

  it('nothing new means nothing pushed or pulled; own batches are not re-applied', async () => {
    const folder = new MemoryTransport();
    const a = new Client('devA', folder);
    a.key = (await connect(folder, { create: 'pw' }, ITER)).key;
    a.edit((db) => ops.createTask(db, { title: 'x' })[0]);
    await a.sync();
    const again = await a.sync();
    expect(again).toMatchObject({ pulledBatches: 0, pushedChanges: 0 });
    // A fresh cursor (e.g. after reinstall with the same metadata) skips its own batches.
    a.cursor = EMPTY_CURSOR;
    expect((await a.sync()).pulledBatches).toBe(0);
  });

  it('a new device unlocking with the recovery key gets everything', async () => {
    const folder = new MemoryTransport();
    const a = new Client('devA', folder);
    const { key, recoveryKey } = await connect(folder, { create: 'forgotten' }, ITER);
    a.key = key;
    a.edit((db) => ops.createProject(db, { title: 'Taxes' })[0]);
    await a.sync();
    const c = new Client('devC', folder);
    c.key = (await connect(folder, { recoveryKey: recoveryKey! })).key;
    await c.sync();
    expect(Object.values(c.db.projects).map((p) => p.title)).toEqual(['Taxes']);
  });

  it('refuses a wrong passphrase, joining a folder without a vault, and creating over an existing vault', async () => {
    const folder = new MemoryTransport();
    await expect(connect(folder, { passphrase: 'x' })).rejects.toThrow(/no FocusFlow sync data/);
    await connect(folder, { create: 'right' }, ITER);
    await expect(connect(folder, { passphrase: 'wrong' })).rejects.toThrow(/doesn’t unlock/);
    await expect(connect(folder, { create: 'again' }, ITER)).rejects.toThrow(/already has a FocusFlow sync vault/);
  });

  it('a tampered batch stops the sync with a clear error and is retried next time', async () => {
    const folder = new MemoryTransport();
    const a = new Client('devA', folder);
    const b = new Client('devB', folder);
    a.key = (await connect(folder, { create: 'pw' }, ITER)).key;
    b.key = (await connect(folder, { passphrase: 'pw' })).key;
    a.edit((db) => ops.createTask(db, { title: 'secret' })[0]);
    await a.sync();
    const [path, body] = [...folder.files].find(([p]) => p.startsWith('batches/'))!;
    folder.files.set(path, body.slice(0, -4) + (body.endsWith('AAAA') ? 'BBBB' : 'AAAA'));
    await expect(b.sync()).rejects.toThrow(/Couldn’t decrypt/);
    expect(b.cursor.seen).toEqual([]);
  });
});

/** A shared folder whose every operation takes a random, short time, so concurrent syncs interleave. */
class SlowFolder implements SyncTransport {
  readonly kind = 'memory' as const;
  constructor(
    readonly inner: MemoryTransport,
    private readonly r: () => number,
    /** Every batch ever uploaded (kept even after compaction deletes it), for checking that nothing is lost. */
    readonly uploads: [string, string][] = [],
  ) {}
  private wait() {
    return new Promise((res) => setTimeout(res, Math.floor(this.r() * 4)));
  }
  async init() {}
  async getFile(p: string) {
    await this.wait();
    const v = await this.inner.getFile(p);
    await this.wait();
    return v;
  }
  async putFile(p: string, b: string) {
    await this.wait();
    if (p.endsWith('.ffb')) this.uploads.push([p.slice('batches/'.length), b]);
    await this.inner.putFile(p, b);
  }
  async listBatches() {
    await this.wait();
    return this.inner.listBatches();
  }
  async listAttachments() {
    await this.wait();
    return this.inner.listAttachments();
  }
  async deleteFile(p: string) {
    await this.wait();
    await this.inner.deleteFile(p);
  }
}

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

const canonTasks = (db: Database) =>
  JSON.stringify(
    Object.values(db.tasks)
      .map((t) => [t.id, t.title, t.flagged, t.completedAt])
      .sort(),
  );

describe('compaction', () => {
  it('writes a snapshot, removes the batches it covers, and a new device rebuilds everything from it', async () => {
    const folder = new MemoryTransport();
    const a = new Client('devA', folder);
    const b = new Client('devB', folder);
    a.key = (await connect(folder, { create: 'pw' }, ITER)).key;
    b.key = a.key;
    a.compactAfter = b.compactAfter = 4;
    for (let i = 0; i < 6; i++) {
      a.edit((db) => ops.createTask(db, { title: `alpha-${i}` })[0]);
      await a.sync();
      b.edit((db) => ops.createTask(db, { title: `beta-${i}` })[0]);
      await b.sync();
    }
    await a.sync();
    const files = await folder.listBatches();
    expect(files.some((n) => n.endsWith('.ffs'))).toBe(true);
    expect(files.length).toBeLessThan(6);
    // The cursor only remembers files that still exist.
    expect(a.cursor.seen.every((n) => files.includes(n))).toBe(true);

    const c = new Client('devC', folder);
    c.key = (await connect(folder, { passphrase: 'pw' })).key;
    await c.sync();
    expect(titles(c.db)).toEqual(titles(a.db));
    expect(titles(c.db)).toHaveLength(12);
    // Nothing readable in the snapshot.
    for (const [path, body] of folder.files) if (path.endsWith('.ffs')) expect(body).not.toMatch(/alpha-|beta-/);
  });

  it('keeps working on a server that can’t delete (files stay; no snapshot on every sync)', async () => {
    const inner = new MemoryTransport();
    const folder: SyncTransport = Object.assign(Object.create(inner), {
      deleteFile: async () => {
        throw new SyncError('Method not allowed', 405);
      },
    });
    const a = new Client('devA', folder);
    a.key = (await connect(folder, { create: 'pw' }, ITER)).key;
    a.compactAfter = 3;
    let snapshots = 0;
    for (let i = 0; i < 9; i++) {
      a.edit((db) => ops.createTask(db, { title: `x${i}` })[0]);
      const r = await a.sync();
      if (r.compacted) snapshots++;
    }
    expect(snapshots).toBe(3); // once per 3 new batches, not every time
  });

  it.each([1, 2, 3, 4, 5, 6])('seed %i: devices syncing and compacting concurrently lose nothing and converge', async (seed) => {
    const r = rng(seed);
    const shared = new MemoryTransport();
    const key = (await connect(shared, { create: 'pw' }, ITER)).key;
    const uploads: [string, string][] = [];
    const devices = ['A', 'B', 'C'].map((id) => {
      const d = new Client(`dev${id}`, new SlowFolder(shared, r, uploads));
      d.key = key;
      d.compactAfter = 2 + Math.floor(r() * 3);
      return d;
    });
    const made: string[] = [];
    for (let round = 0; round < 10; round++) {
      for (const d of devices) {
        for (let i = 0; i < 2; i++) {
          const roll = r();
          const ids = Object.keys(d.db.tasks);
          if (roll < 0.6 || !ids.length) {
            const title = `${d.meta.deviceId}-${round}-${i}`;
            made.push(title);
            d.edit((db) => ops.createTask(db, { title })[0]);
          } else if (roll < 0.85) {
            const id = ids[Math.floor(r() * ids.length)];
            d.edit((db) => ops.updateTask(db, id, { flagged: r() < 0.5 }));
          } else {
            const id = ids[Math.floor(r() * ids.length)];
            d.edit((db) => ops.deleteTask(db, id));
          }
        }
      }
      // Everyone syncs at the same time (operations interleave at random).
      await Promise.all(devices.filter(() => r() < 0.8).map((d) => d.sync()));
    }
    // Settle: a few quiet rounds, one device at a time.
    for (let i = 0; i < 3; i++) for (const d of devices) await d.sync();
    const [a, b, c] = devices;
    expect(canonTasks(b.db)).toBe(canonTasks(a.db));
    expect(canonTasks(c.db)).toBe(canonTasks(a.db));
    // A brand-new device rebuilds the same data from what's left in the folder.
    const fresh = new Client('devNew', shared);
    fresh.key = key;
    await fresh.sync();
    expect(canonTasks(fresh.db)).toBe(canonTasks(a.db));
    // Compaction really happened, and the folder stayed small.
    const files = await shared.listBatches();
    expect(files.some((n) => n.endsWith('.ffs'))).toBe(true);
    expect(files.length).toBeLessThan(30);
    // Nothing lost: merging every batch ever uploaded gives exactly the same data.
    const reference = new Client('devRef', new MemoryTransport());
    for (const [name, body] of uploads) {
      const { changes } = JSON.parse(await decryptText(key, name, body)) as { changes: FieldChange[] };
      const m = applyRemoteChanges(reference.db, reference.meta, changes, (reference.now += 10));
      reference.db = m.db;
      reference.meta = m.meta;
    }
    expect(canonTasks(a.db)).toBe(canonTasks(reference.db));
    expect(Object.keys(a.db.tasks).length).toBeGreaterThan(0);
    expect(made.length).toBeGreaterThan(20);
  });
});

describe('WebDAV transport against a real WebDAV server', () => {
  // webdav-server: in-memory filesystem, Basic auth, one user.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const webdav = require('webdav-server').v2;
  let server: { startAsync(port: number): Promise<unknown>; stopAsync(): Promise<void> };
  const PORT = 18_765;
  const ROOT = `http://127.0.0.1:${PORT}/FocusFlow`;

  beforeAll(async () => {
    const users = new webdav.SimpleUserManager();
    const user = users.addUser('alice', 'app-password-1', false);
    const privileges = new webdav.SimplePathPrivilegeManager();
    privileges.setRights(user, '/', ['all']);
    server = new webdav.WebDAVServer({
      httpAuthentication: new webdav.HTTPBasicAuthentication(users, 'test'),
      privilegeManager: privileges,
      requireAuthentification: true,
      hostname: '127.0.0.1',
    });
    await server.startAsync(PORT);
  });
  afterAll(async () => {
    await server.stopAsync();
  });

  it('creates the folder, stores the vault and batches, lists and reads them; two clients sync through it', async () => {
    const t1 = new WebDavTransport(ROOT, 'alice', 'app-password-1');
    const t2 = new WebDavTransport(`${ROOT}/`, 'alice', 'app-password-1');
    const a = new Client('devA', t1);
    const b = new Client('devB', t2);
    a.key = (await connect(t1, { create: 'pw' }, ITER)).key;
    b.key = (await connect(t2, { passphrase: 'pw' })).key;
    a.edit((db) => ops.createTask(db, { title: 'Über-task ✓' })[0]);
    await a.sync();
    b.edit((db) => ops.createTask(db, { title: 'From B' })[0]);
    await b.sync();
    // Deleting a file (used by compaction) works, and deleting a missing one is fine.
    await t1.putFile('batches/zz-test.ffs', 'x');
    expect(await t1.listBatches()).toContain('zz-test.ffs');
    await t1.deleteFile('batches/zz-test.ffs');
    await t1.deleteFile('batches/zz-test.ffs');
    expect(await t1.listBatches()).not.toContain('zz-test.ffs');
    await a.sync();
    expect(titles(a.db)).toEqual(['From B', 'Über-task ✓']);
    expect(titles(b.db)).toEqual(['From B', 'Über-task ✓']);
    expect((await t1.listBatches()).length).toBe(2);
  });

  it('stores, lists and deletes attachment files in files/ (created on first upload)', async () => {
    const t = new WebDavTransport(ROOT, 'alice', 'app-password-1');
    await t.init();
    expect(await t.listAttachments()).toEqual([]);
    await t.putFile('files/att1.ffa', 'cipher');
    expect(await t.listAttachments()).toEqual(['att1.ffa']);
    expect(await t.getFile('files/att1.ffa')).toBe('cipher');
    expect(await t.listBatches()).not.toContain('att1.ffa');
    await t.deleteFile('files/att1.ffa');
    expect(await t.listAttachments()).toEqual([]);
  });

  it('reports wrong credentials clearly', async () => {
    const bad = new WebDavTransport(ROOT, 'alice', 'nope');
    await expect(bad.init()).rejects.toThrow(SyncError);
    await expect(bad.init()).rejects.toThrow(/didn’t accept the username or password/);
  });

  it('reports an unreachable server clearly', async () => {
    const t = new WebDavTransport('http://127.0.0.1:1/FocusFlow', 'a', 'b');
    await expect(t.init()).rejects.toThrow(/Couldn’t reach the server/);
  });
});

describe('PROPFIND parsing', () => {
  it('handles any namespace prefix and encoded names', () => {
    const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/FocusFlow/batches/</d:href></d:response>
      <d:response><d:href>/dav/FocusFlow/batches/0001-00000-abc.ffb</d:href></d:response></d:multistatus>
      <D:multistatus xmlns:D="DAV:"><D:response><D:href>http://x/batches/a%20b.ffb</D:href></D:response></D:multistatus>`;
    expect(parsePropfindHrefs(xml)).toEqual(['/dav/FocusFlow/batches/', '/dav/FocusFlow/batches/0001-00000-abc.ffb', 'http://x/batches/a%20b.ffb']);
  });
});
