# Changelog

Notable changes to FocusFlow. Versions follow [semantic versioning](https://semver.org/); the format is loosely based on [Keep a Changelog](https://keepachangelog.com/).

## 3.8.0 — 2026-12-28

### Added
- **Dashboard counts (FocusFlow server):** show your Today, Overdue and Flagged counts on a dashboard such as Homepage. Turn it on in **Sync → Account → Dashboard counts**. It's opt-in: with it on, your devices also send these three numbers to the server unencrypted, and the dashboard reads them with a read-only token. Needs the updated sync server. See the wiki's *Sync → Dashboard counts*.

## 3.7.0 — 2026-12-27

### Added
- **Prerequisites:** an action can wait for other actions, in any project. In its details, **Waits for** lists what it needs and **Needed for** lists what needs it; adding a link on either side shows it on both. A waiting action isn't available until its prerequisites are completed or dropped, and its row says *Waiting for …*. See the wiki's *Concepts → Prerequisites*.

## 3.6.0 — 2026-12-23

### Added
- **Pick dates from a calendar:** the Due and Defer until fields in an action's or project's details have a calendar button. Tap a day to set the date; it keeps the time the date already had, or uses the default time from Settings.
- **Places:** a tag or an action can have a place (a name, an address and, when known, map coordinates): type it, paste coordinates, or use your current location. **Open in maps** shows it in Google Maps. The new **Nearby** perspective lists available actions by place, nearest first, using your location only while the app is open. On Android, addresses are looked up automatically. Android needs the new APK (it adds location access). See the wiki's *Concepts → Places*.
- **Arrival reminders (Android):** turn on **Remind me when I arrive** for a place, and FocusFlow notifies you of the available actions there when you get within about 150 m. It needs location access “Allow all the time” (FocusFlow explains and opens the setting). A place reminds at most once an hour. See the wiki's *Concepts → Places*.

## 3.5.0 — 2026-12-16

### Added
- **Install the web app:** the web app now has a web app manifest and icons, so Chrome and Edge offer **Install FocusFlow** (address bar or browser menu) to run it in its own window with a Start menu or Dock icon. It needs HTTPS (or `localhost`). Installing it doesn't make it work offline.
- **MCP server download:** each release now includes the AI assistant server as one file, `focusflow-mcp-<version>.mjs` (with a SHA-256 checksum). Download it and run it with Node.js 20 or newer: no copy of the repository or build needed. See the wiki's *AI assistants (MCP)* page.

### Fixed
- **MCP server:** building it failed with “Could not resolve "@noble/ciphers/aes.js"” unless the app's dependencies were installed at the repository root too. It now builds with just `npm ci` and `npm run build` in `mcp/`, as the wiki describes.

## 3.4.1 — 2026-12-06

### Fixed
- The Android APK for 3.4.0 wasn't published: the release build stopped at a lint check on the MCP server's build script. 3.4.1 contains the same app changes as 3.4.0 (the 3.4.0 Docker images were published).

### Added
- An architecture diagram of the app, sync, the MCP server and the release builds: `docs/architecture.html` (open it in a browser).

## 3.4.0 — 2026-12-06

### Added
- **AI assistants (MCP):** a small MCP server (`mcp/`) lets an assistant such as Claude read your views, perspectives, projects and tags, and add, complete, change, tag and move actions, create projects and mark reviews. It runs on your computer and joins sync as its own device, so data stays end-to-end encrypted; it can't delete anything, and a read-only mode offers only the reading tools. Setup keeps a revocable device sign-in and never saves your password or passphrase. See the wiki's *AI assistants (MCP)* page.
- **Repeat on chosen days of the week:** with a weekly repeat, pick the days in the action's details (e.g. **Sun**, **Tue** and **Fri** for every Sunday, Tuesday and Friday). Works with Every, Defer again and Due again, and with every 2 or more weeks. Devices on older versions treat it as a plain weekly repeat, so update them all.

### Changed
- Quick Entry's adding logic moved into the shared domain code (no change in behaviour).

## 3.3.0 — 2026-12-05

### Added
- **Overdue actions in one tap:** when the count next to **Today** or **Forecast** in the menu is red (something is overdue), tapping the number opens Forecast's **Past**, which lists every overdue action. Links can open it too (`focusflow://forecast?date=past`).
- An **Overdue** perspective (Status: Overdue, grouped by project) is part of the sample data; the wiki shows how to create it.
- **Icons in the menu** switch (Settings → Appearance): turn it off for a text-only side menu. Per device.
- Custom perspectives can have **no icon** (**None** in the editor), and new ones start with a plain **list** icon instead of the telescope.

### Changed
- **Tags cascade to the actions inside.** Adding a tag to a project or an action group adds it to every open action in it (at any depth); removing it from the parent removes it from them too. Each action can still drop the tag on its own, and completed or dropped actions are left as they were. New actions created inside a project or group start with its tags. Adding a tag the parent already has (Add tag… in the selection bar) fills it in on the actions that lack it.

## 3.2.0 — 2026-12-04

### Added
- **Paste a list into Quick Entry.** Paste several lines and each becomes an action, with its own shorthand, in one step: the button says how many, and one undo takes the whole paste back. List markers (`- `, `* `, `1. `, `- [ ] `) are dropped, blank lines are skipped, and a line with no title left is ignored.

## 3.1.0 — 2026-12-04

### Added
- **Calendar view in Forecast:** a **List / Calendar** switch shows a month grid, where each day lists its first few actions and calendar events (with "+N" for the rest). Arrows move to any month; tap a day to open the list at that day. The week starts on your region's first day, and the choice is remembered per device. Needs the new APK.

### Changed
- **Forecast opened at a past day** (from the calendar view or the widget) lists only what was due that day, as its own entry after **Past**, instead of everything overdue.

## 3.0.0 — 2026-12-04

### Changed
- **FocusFlow moved to the `Chuckworks-Engineering` GitHub organization:** the repository is now `github.com/Chuckworks-Engineering/FocusFlow` (old links redirect), and Docker images are published (from 2.8.0 on) as `ghcr.io/chuckworks-engineering/focusflow-web` and `ghcr.io/chuckworks-engineering/focusflow-sync`. If you run your own `compose.yaml`, update the two `image:` lines (see docs/DOCKER.md). The Android app is unchanged: updates install over the existing app as before.

## 2.8.1 — 2026-12-04

No changes: the v2.8.1 tag was created on the 2.8.0 code, so 2.8.1 is the same as 2.8.0. The organization move planned for it is in 3.0.0.

## 2.8.0 — 2026-12-04

### Added
- **Forecast calendar widget (Android):** a month grid for the home screen, showing each day's due, overdue and starting actions and, when Calendar in Forecast is on, your calendar events (from the calendars chosen there). Arrows move between months (last month to three months ahead); tap a day to open Forecast at that day. Needs the new APK.
- **Forecast opens at a date** from a `focusflow://forecast?date=YYYY-MM-DD` link (used by the widget). A day beyond the day strip gets its own entry at the end of the strip.

## 2.7.0 — 2026-12-02

### Added
- **Someday tab in the Android widget**, next to Today and Inbox: the actions tagged Someday, with their project, ready to tick off. Tap it again to open Someday in the app. Needs the new APK; until the app has run once after updating, the tab shows as empty.

### Changed
- **Web: asks the browser to keep FocusFlow's data.** By default a browser may clear a site's storage (your actions and sync settings) to free up space. FocusFlow now asks for persistent storage when it starts and when you set up sync, and **Settings → Data** shows whether this browser keeps the data, with a button to ask again. It doesn't override a browser setting that clears site data on close, and each address (http/https, IP or name) has its own storage.

## 2.6.0 — 2026-12-02

No changes: the v2.6.0 tag was created on the 2.5.0 code, so 2.6.0 is the same as 2.5.0. The Someday widget tab planned for it is in 2.7.0.

## 2.5.0 — 2026-12-01

### Added
- **All Actions as a tree:** a **Sections / Tree** switch shows everything as one nested list (Inbox, Someday, folders → sub-folders → projects → actions → sub-actions) with action counts, indent guides and foldable headings, plus Fold all / Unfold all. The filter box still works and unfolds matching branches. The choice and the folds are remembered on each device.

### Changed
- **Offline is not an error:** when the sync server can't be reached (for example a home server while you're away), Sync shows a neutral **Offline – will sync when the server is reachable** instead of a red "Failed", and keeps your changes for the next sync. Real problems (a wrong password, a full server) are still shown in red.
- **Sync gives up on a silent server after about 25 seconds** (longer for large attachment uploads), instead of waiting for the system's own timeout.

