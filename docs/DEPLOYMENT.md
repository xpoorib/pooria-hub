# Deployment

## Single node with Docker (recommended)

```sh
cp .env.example .env
# edit PUBLIC_ORIGIN (must match the public URL) and, ideally, IP_HASH_SALT
docker compose up -d --build
docker compose exec hub node -e "fetch('http://127.0.0.1:8787/api/v1/health').then(r=>r.json()).then(console.log)"
```

The image builds the POORIA toolchain from source (git, make, gcc, python3), builds
the API and the SPA, and runs as an unprivileged user (uid 10001) with a read-only
root filesystem, a 64 MiB `/tmp` tmpfs, `no-new-privileges` and all capabilities
dropped. State lives in the `hub-data` volume (`DATA_DIR=/data`).

First start:

```sh
docker compose exec hub node --import tsx apps/api/src/scripts/seed.ts   # only in the dev image
```

The runtime image ships without `tsx`; seed a fresh volume by running the seed
inside the image **before** pruning, or from a checkout against the same volume:

```sh
DATA_DIR=./data npm run seed        # from a checkout, same directory the volume mounts
```

Seed data is idempotent; re-running only fills gaps.

## Bare metal / VM

```sh
npm ci
npm run bootstrap:por
npm run seed
npm run build
NODE_ENV=production PUBLIC_ORIGIN=https://hub.example.com PORT=8787 \
  DATA_DIR=/var/lib/pooria-hub POR_BIN=./vendor/pooria/por \
  node apps/api/dist/server.js
```

Use a systemd unit or a process supervisor. The process serves the SPA, `/api/v1`
and `/registry` on one port.

## Reverse proxy

Terminate TLS in front of the app (Caddy, nginx, Traefik):

- `PUBLIC_ORIGIN=https://hub.example.com` — this drives cookie `Secure`, HSTS and
  the absolute URLs inside the POORIA registry documents. If it is wrong, `por
  install` still works but downloads point at the wrong host.
- Forward `X-Forwarded-For`; `TRUST_PROXY=true` is the default so rate limiting and
  IP hashing see the client address.
- Pass websocket/HTTP2 upgrades if your proxy needs them; the app is plain HTTP/1.1.
- Do not add `Access-Control-Allow-Origin: *` yourself for `/api`; the registry
  routes set CORS deliberately.

## Configuration

Every variable is documented in `.env.example`. The ones that matter in production:

| Variable | Why |
|---|---|
| `PUBLIC_ORIGIN` | cookies, CSRF origin check, registry download URLs |
| `DATA_DIR` | database, archives, seed credentials |
| `POR_BIN` | absolute path to `por` (default `./vendor/pooria/por`) |
| `PLAYGROUND_ISOLATION` | `docker` (strongest), `subprocess`, `disabled`, `auto` |
| `IP_HASH_SALT` | stable, secret salt for stored IP hashes |
| `COOKIE_SECURE` | `auto` follows `PUBLIC_ORIGIN`; set `always` behind TLS |
| `ALLOWED_ORIGINS` | extra origins allowed to POST (e.g. a separate admin host) |
| `ADMIN_USERS` | comma-separated usernames promoted to admin at login |
| `GITHUB_TOKEN` | optional; raises limits for release/star lookups |
| `RATE_LIMIT_MAX` | global per-IP requests/minute (default 600) |

## Playground in production

`PLAYGROUND_ISOLATION=docker` needs a Docker socket and an image that contains the
`por` binary, for example:

```sh
docker build -f Dockerfile.sandbox -t pooria/pooria-sandbox:0.1.0 .
```

The sandbox container is started per run with `--network none`, a read-only root,
tmpfs `/tmp`, memory/CPU/PID limits and a non-root user. If no daemon is reachable,
`auto` falls back to the subprocess backend and `/api/v1/playground/status` reports
which backend is active — the UI shows that string so operators can see it.

## Backups and retention

- Back up `DATA_DIR` (database + archives). `sqlite3 hub.db "VACUUM INTO '/backup/hub-$(date +%F).db'"`
  is safe while the server runs.
- Snippets expire automatically (`SNIPPET_TTL_DAYS`, default 90); playground jobs
  are pruned by the same policy when configured.
- Rotate `SEED-CREDENTIALS.txt` out of production; it is development-only.

## Health and observability

- `GET /api/v1/health` → `{status, checks: {database, pooriaRuntime, pooriaVersion, playground}}`.
  Use it for container health checks and uptime probes.
- `GET /api/v1/stats` and `GET /api/v1/admin/stats` expose counters computed from
  the database (no cached marketing numbers).
- Logs are structured JSON from Fastify; set `LOG_LEVEL=info` (default) or `warn`.
- Privileged actions land in `audit_logs` and are visible in the admin audit tab.

## Upgrades

1. Back up `DATA_DIR`.
2. Pull the new image / checkout and rebuild.
3. Start once: migrations run inside `BEGIN IMMEDIATE` and abort on failure.
4. `npm run seed` to pick up new lessons/docs/examples (idempotent).
5. Smoke test `/api/v1/health`, `/registry/index.json` and one playground run.
