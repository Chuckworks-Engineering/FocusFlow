/** Browsers can't read the phone's calendars: Forecast shows no events on the web. */
import type { CalendarEvent } from '../domain/calendarEvents';

export const calendarSupported = false;

export interface DeviceCalendar {
  id: string;
  title: string;
  color?: string;
  source: string;
}

export async function calendarPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  return 'denied';
}

export async function requestCalendarAccess(): Promise<boolean> {
  return false;
}

export async function listDeviceCalendars(): Promise<DeviceCalendar[]> {
  return [];
}

export async function listDeviceEvents(_c: DeviceCalendar[], _from: Date, _to: Date): Promise<CalendarEvent[]> {
  return [];
}
