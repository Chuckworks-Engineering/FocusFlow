/**
 * Android/iOS: sync secrets (password or token, data key) live in the OS's
 * secure storage (expo-secure-store: Android Keystore-backed), not in the
 * app's plain storage. The web build keeps them with the other sync settings
 * (secretStore.web.ts), since browsers have no equivalent store.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'focusflow.sync.secrets.v1';

export const SECRETS_SEPARATE = true;

export async function loadSecrets(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY);
}

export async function saveSecrets(json: string | null): Promise<void> {
  if (json === null) await SecureStore.deleteItemAsync(KEY);
  else await SecureStore.setItemAsync(KEY, json);
}
