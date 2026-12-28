/**
 * Pure, immutable operations on a Database. Each returns a new Database
 * (sharing unchanged records), which makes undo, persistence and future
 * sync straightforward.
 */
import { addDays, startOfDay, toISO } from './dates';
import { newId, stableId } from './ids';
import { compareByOrder, positionAfterAll, positionAt } from './order';
import { dropOrphanAttachments } from './attachments';
import { canWaitFor } from './dependencies';
import { emptyGroup, pruneRule } from './customPerspectives';
import { normalizePlace } from './places';
import { nextOccurrence } from './repeat';
import { buildIndex, descendantIds } from './status';
import type { Database, Device, Folder, ID, Perspective, Project, RuleGroup, Tag, Task } from './types';

const nowISO = (now: Date) => toISO(now);

// ---------------------------------------------------------------- helpers

function siblingsOf(db: Database, projectId: ID | null, parentId: ID | null, excludeId?: ID): Task[] {
  return Object.values(db.tasks)
    .filter((t) => t.id !== excludeId)
    .filter((t) => (parentId ? t.parentId === parentId : !t.parentId && t.projectId === projectId))
    .sort(compareByOrder);
}

/**
 * Gives `id` (already in `tasks`) the position `index` among `sibs` (sorted,
 * excluding it). Only that task changes, unless the gap is exhausted and the
 * siblings must be respaced (rare).
 */
function place<T extends { id: ID; order: number; modifiedAt: string }>(records: Record<ID, T>, sibs: T[], id: ID, index: number, now: Date) {
  let pos = positionAt(sibs, index);
  if ('renumber' in pos) {
    const respaced = sibs.map((s, i) => ({ ...s, order: i }));
    respaced.forEach((s) => {
      if (records[s.id].order !== s.order) records[s.id] = { ...records[s.id], order: s.order, modifiedAt: nowISO(now) };
    });
    pos = positionAt(respaced, index) as { order: number };
  }
  if (records[id].order !== pos.order) records[id] = { ...records[id], order: pos.order, modifiedAt: nowISO(now) };
}

/** Where to insert among `sibs` (sorted, without the moved item): after `afterId`, else before `beforeId`, else at the end. */
function indexNear(sibs: { id: ID }[], afterId?: ID | null, beforeId?: ID | null): number {
  const a = afterId ? sibs.findIndex((s) => s.id === afterId) : -1;
  if (a >= 0) return a + 1;
  const b = beforeId ? sibs.findIndex((s) => s.id === beforeId) : -1;
  return b >= 0 ? b : sibs.length;
}

function setTask(db: Database, task: Task): Database {
  return { ...db, tasks: { ...db.tasks, [task.id]: task } };
}

function setProject(db: Database, p: Project): Database {
  return { ...db, projects: { ...db.projects, [p.id]: p } };
}

// ---------------------------------------------------------------- tasks

export interface NewTaskInput extends Partial<Omit<Task, 'id' | 'createdAt' | 'modifiedAt'>> {
  /** Insert directly after this sibling. Defaults to the end of the list. */
  afterId?: ID | null;
}

export function createTask(db: Database, input: NewTaskInput, now = new Date()): [Database, ID] {
  const id = newId();
  const parent = input.parentId ? db.tasks[input.parentId] : undefined;
  const projectId = parent ? parent.projectId : input.projectId ?? null;
  const parentId = parent ? parent.id : null;
  // A new action starts with the tags of the group or project it's created in (tags cascade).
  const container = parent ?? (projectId ? db.projects[projectId] : undefined);
  const tagIds = [...new Set([...(input.tagIds ?? []), ...(container?.tagIds ?? []).filter((t) => db.tags[t])])];
  const task: Task = {
    id,
    title: input.title ?? '',
    note: input.note ?? '',
    tagIds,
    flagged: input.flagged ?? false,
    deferDate: input.deferDate ?? null,
    dueDate: input.dueDate ?? null,
    estimatedMinutes: input.estimatedMinutes ?? null,
    repeat: input.repeat ?? null,
    completedAt: null,
    droppedAt: null,
    completeWithLastAction: input.completeWithLastAction ?? true,
    projectId,
    parentId,
    order: 0,
    childOrdering: input.childOrdering ?? 'parallel',
    createdAt: nowISO(now),
    modifiedAt: nowISO(now),
  };
  // Only set when given, so actions without a place keep no field for it.
  const ownPlace = normalizePlace(input.place);
  if (ownPlace) task.place = ownPlace;
  const sibs = siblingsOf(db, projectId, parentId);
  const afterIdx = input.afterId ? sibs.findIndex((s) => s.id === input.afterId) : -1;
  const tasks = { ...db.tasks, [id]: task };
  place(tasks, sibs, id, afterIdx >= 0 ? afterIdx + 1 : sibs.length, now);
  return [{ ...db, tasks }, id];
}

