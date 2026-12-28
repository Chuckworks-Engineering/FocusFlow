/**
 * Connects the sync engine to the app: keeps this device's sync settings,
 * runs one sync at a time, and syncs automatically (on start, when the app
 * comes back to the foreground, a few seconds after edits, and every minute).
 */
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { changePassphrase, exportDataKey, importDataKeyBase64, parseVault } from '../domain/sync/crypto';
import { compareHLC } from '../domain/sync/hlc';
import { latestOwnStamp } from '../domain/sync/replica';
import { loadRaw, saveRaw } from '../store/storage';
import { SYNC_CONFIG_KEY } from '../store/storageKeys';
import { persistNow, useStore } from '../store/useStore';
import { connect, EMPTY_CURSOR, type SyncCursor, syncOnce, VAULT_PATH } from './engine';
import { DashboardPublisher } from './dashboard';
import { FocusFlowServerTransport, ServerAccount, serverLogin } from './serverClient';
import { ServerUnreachable, SyncError, type SyncTransport } from './transport';
import { cleanLocalAttachments, fetchAttachment, syncAttachments } from './attachmentSync';
import { blobStore } from '../attachments/blobStore';
import { installPlatformCrypto } from './platformCrypto';
import { loadSecrets, saveSecrets, SECRETS_SEPARATE } from './secretStore';
import { WebDavTransport } from './webdav';
import * as ops from '../domain/ops';
import { dashboardCounts } from '../domain/perspectives';
import { buildIndex } from '../domain/status';
import { defaultDeviceName } from '../ui/deviceName';

installPlatformCrypto();

export type SyncKind = 'webdav' | 'server';

/** Where and how this device syncs. Kept on this device only. */
export type SyncConfig = {
  version: 1;
  url: string;
  username: string;
  /** Base64 data key, so this device can sync without asking for the passphrase again. */
  dataKey: string;
  cursor: SyncCursor;
  lastSyncAt: number | null;
} & ({ kind: 'webdav'; password: string } | { kind: 'server'; token: string });

/** 'offline': the last sync couldn't reach the server (not an error: e.g. away from a home server); it retries on its own. */
export type SyncPhase = 'off' | 'idle' | 'syncing' | 'offline' | 'error';

interface SyncState {
  loaded: boolean;
  config: SyncConfig | null;
  phase: SyncPhase;
  error: string | null;
  /** A problem syncing attachment files (data sync itself succeeded), e.g. an old server. */
  attachmentsNote: string | null;
}

export const useSync = create<SyncState>(() => ({ loaded: false, config: null, phase: 'off', error: null, attachmentsNote: null }));

const AUTO_INTERVAL_MS = 60_000;
const AFTER_EDIT_MS = 3_000;

function transportFor(c: Pick<SyncConfig, 'url' | 'username'> & ({ kind: 'webdav'; password: string } | { kind: 'server'; token: string })): SyncTransport {
  return c.kind === 'webdav' ? new WebDavTransport(c.url, c.username, c.password) : new FocusFlowServerTransport(c.url, c.token);
}

/** Secrets kept apart from the rest of the settings where the platform has a secure store. */
type Secrets = { dataKey: string; password?: string; token?: string };
let lastSecrets: string | null = null;

function splitConfig(c: SyncConfig): { rest: Record<string, unknown>; secrets: Secrets } {
  const { dataKey, ...rest } = c as SyncConfig & { password?: string; token?: string };
  const secrets: Secrets = { dataKey };
  if ('password' in rest) {
    secrets.password = rest.password;
    delete rest.password;
  }
  if ('token' in rest) {
    secrets.token = rest.token;
    delete rest.token;
  }
  return { rest, secrets };
}

/** Saves (or with null, removes) this device’s sync settings. Exported for tests. */
export async function saveConfig(config: SyncConfig | null) {
  useSync.setState({ config, phase: config ? (useSync.getState().phase === 'off' ? 'idle' : useSync.getState().phase) : 'off' });
  if (!config) {
    await saveRaw('', SYNC_CONFIG_KEY);
    if (SECRETS_SEPARATE) await saveSecrets(null);
    lastSecrets = null;
    return;
  }
  if (!SECRETS_SEPARATE) return saveRaw(JSON.stringify(config), SYNC_CONFIG_KEY);
  const { rest, secrets } = splitConfig(config);
  const json = JSON.stringify(secrets);
  // Write the secrets first, and only when they change (not on every sync).
  if (json !== lastSecrets) {
    await saveSecrets(json);
    lastSecrets = json;
  }
  await saveRaw(JSON.stringify(rest), SYNC_CONFIG_KEY);
}

