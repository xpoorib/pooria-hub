# Vendored POORIA toolchain

`por` is **not** committed to this repository. It is built from the upstream
language sources by:

```sh
npm run bootstrap:por
```

The script (see `tooling/fetch-pooria.mjs`) clones
<https://github.com/xpoorib/pooria-language> at `POORIA_REF` (default `main`),
runs `make`, and copies the resulting binary plus the official registry tree.
`SOURCE.json` records the commit that was built, so every report and test run can
point at the exact toolchain.

Provenance notes:

- The upstream repository currently ships **no LICENSE file**. Nothing from it is
  redistributed here: the clone is git-ignored and rebuilt on demand, and the API
  only mirrors the published registry archives into a local data directory at
  seed time. See `docs/UPSTREAM_PROPOSALS.md` (proposal 4).
- `vendor/pooria-language/` is a plain clone; never edit it in place. Proposals
  for upstream changes belong in `docs/UPSTREAM_PROPOSALS.md`.
