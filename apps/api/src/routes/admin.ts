import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { optionalString } from '../lib/http.js';
import { requireRole } from '../services/auth.js';
import { audit } from '../services/audit.js';
import { nowIso } from '../db/index.js';
import { findPackage } from '../services/packages.js';

export const adminRoutes: FastifyPluginAsync = async (app) => {
  app.get('/admin/stats', async (req) => {
    requireRole(req, ['admin', 'moderator']);
    const count = (sql: string) => Number(app.db.get<{ n: number }>(sql)?.n ?? 0);
    return {
      data: {
        users: count('SELECT COUNT(*) AS n FROM users'),
        packages: count('SELECT COUNT(*) AS n FROM packages'),
        versions: count('SELECT COUNT(*) AS n FROM package_versions'),
        downloads: count('SELECT COUNT(*) AS n FROM downloads'),
        discussions: count('SELECT COUNT(*) AS n FROM discussions WHERE deleted_at IS NULL'),
        comments: count('SELECT COUNT(*) AS n FROM comments WHERE deleted_at IS NULL'),
        projects: count('SELECT COUNT(*) AS n FROM projects WHERE deleted_at IS NULL'),
        openReports: count("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'"),
        playgroundRuns: count('SELECT COUNT(*) AS n FROM playground_jobs'),
      },
    };
  });

  app.get('/admin/reports', async (req) => {
    requireRole(req, ['admin', 'moderator']);
    const { status } = req.query as { status?: string };
    const rows = app.db.all<Record<string, any>>(
      `SELECT r.*, u.username AS reporter FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
       WHERE (? = '' OR r.status = ?) ORDER BY r.created_at DESC LIMIT 200`,
      status ?? '',
      status ?? 'open',
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        details: row.details,
        status: row.status,
        reporter: row.reporter,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at,
        resolutionNote: row.resolution_note,
      })),
    };
  });

  app.post('/admin/reports/:id/resolve', async (req) => {
    const user = requireRole(req, ['admin', 'moderator']);
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { status?: string; note?: string };
    const status = body.status === 'dismissed' ? 'dismissed' : 'resolved';
    const report = app.db.get('SELECT 1 AS ok FROM reports WHERE id = ?', id);
    if (!report) throw ApiError.notFound('Report not found.');
    app.db.run(
      'UPDATE reports SET status = ?, resolved_at = ?, resolved_by = ?, resolution_note = ? WHERE id = ?',
      status,
      nowIso(),
      user.id,
      optionalString(body.note, 'note', 1000),
      id,
    );
    audit(app.db, { actorId: user.id, action: 'report.resolve', targetType: 'report', targetId: id, metadata: { status } });
    return { data: { ok: true } };
  });

  app.post('/admin/packages/:name/feature', async (req) => {
    const user = requireRole(req, ['admin']);
    const pkg = findPackage(app.db, (req.params as { name: string }).name);
    if (!pkg) throw ApiError.notFound('Package not found.');
    const featured = Boolean((req.body as any)?.featured);
    app.db.run('UPDATE packages SET featured = ? WHERE id = ?', featured ? 1 : 0, pkg.id);
    audit(app.db, { actorId: user.id, action: 'package.feature', targetType: 'package', targetId: pkg.id, metadata: { featured } });
    return { data: { ok: true, featured } };
  });

  app.post('/admin/projects/:slug/status', async (req) => {
    const user = requireRole(req, ['admin', 'moderator']);
    const { slug } = req.params as { slug: string };
    const status = (req.body as any)?.status === 'hidden' ? 'hidden' : 'published';
    const row = app.db.get('SELECT id FROM projects WHERE slug = ? OR id = ?', slug, slug);
    if (!row) throw ApiError.notFound('Project not found.');
    app.db.run('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), (row as any).id);
    audit(app.db, { actorId: user.id, action: 'project.status', targetType: 'project', targetId: (row as any).id, metadata: { status } });
    return { data: { ok: true, status } };
  });

  app.get('/admin/users', async (req) => {
    requireRole(req, ['admin', 'moderator']);
    const rows = app.db.all<Record<string, any>>(
      `SELECT id, username, email, role, created_at, disabled_at, failed_logins FROM users ORDER BY created_at DESC LIMIT 200`,
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        username: row.username,
        email: row.email,
        role: row.role,
        createdAt: row.created_at,
        disabled: Boolean(row.disabled_at),
        failedLogins: row.failed_logins,
      })),
    };
  });

  app.post('/admin/users/:id/status', async (req) => {
    const admin = requireRole(req, ['admin']);
    const { id } = req.params as { id: string };
    const disabled = Boolean((req.body as any)?.disabled);
    if (id === admin.id) throw ApiError.conflict('You cannot disable your own account.');
    const target = app.db.get<Record<string, any>>('SELECT id, username, role FROM users WHERE id = ?', id);
    if (!target) throw ApiError.notFound('User not found.');
    if (target.role === 'admin' && disabled) throw ApiError.conflict('Admins must be demoted before being disabled.');
    app.db.run('UPDATE users SET disabled_at = ? WHERE id = ?', disabled ? nowIso() : null, id);
    if (disabled) {
      app.db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', nowIso(), id);
    }
    audit(app.db, {
      actorId: admin.id,
      action: disabled ? 'user.disable' : 'user.enable',
      targetType: 'user',
      targetId: id,
      metadata: { username: target.username },
    });
    return { data: { ok: true, disabled } };
  });

  app.get('/admin/audit', async (req) => {
    requireRole(req, ['admin']);
    return {
      data: app.db.all<Record<string, any>>(
        `SELECT a.id, a.action, a.target_type, a.target_id, a.metadata, a.created_at, u.username AS actor
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 200`,
      ),
    };
  });
};
