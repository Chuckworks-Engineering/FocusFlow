<div align="center">

<img src="docs/assets/logo.png" alt="FocusFlow logo" width="96" height="96">

# FocusFlow

**A GTD task manager for the web and Android, with end-to-end encrypted sync you host yourself.**

[![Latest release](https://img.shields.io/github/v/release/Chuckworks-Engineering/FocusFlow?label=release&color=1F6F80)](https://github.com/Chuckworks-Engineering/FocusFlow/releases/latest)
[![CI](https://github.com/Chuckworks-Engineering/FocusFlow/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/Chuckworks-Engineering/FocusFlow/actions/workflows/ci.yml)
[![Android APK build](https://github.com/Chuckworks-Engineering/FocusFlow/actions/workflows/android-release.yml/badge.svg)](https://github.com/Chuckworks-Engineering/FocusFlow/actions/workflows/android-release.yml)
[![License: Apache-2.0](https://img.shields.io/github/license/Chuckworks-Engineering/FocusFlow?color=1F6F80)](LICENSE)
[![Platforms: web and Android](https://img.shields.io/badge/platforms-web%20%7C%20Android-1F6F80)](#getting-started)
[![Sync: end-to-end encrypted](https://img.shields.io/badge/sync-end--to--end%20encrypted-2E7D32)](docs/SYNC_DESIGN.md)
[![Built with Expo](https://img.shields.io/badge/built%20with-Expo%20%2B%20React%20Native-4630EB)](https://expo.dev)
[![Open issues](https://img.shields.io/github/issues/Chuckworks-Engineering/FocusFlow?color=1F6F80)](https://github.com/Chuckworks-Engineering/FocusFlow/issues)

[Download for Android](https://github.com/Chuckworks-Engineering/FocusFlow/releases/latest) · [User guide (wiki)](https://github.com/Chuckworks-Engineering/FocusFlow/wiki) · [Report a bug](https://github.com/Chuckworks-Engineering/FocusFlow/issues/new/choose) · [Changelog](CHANGELOG.md)

</div>

<p align="center">
  <img src="docs/assets/screenshots/desktop-inbox.png" alt="FocusFlow on a wide screen: sidebar with perspectives and projects, the Inbox, and the inspector" width="100%">
</p>

FocusFlow helps you get everything out of your head and into a trusted system, and then shows you only what you can act on right now. It follows the GTD (*Getting Things Done*) method:

- **Capture** anything into the Inbox in a second.
- **Process** the Inbox into projects, tags and dates.
- **Reflect** with a weekly Review.
- **Work** from focused perspectives such as Forecast, Flagged or your own custom views.

It's inspired by the workflow of apps like OmniFocus, with its own look. One TypeScript codebase (Expo + React Native + React Native Web) runs in the browser and on Android. Your data lives on your device: there's no account and no cloud service unless you set up sync to a server you control.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/desktop-forecast-dark.png" alt="Forecast in dark mode"></td>
    <td width="50%"><img src="docs/assets/screenshots/desktop-perspective-editor.png" alt="The custom perspective editor"></td>
  </tr>
  <tr>
    <td align="center"><sub>Forecast, in dark mode</sub></td>
    <td align="center"><sub>Building a custom perspective</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/screenshots/phone-inbox.png" alt="Inbox on a phone" width="24%">
  <img src="docs/assets/screenshots/phone-drawer-dark.png" alt="Phone menu in dark mode" width="24%">
  <img src="docs/assets/screenshots/phone-sync.png" alt="Setting up sync on a phone" width="24%">
</p>

## Highlights

- **Inbox and Process Inbox:** capture from anywhere, including **Share → FocusFlow** from other Android apps, or with one-line shorthand (`Call Alex #calls ::Quarterly ! @due(fri 3pm)`), then walk through the Inbox one item at a time.
- **Projects and action groups:** parallel, sequential and single-action projects; folders; nested actions; defer and due dates with natural language (`tomorrow 5pm`, `next tue`, `3d`); repeats.
- **Prerequisites:** make an action wait for others, even across projects; it becomes available once they're done.
- **Tags as contexts:** nested tags, on-hold tags, "Waiting For".
- **Places:** give a tag or an action a place, open it in maps, see what you can do **Nearby**, nearest first, and get a reminder when you arrive (Android).
- **Today, Forecast, Flagged, Anytime, Someday and Review:** what needs attention today, what's coming up, what matters, what you could do whenever, what's parked for later, and which projects need a look.
- **Custom perspectives:** your own saved views, built from All / Any / None conditions, with grouping and sorting.
- **Notes:** reference material in Markdown, with a formatting toolbar, tickable checklists and search.
- **Attachments:** photos, PDFs and other files on actions, projects and notes, synced encrypted like everything else.
- **Focus mode:** limit the whole app to one area of your life, such as Work, with one tap.
- **Fast on every screen:** a three-pane layout with full keyboard shortcuts on wide screens; a tab bar, drawer, long-press multi-select and an Undo snackbar on phones.
- **Drag and drop** to rearrange actions (and indent them) and to move projects and folders.
- **Dictation:** say an action into Quick Entry or the Add action row (Android, and browsers with speech recognition such as Chrome).
- **Android extras:** calendar events in Forecast, swipe actions (complete, flag, defer, delete), reminders with Complete and Snooze, **Share → FocusFlow** from other apps, app icon shortcuts (New action, Inbox, Today, Forecast) and home screen widgets (Today, Inbox and Someday tabs; a Forecast month calendar).
- **Sync, your way:**
  - through **WebDAV / Nextcloud** or a small **self-hosted FocusFlow server**;
  - **end-to-end encrypted** with a passphrase and a recovery key, so the server only ever stores scrambled data;
  - optional **dashboard counts** (Today, Overdue, Flagged) from the FocusFlow server for dashboards such as Homepage. These three numbers are the only unencrypted data, and only if you turn them on.
- **Yours:** local-first storage, JSON backups, light and dark themes, and open source under Apache-2.0.

<details>
<summary><b>Full feature list</b></summary>

| Area | What works |
| --- | --- |
| **Inbox** | Capture, inline outline editing, sort into projects later; a "Process" flow that walks through the Inbox one item at a time (move to a project, tags, dates, flag, complete, delete or keep), offered by a dismissible banner |
| **Projects** | Folders (nested), parallel / sequential / single-action projects, status (active, on hold, completed, dropped), nested action groups with their own parallel/sequential ordering, "complete with last action" |
| **Tags** | Nested tags; on-hold/dropped tags make their actions unavailable; Untagged list |
| **Dates** | Defer and due dates with natural-language input (`tomorrow 5pm`, `fri`, `3d`, `dec 24`, `next tue at 9:30am`) or a calendar picker; due/defer dates and flags are inherited from containers; overdue / due-soon colouring |
| **Repeats** | Repeat every N (fixed), defer again N after completion, due again N after completion (days/weeks/months/years), optionally on chosen days of the week (e.g. Sun, Tue and Fri) |
| **Forecast** | Past, Today (including items that become available today), the next 7 days, Future; day strip with counts |
| **Flagged** | All available flagged actions (incl. inherited flags) |
| **Review** | Per-project review interval, review queue, "Mark Reviewed and go to next" |
| **Completed / Search** | Completed history grouped by date; full-text search over titles and notes |
| **Custom perspectives** | Saved views in the sidebar (and on the phone home screen) with your own icon and colour: an availability setting (available, first available, remaining, completed, dropped, all), nested **All / Any / None** condition groups (status, tags incl. sub-tags, projects & folders incl. sub-folders, due/defer/completed/added/modified dates, estimate, text), grouping (project, folder, tag, due, defer, completion date, flagged) and sorting. Editor with a live match count. Four samples on first run |
| **Focus mode** | Limit the whole app to chosen folders and projects (sidebar or phone-home button, Shift+F, or "Focus on this project/folder"). Every perspective, badge, custom perspective and the library respect it; a pill under each title shows the focus and leaves it with one tap. Optionally hide the Inbox. Remembered across restarts; not part of undo |
| **Multi-select** | Phones: long-press to enter selection mode, tap to add/remove, a bottom bar with Complete / Flag / Due today / More (dates, move, add/remove tags, drop, delete); system back leaves selection mode. Web: Ctrl/⌘-click, Shift-click ranges, Ctrl/⌘-A, Shift+↑/↓; the inspector shows batch actions; Space / F / Delete act on the whole selection. Every batch action is one undo step |
| **Reminders (Android)** | Local notifications at the due time, optionally 15 min / 1 h / 1 day before, and when a deferred action becomes available; **Complete** and **Snooze 1 hour** buttons; tapping opens the action. Off by default (Settings → Reminders). Optional precise timing via Android's "Alarms & reminders" permission. Not available on web |
| **View filters** | Available / Remaining / All per perspective, remembered across restarts |
| **Quick Entry** | One-line shorthand: `Call Alex #calls ::Quarterly ! @due(fri 3pm) @defer(wed) @est(15m)` |
| **Keyboard (web)** | Q quick entry, N / Shift+N new action / sub-action, Enter edit, Space complete, F flag, Shift+F focus, ↑/↓ select (Shift extends), Ctrl/⌘-A select all, Tab/Shift-Tab indent, Alt+↑/↓ move, Delete, 1–8 perspectives, `/` search, I inspector, Esc, Ctrl/⌘-Z / Shift-Z undo/redo, `?` for the full list |
| **Undo / redo** | Every data change, up to 100 steps; Android gets an Undo snackbar after completing or deleting |
| **Settings** | Theme (system/light/dark), "due soon" window, default due/defer times, default review interval, reminders, backup export/import, load sample data, erase all data |
| **Sync** | Keep devices in step through a **WebDAV folder (e.g. Nextcloud)** or a **self-hosted FocusFlow server** ([`server/`](server/README.md)). **End-to-end encrypted**: a sync passphrase (plus a one-time recovery key) encrypts everything on the device, so the server only stores scrambled data. Syncs on open, after edits and every minute; per-field merging keeps both devices' edits. Old change files are compacted into snapshots automatically. Web and Android (Android sign-in secrets in secure storage) |
| **Storage** | Local-first: IndexedDB on web, AsyncStorage on Android. JSON backup export/import on both: a file download/upload on web, the system share sheet and file picker on Android |
| **Layout** | Wide (≥ 900 px): three panes (sidebar, outline, inspector). Phones: a bottom tab bar (Inbox, Forecast, Flagged, Projects, More), a ☰ drawer with every perspective, the library, Focus and Settings, a top bar with ☰ or ←, and a floating "+". Lists are grouped in rounded cards, and each row has a "⋯" menu with the same actions as multi-select |

**Not built yet** (known gaps compared with OmniFocus-class apps; see the [issues](https://github.com/Chuckworks-Engineering/FocusFlow/issues)):

- **Drag-and-drop** reordering (use Tab/Shift-Tab, Alt+↑/↓, or the inspector's Arrange buttons)
- Reminders **on web**, recurring "daily summary" notifications, and per-action custom reminder times
- Repeating **projects** (repeating actions work)
- Calendar events in Forecast, location-based tags, attachments, scripting/automation, TaskPaper import/export

</details>

## Getting started

### Android

1. On your phone, open the [latest release](https://github.com/Chuckworks-Engineering/FocusFlow/releases/latest) and download **`FocusFlow-<version>.apk`**.
2. Open it and allow installing apps from your browser if Android asks.

Updates install over the previous version; your data stays. See [docs/RELEASING.md](docs/RELEASING.md) for details and for building your own signed APK.

### Web

**With Docker Compose** (the web app and the sync server on one address; amd64 and arm64):

```bash
curl -O https://raw.githubusercontent.com/Chuckworks-Engineering/FocusFlow/main/compose.yaml
docker compose up -d     # then open http://<host>:8080
```

See [docs/DOCKER.md](docs/DOCKER.md) for HTTPS (needed for sync in the browser), accounts and updates.

**Or as static files:** the web app is a static site, so you can build it once and host the `dist/` folder anywhere (a static host, a web server, or locally).

```bash
npm install
npm run build:web     # outputs dist/
npx serve dist        # or any static file server
```

Your data stays in that browser (IndexedDB). To use the same data on several devices, set up sync.

To use it like an app (its own window, Start menu or Dock icon), install it from the browser: in Chrome or Edge, the install icon in the address bar or **menu → Install FocusFlow**. Browsers offer this only over HTTPS (or on `localhost`).

### Sync (optional)

Open **Settings → Sync**, choose **WebDAV / Nextcloud** or **FocusFlow server**, and either set up a new sync (you'll get a one-time **recovery key**, so keep it safe) or join an existing one.

- [Running your own FocusFlow sync server](server/README.md): one Docker container, no dependencies.
- [How sync and its encryption work](docs/SYNC_DESIGN.md).

## Documentation

| | |
| --- | --- |
| [User guide (wiki)](https://github.com/Chuckworks-Engineering/FocusFlow/wiki) | How to use FocusFlow, GTD concepts, perspectives and best practices |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Project layout, commands, how the app's rules are defined, Android testing |
| [docs/SYNC_DESIGN.md](docs/SYNC_DESIGN.md) | Sync design, security model and status |
| [docs/RELEASING.md](docs/RELEASING.md) | Building, signing and releasing the Android APK |
| [docs/architecture.html](docs/architecture.html) | Architecture diagram: the app, sync options, the MCP server and CI (open the file in a browser) |
| [server/README.md](server/README.md) | The self-hosted sync server |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release |

## Status

- **[v1.0.0](https://github.com/Chuckworks-Engineering/FocusFlow/releases/tag/v1.0.0)** is the first release (web and Android), and it has been used on a real Android phone.
- **Sync** is built and tested (unit, integration and browser tests, and an Android build) and will be in the next release. It hasn't been tried across real phones yet.
- **Feature ideas and bugs** are tracked in [GitHub issues](https://github.com/Chuckworks-Engineering/FocusFlow/issues).

## Contributing

Bug reports and ideas are welcome. Please use the [issue templates](https://github.com/Chuckworks-Engineering/FocusFlow/issues/new/choose). Questions are welcome in [Discussions](https://github.com/Chuckworks-Engineering/FocusFlow/discussions). If you'd like to work on code, read [CONTRIBUTING.md](CONTRIBUTING.md) first; everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem privately, see [SECURITY.md](SECURITY.md).

## License

FocusFlow is licensed under the [Apache License, Version 2.0](LICENSE). Copyright 2026 smith8ca.

You may use, modify and redistribute it, including commercially. If you redistribute it, modified or not, you must:

- include a copy of the license;
- keep the copyright and attribution notices, including the contents of the [NOTICE](NOTICE) file;
- state that you changed any files you modified.

The license doesn't grant rights to the FocusFlow name or branding (Section 6).
