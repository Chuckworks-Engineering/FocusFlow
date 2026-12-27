/**
 * Action dependencies: an action can wait for prerequisite actions (`Task.waitsFor`) and is
 * blocked (`blockReason: 'waiting'`, see status.ts) until they're completed or dropped.
 *
 * Only the waiting action stores the link. "Needed for" (the reverse) is derived here, so both
 * sides always agree, including after sync merges. Readers tolerate links to deleted actions
 * and cycles from merged edits; the ops refuse to create cycles or links within one subtree
 * (an action waiting for its own sub-action or parent would never become available).
 */
import { descendantIds, type Index } from './status';
import type { Database, ID, Task } from './types';

/** The actions `task` waits for that still exist, in the order they were added. */
export function prerequisitesOf(db: Database, task: Task): Task[] {
  const out: Task[] = [];
  for (const id of task.waitsFor ?? []) {
    const p = db.tasks[id];
    if (p && p.id !== task.id && !out.includes(p)) out.push(p);
  }
  return out;
}

/** The actions that wait for `id` ("needed for"), by title. */
export function dependentsOf(db: Database, id: ID): Task[] {
  return Object.values(db.tasks)
    .filter((t) => t.id !== id && (t.waitsFor ?? []).includes(id))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Containing tasks of `id` (stops at a missing parent or a cycle from merged edits). */
function ancestorIds(db: Database, id: ID): Set<ID> {
  const out = new Set<ID>([id]);
  let pid = db.tasks[id]?.parentId ?? null;
  while (pid && !out.has(pid) && db.tasks[pid]) {
    out.add(pid);
    pid = db.tasks[pid].parentId;
  }
  out.delete(id);
  return out;
}

/** Whether `from` already waits for `to`, directly or through other prerequisites. */
function waitsForTransitively(db: Database, from: ID, to: ID): boolean {
  const seen = new Set<ID>();
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of db.tasks[id]?.waitsFor ?? []) if (db.tasks[next]) stack.push(next);
  }
  return false;
}

/**
 * Whether `taskId` may wait for `prereqId`: both exist, they're different and not in each
 * other's subtree, it isn't a prerequisite already, and it wouldn't make a cycle.
 */
export function canWaitFor(index: Index, taskId: ID, prereqId: ID): boolean {
  const { db } = index;
  const task = db.tasks[taskId];
  if (!task || !db.tasks[prereqId] || taskId === prereqId) return false;
  if ((task.waitsFor ?? []).includes(prereqId)) return false;
  if (ancestorIds(db, taskId).has(prereqId) || descendantIds(index, taskId).includes(prereqId)) return false;
  return !waitsForTransitively(db, prereqId, taskId);
}

/** Actions `taskId` could wait for: remaining, and allowed by `canWaitFor`. */
export function prerequisiteCandidates(index: Index, taskId: ID): Task[] {
  return Object.values(index.db.tasks).filter((t) => index.status(t.id).remaining && canWaitFor(index, taskId, t.id));
}

/** Actions that could be made to wait for `taskId`: remaining, and allowed by `canWaitFor`. */
export function dependentCandidates(index: Index, taskId: ID): Task[] {
  return Object.values(index.db.tasks).filter((t) => index.status(t.id).remaining && canWaitFor(index, t.id, taskId));
}
