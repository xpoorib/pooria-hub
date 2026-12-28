---
title: Getting started
slug: getting-started
group: Start
order: 1
summary: Build POORIA, run your first program, and find your way around the hub.
---

## What POORIA is

POORIA is a statically typed, general-purpose language with its own compiler and
virtual machine, implemented from scratch in C11. Every statement is a sentence
that ends with a full stop:

```pooria
print("Hello, POORIA!").
```

There is no `=` operator: names are introduced with `let x be 1.` (mutable) or
`fix PI be 3.14.` (immutable), and changed with `set x to 2.`.

## Build the language

```sh
git clone https://github.com/xpoorib/pooria-language
cd pooria-language
make                 # builds ./por with a C11 compiler
make test            # unit + integration + package + examples + spec suites
```

`./por` is the whole toolchain: compiler, bytecode verifier, VM, REPL and package
manager. There is no second runtime.

```sh
por run   hello.pooria     # compile and execute
por check hello.pooria     # parse, analyse and verify without running
por build hello.pooria     # emit a verified .pbc bytecode image
por repl                # interactive REPL
por version             # pooria 0.1.0
```

## Build POORIA Hub (this site)

```sh
git clone https://github.com/xpoorib/pooria-hub
cd pooria-hub
npm install
npm run bootstrap:por    # clones + builds the POORIA toolchain into vendor/
npm run seed             # seeds lessons, docs data and the official registry
npm run dev              # API on :8787 and the web app on :5173
```

See [Installation](/docs/installation) for the container path and
[Package management](/docs/package-management) for publishing.

## Next steps

- [Language syntax](/docs/syntax) — the grammar you actually write.
- [Playground](/playground) — every example and lesson runs on the real VM.
- [Learn](/learn) — nine exercises graded by executing your code.
