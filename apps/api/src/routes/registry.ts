/**
 * The static registry tree consumed by the real `por` package manager.
 * Mounted at /registry (no /api/v1 prefix) because `por` appends document
 * names directly to the `--registry` URL.
 */
import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import { ApiError } from '../lib/errors.js';
import { sha256Hex } from '../lib/crypto.js';
import { isValidPackageName } from '../lib/pkgname.js';
import { findPackage, recordDownload } from '../services/packages.js';
import { buildIndex, buildPackageDoc, buildVersionsDoc } from '../services/registry.js';

export const registryRoutes: FastifyPluginAsync = async (app) => {
  app.get('/index.json', async (req, reply) => {
    reply.header('cache-control', 'public, max-age=30').header('access-control-allow-origin', '*');
    return buildIndex(app.db);
  });

  app.get('/packages/:name/package.json', async (req, reply) => {
    const { name } = req.params as { name: string };
    if (!isValidPackageName(name)) throw ApiError.badRequest('Invalid package name.');
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    reply.header('cache-control', 'public, max-age=30').header('access-control-allow-origin', '*');
    return buildPackageDoc(app.db, pkg);
  });

  app.get('/packages/:name/versions.json', async (req, reply) => {
    const { name } = req.params as { name: string };
    if (!isValidPackageName(name)) throw ApiError.badRequest('Invalid package name.');
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    reply.header('cache-control', 'public, max-age=30').header('access-control-allow-origin', '*');
    return buildVersionsDoc(app.db, app.config, pkg);
  });

  app.get('/releases/:name/:file', async (req, reply) => {
    const { name, file } = req.params as { name: string; file: string };
    if (!isValidPackageName(name)) throw ApiError.badRequest('Invalid package name.');
    const pkg = findPackage(app.db, name);
    if (!pkg) throw ApiError.notFound('Package not found.');

    if (file.endsWith('.sha256')) {
      const version = file.slice(`${name}-`.length, -'.sha256'.length);
      const row = app.db.get<{ sha256: string; archive_path: string }>(
        'SELECT sha256, archive_path FROM package_versions WHERE package_id = ? AND version = ?',
        pkg.id,
        version.replace('.ppkg', ''),
      );
      if (!row) throw ApiError.notFound('Version not found.');
      reply.header('content-type', 'text/plain; charset=utf-8');
      return `${row.sha256}  ${name}-${version.replace('.ppkg', '')}.ppkg\n`;
    }

    const match = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(.+)\\.ppkg$`).exec(file);
    if (!match) throw ApiError.notFound('Unexpected archive name.');
    const version = match[1]!;
    const row = app.db.get<{ version: string; sha256: string; archive_path: string; yanked: number }>(
      'SELECT version, sha256, archive_path, yanked FROM package_versions WHERE package_id = ? AND version = ?',
      pkg.id,
      version,
    );
    if (!row) throw ApiError.notFound('Version not found.');
    if (!fs.existsSync(row.archive_path)) throw ApiError.internal('Stored archive missing.');
    const bytes = fs.readFileSync(row.archive_path);
    if (sha256Hex(bytes) !== row.sha256) throw ApiError.internal('Stored archive failed integrity check.');
    recordDownload(app.db, pkg, row.version, { ipHash: req.ipHash, source: 'registry' });
    reply
      .header('content-type', 'application/zip')
      .header('content-length', bytes.length)
      .header('access-control-allow-origin', '*')
      .header('cache-control', 'public, max-age=300');
    return reply.send(bytes);
  });

  app.get('/', async () => ({
    registry: 'pooria-hub',
    registryVersion: 1,
    documents: ['/index.json', '/packages/<name>/package.json', '/packages/<name>/versions.json', '/releases/<name>/<file>'],
  }));
};
