# Running FocusFlow with Docker

`compose.yaml` at the root of the repository runs two containers:

| Service | Image | What it does |
| --- | --- | --- |
| `web` | `ghcr.io/chuckworks-engineering/focusflow-web` | The FocusFlow web app (nginx, port 8080). It also forwards `/v1/` to the sync server, so the app and sync share one address. |
| `sync` | `ghcr.io/chuckworks-engineering/focusflow-sync` | The FocusFlow sync server. It stores only encrypted files, in the `focusflow-data` volume. It has no port of its own: it's reached through `web`. |
| `caddy` (optional) | `caddy:2-alpine` | Automatic HTTPS with Let's Encrypt, under the `https` profile. |

Images are published for `linux/amd64` and `linux/arm64` (for example a Raspberry Pi 4/5) on every release tag.

> **Moved from `ghcr.io/smith8ca`.** Releases up to 2.7.0 were published as `ghcr.io/smith8ca/focusflow-web` and `ghcr.io/smith8ca/focusflow-sync`. Newer releases are only published under `ghcr.io/chuckworks-engineering/`: if your own `compose.yaml` still names the old images, change `smith8ca` to `chuckworks-engineering` in both `image:` lines, then `docker compose pull && docker compose up -d`. Your data volume is unaffected.

## Quick start

```bash
curl -O https://raw.githubusercontent.com/Chuckworks-Engineering/FocusFlow/main/compose.yaml
cat > .env <<'ENV'
FOCUSFLOW_USER=alex
FOCUSFLOW_PASSWORD=choose-a-long-password
ENV
docker compose up -d
```

The sync server creates that account the first time it starts. It never changes an existing account afterwards, so you can leave the lines in `.env` or remove them. Either way, the password you'll use from then on is the one set in the app.

Open `http://<host>:8080`. To sync, open **Sync**, choose **FocusFlow server**, and enter the **same address** you opened FocusFlow at (for example `https://tasks.example.com`), with that account. On Android, enter that address too.

`compose.yaml` only pulls the published images; it doesn't need a copy of the repository. To build the images yourself from a copy of the repository, add `compose.build.yaml` on top:

```bash
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

## HTTPS

Browsers only allow the encryption FocusFlow's sync uses (WebCrypto) on **HTTPS** or on `localhost`. Plain `http://192.168.1.20:8080` opens the app, but sync won't work there in a browser. The Android app doesn't have this restriction, but you should still use HTTPS for anything that crosses the internet.

There are two ways to get HTTPS:

- **The bundled Caddy service** (a domain whose DNS points at this host, and ports 80 and 443 free):

  ```bash
  FOCUSFLOW_DOMAIN=tasks.example.com docker compose --profile https up -d
  ```

  Caddy gets and renews the certificate itself.

- **Your own reverse proxy** (Caddy, Traefik, nginx Proxy Manager, a Cloudflare tunnel…): point it at port 8080 of the `web` container. Allow uploads of at least 25 MB, because attachments can be about 14 MB encrypted.

## Settings

Put these in a `.env` file next to `compose.yaml`, or in the environment:

| Variable | Default | Meaning |
| --- | --- | --- |
| `FOCUSFLOW_VERSION` | `latest` | Image tag to run, e.g. `2.1.0` to pin a release |
| `FOCUSFLOW_PORT` | `8080` | Port on the host for the web app |
| `FOCUSFLOW_DOMAIN` | — | Domain for the `https` profile |
| `FOCUSFLOW_USER` / `FOCUSFLOW_PASSWORD` | — | The sync account to create on first start (8+ character password). Ignored once the account exists. |
| `FOCUSFLOW_ALLOWED_ORIGINS` | empty | Other web origins allowed to call the sync server, if you also use a FocusFlow web app hosted elsewhere. The bundled app doesn't need it. |

Inside the `web` container, `FOCUSFLOW_SYNC_UPSTREAM` (default `http://sync:8787`) sets where `/v1/` goes, and `FOCUSFLOW_RESOLVER` (default `127.0.0.11`, Docker's DNS) sets how that name is looked up.

The sync server runs with `TRUST_PROXY=1` in compose, so failed sign-ins are rate-limited per real client and not per proxy. nginx works out the client's address from `X-Forwarded-For` only when the request comes from a private network (another proxy in front of it).

## Accounts

In the app, **Sync → Account** (FocusFlow server only) lets you:
- see which devices are signed in, and sign any of them out;
- change your account password, optionally signing out your other devices.

The account password is only for signing in to the server. Your **sync passphrase**, which encrypts your data, is separate and is changed under **Change passphrase…**.

For other accounts, or if you've forgotten the password, use the server's commands:

```bash
docker compose exec sync node server.mjs add-user alex
docker compose exec sync node server.mjs set-password alex
docker compose exec sync node server.mjs list-users
docker compose exec sync node server.mjs revoke-devices alex
docker compose exec sync node server.mjs remove-user alex
```

## Dashboard (Homepage)

To show your **Today**, **Overdue** and **Flagged** counts on a [Homepage](https://gethomepage.dev/) dashboard:

1. In the app, open **Sync → Account → Dashboard counts → Turn on dashboard counts…** and copy the token it shows once.
2. Put it in `.env` as `FOCUSFLOW_DASHBOARD_TOKEN=…`.
3. Add Homepage's Custom API widget to the `web` service's labels:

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

Homepage fetches the URL itself, so it must be reachable from the Homepage container. `http://sync:8787` works when Homepage shares a Docker network with the `sync` container; otherwise use the web app's address (`https://focusflow.example.com/v1/dashboard`). With several Homepage instances, use `homepage.instance.<name>.widget…` as for your other labels. Details: [Sync → Dashboard counts](https://github.com/Chuckworks-Engineering/FocusFlow/wiki/Sync#dashboard-counts-homepage) in the wiki.

## Updating

```bash
docker compose pull && docker compose up -d
```

Your data is in the `focusflow-data` volume and isn't touched. Browsers pick up the new web app the next time it's opened, because `index.html` is never cached.

## Backups

Back up the `focusflow-data` volume, for example:

```bash
docker run --rm -v focusflow_focusflow-data:/data -v "$PWD":/backup alpine tar czf /backup/focusflow-data.tgz -C /data .
```

The volume holds only encrypted files and hashed passwords (plus the Today/Overdue/Flagged counts, if you turned on [dashboard counts](#dashboard-homepage)). Each device also keeps a full copy of your data, and the app can export JSON backups.

## Only the web app

If you sync through WebDAV (e.g. Nextcloud) instead, delete the `sync` service (and `depends_on`) from `compose.yaml`. The web app runs on its own, and `/v1/` answers 502.
