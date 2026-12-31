# POORIA Hub

The developer platform for the **POORIA** programming language: a package
registry that the real `por` client can install from, a playground that runs on
the real runtime, versioned documentation, a community, structured learning with
server-graded exercises and quizzes, and a versioned REST API behind all of it.

```sh
npm install
npm run bootstrap:por     # clone + build the real POORIA toolchain
npm run seed              # lessons, docs, official packages, demo community
npm run build             # API + web bundle
npm start                 # http://localhost:8787
```

`npm start` serves the built SPA, the REST API (`/api/v1`), the OpenAPI document
and the POORIA-compatible registry (`/registry`) from one process.

---

## What is actually verified

Nothing on this site is a mock. The numbers below come from the commands in this
repository, and every one of them can be reproduced.

| Evidence | Command | Result |
|---|---|---|
| API + service tests | `npm test` | **100 passing** in 8 files |
| End-to-end HTTP journeys against a production build | `npm run test:e2e` | **38 checks passing** |
| POORIA programs in examples, lessons and docs | `npm run verify:content` | **38 checked** (34 executed, 4 compile-only, 1 illustrative) |
| Real `por` client installing from this registry | `npm run test:integration` | `por install framework` → `por verify` → checksum pinned in `pooria.lock` |
| Type safety | `npm run typecheck` | API and web clean under `tsc --noEmit` |
| API contract | `GET /api/v1/openapi.json` | **80 paths / 86 operations**, coverage enforced by a test |
| Documentation site | `content/docs/*.md` | **21 pages**, versioned (`0.1.0`) |
| Learning paths | `content/lessons/*.json` | **9 lessons**, 18 quiz questions, all solutions executed |
| Ecosystem directory | `content/ecosystem.json` | **15 components**: 7 available, 2 experimental, 4 planned, 2 unavailable |

Seeded packages are the three official ones published by the language project
(`framework`, `pooriadb`, `ecosystem`, all `0.1.0`) — no invented downloads,
users or stars. Download counters, statistics and profiles are computed from the
database; on a fresh install they start at zero.

## The platform, honestly scoped

POORIA ships its own backend stack (Pooria Framework, PooriaDB, Pooria REST API,
Pooria VM, `Web`/`API`/`DB` modules). We examined all of them and documented why
the Hub's HTTP tier is a **TypeScript compatibility layer** while the language
runtime is **the real thing**:

- POORIA code is executed by the actual `por` binary (`vendor/pooria/por`) —
  the playground, lesson grading and every documentation sample use it.
- The registry is byte-compatible with POORIA's own registry format, so
  `por install --registry <hub>/registry` works unmodified (integration test).
- PooriaDB has no query language, secondary indexes or concurrent writers, and
  the `Web` module has no TLS or worker pool. Both are unusable for a public
  multi-tenant service today; the migration path and the exact gaps are recorded
  in [`docs/POORIA_CAPABILITIES.md`](docs/POORIA_CAPABILITIES.md) and
  [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Features

**Registry** — publish `.ppkg` archives (stored-only ZIP, validated entry by
entry), semver resolution and dependency checks, README rendering, ownership and
maintainers, version history, yank/unyank with a "last version cannot be yanked"
guard, deprecation notices, checksum-pinned downloads, download statistics,
in-registry verification, abuse reporting, and a per-package dashboard.

**Playground** — Monaco with a POORIA syntax definition, run on the real runtime,
stdout/stderr/diagnostics/duration, curated examples, reset, shareable snippets
with expiry, download, mobile layout, and hard isolation: no network, blocked
modules, CPU/memory/output limits and a concurrency gate.

**Docs** — 21 pages in five groups, rendered from Markdown with a table of
contents, search, and explicit versioning (`?version=` returns 404 for versions
that were never published rather than silently serving current text).

**Community** — profiles, discussions with categories and tags, threaded
comments, reactions, notifications, reports and a moderation queue with an audit
log, plus a shared-snippets gallery.

**Learn** — two tracks, nine lessons, exercises graded by comparing real runtime
output, quizzes graded server-side (answer keys never reach the browser),
per-lesson progress, and solutions that unlock only after an exercise passes.

**API** — versioned REST (`/api/v1`), cookie sessions with CSRF double-submit
tokens, scrypt password hashing, role-based authorisation, Zod validation,
pagination, rate limits and an OpenAPI 3.1 document that a test keeps complete.

**Design** — original dark/light UI on the brand palette (`#FACC15` primary,
`#0D1117` background, `#161B22` surface, `#F0F6FC` text, `#8B949E` muted),
responsive from 360 px, keyboard accessible, English + Persian with RTL.

## Repository layout

```
apps/api       Fastify 5 + TypeScript API, registry, playground runner, services
apps/web       React 19 + Vite + Tailwind 4 SPA (Monaco lazily loaded)
content        docs/*.md, lessons/*.json, examples/*.pooria, ecosystem.json (source of truth)
tooling        fetch-pooria.mjs (toolchain), verify-content.mjs, e2e.mjs
tests/         integration shell suites (real `por` against a live instance)
data/          runtime state: hub.db, mirrored packages (git-ignored)
vendor/pooria  built `por` binary + SOURCE.json (git-ignored, bootstrap on demand)
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | API (`:8787`) + Vite dev server (`:5173`) with proxying |
| `npm run build` | Compile the API and bundle the web app |
| `npm start` | Serve the built app, API and registry from one process |
| `npm test` | API + service test suite (Vitest) |
| `npm run test:e2e` | HTTP end-to-end journeys on a seeded production instance |
| `npm run test:integration` | Real `por install`/`por verify` against a live registry |
| `npm run verify:content` | Execute every runnable POORIA sample in the repo |
| `npm run typecheck` | `tsc --noEmit` for both apps |
| `npm run seed` | Load lessons/docs/packages/demo data (idempotent) |

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — components, data flow, isolation model
- [API reference](docs/API.md) — auth, errors, pagination, rate limits, endpoints
- [Database](docs/DATABASE.md) — schema, migrations, PooriaDB migration path
- [POORIA capabilities](docs/POORIA_CAPABILITIES.md) — what is verified, experimental or unavailable
- [Development](docs/DEVELOPMENT.md) · [Deployment](docs/DEPLOYMENT.md)
- [Upstream proposals](docs/UPSTREAM_PROPOSALS.md) — issues found in the language project
- [Engineering report](docs/ENGINEERING_REPORT.md) — delivery record and test evidence
- In-app docs: `/docs` (21 pages, versioned)

## Security

Sessions are HttpOnly cookies with `SameSite=Lax`; writes require a CSRF token
and an allowed origin. Passwords use `scrypt` with per-user salts. Untrusted
POORIA code never runs in the API process: it is spawned in a separate process
group with resource limits and a module allowlist, and the Docker deployment adds
a read-only container, dropped capabilities and `no-new-privileges`. Details and
residual risks: [SECURITY.md](SECURITY.md).

## License

MIT — see [LICENSE](LICENSE). The POORIA language project is fetched at build
time and is not redistributed here; see [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
