---
title: Registry
slug: registry
group: Platform
order: 16
summary: The POORIA-compatible registry documents this hub serves, and how the client consumes them.
---

## Layout served by the hub

```
GET /registry/index.json
GET /registry/packages/<name>/package.json
GET /registry/packages/<name>/versions.json
GET /registry/releases/<name>/<name>-<version>.ppkg
GET /registry/releases/<name>/<name>-<version>.ppkg.sha256
```

This is the static tree described by the language repository's `docs/registry.md`,
so the real client works unchanged:

```sh
por install framework --registry https://hub.example.com/registry
```

## version documents

```json
{
  "version": "0.1.0",
  "sha256": "888408f44c9eb471da87132d37f0b1e6bb9d68e82fd353ece6cfa4cf826c2bd6",
  "url": "https://hub.example.com/registry/releases/framework/framework-0.1.0.ppkg",
  "repository": "https://github.com/xpoorib/pooria-framework",
  "pooria": ">=0.1.0",
  "released": "2026-12-20T17:42:39Z",
  "yanked": false
}
```

`sha256` is 64 lowercase hex characters, `url` is absolute and `version` is valid
semver — the three fields the client enforces. Yanked versions stay listed with
`"yanked": true` so the resolver skips them without hiding history: `latest`,
dependency ranges and `por install name` never select a yanked version, while an
explicit `name@version` download keeps working for reproducible builds.

## Publishing flow

1. `por publish` builds `dist/<name>-<version>.ppkg` and `.sha256`.
2. Upload the archive to **Publish** in the hub.
3. The hub parses the ZIP (`pooria.json` required at the root), validates the
   manifest with the same rules as `por`, re-hashes the bytes on disk, records the
   version and serves it to the client.

Package code is never executed during publish. Ownership is per package: the first
publisher owns the name, and only owners or maintainers may yank, deprecate or add
maintainers.
