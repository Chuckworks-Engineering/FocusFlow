# FocusFlow

A cross-platform GTD-style task manager, inspired by the workflow of apps like OmniFocus but with its own visual identity. Built with **Expo + React Native + React Native Web**, so one TypeScript codebase targets the **web** and **Android**, with iOS possible later.

## Status: pre-1.0 (web and Android)

Everything below is implemented. **Web** has been checked end to end in a browser at desktop and phone widths, in light and dark. **Android** is checked by rendering every screen in an Android test environment, by compiling the Android bundle, and by GitHub Actions building an installable APK. **It has not yet been run on a real Android device**: see the [on-device checklist](#on-device-checklist).

| Area | What works |
| --- | --- |
| **Inbox** | Capture, inline outline editing, sort into projects later; a "Process" flow that walks through the Inbox one item at a time (move to a project, tags, dates, flag, complete, delete or keep), offered by a dismissible banner |
| **Projects** | Folders (nested), parallel / sequential / single-action projects, status (active, on hold, completed, dropped), nested action groups with their own parallel/sequential ordering, "complete with last action" |
| **Tags** | Nested tags; on-hold/dropped tags make their actions unavailable; Untagged list |
| **Dates** | Defer and due dates with natural-language input (`tomorrow 5pm`, `fri`, `3d`, `dec 24`, `next tue at 9:30am`); due/defer dates and flags are inherited from containers; overdue / due-soon colouring |
| **Repeats** | Repeat every N (fixed), defer again N after completion, due again N after completion (days/weeks/months/years) |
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
| **Keyboard (web)** | Q quick entry, N / Shift+N new action / sub-action, Enter edit, Space complete, F flag, Shift+F focus, ↑/↓ select (Shift extends), Ctrl/⌘-A select all, Tab/Shift-Tab indent, Alt+↑/↓ move, Delete, 1–7 perspectives, `/` search, I inspector, Esc, Ctrl/⌘-Z / Shift-Z undo/redo, `?` for the full list |
| **Undo / redo** | Every data change, up to 100 steps; Android gets an Undo snackbar after completing or deleting |
| **Settings** | Theme (system/light/dark), "due soon" window, default due/defer times, default review interval, reminders, backup export/import, load sample data, erase all data |
| **Sync** | Keep devices in step through a **WebDAV folder (e.g. Nextcloud)** or a **self-hosted FocusFlow server** ([`server/`](server/README.md)). **End-to-end encrypted**: a sync passphrase (plus a one-time recovery key) encrypts everything on the device, so the server only stores scrambled data. Syncs on open, after edits and every minute; per-field merging keeps both devices' edits. Old change files are compacted into snapshots automatically. Web and Android (Android sign-in secrets in secure storage) |
| **Storage** | Local-first: IndexedDB on web, AsyncStorage on Android. JSON backup export/import on both: a file download/upload on web, the system share sheet and file picker on Android |
| **Layout** | Wide (≥ 900 px): three panes (sidebar, outline, inspector). Phones: a bottom tab bar (Inbox, Forecast, Flagged, Projects, More), a ☰ drawer with every perspective, the library, Focus and Settings, a top bar with ☰ or ←, and a floating "+". Lists are grouped in rounded cards, and each row has a "⋯" menu with the same actions as multi-select |

### Not built yet (known gaps vs. OmniFocus-class apps)

- **Drag-and-drop** reordering (use Tab/Shift-Tab, Alt+↑/↓, or the inspector's Arrange buttons)
- Reminders **on web**, recurring "daily summary" notifications, and per-action custom reminder times
- Repeating **projects** (repeating actions work)
- Calendar events in Forecast, location-based tags, attachments, scripting/automation, TaskPaper import/export

## How the rules work

These are FocusFlow's own definitions. Each lives in a pure, unit-tested module in `src/domain/`.

### Availability (`status.ts`)

- An action is **blocked** if its own or an inherited defer date is in the future, its project is on hold, **any** of its tags (or a parent tag) is on hold or dropped, an earlier sibling is still remaining in a sequential container, or its parent is blocked.
- An **action group** (a task with remaining children) is a container, not an action. It doesn't count as available itself.
- The effective **due date** is the earliest of the task's own and its containers'. A **flag** on a project or parent flags everything inside it.
- **Repeats** create the next occurrence when you complete the current one. The completed copy stays in Completed.

### Custom perspectives (`customPerspectives.ts`)

- Perspectives list **actions**: tasks without remaining sub-tasks.
- **Availability** is applied first. *First available* means each project's next action, plus available Inbox actions.
- **Tag** conditions include sub-tags, and **folder** conditions include everything inside sub-folders.
- **Due and defer** conditions use inherited dates, like Forecast. "Within the next N days" runs from the start of today; "within the last N days" runs up to now.
- An empty condition group matches everything.
- Grouping by tag lists an action under each of its tags; counts still count it once.
- Deleting a tag, project or folder removes it from any perspective conditions that referenced it.

### Focus (`focus.ts`)

- A project is in focus if it's listed or sits inside a listed folder (at any depth). Actions follow their project, and Inbox actions stay visible unless "Keep showing the Inbox" is off.
- Focus applies to what's **displayed**, through a filtered copy of the data that every screen reads. Edits always go to the full data.
- The inspector and pickers ignore focus, so you can still move an action to a project outside it, and reminders still fire for everything.
- A project opened directly (from a reminder, say) shows even when it's outside the focus, with a note.
- Focus is a view preference, saved separately from your data: it's restored on restart, isn't part of undo, and isn't in backups. Deleted projects or folders drop out of the focus, and a focus with nothing left in it switches off.

### Reminders (`reminders.ts`, applied to the OS by `src/notifications/`)

- Actions remind on their **own** due date. A project with a due date gets one reminder of its own; its actions don't each inherit it, which would fire a burst at once.
- Completed or dropped items, and items paused by an on-hold project or tag, never remind. Deferred or sequentially blocked actions still remind about their due date.
- The soonest 60 reminders within 30 days are scheduled. The plan is recomputed after every change and whenever the app comes to the foreground, and only the differences are sent to the OS.
- Without Android's exact-alarm permission, Android may deliver a reminder a few minutes late. Settings offers a button to grant it.

### Batch actions (`ops.ts`)

- Complete and Flag toggle: if everything selected is already done (or flagged), they undo it instead.
- Moving or deleting a parent action takes its sub-actions with it.
- Repeating actions in a batch each schedule their next occurrence.

## Project layout

```
src/
  app/              Expo Router routes (file-based): perspectives, project/[id], tag/[id], task/[id],
                    perspective/[id], perspective-edit/[id], settings, sync…
  domain/           Pure TypeScript, no React: model, availability engine, ops (incl. batch),
                    perspectives, custom perspectives, focus, reminders planner, ordering,
                    date & quick-entry parsing; sync/ (clocks, change capture, merge, encryption).
                    Unit tests in __tests__ folders (vitest)
  store/            zustand store (undo/redo, selection, focus), persistence: storage.ts (AsyncStorage)
                    / storage.web.ts (IndexedDB), data and preferences under separate keys; sample data
  sync/             Sync client: transports (WebDAV, FocusFlow server), engine (incl. compaction), controller
                    (auto-sync), platform crypto and secret storage
  notifications/    expo-notifications scheduling and response handling (platform.web.ts is a no-op)
  ui/               Theme, primitives, components (outline rows, inspector, quick entry, sidebar,
                    selection bar, focus picker, perspective editor…), backup.ts / backup.web.ts
  __tests__/        Android render tests (*.native.test.tsx, jest-expo/android)
test/               Jest mocks (expo-notifications)
plugins/            Expo config plugin for release signing (+ its vitest test)
modules/            Local Expo module: native PBKDF2 for sync encryption on Android
server/             Self-hosted FocusFlow sync server (Node, no dependencies, Dockerfile)
docs/RELEASING.md   Building, releasing and installing the Android APK
.github/workflows/  Android APK build and release workflow
```

## Development

```bash
npm install
npm run web           # dev server for the browser
npm test              # all tests: vitest (domain, sync client, plugin), the sync server, and jest-expo (Android)
npm run test:domain   # vitest only
npm run test:server   # sync server only (node --test)
npm run test:android  # jest-expo only
npm run lint
npm run typecheck
npm run build:web     # static export to dist/
```

### Android

Android uses the same codebase. Android-specific additions: long-press selection mode with a bottom action bar, an Undo snackbar, Material ripple feedback, native confirmation dialogs, backup export through the system share sheet and import through the system file picker, edge-to-edge dialogs, reminders, FocusFlow launcher/adaptive/themed icons, light and dark splash screens, and a trimmed permission list.

**How it's verified without a device:** `npm run test:android` renders every route with the `jest-expo/android` preset (Platform.OS = android, native-module mocks, phone-sized window). It exercises completion, quick entry, selection mode and batch actions, Undo, confirmation dialogs, reminders scheduling against a fake notification scheduler, custom perspectives and focus. `npx expo export --platform android` checks the Hermes bundle compiles, and the GitHub Actions workflow builds a real APK.

**Getting it onto a phone:**

- **Installable APK (recommended):** push a tag like `v1.0.0`, or run the **Android APK** workflow manually, and GitHub Actions builds the APK. See [docs/RELEASING.md](docs/RELEASING.md) for installing it and for setting up your own signing key.
- **Expo Go, for a quick look:** `npx expo start`, then scan the QR code with Expo Go. Local reminders should work there; `blockedPermissions` and the splash/icon config only apply to real builds.
- **EAS (alternative cloud build, needs a free Expo account):** `npm run build:android:apk`.

#### On-device checklist

These couldn't be verified without a device:

- [ ] Keyboard doesn't cover the inspector fields, inline title editing or Quick Entry (edge-to-edge + `adjustResize`)
- [ ] Return key on the inline editor creates the next action and the keyboard stays up
- [ ] System back closes dialogs, the drawer and the "⋯"/"More" sheets, leaves selection mode, returns from action details, and exits from the Inbox
- [ ] Blocked actions show a dashed checkbox ring (Android dashed borders with radius)
- [ ] Ripple and long-press (350 ms) feel right; long-press enters selection mode
- [ ] Export backup → share sheet → save to Files/Drive; Import backup → pick that file
- [ ] Icons (Ionicons font) load in a release build; launcher, themed (monochrome) icon and splash look right
- [ ] Dark mode follows the system setting
- [ ] Tablets/foldables at ≥ 900 dp switch to the three-pane layout
- [ ] Scrolling stays smooth with a few hundred actions
- [ ] Reminders: enabling asks for notification permission (Android 13+); a reminder fires at the due time with the app closed and after a reboot; **Complete** and **Snooze** work from the notification; tapping opens the action; "Allow precise timing" opens the Alarms & reminders screen

## Roadmap (proposed)

Done so far: core GTD (web), the Android parity pass (touch idioms, backups, icons, reminders, APK builds), custom perspectives, Focus mode, multi-select, the phone layout, and end-to-end encrypted sync on web and Android.

1. **Run the on-device checklist** on a real Android phone and fix what turns up.
2. **Drag-and-drop** reordering (needs a gesture library and on-device testing).
3. **Try sync on real phones** (two phones plus the web app). See [docs/SYNC_DESIGN.md](docs/SYNC_DESIGN.md).

Feature requests and ideas are tracked as [GitHub issues](https://github.com/smith8ca/FocusFlow/issues).
4. Repeating projects, calendar overlay in Forecast, reminders on web.

## License

FocusFlow is licensed under the [Apache License, Version 2.0](LICENSE). Copyright 2026 smith8ca.

You may use, modify and redistribute it, including commercially. If you redistribute it, modified or not, you must:

- include a copy of the license;
- keep the copyright and attribution notices, including the contents of the [NOTICE](NOTICE) file;
- state that you changed any files you modified.

The license doesn't grant rights to the FocusFlow name or branding (Section 6).
