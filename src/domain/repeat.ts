import { addDays, addInterval, fromISO, startOfDay, toISO } from './dates';
import type { ISODate, RepeatRule, RepeatUnit } from './types';

export interface DatePair {
  deferDate: ISODate | null;
  dueDate: ISODate | null;
}

const UNIT_LABEL: Record<RepeatUnit, [string, string]> = {
  day: ['day', 'days'],
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The rule's days of the week (sorted, valid, unique), or null when it doesn't repeat on chosen days. */
export function repeatWeekdays(r: RepeatRule): number[] | null {
  if (r.unit !== 'week' || !r.weekdays) return null;
  const days = [...new Set(r.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  return days.length ? days : null;
}

/** The rule with these days of the week (dropped when empty or the unit isn't weeks). */
export function withWeekdays(r: RepeatRule, days: number[]): RepeatRule {
  const { weekdays: _drop, ...rest } = r;
  const next: RepeatRule = { ...rest, weekdays: days };
  const valid = repeatWeekdays(next);
  return valid ? { ...rest, weekdays: valid } : rest;
}

/** Day names in week order, starting from `weekStart` (0 = Sunday). */
function dayList(days: number[], weekStart: number, joiner: string): string {
  const ordered = [...days].sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7)).map((d) => WEEKDAY_SHORT[d]);
  if (ordered.length < 2) return ordered.join('');
  return `${ordered.slice(0, -1).join(', ')} ${joiner} ${ordered[ordered.length - 1]}`;
}

/** Describes a rule, e.g. "Every week on Sun, Tue and Fri". `weekStart` orders the days (0 = Sunday). */
export function describeRepeat(r: RepeatRule, weekStart = 0): string {
  const [one, many] = UNIT_LABEL[r.unit];
  const every = r.interval === 1 ? one : `${r.interval} ${many}`;
  const days = repeatWeekdays(r);
  if (days) {
    switch (r.method) {
      case 'fixed':
        return `Every ${every} on ${dayList(days, weekStart, 'and')}`;
      case 'deferAgain':
        return r.interval === 1
          ? `Defer again on the next ${dayList(days, weekStart, 'or')} after completion`
          : `Defer again on ${dayList(days, weekStart, 'or')}, every ${every}, after completion`;
      case 'dueAgain':
        return r.interval === 1
          ? `Due again on the next ${dayList(days, weekStart, 'or')} after completion`
          : `Due again on ${dayList(days, weekStart, 'or')}, every ${every}, after completion`;
    }
  }
  switch (r.method) {
    case 'fixed':
      return `Every ${every}`;
    case 'deferAgain':
      return `Defer again ${every} after completion`;
    case 'dueAgain':
      return `Due again ${every} after completion`;
  }
}

/** Moves `d` to the calendar day of `day`, keeping d's time of day. */
function onDayKeepingTime(day: Date, d: Date): Date {
  const r = new Date(day);
  r.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), 0);
  return r;
}

/** Week number with weeks starting on Monday (as in iCalendar), for "every N weeks". */
function weekIndex(d: Date): number {
  const epochDay = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); // day 0 was a Thursday
  return Math.floor((epochDay + 3) / 7);
}

/**
 * The first day after `from` that falls on one of `days`, in a week that is a multiple of `n` weeks
 * from `from`'s week (n = 1: simply the next of those days).
 */
export function nextWeekday(from: Date, days: number[], n: number): Date {
  const start = startOfDay(from);
  const week0 = weekIndex(start);
  for (let k = 1; k <= 7 * n + 7; k++) {
    const d = addDays(start, k);
    if (days.includes(d.getDay()) && (weekIndex(d) - week0) % n === 0) return d;
  }
  return addDays(start, 7 * n); // unreachable with at least one day
}

/** Whole calendar days from a's day to b's day. */
function daysBetween(a: Date, b: Date): number {
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

/**
 * Computes the dates of the next occurrence of a repeating item.
 *
 * - fixed:      each assigned date moves forward by the interval. If the item
 *               has no dates, the next occurrence is deferred to
 *               completion + interval.
 * - deferAgain: the new defer date is completion day + interval (keeping the
 *               old defer time of day); the due date keeps its offset.
 * - dueAgain:   the new due date is completion day + interval (keeping the
 *               old due time of day); the defer date keeps its offset.
 *
 * With days of the week (`weekdays`), "+ interval" becomes "the next of those days" (in every
 * N-th week): counted from the due date (else the defer date) for `fixed`, and from the
 * completion day otherwise. The other date moves by the same number of days.
 */
export function nextOccurrence(rule: RepeatRule, dates: DatePair, completedAt: Date): DatePair {
  const n = Math.max(1, Math.floor(rule.interval));
  const defer = fromISO(dates.deferDate);
  const due = fromISO(dates.dueDate);
  const days = repeatWeekdays(rule);

  if (days && rule.method === 'fixed' && (defer || due)) {
    const anchor = (due ?? defer)!;
    const shift = daysBetween(anchor, nextWeekday(anchor, days, n));
    return { deferDate: defer ? toISO(addDays(defer, shift)) : null, dueDate: due ? toISO(addDays(due, shift)) : null };
  }

  if (rule.method === 'fixed' && (defer || due)) {
    return {
      deferDate: defer ? toISO(addInterval(defer, rule.unit, n)) : null,
      dueDate: due ? toISO(addInterval(due, rule.unit, n)) : null,
    };
  }

  const targetDay = days ? nextWeekday(completedAt, days, n) : addInterval(startOfDay(completedAt), rule.unit, n);
  const anchorIsDue = rule.method === 'dueAgain' ? !!due || !defer : !defer && !!due;
  const anchor = anchorIsDue ? due : defer;

  if (!anchor) {
    // No dates at all: defer the next occurrence until the target day.
    return { deferDate: toISO(targetDay), dueDate: null };
  }

  const newAnchor = onDayKeepingTime(targetDay, anchor);
  const delta = newAnchor.getTime() - anchor.getTime();
  const shift = (d: Date | null) => (d ? toISO(new Date(d.getTime() + delta)) : null);
  return anchorIsDue
    ? { dueDate: toISO(newAnchor), deferDate: shift(defer) }
    : { deferDate: toISO(newAnchor), dueDate: shift(due) };
}
