#!/usr/bin/env node
/**
 * FocusFlow sync server: a small, dependency-free file store for encrypted
 * FocusFlow sync data. It never sees your tasks: devices encrypt everything
 * before upload (see docs/SYNC_DESIGN.md). The one exception is opt-in:
 * with dashboard counts on, devices also send three numbers (Today, Overdue,
 * Flagged) for dashboards such as Homepage, read with a separate token.
 *
 *   node server.mjs serve                     start the server (default)
 *   node server.mjs add-user <name>           create an account (password from stdin)
 *   node server.mjs set-password <name>       change a password (from stdin)
 *   node server.mjs remove-user <name>        delete an account and its data
 *   node server.mjs list-users                list accounts and signed-in devices
 *   node server.mjs revoke-devices <name>     sign out all of an account's devices
 *
 * Environment:
 *   PORT=8787  HOST=0.0.0.0  DATA_DIR=./data
 *   ALLOWED_ORIGINS=*   comma-separated origins allowed to call the API from a
 *                       browser (e.g. https://focusflow.example.com), or *
 *   MAX_BODY_BYTES=20971520
 *   INITIAL_USER=alex   create this account on start if it doesn't exist yet, with
 *   INITIAL_PASSWORD=…  this password (or INITIAL_PASSWORD_FILE=/run/secrets/…).
 *                       An existing account is never changed.
 *   TRUST_PROXY=1       behind a reverse proxy (e.g. the web container's nginx):
 *                       take the client address from the last X-Forwarded-For
 *                       entry, so failed sign-ins are limited per real client
 * Put it behind an HTTPS reverse proxy (e.g. Caddy) for use over the internet.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

const BATCH_NAME = /^[0-9A-Za-z._-]{1,200}\.ff[bs]$/;
const ATTACHMENT_NAME = /^[0-9A-Za-z_-]{1,100}\.ffa$/;
const USER_NAME = /^[a-z0-9][a-z0-9._-]{0,62}$/;

export function config(env = process.env) {
  return {
    port: Number(env.PORT ?? 8787),
    host: env.HOST ?? '0.0.0.0',
    dataDir: resolve(env.DATA_DIR ?? './data'),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
    maxBody: Number(env.MAX_BODY_BYTES ?? 20 * 1024 * 1024),
    trustProxy: ['1', 'true', 'yes'].includes(String(env.TRUST_PROXY ?? '').toLowerCase()),
  };
}

// ------------------------------------------------------------------ account store

const LAST_SEEN_EVERY_MS = 60 * 60 * 1000;
const DEVICE_ID_LENGTH = 16;
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.accountsFile = join(dataDir, 'accounts.json');
    this.queue = Promise.resolve();
  }

  async load() {
    try {
      return JSON.parse(await readFile(this.accountsFile, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return { users: {}, tokens: {} };
      throw e;
    }
  }

  /** Serialises read-modify-write updates of accounts.json. */
  update(fn) {
    const run = this.queue.then(async () => {
      const data = await this.load();
      const result = await fn(data);
      await atomicWrite(this.accountsFile, JSON.stringify(data, null, 2));
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  userDir(user) {
    return join(this.dataDir, 'files', user);
  }

  async addUser(name, password) {
    if (!USER_NAME.test(name)) throw new Error('Usernames are lowercase letters, digits, dot, dash or underscore.');
    if (!password || password.length < 8) throw new Error('Use a password of at least 8 characters.');
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)).toString('hex');
    await this.update((d) => {
      if (d.users[name]) throw new Error(`User ${name} already exists.`);
      d.users[name] = { salt, hash, createdAt: new Date().toISOString() };
    });
    await mkdir(join(this.userDir(name), 'batches'), { recursive: true });
  }

  async setPassword(name, password) {
    if (!password || password.length < 8) throw new Error('Use a password of at least 8 characters.');
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)).toString('hex');
    await this.update((d) => {
      if (!d.users[name]) throw new Error(`No user ${name}.`);
      d.users[name] = { ...d.users[name], salt, hash };
    });
  }

  async removeUser(name) {
    await this.update((d) => {
      if (!d.users[name]) throw new Error(`No user ${name}.`);
      delete d.users[name];
      for (const [k, t] of Object.entries(d.tokens)) if (t.user === name) delete d.tokens[k];
      for (const [k, t] of Object.entries(d.dashboards ?? {})) if (t.user === name) delete d.dashboards[k];
    });
    await rm(this.userDir(name), { recursive: true, force: true });
  }

  async revokeDevices(name) {
    return this.update((d) => {
      let n = 0;
      for (const [k, t] of Object.entries(d.tokens)) {
        if (t.user !== name) continue;
        delete d.tokens[k];
        n++;
      }
      return n;
    });
  }

  async checkPassword(name, password) {
    const u = (await this.load()).users[name];
    // Hash anyway for unknown users, so timing doesn't reveal which usernames exist.
    const salt = u?.salt ?? '00';
    const hash = await scrypt(String(password ?? ''), salt, 64);
    return !!u && timingSafeEqual(hash, Buffer.from(u.hash, 'hex'));
  }

  async issueToken(name, device) {
    const token = randomBytes(32).toString('base64url');
    await this.update((d) => {
      d.tokens[sha256(token)] = { user: name, device: String(device ?? 'device').slice(0, 80), createdAt: new Date().toISOString() };
    });
    return token;
  }

  async userForToken(token) {
    if (!token) return null;
    const key = sha256(token);
    const t = (await this.load()).tokens[key];
    if (!t) return null;
    // "Last used", at most hourly, so requests don't rewrite accounts.json every time.
    const now = Date.now();
    if (!t.lastSeenAt || now - Date.parse(t.lastSeenAt) > LAST_SEEN_EVERY_MS) {
      await this.update((d) => {
        if (d.tokens[key]) d.tokens[key].lastSeenAt = new Date(now).toISOString();
      });
    }
    return t.user;
  }

  /** The devices signed in to an account (newest first). `id` is a prefix of the token's hash, never the token. */
  async devicesOf(name, currentToken) {
    const current = currentToken ? sha256(currentToken) : null;
    return Object.entries((await this.load()).tokens)
      .filter(([, t]) => t.user === name)
      .map(([k, t]) => ({ id: k.slice(0, DEVICE_ID_LENGTH), name: t.device, createdAt: t.createdAt, lastSeenAt: t.lastSeenAt ?? null, current: k === current }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  /** Signs out one device of an account by its id. Returns whether it existed. */
  async revokeDevice(name, id) {
    return this.update((d) => {
      const key = Object.keys(d.tokens).find((k) => k.slice(0, DEVICE_ID_LENGTH) === id && d.tokens[k].user === name);
      if (!key) return false;
      delete d.tokens[key];
      return true;
    });
  }

  /** Signs out every device of an account except the one using `keepToken`. Returns how many. */
  async revokeOtherDevices(name, keepToken) {
    const keep = sha256(keepToken);
    return this.update((d) => {
      let n = 0;
      for (const [k, t] of Object.entries(d.tokens)) {
        if (t.user !== name || k === keep) continue;
        delete d.tokens[k];
        n++;
      }
      return n;
    });
  }

  /** Creates the account from INITIAL_USER / INITIAL_PASSWORD if it doesn't exist. Returns 'created', 'exists' or 'skipped'. */
  async ensureInitialUser(name, password) {
    if (!name) return 'skipped';
    if ((await this.load()).users[name]) return 'exists';
    await this.addUser(name, password);
    return 'created';
  }

  // ---------------------------------------------------------- dashboard
  // Counts for dashboards such as Homepage. The data stays end-to-end
  // encrypted; when the account turns this on, its devices also send a few
  // counts in the clear, readable with a separate read-only token.

  dashboardFile(user) {
    return join(this.userDir(user), 'dashboard.json');
  }

  /** Turns dashboard counts on (or replaces the token). Returns the new read-only token. */
  async createDashboardToken(user) {
    const token = randomBytes(32).toString('base64url');
    await this.update((d) => {
      d.dashboards ??= {};
      for (const [k, t] of Object.entries(d.dashboards)) if (t.user === user) delete d.dashboards[k];
      d.dashboards[sha256(token)] = { user, createdAt: new Date().toISOString() };
    });
    return token;
  }

  /** Turns dashboard counts off: removes the token and the stored counts. */
  async removeDashboard(user) {
    await this.update((d) => {
      for (const [k, t] of Object.entries(d.dashboards ?? {})) if (t.user === user) delete d.dashboards[k];
    });
    await rm(this.dashboardFile(user), { force: true });
  }

  async dashboardEnabled(user) {
    return Object.values((await this.load()).dashboards ?? {}).some((t) => t.user === user);
  }

  async userForDashboardToken(token) {
    if (!token) return null;
    return (await this.load()).dashboards?.[sha256(token)]?.user ?? null;
  }

  /** The stored counts, or null if no device has sent any yet. */
  async dashboardCounts(user) {
    try {
      return JSON.parse(await readFile(this.dashboardFile(user), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async saveDashboardCounts(user, counts) {
    await atomicWrite(this.dashboardFile(user), JSON.stringify({ ...counts, updatedAt: new Date().toISOString() }));
  }

  async revokeToken(token) {
    await this.update((d) => {
      delete d.tokens[sha256(token)];
    });
  }
}

/** The counts a device may publish: small whole numbers only, nothing else. */
export const DASHBOARD_FIELDS = ['today', 'overdue', 'flagged'];

/** The valid counts in a published body, or null if any is missing or not a small whole number. */
export function dashboardCountsFrom(body) {
  const out = {};
  for (const f of DASHBOARD_FIELDS) {
    const n = body?.[f];
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) return null;
    out[f] = n;
  }
  return out;
}

async function atomicWrite(file, body) {
  await mkdir(join(file, '..'), { recursive: true });
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, file);
}

// ------------------------------------------------------------------ HTTP

/** Very small in-memory limiter for failed sign-ins (per client address). */
class LoginLimiter {
  constructor(max = 10, windowMs = 15 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
    this.fails = new Map();
  }
  blocked(key) {
    const f = this.fails.get(key);
    if (!f) return false;
    if (Date.now() - f.first > this.windowMs) {
      this.fails.delete(key);
      return false;
    }
    return f.count >= this.max;
  }
  fail(key) {
    const f = this.fails.get(key);
    if (!f || Date.now() - f.first > this.windowMs) this.fails.set(key, { first: Date.now(), count: 1 });
    else f.count++;
  }
  reset(key) {
    this.fails.delete(key);
  }
}

function readBody(req, max) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error('Too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** The client's address: the socket's, or with a trusted proxy in front, the last X-Forwarded-For entry (the one that proxy added). */
export function clientAddress(req, trustProxy = false) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const last = (Array.isArray(xff) ? xff.join(',') : xff ?? '').split(',').map((s) => s.trim()).filter(Boolean).pop();
    if (last) return last;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function createApp({ dataDir, allowedOrigins = ['*'], maxBody = 20 * 1024 * 1024, trustProxy = false }) {
  const store = new Store(dataDir);
  const limiter = new LoginLimiter();

  const cors = (req, res) => {
    const origin = req.headers.origin;
    if (!origin) return;
    if (allowedOrigins.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
    else if (allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  };

  const send = (res, status, body, type = 'application/json') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  const handler = async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    try {
      if (path === '/v1/health') return send(res, 200, { ok: true });

      // Read-only counts for dashboards, with the dashboard token (not a device token).
      if (path === '/v1/dashboard') {
        if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
        const auth = req.headers.authorization ?? '';
        const owner = await store.userForDashboardToken(auth.startsWith('Bearer ') ? auth.slice(7) : '');
        if (!owner) return send(res, 401, { error: 'Not a dashboard token' });
        const counts = await store.dashboardCounts(owner);
        return counts ? send(res, 200, counts) : send(res, 404, { error: 'No counts yet: open FocusFlow on a device so it syncs.' });
      }

      if (path === '/v1/login' && req.method === 'POST') {
        const who = clientAddress(req, trustProxy);
        if (limiter.blocked(who)) return send(res, 429, { error: 'Too many failed sign-ins. Try again later.' });
        let body;
        try {
          body = JSON.parse(await readBody(req, 10_000));
        } catch {
          return send(res, 400, { error: 'Bad request' });
        }
        if (!(await store.checkPassword(String(body.username ?? ''), body.password))) {
          limiter.fail(who);
          return send(res, 401, { error: 'Wrong username or password' });
        }
        limiter.reset(who);
        return send(res, 200, { token: await store.issueToken(String(body.username), body.device) });
      }

      // Everything else needs a token.
      const auth = req.headers.authorization ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      const user = await store.userForToken(token);
      if (!user) return send(res, 401, { error: 'Not signed in' });

      if (path === '/v1/me') return send(res, 200, { username: user });
      if (path === '/v1/account' && req.method === 'GET') {
        const counts = await store.dashboardCounts(user);
        return send(res, 200, {
          username: user,
          devices: await store.devicesOf(user, token),
          dashboard: { enabled: await store.dashboardEnabled(user), updatedAt: counts?.updatedAt ?? null },
        });
      }
      if (path === '/v1/account/dashboard') {
        if (req.method === 'POST') return send(res, 200, { token: await store.createDashboardToken(user) });
        if (req.method === 'DELETE') {
          await store.removeDashboard(user);
          return send(res, 200, { ok: true });
        }
        return send(res, 405, { error: 'Method not allowed' });
      }
      if (path === '/v1/account/dashboard/counts' && req.method === 'PUT') {
        if (!(await store.dashboardEnabled(user))) return send(res, 409, { error: 'Dashboard counts are off for this account' });
        let counts;
        try {
          counts = dashboardCountsFrom(JSON.parse(await readBody(req, 1_000)));
        } catch (e) {
          if (e.status === 413) throw e;
          counts = null;
        }
        if (!counts) return send(res, 400, { error: 'Bad counts' });
        await store.saveDashboardCounts(user, counts);
        return send(res, 200, { ok: true });
      }
      if (path === '/v1/account/password' && req.method === 'POST') {
        const who = clientAddress(req, trustProxy);
        if (limiter.blocked(who)) return send(res, 429, { error: 'Too many failed attempts. Try again later.' });
        let body;
        try {
          body = JSON.parse(await readBody(req, 10_000));
        } catch {
          return send(res, 400, { error: 'Bad request' });
        }
        if (!(await store.checkPassword(user, body.current))) {
          limiter.fail(who);
          return send(res, 403, { error: 'The current password is wrong' });
        }
        limiter.reset(who);
        const next = String(body.password ?? '');
        if (next.length < 8) return send(res, 400, { error: 'Use a password of at least 8 characters' });
        await store.setPassword(user, next);
        const signedOut = body.signOutOthers ? await store.revokeOtherDevices(user, token) : 0;
        return send(res, 200, { ok: true, signedOut });
      }
      if (path.startsWith('/v1/account/devices/') && req.method === 'DELETE') {
        const id = decodeURIComponent(path.slice('/v1/account/devices/'.length));
        if (!/^[0-9a-f]{16}$/.test(id)) return send(res, 400, { error: 'Bad device id' });
        return (await store.revokeDevice(user, id)) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'No such device' });
      }
      if (path === '/v1/logout' && req.method === 'POST') {
        await store.revokeToken(token);
        return send(res, 200, { ok: true });
      }
      if (path === '/v1/list/batches' && req.method === 'GET') {
        let names = [];
        try {
          names = (await readdir(join(store.userDir(user), 'batches'))).filter((n) => BATCH_NAME.test(n));
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
        return send(res, 200, { names: names.sort() });
      }
      if (path === '/v1/list/files' && req.method === 'GET') {
        let names = [];
        try {
          names = (await readdir(join(store.userDir(user), 'files'))).filter((n) => ATTACHMENT_NAME.test(n));
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
        return send(res, 200, { names: names.sort() });
      }
      if (path.startsWith('/v1/files/')) {
        const rel = decodeURIComponent(path.slice('/v1/files/'.length));
        let file;
        if (rel === 'vault.json') file = join(store.userDir(user), 'vault.json');
        else if (rel.startsWith('batches/') && BATCH_NAME.test(rel.slice(8))) file = join(store.userDir(user), 'batches', rel.slice(8));
        else if (rel.startsWith('files/') && ATTACHMENT_NAME.test(rel.slice(6))) file = join(store.userDir(user), 'files', rel.slice(6));
        else return send(res, 400, { error: 'Bad file name' });
        if (req.method === 'GET') {
          try {
            return send(res, 200, await readFile(file, 'utf8'), 'text/plain; charset=utf-8');
          } catch (e) {
            if (e.code === 'ENOENT') return send(res, 404, { error: 'Not found' });
            throw e;
          }
        }
        if (req.method === 'PUT') {
          await atomicWrite(file, await readBody(req, maxBody));
          return send(res, 201, { ok: true });
        }
        if (req.method === 'DELETE') {
          // Only sync and attachment files can be deleted; the vault stays.
          if (file.endsWith('vault.json')) return send(res, 405, { error: 'Method not allowed' });
          await rm(file, { force: true });
          return send(res, 200, { ok: true });
        }
        return send(res, 405, { error: 'Method not allowed' });
      }
      return send(res, 404, { error: 'Not found' });
    } catch (e) {
      if (e.status === 413) return send(res, 413, { error: 'Too large' });
      console.error(e);
      return send(res, 500, { error: 'Server error' });
    }
  };

  return { store, server: createServer((req, res) => void handler(req, res)) };
}

// ------------------------------------------------------------------ CLI

async function readPassword() {
  if (process.env.FOCUSFLOW_PASSWORD) return process.env.FOCUSFLOW_PASSWORD;
  if (process.stdin.isTTY) process.stderr.write('Password (input is visible; or pipe it in / set FOCUSFLOW_PASSWORD): ');
  const chunks = [];
  for await (const c of process.stdin) {
    chunks.push(c);
    if (process.stdin.isTTY && String(c).includes('\n')) break;
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8').replace(/\r?\n$/, '');
}

/** INITIAL_USER with INITIAL_PASSWORD or INITIAL_PASSWORD_FILE, or null when INITIAL_USER is unset. */
export async function initialUserFromEnv(env = process.env) {
  const name = (env.INITIAL_USER ?? '').trim();
  if (!name) return null;
  let password = env.INITIAL_PASSWORD ?? '';
  if (!password && env.INITIAL_PASSWORD_FILE) password = (await readFile(env.INITIAL_PASSWORD_FILE, 'utf8')).replace(/\r?\n$/, '');
  if (!password) throw new Error('INITIAL_USER is set, but INITIAL_PASSWORD (or INITIAL_PASSWORD_FILE) is empty.');
  return { name, password };
}

async function main(argv) {
  const cfg = config();
  const [cmd = 'serve', name] = argv;
  const store = new Store(cfg.dataDir);
  const need = () => {
    if (!name) throw new Error(`Usage: node server.mjs ${cmd} <username>`);
  };
  switch (cmd) {
    case 'serve': {
      await mkdir(cfg.dataDir, { recursive: true });
      const initial = await initialUserFromEnv();
      if (initial) {
        const outcome = await store.ensureInitialUser(initial.name, initial.password);
        console.log(outcome === 'created' ? `Created account ${initial.name} (INITIAL_USER).` : `Account ${initial.name} already exists; INITIAL_PASSWORD is ignored.`);
      }
      const { server } = createApp(cfg);
      server.listen(cfg.port, cfg.host, () => console.log(`FocusFlow sync server on http://${cfg.host}:${cfg.port} (data: ${cfg.dataDir})`));
      break;
    }
    case 'add-user':
      need();
      await store.addUser(name, await readPassword());
      console.log(`Created ${name}.`);
      break;
    case 'set-password':
      need();
      await store.setPassword(name, await readPassword());
      console.log(`Password changed for ${name}. Existing devices stay signed in; use revoke-devices to sign them out.`);
      break;
    case 'remove-user':
      need();
      await store.removeUser(name);
      console.log(`Removed ${name} and their data.`);
      break;
    case 'revoke-devices':
      need();
      console.log(`Signed out ${await store.revokeDevices(name)} device(s) of ${name}.`);
      break;
    case 'list-users': {
      const d = await store.load();
      for (const [u, info] of Object.entries(d.users)) {
        const devices = Object.values(d.tokens).filter((t) => t.user === u);
        console.log(`${u}  (created ${info.createdAt}; ${devices.length} device(s)${devices.length ? ': ' + devices.map((t) => t.device).join(', ') : ''})`);
      }
      break;
    }
    default:
      throw new Error(`Unknown command ${cmd}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
