/** Dashboard counts: the app's account client and publisher against the real FocusFlow sync server (/server). */
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../../../server/server.mjs';
import { DASHBOARD_EVERY_MS, DashboardPublisher } from '../dashboard';
import { ServerAccount, serverLogin } from '../serverClient';

let dir: string;
let app: ReturnType<typeof createApp>;
let url: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ff-dashboard-'));
  app = createApp({ dataDir: dir });
  await app.store.addUser('sam', 'sam-password');
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/`;
});

afterAll(async () => {
  await new Promise((r) => app.server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const readDashboard = (token: string) => fetch(`${url}v1/dashboard`, { headers: { Authorization: `Bearer ${token}` } });

it('publishes only when on, when counts change or go stale, and stops when turned off elsewhere', async () => {
  const phone = new ServerAccount(url, await serverLogin(url, 'sam', 'sam-password', 'Phone'));
  const laptop = new ServerAccount(url, await serverLogin(url, 'sam', 'sam-password', 'Laptop'));
  const publisher = new DashboardPublisher();
  let counts = { today: 3, overdue: 1, flagged: 2 };
  let computed = 0;
  const current = () => {
    computed++;
    return counts;
  };
  let now = 1_000_000;

  // Off: nothing is computed or sent.
  expect((await phone.info()).dashboard).toEqual({ enabled: false, updatedAt: null });
  expect(await publisher.afterSync(phone, current, now)).toBe('off');
  expect(computed).toBe(0);

  // Turned on from the laptop: the phone notices at its next check (every 15 minutes).
  const token = await laptop.enableDashboard();
  now += 60_000;
  expect(await publisher.afterSync(phone, current, now)).toBe('off');
  now += DASHBOARD_EVERY_MS;
  expect(await publisher.afterSync(phone, current, now)).toBe('sent');
  expect(await (await readDashboard(token)).json()).toMatchObject({ today: 3, overdue: 1, flagged: 2 });
  expect((await laptop.info()).dashboard?.updatedAt).toEqual(expect.any(String));

  // Unchanged counts aren't re-sent until they're 15 minutes old; changed ones are sent at once.
  now += 60_000;
  expect(await publisher.afterSync(phone, current, now)).toBe('unchanged');
  counts = { today: 4, overdue: 1, flagged: 2 };
  expect(await publisher.afterSync(phone, current, now)).toBe('sent');
  expect(await (await readDashboard(token)).json()).toMatchObject({ today: 4 });
  now += DASHBOARD_EVERY_MS;
  expect(await publisher.afterSync(phone, current, now)).toBe('sent');

  // Turned off from the laptop: the phone's next send is refused and it stops.
  await laptop.disableDashboard();
  counts = { today: 5, overdue: 0, flagged: 0 };
  expect(await publisher.afterSync(phone, current, now + 1)).toBe('off');
  expect((await readDashboard(token)).status).toBe(401);
  const sends = computed;
  expect(await publisher.afterSync(phone, current, now + 2)).toBe('off');
  expect(computed).toBe(sends);

  // Turned on here: acts at the next sync, without waiting for the 15-minute check.
  const token2 = await phone.enableDashboard();
  publisher.changed(true, now + 3);
  expect(await publisher.afterSync(phone, current, now + 4)).toBe('sent');
  expect(await (await readDashboard(token2)).json()).toMatchObject({ today: 5, overdue: 0, flagged: 0 });
});
