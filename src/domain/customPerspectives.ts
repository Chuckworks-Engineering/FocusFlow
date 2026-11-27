/**
 * Custom perspectives: saved views defined by an availability setting, a
 * tree of rules (All / Any / None groups), grouping and sorting.
 *
 * Semantics (FocusFlow's own; all evaluated against actions, i.e. tasks
 * without remaining children):
 *  - Availability is applied first:
 *      available        available actions
 *      firstAvailable   the next action of each project, plus available inbox actions
 *      remaining        not completed or dropped (including blocked)
 *      completed / dropped   the action itself is completed / dropped
 *      all              everything
 *  - Tag rules include sub-tags: "tagged Places" matches an action tagged Places ▸ Home.
 *  - Project/folder rules include everything inside sub-folders.
 *  - Due and defer date rules use the effective (inherited) dates, like Forecast.
 *  - An empty group matches everything; an empty "None" group matches everything too.
 */
import { addDays, endOfDay, fromISO, isSameDay, startOfDay } from './dates';
import { compareByOrder, orderSortKey } from './order';
import { folderPath, type Row, type Section, tagPath } from './perspectives';
import type { Index } from './status';
import type {
  ID,
  Perspective,
  PerspectiveAvailability,
  PerspectiveGroupBy,
  PerspectiveRule,
  PerspectiveSortBy,
  RuleDateField,
  RuleDateRange,
  RuleGroup,
  RuleStatus,
  Task,
} from './types';

// ------------------------------------------------------------------ labels

export const AVAILABILITY_LABEL: Record<PerspectiveAvailability, string> = {
  available: 'Available',
  firstAvailable: 'First available',
  remaining: 'Remaining',
  completed: 'Completed',
  dropped: 'Dropped',
  all: 'All',
};

export const STATUS_LABEL: Record<RuleStatus, string> = {
  flagged: 'Flagged',
  inInbox: 'In the Inbox',
  hasNote: 'Has a note',
  untagged: 'Untagged',
  repeating: 'Repeating',
  hasEstimate: 'Has an estimate',
  dueSoon: 'Due soon',
  overdue: 'Overdue',
  deferred: 'Deferred',
  blocked: 'Blocked',
};

export const DATE_FIELD_LABEL: Record<RuleDateField, string> = {
  due: 'Due',
  defer: 'Defer',
  completed: 'Completed',
  added: 'Added',
  modified: 'Modified',
};

export const DATE_RANGE_LABEL: Record<RuleDateRange, string> = {
  past: 'in the past',
  today: 'today',
  next: 'within the next…',
  last: 'within the last…',
  any: 'is set',
  none: 'is not set',
};

export const GROUP_BY_LABEL: Record<PerspectiveGroupBy, string> = {
  none: 'No grouping',
  project: 'Project',
  folder: 'Folder',
  tag: 'Tag',
  due: 'Due date',
  defer: 'Defer date',
  completed: 'Completion date',
  flagged: 'Flagged',
};

export const SORT_BY_LABEL: Record<PerspectiveSortBy, string> = {
  due: 'Due date',
  defer: 'Defer date',
  added: 'Date added',
  modified: 'Date modified',
  completed: 'Completion date',
  title: 'Title',
  estimate: 'Estimated duration',
  project: 'Project order',
};

export function emptyGroup(match: RuleGroup['match'] = 'all'): RuleGroup {
  return { kind: 'group', match, rules: [] };
}

export function defaultRule(kind: PerspectiveRule['kind']): PerspectiveRule {
  switch (kind) {
    case 'group':
      return emptyGroup('any');
    case 'status':
      return { kind: 'status', status: 'flagged' };
    case 'tags':
      return { kind: 'tags', tagIds: [], match: 'any' };
    case 'containers':
      return { kind: 'containers', projectIds: [], folderIds: [] };
    case 'date':
      return { kind: 'date', field: 'due', range: 'next', days: 7 };
    case 'estimate':
      return { kind: 'estimate', op: 'atMost', minutes: 15 };
    case 'text':
      return { kind: 'text', text: '' };
  }
}

