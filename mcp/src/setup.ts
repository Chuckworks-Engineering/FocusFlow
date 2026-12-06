/**
 * `focusflow-mcp setup`: signs in as a new device, unlocks the sync vault once, and saves what the
 * server needs (a revocable device token or WebDAV app password, and the data key). The account
 * password and the sync passphrase are never saved.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { toBase64 } from '../../src/domain/sync/bytes';
import { connect } from '../../src/sync/engine';
import { ServerAccount, serverLogin } from '../../src/sync/serverClient';
import { openDevice, transportFor } from './connect';
import { type Config, type Connection, configPath, loadConfig, removeState, saveConfig } from './files';

export interface Prompter {
  ask(question: string, fallback?: string): Promise<string>;
  /** Asks without echoing what is typed. */
  secret(question: string): Promise<string>;
  say(text: string): void;
  close(): void;
}

/** Prompts on the terminal (or reads answers line by line from a pipe). */
export function terminalPrompter(): Prompter {
  let muted = false;
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const tty = !!process.stdin.isTTY;
  const rl = createInterface({ input: process.stdin, output: out, terminal: tty });
  const lines = rl[Symbol.asyncIterator]();
  const next = async () => {
    const r = await lines.next();
    if (r.done) throw new Error('Setup cancelled.');
    return r.value.trim();
  };
  return {
    async ask(question, fallback) {
      process.stdout.write(fallback ? `${question} [${fallback}]: ` : `${question}: `);
      return (await next()) || fallback || '';
    },
    async secret(question) {
      process.stdout.write(`${question}: `);
      muted = true;
      try {
        return await next();
      } finally {
        muted = false;
        if (tty) process.stdout.write('\n');
      }
    },
    say: (text) => process.stdout.write(`${text}\n`),
    close: () => rl.close(),
  };
}

const DEFAULT_NAME = 'AI assistant (MCP)';

async function required(p: Prompter, ask: () => Promise<string>, what: string): Promise<string> {
  for (let i = 0; i < 3; i++) {
    const v = await ask();
    if (v) return v;
    p.say(`Please enter ${what}.`);
  }
  throw new Error(`No ${what} given.`);
}

function warnIfInsecure(p: Prompter, url: string) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) {
      p.say('Warning: this address uses http://, so your sign-in travels unencrypted. Your FocusFlow data itself stays end-to-end encrypted.');
    }
  } catch {
    throw new Error(`“${url}” isn’t a web address (e.g. https://sync.example.com).`);
  }
}

/** Runs the setup conversation and returns the saved settings. */
export async function setup(dir: string, p: Prompter): Promise<Config> {
  const existing = await loadConfig(dir).catch(() => null);
  if (existing) {
    const again = await p.ask(`focusflow-mcp is already set up (${existing.deviceName}). Set it up again? (y/N)`, 'n');
    if (!/^y/i.test(again)) throw new Error('Kept the existing setup.');
  }

  p.say('How does FocusFlow sync?\n  1) FocusFlow sync server\n  2) WebDAV folder');
  const kind = (await p.ask('Choose 1 or 2', '1')) === '2' ? 'webdav' : 'server';
  const deviceName = await p.ask('Name for this device (shown in FocusFlow and in your server’s device list)', DEFAULT_NAME);

  let connection: Connection;
  /** Undoes the sign-in if a later step fails, so no unused device token is left on the server. */
  let signOut = async () => {};
  if (kind === 'server') {
    const url = await required(p, () => p.ask('Server address (as on FocusFlow’s Sync screen)'), 'the server address');
    warnIfInsecure(p, url);
    const username = await required(p, () => p.ask('Username'), 'your username');
    const password = await required(p, () => p.secret('Password (not saved)'), 'your password');
    const token = await serverLogin(url, username, password, deviceName);
    connection = { kind, url, token };
    signOut = async () => {
      const account = new ServerAccount(url, token);
      const me = (await account.info()).devices.find((d) => d.current);
      if (me) await account.signOutDevice(me.id);
    };
  } else {
    const url = await required(p, () => p.ask('WebDAV folder address (as on FocusFlow’s Sync screen)'), 'the folder address');
    warnIfInsecure(p, url);
    const username = await required(p, () => p.ask('Username'), 'your username');
    const password = await required(p, () => p.secret('App password (saved; prefer an app-specific password you can revoke)'), 'the password');
    connection = { kind, url, username, password };
  }

  try {
    const transport = transportFor(connection);
    const secret = await required(p, () => p.secret('Sync passphrase or recovery key (not saved)'), 'the passphrase');
    const key = await connect(transport, { passphrase: secret }).catch(async (e: unknown) => {
      // A recovery key is accepted too; report the passphrase error if it isn't one either.
      try {
        return await connect(transport, { recoveryKey: secret });
      } catch {
        throw e;
      }
    });
    const config: Config = { version: 1, connection, dataKey: toBase64(key.key), deviceName };
    await removeState(dir);
    await saveConfig(dir, config);
    const device = await openDevice(dir, config);
    const db = device.db;
    p.say(`\nConnected as “${deviceName}”. ${Object.keys(db.tasks).length} actions and ${Object.keys(db.projects).length} projects synced.`);
    p.say(`Settings saved in ${configPath(dir)} (readable only by you).`);
    return config;
  } catch (e) {
    await signOut().catch(() => undefined);
    throw e;
  }
}
