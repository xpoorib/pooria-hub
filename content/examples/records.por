# Records are mutable reference values with statically checked fields.
type Point { x as Int, y as Int }

function show(p as Point) as Text
  return "(" + to_text(p.x) + ", " + to_text(p.y) + ")".
end

let origin be Point { x: 0, y: 0 }.
let moved be Point { x: 3, y: 4 }.
set moved.x to moved.x + 1.

print("origin = " + show(origin)).
print("moved  = " + show(moved)).
