# Running your own sync server

The FocusFlow sync server is a small, dependency-free Node.js program (or one Docker container). It stores only encrypted files and has no public sign-up: you create accounts.

The full instructions are in [server/README.md](https://github.com/smith8ca/FocusFlow/blob/main/server/README.md). In short:

```bash
docker build -t focusflow-sync server
docker volume create focusflow-data
docker run --rm -it -v focusflow-data:/data focusflow-sync node server.mjs add-user alex
docker run -d --name focusflow-sync -p 8787:8787 -v focusflow-data:/data \
  -e ALLOWED_ORIGINS=https://focusflow.example.com focusflow-sync
```

- **Use HTTPS:** put it behind a reverse proxy such as Caddy (`reverse_proxy localhost:8787`).
- **Accounts:** `add-user`, `set-password`, `list-users`, `revoke-devices`, `remove-user`.
- **`ALLOWED_ORIGINS`** must include the address of the web app if you use FocusFlow in a browser.
- **Backups:** back up the data folder if you like. Each device also has a full copy of your data.
- **Updating:** rebuild the image from the new `server/` folder and restart the container (`docker build …`, then `docker rm -f focusflow-sync` and `docker run …` as above). Your data is in the volume and stays. [Attachments](Attachments) need the server from FocusFlow 2.0 or later.
