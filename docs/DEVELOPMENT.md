# Developing FocusFlow

The user-facing overview is in the [README](../README.md) and the [wiki](https://github.com/Chuckworks-Engineering/FocusFlow/wiki). This page is for working on the code. Agent and contributor rules are in [AGENTS.md](../AGENTS.md), and the contribution workflow is in [CONTRIBUTING.md](../CONTRIBUTING.md).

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

## Commands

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

- **Installable APK (recommended):** push a tag like `v1.0.0`, or run the **Android APK** workflow manually, and GitHub Actions builds the APK. See [docs/RELEASING.md](RELEASING.md) for installing it and for setting up your own signing key.
- **Expo Go, for a quick look:** `npx expo start`, then scan the QR code with Expo Go. Local reminders should work there; `blockedPermissions` and the splash/icon config only apply to real builds.
- **EAS (alternative cloud build, needs a free Expo account):** `npm run build:android:apk`.

### On-device checklist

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

## How the rules work (reference)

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

## Documentation and the wiki

- The user guide is written in [`docs/wiki/`](wiki/). The **Publish wiki** workflow (`.github/workflows/publish-wiki.yml`) copies it to the GitHub wiki whenever it changes on `main`, and can be run by hand from the Actions tab. `scripts/publish-wiki.sh` does the same from your machine (`--dry-run` shows the changes first). Edit the files here, not on GitHub: publishing replaces the wiki's pages.
- Screenshots live in `docs/assets/screenshots/` and are copied into the wiki's `images/` when publishing. Retake them when the UI changes visibly.
- `docs/assets/social-preview.png` is the repository's social preview image (Settings → General → Social preview).
- Update [CHANGELOG.md](../CHANGELOG.md) under **Unreleased** as you go.

## Other docs

- [docs/SYNC_DESIGN.md](SYNC_DESIGN.md): sync design, security model and status
- [docs/RELEASING.md](RELEASING.md): building, signing and releasing the Android APK
- [server/README.md](../server/README.md): running the self-hosted sync server
