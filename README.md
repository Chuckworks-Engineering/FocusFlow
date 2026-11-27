# FocusFlow

A cross-platform GTD-style task manager, inspired by the workflow of apps like OmniFocus but with its own visual identity. Built with **Expo + React Native + React Native Web**, so one TypeScript codebase targets the **web** (first) and **Android** (next), with iOS possible later.

## Status: v0.1 (web milestone, "Core GTD")

Implemented and verified in a browser (desktop and phone widths, light and dark):

| Area | What works |
| --- | --- |
| **Inbox** | Capture, inline outline editing, sort into projects later |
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
| **Multi-select** | Phones: long-press to enter selection mode, tap to add/remove, a bottom bar with Complete / Flag / Due today / More (dates, move, add/remove tags, drop, delete). Web: Ctrl/⌘-click, Shift-click ranges, Ctrl/⌘-A, Shift+↑/↓; the inspector shows batch actions; Space / F / Delete act on the whole selection. Every batch action is one undo step |
| **View filters** | Available / Remaining / All per perspective |
| **Quick Entry** | One-line shorthand: `Call Alex #calls ::Quarterly ! @due(fri 3pm) @defer(wed) @est(15m)` |
| **Keyboard (web)** | Q quick entry, N new, Enter edit, Space complete, F flag, arrows, Tab/Shift-Tab indent, Alt-arrows move, 1-7 perspectives, ⌘/Ctrl-Z undo/redo, `?` for the full list |
| **Undo / redo** | For every data change (100 steps) |
| **Reminders (Android)** | Local notifications at the due time, optionally 15 min / 1 h / 1 day before, and when a deferred action becomes available; **Complete** and **Snooze 1 hour** buttons; tapping opens the action. Off by default (Settings → Reminders). Optional precise timing via Android's "Alarms & reminders" permission. Not available on web |
| **Storage** | Local-first: IndexedDB on web, AsyncStorage on Android. JSON backup export/import on web |
| **Layout** | Three panes (sidebar, outline, inspector) at ≥ 900 px wide; stack navigation with floating "+" on phones |

### Not built yet (known gaps vs. OmniFocus-class apps)

