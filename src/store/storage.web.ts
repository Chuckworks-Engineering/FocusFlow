/**
 * Web storage adapter: IndexedDB (no size cap like localStorage's ~5 MB).
 * Falls back to localStorage if IndexedDB is unavailable (e.g. some private
 * browsing modes).
 */
import { DB_KEY as KEY } from './storageKeys';

const DB_NAME = 'focusflow';
const STORE = 'kv';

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

export async function loadRaw(key: string = KEY): Promise<string | null> {
  if (typeof window === 'undefined') return null; // static rendering
  if (!hasIndexedDb()) return localStorage.getItem(key);
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return localStorage.getItem(key);
  }
}

export async function saveRaw(json: string, key: string = KEY): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    localStorage.setItem(key, json);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(json, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(key, json);
  }
}
