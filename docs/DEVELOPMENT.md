# Development

## Requirements

- Node.js ≥ 22.5 (uses `node:sqlite`) and npm 10
- `git`, `make`, a C11 compiler (gcc/clang) and `python3` for the POORIA toolchain
- Optional: Docker (playground `docker` isolation), `curl`/`sha256sum` for the
  integration script

## First run

```sh
npm install
npm run bootstrap:por     # clones xpoorib/pooria-language, builds vendor/pooria/por
npm run seed              # lessons, docs, 3 official packages, demo community
npm run dev               # API :8787 + Vite :5173 (proxying /api and /registry)
```

`bootstrap:por` is idempotent and records the built commit in
`vendor/pooria/SOURCE.json`. Use `POORIA_LANGUAGE_DIR=/path/to/checkout` to reuse
an existing clone, or `POORIA_REF=<sha>` to pin a different revision.

`seed` prints what it created and writes development credentials to
`data/SEED-CREDENTIALS.txt` (mode 0600, admin + moderator).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | API + web dev servers |
| `npm run build` | `tsc` for the API, `vite build` for the web bundle |
| `npm start` | production server (serves the built SPA and API on one port) |
| `npm test` | Vitest suite (API, services, runtime contract) |
| `npm run test:e2e` | HTTP end-to-end journeys on a seeded production instance |
| `npm run test:integration` | real `por install`/`por verify` against a live registry |
| `npm run verify:content` | executes every runnable POORIA sample |
| `npm run typecheck` | `tsc --noEmit` in both apps |
| `npm run seed` | idempotent content/package seeding |
| `npm run test:all` | typecheck + unit + e2e + content + registry integration |
| `npm run format` | Prettier |

## Working on content

`content/` is the source of truth for documentation, lessons and the ecosystem
directory. Fences are annotated:

- ```` ```pooria ```` — executed by `verify:content`; output must match when the
  block is an example with a stored expectation.
- ```` ```pooria no-run ```` — compile-checked only (network servers, host
  filesystem).
- ```` ```pooria no-check ```` — illustrative multi-file snippets; counted as
  illustrative, never executed.

Lessons live in `content/lessons/*.json` with `starterCode`, `solution`,
`expectedOutput`, `exercise` and a `quiz` array whose `answer` indexes never leave
the server. `npm run seed` refuses to store a lesson whose solution output does not
match `expectedOutput`.

## Tests you should know about

| File | Coverage |
|---|---|
| `apps/api/tests/semver.test.ts` | range parsing/satisfaction incl. caret, tilde, partial, OR |
| `apps/api/tests/manifest.test.ts` | `pooria.json` validation parity with the compiler |
| `apps/api/tests/zip.test.ts` | stored-only archive rules: traversal, symlinks, duplicates, compression |
| `apps/api/tests/api.test.ts` | auth, CSRF/origin, registry, playground, community, learn, admin, OpenAPI coverage |
| `apps/api/tests/playground.test.ts` | source screening, isolation, timeouts, diagnostics |
| `apps/api/tests/pooria-runtime.test.ts` | contract tests against the real `por` (modules, cycles, bytecode, diagnostics) |
| `tooling/e2e.mjs` | 38 HTTP journeys including a real `por install` |
| `tests/integration/registry-por.sh` | seeded instance + `por install` + `por verify` |

## Adding an endpoint

1. Add the route in `apps/api/src/routes/*.ts` with Zod validation and typed
   `ApiError`s.
2. Add the OpenAPI entry in `apps/api/src/openapi.ts` — the coverage test fails
   otherwise.
3. Add a test in `apps/api/tests/api.test.ts`; extend `tooling/e2e.mjs` if a
   browser journey would touch it.
4. Update `docs/API.md`.

## Style

- TypeScript strict; no `any` in new code paths where a real type exists.
- Errors are `ApiError`; never leak stack traces or database messages.
- User input is validated, sanitised (`sanitize-html` for Markdown) and length
  capped before storage.
- Keep POORIA samples executed, not asserted.
