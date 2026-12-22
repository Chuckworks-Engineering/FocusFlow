/** Web: arrival reminders need background location, which browsers don't offer. No-ops. */
import type { Index } from '../domain/status';

export const arrivalsSupported = false;
export const ARRIVAL_TASK = 'focusflow-arrival';

export async function backgroundLocationAllowed(): Promise<boolean> {
  return false;
}
export async function askBackgroundLocation(): Promise<boolean> {
  return false;
}
export function openAppSettings(): void {}
export async function onArrival(_regionId: string, _now = new Date()): Promise<boolean> {
  return false;
}
export async function syncArrivals(_index: Index): Promise<void> {}
