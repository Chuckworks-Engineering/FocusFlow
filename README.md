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
| **View filters** | Available / Remaining / All per perspective |
| **Quick Entry** | One-line shorthand: `Call Alex #calls ::Quarterly ! @due(fri 3pm) @defer(wed) @est(15m)` |
| **Keyboard (web)** | Q quick entry, N new, Enter edit, Space complete, F flag, arrows, Tab/Shift-Tab indent, Alt-arrows move, 1-7 perspectives, ⌘/Ctrl-Z undo/redo, `?` for the full list |
| **Undo / redo** | For every data change (100 steps) |
| **Storage** | Local-first: IndexedDB on web, AsyncStorage on Android. JSON backup export/import on web |
| **Layout** | Three panes (sidebar, outline, inspector) at ≥ 900 px wide; stack navigation with floating "+" on phones |

### Not built yet (known gaps vs. OmniFocus-class apps)

- **Sync** across devices (the data model is plain JSON with ids and timestamps, ready for a sync layer)
- **Custom perspectives** (user-defined filters, grouping, sorting)
- **Notifications / reminders** for due items
- **Drag-and-drop** reordering (use Tab/Shift-Tab, Alt+↑/↓, or the inspector's Arrange buttons)
- **Focus mode** (limit the whole app to selected projects/folders)
- Multi-select and batch editing
- Repeating **projects** (repeating actions work)
- Calendar events in Forecast, location-based tags, attachments, scripting/automation, TaskPaper import/export
- Backup export/import **on Android** (web only for now)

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
npm test             # domain unit tests
npm run typecheck
npm run build:web    # static export to dist/
```

### Android

Android uses the same codebase. It hasn't been built or run on a device or emulator yet; the build environment used so far had no Android SDK. To try it:

```bash
npx expo start --android            # with Expo Go or an emulator
# or a standalone build via EAS:
npx eas-cli@latest build -p android --profile preview
```

Expect some Android-specific polish work (keyboard handling, back gesture, touch targets) on first run.

## Roadmap (proposed)

1. **Android parity pass**: run on device, fix platform issues, Android export/import, notifications.
2. **Sync**: e.g. a small server or a hosted backend with per-record timestamps and last-writer-wins merging.
3. **Custom perspectives**, Focus mode, multi-select, drag-and-drop.
4. Repeating projects, notifications, calendar overlay in Forecast.