export function updateTask(db: Database, id: ID, patch: Partial<Task>, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t) return db;
  const { id: _ignore, ...rest } = patch;
  return setTask(db, { ...t, ...rest, modifiedAt: nowISO(now) });
}

/** Makes `taskId` wait for `prereqId` (no-op when `canWaitFor` refuses: cycles, same subtree…). */
export function addPrerequisite(db: Database, taskId: ID, prereqId: ID, now = new Date()): Database {
  if (!canWaitFor(buildIndex(db, now), taskId, prereqId)) return db;
  const t = db.tasks[taskId];
  return setTask(db, { ...t, waitsFor: [...(t.waitsFor ?? []), prereqId], modifiedAt: nowISO(now) });
}

/** Removes a prerequisite; drops the field when none are left. */
export function removePrerequisite(db: Database, taskId: ID, prereqId: ID, now = new Date()): Database {
  const t = db.tasks[taskId];
  if (!t || !(t.waitsFor ?? []).includes(prereqId)) return db;
  const { waitsFor, ...rest } = t;
  const left = (waitsFor ?? []).filter((id) => id !== prereqId);
  return setTask(db, { ...rest, ...(left.length ? { waitsFor: left } : {}), modifiedAt: nowISO(now) } as Task);
}

export function deleteTask(db: Database, id: ID): Database {
  if (!db.tasks[id]) return db;
  const index = buildIndex(db);
  const doomed = new Set([id, ...descendantIds(index, id)]);
  const tasks: Record<ID, Task> = {};
  for (const [k, v] of Object.entries(db.tasks)) if (!doomed.has(k)) tasks[k] = v;
  return dropOrphanAttachments({ ...db, tasks });
}

/** Moves a task (and its subtree) to a new container at `index` (default end). */
export function moveTask(
  db: Database,
  id: ID,
  dest: { projectId: ID | null; parentId: ID | null; index?: number },
  now = new Date(),
): Database {
  const t = db.tasks[id];
  if (!t) return db;
  const index = buildIndex(db);
  if (dest.parentId && (dest.parentId === id || descendantIds(index, id).includes(dest.parentId))) return db;
  const parent = dest.parentId ? db.tasks[dest.parentId] : undefined;
  const projectId = parent ? parent.projectId : dest.projectId;
  const parentId = parent ? parent.id : null;

  const tasks = { ...db.tasks };
  const moved: Task = { ...t, projectId, parentId, modifiedAt: nowISO(now) };
  tasks[id] = moved;
  // Project membership flows down the subtree.
  if (projectId !== t.projectId) {
    for (const d of descendantIds(index, id)) tasks[d] = { ...tasks[d], projectId, modifiedAt: nowISO(now) };
  }
  const newSibs = siblingsOf({ ...db, tasks }, projectId, parentId, id);
  const at = dest.index === undefined ? newSibs.length : Math.max(0, Math.min(dest.index, newSibs.length));
  place(tasks, newSibs, id, at, now);
  return { ...db, tasks };
}

/** Makes the task a child of its previous sibling (outline "indent"). */
export function indentTask(db: Database, id: ID, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t) return db;
  const sibs = siblingsOf(db, t.projectId, t.parentId);
  const i = sibs.findIndex((s) => s.id === id);
  if (i <= 0) return db;
  const newParent = sibs[i - 1];
  return moveTask(db, id, { projectId: newParent.projectId, parentId: newParent.id }, now);
}

/** Moves the task out of its parent, placing it right after the parent. */
export function outdentTask(db: Database, id: ID, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t || !t.parentId) return db;
  const parent = db.tasks[t.parentId];
  // Parent deleted elsewhere (possible after sync): it's already shown top-level; make that real.
  if (!parent) return moveTask(db, id, { projectId: t.projectId, parentId: null }, now);
  const parentSibs = siblingsOf(db, parent.projectId, parent.parentId);
  const pi = parentSibs.findIndex((s) => s.id === parent.id);
  return moveTask(db, id, { projectId: parent.projectId, parentId: parent.parentId, index: pi + 1 }, now);
}

/**
 * Moves a task (and its subtree) next to a sibling: after `afterId`, else before
 * `beforeId`, else to the end (drag and drop). Hidden siblings keep their places.
 */
