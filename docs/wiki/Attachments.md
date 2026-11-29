# Attachments

Attach files to an **action**, a **project** or a **note**: a photo of a receipt, a PDF invoice, a scanned letter, a manual.

## Adding a file

- **Actions and projects:** open the item's details (the inspector) and find **Attachments**, below the note.
- **Notes:** the Attachments field is at the bottom of the note.

Then tap:

- **Add file** to pick one or more files (on Android, the system file picker, which also shows photos; in a browser, the file chooser).
- **Take photo** (Android) to take a picture with the camera and attach it. The first time, Android asks for camera permission.

Each file can be up to **10 MB**. Larger files aren't added, and FocusFlow tells you which ones.

Adding files is one undo step: **Undo** right after removes them again.

An action with attachments shows a paperclip on its row.

## Opening, renaming and removing

- Tap an attachment to **open** it. On Android it opens in an app that can show it (a photo viewer, a PDF reader). In a browser, images, PDFs and text open in a new tab; other files download.
- Use its **⋯** menu to **rename** or **remove** it.

Images show a small preview once the file is on the device.

## Attachments and sync

With [sync](Sync) on, attachments reach your other devices:

- The file is **encrypted on your device** and uploaded to your sync folder (`files/` next to the sync data), like everything else FocusFlow syncs. The server never sees its contents.
- Other devices see the attachment right away, but **download the file only when you open it**, so a phone doesn't fill up with files you never look at. Opening it there needs a connection the first time.
- If you open it before the device that added it has synced, FocusFlow says the file hasn't been uploaded yet: sync that device, then try again.
- **FocusFlow sync server:** attachments need the server from FocusFlow 2.0 or later. An older server keeps syncing your data, and the Sync screen says the server needs an update for attachments (see [Self-hosting the server](Self-Hosting-the-Sync-Server)).

## When files are deleted

Removing an attachment (or deleting the action, project or note it's on) removes it from the item at once. The **file itself is kept for 30 days**, on your devices and in the sync folder, so Undo and changes from other devices can still bring it back. After that, FocusFlow deletes it.

## Backups

[Backups](Backups-and-Reminders) contain your data, including the list of attachments, but **not the files themselves**. If you restore a backup on a new device with sync on, the files download from the sync folder when you open them.
