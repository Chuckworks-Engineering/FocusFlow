/// <reference types="jest" />
/** Sync on Android: encryption setup, native key derivation with a safe fallback, secrets in mockSecure storage. */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

// In-memory stand-ins for the OS mockSecure store and random generator.
const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockSecure.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockSecure.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockSecure.delete(k)),
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)),
}));

// The native PBKDF2 module; tests switch it between missing, correct and broken.
let mockKdfMode: 'missing' | 'native' | 'broken' = 'native';
jest.mock('../../modules/focusflow-kdf', () => ({
  get FocusFlowKdf() {
    if (mockKdfMode === 'missing') return null;
    return {
      pbkdf2Sha256: async (p: string, s: string, c: number, len: number) => {
        const out = require('node:crypto').pbkdf2Sync(Buffer.from(p, 'base64'), Buffer.from(s, 'base64'), c, len, 'sha256');
        if (mockKdfMode === 'broken') out[0] ^= 1;
        return out.toString('base64');
      },
    };
  },
}));

beforeEach(() => {
  mockSecure.clear();
  mockKdfMode = 'native';
});

/** A fresh copy of the sync modules (so the native self-check runs again). */
function freshSync() {
  let m!: { crypto: typeof import('../domain/sync/crypto'); platform: typeof import('../sync/platformCrypto'); controller: typeof import('../sync/controller'); storage: typeof import('../store/storage') };
  jest.isolateModules(() => {
    m = { controller: require('../sync/controller'), crypto: require('../domain/sync/crypto'), platform: require('../sync/platformCrypto'), storage: require('../store/storage') };
  });
  return m;
}

test('the Sync screen offers setup on Android', async () => {
  useStore.setState({ hydrated: false, past: [], future: [] });
  await renderRouter('./src/app', { initialUrl: '/sync' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(await screen.findByText('Sync between your devices')).toBeOnTheScreen();
  expect(screen.getByText('Join existing sync')).toBeOnTheScreen();
  expect(screen.queryByText(/derives the encryption key from your passphrase in JavaScript/)).toBeNull();
});

test.each(['native', 'broken', 'missing'] as const)('key derivation (%s native module) gives the same, correct keys', async (mode) => {
  mockKdfMode = mode;
  const { crypto, platform } = freshSync();
  expect(await platform.kdfImplementation()).toBe(mode === 'native' ? 'native' : 'javascript');
  // A vault made here opens with WebCrypto-compatible maths: checked against Node's PBKDF2 via the stored fixture.
  const fixture = require('../domain/sync/__tests__/fixtures-v1-vault.json');
  const key = await crypto.unlockWithPassphrase(fixture.vault, fixture.passphrase);
  expect(await crypto.exportDataKey(key)).toBe(fixture.dataKey);
  expect(await crypto.decryptText(key, fixture.name, fixture.payload)).toBe(fixture.plaintext);
  const made = await crypto.createVault('on the phone', 1000);
  expect(await crypto.exportDataKey(await crypto.unlockWithPassphrase(made.vault, 'on the phone'))).toBe(await crypto.exportDataKey(made.dataKey));
});

test('sync secrets go to secure storage, the rest to app storage, and both are needed to load', async () => {
  const { controller, storage } = freshSync();
  const config = {
    version: 1 as const,
    kind: 'server' as const,
    url: 'https://sync.example.com',
    username: 'sam',
    token: 'secret-token',
    dataKey: Buffer.alloc(32, 7).toString('base64'),
    cursor: { pushedThrough: null, seen: [] },
    lastSyncAt: null,
  };
  await controller.saveConfig(config);
  const plain = (await storage.loadRaw('focusflow.syncconfig.v1')) as string;
  expect(plain).toContain('sync.example.com');
  expect(plain).not.toContain('secret-token');
  expect(plain).not.toContain(config.dataKey);
  expect(JSON.parse(mockSecure.get('focusflow.sync.secrets.v1')!)).toEqual({ dataKey: config.dataKey, token: 'secret-token' });

  await controller.loadSyncConfig();
  expect(controller.useSync.getState().config).toEqual(config);

  // After restoring onto a new phone the mockSecure store is empty: sync asks to be set up again.
  mockSecure.clear();
  await controller.loadSyncConfig();
  expect(controller.useSync.getState().config).toBeNull();
  expect(controller.useSync.getState().error).toMatch(/Set up sync again/);

  // Turning sync off removes both.
  await controller.saveConfig(config);
  await controller.saveConfig(null);
  expect(mockSecure.size).toBe(0);
  expect(await storage.loadRaw('focusflow.syncconfig.v1')).toBeFalsy();
});
