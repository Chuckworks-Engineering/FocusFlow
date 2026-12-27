/**
 * Decides which reminders should exist. Pure and platform-independent; the
 * native scheduler (src/notifications) diffs this plan against the OS.
 *
 * Rules:
 *  - Actions remind on their *own* due date (not one inherited from a
 *    project, which would fire for every action in it at once). A project
 *    with a due date gets a single reminder of its own.
 *  - Completed and dropped items never remind; nor do items paused by an
 *    on-hold project or tag. Deferred or sequentially-blocked actions still
 *    remind about their due date — it's still due.
 *  - Optional extras: N minutes before due, and "now available" when an
 *    action's own defer date passes.
 *  - Only the soonest `limit` reminders within `horizonDays` are planned;
 *    the plan is recomputed whenever data changes or the app is opened.
 */
import { formatRelative, fromISO } from './dates';
import type { Index } from './status';
import type { ID, Settings } from './types';

export type ReminderKind = 'due' | 'before' | 'available' | 'project';

export interface PlannedReminder {
  /** Stable identifier; changes whenever the content or time changes. */
  key: string;
  kind: ReminderKind;
  /** Task id, or project id for kind 'project'. */
  itemId: ID;
  fireAt: Date;
  title: string;
  body: string;
}

export const REMINDER_PREFIX = 'ff:';

/** Small non-cryptographic string hash (FNV-1a), base 36. */
export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function beforeLabel(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? '1 day' : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hour' : `${minutes / 60} hours`;
  return `${minutes} min`;
}

export function planReminders(
  index: Index,
  settings: Pick<Settings, 'remindersEnabled' | 'remindAtDue' | 'remindMinutesBefore' | 'remindWhenAvailable'>,
  now: Date = index.now,
  opts: { limit?: number; horizonDays?: number } = {},
): PlannedReminder[] {
  if (!settings.remindersEnabled) return [];
  const limit = opts.limit ?? 60;
  const horizon = new Date(now.getTime() + (opts.horizonDays ?? 30) * 86400000);
  const { db } = index;
  const out: PlannedReminder[] = [];

  const push = (kind: ReminderKind, itemId: ID, fireAt: Date, title: string, body: string) => {
    if (fireAt <= now || fireAt > horizon) return;
    out.push({
      key: `${REMINDER_PREFIX}${kind}:${itemId}:${fireAt.getTime()}:${hashString(title + '\n' + body)}`,
      kind,
      itemId,
      fireAt,
      title,
      body,
    });
  };

  /** True if the task (or the ancestor blocking it) is paused by an on-hold project or tag. */
  const pausedByHold = (id: ID): boolean => {
    let cur = db.tasks[id];
    let s = index.status(id);
    while (s.blockReason === 'parent' && cur?.parentId && db.tasks[cur.parentId]) {
      cur = db.tasks[cur.parentId];
      s = index.status(cur.id);
    }
    return s.blockReason === 'onHold';
  };

  for (const t of Object.values(db.tasks)) {
    const s = index.status(t.id);
    if (!s.remaining || pausedByHold(t.id)) continue;
    const project = t.projectId ? db.projects[t.projectId] : undefined;
    const where = project ? project.title || 'Untitled Project' : 'Inbox';
    const title = t.title || 'Untitled action';
    const due = fromISO(t.dueDate);
    if (due) {
      if (settings.remindAtDue) push('due', t.id, due, title, `Due now · ${where}`);
      if (settings.remindMinutesBefore > 0) {
        push(
          'before',
          t.id,
          new Date(due.getTime() - settings.remindMinutesBefore * 60000),
          title,
          `Due in ${beforeLabel(settings.remindMinutesBefore)} (${formatRelative(due, now)}) · ${where}`,
        );
      }
    }
    const defer = fromISO(t.deferDate);
    // Not while it waits for a prerequisite: reaching the defer date won't make it available.
    if (settings.remindWhenAvailable && defer && !s.isGroup && s.waitingFor.length === 0) push('available', t.id, defer, title, `Now available · ${where}`);
  }

  for (const p of Object.values(db.projects)) {
    const info = index.projectInfo(p.id);
    if (!info.remaining || p.status === 'onHold') continue;
    const due = fromISO(p.dueDate);
    if (due && settings.remindAtDue) {
      push('project', p.id, due, p.title || 'Untitled Project', `Project due now · ${info.remainingCount} remaining`);
    }
  }

  out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.key.localeCompare(b.key));
  return out.slice(0, limit);
}

export interface ReminderDiff {
  toCancel: string[];
  toSchedule: PlannedReminder[];
}

/**
 * Compares the plan with identifiers already scheduled on the device.
 * Only identifiers with REMINDER_PREFIX are managed; anything else (e.g.
 * snoozes) is left alone.
 */
export function diffReminders(plan: PlannedReminder[], scheduledIds: string[]): ReminderDiff {
  const wanted = new Set(plan.map((r) => r.key));
  const existing = new Set(scheduledIds.filter((id) => id.startsWith(REMINDER_PREFIX)));
  return {
    toCancel: [...existing].filter((id) => !wanted.has(id)),
    toSchedule: plan.filter((r) => !existing.has(r.key)),
  };
}
