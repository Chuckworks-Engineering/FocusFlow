/** Storage keys shared by the native and web adapters. */
export const DB_KEY = 'focusflow.db.v1';
/** View preferences (focus, view filters): persisted, but not part of the data or undo history. */
export const PREFS_KEY = 'focusflow.prefs.v1';
/** Sync metadata (per-field clocks, deletion markers): saved alongside the data, never undone. */
export const SYNC_KEY = 'focusflow.sync.v1';
/** Sync settings for this device (where to sync, sign-in, the data key, progress). Never in backups or undo. */
export const SYNC_CONFIG_KEY = 'focusflow.syncconfig.v1';
/** Arrival reminders on this device (watched places, when each last reminded). Not synced or backed up. */
export const ARRIVALS_KEY = 'focusflow.arrivals.v1';