export function moveTaskTo(
  db: Database,
  id: ID,
  dest: { projectId: ID | null; parentId: ID | null; afterId?: ID | null; beforeId?: ID | null },
  now = new Date(),
): Database {
  const t = db.tasks[id];
  if (!t) return db;
  const parent = dest.parentId ? db.tasks[dest.parentId] : undefined;
  const projectId = parent ? parent.projectId : dest.projectId;
  const sibs = siblingsOf(db, projectId, parent ? parent.id : null, id);
  return moveTask(db, id, { projectId, parentId: parent ? parent.id : null, index: indexNear(sibs, dest.afterId, dest.beforeId) }, now);
}

export function shiftTask(db: Database, id: ID, delta: -1 | 1, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t) return db;
  const sibs = siblingsOf(db, t.projectId, t.parentId);
  const i = sibs.findIndex((s) => s.id === id);
  const j = i + delta;
  if (j < 0 || j >= sibs.length) return db;
  // Re-place it among the others at its new index (only this task changes).
  const tasks = { ...db.tasks };
  place(tasks, sibs.filter((s) => s.id !== id), id, j, now);
  return { ...db, tasks };
}

/** Clones a task subtree as a fresh, uncompleted copy (used for repeats). */
function cloneSubtree(db: Database, rootId: ID, rootPatch: Partial<Task>, now: Date): Database {
  const index = buildIndex(db, now);
  const idMap = new Map<ID, ID>();
  const ids = [rootId, ...descendantIds(index, rootId)];
  // Deterministic ids, so the same completion on two devices produces the same next
  // occurrence. (If that id already exists locally, e.g. the task was uncompleted and
  // completed again, fall back to a fresh id.)
  const derivedRoot = stableId(`repeat:${rootId}`);
  const newRoot = db.tasks[derivedRoot] ? newId() : derivedRoot;
  ids.forEach((old) => idMap.set(old, old === rootId ? newRoot : stableId(`repeat-child:${newRoot}:${old}`)));
  const tasks = { ...db.tasks };
  for (const old of ids) {
    const src = db.tasks[old];
    const copy: Task = {
      ...src,
      id: idMap.get(old)!,
      parentId: old === rootId ? src.parentId : idMap.get(src.parentId!) ?? src.parentId,
      completedAt: null,
      droppedAt: null,
      createdAt: nowISO(now),
      modifiedAt: nowISO(now),
      ...(old === rootId ? rootPatch : {}),
    };
    tasks[copy.id] = copy;
  }
  return { ...db, tasks };
}

/** If every child of a container is done, complete containers that opt in. */
function cascadeCompletion(db: Database, task: Task, now: Date): Database {
  let current: Database = db;
  let parentId = task.parentId;
  let projectId = task.projectId;
  while (parentId) {
    const parent = current.tasks[parentId];
    if (!parent || parent.completedAt || parent.droppedAt || !parent.completeWithLastAction) return current;
    const kids = Object.values(current.tasks).filter((k) => k.parentId === parentId);
    if (kids.some((k) => !k.completedAt && !k.droppedAt)) return current;
    current = completeTask(current, parentId, now, { cascade: false });
    projectId = parent.projectId;
    parentId = parent.parentId;
  }
  if (projectId) {
    const p = current.projects[projectId];
    if (p && p.status === 'active' && p.completeWithLastAction && p.type !== 'singleActions') {
      const roots = Object.values(current.tasks).filter((k) => k.projectId === projectId && !k.parentId);
      if (roots.length > 0 && roots.every((k) => k.completedAt || k.droppedAt)) {
        current = completeProject(current, projectId, now);
      }
    }
  }
  return current;
}

export function completeTask(db: Database, id: ID, now = new Date(), opts = { cascade: true }): Database {
  const t = db.tasks[id];
  if (!t || t.completedAt) return db;
  let next: Database = db;
  // A repeating task spawns its next occurrence before being completed.
  if (t.repeat) {
    const dates = nextOccurrence(t.repeat, t, now);
    const before = new Set(Object.keys(next.tasks));
    next = cloneSubtree(next, id, dates, now);
    // Put the new occurrence right after the original.
    const cloneId = Object.keys(next.tasks).find((k) => !before.has(k) && next.tasks[k].parentId === t.parentId && next.tasks[k].projectId === t.projectId)!;
    const sibs = siblingsOf(next, t.projectId, t.parentId, cloneId);
    const tasks = { ...next.tasks };
    place(tasks, sibs, cloneId, sibs.findIndex((s) => s.id === id) + 1, now);
    next = { ...next, tasks };
  }
  // Completing a group completes its remaining children too.
  const index = buildIndex(next, now);
  const tasks = { ...next.tasks };
  for (const d of descendantIds(index, id)) {
    if (!tasks[d].completedAt && !tasks[d].droppedAt) tasks[d] = { ...tasks[d], completedAt: nowISO(now), modifiedAt: nowISO(now) };
  }
  tasks[id] = { ...tasks[id], completedAt: nowISO(now), modifiedAt: nowISO(now) };
  next = { ...next, tasks };
  return opts.cascade ? cascadeCompletion(next, t, now) : next;
}

