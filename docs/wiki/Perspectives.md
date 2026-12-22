# Perspectives

A **perspective** is a saved way of looking at your actions: a question you ask your system, such as *"What's due this week?"*, *"What can I do while I'm out?"* or *"What can I finish in 15 minutes?"*. Perspectives never change your data. They filter, group and sort it.

In GTD terms, perspectives are how you **engage**: you choose what to do by context, time available, energy and priority. A good perspective gives you a short list you can act on without thinking about everything else.

## Built-in perspectives

| Perspective | Shows |
| --- | --- |
| **Inbox** | Everything captured but not yet processed |
| **Today** | What needs attention today, each action once: **Overdue**, **Due today** (including dates inherited from projects), **Starting today** (deferred to today), then **Flagged**. Shows Remaining by default, so a due action still shows even if something blocks it. Actions added from Today's **Add action…** row are flagged; the **+** on *Due today* adds one due today |
| **Projects** | Your library of folders and projects |
| **Tags** | Actions by tag, plus **Untagged** |
| **Forecast** | Overdue items, today (including what becomes available today), the next days, and later, with a day strip showing counts; or a month calendar |
| **Flagged** | All available flagged actions, including those flagged through their project |
| **Nearby** | Actions with a [place](Concepts#places) (their own, or a tag's), grouped by place, nearest first, with distances. Each action is listed once, under its nearest place. Without location access, places are listed by name |
| **Anytime** | Things you could do whenever you have a moment: available actions with no due date (their own or inherited), grouped by project with the Inbox first. Deferred, blocked and on-hold actions aren't shown. Actions added here go to the Inbox |
| **Someday** | Ideas parked for later: **Projects on hold**, and remaining actions with a **Someday** tag (any tag whose name starts with "Someday", such as *Someday/Maybe*, and its sub-tags). Someday tags always count as **On Hold**, so these actions don't show in Anytime, Flagged or other lists of what you can do now, and tagging an Inbox action Someday moves it out of the Inbox. Once such a tag exists, actions added here get it. Look through it in your weekly review |
| **Review** | Projects due for review (see [The Weekly Review](Weekly-Review)) |
| **Completed** | What you've finished, by date |
| **All Actions** | Every action in one place: the **Inbox**, then each project in library order (including projects on hold, completed or dropped, labelled), with sub-actions under their parents. Type in **Filter actions…** to narrow it, and switch the view to **All** to include completed and dropped actions. Use it to find an action that ended up in the wrong place. Switch **Sections / Tree** to see everything as one nested list instead: the Inbox, then your folders, sub-folders and projects with their actions underneath, each with a count; tap a heading's chevron to fold it (**Fold all / Unfold all** next to the switch). Folds are remembered on this device |
| **Search** | Full-text search over titles and notes |

**Overdue at a glance:** when something is overdue, the count next to **Today** and **Forecast** in the menu turns red. Tap the red number to open Forecast's **Past**: every overdue action, in one list.

![Forecast](images/desktop-forecast-dark.png)

### Calendar view in Forecast

The **List / Calendar** switch at the top of Forecast shows a month grid instead of the list. Each day lists its first few items (overdue actions in red, actions due, actions becoming available, and calendar events when they're turned on) with "+N" for the rest.

- The arrows move to any month, earlier or later; **Today** brings you back to this month.
- Tap a day to open the list at just that day. A past day lists only what was due on that day; the strip's **Past** still shows everything overdue.
- The week starts on the day your device's region uses.
- The choice is remembered on each device, like the Sections / Tree switch in All Actions.

### Calendar events in Forecast (Android)

Forecast can show the events from your phone's calendars under each day, next to your actions, so you can see how full a day is before you plan it.

- Turn it on in **Settings → Calendar in Forecast**. Android asks for calendar access the first time.
- Choose which calendars to show (all of them at first). The choice is per device.
- Events show their time (or **All day**), title and location, in the calendar's colour. Days with events get a dot in the day strip, and a day with events but no actions still appears.
- FocusFlow only **reads** your calendars: it doesn't change, store or sync events. Changes you make in your calendar app show up when you return to FocusFlow.
- The web app can't read your phone's calendars, so it shows no events.
- The same choice applies to the [Forecast calendar widget](Getting-Started#forecast-calendar-widget). Tapping a day in that widget opens Forecast at that day; a day further ahead than the strip gets its own entry at the end of the strip, and a past day gets one right after **Past**.

## Custom perspectives

Create one with **New Perspective…** in the sidebar or menu. You choose:

- **Name, icon and colour.** New perspectives start with a plain list icon; choose **None** for no icon at all.
- **Show:**
  - *Available actions*;
  - *First available* (each project's next action, plus available Inbox actions);
  - *Remaining*, *Completed*, *Dropped* or *All*.
- **Conditions:**
  - match **All**, **Any** or **None** of a list of rules;
  - rules can be about **status** (flagged, due soon, overdue…), **tags** (including sub-tags), **projects or folders** (including everything inside), **dates** (due, defer, completed, added, modified: before, after, within the next/last N days…), **estimate** (e.g. at most 15 minutes) and **text**;
  - groups can be nested, e.g. *flagged* AND (*Calls* OR *Errands*).
- **Group by:** project, folder, tag, due date, defer date, completion date, or flagged.
- **Sort by:** due date, defer date, date added, date modified, completion date, title, estimate, or project.

The editor shows a **live count** of matching actions as you go.

![Perspective editor](images/desktop-perspective-editor.png)

### Rules worth knowing

- Perspectives list **actions**: action groups don't appear themselves, but their sub-actions do.
- Due and defer conditions use **inherited** dates, as Forecast does.
- "Within the next N days" starts at the beginning of today; "within the last N days" ends now.
- Grouping by tag lists an action under each of its tags (it's still counted once).
- Deleting a tag, project or folder removes it from any perspective that used it.
- [Focus mode](Focus-Mode) applies to custom perspectives too.

## Examples

| Perspective | Show | Conditions | Group by |
| --- | --- | --- | --- |
| **Overdue**: everything past its due date | Remaining | Status: Overdue | Project |
| **Errands & Calls**: for when you're out with your phone | Available | Tags: *Errands* or *Calls* (any) | Tag |
| **Quick Wins**: a few minutes between meetings | Available | Estimate: at most 15 minutes | Project |
| **Waiting For**: things others owe you | Remaining | Tags: *Waiting For* | Project |
| **Due This Week** | Remaining | Due within the next 7 days | Due date |
| **Today's Focus**: a short daily list | Available | Any of: flagged; due within the next 1 day | None, sorted by due |
| **Work, next actions only** | First available | Folder: *Work* | Project |

The first five come with the sample data, so you can open and tweak them. If you started without sample data (or erased it), create **Overdue** with **New Perspective… → Add condition → Status → Overdue**.

## Best practices

- **Keep a few, and use them.** Five or six you use daily beat twenty you've forgotten. Delete the ones you don't open.
- **Each perspective should answer one question.** If you can't name the question, it's probably two perspectives, or none.
- **Prefer *Available* or *First available*.** Lists of things you can't do yet make you re-read and re-decide. Leave *Remaining* for planning and review.
- **Contexts first, then priority.** Choose a perspective by where you are and what you have (computer, phone, out and about), then pick from it by priority, using flags or due dates.
- **Don't rebuild the built-ins.** Forecast and Flagged already cover "what's due" and "what's flagged". Custom perspectives are for combinations they don't cover.
- **Pair them with Focus.** One *Calls* perspective works for both work and personal: switch Focus instead of keeping two copies.
- **Review them in your [Weekly Review](Weekly-Review):** are they still useful? Are their lists short enough to act on?
