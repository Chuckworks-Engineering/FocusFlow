/**
 * Every crypto provider must produce the same bytes, so a vault or batch
 * written on one platform opens on another; and vaults written by the first
 * (WebCrypto-only) release must keep working.
 */
import { randomBytes as nodeRandom } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { fromBase64, toBase64, utf8Decode, utf8Encode } from '../bytes';
import {
  changePassphrase,
  createVault,
  decryptText,
  encryptText,
  exportDataKey,
  setCryptoProvider,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  WrongSecretError,
} from '../crypto';
import { type CryptoProvider, jsProvider, webCryptoProvider } from '../cryptoProviders';
import fixture from './fixtures-v1-vault.json';

const web = webCryptoProvider()!;
const js = jsProvider({ randomBytes: (n) => new Uint8Array(nodeRandom(n)) });
const hex = (u: Uint8Array) => Buffer.from(u).toString('hex');
const enc = new TextEncoder();

afterEach(() => setCryptoProvider(undefined as unknown as null)); // back to the default (WebCrypto)

describe('byte helpers', () => {
  it('base64 matches Buffer for every length and value', () => {
    for (let n = 0; n < 70; n++) {
      const u = new Uint8Array(nodeRandom(n));
      const b64 = toBase64(u);
      expect(b64).toBe(Buffer.from(u).toString('base64'));
      expect(hex(fromBase64(b64))).toBe(hex(u));
    }
    expect(() => fromBase64('ab$d')).toThrow();
  });

  it('UTF-8 matches TextEncoder/TextDecoder, including emoji and lone surrogates', () => {
    const samples = ['', 'plain', 'Grüße – 🐴✓', '\u{10FFFF}', 'a\uD800b', '\uDC00', 'x'.repeat(20000) + '€'];
    for (let i = 0; i < 300; i++) {
      let s = '';
      for (let k = 0; k < 20; k++) s += String.fromCodePoint(Math.floor(Math.random() * 0x10ffff) % 0xd800);
      samples.push(s);
    }
    for (const s of samples) {
      const mine = utf8Encode(s);
      expect(hex(mine)).toBe(hex(enc.encode(s)));
      expect(utf8Decode(mine)).toBe(new TextDecoder().decode(mine));
    }
    // Invalid input decodes like TextDecoder (replacement characters).
    const bads = [[0xff], [0xc0, 0x80], [0xe0, 0x80, 0x80], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x82], [0xe2, 0x82, 0x41]];
    for (let i = 0; i < 2000; i++) bads.push([...nodeRandom(1 + (i % 9))]);
    for (const bad of bads) {
      const u = Uint8Array.from(bad);
      expect(utf8Decode(u)).toBe(new TextDecoder().decode(u));
    }
  });
});

describe('providers agree', () => {
  const pairs: [string, CryptoProvider, CryptoProvider][] = [
    ['web→js', web, js],
    ['js→web', js, web],
  ];

  it('PBKDF2-HMAC-SHA256 matches published test vectors in both providers', async () => {
    // RFC 7914 §11 / widely used PBKDF2-SHA256 vectors (P="password", S="salt").
    const vectors: [number, string][] = [
      [1, '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b'],
      [2, 'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43'],
      [4096, 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a'],
    ];
    for (const p of [web, js]) {
      for (const [c, want] of vectors) expect(hex(await p.pbkdf2Sha256(enc.encode('password'), enc.encode('salt'), c, 32))).toBe(want);
    }
  });

  it('HKDF and PBKDF2 give identical output', async () => {
    for (let i = 0; i < 5; i++) {
      const ikm = new Uint8Array(nodeRandom(20 + i));
      const salt = new Uint8Array(nodeRandom(16));
      const info = enc.encode(`info ${i}`);
      expect(hex(await js.hkdfSha256(ikm, salt, info, 32))).toBe(hex(await web.hkdfSha256(ikm, salt, info, 32)));
      expect(hex(await js.pbkdf2Sha256(ikm, salt, 50 + i, 32))).toBe(hex(await web.pbkdf2Sha256(ikm, salt, 50 + i, 32)));
    }
  });

  it.each(pairs)('AES-GCM: %s gives identical ciphertext and decrypts the other’s', async (_, a, b) => {
    const key = new Uint8Array(nodeRandom(32));
    const iv = new Uint8Array(nodeRandom(12));
    const aad = enc.encode('file:x.ffb');
    for (const len of [0, 1, 15, 16, 17, 1000]) {
      const pt = new Uint8Array(nodeRandom(len));
      const ct = await a.aesGcmEncrypt(key, iv, pt, aad);
      expect(hex(ct)).toBe(hex(await b.aesGcmEncrypt(key, iv, pt, aad)));
      expect(hex(await b.aesGcmDecrypt(key, iv, ct, aad))).toBe(hex(pt));
      // Wrong additional data or a flipped bit is refused.
      await expect(b.aesGcmDecrypt(key, iv, ct, enc.encode('file:y.ffb'))).rejects.toThrow();
      const bad = ct.slice();
      bad[0] ^= 1;
      await expect(b.aesGcmDecrypt(key, iv, bad, aad)).rejects.toThrow();
    }
  });

  it.each(pairs)('a vault and batch made with %s open with the other provider', async (_, a, b) => {
    setCryptoProvider(a);
    const { vault, recoveryKey, dataKey } = await createVault('pässword 🐴', 1000);
    const payload = await encryptText(dataKey, 'n.ffb', 'données ✓');
    setCryptoProvider(b);
    const k1 = await unlockWithPassphrase(vault, 'pässword 🐴');
    const k2 = await unlockWithRecoveryKey(vault, recoveryKey);
    expect(await exportDataKey(k1)).toBe(await exportDataKey(dataKey));
    expect(await exportDataKey(k2)).toBe(await exportDataKey(dataKey));
    expect(await decryptText(k1, 'n.ffb', payload)).toBe('données ✓');
    const changed = await changePassphrase(vault, k1, 'new one');
    setCryptoProvider(a);
    await expect(unlockWithPassphrase(changed, 'pässword 🐴')).rejects.toBeInstanceOf(WrongSecretError);
    expect(await exportDataKey(await unlockWithPassphrase(changed, 'new one'))).toBe(await exportDataKey(dataKey));
  });
});

describe('compatibility with vaults from the first sync release', () => {
  it.each([
    ['WebCrypto', web],
    ['JS', js],
  ])('%s opens the stored fixture with the passphrase and the recovery key', async (_, p) => {
    setCryptoProvider(p);
    const vault = fixture.vault as Parameters<typeof unlockWithPassphrase>[0];
    for (const key of [await unlockWithPassphrase(vault, fixture.passphrase), await unlockWithRecoveryKey(vault, fixture.recoveryKey)]) {
      expect(await exportDataKey(key)).toBe(fixture.dataKey);
      expect(await decryptText(key, fixture.name, fixture.payload)).toBe(fixture.plaintext);
    }
  });
});
