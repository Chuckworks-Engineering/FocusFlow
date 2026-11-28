/** Joining dictated text onto what's already in a field. */

/**
 * The field's text with a dictated phrase added: after the existing text with a single space,
 * or on its own (with a capital first letter) when the field was empty.
 */
export function appendDictation(base: string, spoken: string): string {
  const said = spoken.replace(/\s+/g, ' ').trim();
  if (!said) return base;
  const before = base.replace(/\s+$/, '');
  if (!before) return said.charAt(0).toUpperCase() + said.slice(1);
  return `${before} ${said}`;
}

/** A BCP 47 language tag for speech recognition from a locale like "en-US" or "de_DE"; en-US if unknown. */
export function speechLanguage(locale: string | undefined | null): string {
  const tag = (locale ?? '').replace(/_/g, '-').split(/[@.]/)[0];
  return /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(tag) ? tag : 'en-US';
}

/** Whether `lang` is among the installed on-device locales (matching "en-US" to "en-US" or "en"). */
export function hasInstalledLocale(installed: string[], lang: string): boolean {
  const want = lang.toLowerCase();
  const base = want.split('-')[0];
  return installed.some((l) => {
    const x = l.replace(/_/g, '-').toLowerCase();
    return x === want || x === base;
  });
}
