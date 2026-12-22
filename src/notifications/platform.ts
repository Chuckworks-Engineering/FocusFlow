/**
 * Native (Android/iOS) reminder scheduling via expo-notifications.
 * The web build resolves `platform.web.ts` instead.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { diffReminders, type PlannedReminder } from '../domain/reminders';

export const remindersSupported = true;

export const CHANNEL_ID = 'reminders';
export const CATEGORY_ID = 'ff-task';
export const ACTION_COMPLETE = 'complete';
export const ACTION_SNOOZE = 'snooze';
export const SNOOZE_PREFIX = 'snooze:';

export type PermissionState = 'granted' | 'denied' | 'undetermined';

let configured: Promise<void> | null = null;

/** One-time setup: foreground display, Android channel, action buttons. */
export function configureNotifications(): Promise<void> {
  if (configured) return configured;
  configured = (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      // Android 13+ only shows the permission prompt once a channel exists.
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Reminders',
        description: 'Due dates and actions becoming available',
        // eslint-disable-next-line import/namespace -- false positive: AndroidImportance is a runtime enum re-exported by expo-notifications' index (verified in build/NotificationChannelManager.types.js).
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#1F6F80',
        vibrationPattern: [0, 200, 120, 200],
      });
    }
    await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
      // Both open the app so the change is applied by the running JS, even if
      // the app had been closed.
      { identifier: ACTION_COMPLETE, buttonTitle: 'Complete', options: { opensAppToForeground: true } },
      { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze 1 hour', options: { opensAppToForeground: true } },
    ]);
  })().catch((e) => {
    configured = null;
    throw e;
  });
  return configured;
}

export async function getPermissionState(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPermission(): Promise<PermissionState> {
  await configureNotifications();
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/** Android 12+: whether reminders can fire at the exact minute (otherwise Android may delay them). */
export async function getPreciseTiming(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (await Notifications.getExactAlarmPermissionsAsync()).granted;
}

/** Opens Android's "Alarms & reminders" setting; resolves when the user returns. */
export async function requestPreciseTiming(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
}

function contentFor(r: { title: string; body: string; itemId: string; kind: string }): Notifications.NotificationContentInput {
  return {
    title: r.title,
    body: r.body,
    data: { itemId: r.itemId, kind: r.kind },
    categoryIdentifier: r.kind === 'project' ? undefined : CATEGORY_ID,
    color: '#1F6F80',
  };
}

/**
 * Brings the OS schedule in line with `plan`, touching only what changed.
 * Snoozes are kept unless their action is no longer in `liveItemIds`.
 */
export async function applyReminderPlan(plan: PlannedReminder[], liveItemIds: Set<string>): Promise<{ scheduled: number; cancelled: number }> {
  await configureNotifications();
  if ((await getPermissionState()) !== 'granted') return { scheduled: 0, cancelled: 0 };
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  const ids = existing.map((n) => n.identifier);
  const { toCancel, toSchedule } = diffReminders(plan, ids);
  const staleSnoozes = ids.filter((id) => id.startsWith(SNOOZE_PREFIX) && !liveItemIds.has(id.slice(SNOOZE_PREFIX.length)));
  for (const id of [...toCancel, ...staleSnoozes]) await Notifications.cancelScheduledNotificationAsync(id);
  for (const r of toSchedule) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.key,
      content: contentFor(r),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: CHANNEL_ID },
    });
  }
  return { scheduled: toSchedule.length, cancelled: toCancel.length + staleSnoozes.length };
}

export async function cancelAllReminders(): Promise<void> {
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of existing) {
    if (n.identifier.startsWith('ff:') || n.identifier.startsWith(SNOOZE_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
}

export async function snoozeReminder(taskId: string, title: string, body: string, minutes = 60): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: `${SNOOZE_PREFIX}${taskId}`,
    content: contentFor({ title, body: `Snoozed · ${body}`, itemId: taskId, kind: 'due' }),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + minutes * 60000), channelId: CHANNEL_ID },
  });
}

export interface ReminderResponse {
  key: string;
  action: 'open' | 'complete' | 'snooze';
  itemId: string;
  kind: string;
  title: string;
  body: string;
}

function toResponse(r: Notifications.NotificationResponse): ReminderResponse | null {
  const req = r.notification.request;
  const data = (req.content.data ?? {}) as { itemId?: unknown; kind?: unknown };
  if (typeof data.itemId !== 'string') return null;
  const action =
    r.actionIdentifier === ACTION_COMPLETE ? 'complete' : r.actionIdentifier === ACTION_SNOOZE ? 'snooze' : 'open';
  return {
    key: `${req.identifier}|${r.actionIdentifier}|${r.notification.date}`,
    action,
    itemId: data.itemId,
    kind: typeof data.kind === 'string' ? data.kind : 'due',
    title: req.content.title ?? '',
    body: req.content.body ?? '',
  };
}

/** Subscribes to taps/actions, including the one that launched the app. */
export function subscribeToResponses(handler: (r: ReminderResponse) => void): () => void {
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    const r = toResponse(last);
    Notifications.clearLastNotificationResponse();
    if (r) handler(r);
  }
  const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
    const r = toResponse(resp);
    Notifications.clearLastNotificationResponse();
    if (r) handler(r);
  });
  return () => sub.remove();
}

export async function dismissPresented(itemId: string): Promise<void> {
  const shown = await Notifications.getPresentedNotificationsAsync();
  for (const n of shown) {
    const data = (n.request.content.data ?? {}) as { itemId?: unknown };
    if (data.itemId === itemId) await Notifications.dismissNotificationAsync(n.request.identifier);
  }
}

/** Shows an arrival reminder now (issue #86): tapping it opens Nearby. */
export async function presentArrival(notice: { title: string; body: string }, regionId: string): Promise<void> {
  await configureNotifications();
  if ((await getPermissionState()) !== 'granted') return;
  await Notifications.scheduleNotificationAsync({
    identifier: `arrival:${regionId}`,
    content: { title: notice.title, body: notice.body, data: { itemId: regionId, kind: 'arrival' }, color: '#1F6F80' },
    trigger: { channelId: CHANNEL_ID },
  });
}
