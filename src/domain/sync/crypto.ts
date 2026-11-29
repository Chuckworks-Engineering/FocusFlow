/**
 * End-to-end encryption for sync. The primitives come from a
 * `CryptoProvider` (WebCrypto on web; JS + native PBKDF2 on Android).
 *
 * - A random 256-bit **data key** encrypts every batch (AES-GCM, which also
 *   detects tampering). The server only ever stores ciphertext.
 * - The data key is stored on the server inside a **vault** file, wrapped
 *   twice: once with a key derived from the user's **passphrase**
 *   (PBKDF2-SHA256) and once with a key derived from a random **recovery
 *   key** (HKDF-SHA256; the recovery key itself has 160 random bits).
 *   Either unlocks the data key, so a forgotten passphrase can be replaced.
 * - Each ciphertext is bound to its purpose and file name (AES-GCM
 *   additional data), so files can't be swapped or replayed under another
 *   name without detection.
 *
 * The vault holds no secrets in the clear: salts, parameters and wrapped keys.
 */

import { bytesEqual, concatBytes, fromBase64, toBase64, utf8Decode, utf8Encode } from './bytes';
import { type CryptoProvider, webCryptoProvider } from './cryptoProviders';

export { fromBase64, toBase64 } from './bytes';

/** The 256-bit data key, as raw bytes. Kept in memory and in this device's sync settings only. */
export type DataKey = Uint8Array;

let provider: CryptoProvider | null | undefined;

/** Chooses the crypto implementation (the app sets one on React Native; WebCrypto is the default). */
export function setCryptoProvider(p: CryptoProvider | null) {
  provider = p;
}

export function cryptoProvider(): CryptoProvider {
  if (provider === undefined) provider = webCryptoProvider();
  if (!provider) throw new Error('Encryption is not available on this device.');
  return provider;
}

/** True if this JavaScript environment can do the encryption sync needs. */
export function cryptoAvailable(): boolean {
  try {
    cryptoProvider();
    return true;
  } catch {
    return false;
  }
}

export const VAULT_FORMAT = 'focusflow-vault';
/** PBKDF2 iterations for new vaults. Stored in the vault, so it can be raised later. */
export const DEFAULT_ITERATIONS = 600_000;

export interface WrappedKey {
  iv: string;
  ct: string;
}

export interface Vault {
  format: typeof VAULT_FORMAT;
  version: 1;
  createdAt: string;
  passphrase: { kdf: 'PBKDF2-SHA256'; iterations: number; salt: string; wrapped: WrappedKey };
  recovery: { kdf: 'HKDF-SHA256'; salt: string; wrapped: WrappedKey };
}

export class WrongSecretError extends Error {
  constructor(what: 'passphrase' | 'recovery key') {
    super(what === 'passphrase' ? 'That passphrase doesn’t unlock this sync folder.' : 'That recovery key doesn’t unlock this sync folder.');
    this.name = 'WrongSecretError';
  }
}

// ------------------------------------------------------------------ encoding

const randomBytes = (n: number) => cryptoProvider().randomBytes(n);
const nfc = (s: string) => (typeof s.normalize === 'function' ? s.normalize('NFC') : s);

/** Crockford base32 (no I, L, O, U), so recovery keys are easy to read and type. */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** A new recovery key: 160 random bits as 8 groups of 4 characters. */
export function newRecoveryKey(): string {
  return base32(randomBytes(20)).match(/.{4}/g)!.join('-');
}

/** Accepts the recovery key typed with any spacing/dashes/case; maps easily confused letters. */
export function normalizeRecoveryKey(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

// ------------------------------------------------------------------ keys

const KEY_LENGTH = 32;

function passphraseKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  return cryptoProvider().pbkdf2Sha256(utf8Encode(nfc(passphrase)), salt, iterations, KEY_LENGTH);
}

function recoveryKeyKey(recoveryKey: string, salt: Uint8Array): Promise<Uint8Array> {
  return cryptoProvider().hkdfSha256(utf8Encode(normalizeRecoveryKey(recoveryKey)), salt, utf8Encode('focusflow recovery v1'), KEY_LENGTH);
}

async function wrap(kek: Uint8Array, raw: Uint8Array, aad: string): Promise<WrappedKey> {
  const iv = randomBytes(12);
  const ct = await cryptoProvider().aesGcmEncrypt(kek, iv, raw, utf8Encode(aad));
  return { iv: toBase64(iv), ct: toBase64(ct) };
}

