---
title: Control flow
slug: control-flow
group: Language
order: 6
summary: if / else if / else, while, for ranges, for-in, break and continue.
---

## Conditions

```pooria
let n be 15.
if n % 15 == 0 then
  print("FizzBuzz").
else if n % 3 == 0 then
  print("Fizz").
else if n % 5 == 0 then
  print("Buzz").
else
  print(to_text(n)).
end
```

One `end` closes the whole chain. Conditions must be `Bool`.

## Loops

```pooria
for i from 1 to 10 do          # inclusive on both ends
  print(to_text(i)).
end

let xs be ["a", "b"].
for item in xs do              # iterate a list (maps iterate keys)
  print(item).
end

let n be 3.
while n > 0 do
  print(to_text(n)).
  set n to n - 1.
end
```

`break` leaves the innermost loop; `continue` jumps to the next iteration.
`from a to b by step` is not part of 0.1 — build the stride yourself:

```pooria
for i from 0 to 5 do
  if i % 2 == 0 then
    print(to_text(i)).
  end
end
```

## Scope

Blocks create scopes. A binding declared inside a loop body is recreated each
iteration. Function signatures are hoisted per module, but a closure only exists
once its declaration line has executed.
