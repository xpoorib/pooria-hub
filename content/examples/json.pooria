use JSON.
use Conversion.

let payload be { "name": "pooria", "version": "0.1.0", "stable": false }.
let text be JSON.stringify(payload).
print(text).
print(to_text(JSON.valid(text))).

let back be JSON.parse("{\"ok\": true, \"n\": 42}").
let m be Conversion.expect_map(back).
print(to_text(Conversion.expect_bool(m["ok"]))).
print(to_text(Conversion.expect_int(m["n"]))).