export function uncompleteTask(db: Database, id: ID, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t || !t.completedAt) return db;
  let next = updateTask(db, id, { completedAt: null }, now);
  // Re-open completed ancestors so the task becomes visible again.
  let pid = t.parentId;
  let guard = 0;
  while (pid && guard++ < 256) {
    const p = next.tasks[pid];
    if (!p) break;
    if (p.completedAt) next = updateTask(next, pid, { completedAt: null }, now);
    pid = p.parentId;
  }
  if (t.projectId) {
    const p = next.projects[t.projectId];
    if (p && p.status === 'completed') next = setProject(next, { ...p, status: 'active', completedAt: null, modifiedAt: nowISO(now) });
  }
  return next;
}

export function toggleTaskComplete(db: Database, id: ID, now = new Date()): Database {
  const t = db.tasks[id];
  if (!t) return db;
  return t.completedAt ? uncompleteTask(db, id, now) : completeTask(db, id, now);
}

export function setTaskDropped(db: Database, id: ID, dropped: boolean, now = new Date()): Database {
  return updateTask(db, id, { droppedAt: dropped ? nowISO(now) : null }, now);
}

// ---------------------------------------------------------------- projects

export function createProject(
  db: Database,
  input: Partial<Omit<Project, 'id' | 'createdAt' | 'modifiedAt'>>,
  now = new Date(),
): [Database, ID] {
  const id = newId();
  const folderId = input.folderId ?? null;
  const sibs = Object.values(db.projects).filter((p) => (p.folderId ?? null) === folderId);
  const interval = input.reviewIntervalDays ?? db.settings.defaultReviewIntervalDays;
  const p: Project = {
    id,
    title: input.title ?? '',
    note: input.note ?? '',
    tagIds: input.tagIds ?? [],
    flagged: input.flagged ?? false,
    deferDate: input.deferDate ?? null,
    dueDate: input.dueDate ?? null,
    estimatedMinutes: input.estimatedMinutes ?? null,
    repeat: null,
    completedAt: null,
    droppedAt: null,
    completeWithLastAction: input.completeWithLastAction ?? false,
    folderId,
    order: input.order ?? positionAfterAll(sibs),
    status: input.status ?? 'active',
    type: input.type ?? 'parallel',
    reviewIntervalDays: interval,
    lastReviewedAt: null,
    nextReviewAt: input.nextReviewAt ?? toISO(addDays(startOfDay(now), interval)),
    createdAt: nowISO(now),
    modifiedAt: nowISO(now),
  };
  return [setProject(db, p), id];
}

export function updateProject(db: Database, id: ID, patch: Partial<Project>, now = new Date()): Database {
  const p = db.projects[id];
  if (!p) return db;
  const { id: _ignore, ...rest } = patch;
  const next: Project = { ...p, ...rest, modifiedAt: nowISO(now) };
  if (rest.status) {
    next.completedAt = rest.status === 'completed' ? p.completedAt ?? nowISO(now) : null;
    next.droppedAt = rest.status === 'dropped' ? p.droppedAt ?? nowISO(now) : null;
  }
  return setProject(db, next);
}

export function completeProject(db: Database, id: ID, now = new Date()): Database {
  return updateProject(db, id, { status: 'completed' }, now);
}

export function deleteProject(db: Database, id: ID): Database {
  if (!db.projects[id]) return db;
  const projects = { ...db.projects };
  delete projects[id];
  const tasks: Record<ID, Task> = {};
  for (const [k, v] of Object.entries(db.tasks)) if (v.projectId !== id) tasks[k] = v;
  return dropOrphanAttachments(prunePerspectives({ ...db, projects, tasks }, { projects: new Set([id]) }));
}

/** Marks a project reviewed and schedules the next review. */
export function markReviewed(db: Database, id: ID, now = new Date()): Database {
  const p = db.projects[id];
  if (!p) return db;
  return updateProject(
    db,
    id,
    { lastReviewedAt: nowISO(now), nextReviewAt: toISO(addDays(startOfDay(now), Math.max(1, p.reviewIntervalDays))) },
    now,
  );
}

// ---------------------------------------------------------------- folders

