/**
 * Dynamic layer over app.json. CI sets these when building a release:
 *   APP_VERSION          e.g. "1.0.0" (from the git tag v1.0.0)
 *   ANDROID_VERSION_CODE integer that must increase with every build you install
 */
module.exports = ({ config }) => {
  const version = process.env.APP_VERSION || config.version;
  const versionCode = process.env.ANDROID_VERSION_CODE ? Number(process.env.ANDROID_VERSION_CODE) : config.android?.versionCode;
  if (process.env.ANDROID_VERSION_CODE && !Number.isInteger(versionCode)) {
    throw new Error(`ANDROID_VERSION_CODE must be an integer, got "${process.env.ANDROID_VERSION_CODE}"`);
  }
  return {
    ...config,
    version,
    android: { ...config.android, versionCode },
    plugins: [...(config.plugins ?? []), './plugins/withReleaseSigning', './plugins/withAppShortcuts', './plugins/withDisplayMetricsFix', './plugins/withUserCertificates'],
  };
};
