/**
 * The month calendar that picks a date for a Due or Defer field: which days the grid
 * shows, which one is chosen, and the date a tapped day gives (keeping the time).
 */
import { addDays, MONTHS, parseTimeOfDay, startOfDay, WEEKDAYS } from "./dates";
import { monthGridRange } from "./forecastCalendar";
import { localDateKey } from "./widget";

export interface DatePickerCell {
  /** Local date, YYYY-MM-DD. */
  key: string;
  date: Date;
  /** Day of the month, 1–31. */
  day: number;
  /** False for the leading and trailing days of the neighbouring months. */
  inMonth: boolean;
  today: boolean;
  /** The field's current date falls on this day. */
  selected: boolean;
}

export interface DatePickerMonth {
  /** "December 2026". */
  title: string;
  /** Short weekday names in grid order ("Mon", "Tue", …). */
  weekdays: string[];
  /** Whole weeks (4 to 6), each of 7 days. */
  weeks: DatePickerCell[][];
}

/** The grid for `month` (any day in it), marking today and `selected` (the field's date, if any). */
export function datePickerMonth(
  month: Date,
  weekStart: number,
  selected: Date | null,
  now: Date,
): DatePickerMonth {
  const { from, to } = monthGridRange(month, weekStart);
  const todayKey = localDateKey(startOfDay(now));
  const selectedKey = selected ? localDateKey(selected) : null;
  const weeks: DatePickerCell[][] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weeks.length === 0 || weeks[weeks.length - 1].length === 7)
      weeks.push([]);
    const key = localDateKey(d);
    weeks[weeks.length - 1].push({
      key,
      date: d,
      day: d.getDate(),
      inMonth: d.getMonth() === month.getMonth(),
      today: key === todayKey,
      selected: key === selectedKey,
    });
  }
  return {
    title: `${MONTHS[month.getMonth()]} ${month.getFullYear()}`,
    weekdays: Array.from({ length: 7 }, (_, i) =>
      WEEKDAYS[(weekStart + i) % 7].slice(0, 3),
    ),
    weeks,
  };
}

/**
 * The date a tapped `day` gives: the time of the field's `current` date when it has one
 * (moving a due date to another day keeps 5 pm), otherwise `defaultTime` ("HH:MM").
 */
export function pickedDate(
  day: Date,
  current: Date | null,
  defaultTime: string,
): Date {
  const [h, m] = current
    ? [current.getHours(), current.getMinutes()]
    : parseTimeOfDay(defaultTime);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
}