export function createFolder(db: Database, title: string, parentId: ID | null = null, now = new Date()): [Database, ID] {
  const id = newId();
  const sibs = Object.values(db.folders).filter((f) => f.parentId === parentId);
  const f: Folder = {
    id,
    title,
    parentId,
    order: positionAfterAll(sibs),
    status: 'active',
    createdAt: nowISO(now),
    modifiedAt: nowISO(now),
  };
  return [{ ...db, folders: { ...db.folders, [id]: f } }, id];
}

export function updateFolder(db: Database, id: ID, patch: Partial<Folder>, now = new Date()): Database {
  const f = db.folders[id];
  if (!f) return db;
  if (patch.parentId !== undefined && wouldCycle(db.folders, id, patch.parentId)) return db;
  return { ...db, folders: { ...db.folders, [id]: { ...f, ...patch, id, modifiedAt: nowISO(now) } } };
}

/** Deletes a folder, moving its projects and sub-folders up one level. */
export function deleteFolder(db: Database, id: ID, now = new Date()): Database {
  const f = db.folders[id];
  if (!f) return db;
  const folders = { ...db.folders };
  delete folders[id];
  for (const sub of Object.values(folders)) if (sub.parentId === id) folders[sub.id] = { ...sub, parentId: f.parentId, modifiedAt: nowISO(now) };
  const projects = { ...db.projects };
  for (const p of Object.values(projects)) if (p.folderId === id) projects[p.id] = { ...p, folderId: f.parentId, modifiedAt: nowISO(now) };
  return prunePerspectives({ ...db, folders, projects }, { folders: new Set([id]) });
}

/** Moves a project into a folder (or the top level) next to a sibling project (drag and drop). */
export function moveProjectTo(db: Database, id: ID, dest: { folderId: ID | null; afterId?: ID | null; beforeId?: ID | null }, now = new Date()): Database {
  const p = db.projects[id];
  if (!p) return db;
  const folderId = dest.folderId && db.folders[dest.folderId] ? dest.folderId : null;
  const projects = { ...db.projects, [id]: folderId === (p.folderId ?? null) ? p : { ...p, folderId, modifiedAt: nowISO(now) } };
  const sibs = Object.values(projects)
    .filter((x) => x.id !== id && (x.folderId ?? null) === folderId)
    .sort(compareByOrder);
  place(projects, sibs, id, indexNear(sibs, dest.afterId, dest.beforeId), now);
  return { ...db, projects };
}

/** Moves a folder (with its contents) into another folder (or the top level) next to a sibling folder. */
export function moveFolderTo(db: Database, id: ID, dest: { parentId: ID | null; afterId?: ID | null; beforeId?: ID | null }, now = new Date()): Database {
  const f = db.folders[id];
  if (!f) return db;
  const parentId = dest.parentId && db.folders[dest.parentId] ? dest.parentId : null;
  if (parentId && wouldCycle(db.folders, id, parentId)) return db;
  const folders = { ...db.folders, [id]: parentId === (f.parentId ?? null) ? f : { ...f, parentId, modifiedAt: nowISO(now) } };
  const sibs = Object.values(folders)
    .filter((x) => x.id !== id && (x.parentId ?? null) === parentId)
    .sort(compareByOrder);
  place(folders, sibs, id, indexNear(sibs, dest.afterId, dest.beforeId), now);
  return { ...db, folders };
}

// ---------------------------------------------------------------- projects, in batches

/** Projects in a folder and all its sub-folders (cycles after a sync merge are tolerated). */
export function projectsUnderFolder(db: Database, folderId: ID): ID[] {
  const folders = new Set<ID>([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of Object.values(db.folders)) {
      if (f.parentId && folders.has(f.parentId) && !folders.has(f.id)) {
        folders.add(f.id);
        grew = true;
      }
    }
  }
  return Object.values(db.projects)
    .filter((p) => p.folderId && folders.has(p.folderId))
    .map((p) => p.id);
}

/** Sets the status of several projects (one undo step). Projects already in that status are untouched. */
export function setProjectsStatus(db: Database, ids: ID[], status: Project['status'], now = new Date()): Database {
  return ids.reduce((acc, id) => (acc.projects[id] && acc.projects[id].status !== status ? updateProject(acc, id, { status }, now) : acc), db);
}

export function markReviewedMany(db: Database, ids: ID[], now = new Date()): Database {
  return ids.reduce((acc, id) => (acc.projects[id] ? markReviewed(acc, id, now) : acc), db);
}

