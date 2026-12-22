/**
 * Arrival reminders on Android (issue #86, phase 3): watches the places whose reminder switch is
 * on (expo-location geofencing) and shows a notification on arriving at one. What to watch and
 * what to say is decided in `src/domain/arrival.ts`.
 *
 * The geofencing task runs without the app's screens (Android can start it in the background),
 * so it reads the saved data itself. It must be defined when this module loads: the root layout
 * imports it through `ReminderBridge`. The web build resolves `arrivals.web.ts` (no-op).
 * In Jest, mock this module.
 *
 * Expo's docs: on Android, a terminated app isn't restarted for geofencing events.
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Linking } from 'react-native';
import { arrivalNotice, arrivalRegions, ARRIVAL_COOLDOWN_MS, mayRemindAgain, regionsSignature } from '../domain/arrival';
import { buildIndex, type Index } from '../domain/status';
import { presentArrival } from '../notifications/platform';
import { loadRaw, saveRaw } from '../store/storage';
import { ARRIVALS_KEY, DB_KEY } from '../store/storageKeys';
import { migrate } from '../store/useStore';

export const arrivalsSupported = true;
export const ARRIVAL_TASK = 'focusflow-arrival';

interface ArrivalState {
  /** The places being watched, as `regionsSignature` gave them; '' when none. */
  signature: string;
  /** Region id → when it last reminded (ms). */
  last: Record<string, number>;
}

async function loadState(): Promise<ArrivalState> {
  try {
    const raw = await loadRaw(ARRIVALS_KEY);
    const s = raw ? (JSON.parse(raw) as Partial<ArrivalState>) : {};
    return { signature: typeof s.signature === 'string' ? s.signature : '', last: s.last && typeof s.last === 'object' ? s.last : {} };
  } catch {
    return { signature: '', last: {} };
  }
}

async function saveState(s: ArrivalState): Promise<void> {
  await saveRaw(JSON.stringify(s), ARRIVALS_KEY);
}

/** Whether FocusFlow may use location in the background ("Allow all the time"). */
export async function backgroundLocationAllowed(): Promise<boolean> {
  try {
    return (await Location.getBackgroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Asks for location "while using the app", then "all the time" (Android 11+ opens the app's
 * location settings for that; explain first). False when either is refused.
 */
export async function askBackgroundLocation(): Promise<boolean> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted && !(await Location.requestForegroundPermissionsAsync()).granted) return false;
    if ((await Location.getBackgroundPermissionsAsync()).granted) return true;
    return (await Location.requestBackgroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Opens FocusFlow's page in Android's settings (where location can be set to "Allow all the time"). */
export function openAppSettings(): void {
  void Linking.openSettings();
}

/** Arrived at `regionId`: remind about what can be done there, unless it reminded within the hour. */
export async function onArrival(regionId: string, now = new Date()): Promise<boolean> {
  const raw = await loadRaw(DB_KEY);
  if (!raw) return false;
  const notice = arrivalNotice(buildIndex(migrate(JSON.parse(raw)), now), regionId);
  if (!notice) return false;
  const state = await loadState();
  const t = now.getTime();
  if (!mayRemindAgain(state.last[regionId], t)) return false;
  const last: Record<string, number> = { [regionId]: t };
  for (const [id, at] of Object.entries(state.last)) if (id !== regionId && t - at < ARRIVAL_COOLDOWN_MS) last[id] = at;
  await saveState({ ...state, last });
  await presentArrival(notice, regionId);
  return true;
}

if (!TaskManager.isTaskDefined(ARRIVAL_TASK)) {
  TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(ARRIVAL_TASK, async ({ data, error }) => {
    if (error || !data || data.eventType !== Location.GeofencingEventType.Enter || !data.region?.identifier) return;
    try {
      await onArrival(data.region.identifier);
    } catch (e) {
      console.warn('FocusFlow: arrival reminder failed', e);
    }
  });
}

let running: Promise<unknown> = Promise.resolve();

/**
 * Brings the watched places in line with the data. Registers again only when they changed
 * (registering fires "arrived" for a place the device is already at). Stops watching when
 * nothing reminds or background location isn't allowed.
 */
export function syncArrivals(index: Index): Promise<void> {
  const next = running.then(async () => {
    const regions = arrivalRegions(index);
    const signature = regionsSignature(regions);
    const state = await loadState();
    const started = await Location.hasStartedGeofencingAsync(ARRIVAL_TASK).catch(() => false);
    if (regions.length === 0 || !(await backgroundLocationAllowed())) {
      if (started) await Location.stopGeofencingAsync(ARRIVAL_TASK);
      if (state.signature) await saveState({ ...state, signature: '' });
      return;
    }
    if (started && state.signature === signature) return;
    await Location.startGeofencingAsync(ARRIVAL_TASK, regions);
    await saveState({ ...state, signature });
  });
  running = next.catch(() => {});
  return next;
}
