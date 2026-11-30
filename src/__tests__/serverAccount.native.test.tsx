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

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  calls.length = 0;
  global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body as string | undefined, auth: (init.headers as Record<string, string>)?.Authorization });
    if (url.endsWith('/v1/account') && method === 'GET') return json(200, { username: 'chuck', devices });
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
      config: { version: 1, kind: 'server', url: 'https://tasks.example.com/', username: 'chuck', token: 'tok-123', dataKey: 'AAAA', cursor: EMPTY_CURSOR, lastSyncAt: null },
    });
  });

  expect(await screen.findByText('Signed in to the FocusFlow server as chuck.')).toBeOnTheScreen();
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
