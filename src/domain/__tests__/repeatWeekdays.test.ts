import { describe, expect, it } from 'vitest';
import { fromISO, toISO } from '../dates';
import * as ops from '../ops';
import { type DatePair, describeRepeat, nextOccurrence, nextWeekday, repeatWeekdays, withWeekdays } from '../repeat';
import { emptyDatabase, type RepeatRule } from '../types';

// Sun 6 Dec 2026 … Sat 12 Dec 2026 (local time).
const day = (date: number, h = 0, m = 0) => new Date(2026, 11, date, h, m);
const iso = (d: Date) => toISO(d);
const dayName = (s: string | null) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][fromISO(s)!.getDay()];
const SUN_TUE_FRI: RepeatRule = { method: 'fixed', unit: 'week', interval: 1, weekdays: [0, 2, 5] };

describe('repeating on days of the week', () => {
  it('fixed: each completion moves the dates to the next chosen day, keeping times', () => {
    let dates: DatePair = { deferDate: iso(day(6, 8)), dueDate: iso(day(6, 17)) }; // Sunday
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      dates = nextOccurrence(SUN_TUE_FRI, dates, day(6, 9));
      seen.push(`${dayName(dates.dueDate)} ${fromISO(dates.dueDate)!.getDate()}`);
      expect(fromISO(dates.dueDate)!.getHours()).toBe(17);
      expect(fromISO(dates.deferDate)!.getHours()).toBe(8);
      expect(fromISO(dates.deferDate)!.getDate()).toBe(fromISO(dates.dueDate)!.getDate());
    }
    expect(seen).toEqual(['Tue 8', 'Fri 11', 'Sun 13', 'Tue 15', 'Fri 18', 'Sun 20']);
  });

  it('fixed from a day that isn’t chosen goes to the next chosen one', () => {
    const r = nextOccurrence(SUN_TUE_FRI, { deferDate: null, dueDate: iso(day(9, 17)) }, day(9)); // Wednesday
    expect(r.dueDate).toBe(iso(day(11, 17))); // Friday
  });

  it('every 2 weeks (weeks counted from Monday) skips the week in between', () => {
    const rule: RepeatRule = { ...SUN_TUE_FRI, interval: 2 };
    let due = iso(day(8, 17)); // Tue 8 Dec (week of Mon 7)
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      due = nextOccurrence(rule, { deferDate: null, dueDate: due }, day(8)).dueDate!;
      seen.push(fromISO(due)!.getDate());
    }
    // Fri 11, Sun 13 (same Monday-based week), then Tue 22, Fri 25, Sun 27.
    expect(seen).toEqual([11, 13, 22, 25, 27]);
  });

  it('due again / defer again: the next chosen day after completion', () => {
    const due = nextOccurrence({ ...SUN_TUE_FRI, method: 'dueAgain' }, { deferDate: null, dueDate: iso(day(1, 17)) }, day(9, 10)); // done Wed
    expect(due.dueDate).toBe(iso(day(11, 17)));
    const defer = nextOccurrence({ ...SUN_TUE_FRI, method: 'deferAgain' }, { deferDate: null, dueDate: null }, day(11, 10)); // done Fri
    expect(defer).toEqual({ deferDate: iso(day(13)), dueDate: null });
  });

  it('fixed with no dates defers to the next chosen day after completion', () => {
    expect(nextOccurrence(SUN_TUE_FRI, { deferDate: null, dueDate: null }, day(6, 12))).toEqual({ deferDate: iso(day(8)), dueDate: null });
  });

  it('weekdays only count with weeks, and are cleaned up', () => {
    expect(repeatWeekdays({ ...SUN_TUE_FRI, unit: 'day' })).toBeNull();
    expect(repeatWeekdays({ ...SUN_TUE_FRI, weekdays: [5, 0, 5, 9, 2] })).toEqual([0, 2, 5]);
    expect(withWeekdays(SUN_TUE_FRI, [])).toEqual({ method: 'fixed', unit: 'week', interval: 1 });
    expect(withWeekdays({ method: 'fixed', unit: 'week', interval: 1 }, [5, 1])).toEqual({ method: 'fixed', unit: 'week', interval: 1, weekdays: [1, 5] });
    // A daily rule with stray weekdays repeats daily.
    const r = nextOccurrence({ ...SUN_TUE_FRI, unit: 'day' }, { deferDate: null, dueDate: iso(day(6, 17)) }, day(6));
    expect(r.dueDate).toBe(iso(day(7, 17)));
  });

  it('keeps times of day across a daylight-saving change (run with TZ=America/New_York to see it)', () => {
    let due = iso(new Date(2027, 2, 5, 17)); // Fri 5 Mar 2027; US clocks change on Sun 14 Mar
    for (let i = 0; i < 4; i++) due = nextOccurrence(SUN_TUE_FRI, { deferDate: null, dueDate: due }, day(6)).dueDate!;
    expect(fromISO(due)).toEqual(new Date(2027, 2, 14, 17));
    const r = nextOccurrence({ ...SUN_TUE_FRI, method: 'dueAgain' }, { deferDate: null, dueDate: iso(new Date(2027, 2, 12, 17)) }, new Date(2027, 2, 13, 12));
    expect(fromISO(r.dueDate)).toEqual(new Date(2027, 2, 14, 17));
  });

  it('nextWeekday never returns the same day', () => {
    expect(nextWeekday(day(6, 23), [0], 1)).toEqual(day(13));
  });

  it('describes the days in week order', () => {
    expect(describeRepeat(SUN_TUE_FRI)).toBe('Every week on Sun, Tue and Fri');
    expect(describeRepeat(SUN_TUE_FRI, 1)).toBe('Every week on Tue, Fri and Sun');
    expect(describeRepeat({ ...SUN_TUE_FRI, interval: 2 })).toBe('Every 2 weeks on Sun, Tue and Fri');
    expect(describeRepeat({ ...SUN_TUE_FRI, method: 'dueAgain' })).toBe('Due again on the next Sun, Tue or Fri after completion');
    expect(describeRepeat({ ...SUN_TUE_FRI, weekdays: [3] })).toBe('Every week on Wed');
    expect(describeRepeat({ method: 'fixed', unit: 'week', interval: 1 })).toBe('Every week');
  });

  it('completing a repeating action creates the next one on the next chosen day', () => {
    let db = emptyDatabase();
    let id: string;
    [db, id] = ops.createTask(db, { title: 'Water plants', dueDate: iso(day(6, 9)), repeat: SUN_TUE_FRI }, day(5));
    db = ops.completeTask(db, id, day(6, 10));
    const next = Object.values(db.tasks).find((t) => t.id !== id && t.title === 'Water plants')!;
    expect(next.dueDate).toBe(iso(day(8, 9)));
    expect(next.repeat).toEqual(SUN_TUE_FRI);
  });
});
