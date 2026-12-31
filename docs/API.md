# API reference

Base URL: `/api/v1`. The machine-readable contract is served at
`/api/v1/openapi.json` (80 paths, 86 operations) and a test fails the build if a
registered route is missing from it.

The POORIA client format lives **outside** `/api/v1` under `/registry` — see
[Registry](#registry-pooria-client-format).

## Conventions

- **Success**: `{ "data": … }`, list endpoints add
  `"pagination": { "page": 1, "perPage": 20, "total": 42, "totalPages": 3 }`.
- **Errors**: `{ "error": { "code": "validation_failed", "message": "…", "details": {…} }, "requestId": "req-7" }`.
  Codes: `bad_request` (400), `unauthorized` (401), `forbidden` (403),
  `not_found` (404), `conflict` (409), `payload_too_large` (413),
  `validation_failed` (422), `rate_limited` (429), `internal_error` (500),
  `unavailable` (503), `origin_not_allowed` / `csrf_failed` (403).
- **Pagination**: `?page=1&perPage=20` (`limit` is accepted as an alias, max 100).
- **Rate limits**: 600 requests/minute per IP globally; per-route overrides:
  login 10/5 min, register 10/15 min, password reset 5–10/15 min,
  publish 20/h, discussions 20/h, comments 60/h, reports 10/h,
  playground run 30/min, quiz 30/min, snippet create 20/h, projects 10/h.
- **Auth**: `ph_session` HttpOnly cookie (30 days, `SameSite=Lax`, `Secure` on
  HTTPS) or `Authorization: Bearer <session-token>`. Every state-changing request
  from a cookie session must send `x-csrf-token` matching the `ph_csrf` cookie.

## Authentication

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{username, email, password}`; scrypt hash, session issued |
| POST | `/auth/login` | `{username, password}`; identical error for unknown user and bad password |
| POST | `/auth/logout` | revokes the current session |
| GET | `/auth/session` | current user or `null` |
| GET | `/auth/sessions` | active sessions with IP hash and timestamps |
| DELETE | `/auth/sessions/{id}` | revoke one session |
| POST | `/auth/password/reset-request` | always 200 (no account enumeration); token exposed only when `EXPOSE_RESET_TOKEN=true` in development |
| POST | `/auth/password/reset` | `{token, password}`; revokes all sessions |
| GET | `/auth/github` → `/auth/github/callback` | optional OAuth, 501 when unconfigured |

Roles: `member`, `moderator`, `admin`. `ADMIN_USERS` promotes accounts at login;
the seed creates one admin and one moderator with random passwords written to
`DATA_DIR/SEED-CREDENTIALS.txt` (mode 0600).

## Registry (REST)

| Method | Path | Notes |
|---|---|---|
| GET | `/packages` | `?q=&category=&sort=recent\|downloads\|name&page=&includeDeprecated=true` |
| GET | `/packages/categories` | categories with real counts |
| GET | `/packages/{name}` | detail + rendered README + owners + versions |
| GET | `/packages/{name}/versions` | version history |
| GET | `/packages/{name}/versions/{version}` | one version with manifest |
| GET | `/packages/{name}/stats` | downloads per version/day |
| GET | `/packages/{name}/download` | latest installable archive |
| GET | `/packages/{name}/{version}/download` | archive + `x-checksum-sha256` |
| GET | `/packages/{name}/package.json` · `/versions.json` | client-format documents |
| POST | `/packages/publish` | body: raw `.ppkg` (`application/octet-stream` or `application/zip`) or multipart field `package`; validates manifest, archive structure, dependencies, ownership |
| POST | `/packages/{name}/verify` | re-hash stored archive; 409 on mismatch |
| POST | `/packages/{name}/deprecate` | `{message}`; visible in registry documents |
| POST | `/packages/{name}/versions/{version}/yank` · `/unyank` | last installable version cannot be yanked |
| POST/DELETE | `/packages/{name}/owners` · `/owners/{username}` | owner/maintainer management |
| GET | `/me/packages` · `/me/packages/{name}/dashboard` | ownership view and per-package dashboard |

## Registry (POORIA client format)

| Path | Content |
|---|---|
| `GET /registry` | discovery document |
| `GET /registry/index.json` | registry index |
| `GET /registry/packages/{name}/package.json` | manifest |
| `GET /registry/packages/{name}/versions.json` | versions + checksums |
| `GET /registry/releases/{name}/{file}` | archive or `.sha256` |

`por install <pkg> --registry http://host/registry` works against these
documents; `tests/integration/registry-por.sh` asserts it.

## Playground

| Method | Path | Notes |
|---|---|---|
| GET | `/playground/status` | enabled, isolation mode, limits |
| POST | `/playground/run` | `{source}` → `{status, stdout, stderr, exitCode, durationMs, timedOut, truncated, diagnostics[], isolation}` |
| GET | `/playground/jobs/{id}` | stored job record |
| GET | `/playground/examples` · `/examples/{slug}` | verified example programs |
| POST | `/snippets` | `{title, source}` → `{slug, url, expiresAt}` |
| GET | `/snippets` · `/snippets/{slug}` | public snippet gallery / one snippet |
| GET | `/me/snippets` | your snippets |

Statuses: `succeeded`, `failed` (non-zero exit), `timeout` (wall clock or CPU
limit), `error` (could not start, e.g. blocked module at load time).

## Documentation

| Method | Path | Notes |
|---|---|---|
| GET | `/docs` | `{version, versions[], pages[]}` |
| GET | `/docs/{slug}?version=` | rendered page; 404 for unpublished versions |
| POST | `/docs/reload` | admin; re-reads `content/docs` |

## Community

| Method | Path | Notes |
|---|---|---|
| GET | `/discussions` | `?category=&tag=&sort=recent\|active\|top&page=` |
| GET/PATCH/DELETE | `/discussions/{id}` | author edits; only moderators change status/pin/lock |
| POST | `/discussions/{id}/comments` | threaded via `parentId`; blocked when locked |
| DELETE | `/comments/{id}` | author or moderator |
| GET | `/discussions/categories` · `/reactions` | metadata |
| POST | `/reactions` | `{targetType: discussion\|comment\|project, targetId, kind: like\|insightful\|thanks}` |
| GET | `/notifications` · POST `/notifications/read` | inbox and read state |
| POST | `/reports` | `{targetType, targetId, reason, details?}`; 5/hour per user |
| GET | `/users/{username}` | public profile with packages, projects, discussions |
| GET | `/search?q=` | packages, discussions, projects, docs and lessons |

## Learning

| Method | Path | Notes |
|---|---|---|
| GET | `/learn/lessons` | `?track=beginner\|intermediate`, includes completion state |
| GET | `/learn/lessons/{slug}` | content, exercise, quiz prompts, progress; solution only after passing |
| POST | `/learn/lessons/{slug}/run` | grades real runtime output against the stored expectation |
| POST | `/learn/lessons/{slug}/quiz` | `{answers: number[]}` → `{score, total, passed, results[{correct, correctIndex, explanation}]}` |
| GET | `/learn/progress` | per-track progress and per-lesson state |

## Projects, admin and meta

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/projects` | showcase entries with status `idea\|wip\|released\|archived` |
| GET/PATCH/DELETE | `/projects/{slug}` | owner or moderator |
| GET | `/admin/stats` · `/admin/users` · `/admin/audit` · `/admin/reports` | moderator/admin |
| POST | `/admin/users/{id}/status` | suspend/reinstate |
| POST | `/admin/reports/{id}/resolve` | resolve/dismiss with a note |
| POST | `/admin/packages/{name}/feature` · `/admin/projects/{slug}/status` | curation |
| GET | `/home` · `/stats` · `/ecosystem` · `/releases` · `/version` · `/health` | landing data, counters, ecosystem statuses, upstream releases, versions, health checks |
| GET | `/openapi.json` | this contract |
