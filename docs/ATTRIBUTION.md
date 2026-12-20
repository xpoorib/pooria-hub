# Attribution and third-party notices

## POORIA language project

- Repository: <https://github.com/xpoorib/pooria-language>
- Built commit: `b52ee819d0db11346a1edef8ec707cb721896152` (`pooria 0.1.0`)
- Use: the `por` binary executes POORIA code (playground, lesson grading, content
  verification) and its registry/archive formats define the `/registry` contract.

**No upstream source or binary is redistributed in this repository.** The clone
lives in `vendor/pooria-language/` and the built binary in `vendor/pooria/por`;
both are git-ignored and produced by `npm run bootstrap:por`. The upstream
repository does not currently contain a LICENSE file — see proposal 4 in
[`UPSTREAM_PROPOSALS.md`](UPSTREAM_PROPOSALS.md). Until a licence is published, the
Hub only builds the toolchain locally for its own use and mirrors published
registry archives into the operator's data directory at seed time.

Official packages mirrored into `data/packages/` during seeding:

| Package | Version | SHA-256 |
|---|---|---|
| `framework` | 0.1.0 | `888408f44c9e…` (recorded in `data/hub.db`) |
| `pooriadb` | 0.1.0 | `43c9cd7c7ae6…` |
| `ecosystem` | 0.1.0 | `7d21caf3ff57…` |

Full digests are stored in `package_versions.sha256` and served at
`/registry/packages/<name>/versions.json`.

## Runtime dependencies

| Package | Version | Licence | Role |
|---|---|---|---|
| fastify | 5.x | MIT | HTTP server |
| @fastify/cookie, /multipart, /rate-limit, /static | 11/9/10/8 | MIT | cookies, uploads, limits, static assets |
| zod | 3.x | MIT | request validation |
| marked | 15.x | MIT | Markdown rendering |
| sanitize-html | 2.x | MIT | HTML sanitisation |
| react, react-dom | 19.x | MIT | UI |
| react-router-dom | 7.x | MIT | routing |
| monaco-editor, @monaco-editor/react | 0.52 / 4.x | MIT | code editor |
| vite, tailwindcss | 6.x / 4.x | MIT | build tooling |

Fonts: the UI uses the system font stack; no webfonts are downloaded.
Icons: hand-written inline SVG and Unicode glyphs.

## Content

All documentation, lessons, examples and quizzes in `content/` were written for
this project. Code samples are executed against the real runtime by
`npm run verify:content`, so they describe POORIA as it behaves at the pinned
commit, not as its README claims.

The Code of Conduct is adapted from the Contributor Covenant v2.1 (CC BY 4.0).
