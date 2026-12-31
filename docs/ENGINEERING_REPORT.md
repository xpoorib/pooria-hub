# Engineering report — POORIA Hub 0.1.0

Delivery date: 2026-12-20. Branch: `arena/e59936cc-pooria-hub` (see §9).
Toolchain: POORIA `pooria 0.1.0` built from upstream commit
`c346c1c121d65733a61b16bea3baedefc8c06f7f` (the pin this branch settles on — see
§6a for why the previous pin could not pass the shipped tests).

## 1. Executive summary

The platform is built, integrated, tested and documented. Every claim in the
product is backed by an executable check:

- **100** automated tests across 8 files (`npm test`).
- **38** end-to-end HTTP journeys against a seeded, production-mode server,
  including a real `por install` (`npm run test:e2e`).
- **38** POORIA programs in docs/lessons/examples checked on the real runtime —
  34 executed, 4 compile-only (servers, filesystem), 1 illustrative multi-file
  snippet (`npm run verify:content`).
- A separate integration proof that the upstream client installs from this
  registry, verifies the tree and pins the checksum (`npm run test:integration`).
- OpenAPI at **80 paths / 86 operations**, with a test that fails when a route is
  undocumented.
- `tsc --noEmit` clean in both apps; web bundle builds with Monaco page-scoped
  (241 kB entry, 75 kB gzip; no Monaco preload on first paint).
- A follow-up audit of the merged tree (§6a) fixed twelve further defects, including
  three that made `main` unable to compile and one that would have shipped the
  wrong toolchain into the Docker image.

Where POORIA's own components could not serve the platform, the limitation is
documented and separated rather than hidden: POORIA code always runs on `por`;
only the HTTP/persistence tier is a TypeScript compatibility layer
([`POORIA_CAPABILITIES.md`](POORIA_CAPABILITIES.md), [`ARCHITECTURE.md`](ARCHITECTURE.md)).

## 2. What was built

| Area | Delivered |
|---|---|
| Homepage | real counters, featured/recent packages from the database, latest upstream release (network-dependent, degrades honestly), learning and community entry points |
| Registry | publish (raw or multipart), discover/search/categories, README rendering, semver + dependency resolution, download endpoints with checksums, ownership, version history, stats, integrity/verify, deprecation, yank/unyank, reporting, per-package dashboard |
| `/registry` | POORIA document format + `.sha256` files, installable by `por` |
| Playground | Monaco + POORIA highlighting, real execution, stdout/stderr/diagnostics/duration, examples, reset, share (snippets), download, mobile layout, two isolation backends |
| Docs | 21 pages, five groups, TOC, filter, versioning with 404 for unpublished versions |
| Community | profiles, discussions (categories/tags), threaded comments, reactions, notifications, report queue, audit log, snippet gallery, global search |
| Learn | beginner + intermediate tracks, 9 lessons, runtime-graded exercises, 18 server-graded quiz questions, progress, feedback, solution unlock |
| API | `/api/v1`, sessions + optional bearer, roles, CSRF, origin guard, Zod validation, pagination, rate limits, OpenAPI |
| Auth | register, login/logout, scrypt hashing, session listing/revocation, roles, password reset flow, optional GitHub OAuth (501 when unconfigured) |
| Showcase | project submissions with statuses and moderator curation |
| Ecosystem | 15 components labelled available (7), experimental (2), planned (4), unavailable (2), each available entry carrying evidence |
| UI | brand palette, dark/light, responsive, keyboard accessible, EN + FA (RTL) |
| Ops | Dockerfile, sandbox Dockerfile, compose, CI, release workflow, dependabot |

## 3. Architecture (summary)

One Node 22 process serves the SPA, `/api/v1` and `/registry`. TypeScript + Fastify 5,
SQLite (`node:sqlite`) behind a narrow adapter with versioned migrations, package
archives on disk with SHA-256 verified on every read, and content (docs, lessons,
examples, ecosystem) stored as files that are executed by the verifier. Detail:
[`ARCHITECTURE.md`](ARCHITECTURE.md), schema: [`DATABASE.md`](DATABASE.md).

## 4. POORIA compatibility