## 2.4.0 — 2026-11-30

### Fixed
- **Android: servers with your own certificate.** The app now trusts certificate authorities you installed on the phone (as Chrome does), so a self-hosted sync server or WebDAV with a home-lab CA works. Plain `http://` stays blocked.
- **Clearer "couldn't reach the server" messages:** CORS is only mentioned in a browser for a server on another address. Otherwise the message names the likely cause: `http://` on an HTTPS page or in the Android app, an invalid address, a proxy that can't reach the sync service (502/503/504), or a certificate the app doesn't trust.

### Changed
- **Sync setup on the web:** choosing **FocusFlow server** fills in the address you opened FocusFlow at, which is the right one for the Docker setup.

## 2.3.0 — 2026-11-30

### Added
- **Account management in the app** (FocusFlow server): Sync → Account lists the devices signed in to your account, signs any of them out, and changes the account password (optionally signing out your other devices).
- **No commands to create the first account:** set `FOCUSFLOW_USER` and `FOCUSFLOW_PASSWORD` in `.env` and the sync server creates that account on first start (`INITIAL_USER` / `INITIAL_PASSWORD` / `INITIAL_PASSWORD_FILE` outside Compose). An existing account is never changed.

### Changed
- **Docker:** `compose.yaml` is now pull-only: download that one file and run `docker compose up -d`, with no copy of the repository needed. To build the images from the repository, add `compose.build.yaml` (`docker compose -f compose.yaml -f compose.build.yaml up -d --build`).

