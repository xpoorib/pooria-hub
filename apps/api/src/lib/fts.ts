/**
 * Builds a safe FTS5 MATCH expression from untrusted user input.
 *
 * Search boxes receive things like `audit-pkg`, `C++`, `foo:bar` or stray
 * quotes. Passing those straight to FTS5 either raises a syntax error or
 * silently changes the query (a bare `-` is a NOT operator). Instead every
 * run of letters/digits becomes its own quoted prefix term, AND-ed together,
 * so kebab-case package names still match both of their halves.
 */
export function ftsMatchExpression(input: string, maxTerms = 8): string | null {
  const terms = input
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, maxTerms)
    .map((term) => `"${term}"*`);
  return terms.length ? terms.join(' AND ') : null;
}

/** Escapes `%`, `_` and `\` so a LIKE pattern matches the text literally. */
export function likeContains(input: string): string {
  return `%${input.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
