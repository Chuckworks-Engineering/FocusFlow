import { type AddressInfo, createServer, type Server, type Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FocusFlowServerTransport } from '../serverClient';
import { REQUEST_TIMEOUT_MS, request, ServerUnreachable, SyncError, timeoutFor } from '../transport';

// A server that accepts connections and never answers (like a packet-dropping network path).
let silent: Server;
let silentUrl: string;
const sockets = new Set<Socket>();
beforeAll(async () => {
  silent = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((r) => silent.listen(0, '127.0.0.1', r));
  silentUrl = `http://127.0.0.1:${(silent.address() as AddressInfo).port}`;
});
afterAll(async () => {
  for (const s of sockets) s.destroy();
  await new Promise<void>((r) => silent.close(() => r()));
});

describe('requests that get no answer', () => {
  it('give up after the time limit, as "unreachable"', async () => {
    const t0 = Date.now();
    const err = await request(`${silentUrl}/v1/me`, {}, 300).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServerUnreachable);
    expect((err as Error).message).toMatch(/127\.0\.0\.1:\d+ didn’t answer within/);
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  it('a refused connection is "unreachable" too', async () => {
    await expect(new FocusFlowServerTransport('http://127.0.0.1:1', 'tok').init()).rejects.toBeInstanceOf(ServerUnreachable);
  });

  it('an HTTP error from a server that answered is not "unreachable"', async () => {
    const { createServer: http } = await import('node:http');
    const s = http((_req, res) => res.writeHead(401).end());
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const err = await new FocusFlowServerTransport(url, 'tok').init().catch((e: unknown) => e);
    await new Promise<void>((r) => s.close(() => r()));
    expect(err).toBeInstanceOf(SyncError);
    expect(err).not.toBeInstanceOf(ServerUnreachable);
  });

  it('allows extra time to upload large bodies', () => {
    expect(timeoutFor({})).toBe(REQUEST_TIMEOUT_MS);
    // A 14 MB encrypted attachment gets about 140 s more.
    expect(timeoutFor({ body: 'x'.repeat(14_000_000) })).toBe(REQUEST_TIMEOUT_MS + 140_000);
  });
});
