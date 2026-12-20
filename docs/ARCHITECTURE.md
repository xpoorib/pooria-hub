# Architecture

## Shape of the system

```
┌──────────────────────────── browser ────────────────────────────┐
│ React 19 SPA (Vite, Tailwind 4, Monaco)                          │
│   /  /packages  /playground  /docs  /community  /learn  /admin …  │
└───────────────────────────────┬──────────────────────────────────┘
                                │ fetch /api/v1 (cookie + CSRF)
┌───────────────────────────────▼──────────────────────────────────┐
│ Fastify 5 API (Node 22, TypeScript)                              │
│  routes/     auth · packages · registry · playground · docs      │
│              community · projects · learn · admin · meta         │
│  services/   packages · registry · playground · docs · community │
│              learn · projects · search · github · audit          │
│  lib/        semver · manifest · zip · crypto · ids · markdown   │
│  db/         node:sqlite adapter, versioned migrations           │
└──────┬──────────────────┬───────────────────┬────────────────────┘
       │                  │                   │
  data/hub.db        data/packages/*     spawn(por)
  (WAL, FK on)       .ppkg archives      (subprocess/docker)
                                          │
                                  content/ (docs, lessons, examples,
                                  ecosystem.json) — files, not rows
```

One process serves the SPA, the REST API, the OpenAPI document and the
POORIA-compatible registry. In development the SPA runs under Vite on `:5173`
and proxies `/api` and `/registry` to `:8787`.

## Why the HTTP tier is TypeScript

The platform preference is POORIA's own stack. Each candidate was evaluated
against the requirements of a public, multi-tenant service:

| POORIA component | Verdict | Reason |
|---|---|---|
| `por` compiler/VM | **used** | The only way to execute real POORIA; drives playground, lesson grading, docs samples |
| Registry format | **used verbatim** | `index.json`, `packages/<name>/{package.json,versions.json}`, `releases/<name>/<file>.ppkg` |
| Pooria Framework (`Web` module) | not suitable | No TLS, HTTP/2 or keep-alive tuning, single accept loop, no middleware auth primitives; development-grade by its own README |
| PooriaDB | not suitable | Key/value pages only — no query language, no secondary indexes, one writer lock; the Hub needs joins, FTS and concurrent request handling |
| Pooria REST API / VM embedding | not suitable | No embeddable host API for Node-side request handling, and no worker pool |

The decision is recorded as a documented compatibility layer, not a silent swap:
POORIA code always executes on `por`; only the web tier is TypeScript. See
[`POORIA_CAPABILITIES.md`](POORIA_CAPABILITIES.md) for the full evidence table and
the migration path for each component.

## Request lifecycle

1. **Rate limit** (`@fastify/rate-limit`, 600/min per IP by default; per-route
   overrides for login, register, reset, publish, playground and community writes).
2. **Origin check + CSRF** for every non-GET request: the `Origin` header must be
   `PUBLIC_ORIGIN`, an `ALLOWED_ORIGINS` entry, localhost, or (outside production)
   a workspace `*.e2b.app` host; cookie-authenticated writes must echo the
   `ph_csrf` cookie in `x-csrf-token`.
3. **Session resolution**: `ph_session` cookie (SHA-256 of a 32-byte random token,
   HttpOnly, SameSite=Lax, 30-day TTL) or `Authorization: Bearer <token>`.
4. **Handler** with Zod validation and typed `ApiError`s.
5. **Error envelope** `{ error: { code, message, details? }, requestId }`; 5xx
   messages are generic and stack traces never leave the process.
6. **Hardening headers** on every response (CSP, nosniff, DENY framing,
   referrer policy, permissions policy, HSTS when HTTPS).

## Registry compatibility

`/registry` implements exactly the documents POORIA's package manager reads:

| Document | Content |
|---|---|
| `/registry/index.json` | `{registryVersion, name, updated, packages[]}` with `latest` and `description` |
| `/registry/packages/<name>/package.json` | manifest copy in client format |
| `/registry/packages/<name>/versions.json` | `{versions:[{version, sha256, url, pooria, dependencies, yanked}]}` |
| `/registry/releases/<name>/<name>-<version>.ppkg` | stored archive bytes (re-hashed before sending) |
| `/registry/releases/<name>/<name>-<version>.ppkg.sha256` | `sha256sum` style checksum file |

`tests/integration/registry-por.sh` proves the contract end-to-end: seed an
isolated instance, `por init`, `por install framework --registry <url>`,
`por verify`, then compare the lockfile checksum with the bytes the server sent.

## Data model and storage

- **SQLite via `node:sqlite`** behind a thin `Db` adapter (`run/get/all/tx`).
  WAL mode, foreign keys on, 5 s busy timeout, `PRAGMA user_version` migrations.
- **Package archives** live under `DATA_DIR/packages/<name>/<name>-<version>.ppkg`;
  the database stores the SHA-256 and the path, and every download re-hashes the
  file before serving it.
- **Documentation, lessons, examples and the ecosystem directory** are files under
  `content/`; the API reads docs at boot and lessons at boot/seed. File drift is
  caught by `npm run verify:content`, which executes every runnable sample.
- **GitHub metadata** (latest release, stars) is cached in `github_cache` and
  degrades to "unavailable" when the network is blocked.

## Playground isolation

Untrusted code is never executed inside the API process.

| Mode | Behaviour | Use |
|---|---|---|
| `docker` | Container per run: no network, read-only root, tmpfs `/tmp`, memory/CPU/PID limits, non-root user | production default when a daemon is reachable |
| `subprocess` | `spawn` in its own process group with `prlimit` (CPU, address space, file size, processes), module allowlist, wall-clock kill, output caps | environments without Docker (including this sandbox) |
| `disabled` | Endpoint returns 503 with an explanation | when no backend is available |

Both modes enforce: 64 KiB source cap, 5 s wall clock, 2 s CPU, 256 MiB address
space, 64 KiB captured output, concurrency gate (default 2, queue 20) and a module
blocklist (`Files, Net, HTTP, Web, API, DB, Binary`). The runner classifies
timeouts (including `SIGKILL` from the CPU limit) as `timeout`, and parses
compiler/runtime diagnostics into `{line, column, severity, message}`.

## Frontend

- Route-level code splitting (`React.lazy`) — Monaco is only downloaded when the
  playground or a lesson page mounts (verified in the build: no Monaco preload in
  `index.html`).
- Tailwind 4 with CSS variables for the brand palette, so light/dark are a single
  token swap; Persian switches `dir="rtl"` with logical spacing.
- Accessibility: skip link, focus-visible rings, labelled form controls and
  radios, `aria-live` regions for run results, keyboard-first navigation and a
  reduced-motion media query.
