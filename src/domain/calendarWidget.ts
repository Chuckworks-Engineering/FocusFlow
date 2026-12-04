/**
 * What the Android Forecast calendar widget shows: a month grid where each day lists
 * its actions (due that day, overdue, or becoming available) and, when turned on in
 * Settings → Calendar in Forecast, the phone's calendar events. Computed by the app and
 * handed to the native widget as JSON (it can't run app code), for a window of months so
 * the widget's arrows can page through them without the app.
 */
import { type CalendarEvent, eventsOnDay } from './calendarEvents';
import { addDays, endOfDay, fromISO, startOfDay } from './dates';
import type { Index } from './status';
import type { Task } from './types';
import { localDateKey } from './widget';

/** Items kept per day; the widget shows as many as fit and "+N" for the rest. */
export const CALENDAR_WIDGET_MAX_ITEMS = 4;
/** Months before the current one included in the data (for overdue actions). */
export const CALENDAR_WIDGET_MONTHS_BEFORE = 1;
/** Months after the current one included in the data. */
export const CALENDAR_WIDGET_MONTHS_AFTER = 3;

/**
 * - `overdue`: due on that (past) day and not done;
 * - `due`: due that day (today or later);
 * - `start`: becomes available that day (defer date), today or later;
 * - `event`: a calendar event (all-day or timed).
 */
export type CalendarWidgetKind = 'overdue' | 'due' | 'start' | 'event';

export interface CalendarWidgetItem {
  /** Title (short, the widget cuts it to fit). */
  t: string;
  k: CalendarWidgetKind;
  /** Event color (#RRGGBB) from its calendar, when known. */
  c?: string;
}

export interface CalendarWidgetDay {
  /** Every item on the day, including those not listed. */
  n: number;
  items: CalendarWidgetItem[];
}

export interface CalendarWidgetData {
  v: 1;
  /** URL scheme for links the widget opens (scheme://forecast?date=YYYY-MM-DD, scheme://new). */
  scheme: string;
  /** Local date (YYYY-MM-DD) the data is for; the widget shows it as out of date on a later day. */
  date: string;
  /** First and last month in the data (YYYY-MM); the widget's arrows stay within them. */
  from: string;
  to: string;
  /** Days with something on them, by local date (YYYY-MM-DD). */
  days: Record<string, CalendarWidgetDay>;
}

/** First day of the month `n` months from `d`'s month. */
function monthStart(d: Date, n = 0): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

const monthKey = (d: Date) => localDateKey(d).slice(0, 7);

/** The days the widget's data covers: the first of the earliest month to the last day of the latest. */
export function calendarWidgetRange(now: Date, before = CALENDAR_WIDGET_MONTHS_BEFORE, after = CALENDAR_WIDGET_MONTHS_AFTER) {
  const from = monthStart(now, -before);
  const to = endOfDay(addDays(monthStart(now, after + 1), -1));
  return { from, to };
}

/**
 * What falls on each day from `from` to `to` (local days, keyed YYYY-MM-DD): actions due
 * (overdue on past days), actions becoming available (today or later) and calendar events,
 * at most `max` items per day (`n` counts them all). Days with nothing are left out. Like
 * Forecast, it ignores Focus and lists actions, not action groups. Shared by the calendar
 * widget and Forecast's calendar view.
 */
export function calendarDays(
  index: Index,
  from: Date,
  to: Date,
  events: CalendarEvent[] = [],
  max = CALENDAR_WIDGET_MAX_ITEMS,
): Record<string, CalendarWidgetDay> {
  const today = startOfDay(index.now);
  const first = startOfDay(from);
  const last = endOfDay(to);

  // Actions per day: due (overdue on past days) and becoming available (today or later).
  const due = new Map<string, Task[]>();
  const starting = new Map<string, Task[]>();
  const push = (map: Map<string, Task[]>, key: string, t: Task) => {
    const list = map.get(key);
    if (list) list.push(t);
    else map.set(key, [t]);
  };
  for (const t of Object.values(index.db.tasks)) {
    const s = index.status(t.id);
    if (!s.remaining || s.isGroup) continue;
    const d = s.effectiveDue;
    if (d && d >= first && d <= last) push(due, localDateKey(d), t);
    const defer = fromISO(t.deferDate);
    if (defer && defer >= today && defer >= first && defer <= last && !(d && localDateKey(d) === localDateKey(defer))) {
      push(starting, localDateKey(defer), t);
    }
  }
  const byTime = (when: (t: Task) => Date | null) => (a: Task, b: Task) =>
    (when(a)?.getTime() ?? 0) - (when(b)?.getTime() ?? 0) || (a.title || '').localeCompare(b.title || '');

  const days: Record<string, CalendarWidgetDay> = {};
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const key = localDateKey(day);
    const past = day < today;
    const dayEvents = events.length ? eventsOnDay(events, day) : [];
    const eventItem = (e: CalendarEvent): CalendarWidgetItem => ({ t: e.title, k: 'event', ...(e.color ? { c: e.color } : {}) });
    const items: CalendarWidgetItem[] = [
      // All-day events first, then actions, then timed events (in eventsOnDay's order).
      ...dayEvents.filter((e) => e.allDay).map(eventItem),
      ...(due.get(key) ?? [])
        .sort(byTime((t) => index.status(t.id).effectiveDue))
        .map((t): CalendarWidgetItem => ({ t: t.title || 'Untitled action', k: past ? 'overdue' : 'due' })),
      ...(starting.get(key) ?? [])
        .sort(byTime((t) => fromISO(t.deferDate)))
        .map((t): CalendarWidgetItem => ({ t: t.title || 'Untitled action', k: 'start' })),
      ...dayEvents.filter((e) => !e.allDay).map(eventItem),
    ];
    if (items.length) days[key] = { n: items.length, items: items.slice(0, max) };
  }
  return days;
}

/**
 * The widget's data. `events` are the calendar events for `calendarWidgetRange` (empty when
 * calendars are off).
 */
export function calendarWidgetData(
  index: Index,
  events: CalendarEvent[] = [],
  scheme = 'focusflow',
  max = CALENDAR_WIDGET_MAX_ITEMS,
): CalendarWidgetData {
  const now = index.now;
  const { from, to } = calendarWidgetRange(now);
  const days = calendarDays(index, from, to, events, max);
  return { v: 1, scheme, date: localDateKey(now), from: monthKey(from), to: monthKey(to), days };
}
