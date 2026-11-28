import { describe, expect, it } from 'vitest';
import {
  changePassphrase,
  createVault,
  decryptText,
  encryptText,
  exportDataKey,
  importDataKeyBase64,
  newRecoveryKey,
  normalizeRecoveryKey,
  parseVault,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  WrongSecretError,
} from '../crypto';

// Few iterations keep the tests fast; the format is identical.
const ITER = 1000;

describe('sync encryption', () => {
  it('round-trips text and binds it to the file name', async () => {
    const { dataKey } = await createVault('correct horse', ITER);
    const ct = await encryptText(dataKey, 'a.ffb', 'hello ✓');
    expect(ct).not.toContain('hello');
    expect(await decryptText(dataKey, 'a.ffb', ct)).toBe('hello ✓');
    await expect(decryptText(dataKey, 'b.ffb', ct)).rejects.toThrow(/Couldn’t decrypt b.ffb/);
  });

  it('detects tampering', async () => {
    const { dataKey } = await createVault('pw', ITER);
    const ct = await encryptText(dataKey, 'x', 'payload');
    const bytes = atob(ct).split('');
    bytes[20] = String.fromCharCode(bytes[20].charCodeAt(0) ^ 1);
    await expect(decryptText(dataKey, 'x', btoa(bytes.join('')))).rejects.toThrow(/Couldn’t decrypt/);
  });

  it('the vault unlocks with the passphrase or the recovery key, and only those', async () => {
    const { vault, recoveryKey, dataKey } = await createVault('my secret', ITER);
    const stored = parseVault(JSON.stringify(vault));
    expect(JSON.stringify(stored)).not.toContain('my secret');
    const ct = await encryptText(dataKey, 'f', 'data');
    const k1 = await unlockWithPassphrase(stored, 'my secret');
    expect(await decryptText(k1, 'f', ct)).toBe('data');
    // Recovery key typed in lower case, with spaces instead of dashes, still works.
    const k2 = await unlockWithRecoveryKey(stored, recoveryKey.toLowerCase().replace(/-/g, ' '));
    expect(await decryptText(k2, 'f', ct)).toBe('data');
    await expect(unlockWithPassphrase(stored, 'wrong')).rejects.toBeInstanceOf(WrongSecretError);
    await expect(unlockWithRecoveryKey(stored, newRecoveryKey())).rejects.toBeInstanceOf(WrongSecretError);
  });

  it('a new passphrase can be set after unlocking with the recovery key; the old one stops working', async () => {
    const { vault, recoveryKey } = await createVault('forgotten', ITER);
    const key = await unlockWithRecoveryKey(vault, recoveryKey);
    const next = await changePassphrase(vault, key, 'new one');
    await expect(unlockWithPassphrase(next, 'forgotten')).rejects.toBeInstanceOf(WrongSecretError);
    const again = await unlockWithPassphrase(next, 'new one');
    expect(await exportDataKey(again)).toBe(await exportDataKey(key));
    // The recovery key still works.
    await unlockWithRecoveryKey(next, recoveryKey);
  });

  it('the data key can be kept on the device and restored', async () => {
    const { dataKey } = await createVault('pw', ITER);
    const restored = await importDataKeyBase64(await exportDataKey(dataKey));
    expect(await decryptText(restored, 'n', await encryptText(dataKey, 'n', 'ok'))).toBe('ok');
  });

  it('recovery keys look like XXXX-XXXX-… and normalise confusable letters', () => {
    const k = newRecoveryKey();
    expect(k).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){7}$/);
    expect(normalizeRecoveryKey('ab0o-1Il')).toBe('AB00111');
  });

  it('rejects files that are not a FocusFlow vault', () => {
    expect(() => parseVault('{"format":"other"}')).toThrow(/doesn’t contain a FocusFlow sync vault/);
  });
});
