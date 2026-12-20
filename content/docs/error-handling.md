---
title: Error handling
slug: error-handling
group: Language
order: 10
summary: Errors are values. raise, attempt, rescue — with Error.message and Error.kind.
---

## Raising

```pooria
function checked_age(n as Int) as Int
  if n < 0 then
    raise "age cannot be negative".
  end
  return n.
end
```

`raise "message".` creates an `Error` and unwinds the stack.

## Rescuing

```pooria
attempt
  print(to_text(checked_age(-1))).
rescue e as Error
  print("error: " + e.message).
end
```

- `attempt ... rescue e as Error ... end` — one `end` closes the block.
- `e.message` is the text; `e.kind` is the category (`runtime`, `fault`, …).
- An `attempt` block catches runtime faults too: bad indexing, failed conversions,
  overflow guards and `raise`.

## Where errors propagate

An uncaught error terminates the program with a trace and a non-zero exit code,
which is what the playground shows as *stderr* plus a non-zero exit status.

## Exit codes

`IO.exit(code)` ends the program deliberately. In the playground that surfaces as
the exit code of the run.