## 2.2.0 — 2026-11-29

### Added
- **Docker Compose:** the web app is published as a container image (`ghcr.io/smith8ca/focusflow-web`, nginx), next to the sync server (`ghcr.io/smith8ca/focusflow-sync`), for amd64 and arm64. `compose.yaml` runs both on one address: the web container forwards `/v1/` to the sync server, so no CORS setup is needed. Optional automatic HTTPS with Caddy (`--profile https`). See docs/DOCKER.md.
- **Sync server:** `TRUST_PROXY=1` takes the client's address from the proxy, so failed sign-ins are limited per client behind a reverse proxy.

### Fixed
- **Android on other screens** (Windows Phone Link, Samsung DeX, external monitors): text and icons were clipped because React Native measured them for the phone's own screen density. FocusFlow now uses the density of the screen it's shown on.

## 2.1.0 — 2026-11-29

### Changed
- **Faster with large lists:** the sidebar, the open view, the details pane, the widget and reminders now share one computation of what's available after each change, instead of each repeating it; per-task status work is also cheaper (tags, projects and parent links are looked up once per change).

### Fixed
- An attachment the sync server refuses as too large is no longer read and encrypted again on every sync; the Sync screen keeps saying which file couldn't be uploaded.

## 2.0.0 — 2026-11-29

