/**
 * Asking the platform to keep FocusFlow's storage. On Android app storage is
 * never evicted, so there's nothing to ask; the web build resolves
 * persistence.web.ts (navigator.storage.persist()).
 */
export const persistenceApplies = false;

/** Whether storage is protected from eviction; null if the platform can't tell. */
export async function isStoragePersistent(): Promise<boolean | null> {
  return true;
}

/** Asks for persistent storage. Resolves with the result (true when granted or not needed). */
export async function requestPersistentStorage(): Promise<boolean> {
  return true;
}
