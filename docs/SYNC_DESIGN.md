# Sync design (draft for decision)

Status: **proposal**. Nothing here is implemented yet. The decisions needed from you are listed at the end.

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

## Proposed approach

### 1. Merge model: per-field "last writer wins" with hybrid logical clocks

Each record keeps, per field, the timestamp of its last change. On merge, for each field, the newer change wins.

- Timestamps are **hybrid logical clocks** (HLC): wall-clock time combined with a counter and a device id. They order changes consistently even when device clocks drift, and ties are broken deterministically by device id.
- Per-field rather than per-record: renaming an action on your phone while flagging it on the web keeps both changes.
- This is the same idea as a simple CRDT (an "LWW map"). With small JSON records it's easy to implement and test in `src/domain`, with no new heavy dependencies.

Concurrent edits to the **same field** keep the later one, so if you retitle the same action on two devices offline, one title wins. That seems acceptable for a personal task manager. The note field is the one place a text merge might be worth adding later.

### 2. Model changes needed (one-time migration)

| Change | Why |
| --- | --- |
| Tombstones: `deletedAt` (plus HLC) instead of removing records | Deletes must sync; tombstones can be compacted after all devices have seen them |
| Fractional order keys (e.g. strings that sort between neighbours) instead of renumbering | A move changes only the moved record |
| Deterministic id for the next occurrence of a repeat (derived from the action id and occurrence) | Completing on two devices yields one next occurrence, not two |
| Per-field HLC metadata on every record | The merge model above |
| A per-device id and a "last synced" cursor | Incremental sync |

Existing data migrates automatically: each field's clock starts from the record's `modifiedAt`.

### 3. Repair after merging

Merging independent edits can produce states no single device created. A pure "repair" step runs after each merge:

- An action whose project was deleted elsewhere moves to the Inbox rather than vanishing. The same goes for a sub-action whose parent was deleted: it moves up a level.
- Tag/folder cycles (A under B on one device, B under A on another) are broken deterministically.
- Group completion ("complete with last action") is re-evaluated.

All of this belongs in `src/domain` with unit tests, including randomized tests that merge arbitrary edit sequences in different orders and check that every device converges to the same data.

### 4. What travels over the wire

Each device appends its changes to a log: small batches of `{entity, id, field, value, hlc}`. Syncing means *push my changes since the last sync* and *pull everyone else's*, then merge and repair. Occasionally a device writes a **snapshot** so new devices don't replay the whole history, and old change batches can be pruned.

Because the merge is order-independent, the transport only has to store and deliver batches. That's what lets the transport be swappable (next section).

## Transport options

| Option | How it works | Pros | Cons |
| --- | --- | --- | --- |
| **A. Your WebDAV server (e.g. Nextcloud)** | Each device writes change-batch files to a FocusFlow folder; others read new files. This is the model OmniFocus supports alongside its own server ([Omni docs](https://support.omnigroup.com/documentation/omnifocus/mac/3.12/en/getting-synced/)) | No server code to run or maintain; uses storage you already control; works offline-first naturally | **Browser access needs CORS**, which Nextcloud doesn't allow by default ([1](https://amosproj.github.io/amos2021ws03-teams-to-nextcloud/Documentation/EnablingCORSonNextcloud.html), [2](https://help.nextcloud.com/t/response-to-preflight-request-doesnt-pass-access-control-check-no-access-control-allow-origin-header-is-present-on-the-requested-resource/203860)). The web app would need a reverse-proxy/CORS config on your server or a small proxy. Android is unaffected. Polling only, no instant push. |
| **B. A small self-hosted FocusFlow sync server** | A tiny open-source service (one Docker container, SQLite) storing change batches per account | Full control of CORS and auth, so web works cleanly; can push updates over WebSockets; still your infrastructure | Code to write, host, back up and keep secure; needs a server with HTTPS |
| **C. Hosted backend (e.g. Supabase, Firebase)** | Store change batches in a managed database with its auth | No server to run; accounts and HTTPS handled | Third-party dependency and terms; data off your infrastructure; possible costs; some lock-in |
| **D. A sync engine (e.g. PowerSync, Electric)** | Use a product built for local-first sync | Mature conflict handling | Built around a Postgres backend; reported licensing restrictions ("source-available") for some; much heavier than this app needs ([comparison](https://kanopylabs.com/blog/electric-sql-vs-powersync-vs-livestore-local-first), [overview](https://www.pistack.xyz/posts/2026-10-21-local-first-sync-engines-electricsql-powersync-triplit/)). These are blog comparisons, so verify against vendor docs before relying on them. |

**Recommendation:** build the merge model in-house, behind a small transport interface. Then start with **A (WebDAV/Nextcloud)** if Android-first syncing with zero new servers matters most, or **B (self-hosted server)** if the web app must sync smoothly from day one. The data and merge code are identical either way; only the transport differs, and adding the other later is a contained change.

### Security

- **Transport:** HTTPS only.
- **Credentials:** stored with the OS's secure storage on Android, and kept in memory or the browser's credential store on web.
- **Optional end-to-end encryption:** a passphrase encrypts change batches on the device, so the server only ever sees ciphertext. OmniFocus works this way. It's worth doing if the data lives on a server you don't fully trust. The Android crypto library still needs to be chosen and verified, so treat this as phase 4.

## Phased plan

1. **Model migration (no network):** tombstones, fractional ordering, deterministic repeat ids, per-field HLC metadata, a schema v2 migration. Behaviour is unchanged for you; fully unit-tested.
2. **Merge and repair engine (no network):** pure functions plus a convergence test suite (many simulated devices, random edits, random delivery order).
3. **First transport** (your choice of A or B), with a Settings → Sync screen, status ("Synced 2 min ago", errors) and manual "Sync now"; background sync on app start, on return to the foreground, and periodically while open.
4. **Hardening:** encryption (if chosen), snapshot and compaction, the second transport if wanted, and on-device testing with two phones plus the web app.

Phases 1–2 are worthwhile even before the transport decision: they make the data model sync-ready and are testable here without any server.

## Risks and open points

- **WebDAV and the web app:** CORS needs one-time setup on your server, and I can't verify that setup from here (see the links above).
- **Background sync on Android** is limited by the OS. Sync will run when the app opens or returns to the foreground, not on a fixed schedule while it's closed.
- **Same-field conflicts** keep the later edit (see section 1).
- **Clock-skew edge cases** are handled by HLC, but a device whose clock is wildly wrong can still "win" until it corrects. HLC limits the damage rather than eliminating it.

## Decisions needed

1. **Transport:** A (your WebDAV/Nextcloud), B (self-hosted FocusFlow server), or C (a hosted service)?
2. **Web priority:** must the web app sync in the first release, or is Android ↔ Android/backup enough to start?
3. **End-to-end encryption:** wanted in the first release, later, or not needed?
4. **Go-ahead for phases 1–2** (model migration and merge engine) while the transport is decided?
