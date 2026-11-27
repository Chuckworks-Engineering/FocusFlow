import { describe, expect, it } from 'vitest';
import plugin from './withReleaseSigning';

const { applySigning } = plugin;

// Shape of the Expo SDK 58 template's android/app/build.gradle.
const TEMPLATE = `
android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution!
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`;

describe('withReleaseSigning', () => {
  it('adds an env-driven release config and uses it only for release builds', () => {
    const out = applySigning(TEMPLATE);
    expect(out).toContain("def ksPath = System.getenv('FOCUSFLOW_KEYSTORE_PATH')");
    expect(out).toContain("signingConfig(System.getenv('FOCUSFLOW_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug)");
    // Debug build type still uses the debug key.
    expect(out).toMatch(/debug \{\s*signingConfig signingConfigs\.debug/);
  });

  it('is idempotent', () => {
    const once = applySigning(TEMPLATE);
    expect(applySigning(once)).toBe(once);
  });

  it('fails loudly if the template changes shape', () => {
    expect(() => applySigning('android { }')).toThrow(/signingConfigs/);
  });
});
