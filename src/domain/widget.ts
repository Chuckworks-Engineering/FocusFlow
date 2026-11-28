/**
 * What the Android home screen widget shows: Today's count and its first few
 * actions, with a short detail line each. Computed by the app and handed to
 * the native widget as JSON (it can't run app code itself).
 */
import { formatRelative, formatTime, fromISO } from './dates';
import { todaySections } from './perspectives';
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

export interface TodayWidgetData {
  v: 1;
  /** URL scheme for links the widget opens (scheme://today, scheme://new, scheme://task/<id>). */
  scheme: string;
  /** Local date (YYYY-MM-DD) the data is for; the widget shows it as out of date on a later day. */
  date: string;
  count: number;
  overdue: boolean;
  items: WidgetItem[];
}

export function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function todayWidgetData(index: Index, scheme = 'focusflow', max = WIDGET_MAX_ITEMS): TodayWidgetData {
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
  return { v: 1, scheme, date: localDateKey(now), count, overdue: sections.some((s) => s.key === 'overdue'), items };
}
