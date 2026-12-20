---
title: Playground
slug: playground
group: Platform
order: 15
summary: Monaco editor, real VM execution, and the limits that keep it safe.
---

## What runs

The playground compiles and executes your program with the real `por` toolchain —
the same binary the language repository builds. There is no interpreter written in
JavaScript and no simulated output: stdout, stderr, exit code and duration all come
from an actual run.

## How a run is isolated

1. Source is limited to 64 KiB and scanned for blocked modules.
2. A private directory is created under `DATA_DIR/playground/<uuid>` (mode 0700).
3. The program is executed with a scrubbed environment, `stdin` closed and the
   directory as its working directory.
4. Limits: wall-clock (default 5 s), CPU seconds, address space, file size, process
   count, open files, and 64 KiB of captured output.
5. On timeout or output overflow the whole process group is killed.
6. The directory is deleted in a `finally` block.

Docker mode adds a network-less, read-only container with a non-root user and a
`tmpfs` workdir.

## Blocked modules

`Files`, `Net`, `HTTP`, `Web`, `API`, `DB` and `Binary` are rejected at admission,
because they can reach the filesystem, the network or native storage. Everything
else — `Strings`, `Collections`, `Conversion`, `Math`, `Time`, `JSON`, `Encoding`,
`IO` — is available.

## Sharing

**Share** creates an immutable snippet with a slug and a 90-day expiry. Snippets
store only a title and the source; no account data is attached, and snippets can
be retrieved without authentication — never paste secrets into one.
