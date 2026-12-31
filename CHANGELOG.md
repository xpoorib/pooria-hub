# Changelog

All notable changes to POORIA Hub are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **Renamed-file regression** introduced when `.por` files became `.pooria`:
  `config.porBinary` had been rewritten to `pooriaBinary` in four modules and
  `config.port` to `pooriat`, so `tsc`, the production build and the Docker image
  all failed. Monaco's extension list had also lost `.por`, and one docs page
  pointed at a `lib/*.pooria` path that does not exist upstream.
- **Search** now builds FTS5 queries from quoted prefix terms instead of stripping
  `-`, so kebab-case package names are findable and multi-word queries split
  correctly; punctuation-only queries return no rows instead of the whole
  registry. `LIKE` searches (lessons, projects) escape `%`, `_` and `\`.
- **Publish** rejects an archive whose explicitly declared `main` file is missing
  from the archive.
- **Owners**: removing a user who is not a maintainer returns 404 instead of
  succeeding silently.
- **Toolchain pin**: the committed revision predated quoted local modules, so
  three runtime-contract tests failed against it; the pin now points at
  `c346c1c`, `bootstrap:por` re-syncs a cached checkout and rebuilds when the
  revision changes, and the Docker image builds the pinned revision instead of
  `main`.
- **CI**: the toolchain cache key no longer contains the run id (it could never be
  restored), and the workflow declares `permissions: contents: read`.

### Added

- Regression suites `search-and-validation.test.ts` (12 tests) and `fts.test.ts`
  (7 tests), covering hyphenated and hostile queries, deprecation visibility,
  wildcard escaping, publish entry-point validation, yank semantics and owner
  removal.

## [0.1.0] — 2026-12-20

First delivery of the platform. Everything below is covered by the test suite or
by `npm run verify:content`; the counts are the ones reported by the commands in
`docs/ENGINEERING_REPORT.md`.

### Added

- **Registry**: `.ppkg` publishing with POORIA's own archive and manifest rules,
  semver ranges and dependency resolution, README rendering, owners and
  maintainers, version history, yank/unyank (refuses to yank the last installable
  version), deprecation, checksum-pinned downloads, download statistics,
  in-registry verification, abuse reporting and a per-package dashboard.
- **POORIA-compatible registry tree** at `/registry` (`index.json`,
  `packages/<name>/package.json`, `packages/<name>/versions.json`,
  `releases/<name>/<file>.ppkg` and `.sha256`), proven by installing from it with
  the real `por` client.
- **Playground** on the real runtime with Monaco, POORIA syntax highlighting,
  stdout/stderr/diagnostics/duration, curated examples, reset, snippet sharing,
  download, mobile layout, concurrency gate and two isolation backends
  (`docker`, `subprocess`).
- **Documentation portal**: 21 pages, versioned (`0.1.0`, `?version=` validation),
  full-text navigation, rendered Markdown and 38 samples executed or
  compile-checked by `npm run verify:content`.
- **Community**: profiles, discussions with categories and tags, threaded
  comments, reactions, notifications inbox, reports and a moderator queue with an
  audit log, plus a shared-snippets gallery.
- **Learning paths**: beginner and intermediate tracks, 9 lessons with executable
  solutions, runtime-graded exercises, server-graded quizzes (18 questions, answer
  keys never sent to the browser), progress tracking and solutions that unlock
  after an exercise passes.
- **Showcase and ecosystem directory**: project submissions with statuses, and a
  directory that labels each component `available`, `experimental`, `planned` or
  `unavailable` with the evidence for `available` entries.
- **REST API**: 80 documented paths / 86 operations, cookie sessions, optional
  bearer tokens, scrypt passwords, roles, CSRF double-submit, origin allowlist,
  Zod validation, pagination, per-route rate limits and an OpenAPI document whose
  coverage is enforced by a test.
- **UI**: original dark/light theme on the POORIA palette, responsive from 360 px,
  keyboard accessible, English and Persian with RTL.
- **Operations**: Dockerfile, docker-compose, GitHub Actions CI, seeding script,
  content verifier, HTTP end-to-end suite, registry integration suite.

### Security

- Hardening headers on every response (CSP without `unsafe-eval`, nosniff, DENY
  framing, referrer and permissions policies, HSTS on HTTPS).
- Untrusted POORIA code runs out of process with CPU/memory/output caps, a module
  blocklist and a wall-clock kill; timeouts (including CPU-limit kills) are
  reported as `timeout`.
- Package archives are re-hashed on download; registry documents are generated
  from the database rather than trusted from disk.

### Fixed during delivery

- Fastify 5 rejects reference-type request decorators — auth context is now
  attached in an `onRequest` hook.
- `application/octet-stream` publishes returned 415 — the content-type parser now
  accepts raw and multipart uploads.
- Content paths resolved against the process working directory, so tests and the
  built server could not find `content/` — resolved from a discovered repo root.
- The foreign-origin guard was too permissive outside production; only localhost
  and workspace preview hosts are exempt now.
- Monaco was pinned to the entry `modulepreload` (3.3 MB on first paint) — the
  manual chunk was removed so it loads only with the playground/lesson pages.
- Diagnostic parsing dropped bare runtime messages; one fallback diagnostic is now
  surfaced.
- Lesson solutions were reachable before completing the exercise; they now unlock
  only after a passing run.
- `verify-content` resolved a relative `POR_BIN` against the scratch working
  directory of each run, so CI reported every POORIA sample as failed with no
  message; the binary is resolved to an absolute path and failures now report
  exit status, signal and stderr.
