/**
 * The cryptographic primitives sync needs, behind one small interface so each
 * platform can use what it has:
 *  - web (and Node): the standard WebCrypto API;
 *  - React Native: audited pure-JS AES-GCM and HKDF (@noble), the platform's
 *    secure random generator, and a native PBKDF2 when available (PBKDF2 with
 *    600,000 iterations is too slow in plain JS on a phone).
 * Every provider produces identical bytes for the same inputs (tested), so
 * devices on different platforms read each other's data.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export interface CryptoProvider {
  readonly name: string;
  randomBytes(n: number): Uint8Array;
  pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Promise<Uint8Array>;
  hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array>;
  /** AES-256-GCM with a 16-byte tag. Returns ciphertext ‖ tag. */
  aesGcmEncrypt(key: Uint8Array, iv: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  /** Returns the plaintext, or throws if the data or additional data was altered or the key is wrong. */
  aesGcmDecrypt(key: Uint8Array, iv: Uint8Array, ciphertextAndTag: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
}

type Bytes = Uint8Array<ArrayBuffer>;
const b = (u: Uint8Array): Bytes => new Uint8Array(u) as Bytes;

/** WebCrypto (browsers, Node ≥ 19), or null where it's missing. */
export function webCryptoProvider(): CryptoProvider | null {
  const c = globalThis.crypto;
  const subtle = c?.subtle;
  if (!subtle || typeof c.getRandomValues !== 'function') return null;
  const aesKey = (raw: Uint8Array, use: KeyUsage) => subtle.importKey('raw', b(raw), { name: 'AES-GCM' }, false, [use]);
  return {
    name: 'webcrypto',
    randomBytes(n) {
      const out = new Uint8Array(n);
      c.getRandomValues(out);
      return out;
    },
    async pbkdf2Sha256(password, salt, iterations, length) {
      const base = await subtle.importKey('raw', b(password), 'PBKDF2', false, ['deriveBits']);
      return new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b(salt), iterations }, base, length * 8));
    },
    async hkdfSha256(ikm, salt, info, length) {
      const base = await subtle.importKey('raw', b(ikm), 'HKDF', false, ['deriveBits']);
      return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: b(salt), info: b(info) }, base, length * 8));
    },
    async aesGcmEncrypt(key, iv, plaintext, aad) {
      return new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: b(iv), additionalData: b(aad) }, await aesKey(key, 'encrypt'), b(plaintext)));
    },
    async aesGcmDecrypt(key, iv, ct, aad) {
      return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: b(iv), additionalData: b(aad) }, await aesKey(key, 'decrypt'), b(ct)));
    },
  };
}

/**
 * Pure-JS provider. `randomBytes` must come from the platform's secure
 * generator; `pbkdf2` may be a native implementation (defaults to JS, slow).
 */
export function jsProvider(opts: {
  name?: string;
  randomBytes: (n: number) => Uint8Array;
  pbkdf2?: CryptoProvider['pbkdf2Sha256'];
}): CryptoProvider {
  return {
    name: opts.name ?? 'js',
    randomBytes: opts.randomBytes,
    pbkdf2Sha256: opts.pbkdf2 ?? jsPbkdf2Sha256,
    async hkdfSha256(ikm, salt, info, length) {
      return hkdf(sha256, ikm, salt, info, length);
    },
    async aesGcmEncrypt(key, iv, plaintext, aad) {
      return gcm(key, iv, aad).encrypt(plaintext);
    },
    async aesGcmDecrypt(key, iv, ct, aad) {
      return gcm(key, iv, aad).decrypt(ct);
    },
  };
}

export function jsPbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Promise<Uint8Array> {
  return pbkdf2Async(sha256, password, salt, { c: iterations, dkLen: length });
}
