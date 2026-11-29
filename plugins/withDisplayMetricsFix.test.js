import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import plugin from './withDisplayMetricsFix';

const { patchMainActivity, MARKER } = plugin;
// MainActivity.kt from the Expo SDK 58 project template (node_modules/expo/template.tgz).
const TEMPLATE = readFileSync(fileURLToPath(new URL('./__fixtures__/MainActivity.kt.txt', import.meta.url)), 'utf8');

describe('withDisplayMetricsFix', () => {
  it('re-reads display metrics with the Activity after onCreate, on configuration changes and on focus', () => {
    const out = patchMainActivity(TEMPLATE);
    expect(out).toContain('import com.facebook.react.uimanager.DisplayMetricsHolder');
    expect(out).toContain('import android.content.res.Configuration');
    expect(out).toMatch(/super\.onCreate\(null\)\n\s+syncDisplayMetrics\(\)/);
    expect(out).toContain('DisplayMetricsHolder.initDisplayMetrics(this)');
    expect(out).toContain('override fun onConfigurationChanged(newConfig: Configuration)');
    expect(out).toContain('override fun onWindowFocusChanged(hasFocus: Boolean)');
    // Still one class, closed once at the end; the original members are kept.
    expect(out.trimEnd().endsWith('}')).toBe(true);
    expect(out).toContain('override fun invokeDefaultOnBackPressed()');
    expect(out.match(/^class MainActivity/m)).toHaveLength(1);
  });

  it('is idempotent', () => {
    const once = patchMainActivity(TEMPLATE);
    expect(patchMainActivity(once)).toBe(once);
    expect(once.split(MARKER)).toHaveLength(2);
  });

  it('refuses to guess when MainActivity already overrides the same methods', () => {
    const custom = TEMPLATE.replace(/\n}\s*$/, '\n  override fun onConfigurationChanged(newConfig: Configuration) {}\n}\n');
    expect(() => patchMainActivity(custom)).toThrow(/merge by hand/);
  });
});
