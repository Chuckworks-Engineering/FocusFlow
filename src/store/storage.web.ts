/**
 * Web storage adapter: IndexedDB (no size cap like localStorage's ~5 MB).
 * Falls back to localStorage if IndexedDB is unavailable (e.g. some private
 * browsing modes).
 */
const DB_NAME = 'focusflow';
const STORE = 'kv';
const KEY = 'focusflow.db.v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function loadRaw(): Promise<string | null> {
  if (typeof window === 'undefined') return null; // static rendering
  if (!hasIndexedDb()) return localStorage.getItem(KEY);
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return localStorage.getItem(KEY);
  }
}

export async function saveRaw(json: string): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    localStorage.setItem(KEY, json);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(json, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(KEY, json);
  }
}
