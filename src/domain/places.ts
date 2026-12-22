/**
 * Places on actions and tags (issue #86): which places an action has, distances, and the
 * Google Maps link that opens one. React-free; the Nearby list is `nearbySections` in
 * perspectives.ts.
 */
import type { Database, ID, Place, Task } from './types';

/** A place with its source: the action's own, or one of its tags'. */
export interface ActionPlace {
  place: Place;
  /** `task:<id>` or `tag:<id>`. */
  source: string;
  /** The tag's id when the place comes from a tag. */
  tagId: ID | null;
}

/** A tidy place, or null when it names nothing (no name, no address, no coordinates). */
export function normalizePlace(p: Partial<Place> | null | undefined): Place | null {
  if (!p) return null;
  const name = (p.name ?? '').trim();
  const address = (p.address ?? '').trim();
  const coords = validCoords(p.lat, p.lng);
  if (!name && !address && !coords) return null;
  return {
    name: name || address || (coords ? formatCoords(coords.lat, coords.lng) : ''),
    address,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    ...(p.remind === true ? { remind: true } : {}),
  };
}

/** One key for places that are the same: same name, address and coordinates (to about 10 m). */
export function placeKey(p: Place): string {
  const coords = hasCoords(p) ? `${p.lat.toFixed(4)},${p.lng.toFixed(4)}` : '';
  return `place:${p.name.toLowerCase()}|${p.address.toLowerCase()}|${coords}`;
}

function validCoords(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function hasCoords(p: Place): p is Place & { lat: number; lng: number } {
  return validCoords(p.lat, p.lng) !== null;
}

/** "51.50140, -0.14190" (5 decimals: about a metre). */
export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** Coordinates typed as "lat, lng" (decimal degrees), e.g. pasted from a map. Null otherwise. */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  return m ? validCoords(Number(m[1]), Number(m[2])) : null;
}

/**
 * The places an action can be done at: its own place, otherwise the places of its active tags
 * (in tag order). Empty when it has none.
 */
export function actionPlaces(db: Database, task: Task): ActionPlace[] {
  const own = normalizePlace(task.place);
  if (own) return [{ place: own, source: `task:${task.id}`, tagId: null }];
  const out: ActionPlace[] = [];
  for (const id of task.tagIds) {
    const tag = db.tags[id];
    if (!tag || tag.status === 'dropped') continue;
    const p = normalizePlace(tag.place);
    if (p) out.push({ place: p, source: `tag:${id}`, tagId: id });
  }
  return out;
}

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "350 m", "1.2 km", "12 km"; with `imperial`, "500 ft", "0.8 mi", "12 mi". */
export function formatDistance(meters: number, imperial = false): string {
  if (imperial) {
    const miles = meters / 1609.344;
    if (miles < 0.1) return `${Math.round(meters * 3.28084 / 10) * 10} ft`;
    return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
  }
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/**
 * A Google Maps link that shows the place, on the web and in the Maps app on Android
 * (https://developers.google.com/maps/documentation/urls/get-started, no API key).
 * Uses the coordinates when known, otherwise the name and address.
 */
export function mapsUrl(p: Place): string {
  const query = hasCoords(p) ? `${p.lat},${p.lng}` : [p.name, p.address].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** One line for a place: "Hardware store · 12 High St" (the address only when it adds something). */
export function placeLabel(p: Place): string {
  return p.address && p.address !== p.name ? `${p.name} · ${p.address}` : p.name;
}
