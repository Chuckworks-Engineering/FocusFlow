import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as ops from '../../domain/ops';
import { applyRemoteChanges, initSyncMeta, recordLocalChanges, type FieldChange, type SyncMeta } from '../../domain/sync/replica';
import { type Database, emptyDatabase } from '../../domain/types';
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
  async sync() {
    const r = await syncOnce({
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
    await a.sync();
    expect(titles(a.db)).toEqual(['From B', 'Über-task ✓']);
    expect(titles(b.db)).toEqual(['From B', 'Über-task ✓']);
    expect((await t1.listBatches()).length).toBe(2);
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
