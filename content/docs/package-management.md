---
title: Package management
slug: package-management
group: Platform
order: 11
summary: pooria.json, .ppkg archives, dependency ranges, the lockfile and SHA-256 integrity.
---

## Commands

```sh
por init my-app            # pooria.json + src/main.pooria + pooria.lock
por install framework      # resolve, download, verify, extract, pin
por remove framework
por update
por list                   # installed tree
por verify                 # re-hash every installed file
por search <query>
por publish                # pack dist/<name>-<version>.ppkg (+ .sha256, release.json)
por validate <path>        # check manifests, lockfiles, registry docs and archives
```

## Manifest (`pooria.json`)

```json
{
  "name": "hello",
  "version": "1.0.0",
  "description": "greetings",
  "license": "MIT",
  "repository": "https://github.com/owner/hello",
  "main": "src/main.pooria",
  "pooria": ">=0.1.0",
  "authors": ["you"],
  "keywords": ["greet"],
  "dependencies": { "framework": "^0.1.0" }
}
```

Rules enforced by both `por` and this registry:

- `name`: lowercase letters, digits, `.`, `_`, `-`; must start and end with a
  letter or digit; at most 64 characters; no `..` or `__`.
- `version`: `MAJOR.MINOR.PATCH` (no prerelease in a published manifest).
- `main`: a relative path inside the package. When a manifest declares `main`
  explicitly, the archive must contain that file — the registry rejects uploads
  whose entry point is missing instead of letting consumers hit the error later.
- `pooria`: a valid range.
- `dependencies`: package name → range.

## Ranges

| range | matches |
|---|---|
| `*` | any release |
| `1.2.3` / `=1.2.3` | exactly that version |
| `^1.2.3` | `>=1.2.3 <2.0.0` (`^0.2.3` → `>=0.2.3 <0.3.0`) |
| `~1.2.3` | `>=1.2.3 <1.3.0` |
| `>=1.2` | `1.2.0` and above |
| `1.2` / `1` | partial versions become ranges |
| `>=1.0.0 <2.0.0` | space or comma for AND |
| `^1.0.0 \|\| ^2.0.0` | OR |

Prereleases only match a comparator that names a prerelease with the same
`X.Y.Z` base.

## `.ppkg` archives

A `.ppkg` is a ZIP archive with **stored** (uncompressed) entries, `pooria.json`
at the root, no symlinks, no duplicate names and no paths escaping the package.
Limits: 1024 entries, 32 MiB per entry, 64 MiB total. `por publish` writes a
deterministic archive, its `.sha256` and a `release.json` summary.

Production of an installable archive for this registry:

```sh
por publish                 # dist/hello-1.0.0.ppkg
por validate dist/hello-1.0.0.ppkg
```

## Integrity

Every version record carries a SHA-256 of the archive. The client verifies the
download and re-hashes cached copies; `por verify` re-hashes the installed tree
against `.pooria/packages/<name>/<version>/.integrity.json`. The hub verifies the
same hash on upload, on disk and on every download response
(`x-checksum-sha256`).

## Publishing to POORIA Hub

1. Pack and validate locally: `por publish && por validate dist/*.ppkg`.
2. In the hub, open **Publish** and upload the `.ppkg` (or `POST
   /api/v1/packages/publish` with the archive).
3. To consume the hub registry:

```sh
por install framework --registry https://hub.example.com/registry
```

The hub serves exactly the documents the client expects — `/registry/index.json`,
`/registry/packages/<name>/package.json`, `/registry/packages/<name>/versions.json`
and `/registry/releases/<name>/<file>.ppkg`.
