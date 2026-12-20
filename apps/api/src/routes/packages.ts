import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { ApiError } from '../lib/errors.js';
import { paginated, pagination, ok, optionalString, stringList } from '../lib/http.js';
import { sha256Hex } from '../lib/crypto.js';
import { isValidPackageName } from '../lib/pkgname.js';
import { isValidVersion } from '../lib/semver.js';
import { requireUser } from '../services/auth.js';
import {
  addOwner,
  assertOwnership,
  deprecatePackage,
  downloadStats,
  findPackage,
  getPackageDetail,
  getVersionRow,
  listPackages,
  publishPackage,
  recordDownload,
  removeOwner,
  resolveVersion,
  summarizePackage,
  userPackages,
  yankVersion,
} from '../services/packages.js';

const CATEGORIES = ['web', 'database', 'tooling', 'security', 'data', 'graphics', 'testing', 'system', 'misc'];

export const packageRoutes: FastifyPluginAsync = async (app) => {
  app.get('/packages', async (req) => {
    const query = req.query as Record<string, string>;
    const p = pagination(query);
    const { items, total } = listPackages(app.db, {
      q: query.q ?? query.search,
      category: query.category,
      keyword: query.keyword,
      sort: (query.sort as 'recent' | 'downloads' | 'name' | 'relevance') ?? 'recent',
      includeDeprecated: query.includeDeprecated === 'true',
      limit: p.limit,
      offset: p.offset,
    });
    return paginated(items.map((row) => summarizePackage(app.db, row)), p, total);
  });

  app.get('/packages/categories', async () => {
    const rows = app.db.all<{ categories: string }>('SELECT categories FROM packages');
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const category of JSON.parse(row.categories) as string[]) {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    const known = new Set([...CATEGORIES, ...counts.keys()]);
    return {
      data: [...known]
        .map((name) => ({ name, count: counts.get(name) ?? 0 }))
        .filter((c) => c.count > 0)
        .sort((a, b) => b.count - a.count),
    };
  });

  app.get('/packages/:name', async (req) => {
    const { name } = req.params as { name: string };
    const detail = getPackageDetail(app.db, name);
    if (!detail) throw ApiError.notFound('Package not found.');
    return { data: detail };
  });

  app.get('/packages/:name/versions', async (req) => {
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    const detail = getPackageDetail(app.db, name)!;
    return { data: detail.versions };
  });

  app.get('/packages/:name/versions/:version', async (req) => {
    const { name, version } = req.params as { name: string; version: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    const row = getVersionRow(app.db, pkg, version);
    if (!row) throw ApiError.notFound('Version not found.');
    return {
      data: {
        name: pkg.name,
        version: row.version,
        sha256: row.sha256,
        sizeBytes: row.size_bytes,
        dependencies: JSON.parse(row.dependencies),
        pooria: row.pooria,
        publishedAt: row.published_at,
        yanked: Boolean(row.yanked),
        downloads: row.downloads,
        manifest: JSON.parse(row.manifest),
        readmeHtml: row.readme ? getPackageDetail(app.db, name)?.readmeHtml ?? null : null,
      },
    };
  });

  app.get('/packages/:name/stats', async (req) => {
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    return {
      data: {
        name: pkg.name,
        totalDownloads: pkg.downloads,
        daily: downloadStats(app.db, pkg),
        versions: app.db.all<{ version: string; downloads: number }>(
          'SELECT version, downloads FROM package_versions WHERE package_id = ? ORDER BY published_at DESC',
          pkg.id,
        ),
      },
    };
  });

  app.get('/packages/:name/:version/download', async (req, reply) => {
    return serveArchive(app, req, reply, (req.params as any).name, (req.params as any).version);
  });

  app.get('/packages/:name/download', async (req, reply) => {
    return serveArchive(app, req, reply, (req.params as any).name, undefined);
  });

  app.post(
    '/packages/publish',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const user = requireUser(req);
      let archive: Buffer | null = null;
      if (req.isMultipart()) {
        for await (const part of req.parts()) {
          if (part.type === 'file') {
            const buffer = await part.toBuffer();
            if (!archive) archive = buffer;
            if (part.fieldname !== 'archive' && part.fieldname !== 'file') continue;
          }
        }
      } else if (Buffer.isBuffer(req.body)) {
        archive = req.body;
      }
      if (!archive) {
        throw ApiError.badRequest(
          'Send the .ppkg archive as multipart field "archive" or as an application/octet-stream body.',
        );
      }
      const result = publishPackage(app.db, app.config, { archive, user, ipHash: req.ipHash });
      const detail = getPackageDetail(app.db, result.name);
      return reply.status(201).send({ data: { ...result, package: detail } });
    },
  );

  app.post('/packages/:name/versions/:version/yank', async (req) => {
    const user = requireUser(req);
    const { name, version } = req.params as { name: string; version: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    yankVersion(app.db, app.config, pkg, version, true, user, req.ipHash);
    return { data: { ok: true } };
  });

  app.post('/packages/:name/versions/:version/unyank', async (req) => {
    const user = requireUser(req);
    const { name, version } = req.params as { name: string; version: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    yankVersion(app.db, app.config, pkg, version, false, user, req.ipHash);
    return { data: { ok: true } };
  });

  app.post('/packages/:name/deprecate', async (req) => {
    const user = requireUser(req);
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    const body = (req.body ?? {}) as { message?: string | null };
    const message = optionalString(body.message, 'message', 500);
    deprecatePackage(app.db, pkg, user, message, req.ipHash);
    return { data: { ok: true } };
  });

  app.post('/packages/:name/owners', async (req) => {
    const user = requireUser(req);
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    const body = (req.body ?? {}) as { username?: string; role?: string };
    if (!body.username) throw ApiError.validation("'username' is required.", { field: 'username' });
    const role = body.role === 'maintainer' ? 'maintainer' : 'owner';
    addOwner(app.db, pkg, user, body.username, role, req.ipHash);
    return { data: { ok: true } };
  });

  app.delete('/packages/:name/owners/:username', async (req) => {
    const user = requireUser(req);
    const { name, username } = req.params as { name: string; username: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    removeOwner(app.db, pkg, user, username, req.ipHash);
    return { data: { ok: true } };
  });

  app.get('/me/packages', async (req) => {
    const user = requireUser(req);
    return { data: userPackages(app.db, user.id).map((row) => summarizePackage(app.db, row)) };
  });

  app.post('/packages/:name/verify', async (req) => {
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    assertOwnership(app.db, pkg, requireUser(req));
    const versions = app.db.all<{ version: string; sha256: string; archive_path: string }>(
      'SELECT version, sha256, archive_path FROM package_versions WHERE package_id = ?',
      pkg.id,
    );
    const results = versions.map((row) => {
      if (!fs.existsSync(row.archive_path)) return { version: row.version, ok: false, reason: 'archive missing' };
      const actual = sha256Hex(fs.readFileSync(row.archive_path));
      return { version: row.version, ok: actual === row.sha256, reason: actual === row.sha256 ? null : 'checksum mismatch' };
    });
    return { data: { name: pkg.name, results, ok: results.every((r) => r.ok) } };
  });

  app.get('/me/packages/:name/dashboard', async (req) => {
    const user = requireUser(req);
    const { name } = req.params as { name: string };
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    assertOwnership(app.db, pkg, user);
    const detail = getPackageDetail(app.db, name)!;
    return {
      data: {
        package: detail,
        stats: { daily: downloadStats(app.db, pkg), total: pkg.downloads },
        reports: app.db.all(
          `SELECT id, reason, details, status, created_at FROM reports
           WHERE target_type = 'package' AND target_id = ? ORDER BY created_at DESC LIMIT 20`,
          pkg.id,
        ),
      },
    };
  });
};

async function serveArchive(
  app: any,
  req: any,
  reply: any,
  nameRaw: string,
  versionRaw: string | undefined,
) {
  const name = nameRaw;
  if (!isValidPackageName(name)) throw ApiError.badRequest('Invalid package name.');
  const pkg = findPackage(app.db, name);
  if (!pkg) throw ApiError.notFound('Package not found.');
  let version = versionRaw;
  if (version && version !== 'latest' && !isValidVersion(version)) {
    throw ApiError.badRequest('Invalid version.');
  }
  const row = resolveVersion(app.db, pkg, version);
  if (!row) throw ApiError.notFound('No installable version found.');
  // Explicit version downloads stay available for reproducibility, including
  // yanked ones; `latest` resolution already skips yanked versions.

  if (!fs.existsSync(row.archive_path)) {
    throw ApiError.internal('The stored archive for this version is missing.');
  }
  const bytes = fs.readFileSync(row.archive_path);
  if (sha256Hex(bytes) !== row.sha256) {
    throw ApiError.internal('The stored archive failed its integrity check.');
  }
  recordDownload(app.db, pkg, row.version, { ipHash: req.ipHash, source: 'api' });
  reply
    .header('content-type', 'application/zip')
    .header('content-length', bytes.length)
    .header('x-checksum-sha256', row.sha256)
    .header('content-disposition', `attachment; filename="${name}-${row.version}.ppkg"`)
    .header('cache-control', 'public, max-age=300');
  return reply.send(bytes);
}

export { serveArchive, CATEGORIES };
