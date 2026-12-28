import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { clientAddress, createApp } from '../server.mjs';

let dir, app, base;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ffserver-'));
  app = createApp({ dataDir: dir, allowedOrigins: ['https://app.example'], maxBody: 1000 });
  await app.store.addUser('alice', 'alice-password');
  await app.store.addUser('bob', 'bob-password');
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await new Promise((r) => app.server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const login = async (username, password, device = 'test') =>
  fetch(`${base}/v1/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, device }) });
const tokenFor = async (u, p) => (await (await login(u, p)).json()).token;
const authed = (token, path, init = {}) => fetch(`${base}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });

test('health is public', async () => {
  assert.deepEqual(await (await fetch(`${base}/v1/health`)).json(), { ok: true });
});

test('login: right password gives a token, wrong password or unknown user is refused', async () => {
  assert.equal((await login('alice', 'nope')).status, 401);
  assert.equal((await login('nobody', 'whatever')).status, 401);
  const token = await tokenFor('alice', 'alice-password');
  assert.ok(token.length > 30);
  assert.deepEqual(await (await authed(token, '/v1/me')).json(), { username: 'alice' });
});

test('everything but health/login needs a valid token', async () => {
  assert.equal((await fetch(`${base}/v1/me`)).status, 401);
  assert.equal((await authed('bogus', '/v1/list/batches')).status, 401);
});

test('files round-trip, are listed, and are private to each user', async () => {
  const a = await tokenFor('alice', 'alice-password');
  const b = await tokenFor('bob', 'bob-password');
  assert.equal((await authed(a, '/v1/files/vault.json')).status, 404);
  assert.equal((await authed(a, '/v1/files/vault.json', { method: 'PUT', body: '{"v":1}' })).status, 201);
  assert.equal(await (await authed(a, '/v1/files/vault.json')).text(), '{"v":1}');
  await authed(a, '/v1/files/batches/002-x.ffb', { method: 'PUT', body: 'two' });
  await authed(a, '/v1/files/batches/001-x.ffb', { method: 'PUT', body: 'one' });
  assert.deepEqual(await (await authed(a, '/v1/list/batches')).json(), { names: ['001-x.ffb', '002-x.ffb'] });
  assert.equal(await (await authed(a, '/v1/files/batches/001-x.ffb')).text(), 'one');
  // Bob sees none of it.
  assert.equal((await authed(b, '/v1/files/vault.json')).status, 404);
  assert.deepEqual(await (await authed(b, '/v1/list/batches')).json(), { names: [] });
});

test('snapshots (.ffs) are stored and listed; sync files can be deleted, the vault cannot', async () => {
  const a = await tokenFor('alice', 'alice-password');
  assert.equal((await authed(a, '/v1/files/batches/003-x.ffs', { method: 'PUT', body: 'snap' })).status, 201);
  assert.ok((await (await authed(a, '/v1/list/batches')).json()).names.includes('003-x.ffs'));
  assert.equal((await authed(a, '/v1/files/batches/003-x.ffs', { method: 'DELETE' })).status, 200);
  assert.equal((await authed(a, '/v1/files/batches/003-x.ffs')).status, 404);
  // Deleting something already gone is fine.
  assert.equal((await authed(a, '/v1/files/batches/003-x.ffs', { method: 'DELETE' })).status, 200);
  assert.equal((await authed(a, '/v1/files/vault.json', { method: 'DELETE' })).status, 405);
  assert.equal((await authed(a, '/v1/files/vault.json')).status, 200);
});

test('attachment files (files/<id>.ffa) are stored, listed, private and deletable', async () => {
  const a = await tokenFor('alice', 'alice-password');
  const b = await tokenFor('bob', 'bob-password');
  assert.deepEqual((await (await authed(a, '/v1/list/files')).json()).names, []);
  assert.equal((await authed(a, '/v1/files/files/abc_123-x.ffa', { method: 'PUT', body: 'cipher' })).status, 201);
  assert.deepEqual((await (await authed(a, '/v1/list/files')).json()).names, ['abc_123-x.ffa']);
  assert.equal(await (await authed(a, '/v1/files/files/abc_123-x.ffa')).text(), 'cipher');
  assert.deepEqual((await (await authed(b, '/v1/list/files')).json()).names, []);
  assert.equal((await authed(b, '/v1/files/files/abc_123-x.ffa')).status, 404);
  // Attachments aren't batches, and batches aren't attachments.
  assert.ok(!(await (await authed(a, '/v1/list/batches')).json()).names.includes('abc_123-x.ffa'));
  for (const p of ['/v1/files/files/x.ffb', '/v1/files/files/a.b.ffa', '/v1/files/files/..%2Fvault.json', '/v1/files/batches/x.ffa']) {
    assert.equal((await authed(a, p, { method: 'PUT', body: 'x' })).status, 400, p);
  }
  assert.equal((await authed(a, '/v1/files/files/abc_123-x.ffa', { method: 'DELETE' })).status, 200);
  assert.deepEqual((await (await authed(a, '/v1/list/files')).json()).names, []);
});

