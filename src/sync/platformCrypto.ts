/**
 * Android/iOS: sets up sync encryption. AES-GCM and HKDF run in audited pure
 * JS (@noble); random bytes come from the OS (expo-crypto); PBKDF2 runs
 * natively (modules/focusflow-kdf) because 600,000 iterations would take tens
 * of seconds in plain JavaScript. The web build uses platformCrypto.web.ts.
 */
import { getRandomBytes } from 'expo-crypto';
import { FocusFlowKdf } from '../../modules/focusflow-kdf';
import { fromBase64, toBase64 } from '../domain/sync/bytes';
import { setCryptoProvider } from '../domain/sync/crypto';
import { jsPbkdf2Sha256, jsProvider } from '../domain/sync/cryptoProviders';

// PBKDF2-HMAC-SHA256("password", "salt", 2 iterations, 32 bytes): a published test vector.
const CHECK = 'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43';
const hex = (u: Uint8Array) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

let nativeOk: Promise<boolean> | null = null;

/** Uses the native PBKDF2 only if it's in this build and gives the right answer for a known vector. */
function nativeWorks(): Promise<boolean> {
  if (!FocusFlowKdf) return Promise.resolve(false);
  nativeOk ??= FocusFlowKdf.pbkdf2Sha256(toBase64(ascii('password')), toBase64(ascii('salt')), 2, 32)
    .then((b64) => hex(fromBase64(b64)) === CHECK)
    .catch(() => false);
  return nativeOk;
}

async function pbkdf2(password: Uint8Array, salt: Uint8Array, iterations: number, length: number) {
  if (password.length > 0 && (await nativeWorks())) {
    return fromBase64(await FocusFlowKdf!.pbkdf2Sha256(toBase64(password), toBase64(salt), iterations, length));
  }
  return jsPbkdf2Sha256(password, salt, iterations, length);
}

/** Which PBKDF2 this device uses (shown on the Sync screen). */
export async function kdfImplementation(): Promise<'native' | 'javascript'> {
  return (await nativeWorks()) ? 'native' : 'javascript';
}

export function installPlatformCrypto() {
  setCryptoProvider(jsProvider({ name: 'react-native', randomBytes: (n) => getRandomBytes(n), pbkdf2 }));
}
