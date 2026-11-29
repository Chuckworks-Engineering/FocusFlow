# Integrations design: MCP and syncing with other task apps

Status: **draft for review** (issue [#16](https://github.com/smith8ca/FocusFlow/issues/16)). Nothing here is built yet. The decisions marked **Proposed** need an OK before implementation starts; the questions at the end need answers.

## Goals

1. **MCP:** let AI assistants (Claude, other MCP clients) read and change FocusFlow data. For example: "what's in Today?", "add *call the bank* to Errands", "help me process my Inbox", "what's due this week in Work?".
2. **Other task apps:** two-way sync with apps such as **Tasks.org** on Android, so FocusFlow can live alongside them, starting with lists you choose.
3. Keep FocusFlow's promises: **end-to-end encryption stays the default**, data stays on infrastructure you control, and nothing leaves FocusFlow's encrypted sync unless you turn it on for that purpose.

### Non-goals (for now)

- A hosted FocusFlow cloud or public MCP service.
- Syncing with Google Tasks or Microsoft To Do (proprietary APIs; Tasks.org syncs with them itself).
- Sharing lists with other people.

## The constraint that shapes everything

FocusFlow's synced data is end-to-end encrypted (see [SYNC_DESIGN.md](SYNC_DESIGN.md)): the WebDAV folder or FocusFlow server only stores ciphertext, and only devices holding the data key can read it. So:

- An MCP server **on the sync server** can't read your tasks unless the server is given the key, which would defeat end-to-end encryption.
- A CalDAV server, like the one Tasks.org syncs with, stores tasks **in plain text**. Anything mirrored there is outside FocusFlow's encryption by definition.

Both integrations therefore need a component that **holds the data key**, like a phone or a browser does.

## Proposed architecture: a headless "bridge" device

A small Node program, **`focusflow-bridge`** (a new `bridge/` folder in this repo), that **joins sync like any other device**: with the sync passphrase or the recovery key, using the same engine, merge rules and crypto (`src/sync/engine.ts`, `src/domain/sync`). It keeps its own local replica, pulls and pushes encrypted batches, and exposes:

- an **MCP server** (part 1), and
- optionally, a **CalDAV connector** for chosen lists (part 2).

```
 phone ─┐                         ┌─ MCP client (Claude Desktop, …) ── stdio ─┐
 web ───┼── encrypted batches ──── │ WebDAV / FocusFlow server │              │
        │                         └──────────────▲────────────┘              │
        │                                        │ encrypted batches          │
        │                              ┌─────────┴─────────┐                  │
        │                              │ focusflow-bridge   │◀─────────────────┘
        │                              │ (a sync device)    │── CalDAV (plain) ──▶ Nextcloud / Radicale … ◀── Tasks.org
        │                              └────────────────────┘
```

Why one bridge for both:

- **One place holds the key outside your phones and browsers,** and it runs where you choose: your laptop, a home server, or the machine running the FocusFlow server. That's not the same as giving the sync server the key: the bridge is a separate process you opt into, and you can revoke it like any device.
- **No new merge logic for FocusFlow data.** The bridge's edits are ordinary local changes, stamped with its own device id, so they merge with everything else under the existing per-field rules and convergence tests.
- **No browser limits.** CalDAV from a browser would need CORS on the CalDAV server, as WebDAV does today. A Node process doesn't.

Costs:

- **Something to run:** a process, plus its local state (a plaintext replica and the data key) on that machine. The state file must be readable only by its owner, and the docs must say so plainly.
- **Reusing the app's code:** the domain and sync code is TypeScript written for the app. The bridge needs a build step, probably bundling with esbuild into one Node file. The crypto providers need a Node provider; Node has WebCrypto, so this should be small, but it must stay byte-identical (`providers.test.ts`).
- **Freshness:** changes made through the bridge reach your phone at the phone's next sync, and phone changes reach the bridge at its next pull. The bridge pulls before answering and pushes right after a write.

**Proposed:** build the bridge as the foundation for both parts.

**Alternatives considered:**

| Option | Why not (for now) |
| --- | --- |
| MCP endpoint inside the FocusFlow sync server, with the key given to the server | Breaks end-to-end encryption for everyone using that server. It could be an explicit opt-in later, but not the default. |
| MCP inside the app (phone or browser) | Phones can't host a server for desktop AI clients reliably, and a browser tab can't be launched by an MCP client. |
| CalDAV sync inside the app | Works on Android, but on the web it needs CORS on the CalDAV server. It also runs only while the app is open, and it would duplicate the bridge's work. A possible later addition. |

## Part 1: MCP

### Protocol facts (checked 29 Nov 2026)

- **Spec version:** the current revision is [2026-07-28](https://modelcontextprotocol.io/specification/latest/basic/transports).
- **Transports:** it defines two standard transports:
  - **stdio:** the client launches the server and they exchange newline-delimited JSON-RPC.
  - **Streamable HTTP:** one POST endpoint. The 2026-07-28 revision changed its behaviour from earlier versions; see the [Streamable HTTP page](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).
- **SDK:** the TypeScript SDK is [`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk), version 1.32.2 (MIT, Node ≥ 18).
- **To verify when building:**
  - which spec revisions that SDK version implements;
  - the current shape of tool annotations (read-only and destructive hints);
  - the authorization requirements for HTTP servers.

### Proposed shape

- **Transport:** stdio first (`focusflow-bridge mcp`), so a desktop MCP client starts it locally. No network listener and no auth to get right on day one. Streamable HTTP, behind a token or OAuth as the spec requires, can come later for remote use.
- **Read tools:**

  | Tool | Returns |
  | --- | --- |
  | `list_view` | A built-in perspective (`inbox`, `today`, `forecast`, `flagged`, `anytime`, `someday`, `review`) or a custom one by name, as the app's sections would show it. |
  | `search` | Actions and notes matching text. |
  | `get_action` | One action with its project, tags, dates, note and sub-actions. |
  | `list_projects` / `list_tags` | The library and the tag tree, with counts. |

- **Write tools,** all through the existing `ops`, so behaviour matches the app:

  | Tool | Does |
  | --- | --- |
  | `add_action` | Takes Quick Entry syntax (`#tag ::project ! @due(fri)`), plus optional explicit fields. |
  | `update_action` | Title, note, due, defer, flag, estimate, tags. |
  | `complete_action` / `uncomplete_action`, `move_action`, `drop_action` | As named. |
  | `add_project` | Creates a project. |

- **Left out of v1:** deleting anything, editing settings, sync setup, and bulk "process everything" operations. Drop instead of delete, because a drop can be undone in the app and a delete can only be undone on the device that made it.
- **Safety:**
  - Mark read tools read-only and the rest as writes, so clients can ask before running them.
  - Cap writes per call (for example 25 actions).
  - Each write returns a short summary of what changed, which the assistant can show you.
  - The bridge keeps a local log of its writes, so a later `undo_last` tool or the app can show "changed by MCP".
- **Attribution:** the bridge is a device named, for example, *MCP on laptop*. Showing "changed on <device>" in the app's inspector would be a separate small feature, and it would help here.

## Part 2: syncing with Tasks.org and other CalDAV apps

### Facts (from [tasks.org/docs/sync](https://tasks.org/docs/sync/) and [pricing](https://tasks.org/pricing/), checked 29 Nov 2026)

- **Sync services:** Tasks.org syncs with:
  - its own cloud;
  - Google Tasks and Microsoft To Do;
  - **CalDAV** and **DAVx⁵**, both CalDAV-based;
  - **EteSync**;
  - **DecSync CC**, which syncs through files.
- **Cost:** the self-hosted options (CalDAV, DAVx⁵, EteSync) need its name-your-price subscription. Google Tasks and Microsoft To Do are free.
- **What syncs over CalDAV:**
  - title, due date and time, start time;
  - creation, modification and completion dates;
  - multi-level subtasks, description, priority, location, tags, recurrence and reminders;
  - manual sorting.
- **The common ground:** CalDAV task lists (VTODO, RFC 5545; collections, RFC 4791) are what FocusFlow should target. That also covers Nextcloud Tasks, Thunderbird, Apple Reminders through iCloud CalDAV (to verify), and others.

### Proposed approach

- **What syncs:** you choose **which projects** (and optionally the Inbox) to mirror. Each becomes one CalDAV task list, and nothing else leaves FocusFlow's encryption. The UI must say plainly that mirrored lists are stored unencrypted on the CalDAV server.
- **Where:** in the bridge (see above). Each mapped list is polled. The bridge uses `sync-collection` (RFC 6578) where the server supports it, and otherwise compares ETags of the list.
- **Identity:** each FocusFlow action keeps the VTODO `UID` it was given, stored in a mapping table in the bridge's state. Tasks created in Tasks.org get new FocusFlow ids.
- **Merging:** the bridge keeps the **last-synced version** of each VTODO and does a three-way, per-field comparison.
  - A field changed only on one side wins.
  - A field changed on both sides keeps the newer change: CalDAV `LAST-MODIFIED` against the FocusFlow field's stamp. Same-field conflicts are rare for one person.
  - Changes from CalDAV become ordinary FocusFlow edits made by the bridge device, so they then sync to your phones as usual.
- **Deletes:** a task deleted in Tasks.org is deleted in FocusFlow. An action deleted in FocusFlow is deleted from the CalDAV list. A project un-mapped from the bridge simply stops syncing; nothing is deleted.

### Field mapping (proposed; to verify against Tasks.org's behaviour)

| FocusFlow | CalDAV VTODO (RFC 5545) | Notes |
| --- | --- | --- |
| Project (mirrored) | A task list (calendar collection) | Folders, project type (sequential, single actions), review interval and On Hold aren't representable. They stay FocusFlow-only. |
| Title | `SUMMARY` | |
| Note | `DESCRIPTION` | Plain text; FocusFlow notes are plain too. |
| Due | `DUE` | All-day vs timed: FocusFlow uses default times (Settings), so the reverse mapping needs a rule. |
| Defer | `DTSTART` | Tasks.org calls this the start date or time (to verify that it uses `DTSTART`). |
| Completed | `STATUS:COMPLETED` + `COMPLETED` | |
| Dropped | `STATUS:CANCELLED` | |
| Flagged | `PRIORITY` (1 = high) | Lossy: any priority 1–4 from Tasks.org could read as flagged. Needs a decision. |
| Tags | `CATEGORIES` | By name; unknown names create tags (like Quick Entry `#tag`). |
| Sub-actions | `RELATED-TO;RELTYPE=PARENT` | Multi-level; Tasks.org supports multi-level subtasks over CalDAV. |
| Order | `X-APPLE-SORT-ORDER` (to verify) | Manual sort over CalDAV appears to rely on this de-facto extension; check what Tasks.org writes before relying on it. |
| Repeat | `RRULE` | Simple rules (every N days, weeks, months, years) map directly. FocusFlow's *defer again* / *due again* modes don't, so keep them FocusFlow-only (an `X-FOCUSFLOW-REPEAT` property). |
| Estimate | `X-FOCUSFLOW-ESTIMATE` | Ignored by other apps but kept on the server. |
| Inherited dates and flags | — | Only an action's own values are written; inheritance is computed in FocusFlow. |

### A smaller first step

**Export to `.ics`**, one way, in the app: a project or the Inbox as a VTODO file you can import elsewhere. It needs no server or bridge, and it exercises the field mapping. **Import** from `.ics` could follow. This is useful on its own and de-risks the mapping before two-way sync.

## Phased plan (proposed)

1. **`.ics` export** in the app (web and Android): the mapping above, one way, with tests.
2. **Bridge skeleton:**
   - a Node CLI that joins sync (passphrase or recovery key), keeps a local replica, and pulls and pushes;
   - a Node crypto provider (byte-identical, tested);
   - a state file that only its owner can read.
3. **MCP, read-only:** stdio server with the read tools. Try it with an MCP client.
4. **MCP writes:** the write tools, limits, a write log, and the device name.
5. **CalDAV mirror, one way** (FocusFlow → CalDAV) for chosen projects. Check how Tasks.org displays them.
6. **CalDAV two-way:** three-way merge, deletes, conflicts. Test against Nextcloud and Radicale, and against Tasks.org on a phone.

Each phase ends with tests, docs (wiki and README), and an issue for whatever is left.

## Open questions for you

1. **Bridge OK?** Are you fine running a small extra program (on a laptop or home server) for MCP and CalDAV, rather than giving the sync server your key?
2. **Where would you run it?** Same machine as your MCP client (simplest: stdio), or a home server (needs the HTTP transport and auth sooner)?
3. **MCP write permissions:** which writes should exist in v1? Is *drop* acceptable, while *delete* stays out?
4. **Which lists to mirror to Tasks.org first?** And which CalDAV server do you use with Tasks.org: Nextcloud (your Tasks.org already shows a Nextcloud account), Radicale, or something else?
5. **Flag ↔ priority:** should a flagged action become priority *high* in Tasks.org, and which Tasks.org priorities should count as flagged on the way back?
6. **Start with `.ics` export?** Or go straight to the bridge?

## Risks

- **Plaintext outside FocusFlow's encryption:**
  - The bridge's state file holds the key and a plaintext replica.
  - CalDAV lists are stored unencrypted on the CalDAV server.
  - Both must be opt-in and clearly labelled.
- **Lossy mapping:** project types, folders, review, On Hold, inherited dates and FocusFlow-specific repeat modes don't exist in CalDAV. Round-trips must never destroy FocusFlow-only data (keep it in `X-` properties or in the bridge's state).
- **Assistants making mistakes:** writes are limited, logged and reversible where possible, but a model can still file things wrongly. Read-only mode should be a switch.
- **Protocol churn:** MCP has had several revisions in two years, and the 2026-07-28 revision changed Streamable HTTP. Pin the SDK, and re-check the spec when building.
- **Tasks.org specifics** (exact properties for start date, order and priority) are inferred from its docs and the RFCs, not tested. Phase 5 is where they get verified.