// ------------------------------------------------------------------ matching

function tagMatches(index: Index, taskTagIds: ID[], wanted: ID): boolean {
  for (const tid of taskTagIds) {
    let cur: ID | null = tid;
    let guard = 0;
    while (cur && guard++ < 64) {
      if (cur === wanted) return true;
      cur = index.db.tags[cur]?.parentId ?? null;
    }
  }
  return false;
}

function inFolder(index: Index, folderId: ID | null, wanted: Set<ID>): boolean {
  let cur = folderId;
  let guard = 0;
  while (cur && guard++ < 64) {
    if (wanted.has(cur)) return true;
    cur = index.db.folders[cur]?.parentId ?? null;
  }
  return false;
}

function dateFor(index: Index, t: Task, field: RuleDateField): Date | null {
  switch (field) {
    case 'due':
      return index.status(t.id).effectiveDue;
    case 'defer':
      return index.status(t.id).effectiveDefer;
    case 'completed':
      return fromISO(t.completedAt);
    case 'added':
      return fromISO(t.createdAt);
    case 'modified':
      return fromISO(t.modifiedAt);
  }
}

function dateInRange(d: Date | null, range: RuleDateRange, days: number, now: Date): boolean {
  const n = Math.max(0, Math.floor(days || 0));
  switch (range) {
    case 'any':
      return !!d;
    case 'none':
      return !d;
    case 'past':
      return !!d && d < now;
    case 'today':
      return !!d && isSameDay(d, now);
    case 'next':
      return !!d && d >= startOfDay(now) && d <= endOfDay(addDays(now, n));
    case 'last':
      return !!d && d >= startOfDay(addDays(now, -n)) && d <= now;
  }
}

export function matchesRule(index: Index, t: Task, rule: PerspectiveRule): boolean {
  const now = index.now;
  switch (rule.kind) {
    case 'group': {
      if (rule.rules.length === 0) return true;
      if (rule.match === 'all') return rule.rules.every((r) => matchesRule(index, t, r));
      if (rule.match === 'any') return rule.rules.some((r) => matchesRule(index, t, r));
      return !rule.rules.some((r) => matchesRule(index, t, r));
    }
    case 'status': {
      const s = index.status(t.id);
      switch (rule.status) {
        case 'flagged':
          return s.effectiveFlagged;
        case 'inInbox':
          return !t.projectId;
        case 'hasNote':
          return t.note.trim().length > 0;
        case 'untagged':
          return t.tagIds.length === 0;
        case 'repeating':
          return !!t.repeat;
        case 'hasEstimate':
          return t.estimatedMinutes !== null && t.estimatedMinutes > 0;
        case 'dueSoon':
          return s.dueSoon;
        case 'overdue':
          return s.overdue;
        case 'deferred':
          return s.blockReason === 'deferred';
        case 'blocked':
          return s.blocked;
      }
      return false;
    }
    case 'tags': {
      if (rule.tagIds.length === 0) return true;
      return rule.match === 'all'
        ? rule.tagIds.every((id) => tagMatches(index, t.tagIds, id))
        : rule.tagIds.some((id) => tagMatches(index, t.tagIds, id));
    }
    case 'containers': {
      if (rule.projectIds.length === 0 && rule.folderIds.length === 0) return true;
      if (!t.projectId) return false;
      if (rule.projectIds.includes(t.projectId)) return true;
      const p = index.db.projects[t.projectId];
      return !!p && inFolder(index, p.folderId, new Set(rule.folderIds));
    }
    case 'date':
      return dateInRange(dateFor(index, t, rule.field), rule.range, rule.days, now);
    case 'estimate': {
      if (t.estimatedMinutes === null) return false;
      return rule.op === 'atMost' ? t.estimatedMinutes <= rule.minutes : t.estimatedMinutes >= rule.minutes;
    }
    case 'text': {
      const q = rule.text.trim().toLowerCase();
      if (!q) return true;
      return t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q);
    }
  }
}