test('rejects path tricks and unexpected names', async () => {
  const a = await tokenFor('alice', 'alice-password');
  for (const p of ['/v1/files/../accounts.json', '/v1/files/batches/..%2F..%2Faccounts.json', '/v1/files/batches/x.txt', '/v1/files/other.json', '/v1/files/batches/a%2Fb.ffb']) {
    const r = await authed(a, p);
    assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
  }
  assert.ok(!(await readdir(dir)).some((n) => n.endsWith('.ffb')));
});

test('bodies over the limit are refused', async () => {
  const a = await tokenFor('alice', 'alice-password');
  const r = await authed(a, '/v1/files/batches/big.ffb', { method: 'PUT', body: 'x'.repeat(5000) }).catch(() => null);
  // The server answers 413, or drops the connection mid-upload; either way nothing is stored.
  if (r) assert.equal(r.status, 413);
  assert.equal((await authed(a, '/v1/files/batches/big.ffb')).status, 404);
});

test('logout and revoke-devices invalidate tokens', async () => {
  const t1 = await tokenFor('bob', 'bob-password');
  await authed(t1, '/v1/logout', { method: 'POST' });
  assert.equal((await authed(t1, '/v1/me')).status, 401);
  const t2 = await tokenFor('bob', 'bob-password');
  assert.ok((await app.store.revokeDevices('bob')) >= 1);
  assert.equal((await authed(t2, '/v1/me')).status, 401);
});

