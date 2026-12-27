/**
 * Availability engine.
 *
 * Rules (FocusFlow's interpretation of classic GTD "available action" logic):
 *  - A task is *remaining* if neither it, an ancestor task, nor its project
 *    (or the project's folder chain) is completed or dropped.
 *  - A remaining task is *blocked* if any of the following hold:
 *      · its own or an inherited defer date is in the future;
 *      · its project is on hold or deferred;
 *      · any of its tags (or a parent of one of its tags) is on hold or dropped;
 *      · it waits for a prerequisite action that's still to do (`Task.waitsFor`);
 *      · it sits in a sequential container behind an earlier remaining sibling;
 *      · its parent task is blocked.
 *  - An *action* is a remaining task with no remaining children. Action
 *    groups (tasks with remaining children) are containers, not actions.
 *  - Due dates and the flag are inherited from ancestors: a task's effective
 *    due date is the earliest of its own and its containers'.
 */
import { addDays, endOfDay, fromISO } from './dates';
import { compareByOrder } from './order';
import { brokenParentLinks, effectiveParentId } from './tree';
import type { Database, ID, Project, Tag, Task } from './types';
import { isSomedayTag, isSomedayTagTitle } from './someday';

export type BlockReason = 'deferred' | 'waiting' | 'sequential' | 'onHold' | 'parent' | null;

export interface TaskStatus {
  remaining: boolean;
  completed: boolean;
  dropped: boolean;
  /** True if this task has at least one remaining child. */
  isGroup: boolean;
  blocked: boolean;
  blockReason: BlockReason;
  /** Remaining, not blocked, and not a group with remaining children. */
  available: boolean;
  effectiveDue: Date | null;
  effectiveDefer: Date | null;
  effectiveFlagged: boolean;
  overdue: boolean;
  dueSoon: boolean;
  /** Prerequisites still to do (`Task.waitsFor`), whatever else blocks the task. */
  waitingFor: ID[];
}

export interface ProjectStatusInfo {
  remaining: boolean;
  blocked: boolean;
  deferred: boolean;
  overdue: boolean;
  dueSoon: boolean;
  remainingCount: number;
  availableCount: number;
  nextActionId: ID | null;
  reviewDue: boolean;
}

export interface Index {
  db: Database;
  now: Date;
  /** Children of a task, sorted by order. */
  childrenOfTask: Map<ID, Task[]>;
  /** Root tasks of a project, sorted by order. */
  rootsOfProject: Map<ID, Task[]>;
  /** Root inbox tasks (no project, no parent), sorted; not those parked with a Someday tag. */
  inboxRoots: Task[];
  /** Root tasks with no project that have a Someday tag: decided "not now", so out of the Inbox. */
  somedayRoots: Task[];
  /** Projects grouped by folder id ('' for top level), sorted. */
  projectsInFolder: Map<string, Project[]>;
  status(taskId: ID): TaskStatus;
  projectInfo(projectId: ID): ProjectStatusInfo;
}

const byOrder = compareByOrder;

