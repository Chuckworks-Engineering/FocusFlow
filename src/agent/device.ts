/**
 * A FocusFlow device without a user interface, for assistants (the MCP server in `mcp/`).
 *
 * It keeps its own replica (data, sync metadata, cursor) through a `DeviceStore`, pulls before
 * every read and edit, makes changes with the same `ops` as the app (stamped by
 * `recordLocalChanges`, so they merge like any other device's), and pushes right after an edit.
 * The sync server only ever sees encrypted batches, as with the app.
 *
 * React-free and platform-free: the caller supplies the transport, the unlocked data key and the
 * storage.
 */
import * as ops from '../domain/ops';
import type { DataKey } from '../domain/sync/crypto';
import { applyRemoteChanges, initSyncMeta, newDeviceId, recordLocalChanges, type SyncMeta } from '../domain/sync/replica';
import { type Database, emptyDatabase } from '../domain/types';
import { EMPTY_CURSOR, type SyncCursor, syncOnce } from '../sync/engine';
import type { SyncTransport } from '../sync/transport';

export interface DeviceState {
  version: 1;
  db: Database;
  meta: SyncMeta;
  cursor: SyncCursor;
}

/** Where a headless device keeps its replica between runs (saved whole, so data and cursor stay consistent). */
export interface DeviceStore {
  load(): Promise<DeviceState | null>;
  save(state: DeviceState): Promise<void>;
  /**
   * Runs `fn` while no other process uses this store (e.g. a file lock), so several processes can
   * share one replica: the device reloads the state inside the lock before each sync or edit.
   */
  exclusive?<T>(fn: () => Promise<T>): Promise<T>;
}

/** A store that keeps nothing between runs (tests). */
export function memoryStore(): DeviceStore & { state: DeviceState | null } {
  return {
    state: null,
    async load() {
      return this.state;
    },
    async save(s) {
      this.state = s;
    },
  };
}

export class HeadlessDevice {
  private state: DeviceState;
  /** Edits and syncs run one at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly transport: SyncTransport,
    private readonly key: DataKey,
    private readonly store: DeviceStore,
    private readonly name: string,
    private readonly platform: string,
    private readonly clock: () => Date,
    state: DeviceState,
  ) {
    this.state = state;
  }

  /**
   * Opens the device: loads its replica (or starts an empty one with a new device id), syncs, and
   * makes sure its own device record (shown as "Changed on …" in the app) is there.
   */
  static async open(opts: {
    transport: SyncTransport;
    key: DataKey;
    store: DeviceStore;
    /** Shown in the app's inspector ("Changed on …"). */
    name: string;
    platform?: string;
    now?: () => Date;
  }): Promise<HeadlessDevice> {
    const saved = await opts.store.load();
    const state: DeviceState =
      saved && saved.version === 1 && saved.meta?.deviceId
        ? saved
        : (() => {
            const db = emptyDatabase();
            return { version: 1 as const, db, meta: initSyncMeta(db, newDeviceId()), cursor: EMPTY_CURSOR };
          })();
    const device = new HeadlessDevice(opts.transport, opts.key, opts.store, opts.name, opts.platform ?? 'mcp', opts.now ?? (() => new Date()), state);
    await opts.transport.init();
    await device.sync();
    await device.edit((db, now) => ops.setDevice(db, device.deviceId, { name: device.name, platform: device.platform }, now));
    return device;
  }

  get deviceId(): string {
    return this.state.meta.deviceId;
  }

  /** The data as last synced. Call `refresh` first for the latest. */
  get db(): Database {
    return this.state.db;
  }

  /** Pulls (and pushes anything pending), then returns the data. */
  async refresh(): Promise<Database> {
    await this.sync();
    return this.state.db;
  }

  /**
   * Pulls, applies `fn` (an `ops` change) as this device's change, saves, and pushes. Returns the
   * new data. `fn` may also return a value alongside the data (e.g. a created id).
   */
  async edit<T = undefined>(fn: (db: Database, now: Date) => Database | [Database, T]): Promise<{ db: Database; result: T | undefined }> {
    return this.serial(async () => {
      await this.syncNow();
      const now = this.clock();
      const out = fn(this.state.db, now);
      const [next, result] = Array.isArray(out) ? out : [out, undefined];
      if (next !== this.state.db) {
        this.state = { ...this.state, db: next, meta: recordLocalChanges(this.state.meta, this.state.db, next, now.getTime()) };
        await this.store.save(this.state);
        await this.syncNow();
      }
      return { db: this.state.db, result };
    });
  }

  /** One sync cycle (pull, merge, push), saved before the cursor moves on. */
  sync(): Promise<void> {
    return this.serial(() => this.syncNow());
  }

  private async syncNow(): Promise<void> {
    const r = await syncOnce({
      transport: this.transport,
      key: this.key,
      cursor: this.state.cursor,
      read: () => ({ db: this.state.db, meta: this.state.meta }),
      apply: (changes) => {
        const m = applyRemoteChanges(this.state.db, this.state.meta, changes, this.clock().getTime());
        this.state = { ...this.state, db: m.db, meta: m.meta };
      },
    });
    this.state = { ...this.state, cursor: r.cursor };
    await this.store.save(this.state);
  }

  /** Runs `fn` after earlier operations, holding the store's lock and starting from its latest saved state. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const locked = async () => {
      if (!this.store.exclusive) return fn();
      return this.store.exclusive(async () => {
        const saved = await this.store.load();
        if (saved && saved.version === 1 && saved.meta?.deviceId) this.state = saved;
        return fn();
      });
    };
    const run = this.queue.then(locked, locked);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