/** Moves several projects into a folder (or the top level), at the end, in the order given. */
export function moveProjectsToFolder(db: Database, ids: ID[], folderId: ID | null, now = new Date()): Database {
  return ids.reduce((acc, id) => (acc.projects[id] && (acc.projects[id].folderId ?? null) !== folderId ? moveProjectTo(acc, id, { folderId }, now) : acc), db);
}

// ---------------------------------------------------------------- devices

/** Creates or renames a device's record (a device only ever writes its own). Empty names are ignored. */
export function setDevice(db: Database, id: ID, input: { name: string; platform: string }, now = new Date()): Database {
  const name = input.name.trim();
  const devices = db.devices ?? {};
  const existing = devices[id];
  if (!name || (existing && existing.name === name && existing.platform === input.platform)) return db;
  const device: Device = existing
    ? { ...existing, name, platform: input.platform, modifiedAt: nowISO(now) }
    : { id, name, platform: input.platform, createdAt: nowISO(now), modifiedAt: nowISO(now) };
  return { ...db, devices: { ...devices, [id]: device } };
}

// ---------------------------------------------------------------- tags

export function createTag(db: Database, title: string, parentId: ID | null = null, now = new Date()): [Database, ID] {
  const id = newId();
  const sibs = Object.values(db.tags).filter((t) => t.parentId === parentId);
  const tag: Tag = {
    id,
    title,
    parentId,
    order: positionAfterAll(sibs),
    status: 'active',
    createdAt: nowISO(now),
    modifiedAt: nowISO(now),
  };
  return [{ ...db, tags: { ...db.tags, [id]: tag } }, id];
}

/** True if `ancestorId` is `id` or one of its ancestors in a parentId chain. */
function wouldCycle<T extends { parentId: ID | null }>(items: Record<ID, T>, id: ID, newParentId: ID | null): boolean {
  let cur = newParentId;
  let guard = 0;
  while (cur && guard++ < 256) {
    if (cur === id) return true;
    cur = items[cur]?.parentId ?? null;
  }
  return false;
}

export function updateTag(db: Database, id: ID, patch: Partial<Tag>, now = new Date()): Database {
  const t = db.tags[id];
  if (!t) return db;
  if (patch.parentId !== undefined && wouldCycle(db.tags, id, patch.parentId)) return db;
  return { ...db, tags: { ...db.tags, [id]: { ...t, ...patch, id, modifiedAt: nowISO(now) } } };
}

/** Deletes a tag (and its sub-tags), removing them from every task and project. */
export function deleteTag(db: Database, id: ID): Database {
  if (!db.tags[id]) return db;
  const doomed = new Set<ID>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of Object.values(db.tags)) {
      if (t.parentId && doomed.has(t.parentId) && !doomed.has(t.id)) {
        doomed.add(t.id);
        grew = true;
      }
    }
  }
  const tags: Record<ID, Tag> = {};
  for (const [k, v] of Object.entries(db.tags)) if (!doomed.has(k)) tags[k] = v;
  const strip = <T extends { tagIds: ID[] }>(x: T): T =>
    x.tagIds.some((t) => doomed.has(t)) ? { ...x, tagIds: x.tagIds.filter((t) => !doomed.has(t)) } : x;
  const tasks: Record<ID, Task> = {};
  for (const [k, v] of Object.entries(db.tasks)) tasks[k] = strip(v);
  const projects: Record<ID, Project> = {};
  for (const [k, v] of Object.entries(db.projects)) projects[k] = strip(v);
  return prunePerspectives({ ...db, tags, tasks, projects }, { tags: doomed });
}

/** Finds a tag by case-insensitive title, creating it if missing. */
export function ensureTag(db: Database, title: string, now = new Date()): [Database, ID] {
  const existing = Object.values(db.tags).find((t) => t.title.toLowerCase() === title.toLowerCase());
  if (existing) return [db, existing.id];
  return createTag(db, title, null, now);
}

// ---------------------------------------------------------------- perspectives

function prunePerspectives(db: Database, gone: { tags?: Set<ID>; projects?: Set<ID>; folders?: Set<ID> }): Database {
  const perspectives: Record<ID, Perspective> = {};
  for (const [k, p] of Object.entries(db.perspectives)) perspectives[k] = { ...p, filter: pruneRule(p.filter, gone) as RuleGroup };
  return { ...db, perspectives };
}