export async function loadSyncConfig(): Promise<void> {
  let config: SyncConfig | null = null;
  let lost = false;
  try {
    const raw = await loadRaw(SYNC_CONFIG_KEY);
    let c = raw ? (JSON.parse(raw) as SyncConfig) : null;
    if (c && SECRETS_SEPARATE) {
      let secrets: Secrets | null = null;
      try {
        const s = await loadSecrets();
        secrets = s ? (JSON.parse(s) as Secrets) : null;
        lastSecrets = s;
      } catch (e) {
        console.warn('FocusFlow: could not read the sync secrets', e);
      }
      // Secure storage can't be restored onto another phone (its key stays in the old phone's Keystore).
      if (!secrets?.dataKey) lost = true;
      c = secrets ? ({ ...c, ...secrets } as SyncConfig) : null;
    }
    if (c && c.version === 1 && c.url && c.dataKey && c.cursor) config = c;
  } catch (e) {
    console.warn('FocusFlow: could not read sync settings', e);
  }
  useSync.setState({
    loaded: true,
    config,
    phase: config ? 'idle' : 'off',
    error: lost ? 'This device’s sync sign-in couldn’t be read (for example after restoring the app onto a new phone). Set up sync again: choose “Join existing sync”.' : null,
  });
  if (lost) await saveRaw('', SYNC_CONFIG_KEY);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ------------------------------------------------------------------ setup

export interface SetupInput {
  kind: SyncKind;
  url: string;
  username: string;
  password: string;
  /** For the FocusFlow server: how this device appears in the server's device list. */
  deviceName?: string;
  mode: 'create' | 'join';
  /** Create: the new passphrase. Join: the passphrase, or the recovery key if `useRecoveryKey`. */
  secret: string;
  useRecoveryKey?: boolean;
  /** Join only: replace this device's data with the synced data (instead of merging it in). */
  startFresh?: boolean;
}

/** Sets up sync on this device and runs the first sync. Returns the recovery key when a new vault was created. */
export async function setupSync(input: SetupInput, iterations?: number): Promise<{ recoveryKey?: string }> {
  const url = input.url.trim();
  if (!/^https?:\/\//i.test(url)) throw new SyncError('Enter the full address, starting with https://');
  const auth =
    input.kind === 'webdav'
      ? ({ kind: 'webdav', password: input.password } as const)
      : ({ kind: 'server', token: await serverLogin(url, input.username.trim(), input.password, input.deviceName?.trim() || defaultDeviceName()) } as const);
  const transport = transportFor({ url, username: input.username.trim(), ...auth });
  const secret = input.mode === 'create' ? { create: input.secret } : input.useRecoveryKey ? { recoveryKey: input.secret } : { passphrase: input.secret };
  const result = await connect(transport, secret, iterations);
  if (input.mode === 'join' && input.startFresh) useStore.getState().resetForJoin();
  // The name given at setup also names this device's changes for your other devices.
  const st = useStore.getState();
  if (input.deviceName?.trim() && st.sync) st.commit((db) => ops.setDevice(db, st.sync!.deviceId, { name: input.deviceName!, platform: Platform.OS }));
  const config: SyncConfig = {
    version: 1,
    url,
    username: input.username.trim(),
    dataKey: await exportDataKey(result.key),
    cursor: EMPTY_CURSOR,
    lastSyncAt: null,
    ...auth,
  };
  await saveConfig(config);
  await syncNow();
  return { recoveryKey: result.recoveryKey };
}

/** Stops syncing on this device. Data stays on this device and in the sync folder. */
export async function disconnectSync(): Promise<void> {
  const c = useSync.getState().config;
  if (c?.kind === 'server') {
    // Best effort: revoke this device's token.
    fetch(`${c.url.replace(/\/+$/, '')}/v1/logout`, { method: 'POST', headers: { Authorization: `Bearer ${c.token}` } }).catch(() => {});
  }
  await saveConfig(null);
  useSync.setState({ phase: 'off', error: null, attachmentsNote: null });
}

/** Account management for the FocusFlow server this device syncs with, or null (WebDAV, or sync off). */
export function serverAccount(): ServerAccount | null {
  const c = useSync.getState().config;
  return c?.kind === 'server' ? new ServerAccount(c.url, c.token) : null;
}

/** Sets a new sync passphrase (for adding devices later). The recovery key keeps working. */
export async function changeSyncPassphrase(newPassphrase: string): Promise<void> {
  const c = useSync.getState().config;
  if (!c) throw new SyncError('Sync isn’t set up.');
  const transport = transportFor(c);
  const raw = await transport.getFile(VAULT_PATH);
  if (!raw) throw new SyncError('The sync folder has no vault any more.');
  const next = await changePassphrase(parseVault(raw), await importDataKeyBase64(c.dataKey), newPassphrase);
  await transport.putFile(VAULT_PATH, JSON.stringify(next, null, 2));
}

/** This device's default name (the phone model, or the browser). */
export { defaultDeviceName };

// ------------------------------------------------------------------ running

let running: Promise<void> | null = null;
let again = false;

/** Runs a sync now (or right after the one in progress). Errors are shown in the sync status, not thrown. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function runOnce() {
  const config = useSync.getState().config;
  if (!config || !useStore.getState().hydrated) return;
  useSync.setState({ phase: 'syncing' });
  try {
    const result = await syncOnce({
      transport: transportFor(config),
      key: await importDataKeyBase64(config.dataKey),
      cursor: config.cursor,
      read: () => {
        const { db, sync } = useStore.getState();
        if (!sync) throw new SyncError('Sync data isn’t loaded yet.');
        return { db, meta: sync };
      },
      apply: (changes) => {
        useStore.getState().applyRemote(changes);
      },
    });
    // Only record what was merged once the merged data is safely stored.
    await persistNow();
    // The user may have disconnected (or set up again) while this ran.
    if (useSync.getState().config !== config) return;
    await saveConfig({ ...config, cursor: result.cursor, lastSyncAt: Date.now() });
    const attachmentsNote = await syncAttachmentFiles(config);
    if (useSync.getState().config?.dataKey !== config.dataKey) return;
    useSync.setState({ phase: 'idle', error: null, attachmentsNote });
    void publishDashboardCounts(config);
  } catch (e) {
    if (useSync.getState().config !== config) return;
    useSync.setState(e instanceof ServerUnreachable ? { phase: 'offline', error: message(e) } : { phase: 'error', error: message(e) });
  }
}

// ------------------------------------------------------------------ dashboard counts

let dashboard: { token: string; publisher: DashboardPublisher } | null = null;

function publisherFor(config: SyncConfig & { kind: 'server' }): DashboardPublisher {
  if (dashboard?.token !== config.token) dashboard = { token: config.token, publisher: new DashboardPublisher() };
  return dashboard.publisher;
}

/** Dashboard counts were just turned on or off on this device, so the next sync acts on it right away. */
export function dashboardChanged(enabled: boolean) {
  const c = useSync.getState().config;
  if (c?.kind === 'server') publisherFor(c).changed(enabled, Date.now());
}

/** After a sync with a FocusFlow server: sends the dashboard counts if the account has them on. Never fails a sync. */
async function publishDashboardCounts(config: SyncConfig): Promise<void> {
  if (config.kind !== 'server') return;
  const now = Date.now();
  try {
    // A full index: Focus on this device doesn't change the counts.
    await publisherFor(config).afterSync(new ServerAccount(config.url, config.token), () => dashboardCounts(buildIndex(useStore.getState().db, new Date(now))), now);
  } catch {
    // Best effort: retried after the next sync.
  }
}

/** Uploads new attachment files and cleans up deleted ones. Returns a note for the sync screen, or null if all went well. */
async function syncAttachmentFiles(config: SyncConfig): Promise<string | null> {
  const { db, sync } = useStore.getState();
  if (!sync) return null;
  try {
    const r = await syncAttachments({ transport: transportFor(config), key: await importDataKeyBase64(config.dataKey), db, meta: sync, store: blobStore, nowMs: Date.now() });
    if (r.unsupported) return r.unsupported;
    if (r.failed.length) {
      const names = r.failed.map((f) => db.attachments[f.id]?.name ?? 'a file').join(', ');
      return `Couldn’t upload ${names}: ${r.failed[0].message}`;
    }
    return null;
  } catch (e) {
    return `Attachments didn’t sync: ${message(e)}`;
  }
}

/**
 * Makes an attachment's file available on this device, downloading it from
 * the sync folder if needed. Throws an Error with a readable message.
 */
export async function ensureAttachmentFile(id: string): Promise<void> {
  if (await blobStore.has(id)) return;
  const config = useSync.getState().config;
  if (!config) throw new Error('This file was added on another device. Turn on sync to download it.');
  await fetchAttachment({ transport: transportFor(config), key: await importDataKeyBase64(config.dataKey), id, store: blobStore });
}

/** Removes files of attachments deleted long ago from this device (also without sync). */
export async function cleanUpAttachmentFiles(): Promise<void> {
  const { db, sync, hydrated } = useStore.getState();
  if (!hydrated) return;
  try {
    await cleanLocalAttachments(db, sync, blobStore, Date.now());
  } catch {
    // Best effort.
  }
}

/** True if this device has changes the sync folder hasn't got yet. */
export function hasUnpushedChanges(): boolean {
  const meta = useStore.getState().sync;
  const cursor = useSync.getState().config?.cursor;
  if (!meta || !cursor) return false;
  const own = latestOwnStamp(meta);
  return !!own && (!cursor.pushedThrough || compareHLC(own, cursor.pushedThrough) > 0);
}

/** Starts automatic syncing. Returns a function that stops it. */
export function startAutoSync(): () => void {
  let editTimer: ReturnType<typeof setTimeout> | null = null;
  const enabled = () => !!useSync.getState().config;
  const kick = () => {
    if (enabled()) void syncNow();
  };

  void loadSyncConfig().then(kick);
  void cleanUpAttachmentFiles();
  const interval = setInterval(() => {
    if (AppState.currentState === 'active') kick();
  }, AUTO_INTERVAL_MS);
  const appState = AppState.addEventListener('change', (s) => {
    if (s === 'active') kick();
  });
  const unsubscribe = useStore.subscribe((s, prev) => {
    if (s.sync === prev.sync || !enabled()) return;
    if (editTimer) clearTimeout(editTimer);
    editTimer = setTimeout(() => {
      if (hasUnpushedChanges()) kick();
    }, AFTER_EDIT_MS);
  });
  return () => {
    clearInterval(interval);
    appState.remove();
    unsubscribe();
    if (editTimer) clearTimeout(editTimer);
  };
}
