/**
 * POORIA-compatible registry documents.
 *
 * `por install <pkg> --registry <base>` reads `<base>/index.json`,
 * `<base>/packages/<name>/package.json`, `<base>/packages/<name>/versions.json`
 * and then the archive `url` named there, verifying its SHA-256. These builders
 * emit exactly that shape (docs/registry.md upstream), so the hub can serve the
 * real `por` client without a shim.
 */
import type { Db } from '../db/index.js';
import type { Config } from '../config.js';
import { latestVersion } from '../lib/semver.js';
import { findPackage, type PackageRow, type VersionRow } from './packages.js';

export interface RegistryIndex {
  registryVersion: 1;
  name: string;
  updated: string;
  packages: {
    name: string;
    description: string;
    keywords: string[];
    latest: string | null;
    versions: string[];
  }[];
}

export interface RegistryPackageDoc {
  name: string;
  description: string;
  keywords: string[];
  homepage?: string;
  repository?: string;
  latest: string | null;
  versions: string[];
}

export interface RegistryVersionDoc {
  version: string;
  sha256: string;
  url: string;
  repository?: string;
  dependencies?: Record<string, string>;
  pooria?: string;
  released: string;
  yanked: boolean;
}

export function registryBaseUrl(cfg: Config): string {
  return `${cfg.publicOrigin}/registry`;
}

function archiveUrl(cfg: Config, name: string, version: string): string {
  return `${registryBaseUrl(cfg)}/releases/${name}/${name}-${version}.ppkg`;
}

function versionsOf(db: Db, pkg: PackageRow): VersionRow[] {
  return db.all<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? ORDER BY published_at ASC',
    pkg.id,
  );
}

function keywordsOf(pkg: PackageRow): string[] {
  try {
    return JSON.parse(pkg.keywords) as string[];
  } catch {
    return [];
  }
}

export function buildIndex(db: Db): RegistryIndex {
  const rows = db.all<PackageRow>('SELECT * FROM packages ORDER BY name');
  return {
    registryVersion: 1,
    name: 'pooria-hub',
    updated: new Date().toISOString(),
    packages: rows.map((pkg) => {
      const versions = versionsOf(db, pkg);
      return {
        name: pkg.name,
        description: pkg.description,
        keywords: keywordsOf(pkg),
        latest: latestVersion(versions.filter((v) => !v.yanked).map((v) => v.version)),
        versions: versions.map((v) => v.version),
      };
    }),
  };
}

export function buildPackageDoc(db: Db, pkg: PackageRow): RegistryPackageDoc {
  const versions = versionsOf(db, pkg);
  const doc: RegistryPackageDoc = {
    name: pkg.name,
    description: pkg.description,
    keywords: keywordsOf(pkg),
    latest: latestVersion(versions.filter((v) => !v.yanked).map((v) => v.version)),
    versions: versions.map((v) => v.version),
  };
  if (pkg.homepage) doc.homepage = pkg.homepage;
  if (pkg.repository) doc.repository = pkg.repository;
  return doc;
}

export function buildVersionsDoc(db: Db, cfg: Config, pkg: PackageRow): { name: string; versions: RegistryVersionDoc[] } {
  const rows = versionsOf(db, pkg);
  return {
    name: pkg.name,
    versions: rows.map((row) => {
      let dependencies: Record<string, string> = {};
      try {
        dependencies = JSON.parse(row.dependencies) as Record<string, string>;
      } catch {
        dependencies = {};
      }
      const doc: RegistryVersionDoc = {
        version: row.version,
        sha256: row.sha256,
        url: archiveUrl(cfg, pkg.name, row.version),
        released: row.published_at,
        yanked: Boolean(row.yanked),
      };
      if (pkg.repository) doc.repository = pkg.repository;
      if (Object.keys(dependencies).length) doc.dependencies = dependencies;
      if (row.pooria) doc.pooria = row.pooria;
      return doc;
    }),
  };
}

export function archivePathFor(db: Db, name: string, version: string): { pkg: PackageRow; row: VersionRow } | null {
  const pkg = findPackage(db, name);
  if (!pkg) return null;
  const row = db.get<VersionRow>(
    'SELECT * FROM package_versions WHERE package_id = ? AND version = ?',
    pkg.id,
    version,
  );
  if (!row) return null;
  return { pkg, row };
}
