import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { requireRole } from '../services/auth.js';

export const docsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/docs', async () => ({
    data: { version: app.docs.currentVersion, versions: app.docs.versions(), pages: app.docs.list() },
  }));

  app.get('/docs/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    const { version } = req.query as { version?: string };
    if (version && !app.docs.hasVersion(version)) {
      throw ApiError.notFound(
        `No documentation published for version ${version}. Available: ${app.docs.versions().join(', ')}.`,
      );
    }
    const page = app.docs.get(slug);
    if (!page) throw ApiError.notFound('Document not found.');
    return { data: { ...page, requestedVersion: version ?? page.version } };
  });

  app.post('/docs/reload', async (req) => {
    requireRole(req, ['admin']);
    app.docs.load();
    return { data: { ok: true, pages: app.docs.list().length } };
  });
};
