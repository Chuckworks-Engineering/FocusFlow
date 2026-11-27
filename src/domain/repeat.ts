import { addInterval, fromISO, startOfDay, toISO } from './dates';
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

export function describeRepeat(r: RepeatRule): string {
  const [one, many] = UNIT_LABEL[r.unit];
  const every = r.interval === 1 ? one : `${r.interval} ${many}`;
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
 */
export function nextOccurrence(rule: RepeatRule, dates: DatePair, completedAt: Date): DatePair {
  const n = Math.max(1, Math.floor(rule.interval));
  const defer = fromISO(dates.deferDate);
  const due = fromISO(dates.dueDate);

  if (rule.method === 'fixed' && (defer || due)) {
    return {
      deferDate: defer ? toISO(addInterval(defer, rule.unit, n)) : null,
      dueDate: due ? toISO(addInterval(due, rule.unit, n)) : null,
    };
  }

  const targetDay = addInterval(startOfDay(completedAt), rule.unit, n);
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
