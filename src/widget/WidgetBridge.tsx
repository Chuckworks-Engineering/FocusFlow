/**
 * Keeps the Android home screen widgets (modules/focusflow-widget) up to date:
 * sends the list widget its Today/Inbox/Someday data and the Forecast calendar widget its
 * month data after changes (debounced), when the app comes to the foreground (a new day may
 * have started, or calendar events changed) and at startup. Does nothing where the native
 * module isn't in the build (web, Expo Go).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { FocusFlowWidget } from '../../modules/focusflow-widget';
import { calendarPermission, calendarSupported, listDeviceCalendars, listDeviceEvents } from '../calendar/deviceCalendar';
import { type CalendarEvent, calendarShown, type CalendarSettings } from '../domain/calendarEvents';
import { calendarWidgetData, calendarWidgetRange } from '../domain/calendarWidget';
import * as ops from '../domain/ops';
import type { Database } from '../domain/types';
import { widgetData } from '../domain/widget';
import { sharedIndex, useStore } from '../store/useStore';

export const WIDGET_DEBOUNCE_MS = 1000;

let lastSent: string | null = null;
let lastSentCalendar: string | null = null;

/** Sends the widget its data if it changed since the last send. Returns whether it sent. */
export async function updateWidget(db: Database, now = new Date()): Promise<boolean> {
  if (!FocusFlowWidget) return false;
  // Ignores Focus: the widget shows everything for today.
  const json = JSON.stringify(widgetData(sharedIndex(db, now.getTime())));
  if (json === lastSent) return false;
  lastSent = json;
  try {
    await FocusFlowWidget.setToday(json);
    return true;
  } catch (e) {
    lastSent = null;
    console.warn('FocusFlow: widget update failed', e);
    return false;
  }
}

/**
 * The calendar events for the calendar widget's months, from the calendars chosen in
 * Settings → Calendar in Forecast (none when that's off or access isn't granted).
 */
export async function widgetCalendarEvents(settings: CalendarSettings, now = new Date()): Promise<CalendarEvent[]> {
  if (!calendarSupported || !settings.enabled) return [];
  try {
    if ((await calendarPermission()) !== 'granted') return [];
    const calendars = (await listDeviceCalendars()).filter((c) => calendarShown(settings, c.id));
    const { from, to } = calendarWidgetRange(now);
    return await listDeviceEvents(calendars, from, to);
  } catch (e) {
    console.warn('FocusFlow: could not read calendar events for the widget', e);
    return [];
  }
}

/** Sends the Forecast calendar widget its data if it changed since the last send. Returns whether it sent. */
export async function updateCalendarWidget(db: Database, events: CalendarEvent[], now = new Date()): Promise<boolean> {
  if (!FocusFlowWidget?.setCalendar) return false;
  const json = JSON.stringify(calendarWidgetData(sharedIndex(db, now.getTime()), events));
  if (json === lastSentCalendar) return false;
  lastSentCalendar = json;
  try {
    await FocusFlowWidget.setCalendar(json);
    return true;
  } catch (e) {
    lastSentCalendar = null;
    console.warn('FocusFlow: calendar widget update failed', e);
    return false;
  }
}

/**
 * Completes the actions ticked in the widget since the last time (the widget can't run the
 * app's code, so it queues them). One undo step, with a message. Returns how many were completed.
 */
export async function applyWidgetCompletions(): Promise<number> {
  if (!FocusFlowWidget?.takeCompleted) return 0;
  let ids: string[] = [];
  try {
    ids = await FocusFlowWidget.takeCompleted();
  } catch (e) {
    console.warn('FocusFlow: could not read completions from the widget', e);
    return 0;
  }
  const s = useStore.getState();
  const open = ids.filter((id) => s.db.tasks[id] && !s.db.tasks[id].completedAt && !s.db.tasks[id].droppedAt);
  if (!open.length) return 0;
  s.commit((db) => ops.completeIds(db, open));
  const first = s.db.tasks[open[0]]?.title || 'Untitled';
  s.notify(open.length === 1 ? `Completed “${first}” (from the widget)` : `Completed ${open.length} actions from the widget`);
  return open.length;
}

/** For tests. */
export function resetWidgetBridge() {
  lastSent = null;
  lastSentCalendar = null;
}

export function WidgetBridge() {
  useEffect(() => {
    if (!FocusFlowWidget) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Calendar events, re-read at startup, on returning to the app and when the calendar settings change.
    let events: CalendarEvent[] = [];
    let live = true;
    const run = () => {
      const { db } = useStore.getState();
      updateWidget(db).catch(() => {});
      updateCalendarWidget(db, events).catch(() => {});
    };
    const loadEvents = async () => {
      const loaded = await widgetCalendarEvents(useStore.getState().calendar);
      if (live) events = loaded;
    };
    // Actions ticked in the widget first, so the data sent back already has them completed.
    const refresh = () => {
      Promise.all([applyWidgetCompletions().catch(() => 0), loadEvents()]).then(run);
    };
    refresh();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.calendar !== prev.calendar) {
        void loadEvents().then(run);
        return;
      }
      if (s.db === prev.db) return;
      clearTimeout(timer);
      timer = setTimeout(run, WIDGET_DEBOUNCE_MS);
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      live = false;
      clearTimeout(timer);
      unsub();
      app.remove();
    };
  }, []);
  return null;
}
