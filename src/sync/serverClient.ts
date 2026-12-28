/**
 * Transport for the self-hosted FocusFlow sync server (see /server).
 * Signs in with username + password once to get a revocable token.
 */
import type { DashboardCounts } from '../domain/perspectives';
import { AttachmentsUnsupported, httpError, isAttachmentFile, isSyncFile, request, SyncError, type SyncTransport } from './transport';

export async function serverLogin(serverUrl: string, username: string, password: string, deviceName: string): Promise<string> {
  const res = await request(`${serverUrl.replace(/\/+$/, '')}/v1/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, device: deviceName }),
  });
  if (res.status === 401) throw new SyncError('Wrong username or password.', 401);
  if (!res.ok) throw httpError(res.status, 'sign-in');
  const body = (await res.json()) as { token?: string };
  if (!body.token) throw new SyncError('The server didn’t return a sign-in token.');
  return body.token;
}

/** A device signed in to a FocusFlow server account. */
export interface ServerDevice {
  /** Not the token: a short prefix of its hash, for signing the device out. */
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  /** This device. */
  current: boolean;
}

/** Dashboard counts for the account (absent from servers before them). */
export interface DashboardState {
  enabled: boolean;
  /** When a device last sent counts, or null. */
  updatedAt: string | null;
}

export interface AccountInfo {
  username: string;
  devices: ServerDevice[];
  dashboard?: DashboardState;
}

/** Account management for the signed-in account (needs a server with account management; older ones answer 404). */
export class ServerAccount {
  private readonly base: string;
  constructor(
    serverUrl: string,
    private readonly token: string,
  ) {
    this.base = serverUrl.replace(/\/+$/, '');
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await request(`${this.base}${path}`, { ...init, headers: { Authorization: `Bearer ${this.token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) } });
    if (res.status === 401) throw new SyncError('This device’s sign-in is no longer valid. Sign in again.', 401);
    // Servers from before account management don't know these endpoints.
    if (res.status === 404 && path === '/v1/account') throw new SyncError('This sync server can’t manage accounts from the app yet. Update the FocusFlow server.', 404);
    return res;
  }

  async info(): Promise<AccountInfo> {
    const res = await this.call('/v1/account');
    if (!res.ok) throw httpError(res.status, 'the account');
    return (await res.json()) as AccountInfo;
  }

  /** Turns dashboard counts on for the account, or replaces the token. Returns the new read-only dashboard token. */
  async enableDashboard(): Promise<string> {
    const res = await this.call('/v1/account/dashboard', { method: 'POST' });
    if (res.status === 404) throw new SyncError('This sync server doesn’t have dashboard counts yet. Update the FocusFlow server.', 404);
    if (!res.ok) throw httpError(res.status, 'dashboard counts');
    const token = ((await res.json()) as { token?: string }).token;
    if (!token) throw new SyncError('The server didn’t return a dashboard token.');
    return token;
  }

  /** Turns dashboard counts off: the server forgets the token and the counts. */
  async disableDashboard(): Promise<void> {
    const res = await this.call('/v1/account/dashboard', { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw httpError(res.status, 'dashboard counts');
  }

  /** Sends this device's counts. Returns false if dashboard counts are off for the account (or the server doesn't have them). */
  async publishDashboard(counts: DashboardCounts): Promise<boolean> {
    const res = await this.call('/v1/account/dashboard/counts', { method: 'PUT', body: JSON.stringify(counts) });
    if (res.status === 409 || res.status === 404) return false;
    if (!res.ok) throw httpError(res.status, 'dashboard counts');
    return true;
  }

  /** Changes the account's password. Returns how many other devices were signed out. */
  async changePassword(current: string, password: string, signOutOthers: boolean): Promise<number> {
    const res = await this.call('/v1/account/password', { method: 'POST', body: JSON.stringify({ current, password, signOutOthers }) });
    if (res.status === 403) throw new SyncError('The current password is wrong.', 403);
    if (res.status === 400) throw new SyncError('Use a new password of at least 8 characters.', 400);
    if (res.status === 429) throw new SyncError('Too many wrong passwords. Try again later.', 429);
    if (!res.ok) throw httpError(res.status, 'the password change');
    return ((await res.json()) as { signedOut?: number }).signedOut ?? 0;
  }

  async signOutDevice(id: string): Promise<void> {
    const res = await this.call(`/v1/account/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw httpError(res.status, 'signing out the device');
  }
}

export class FocusFlowServerTransport implements SyncTransport {
  readonly kind = 'server' as const;
  private readonly base: string;

  constructor(
    serverUrl: string,
    private readonly token: string,
  ) {
    this.base = serverUrl.replace(/\/+$/, '');
  }

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.token}`, ...extra };
  }

  private fileUrl(path: string) {
    return `${this.base}/v1/files/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  async init() {
    const res = await request(`${this.base}/v1/me`, { headers: this.headers() });
    if (res.status === 401) throw new SyncError('This device’s sign-in is no longer valid. Sign in again.', 401);
    if (!res.ok) throw httpError(res.status, 'the account');
  }

  async getFile(path: string) {
    const res = await request(this.fileUrl(path), { headers: this.headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw httpError(res.status, path);
    return res.text();
  }

  async putFile(path: string, body: string) {
    const res = await request(this.fileUrl(path), { method: 'PUT', headers: this.headers({ 'Content-Type': 'text/plain; charset=utf-8' }), body });
    if (!res.ok) throw httpError(res.status, path);
  }

  async listBatches() {
    const res = await request(`${this.base}/v1/list/batches`, { headers: this.headers() });
    if (!res.ok) throw httpError(res.status, 'the batch list');
    const body = (await res.json()) as { names?: string[] };
    return (body.names ?? []).filter(isSyncFile);
  }

  async listAttachments() {
    const res = await request(`${this.base}/v1/list/files`, { headers: this.headers() });
    // Servers from before attachments answer 404 for the unknown endpoint.
    if (res.status === 404) throw new AttachmentsUnsupported();
    if (!res.ok) throw httpError(res.status, 'the attachment list');
    const body = (await res.json()) as { names?: string[] };
    return (body.names ?? []).filter(isAttachmentFile);
  }

  async deleteFile(path: string) {
    const res = await request(this.fileUrl(path), { method: 'DELETE', headers: this.headers() });
    if (res.status === 404 || res.ok) return;
    throw httpError(res.status, path);
  }
}
