/**
 * Keeps the Android home screen widget (modules/focusflow-widget) up to date:
 * sends it Today's and the Inbox's data after changes (debounced), when the app comes to the
 * foreground (a new day may have started) and at startup. Does nothing where
 * the native module isn't in the build (web, Expo Go).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { FocusFlowWidget } from '../../modules/focusflow-widget';
import { buildIndex } from '../domain/status';
import type { Database } from '../domain/types';
import { widgetData } from '../domain/widget';
import { useStore } from '../store/useStore';

export const WIDGET_DEBOUNCE_MS = 1000;

let lastSent: string | null = null;

/** Sends the widget its data if it changed since the last send. Returns whether it sent. */
export async function updateWidget(db: Database, now = new Date()): Promise<boolean> {
  if (!FocusFlowWidget) return false;
  // Ignores Focus: the widget shows everything for today.
  const json = JSON.stringify(widgetData(buildIndex(db, now)));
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

/** For tests. */
export function resetWidgetBridge() {
  lastSent = null;
}

export function WidgetBridge() {
  useEffect(() => {
    if (!FocusFlowWidget) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      updateWidget(useStore.getState().db).catch(() => {});
    };
    run();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.db === prev.db) return;
      clearTimeout(timer);
      timer = setTimeout(run, WIDGET_DEBOUNCE_MS);
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => {
      clearTimeout(timer);
      unsub();
      app.remove();
    };
  }, []);
  return null;
}