| Integration point | How it is proven |
|---|---|
| Program execution | `por run` on every playground request, lesson run and docs sample |
| Package format | `.ppkg` stored-only ZIP rules reimplemented and cross-checked by a real client install |
| Registry documents | `tests/integration/registry-por.sh`: `por init` → `por install framework --registry <hub>` → `por verify` → lockfile checksum equals served bytes |
| Language semantics | `apps/api/tests/pooria-runtime.test.ts`: local modules, cycle detection, bytecode build, diagnostics format |
| Honest scope | ecosystem statuses and docs pages state where POORIA components are development-grade |

Not adopted, with reasons recorded: PooriaDB (no query layer/indexes/concurrency),
`Web` (no TLS/keep-alive/worker model), VM embedding (no host API). Upstream issues
found are catalogued in [`UPSTREAM_PROPOSALS.md`](UPSTREAM_PROPOSALS.md) — notably
the invalid `por init` template and the missing upstream licence.

## 5. Feature status

| Feature | Status | Evidence |
|---|---|---|
| Registry publish/discover/search | done | `api.test.ts` (publish, duplicate 409, foreign 403, search), e2e journeys 8–15 |
| Semver + dependency checks | done | `semver.test.ts`, publish dependency assertions |
| Download integrity | done | archive re-hash on read; e2e compares served bytes to advertised checksum |
| Ownership / version history / stats | done | `api.test.ts` ownership + dashboard tests |
| Deprecate / yank / unyank | done | e2e asserts registry documents change; last-version yank returns 409 |
| Reporting + moderation | done | report → queue → resolve → audit trail (e2e) |
| Playground isolation | done (subprocess verified; docker implemented, untestable here — no daemon) | `playground.test.ts` (blocked modules, timeout, diagnostics), `/playground/status` |
| Docs versioning | done (single published version, unknown version → 404) | e2e docs journey |
| Community features | done | e2e community journeys + `api.test.ts` |
| Learn paths + quizzes | done | 9 lessons, 18 questions, server-side grading tests |
| REST API + OpenAPI | done | 80 paths, coverage test |
| Auth + sessions + roles | done | session/logout/CSRF/role tests |
| GitHub OAuth | implemented, **unverified against live GitHub** (no outbound network here) | 501 when unconfigured; state cookie validated in code + tests for failure path |
| Showcase / ecosystem | done | API + UI, statuses from `content/ecosystem.json` |
| English + Persian RTL | done | i18n dictionaries, `dir` switching |
| Docker / compose / CI | image builds in CI, **not built locally** (no Docker daemon) | `docker image builds` job green on PR #12; compose file reviewed |

## 6a. Post-delivery regression audit

The delivery was merged and then rewritten on `main` as a single squashed commit
(`0bf6b96 Rename .por format files to .pooria`) by a scripted rename of the file
extension. That sweep was mechanical and broke code, and the CI run it produced
was never reviewed. This branch re-audits the tree, fixes what the rename broke,
and fixes defects found while exercising the running platform.

