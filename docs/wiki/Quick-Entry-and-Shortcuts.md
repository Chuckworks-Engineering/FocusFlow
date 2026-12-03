# Quick Entry and keyboard shortcuts

## Quick Entry shorthand

Open Quick Entry with **+** (or **Q** on the web) and type one line:

```
Call Alex about budget #calls #work ::Q1 Planning ! @due(fri 3pm) @defer(wed) @est(15m)
```

| Write | To |
| --- | --- |
| `#tag` | add a tag; it's created if new. Use `_` for spaces: `#waiting_for` |
| `::project` | put it in the project whose name starts with this text |
| `!` | flag it (on its own, as a separate word) |
| `@due(…)` | set a due date: `@due(tomorrow 5pm)`, `@due(fri)`, `@due(3d)` |
| `@defer(…)` | set a defer date |
| `@est(…)` | set an estimate: `15m`, `1h`, `1h30m`, `90` |

Anything else is the title. Without a project, the action goes to the Inbox.

## Paste a list

Paste several lines and each one becomes an action, with its own shorthand, so a list from your notes or an email turns into actions in one go:

```
- Call Alex #calls
- Pay the invoice ::Q1 Planning !
1. Buy milk @due(fri 3pm)
```

List markers (`- `, `* `, `1. `, `- [ ] `) are dropped, blank lines are skipped, and a line that is only shorthand (a tag, say) is ignored. The button says how many actions it will add, and one undo takes the whole paste back.

On the web, Enter adds the list and Shift+Enter starts a new line; on a phone, the return key starts a new line and **Save** adds them all.

The same shorthand works in the **Add action…** row at the end of the Inbox, projects, tags and Flagged. There the action goes into that list (the project or tag you're looking at, or flagged), unless the shorthand says otherwise. After Enter, the row is ready for the next one.

## Dictation

Tap the **microphone** in Quick Entry or in the **Add action…** row and say the action. The words appear in the field as you speak; they're added after anything you'd already typed. Check them, then **Save** (or press Enter). Tap the stop button to finish early.

- The first time, Android asks for permission to use the microphone.
- Shorthand still works: say "pick up the parcel hashtag errands" and fix it up, or type `#errands` before or after dictating.
- **Where your voice goes:** if your phone has the language installed for offline recognition, it's recognised on the device ("Recognised on this device" shows while listening). Otherwise Android's speech service (usually Google's) may send the audio to its servers, and FocusFlow says so while listening. On the web, the browser's own speech service is used, which may also send the audio to its provider. FocusFlow itself never stores or sends audio.
- The microphone only appears where speech recognition is available (Android with a speech service such as the Google app; on the web, browsers that support speech recognition, such as Chrome).
- Your keyboard's own dictation key (e.g. Gboard's mic) works too, in any field.

## Keyboard shortcuts (web)

Press **?** in the app for this list.

| Keys | Action |
| --- | --- |
| Q | Quick Entry |
| N | New action after the selected one |
| Shift + N | New sub-action of the selected one |
| Enter | Edit the selected action's title |
| Space | Complete / uncomplete the selected action(s) |
| F | Flag / unflag the selected action(s) |
| Shift + F | Focus on projects or folders (or change focus) |
| ↑ / ↓ | Select the previous / next action |
| Shift + ↑ / ↓ | Extend the selection |
| Ctrl/⌘ + click, Shift + click | Add to the selection / select a range |
| Ctrl/⌘ + A | Select all visible actions |
| Tab / Shift + Tab | Indent / outdent (also while editing) |
| Alt + ↑ / ↓ | Move the selected action up / down |
| Delete / Backspace | Delete the selected action(s) |
| I | Show or hide the inspector |
| 1 – 9, 0 | Inbox, Projects, Tags, Forecast, Flagged, Review, Completed, Today, Anytime (9), Someday (0) |
| / | Search |
| Ctrl/⌘ + Z | Undo |
| Ctrl/⌘ + Shift + Z | Redo |
| Esc | Close a dialog, stop editing, or clear the selection |

## On Android

- **Long-press** a row to start selecting; tap to add or remove. The bottom bar offers Complete, Flag, Due today and **More**.
- Each row's **⋯** button has the same actions for that row.
- **Swipe** a row right to complete it, or left for Flag, Tomorrow and Delete ([details](Getting-Started#swipe-actions-android)).
- Drag the **≡** handle to rearrange ([details](Getting-Started#rearranging-by-dragging)).
- The system **back** gesture closes dialogs and menus and leaves selection mode.