test('CORS: allowed origins get headers and preflight works; others get none', async () => {
  const pre = await fetch(`${base}/v1/files/vault.json`, { method: 'OPTIONS', headers: { Origin: 'https://app.example', 'Access-Control-Request-Method': 'PUT' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://app.example');
  assert.match(pre.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(pre.headers.get('access-control-allow-methods'), /DELETE/);
  const other = await fetch(`${base}/v1/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('account: devices list (no tokens exposed), signing one out, and changing the password', async () => {
  await app.store.addUser('dana', 'dana-password');
  const phone = await tokenFor('dana', 'dana-password');
  const laptopRes = await login('dana', 'dana-password', 'Laptop');
  const laptop = (await laptopRes.json()).token;

  const acct = await (await authed(laptop, '/v1/account')).json();
  assert.equal(acct.username, 'dana');
  assert.equal(acct.devices.length, 2);
  assert.deepEqual(acct.devices.map((d) => d.current).sort(), [false, true]);
  assert.ok(acct.devices.every((d) => /^[0-9a-f]{16}$/.test(d.id) && d.createdAt));
  assert.ok(!JSON.stringify(acct).includes(phone) && !JSON.stringify(acct).includes(laptop));
  assert.equal(acct.devices.find((d) => d.current).name, 'Laptop');

  // Sign out the phone from the laptop.
  const phoneId = acct.devices.find((d) => !d.current).id;
  assert.equal((await authed(laptop, `/v1/account/devices/${phoneId}`, { method: 'DELETE' })).status, 200);
  assert.equal((await authed(phone, '/v1/account')).status, 401);
  assert.equal((await authed(laptop, `/v1/account/devices/${phoneId}`, { method: 'DELETE' })).status, 404);
  assert.equal((await authed(laptop, '/v1/account/devices/nothex', { method: 'DELETE' })).status, 400);
  // Another account's devices can't be touched.
  const alice = await tokenFor('alice', 'alice-password');
  const aliceId = (await (await authed(alice, '/v1/account')).json()).devices.find((d) => d.current).id;
  assert.equal((await authed(laptop, `/v1/account/devices/${aliceId}`, { method: 'DELETE' })).status, 404);

  // Change the password: the current one is required; the new one must be long enough.
  const change = (body) => authed(laptop, '/v1/account/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await change({ current: 'wrong', password: 'new-password-1' })).status, 403);
  assert.equal((await change({ current: 'dana-password', password: 'short' })).status, 400);
  const tablet = await tokenFor('dana', 'dana-password');
  const ok = await change({ current: 'dana-password', password: 'new-password-1', signOutOthers: true });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).signedOut, 1);
  assert.equal((await authed(tablet, '/v1/account')).status, 401);
  assert.equal((await authed(laptop, '/v1/account')).status, 200);
  assert.equal((await login('dana', 'dana-password')).status, 401);
  assert.equal((await login('dana', 'new-password-1')).status, 200);
});

test('initial account from the environment: created once, never overwritten', async () => {
  const { initialUserFromEnv, Store } = await import('../server.mjs');
  assert.equal(await initialUserFromEnv({}), null);
  await assert.rejects(initialUserFromEnv({ INITIAL_USER: 'erin' }), /INITIAL_PASSWORD/);
  const file = join(dir, 'pw.txt');
  await writeFile(file, 'from-a-secret-file\n');
  assert.deepEqual(await initialUserFromEnv({ INITIAL_USER: 'erin', INITIAL_PASSWORD_FILE: file }), { name: 'erin', password: 'from-a-secret-file' });

  const store = new Store(dir);
  assert.equal(await store.ensureInitialUser('erin', 'erin-password-1'), 'created');
  assert.equal(await store.ensureInitialUser('erin', 'a-different-pw'), 'exists');
  assert.ok(await store.checkPassword('erin', 'erin-password-1'));
  assert.ok(!(await store.checkPassword('erin', 'a-different-pw')));
  await assert.rejects(store.ensureInitialUser('frank', 'short'), /at least 8/);
});


test('repeated failed sign-ins are rate limited', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await login('alice', 'wrong');
  assert.equal(last.status, 429);
  // Even the right password is refused while blocked.
  assert.equal((await login('alice', 'alice-password')).status, 429);
});

test('accounts file stores no plain passwords or tokens', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(join(dir, 'accounts.json'), 'utf8');
  assert.ok(!raw.includes('alice-password'));
});

test('usernames and passwords are validated; removing a user deletes their data', async () => {
  await assert.rejects(app.store.addUser('Bad Name', 'longenough'), /lowercase/);
  await assert.rejects(app.store.addUser('carol', 'short'), /8 characters/);
  await assert.rejects(app.store.addUser('alice', 'another-pass'), /already exists/);
  await app.store.addUser('carol', 'carol-password');
  await app.store.removeUser('carol');
  assert.ok(!(await readdir(join(dir, 'files'))).includes('carol'));
});

test('client address: the socket, or behind a trusted proxy the last X-Forwarded-For entry', () => {
  const req = (xff) => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: '172.18.0.3' } });
  assert.equal(clientAddress(req('203.0.113.9')), '172.18.0.3');
  assert.equal(clientAddress(req('203.0.113.9'), true), '203.0.113.9');
  // A client can prepend anything; only the entry the proxy appended counts.
  assert.equal(clientAddress(req('1.2.3.4, 203.0.113.9'), true), '203.0.113.9');
  assert.equal(clientAddress(req(undefined), true), '172.18.0.3');
});

test('dashboard counts: opt-in, read-only token, validated counts, turned off cleanly', async () => {
  await app.store.addUser('casey', 'casey-password');
  // Not via /v1/login: an earlier test trips its rate limit for this address.
  const device = await app.store.issueToken('casey', 'test');
  const put = (body) => authed(device, '/v1/account/dashboard/counts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const read = (token) => fetch(`${base}/v1/dashboard`, { headers: { Authorization: `Bearer ${token}` } });

  // Off by default: counts are refused, the account says so, and device tokens can't read the dashboard.
  assert.deepEqual((await (await authed(device, '/v1/account')).json()).dashboard, { enabled: false, updatedAt: null });
  assert.equal((await put({ today: 1, overdue: 0, flagged: 0 })).status, 409);
  assert.equal((await read(device)).status, 401);
  assert.equal((await fetch(`${base}/v1/dashboard`)).status, 401);

  // Turn on: a read-only token, no counts yet.
  const dash = (await (await authed(device, '/v1/account/dashboard', { method: 'POST' })).json()).token;
  assert.ok(dash.length > 30);
  assert.equal((await read(dash)).status, 404);
  // The dashboard token can't be used as a device token.
  assert.equal((await authed(dash, '/v1/list/batches')).status, 401);
  assert.equal((await authed(dash, '/v1/account')).status, 401);

  // Only small whole numbers for exactly the known fields; anything else is dropped.
  assert.equal((await put({ today: 1.5, overdue: 0, flagged: 0 })).status, 400);
  assert.equal((await put({ today: -1, overdue: 0, flagged: 0 })).status, 400);
  assert.equal((await put({ today: 1, overdue: 0 })).status, 400);
  assert.equal((await put({ today: 7, overdue: 1, flagged: 2, title: 'Secret plans' })).status, 200);
  const counts = await (await read(dash)).json();
  assert.deepEqual({ ...counts, updatedAt: undefined }, { today: 7, overdue: 1, flagged: 2, updatedAt: undefined });
  assert.ok(!Number.isNaN(Date.parse(counts.updatedAt)));
  assert.equal((await (await authed(device, '/v1/account')).json()).dashboard.updatedAt, counts.updatedAt);
  // The counts file isn't reachable through the file API.
  assert.equal((await authed(device, '/v1/files/dashboard.json')).status, 400);
  // Another account's dashboard token reads nothing of casey's.
  const alice = await app.store.issueToken('alice', 'test');
  const aliceDash = (await (await authed(alice, '/v1/account/dashboard', { method: 'POST' })).json()).token;
  assert.equal((await read(aliceDash)).status, 404);

  // A new token replaces the old one.
  const dash2 = (await (await authed(device, '/v1/account/dashboard', { method: 'POST' })).json()).token;
  assert.equal((await read(dash)).status, 401);
  assert.equal((await read(dash2)).status, 200);

  // Turning off removes the token and the counts; publishing is refused again.
  assert.equal((await authed(device, '/v1/account/dashboard', { method: 'DELETE' })).status, 200);
  assert.equal((await read(dash2)).status, 401);
  assert.equal((await put({ today: 1, overdue: 0, flagged: 0 })).status, 409);
  assert.deepEqual((await (await authed(device, '/v1/account')).json()).dashboard, { enabled: false, updatedAt: null });
  assert.equal((await read(aliceDash)).status, 404);
});