| # | Defect | Impact | Fix | Guard |
|---|---|---|---|---|
| 15 | Rename rewrote `config.porBinary` to `config.pooriaBinary` in `health.ts`, `server.ts`, `lessons.ts`, `playground/runner.ts` | 14 TypeScript errors; `npm run build`, `npm run typecheck` and the Docker image all failed | restore `config.porBinary` (the property name is part of the config contract) | `tsc` in CI; typecheck is the first CI step |
| 16 | Same sweep produced `app.config.pooriat` in `server.ts` | the API could not listen at all (`port` was lost) | `app.config.port` | health test boots the server; e2e binds real ports |
| 17 | Monaco registered `extensions: ['.pooria', '.pooria']` | `.por` files lost highlighting, duplicate entry | `['.pooria', '.por']` | web build + manual editor check |
| 18 | `content/docs/standard-library.md` pointed at `lib/*.pooria` | docs described a path that does not exist upstream (`lib/*.por`) | corrected the link | `verify:content` walks the doc tree |
| 19 | Committed toolchain pin (`b52ee81`) predates quoted local modules | `pooria-runtime.test.ts` fails 3/6 against the committed pin: module resolution and cycle diagnostics absent | pin bumped to `c346c1c` (the revision the tests and content were verified against) | `npm test` now runs against the committed pin |
| 20 | `tooling/fetch-pooria.mjs` reused any existing checkout | with a restored CI cache, CI built the old revision while `SOURCE.json` claimed the new one | checkout is synced to the requested ref; `BUILD.json` records the built commit and forces a rebuild when it changes | cache restore + pin bump exercise both paths |
| 21 | CI cache key contained `${{ github.run_id }}` | a per-run key can never be restored, so the toolchain was rebuilt every run and `restore-keys` could serve a stale checkout | key is derived from the pinned `SOURCE.json`; stale checkouts are re-synced (see #20) | workflow review; `permissions: contents: read` added for least privilege |
| 22 | Docker toolchain stage built `main` instead of the pin | the image could ship a different `por` than the repository was verified against | `POORIA_REF` is read from `SOURCE.json` inside the image build | Dockerfile review; CI `docker image builds` job |
| 23 | FTS search stripped `-` from queries (`audit-pkg` → `auditpkg`) and split on the literal text `\\s+` | kebab-case package names — the registry's own naming convention — were unfindable via `/packages?q=`; multi-word search was broken | one shared `ftsMatchExpression()` turns input into quoted prefix terms; punctuation-only queries return no rows instead of the whole registry | `search-and-validation.test.ts` |
| 24 | `globalSearch` used raw `LIKE '%query%'` for lessons; projects did the same | `%` matched everything, `_` matched any character (over-match, confusing results) | `likeContains()` escapes `%`, `_`, `\` with `ESCAPE` | wildcard regression tests |
| 25 | Publish accepted archives whose manifest `main` was absent | package installed cleanly, then failed in the consumer's compiler with a bare "cannot load module" | reject at publish when an explicitly declared entry point is missing | publish test |
| 26 | `DELETE /packages/:name/owners/:user` returned 200 for a user who was never a maintainer | silent no-op looked like success | 404 unless a maintainer row exists | ownership test |

Deliberate behaviour that the audit confirmed and documented rather than changed:

- **Yanked versions stay downloadable by explicit version.** `latest`, dependency
  ranges and the registry index skip yanked versions; `name@version` remains
  fetchable so existing lockfiles keep working. This mirrors Cargo and is now
  stated in `content/docs/registry.md`.
- **Deprecated packages are hidden from `/packages` by default**, but
  `includeDeprecated=true` returns them and global search always includes them,
  flagged, so migration notes stay reachable.
- **Explicit `main` only**: a manifest that omits `main` falls back to
  `src/main.pooria`, and the archive is not forced to contain it — dependency-only
  packages remain publishable.

## 6. Defects found and fixed during delivery

| # | Defect | Root cause | Fix | Guard |
|---|---|---|---|---|
| 1 | Fastify crashed at boot (`FST_ERR_DEC_REFERENCE_TYPE`) | reference-type request decorator | attach `req.auth` in an `onRequest` hook | all API tests boot the app |
| 2 | Publishing returned 415 | no parser for `application/octet-stream` | content-type parser for raw/zip + multipart | publish tests |
| 3 | Tests and the built server could not find `content/` | paths resolved against `process.cwd()` | repo-root discovery used by docs, ecosystem, examples, seed | ecosystem/docs/lesson tests |
| 4 | Foreign-origin writes accepted in non-production | request-host fallback in the origin guard | only localhost + `*.e2b.app` exemptions | CSRF/origin tests |
| 5 | Lessons empty on a fresh database | no seeding in the test app | lessons loaded from `content/` by the seed and by tests | lesson tests |
| 6 | Runtime faults produced no diagnostics | parser only matched compiler lines | every bare stderr line becomes one diagnostic | playground tests |
| 7 | CPU-limit kills reported as `error` | SIGKILL not mapped to a timeout | killed ⇒ `timeout` with an explicit notice | playground timeout test |
| 8 | Monaco pinned to the entry preload (3.3 MB) | manual chunk shared with the entry | removed the manual chunk; Monaco is page-scoped | build output inspection |
| 9 | Quiz answers/solutions reachable early | solutions returned regardless of progress | solutions unlock after passing; quiz keys never serialised | unit + e2e assertions |
| 10 | `por init` template does not compile | upstream template uses `--` comments | documented, publish guidance added, upstream proposal filed | runtime contract test documents the quirk |
| 11 | Seed could not find the registry after SOURCE.json became portable | relative path used directly | resolve against repo root (absolute paths still supported) | seed run in CI |
| 12 | No security headers | not implemented | CSP (no `unsafe-eval`), nosniff, DENY, referrer/permissions policies, HSTS | header tests (unit + e2e) |
| 13 | Docs snippets were skipped silently | skip markers hid whole blocks | `no-run` blocks are compile-checked; `no-check` counted explicitly | `verify:content` output |
| 14 | CI reported all 38 content samples as failed with empty stderr | the verifier resolved a relative `POR_BIN` against each program's scratch cwd | resolve the binary to an absolute path; failures now report exit status/signal/stderr | CI runs `verify:content` with the relative `POR_BIN` from the workflow env |
| 15–26 | See §6a (post-delivery regression audit) | | | |

## 7. Test evidence

Commands run from the repository root with the toolchain at
`vendor/pooria/por`:

```
$ npm run typecheck
(no output — apps/api and apps/web clean)

$ npm test
Test Files  8 passed (8)
     Tests 100 passed (100)

$ npm run verify:content
content verification passed: 38 programs checked on .../vendor/pooria/por
(34 executed, 4 compile-only, 1 illustrative)

$ npm run test:e2e
E2E PASS: 38 checks green against http://127.0.0.1:8911

$ npm run test:integration
PASS: por installed and verified framework@0.1.0 from the hub registry
(sha256 888408f44c9e…)
```

Journey coverage in `tooling/e2e.mjs`: SPA shell + deep links, security headers,
health/version/OpenAPI, registration/session/logout/weak password/duplicate
username, anonymous publish 401, publish 201 with checksum, duplicate 409, foreign
publish 403, README/owners/versions, search, download bytes + stats, registry
documents, deprecate/yank/unyank, real `por install` + `por verify` + lockfile,
playground run/blocked module/oversize/examples, lesson listing, exercise grading
and progress, quiz grading (wrong, right, persisted, malformed), snippet creation
and gallery, docs versioning, ecosystem statuses, discussion/comment/reaction/
notification, report→resolve, authorisation boundaries, author vs moderator edits,
CSRF-less write, foreign-origin write, path traversal, rate limiting and the JSON
error envelope.

Bundle: entry 241 kB (75 kB gzip), react 52 kB (18 kB gzip), Monaco 3.35 MB loaded
only by the playground/lesson route.

Continuous integration: the merge commit's run on `main` (`52348961106`) was
first parked as `action_required` with zero jobs — GitHub's approval gate for a
workflow run created by a bot-authored push, not a code problem. Re-running it
(attempt 2) executed and failed exactly where the rename had broken the tree:
`typecheck · test · content · e2e` failed on `npm run typecheck` with
`Property 'pooriaBinary' does not exist on type 'Config'` and
`Property 'pooriat' does not exist on type 'Config'`, and `docker image builds`
failed in the image's `npm run build`. Both are fixed on this branch (§6a), so
the next run of this workflow is expected to reach the test steps. The audit
could not re-trigger that run from here without pushing to `main`, which this
session must not do.

The follow-up pull request (#12, head `366173a`) then ran the whole workflow from
a clean branch and both jobs passed: `typecheck · test · content · e2e`
(including the toolchain build at the pinned commit, 100 unit/integration tests,
38 content programs, 38 e2e journeys and the real `por install`) and
`docker image builds` (the production image, which previously failed in
`npm run build`). The only annotation is GitHub's notice that `actions/*@v4` are
being migrated from Node 20 to Node 24.

## 8. Security report

Implemented: scrypt (N=32768, r=8, p=1) with per-user salts and constant-time
compare; SHA-256-hashed session tokens in HttpOnly/SameSite=Lax cookies with
revocation; CSRF double-submit; origin allowlist; per-route rate limits; Zod
validation and length caps; sanitised Markdown; parameterised SQL; checksum
verification of archives on read; archive validation (traversal, symlinks,
encryption, compression, size); out-of-process code execution with CPU/memory/
output caps and a module blocklist; hardening headers; audit logging; hashed IPs;
no secrets in the repository.

Testing: CSP/nosniff/frame/referrer assertions, CSRF rejection, cross-origin write
rejection, traversal attempts against `/registry/releases`, authorisation matrix
(member vs moderator vs admin), logout revocation, oversized payloads, blocked
modules, timeout classification, error-envelope checks that no stack trace leaks.

Residual risk (unchanged by this delivery, documented in `SECURITY.md`):
subprocess isolation is weaker than a container (no filesystem namespaces), no TLS
in-process, no email delivery for reset tokens, GitHub OAuth not exercised against
the live provider, and Docker isolation unverified in this environment because no
daemon was available.

## 9. Git delivery

- Branch: `arena/e59936cc-pooria-hub`, currently based on `main` at `0bf6b96`.
- Commits are scoped: toolchain/tooling, API core, registry, playground, docs and
  content, web app, tests, operational files, documentation.
- Pull request #1 was merged by the repository owner, after which `main` was
  rewritten to a single squashed commit (`0bf6b96`); PR #1's original merge
  commit is no longer in `main`'s history. This branch carries the audit fixes on
  top of `0bf6b96` in five scoped commits and opens
  <https://github.com/xpoorib/pooria-hub/pull/12>; it is **not merged** by this
  session (the author does not merge their own PR).
- The requested branch name `feature/pooria-hub-initial-release` could not be used:
  this session is bound to `arena/e59936cc-pooria-hub` by the workspace and must
  not create or switch branches. All delivery commits live on the session branch
  and the PR is opened from it.

### CI note

The first CI runs failed at content verification. The cause was the relative
`POR_BIN=./vendor/pooria/por` from the workflow environment being resolved against
the scratch directory, not the toolchain: `por version` succeeded during bootstrap
while every `por run` failed silently. The verifier now resolves the path and
reports exit status/signal/stderr, and CI additionally pins `POORIA_REF` to the
commit in `vendor/pooria/SOURCE.json` so content is checked against the exact
toolchain the repository was verified with. An intermediate commit also pinned
gcc-12 on a hypothesis that the runner's GCC 15 miscompiled the VM; that was
disproven (the failure reproduced locally with the relative path and vanished with
the fix), and the pin was reverted in the follow-up commit rather than left as an
unverified workaround.

## 10. Run instructions

```sh
npm install
npm run bootstrap:por        # builds the POORIA toolchain (git, make, cc, python3)
npm run seed                 # docs, lessons, 3 official packages, demo community
npm run dev                  # API :8787 + Vite :5173
# or
npm run build && npm start   # one process on :8787 serving SPA + API + registry

npm run test:all             # typecheck + unit + e2e + content + registry integration
docker compose up -d --build # production-ish deployment
```

Seed credentials (development only) are written to `data/SEED-CREDENTIALS.txt`.

## 11. Remaining work

1. **Docker isolation unverified** — no daemon in this environment; the backend is
   implemented and unit-tested for command construction, but a real container run
   must be exercised on a Docker host (CI job `docker` builds the image; a
   `docker`-mode playground test is the next addition).
2. **Live GitHub OAuth and release metadata** — needs network access to GitHub; the
   unconfigured path (501) is tested, the configured path is not.
3. **Browser-level accessibility and visual regression tests** — Playwright
   browsers could not be downloaded here (network allowlist); journeys are covered
   at HTTP level and components were reviewed manually for a11y (labels, focus,
   `aria-live`, RTL).
4. **PooriaDB / Pooria Framework migration** — blocked on upstream proposals 1–3.
5. **Docs versions beyond 0.1.0** — structure supports it; content awaits a
   language release.
6. **Email delivery for password resets** — token flow exists and is tested;
   delivery is an operator integration.
7. **Trimming the runtime image** — npm hoists workspace dependencies, so the image
   carries the web app's production dependencies even though only `dist/` is used.
