import { describe, expect, it } from 'vitest';
import { ftsMatchExpression, likeContains } from '../src/lib/fts.js';

describe('ftsMatchExpression', () => {
  it('splits kebab-case and multi-word input into AND-ed prefix terms', () => {
    expect(ftsMatchExpression('audit-pkg')).toBe('"audit"* AND "pkg"*');
    expect(ftsMatchExpression('hello   world')).toBe('"hello"* AND "world"*');
    expect(ftsMatchExpression('POORIA-Hub')).toBe('"pooria"* AND "hub"*');
  });

  it('quotes every term so FTS operators and quotes are inert', () => {
    expect(ftsMatchExpression('foo:bar')).toBe('"foo"* AND "bar"*');
    expect(ftsMatchExpression('" OR *')).toBe('"or"*');
    expect(ftsMatchExpression('a*b')).toBe('"a"* AND "b"*');
  });

  it('returns null when nothing searchable remains', () => {
    expect(ftsMatchExpression('   ')).toBeNull();
    expect(ftsMatchExpression('-')).toBeNull();
    expect(ftsMatchExpression('%%__')).toBeNull();
  });

  it('caps the number of terms', () => {
    const match = ftsMatchExpression(Array.from({ length: 12 }, (_, i) => `t${i}`).join(' '));
    expect(match?.split(' AND ')).toHaveLength(8);
  });

  it('keeps non-Latin words as single terms', () => {
    expect(ftsMatchExpression('کتابخانه')).toBe('"کتابخانه"*');
  });
});

describe('likeContains', () => {
  it('wraps plain text in wildcards', () => {
    expect(likeContains('kebab')).toBe('%kebab%');
  });

  it('escapes the LIKE metacharacters', () => {
    expect(likeContains('100%')).toBe('%100\\%%');
    expect(likeContains('a_b')).toBe('%a\\_b%');
    expect(likeContains('c:\\tmp')).toBe('%c:\\\\tmp%');
  });
});
