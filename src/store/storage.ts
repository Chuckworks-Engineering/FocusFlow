/**
 * Native (Android/iOS) storage adapter: AsyncStorage.
 * The web build resolves `storage.web.ts` instead (IndexedDB).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'focusflow.db.v1';

export async function loadRaw(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}

export async function saveRaw(json: string): Promise<void> {
  await AsyncStorage.setItem(KEY, json);
}
