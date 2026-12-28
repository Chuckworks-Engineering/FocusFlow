# Sync design

Status: **phases 1–4 implemented**: sync works on web and Android through WebDAV/Nextcloud or the self-hosted FocusFlow server, end-to-end encrypted, with compaction. Android sync is verified by tests and the CI APK build but **hasn't been tried on a phone yet**: see phase 4 below.

## Decisions (agreed)

1. **Sync target is user-configurable.** The first release offers **WebDAV / Nextcloud** and a **small self-hosted FocusFlow server**; more can be added later behind the same transport interface.
2. **Web first**, Android closely after.
3. **End-to-end encryption in the first release**: the server only ever stores encrypted change batches. (Later, opt-in: an account can turn on *dashboard counts*. Its devices then also send the Today, Overdue and Flagged counts unencrypted, for dashboards such as Homepage. See `server/README.md`.)

## Goals

- The same projects, actions, tags, folders, perspectives and settings on every device (web and Android now; iOS later).
- Keep working **offline**. Sync catches up when a connection returns, and the app never blocks on the network.
- **Don't lose edits** made on two devices before they sync. Two different fields of the same action edited on different devices should both survive.
- You own your data; it can be hosted on infrastructure you control.
- Simple enough to understand, test and run for one person with a few devices.

### Non-goals (for the first version)

- Sharing projects with *other people*, or real-time collaborative editing.
- Syncing view preferences. Focus and view filters stay per device, as today.
- Syncing undo history. Undo stays per device; an undone change syncs like any other edit.

## Where we are today (relevant facts from the code)

- Data is plain JSON records keyed by random ids (`tasks`, `projects`, `folders`, `tags`, `perspectives`, plus `settings`). Every record has `createdAt` and `modifiedAt`.
- **Deletes remove records outright**, so another device can't tell "deleted here" from "never seen". Sync needs tombstones.
- **Ordering renumbers siblings** (`order` 0..n) on every insert or move (`renumber` in `ops.ts`). One drag would rewrite many records and cause needless conflicts. Sync needs order keys that only touch the moved item.
- **Repeating actions** create the next occurrence with a new random id. If the same action is completed on two devices before they sync, you'd get two next occurrences. Sync needs a deterministic id for the next occurrence.
- Device clocks can be wrong, so `modifiedAt` alone isn't a safe tiebreaker.

## Approach

### 1. Merge model: per-field "last writer wins" with hybrid logical clocks

Each record keeps, per field, the timestamp of its last change. On merge, for each field, the newer change wins.

- Timestamps are **hybrid logical clocks** (HLC): wall-clock time combined with a counter and a device id. They order changes consistently even when device clocks drift, and ties are broken deterministically by device id.
- Per-field rather than per-record: renaming an action on your phone while flagging it on the web keeps both changes.
- This is the same idea as a simple CRDT (an "LWW map"). With small JSON records it's easy to implement and test in `src/domain`, with no new heavy dependencies.

Concurrent edits to the **same field** keep the later one, so if you retitle the same action on two devices offline, one title wins. That seems acceptable for a personal task manager. The note field is the one place a text merge might be worth adding later.

### 2. Model changes (implemented in phase 1)

