import type { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../lib/errors.js';
import { httpUrl, optionalString } from '../lib/http.js';
import { requireUser, toPublicUser } from '../services/auth.js';
import { nowIso } from '../db/index.js';
import { summarizePackage } from '../services/packages.js';
import { listProjects } from '../services/projects.js';
import { listDiscussions, discussionSummary } from '../services/community.js';

export const userRoutes: FastifyPluginAsync = async (app) => {
  app.get('/users/:username', async (req) => {
    const { username } = req.params as { username: string };
    if (!/^[a-z0-9_-]{3,32}$/i.test(username)) throw ApiError.badRequest('Invalid username.');
    const row = app.db.get<Record<string, any>>(
      `SELECT id, username, role, display_name, bio, website, github, avatar_url, created_at, disabled_at
       FROM users WHERE username = ?`,
      username.toLowerCase(),
    );
    if (!row || row.disabled_at) throw ApiError.notFound('User not found.');
    return {
      data: {
        profile: {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: row.role,
          bio: row.bio,
          website: row.website,
          github: row.github,
          avatarUrl: row.avatar_url,
          createdAt: row.created_at,
        },
        packages: app.db
          .all<Record<string, any>>(
            `SELECT p.* FROM packages p JOIN package_owners po ON po.package_id = p.id
             WHERE po.user_id = ? ORDER BY p.downloads DESC LIMIT 50`,
            row.id,
          )
          .map((pkg) => summarizePackage(app.db, pkg as any)),
        projects: listProjects(app.db, { author: row.username, limit: 20, offset: 0 }).items,
        discussions: listDiscussions(app.db, { author: row.username, limit: 10, offset: 0 }).rows.map((d) =>
          discussionSummary(app.db, d),
        ),
      },
    };
  });

  app.patch('/me', async (req) => {
    const user = requireUser(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const displayName = optionalString(body.displayName, 'displayName', 80);
    const bio = optionalString(body.bio, 'bio', 500);
    const website = httpUrl(optionalString(body.website, 'website', 300), 'website');
    const github = optionalString(body.github, 'github', 60);
    if (github && !/^[A-Za-z0-9-]{1,39}$/.test(github)) {
      throw ApiError.validation('GitHub handle looks invalid.', { field: 'github' });
    }
    const avatarUrl = httpUrl(optionalString(body.avatarUrl, 'avatarUrl', 500), 'avatarUrl');
    app.db.run(
      `UPDATE users SET display_name = ?, bio = ?, website = ?, github = COALESCE(?, github),
        avatar_url = COALESCE(?, avatar_url), updated_at = ? WHERE id = ?`,
      displayName,
      bio,
      website,
      github,
      avatarUrl,
      nowIso(),
      user.id,
    );
    const row = app.db.get<Record<string, any>>('SELECT * FROM users WHERE id = ?', user.id)!;
    return { data: { user: toPublicUser(row as any, true) } };
  });
};