### Added
- **Attachments:** add files (photos, PDFs, anything up to 10 MB) to actions, projects and notes, or take a photo with the camera (Android). Tap to open, ⋯ to rename or remove. Actions with attachments show a paperclip. With sync on, files are encrypted and uploaded to your sync folder; other devices download a file when you open it. Removed files are kept 30 days before they're deleted.
- **Calendar events in Forecast** (Android): turn on in Settings → Calendar in Forecast and choose calendars. Each day shows its events (time, title, location) above its actions, and the day strip marks days with events. Read-only: nothing is changed, stored or synced.

### Changed
- **FocusFlow sync server:** stores attachment files (`/v1/list/files`, `/v1/files/files/<id>.ffa`). Update your server to sync attachments; older servers keep syncing everything else.

## 1.8.0 — 2026-11-29

### Added
- **All Actions** view: every action in one place (the Inbox, then each project, including on-hold, completed and dropped ones), with a filter box, to find actions filed in the wrong place.
- **Put a project on hold (or resume it) from its ⋯ menu**, on the project screen and in the library (sidebar and phone menu), instead of opening Project info.
- **Select several projects** on the Projects screen (long-press, or Select) and put them on hold, resume, complete, mark reviewed or move them to a folder at once.
- **Hold or resume a whole folder** from its ⋯ menu (sub-folders included).

### Changed
- **Someday tags park actions:** any tag whose name starts with "Someday" now always counts as On Hold, so its actions stay out of Anytime, Flagged and other lists of what you can do now (the tag shows "On Hold (Someday)"). Tagging an Inbox action Someday moves it out of the Inbox and its count, into Someday; All Actions lists such actions under "Someday (no project)".

## 1.7.0 — 2026-11-29

### Added
- **Anytime** perspective: available actions without a due date, grouped by project, for when you have a moment. Keyboard shortcut **9**.
- **Someday** perspective: projects On Hold and actions tagged *Someday* (any tag starting with "Someday", such as *Someday/Maybe*). Adding there tags the action. Keyboard shortcut **0**.
- **Drag actions onto a project in the sidebar** (wide screens), or onto Inbox, to move them there. A multi-selection moves together; each drop is one Undo step.
- **Complete from the widget:** tap the circle next to an action. It leaves the widget at once; FocusFlow completes it (and syncs) when you next open the app.
- **Swipe settings** (Settings → Swipe actions, Android): choose the right-swipe action and up to three left-swipe buttons. **Project rows** swipe too: right marks reviewed; left puts On Hold or completes.
- **"Changed on …"**: with more than one device, the details of an action or project say which device changed it last, and when. Name each device on the Sync screen.
- **Fold folders on the Projects screen** too (shared with the sidebar).
- **Move to project… can create the project in a folder** ("New project “…” in Work").

## 1.6.0 — 2026-11-28

