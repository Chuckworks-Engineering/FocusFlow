/**
 * Config plugin: sign Android release builds with your own upload key when
 * these environment variables are set at Gradle build time:
 *
 *   FOCUSFLOW_KEYSTORE_PATH      absolute path to the .jks/.keystore file
 *   FOCUSFLOW_KEYSTORE_PASSWORD  keystore password
 *   FOCUSFLOW_KEY_ALIAS          key alias
 *   FOCUSFLOW_KEY_PASSWORD       key password
 *
 * Without them, release builds fall back to the template's debug key, which
 * is fine for sideloading onto your own device but not for the Play Store.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// focusflow-release-signing';

function applySigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;

  const signingAnchor = /signingConfigs\s*\{\s*\n/;
  if (!signingAnchor.test(gradle)) throw new Error('withReleaseSigning: could not find signingConfigs block in app/build.gradle');
  gradle = gradle.replace(
    signingAnchor,
    (m) =>
      m +
      `        ${MARKER}
        release {
            def ksPath = System.getenv('FOCUSFLOW_KEYSTORE_PATH')
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv('FOCUSFLOW_KEYSTORE_PASSWORD')
                keyAlias System.getenv('FOCUSFLOW_KEY_ALIAS')
                keyPassword System.getenv('FOCUSFLOW_KEY_PASSWORD')
            }
        }
`,
  );

  // Point the release build type at the release config when a keystore is provided.
  const releaseType = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!releaseType.test(gradle)) throw new Error('withReleaseSigning: could not find release signingConfig in app/build.gradle');
  return gradle.replace(
    releaseType,
    `$1signingConfig(System.getenv('FOCUSFLOW_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug)`,
  );
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withReleaseSigning: only Groovy build.gradle is supported');
    cfg.modResults.contents = applySigning(cfg.modResults.contents);
    return cfg;
  });

module.exports = withReleaseSigning;
module.exports.applySigning = applySigning;
