/** Adding, opening and removing attachments (UI-level: pickers, the file store and the undoable commit). */
import { addAttachment, deleteAttachment, formatBytes, MAX_ATTACHMENT_BYTES, renameAttachment } from '../domain/attachments';
import { newId } from '../domain/ids';
import type { AttachmentOwner, ID } from '../domain/types';
import { useStore } from '../store/useStore';
import { ensureAttachmentFile } from '../sync/controller';
import { blobStore, openBlob } from './blobStore';
import type { PickedFile } from './types';

/** Stores picked files and adds them to an item as one undo step. Files over the size limit are skipped with a message. */
export async function attachFiles(ownerKind: AttachmentOwner, ownerId: ID, files: PickedFile[]): Promise<number> {
  const { notify } = useStore.getState();
  const added: { id: ID; name: string; mime: string; size: number }[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    if (f.size > MAX_ATTACHMENT_BYTES) {
      skipped.push(f.name);
      continue;
    }
    const id = newId();
    try {
      const size = await blobStore.putPicked(id, f);
      if (size > MAX_ATTACHMENT_BYTES) {
        await blobStore.delete(id);
        skipped.push(f.name);
        continue;
      }
      added.push({ id, name: f.name, mime: f.mime, size: size || f.size });
    } catch (e) {
      notify(`Couldn’t add ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (added.length) {
    const now = new Date();
    useStore.getState().commit((db) => added.reduce((acc, a) => addAttachment(acc, ownerKind, ownerId, a, now, a.id)[0], db));
  }
  if (skipped.length) notify(`${skipped.join(', ')} ${skipped.length === 1 ? 'is' : 'are'} larger than ${formatBytes(MAX_ATTACHMENT_BYTES)} and wasn’t added.`);
  else if (added.length) notify(added.length === 1 ? `Attached “${added[0].name}”` : `Attached ${added.length} files`);
  return added.length;
}

/** Opens an attachment, downloading it first if it was added on another device. */
export async function openAttachment(id: ID): Promise<void> {
  const a = useStore.getState().db.attachments[id];
  if (!a) return;
  await ensureAttachmentFile(id);
  await openBlob(id, a.name, a.mime);
}

export function removeAttachment(id: ID): void {
  const a = useStore.getState().db.attachments[id];
  if (!a) return;
  useStore.getState().commit((db) => deleteAttachment(db, id));
  useStore.getState().notify(`Removed “${a.name}”`);
}

export function renameAttachmentTo(id: ID, name: string): void {
  useStore.getState().commit((db) => renameAttachment(db, id, name));
}
