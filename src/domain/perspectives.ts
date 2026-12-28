/**
 * Built-in perspectives. Each perspective turns the database into a list of
 * sections containing rows; the UI renders these without further logic.
 */
import { addDays, dayDiff, endOfDay, formatLongDate, fromISO, MONTHS, startOfDay, WEEKDAYS } from './dates';
import { compareByOrder } from './order';
import { type Index, walkTasks } from './status';
import { brokenParentLinks, effectiveParentId } from './tree';
import { actionPlaces, distanceMeters, formatDistance, hasCoords, placeKey } from './places';
import type { ID, Place, Project, Tag, Task } from './types';
import { hasSomedayTag, isSomedayTagTitle } from './someday';

export type PerspectiveId = 'inbox' | 'today' | 'projects' | 'tags' | 'forecast' | 'flagged' | 'nearby' | 'anytime' | 'someday' | 'review' | 'completed' | 'all' | 'search';

/** Which items a perspective shows. Mirrors the classic "View" options. */
export type ViewFilter = 'available' | 'remaining' | 'all';

/** How a list is ordered. "manual" is the outline's own order (Inbox, projects). */
export type ListSort = 'manual' | 'due' | 'newest' | 'oldest' | 'title';

export const SORT_LABELS: Record<ListSort, string> = {
  manual: 'Manual',
  due: 'Due date',
  newest: 'Newest first',
  oldest: 'Oldest first',
  title: 'Title',
};

/** Sort options per kind of list: outlines can keep their manual order; flat lists can't. */
export const OUTLINE_SORTS: ListSort[] = ['manual', 'due', 'newest', 'oldest', 'title'];
export const FLAT_SORTS: ListSort[] = ['due', 'newest', 'oldest', 'title'];

export interface PerspectiveMeta {
  id: PerspectiveId;
  title: string;
  icon: string;
  defaultFilter: ViewFilter;
  /** Whether the "View" filter applies to this perspective. */
  filterable: boolean;
}

export const PERSPECTIVES: PerspectiveMeta[] = [
  { id: 'inbox', title: 'Inbox', icon: 'file-tray', defaultFilter: 'remaining', filterable: true },
  { id: 'today', title: 'Today', icon: 'sunny', defaultFilter: 'remaining', filterable: true },
  { id: 'projects', title: 'Projects', icon: 'folder', defaultFilter: 'remaining', filterable: true },
  { id: 'tags', title: 'Tags', icon: 'pricetags', defaultFilter: 'available', filterable: true },
  { id: 'forecast', title: 'Forecast', icon: 'calendar', defaultFilter: 'remaining', filterable: false },
  { id: 'flagged', title: 'Flagged', icon: 'flag', defaultFilter: 'available', filterable: true },
  { id: 'nearby', title: 'Nearby', icon: 'location', defaultFilter: 'available', filterable: true },
  { id: 'anytime', title: 'Anytime', icon: 'infinite', defaultFilter: 'available', filterable: false },
  { id: 'someday', title: 'Someday', icon: 'telescope', defaultFilter: 'remaining', filterable: false },
  { id: 'review', title: 'Review', icon: 'cafe', defaultFilter: 'remaining', filterable: false },
  { id: 'completed', title: 'Completed', icon: 'checkmark-done-circle', defaultFilter: 'all', filterable: false },
  { id: 'all', title: 'All Actions', icon: 'list', defaultFilter: 'remaining', filterable: true },
];

export type Row =
  | { kind: 'task'; key: string; taskId: ID; depth: number; showProject: boolean }
  | { kind: 'project'; key: string; projectId: ID; depth: number }
  | { kind: 'folder'; key: string; folderId: ID; depth: number }
  | { kind: 'tag'; key: string; tagId: ID | null; depth: number }
  /** A foldable heading in the All Actions tree: the Inbox, Someday, a folder or a project. */
  | {
      kind: 'group';
      key: string;
      depth: number;
      group: 'inbox' | 'someday' | 'folder' | 'project';
      /** The folder's or project's id; null for the Inbox and Someday. */
      id: ID | null;
      label: string;
      /** Actions listed inside it (with the current filter), including in sub-folders. */
      count: number;
      /** Whether it has anything to unfold. */
      hasChildren: boolean;
      collapsed: boolean;
      /** e.g. "On Hold" for a project. */
      note?: string;
    };

export interface Section {
  key: string;
  title: string | null;
  subtitle?: string;
  /** Where "add" in this section should put a new task. */
  addTarget?: { projectId: ID | null; parentId: ID | null; tagIds?: ID[]; dueDate?: Date };
  rows: Row[];
  /** Visual accent for the section header. */
  tone?: 'overdue' | 'today' | 'normal';
}

export function passesFilter(index: Index, t: Task, filter: ViewFilter): boolean {
  const s = index.status(t.id);
  if (filter === 'all') return true;
  if (filter === 'remaining') return s.remaining;
  // "available": show available actions, plus groups that contain one.
  if (!s.remaining || s.blocked) return false;
  if (!s.isGroup) return true;
  let hasAvailable = false;
  walkTasks(index, index.childrenOfTask.get(t.id) ?? [], (c) => {
    if (index.status(c.id).available) hasAvailable = true;
  });
  return hasAvailable;
}

