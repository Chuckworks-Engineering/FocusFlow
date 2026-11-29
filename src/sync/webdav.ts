/**
 * WebDAV transport (Nextcloud, ownCloud, Apache mod_dav, etc.).
 *
 * `folderUrl` is the sync folder itself, e.g. for Nextcloud:
 *   https://cloud.example.com/remote.php/dav/files/<user>/FocusFlow
 * Use an app password (Nextcloud: Settings → Security → Devices & sessions).
 * From a web browser the server must allow this site via CORS.
 */
import { basicAuth, httpError, isAttachmentFile, isSyncFile, request, SyncError, type SyncTransport } from './transport';

/** Extracts <href> values from a PROPFIND multistatus response (any namespace prefix). */
export function parsePropfindHrefs(xml: string): string[] {
  const out: string[] = [];
  const re = /<(?:[A-Za-z0-9_-]+:)?href>\s*([^<]+?)\s*<\/(?:[A-Za-z0-9_-]+:)?href>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}

export class WebDavTransport implements SyncTransport {
  readonly kind = 'webdav' as const;
  private readonly base: string;
  private readonly auth: string;

  constructor(folderUrl: string, username: string, password: string) {
    this.base = folderUrl.replace(/\/+$/, '');
    this.auth = basicAuth(username, password);
  }

  private url(path = ''): string {
    return path ? `${this.base}/${path.split('/').map(encodeURIComponent).join('/')}` : `${this.base}/`;
  }

  private async mkcol(url: string) {
    const res = await request(url, { method: 'MKCOL', headers: { Authorization: this.auth } });
    // 201 created; 405 already exists (some servers send 409/301 variants for existing collections).
    if (res.status === 201 || res.status === 405) return;
    if (res.status === 401) throw httpError(401, 'the folder');
    if (res.status === 409) throw new SyncError('The parent folder doesn’t exist on the WebDAV server. Check the address.', 409);
    if (!res.ok) throw httpError(res.status, 'the folder');
  }

  async init() {
    // PROPFIND first: checks credentials and whether the folder exists.
    const res = await request(this.url(), { method: 'PROPFIND', headers: { Authorization: this.auth, Depth: '0' } });
    if (res.status === 401) throw httpError(401, 'the folder');
    if (res.status === 404) await this.mkcol(this.url());
    else if (!res.ok && res.status !== 207) throw httpError(res.status, 'the folder');
    await this.mkcol(this.url('batches') + '/');
  }

  async getFile(path: string) {
    const res = await request(this.url(path), { method: 'GET', headers: { Authorization: this.auth } });
    if (res.status === 404) return null;
    if (!res.ok) throw httpError(res.status, path);
    return res.text();
  }

  private filesDirReady = false;

  async putFile(path: string, body: string) {
    if (path.startsWith('files/') && !this.filesDirReady) {
      await this.mkcol(this.url('files') + '/');
      this.filesDirReady = true;
    }
    const res = await request(this.url(path), {
      method: 'PUT',
      headers: { Authorization: this.auth, 'Content-Type': 'text/plain; charset=utf-8' },
      body,
    });
    if (!res.ok) throw httpError(res.status, path);
  }

  async listBatches() {
    const res = await request(this.url('batches') + '/', {
      method: 'PROPFIND',
      headers: { Authorization: this.auth, Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
    });
    if (res.status === 404) return [];
    if (!res.ok && res.status !== 207) throw httpError(res.status, 'the batch list');
    return parsePropfindHrefs(await res.text())
      .map((href) => decodeURIComponent(href.replace(/\/+$/, '').split('/').pop() ?? ''))
      .filter(isSyncFile);
  }

  async listAttachments() {
    const res = await request(this.url('files') + '/', {
      method: 'PROPFIND',
      headers: { Authorization: this.auth, Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
    });
    if (res.status === 404) return [];
    if (!res.ok && res.status !== 207) throw httpError(res.status, 'the attachment list');
    this.filesDirReady = true;
    return parsePropfindHrefs(await res.text())
      .map((href) => decodeURIComponent(href.replace(/\/+$/, '').split('/').pop() ?? ''))
      .filter(isAttachmentFile);
  }

  async deleteFile(path: string) {
    const res = await request(this.url(path), { method: 'DELETE', headers: { Authorization: this.auth } });
    if (res.status === 404 || res.ok) return;
    throw httpError(res.status, path);
  }
}
