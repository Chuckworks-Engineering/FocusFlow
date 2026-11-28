/**
 * Where encrypted sync files live. A sync folder holds:
 *   vault.json           the vault (wrapped keys; no secrets in the clear)
 *   batches/<name>.ffb   encrypted change batches, one per push
 * Every transport implements the same small file interface.
 */

export interface SyncTransport {
  readonly kind: 'webdav' | 'server' | 'memory';
  /** Prepares the folder (creates it if needed) and checks the credentials. */
  init(): Promise<void>;
  /** File contents, or null if it doesn't exist. `path` is "vault.json" or "batches/<name>". */
  getFile(path: string): Promise<string | null>;
  putFile(path: string, body: string): Promise<void>;
  /** Names of all batch files (without the folder). */
  listBatches(): Promise<string[]>;
}

/** A sync failure with a message suitable for showing to the user. */
export class SyncError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

export function httpError(status: number, what: string): SyncError {
  if (status === 401) return new SyncError('The server didn’t accept the username or password.', status);
  if (status === 403) return new SyncError(`The server refused access to ${what}.`, status);
  if (status === 404) return new SyncError(`${what} wasn’t found on the server. Check the address.`, status);
  if (status === 507) return new SyncError('The server is out of storage space.', status);
  return new SyncError(`The server answered ${status} for ${what}.`, status);
}

/** Wraps fetch so network/CORS failures become a readable SyncError. */
export async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new SyncError(
      'Couldn’t reach the server. Check the address and your connection. From a web browser, the server must also allow this site (CORS).',
    );
  }
}

/** UTF-8 safe Basic auth header. */
export function basicAuth(username: string, password: string): string {
  const utf8 = new TextEncoder().encode(`${username}:${password}`);
  let s = '';
  for (const b of utf8) s += String.fromCharCode(b);
  return `Basic ${btoa(s)}`;
}

export const BATCH_SUFFIX = '.ffb';

/** In-memory transport (tests, and a shared "server" between simulated devices). */
export class MemoryTransport implements SyncTransport {
  readonly kind = 'memory' as const;
  constructor(readonly files: Map<string, string> = new Map()) {}
  async init() {}
  async getFile(path: string) {
    return this.files.get(path) ?? null;
  }
  async putFile(path: string, body: string) {
    this.files.set(path, body);
  }
  async listBatches() {
    return [...this.files.keys()].filter((k) => k.startsWith('batches/')).map((k) => k.slice('batches/'.length));
  }
}
