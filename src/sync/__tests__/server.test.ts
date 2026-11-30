/** The app's server client + sync engine against the real FocusFlow sync server (/server). */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../server/server.mjs';
import * as ops from '../../domain/ops';
import { applyRemoteChanges, initSyncMeta, recordLocalChanges, type SyncMeta } from '../../domain/sync/replica';
import { type Database, emptyDatabase } from '../../domain/types';
import { connect, EMPTY_CURSOR, type SyncCursor, syncOnce } from '../engine';
import { FocusFlowServerTransport, ServerAccount, serverLogin } from '../serverClient';
import { SyncError } from '../transport';

const ITER = 1000;
let dir: string;
let app: ReturnType<typeof createApp>;
let url: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ff-sync-server-'));
  app = createApp({ dataDir: dir });
  await app.store.addUser('sam', 'sam-password');
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/`;
});

afterAll(async () => {
  await new Promise((r) => app.server.close(r));
  await rm(dir, { recursive: true, force: true });
});

class Device {
  db: Database = emptyDatabase();
  meta: SyncMeta;
  cursor: SyncCursor = EMPTY_CURSOR;
  key!: Uint8Array;
  now = Date.UTC(2026, 10, 28, 9);
  constructor(
    id: string,
    readonly transport: FocusFlowServerTransport,
  ) {
    this.meta = initSyncMeta(this.db, id);
  }
  edit(fn: (db: Database) => Database) {
    this.now += 1000;
    const next = fn(this.db);
    this.meta = recordLocalChanges(this.meta, this.db, next, this.now);
    this.db = next;
  }
  async sync(compactAfter = Infinity) {
    const r = await syncOnce({
      compactAfter,
      transport: this.transport,
      key: this.key,
      cursor: this.cursor,
      read: () => ({ db: this.db, meta: this.meta }),
      apply: (changes) => {
        const m = applyRemoteChanges(this.db, this.meta, changes, (this.now += 10));
        this.db = m.db;
        this.meta = m.meta;
      },
    });
    this.cursor = r.cursor;
  }
}

describe('FocusFlow sync server', () => {
  it('two devices sign in, share an encrypted folder, and converge; the server holds only ciphertext', async () => {
    await expect(serverLogin(url, 'sam', 'wrong', 'x')).rejects.toThrow('Wrong username or password.');
    const tA = new FocusFlowServerTransport(url, await serverLogin(url, 'sam', 'sam-password', 'Laptop'));
    const tB = new FocusFlowServerTransport(url, await serverLogin(url, 'sam', 'sam-password', 'Phone'));
    await tA.init();
    const a = new Device('devA', tA);
    const b = new Device('devB', tB);
    const created = await connect(tA, { create: 'shared secret' }, ITER);
    a.key = created.key;
    // A new device can join with the recovery key alone.
    b.key = (await connect(tB, { recoveryKey: created.recoveryKey! })).key;

    a.edit((db) => ops.createTask(db, { title: 'Renew passport' })[0]);
    await a.sync();
    await b.sync();
    b.edit((db) => ops.createTask(db, { title: 'Book dentist' })[0]);
    await b.sync();
    await a.sync();
    const titles = (db: Database) => Object.values(db.tasks).map((t) => t.title).sort();
    expect(titles(a.db)).toEqual(['Book dentist', 'Renew passport']);
    expect(titles(b.db)).toEqual(titles(a.db));

    const batchDir = join(dir, 'files', 'sam', 'batches');
    const names = await readdir(batchDir);
    // A's and B's task batches, plus B's initial (time-zero, so never winning) settings stamps.
    expect(names.length).toBe(3);
    for (const n of names) expect(await readFile(join(batchDir, n), 'utf8')).not.toMatch(/Renew|Book/);
  });

  it('compaction works against the server: old batches are deleted and a new device starts from the snapshot', async () => {
    const t = new FocusFlowServerTransport(url, await serverLogin(url, 'sam', 'sam-password', 'Tablet'));
    const d = new Device('devT', t);
    d.key = (await connect(t, { passphrase: 'shared secret' })).key;
    await d.sync();
    for (let i = 0; i < 4; i++) {
      d.edit((db) => ops.createTask(db, { title: `Tablet-${i}` })[0]);
      await d.sync(2);
    }
    const names = await t.listBatches();
    expect(names.some((n) => n.endsWith('.ffs'))).toBe(true);
    expect(names.filter((n) => n.endsWith('.ffb')).length).toBeLessThan(4);
    const fresh = new Device('devFresh', t);
    fresh.key = d.key;
    await fresh.sync();
    expect(Object.values(fresh.db.tasks).map((x) => x.title).sort()).toEqual(Object.values(d.db.tasks).map((x) => x.title).sort());
  });

  it('a revoked device gets a clear sign-in error', async () => {
    const t = new FocusFlowServerTransport(url, await serverLogin(url, 'sam', 'sam-password', 'Old phone'));
    await t.init();
    await app.store.revokeDevices('sam');
    const err = await t.init().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect((err as SyncError).message).toMatch(/no longer valid/);
  });
});

describe('account management from the app', () => {
  it('lists devices, signs one out, and changes the password', async () => {
    await app.store.addUser('kim', 'kim-password');
    const laptopToken = await serverLogin(url, 'kim', 'kim-password', 'Laptop');
    const phoneToken = await serverLogin(url, 'kim', 'kim-password', 'Pixel 9');
    const laptop = new ServerAccount(url, laptopToken);

    const info = await laptop.info();
    expect(info.username).toBe('kim');
    expect(info.devices.map((d) => `${d.name}:${d.current}`).sort()).toEqual(['Laptop:true', 'Pixel 9:false']);

    await laptop.signOutDevice(info.devices.find((d) => !d.current)!.id);
    await expect(new ServerAccount(url, phoneToken).info()).rejects.toThrow(/no longer valid/);

    await expect(laptop.changePassword('nope', 'kim-password-2', false)).rejects.toThrow('The current password is wrong.');
    await expect(laptop.changePassword('kim-password', 'short', false)).rejects.toThrow(/at least 8/);
    const tablet = await serverLogin(url, 'kim', 'kim-password', 'Tablet');
    expect(await laptop.changePassword('kim-password', 'kim-password-2', true)).toBe(1);
    await expect(new FocusFlowServerTransport(url, tablet).init()).rejects.toThrow(/no longer valid/);
    await expect(serverLogin(url, 'kim', 'kim-password', 'x')).rejects.toThrow('Wrong username or password.');
    expect(await serverLogin(url, 'kim', 'kim-password-2', 'x')).toBeTruthy();
    // This device stays signed in.
    expect((await laptop.info()).username).toBe('kim');
  });
});
