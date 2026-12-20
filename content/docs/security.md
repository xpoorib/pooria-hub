---
title: Security model
slug: security
group: Reference
order: 20
summary: What is enforced, what is mitigated, and what is explicitly out of scope.
---

## Authentication

- Passwords hashed with **scrypt** (`N=2^15`, `r=8`, `p=1`, 64-byte key, 16-byte
  salt) from Node's core crypto. No bespoke cryptography.
- Sessions are 256-bit random tokens stored only as SHA-256 hashes; the cookie is
  `HttpOnly`, `SameSite=Lax`, `Secure` when the origin is HTTPS, with a 30-day cap.
- Session revocation per device; changing a password revokes the others.
- Login is rate limited to 10 attempts per 5 minutes per IP; failures are counted
  per account.
- Password reset tokens are hashed, single-use and expire after one hour. No email
  provider is bundled, so reset delivery must be wired by the operator.

## Authorization

Roles: `user`, `moderator`, `admin`. Package mutations require ownership (or
admin), moderation mutations require moderator, admin endpoints require admin.
Every privileged mutation writes an audit log row.

## CSRF

Cookie-authenticated writes require a double-submit token (`ph_csrf` cookie +
`x-csrf-token` header), and any `Origin` header that is not allow-listed is
rejected in production. `SameSite=Lax` is the third layer.

## Untrusted content

- Markdown is rendered by `marked` and then sanitised with an allow-list; raw HTML
  is dropped, links get `rel="nofollow noopener noreferrer"`.
- Uploaded archives are treated as hostile: path traversal, absolute paths,
  backslashes, symlinks, duplicates, encryption, non-stored entries, size bombs and
  CRC mismatches are rejected before anything is stored.
- Uploaded package code is **never executed**.

## Sandbox

See [Playground](/docs/playground). The subprocess mode cannot create network or
mount namespaces on hosts that forbid `unshare`, so it relies on module admission
control (no `Files`/`Net`/`HTTP`/`Web`/`API`/`DB`/`Binary`), rlimits, a private
working directory and process-group kills. For exposure to the public internet,
run the API with Docker available so the container sandbox is used, or set
`PLAYGROUND_ISOLATION=disabled` and host execution behind an external runner.

## Reporting

Report vulnerabilities privately to the maintainers rather than in public issues;
see `SECURITY.md` in the repository for the disclosure process.
