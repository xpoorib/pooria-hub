# Upstream proposals (not applied)

Per the delivery constraints, the language repository
(<https://github.com/xpoorib/pooria-language>, assessed at commit `b52ee81`,
re-pinned to `c346c1c` while auditing this delivery) was **not modified**. The issues below were found while building the
Hub and are recorded for the maintainers; each includes the evidence and a minimal
proposal.

## 1. PooriaDB: secondary indexes

**Observed.** `lib/DB.pooria` exposes `open/close/put/get/delete/keys/begin/commit/
rollback/integrity`. Values are keyed by `Text` bucket hashing; there is no way to
enumerate records matching a predicate other than scanning every key.

**Impact.** The Hub needs filtered pagination (`WHERE category = ? ORDER BY
created_at DESC`), joins (packages ↔ versions ↔ owners) and aggregates. Every one
would be a full scan.

**Proposal.** Add a secondary-index API (`DB.index_put(db, index, key, primary)`,
`DB.index_range(db, index, from, to)`) with the index stored in its own page
chain, plus a compaction step. This is the single change that would most reduce
the size of the Hub's SQLite shim.

## 2. PooriaDB: multi-process access

**Observed.** `store_open` takes an exclusive lock; a second opener raises.

**Impact.** A web server with N workers cannot share the store, and the playground
cannot use it for job records.

**Proposal.** File-range locks with a reader/writer split and a documented
recovery protocol (the existing WAL-style pages already carry CRCs, so recovery
exists).

## 3. PooriaDB: a query or filter helper

**Observed.** Keys are sorted and enumerable, but there is no predicate pushdown.

**Proposal.** At minimum `DB.scan_prefix(db, prefix, fn)` with a bounded callback,
so applications stop hand-rolling page walks.

## 4. Repository licence

**Observed.** The upstream repository has no `LICENSE` file at the assessed
commit. Downstream users cannot legally redistribute the compiler, stdlib or
registry archives without an explicit grant.

**Impact.** The Hub deliberately does **not** vendor the sources or binary; it
clones and builds at setup time and mirrors official registry archives into a
local data directory. This is documented in `vendor/pooria/README.md` and
`docs/ATTRIBUTION.md`.

**Proposal.** Publish an OSI-approved licence (MIT/Apache-2.0) and add it to
release artifacts.

## 5. `por init` template does not compile

**Observed.**

```
$ por init demo && cd demo && por check src/main.pooria
src/main.pooria:1:12: error: expected '.' at end of statement, found 'by'
src/main.pooria:1:15: error: unexpected character '`'
```

The generated first line is ``-- created by `por init` ``, but POORIA comments
start with `#`, so the template is invalid as produced.

**Impact.** Every new user's first `por run` fails; the Hub's publish instructions
must warn about it.

**Proposal.** Change the template line to `# created by por init` and add a test
that runs `por init` then `por check` on the generated project.

## 6. `por build` argument handling

**Observed.** `por build src/main.pooria out.pbc` ignores the second argument and
writes `src/main.pbc`; the CLI prints `wrote <path>`.

**Proposal.** Either accept an output path or reject extra arguments with a usage
message. The Hub's tests pin the current behaviour so a change is noticed.

## 7. `Web` module: production readiness

**Observed.** `Web.serve` is a single-threaded blocking accept loop with no TLS,
no keep-alive tuning and no worker pool; `Web.middleware` exists but there are no
session/auth primitives.

**Proposal.** Add TLS termination (or document an explicit proxy-first
deployment), an accept backlog and a per-connection timeout. Until then the Hub
documents `Web` as development-grade and keeps its HTTP tier in TypeScript.

## 8. `por validate` does not check the manifest entry point

**Observed.** A package whose `pooria.json` declares `"main": "src/typo.pooria"`
but ships no such file passes `por validate` (`ok ./pooria.json`). The failure
only appears later, when a consumer imports the package and gets
`cannot load module "<name>"`.

**Impact.** The Hub now rejects such archives at publish time (defect #25 in
`docs/ENGINEERING_REPORT.md`), but a client-side check would catch the mistake
before an upload ever happens.

**Proposal.** When `main` is declared, verify the file exists inside the package
directory and report `main: entry point not found` with the resolved path.

## 9. Diagnostics format stability

**Observed.** Compiler errors use `path:line:column: error: message`; runtime
errors print a bare message on stderr with no location. The Hub parses both
(`parseDiagnostics`) and surfaces one fallback diagnostic when only a bare message
exists.

**Proposal.** Emit `path:line:column: runtime: message` for runtime faults so tools
can jump to the offending line.
