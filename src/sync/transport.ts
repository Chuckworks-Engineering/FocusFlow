/**
 * Where encrypted sync files live. A sync folder holds:
 *   vault.json           the vault (wrapped keys; no secrets in the clear)
 *   batches/<name>.ffb   encrypted change batches, one per push
 *   batches/<name>.ffs   encrypted snapshots of the whole state (compaction)
 *   files/<id>.ffa       encrypted attachment files
 * Every transport implements the same small file interface.
 */
import { toBase64, utf8Encode } from '../domain/sync/bytes';
import { currentNetworkContext, unreachableMessage } from './networkErrors';

export interface SyncTransport {
  readonly kind: 'webdav' | 'server' | 'memory';
  /** Prepares the folder (creates it if needed) and checks the credentials. */
  init(): Promise<void>;
  /** File contents, or null if it doesn't exist. `path` is "vault.json" or "batches/<name>". */
  getFile(path: string): Promise<string | null>;
  /** `path` is also "files/<id>.ffa" for attachments. */
  putFile(path: string, body: string): Promise<void>;
  /** Names of all batch and snapshot files (without the folder). */
  listBatches(): Promise<string[]>;
  /** Names of the attachment files in files/. Throws AttachmentsUnsupported if the server can't store them. */
  listAttachments(): Promise<string[]>;
  /** Removes a file; succeeds if it's already gone. Used to clean up after a snapshot. */
  deleteFile(path: string): Promise<void>;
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

/** The sync server is an older version without attachment storage. */
export class AttachmentsUnsupported extends SyncError {
  constructor() {
    super('This sync server can’t store attachments yet. Update the FocusFlow server to sync them.');
    this.name = 'AttachmentsUnsupported';
  }
}

export function httpError(status: number, what: string): SyncError {
  if (status === 401) return new SyncError('The server didn’t accept the username or password.', status);
  if (status === 403) return new SyncError(`The server refused access to ${what}.`, status);
  if (status === 404) return new SyncError(`${what} wasn’t found on the server. Check the address.`, status);
  if (status === 507) return new SyncError('The server is out of storage space.', status);
  if (status === 502 || status === 503 || status === 504)
    return new SyncError(
      `The server’s proxy couldn’t reach the sync service (${status}). With the FocusFlow Docker setup, check that the sync container is running and that the web container can reach it.`,
      status,
    );
  return new SyncError(`The server answered ${status} for ${what}.`, status);
}

/** Wraps fetch so network/CORS failures become a readable SyncError. */
export async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new SyncError(unreachableMessage(url, currentNetworkContext()));
  }
}

/** UTF-8 safe Basic auth header. */
export function basicAuth(username: string, password: string): string {
  return `Basic ${toBase64(utf8Encode(`${username}:${password}`))}`;
}

export const BATCH_SUFFIX = '.ffb';
export const SNAPSHOT_SUFFIX = '.ffs';
/** True for the files sync keeps in batches/. */
export const isSyncFile = (name: string) => name.endsWith(BATCH_SUFFIX) || name.endsWith(SNAPSHOT_SUFFIX);
export const ATTACHMENT_FILE_SUFFIX = '.ffa';
export const isAttachmentFile = (name: string) => name.endsWith(ATTACHMENT_FILE_SUFFIX);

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
  async listAttachments() {
    return [...this.files.keys()].filter((k) => k.startsWith('files/')).map((k) => k.slice('files/'.length));
  }
  async deleteFile(path: string) {
    this.files.delete(path);
  }
}
