---
title: Troubleshooting
slug: troubleshooting
group: Reference
order: 18
summary: The failures people actually hit, and what they mean.
---

## `undefined name 'x'`

The checker runs before execution; a name must be declared before it is used in
the same scope. Function *signatures* are hoisted, but closures are created when
their declaration line runs, so calling a function before its line executes is a
runtime error even when it type-checks.

## `operator requires two Int or two Num operands`

Mixing `Int` and `Text` (or `Int` and `Num`) in arithmetic is a compile error.
Convert explicitly: `to_text(n)`, `to_int(s)`, `to_num(n)`. The single implicit
conversion is `Int → Num` where a `Num` is required.

## A statement is not terminating

Missing full stop. `print("hi")` without the `.` produces a parse error at the next
token; `end` never needs a full stop by itself, but `end.` closes an anonymous
function expression.

## Assignment fails

Either you used `=` (there is none) or you are assigning to a `fix` binding. Use
`set x to value.` for mutable `let` bindings.

## `index 10 out of bounds (length 3)`

List indexing is checked at runtime. Either guard the index or catch it with
`attempt ... rescue e as Error`.

## Playground says a module is blocked

`Files`, `Net`, `HTTP`, `Web`, `API`, `DB` and `Binary` are disabled in the
sandbox. Run those programs locally with `por run` or in the framework examples
instead.

## Playground returns 503

Execution is disabled on this instance (`PLAYGROUND_ISOLATION=disabled`) or the
`por` binary is missing. Check `/api/v1/health` — it reports the runtime and the
isolation mode.

## `por install` cannot reach the registry

Pass the registry explicitly: `por install <pkg> --registry <url>`; set
`POORIA_REGISTRY`, or add `"registry"` to `pooria.json`. Offline mode
(`POORIA_OFFLINE=1`) requires a warm cache.

## The hub API returns `origin_not_allowed`

Set `PUBLIC_ORIGIN` (and optionally `ALLOWED_ORIGINS`) to the exact browser origin
serving the UI. The check is part of CSRF defence.
