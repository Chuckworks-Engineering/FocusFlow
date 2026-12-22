/**
 * Arrival reminders (issue #86, phase 3): which places the device watches (geofences) and
 * what the notification says when it arrives at one. React-free; the Android side is
 * `src/location/arrivals.ts`.
 *
 * A place reminds when its `remind` switch is on, it has coordinates, and at least one
 * available action can be done there (its own place, or one of its tags' places).
 */
import { actionPlaces, hasCoords, placeKey } from './places';
import { hashString } from './reminders';
import type { Index } from './status';
import type { Place, Task } from './types';

/** Radius of a watched place, in metres. Android recommends at least 100–150 m for reliable geofences. */
export const ARRIVAL_RADIUS_M = 150;
/** Android allows up to 100 active geofences per app. */
export const MAX_ARRIVAL_REGIONS = 100;
/** A place doesn't remind again within this time (geofences can fire again near their edge). */
export const ARRIVAL_COOLDOWN_MS = 60 * 60 * 1000;

/** The shape expo-location's `startGeofencingAsync` takes (`LocationRegion`). */
export interface ArrivalRegion {
  identifier: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
}

interface ArrivalGroup {
  place: Place & { lat: number; lng: number };
  tasks: Task[];
}

/**
 * Region id of a place: `tag:<id>` for a tag's place, `own:<hash>` for actions' own places
 * (actions whose own places are the same share one). Geofence ids must stay short.
 */
function regionId(tagId: string | null, place: Place): string {
  return tagId ? `tag:${tagId}` : `own:${hashString(placeKey(place))}`;
}

/** Places with reminders on, each with the available actions that can be done there. */
function arrivalGroups(index: Index): Map<string, ArrivalGroup> {
  const groups = new Map<string, ArrivalGroup>();
  for (const task of Object.values(index.db.tasks)) {
    if (!index.status(task.id).available) continue;
    for (const { place, tagId } of actionPlaces(index.db, task)) {
      if (!place.remind || !hasCoords(place)) continue;
      const id = regionId(tagId, place);
      const g = groups.get(id) ?? { place, tasks: [] };
      g.tasks.push(task);
      groups.set(id, g);
    }
  }
  return groups;
}

/**
 * The places to watch: those with the most available actions first, at most
 * `MAX_ARRIVAL_REGIONS`, in a stable order (so an unchanged set can be detected).
 */
export function arrivalRegions(index: Index): ArrivalRegion[] {
  return [...arrivalGroups(index).entries()]
    .sort(([a, ga], [b, gb]) => gb.tasks.length - ga.tasks.length || a.localeCompare(b))
    .slice(0, MAX_ARRIVAL_REGIONS)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([identifier, g]) => ({
      identifier,
      latitude: g.place.lat,
      longitude: g.place.lng,
      radius: ARRIVAL_RADIUS_M,
      notifyOnEnter: true,
      notifyOnExit: false,
    }));
}

/** A string that changes when the watched places change (compared before re-registering). */
export function regionsSignature(regions: ArrivalRegion[]): string {
  return regions.map((r) => `${r.identifier}@${r.latitude.toFixed(5)},${r.longitude.toFixed(5)}`).join(';');
}

export interface ArrivalNotice {
  title: string;
  body: string;
}

/**
 * What to say on arriving at `identifier`, from the data as it is now: null when the place no
 * longer reminds or nothing there is available any more.
 */
export function arrivalNotice(index: Index, identifier: string): ArrivalNotice | null {
  const g = arrivalGroups(index).get(identifier);
  if (!g || g.tasks.length === 0) return null;
  const titles = g.tasks.map((t) => t.title.trim() || 'Untitled').sort((a, b) => a.localeCompare(b));
  const shown = titles.slice(0, 3).join(', ');
  const more = titles.length > 3 ? ` and ${titles.length - 3} more` : '';
  return {
    title: `At ${g.place.name}`,
    body: titles.length === 1 ? titles[0] : `${titles.length} actions: ${shown}${more}`,
  };
}

/** Whether a place that last reminded at `lastMs` may remind again now. */
export function mayRemindAgain(lastMs: number | undefined, nowMs: number): boolean {
  return lastMs === undefined || !Number.isFinite(lastMs) || nowMs - lastMs >= ARRIVAL_COOLDOWN_MS || nowMs < lastMs;
}
