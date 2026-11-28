# Security policy

FocusFlow stores your tasks on your own devices and, if you enable sync, encrypts them before they reach your server. Security reports are taken seriously.

## Reporting a vulnerability

Please **don't** open a public issue for security problems.

- Use GitHub's private reporting: the **Security** tab → **Report a vulnerability** on this repository.
- If that option isn't available, open an issue that says only that you'd like to report a security problem privately (no details), and the maintainer will get in touch.

Please include what's affected (app, sync encryption, sync server), the version or commit, and steps to reproduce. You'll get an acknowledgement as soon as possible. This is a small personal project, so there are no guaranteed response times.

## Scope

Of particular interest:

- **Sync encryption:** `src/domain/sync/crypto.ts`, `cryptoProviders.ts`, `modules/focusflow-kdf`. For example, anything that lets the server or a network observer read or alter synced data.
- **Sync server:** `server/`, for example authentication, path handling, or access to another account's files.
- How sync secrets are stored on devices (see "What's stored on the device" in [docs/SYNC_DESIGN.md](docs/SYNC_DESIGN.md)).

## Supported versions

Only the latest release and the `main` branch receive fixes.