function earliest(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function latest(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function tagChainBlocked(tags: Record<ID, Tag>, tagId: ID): boolean {
  let t: Tag | undefined = tags[tagId];
  let guard = 0;
  while (t && guard++ < 64) {
    // Someday tags always count as On Hold (see someday.ts).
    if (t.status !== 'active' || isSomedayTagTitle(t.title)) return true;
    t = t.parentId ? tags[t.parentId] : undefined;
  }
  return false;
}

function folderChainDropped(db: Database, folderId: ID | null): boolean {
  let f = folderId ? db.folders[folderId] : undefined;
  let guard = 0;
  while (f && guard++ < 64) {
    if (f.status === 'dropped') return true;
    f = f.parentId ? db.folders[f.parentId] : undefined;
  }
  return false;
}

export function buildIndex(db: Database, now: Date = new Date()): Index {
  // Parent links that are safe to follow: a missing parent or a cycle (possible after
  // merging edits from two devices) makes the task top-level in its project.
  const brokenParents = brokenParentLinks(db.tasks);
  const parentCache = new Map<ID, ID | null>();
  const parentOf = (t: Task): ID | null => {
    let p = parentCache.get(t.id);
    if (p === undefined) {
      p = effectiveParentId(db.tasks, brokenParents, t.id);
      parentCache.set(t.id, p);
    }
    return p;
  };
  // Per-tag and per-project facts, computed once per index (many tasks share them).
  const tagBlockedCache = new Map<ID, boolean>();
  const tagBlocked = (tid: ID) => {
    let b = tagBlockedCache.get(tid);
    if (b === undefined) {
      b = !!db.tags[tid] && tagChainBlocked(db.tags, tid);
      tagBlockedCache.set(tid, b);
    }
    return b;
  };
  const somedayTagCache = new Map<ID, boolean>();
  const taskHasSomedayTag = (t: Task) =>
    t.tagIds.some((tid) => {
      let b = somedayTagCache.get(tid);
      if (b === undefined) {
        b = isSomedayTag(db.tags, tid);
        somedayTagCache.set(tid, b);
      }
      return b;
    });
  const childrenOfTask = new Map<ID, Task[]>();
  const rootsOfProject = new Map<ID, Task[]>();
  const inboxRoots: Task[] = [];
  const somedayRoots: Task[] = [];
  const projectsInFolder = new Map<string, Project[]>();

  for (const t of Object.values(db.tasks)) {
    const parentId = parentOf(t);
    if (parentId) {
      const arr = childrenOfTask.get(parentId) ?? [];
      arr.push(t);
      childrenOfTask.set(parentId, arr);
    } else if (t.projectId && db.projects[t.projectId]) {
      const arr = rootsOfProject.get(t.projectId) ?? [];
      arr.push(t);
      rootsOfProject.set(t.projectId, arr);
    } else if (taskHasSomedayTag(t)) {
      somedayRoots.push(t);
    } else {
      inboxRoots.push(t);
    }
  }
  childrenOfTask.forEach((a) => a.sort(byOrder));
  rootsOfProject.forEach((a) => a.sort(byOrder));
  inboxRoots.sort(byOrder);
  somedayRoots.sort(byOrder);

  for (const p of Object.values(db.projects)) {
    const key = p.folderId && db.folders[p.folderId] ? p.folderId : '';
    const arr = projectsInFolder.get(key) ?? [];
    arr.push(p);
    projectsInFolder.set(key, arr);
  }
  projectsInFolder.forEach((a) => a.sort(byOrder));

  const dueSoonCutoff = endOfDay(addDays(now, db.settings.dueSoonDays));
  const statusCache = new Map<ID, TaskStatus>();
  const projectCache = new Map<ID, ProjectStatusInfo>();

  const projectFacts = new Map<ID, { remaining: boolean; due: Date | null; defer: Date | null }>();
  const factsOf = (p: Project) => {
    let f = projectFacts.get(p.id);
    if (!f) {
      f = {
        remaining: p.status !== 'completed' && p.status !== 'dropped' && !folderChainDropped(db, p.folderId),
        due: fromISO(p.dueDate),
        defer: fromISO(p.deferDate),
      };
      projectFacts.set(p.id, f);
    }
    return f;
  };
  const projectRemaining = (p: Project) => factsOf(p).remaining;
  const somedayRootIds = new Set(somedayRoots.map((t) => t.id));

  const siblingsOf = (t: Task): Task[] => {
    const pid = parentOf(t);
    if (pid) return childrenOfTask.get(pid) ?? [];
    if (t.projectId && db.projects[t.projectId]) return rootsOfProject.get(t.projectId) ?? [];
    return somedayRootIds.has(t.id) ? somedayRoots : inboxRoots;
  };

  const containerIsSequential = (t: Task): boolean => {
    const pid = parentOf(t);
    if (pid) return db.tasks[pid].childOrdering === 'sequential';
    if (t.projectId && db.projects[t.projectId]) return db.projects[t.projectId].type === 'sequential';
    return false;
  };

  const ownDone = (t: Task) => !!t.completedAt || !!t.droppedAt;

  /**
   * Whether a prerequisite is still to do: it exists, and neither it, a containing task nor
   * its project is completed or dropped. Doesn't look at what blocks it (no recursion, so
   * prerequisite cycles from merged edits can't loop; they just block each other).
   */
  const stillToDo = (id: ID): boolean => {
    let cur: Task | undefined = db.tasks[id];
    const seen = new Set<ID>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (ownDone(cur)) return false;
      const pid = parentOf(cur);
      if (!pid) {
        const p = cur.projectId ? db.projects[cur.projectId] : undefined;
        return !p || projectRemaining(p);
      }
      cur = db.tasks[pid];
    }
    return !!cur;
  };

  function status(id: ID): TaskStatus {
    const cached = statusCache.get(id);
    if (cached) return cached;
    const t = db.tasks[id];
    const pid = parentOf(t);
    const parent = pid ? db.tasks[pid] : undefined;
    const project = !parent && t.projectId ? db.projects[t.projectId] : undefined;
    const parentStatus = parent ? status(parent.id) : null;

    const completed = !!t.completedAt;
    const dropped = !!t.droppedAt;
    let remaining = !completed && !dropped;
    if (parentStatus && !parentStatus.remaining) remaining = false;
    if (project && !projectRemaining(project)) remaining = false;

    // Inherited dates/flag
    let effectiveDue = fromISO(t.dueDate);
    let effectiveDefer = fromISO(t.deferDate);
    let effectiveFlagged = t.flagged;
    if (parentStatus) {
      effectiveDue = earliest(effectiveDue, parentStatus.effectiveDue);
      effectiveDefer = latest(effectiveDefer, parentStatus.effectiveDefer);
      effectiveFlagged = effectiveFlagged || parentStatus.effectiveFlagged;
    } else if (project) {
      effectiveDue = earliest(effectiveDue, factsOf(project).due);
      effectiveDefer = latest(effectiveDefer, factsOf(project).defer);
      effectiveFlagged = effectiveFlagged || project.flagged;
    }

    const waitingFor = remaining ? (t.waitsFor ?? []).filter((w, i, all) => w !== t.id && all.indexOf(w) === i && stillToDo(w)) : [];

    let blockReason: BlockReason = null;
    if (remaining) {
      if (parentStatus?.blocked) blockReason = 'parent';
      else if (project && project.status === 'onHold') blockReason = 'onHold';
      else if (effectiveDefer && effectiveDefer > now) blockReason = 'deferred';
      else if (t.tagIds.some(tagBlocked)) blockReason = 'onHold';
      else if (waitingFor.length > 0) blockReason = 'waiting';
      else if (containerIsSequential(t)) {
        const sibs = siblingsOf(t);
        for (const s of sibs) {
          if (s.id === t.id) break;
          if (!ownDone(s)) {
            blockReason = 'sequential';
            break;
          }
        }
      }
    }

    const kids = childrenOfTask.get(t.id) ?? [];
    const isGroup = kids.some((k) => !ownDone(k));
    const blocked = blockReason !== null;
    const overdue = remaining && !!effectiveDue && effectiveDue < now;
    const dueSoon = remaining && !overdue && !!effectiveDue && effectiveDue <= dueSoonCutoff;

    const s: TaskStatus = {
      remaining,
      completed,
      dropped,
      isGroup,
      blocked,
      blockReason,
      available: remaining && !blocked && !isGroup,
      effectiveDue,
      effectiveDefer,
      effectiveFlagged,
      overdue,
      dueSoon,
      waitingFor,
    };
    statusCache.set(id, s);
    return s;
  }

  function projectInfo(pid: ID): ProjectStatusInfo {
    const cached = projectCache.get(pid);
    if (cached) return cached;
    const p = db.projects[pid];
    const remaining = projectRemaining(p);
    const defer = fromISO(p.deferDate);
    const due = fromISO(p.dueDate);
    const deferred = !!defer && defer > now;
    let remainingCount = 0;
    let availableCount = 0;
    let nextActionId: ID | null = null;
    const walk = (tasks: Task[]) => {
      for (const t of tasks) {
        const s = status(t.id);
        if (s.remaining && !s.isGroup) remainingCount++;
        if (s.available) {
          availableCount++;
          if (!nextActionId) nextActionId = t.id;
        }
        const kids = childrenOfTask.get(t.id);
        if (kids) walk(kids);
      }
    };
    walk(rootsOfProject.get(pid) ?? []);
    const nextReview = fromISO(p.nextReviewAt);
    const info: ProjectStatusInfo = {
      remaining,
      blocked: remaining && (p.status === 'onHold' || deferred),
      deferred,
      overdue: remaining && !!due && due < now,
      dueSoon: remaining && !!due && due >= now && due <= dueSoonCutoff,
      remainingCount,
      availableCount,
      nextActionId,
      reviewDue: remaining && (!nextReview || nextReview <= endOfDay(now)),
    };
    projectCache.set(pid, info);
    return info;
  }

  return { db, now, childrenOfTask, rootsOfProject, inboxRoots, somedayRoots, projectsInFolder, status, projectInfo };
}

/** Depth-first walk over a task forest. */
export function walkTasks(index: Index, roots: Task[], visit: (t: Task, depth: number) => void, depth = 0) {
  for (const t of roots) {
    visit(t, depth);
    const kids = index.childrenOfTask.get(t.id);
    if (kids) walkTasks(index, kids, visit, depth + 1);
  }
}

/** Every task in the subtree rooted at `id` (excluding `id` itself). */
export function descendantIds(index: Index, id: ID): ID[] {
  const out: ID[] = [];
  walkTasks(index, index.childrenOfTask.get(id) ?? [], (t) => out.push(t.id));
  return out;
}
