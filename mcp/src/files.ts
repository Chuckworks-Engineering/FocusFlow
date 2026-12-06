/**
 * The MCP server's files: its settings (sign-in token or WebDAV password and the unlocked data
 * key) and its replica of the data. Both are private: written with mode 0600 in a 0700 folder, and
 * refused when other users could read them.
 */
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { DeviceState, DeviceStore } from '../../src/agent/device';

export type Connection =
  | { kind: 'server'; url: string; token: string }
  | { kind: 'webdav'; url: string; username: string; password: string };

export interface Config {
  version: 1;
  connection: Connection;
  /** The sync data key (base64), unlocked once at setup. The passphrase itself is never stored. */
  dataKey: string;
  /** How this device appears in FocusFlow ("Changed on …") and in the server's device list. */
  deviceName: string;
}

/** Where the settings and replica live: $FOCUSFLOW_MCP_DIR, or the user's config folder. */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.FOCUSFLOW_MCP_DIR) return env.FOCUSFLOW_MCP_DIR;
  if (process.platform === 'win32') return join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'focusflow-mcp');
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'focusflow-mcp');
}

export const configPath = (dir: string) => join(dir, 'config.json');
const statePath = (dir: string) => join(dir, 'state.json');
const lockPath = (dir: string) => join(dir, 'state.lock');

/** Reads a private JSON file; null if it doesn't exist. Refuses one other users can read (not checked on Windows). */
export async function readPrivateJson<T>(path: string): Promise<T | null> {
  let mode: number;
  try {
    mode = (await stat(path)).mode;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  if (process.platform !== 'win32' && mode & 0o077) {
    throw new Error(`${path} can be read by other users. Restrict it with: chmod 600 "${path}"`);
  }
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

/** Writes a private JSON file atomically (temporary file, then rename). */
export async function writePrivateJson(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
  await rename(tmp, path);
}

export async function loadConfig(dir: string): Promise<Config | null> {
  const c = await readPrivateJson<Config>(configPath(dir));
  if (c && c.version !== 1) throw new Error(`${configPath(dir)} is from a newer version of focusflow-mcp.`);
  return c;
}

export const saveConfig = (dir: string, config: Config) => writePrivateJson(configPath(dir), config);

/** Forgets the replica (after setting up a different sync folder). */
export const removeState = (dir: string) => rm(statePath(dir), { force: true });

/** The replica in `state.json`, shared safely by several server processes through `state.lock`. */
export function fileStore(dir: string): DeviceStore {
  return {
    load: () => readPrivateJson<DeviceState>(statePath(dir)),
    save: (state) => writePrivateJson(statePath(dir), state),
    exclusive: (fn) => withFileLock(lockPath(dir), fn),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** A lock left by a process that has exited (or a very old one) can be taken over. */
async function isStale(path: string, staleMs: number): Promise<boolean> {
  try {
    const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)]);
    const pid = Number(text.trim());
    if (Number.isInteger(pid) && pid > 0 && !alive(pid)) return true;
    return Date.now() - info.mtimeMs > staleMs;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

/** Runs `fn` holding an exclusive lock file (created with O_EXCL, holding this process's id). */
export async function withFileLock<T>(path: string, fn: () => Promise<T>, opts: { waitMs?: number; staleMs?: number } = {}): Promise<T> {
  const waitMs = opts.waitMs ?? 120_000;
  const staleMs = opts.staleMs ?? 600_000;
  const start = Date.now();
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  for (;;) {
    try {
      const h = await open(path, 'wx', 0o600);
      await h.writeFile(String(process.pid));
      await h.close();
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (await isStale(path, staleMs)) {
        await rm(path, { force: true });
        continue;
      }
      if (Date.now() - start > waitMs) throw new Error(`Another focusflow-mcp process has been busy for too long. If none is running, delete ${path}.`);
      await sleep(50 + Math.random() * 100);
    }
  }
  try {
    return await fn();
  } finally {
    await rm(path, { force: true });
  }
}
