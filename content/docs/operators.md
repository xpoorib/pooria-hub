---
title: Operators
slug: operators
group: Language
order: 5
summary: Arithmetic, comparison, logic, indexing — and the operators that do not exist.
---

| group | operators | notes |
|---|---|---|
| arithmetic | `+ - * / %` | both operands `Int` or both `Num`; `+` also concatenates `Text` |
| unary | `-` | `Int` or `Num` |
| comparison | `< <= > >=` | both `Int`, both `Num` or both `Text` → `Bool` |
| equality | `== !=` | structurally comparable operands → `Bool` |
| logic | `and`, `or`, `not` | `Bool` only, and they are words |
| index | `e[i]` | list, map, text (code points) or dynamic `Any` |
| member | `e.f` | record field, module member, `Error.message`/`Error.kind` |

## What does not exist

- **No `=` operator.** Use `be` to introduce, `set ... to ...` to change.
- **No truthiness.** `if` and `while` require exactly `Bool`.
- **No implicit conversions** other than `Int → Num`.
- **No bitwise operators** in 0.1.

```pooria
let a be 7.
let b be 2.
print(to_text(a % b)).
print(to_text(a > b and not false)).
print("total: " + to_text(a + b)).
```

Indexing a list out of range raises a `fault` at runtime:

```pooria
attempt
  print([1, 2, 3][10]).
rescue e as Error
  print(e.kind).
  print(e.message).
end
```

`Map[K, V]` keys are hashed, so numeric keys are `Int` (a `Num` key is a compile
error). Missing map keys raise `fault` rather than returning `nil`.
