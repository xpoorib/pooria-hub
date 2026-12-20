/**
 * Package name and manifest rules, mirrored from the POORIA package manager
 * (`src/manifest.c`, `pkg_name_valid`). Keeping the rules identical means the
 * registry can never hand `por` metadata it would reject.
 */
export const MAX_PACKAGE_NAME = 64;

export function isValidPackageName(name: string): boolean {
  if (typeof name !== 'string') return false;
  const n = name.length;
  if (n === 0 || n > MAX_PACKAGE_NAME) return false;
  if (!/^[a-z0-9]/.test(name) || !/[a-z0-9]$/.test(name)) return false;
  if (!/^[a-z0-9._-]+$/.test(name)) return false;
  if (name.includes('..') || name.includes('__')) return false;
  return true;
}

export function isSafeRelativePath(p: string): boolean {
  if (!p) return false;
  if (p.startsWith('/') || p.startsWith('\\')) return false;
  if (p[1] === ':') return false;
  if (/[\u0000-\u001f]/.test(p)) return false;
  const parts = p.split(/[\\/]/);
  if (parts.some((part) => part === '..')) return false;
  return true;
}
