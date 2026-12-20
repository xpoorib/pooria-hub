---
title: Variables and data types
slug: data-types
group: Language
order: 4
summary: let, fix, set, and the twelve types the checker knows.
---

## Bindings

| form | meaning |
|---|---|
| `let x be 1.` | mutable binding, inferred type |
| `let x as Int be 1.` | mutable binding with an explicit type |
| `fix NAME be "Pooria".` | immutable binding (assignment is a compile error) |
| `set x to 2.` | assign to a mutable binding |
| `set xs[0] to 9.` | assign to a list element |
| `set p.x to 9.` | assign to a record field |

Re-running a `let` creates a fresh binding, so loops can declare inside the body.

## Types

| type | values |
|---|---|
| `Int` | 64-bit signed integers: `42`, `1_000`, `0xFF` |
| `Num` | IEEE-754 binary64: `3.14`, `2e10` |
| `Bool` | `true`, `false` |
| `Text` | immutable UTF-8: `"hello"`, `"line\n"` |
| `Nil` | `nil` — flows only into `Any` |
| `Void` | the result of a function that returns nothing |
| `Any` | top type; use `Conversion` to get a concrete value back |
| `Func` | any function value |
| `Error` | runtime error with `.message` and `.kind` |
| `List[T]` | dynamic array |
| `Map[K, V]` | map; keys must be `Text`, `Int`, `Bool`, `Nil` or `Any` |
| record | a `type Name { field as T }` declaration |

## Literals and joining

`42` is `Int`, `3.14` is `Num`, `"x"` is `Text`, `[1, 2]` is `List[Int]`, `[]` is
`List[Any]`, `{"a": 1}` is `Map[Text, Int]`. Element types join: `[1, 2.5]` is
`List[Num]`; `[1, "s"]` is `List[Any]`.

## The one implicit conversion

Exactly one implicit conversion exists: `Int` widens to `Num`. Everything else is
a compile error, including a value of type `Any` flowing into a concrete type —
that is what the `Conversion` module is for:

```pooria
use Conversion.
use JSON.

let raw be JSON.parse("[1, 2, 3]").
let xs be Conversion.expect_list(raw).
print(to_text(len(xs))).
```

## Records

```pooria
type Point { x as Int, y as Int }

let p be Point { x: 1, y: 2 }.
set p.y to 42.
print(to_text(p.x) + "," + to_text(p.y)).
```

Records are mutable reference values; `==` compares identity, not fields.
Generics work too: `type Box[T] { value as T }`.