async function unwrap(kek: Uint8Array, w: WrappedKey, aad: string): Promise<Uint8Array | null> {
  try {
    const raw = await cryptoProvider().aesGcmDecrypt(kek, fromBase64(w.iv), fromBase64(w.ct), utf8Encode(aad));
    return raw.length === KEY_LENGTH ? raw : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ vault

/** Creates a new vault: a fresh data key, wrapped by the passphrase and a new recovery key. */
export async function createVault(passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<{ vault: Vault; recoveryKey: string; dataKey: DataKey }> {
  const raw = randomBytes(KEY_LENGTH);
  const recoveryKey = newRecoveryKey();
  const pSalt = randomBytes(16);
  const rSalt = randomBytes(16);
  const vault: Vault = {
    format: VAULT_FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    passphrase: { kdf: 'PBKDF2-SHA256', iterations, salt: toBase64(pSalt), wrapped: await wrap(await passphraseKey(passphrase, pSalt, iterations), raw, 'vault:passphrase') },
    recovery: { kdf: 'HKDF-SHA256', salt: toBase64(rSalt), wrapped: await wrap(await recoveryKeyKey(recoveryKey, rSalt), raw, 'vault:recovery') },
  };
  return { vault, recoveryKey, dataKey: raw };
}

export function parseVault(json: string): Vault {
  const v = JSON.parse(json) as Vault;
  if (v?.format !== VAULT_FORMAT || v.version !== 1) throw new Error('This folder doesn’t contain a FocusFlow sync vault this version understands.');
  return v;
}

export async function unlockWithPassphrase(vault: Vault, passphrase: string): Promise<DataKey> {
  const p = vault.passphrase;
  const raw = await unwrap(await passphraseKey(passphrase, fromBase64(p.salt), p.iterations), p.wrapped, 'vault:passphrase');
  if (!raw) throw new WrongSecretError('passphrase');
  return raw;
}

export async function unlockWithRecoveryKey(vault: Vault, recoveryKey: string): Promise<DataKey> {
  const r = vault.recovery;
  const raw = await unwrap(await recoveryKeyKey(recoveryKey, fromBase64(r.salt)), r.wrapped, 'vault:recovery');
  if (!raw) throw new WrongSecretError('recovery key');
  return raw;
}

/** Re-wraps the data key under a new passphrase (e.g. after unlocking with the recovery key). */
export async function changePassphrase(vault: Vault, dataKey: DataKey, newPassphrase: string, iterations = vault.passphrase.iterations): Promise<Vault> {
  const raw = dataKey;
  const salt = randomBytes(16);
  return {
    ...vault,
    passphrase: { kdf: 'PBKDF2-SHA256', iterations, salt: toBase64(salt), wrapped: await wrap(await passphraseKey(newPassphrase, salt, iterations), raw, 'vault:passphrase') },
  };
}

/** The data key as base64, for keeping on this device so it can sync without asking again. */
export async function exportDataKey(key: DataKey): Promise<string> {
  return toBase64(key);
}

export async function importDataKeyBase64(b64: string): Promise<DataKey> {
  const raw = fromBase64(b64);
  if (raw.length !== KEY_LENGTH) throw new Error('The saved sync key is damaged. Set up sync again.');
  return raw;
}

/** True if two data keys are the same. */
export function sameDataKey(a: DataKey, b: DataKey): boolean {
  return bytesEqual(a, b);
}

// ------------------------------------------------------------------ payloads

const PAYLOAD_VERSION = 1;

/** Encrypts text; `name` binds the ciphertext to its file name. Output: base64(version ‖ iv ‖ ciphertext ‖ tag). */
export async function encryptText(key: DataKey, name: string, text: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = await cryptoProvider().aesGcmEncrypt(key, iv, utf8Encode(text), utf8Encode(`file:${name}`));
  return toBase64(concatBytes(Uint8Array.of(PAYLOAD_VERSION), iv, ct));
}

/** Encrypts a file's bytes (attachments) to the same text payload format as encryptText. */
export async function encryptBytes(key: DataKey, name: string, bytes: Uint8Array): Promise<string> {
  const iv = randomBytes(12);
  const ct = await cryptoProvider().aesGcmEncrypt(key, iv, bytes, utf8Encode(`file:${name}`));
  return toBase64(concatBytes(Uint8Array.of(PAYLOAD_VERSION), iv, ct));
}

export async function decryptBytes(key: DataKey, name: string, payload: string): Promise<Uint8Array> {
  let data: Uint8Array;
  try {
    data = fromBase64(payload.trim());
  } catch {
    throw new Error(`Couldn’t decrypt ${name}: it isn’t a FocusFlow sync file.`);
  }
  if (data[0] !== PAYLOAD_VERSION) throw new Error(`Unsupported sync file version in ${name}`);
  try {
    return await cryptoProvider().aesGcmDecrypt(key, data.subarray(1, 13), data.subarray(13), utf8Encode(`file:${name}`));
  } catch {
    throw new Error(`Couldn’t decrypt ${name}: it was changed, or encrypted with a different key.`);
  }
}

export async function decryptText(key: DataKey, name: string, payload: string): Promise<string> {
  let data: Uint8Array;
  try {
    data = fromBase64(payload.trim());
  } catch {
    throw new Error(`Couldn’t decrypt ${name}: it isn’t a FocusFlow sync file.`);
  }
  if (data[0] !== PAYLOAD_VERSION) throw new Error(`Unsupported sync file version in ${name}`);
  try {
    const pt = await cryptoProvider().aesGcmDecrypt(key, data.subarray(1, 13), data.subarray(13), utf8Encode(`file:${name}`));
    return utf8Decode(pt);
  } catch {
    throw new Error(`Couldn’t decrypt ${name}: it was changed, or encrypted with a different key.`);
  }
}
