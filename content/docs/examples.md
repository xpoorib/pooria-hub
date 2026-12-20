---
title: Examples
slug: examples
group: Reference
order: 17
summary: Working programs, each executed by the test suite on the real runtime.
---

Every example below lives in `content/examples/`, is loaded by the playground and is
executed by `npm test` (or `tests/integration/examples.sh`) against the real `por`
binary. The expected output stored next to it is captured from that run.

## Hello

```pooria
print("Hello, POORIA!").
```

## FizzBuzz

```pooria
for i from 1 to 20 do
  if i % 15 == 0 then
    print("FizzBuzz").
  else if i % 3 == 0 then
    print("Fizz").
  else if i % 5 == 0 then
    print("Buzz").
  else
    print(to_text(i)).
  end
end
```

## Records

```pooria
type Point { x as Int, y as Int }

let p be Point { x: 1, y: 2 }.
set p.y to p.y + 40.
print(to_text(p.x) + "," + to_text(p.y)).
```

## Errors

```pooria
attempt
  raise "boom".
rescue e as Error
  print(e.message).
end
```

Open [Playground](/playground) to run the full set, including word counts,
statistics, JSON round-trips and higher-order Collections helpers.