/** Outline rows for a task forest, honouring the filter and collapsed set. */
export function outlineRows(
  index: Index,
  roots: Task[],
  filter: ViewFilter,
  collapsed: Set<ID>,
  depth = 0,
  showProject = false,
  /** If given, only these tasks are listed (and collapsed groups containing them open up). */
  only?: Set<ID>,
): Row[] {
  const out: Row[] = [];
  for (const t of roots) {
    if (only && !only.has(t.id)) continue;
    if (!passesFilter(index, t, filter)) continue;
    out.push({ kind: 'task', key: `t:${t.id}`, taskId: t.id, depth, showProject });
    const kids = index.childrenOfTask.get(t.id);
    if (kids && (only || !collapsed.has(t.id))) out.push(...outlineRows(index, kids, filter, collapsed, depth + 1, showProject, only));
  }
  return out;
}

/** Tasks matching a text query (title or note), plus their ancestors so the outline still makes sense. */
export function matchingWithAncestors(index: Index, roots: Task[], query: string): Set<ID> {
  const q = query.trim().toLowerCase();
  const keep = new Set<ID>();
  const seen = new Set<ID>();
  const visit = (t: Task): boolean => {
    if (seen.has(t.id)) return keep.has(t.id);
    seen.add(t.id);
    let any = t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q);
    for (const c of index.childrenOfTask.get(t.id) ?? []) if (visit(c)) any = true;
    if (any) keep.add(t.id);
    return any;
  };
  for (const r of roots) visit(r);
  return keep;
}

function projectVisible(index: Index, p: Project, filter: ViewFilter): boolean {
  const info = index.projectInfo(p.id);
  if (filter === 'all') return true;
  if (filter === 'remaining') return info.remaining;
  return info.remaining && !info.blocked;
}

/**
 * Orders tasks for display. Ties (and "manual") fall back to the manual
 * order, so the result is stable. Undated tasks sort after dated ones.
 */
export function sortTasks(index: Index, tasks: Task[], sort: ListSort): Task[] {
  if (sort === 'manual') return [...tasks].sort(compareByOrder);
  const due = (t: Task) => index.status(t.id).effectiveDue?.getTime() ?? Infinity;
  const created = (t: Task) => Date.parse(t.createdAt) || 0;
  const cmp: Record<Exclude<ListSort, 'manual'>, (a: Task, b: Task) => number> = {
    due: (a, b) => due(a) - due(b),
    newest: (a, b) => created(b) - created(a),
    oldest: (a, b) => created(a) - created(b),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }),
  };
  return [...tasks].sort((a, b) => cmp[sort](a, b) || compareByOrder(a, b));
}

// -------------------------------------------------------------- inbox

export function inboxSections(index: Index, filter: ViewFilter, collapsed: Set<ID>, sort: ListSort = 'manual'): Section[] {
  return [
    {
      key: 'inbox',
      title: null,
      addTarget: { projectId: null, parentId: null },
      // Only the top level is re-ordered; sub-actions keep their own (possibly sequential) order.
      rows: outlineRows(index, sortTasks(index, index.inboxRoots, sort), filter, collapsed),
    },
  ];
}

// -------------------------------------------------------------- projects

/** Collapse id of a tree heading (kept with the sidebar's folds, so it's remembered). */
export const treeCollapseId = (rowKey: string) => `tree:${rowKey}`;

/**
 * All Actions as one nested list: the Inbox, Someday, then folders → projects →
 * actions → sub-actions in library order. Headings fold (`collapsed` holds
 * `treeCollapseId(key)` for folded headings and task ids for folded action groups).
 * With a query, only matching actions (and the headings above them) are listed,
 * unfolded.
 */
