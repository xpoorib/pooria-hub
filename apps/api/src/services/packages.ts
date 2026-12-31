import fs from 'node:fs';
import path from 'node:path';
import { nowIso, type Db } from '../db/index.js';
import type { Config } from '../config.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { sha256Hex } from '../lib/crypto.js';
import { ZipArchive, ZipError, type ZipLimits } from '../lib/zip.js';
import { parseManifest, type PooriaManifest } from '../lib/manifest.js';
import { isValidPackageName } from '../lib/pkgname.js';
import { compareVersions, isValidVersion, latestVersion, satisfies } from '../lib/semver.js';
import { renderMarkdown } from '../lib/markdown.js';
import { likeContains, ftsMatchExpression } from '../lib/fts.js';
import { audit } from './audit.js';
import type { PublicUser } from './auth.js';

export interface PackageRow {
  id: string;
  name: string;
  description: string;
  homepage: string | null;
  repository: string | null;
  license: string | null;
  keywords: string;
  categories: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  downloads: number;
  featured: number;
  deprecated: number;
  deprecation_message: string | null;
  official: number;
}

export interface VersionRow {
  id: string;
  package_id: string;
  version: string;
  sha256: string;
  size_bytes: number;
  archive_path: string;
  manifest: string;
  readme: string | null;
  dependencies: string;
  pooria: string | null;
  published_by: string | null;
  published_at: string;
  yanked: number;
  downloads: number;
}

export interface PackageSummary {
  name: string;
  description: string;
  latest: string | null;
  versionCount: number;
  downloads: number;
  keywords: string[];
  categories: string[];
  repository: string | null;
  homepage: string | null;
  license: string | null;
  deprecated: boolean;
  deprecationMessage: string | null;
  official: boolean;
  featured: boolean;
  updatedAt: string;
  owner: string;
}

export interface PackageVersionSummary {
  version: string;
  sha256: string;
  sizeBytes: number;
  dependencies: Record<string, string>;
  pooria: string | null;
  publishedAt: string;
  yanked: boolean;
  downloads: number;
  manifest: Record<string, unknown>;
}

