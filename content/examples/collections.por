use Collections.
use Conversion.

let xs be [1, 2, 3, 4, 5, 6].

let doubled be Collections.map_list(xs, function(n as Any) as Any
  return Conversion.expect_int(n) * 2.
end).
for n in doubled do
  print(to_text(n)).
end

let evens be Collections.filter(xs, function(n as Any) as Bool
  return Conversion.expect_int(n) % 2 == 0.
end).
print("evens: " + to_text(len(evens))).

let total be Collections.reduce(xs, 0, function(acc as Any, n as Any) as Any
  return Conversion.expect_int(acc) + Conversion.expect_int(n).
end).
print("total: " + to_text(total)).
