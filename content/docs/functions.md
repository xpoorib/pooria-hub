---
title: Functions
slug: functions
group: Language
order: 7
summary: Typed parameters, return types, closures, recursion and the Void rule.
---

## Declarations

```pooria
function add(a as Int, b as Int) as Int
  return a + b.
end

function greet(name as Text) as Void
  print("hello, " + name).
end
```

- Every parameter is typed.
- Without `as T` the function returns `Void`; `return.` returns nothing.
- Falling off the end of a non-`Void` function is a compile error.
- Named function signatures are hoisted, so mutual recursion type-checks.

## Closures

```pooria
function make_counter() as Func
  let n be 0.
  return function() as Int
    set n to n + 1.
    return n.
  end.
end

let next be make_counter().
print(to_text(next())).
print(to_text(next())).
```

Anonymous functions use `function(...) as T ... end.` — the trailing full stop
belongs to the enclosing statement.

## Higher-order helpers

```pooria
use Collections.
use Conversion.

let xs be [1, 2, 3, 4].
let evens be Collections.filter(xs, function(n as Any) as Bool
  return Conversion.expect_int(n) % 2 == 0.
end).
print(to_text(len(evens))).
```

## Recursion

```pooria
function fact(n as Int) as Int
  if n <= 1 then
    return 1.
  end
  return n * fact(n - 1).
end

print(to_text(fact(5))).
```

POORIA raises a runtime error rather than crashing when recursion exceeds the
documented stack guard.
