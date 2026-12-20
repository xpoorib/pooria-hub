---
title: Database
slug: database
group: Platform
order: 13
summary: PooriaDB — slotted pages, a hash index, WAL and file locking. And why the hub does not use it.
---

## The native store

```pooria
use DB.
use Binary.
use Conversion.

let db be DB.open("/tmp/app.db").          # creates or recovers, takes the lock
DB.put(db, "greeting", Binary.str_bytes("hi")).
let hit be DB.get(db, "greeting").         # [1, bytes] | [0, []] | [-1, []]
print(to_text(Conversion.expect_int(hit[0]))).
DB.close(db).                              # flush + release the lock
```

| call | result |
|---|---|
| `DB.open(path)` | open/create + WAL recovery; raises if another process holds the lock |
| `DB.close(db)` | flush, release lock and handle |
| `DB.put(db, key, bytes)` | `Bool` (false when the record cannot fit a page) |
| `DB.get(db, key)` | `[1, value]`, `[0, []]` or `[-1, []]` (corrupt) |
| `DB.delete(db, key)` | `Bool` |
| `DB.keys(db)` | every committed key, sorted |
| `DB.begin/commit/rollback(db)` | one transaction at a time |
| `DB.integrity(db)` | `[ok_pages, bad_pages]` |

Formats: 4096-byte slotted pages with CRC-32, a 64-bucket hash index, and a WAL
(`[lsn][type][page][len][payload][crc]`) written and fsynced before pages change.

## Limits that matter for a platform

- No queries, scans-by-condition or secondary indexes: the read model is
  `keys` + `get`.
- One writer per database file across processes; concurrent writers are rejected,
  never queued.
- No in-process concurrency: one transaction at a time.

Those limits are why POORIA Hub stores its own data in SQLite behind a storage
adapter (`apps/api/src/db/`) and documents PooriaDB as the preferred future
backend rather than pretending it already fits. See
[POORIA capabilities](/docs/versions) and the repository's
`docs/POORIA_CAPABILITIES.md`.

## Using PooriaDB today

It is a good fit for single-process tools: caches, local indexes, CLI state,
build artifacts. Wrap writes in `DB.begin`/`DB.commit` when several puts must be
atomic, and always call `DB.close` so the lock is released.
