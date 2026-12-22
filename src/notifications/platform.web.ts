/**
 * Web: scheduled reminders aren't supported (expo-notifications can't
 * schedule on web, and a closed tab couldn't deliver them). Everything is a
 * no-op so shared code can call it unconditionally.
 */
import type { PlannedReminder } from '../domain/reminders';

export const remindersSupported = false;
export type PermissionState = 'granted' | 'denied' | 'undetermined';
export interface ReminderResponse {
  key: string;
  action: 'open' | 'complete' | 'snooze';
  itemId: string;
  kind: string;
  title: string;
  body: string;
}

export async function configureNotifications(): Promise<void> {}
export async function getPermissionState(): Promise<PermissionState> {
  return 'denied';
}
export async function requestPermission(): Promise<PermissionState> {
  return 'denied';
}
export async function getPreciseTiming(): Promise<boolean> {
  return false;
}
export async function requestPreciseTiming(): Promise<boolean> {
  return false;
}
export async function applyReminderPlan(_plan: PlannedReminder[], _live: Set<string>): Promise<{ scheduled: number; cancelled: number }> {
  return { scheduled: 0, cancelled: 0 };
}
export async function cancelAllReminders(): Promise<void> {}
export async function snoozeReminder(_taskId: string, _title: string, _body: string, _minutes = 60): Promise<void> {}
export function subscribeToResponses(_handler: (r: ReminderResponse) => void): () => void {
  return () => {};
}
export async function dismissPresented(_itemId: string): Promise<void> {}
export async function presentArrival(_notice: { title: string; body: string }, _regionId: string): Promise<void> {}
