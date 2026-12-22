# Concepts

## Actions and action groups

An **action** is a single, concrete thing to do. Actions can have **sub-actions**, which turns them into an **action group**: a container whose sub-actions are the real actions. An action group is complete when its last sub-action is, if "complete with last action" is on.

Each container (project or action group) is **parallel** (do the steps in any order) or **sequential** (in order: only the first remaining step is available).

## Projects

A **project** is any outcome that takes more than one action. A project has:

- a **type**:
  - **Parallel:** all actions available at once.
  - **Sequential:** one at a time, in order.
  - **Single actions:** a list of unrelated actions, e.g. "Household chores".
- a **status**:
  - **Active**, **On Hold** (paused: its actions aren't available), **Completed** or **Dropped**. Put a project on hold, or resume it, from its **⋯** menu; on Android you can also swipe a project row left.
- optional **defer** and **due** dates and a **flag**, which its actions inherit;
- a **review interval**: how often it should come up in [Review](Weekly-Review).

In a project's view:

- the pill under the title shows **remaining** and **available** actions; tap it for the project's details;
- **Filter actions…** narrows the outline to actions whose title or note matches, keeping their parent actions so the outline still makes sense;
- the **⋯** menu has **Focus on this project**, **Project info**, **Mark reviewed** and **Delete project…**. Deleting a project also deletes its actions; FocusFlow asks first, and you can undo it.

## Folders

**Folders** group projects (and other folders) into **areas of responsibility**: *Work*, *Personal*, *Home*, *Health*. They're also what [Focus mode](Focus-Mode) works with.

## Tags

**Tags** describe *where*, *with whom* or *with what* you can do an action: *Calls*, *Errands*, *Computer*, *Sam*, *Low energy*. An action can have several tags. Tags can be nested (*Errands → Hardware store*), and conditions on a tag include its sub-tags.

- A tag that's **On Hold** or **Dropped** makes its actions unavailable. This is useful for *Waiting For*. A **Someday** tag (any tag whose name starts with "Someday", such as *Someday/Maybe*) always counts as On Hold, and an Inbox action tagged Someday leaves the Inbox: it's been decided, "not now".
- Tags **cascade**: adding a tag to a project or an action group adds it to all the open actions inside it, and removing it from the parent removes it from them. An action can still drop it on its own; completed and dropped actions are left alone. New actions created in a project or group start with its tags.
- **Tags → Untagged** lists actions without any tag.

## Places

A **place** says where an action can be done: a name, an address and, when known, its map coordinates.

- **On a tag:** open the tag, tap **Edit**, then **Add location**. Every action with that tag can be done there. Set it once on a tag like *Hardware store*, not on each action.
- **On an action:** in its details, under **Location**. An action's own place is used instead of its tags' places; without one, the details list its tags' places.
- **Setting a place:** type a name and an address, paste coordinates (`51.5014, -0.1419`), or tap **Use current location**. On Android, a typed address gets map coordinates when you save, and the current location fills in the street address. In the web app, browsers can't look up addresses: use **Use current location** or paste coordinates to get distances.
- **Open in maps** (the map button) opens the place in Google Maps, in the browser or in the Maps app.
- **Nearby** (in the sidebar) lists available actions grouped by place, nearest first, with the distance. It uses your location only while FocusFlow is open, and asks first. Without your location, it lists places by name. Places without coordinates come after the others.

## Dates and flags

- **Defer until:** the action isn't available before this date and time.
- **Due:** a real deadline. Overdue and due-soon actions are coloured. The "due soon" window is set in **Settings**.
- Dates accept natural language: `today`, `tomorrow 5pm`, `fri`, `next tue at 9:30am`, `3d`, `dec 24`. Or tap the calendar button next to the field and pick a day: it keeps the time the date already has, or uses the default time from Settings when the field is empty.
- Dates and flags are **inherited**: an action in a project due Friday is due Friday at the latest, and a flagged project flags everything inside it.

## Availability

FocusFlow shows **available** actions by default: the ones you could do right now. An action isn't available (it's *blocked*) if:

- it, or a container, is **deferred** to the future;
- its project is **On Hold**;
- one of its tags (or a parent tag) is **On Hold** or **Dropped**;
- it's not first in a **sequential** project or group;
- its parent is blocked.

Most lists have an **Available / Remaining / All** switch:

- **Available:** actions you can do now.
- **Remaining:** not completed or dropped, available or not.
- **All:** including completed and dropped actions.

## Repeats

An action can repeat:

- **every N days/weeks/months/years** (fixed schedule);
- **defer again N after completion** (e.g. "water the plants 3 days after I last did");
- **due again N after completion**.

Completing it creates the next occurrence. The completed one stays in **Completed**.

### On chosen days of the week

With **Weeks**, tap the days it should repeat on, for example **Sun**, **Tue** and **Fri** for "every week on Sunday, Tuesday and Friday". Tap a day again to remove it.

- **Every:** each completion moves the dates to the next chosen day after the current due date (or defer date), keeping the time. An action due on a day that isn't chosen moves to the next chosen one.
- **Defer again / Due again:** the next occurrence starts, or is due, on the next chosen day after the day you complete it.
- **Every 2 (or more) weeks:** the chosen days in every second week, with weeks starting on Monday. For example, an action due Tuesday that repeats every 2 weeks on Tue and Fri goes to that Friday, then to Tuesday two weeks after the first.
- With no days chosen, it repeats every N weeks from its date, as before.

Devices still on a version without this repeat every N weeks instead, so update all your devices.

## Undo

Every change can be undone (up to 100 steps): **Ctrl/⌘+Z** on the web, or the **Undo** button in the sidebar and the snackbar on Android. Undo history is cleared when sync brings in changes from another device, so undo can't silently reverse someone else's edit.
