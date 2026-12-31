# POORIA capability assessment

This document records what was verified about POORIA 0.1.0 while building the
Hub. Every claim below was checked against the upstream source at commit
`c346c1c121d65733a61b16bea3baedefc8c06f7f` and, where it says *executed*, against
the built `por` binary. Nothing is inferred from the upstream README alone.
The pin was later re-checked at `c346c1c` (quoted local modules and cycle
diagnostics landed upstream in between); the unit, content, e2e and
registry-install suites were all re-run against that revision and pass.

## 1. Language and toolchain — verified by execution

| Capability | Status | Evidence |
|---|---|---|
| Compiler + VM, C11, no dependencies | available | `make` builds `por` in ~40 s; `por version` → `pooria 0.1.0` |
| `.`-terminated statements, `#` comments | available | every sample in `content/` parses |
| `let`/`set … to`, `if/then/else/end`, `while`, `for … in`, `for i from a to b` | available | executed in lessons `variables-and-types`, `conditionals`, `loops` |
| Functions with typed parameters, `return`, anonymous functions | available | lessons `functions`, docs `functions.md` (executed) |
| Records (`type Point { x as Int, y as Int }`, `Point { x: 1, y: 2 }`, field mutation) | available | `content/examples/records.pooria` executed |
| Errors as values (`raise`, `attempt … rescue e as Error`) | available | `content/examples/errors.pooria` executed |
| Static typing (Int, Num, Bool, Text, List, Map, Func, Any, Error, Void, Nil) | available | compile errors include file:line:column |
| Local modules (`use "helpers".`), cycle detection | available | `apps/api/tests/pooria-runtime.test.ts` asserts both |
| 15 stdlib modules (IO, Files, Strings, Collections, Conversion, Math, Time, JSON, Binary, Encoding, Net, HTTP, Web, API, DB) | available (compile) | imports compile; runtime availability is sandbox-dependent by design |
| Bytecode build (`por build file.pooria` → `file.pbc`) | available | runtime contract test compiles and runs the result |
| Package manager (`init/install/remove/update/list/verify/publish/validate/search/info`) | available | used end-to-end by `tests/integration/registry-por.sh` |
| `.ppkg` format: stored-only ZIP, limits, path/CRC/encryption checks | available | reimplemented in `apps/api/src/lib/zip.ts`, cross-checked by the integration script |
| Registry documents (`index.json`, `package.json`, `versions.json`, releases) | available | served byte-compatibly; the real client installs from them |

Known upstream quirks found while testing (not worked around silently):

1. `por init` writes a template whose first line is `-- created by por init`,
   but `--` is **not** a comment marker in POORIA (`#` is), so a fresh project
   does not compile until that line is replaced. Tracked in
   [`UPSTREAM_PROPOSALS.md`](UPSTREAM_PROPOSALS.md) proposal 5.
2. `por build <path>` writes the bytecode next to the source with the extension
   replaced (`.pooria` → `.pbc`), and accepts only one positional argument; a second
   argument is silently ignored by the CLI.
3. Blocks (`if`, `while`, `for`, `function`, `type`) close with `end` — no full
   stop — while statements inside them end with `.`. The docs now show this
   explicitly because two early samples got it wrong and were caught by
   `verify:content`.

## 2. POORIA backend stack — evaluated, not adopted

| Component | Status | Why |
|---|---|---|
| `Web` module (Pooria Framework HTTP server) | experimental | Compiles and works for development servers (`Web.app`, routing, middleware, static files), but there is no TLS, no HTTP/2, no keep-alive tuning, a single-threaded accept loop and no auth primitives. Serving a public multi-tenant platform on it is not defensible today. |
| PooriaDB | experimental | Page-oriented key/value store with CRC checks, WAL-style recovery and a single-writer lock. No query language, no secondary indexes, no concurrent readers. Cannot back the registry's filtered pagination, search or aggregates. |
| `API` module | planned | Declarative route definitions compile, but there is no server runtime to host them. |
| `Net`/`HTTP` modules | experimental | Client sockets work; server sockets are single-connection, blocking. |
| Pooria VM embedding | unavailable | No documented host API to embed the VM in another process (the Hub spawns the CLI instead). |
| Pooria Studio / UI / Cloud / AI | planned | Do not exist in the upstream tree at the assessed commit. |
| Mobile / game toolchains | unavailable | No upstream artifacts; listed as unavailable rather than "coming soon". |

These statuses are mirrored in `content/ecosystem.json`, which the `/ecosystem`
page renders with the evidence text for each entry. `available` entries carry a
`evidence` field naming the test or command that proves them.

## 3. What the Hub therefore implements and how

| Concern | Implementation |
|---|---|
| Executing POORIA | the real `por` binary, spawned with resource limits (`PLAYGROUND_ISOLATION=subprocess|docker`) |
| Registry compatibility | native implementation of POORIA's document and archive formats |
| HTTP/API layer | documented TypeScript compatibility layer (Fastify 5) |
| Persistence | SQLite through a narrow adapter; migration path to PooriaDB documented |
| Content verification | every runnable sample executed on `por` by `npm run verify:content` |

No POORIA feature is advertised that was not executed. Where a native component
is unsuitable, the limitation is stated on the page that relies on it (docs
`framework.md`, `database.md`, `security.md`, and the ecosystem directory).

## 4. Not implemented, on purpose

- Embedding PooriaDB or the `Web` module as the production datastore/server until
  the upstream gaps in §2 close.
- An email provider for password resets: the token flow exists and is exercised in
  tests; in production the token is returned only when an operator configures a
  delivery mechanism (`EXPOSE_RESET_TOKEN` must stay `false`).
- A CI badge or public metrics that would require a hosted deployment; the
  repository reports its own test counts instead.
