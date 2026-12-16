# Getting started

## Install

- **Android:** open the [latest release](https://github.com/Chuckworks-Engineering/FocusFlow/releases/latest) on your phone, download `FocusFlow-<version>.apk` and open it. Android may ask you to allow installing apps from your browser. Later versions install over the old one, and your data stays. To get updates automatically, use [Obtainium](Install-with-Obtainium).
- **Web:** FocusFlow's web app is a static site you can host yourself. See [Getting started in the README](https://github.com/Chuckworks-Engineering/FocusFlow#web). Data is stored in that browser. To give it its own window and icon, install it: in Chrome or Edge, use the install icon in the address bar (or **menu → Install FocusFlow**); this needs HTTPS or `localhost`.

The first time you open FocusFlow it contains **sample data** (a few projects, tags and perspectives), so you can try things out. When you're ready, **Settings → Data → Erase all data** gives you a clean start. You can undo it until the app restarts.

## Finding your way around

**On a wide screen** (900 px or more) there are three panes:

- **Sidebar:**
  - a **Search** field at the top: results appear as you type;
  - the built-in perspectives, your **Perspectives**, the **Library** of folders and projects, and **Tools** (Notes). Collapse a section with its chevron, and tap a folder to fold its projects away (a folded folder shows how many projects it holds); folded sections and folders stay folded after a restart; **+** next to Library adds a project or folder; each project's **⋯** has Project info, Focus, Mark reviewed, **Put on hold** (or **Resume project**), Rename and Delete, and each folder's has New project in folder, **Put all projects on hold** / **Resume all projects**, Focus, Rename and Delete;
  - at the bottom: new action, Focus, undo/redo and keyboard shortcuts, then **Sync** (with its status) and **Settings**.
- **The list** in the middle.
- **The inspector** on the right: details of the selected action or project. Press **I** to show or hide it.

**On a phone:**

- A **tab bar** for Inbox, Forecast, Flagged and Projects. **More**, and the **☰** button, open the menu with every perspective, the library, Focus, Sync and Settings.
- A floating **+** for Quick Entry.
- A **⋯** button on every row for its actions (flag, dates, move, tags, delete…).
- The menu opens with a **Search** field at the top.
- **Long-press** a row to select several and act on them together.

Prefer a plain menu? **Settings → Appearance → Icons in the menu** turns off the icons next to the menu's entries (sidebar and phone menu), on this device only. The project status icons (on hold, single actions) go too; counts stay.

![Phone layout](images/phone-inbox.png)

## In every list

- **(?)** next to a view's title explains what it's for, with a link to this guide.
- The **count** next to the title says how many actions are listed.
- **Available / Remaining / All** chooses what to show; **Sort** chooses the order (Manual, Due date, Newest first, Oldest first, Title) in the Inbox, projects, tags and Flagged. Both are remembered per view.
- **Add action…** at the end of the Inbox, a project, a tag or Flagged adds straight into that list, and understands [Quick Entry shorthand](Quick-Entry-and-Shortcuts).

## Renaming

Tap a project's name at the top of its screen to rename it; press Enter (or tap away) to save, Escape to cancel. In the inspector (Project info, or an action's details), name fields save when you press Enter or leave the screen.

## Moving actions to a new project

**Move to project…** (in an action's ⋯ menu, the selection bar's More, Process, and the Project field in an action's details) lists your projects. If the one you want doesn't exist yet, type its name and choose **New project “…”**: FocusFlow creates it and moves the action there in one step you can undo. Choose the plain **New project “…”** for the top level of Projects, or one of the rows below it to create it **in a folder** (“… in Work”). **Add tag…** works the same way for new tags.

## Rearranging by dragging

In the Inbox and in a project (with **Sort: Manual** and no filter typed), each action has a **≡** handle on the right. Drag it up or down to move the action; its sub-actions come along. Drag it **sideways** while moving to change its level: right to make it a sub-action of the action above, left to move it out. A line shows where it will land, indented to the level it will have. Near the top or bottom of the list, the list scrolls.

On a wide screen, you can also drag an action onto a **project in the sidebar**, or onto **Inbox**, to move it there; the target lights up and the floating row says where it's going. If the action is part of a multi-selection, the whole selection moves. Only targets you can see in the sidebar take a drop, so expand a folder or scroll the sidebar first if needed.

On **Projects**, **long-press a project** (or tap the **Select** button) to select several, then put them **On Hold**, **Resume**, **Complete**, mark them **Reviewed** or **Move** them to a folder from the bar at the bottom. Tap a folder's chevron to fold its projects away (the sidebar and the Projects screen share this, and it's remembered). Folders and projects have handles too: drag a project into another folder (or out to the top level), or move a folder with everything in it.

