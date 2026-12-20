---
title: Syntax
slug: syntax
group: Language
order: 3
summary: Statements, blocks, comments and the dual role of the full stop.
---

## Statements end with a full stop

```pooria
print("one").
print("two").
```

`. ` immediately followed by a letter is *member access* (`p.x`, `Math.sqrt`), so
`a.b` is a field read while `a. b` ends a statement. `5.5` is a float; `5.` is the
integer five followed by a terminator.

## Blocks open with a word and close with `end`

```pooria
let score be 95.
if score > 90 then
  print("excellent").
end
```

Intro words: `then` for `if`, `do` for `while`/`for`. Functions and `attempt`
blocks need no intro word — their bodies simply follow.

## Comments

```pooria
# a comment runs to the end of the line
print("done").   # trailing comments are fine
```

## Identifiers and keywords

Identifiers are `[A-Za-z_][A-Za-z0-9_]*` and case-sensitive. Reserved words:

```
use type function native as let fix be set to if then else while do for in from by
return break continue raise attempt rescue end and or not true false nil
```

## Comments in the grammar

A program is a list of items: `use` declarations, `type` declarations, `function`
declarations and statements, executed top to bottom. A module's items execute
exactly once at program start, in dependency order.
