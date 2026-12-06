import { describe, expect, it } from 'vitest';
import { currentNetworkContext, unreachableMessage } from '../networkErrors';
import { httpError } from '../transport';

const web = (pageOrigin: string) => ({ platform: 'web' as const, pageOrigin });
const native = { platform: 'native' as const };

describe('why a server couldn’t be reached', () => {
  it('invalid addresses', () => {
    expect(unreachableMessage('focusflow.example.com', native)).toMatch(/should start with https:\/\//);
    expect(unreachableMessage('ftp://x.example.com', web('https://a.example.com'))).toMatch(/isn’t valid/);
  });

  it('browser: http on an https page is blocked (mixed content), not CORS', () => {
    const m = unreachableMessage('http://focusflow.example.com/', web('https://focusflow.example.com'));
    expect(m).toMatch(/blocks the unencrypted address http:\/\/focusflow\.example\.com/);
    expect(m).not.toMatch(/CORS/);
  });

  it('browser: the same site never mentions CORS, and points at /v1/health', () => {
    const m = unreachableMessage('https://focusflow.example.com/', web('https://focusflow.example.com'));
    expect(m).not.toMatch(/CORS/);
    expect(m).toContain('https://focusflow.example.com/v1/health');
  });

  it('browser: another site mentions CORS for this page', () => {
    const m = unreachableMessage('https://cloud.example.org/remote.php/dav/files/me/FocusFlow', web('https://focusflow.example.com'));
    expect(m).toMatch(/CORS/);
    expect(m).toContain('https://cloud.example.org');
    expect(m).toContain('https://focusflow.example.com');
  });

  it('Android app: no CORS; http is blocked; otherwise reachability and certificate hints', () => {
    expect(unreachableMessage('http://192.168.1.20:8080', native)).toMatch(/Android blocks unencrypted/);
    const m = unreachableMessage('https://focusflow.example.com', native);
    expect(m).not.toMatch(/CORS/);
    expect(m).toMatch(/phone’s browser/);
    expect(m).toMatch(/certificate authority/);
  });

  it('Node (the MCP server): no Android or CORS advice; reachability and CA hints', () => {
    const m = unreachableMessage('http://192.168.1.20:8080', { platform: 'node' });
    expect(m).not.toMatch(/Android|CORS/);
    expect(m).toMatch(/this computer/);
    expect(unreachableMessage('https://focusflow.example.com', { platform: 'node' })).toMatch(/NODE_EXTRA_CA_CERTS/);
  });

  it('detects plain Node', () => {
    expect(currentNetworkContext()).toEqual({ platform: 'node' });
  });

  it('a proxy that answers 502/503/504 is explained as such', () => {
    for (const s of [502, 503, 504]) expect(httpError(s, 'the account').message).toMatch(/proxy couldn’t reach the sync service/);
  });
});