export function allActionsTree(index: Index, filter: ViewFilter, collapsed: Set<string>, query = ''): Section[] {
  const q = query.trim();
  const tasksFor = (roots: Task[], depth: number) => outlineRows(index, roots, filter, collapsed, depth, false, q ? matchingWithAncestors(index, roots, q) : undefined);
  // Unfolded task counts per heading (sub-actions included; groups don't count as actions).
  const countIn = (roots: Task[]) => {
    const only = q ? matchingWithAncestors(index, roots, q) : undefined;
    let n = 0;
    const walk = (ts: Task[]) => {
      for (const t of ts) {
        if (only && !only.has(t.id)) continue;
        if (!passesFilter(index, t, filter)) continue;
        if (!index.status(t.id).isGroup) n++;
        walk(index.childrenOfTask.get(t.id) ?? []);
      }
    };
    walk(roots);
    return n;
  };
  const isFolded = (key: string) => !q && collapsed.has(treeCollapseId(key));
  const rows: Row[] = [];

  const loose = (group: 'inbox' | 'someday', label: string, roots: Task[]) => {
    const count = countIn(roots);
    if (!count && (q || group === 'someday')) return;
    const key = `g:${group}`;
    const folded = isFolded(key);
    rows.push({ kind: 'group', key, depth: 0, group, id: null, label, count, hasChildren: count > 0, collapsed: folded });
    if (!folded) rows.push(...tasksFor(roots, 1));
  };
  loose('inbox', 'Inbox', index.inboxRoots);
  loose('someday', 'Someday (no project)', index.somedayRoots);

  // Folders and projects, then drop empty ones (with a query) and fold.
  const STATUS: Partial<Record<Project['status'], string>> = { onHold: 'On Hold', completed: 'Completed', dropped: 'Dropped' };
  type Node = { row: Extract<Row, { kind: 'group' }>; tasks: Task[] };
  const nodes: Node[] = [];
  for (const lr of libraryRows(index, filter)) {
    if (lr.kind === 'folder') {
      const f = index.db.folders[lr.folderId];
      nodes.push({ row: { kind: 'group', key: `f:${f.id}`, depth: lr.depth, group: 'folder', id: f.id, label: f.title || 'Untitled Folder', count: 0, hasChildren: false, collapsed: false }, tasks: [] });
    } else if (lr.kind === 'project') {
      const p = index.db.projects[lr.projectId];
      const roots = index.rootsOfProject.get(p.id) ?? [];
      const count = countIn(roots);
      nodes.push({
        row: { kind: 'group', key: `p:${p.id}`, depth: lr.depth, group: 'project', id: p.id, label: p.title || 'Untitled Project', count, hasChildren: count > 0, collapsed: false, note: STATUS[p.status] },
        tasks: roots,
      });
    }
  }
  // Folder totals and "has anything inside", from the bottom up.
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i].row;
    if (n.group !== 'folder') continue;
    let count = 0;
    let children = false;
    for (let j = i + 1; j < nodes.length && nodes[j].row.depth > n.depth; j++) {
      if (nodes[j].row.depth !== n.depth + 1) continue;
      count += nodes[j].row.count;
      children = true;
    }
    n.count = count;
    n.hasChildren = children;
  }
  let skipBelow: number | null = null;
  for (const node of nodes) {
    const row = node.row;
    if (skipBelow !== null && row.depth > skipBelow) continue;
    skipBelow = null;
    if (q && row.count === 0) {
      skipBelow = row.depth;
      continue;
    }
    row.collapsed = row.hasChildren && isFolded(row.key);
    rows.push(row);
    if (row.collapsed) {
      skipBelow = row.depth;
      continue;
    }
    if (row.group === 'project') rows.push(...tasksFor(node.tasks, row.depth + 1));
  }
  return rows.length ? [{ key: 'tree', title: null, rows }] : [];
}

/** The library tree: folders and projects (no tasks). */
export function libraryRows(index: Index, filter: ViewFilter): Row[] {
  const { db } = index;
  const out: Row[] = [];
  const folderVisible = (fid: ID): boolean =>
    filter === 'all' || db.folders[fid].status === 'active';
  // Folders whose parent is missing or in a cycle (possible after sync) show at the top level.
  const broken = brokenParentLinks(db.folders);
  const visit = (folderId: ID | null, depth: number) => {
    const folders = Object.values(db.folders)
      .filter((f) => effectiveParentId(db.folders, broken, f.id) === folderId)
      .sort(compareByOrder);
    for (const f of folders) {
      if (!folderVisible(f.id)) continue;
      out.push({ kind: 'folder', key: `f:${f.id}`, folderId: f.id, depth });
      visit(f.id, depth + 1);
    }
    for (const p of index.projectsInFolder.get(folderId ?? '') ?? []) {
      if (projectVisible(index, p, filter)) out.push({ kind: 'project', key: `p:${p.id}`, projectId: p.id, depth });
    }
  };
  visit(null, 0);
  return out;
}

export function projectSections(
  index: Index,
  projectId: ID,
  filter: ViewFilter,
  collapsed: Set<ID>,
  sort: ListSort = 'manual',
  query = '',
): Section[] {
  const roots = sortTasks(index, index.rootsOfProject.get(projectId) ?? [], sort);
  const only = query.trim() ? matchingWithAncestors(index, roots, query) : undefined;
  return [
    {
      key: `p:${projectId}`,
      title: null,
      addTarget: { projectId, parentId: null },
      rows: outlineRows(index, roots, filter, collapsed, 0, false, only),
    },
  ];
}

/**
 * The library rows left when some folders are collapsed (`collapsed` holds folder ids): rows
 * inside a collapsed folder are hidden, and `hiddenProjects` says how many projects each
 * collapsed folder holds (sub-folders included).
 */
