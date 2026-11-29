import { describe, expect, it } from 'vitest';
import {
  type CalendarEvent,
  calendarShown,
  DEFAULT_CALENDAR,
  eventCountsByDay,
  eventsOnDay,
  formatEventTime,
  normalizeCalendarSettings,
  normalizeEventDates,
  toggleCalendar,
} from '../calendarEvents';
import * as ops from '../ops';
import { forecastSections } from '../perspectives';
import { buildIndex } from '../status';
import { emptyDatabase } from '../types';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
const ev = (id: string, start: Date, end: Date, allDay = false, title = id): CalendarEvent => ({ id, calendarId: 'c1', title, start, end, allDay, location: null });

describe('calendar events in Forecast', () => {
  const day = new Date(2026, 11, 2);

  it('puts events on the days they overlap, all-day first, then by time', () => {
    const events = [
      ev('lunch', at(2, 12), at(2, 13)),
      ev('standup', at(2, 9), at(2, 9, 15)),
      ev('holiday', new Date(2026, 11, 2), new Date(2026, 11, 3), true),
      ev('trip', at(1, 18), at(3, 10)),
      ev('tomorrow', at(3, 9), at(3, 10)),
      ev('ended at midnight', at(1, 22), new Date(2026, 11, 2)),
    ];
    expect(eventsOnDay(events, day).map((e) => e.id)).toEqual(['holiday', 'trip', 'standup', 'lunch']);
    expect(eventsOnDay(events, new Date(2026, 11, 3)).map((e) => e.id)).toEqual(['trip', 'tomorrow']);
    expect(eventCountsByDay(events, new Date(2026, 11, 1), 3)).toEqual({ d0: 2, d1: 4, d2: 2 });
  });

  it('a multi-day all-day event appears on each of its days', () => {
    const e = ev('conf', new Date(2026, 11, 2), new Date(2026, 11, 5), true);
    expect([1, 2, 3, 4, 5].map((d) => eventsOnDay([e], new Date(2026, 11, d)).length)).toEqual([0, 1, 1, 1, 0]);
  });

  it('describes times as seen on that day', () => {
    expect(formatEventTime(ev('a', at(2, 9), at(2, 10, 30)), day)).toBe('9 AM – 10:30 AM');
    expect(formatEventTime(ev('b', at(2, 9), at(2, 9)), day)).toBe('9 AM');
    expect(formatEventTime(ev('c', at(1, 20), at(2, 11)), day)).toBe('Until 11 AM');
    expect(formatEventTime(ev('d', at(2, 22), at(3, 2)), day)).toBe('From 10 PM');
    expect(formatEventTime(ev('e', at(1, 20), at(3, 2)), day)).toBe('All day');
    expect(formatEventTime(ev('f', new Date(2026, 11, 2), new Date(2026, 11, 3), true), day)).toBe('All day');
  });

  it('moves all-day events stored at UTC midnight to local midnight of the same date', () => {
    const { start, end } = normalizeEventDates(new Date(Date.UTC(2026, 11, 2)), new Date(Date.UTC(2026, 11, 3)), true);
    expect([start.getFullYear(), start.getMonth(), start.getDate(), start.getHours()]).toEqual([2026, 11, 2, 0]);
    expect(end.getDate()).toBe(3);
    // A zero-length all-day event still covers its day.
    const z = normalizeEventDates(new Date(Date.UTC(2026, 11, 2)), new Date(Date.UTC(2026, 11, 2)), true);
    expect(z.end.getDate()).toBe(3);
    // Timed events are kept (an end before the start is clamped).
    expect(normalizeEventDates(at(2, 9), at(2, 8), false).end).toEqual(at(2, 9));
  });

  it('settings: default off and all calendars; toggling one from "all" keeps the others', () => {
    expect(normalizeCalendarSettings(undefined)).toEqual(DEFAULT_CALENDAR);
    expect(normalizeCalendarSettings({ enabled: true, calendarIds: ['a', 3] })).toEqual({ enabled: true, calendarIds: ['a'] });
    const s = { enabled: true, calendarIds: null };
    expect(calendarShown(s, 'x')).toBe(true);
    const off = toggleCalendar(s, ['a', 'b', 'c'], 'b');
    expect(off.calendarIds).toEqual(['a', 'c']);
    expect(toggleCalendar(off, ['a', 'b', 'c'], 'b').calendarIds).toEqual(['a', 'c', 'b']);
  });

  it('Forecast keeps days that only have events', () => {
    let db = emptyDatabase();
    const now = new Date(2026, 11, 1, 8);
    [db] = ops.createTask(db, { title: 'Due Thursday', dueDate: '2026-12-03T17:00:00.000' as never });
    const index = buildIndex(db, now);
    const keys = (eventDays?: Record<string, number>) => forecastSections(index, undefined, 7, eventDays).map((s) => s.key);
    expect(keys()).not.toContain('d1');
    expect(keys({ d1: 2 })).toContain('d1');
  });
});
