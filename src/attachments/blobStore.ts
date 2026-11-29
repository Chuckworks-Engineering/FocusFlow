/**
 * Attachment bytes on Android/iOS: one file per attachment id in the app's
 * document directory (attachments/<id>). The web build resolves
 * `blobStore.web.ts` (IndexedDB) instead.
 */
import { Directory, File, Paths } from 'expo-file-system';

import type { BlobStore, PickedFile } from './types';
import { mimeFromName } from '../domain/attachments';

function dir(): Directory {
  const d = new Directory(Paths.document, 'attachments');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

const fileFor = (id: string) => new File(dir(), id);

export const blobStore: BlobStore = {
  async has(id) {
    return fileFor(id).exists;
  },
  async get(id) {
    const f = fileFor(id);
    return f.exists ? f.bytes() : null;
  },
  async put(id, bytes) {
    const f = fileFor(id);
    if (!f.exists) f.create({ intermediates: true });
    await f.write(bytes);
  },
  async delete(id) {
    const f = fileFor(id);
    if (f.exists) f.delete();
  },
  async list() {
    return dir()
      .list()
      .filter((e): e is File => e instanceof File)
      .map((f) => f.name);
  },
  async putPicked(id, picked) {
    const f = fileFor(id);
    if (f.exists) f.delete();
    await new File(picked.uri).copy(f);
    return f.size;
  },
};

/** Lets the user pick files with the system picker. Returns [] when cancelled. */
export async function pickFiles(): Promise<PickedFile[]> {
  const res = await File.pickFileAsync({ multipleFiles: true, mimeTypes: '*/*' });
  if (res.canceled) return [];
  return res.result.map((f) => {
    const name = f.name || 'Attachment';
    return { uri: f.uri, name, mime: f.type || mimeFromName(name), size: f.size ?? 0 };
  });
}

/** Opens a stored attachment in a viewer app (Android: ACTION_VIEW). The file is copied under its own name first, so the viewer shows the right name and type. */
export async function openBlob(id: string, name: string, mime: string): Promise<void> {
  const src = fileFor(id);
  if (!src.exists) throw new Error('The file isn’t on this device.');
  const openDir = new Directory(Paths.cache, 'open', id);
  if (!openDir.exists) openDir.create({ intermediates: true, idempotent: true });
  const target = new File(openDir, name.replace(/[\\/]/g, '_') || id);
  if (target.exists) target.delete();
  await src.copy(target);
  await target.preview({ mimeType: mime });
}

/** A URI an <Image> can show, or null if the file isn't on this device. */
export async function imageUriAsync(id: string, _mime: string): Promise<string | null> {
  const f = fileFor(id);
  return f.exists ? f.uri : null;
}
