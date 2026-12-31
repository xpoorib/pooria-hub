---
title: Hub REST reference
slug: hub-api
group: Reference
order: 21
summary: Every endpoint of the platform API, with request and response shapes.
---

Base URL: `/api/v1`. The machine-readable description is served at
`/api/v1/openapi.json`.

## Conventions

- Success: `{ "data": ... }`, lists add `"pagination": { page, perPage, total, totalPages }`.
- Failure: `{ "error": { "code", "message", "details?" }, "requestId": "..." }`.
- Status codes: `400` malformed, `401` no session, `403` not allowed, `404` missing,
  `409` conflict, `422` validation, `413` too large, `429` rate limited, `503`
  unavailable.
- Pagination: `page` (default 1) and `perPage` (default 20, max 100).
- Browser writes must send `x-csrf-token` matching the `ph_csrf` cookie.

## Meta

| method | path | notes |
|---|---|---|
| GET | `/health` | database, POORIA runtime version, playground isolation |
| GET | `/version` | API and hub versions |
| GET | `/home` | homepage payload: real counters, featured packages, latest release |
| GET | `/ecosystem` | component directory with verified status |
| GET | `/releases` | GitHub releases; `available: false` when unreachable |
| GET | `/stats` | platform counters |
| GET | `/openapi.json` | this API as OpenAPI 3.1 |

## Auth

| method | path | notes |
|---|---|---|
| GET | `/auth/session` | current user, CSRF token, registration/OAuth availability |
| POST | `/auth/register` | `{ username, email, password }` → session |
| POST | `/auth/login` | `{ identifier, password }` → session |
| POST | `/auth/logout` | revokes the session |
| POST | `/auth/password/reset-request` | `{ email }`; identical response for unknown emails |
| POST | `/auth/password/reset` | `{ token, password }` |
| POST | `/me/password` | `{ currentPassword, newPassword }` |
| GET | `/auth/sessions` | active sessions |
| DELETE | `/auth/sessions/:id` | revoke one session |
| GET | `/me` | full profile including email |
| PATCH | `/me` | displayName, bio, website, github, avatarUrl |
| GET | `/auth/github` | start OAuth (when configured) |
| GET | `/auth/github/callback` | OAuth callback |

## Packages

| method | path | notes |
|---|---|---|
| GET | `/packages` | `q`, `category`, `keyword`, `sort`, `page`, `perPage`, `includeDeprecated=true` |
| GET | `/packages/categories` | category counts |
| GET | `/packages/:name` | detail with versions, README, owners |
| GET | `/packages/:name/versions` | version history |
| GET | `/packages/:name/versions/:version` | one version's metadata |
| GET | `/packages/:name/:version/download` | archive (integrity-checked) |
| GET | `/packages/:name/download` | latest archive |
| GET | `/packages/:name/stats` | totals and 30-day daily downloads |
| POST | `/packages/publish` | multipart `archive` or `application/octet-stream` |
| POST | `/packages/:name/versions/:version/yank` | owner only |
| POST | `/packages/:name/versions/:version/unyank` | owner only |
| POST | `/packages/:name/deprecate` | `{ message }` (null clears) |
| POST | `/packages/:name/owners` | `{ username, role }` |
| DELETE | `/packages/:name/owners/:username` | |
| POST | `/packages/:name/verify` | re-hash every stored archive |
| GET | `/me/packages` | packages you maintain |
| GET | `/me/packages/:name/dashboard` | stats and reports for one package |

## Playground

| method | path | notes |
|---|---|---|
| GET | `/playground/status` | isolation mode, runtime path, limits |
| GET | `/playground/examples` | example list |
| GET | `/playground/examples/:slug` | example source |
| POST | `/playground/run` | `{ source }` → stdout, stderr, exit code, duration, diagnostics, jobId |
| GET | `/playground/jobs/:id` | recorded run |
| POST | `/snippets` | `{ title, source }` → shareable slug |
| GET | `/snippets/:slug` | retrieve a snippet |
| GET | `/me/snippets` | your snippets |

## Community, projects, learning

| method | path | notes |
|---|---|---|
| GET | `/discussions` | `q`, `category`, `tag`, `status`, `author`, `sort` |
| GET | `/discussions/categories` | category counts |
| GET | `/discussions/:id` | discussion + comment tree |
| POST | `/discussions` | `{ title, body, category, tags }` |
| PATCH | `/discussions/:id` | author edits; moderators may pin/lock/status |
| DELETE | `/discussions/:id` | soft delete |
| POST | `/discussions/:id/comments` | `{ body, parentId? }` |
| DELETE | `/comments/:id` | soft delete |
| POST | `/reactions` | `{ targetType, targetId, kind }` toggles |
| POST | `/reports` | `{ targetType, targetId, reason, details }` |
| GET | `/notifications` | your notifications |
| POST | `/notifications/read` | mark all/some read |
| GET | `/projects` | `q`, `tag`, `technology`, `featured`, `author` |
| GET | `/projects/:slug` | project detail |
| POST | `/projects` | publish a project |
| PATCH | `/projects/:slug` | author or moderator |
| DELETE | `/projects/:slug` | soft delete |
| GET | `/learn/lessons` | lessons with progress (`?track=beginner`) |
| GET | `/learn/lessons/:slug` | lesson content |
| POST | `/learn/lessons/:slug/run` | run an exercise, get `passed` |
| GET | `/learn/progress` | per-track progress |
| GET | `/docs`, `/docs/:slug` | documentation |
| GET | `/search?q=` | packages, discussions, projects, docs, lessons |
| GET | `/users/:username` | public profile |

## Moderation

| method | path | role |
|---|---|---|
| GET | `/admin/stats` | moderator |
| GET | `/admin/reports` | moderator |
| POST | `/admin/reports/:id/resolve` | moderator |
| GET | `/admin/users` | moderator |
| POST | `/admin/users/:id/status` | admin |
| GET | `/admin/audit` | admin |
| POST | `/admin/packages/:name/feature` | admin |
| POST | `/admin/projects/:slug/status` | moderator |

## Registry (client-facing, no `/api/v1` prefix)

`/registry/index.json`, `/registry/packages/:name/package.json`,
`/registry/packages/:name/versions.json`,
`/registry/releases/:name/:file` — the exact documents `por` expects.

## Example

```sh
curl -s http://localhost:8787/api/v1/packages?q=framework | jq '.data[0].name'
curl -s -X POST http://localhost:8787/api/v1/playground/run \
  -H 'content-type: application/json' \
  -d '{"source":"print(\"hi\")."}' | jq '.data.stdout'
```
