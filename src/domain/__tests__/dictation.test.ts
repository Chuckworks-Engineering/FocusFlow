import { describe, expect, it } from 'vitest';
import { appendDictation, hasInstalledLocale, speechLanguage } from '../dictation';

describe('dictation', () => {
  it('adds what was said to the field', () => {
    expect(appendDictation('', 'call sam tomorrow')).toBe('Call sam tomorrow');
    expect(appendDictation('Buy milk', 'and eggs')).toBe('Buy milk and eggs');
    expect(appendDictation('Buy milk  ', '  and   eggs ')).toBe('Buy milk and eggs');
    expect(appendDictation('#errands', 'pick up parcel')).toBe('#errands pick up parcel');
    expect(appendDictation('Keep', '   ')).toBe('Keep');
  });

  it('picks a speech language from the device locale', () => {
    expect(speechLanguage('en-US')).toBe('en-US');
    expect(speechLanguage('de_DE')).toBe('de-DE');
    expect(speechLanguage('fr')).toBe('fr');
    expect(speechLanguage('sr-Latn-RS')).toBe('sr-Latn-RS');
    expect(speechLanguage('en_US.UTF-8')).toBe('en-US');
    expect(speechLanguage('')).toBe('en-US');
    expect(speechLanguage(undefined)).toBe('en-US');
    expect(speechLanguage('!!')).toBe('en-US');
  });

  it('knows whether a language is installed for on-device recognition', () => {
    expect(hasInstalledLocale(['en-US', 'de-DE'], 'en-US')).toBe(true);
    expect(hasInstalledLocale(['en'], 'en-GB')).toBe(true);
    expect(hasInstalledLocale(['en_US'], 'en-us')).toBe(true);
    expect(hasInstalledLocale(['de-DE'], 'en-US')).toBe(false);
    expect(hasInstalledLocale([], 'en-US')).toBe(false);
  });
});
