import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../calendarEvents';
import { calendarWidgetData, calendarWidgetRange } from '../calendarWidget';
import * as ops from '../ops';
import { forecastDayKey, forecastDays, forecastSections } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

// Friday 4 December 2026, 10 AM.
const NOW = new Date(2026, 11, 4, 10, 0, 0);
const on = (month: number, day: number, hour = 17, min = 0) => new Date(2026, month, day, hour, min).toISOString();

const event = (over: Partial<CalendarEvent> & { title: string; start: Date; end: Date }): CalendarEvent => ({
  id: over.title,
  calendarId: 'cal',
  allDay: false,
  location: null,
  ...over,
});

describe('Forecast calendar widget data', () => {
  it('covers the previous month to three months ahead', () => {
    const { from, to } = calendarWidgetRange(NOW);
    expect(from).toEqual(new Date(2026, 10, 1));
    expect(to).toEqual(new Date(2027, 2, 31, 23, 59, 59, 999));
    const data = calendarWidgetData(buildIndex(emptyDatabase(), NOW));
    expect(data).toEqual({ v: 1, scheme: 'focusflow', date: '2026-12-04', from: '2026-11', to: '2027-03', days: {} });
  });

  it('puts actions on their due day (overdue in the past) and on the day they become available', () => {
    let db: Database = emptyDatabase();
    let p: ID, done: ID;
    [db, p] = ops.createProject(db, { title: 'Household', dueDate: on(11, 20) }, NOW);
    [db] = ops.createTask(db, { title: 'Renew card', dueDate: on(11, 2) }, NOW);
    [db] = ops.createTask(db, { title: 'Water plants', dueDate: on(11, 4, 9) }, NOW);
    [db] = ops.createTask(db, { title: 'Call Sam', dueDate: on(11, 4, 8) }, NOW);
    [db] = ops.createTask(db, { title: 'Book flights', deferDate: on(11, 7, 0) }, NOW);
    // Inherits the project's due date.
    [db] = ops.createTask(db, { title: 'Clean gutters', projectId: p }, NOW);
    // Deferred and due the same day: listed once, as due.
    [db] = ops.createTask(db, { title: 'Pay rent', deferDate: on(11, 10, 0), dueDate: on(11, 10) }, NOW);
    // Not shown: completed, outside the window, or became available in the past.
    [db, done] = ops.createTask(db, { title: 'Done already', dueDate: on(11, 5) }, NOW);
    db = ops.completeTask(db, done, NOW);
    [db] = ops.createTask(db, { title: 'Too far', dueDate: new Date(2027, 5, 1).toISOString() }, NOW);
    [db] = ops.createTask(db, { title: 'Available since Monday', deferDate: on(11, 1, 0) }, NOW);

    const { days } = calendarWidgetData(buildIndex(db, NOW));
    expect(days).toEqual({
      '2026-12-02': { n: 1, items: [{ t: 'Renew card', k: 'overdue' }] },
      '2026-12-04': {
        n: 2,
        items: [
          { t: 'Call Sam', k: 'due' },
          { t: 'Water plants', k: 'due' },
        ],
      },
      '2026-12-07': { n: 1, items: [{ t: 'Book flights', k: 'start' }] },
      '2026-12-10': { n: 1, items: [{ t: 'Pay rent', k: 'due' }] },
      '2026-12-20': { n: 1, items: [{ t: 'Clean gutters', k: 'due' }] },
    });
  });

  it('adds calendar events: all-day first, then actions, then timed; multi-day events on each day; capped with the full count', () => {
    let db: Database = emptyDatabase();
    [db] = ops.createTask(db, { title: 'Pay invoice', dueDate: on(11, 9) }, NOW);
    for (let i = 0; i < 3; i++) [db] = ops.createTask(db, { title: `Errand ${i}`, dueDate: on(11, 12, 9 + i) }, NOW);
    const events: CalendarEvent[] = [
      event({ title: 'HVAC tune-up', start: new Date(2026, 11, 9, 8), end: new Date(2026, 11, 9, 12), color: '#9C6ADE' }),
      event({ title: 'Birthday', start: new Date(2026, 11, 9), end: new Date(2026, 11, 10), allDay: true }),
      event({ title: 'Trip', start: new Date(2026, 11, 11), end: new Date(2026, 11, 13), allDay: true, color: '#3A8DDE' }),
    ];
    const { days } = calendarWidgetData(buildIndex(db, NOW), events);
    expect(days['2026-12-09']).toEqual({
      n: 3,
      items: [
        { t: 'Birthday', k: 'event' },
        { t: 'Pay invoice', k: 'due' },
        { t: 'HVAC tune-up', k: 'event', c: '#9C6ADE' },
      ],
    });
    expect(days['2026-12-11']).toEqual({ n: 1, items: [{ t: 'Trip', k: 'event', c: '#3A8DDE' }] });
    expect(days['2026-12-12'].n).toBe(4);
    expect(days['2026-12-12'].items.map((i) => i.t)).toEqual(['Trip', 'Errand 0', 'Errand 1', 'Errand 2']);
    expect(days['2026-12-13']).toBeUndefined();

    // A smaller cap keeps the count.
    const capped = calendarWidgetData(buildIndex(db, NOW), events, 'focusflow', 2).days['2026-12-12'];
    expect(capped).toEqual({ n: 4, items: [{ t: 'Trip', k: 'event', c: '#3A8DDE' }, { t: 'Errand 0', k: 'due' }] });
  });

  it('lists actions, not action groups, and ignores dropped projects', () => {
    let db: Database = emptyDatabase();
    let group: ID, p: ID;
    [db, group] = ops.createTask(db, { title: 'Plan party', dueDate: on(11, 15) }, NOW);
    [db] = ops.createTask(db, { title: 'Send invites', parentId: group }, NOW);
    [db, p] = ops.createProject(db, { title: 'Old plan' }, NOW);
    [db] = ops.createTask(db, { title: 'Never mind', projectId: p, dueDate: on(11, 16) }, NOW);
    db = ops.updateProject(db, p, { status: 'dropped' }, NOW);
    const { days } = calendarWidgetData(buildIndex(db, NOW));
    expect(days).toEqual({ '2026-12-15': { n: 1, items: [{ t: 'Send invites', k: 'due' }] } });
  });
});

