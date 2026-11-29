/**
 * Calendar events shown in Forecast (read-only, from the phone's calendars).
 * Which calendars to show is a per-device preference (`CalendarSettings`);
 * events are never stored or synced.
 */
import { addDays, endOfDay, formatTime, startOfDay } from './dates';

export interface CalendarEvent {
  /** Unique per occurrence (repeating events have one entry per occurrence). */
  id: string;
  calendarId: string;
  title: string;
  /** All-day events: local midnight of the first day. */
  start: Date;
  /** Exclusive. All-day events: local midnight after the last day. */
  end: Date;
  allDay: boolean;
  location: string | null;
  color?: string;
}

export interface CalendarSettings {
  /** Show events in Forecast. */
  enabled: boolean;
  /** Calendars to show; null means every calendar on the device. */
  calendarIds: string[] | null;
}

export const DEFAULT_CALENDAR: CalendarSettings = { enabled: false, calendarIds: null };

export function normalizeCalendarSettings(v: unknown): CalendarSettings {
  if (!v || typeof v !== 'object') return DEFAULT_CALENDAR;
  const o = v as Partial<CalendarSettings>;
  return {
    enabled: o.enabled === true,
    calendarIds: Array.isArray(o.calendarIds) ? o.calendarIds.filter((x): x is string => typeof x === 'string') : null,
  };
}

/** Turns one calendar on or off. Starting from "all", the others stay on. */
export function toggleCalendar(s: CalendarSettings, allIds: string[], id: string): CalendarSettings {
  const current = s.calendarIds ?? allIds;
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  return { ...s, calendarIds: next };
}

export const calendarShown = (s: CalendarSettings, id: string) => s.calendarIds === null || s.calendarIds.includes(id);

/** Events on a day (any overlap), all-day ones first, then by start time, then title. */
export function eventsOnDay(events: CalendarEvent[], day: Date): CalendarEvent[] {
  const from = startOfDay(day);
  const to = endOfDay(day);
  return events
    .filter((e) => e.start <= to && (e.end > from || (e.end.getTime() === e.start.getTime() && e.start >= from)))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime() || a.title.localeCompare(b.title));
}

/** Event counts per Forecast day key ('d0' … `d${days - 1}`). */
export function eventCountsByDay(events: CalendarEvent[], today: Date, days = 7): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const n = eventsOnDay(events, addDays(startOfDay(today), i)).length;
    if (n) out[`d${i}`] = n;
  }
  return out;
}

/** "All day", "9 AM – 10:30 AM", "Until 11 AM" (began earlier), "From 10 PM" (ends later), as seen on `day`. */
export function formatEventTime(e: CalendarEvent, day: Date): string {
  if (e.allDay) return 'All day';
  const from = startOfDay(day);
  const to = endOfDay(day);
  const startsToday = e.start >= from;
  const endsToday = e.end <= addDays(from, 1);
  if (startsToday && endsToday) return e.end.getTime() === e.start.getTime() ? formatTime(e.start) : `${formatTime(e.start)} – ${formatTime(e.end)}`;
  if (!startsToday && !endsToday) return 'All day';
  if (startsToday) return `From ${formatTime(e.start)}`;
  return e.end <= to ? `Until ${formatTime(e.end)}` : 'All day';
}

/**
 * Normalizes an event's dates as read from the device. Android stores all-day
 * events at UTC midnight; they're moved to local midnight of the same date,
 * so they land on the right day in every time zone.
 */
export function normalizeEventDates(start: Date, end: Date, allDay: boolean): { start: Date; end: Date } {
  if (!allDay) return { start, end: end < start ? start : end };
  const local = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const s = local(start);
  const e = local(end);
  return { start: s, end: e > s ? e : addDays(s, 1) };
}
