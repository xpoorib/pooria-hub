/**
 * Validation of `pooria.json` manifests, mirrored from POORIA's
 * `src/manifest.c`. Field names, defaults and error conditions are identical so
 * a manifest accepted here is accepted by `por install` / `por validate`.
 */
import { isValidPackageName, isSafeRelativePath } from './pkgname.js';
import { isValidRange } from './semver.js';

export const DEFAULT_MAIN = 'src/main.pooria';
export const DEFAULT_POORIA_RANGE = '>=0.1.0';

export interface PooriaManifest {
  name: string;
  version: string;
  description: string;
  license: string;
  repository: string;
  main: string;
  pooria: string;
  authors: string[];
  keywords: string[];
  dependencies: Record<string, string>;
  raw: Record<string, unknown>;
}

const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const STRING_FIELDS = ['description', 'license', 'repository', 'main', 'pooria', 'registry'] as const;

export type ManifestResult =
  | { ok: true; manifest: PooriaManifest }
  | { ok: false; errors: string[] };

export function parseManifest(json: unknown): ManifestResult {
  const errors: string[] = [];
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { ok: false, errors: ['manifest must be a JSON object'] };
  }
  const obj = json as Record<string, unknown>;

  const name = obj.name;
  if (typeof name !== 'string' || !name) {
    return { ok: false, errors: ["missing required field 'name'"] };
  }
  if (!isValidPackageName(name)) {
    errors.push(
      `invalid package name '${name}' (lowercase letters, digits, '.', '_', '-'; must start and end with a letter or digit; max 64; no '..' or '__')`,
    );
  }

  const version = obj.version;
  if (typeof version !== 'string' || !version) {
    return { ok: false, errors: ["missing required field 'version'"] };
  }
  if (!VERSION_RE.test(version)) {
    errors.push(`invalid 'version' '${version}' (expected MAJOR.MINOR.PATCH)`);
  }

  for (const field of STRING_FIELDS) {
    if (obj[field] !== undefined && typeof obj[field] !== 'string') {
      errors.push(`field '${field}' must be a string`);
    }
  }

  const main = typeof obj.main === 'string' ? obj.main : DEFAULT_MAIN;
  if (!isSafeRelativePath(main)) errors.push("field 'main' must be a relative path inside the package");

  const pooria = typeof obj.pooria === 'string' ? obj.pooria : DEFAULT_POORIA_RANGE;
  if (!isValidRange(pooria)) errors.push(`invalid 'pooria' range: ${pooria}`);

  const authors = stringArray(obj.authors, 'authors', errors);
  const keywords = stringArray(obj.keywords, 'keywords', errors);

  const dependencies: Record<string, string> = {};
  if (obj.dependencies !== undefined) {
    if (typeof obj.dependencies !== 'object' || obj.dependencies === null || Array.isArray(obj.dependencies)) {
      errors.push("'dependencies' must be an object of {name: range}");
    } else {
      for (const [depName, depRange] of Object.entries(obj.dependencies as Record<string, unknown>)) {
        if (!isValidPackageName(depName)) {
          errors.push(`invalid dependency name '${depName}'`);
          continue;
        }
        if (typeof depRange !== 'string') {
          errors.push(`dependency '${depName}' must be a version range string`);
          continue;
        }
        if (!isValidRange(depRange)) {
          errors.push(`dependency '${depName}': invalid range '${depRange}'`);
          continue;
        }
        dependencies[depName] = depRange;
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    manifest: {
      name,
      version,
      description: typeof obj.description === 'string' ? obj.description : '',
      license: typeof obj.license === 'string' ? obj.license : '',
      repository: typeof obj.repository === 'string' ? obj.repository : '',
      main,
      pooria,
      authors,
      keywords,
      dependencies,
      raw: obj,
    },
  };
}

function stringArray(value: unknown, field: string, errors: string[]): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    errors.push(`'${field}' must be an array of strings`);
    return [];
  }
  return value as string[];
}