describe('Forecast opened at a date (forecast?date=, from the widget)', () => {
  const index = buildIndex(emptyDatabase(), NOW);

  it('maps a local date to a day key: a past day, a strip day, or a later day; ignores bad input', () => {
    expect(forecastDayKey(index, '2026-12-04')).toBe('d0');
    expect(forecastDayKey(index, '2026-12-10')).toBe('d6');
    expect(forecastDayKey(index, '2027-01-13')).toBe('d40');
    expect(forecastDayKey(index, '2026-12-03')).toBe('d-1');
    expect(forecastDayKey(index, '2026-11-20')).toBe('d-14');
    expect(forecastDayKey(index, '2026-02-30')).toBeUndefined();
    expect(forecastDayKey(index, 'soon')).toBeUndefined();
    expect(forecastDayKey(index, undefined)).toBeUndefined();
    expect(forecastDayKey(index, 'past')).toBe('past');
  });

  it('adds a later day to the strip and shows only that day', () => {
    let db: Database = emptyDatabase();
    [db] = ops.createTask(db, { title: 'File taxes', dueDate: new Date(2027, 0, 13, 17).toISOString() }, NOW);
    [db] = ops.createTask(db, { title: 'Other', dueDate: new Date(2027, 0, 14, 17).toISOString() }, NOW);
    const ix = buildIndex(db, NOW);

    const strip = forecastDays(ix, 7, 40);
    expect(strip.map((d) => d.key)).toEqual(['past', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'future', 'd40']);
    expect(strip.at(-1)).toMatchObject({ label: 'Jan', count: 1, date: new Date(2027, 0, 13) });
    // Days within the strip aren't added twice.
    expect(forecastDays(ix, 7, 3).map((d) => d.key)).toHaveLength(9);

    const sections = forecastSections(ix, 'd40');
    expect(sections.map((s) => s.key)).toEqual(['d40']);
    expect(sections[0].rows).toHaveLength(1);
    // Shown even when empty, so the tapped day is there to add to.
    expect(forecastSections(ix, 'd42').map((s) => [s.key, s.rows.length])).toEqual([['d42', 0]]);
  });

  it('adds a past day after Past and shows only what was due that day', () => {
    let db: Database = emptyDatabase();
    [db] = ops.createTask(db, { title: 'Renew card', dueDate: new Date(2026, 10, 20, 17).toISOString() }, NOW);
    [db] = ops.createTask(db, { title: 'Pay rent', dueDate: new Date(2026, 10, 30, 17).toISOString() }, NOW);
    const ix = buildIndex(db, NOW);

    const strip = forecastDays(ix, 7, -14);
    expect(strip.map((d) => d.key)).toEqual(['past', 'd-14', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'future']);
    expect(strip[1]).toMatchObject({ label: 'Nov', count: 1, tone: 'overdue', date: new Date(2026, 10, 20) });

    const sections = forecastSections(ix, 'd-14');
    expect(sections.map((s) => [s.key, s.tone, s.rows.length])).toEqual([['d-14', 'overdue', 1]]);
    // No quick add on a past day.
    expect(sections[0].addTarget).toBeUndefined();
    // The whole Past bucket still lists both.
    expect(forecastSections(ix, 'past')[0].rows).toHaveLength(2);
  });
});
