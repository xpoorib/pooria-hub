---
title: Standard library
slug: standard-library
group: Language
order: 9
summary: The fifteen modules that ship inside the compiler, with real signatures.
---

All modules are embedded in `por` at build time from `lib/*.pooria`.

## Strings

```pooria
use Strings.

print(to_text(Strings.length("pooria"))).          # 6
print(Strings.upper("pooria")).                    # POORIA
print(Strings.capitalize("pooria")).               # Pooria
print(Strings.reverse("pooria")).                   # airoop
print(Strings.join(Strings.split("a,b,c", ","), "-")).   # a-b-c
print(to_text(Strings.count("banana", "an"))).     # 2
```

Also: `slice`, `find`, `contains`, `replace`, `trim`, `starts_with`,
`ends_with`, `repeat`.

## Collections

```pooria
use Collections.

let xs be [3, 1, 2].
print(to_text(Collections.sum(xs))).               # 6
print(to_text(Collections.contains(xs, 2))).       # true
for n in Collections.sort(xs) do print(to_text(n)). end
```

Also: `push`, `pop`, `insert`, `remove_at`, `index_of`, `keys`, `values`, `has`,
`remove`, `reverse`, `concat`, and the higher-order `map_list`, `filter`,
`reduce`, `any`, `all`.

## Math

`sqrt`, `sin`, `cos`, `tan`, `exp`, `log`, `pow`, `atan2`, `abs`, `floor`,
`ceil`, `round`, `trunc`, `min`, `max`, `clamp`, `sign`, plus the constants
`Math.PI` and `Math.E`.

## Conversion

`expect_int`, `expect_num`, `expect_text`, `expect_bool`, `expect_list`,
`expect_map`, `expect_func` — the only supported way to turn an `Any` into a
concrete type. A failed conversion raises.

## JSON

```pooria
use JSON.

let text be JSON.stringify({ "ok": true }).
print(text).
print(to_text(JSON.valid(text))).
```

Also `JSON.parse`, `JSON.stringify_pretty`.

## IO, Files, Time, Encoding, Binary

| module | surface |
|---|---|
| `IO` | `read_line()`, `exit(code)`, `IO.die(msg)` |
| `Files` | read/write text and bytes, directories, env vars, temp files, advisory locks |
| `Time` | `now_ms()`, `clock_s()`, `sleep_ms(ms)`, `date()` |
| `Encoding` | base64 and hex encode/decode over byte lists |
| `Binary` | byte buffers, `str_bytes`, `bytes_str`, `sync` |

## Net, HTTP, Web, API, DB

TCP sockets, an HTTP/1.1 client, an HTTP server framework, a JSON REST layer and a
persistent key-value store. See [Framework](/docs/framework),
[Database](/docs/database) and [API layer](/docs/api).

> The playground disables `Files`, `Net`, `HTTP`, `Web`, `API`, `DB` and `Binary`
> because they reach outside the sandbox.
