---
title: Installation
slug: installation
group: Start
order: 2
summary: Requirements, local setup, Docker, and how the sandbox is wired.
---

## Requirements

| component | version | why |
|---|---|---|
| Node.js | ≥ 22.5 | the API uses the built-in `node:sqlite` driver and `fetch` |
| npm | ≥ 10 | workspaces |
| C11 compiler + make | gcc or clang | to build the POORIA toolchain (`por`) |
| curl | any | POORIA's package client shells out to curl |
| Python 3 | ≥ 3.8 | generates the embedded standard library during the POORIA build |

## Local development

```sh
npm install
npm run bootstrap:por    # git clone + make -> vendor/pooria/por
npm run seed             # idempotent: lessons, demo content, official packages
npm run dev              # http://localhost:5173 (Vite proxies /api and /registry)
```

The API listens on `0.0.0.0:8787` by default so workspace previews work. Data
lives in `DATA_DIR` (default `./data`): `hub.db` (SQLite), `packages/` (stored
`.ppkg` archives) and `playground/` (short-lived sandbox directories).

## Production build

```sh
npm run build            # tsc for the API, Vite build for the web app
npm start                # serves the API and the built SPA from :8787
```

Set at minimum `PUBLIC_ORIGIN=https://hub.example.com` and
`COOKIE_SECURE=always` so session cookies are `Secure` and the CSRF origin check
matches your deployment. Run the API as a non-root user and keep `DATA_DIR` on a
volume.

## Docker

```sh
docker compose up --build
```

The image is multi-stage: a builder compiles POORIA and the workspace, the
runtime stage installs only production dependencies, drops to the `node` user and
starts the API. The compose file mounts `./data` and passes the playground
settings through environment variables. See `docs/DEPLOYMENT.md` in the
repository for reverse-proxy and backup guidance.

## Sandbox modes

The playground never runs untrusted code in the API process. `PLAYGROUND_ISOLATION`
selects the mechanism:

| value | behaviour |
|---|---|
| `auto` (default) | Docker when a socket is present, otherwise the constrained subprocess runner |
| `docker` | one-shot container per run: `--network none`, read-only rootfs, `--memory`, `--cpus`, `--pids-limit`, non-root user, throwaway tmpfs |
| `subprocess` | `prlimit` rlimits, scrubbed environment, private temp dir, process-group kill, output caps, stdlib allow-list |
| `disabled` | `/playground/run` answers `503` and the UI reports that execution is blocked |

Both modes forbid `Files`, `Net`, `HTTP`, `Web`, `API`, `DB` and `Binary` imports.
Read the [security page](/docs/security) for the full threat model, including what
the subprocess mode cannot guarantee without namespaces.

## Environment

`.env.example` documents every variable. The essentials:

```ini
PORT=8787
HOST=0.0.0.0
PUBLIC_ORIGIN=http://localhost:5173
DATA_DIR=./data
PLAYGROUND_ISOLATION=auto
POR_BIN=./vendor/pooria/por
```
