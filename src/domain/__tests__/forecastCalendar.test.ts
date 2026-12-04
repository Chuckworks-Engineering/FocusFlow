import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../calendarEvents';
import { forecastCalendarMonth, monthFrom, monthGridRange, weekStartFromLocale } from '../forecastCalendar';
import * as ops from '../ops';
import { buildIndex } from '../status';
import { type Database, emptyDatabase } from '../types';

// Friday 4 December 2026, 10 AM.
const NOW = new Date(2026, 11, 4, 10, 0, 0);
const due = (y: number, m: number, d: number) => new Date(y, m, d, 17).toISOString();

describe('Forecast calendar view', () => {
  it('takes the first day of the week from the locale, Monday when unknown', () => {
    expect(weekStartFromLocale(1)).toBe(0); // Sunday
    expect(weekStartFromLocale(2)).toBe(1); // Monday
    expect(weekStartFromLocale(7)).toBe(6); // Saturday
    expect(weekStartFromLocale(null)).toBe(1);
    expect(weekStartFromLocale(undefined)).toBe(1);
    expect(weekStartFromLocale(9)).toBe(1);
  });

  it('pages months from now, across years', () => {
    expect(monthFrom(NOW, 0)).toEqual(new Date(2026, 11, 1));
    expect(monthFrom(NOW, 1)).toEqual(new Date(2027, 0, 1));
    expect(monthFrom(NOW, -12)).toEqual(new Date(2025, 11, 1));
  });

  it('covers whole weeks around the month, starting on the given weekday', () => {
    // December 2026: Tuesday 1st to Thursday 31st.
    expect(monthGridRange(new Date(2026, 11, 1), 1)).toEqual({ from: new Date(2026, 10, 30), to: new Date(2027, 0, 3) });
    expect(monthGridRange(new Date(2026, 11, 1), 0)).toEqual({ from: new Date(2026, 10, 29), to: new Date(2027, 0, 2) });
    // February 2027 starts on a Monday and ends on a Sunday: exactly four weeks.
    expect(monthGridRange(new Date(2027, 1, 1), 1)).toEqual({ from: new Date(2027, 1, 1), to: new Date(2027, 1, 28) });
  });

  it('builds the grid with weekday names, today, past days and the neighbouring months', () => {
    const m = forecastCalendarMonth(buildIndex(emptyDatabase(), NOW), new Date(2026, 11, 1), 1);
    expect(m.title).toBe('December 2026');
    expect(m.weekdays).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(m.weeks).toHaveLength(5);
    expect(m.weeks.every((w) => w.length === 7)).toBe(true);
    const cells = m.weeks.flat();
    expect(cells[0]).toMatchObject({ key: '2026-11-30', inMonth: false, past: true, today: false, n: 0, items: [] });
    expect(cells.find((c) => c.today)?.key).toBe('2026-12-04');
    expect(cells.find((c) => c.key === '2026-12-05')).toMatchObject({ past: false, inMonth: true });
    expect(cells.at(-1)).toMatchObject({ key: '2027-01-03', inMonth: false });
    expect(forecastCalendarMonth(buildIndex(emptyDatabase(), NOW), new Date(2026, 11, 1), 0).weekdays[0]).toBe('Sun');
  });

  it('lists each day’s actions and events, at most three, counting the rest', () => {
    let db: Database = emptyDatabase();
    [db] = ops.createTask(db, { title: 'Renew card', dueDate: due(2026, 11, 2) }, NOW);
    for (const title of ['A', 'B', 'C', 'D']) [db] = ops.createTask(db, { title, dueDate: due(2026, 11, 10) }, NOW);
    [db] = ops.createTask(db, { title: 'Book flights', deferDate: new Date(2026, 11, 7).toISOString() }, NOW);
    // In the next month's leading days of the grid.
    [db] = ops.createTask(db, { title: 'New year', dueDate: due(2027, 0, 2) }, NOW);
    const events: CalendarEvent[] = [
      { id: 'e', calendarId: 'c', title: 'Dentist', start: new Date(2026, 11, 7, 9), end: new Date(2026, 11, 7, 10), allDay: false, location: null, color: '#3366CC' },
    ];
    const cells = forecastCalendarMonth(buildIndex(db, NOW), new Date(2026, 11, 15), 1, events).weeks.flat();
    const on = (key: string) => cells.find((c) => c.key === key)!;
    expect(on('2026-12-02')).toMatchObject({ n: 1, items: [{ t: 'Renew card', k: 'overdue' }] });
    expect(on('2026-12-10').n).toBe(4);
    expect(on('2026-12-10').items.map((i) => i.t)).toEqual(['A', 'B', 'C']);
    expect(on('2026-12-07').items).toEqual([
      { t: 'Book flights', k: 'start' },
      { t: 'Dentist', k: 'event', c: '#3366CC' },
    ]);
    expect(on('2027-01-02')).toMatchObject({ inMonth: false, n: 1 });
  });

  it('can show any month, far in the past or future', () => {
    let db: Database = emptyDatabase();
    [db] = ops.createTask(db, { title: 'Old', dueDate: due(2025, 5, 10) }, NOW);
    [db] = ops.createTask(db, { title: 'Far', dueDate: due(2028, 2, 3) }, NOW);
    const ix = buildIndex(db, NOW);
    const find = (month: Date, key: string) => forecastCalendarMonth(ix, month, 1).weeks.flat().find((c) => c.key === key)!;
    expect(find(new Date(2025, 5, 1), '2025-06-10')).toMatchObject({ n: 1, past: true, items: [{ t: 'Old', k: 'overdue' }] });
    expect(find(new Date(2028, 2, 1), '2028-03-03')).toMatchObject({ n: 1, items: [{ t: 'Far', k: 'due' }] });
  });
});