### Added
- **Dictation:** a microphone in Quick Entry and the **Add action…** row turns speech into the action's text, shown as you speak. Recognition happens on the device when the phone has the language installed; otherwise the app says that the phone's (or browser's) speech service may send the audio to its provider. Needs the microphone permission on Android (asked the first time).
- **Home screen widget (Android):** *FocusFlow* shows Today or your Inbox (tabs in its header switch it, and each widget remembers its choice, so you can place one of each), with the count and first five actions. Tap the selected tab to open that list, an action to open it, or **+** for Quick Entry. It updates when you change something or open the app.
- **Swipe actions (Android):** swipe an action right to complete it, or left for Flag, Tomorrow (defer) and Delete, each with Undo.
- **Drag and drop:** drag an action's **≡** handle in the Inbox or a project to move it, sideways to indent or outdent (sub-actions come along); on Projects, drag projects between folders and rearrange folders. Each move can be undone. Shown with Sort: Manual.
- **Collapsible folders in the sidebar** (and phone menu): tap a folder to fold it away; a folded folder shows how many projects it holds. Folded folders and sections stay that way after restarting the app.

### Changed
- **Renaming a project is quicker:** tap its name at the top of the project to edit it in place (Enter saves, Escape cancels). **New project in folder** on Projects now asks for the name first, instead of creating "New Project" to rename later.
- **Move to project…** (the ⋯ menu, selection, Process, and the inspector's Project field) can create the project: type a name that doesn't exist yet and choose **New project “…”**. The new project goes at the top level of the library; moving the actions there and creating it is one Undo step. **Add tag…** can create a tag the same way.
- Name and title fields in the inspector save when you press Enter, and when you leave the screen, without having to tap another field first.

## 1.5.0 — 2026-11-28

Same code as 1.4.0.

## 1.4.0 — 2026-11-28

### Added
- **Delete a project from its ⋯ menu** (on the project screen and in the library). Deleting asks first everywhere, including the button in Project info, and says how many actions go with the project.
- **⋯ menus on the library's projects and folders** (sidebar and phone menu): project info, focus, mark reviewed, rename, new project in a folder, and delete (with a confirmation; deleting a folder keeps its projects).
- **App icon shortcuts (Android):** long-press the FocusFlow icon for New action (opens Quick Entry), Inbox, Today and Forecast; each can be dragged to the home screen.

## 1.3.0 — 2026-11-28

### Added
- **Today** perspective: overdue actions, actions due today (including inherited dates), actions starting today, and flagged actions, each listed once, with a badge that turns red when something is overdue. Actions added there are flagged. Keyboard shortcut **8** (1–7 are unchanged).

### Changed
- CI: GitHub Actions updated to their current major versions (checkout v7, setup-node v7, setup-java v6, cache v6, upload-artifact v7), which run on Node.js 24 instead of the retiring Node.js 20.

### Fixed
- The **Publish wiki** workflow couldn't push to the wiki (no credentials for the separate wiki repository).

## 1.2.0 — 2026-11-27

### Added
- **Notes** (Tools → Notes): reference notes in Markdown, with a formatting toolbar, a preview where checklists can be ticked, pinning, search (also in the app-wide Search), and sync.
- **Share to FocusFlow (Android):** share text or a link from any app to capture it in the Inbox. The text becomes the title and links go in the note, saved as written.
- **Sidebar:** a Search field at the top (results as you type), collapsible Perspectives, Library and Tools sections, **+** to add a project or folder, and Sync (with status) and Settings at the bottom. The phone menu gets the same search field and sections.
- **View headers:** an action count and a **(?)** explanation of each view, linking to the [user guide](https://github.com/smith8ca/FocusFlow/wiki).
- **Sort** for the Inbox, projects, tags and Flagged (Manual, Due date, Newest first, Oldest first, Title), remembered per view.
- **Add action…** at the end of the Inbox, projects, tags and Flagged, with Quick Entry shorthand.
- **Project header:** a remaining/available pill that opens the details, **Filter actions…** within the project, and a ⋯ menu (Focus, Project info, Mark reviewed).
- Empty lists show a card that points to the add row.

### Fixed
- An empty project now shows its empty-state message.
- The phone top bar no longer reads the navigation history during rendering, which could show ☰ instead of ← (or the reverse).

## 1.1.0 — 2026-11-27

### Added
- **Sync** between devices, end-to-end encrypted ([design](docs/SYNC_DESIGN.md)):
  - through a WebDAV folder (e.g. Nextcloud) or a small self-hosted FocusFlow server ([`server/`](server/README.md));
  - a sync passphrase plus a one-time recovery key;
  - per-field merging, so edits on different devices are combined;
  - automatic sync on open, after edits and every minute;
  - old change files compacted into snapshots;
  - on web and Android, with Android's sign-in secrets in secure storage.
- **Phone layout:** a bottom tab bar, a ☰ drawer, card-style lists, a "⋯" menu on every row, and **Process Inbox** (walk through the Inbox one item at a time), offered by a dismissible banner.
- A [user guide wiki](https://github.com/smith8ca/FocusFlow/wiki), a README with screenshots, and contribution, security and issue templates.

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