Each move is one step you can **Undo**. Keyboard and menu alternatives still work: Tab / Shift-Tab and Alt+↑/↓ on the web, the inspector's arrange buttons, and **Move to project…** in the ⋯ menu.

## Swipe actions (Android)

On an action row:

- **Swipe right** all the way to **complete** it (or mark a completed one not done). Let go early to cancel.
- **Swipe left** to show **Flag**, **Tomorrow** (defer until tomorrow) and **Delete**.

Each shows a message with **Undo**. Swipes are off while you're selecting, and they start a little way in from the screen edge so the edge swipe for the menu still works. Everything a swipe does is also in the row's **⋯** menu.

**Choose what swipes do** in **Settings → Swipe actions** (on each phone): the action for a full swipe right, and up to three buttons for a swipe left, from Complete, Flag, Tomorrow, Due today, More… (opens the ⋯ menu) and Delete. **Restore defaults** brings back the ones above.

**Project rows** swipe too: right marks the project **reviewed**; left shows **On Hold** (or Resume) and **Complete** (or Reopen).

## Shortcuts on the app icon (Android)

Long-press the FocusFlow icon for **New action** (opens Quick Entry), **Inbox**, **Today** and **Forecast**. Drag one onto your home screen to make it an icon of its own.

## Home screen widget (Android)

Long-press an empty spot on your home screen, choose **Widgets**, and drag **FocusFlow** onto it. It shows either [Today](Perspectives#built-in-perspectives) or your **Inbox**: the first five actions, each with why it's there (overdue, due, starting or flagged in Today; due date, flag and tags in the Inbox), and how many there are (red when something is overdue).

- The tabs at the top switch between **Today**, **Inbox** and **Someday** (actions tagged Someday) right there on the home screen. Tap the selected tab again to open that list in the app. Each widget remembers its own choice, so you can place one of each. On a very narrow widget the last tab's label is shortened.
- Tap the selected tab to open that list in FocusFlow, an action to open it, or **+** to add one with Quick Entry.
- Tap the **circle** next to an action to complete it. It disappears from the widget straight away; FocusFlow records the completion (and syncs it) the next time you open the app, with an Undo.
- The widget updates whenever you change something in FocusFlow and whenever you open the app. It can't work out a new day on its own, so after midnight it asks you to open FocusFlow until you do.
- It shows everything, whatever you've [focused](Focus-Mode) on. Resize it to show more or less.

### Forecast calendar widget

A second widget, **FocusFlow Forecast**, shows a month at a time, like a wall calendar. Each day lists what's on it: actions **due** (red when overdue), actions **becoming available** (their defer date), and, if you've turned on [Calendar in Forecast](Perspectives#calendar-events-in-forecast-android), your calendar **events** in their calendar's colour. When a day has more than fits, it shows **+N**.

- **‹ ›** move between months: from last month to three months ahead. Tap the month's name to go back to this month (on this month, it opens Forecast).
- Tap a **day** to open Forecast at that day, or **+** to add an action with Quick Entry.
- Which calendars it shows follows **Settings → Calendar in Forecast**: turn calendars off there to show only actions, or pick the calendars you want.
- It updates when you change something in FocusFlow and when you open the app. Events you add in your calendar app appear the next time you open FocusFlow. After midnight it asks you to open FocusFlow until you do.
- Resize it: a taller widget lists more per day.

## Capture from other apps (Android)

In any app that can share text or a link (browser, email, chat…), tap **Share → FocusFlow**. FocusFlow opens **Add to Inbox** with the title and a note filled in: the text becomes the title, and links go in the note. Edit them if you like, then **Save to Inbox**.

Shared text is saved as written: `#hashtags` in it stay part of the title rather than becoming tags. Decide where it belongs when you process your Inbox. Images and files can't be shared into FocusFlow yet.

## Your first five minutes

1. **Capture.** Press **+** (or **Q** on the web) and type what's on your mind, one thing per entry. It lands in the **Inbox**.
2. **Process.** When the Inbox has a few items, tap **Start** on the Inbox banner (or **Process**). For each item, decide: move it to a project, add tags and dates, mark it done, delete it, or keep it for later.
3. **Create a project** for anything that takes more than one step: **Projects → +**. Choose **Sequential** if the steps must happen in order.
4. **Tag by context** (where or with what you can do it): *Calls*, *Errands*, *Computer*, *Waiting For*.
5. **Work from perspectives:** **Today** for what needs attention today, **Forecast** for what's coming up, **Flagged** for what you've marked important, or a custom perspective like *Errands & Calls* when you're out.

Next: **[GTD with FocusFlow](GTD-with-FocusFlow)**.
