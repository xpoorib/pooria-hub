# Errors are values: raise a message, rescue it with an Error binding.
function divide(a as Int, b as Int) as Int
  if b == 0 then
    raise "division by zero".
  end
  return a / b.
end

attempt
  print(divide(10, 2)).
  print(divide(7, 0)).
rescue e as Error
  print("caught: " + e.message).
end

print("still running").
