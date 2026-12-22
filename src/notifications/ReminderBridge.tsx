import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Dimensions } from 'react-native';
import * as ops from '../domain/ops';
import { planReminders } from '../domain/reminders';
import { arrivalsSupported, syncArrivals } from '../location/arrivals';
import type { Database } from '../domain/types';
import { sharedIndex, useStore } from '../store/useStore';
import { WIDE_BREAKPOINT } from '../ui/theme';
import { applyReminderPlan, dismissPresented, remindersSupported, type ReminderResponse, snoozeReminder, subscribeToResponses } from './platform';

const SYNC_DEBOUNCE_MS = 800;

let idleWhileDisabled = false;

/** Recomputes the reminder plan and applies it to the OS schedule. */
export async function syncReminders(db: Database, now = new Date()) {
  if (!remindersSupported) return { scheduled: 0, cancelled: 0 };
  // While reminders are off, clean up once and then skip OS calls on every edit.
  if (!db.settings.remindersEnabled && idleWhileDisabled) return { scheduled: 0, cancelled: 0 };
  idleWhileDisabled = !db.settings.remindersEnabled;
  const index = sharedIndex(db, now.getTime());
  const plan = planReminders(index, db.settings, now);
  const live = new Set<string>();
  if (db.settings.remindersEnabled) {
    for (const t of Object.values(db.tasks)) if (index.status(t.id).remaining) live.add(t.id);
  }
  return applyReminderPlan(plan, live);
}

export function handleReminderResponse(r: ReminderResponse) {
  if (r.kind === 'arrival') {
    router.push('/nearby');
    return;
  }
  const s = useStore.getState();
  const isProject = r.kind === 'project';
  const exists = isProject ? !!s.db.projects[r.itemId] : !!s.db.tasks[r.itemId];
  if (!exists) return;
  const wide = Dimensions.get('window').width >= WIDE_BREAKPOINT;

  if (r.action === 'complete' && !isProject) {
    const task = s.db.tasks[r.itemId];
    if (!task.completedAt) {
      s.commit((db) => ops.completeTask(db, r.itemId));
      s.notify(`Completed “${task.title || 'Untitled'}”`);
    }
    dismissPresented(r.itemId).catch(() => {});
    return;
  }
  if (r.action === 'snooze' && !isProject) {
    snoozeReminder(r.itemId, r.title, r.body).catch((e) => console.warn('FocusFlow: snooze failed', e));
    s.notify(`Snoozed “${r.title}” for 1 hour`);
    dismissPresented(r.itemId).catch(() => {});
    return;
  }
  if (isProject) {
    s.selectProject(r.itemId);
    router.push({ pathname: '/project/[id]', params: { id: r.itemId } });
  } else {
    s.select(r.itemId);
    if (!wide) router.push({ pathname: '/task/[id]', params: { id: r.itemId } });
  }
}

/**
 * Mounted once the database is loaded. Keeps the OS reminder schedule in
 * sync with the data and routes notification taps/actions into the app.
 */
export function ReminderBridge() {
  useEffect(() => {
    if (!remindersSupported) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const { db } = useStore.getState();
        syncReminders(db).catch((e) => console.warn('FocusFlow: reminder sync failed', e));
        if (arrivalsSupported) syncArrivals(sharedIndex(db, Date.now())).catch((e) => console.warn('FocusFlow: arrival reminders failed', e));
      }, SYNC_DEBOUNCE_MS);
    };
    run();
    const unsubStore = useStore.subscribe((state, prev) => {
      if (state.db !== prev.db) run();
    });
    // Re-plan when returning to the app (time has passed; permissions may have changed).
    const appSub = AppState.addEventListener('change', (st) => st === 'active' && run());
    const unsubResponses = subscribeToResponses(handleReminderResponse);
    return () => {
      if (timer) clearTimeout(timer);
      unsubStore();
      appSub.remove();
      unsubResponses();
    };
  }, []);
  return null;
}
