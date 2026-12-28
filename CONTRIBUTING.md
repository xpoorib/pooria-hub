# Contributing to POORIA Hub

Thanks for helping. This project has one rule above all others: **claims must be
executed or verified, never asserted**. If a page says a feature works, a test or a
command in this repository must prove it.

## Getting set up

```sh
npm install
npm run bootstrap:por    # real POORIA toolchain (git, make, cc, python3 required)
npm run seed
npm run dev
```

Run the full gate before opening a pull request:

```sh
npm run typecheck
npm test
npm run test:e2e
npm run verify:content
npm run test:integration   # needs vendor/pooria/por
```

## Ground rules

- **Do not invent POORIA syntax.** Check `vendor/pooria-language/docs`,
  `lib/*.pooria` and the actual binary. New samples must pass `verify:content`.
- **Do not fake data.** No invented download counts, users, stars, releases or
  test results. If a number is displayed it must be computed or measured.
- **Do not execute untrusted code in-process.** Playground changes must keep the
  isolation boundary and the module blocklist.
- **Do not weaken security to make a test pass.** Fix the code; never delete or
  loosen a test to get green.
- **Do not modify the upstream language repository.** Record proposed changes in
  `docs/UPSTREAM_PROPOSALS.md`.
- **Respect licences.** New dependencies need a compatible licence and a note in
  `docs/ATTRIBUTION.md` if they are notable.

## Content contributions

- Docs: `content/docs/*.md` with front matter (`title`, `slug`, `group`, `order`,
  `summary`). Use ```` ```pooria ```` fences only for code you expect to run.
- Lessons: `content/lessons/*.json`; the `solution` must produce exactly
  `expectedOutput`, and quiz `answer` indexes are graded server-side.
- Examples: `content/examples/*.pooria` plus an entry in `index.json` with the
  expected output.
- Ecosystem entries: `content/ecosystem.json`; `available` requires an `evidence`
  string naming the command or test that proves it.

## Pull requests

1. One focused change per PR, with a description of what was verified and how.
2. New endpoint? Add the route, the OpenAPI entry (a test enforces coverage), a
   test, and an entry in `docs/API.md`.
3. New UI surface? Check keyboard navigation, focus states, both themes, the
   Persian/RTL layout and a 360 px viewport.
4. Update `CHANGELOG.md` under "Unreleased".
5. Commit messages: `area: imperative summary` (e.g. `registry: reject yanking the
   last installable version`).

## Code of conduct

Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
