# Building and installing FocusFlow on Android

The **Android APK** GitHub Actions workflow (`.github/workflows/android-release.yml`) builds an installable APK on GitHub's servers. No Android Studio or Expo account is needed.

## Quick test build (any time)

1. On GitHub, open **Actions → Android APK → Run workflow**, pick the branch, and run it.
2. When it finishes (roughly 15–25 minutes), open the run and download the **FocusFlow-x.y.z-dev.N** artifact. It's a .zip containing the APK.

Artifacts are kept for 30 days, and downloading one requires being signed in to GitHub. GitHub only offers **Run workflow** for workflows on the repository's default branch.

## Publishing a release (e.g. v1.0)

Work collects on `develop` (see [Branches](../CONTRIBUTING.md#branches)). To release:

1. In `CHANGELOG.md` on `develop`, rename **Unreleased** to the version (by pull request).
2. Open a pull request from `develop` into `main` and merge it with a **merge commit**.
3. Tag the merge commit on `main` and push the tag:

   ```bash
   git switch main && git pull
   git tag -a v1.0.0 -m "FocusFlow 1.0.0"
   git push origin v1.0.0
   ```

Tag only after the merge: a tag pushed before it points at the previous release's code. Annotated tags record your git `user.email`; set it to your GitHub no-reply address (`git config user.email <id>+<username>@users.noreply.github.com`) if you don't want your own address in the public history.

The workflow runs lint, the typecheck and the tests, builds the APK, and creates a **GitHub Release** named "FocusFlow 1.0.0" with `FocusFlow-1.0.0.apk` and its SHA-256 checksum attached. Tags with a suffix, like `v1.1.0-beta.1`, are marked as pre-releases.

## Installing on your phone

1. On the phone, open the release page (or the downloaded artifact) and download the `.apk`. If the repository is private, you need to be signed in to GitHub in the phone's browser.
2. Open it. Android asks you to allow your browser or file manager to **install unknown apps**; allow it for that app only.
3. Google Play Protect may warn that the app is unrecognised, since it isn't from the Play Store. Choose to install anyway.

Later builds install over the previous one, keeping your data, as long as they are **signed with the same key** and have a **higher versionCode**. The workflow sets versionCode to `1000 + run number`, so it always increases.

## Signing with your own key (recommended before you rely on it)

Without a key configured, builds are signed with the React Native template's shared debug key. It installs fine, but it's publicly known and can't be used on the Play Store. To use your own upload key:

1. **Create a key on your own computer.** `keytool` comes with any Java JDK. Keep the file and passwords somewhere safe: if you lose them, you can't publish updates signed with the same key.

   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore focusflow-upload.keystore \
     -alias focusflow -keyalg RSA -keysize 2048 -validity 10000
   ```

   With PKCS12 the key password is the same as the keystore password.

2. **Base64-encode it:**
   - macOS: `base64 -i focusflow-upload.keystore | pbcopy`
   - Linux: `base64 -w0 focusflow-upload.keystore`
   - Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("focusflow-upload.keystore")) | Set-Clipboard`

3. **Add four repository secrets** (GitHub → Settings → Secrets and variables → Actions → New repository secret):

   | Secret | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | the base64 text from step 2 |
   | `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
   | `ANDROID_KEY_ALIAS` | `focusflow` (or the alias you chose) |
   | `ANDROID_KEY_PASSWORD` | the same password (PKCS12) |

4. **Never commit the keystore.** `*.keystore` and `*.jks` are gitignored.

The run summary shows which key signed each build. **Switching keys means uninstalling once:** a build signed with your key won't install over one signed with the debug key. Export a backup first (Settings → Data), uninstall, install the new APK, and import the backup.

## How it works

- `app.config.js` takes the version from the tag (`APP_VERSION`) and the versionCode (`ANDROID_VERSION_CODE`).
- `plugins/withReleaseSigning.js` is an Expo config plugin. It makes release builds use the key given in the `FOCUSFLOW_KEYSTORE_*` environment variables when present, and otherwise falls back to the debug key.
- `npx expo prebuild` generates the native `android/` project in CI; it isn't committed.
- By default, release builds include `arm64-v8a` and `armeabi-v7a`, which covers practically all Android phones. Manual runs default to `arm64-v8a` only, for speed.
