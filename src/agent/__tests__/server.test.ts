/** The assistant device against the real FocusFlow sync server (/server), with its own sign-in. */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../../../server/server.mjs';
import * as ops from '../../domain/ops';
import { connect } from '../../sync/engine';
import { FocusFlowServerTransport, ServerAccount, serverLogin } from '../../sync/serverClient';
import { HeadlessDevice, memoryStore } from '../device';
import { runTool, TOOLS } from '../tools';

let dir: string;
let app: ReturnType<typeof createApp>;
let url: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ff-agent-server-'));
  app = createApp({ dataDir: dir });
  await app.store.addUser('alex', 'alex-password');
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/`;
});

afterAll(async () => {
  await new Promise((r) => app.server.close(r));
  await rm(dir, { recursive: true, force: true });
});

it('adds an action the phone sees, the server stores only ciphertext, and signing the agent out cuts it off', async () => {
  const phoneToken = await serverLogin(url, 'alex', 'alex-password', 'Phone');
  const phoneT = new FocusFlowServerTransport(url, phoneToken);
  const { key } = await connect(phoneT, { create: 'correct horse' }, 1000);
  const phone = await HeadlessDevice.open({ transport: phoneT, key, store: memoryStore(), name: 'Phone' });

  const agentToken = await serverLogin(url, 'alex', 'alex-password', 'Claude (MCP)');
  const agentT = new FocusFlowServerTransport(url, agentToken);
  const agentKey = (await connect(agentT, { passphrase: 'correct horse' })).key;
  const agent = await HeadlessDevice.open({ transport: agentT, key: agentKey, store: memoryStore(), name: 'Claude (MCP)' });
  const ctx = { refresh: () => agent.refresh(), edit: agent.edit.bind(agent), now: () => new Date() };

  const r = (await runTool(ctx, TOOLS, 'add_task', { text: 'Renew car registration #errands' })) as { added: { id: string } };
  const db = await phone.refresh();
  expect(db.tasks[r.added.id].title).toBe('Renew car registration');

  const batches = join(dir, 'files', 'alex', 'batches');
  for (const n of await readdir(batches)) expect(await readFile(join(batches, n), 'utf8')).not.toMatch(/Renew|errands/);

  // The user signs the assistant out from the Sync screen's Account card.
  const account = new ServerAccount(url, phoneToken);
  const info = await account.info();
  await account.signOutDevice(info.devices.find((d) => d.name === 'Claude (MCP)')!.id);
  await expect(agent.edit((d, n) => ops.createTask(d, { title: 'Should not arrive' }, n))).rejects.toThrow(/no longer valid|didn’t accept/);
  expect(Object.values((await phone.refresh()).tasks).map((t) => t.title)).not.toContain('Should not arrive');
});