| Change | Why | Where |
| --- | --- | --- |
| Sync metadata **beside** the data: per-field HLC stamps, a device id, and a graveyard of deleted records' last values | Deletes must sync, and the merge needs a stamp per field. Keeping it out of the records means ops, undo and the UI need no changes | `src/domain/sync/replica.ts`, saved under `focusflow.sync.v1` |
| Existence is a field (`_exists`) | A delete sets it to false. An undo or re-creation sets it to true and re-sends every field, so the record comes back intact on devices that dropped it | `replica.ts` |
| Local changes captured by **diffing** the database before and after each change | Ops, undo/redo and imports can't forget to record a change | `recordLocalChanges`, called by the store |
| **Fractional positions** (numbers between neighbours, ties broken by id) instead of renumbering siblings | A move changes only the moved record | `src/domain/order.ts`, used by `ops.ts` |
| **Deterministic id** for the next occurrence of a repeat (derived from the completed action's id) | Completing the same action on two devices yields one next occurrence | `stableId` in `ids.ts`, `cloneSubtree` in `ops.ts` |

Existing data migrates automatically: on first start each device gets an id, and every field is stamped at its record's `modifiedAt`. Records saved without stamps (e.g. after a crash between the two writes) are stamped on the next start.

### 3. Merged states are handled when reading, not rewritten

Merging independent edits can produce states no single device created. The draft proposed a "repair" step that rewrites data after merging. Instead, the readers tolerate these states, because rewriting would itself need syncing and could make devices disagree:

- An action whose project was deleted elsewhere shows in the Inbox; one whose parent was deleted shows at the top level of its project. Outdenting it makes that real.
- Parent cycles among actions, folders or tags (A under B on one device, B under A on another) are broken at the member with the smallest id, so every device shows the same tree (`src/domain/tree.ts`, used by `buildIndex`, the library and tag lists).
- References to deleted tags are ignored where they're displayed.

**Tests** (`src/domain/sync/__tests__`): unit tests for clocks and merging (concurrent edits to different fields, same field, delete vs edit, undo of a delete, duplicates and stale changes, a device with a clock ten years fast, repeats completed on two devices, merged parent cycles). Also a seeded randomized test: three devices with skewed clocks make random edits (create, edit, move, indent, reorder, complete, delete, tags, settings), changes are delivered partially, out of order and with duplicates, and every device must end with identical data and stamps. The suite runs 8 seeds; a one-off run of 300 seeds also passed.

### 4. What travels over the wire

A change is `{key, field, value, hlc}` (key = `collection/id`). Syncing means *push this device's changes since the last push* (`changesSince`, which reads current values from the stamps, so no outbox needs storing) and *pull everyone else's* (`applyRemoteChanges`). Occasionally a device writes a **snapshot** so new devices don't replay the whole history, and old change batches can be pruned.

Because the merge is order-independent, the transport only has to store and deliver batches. That's what lets the transport be swappable (next section).

## Transport options

| Option | How it works | Pros | Cons |
| --- | --- | --- | --- |
| **A. Your WebDAV server (e.g. Nextcloud)** | Each device writes change-batch files to a FocusFlow folder; others read new files. This is the model OmniFocus supports alongside its own server ([Omni docs](https://support.omnigroup.com/documentation/omnifocus/mac/3.12/en/getting-synced/)) | No server code to run or maintain; uses storage you already control; works offline-first naturally | **Browser access needs CORS**, which Nextcloud doesn't allow by default ([1](https://amosproj.github.io/amos2021ws03-teams-to-nextcloud/Documentation/EnablingCORSonNextcloud.html), [2](https://help.nextcloud.com/t/response-to-preflight-request-doesnt-pass-access-control-check-no-access-control-allow-origin-header-is-present-on-the-requested-resource/203860)). The web app would need a reverse-proxy/CORS config on your server or a small proxy. Android is unaffected. Polling only, no instant push. |
| **B. A small self-hosted FocusFlow sync server** | A tiny open-source service (one Docker container, plain files) storing encrypted change batches per account ([`server/`](../server/README.md)) | Full control of CORS and auth, so web works cleanly; can push updates over WebSockets; still your infrastructure | Code to write, host, back up and keep secure; needs a server with HTTPS |
| **C. Hosted backend (e.g. Supabase, Firebase)** | Store change batches in a managed database with its auth | No server to run; accounts and HTTPS handled | Third-party dependency and terms; data off your infrastructure; possible costs; some lock-in |
| **D. A sync engine (e.g. PowerSync, Electric)** | Use a product built for local-first sync | Mature conflict handling | Built around a Postgres backend; reported licensing restrictions ("source-available") for some; much heavier than this app needs ([comparison](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first), [overview](https://www.pistack.xyz/posts/2026-10-21-local-first-sync-engines-electricsql-powersync-triplit/)). These are blog comparisons, so verify against vendor docs before relying on them. |

**Chosen:** A and B, selectable in Settings, behind one small transport interface (put encrypted batches, list and get batches since a cursor). Because the web app comes first, the WebDAV option needs CORS enabled on the WebDAV server (or a same-origin proxy), which the setup instructions will cover; the FocusFlow server sends the right headers itself.

### Security

- **Transport:** HTTPS only.
- **End-to-end encryption** (`src/domain/sync/crypto.ts`):
  - A random 256-bit **data key** encrypts every batch with AES-GCM, which also detects tampering. Each ciphertext is bound to its file name (additional data), so files can't be swapped.
  - The data key is stored in the sync folder in `vault.json`, wrapped twice:
    - by a key derived from the **sync passphrase** (PBKDF2-SHA256, 600,000 iterations, stored in the vault so it can be raised later; check current OWASP guidance before changing it);
    - by a key derived from a random **recovery key** (160 bits, shown once at setup as `XXXX-XXXX-…`, HKDF-SHA256).
  - Either secret unlocks the data, so a forgotten passphrase can be replaced from a device that's still syncing, or by joining with the recovery key. Losing both means the synced copy can't be read, but each device still has its local data.
  - The server sees only the vault (salts and wrapped keys), ciphertext, file names (which are timestamps with device ids) and file sizes.
  - **Implementations** (`cryptoProviders.ts`): the web uses the browser's WebCrypto. Android uses:
    - audited pure-JS AES-GCM and HKDF (`@noble/ciphers`, `@noble/hashes`);
    - the OS random generator (`expo-crypto`);
    - a native PBKDF2 (`modules/focusflow-kdf`, `javax.crypto.Mac`), because 600,000 iterations in plain JS would take an estimated 30 s or more on a phone. The app checks the native result against a published test vector before using it and falls back to JS otherwise.
    - Tests check that every provider produces identical bytes, and that vaults written by the first release still open.
- **Accounts:**
  - On the FocusFlow server, the administrator creates accounts (`node server.mjs add-user`); there is no self sign-up. Each device signs in once and gets its own revocable token (`revoke-devices` signs out a lost device). Passwords are stored as scrypt hashes, tokens as SHA-256 hashes, and repeated failed sign-ins are rate-limited.
  - With WebDAV, the account is whatever your WebDAV server uses (for Nextcloud, an app password is recommended).
- **What's stored on the device:** the server address, username, the WebDAV password or the server token, and the data key, so the device can keep syncing without asking. Turning sync off on the device deletes them.
  - **Web:** IndexedDB, under `SYNC_CONFIG_KEY`. Anyone with access to this browser profile can read them, as they can the task data itself.
  - **Android:** the secrets (password or token, data key) are in `expo-secure-store` (Keystore-backed) and excluded from Android backups. The rest is in app storage. After restoring the app onto a new phone, the secrets are gone, so the Sync screen asks you to join again.

## Phased plan

1. ✅ **Model migration (no network):** sync metadata, fractional ordering, deterministic repeat ids, automatic stamping of every local change.
2. ✅ **Merge engine (no network):** `applyRemoteChanges`, robust readers, and the convergence test suite.
3. ✅ **Sync on web:**
   - the transport interface (`src/sync/transport.ts`) with WebDAV (`webdav.ts`) and FocusFlow-server (`serverClient.ts`) implementations;
   - end-to-end encryption with passphrase and recovery key (`src/domain/sync/crypto.ts`);
   - the engine (`src/sync/engine.ts`): pull unseen batches, decrypt, merge; then push this device's changes since the last push as one batch named after its newest stamp;
   - the Sync screen (`/sync`, linked from Settings, the sidebar's cloud icon and the phone drawer): set up new sync or join existing (with passphrase or recovery key, replacing or merging this device's data), status, Sync now, change passphrase, turn off;
   - automatic sync (`src/sync/controller.ts`): on start, on returning to the app, 3 s after edits, and every minute while open. Merged data is saved before the cursor records it, so a crash can't skip batches;
   - the FocusFlow server (`server/`): dependency-free Node, admin CLI, Dockerfile, tests.
   - Verified with unit and integration tests (engine against a real WebDAV server and against the FocusFlow server) and in two browser contexts through both transports.
4. ✅ **Android and compaction:**
   - Sync on Android: the crypto providers and native PBKDF2 above; secrets in secure storage; the same Sync screen.
   - **Compaction:**
     - Once 50 batches have piled up since the newest snapshot, a device writes an encrypted snapshot (`batches/<stamp>.ffs`: every field with its stamp), then deletes only files it has itself merged.
     - This is safe with several devices compacting at once: merging is idempotent, and anything deleted is covered by the snapshot written first. Other devices merge snapshots like batches.
     - A randomized test runs concurrent syncing and compacting devices with random interleavings and compares them with a merge of every batch ever uploaded. It was checked to fail when cleanup is made unsafe.
     - A server that can't delete keeps its files and still works.
   - **Tombstone trimming:** records deleted more than 30 days ago keep only their deletion stamp, so old deletions cost little in storage and snapshots.
   - **Still to do:** try it on real phones (two phones plus the web app, joining with the passphrase and with the recovery key, offline edits, a large database). The native module is compiled by CI, but its runtime behaviour on a device hasn't been checked yet.

5. ✅ **Attachments** (`src/domain/attachments.ts`, `src/attachments/`, `src/sync/attachmentSync.ts`):
   - Records (`db.attachments`: owner, name, type, size) sync like any collection. Bytes live per device: files under the app's document directory on Android, an IndexedDB database of their own (`focusflow-files`) on the web.
   - After each data sync, a device uploads the files it has that the folder lacks, as `files/<id>.ffa`: the bytes encrypted with the data key (AES-GCM, the file name as associated data), in the same text format as batches. Other devices download a file only when it's opened.
   - Cleanup: a file is deleted (in the folder and locally) only once its attachment record, or the item it's on, has been deleted for 30 days (from the deletion's stamp). A file whose record a device hasn't received is never deleted, because that record may still be on its way.
   - Delete ops drop their items' attachments (`dropOrphanAttachments`); readers also hide attachments whose owner is missing after a merge.
   - Servers from before attachments answer 404 to `/v1/list/files`; data sync continues and the Sync screen shows a note.

## Risks and open points

- **WebDAV and the web app:** CORS needs one-time setup on your server, and I can't verify that setup from here (see the links above).
- **Background sync on Android** is limited by the OS. Sync will run when the app opens or returns to the foreground, not on a fixed schedule while it's closed.
- **Same-field conflicts** keep the later edit (see section 1).
- **Clock-skew edge cases** are handled by HLC, but a device whose clock is wildly wrong can still "win" until it corrects. HLC limits the damage rather than eliminating it.
- **Array fields merge as a whole:** adding different tags to the same action on two devices keeps one device's list. A set-merge for tags can come later.
- **Undo after a merge:** undo snapshots predate remote changes, so undoing after a sync could revert other devices' edits. The undo history is cleared whenever a sync merges changes into the data.
- **Graveyard growth:** deleted records keep their last values for 30 days, then only a deletion stamp.
- **"Erase all data", "Load sample data" and "Import backup"** sync as deletes and creates on every device. Their confirmations say so while sync is on.
- **Snapshot size:** a snapshot holds the whole state. Very large databases make large snapshots (the FocusFlow server accepts up to 20 MB by default; WebDAV servers and reverse proxies may have their own limits).
- **Passphrase normalisation:** passphrases are Unicode-normalised (NFC) where the JavaScript engine supports it. If an engine lacked `String.prototype.normalize`, passphrases with accented characters typed in decomposed form could fail to unlock. Not seen in practice; ASCII passphrases are unaffected.
- **Nextcloud CORS:** not verified against a real Nextcloud from here; the browser test used a WebDAV server behind a CORS proxy. The FocusFlow server sends CORS headers itself (`ALLOWED_ORIGINS`).
