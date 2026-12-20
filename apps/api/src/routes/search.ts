import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { globalSearch } from '../services/search.js';

export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get('/search', async (req) => {
    const query = req.query as { q?: string; limit?: string };
    const q = (query.q ?? '').trim();
    if (q.length < 2) throw ApiError.validation('Search needs at least two characters.', { field: 'q' });
    if (q.length > 100) throw ApiError.validation('Search query is too long.', { field: 'q' });
    const limit = Math.min(20, Math.max(1, Number(query.limit ?? 5) || 5));
    return { data: globalSearch(app.db, app.docs, q, limit) };
  });
};
