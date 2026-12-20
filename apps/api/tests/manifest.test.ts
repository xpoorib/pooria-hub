import { describe, expect, it } from 'vitest';
import { parseManifest } from '../src/lib/manifest.js';
import { isValidPackageName, isSafeRelativePath } from '../src/lib/pkgname.js';

describe('package names', () => {
  it('accepts names the POORIA client accepts', () => {
    for (const name of ['hello', 'a1', 'pooria.db', 'my-pkg', 'my_pkg', 'a'.repeat(64)]) {
      expect(isValidPackageName(name), name).toBe(true);
    }
  });

  it('rejects names the POORIA client rejects', () => {
    for (const name of ['', 'Hello', '-lead', 'trail-', 'a..b', 'a__b', 'a'.repeat(65), 'a/b', 'a b', 'é']) {
      expect(isValidPackageName(name), name).toBe(false);
    }
  });
});

describe('relative paths', () => {
  it('rejects traversal and absolute paths', () => {
    expect(isSafeRelativePath('src/main.pooria')).toBe(true);
    expect(isSafeRelativePath('../evil')).toBe(false);
    expect(isSafeRelativePath('/etc/passwd')).toBe(false);
    expect(isSafeRelativePath('C:/x')).toBe(false);
    expect(isSafeRelativePath('a/../../b')).toBe(false);
    expect(isSafeRelativePath('a\\b')).toBe(true);
  });
});

describe('manifest', () => {
  it('parses a valid manifest with defaults', () => {
    const result = parseManifest({ name: 'hello', version: '1.0.0' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.main).toBe('src/main.pooria');
    expect(result.manifest.pooria).toBe('>=0.1.0');
    expect(result.manifest.dependencies).toEqual({});
  });

  it('rejects a prerelease version like por publish does', () => {
    const result = parseManifest({ name: 'hello', version: '1.0.0-beta' });
    expect(result.ok).toBe(false);
  });

  it('rejects bad dependency ranges and names', () => {
    const result = parseManifest({
      name: 'hello',
      version: '1.0.0',
      dependencies: { '../evil': '^1.0.0', good: 'not-a-range' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join('\n')).toMatch(/invalid dependency name|invalid range/);
  });

  it('rejects unsafe main paths', () => {
    const result = parseManifest({ name: 'hello', version: '1.0.0', main: '../outside.pooria' });
    expect(result.ok).toBe(false);
  });

  it('rejects non-object manifests', () => {
    expect(parseManifest([]).ok).toBe(false);
    expect(parseManifest('x').ok).toBe(false);
    expect(parseManifest(null).ok).toBe(false);
  });
});
