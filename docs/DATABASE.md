# Database

SQLite (via Node's built-in `node:sqlite`) with a thin adapter
(`apps/api/src/db/index.ts`) and forward-only migrations keyed by
`PRAGMA user_version`. Default file: `${DATA_DIR}/hub.db`.

WAL journaling, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`.
Boolean columns are stored as `0/1` because `DatabaseSync` cannot bind JS
booleans; timestamps are ISO-8601 UTC strings.

## Tables (19)

| Table | Purpose | Key columns |
|---|---|---|
| `users` | accounts | `username`, `email`, `password_hash` (scrypt), `role`, `status` |
| `sessions` | login sessions | `token_hash` (SHA-256), `expires_at`, `revoked_at`, `ip_hash`, `user_agent` |
| `packages` | registry entries | `name` (unique), `description`, `category`, `latest_version`, `downloads`, `deprecated`, `featured`, `verified` |
| `package_versions` | published versions | `version`, `sha256`, `archive_path`, `manifest` (JSON), `yanked`, `size_bytes` |
| `package_owners` | ownership | `(package_id, user_id, role)` unique |
| `downloads` | download log | `package_id`, `version`, `source` (`api`/`registry`), `ip_hash`, `created_at` |
| `discussions` | threads | `category`, `tags` (JSON), `status`, `pinned`, `locked`, `deleted_at` |
| `comments` | replies | `discussion_id`, `parent_id`, `deleted_at` |
| `reactions` | reaction counts | `(user_id, target_type, target_id, kind)` unique |
| `projects` | showcase | `slug`, `status`, `url`, `repository` |
| `notifications` | inbox | `user_id`, `kind`, `payload` (JSON), `read_at` |
| `reports` | abuse reports | `target_type`, `target_id`, `status`, `resolved_by`, `resolution_note` |
| `lessons` | learning content | `slug`, `track`, `position`, `quiz` (JSON), `solution`, `expected_output` |
| `progress` | exercise progress | `(user_id, lesson_id)`, `status`, `attempts`, `last_code` |
| `quiz_attempts` | quiz history (migration 2) | `(user_id, lesson_id)`, `score`, `total`, `answers` |
| `playground_jobs` | run records | `source`, `status`, `stdout`, `stderr`, `duration_ms` |
| `snippets` | shared programs | `slug`, `source`, `author_id`, `expires_at`, `views` |
| `audit_logs` | privileged actions | `actor_id`, `action`, `target_*`, `metadata`, `ip_hash` |
| `github_cache` | upstream metadata cache | `key`, `payload`, `fetched_at` |

Plus an FTS5 virtual table `discussions_fts` (title, body) maintained by
triggers, and 11 indexes covering pagination, ownership lookups and search.

## Migrations

```ts
// apps/api/src/db/schema.ts
{ version: 1, name: 'initial', sql: `…` }
{ version: 2, name: 'lesson_quizzes', sql: `ALTER TABLE lessons ADD COLUMN quiz …` }
```

Rules:

- Migrations are **append-only** and run inside `BEGIN IMMEDIATE`; a failure
  rolls back and aborts startup rather than serving a half-migrated database.
- Never edit a released migration — add the next version.
- `npm run seed` is idempotent: it upserts lessons and documents and only mirrors
  official packages that are missing.

## Backups

`DATA_DIR` holds everything stateful:

```
data/hub.db            (+ -wal / -shm)
data/packages/<name>/<name>-<version>.ppkg
data/SEED-CREDENTIALS.txt   (development only)
```

Back up with SQLite's online backup (`VACUUM INTO 'backup.db'`) or by stopping the
process; archives are immutable files and can be copied independently. The
database can be rebuilt from archives + `content/` except for user accounts,
discussions and download history — those need a real backup.

## Migration path to PooriaDB

PooriaDB is a page-oriented key/value store with CRC-protected pages and a
single-writer lock. The adapter boundary (`Db.run/get/all/tx`) is deliberately
narrow so storage can move without touching route code, but the Hub relies on
features PooriaDB does not have today:

| Hub need | SQLite today | PooriaDB today |
|---|---|---|
| Filtered pagination, joins | SQL | manual key scans only |
| Full-text search | FTS5 | none |
| Secondary indexes | 11 indexes | primary-key buckets only |
| Concurrent readers | WAL | one writer, no MVCC |
| Aggregates (counts, sums) | SQL | application-side |

A migration is therefore gated on upstream work tracked in
[`UPSTREAM_PROPOSALS.md`](UPSTREAM_PROPOSALS.md) (proposals 1–3): a query layer,
secondary indexes and multi-process access. Until then the compatibility layer
stays explicit and documented.
