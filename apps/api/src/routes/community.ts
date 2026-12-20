import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { paginated, pagination, requireString, optionalString, stringList } from '../lib/http.js';
import { requireUser } from '../services/auth.js';
import {
  CATEGORIES,
  createComment,
  createDiscussion,
  createReport,
  discussionSummary,
  getDiscussion,
  listDiscussions,
  markNotificationsRead,
  listNotifications,
  softDeleteComment,
  softDeleteDiscussion,
  toggleReaction,
  updateDiscussion,
} from '../services/community.js';

const MIN_BODY = 15;
const MAX_BODY = 20_000;

export const communityRoutes: FastifyPluginAsync = async (app) => {
  app.get('/discussions', async (req) => {
    const query = req.query as Record<string, string>;
    const p = pagination(query);
    const { rows, total } = listDiscussions(app.db, {
      q: query.q,
      category: query.category,
      tag: query.tag,
      status: query.status,
      author: query.author,
      sort: (query.sort as any) ?? 'recent',
      limit: p.limit,
      offset: p.offset,
    });
    return paginated(rows.map((row) => discussionSummary(app.db, row)), p, total);
  });

  app.get('/discussions/categories', async () => {
    const rows = app.db.all<{ category: string; n: number }>(
      'SELECT category, COUNT(*) AS n FROM discussions WHERE deleted_at IS NULL GROUP BY category',
    );
    const counts = new Map(rows.map((r) => [r.category, Number(r.n)]));
    return { data: CATEGORIES.map((name) => ({ name, count: counts.get(name) ?? 0 })) };
  });

  app.get('/discussions/:id', async (req) => {
    const { id } = req.params as { id: string };
    const discussion = getDiscussion(app.db, id, { countView: true });
    if (!discussion) throw ApiError.notFound('Discussion not found.');
    return { data: discussion };
  });

  app.post(
    '/discussions',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const user = requireUser(req);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = requireString(body.title, 'title', { min: 8, max: 160 });
      const text = requireString(body.body, 'body', { min: MIN_BODY, max: MAX_BODY });
      const category = typeof body.category === 'string' ? body.category : 'general';
      const tags = stringList(body.tags, 'tags', 5, 24);
      const row = createDiscussion(app.db, user, { title, body: text, category, tags }, req.ipHash);
      return reply.status(201).send({ data: discussionSummary(app.db, row) });
    },
  );

  app.patch('/discussions/:id', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, any> = {};
    if (body.title !== undefined) patch.title = requireString(body.title, 'title', { min: 8, max: 160 });
    if (body.body !== undefined) patch.body = requireString(body.body, 'body', { min: MIN_BODY, max: MAX_BODY });
    if (body.category !== undefined) patch.category = requireString(body.category, 'category');
    if (body.tags !== undefined) patch.tags = stringList(body.tags, 'tags', 5, 24);
    if (body.status !== undefined) {
      if (!['open', 'answered', 'closed'].includes(String(body.status))) {
        throw ApiError.validation("'status' must be open, answered or closed.", { field: 'status' });
      }
      patch.status = body.status;
    }
    if (body.pinned !== undefined) patch.pinned = Boolean(body.pinned);
    if (body.locked !== undefined) patch.locked = Boolean(body.locked);
    const row = updateDiscussion(app.db, user, id, patch);
    return { data: discussionSummary(app.db, row) };
  });

  app.delete('/discussions/:id', async (req) => {
    const user = requireUser(req);
    softDeleteDiscussion(app.db, user, (req.params as { id: string }).id);
    return { data: { ok: true } };
  });

  app.post(
    '/discussions/:id/comments',
    { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const user = requireUser(req);
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as Record<string, unknown>;
      const text = requireString(body.body, 'body', { min: 2, max: MAX_BODY });
      const parentId = optionalString(body.parentId, 'parentId', 64);
      const comment = createComment(app.db, user, id, { body: text, parentId }, req.ipHash);
      return reply.status(201).send({
        data: {
          id: comment.id,
          body: comment.body,
          parentId: comment.parent_id,
          createdAt: comment.created_at,
        },
      });
    },
  );

  app.delete('/comments/:id', async (req) => {
    const user = requireUser(req);
    softDeleteComment(app.db, user, (req.params as { id: string }).id);
    return { data: { ok: true } };
  });

  app.post('/reactions', async (req) => {
    const user = requireUser(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetType = String(body.targetType ?? '');
    if (!['discussion', 'comment', 'project'].includes(targetType)) {
      throw ApiError.validation("'targetType' must be discussion, comment or project.", { field: 'targetType' });
    }
    const targetId = requireString(body.targetId, 'targetId', { max: 64 });
    const kind = requireString(body.kind, 'kind', { max: 24 });
    return { data: toggleReaction(app.db, user, targetType as any, targetId, kind) };
  });

  app.post(
    '/reports',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const targetType = requireString(body.targetType, 'targetType', { max: 32 });
      const targetId = requireString(body.targetId, 'targetId', { max: 64 });
      const reason = requireString(body.reason, 'reason', { min: 3, max: 200 });
      const details = optionalString(body.details, 'details', 4000);
      const report = createReport(app.db, req.auth.user ?? null, { targetType, targetId, reason, details }, req.ipHash);
      return reply.status(201).send({ data: report });
    },
  );

  app.get('/notifications', async (req) => {
    const user = requireUser(req);
    return { data: listNotifications(app.db, user.id) };
  });

  app.post('/notifications/read', async (req) => {
    const user = requireUser(req);
    const body = (req.body ?? {}) as { id?: string };
    markNotificationsRead(app.db, user.id, body.id);
    return { data: { ok: true } };
  });
};
