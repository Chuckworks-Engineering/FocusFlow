/**
 * Small, dependency-free date helpers. All calculations use the device's
 * local time zone; values are stored as ISO strings.
 */
import type { ISODate, RepeatUnit } from './types';

export const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function startOfDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

export function endOfDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Adds months, clamping to the last day of the target month (Jan 31 + 1m = Feb 28/29). */
export function addMonths(d: Date, n: number): Date {
  const r = new Date(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  const lastDay = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, lastDay));
  return r;
}

export function addInterval(d: Date, unit: RepeatUnit, n: number): Date {
  switch (unit) {
    case 'day':
      return addDays(d, n);
    case 'week':
      return addDays(d, n * 7);
    case 'month':
      return addMonths(d, n);
    case 'year':
      return addMonths(d, n * 12);
  }
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function dayDiff(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);
}

/** Parses "HH:MM" into [hours, minutes]; falls back to 00:00 on bad input. */
export function parseTimeOfDay(hhmm: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return [0, 0];
  return [Math.min(23, Number(m[1])), Math.min(59, Number(m[2]))];
}

export function withTime(d: Date, hhmm: string): Date {
  const [h, m] = parseTimeOfDay(hhmm);
  const r = new Date(d);
  r.setHours(h, m, 0, 0);
  return r;
}

export function toISO(d: Date): ISODate {
  return d.toISOString();
}

export function fromISO(s: ISODate | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${pad2(m)} ${suffix}`;
}

/**
 * Human-friendly relative date: "Today", "Tomorrow", "Yesterday",
 * weekday names within the coming week, otherwise "Mon, Dec 7" (with year
 * if it differs from the current one). Time is appended unless midnight.
 */
export function formatRelative(d: Date, now: Date = new Date(), includeTime = true): string {
  const diff = dayDiff(now, d);
  let day: string;
  if (diff === 0) day = 'Today';
  else if (diff === 1) day = 'Tomorrow';
  else if (diff === -1) day = 'Yesterday';
  else if (diff > 1 && diff < 7) day = WEEKDAYS[d.getDay()];
  else {
    day = `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
    if (d.getFullYear() !== now.getFullYear()) day += `, ${d.getFullYear()}`;
  }
  const isMidnight = d.getHours() === 0 && d.getMinutes() === 0;
  return includeTime && !isMidnight ? `${day} ${formatTime(d)}` : day;
}

export function formatLongDate(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
