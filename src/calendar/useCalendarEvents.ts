/**
 * Events from the phone's calendars for a date range, when the user turned
 * them on (Settings → Calendar in Forecast). Reloads when the app returns to
 * the foreground, so changes made in the calendar app show up.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { calendarShown, type CalendarEvent } from '../domain/calendarEvents';
import { useStore } from '../store/useStore';
import { calendarPermission, calendarSupported, listDeviceCalendars, listDeviceEvents } from './deviceCalendar';

const NONE: CalendarEvent[] = [];

export function useCalendarEvents(from: Date, to: Date): CalendarEvent[] {
  const settings = useStore((s) => s.calendar);
  const active = calendarSupported && settings.enabled;
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const [state, setState] = useState<{ key: string; events: CalendarEvent[] } | null>(null);
  const key = `${fromMs}-${toMs}-${JSON.stringify(settings)}`;

  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = async () => {
      try {
        if ((await calendarPermission()) !== 'granted') {
          if (live) setState({ key, events: NONE });
          return;
        }
        const calendars = (await listDeviceCalendars()).filter((c) => calendarShown(settings, c.id));
        const events = await listDeviceEvents(calendars, new Date(fromMs), new Date(toMs));
        if (live) setState({ key, events });
      } catch (e) {
        console.warn('FocusFlow: could not read calendar events', e);
        if (live) setState({ key, events: NONE });
      }
    };
    void load();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void load();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [active, key, settings, fromMs, toMs]);

  return active && state?.key === key ? state.events : NONE;
}
