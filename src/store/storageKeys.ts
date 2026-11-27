/** Storage keys shared by the native and web adapters. */
export const DB_KEY = 'focusflow.db.v1';
/** View preferences (focus, view filters): persisted, but not part of the data or undo history. */
export const PREFS_KEY = 'focusflow.prefs.v1';
/** Sync metadata (per-field clocks, deletion markers): saved alongside the data, never undone. */
export const SYNC_KEY = 'focusflow.sync.v1';
