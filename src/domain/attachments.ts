/**
 * Attachments: files on actions, projects and notes.
 *
 * Records (name, type, size, owner) live in `db.attachments` and sync like
 * everything else. The bytes are stored per device (src/attachments) and,
 * with sync on, uploaded encrypted to the sync folder as `files/<id>.ffa`;
 * other devices download a file when it's opened.
 *
 * Readers tolerate merged states: an attachment whose owner is missing
 * (deleted on another device) is hidden, and its file is cleaned up later
 * (see `attachmentFileFate`).
 */
import { toISO } from './dates';
import { newId } from './ids';
import { EXISTS, type SyncMeta } from './sync/replica';
import { parseHLC } from './sync/hlc';
import type { Attachment, AttachmentOwner, Database, ID } from './types';

/** Largest file that can be attached (bytes). Encrypted and encoded as text it stays under the sync server's 20 MB upload limit. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** How long a file is kept after its attachment (or its owner) was deleted, so undo and late merges can still bring it back. */
export const ATTACHMENT_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

/** Name of an attachment's encrypted file in the sync folder's files/ directory. */
export const ATTACHMENT_SUFFIX = '.ffa';
export const attachmentFileName = (id: ID) => `${id}${ATTACHMENT_SUFFIX}`;
export const attachmentIdOf = (fileName: string): ID | null => (fileName.endsWith(ATTACHMENT_SUFFIX) ? fileName.slice(0, -ATTACHMENT_SUFFIX.length) : null);

const OWNER_COLLECTION = { task: 'tasks', project: 'projects', note: 'notes' } as const;

export function ownerExists(db: Database, a: Pick<Attachment, 'ownerKind' | 'ownerId'>): boolean {
  const coll = OWNER_COLLECTION[a.ownerKind];
  return !!coll && !!db[coll][a.ownerId];
}

/** The attachments shown on an item, oldest first. */
export function attachmentsOf(db: Pick<Database, 'attachments'>, ownerKind: AttachmentOwner, ownerId: ID): Attachment[] {
  return Object.values(db.attachments ?? {})
    .filter((a) => a.ownerKind === ownerKind && a.ownerId === ownerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
}

/** Number of attachments per owner id (for row indicators). */
export function attachmentCounts(db: Database): Map<ID, number> {
  const out = new Map<ID, number>();
  for (const a of Object.values(db.attachments ?? {})) if (ownerExists(db, a)) out.set(a.ownerId, (out.get(a.ownerId) ?? 0) + 1);
  return out;
}

const ownersCache = new WeakMap<object, Set<ID>>();
/** Ids of items that have at least one attachment (cached per attachments object, for row indicators). */
export function idsWithAttachments(attachments: Record<ID, Attachment> | undefined): Set<ID> {
  if (!attachments) return new Set();
  let set = ownersCache.get(attachments);
  if (!set) {
    set = new Set(Object.values(attachments).map((a) => a.ownerId));
    ownersCache.set(attachments, set);
  }
  return set;
}

export interface NewAttachment {
  name: string;
  mime: string;
  size: number;
}

/** Adds an attachment record. The caller stores the bytes under the returned id first. */
export function addAttachment(db: Database, ownerKind: AttachmentOwner, ownerId: ID, file: NewAttachment, now = new Date(), id: ID = newId()): [Database, ID] {
  if (!ownerExists(db, { ownerKind, ownerId })) return [db, id];
  const iso = toISO(now);
  const a: Attachment = { id, ownerKind, ownerId, name: cleanName(file.name), mime: file.mime || 'application/octet-stream', size: Math.max(0, Math.round(file.size)), createdAt: iso, modifiedAt: iso };
  return [{ ...db, attachments: { ...(db.attachments ?? {}), [id]: a } }, id];
}

export function renameAttachment(db: Database, id: ID, name: string, now = new Date()): Database {
  const a = db.attachments?.[id];
  const clean = cleanName(name);
  if (!a || !name.trim() || clean === a.name) return db;
  return { ...db, attachments: { ...db.attachments, [id]: { ...a, name: clean, modifiedAt: toISO(now) } } };
}

export function deleteAttachment(db: Database, id: ID): Database {
  if (!db.attachments?.[id]) return db;
  const attachments = { ...db.attachments };
  delete attachments[id];
  return { ...db, attachments };
}

/** Removes attachment records whose owner no longer exists (called by the delete ops, so deleting an item takes its attachments with it). */
export function dropOrphanAttachments(db: Database): Database {
  const all = db.attachments ?? {};
  let attachments: Record<ID, Attachment> | null = null;
  for (const a of Object.values(all)) {
    if (ownerExists(db, a)) continue;
    attachments ??= { ...all };
    delete attachments[a.id];
  }
  return attachments ? { ...db, attachments } : db;
}

/** A file name without path separators or control characters. */
export function cleanName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'Attachment').slice(0, 200);
}

/**
 * What to do with a stored file (locally or in the sync folder):
 *  - 'keep': its attachment exists and its owner too;
 *  - 'wait': it's gone, but recently, or we can't tell yet (a record that
 *    hasn't arrived by sync yet): keep the file for now;
 *  - 'delete': the attachment (or its owner) was deleted more than the grace period ago.
 */
export function attachmentFileFate(db: Database, meta: SyncMeta | null, id: ID, nowMs: number, graceMs = ATTACHMENT_GRACE_MS): 'keep' | 'wait' | 'delete' {
  const a = db.attachments?.[id];
  if (a) {
    if (ownerExists(db, a)) return 'keep';
    return deletedLongAgo(meta, `${OWNER_COLLECTION[a.ownerKind]}/${a.ownerId}`, nowMs, graceMs) ? 'delete' : 'wait';
  }
  return deletedLongAgo(meta, `attachments/${id}`, nowMs, graceMs) ? 'delete' : 'wait';
}

function deletedLongAgo(meta: SyncMeta | null, key: string, nowMs: number, graceMs: number): boolean {
  if (!meta) return false;
  const stamp = meta.clocks[key]?.[EXISTS];
  if (!stamp || meta.graveyard[key]?.[EXISTS] !== false) return false;
  return nowMs - parseHLC(stamp).wall >= graceMs;
}

/** "2.4 MB", "830 KB", "12 bytes". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} ${n === 1 ? 'byte' : 'bytes'}`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** Rough kind for picking an icon and deciding whether to show a preview. */
export function attachmentKind(mime: string, name = ''): 'image' | 'pdf' | 'audio' | 'video' | 'text' | 'other' {
  const m = mime.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('text/')) return 'text';
  return 'other';
}

/** A MIME type guessed from a file name, for pickers that don't report one. */
export function mimeFromName(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
    pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip',
  };
  return map[ext] ?? 'application/octet-stream';
}
