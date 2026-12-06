/**
 * The built MCP server (mcp/dist) end to end: setup against the real sync server, then an MCP
 * client over stdio, as an assistant app runs it. Skipped until `npm --prefix mcp run build`.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/server.mjs';
import { HeadlessDevice, memoryStore } from '../../src/agent/device';
import { connect } from '../../src/sync/engine';
import { FocusFlowServerTransport, ServerAccount, serverLogin } from '../../src/sync/serverClient';

const DIST = join(__dirname, '..', 'dist', 'focusflow-mcp.mjs');
const PASSPHRASE = 'correct horse battery';

/** Runs the CLI with `input` piped to stdin. */
function cli(args: string[], dir: string, input = ''): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [DIST, ...args], { env: { ...process.env, FOCUSFLOW_MCP_DIR: dir } });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => resolve({ code, out, err }));
    child.stdin.end(input);
  });
}

describe.skipIf(!existsSync(DIST))('focusflow-mcp (built)', () => {
  let dataDir: string;
  let dir: string;
  let app: ReturnType<typeof createApp>;
  let url: string;
  let phone: HeadlessDevice;
  let phoneToken: string;

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'ff-mcp-server-'));
    dir = await mkdtemp(join(tmpdir(), 'ff-mcp-home-'));
    app = createApp({ dataDir });
    await app.store.addUser('alex', 'alex-password');
    await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    phoneToken = await serverLogin(url, 'alex', 'alex-password', 'Phone');
    const t = new FocusFlowServerTransport(url, phoneToken);
    const { key } = await connect(t, { create: PASSPHRASE }, 1000);
    phone = await HeadlessDevice.open({ transport: t, key, store: memoryStore(), name: 'Phone' });
  });

  afterAll(async () => {
    await new Promise((r) => app.server.close(r));
    await rm(dataDir, { recursive: true, force: true });
    await rm(dir, { recursive: true, force: true });
  });

  const devices = async () => (await new ServerAccount(url, phoneToken).info()).devices.map((d) => d.name).sort();

  it('setup with a wrong passphrase saves nothing and signs its device out again', async () => {
    const r = await cli(['setup'], dir, `1\nClaude (MCP)\n${url}\nalex\nalex-password\nwrong passphrase\n`);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/passphrase/i);
    expect(existsSync(join(dir, 'config.json'))).toBe(false);
    expect(await devices()).toEqual(['Phone']);
  });

  it('setup signs in and saves only a device token and the data key, privately', async () => {
    const r = await cli(['setup'], dir, `1\nClaude (MCP)\n${url}\nalex\nalex-password\n${PASSPHRASE}\n`);
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Connected as “Claude \(MCP\)”/);
    const path = join(dir, 'config.json');
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect((await stat(join(dir, 'state.json'))).mode & 0o777).toBe(0o600);
    const text = await readFile(path, 'utf8');
    expect(text).not.toContain('alex-password');
    expect(text).not.toContain(PASSPHRASE);
    expect(JSON.parse(text)).toMatchObject({ version: 1, connection: { kind: 'server', url }, deviceName: 'Claude (MCP)' });
    expect(await devices()).toEqual(['Claude (MCP)', 'Phone']);
  });

  it('serves the tools over stdio; changes reach the phone; read-only mode and errors', async () => {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
    const start = async (env: Record<string, string> = {}) => {
      const client = new Client({ name: 'test', version: '1.0.0' });
      await client.connect(
        new StdioClientTransport({ command: process.execPath, args: [DIST], env: { ...(process.env as Record<string, string>), FOCUSFLOW_MCP_DIR: dir, ...env }, stderr: 'pipe' }),
      );
      return client;
    };
    const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0].text);

    const full = await start();
    const readOnly = await start({ FOCUSFLOW_MCP_READONLY: '1' });
    try {
      const tools = (await full.listTools()).tools;
      expect(tools).toHaveLength(17);
      expect(tools.find((t) => t.name === 'add_task')?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      expect((await readOnly.listTools()).tools.map((t) => t.name)).not.toContain('add_task');

      const added = await full.callTool({ name: 'add_task', arguments: { text: 'Call the plumber #phone @due(tomorrow)' } });
      expect(added.isError).toBeFalsy();
      const id = JSON.parse(text(added)).added.id as string;
      expect((await phone.refresh()).tasks[id].title).toBe('Call the plumber');

      // Both processes share the replica; the read-only one sees the new action too.
      const inbox = JSON.parse(text(await readOnly.callTool({ name: 'list_view', arguments: { view: 'inbox' } })));
      expect(inbox.sections[0].items.map((i: { id: string }) => i.id)).toContain(id);

      const bad = await full.callTool({ name: 'complete_task', arguments: { id: 'missing' } });
      expect(bad.isError).toBe(true);
      expect(text(bad)).toBe('No action with id “missing”.');
      const blocked = await readOnly.callTool({ name: 'complete_task', arguments: { id } });
      expect(blocked.isError).toBe(true);
    } finally {
      await full.close();
      await readOnly.close();
    }
  });

  it('refuses settings other users can read', async () => {
    await chmod(join(dir, 'config.json'), 0o644);
    const r = await cli(['status'], dir);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/can be read by other users/);
    await chmod(join(dir, 'config.json'), 0o600);
    const ok = await cli(['status'], dir);
    expect(ok.out).toMatch(/1 open actions/);
  });
});
