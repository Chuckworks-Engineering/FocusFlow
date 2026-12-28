/// <reference types="jest" />
/** Sync → Account (FocusFlow server): devices, signing one out, changing the account password. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Alert } from 'react-native';
import { EMPTY_CURSOR } from '../sync/engine';
import { useSync } from '../sync/controller';
import { useStore } from '../store/useStore';

type Call = { url: string; method: string; body?: string; auth?: string };
const calls: Call[] = [];
let devices = [
  { id: 'aaaaaaaaaaaaaaaa', name: 'This phone', createdAt: '2026-11-01T10:00:00.000Z', lastSeenAt: null, current: true },
  { id: 'bbbbbbbbbbbbbbbb', name: 'Work laptop', createdAt: '2026-11-02T10:00:00.000Z', lastSeenAt: '2026-11-28T10:00:00.000Z', current: false },
];

let dashboard = { enabled: false, updatedAt: null as string | null };
let tokens = 0;

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  calls.length = 0;
  global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body as string | undefined, auth: (init.headers as Record<string, string>)?.Authorization });
    if (url.endsWith('/v1/account') && method === 'GET') return json(200, { username: 'alex', devices, dashboard });
    if (url.endsWith('/v1/account/dashboard') && method === 'POST') {
      dashboard = { enabled: true, updatedAt: null };
      return json(200, { token: `dash-${++tokens}` });
    }
    if (url.endsWith('/v1/account/dashboard') && method === 'DELETE') {
      dashboard = { enabled: false, updatedAt: null };
      return json(200, { ok: true });
    }
    if (url.endsWith('/v1/account/dashboard/counts')) return json(dashboard.enabled ? 200 : 409, {});
    if (url.includes('/v1/account/devices/') && method === 'DELETE') {
      devices = devices.filter((d) => !url.endsWith(d.id));
      return json(200, { ok: true });
    }
    if (url.endsWith('/v1/account/password')) {
      const b = JSON.parse(init.body as string);
      if (b.current !== 'old-password') return json(403, { error: 'wrong' });
      return json(200, { ok: true, signedOut: b.signOutOthers ? 1 : 0 });
    }
    return json(404, {});
  }) as unknown as typeof fetch;
});

test('the Account card lists devices, signs one out and changes the password', async () => {
  // Confirm dialogs: press the destructive button.
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  useStore.setState({ hydrated: false, past: [], future: [] });
  await renderRouter('./src/app', { initialUrl: '/sync' });
  await act(async () => {
    await useStore.getState().hydrate();
    useSync.setState({
      loaded: true,
      phase: 'idle',
      config: { version: 1, kind: 'server', url: 'https://tasks.example.com/', username: 'alex', token: 'tok-123', dataKey: 'AAAA', cursor: EMPTY_CURSOR, lastSyncAt: null },
    });
  });

  expect(await screen.findByText('Signed in to the FocusFlow server as alex.')).toBeOnTheScreen();
  expect(screen.getByText('This phone (this device)')).toBeOnTheScreen();
  expect(screen.getByText('Work laptop')).toBeOnTheScreen();
  expect(calls[0]).toMatchObject({ url: 'https://tasks.example.com/v1/account', auth: 'Bearer tok-123' });

  // Only other devices have a Sign out button.
  expect(screen.getAllByText('Sign out')).toHaveLength(1);
  await fireEvent.press(screen.getByText('Sign out'));
  expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/v1/account/devices/bbbbbbbbbbbbbbbb'))).toBe(true);
  expect(await screen.findByText('Signed out “Work laptop”.')).toBeOnTheScreen();
  expect(screen.queryByText('Work laptop')).toBeNull();

  // Change the password.
  await fireEvent.press(screen.getByText('Change account password…'));
  await fireEvent.changeText(screen.getByLabelText('Current password'), 'wrong-one');
  await fireEvent.changeText(screen.getByLabelText('New password'), 'new-password-1');
  await fireEvent.changeText(screen.getByLabelText('Repeat'), 'new-password-1');
  await fireEvent.press(screen.getByText('Change password'));
  expect(await screen.findByText('The current password is wrong.')).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText('Current password'), 'old-password');
  await fireEvent(screen.getByLabelText('Also sign out my other devices'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Change password'));
  expect(await screen.findByText('Password changed. Signed out 1 other device.')).toBeOnTheScreen();
  const change = calls.find((c) => c.url.endsWith('/v1/account/password') && c.body?.includes('old-password'))!;
  expect(JSON.parse(change.body!)).toEqual({ current: 'old-password', password: 'new-password-1', signOutOthers: true });
});

test('dashboard counts: turned on with a warning, the token shown once, a new token, turned off', async () => {
  // Confirm dialogs: press the confirming (non-cancel) button.
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.style !== 'cancel')?.onPress?.());
  useStore.setState({ hydrated: false, past: [], future: [] });
  await renderRouter('./src/app', { initialUrl: '/sync' });
  await act(async () => {
    await useStore.getState().hydrate();
    useSync.setState({
      loaded: true,
      phase: 'idle',
      config: { version: 1, kind: 'server', url: 'https://tasks.example.com/', username: 'alex', token: 'tok-123', dataKey: 'AAAA', cursor: EMPTY_CURSOR, lastSyncAt: null },
    });
  });

  await fireEvent.press(await screen.findByText('Turn on dashboard counts…'));
  expect(alert.mock.calls.at(-1)?.[1]).toMatch(/unencrypted/);
  expect(await screen.findByText('dash-1')).toBeOnTheScreen();
  expect(screen.getByText(/https:\/\/tasks\.example\.com\/v1\/dashboard/)).toBeOnTheScreen();
  expect(await screen.findByText(/waiting for a device to send the counts/)).toBeOnTheScreen();

  // A new token replaces the shown one.
  await fireEvent.press(screen.getByText('New token…'));
  expect(await screen.findByText('dash-2')).toBeOnTheScreen();
  expect(screen.queryByText('dash-1')).toBeNull();
  await fireEvent.press(screen.getByText('Done'));
  expect(screen.queryByText('dash-2')).toBeNull();

  await fireEvent.press(screen.getByText('Turn off'));
  expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/v1/account/dashboard'))).toBe(true);
  expect(await screen.findByText('Turn on dashboard counts…')).toBeOnTheScreen();
});