- **Sync** across devices (the data model is plain JSON with ids and timestamps, ready for a sync layer)
- Reminders **on web**, recurring "daily summary" notifications, and per-action custom reminder times
- **Drag-and-drop** reordering (use Tab/Shift-Tab, Alt+↑/↓, or the inspector's Arrange buttons)
- Repeating **projects** (repeating actions work)
- Calendar events in Forecast, location-based tags, attachments, scripting/automation, TaskPaper import/export

## Reminder rules

Implemented in `src/domain/reminders.ts` (pure, unit-tested); `src/notifications/` applies the plan to the OS.

- Actions remind on their **own** due date. A project with a due date gets one reminder of its own; its actions don't each inherit it, which would fire a burst at once.
- Completed or dropped items, and items paused by an on-hold project or tag, never remind. Deferred or sequentially blocked actions still remind about their due date.
- The soonest 60 reminders within 30 days are scheduled. The plan is recomputed after every change and whenever the app comes to the foreground, and only the differences are sent to the OS.
- Without Android's exact-alarm permission, Android may deliver a reminder a few minutes late. Settings offers a button to grant it.

## Custom perspective rules

Implemented in `src/domain/customPerspectives.ts` (pure, unit-tested). These are FocusFlow's own definitions:

- Perspectives list **actions**: tasks without remaining sub-tasks.
- **Availability** is applied first. *First available* means each project's next action, plus available Inbox actions.
- **Tag** conditions include sub-tags, and **folder** conditions include everything inside sub-folders.
- **Due and defer** conditions use inherited dates, like Forecast. "Within the next N days" runs from the start of today; "within the last N days" runs up to now.
- An empty condition group matches everything.
- Grouping by tag lists an action under each of its tags; counts still count it once.
- Deleting a tag, project or folder removes it from any perspective conditions that referenced it.

## Focus rules

Implemented in `src/domain/focus.ts` (pure, unit-tested):

- A project is in focus if it's listed or sits inside a listed folder (at any depth). Actions follow their project, and Inbox actions stay visible unless "Keep showing the Inbox" is off.
- Focus applies to what's **displayed**, through a filtered copy of the data that every screen reads. Edits always go to the full data.
- The inspector and pickers ignore focus, so you can still move an action to a project outside it, and reminders still fire for everything.
- A project opened directly (from a reminder, say) shows even when it's outside the focus, with a note.
- Focus is a view preference, saved separately from your data: it's restored on restart, isn't part of undo, and isn't in backups. Deleted projects or folders drop out of the focus, and a focus with nothing left in it switches off.

## Rules of the availability engine

These are FocusFlow's own definitions, implemented in `src/domain/status.ts` and covered by unit tests:

- An action is **blocked** if its own or an inherited defer date is in the future, its project is on hold, **any** of its tags (or a parent tag) is on hold or dropped, an earlier sibling is still remaining in a sequential container, or its parent is blocked.
- An **action group** (a task with remaining children) is a container, not an action. It doesn't count as available itself.
- The effective **due date** is the earliest of the task's own and its containers'. A **flag** on a project or parent flags everything inside it.
- **Repeats** create the next occurrence when you complete the current one. The completed copy stays in Completed.

## Project layout

```
src/
  domain/        Pure TypeScript: no React. Model, availability engine, ops, perspectives,
                 date & quick-entry parsing. Unit-tested (vitest).
  store/         zustand store (undo/redo, persistence), platform storage adapters
                 (storage.ts = native AsyncStorage, storage.web.ts = IndexedDB), sample data
  ui/            Theme, primitives, components (outline rows, inspector, quick entry, sidebar…)
  app/           Expo Router routes (file-based): perspectives, project/[id], tag/[id], task/[id]…
```

## Development

```bash
npm install
npm run web          # dev server for the browser
npm test             # domain unit tests (vitest) + Android render tests (jest-expo)
npm run lint
npm run typecheck
npm run build:web    # static export to dist/
```

### Android

Android uses the same codebase. Android-specific additions so far: long-press selection mode with a bottom action bar, an Undo snackbar after completing or deleting, Material ripple feedback, native confirmation dialogs, backup export through the system share sheet and import through the system file picker, edge-to-edge dialogs, FocusFlow launcher/adaptive/themed icons, light and dark splash screens, and a trimmed permission list.

**How it's verified without a device:** `npm run test:android` renders every route with the `jest-expo/android` preset (Platform.OS = android, native-module mocks, phone-sized window) and exercises completion, quick entry, the long-press menu, Undo and confirmation dialogs. `npx expo export --platform android` checks the Hermes bundle compiles, and `npx expo prebuild -p android` was used to inspect the generated manifest and resources.

**It has not yet been run on a real device or emulator.** To try it:

```bash
npx expo start              # then scan the QR code with Expo Go on your phone
# or build an installable APK in the cloud (needs a free Expo account):
npm run build:android:apk   # EAS "preview" profile -> .apk download link
```

`blockedPermissions` and the splash/icon config only take effect in real builds, not in Expo Go.

**Installable APKs from GitHub:** push a tag like `v1.0.0` (or run the **Android APK** workflow manually) and GitHub Actions builds an APK and attaches it to a GitHub Release. See [docs/RELEASING.md](docs/RELEASING.md) for installing it on your phone and setting up your own signing key.

#### On-device checklist (couldn't be verified here)

- [ ] Keyboard doesn't cover the inspector fields, inline title editing or Quick Entry (edge-to-edge + `adjustResize`)
- [ ] Return key on the inline editor creates the next action and the keyboard stays up
- [ ] System back closes the action menu / dialogs, returns from action details, exits from Home
- [ ] Blocked actions show a dashed checkbox ring (Android dashed borders with radius)
- [ ] Ripple and long-press (350 ms) feel right; long-press enters selection mode, system back leaves it
- [ ] Export backup → share sheet → save to Files/Drive; Import backup → pick that file
- [ ] Icons (Ionicons font) load in a release build; launcher, themed (monochrome) icon and splash look right
- [ ] Dark mode follows the system setting
- [ ] Tablets/foldables at ≥ 900 dp switch to the three-pane layout
- [ ] Scrolling stays smooth with a few hundred actions
- [ ] Reminders: enabling asks for notification permission (Android 13+); a reminder fires at the due time with the app closed and after a reboot; **Complete** and **Snooze** work from the notification; tapping opens the action; "Allow precise timing" opens the Alarms & reminders screen

## Roadmap (proposed)

1. **Android parity pass**: ~~export/import, touch idioms, icons, config~~ done; ~~due-date notifications~~ done; still to do: run the on-device checklist above.
2. **Sync**: e.g. a small server or a hosted backend with per-record timestamps and last-writer-wins merging.
3. ~~Custom perspectives~~, ~~Focus mode~~ and ~~multi-select~~ done. Next: drag-and-drop.
4. Repeating projects, notifications, calendar overlay in Forecast.