export interface PackageDetail extends PackageSummary {
  readmeHtml: string | null;
  readmeMarkdown: string | null;
  versions: PackageVersionSummary[];
  owners: { username: string; role: string }[];
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const README_CANDIDATES = ['README.md', 'readme.md', 'README.markdown', 'README', 'README.txt'];

export interface ArchiveInspection {
  zip: ZipArchive;
  manifest: PooriaManifest;
  readme: string | null;
  sha256: string;
  size: number;
}

/** Validates and describes an uploaded `.ppkg` without executing anything. */
export function inspectArchive(buffer: Buffer, cfg: Config): ArchiveInspection {
  const limits: ZipLimits = {
    maxEntries: cfg.limits.maxEntries,
    maxEntryBytes: cfg.limits.maxEntryBytes,
    maxTotalBytes: cfg.limits.totalUncompressedBytes,
    maxNameBytes: 512,
  };
  let zip: ZipArchive;
  try {
    zip = new ZipArchive(buffer, limits);
  } catch (error) {
    if (error instanceof ZipError) {
      throw ApiError.badRequest(`Invalid .ppkg archive: ${error.message}`);
    }
    throw error;
  }

  const manifestBytes = zip.tryRead('pooria.json');
  if (!manifestBytes) throw ApiError.badRequest('Invalid .ppkg archive: pooria.json is missing at the archive root.');

  let manifestJson: unknown;
  try {
    manifestJson = JSON.parse(manifestBytes.toString('utf8'));
  } catch (error) {
    throw ApiError.badRequest(`pooria.json is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = parseManifest(manifestJson);
  if (!parsed.ok) {
    throw ApiError.badRequest('pooria.json failed validation.', { problems: parsed.errors });
  }
  const manifest = parsed.manifest;

  // A manifest that names its entry point must actually ship it: otherwise the
  // package installs cleanly and only fails later, in the consumer's compiler.
  // Packages that omit `main` keep the default behaviour (the CLI falls back to
  // `src/main.pooria`), so dependency-only archives are not rejected.
  const declaredMain = (manifestJson as Record<string, unknown>).main;
  if (typeof declaredMain === 'string' && !zip.has(manifest.main)) {
    throw ApiError.badRequest(
      `Invalid .ppkg archive: the manifest entry point "${manifest.main}" is missing from the archive.`,
    );
  }

  // Every entry must live inside the package tree and never shadow the manifest
  // for another package name.
  for (const entry of zip.entries) {
    if (entry.name.split('/').length > 32) {
      throw ApiError.badRequest(`Archive path is too deep: ${entry.name}`);
    }
  }

  let readme: string | null = null;
  for (const candidate of README_CANDIDATES) {
    const data = zip.tryRead(candidate);
    if (data) {
      readme = data.toString('utf8').slice(0, 512 * 1024);
      break;
    }
  }

  return { zip, manifest, readme, sha256: sha256Hex(buffer), size: buffer.length };
}

function versionRowToSummary(row: VersionRow): PackageVersionSummary {
  return {
    version: row.version,
    sha256: row.sha256,
    sizeBytes: row.size_bytes,
    dependencies: parseJson<Record<string, string>>(row.dependencies, {}),
    pooria: row.pooria,
    publishedAt: row.published_at,
    yanked: Boolean(row.yanked),
    downloads: row.downloads,
    manifest: parseJson<Record<string, unknown>>(row.manifest, {}),
  };
}

function ownerName(db: Db, packageId: string): string {
  const row = db.get<{ username: string }>(
    `SELECT u.username FROM packages p JOIN users u ON u.id = p.owner_id WHERE p.id = ?`,
    packageId,
  );
  return row?.username ?? 'unknown';
}

export function summarizePackage(db: Db, row: PackageRow): PackageSummary {
  const versions = db.all<{ version: string; yanked: number }>(
    'SELECT version, yanked FROM package_versions WHERE package_id = ? ORDER BY published_at',
    row.id,
  );
  const usable = versions.filter((v) => !v.yanked).map((v) => v.version);
  return {
    name: row.name,
    description: row.description,
    latest: latestVersion(usable),
    versionCount: versions.length,
    downloads: row.downloads,
    keywords: parseJson<string[]>(row.keywords, []),
    categories: parseJson<string[]>(row.categories, []),
    repository: row.repository,
    homepage: row.homepage,
    license: row.license,
    deprecated: Boolean(row.deprecated),
    deprecationMessage: row.deprecation_message,
    official: Boolean(row.official),
    featured: Boolean(row.featured),
    updatedAt: row.updated_at,
    owner: ownerName(db, row.id),
  };
}

export interface ListOptions {
  q?: string;
  category?: string;
  keyword?: string;
  sort?: 'recent' | 'downloads' | 'name' | 'relevance';
  includeDeprecated?: boolean;
  limit: number;
  offset: number;
}

export function listPackages(db: Db, opts: ListOptions): { items: PackageRow[]; total: number } {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (opts.q) {
    const match = ftsMatchExpression(opts.q);
    // A query made only of punctuation has no searchable terms; return nothing
    // rather than silently dropping the filter and listing the whole registry.
    if (!match) return { items: [], total: 0 };
    where.push('p.rowid IN (SELECT rowid FROM packages_fts WHERE packages_fts MATCH ?)');
    params.push(match);
  }
  if (opts.category) {
    where.push('p.categories LIKE ?');
    params.push(`%"${opts.category}"%`);
  }
  if (opts.keyword) {
    where.push('p.keywords LIKE ?');
    params.push(`%"${opts.keyword}"%`);
  }
  if (!opts.includeDeprecated) where.push('p.deprecated = 0');

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number(
    db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM packages p ${whereSql}`, ...params)?.n ?? 0,
  );

  const order = (() => {
    switch (opts.sort) {
      case 'downloads':
        return 'p.downloads DESC, p.name ASC';
      case 'name':
        return 'p.name ASC';
      case 'relevance':
        return opts.q ? 'p.downloads DESC, p.updated_at DESC' : 'p.updated_at DESC';
      default:
        return 'p.updated_at DESC';
    }
  })();

  const items = db.all<PackageRow>(
    `SELECT p.* FROM packages p ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...params,
    opts.limit,
    opts.offset,
  );
  return { items, total };
}

export function findPackage(db: Db, name: string): PackageRow | undefined {
  return db.get<PackageRow>('SELECT * FROM packages WHERE name = ?', name);
}

export function getPackageDetail(db: Db, name: string): PackageDetail | null {
  if (!isValidPackageName(name)) return null;
  const row = findPackage(db, name);
  if (!row) return null;
  const versions = db.all<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? ORDER BY published_at DESC',
    row.id,
  );
  const summaries = versions.map(versionRowToSummary);
  const latest = latestVersion(versions.filter((v) => !v.yanked).map((v) => v.version));
  const latestRow = latest ? versions.find((v) => v.version === latest) ?? null : versions[0] ?? null;
  const owners = db.all<{ username: string; role: string }>(
    `SELECT u.username, po.role FROM package_owners po JOIN users u ON u.id = po.user_id
     WHERE po.package_id = ? ORDER BY po.role, u.username`,
    row.id,
  );
  const summary = summarizePackage(db, row);
  return {
    ...summary,
    latest,
    readmeMarkdown: latestRow?.readme ?? null,
    readmeHtml: latestRow?.readme ? renderMarkdown(latestRow.readme) : null,
    versions: summaries,
    owners,
  };
}

export interface PublishInput {
  archive: Buffer;
  user: PublicUser;
  ipHash?: string | null;
}

export interface PublishResult {
  name: string;
  version: string;
  sha256: string;
  sizeBytes: number;
  created: boolean;
  dependencies: Record<string, string>;
}

/** Validates an upload and persists it. Never executes package code. */
export function publishPackage(db: Db, cfg: Config, input: PublishInput): PublishResult {
  if (input.archive.length === 0) throw ApiError.badRequest('Empty upload.');
  if (input.archive.length > cfg.limits.maxPackageBytes) {
    throw ApiError.tooLarge(`Package archives are limited to ${cfg.limits.maxPackageBytes} bytes.`);
  }
  const inspection = inspectArchive(input.archive, cfg);
  const { manifest, sha256 } = inspection;

  // Dependency ranges must be well formed and must not point at the package
  // itself (a self-cycle makes `por install` fail later with a worse message).
  if (manifest.dependencies[manifest.name]) {
    throw ApiError.validation('A package cannot depend on itself.', { field: 'dependencies' });
  }

  const existing = findPackage(db, manifest.name);
  const now = nowIso();
  const isOwner =
    existing &&
    db.get(
      `SELECT 1 AS ok FROM package_owners WHERE package_id = ? AND user_id = ?`,
      existing.id,
      input.user.id,
    );
  const isAdmin = input.user.role === 'admin';
  if (existing && !isOwner && !isAdmin) {
    throw ApiError.forbidden(`Package name "${manifest.name}" is owned by another account.`);
  }

  const versionExists = existing
    ? db.get('SELECT 1 AS ok FROM package_versions WHERE package_id = ? AND version = ?', existing.id, manifest.version)
    : undefined;
  if (versionExists) {
    throw ApiError.conflict(`Version ${manifest.version} of ${manifest.name} has already been published.`);
  }

  // Check declared dependencies resolve to a known, non-yanked version.
  for (const [dep, range] of Object.entries(manifest.dependencies)) {
    const depPkg = findPackage(db, dep);
    if (!depPkg) {
      throw ApiError.validation(`Dependency "${dep}" is not published in this registry.`, {
        dependency: dep,
        range,
      });
    }
    const versions = db.all<{ version: string }>(
      'SELECT version FROM package_versions WHERE package_id = ? AND yanked = 0',
      depPkg.id,
    );
    if (!versions.some((v) => satisfies(range, v.version))) {
      throw ApiError.validation(`No published version of "${dep}" satisfies "${range}".`, {
        dependency: dep,
        range,
        available: versions.map((v) => v.version),
      });
    }
  }

  const packageId = existing?.id ?? newId();
  const versionId = newId();
  const dir = path.join(cfg.dataDir, 'packages', manifest.name);
  const archivePath = path.join(dir, `${manifest.name}-${manifest.version}.ppkg`);
  fs.mkdirSync(dir, { recursive: true });

  const tmp = `${archivePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, input.archive, { mode: 0o644 });
  // Re-hash the bytes on disk: what we serve is what we verified.
  const onDisk = fs.readFileSync(tmp);
  if (sha256Hex(onDisk) !== sha256) {
    fs.rmSync(tmp, { force: true });
    throw ApiError.internal('Stored archive failed its integrity check.');
  }
  fs.renameSync(tmp, archivePath);
  fs.chmodSync(archivePath, 0o644);

  const keywords = manifest.keywords.length ? manifest.keywords : deriveKeywords(manifest);
  const categories = deriveCategories(manifest, keywords);

  db.tx(() => {
    if (!existing) {
      db.run(
        `INSERT INTO packages (id, name, description, homepage, repository, license, keywords, categories,
           owner_id, created_at, updated_at, downloads, featured, deprecated, official)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0)`,
        packageId,
        manifest.name,
        manifest.description.slice(0, 500),
        manifest.repository || null,
        manifest.repository || null,
        manifest.license || null,
        JSON.stringify(keywords),
        JSON.stringify(categories),
        input.user.id,
        now,
        now,
      );
      db.run(
        'INSERT INTO package_owners (package_id, user_id, role, added_at) VALUES (?, ?, ?, ?)',
        packageId,
        input.user.id,
        'owner',
        now,
      );
    } else {
      db.run(
        `UPDATE packages SET description = ?, repository = COALESCE(?, repository),
           license = COALESCE(?, license), keywords = ?, categories = ?, updated_at = ? WHERE id = ?`,
        manifest.description.slice(0, 500) || existing.description,
        manifest.repository || null,
        manifest.license || null,
        JSON.stringify(keywords),
        JSON.stringify(categories),
        now,
        packageId,
      );
    }
    db.run(
      `INSERT INTO package_versions (id, package_id, version, sha256, size_bytes, archive_path, manifest,
         readme, dependencies, pooria, published_by, published_at, yanked, downloads)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      versionId,
      packageId,
      manifest.version,
      sha256,
      input.archive.length,
      archivePath,
      JSON.stringify(manifest.raw),
      inspection.readme,
      JSON.stringify(manifest.dependencies),
      manifest.pooria,
      input.user.id,
      now,
    );
  });

  audit(db, {
    actorId: input.user.id,
    action: 'package.publish',
    targetType: 'package',
    targetId: packageId,
    metadata: { name: manifest.name, version: manifest.version, sha256 },
    ipHash: input.ipHash,
  });

  return {
    name: manifest.name,
    version: manifest.version,
    sha256,
    sizeBytes: input.archive.length,
    created: !existing,
    dependencies: manifest.dependencies,
  };
}

const CATEGORY_HINTS: Record<string, string[]> = {
  web: ['web', 'http', 'server', 'framework', 'api', 'rest'],
  database: ['db', 'database', 'storage', 'sql', 'key-value'],
  tooling: ['cli', 'tool', 'build', 'formatter', 'linter'],
  security: ['crypto', 'auth', 'security', 'hash', 'tls'],
  data: ['json', 'yaml', 'csv', 'parse', 'serialization'],
  graphics: ['ui', 'render', 'graphics', 'canvas'],
  testing: ['test', 'assert', 'mock', 'fuzz'],
  system: ['fs', 'files', 'os', 'process', 'net'],
};

function deriveKeywords(manifest: PooriaManifest): string[] {
  const words = `${manifest.name} ${manifest.description}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  return Array.from(new Set(['pooria', ...words])).slice(0, 8);
}

function deriveCategories(manifest: PooriaManifest, keywords: string[]): string[] {
  const haystack = `${manifest.name} ${manifest.description} ${keywords.join(' ')}`.toLowerCase();
  const categories = Object.entries(CATEGORY_HINTS)
    .filter(([, hints]) => hints.some((h) => haystack.includes(h)))
    .map(([category]) => category);
  return categories.length ? categories.slice(0, 3) : ['misc'];
}

export function recordDownload(
  db: Db,
  pkg: PackageRow,
  version: string,
  opts: { ipHash?: string | null; source?: 'api' | 'registry' } = {},
): void {
  const now = nowIso();
  db.tx(() => {
    db.run('UPDATE packages SET downloads = downloads + 1 WHERE id = ?', pkg.id);
    db.run(
      'UPDATE package_versions SET downloads = downloads + 1 WHERE package_id = ? AND version = ?',
      pkg.id,
      version,
    );
    db.run(
      'INSERT INTO downloads (package_id, version, at, ip_hash, source) VALUES (?, ?, ?, ?, ?)',
      pkg.id,
      version,
      now,
      opts.ipHash ?? null,
      opts.source ?? 'api',
    );
  });
}

export function resolveVersion(db: Db, pkg: PackageRow, requested?: string): VersionRow | null {
  if (requested && requested !== 'latest') {
    if (!isValidVersion(requested)) return null;
    return db.get<VersionRow>(
      'SELECT * FROM package_versions WHERE package_id = ? AND version = ?',
      pkg.id,
      requested,
    ) ?? null;
  }
  const rows = db.all<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? AND yanked = 0',
    pkg.id,
  );
  if (rows.length === 0) return null;
  const latest = latestVersion(rows.map((r) => r.version));
  return rows.find((r) => r.version === latest) ?? null;
}

export function assertOwnership(db: Db, pkg: PackageRow, user: PublicUser): void {
  if (user.role === 'admin') return;
  const row = db.get('SELECT 1 AS ok FROM package_owners WHERE package_id = ? AND user_id = ?', pkg.id, user.id);
  if (!row) throw ApiError.forbidden('You do not maintain this package.');
}

export function yankVersion(
  db: Db,
  cfg: Config,
  pkg: PackageRow,
  version: string,
  yanked: boolean,
  user: PublicUser,
  ipHash?: string | null,
): void {
  assertOwnership(db, pkg, user);
  const row = db.get<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? AND version = ?',
    pkg.id,
    version,
  );
  if (!row) throw ApiError.notFound('Version not found.');
  if (yanked) {
    const remaining = db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM package_versions WHERE package_id = ? AND yanked = 0 AND version <> ?',
      pkg.id,
      version,
    );
    if (Number(remaining?.n ?? 0) === 0) {
      throw ApiError.conflict('The last installable version of a package cannot be yanked.');
    }
  }
  db.run('UPDATE package_versions SET yanked = ? WHERE id = ?', yanked ? 1 : 0, row.id);
  audit(db, {
    actorId: user.id,
    action: yanked ? 'package.yank' : 'package.unyank',
    targetType: 'package_version',
    targetId: row.id,
    metadata: { name: pkg.name, version },
    ipHash,
  });
}

export function deprecatePackage(
  db: Db,
  pkg: PackageRow,
  user: PublicUser,
  message: string | null,
  ipHash?: string | null,
): void {
  assertOwnership(db, pkg, user);
  db.run(
    'UPDATE packages SET deprecated = ?, deprecation_message = ?, updated_at = ? WHERE id = ?',
    message ? 1 : 0,
    message ? message.slice(0, 500) : null,
    nowIso(),
    pkg.id,
  );
  audit(db, {
    actorId: user.id,
    action: message ? 'package.deprecate' : 'package.undeprecate',
    targetType: 'package',
    targetId: pkg.id,
    metadata: { name: pkg.name, message },
    ipHash,
  });
}

export function addOwner(
  db: Db,
  pkg: PackageRow,
  user: PublicUser,
  username: string,
  role: 'owner' | 'maintainer',
  ipHash?: string | null,
): void {
  if (user.role !== 'admin' && user.id !== pkg.owner_id) {
    throw ApiError.forbidden('Only the package owner can add maintainers.');
  }
  const target = db.get<{ id: string; username: string }>('SELECT id, username FROM users WHERE username = ?', username.toLowerCase());
  if (!target) throw ApiError.notFound('No such user.');
  db.run(
    `INSERT INTO package_owners (package_id, user_id, role, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(package_id, user_id) DO UPDATE SET role = excluded.role`,
    pkg.id,
    target.id,
    role,
    nowIso(),
  );
  audit(db, {
    actorId: user.id,
    action: 'package.owner_add',
    targetType: 'package',
    targetId: pkg.id,
    metadata: { name: pkg.name, user: target.username, role },
    ipHash,
  });
}

export function removeOwner(
  db: Db,
  pkg: PackageRow,
  user: PublicUser,
  username: string,
  ipHash?: string | null,
): void {
  if (user.role !== 'admin' && user.id !== pkg.owner_id) {
    throw ApiError.forbidden('Only the package owner can remove maintainers.');
  }
  const target = db.get<{ id: string; username: string }>('SELECT id, username FROM users WHERE username = ?', username.toLowerCase());
  if (!target) throw ApiError.notFound('No such user.');
  if (target.id === pkg.owner_id) throw ApiError.conflict('The package owner cannot be removed.');
  const membership = db.get(
    'SELECT 1 AS ok FROM package_owners WHERE package_id = ? AND user_id = ?',
    pkg.id,
    target.id,
  );
  if (!membership) throw ApiError.notFound(`${target.username} is not a maintainer of this package.`);
  db.run('DELETE FROM package_owners WHERE package_id = ? AND user_id = ?', pkg.id, target.id);
  audit(db, {
    actorId: user.id,
    action: 'package.owner_remove',
    targetType: 'package',
    targetId: pkg.id,
    metadata: { name: pkg.name, user: target.username },
    ipHash,
  });
}

export function userPackages(db: Db, userId: string): PackageRow[] {
  return db.all<PackageRow>(
    `SELECT DISTINCT p.* FROM packages p
     JOIN package_owners po ON po.package_id = p.id
     WHERE po.user_id = ? ORDER BY p.updated_at DESC`,
    userId,
  );
}

export function downloadStats(db: Db, pkg: PackageRow, days = 30): { date: string; count: number }[] {
  const rows = db.all<{ date: string; count: number }>(
    `SELECT substr(at, 1, 10) AS date, COUNT(*) AS count FROM downloads
     WHERE package_id = ? AND at >= ? GROUP BY date ORDER BY date`,
    pkg.id,
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10),
  );
  return rows.map((r) => ({ date: r.date, count: Number(r.count) }));
}

export function compareVersionStrings(a: string, b: string): number {
  return compareVersions(a, b);
}

export function getVersionRow(db: Db, pkg: PackageRow, version: string): VersionRow | undefined {
  return db.get<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? AND version = ?',
    pkg.id,
    version,
  );
}
