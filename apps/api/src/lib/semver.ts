/**
 * Semantic versions and range matching, compatible with the POORIA package
 * manager (`src/semver.c`): `*`, exact, `=`, `^`, `~`, comparisons, partial
 * versions, space/comma for AND and `||` for OR.
 */
export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseVersion(input: string): SemVer | null {
  const match = VERSION_RE.exec(input.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
  };
}

export function isValidVersion(input: string): boolean {
  return parseVersion(input) !== null;
}

function comparePrerelease(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1; // release > prerelease
  if (!b) return -1;
  const as = a.split('.');
  const bs = b.split('.');
  for (let i = 0; i < Math.max(as.length, bs.length); i++) {
    const x = as[i];
    const y = bs[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) {
      const d = Number(x) - Number(y);
      if (d !== 0) return d < 0 ? -1 : 1;
    } else if (xn !== yn) {
      return xn ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

export function compareVersions(a: string | SemVer, b: string | SemVer): number {
  const av = typeof a === 'string' ? parseVersion(a) : a;
  const bv = typeof b === 'string' ? parseVersion(b) : b;
  if (!av || !bv) throw new Error('invalid version');
  if (av.major !== bv.major) return av.major < bv.major ? -1 : 1;
  if (av.minor !== bv.minor) return av.minor < bv.minor ? -1 : 1;
  if (av.patch !== bv.patch) return av.patch < bv.patch ? -1 : 1;
  return comparePrerelease(av.prerelease, bv.prerelease);
}

interface Comparator {
  op: '=' | '>' | '>=' | '<' | '<=';
  version: SemVer;
}

function parsePartial(raw: string): { parts: number[]; prerelease: string } | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(raw.trim());
  if (!match) return null;
  const parts: number[] = [Number(match[1])];
  if (match[2] !== undefined) parts.push(Number(match[2]));
  if (match[3] !== undefined) parts.push(Number(match[3]));
  return { parts, prerelease: match[4] ?? '' };
}

function toComparator(token: string): Comparator[] | null {
  const match = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(token.trim());
  if (!match) return null;
  type RangeOp = '' | '=' | '>' | '>=' | '<' | '<=' | '^' | '~';
  const op = (match[1] ?? '') as RangeOp;
  const partial = parsePartial(match[2]!);
  if (!partial) return null;
  const [major = 0, minor = 0, patch = 0] = partial.parts;

  if (op === '^') {
    const lower: SemVer = { major, minor, patch, prerelease: partial.prerelease };
    let upper: SemVer;
    if (major > 0) upper = { major: major + 1, minor: 0, patch: 0, prerelease: '' };
    else if (partial.parts.length > 1 && (minor > 0 || partial.parts.length === 3))
      upper = { major: 0, minor: minor + 1, patch: 0, prerelease: '' };
    else if (partial.parts.length === 3) upper = { major: 0, minor: 0, patch: patch + 1, prerelease: '' };
    else upper = { major: 0, minor: minor + 1, patch: 0, prerelease: '' };
    return [
      { op: '>=', version: lower },
      { op: '<', version: upper },
    ];
  }
  if (op === '~') {
    const lower: SemVer = { major, minor, patch, prerelease: partial.prerelease };
    const upper: SemVer =
      partial.parts.length >= 2
        ? { major, minor: minor + 1, patch: 0, prerelease: '' }
        : { major: major + 1, minor: 0, patch: 0, prerelease: '' };
    return [
      { op: '>=', version: lower },
      { op: '<', version: upper },
    ];
  }
  if (op === '=' || op === '') {
    if (partial.parts.length === 3) {
      return [{ op: '=', version: { major, minor, patch, prerelease: partial.prerelease } }];
    }
    if (partial.parts.length === 2) {
      return [
        { op: '>=', version: { major, minor, patch: 0, prerelease: '' } },
        { op: '<', version: { major, minor: minor + 1, patch: 0, prerelease: '' } },
      ];
    }
    return [
      { op: '>=', version: { major, minor: 0, patch: 0, prerelease: '' } },
      { op: '<', version: { major: major + 1, minor: 0, patch: 0, prerelease: '' } },
    ];
  }
  if (partial.parts.length === 3) {
    return [{ op, version: { major, minor, patch, prerelease: partial.prerelease } }];
  }
  const filled: SemVer = { major, minor: partial.parts[1] ?? 0, patch: partial.parts[2] ?? 0, prerelease: '' };
  return [{ op, version: filled }];
}

/** Returns the OR-of-AND comparator shape, or null when the range is invalid. */
export function parseRange(range: string): Comparator[][] | null {
  const trimmed = range.trim();
  if (trimmed === '' || trimmed === '*' || trimmed === 'x') return [[]];
  const clauses = trimmed.split('||');
  const out: Comparator[][] = [];
  for (const clause of clauses) {
    const tokens = clause
      .replace(/,/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const comparators: Comparator[] = [];
    // group operators separated from their version (`>= 1.2.3`)
    for (let i = 0; i < tokens.length; i++) {
      let token = tokens[i]!;
      if (/^(\^|~|>=|<=|>|<|=)$/.test(token)) {
        const next = tokens[i + 1];
        if (next === undefined) return null;
        token += next;
        i++;
      }
      const parsed = toComparator(token);
      if (!parsed) return null;
      comparators.push(...parsed);
    }
    out.push(comparators);
  }
  return out;
}

export function isValidRange(range: string): boolean {
  return parseRange(range) !== null;
}

function satisfiesComparators(comparators: Comparator[], version: SemVer): boolean {
  for (const c of comparators) {
    const cmp = compareVersions(version, c.version);
    switch (c.op) {
      case '=':
        if (cmp !== 0) return false;
        break;
      case '>':
        if (cmp <= 0) return false;
        break;
      case '>=':
        if (cmp < 0) return false;
        break;
      case '<':
        if (cmp >= 0) return false;
        break;
      case '<=':
        if (cmp > 0) return false;
        break;
    }
  }
  return true;
}

export function satisfies(range: string, version: string): boolean {
  const parsedRange = parseRange(range);
  const parsedVersion = parseVersion(version);
  if (!parsedRange || !parsedVersion) return false;
  // A prerelease only matches a clause that itself names a prerelease with the
  // same X.Y.Z base (POORIA semantics).
  if (parsedVersion.prerelease) {
    return parsedRange.some(
      (comparators) =>
        comparators.some(
          (c) =>
            c.version.prerelease &&
            c.version.major === parsedVersion.major &&
            c.version.minor === parsedVersion.minor &&
            c.version.patch === parsedVersion.patch,
        ) && satisfiesComparators(comparators, parsedVersion),
    );
  }
  return parsedRange.some((comparators) => satisfiesComparators(comparators, parsedVersion));
}

/** Highest non-prerelease version, falling back to prereleases. */
export function latestVersion(versions: string[]): string | null {
  const valid = versions.filter((v) => isValidVersion(v));
  if (valid.length === 0) return null;
  const releases = valid.filter((v) => !parseVersion(v)!.prerelease);
  const pool = releases.length ? releases : valid;
  return pool.sort(compareVersions).at(-1) ?? null;
}