export function collapseLibrary(rows: Row[], collapsed: (folderId: ID) => boolean): { rows: Row[]; hiddenProjects: Map<ID, number> } {
  const visible: Row[] = [];
  const counts = new Map<ID, number>();
  let hideBelow: number | null = null;
  let hidingFolder: ID | null = null;
  for (const row of rows) {
    if (hideBelow !== null && row.depth > hideBelow) {
      if (row.kind === 'project' && hidingFolder) counts.set(hidingFolder, (counts.get(hidingFolder) ?? 0) + 1);
      continue;
    }
    hideBelow = null;
    hidingFolder = null;
    visible.push(row);
    if (row.kind === 'folder' && collapsed(row.folderId)) {
      hideBelow = row.depth;
      hidingFolder = row.folderId;
    }
  }
  return { rows: visible, hiddenProjects: counts };
}

/** Active folders as places to put a new project, labelled with their path, in path order. */
export function folderChoices(index: Index): { id: ID; label: string }[] {
  return Object.values(index.db.folders)
    .filter((f) => f.status === 'active')
    .map((f) => ({ id: f.id, label: folderPath(index, f.id) ?? (f.title || 'Untitled Folder') }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function folderPath(index: Index, folderId: ID | null): string | undefined {
  const parts: string[] = [];
  let f = folderId ? index.db.folders[folderId] : undefined;
  let guard = 0;
  while (f && guard++ < 64) {
    parts.unshift(f.title);
    f = f.parentId ? index.db.folders[f.parentId] : undefined;
  }
  return parts.length ? parts.join(' ▸ ') : undefined;
}

// -------------------------------------------------------------- flat task lists

function flatTasks(index: Index, pred: (t: Task) => boolean): Task[] {
  return Object.values(index.db.tasks).filter(pred);
}

/** Sort for flat lists: by effective due date, then project, then order. */
function flatSort(index: Index) {
  return (a: Task, b: Task) => {
    const da = index.status(a.id).effectiveDue?.getTime() ?? Infinity;
    const dbb = index.status(b.id).effectiveDue?.getTime() ?? Infinity;
    if (da !== dbb) return da - dbb;
    const pa = a.projectId ? index.db.projects[a.projectId]?.title ?? '' : '';
    const pb = b.projectId ? index.db.projects[b.projectId]?.title ?? '' : '';
    return pa.localeCompare(pb) || compareByOrder(a, b);
  };
}

function actionFilter(index: Index, t: Task, filter: ViewFilter): boolean {
  const s = index.status(t.id);
  if (s.isGroup) return false;
  if (filter === 'available') return s.available;
  if (filter === 'remaining') return s.remaining;
  return true;
}

const taskRow = (t: Task, showProject = true): Row => ({ kind: 'task', key: `t:${t.id}`, taskId: t.id, depth: 0, showProject });

/** Flat lists: due date keeps the project grouping as a tie-break (the long-standing default). */
function sortFlat(index: Index, tasks: Task[], sort: ListSort): Task[] {
  return sort === 'due' || sort === 'manual' ? [...tasks].sort(flatSort(index)) : sortTasks(index, tasks, sort);
}

export function flaggedSections(index: Index, filter: ViewFilter, sort: ListSort = 'due'): Section[] {
  const tasks = sortFlat(
    index,
    flatTasks(index, (t) => index.status(t.id).effectiveFlagged && actionFilter(index, t, filter)),
    sort,
  );
  return [{ key: 'flagged', title: null, addTarget: { projectId: null, parentId: null }, rows: tasks.map((t) => taskRow(t)) }];
}

/**
 * Nearby: actions that have a place (their own or a tag's), grouped by place, nearest first.
 * Each action is listed once, under its nearest place. Without `here` (no location permission,
 * or not known yet), or for places without coordinates, groups follow by name.
 */
export function nearbySections(
  index: Index,
  filter: ViewFilter,
  here: { lat: number; lng: number } | null,
  opts: { imperial?: boolean; sort?: ListSort } = {},
): Section[] {
  const groups = new Map<string, { place: Place; tagId: ID | null; distance: number | null; tasks: Task[] }>();
  for (const t of flatTasks(index, (t) => actionFilter(index, t, filter))) {
    const places = actionPlaces(index.db, t);
    if (places.length === 0) continue;
    let best = places[0];
    let bestDistance: number | null = here && hasCoords(best.place) ? distanceMeters(here, best.place) : null;
    for (const p of places.slice(1)) {
      const d = here && hasCoords(p.place) ? distanceMeters(here, p.place) : null;
      if (d !== null && (bestDistance === null || d < bestDistance)) {
        best = p;
        bestDistance = d;
      }
    }
    const key = best.tagId ? `tag:${best.tagId}` : placeKey(best.place);
    const g = groups.get(key) ?? { place: best.place, tagId: best.tagId, distance: bestDistance, tasks: [] };
    g.tasks.push(t);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .sort(([, a], [, b]) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || a.place.name.localeCompare(b.place.name))
    .map(([key, g]) => ({
      key: `nearby:${key}`,
      title: g.place.name,
      subtitle: [g.distance !== null ? formatDistance(g.distance, opts.imperial) : null, g.place.address && g.place.address !== g.place.name ? g.place.address : null]
        .filter(Boolean)
        .join(' · ') || undefined,
      addTarget: g.tagId ? { projectId: null, parentId: null, tagIds: [g.tagId] } : undefined,
      rows: sortFlat(index, g.tasks, opts.sort ?? 'due').map((t) => taskRow(t)),
    }));
}

export function tagSections(index: Index, filter: ViewFilter, onlyTagId?: ID | null, sort: ListSort = 'due'): Section[] {
  const { db } = index;
  const ordered = tagTree(index, filter === 'all');

  const sections: Section[] = [];
  const add = (tagId: ID | null, title: string) => {
    const tasks = sortFlat(
      index,
      flatTasks(index, (t) => (tagId ? t.tagIds.includes(tagId) : t.tagIds.length === 0) && actionFilter(index, t, filter)),
      sort,
    );
    if (tasks.length === 0 && onlyTagId === undefined) return;
    sections.push({
      key: `tag:${tagId ?? 'none'}`,
      title,
      addTarget: { projectId: null, parentId: null, tagIds: tagId ? [tagId] : [] },
      rows: tasks.map((t) => taskRow(t)),
    });
  };
  if (onlyTagId !== undefined) {
    add(onlyTagId, onlyTagId ? db.tags[onlyTagId]?.title ?? 'Tag' : 'Untagged');
    return sections;
  }
  for (const { id } of ordered) add(id, tagPath(index, id));
  add(null, 'Untagged');
  return sections;
}

/**
 * Tags depth-first (sub-tags after their parent), sorted by position. Tags
 * whose parent is missing or in a cycle (possible after sync) are top-level.
 * Dropped tags (and everything under them) are left out unless `includeDropped`.
 */
export function tagTree(index: Index, includeDropped: boolean): { id: ID; depth: number }[] {
  const { db } = index;
  const broken = brokenParentLinks(db.tags);
  const tags = Object.values(db.tags)
    .filter((t) => includeDropped || t.status !== 'dropped')
    .sort(compareByOrder);
  const out: { id: ID; depth: number }[] = [];
  const visit = (parentId: ID | null, depth: number) => {
    for (const t of tags.filter((x) => effectiveParentId(db.tags, broken, x.id) === parentId)) {
      out.push({ id: t.id, depth });
      visit(t.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export function tagPath(index: Index, tagId: ID): string {
  const parts: string[] = [];
  let t: Tag | undefined = index.db.tags[tagId];
  let guard = 0;
  while (t && guard++ < 64) {
    parts.unshift(t.title);
    t = t.parentId ? index.db.tags[t.parentId] : undefined;
  }
  return parts.join(' ▸ ');
}

// -------------------------------------------------------------- forecast

export interface ForecastDay {
  key: string;
  label: string;
  /** Start of the day; null for "Past" and "Future" buckets. */
  date: Date | null;
  count: number;
  tone: 'overdue' | 'today' | 'normal';
}

/** The strip of days shown along the top of Forecast. */
export function forecastDays(index: Index, days = 7, extraDay?: number): ForecastDay[] {
  const today = startOfDay(index.now);
  const due = remainingDueTasks(index);
  const countIn = (from: Date | null, to: Date | null) =>
    due.filter((t) => {
      const d = index.status(t.id).effectiveDue!;
      return (!from || d >= from) && (!to || d <= to);
    }).length;
  const day = (i: number): ForecastDay => {
    const d = addDays(today, i);
    return {
      key: `d${i}`,
      // Outside the strip, the month too ("Mar" over the date), as it may be months away.
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : i >= days || i < 0 ? MONTHS[d.getMonth()].slice(0, 3) : WEEKDAYS[d.getDay()].slice(0, 3),
      date: d,
      count: countIn(d, endOfDay(d)),
      tone: i === 0 ? 'today' : i < 0 ? 'overdue' : 'normal',
    };
  };
  const out: ForecastDay[] = [
    { key: 'past', label: 'Past', date: null, count: countIn(null, new Date(today.getTime() - 1)), tone: 'overdue' },
  ];
  // A past day opened directly (e.g. from the calendar view): right after Past.
  if (extraDay !== undefined && extraDay < 0) out.push(day(extraDay));
  for (let i = 0; i < days; i++) out.push(day(i));
  out.push({ key: 'future', label: 'Future', date: null, count: countIn(addDays(today, days), null), tone: 'normal' });
  // A day further ahead, opened directly (e.g. from the calendar widget or view): after Future.
  if (extraDay !== undefined && extraDay >= days) out.push(day(extraDay));
  return out;
}

/**
 * The Forecast day key for a local date "YYYY-MM-DD" (a `forecast?date=` link, e.g. from the
 * calendar widget or the calendar view): `d<days from today>`, negative for a past day and
 * also beyond the strip's days (forecastSections then shows that one day). Undefined when it
 * isn't a valid date. `past` gives the Past bucket (everything overdue).
 */
export function forecastDayKey(index: Index, date: string | undefined): string | undefined {
  // `forecast?date=past`: everything overdue (the strip's Past).
  if (date === 'past') return 'past';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return undefined;
  return `d${dayDiff(startOfDay(index.now), d)}`;
}

function remainingDueTasks(index: Index): Task[] {
  return flatTasks(index, (t) => {
    const s = index.status(t.id);
    return s.remaining && !s.isGroup && !!s.effectiveDue;
  });
}

/**
 * Forecast sections. With no `dayKey`, shows Past (overdue), Today and the
 * coming days. A `dayKey` from `forecastDays` narrows to that bucket; a single day outside
 * the strip (`d-3`, a past day, or `d40`) is shown on its own.
 * Today also lists items that become available (defer date) today.
 * `eventDays` (day key → calendar event count) keeps days that only have events.
 */
export function forecastSections(index: Index, dayKey?: string, days = 7, eventDays: Record<string, number> = {}): Section[] {
  const today = startOfDay(index.now);
  const due = remainingDueTasks(index).sort(flatSort(index));
  const sections: Section[] = [];

  const overdue = due.filter((t) => index.status(t.id).effectiveDue! < today);
  if (!dayKey || dayKey === 'past') {
    sections.push({ key: 'past', title: 'Past', tone: 'overdue', rows: overdue.map((t) => taskRow(t)) });
  }

  // A single day outside the strip (dayKey `d<n>` with n < 0 or n >= days) is shown on its own.
  const single = dayKey && /^d-?\d+$/.test(dayKey) ? Number(dayKey.slice(1)) : undefined;
  const shownDays = single !== undefined && (single < 0 || single >= days) ? [single] : Array.from({ length: days }, (_, i) => i);
  for (const i of shownDays) {
    if (dayKey && dayKey !== `d${i}`) continue;
    const d = addDays(today, i);
    const dayDue = due.filter((t) => dayDiff(d, index.status(t.id).effectiveDue!) === 0);
    const rows = dayDue.map((t) => taskRow(t));
    if (i === 0) {
      // Deferred items that start today.
      const starting = flatTasks(index, (t) => {
        const s = index.status(t.id);
        const defer = fromISO(t.deferDate);
        return s.remaining && !s.isGroup && !!defer && dayDiff(d, defer) === 0 && !dayDue.includes(t);
      });
      rows.push(...starting.map((t) => taskRow(t)));
    }
    // Days ahead without actions are left out, unless they have calendar events.
    if (rows.length === 0 && !dayKey && i > 0 && !eventDays[`d${i}`]) continue;
    sections.push({
      key: `d${i}`,
      title: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatLongDate(d),
      subtitle: i === 0 || i === 1 ? formatLongDate(d) : undefined,
      tone: i === 0 ? 'today' : i < 0 ? 'overdue' : 'normal',
      // No quick add on a past day: a new action wouldn't be due in the past.
      ...(i >= 0 ? { addTarget: { projectId: null, parentId: null, dueDate: d } } : {}),
      rows,
    });
  }

  if (!dayKey || dayKey === 'future') {
    const future = due.filter((t) => index.status(t.id).effectiveDue! >= addDays(today, days));
    if (future.length || dayKey === 'future') sections.push({ key: 'future', title: 'Future', rows: future.map((t) => taskRow(t)) });
  }
  return sections;
}

// -------------------------------------------------------------- today

/**
 * Today: what needs attention today, each action once, in priority order:
 * overdue, due today, starting today (deferred to today), then flagged.
 * Uses inherited due dates and flags, like Forecast and Flagged.
 */
export function todaySections(index: Index, filter: ViewFilter, sort: ListSort = 'due'): Section[] {
  const start = startOfDay(index.now);
  const end = endOfDay(index.now);
  const shown = new Set<ID>();
  const pick = (pred: (t: Task) => boolean) => {
    const tasks = sortFlat(
      index,
      flatTasks(index, (t) => !shown.has(t.id) && actionFilter(index, t, filter) && pred(t)),
      sort,
    );
    tasks.forEach((t) => shown.add(t.id));
    return tasks.map((t) => taskRow(t));
  };
  const due = (t: Task) => index.status(t.id).effectiveDue;
  const overdue = pick((t) => {
    const d = due(t);
    return !!d && d < start && index.status(t.id).remaining;
  });
  const dueToday = pick((t) => {
    const d = due(t);
    return !!d && d >= start && d <= end;
  });
  const starting = pick((t) => {
    const defer = fromISO(t.deferDate);
    return !!defer && defer >= start && defer <= end;
  });
  const flagged = pick((t) => index.status(t.id).effectiveFlagged);
  const sections: Section[] = [];
  if (overdue.length) sections.push({ key: 'overdue', title: 'Overdue', tone: 'overdue', rows: overdue });
  sections.push({
    key: 'due',
    title: 'Due today',
    tone: 'today',
    addTarget: { projectId: null, parentId: null, dueDate: start },
    rows: dueToday,
  });
  if (starting.length) sections.push({ key: 'starting', title: 'Starting today', rows: starting });
  if (flagged.length) sections.push({ key: 'flagged', title: 'Flagged', rows: flagged });
  return sections;
}

// -------------------------------------------------------------- all actions

/**
 * Every action, wherever it is: the Inbox, then each project in library order (on-hold,
 * completed and dropped ones too, labelled), as outlines with sub-actions, so an action filed in
 * the wrong place is easy to spot. `query` narrows it to matching actions (title or note) and
 * their parents. Empty places are left out.
 */
export function allActionsSections(index: Index, filter: ViewFilter, collapsed: Set<ID>, query = ''): Section[] {
  const q = query.trim();
  const rowsFor = (roots: Task[]) => outlineRows(index, roots, filter, collapsed, 0, false, q ? matchingWithAncestors(index, roots, q) : undefined);
  const sections: Section[] = [];
  const inbox = rowsFor(index.inboxRoots);
  if (inbox.length) sections.push({ key: 'inbox', title: 'Inbox', addTarget: { projectId: null, parentId: null }, rows: inbox });
  const parked = rowsFor(index.somedayRoots);
  if (parked.length) sections.push({ key: 'someday', title: 'Someday (no project)', rows: parked });
  const STATUS: Partial<Record<Project['status'], string>> = { onHold: 'On Hold', completed: 'Completed', dropped: 'Dropped' };
  for (const row of libraryRows(index, 'all')) {
    if (row.kind !== 'project') continue;
    const p = index.db.projects[row.projectId];
    const rows = rowsFor(index.rootsOfProject.get(p.id) ?? []);
    if (!rows.length) continue;
    const where = [folderPath(index, p.folderId), STATUS[p.status]].filter(Boolean).join(' · ');
    sections.push({
      key: `p:${p.id}`,
      title: p.title || 'Untitled Project',
      subtitle: where || undefined,
      addTarget: { projectId: p.id, parentId: null },
      rows,
    });
  }
  return sections;
}

// -------------------------------------------------------------- anytime

/**
 * Anytime: what you could do whenever you have a moment. Available actions (not deferred,
 * blocked or on hold) without a due date, their own or inherited, grouped by project (Inbox first).
 */
export function anytimeSections(index: Index): Section[] {
  const tasks = flatTasks(index, (t) => actionFilter(index, t, 'available') && !index.status(t.id).effectiveDue);
  const byProject = new Map<string, Task[]>();
  for (const t of tasks) {
    const key = t.projectId && index.db.projects[t.projectId] ? t.projectId : '';
    byProject.set(key, [...(byProject.get(key) ?? []), t]);
  }
  const keys = [...byProject.keys()].sort((a, b) => {
    if (!a || !b) return a ? 1 : b ? -1 : 0;
    return (index.db.projects[a].title || '').localeCompare(index.db.projects[b].title || '') || (a < b ? -1 : 1);
  });
  return keys.map((key) => ({
    key: key ? `p:${key}` : 'inbox',
    title: key ? index.db.projects[key].title || 'Untitled Project' : 'Inbox',
    rows: byProject.get(key)!.sort(compareByOrder).map((t) => taskRow(t, false)),
  }));
}

// -------------------------------------------------------------- someday

export { isSomedayTagTitle };

/** Ids of Someday tags and their sub-tags. */
export function somedayTagIds(index: Index): Set<ID> {
  const { tags } = index.db;
  const ids = new Set<ID>();
  for (const tag of Object.values(tags)) {
    let cur: Tag | undefined = tag;
    let guard = 0;
    while (cur && guard++ < 64) {
      if (isSomedayTagTitle(cur.title)) {
        ids.add(tag.id);
        break;
      }
      cur = cur.parentId ? tags[cur.parentId] : undefined;
    }
  }
  return ids;
}

/**
 * Someday: ideas parked for later. Projects that are On Hold, and remaining actions with a
 * Someday tag (see isSomedayTagTitle). Revisit it in the weekly review.
 */
export function somedaySections(index: Index): Section[] {
  const { db } = index;
  const projects = Object.values(db.projects)
    .filter((p) => p.status === 'onHold')
    .sort((a, b) => (a.title || '').localeCompare(b.title || '') || compareByOrder(a, b));
  const tagIds = somedayTagIds(index);
  const tasks = tagIds.size
    ? sortFlat(
        index,
        flatTasks(index, (t) => t.tagIds.some((id) => tagIds.has(id)) && actionFilter(index, t, 'remaining')),
        'due',
      )
    : [];
  const firstTag = [...tagIds].map((id) => db.tags[id]).find((tag) => tag && isSomedayTagTitle(tag.title));
  const sections: Section[] = [];
  if (projects.length) {
    sections.push({ key: 'projects', title: 'Projects on hold', rows: projects.map((p) => ({ kind: 'project', key: `p:${p.id}`, projectId: p.id, depth: 0 })) });
  }
  if (tasks.length || firstTag) {
    sections.push({
      key: 'actions',
      title: firstTag ? `Tagged ${firstTag.title}` : 'Actions',
      addTarget: firstTag ? { projectId: null, parentId: null, tagIds: [firstTag.id] } : undefined,
      rows: tasks.map((t) => taskRow(t)),
    });
  }
  return sections;
}

// -------------------------------------------------------------- review

export function reviewProjects(index: Index): Project[] {
  return Object.values(index.db.projects)
    .filter((p) => index.projectInfo(p.id).reviewDue)
    .sort((a, b) => (fromISO(a.nextReviewAt)?.getTime() ?? 0) - (fromISO(b.nextReviewAt)?.getTime() ?? 0));
}

// -------------------------------------------------------------- completed

export function completedSections(index: Index): Section[] {
  const today = startOfDay(index.now);
  const done = flatTasks(index, (t) => !!t.completedAt).sort(
    (a, b) => (fromISO(b.completedAt)?.getTime() ?? 0) - (fromISO(a.completedAt)?.getTime() ?? 0),
  );
  const buckets: { key: string; title: string; test: (d: Date) => boolean }[] = [
    { key: 'today', title: 'Today', test: (d) => d >= today },
    { key: 'yesterday', title: 'Yesterday', test: (d) => d >= addDays(today, -1) },
    { key: 'week', title: 'Past Week', test: (d) => d >= addDays(today, -7) },
    { key: 'month', title: 'Past Month', test: (d) => d >= addDays(today, -30) },
    { key: 'older', title: 'Older', test: () => true },
  ];
  const sections: Section[] = buckets.map((b) => ({ key: b.key, title: b.title, rows: [] as Row[] }));
  for (const t of done) {
    const d = fromISO(t.completedAt)!;
    const i = buckets.findIndex((b) => b.test(d));
    sections[i].rows.push(taskRow(t));
  }
  return sections.filter((s) => s.rows.length > 0);
}

// -------------------------------------------------------------- search

export function searchSections(index: Index, query: string, filter: ViewFilter): Section[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { db } = index;
  const projects = Object.values(db.projects).filter(
    (p) => (p.title.toLowerCase().includes(q) || p.note.toLowerCase().includes(q)) && projectVisible(index, p, filter),
  );
  const tasks = flatTasks(
    index,
    (t) =>
      (t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q)) &&
      (filter === 'all' || (filter === 'remaining' ? index.status(t.id).remaining : index.status(t.id).available)),
  ).sort(flatSort(index));
  const out: Section[] = [];
  if (projects.length)
    out.push({ key: 'projects', title: 'Projects', rows: projects.map((p) => ({ kind: 'project', key: `p:${p.id}`, projectId: p.id, depth: 0 })) });
  if (tasks.length) out.push({ key: 'tasks', title: 'Actions', rows: tasks.map((t) => taskRow(t)) });
  return out;
}

// -------------------------------------------------------------- badges

export interface Badges {
  /** Actions in Today (overdue, due or starting today, flagged). */
  today: number;
  todayOverdue: boolean;
  inbox: number;
  flagged: number;
  forecast: number;
  forecastOverdue: boolean;
  review: number;
}

export function badgeCounts(index: Index): Badges {
  let inbox = 0;
  let flagged = 0;
  let forecast = 0;
  let forecastOverdue = false;
  const endToday = endOfDay(index.now);
  for (const t of Object.values(index.db.tasks)) {
    const s = index.status(t.id);
    if (!s.remaining) continue;
    if (!t.projectId && !t.parentId && !hasSomedayTag(index.db.tags, t)) inbox++;
    if (s.isGroup) continue;
    if (s.available && s.effectiveFlagged) flagged++;
    if (s.effectiveDue && s.effectiveDue <= endToday) {
      forecast++;
      if (s.overdue) forecastOverdue = true;
    }
  }
  const todayRows = todaySections(index, 'remaining');
  return {
    inbox,
    today: actionCount(index, todayRows),
    todayOverdue: todayRows.some((s) => s.key === 'overdue'),
    flagged,
    forecast,
    forecastOverdue,
    review: reviewProjects(index).length,
  };
}

/** What a device publishes for dashboards such as Homepage (opt-in; see server/README.md). */
export interface DashboardCounts {
  /** As the sidebar's Today count. */
  today: number;
  /** Remaining actions past their due date (Forecast's Past). */
  overdue: number;
  /** As the sidebar's Flagged count (available flagged actions). */
  flagged: number;
}

/** The dashboard counts. Pass a full index (`useFullIndex`/`buildIndex`), so Focus doesn't change them. */
export function dashboardCounts(index: Index): DashboardCounts {
  const b = badgeCounts(index);
  let overdue = 0;
  for (const t of Object.values(index.db.tasks)) {
    const s = index.status(t.id);
    if (s.remaining && !s.isGroup && s.overdue) overdue++;
  }
  return { today: b.today, overdue, flagged: b.flagged };
}

/** Actions (not action groups) listed in some sections: the count shown next to a view's title. */
export function actionCount(index: Index, sections: Section[]): number {
  const seen = new Set<ID>();
  for (const sec of sections) {
    for (const r of sec.rows) if (r.kind === 'task' && !index.status(r.taskId).isGroup) seen.add(r.taskId);
  }
  return seen.size;
}
