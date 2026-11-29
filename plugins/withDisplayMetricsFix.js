/**
 * Config plugin: keeps React Native's display metrics in step with the display
 * the app is shown on.
 *
 * React Native 0.88 records the screen density once, from the phone's built-in
 * display (DisplayMetricsHolder, read with the application context), and reads
 * it again the same way on configuration changes and rotation. When the app is
 * shown on a display with another density (Windows Phone Link, Samsung DeX, an
 * external monitor, a freeform window), text is measured for one density and
 * drawn at the other, so labels and icons are clipped.
 * See react/react-native#57183 and #56894.
 *
 * The workaround from #57183: re-read the metrics with the Activity as context
 * (its WindowManager is bound to the display the Activity is on) after
 * onCreate, after every configuration change, and when the window regains
 * focus. On a single display this changes nothing. Remove once React Native
 * reads the window's density itself (useWindowDensityForDisplayMetricsAndroid,
 * expected in a later React Native release).
 */
const { withMainActivity } = require('expo/config-plugins');

const MARKER = '// FocusFlow: display metrics fix';

const IMPORTS = ['import android.content.res.Configuration', 'import com.facebook.react.uimanager.DisplayMetricsHolder'];

const METHODS = `
  ${MARKER} (plugins/withDisplayMetricsFix.js)
  private fun syncDisplayMetrics() {
    try {
      DisplayMetricsHolder.initDisplayMetrics(this)
    } catch (e: Exception) {
      // Best effort: keep React Native's own metrics.
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    syncDisplayMetrics()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) syncDisplayMetrics()
  }
`;

/** Adds the imports, the sync after super.onCreate, and the overrides to MainActivity.kt. Idempotent. */
function patchMainActivity(src) {
  if (src.includes(MARKER)) return src;
  let out = src;
  // Imports after the package line's import block.
  const importAnchor = out.match(/^import [^\n]+\n/m);
  if (!importAnchor) throw new Error('withDisplayMetricsFix: no imports found in MainActivity.kt');
  const missing = IMPORTS.filter((i) => !out.includes(i));
  out = out.replace(importAnchor[0], `${missing.map((i) => `${i}\n`).join('')}${importAnchor[0]}`);
  // Sync right after super.onCreate(...).
  const onCreate = out.match(/^(\s*)super\.onCreate\([^)]*\)\s*;?\s*$/m);
  if (!onCreate) throw new Error('withDisplayMetricsFix: super.onCreate not found in MainActivity.kt');
  out = out.replace(onCreate[0], `${onCreate[0]}\n${onCreate[1]}syncDisplayMetrics()`);
  if (/override fun onConfigurationChanged|override fun onWindowFocusChanged/.test(out)) {
    throw new Error('withDisplayMetricsFix: MainActivity already overrides onConfigurationChanged/onWindowFocusChanged; merge by hand');
  }
  // Methods before the class's closing brace.
  const end = out.lastIndexOf('}');
  return `${out.slice(0, end).replace(/\s*$/, '\n')}${METHODS}}\n`;
}

const withDisplayMetricsFix = (config) =>
  withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('withDisplayMetricsFix expects a Kotlin MainActivity');
    cfg.modResults.contents = patchMainActivity(cfg.modResults.contents);
    return cfg;
  });

module.exports = withDisplayMetricsFix;
module.exports.patchMainActivity = patchMainActivity;
module.exports.MARKER = MARKER;
