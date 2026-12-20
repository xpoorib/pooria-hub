# Roadmap

Scope is driven by what is verified today and what POORIA upstream can support.
Items are ordered by dependency, not by enthusiasm.

## 0.1 — delivered (this repository)

Registry, `/registry` compatibility with the real client, playground with two
isolation backends, 21 versioned docs pages, community with moderation, 9 lessons
with runtime-graded exercises and server-graded quizzes, project showcase,
ecosystem directory with explicit statuses, versioned REST API with OpenAPI,
hardening headers, Docker/CI, and a test suite that executes every sample.

## 0.2 — next

1. **Search quality**: rank results with field weights and return highlighted
   excerpts for docs and discussions; add tests for ranking, not only presence.
2. **Moderation depth**: per-user suspension reasons in the audit log, appeal
   state on reports, and a moderator dashboard with queue ageing metrics.
3. **Playground throughput**: queue position reporting for the concurrency gate,
   per-session quotas and a warm-start pool for `docker` mode.
4. **Accessibility audit**: run axe-core in CI, add a keyboard-only journey test,
   and document the RTL reading order for mixed-direction code samples.
5. **Docs versioning**: publish `1.0.0` pages alongside `0.1.0` once the language
   project cuts that release, backed by `content/docs/versions/<version>/`.

## 0.3 — blocked on upstream (see `docs/UPSTREAM_PROPOSALS.md`)

6. **PooriaDB adapter**: replace the SQLite shim once secondary indexes, bounded
   scans and multi-process access exist; keep the `Db` interface so routes do not
   change.
7. **Pooria Framework server**: move the HTTP tier to `Web` once TLS, connection
   timeouts and a worker model land. Until then the compatibility layer stays.
8. **VM embedding**: expose the runtime as a library so the playground can drop
   process spawning and enforce memory limits inside the VM.
9. **`por init` template fix** and `por build` output-path handling — the Hub's
   publish flow will follow immediately.

## Deliberately out of scope

- Email delivery, social login beyond optional GitHub, or payment features in the
  Hub itself.
- Hosted metrics or badges that would require a public deployment.
- Advertising any ecosystem entry as `available` without a command in this
  repository that proves it.

## How items move

An item moves to "delivered" only when its tests exist and pass, the docs page
describing it is accurate, and `npm run test:all` is green on the default branch.