export function createPerspective(
  db: Database,
  input: Partial<Omit<Perspective, 'id' | 'createdAt' | 'modifiedAt'>>,
  now = new Date(),
): [Database, ID] {
  const id = newId();
  const p: Perspective = {
    id,
    title: input.title ?? 'New Perspective',
    icon: input.icon ?? 'telescope',
    color: input.color ?? '#1F6F80',
    order: input.order ?? positionAfterAll(Object.values(db.perspectives)),
    availability: input.availability ?? 'available',
    filter: input.filter ?? emptyGroup('all'),
    groupBy: input.groupBy ?? 'project',
    sortBy: input.sortBy ?? 'due',
    createdAt: nowISO(now),
    modifiedAt: nowISO(now),
  };
  return [{ ...db, perspectives: { ...db.perspectives, [id]: p } }, id];
}

export function updatePerspective(db: Database, id: ID, patch: Partial<Perspective>, now = new Date()): Database {
  const p = db.perspectives[id];
  if (!p) return db;
  const { id: _ignore, createdAt: _c, ...rest } = patch;
  return { ...db, perspectives: { ...db.perspectives, [id]: { ...p, ...rest, modifiedAt: nowISO(now) } } };
}

export function deletePerspective(db: Database, id: ID): Database {
  if (!db.perspectives[id]) return db;
  const perspectives = { ...db.perspectives };
  delete perspectives[id];
  return { ...db, perspectives };
}

export function duplicatePerspective(db: Database, id: ID, now = new Date()): [Database, ID] {
  const p = db.perspectives[id];
  if (!p) return [db, id];
  const { id: _i, createdAt: _c, modifiedAt: _m, order: _o, ...rest } = p;
  return createPerspective(db, { ...rest, title: `${p.title} copy`, filter: JSON.parse(JSON.stringify(p.filter)) as RuleGroup }, now);
}

/** Moves a perspective up or down in the sidebar order. */
export function shiftPerspective(db: Database, id: ID, delta: -1 | 1, now = new Date()): Database {
  const ordered = Object.values(db.perspectives).sort(compareByOrder);
  const i = ordered.findIndex((p) => p.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ordered.length) return db;
  const others = ordered.filter((p) => p.id !== id);
  const perspectives = { ...db.perspectives };
  let pos = positionAt(others, j);
  if ('renumber' in pos) {
    others.forEach((p, k) => {
      if (p.order !== k) perspectives[p.id] = { ...p, order: k, modifiedAt: nowISO(now) };
    });
    pos = positionAt(others.map((p, k) => ({ ...p, order: k })), j) as { order: number };
  }
  perspectives[id] = { ...perspectives[id], order: pos.order, modifiedAt: nowISO(now) };
  return { ...db, perspectives };
}

// ---------------------------------------------------------------- batch (multi-select)

/**
 * The selected ids whose ancestors are not also selected, in the given
 * order. Moving or deleting a parent already carries its children.
 */
export function topLevelIds(db: Database, ids: ID[]): ID[] {
  const set = new Set(ids.filter((id) => db.tasks[id]));
  return [...set].filter((id) => {
    let p = db.tasks[id].parentId;
    let guard = 0;
    while (p && guard++ < 256) {
      if (set.has(p)) return false;
      p = db.tasks[p]?.parentId ?? null;
    }
    return true;
  });
}

const existing = (db: Database, ids: ID[]) => ids.filter((id) => db.tasks[id]);

/** Applies the same patch to every task. */
export function updateMany(db: Database, ids: ID[], patch: Partial<Task>, now = new Date()): Database {
  return existing(db, ids).reduce((acc, id) => updateTask(acc, id, patch, now), db);
}

/**
 * Completes every incomplete task; if all are already complete, marks them
 * incomplete instead (so the same control toggles a batch).
 */
export function toggleCompleteMany(db: Database, ids: ID[], now = new Date()): Database {
  const list = existing(db, ids);
  if (list.length === 0) return db;
  const allDone = list.every((id) => db.tasks[id].completedAt);
  if (allDone) return list.reduce((acc, id) => uncompleteTask(acc, id, now), db);
  // Children first, so a group's cascade sees its children already done.
  const depth = (id: ID) => {
    let d = 0;
    let p = db.tasks[id].parentId;
    while (p && d < 256) {
      d++;
      p = db.tasks[p]?.parentId ?? null;
    }
    return d;
  };
  return [...list]
    .sort((a, b) => depth(b) - depth(a))
    .reduce((acc, id) => (acc.tasks[id] && !acc.tasks[id].completedAt ? completeTask(acc, id, now) : acc), db);
}

/** Flags all, unless all are already flagged, in which case unflags all. */
export function toggleFlagMany(db: Database, ids: ID[], now = new Date()): Database {
  const list = existing(db, ids);
  const allFlagged = list.length > 0 && list.every((id) => db.tasks[id].flagged);
  return updateMany(db, list, { flagged: !allFlagged }, now);
}

