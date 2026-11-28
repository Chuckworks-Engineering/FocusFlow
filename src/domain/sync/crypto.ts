/**
 * End-to-end encryption for sync, using the standard WebCrypto API
 * (`crypto.subtle`: browsers and Node; Android needs a provider, see docs).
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

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Encryption is not available on this device (WebCrypto missing).');
  return s;
};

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

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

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

type Bytes = Uint8Array<ArrayBuffer>;
const bytes = (u: Uint8Array): Bytes => new Uint8Array(u) as Bytes;

async function passphraseKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', bytes(enc.encode(passphrase.normalize('NFC'))), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function recoveryKeyKey(recoveryKey: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', bytes(enc.encode(normalizeRecoveryKey(recoveryKey))), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: bytes(salt), info: bytes(enc.encode('focusflow recovery v1')) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey('raw', bytes(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

async function wrap(kek: CryptoKey, raw: Uint8Array, aad: string): Promise<WrappedKey> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: bytes(iv), additionalData: bytes(enc.encode(aad)) }, kek, bytes(raw)));
  return { iv: toBase64(iv), ct: toBase64(ct) };
}

async function unwrap(kek: CryptoKey, w: WrappedKey, aad: string): Promise<Uint8Array | null> {
  try {
    const raw = await subtle().decrypt({ name: 'AES-GCM', iv: bytes(fromBase64(w.iv)), additionalData: bytes(enc.encode(aad)) }, kek, bytes(fromBase64(w.ct)));
    return new Uint8Array(raw);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ vault

/** Creates a new vault: a fresh data key, wrapped by the passphrase and a new recovery key. */
export async function createVault(passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<{ vault: Vault; recoveryKey: string; dataKey: CryptoKey }> {
  const raw = randomBytes(32);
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
  return { vault, recoveryKey, dataKey: await importDataKey(raw) };
}

export function parseVault(json: string): Vault {
  const v = JSON.parse(json) as Vault;
  if (v?.format !== VAULT_FORMAT || v.version !== 1) throw new Error('This folder doesn’t contain a FocusFlow sync vault this version understands.');
  return v;
}

export async function unlockWithPassphrase(vault: Vault, passphrase: string): Promise<CryptoKey> {
  const p = vault.passphrase;
  const raw = await unwrap(await passphraseKey(passphrase, fromBase64(p.salt), p.iterations), p.wrapped, 'vault:passphrase');
  if (!raw) throw new WrongSecretError('passphrase');
  return importDataKey(raw);
}

export async function unlockWithRecoveryKey(vault: Vault, recoveryKey: string): Promise<CryptoKey> {
  const r = vault.recovery;
  const raw = await unwrap(await recoveryKeyKey(recoveryKey, fromBase64(r.salt)), r.wrapped, 'vault:recovery');
  if (!raw) throw new WrongSecretError('recovery key');
  return importDataKey(raw);
}

/** Re-wraps the data key under a new passphrase (e.g. after unlocking with the recovery key). */
export async function changePassphrase(vault: Vault, dataKey: CryptoKey, newPassphrase: string, iterations = vault.passphrase.iterations): Promise<Vault> {
  const raw = new Uint8Array(await subtle().exportKey('raw', dataKey));
  const salt = randomBytes(16);
  return {
    ...vault,
    passphrase: { kdf: 'PBKDF2-SHA256', iterations, salt: toBase64(salt), wrapped: await wrap(await passphraseKey(newPassphrase, salt, iterations), raw, 'vault:passphrase') },
  };
}

/** The data key as base64, for keeping on this device so it can sync without asking again. */
export async function exportDataKey(key: CryptoKey): Promise<string> {
  return toBase64(new Uint8Array(await subtle().exportKey('raw', key)));
}

export async function importDataKeyBase64(b64: string): Promise<CryptoKey> {
  return importDataKey(fromBase64(b64));
}

// ------------------------------------------------------------------ payloads

const PAYLOAD_VERSION = 1;

/** Encrypts text; `name` binds the ciphertext to its file name. Output: base64(version ‖ iv ‖ ciphertext). */
export async function encryptText(key: CryptoKey, name: string, text: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: bytes(iv), additionalData: bytes(enc.encode(`file:${name}`)) }, key, bytes(enc.encode(text))));
  const out = new Uint8Array(1 + iv.length + ct.length);
  out[0] = PAYLOAD_VERSION;
  out.set(iv, 1);
  out.set(ct, 1 + iv.length);
  return toBase64(out);
}

export async function decryptText(key: CryptoKey, name: string, payload: string): Promise<string> {
  const data = fromBase64(payload.trim());
  if (data[0] !== PAYLOAD_VERSION) throw new Error(`Unsupported sync file version in ${name}`);
  try {
    const pt = await subtle().decrypt(
      { name: 'AES-GCM', iv: bytes(data.subarray(1, 13)), additionalData: bytes(enc.encode(`file:${name}`)) },
      key,
      bytes(data.subarray(13)),
    );
    return dec.decode(pt);
  } catch {
    throw new Error(`Couldn’t decrypt ${name}: it was changed, or encrypted with a different key.`);
  }
}

/** True if this JavaScript environment can do the encryption sync needs. */
export function cryptoAvailable(): boolean {
  return !!globalThis.crypto?.subtle && typeof globalThis.crypto.getRandomValues === 'function';
}
