This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## FocusFlow project notes

See `README.md` for features and rules, and `docs/RELEASING.md` for Android builds.

- Business rules live in `src/domain/` (pure TS, no React/RN imports) and must stay unit-tested: `npm test`.
- All data changes go through `useStore().commit(db => ops.someOp(db, ...))`, so undo/redo and persistence work. Batch actions use the `*Many` ops so a batch is one undo step.
- Sync (`src/domain/sync`): the store stamps every local change automatically by diffing (`recordLocalChanges`), so ops need no sync code. Keep ops deterministic where two devices could do the same thing (e.g. `stableId` for repeat occurrences), place items with `order.ts` (never renumber siblings), and make readers tolerate merged states (missing parents, cycles: `tree.ts`) rather than assuming invariants. The randomized convergence test in `src/domain/sync/__tests__/replica.test.ts` must keep passing.
- Indexes: `useIndex()` respects Focus (use it for anything displayed as a list or count); `useFullIndex()` ignores it (use it for inspectors, pickers and anything opened by id).
- Sync client (`src/sync`): transports implement `SyncTransport`; `engine.ts` is React-free; `controller.ts` holds sync settings (`SYNC_CONFIG_KEY`), status (`useSync`) and auto-sync, and applies remote changes only via `useStore().applyRemote` (clears undo). It calls `persistNow()` before saving the cursor. Compaction lives in `engine.ts`: never delete a sync file this device hasn't merged (the concurrent test in `src/sync/__tests__/engine.test.ts` must keep passing). Crypto goes through `CryptoProvider` (`src/domain/sync/cryptoProviders.ts`); keep every provider byte-identical (`providers.test.ts`) and don't use `atob`/`btoa`/`TextEncoder` in sync code (Hermes): use `bytes.ts`. The local Expo module `modules/focusflow-kdf` (native PBKDF2, Kotlin) is autolinked; changing it needs a new APK. The server lives in `server/` (plain Node ESM, `npm run test:server`).
- Home screen widget (Android): `modules/focusflow-widget` (local Expo module: Kotlin `RemoteViews` + XML resources prefixed `focusflow_widget_`) only draws JSON it's given; what it shows is decided in `src/domain/widget.ts` (`widgetData`: Today, Inbox and Someday lists, tested) and sent by `src/widget/WidgetBridge.tsx`; each widget picks its list with the header tabs (a broadcast to `TodayWidgetProvider`, saved per widget id). Its links (`focusflow://today`, `/inbox`, `/someday`, `/new`, `/task/<id>`) must stay valid routes; keep the provider class name, or placed widgets disappear. Ticking an action in the widget queues its id in the widget's SharedPreferences (and hides it); `applyWidgetCompletions` in the bridge completes queued ids (`ops.completeIds`) on start and on returning to the foreground. Changing the module needs a new APK. The Forecast calendar widget (`CalendarWidgetProvider`, month grid, layouts `focusflow_widget_calendar*`) draws `calendarWidgetData` (`src/domain/calendarWidget.ts`, tested: actions plus events from the Calendar in Forecast settings, last month to 3 months ahead) sent via `setCalendar`; its arrows page months natively (per-widget offset), and a day opens `focusflow://forecast?date=YYYY-MM-DD` (`forecastDayKey`; days past the strip are shown on their own).
- Attachments: records in `db.attachments` (synced; owner = task/project/note; `src/domain/attachments.ts`, tested); bytes per device in `src/attachments/blobStore.ts` (expo-file-system `File`/`Directory`, documents/attachments/<id>) / `.web.ts` (IndexedDB `focusflow-files`); camera via expo-image-picker (`camera.ts`, `.web.ts` none). Files sync as `files/<id>.ffa` (`src/sync/attachmentSync.ts`, run by the controller after each data sync; download on open via `ensureAttachmentFile`). Never delete a file whose record this device hasn't seen; deletion waits 30 days (`attachmentFileFate`). Delete ops call `dropOrphanAttachments`. Every `SyncTransport` implements `listAttachments`; the server allows `files/<id>.ffa`.
- Calendar in Forecast (Android): `src/calendar/deviceCalendar.ts` (expo-calendar, read-only; `.web.ts` is a no-op) and `useCalendarEvents`; placing/formatting events is in `src/domain/calendarEvents.ts` (tested). Settings are per-device prefs (`useStore().calendar`, `PREFS_KEY`); events are never stored or synced. `forecastSections(…, eventDays)` keeps days that only have events; `Outline`'s `sectionExtra` draws them. In Jest, mock `../calendar/deviceCalendar`.
- Overdue: a red Today/Forecast count in the sidebar is its own button that opens `/forecast?date=past` (`forecastDayKey` maps `past` to the Past bucket). Tags cascade from projects and action groups to their open actions via `ops.setTaskTags` / `setProjectTags` / `addTagMany` / `removeTagMany`; use these (not `updateTask`) for user tag edits.
- Menu icons: `useStore().menuIcons` (per-device pref, default on) hides the Sidebar/drawer icons. A custom perspective's `icon` may be `''` (none): render it via `perspectiveIcon()` (`src/ui/perspectiveStyle.ts`), not `toIconName` directly.
- Forecast calendar view: the List/Calendar switch is a per-device pref (`useStore().forecastCalendar`); the month grid is `forecastCalendarMonth` (`src/domain/forecastCalendar.ts`, tested), whose day items come from `calendarDays` (shared with the widget in `calendarWidget.ts`), drawn by `src/ui/components/ForecastCalendar.tsx`. The week starts on the locale's day (`expo-localization` `useCalendars()`, Monday when unknown). A tapped day sets `?date=` and switches to the list; `forecastDayKey` gives `d<n>` for any date (negative for past days), and `forecastDays`/`forecastSections` show a day outside the strip on its own.
- Devices: `db.devices` (synced collection) holds one record per device, written only by that device (`ops.setDevice`; the store creates it on hydrate without an undo step). "Changed on …" in the inspector comes from `lastChange` (newest field stamp) in `replica.ts`.
- Swipe settings (`src/domain/swipe.ts`) are per-device view preferences (`useStore().swipe`, saved under `PREFS_KEY`).
- Web storage persistence: `src/store/persistence.ts` / `.web.ts` (`navigator.storage.persist()`), requested on hydrate and after sync setup; Settings → Data shows the state (`StoragePersistence`).
- Persistence: data under `DB_KEY`, sync metadata under `SYNC_KEY`, and view preferences (focus, view filters) under `PREFS_KEY` (`src/store/storageKeys.ts`). Sync metadata and preferences aren't part of undo or backups.
- Platform files resolved by Metro: `storage.ts` / `storage.web.ts`, `backup.ts` / `backup.web.ts`, `notifications/platform.ts` / `platform.web.ts`, `sync/platformCrypto.ts` / `.web.ts`, `sync/secretStore.ts` / `.web.ts`. Jest transforms `@noble` (ESM-only) via `transformIgnorePatterns` in package.json.
- User CAs (Android): `plugins/withUserCertificates.js` adds `network_security_config.xml` trusting system + user CAs (cleartext off in main, on in debug/debugOptimized for Metro). Self-hosted servers with home-lab CAs need it.
- Unreachable vs failed: `request()` has a timeout (`timeoutFor`: 25 s + upload time) and throws `ServerUnreachable` (a `SyncError`) when there's no response; the controller shows that as phase `offline` (neutral), every other error as `error` (red).
- All Actions tree: `allActionsTree` (domain, tested) returns one section of `group` rows (Inbox/Someday/folder/project headings with counts) and task rows; heading folds are `tree:<key>` ids in `collapsed` (persisted with nav folds). `Outline` draws `group` rows with `TreeGroupRow` and indent guides when `guides` is set (`src/ui/components/TreeRows.tsx`). The Sections/Tree choice is a per-device pref (`useStore().allTree`).
- Network errors: `src/sync/networkErrors.ts` (`unreachableMessage`, tested) explains fetch failures by platform/address; `request()` in `transport.ts` uses it. Only mention CORS for a cross-origin request in a browser.
- Display density (Android): `plugins/withDisplayMetricsFix.js` patches MainActivity to re-read React Native's `DisplayMetricsHolder` with the Activity context (after onCreate, configuration changes and window focus), working around react/react-native#57183 (clipped text on Phone Link/DeX/other displays). Tested against the SDK template in `plugins/__fixtures__/`. Remove once React Native uses the window's density.
- Docker: `Dockerfile` (root) builds the web app (`expo export`, on `$BUILDPLATFORM`) into `nginxinc/nginx-unprivileged` (port 8080) with `docker/nginx.conf.template` (SPA fallback, `/v1/` proxied to `FOCUSFLOW_SYNC_UPSTREAM`, resolved at request time). `compose.yaml` runs web + sync (+ optional Caddy profile) and is pull-only (published images, no `build:`); `compose.build.yaml` adds the builds for working from the repository. `.github/workflows/docker-publish.yml` pushes both images to ghcr.io on `v*` tags (test-builds on PRs). Guide: `docs/DOCKER.md`. Behind a TLS-intercepting proxy, build a scratch copy that adds the proxy's CA (e.g. `--build-context` plus `NODE_EXTRA_CA_CERTS`); the committed Dockerfile must stay free of environment-specific setup.
- Server accounts: the first account comes from `INITIAL_USER`/`INITIAL_PASSWORD(_FILE)` on `serve` (`ensureInitialUser`, never overwrites; compose maps `FOCUSFLOW_USER`/`FOCUSFLOW_PASSWORD`). Signed-in users manage their own account via `/v1/account` (devices by hash-prefix id, sign out, change password with optional sign-out of others), used by `ServerAccount` in `src/sync/serverClient.ts` and the Account card on the Sync screen. The CLI stays for other accounts and recovery.
- Branches: `main` (default, released code; release tags live here), `develop` (integration; feature PRs target it), short-lived feature branches from `develop` (auto-deleted on merge). Both `main` and `develop` are protected (PRs only). Releases are a `develop` → `main` PR merged with a merge commit, then a tag on `main`. Details in `CONTRIBUTING.md` (Branches) and `docs/RELEASING.md`.
- Repository home: `github.com/Chuckworks-Engineering/FocusFlow` (images `ghcr.io/chuckworks-engineering/…`). The Android application id `com.smith8ca.focusflow`, the Kotlin packages `com.smith8ca.focusflow.*` and the widget provider/action names keep the old owner on purpose: changing them would make a separate app (no updates over the installed one) and remove placed widgets.
- Public repository: keep personal data (names, email addresses, home server names, private URLs such as AI session links or links to personal Notion/Drive pages and trackers) out of commits, commit messages, tags, test fixtures, screenshots and this file; personal workflow instructions belong in the maintainer's own agent settings, not in the repository; use `example.com` addresses and neutral names like `alex`.
- Feature requests that can't be done right away go into GitHub issues.
- User docs: the wiki source is `docs/wiki/` (published by `scripts/publish-wiki.sh`); keep it in step with behaviour changes, and add user-visible changes to `CHANGELOG.md` under Unreleased.
- Tests: `npm run test:domain` (vitest: `src/domain/**/*.test.ts` incl. `src/domain/sync`, `src/sync/**/*.test.ts` incl. WebDAV and server integration, `plugins/**/*.test.js`), `npm run test:server` (node --test) and `npm run test:android` (jest-expo/android: `src/**/*.native.test.tsx`; `expo-notifications` is mocked by `test/mockNotifications.js`). In @testing-library/react-native v14, `fireEvent` is async, and state changes outside events should be wrapped in `await act(async () => …)`: synchronous `act` doesn't flush. `renderRouter` runs on fake timers: to let a timeout fire (debounced saves, auto-sync), use `await act(async () => { jest.advanceTimersByTime(ms); })`, not a real `setTimeout` wait (it never resolves).
- Gestures: swipe rows (`SwipeableTaskRow.tsx`, `.web.tsx` is a no-op) use gesture-handler's `ReanimatedSwipeable`; drag-and-drop (`src/ui/dnd/DragReorder.tsx`) uses a v3 pan with JS callbacks and measures rows when a drag starts; what a drop means is in `src/domain/dragDrop.ts` (tested), applied with `moveTaskTo` / `moveProjectTo` / `moveFolderTo`. In Jest, the swipeable is replaced by `test/mockSwipeable.js` (props recorded by testID) and Reanimated by `test/mockReanimated.js`.
- Dictation (`src/ui/voice/`): `useDictation` wraps `expo-speech-recognition` (a community package, not an Expo module; its config plugin in app.json adds RECORD_AUDIO and speech-service package visibility). Only the field that started listening gets results (module-level owner). Text joining is in `src/domain/dictation.ts` (tested). In Jest the package is replaced by `test/mockSpeech.js` (`mockSpeech.emit('result', …)`).
- Web keyboard shortcuts (`src/ui/components/Shortcuts.tsx`) listen in the capture phase, so Space/Enter on a focused task row isn't swallowed by React Native Web's press handling.
- Network: if docs.expo.dev / api.expo.dev are blocked, verify APIs against the installed packages' `.d.ts` files and source instead of memory, and use `EXPO_OFFLINE=1 npx expo install <pkg>` (the SDK's bundled version table).
- Run `npm run lint`, `npm test`, `npm run typecheck`, and `npm run build:web` before declaring work done. Lint includes React's compiler-era hook rules: no setState in effects for syncing props (use `src/ui/useResettable.ts`), no refs or `Date.now()` during render.
