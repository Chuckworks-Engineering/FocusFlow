/**
 * Attachment bytes in the browser: an IndexedDB database of its own
 * ("focusflow-files"), so the app's data store keeps its schema version.
 */
import { mimeFromName } from '../domain/attachments';
import type { BlobStore, PickedFile } from './types';

const DB_NAME = 'focusflow-files';
const STORE = 'files';

let opening: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function toBytes(v: unknown): Promise<Uint8Array | null> {
  if (v == null) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof Blob !== 'undefined' && v instanceof Blob) return new Uint8Array(await v.arrayBuffer());
  return null;
}

export const blobStore: BlobStore = {
  async has(id) {
    return (await run('readonly', (s) => s.count(id))) > 0;
  },
  async get(id) {
    return toBytes(await run('readonly', (s) => s.get(id)));
  },
  async put(id, bytes) {
    // Store a Blob: browsers keep large blobs out of the JS heap.
    await run('readwrite', (s) => s.put(new Blob([bytes as BlobPart]), id));
  },
  async delete(id) {
    await run('readwrite', (s) => s.delete(id));
  },
  async list() {
    return (await run('readonly', (s) => s.getAllKeys())).map(String);
  },
  async putPicked(id, picked) {
    if (!picked.blob) throw new Error('Nothing to store.');
    await run('readwrite', (s) => s.put(picked.blob!, id));
    return picked.blob.size;
  },
};

/** Opens the browser's file chooser. Resolves with [] if the user cancels (where the browser reports it). */
export function pickFiles(): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    const done = (files: PickedFile[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []).map((f) => ({ uri: '', name: f.name, mime: f.type || mimeFromName(f.name), size: f.size, blob: f }));
      done(files);
    });
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}

const objectUrls = new Map<string, string>();

async function urlFor(id: string, mime: string): Promise<string | null> {
  const cached = objectUrls.get(id);
  if (cached) return cached;
  const v = await run('readonly', (s) => s.get(id));
  if (v == null) return null;
  const blob = v instanceof Blob ? (v.type ? v : new Blob([v], { type: mime })) : new Blob([(await toBytes(v)) as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob.type === mime ? blob : new Blob([blob], { type: mime }));
  objectUrls.set(id, url);
  return url;
}

/** Opens a stored attachment in a new browser tab (images, PDFs, text), or downloads it if the browser can't show it. */
export async function openBlob(id: string, name: string, mime: string): Promise<void> {
  const url = await urlFor(id, mime);
  if (!url) throw new Error('The file isn’t on this device.');
  const showable = /^(image|text|audio|video)\//.test(mime) || mime === 'application/pdf';
  const a = document.createElement('a');
  a.href = url;
  if (showable) {
    a.target = '_blank';
    a.rel = 'noopener';
  } else {
    a.download = name;
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** A URI an <Image> can show, or null if the file isn't on this device. */
export function imageUriAsync(id: string, mime: string): Promise<string | null> {
  return urlFor(id, mime);
}