export function setDroppedMany(db: Database, ids: ID[], dropped: boolean, now = new Date()): Database {
  return existing(db, ids).reduce((acc, id) => setTaskDropped(acc, id, dropped, now), db);
}

export function deleteMany(db: Database, ids: ID[]): Database {
  return topLevelIds(db, ids).reduce((acc, id) => deleteTask(acc, id), db);
}

/** Moves the tasks (with their sub-tasks) to the end of a project or the Inbox, keeping their order. */
/**
 * Completes the given actions that exist and aren't completed or dropped yet (e.g. ticked in the
 * home screen widget while the app wasn't running; ticking twice must not un-complete).
 */
export function completeIds(db: Database, ids: ID[], now = new Date()): Database {
  return ids.reduce((acc, id) => {
    const t = acc.tasks[id];
    return t && !t.completedAt && !t.droppedAt ? completeTask(acc, id, now) : acc;
  }, db);
}

export function moveMany(db: Database, ids: ID[], projectId: ID | null, now = new Date()): Database {
  return topLevelIds(db, ids).reduce((acc, id) => moveTask(acc, id, { projectId, parentId: null }, now), db);
}

/** Adds a tag to each task, and to the open actions inside it (tags cascade). */
export function addTagMany(db: Database, ids: ID[], tagId: ID, now = new Date()): Database {
  if (!db.tags[tagId]) return db;
  const index = buildIndex(db); // structure only: tag changes don't move tasks
  // Cascades even when the task already has the tag, so adding it again fills in its actions.
  return existing(db, ids).reduce((acc, id) => {
    const own = acc.tasks[id].tagIds;
    return applyTaskTags(acc, index, id, withTags(own, [tagId], []), now, own.filter((t) => t !== tagId));
  }, db);
}

/** Removes a tag from each task, and from the open actions inside it. */
export function removeTagMany(db: Database, ids: ID[], tagId: ID, now = new Date()): Database {
  const index = buildIndex(db);
  return existing(db, ids).reduce((acc, id) => applyTaskTags(acc, index, id, withTags(acc.tasks[id].tagIds, [], [tagId]), now), db);
}

// ---------------------------------------------------------------- tag cascade

function withTags(tagIds: ID[], add: ID[], remove: ID[]): ID[] {
  const gone = new Set(remove);
  const kept = tagIds.filter((t) => !gone.has(t));
  return [...kept, ...add.filter((t) => !kept.includes(t) && !gone.has(t))];
}

/** Applies the tags added to and removed from a parent to its open actions (each keeps its other tags). */
function cascadeTags(db: Database, childIds: ID[], before: ID[], after: ID[], now: Date): Database {
  const add = after.filter((t) => !before.includes(t));
  const remove = before.filter((t) => !after.includes(t));
  if (!add.length && !remove.length) return db;
  return childIds.reduce((acc, cid) => {
    const c = acc.tasks[cid];
    if (!c || c.completedAt || c.droppedAt) return acc;
    const next = withTags(c.tagIds, add, remove);
    const same = next.length === c.tagIds.length && next.every((t, i) => t === c.tagIds[i]);
    return same ? acc : updateTask(acc, cid, { tagIds: next }, now);
  }, db);
}

/**
 * Sets a task's tags. Tags added or removed also apply to the open (not completed
 * or dropped) actions inside it; each of those can still change its own tags.
 */
export function setTaskTags(db: Database, id: ID, tagIds: ID[], now = new Date()): Database {
  return db.tasks[id] ? applyTaskTags(db, buildIndex(db), id, tagIds, now) : db;
}

/** `before`: the tags the cascade compares against (the task's own, unless a caller wants a tag re-applied). */
function applyTaskTags(db: Database, index: ReturnType<typeof buildIndex>, id: ID, tagIds: ID[], now: Date, before = db.tasks[id].tagIds): Database {
  const own = db.tasks[id].tagIds;
  const same = tagIds.length === own.length && tagIds.every((x, i) => x === own[i]);
  return cascadeTags(same ? db : updateTask(db, id, { tagIds }, now), descendantIds(index, id), before, tagIds, now);
}

/** Sets a project's tags; tags added or removed also apply to the open actions in the project. */
export function setProjectTags(db: Database, id: ID, tagIds: ID[], now = new Date()): Database {
  const p = db.projects[id];
  if (!p) return db;
  const next = updateProject(db, id, { tagIds }, now);
  const childIds = Object.values(db.tasks)
    .filter((c) => c.projectId === id)
    .map((c) => c.id);
  return cascadeTags(next, childIds, p.tagIds, tagIds, now);
}
