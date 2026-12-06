# Install and update with Obtainium (Android)

FocusFlow isn't on Google Play. Each release is published on GitHub as an APK. [Obtainium](https://github.com/ImranR98/Obtainium) is a free, open-source Android app that installs apps straight from their GitHub releases and tells you when a new version is out, so you don't have to check by hand.

## Add FocusFlow

1. Install Obtainium from [its releases page](https://github.com/ImranR98/Obtainium/releases).
2. Add FocusFlow, in one of these ways:
   - **With a link (on your phone):** open [Add FocusFlow to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.smith8ca.focusflow%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FChuckworks-Engineering%2FFocusFlow%22%2C%22author%22%3A%22Chuckworks-Engineering%22%2C%22name%22%3A%22FocusFlow%22%7D). Obtainium shows the settings below and asks you to confirm.
   - **By hand:** in Obtainium, tap **Add app**, enter `https://github.com/Chuckworks-Engineering/FocusFlow` as the source URL, and tap **Add**. The default settings work.
   - **By import:** in Obtainium's **Import/Export**, import this configuration:

     ```json
     {"id":"com.smith8ca.focusflow","url":"https://github.com/Chuckworks-Engineering/FocusFlow","author":"Chuckworks-Engineering","name":"FocusFlow"}
     ```
3. Tap **Install**. Android may ask you to allow Obtainium to install apps.

If FocusFlow is already installed from a downloaded APK, Obtainium recognises it (same app id, `com.smith8ca.focusflow`) and updates it in place. Your data stays.

## Settings that matter

- Leave **Include prereleases** off: only finished releases are offered.
- Each release has one APK (`FocusFlow-<version>.apk`) plus a `.sha256` checksum, so there's nothing to filter.
- Every release is signed with the same key. Android refuses an update signed with a different key, so an update that fails with a signature error didn't come from this project's releases.

## Troubleshooting

- **Error 403 from `api.github.com`:** GitHub limits how often a device may ask it about releases without signing in. Wait an hour and try again, or add a GitHub personal access token in Obtainium's settings (a *classic* token with no scopes is enough for public releases). If you already set a token, check that it hasn't expired, or remove it and try again.
- **No update found right after a release:** the APK is built after the release is tagged, which takes several minutes. Refresh in Obtainium a little later.

To install without Obtainium, see [Getting started → Install](Getting-Started#install).
