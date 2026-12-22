/**
 * The device's location for places (issue #86): foreground permission only ("while using the
 * app"). expo-location works on Android and in the browser; address lookups (geocoding) are
 * Android/iOS only, so they return null on the web. In Jest, mock this module.
 */
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface Coords {
  lat: number;
  lng: number;
}

/** Whether location may be read now, without asking. */
export async function locationAllowed(): Promise<boolean> {
  try {
    return (await Location.getForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Asks for permission when needed; false when the user says no. */
export async function askLocation(): Promise<boolean> {
  try {
    if ((await Location.getForegroundPermissionsAsync()).granted) return true;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Where the device is now (asks for permission first); null when not allowed or unavailable. */
export async function currentCoords(): Promise<Coords | null> {
  if (!(await askLocation())) return null;
  try {
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: p.coords.latitude, lng: p.coords.longitude };
  } catch {
    return null;
  }
}

/** The street address at `c` (Android/iOS); null on the web or when unknown. */
export async function addressAt(c: Coords): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: c.lat, longitude: c.lng });
    if (!a) return null;
    if (a.formattedAddress) return a.formattedAddress;
    const street = [a.streetNumber, a.street].filter(Boolean).join(' ');
    return [street || a.name, a.city, a.postalCode].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}

/** Coordinates for a typed address (Android/iOS); null on the web or when not found. */
export async function coordsOf(address: string): Promise<Coords | null> {
  if (Platform.OS === 'web' || !address.trim()) return null;
  try {
    if (!(await askLocation())) return null;
    const [r] = await Location.geocodeAsync(address);
    return r ? { lat: r.latitude, lng: r.longitude } : null;
  } catch {
    return null;
  }
}
