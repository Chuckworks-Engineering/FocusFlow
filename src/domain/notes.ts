/** Notes: reference material kept beside your actions (Tools → Notes). Bodies are Markdown. */
import { dropOrphanAttachments } from './attachments';
import { toISO } from './dates';
import { newId } from './ids';
import type { Database, ID, Note } from './types';

export function createNote(db: Database, input: Partial<Pick<Note, 'title' | 'body' | 'pinned'>> = {}, now = new Date()): [Database, ID] {
  const id = newId();
  const iso = toISO(now);
  const note: Note = { id, title: input.title ?? '', body: input.body ?? '', pinned: input.pinned ?? false, createdAt: iso, modifiedAt: iso };
  return [{ ...db, notes: { ...db.notes, [id]: note } }, id];
}

export function updateNote(db: Database, id: ID, patch: Partial<Pick<Note, 'title' | 'body' | 'pinned'>>, now = new Date()): Database {
  const n = db.notes[id];
  if (!n) return db;
  const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => patch[k] !== undefined && patch[k] !== n[k]);
  if (!changed) return db;
  return { ...db, notes: { ...db.notes, [id]: { ...n, ...patch, modifiedAt: toISO(now) } } };
}

export function deleteNote(db: Database, id: ID): Database {
  if (!db.notes[id]) return db;
  const notes = { ...db.notes };
  delete notes[id];
  return dropOrphanAttachments({ ...db, notes });
}

/** The title to show: the note's title, else its first non-empty line (without Markdown markers), else "Untitled". */
export function noteDisplayTitle(n: Pick<Note, 'title' | 'body'>): string {
  if (n.title.trim()) return n.title.trim();
  const line = n.body
    .split('\n')
    .map((l) => l.replace(/^\s*(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '').replace(/[*_~`]/g, '').trim())
    .find(Boolean);
  return line ? line.slice(0, 80) : 'Untitled';
}

/** Pinned first, then most recently changed. */
export function sortedNotes(db: Database): Note[] {
  return Object.values(db.notes).sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.modifiedAt.localeCompare(a.modifiedAt) || a.id.localeCompare(b.id),
  );
}

/** Notes whose title or body contains the query (case-insensitive), in list order. */
export function searchNotes(db: Database, query: string): Note[] {
  const q = query.trim().toLowerCase();
  const all = sortedNotes(db);
  return q ? all.filter((n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)) : all;
}
