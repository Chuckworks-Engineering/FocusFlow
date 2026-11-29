/**
 * The phone's calendars (Android/iOS), read-only, via expo-calendar.
 * The web build resolves deviceCalendar.web.ts (not available).
 */
import * as Calendar from 'expo-calendar';

import { type CalendarEvent, normalizeEventDates } from '../domain/calendarEvents';

export const calendarSupported = true;

export interface DeviceCalendar {
  id: string;
  title: string;
  color?: string;
  /** Account or source name, e.g. an email address or "Local". */
  source: string;
}

export async function calendarPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const p = await Calendar.getCalendarPermissions();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestCalendarAccess(): Promise<boolean> {
  return (await Calendar.requestCalendarPermissions()).granted;
}

export async function listDeviceCalendars(): Promise<DeviceCalendar[]> {
  const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return cals
    .filter((c) => c.isVisible !== false)
    .map((c) => ({ id: c.id, title: c.title || c.name || 'Calendar', color: c.color, source: c.source?.name ?? '' }))
    .sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));
}

const toDate = (v: string | Date) => (v instanceof Date ? v : new Date(v));

export async function listDeviceEvents(calendars: DeviceCalendar[], from: Date, to: Date): Promise<CalendarEvent[]> {
  if (!calendars.length) return [];
  const color = new Map(calendars.map((c) => [c.id, c.color]));
  const events = await Calendar.listEvents(
    calendars.map((c) => c.id),
    from,
    to,
  );
  return events
    .filter((e) => e.status !== Calendar.EventStatus.CANCELED)
    .map((e) => {
      const { start, end } = normalizeEventDates(toDate(e.startDate), toDate(e.endDate), !!e.allDay);
      return {
        id: `${e.id}@${start.getTime()}`,
        calendarId: e.calendarId,
        title: e.title || '(No title)',
        start,
        end,
        allDay: !!e.allDay,
        location: e.location || null,
        color: color.get(e.calendarId),
      };
    });
}
