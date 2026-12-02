/**
 * In a browser, site data is "best-effort" by default: the browser may evict it
 * (IndexedDB included) when the disk runs low or the site isn't visited for a
 * while. navigator.storage.persist() asks it to keep FocusFlow's data until the
 * user clears it. Chrome decides on its own (more readily for sites used often
 * or installed); Firefox asks the user once. It doesn't override "clear site
 * data on close" settings, and each address (origin) has its own storage.
 */
export const persistenceApplies = true;

type StorageManagerLike = { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> };
const manager = (): StorageManagerLike | undefined => (typeof navigator !== 'undefined' ? (navigator.storage as StorageManagerLike | undefined) : undefined);

export async function isStoragePersistent(): Promise<boolean | null> {
  const m = manager();
  if (!m?.persisted) return null;
  try {
    return await m.persisted();
  } catch {
    return null;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  const m = manager();
  if (!m?.persist) return false;
  try {
    if (m.persisted && (await m.persisted())) return true;
    return await m.persist();
  } catch {
    return false;
  }
}
