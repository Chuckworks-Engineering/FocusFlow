# Sync

Sync keeps your devices in step (web browsers and Android phones) through storage **you** control:

- a **WebDAV folder**, for example on **Nextcloud**; or
- a small **[FocusFlow sync server](Self-Hosting-the-Sync-Server)** you run yourself.

Everything is **end-to-end encrypted** on your device before upload. The server only ever stores scrambled data and can't read your tasks. The one exception is opt-in: [dashboard counts](#dashboard-counts-homepage), three numbers for a dashboard.

![Sync setup](images/phone-sync.png)

## Setting it up

Open **Settings → Sync** (or **Sync** in the menu).

1. **Where to sync:**
   - **WebDAV / Nextcloud:** the folder address, e.g. `https://cloud.example.com/remote.php/dav/files/<you>/FocusFlow`, plus your username and an **app password** (Nextcloud: Settings → Security → Devices & sessions).
   - **FocusFlow server:** the server address and the account your server's administrator created for you.
2. **Your sync passphrase:**
   - **First device: Set up new sync.** Choose a passphrase. FocusFlow shows a **recovery key** (`XXXX-XXXX-…`) once. **Save it** in a password manager or on paper.
   - **Other devices: Join existing sync.** Enter the passphrase, or use the recovery key. By default, the joining device **replaces its own data** with the synced data, which is right for a new device.

After that, FocusFlow syncs when it opens, a few seconds after you make changes, and every minute while it's open. **Sync now** is on the Sync screen.

## Passphrase vs recovery key

- The **passphrase** unlocks your synced data on a new device. It never leaves your devices, so **nobody can reset it**, including the server's administrator.
- The **recovery key** is the backup way in. Use it if you forget the passphrase, then set a new one with **Change passphrase**.
- If you lose **both**, the synced copy can't be read. Your devices still have their data, and you can set up a new sync from one of them.

## Device names

Each device has a name (its phone model or browser to start with). Rename it on the **Sync** screen under **This device's name**. Once you use more than one device, an action's or project's details say where it was last changed: *Changed on Pixel 8 · Today 9:41 AM*.

## Lost a device?

- **FocusFlow server:** ask the administrator to run `revoke-devices <your name>`. That signs out every device, so sign the others back in.
- **WebDAV:** revoke that device's app password in your WebDAV server's settings.

Your data stays encrypted with your passphrase either way.

## How changes are combined

- Each field (title, dates, flag, tags…) is merged separately, so editing the title on one phone and the due date on another keeps both.
- If two devices change **the same field**, the later change wins. A tag list counts as one field.
- A deletion wins over edits made elsewhere before the deletion was seen.
- Old change files are combined into **snapshots** automatically, so the sync folder stays small.

## Dashboard counts (Homepage)

A dashboard such as [Homepage](https://gethomepage.dev/) can show your **Today**, **Overdue** and **Flagged** counts. This needs the FocusFlow server (not WebDAV), and it's off until you turn it on.

- **What it shares:** with it on, your devices also send these three numbers to the server **unencrypted**, after they sync. Titles and everything else stay encrypted.
- **Turning it on:** **Sync → Account → Dashboard counts → Turn on dashboard counts…**. FocusFlow shows a **dashboard token** once: copy it. The token can only read the three counts, not sign in or sync. **New token…** replaces it (the old one stops working). **Turn off** removes the token, and the server deletes the counts.
- **How fresh:** counts are as of the last sync, and are re-sent at least every 15 minutes while FocusFlow is open on any of your devices. Overdue can lag after midnight until a device syncs. The response's `updatedAt` says when they were sent.
- **The address:** `GET <server>/v1/dashboard` with the header `Authorization: Bearer <token>` answers `{"today": 7, "overdue": 1, "flagged": 2, "updatedAt": "…"}`, or 404 until a device has sent counts.

Homepage's Custom API service widget, as Docker labels:

```yaml
labels:
  - homepage.widget.type=customapi
  - homepage.widget.url=http://sync:8787/v1/dashboard
  - homepage.widget.headers.Authorization=Bearer ${FOCUSFLOW_DASHBOARD_TOKEN}
  - homepage.widget.refreshInterval=60000
  - homepage.widget.mappings[0].field=today
  - homepage.widget.mappings[0].label=Today
  - homepage.widget.mappings[0].format=number
  - homepage.widget.mappings[1].field=overdue
  - homepage.widget.mappings[1].label=Overdue
  - homepage.widget.mappings[1].format=number
  - homepage.widget.mappings[2].field=flagged
  - homepage.widget.mappings[2].label=Flagged
  - homepage.widget.mappings[2].format=number
```

Homepage fetches the address itself, not your browser. Use one that the Homepage container can reach: the sync container on a shared Docker network (as above), or your public address (`https://focusflow.example.com/v1/dashboard`). More in the [Docker guide](https://github.com/Chuckworks-Engineering/FocusFlow/blob/main/docs/DOCKER.md#dashboard-homepage).

## Good to know

- **Erase all data**, **Import backup** and **Load sample data** affect **all** your devices while sync is on. FocusFlow warns you first.
- **Web + WebDAV:** a browser can only reach a WebDAV server that allows it (**CORS**). Nextcloud doesn't allow it by default. See the [FAQ](FAQ#the-web-app-cant-reach-my-nextcloud). The Android app and the FocusFlow server don't need this.
- **Away from your server** (e.g. a server only on your home network): FocusFlow works as usual and Sync shows **Offline**. Changes are kept and sent the next time the app is open while the server is reachable. Android doesn't sync in the background, so open the app once when you're back.
- **FocusFlow server account:** **Sync → Account** shows the devices signed in to your account (sign out any you no longer use) and changes the account password. That's the sign-in password, not the sync passphrase that encrypts your data.
- **Attachments** sync too, encrypted: other devices download a file when you open it. See [Attachments](Attachments).
- On Android, the sign-in details are kept in Android's secure storage. After restoring the app onto a new phone, join the sync again.

Technical details: [docs/SYNC_DESIGN.md](https://github.com/Chuckworks-Engineering/FocusFlow/blob/main/docs/SYNC_DESIGN.md).
