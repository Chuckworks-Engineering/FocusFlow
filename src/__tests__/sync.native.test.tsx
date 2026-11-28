/// <reference types="jest" />
/** The Sync screen on Android: shows setup when encryption is available, an explanation when it isn't. */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';
import { useSync } from '../sync/controller';

jest.setTimeout(20000);

async function boot() {
  useStore.setState({ hydrated: false, past: [], future: [] });
  const r = await renderRouter('./src/app', { initialUrl: '/sync' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const realCrypto = globalThis.crypto;
afterEach(() => {
  Object.defineProperty(globalThis, 'crypto', { value: realCrypto, configurable: true, writable: true });
});

test('without WebCrypto, Sync explains it is not available yet', async () => {
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  await boot();
  expect(await screen.findByText('Sync isn’t available here yet')).toBeOnTheScreen();
});

test('with WebCrypto, Sync offers setup and is off by default', async () => {
  if (!realCrypto?.subtle) return; // this Node lacks WebCrypto; nothing to check
  await boot();
  expect(await screen.findByText('Sync between your devices')).toBeOnTheScreen();
  expect(screen.getByText('Join existing sync')).toBeOnTheScreen();
  expect(useSync.getState().config).toBeNull();
});
