# focusflow-mcp

An MCP server (stdio) that gives an AI assistant access to FocusFlow. It joins sync as its own device: it keeps a replica, pulls before every tool call, makes changes with the app's own domain operations, and pushes them right away. The sync server only ever sees encrypted data.

User guide: [docs/wiki/AI-Assistants.md](../docs/wiki/AI-Assistants.md).

```bash
npm ci && npm run build                 # → dist/focusflow-mcp.mjs (one file, needs only Node 20+)
node dist/focusflow-mcp.mjs setup       # sign in, unlock once
node dist/focusflow-mcp.mjs             # serve MCP on stdin/stdout
node dist/focusflow-mcp.mjs status      # sync once and report
```

Releases attach the same bundle as `focusflow-mcp-<version>.mjs` (built by `.github/workflows/android-release.yml`, which sets `FOCUSFLOW_VERSION` so `--help` shows the app's version). `npm ci` here is enough to build: the shared code's own dependencies (`@noble`) are installed here too.

## Layout

- The tools (names, JSON Schemas, handlers) and the UI-less device live in `../src/agent/` (React-free, tested with vitest from the repository root). Keep tool logic there, not here.
- `src/server.ts` wires them to the SDK's low-level `Server` (list/call tools); `src/main.ts` is the CLI.
- `src/setup.ts` does the setup conversation. It saves a device token (FocusFlow server) or WebDAV password, plus the data key. The account password and the sync passphrase are never saved.
- `src/files.ts` handles `config.json` and `state.json` (mode 0600, refused when other users can read them, written atomically). It also holds `state.lock`, which lets several server processes share one replica.
- `build.mjs` bundles everything with esbuild.

## Checks

```bash
npm run typecheck      # here
npm run build          # then, from the repository root:
npx vitest run mcp/test   # end-to-end: setup against the real sync server, MCP client over stdio
```

The end-to-end test is skipped when `dist/` hasn't been built.
