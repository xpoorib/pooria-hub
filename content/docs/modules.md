---
title: Modules
slug: modules
group: Language
order: 8
summary: use Module. for the standard library and use "path". for your own files.
---

## Importing

```pooria
use Strings.
use Math.

print(Strings.upper("pooria")).
print(to_text(Math.floor(3.7))).
```

`use` may appear anywhere at top level; a module's items execute exactly once, in
dependency order, the first time it is imported. Module members are reached with
`Module.member`. Calling an undefined member is a compile error.

## Local file modules

```pooria no-check
# helpers.pooria sits next to main.pooria:
#   function greeting() as Text
#     return "hello from a local module".
#   end.

use "helpers".
print(helpers.greeting()).
```

The compiler resolves a quoted module name relative to the importing file. Import
cycles are detected and rejected with a diagnostic rather than looping (both
behaviours are covered by the API test suite's runtime contract tests).

## Visibility

Everything declared at a module's top level is exported. There is no `private`
keyword in 0.1 — keep internals in files that nothing else imports.

## Standard library

Fifteen modules ship embedded in the compiler binary, so there is nothing to
install: `IO`, `Files`, `Strings`, `Collections`, `Conversion`, `Math`, `Time`,
`JSON`, `Binary`, `Encoding`, `Net`, `HTTP`, `Web`, `API`, `DB`.

See [Standard library](/docs/standard-library) for the surface of each, and note
that the playground blocks the seven that touch the filesystem, network or native
storage.
