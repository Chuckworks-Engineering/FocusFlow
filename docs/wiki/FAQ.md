# FAQ and troubleshooting

### Where is my data stored?
On your device: in the browser's IndexedDB on the web, or in app storage on Android. Nothing leaves the device unless you set up [Sync](Sync).

### Does FocusFlow have an account or cloud service?
No. Sync uses storage you choose (WebDAV, or your own FocusFlow server).

### An action doesn't show up in Available
Something is blocking it. Check whether it, or its project or parent, is deferred; whether the project is on hold; whether one of its tags is on hold; or whether it's not first in a sequential project. Switch the list to **Remaining** to see it. See [Availability](Concepts#availability).

### The web app can't reach my Nextcloud
Browsers only let a web page talk to another server if that server allows it (**CORS**), and Nextcloud doesn't by default. Options:
- add CORS headers for FocusFlow's address in the reverse proxy in front of Nextcloud;
- use the [FocusFlow sync server](Self-Hosting-the-Sync-Server), which handles this itself;
- use the Android app, which isn't affected.

### The Android app can't reach my server, but Chrome on the phone can
The usual reason is a certificate from your own certificate authority (a home-lab CA, or Caddy's internal CA). The current version trusts CAs you installed on the phone (Settings → Security → Encryption & credentials → Install a certificate → CA certificate), like Chrome does. Versions up to 2.3.0 didn't, so update the app. Also check:
- the address starts with `https://` (Android blocks `http://` in apps);
- the phone can resolve the name: if you use **Private DNS** in Android's network settings, it may bypass your home DNS server.

### The web app forgot my data or sync settings
A browser keeps each site's data separately per address, and may clear it:
- **Use the same address every time.** `http://` and `https://`, an IP address and a name, or a different port are each a separate site with its own (empty) storage.
- **"Clear site data when the browser closes"** (Firefox: Settings → Privacy → *Delete cookies and site data when Firefox is closed*; Chrome: *Clear cookies and site data when you close all windows*) wipes FocusFlow too. Add an exception for FocusFlow's address, and don't use a private window.
- **Storage pressure:** browsers may evict a site's data to free up space. FocusFlow asks the browser to keep it; **Settings → Data** shows whether it does, with a button to ask again. Installing FocusFlow as an app (browser menu → Install) makes Chrome more likely to agree.

With sync on, nothing is lost for good: join the existing sync again and your data comes back.

### "That passphrase doesn't unlock this sync folder"


Check the passphrase (it's case-sensitive), or use **Use the recovery key instead**.

### "Couldn't decrypt …"
A file in the sync folder was changed, or was encrypted with a different key. For example, two separate syncs were set up in the same folder. Use an empty folder for each sync setup.

### After restoring my phone, sync says it can't read its sign-in
Android doesn't restore secure-storage entries onto a new phone. Open **Sync** and choose **Join existing sync** again.

### I undid something and it came back
After sync brings in changes from another device, the undo history is cleared, so undo can't reverse another device's edits. Changes you make after that can be undone as usual.

### How do I report a bug or suggest a feature?
Use the [issue templates](https://github.com/Chuckworks-Engineering/FocusFlow/issues/new/choose). For security problems, see [SECURITY.md](https://github.com/Chuckworks-Engineering/FocusFlow/blob/main/SECURITY.md).
