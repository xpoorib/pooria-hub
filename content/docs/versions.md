---
title: Versions and compatibility
slug: versions
group: Reference
order: 19
summary: Language 0.1, hub 0.1, and what compatibility means at this stage.
---

| component | version | status |
|---|---|---|
| POORIA language / VM / stdlib / package manager | `0.1.0` | pre-1.0, experimental |
| POORIA Hub API | `1.0.0` (`/api/v1`) | initial release |
| Hub store schema | migration `1` | additive migrations only |

## Language

`por version` reports `pooria 0.1.0`. The spec is normative at 0.1 with a
compatibility policy in §13; no released tag means breaking changes are still
possible between commits. This hub pins the toolchain it builds from
(`tooling/fetch-pooria.mjs`) and records the version it ran against.

## Hub API

`/api/v1` is frozen for additive change: new fields and new endpoints may appear,
existing fields keep their meaning until a `/api/v2` exists. Every response carries
`requestId` in error payloads for support.

## Registry documents

`registryVersion: 1`. Documents remain compatible with the client's parser
(unknown fields are tolerated by the client; required fields are never omitted).

## Documentation versions

Documentation pages describe 0.1 only. Statements are separated into what is
verified by the test suite, what is experimental and what is planned — see
[Ecosystem](/ecosystem) for the component directory.
