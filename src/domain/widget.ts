/**
 * What the Android home screen widget shows: Today, the Inbox or Someday (each
 * widget switches between them itself), each as a count and the first few actions
 * with a short detail line. Computed by the app and handed to the native
 * widget as JSON (it can't run app code itself), both lists at once so the
 * switch needs no app.
 */
import { formatRelative, formatTime, fromISO } from './dates';
import { somedaySections, todaySections } from './perspectives';
import type { Index } from './status';
import type { ID } from './types';

export const WIDGET_MAX_ITEMS = 5;

export interface WidgetItem {
  id: ID;
  title: string;
  /** e.g. "Overdue · Yesterday 5 PM · Household", "Due 5 PM", "Flagged · Work". */
  detail: string;
  overdue: boolean;
}

export interface WidgetList {
  count: number;
  /** Something is overdue (the count turns red). */
  overdue: boolean;
  items: WidgetItem[];
}

export interface WidgetData {
  v: 2;
  /** URL scheme for links the widget opens (scheme://today, scheme://inbox, scheme://new, scheme://task/<id>). */
  scheme: string;
  /** Local date (YYYY-MM-DD) the data is for; the widget shows it as out of date on a later day. */
  date: string;
  today: WidgetList;
  inbox: WidgetList;
  /** Actions tagged Someday (projects on hold aren't listed: widget rows are actions). Older widgets ignore it. */
  someday: WidgetList;
}

export function widgetData(index: Index, scheme = 'focusflow', max = WIDGET_MAX_ITEMS): WidgetData {
  return {
    v: 2,
    scheme,
    date: localDateKey(index.now),
    today: todayWidgetList(index, max),
    inbox: inboxWidgetList(index, max),
    someday: somedayWidgetList(index, max),
  };
}

export function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function todayWidgetList(index: Index, max = WIDGET_MAX_ITEMS): WidgetList {
  const now = index.now;
  const sections = todaySections(index, 'remaining');
  const items: WidgetItem[] = [];
  let count = 0;
  for (const sec of sections) {
    for (const row of sec.rows) {
      if (row.kind !== 'task' || index.status(row.taskId).isGroup) continue;
      count++;
      if (items.length >= max) continue;
      const t = index.db.tasks[row.taskId];
      const s = index.status(t.id);
      const project = t.projectId ? index.db.projects[t.projectId]?.title : undefined;
      const due = s.effectiveDue;
      const defer = fromISO(t.deferDate);
      let what: string;
      if (sec.key === 'overdue') what = due ? `Overdue · ${formatRelative(due, now)}` : 'Overdue';
      else if (sec.key === 'due') what = due && !(due.getHours() === 0 && due.getMinutes() === 0) ? `Due ${formatTime(due)}` : 'Due today';
      else if (sec.key === 'starting') what = defer && !(defer.getHours() === 0 && defer.getMinutes() === 0) ? `Starts ${formatTime(defer)}` : 'Starts today';
      else what = 'Flagged';
      items.push({
        id: t.id,
        title: t.title || 'Untitled action',
        detail: [what, project || (t.projectId ? undefined : 'Inbox')].filter(Boolean).join(' · '),
        overdue: sec.key === 'overdue',
      });
    }
  }
  return { count, overdue: sections.some((s) => s.key === 'overdue'), items };
}

/** Remaining Inbox actions (top level, in the Inbox's order), with their due date, flag and tags. */
export function inboxWidgetList(index: Index, max = WIDGET_MAX_ITEMS): WidgetList {
  const now = index.now;
  const remaining = index.inboxRoots.filter((t) => index.status(t.id).remaining);
  const items: WidgetItem[] = remaining.slice(0, max).map((t) => {
    const s = index.status(t.id);
    const parts: string[] = [];
    if (s.effectiveDue) parts.push(s.overdue ? `Overdue · ${formatRelative(s.effectiveDue, now)}` : `Due ${formatRelative(s.effectiveDue, now)}`);
    if (t.flagged) parts.push('Flagged');
    const tags = t.tagIds.map((id) => index.db.tags[id]?.title).filter(Boolean);
    if (tags.length) parts.push(tags.join(', '));
    return { id: t.id, title: t.title || 'Untitled action', detail: parts.join(' · '), overdue: s.overdue };
  });
  return { count: remaining.length, overdue: remaining.some((t) => index.status(t.id).overdue), items };
}

/** Remaining actions tagged Someday, in the Someday view's order, with their project (or "No project") and due date. */
export function somedayWidgetList(index: Index, max = WIDGET_MAX_ITEMS): WidgetList {
  const now = index.now;
  const section = somedaySections(index).find((sec) => sec.key === 'actions');
  const tasks = (section?.rows ?? []).flatMap((r) => (r.kind === 'task' ? [index.db.tasks[r.taskId]] : [])).filter(Boolean);
  const items: WidgetItem[] = tasks.slice(0, max).map((t) => {
    const s = index.status(t.id);
    const project = t.projectId ? index.db.projects[t.projectId]?.title : undefined;
    const parts: string[] = [project || 'No project'];
    if (s.effectiveDue) parts.push(s.overdue ? `Overdue · ${formatRelative(s.effectiveDue, now)}` : `Due ${formatRelative(s.effectiveDue, now)}`);
    return { id: t.id, title: t.title || 'Untitled action', detail: parts.join(' · '), overdue: s.overdue };
  });
  return { count: tasks.length, overdue: tasks.some((t) => index.status(t.id).overdue), items };
}
