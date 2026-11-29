/**
 * Transport for the self-hosted FocusFlow sync server (see /server).
 * Signs in with username + password once to get a revocable token.
 */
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