export function passesAvailability(index: Index, t: Task, availability: PerspectiveAvailability): boolean {
  const s = index.status(t.id);
  if (s.isGroup) return false;
  switch (availability) {
    case 'available':
      return s.available;
    case 'firstAvailable':
      if (!s.available) return false;
      return t.projectId && index.db.projects[t.projectId] ? index.projectInfo(t.projectId).nextActionId === t.id : true;
    case 'remaining':
      return s.remaining;
    case 'completed':
      return !!t.completedAt;
    case 'dropped':
      return !!t.droppedAt;
    case 'all':
      return true;
  }
}

/** All actions in the perspective, unsorted and ungrouped. */
export function perspectiveTasks(index: Index, p: Pick<Perspective, 'availability' | 'filter'>): Task[] {
  return Object.values(index.db.tasks).filter((t) => passesAvailability(index, t, p.availability) && matchesRule(index, t, p.filter));
}

// ------------------------------------------------------------------ sorting

/** Plain code-unit comparison for machine-made order keys (localeCompare ignores punctuation). */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function projectOrderKey(index: Index): (t: Task) => string {
  // Library order: folder path order, then project order, then task position.
  const cache = new Map<ID, string>();
  const keyForProject = (pid: ID): string => {
    const hit = cache.get(pid);
    if (hit !== undefined) return hit;
    const p = index.db.projects[pid];
    const parts: string[] = [];
    let f = p?.folderId ? index.db.folders[p.folderId] : undefined;
    let guard = 0;
    // Within a folder the library lists sub-folders ("0…") before projects ("1…").
    while (f && guard++ < 64) {
      parts.unshift(`0${orderSortKey(f.order)}${f.id}`);
      f = f.parentId ? index.db.folders[f.parentId] : undefined;
    }
    parts.push(`1${orderSortKey(p?.order ?? 0)}${pid}`);
    const k = parts.join('.');
    cache.set(pid, k);
    return k;
  };
  return (t) => (t.projectId ? `1.${keyForProject(t.projectId)}` : '0');
}

export function sortTasks(index: Index, tasks: Task[], sortBy: PerspectiveSortBy): Task[] {
  const dateKey = (t: Task): number | null => {
    const field: RuleDateField | null =
      sortBy === 'due' ? 'due' : sortBy === 'defer' ? 'defer' : sortBy === 'added' ? 'added' : sortBy === 'modified' ? 'modified' : sortBy === 'completed' ? 'completed' : null;
    if (!field) return null;
    return dateFor(index, t, field)?.getTime() ?? null;
  };
  const proj = projectOrderKey(index);
  const byTitle = (a: Task, b: Task) => a.title.localeCompare(b.title);
  const nullsLast = (a: number | null, b: number | null, desc = false) => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return desc ? b - a : a - b;
  };
  const out = [...tasks];
  out.sort((a, b) => {
    let c = 0;
    switch (sortBy) {
      case 'title':
        c = byTitle(a, b);
        break;
      case 'estimate':
        c = nullsLast(a.estimatedMinutes, b.estimatedMinutes);
        break;
      case 'project':
        c = cmp(proj(a), proj(b)) || compareByOrder(a, b);
        break;
      case 'added':
      case 'modified':
      case 'completed':
        // Most recent first.
        c = nullsLast(dateKey(a), dateKey(b), true);
        break;
      default:
        c = nullsLast(dateKey(a), dateKey(b));
    }
    return c || cmp(proj(a), proj(b)) || compareByOrder(a, b) || byTitle(a, b);
  });
  return out;
}

// ------------------------------------------------------------------ grouping

interface Bucket {
  key: string;
  title: string;
  subtitle?: string;
  order: string;
  tone?: Section['tone'];
  addTarget?: Section['addTarget'];
  tasks: Task[];
}

