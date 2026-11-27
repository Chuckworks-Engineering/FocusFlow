/**
 * Natural-language date parsing for defer/due fields and quick entry.
 *
 * Supported forms (case-insensitive):
 *   today | tod | now | tomorrow | tom | yesterday
 *   mon … sun, monday … sunday, "next mon"  (next occurrence, never today)
 *   3d | 2w | 1m | 1y | +3d | -1w | "in 3 days" | "2 weeks"
 *   2026-12-25 | 12/25 | 12/25/2026 | "dec 25" | "25 dec" | "december 25 2026"
 *   any of the above followed by a time: "5pm", "5:30pm", "17:00", "at 9am", "noon"
 *   a bare time ("5pm") means today at that time
 *
 * Returns `null` if the text can't be understood.
 */
import { addDays, addInterval, startOfDay, withTime } from './dates';
import type { RepeatUnit } from './types';

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/** Matches a word that is a prefix (min. 3 letters) of one of `names`; also accepts "tues", "thurs", "sept". */
function prefixIndex(word: string, names: string[]): number {
  const w = word.replace(/\.$/, '');
  if (w.length < 3) return -1;
  return names.findIndex((n) => n.startsWith(w));
}

const UNIT_MAP: Record<string, RepeatUnit> = {
  d: 'day', day: 'day', days: 'day',
  w: 'week', wk: 'week', week: 'week', weeks: 'week',
  m: 'month', mo: 'month', month: 'month', months: 'month',
  y: 'year', yr: 'year', year: 'year', years: 'year',
};

const weekdayIndex = (word: string) => prefixIndex(word, WEEKDAY_NAMES);
const monthIndex = (word: string) => prefixIndex(word, MONTH_NAMES);

/** Parses a time expression. Returns "HH:MM" or null. */
export function parseTimeExpression(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/^at\s+/, '');
  if (s === 'noon') return '12:00';
  if (s === 'midnight') return '00:00';
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ampm = m[3];
  if (!ampm && !m[2]) return null; // a bare number like "5" is ambiguous
  if (min > 59) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    const pm = ampm.startsWith('p');
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  } else if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function validDate(y: number, mo: number, d: number): Date | null {
  const r = new Date(y, mo, d);
  return r.getFullYear() === y && r.getMonth() === mo && r.getDate() === d ? r : null;
}

/** Parses the day part only. Returns a date at local midnight, or null. */
function parseDayPart(s: string, now: Date): Date | null {
  const today = startOfDay(now);
  if (s === '' ) return null;
  if (['today', 'tod', 'now'].includes(s)) return today;
  if (['tomorrow', 'tom', 'tmrw', 'tmr'].includes(s)) return addDays(today, 1);
  if (s === 'yesterday') return addDays(today, -1);

  // next mon / mon
  const wd = /^(?:next\s+|this\s+)?([a-z]+)$/.exec(s);
  if (wd) {
    const idx = weekdayIndex(wd[1]);
    if (idx >= 0) {
      let delta = (idx - today.getDay() + 7) % 7;
      if (delta === 0) delta = 7;
      return addDays(today, delta);
    }
  }

  // next week / next month / next year
  const nextUnit = /^next\s+(week|month|year)$/.exec(s);
  if (nextUnit) return addInterval(today, UNIT_MAP[nextUnit[1]], 1);

  // relative offsets: 3d, +2w, -1m, "in 3 days", "3 weeks", "2 weeks ago"
  const rel = /^(?:in\s+)?([+-]?\d+)\s*([a-z]+)(\s+ago)?$/.exec(s);
  if (rel && UNIT_MAP[rel[2]]) {
    let n = Number(rel[1]);
    if (rel[3]) n = -n;
    return addInterval(today, UNIT_MAP[rel[2]], n);
  }

  // ISO yyyy-mm-dd
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

  // m/d or m/d/yyyy (US ordering)
  const us = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s);
  if (us) {
    const mo = Number(us[1]) - 1;
    const d = Number(us[2]);
    if (us[3]) {
      const y = us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
      return validDate(y, mo, d);
    }
    const thisYear = validDate(today.getFullYear(), mo, d);
    if (!thisYear) return null;
    return thisYear < today ? validDate(today.getFullYear() + 1, mo, d) : thisYear;
  }

  // "dec 25", "december 25 2026", "25 dec", "25 december 2026"
  const md = /^([a-z]+\.?)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/.exec(s) ?? null;
  const dm = /^(\d{1,2})\s+([a-z]+\.?)(?:,?\s+(\d{4}))?$/.exec(s) ?? null;
  const parts = md ? { mon: md[1], day: md[2], year: md[3] } : dm ? { mon: dm[2], day: dm[1], year: dm[3] } : null;
  if (parts) {
    const mo = monthIndex(parts.mon);
    if (mo < 0) return null;
    const d = Number(parts.day);
    if (parts.year) return validDate(Number(parts.year), mo, d);
    const thisYear = validDate(today.getFullYear(), mo, d);
    if (!thisYear) return null;
    return thisYear < today ? validDate(today.getFullYear() + 1, mo, d) : thisYear;
  }

  return null;
}

/**
 * Parses free text into a Date.
 * @param defaultTime "HH:MM" applied when the text contains no time.
 */
export function parseDate(text: string, now: Date = new Date(), defaultTime = '00:00'): Date | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;

  if (s === 'now') return new Date(now);

  // Whole string is a time -> today at that time.
  const onlyTime = parseTimeExpression(s);
  if (onlyTime) return withTime(startOfDay(now), onlyTime);

  // Try splitting off a trailing time: "<day> [at] <time>"
  const timeMatch = /^(.*?)(?:\s+at)?\s+((?:\d{1,2}(?::\d{2})?\s*(?:am|pm|a|p)?)|noon|midnight)$/.exec(s);
  if (timeMatch) {
    const time = parseTimeExpression(timeMatch[2]);
    const day = parseDayPart(timeMatch[1].trim(), now);
    if (time && day) return withTime(day, time);
  }

  const day = parseDayPart(s, now);
  return day ? withTime(day, defaultTime) : null;
}
