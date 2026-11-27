/**
 * Focus: temporarily limit the whole app to chosen projects and folders.
 *
 * Applied by deriving a reduced Database for display (`focusDatabase`), so
 * every perspective, badge and list respects it automatically. Edits always
 * go to the full database.
 *
 * Rules:
 *  - A project is in focus if it is listed, or is inside a listed folder
 *    (at any depth).
 *  - Actions follow their project. Inbox actions stay visible when
 *    `includeInbox` is on.
 *  - Folders kept for display: focused folders, their sub-folders, and the
 *    ancestors of anything in focus (so paths still read correctly).
 *  - Tags and custom perspectives are untouched (they just see fewer actions).
 *  - References to deleted projects/folders are ignored; a focus with
 *    nothing left in it counts as no focus.
 */
import type { Database, ID } from './types';

export interface Focus {
  projectIds: ID[];
  folderIds: ID[];
  includeInbox: boolean;
}

export const EMPTY_FOCUS: Focus = { projectIds: [], folderIds: [], includeInbox: true };

/** Drops ids that no longer exist. Returns null when nothing is left to focus on. */
export function pruneFocus(db: Database, focus: Focus | null): Focus | null {
  if (!focus) return null;
  const projectIds = focus.projectIds.filter((id) => db.projects[id]);
  const folderIds = focus.folderIds.filter((id) => db.folders[id]);
  if (projectIds.length === 0 && folderIds.length === 0) return null;
  if (projectIds.length === focus.projectIds.length && folderIds.length === focus.folderIds.length) return focus;
  return { ...focus, projectIds, folderIds };
}

function folderChain(db: Database, folderId: ID | null): ID[] {
  const out: ID[] = [];
  let cur = folderId;
  let guard = 0;
  while (cur && db.folders[cur] && guard++ < 64) {
    out.push(cur);
    cur = db.folders[cur].parentId;
  }
  return out;
}

export function projectInFocus(db: Database, projectId: ID, focus: Focus): boolean {
  if (focus.projectIds.includes(projectId)) return true;
  const p = db.projects[projectId];
  if (!p) return false;
  const wanted = new Set(focus.folderIds);
  return folderChain(db, p.folderId).some((id) => wanted.has(id));
}

/** The database as seen while focused. Returns `db` itself when focus is null/empty. */
export function focusDatabase(db: Database, rawFocus: Focus | null): Database {
  const focus = pruneFocus(db, rawFocus);
  if (!focus) return db;

  const projects: Database['projects'] = {};
  const keepFolders = new Set<ID>();
  for (const p of Object.values(db.projects)) {
    if (!projectInFocus(db, p.id, focus)) continue;
    projects[p.id] = p;
    folderChain(db, p.folderId).forEach((id) => keepFolders.add(id));
  }
  // Focused folders, their ancestors and all their sub-folders (even if empty).
  const focusedFolders = new Set(focus.folderIds);
  for (const f of Object.values(db.folders)) {
    const chain = folderChain(db, f.id);
    if (chain.some((id) => focusedFolders.has(id))) chain.forEach((id) => keepFolders.add(id));
  }
  for (const id of focus.folderIds) folderChain(db, id).forEach((x) => keepFolders.add(x));

  const folders: Database['folders'] = {};
  for (const id of keepFolders) folders[id] = db.folders[id];

  const tasks: Database['tasks'] = {};
  for (const t of Object.values(db.tasks)) {
    if (t.projectId ? projects[t.projectId] : focus.includeInbox) tasks[t.id] = t;
  }
  return { ...db, projects, folders, tasks };
}

/** Short label, e.g. "Work, Acme +2". */
export function describeFocus(db: Database, focus: Focus): string {
  const names = [
    ...focus.folderIds.map((id) => db.folders[id]?.title),
    ...focus.projectIds.map((id) => db.projects[id]?.title || (db.projects[id] ? 'Untitled Project' : undefined)),
  ].filter((x): x is string => !!x);
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

export function toggleId(ids: ID[], id: ID): ID[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
