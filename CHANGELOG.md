# Changelog

Notable changes to FocusFlow. Versions follow [semantic versioning](https://semver.org/); the format is loosely based on [Keep a Changelog](https://keepachangelog.com/).

## Unreleased

### Added
- **Sync** between devices, end-to-end encrypted ([design](docs/SYNC_DESIGN.md)):
  - through a WebDAV folder (e.g. Nextcloud) or a small self-hosted FocusFlow server ([`server/`](server/README.md));
  - a sync passphrase plus a one-time recovery key;
  - per-field merging, so edits on different devices are combined;
  - automatic sync on open, after edits and every minute;
  - old change files compacted into snapshots;
  - on web and Android, with Android's sign-in secrets in secure storage.
- **Phone layout:** a bottom tab bar, a ☰ drawer, card-style lists, a "⋯" menu on every row, and **Process Inbox** (walk through the Inbox one item at a time), offered by a dismissible banner.

### Changed
- The data model is sync-ready: fractional ordering, deterministic ids for repeat occurrences, and tolerance of merged states.
- Erase, import and "Load sample data" warn that the change reaches your other devices while sync is on.

## 1.0.0 — 2026-11-27

First release, for web and Android.

- Inbox, projects (parallel, sequential, single actions), folders, nested action groups, tags.
- Defer and due dates with natural-language input; repeats; inherited dates and flags.
- Forecast, Flagged, Review, Completed and Search perspectives.
- Custom perspectives with All / Any / None conditions, grouping and sorting.
- Focus mode.
- Multi-select and batch actions; undo and redo.
- Quick Entry shorthand; full keyboard shortcuts on the web.
- Android: reminders with Complete and Snooze, long-press selection, an Undo snackbar, backups via the share sheet, app icons and splash screen, and signed APK builds by GitHub Actions.
- Local-first storage (IndexedDB / AsyncStorage) with JSON backup export and import.
- Licensed under Apache-2.0.
