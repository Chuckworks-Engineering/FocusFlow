# FocusFlow sync server

A small self-hosted server that FocusFlow devices sync through. It is a plain
file store with accounts. **It never sees your tasks**: every device encrypts
its changes before uploading them, and the key never leaves your devices (see
[`docs/SYNC_DESIGN.md`](../docs/SYNC_DESIGN.md)).

- Node.js 20 or newer, no dependencies.
- Accounts are created by the server's administrator. There is no public sign-up.
- Each device signs in once with the username and password and gets its own
  token, which can be revoked.

## Run it

```bash
cd server
node server.mjs add-user alex        # asks for a password (at least 8 characters)
ALLOWED_ORIGINS=https://focusflow.example.com node server.mjs serve
```

With Docker:

```bash
docker build -t focusflow-sync server
docker volume create focusflow-data
docker run --rm -it -v focusflow-data:/data focusflow-sync node server.mjs add-user alex
docker run -d --name focusflow-sync -p 8787:8787 -v focusflow-data:/data \
  -e ALLOWED_ORIGINS=https://focusflow.example.com focusflow-sync
```

On the server, the password prompt shows what you type. To avoid that, pipe it
in (`printf '%s' "$PW" | node server.mjs add-user alex`) or set
`FOCUSFLOW_PASSWORD` for that one command.

## Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Port to listen on |
| `HOST` | `0.0.0.0` | Address to listen on |
| `DATA_DIR` | `./data` (`/data` in Docker) | Where accounts and encrypted files are kept |
| `ALLOWED_ORIGINS` | `*` | Comma-separated web origins allowed to call the API from a browser. The web app needs its origin here. `*` allows any origin. This is acceptable because sign-in uses tokens, not cookies, but listing your origin is tidier. |
| `INITIAL_USER`, `INITIAL_PASSWORD` (or `INITIAL_PASSWORD_FILE`) | — | Creates this account when the server starts, if it doesn't exist yet. An existing account is never changed. In `compose.yaml` they come from `FOCUSFLOW_USER` / `FOCUSFLOW_PASSWORD`. |
| `MAX_BODY_BYTES` | `20971520` | Largest upload accepted (20 MB). Snapshots hold the whole (encrypted) state, so very large databases need more; your reverse proxy may have its own limit |

## Admin commands

```bash
node server.mjs add-user <name>        # create an account
node server.mjs set-password <name>    # change a password
node server.mjs list-users             # accounts and their signed-in devices
node server.mjs revoke-devices <name>  # sign out every device (e.g. a lost phone)
node server.mjs remove-user <name>     # delete an account and all its data
```

Run them with the same `DATA_DIR` as the server. They can run while it is serving.

## Use HTTPS

Passwords and tokens travel in requests, so anything beyond your own machine
must use HTTPS. Put the server behind a reverse proxy that handles
certificates. For example, a [Caddy](https://caddyserver.com) `Caddyfile`:

```
sync.example.com {
  reverse_proxy localhost:8787
}
```

## What is stored

- `DATA_DIR/accounts.json`: usernames, scrypt password hashes, and SHA-256
  hashes of device tokens. It holds no plain passwords or tokens.
- `DATA_DIR/files/<user>/vault.json`: the encrypted key vault. Without the
  sync passphrase or recovery key it is useless.
- `DATA_DIR/files/<user>/batches/*.ffb` and `*.ffs`: encrypted change batches and snapshots. Devices delete old ones themselves after writing a snapshot.
- `DATA_DIR/files/<user>/files/*.ffa`: encrypted attachment files (one per attachment). Devices delete them 30 days after the attachment was removed. Each upload is limited by `MAX_BODY_BYTES` (20 MB by default; the app limits files to 10 MB, which is under 14 MB encrypted).

Back up `DATA_DIR` if you like. Your devices also keep full copies of your
data, so losing the server loses nothing but the sync history.

## Behind a reverse proxy

Set `TRUST_PROXY=1` when the server is reached only through a reverse proxy (such as the FocusFlow web container in [`compose.yaml`](../compose.yaml)). The server then takes the client's address from the last `X-Forwarded-For` entry, so repeated failed sign-ins are limited per client and not for everyone behind the proxy. Leave it unset when clients connect directly, or they could choose their own address.

## API (v1)

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `GET /v1/health` | — | `{ok: true}` |
| `POST /v1/login` `{username, password, device}` | — | `{token}`. Repeated failures from one address are refused with 429 for 15 minutes. |
| `GET /v1/me` | Bearer | `{username}` |
| `POST /v1/logout` | Bearer | Revokes this token |
| `GET /v1/account` | Bearer | `{username, devices: [{id, name, createdAt, lastSeenAt, current}]}`. `id` is a 16-character prefix of the token's hash, never the token. `lastSeenAt` is updated at most hourly. |
| `POST /v1/account/password` `{current, password, signOutOthers}` | Bearer | Changes the password: 403 if `current` is wrong (rate-limited like sign-in), 400 if `password` is under 8 characters. `{signedOut}` counts the other devices signed out. |
| `DELETE /v1/account/devices/<id>` | Bearer | Signs out one of this account's devices |
| `GET /v1/list/batches` | Bearer | `{names: [...]}` |
| `GET`/`PUT /v1/files/vault.json` | Bearer | The vault |
| `GET`/`PUT`/`DELETE /v1/files/batches/<name>.ffb` or `.ffs` | Bearer | A batch or snapshot |
| `GET /v1/list/files` | Bearer | `{names: [...]}`: attachment files (since 2.0; older servers answer 404, which the app reports as "update the server") |
| `GET`/`PUT`/`DELETE /v1/files/files/<id>.ffa` | Bearer | An encrypted attachment file |

Tests: `npm test` in this folder (or `npm run test:server` from the repository root).
