# Security policy

## Reporting a vulnerability

Please email the maintainers privately (or open a GitHub security advisory) rather
than filing a public issue. Include reproduction steps, the affected endpoint or
component, and the impact you observed. We aim to acknowledge within 72 hours and
to ship a fix or a documented mitigation before public disclosure.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | yes |

## What the platform does to protect itself

**Authentication and sessions**
- Passwords: `scrypt` (N=32768, r=8, p=1, 64-byte key) with a 16-byte random salt per user and
  `timingSafeEqual` comparison. No bespoke cryptography.
- Sessions: 32-byte random tokens; only the SHA-256 hash is stored. Cookie is
  `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS, 30-day TTL, revocable per session
  and revocable in bulk on password change.
- Login responses are identical for unknown accounts and wrong passwords; reset
  requests always return 200.
- Roles: `member`, `moderator`, `admin`, enforced per route (`requireUser`,
  `requireRole`). Suspended accounts lose access immediately.
- Optional GitHub OAuth uses the authorization-code flow with a signed `state`
  cookie; the feature returns 501 when unconfigured.

**Request safety**
- CSRF: double-submit token (`ph_csrf` cookie + `x-csrf-token` header) required for
  every cookie-authenticated state-changing request.
- Origin allowlist: `PUBLIC_ORIGIN`, `ALLOWED_ORIGINS`, localhost, and — outside
  production only — `*.e2b.app` preview hosts. Unknown browser origins get 403
  before the handler runs.
- Validation with Zod schemas plus explicit length caps on every text field;
  Markdown is sanitised with `sanitize-html` before it is rendered.
- Rate limits: 600 req/min per IP globally, with stricter limits on login,
  registration, password reset, publishing, reporting and playground runs.
- Error responses never contain stack traces, SQL or file paths; 5xx bodies are
  generic and include a request id for correlation.

**Response hardening** (enforced on every response, asserted by tests)
- `Content-Security-Policy: default-src 'self'; … frame-ancestors 'none';
  object-src 'none'; script-src 'self' blob:; worker-src 'self' blob:` — no
  `unsafe-eval` (the shipped bundle contains no `eval`/`new Function`).
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`
  disabling camera/microphone/geolocation, `Cross-Origin-Opener-Policy:
  same-origin`, and HSTS when served over HTTPS.

**Package publishing**
- The archive must be a stored-only ZIP: ≤1024 entries, ≤32 MiB per entry,
  ≤64 MiB total, no absolute paths, drive letters, backslashes, `..` segments,
  symlinks, duplicates, encrypted entries, deflated entries or CRC mismatches.
- `pooria.json` is validated with POORIA's own rules (name, semver, main path,
  `pooria` range, dependency names/ranges) before anything is stored.
- Dependencies must exist with a satisfying version; ownership is checked before
  a name can be republished.
- Downloads re-hash the stored bytes and refuse to serve a file whose checksum no
  longer matches; the registry document and the `.sha256` file are generated from
  the database, not from disk.

**Untrusted code execution**
- POORIA code never runs in the API process. `docker` mode uses a container with
  no network, read-only root, tmpfs `/tmp`, `no-new-privileges`, memory/CPU/PID
  limits and a non-root user.
- `subprocess` mode (used where Docker is unavailable) spawns a process group with
  `prlimit` caps (CPU, address space, file size, processes), a wall-clock kill, a
  module blocklist (`Files, Net, HTTP, Web, API, DB, Binary`), source/output caps
  and a concurrency gate.
- The result records isolation mode, duration and truncation so the UI can state
  exactly how a program ran.

**Operational**
- No secrets are committed; `.env` files are git-ignored and `.env.example`
  documents every variable.
- Seeds write development credentials to `DATA_DIR/SEED-CREDENTIALS.txt` with mode
  `0600`; they must be rotated or deleted outside development.
- IP addresses are hashed with a per-deployment salt before storage.
- Audit log for privileged actions (report resolution, user status, package
  featuring, ownership changes, verification).

## Residual risks (documented, not hidden)

1. **Subprocess isolation is weaker than a container.** `prlimit` caps CPU and
   memory but cannot remove filesystem access; the module blocklist and source
   screening are defence in depth, not a sandbox boundary. Production deployments
   should set `PLAYGROUND_ISOLATION=docker` (the default `auto` prefers Docker when
   a daemon is reachable).
2. **No TLS in the app.** Terminate TLS at a reverse proxy; `Cookie-Secure` and
   HSTS activate automatically when `PUBLIC_ORIGIN` is `https://`.
3. **Password reset delivery is not implemented.** The token flow works and is
   tested, but without an email provider an operator must deliver tokens
   out-of-band. `EXPOSE_RESET_TOKEN` must stay `false` in production.
4. **GitHub OAuth is optional and untested against live GitHub** in this
   environment (no outbound network); the failure path returns 501 rather than
   pretending it works.
5. **Availability of the runtime** — if `por` is missing, the API reports
   `pooriaRuntime: missing` and the playground returns 503 with an explanation
   instead of failing silently.

## Security review checklist for changes

- New route? Add validation, rate limit, authorisation check and an OpenAPI entry.
- New user-visible text? Escape it; never build HTML by string concatenation.
- New file path from user input? Validate against `isSafeRelativePath` and resolve
  inside the allowed root.
- New query? Parameterise it; no string interpolation.
- New dependency? Justify it in the pull request and check its licence.
