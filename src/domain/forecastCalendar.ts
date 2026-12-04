/**
 * Forecast's calendar view: a month grid whose day cells list what falls on that day
 * (actions due or becoming available, and calendar events), the same items as the
 * Android calendar widget. Tapping a day opens Forecast's list at that day.
 */
import type { CalendarEvent } from './calendarEvents';
import { type CalendarWidgetItem, calendarDays } from './calendarWidget';
import { addDays, MONTHS, startOfDay, WEEKDAYS } from './dates';
import type { Index } from './status';
import { localDateKey } from './widget';

/** Items listed per day cell; the rest are counted as "+N". */
export const FORECAST_CALENDAR_MAX_ITEMS = 3;

export interface ForecastCalendarCell {
  /** Local date, YYYY-MM-DD (as in a `forecast?date=` link). */
  key: string;
  date: Date;
  /** False for the leading and trailing days of the neighbouring months. */
  inMonth: boolean;
  today: boolean;
  past: boolean;
  /** Every item on the day, including those not listed. */
  n: number;
  items: CalendarWidgetItem[];
}

export interface ForecastCalendarMonth {
  /** "December 2026". */
  title: string;
  /** Short weekday names in grid order ("Mon", "Tue", …). */
  weekdays: string[];
  /** Whole weeks (4 to 6), each of 7 days. */
  weeks: ForecastCalendarCell[][];
}

/**
 * The first day of the week as a JS weekday (0 = Sunday … 6 = Saturday), from a locale's
 * `firstWeekday` (1 = Sunday … 7 = Saturday, as expo-localization gives it). Monday when
 * unknown (some browsers don't say).
 */
export function weekStartFromLocale(firstWeekday: number | null | undefined): number {
  return firstWeekday && firstWeekday >= 1 && firstWeekday <= 7 ? firstWeekday - 1 : 1;
}

/** The first day of the month `offset` months from `now`'s month. */
export function monthFrom(now: Date, offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth() + offset, 1);
}

/** The days the grid for `month` shows: whole weeks from the one with the 1st to the one with the last day. */
export function monthGridRange(month: Date, weekStart: number): { from: Date; to: Date } {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const from = addDays(first, -((first.getDay() - weekStart + 7) % 7));
  const to = addDays(last, (weekStart + 6 - last.getDay() + 7) % 7);
  return { from, to };
}

/**
 * The grid for `month` (any day in it). `events` are the calendar events for
 * `monthGridRange` (empty when calendars are off). Ignores Focus, like Forecast.
 */
export function forecastCalendarMonth(
  index: Index,
  month: Date,
  weekStart: number,
  events: CalendarEvent[] = [],
  max = FORECAST_CALENDAR_MAX_ITEMS,
): ForecastCalendarMonth {
  const { from, to } = monthGridRange(month, weekStart);
  const days = calendarDays(index, from, to, events, max);
  const today = startOfDay(index.now);
  const weeks: ForecastCalendarCell[][] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weeks.length === 0 || weeks[weeks.length - 1].length === 7) weeks.push([]);
    const key = localDateKey(d);
    weeks[weeks.length - 1].push({
      key,
      date: d,
      inMonth: d.getMonth() === month.getMonth(),
      today: d.getTime() === today.getTime(),
      past: d < today,
      n: days[key]?.n ?? 0,
      items: days[key]?.items ?? [],
    });
  }
  return {
    title: `${MONTHS[month.getMonth()]} ${month.getFullYear()}`,
    weekdays: Array.from({ length: 7 }, (_, i) => WEEKDAYS[(weekStart + i) % 7].slice(0, 3)),
    weeks,
  };
}
