/// <reference types="jest" />
/**
 * Reminder scheduling and notification handling on Android, with
 * expo-notifications replaced by an in-memory fake OS scheduler.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { emptyDatabase } from '../domain/types';
import { handleReminderResponse, syncReminders } from '../notifications/ReminderBridge';
import { useStore } from '../store/useStore';

type Req = { identifier: string; content: { title: string; body: string; data: Record<string, unknown> }; trigger: { type: string; date: Date; channelId: string } };

// expo-notifications is replaced by test/mockNotifications.js (see jest.setup.js).
const Notifications = jest.requireMock('expo-notifications') as Record<string, jest.Mock> & {
  __state: { scheduled: Map<string, Req>; granted: boolean; canAskAgain: boolean; exactAlarms: boolean };
};
const fakeOS = Notifications.__state;

const inHours = (h: number) => new Date(Date.now() + h * 3600000).toISOString();

function seed() {
  let db = emptyDatabase();
  db = { ...db, settings: { ...db.settings, remindersEnabled: true } };
  let pid: string, a: string, b: string;
  [db, pid] = ops.createProject(db, { title: 'Trip' });
  [db, a] = ops.createTask(db, { title: 'Book flight', projectId: pid, dueDate: inHours(2) });
  [db, b] = ops.createTask(db, { title: 'Pack', projectId: pid, dueDate: inHours(30) });
  useStore.setState({ db, hydrated: true, past: [], future: [], toast: null, selectedTaskId: null });
  return { pid, a, b };
}

beforeEach(() => {
  fakeOS.scheduled.clear();
  fakeOS.granted = true;
  fakeOS.canAskAgain = true;
  fakeOS.exactAlarms = false;
  jest.clearAllMocks();
});

test('schedules one DATE reminder per due action on the reminders channel', async () => {
  const { a } = seed();
  await syncReminders(useStore.getState().db);
  const reqs = [...fakeOS.scheduled.values()];
  expect(reqs).toHaveLength(2);
  const first = reqs.find((r) => r.content.data.itemId === a)!;
  expect(first.content.title).toBe('Book flight');
  expect(first.trigger.type).toBe('date');
  expect(first.trigger.channelId).toBe('reminders');
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('reminders', expect.objectContaining({ importance: 6 }));
});

test('re-syncing only touches what changed', async () => {
  const { a } = seed();
  await syncReminders(useStore.getState().db);
  Notifications.scheduleNotificationAsync.mockClear();
  await syncReminders(useStore.getState().db);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();

  useStore.getState().commit((db) => ops.updateTask(db, a, { title: 'Book flights' }));
  await syncReminders(useStore.getState().db);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect([...fakeOS.scheduled.values()].map((r) => r.content.title).sort()).toEqual(['Book flights', 'Pack']);
});

test('completing an action removes its reminder; disabling removes all, including snoozes', async () => {
  const { a } = seed();
  await syncReminders(useStore.getState().db);
  useStore.getState().commit((db) => ops.completeTask(db, a));
  await syncReminders(useStore.getState().db);
  expect([...fakeOS.scheduled.values()].map((r) => r.content.title)).toEqual(['Pack']);

  fakeOS.scheduled.set('snooze:x', { identifier: 'snooze:x' } as Req);
  useStore.getState().commit((db) => ({ ...db, settings: { ...db.settings, remindersEnabled: false } }));
  await syncReminders(useStore.getState().db);
  expect(fakeOS.scheduled.size).toBe(0);
});

test('nothing is scheduled without permission', async () => {
  seed();
  fakeOS.granted = false;
  await syncReminders(useStore.getState().db);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

test('"Complete" action completes the action and offers Undo', () => {
  const { a } = seed();
  handleReminderResponse({ key: 'k', action: 'complete', itemId: a, kind: 'due', title: 'Book flight', body: '' });
  expect(useStore.getState().db.tasks[a].completedAt).not.toBeNull();
  expect(useStore.getState().toast?.message).toContain('Completed');
});

test('"Snooze" schedules a reminder an hour later', async () => {
  const { a } = seed();
  const before = Date.now();
  handleReminderResponse({ key: 'k', action: 'snooze', itemId: a, kind: 'due', title: 'Book flight', body: 'Due now · Trip' });
  await act(async () => {});
  const snooze = fakeOS.scheduled.get(`snooze:${a}`)!;
  expect(snooze).toBeDefined();
  const fireAt = new Date(snooze.trigger.date).getTime();
  expect(fireAt - before).toBeGreaterThanOrEqual(59 * 60000);
  expect(fireAt - before).toBeLessThanOrEqual(61 * 60000);
});

test('tapping a reminder opens the action', async () => {
  const { a } = seed();
  const r = await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    handleReminderResponse({ key: 'k', action: 'open', itemId: a, kind: 'due', title: 'Book flight', body: '' });
  });
  expect(r.getPathname()).toBe(`/task/${a}`);
  expect(await screen.findByDisplayValue('Book flight')).toBeOnTheScreen();
});

test('Settings: enabling reminders requests permission and turns them on', async () => {
  seed();
  useStore.getState().commit((db) => ({ ...db, settings: { ...db.settings, remindersEnabled: false } }));
  await renderRouter('./src/app', { initialUrl: '/settings' });
  const toggle = await screen.findByLabelText('Enable reminders');
  await fireEvent(toggle, 'valueChange', true);
  await act(async () => {});
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
  expect(useStore.getState().db.settings.remindersEnabled).toBe(true);
  expect(await screen.findByText('At the due time')).toBeOnTheScreen();
  // Exact alarms not yet allowed -> offer precise timing.
  expect(await screen.findByText('Allow precise timing')).toBeOnTheScreen();
});

test('Settings: denied permission explains how to fix it', async () => {
  seed();
  fakeOS.granted = false;
  fakeOS.canAskAgain = false;
  useStore.getState().commit((db) => ({ ...db, settings: { ...db.settings, remindersEnabled: false } }));
  await renderRouter('./src/app', { initialUrl: '/settings' });
  await fireEvent(await screen.findByLabelText('Enable reminders'), 'valueChange', true);
  await act(async () => {});
  expect(useStore.getState().db.settings.remindersEnabled).toBe(false);
  expect(await screen.findByText('Open system settings')).toBeOnTheScreen();
});