function dateBuckets(index: Index, field: RuleDateField, t: Task): { key: string; title: string; order: string; tone?: Section['tone'] } {
  const d = dateFor(index, t, field);
  const today = startOfDay(index.now);
  const label = field === 'due' ? 'due date' : field === 'defer' ? 'defer date' : 'date';
  if (!d) return { key: 'none', title: `No ${label}`, order: '9' };
  if (field === 'completed') {
    if (d >= today) return { key: 'today', title: 'Today', order: '0' };
    if (d >= addDays(today, -1)) return { key: 'yesterday', title: 'Yesterday', order: '1' };
    if (d >= addDays(today, -7)) return { key: 'week', title: 'Past week', order: '2' };
    if (d >= addDays(today, -30)) return { key: 'month', title: 'Past month', order: '3' };
    return { key: 'older', title: 'Older', order: '4' };
  }
  if (d < today) return { key: 'past', title: field === 'due' ? 'Overdue' : 'Past', order: '0', tone: field === 'due' ? 'overdue' : undefined };
  if (d < addDays(today, 1)) return { key: 'today', title: 'Today', order: '1', tone: 'today' };
  if (d < addDays(today, 2)) return { key: 'tomorrow', title: 'Tomorrow', order: '2' };
  if (d < addDays(today, 7)) return { key: 'week', title: 'Next 7 days', order: '3' };
  return { key: 'later', title: 'Later', order: '4' };
}

function bucketsFor(index: Index, t: Task, groupBy: PerspectiveGroupBy, projectKey: (t: Task) => string): Omit<Bucket, 'tasks'>[] {
  const { db } = index;
  switch (groupBy) {
    case 'none':
      return [{ key: 'all', title: '', order: '0' }];
    case 'project': {
      const p = t.projectId ? db.projects[t.projectId] : undefined;
      if (!p) return [{ key: 'inbox', title: 'Inbox', order: '0', addTarget: { projectId: null, parentId: null } }];
      return [
        {
          key: `p:${p.id}`,
          title: p.title || 'Untitled Project',
          subtitle: folderPath(index, p.folderId),
          order: projectKey(t),
          addTarget: { projectId: p.id, parentId: null },
        },
      ];
    }
    case 'folder': {
      const p = t.projectId ? db.projects[t.projectId] : undefined;
      if (!p) return [{ key: 'inbox', title: 'Inbox', order: '0' }];
      if (!p.folderId || !db.folders[p.folderId]) return [{ key: 'top', title: 'No folder', order: '1' }];
      return [{ key: `f:${p.folderId}`, title: folderPath(index, p.folderId) ?? 'Folder', order: `2.${projectKey(t)}` }];
    }
    case 'tag': {
      const tags = t.tagIds.filter((id) => db.tags[id]);
      if (tags.length === 0) return [{ key: 'untagged', title: 'Untagged', order: '~' }];
      return tags.map((id) => ({
        key: `t:${id}`,
        title: tagPath(index, id),
        order: tagPath(index, id).toLowerCase(),
        addTarget: { projectId: null, parentId: null, tagIds: [id] },
      }));
    }
    case 'due':
    case 'defer':
    case 'completed':
      return [dateBuckets(index, groupBy, t)];
    case 'flagged':
      return index.status(t.id).effectiveFlagged
        ? [{ key: 'flagged', title: 'Flagged', order: '0' }]
        : [{ key: 'unflagged', title: 'Not flagged', order: '1' }];
  }
}

