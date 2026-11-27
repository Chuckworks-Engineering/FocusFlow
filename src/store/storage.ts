/**
 * Native (Android/iOS) storage adapter: AsyncStorage.
 * The web build resolves `storage.web.ts` instead (IndexedDB).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { DB_KEY } from './storageKeys';

export async function loadRaw(key: string = DB_KEY): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function saveRaw(json: string, key: string = DB_KEY): Promise<void> {
  await AsyncStorage.setItem(key, json);
}
