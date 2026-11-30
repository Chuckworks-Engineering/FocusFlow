/// <reference types="jest" />
/** A server that can't be reached shows a neutral "Offline" state; real problems stay errors. */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { EMPTY_CURSOR } from '../sync/engine';
import { syncNow, useSync } from '../sync/controller';
import { useStore } from '../store/useStore';

let mode: 'network-down' | 'unauthorized' = 'network-down';
beforeEach(() => {
  global.fetch = jest.fn(async () => {
    if (mode === 'network-down') throw new TypeError('Network request failed');
    return { ok: false, status: 401, json: async () => ({}), text: async () => '' };
  }) as unknown as typeof fetch;
});

test('offline vs failed', async () => {
  useStore.setState({ hydrated: false, past: [], future: [] });
  await renderRouter('./src/app', { initialUrl: '/sync' });
  await act(async () => {
    await useStore.getState().hydrate();
    useSync.setState({
      loaded: true,
      phase: 'idle',
      config: { version: 1, kind: 'server', url: 'https://focusflow.home.arpa', username: 'me', token: 't', dataKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', cursor: EMPTY_CURSOR, lastSyncAt: null },
    });
  });

  await act(async () => {
    await syncNow();
  });
  expect(useSync.getState().phase).toBe('offline');
  expect(await screen.findByText('Offline – will sync when the server is reachable')).toBeOnTheScreen();
  expect(screen.getByText(/Your changes are kept on this device and sent at the next sync\./)).toBeOnTheScreen();
  expect(screen.queryByText('Last sync failed')).toBeNull();

  mode = 'unauthorized';
  await act(async () => {
    await syncNow();
  });
  expect(useSync.getState().phase).toBe('error');
  expect(await screen.findByText('Last sync failed')).toBeOnTheScreen();
  expect(screen.getByText(/didn’t accept the username or password/)).toBeOnTheScreen();
});