/** Sections ready for the Outline component. */
export function customPerspectiveSections(index: Index, p: Perspective): Section[] {
  const tasks = sortTasks(index, perspectiveTasks(index, p), p.sortBy);
  const projectKey = projectOrderKey(index);
  const buckets = new Map<string, Bucket>();
  for (const t of tasks) {
    for (const b of bucketsFor(index, t, p.groupBy, projectKey)) {
      let bucket = buckets.get(b.key);
      if (!bucket) {
        bucket = { ...b, tasks: [] };
        buckets.set(b.key, bucket);
      }
      bucket.tasks.push(t);
    }
  }
  const showProject = p.groupBy !== 'project';
  return [...buckets.values()]
    .sort((a, b) => cmp(a.order, b.order) || a.title.localeCompare(b.title))
    .map((b) => ({
      key: `cp:${b.key}`,
      title: p.groupBy === 'none' ? null : b.title,
      subtitle: b.subtitle,
      tone: b.tone,
      addTarget: b.addTarget ?? (p.groupBy === 'none' ? { projectId: null, parentId: null } : undefined),
      rows: b.tasks.map<Row>((t) => ({ kind: 'task', key: `t:${t.id}:${b.key}`, taskId: t.id, depth: 0, showProject })),
    }));
}

/** Number of distinct actions in the perspective (tag grouping can show one twice). */
export function perspectiveCount(index: Index, p: Perspective): number {
  return perspectiveTasks(index, p).length;
}

// ------------------------------------------------------------------ description

function names(ids: ID[], lookup: (id: ID) => string | undefined, conj = 'or'): string {
  const list = ids.map(lookup).filter((x): x is string => !!x);
  if (list.length === 0) return '(nothing selected)';
  if (list.length > 3) return `${list.slice(0, 3).join(', ')} ${conj} ${list.length - 3} more`;
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} ${conj} ${list[list.length - 1]}`;
}

/** Human-readable summary of a rule, e.g. "Tagged Errands or Calls". */
export function describeRule(index: Index, rule: PerspectiveRule): string {
  switch (rule.kind) {
    case 'group': {
      if (rule.rules.length === 0) return 'Everything';
      const parts = rule.rules.map((r) => describeRule(index, r));
      const joined = parts.join(rule.match === 'any' ? ' or ' : ' and ');
      const wrapped = rule.rules.length > 1 ? `(${joined})` : joined;
      return rule.match === 'none' ? `Not ${rule.rules.length > 1 ? `(${parts.join(' or ')})` : joined}` : wrapped;
    }
    case 'status':
      return STATUS_LABEL[rule.status];
    case 'tags':
      return `Tagged ${names(rule.tagIds, (id) => (index.db.tags[id] ? tagPath(index, id) : undefined), rule.match === 'all' ? 'and' : 'or')}`;
    case 'containers':
      return `In ${names([...rule.folderIds, ...rule.projectIds], (id) => index.db.folders[id]?.title ?? index.db.projects[id]?.title)}`;
    case 'date': {
      const f = DATE_FIELD_LABEL[rule.field];
      if (rule.range === 'next') return `${f} within the next ${rule.days} day${rule.days === 1 ? '' : 's'}`;
      if (rule.range === 'last') return `${f} within the last ${rule.days} day${rule.days === 1 ? '' : 's'}`;
      return `${f} ${DATE_RANGE_LABEL[rule.range]}`;
    }
    case 'estimate':
      return `Estimate ${rule.op === 'atMost' ? 'at most' : 'at least'} ${rule.minutes} min`;
    case 'text':
      return rule.text.trim() ? `Contains “${rule.text.trim()}”` : 'Any text';
  }
}

// ------------------------------------------------------------------ references

/** Removes references to deleted tags/projects/folders from a rule tree. */
export function pruneRule(rule: PerspectiveRule, gone: { tags?: Set<ID>; projects?: Set<ID>; folders?: Set<ID> }): PerspectiveRule {
  switch (rule.kind) {
    case 'group':
      return { ...rule, rules: rule.rules.map((r) => pruneRule(r, gone)) };
    case 'tags':
      return gone.tags ? { ...rule, tagIds: rule.tagIds.filter((id) => !gone.tags!.has(id)) } : rule;
    case 'containers':
      return {
        ...rule,
        projectIds: gone.projects ? rule.projectIds.filter((id) => !gone.projects!.has(id)) : rule.projectIds,
        folderIds: gone.folders ? rule.folderIds.filter((id) => !gone.folders!.has(id)) : rule.folderIds,
      };
    default:
      return rule;
  }
}

