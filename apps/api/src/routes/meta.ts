import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { openApiDocument } from '../openapi.js';
import { summarizePackage } from '../services/packages.js';
import { listProjects } from '../services/projects.js';
import { listDiscussions, discussionSummary } from '../services/community.js';
import { getLatestRelease, getRepoSummary, getReleases } from '../services/github.js';

function loadEcosystem(repoRoot: string) {
  const file = path.join(repoRoot, 'content/ecosystem.json');
  if (!fs.existsSync(file)) return { components: [], updatedAt: null };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export const metaRoutes: FastifyPluginAsync = async (app) => {
  app.get('/openapi.json', async () => openApiDocument);

  app.get('/home', async () => {
    const featured = app.db.all<Record<string, any>>(
      'SELECT * FROM packages WHERE featured = 1 ORDER BY downloads DESC LIMIT 6',
    );
    const recent = app.db.all<Record<string, any>>(
      'SELECT * FROM packages ORDER BY updated_at DESC LIMIT 6',
    );
    const projects = listProjects(app.db, { limit: 3, offset: 0 }).items;
    const discussions = listDiscussions(app.db, { limit: 4, offset: 0, sort: 'active' }).rows.map((row) =>
      discussionSummary(app.db, row),
    );
    const [release, repo] = await Promise.all([getLatestRelease(app.db, app.config), getRepoSummary(app.db, app.config)]);
    return {
      data: {
        featuredPackages: (featured.length ? featured : recent).map((row) => summarizePackage(app.db, row as any)),
        projects,
        discussions,
        latestRelease: release,
        repository: repo,
        playground: app.playground.describe(),
        stats: {
          packages: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM packages')?.n ?? 0),
          versions: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM package_versions')?.n ?? 0),
          downloads: Number(app.db.get<{ n: number }>('SELECT COALESCE(SUM(downloads),0) AS n FROM packages')?.n ?? 0),
          developers: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n ?? 0),
          discussions: Number(
            app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM discussions WHERE deleted_at IS NULL')?.n ?? 0,
          ),
          projects: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM projects WHERE deleted_at IS NULL')?.n ?? 0),
          lessons: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM lessons')?.n ?? 0),
        },
        generatedAt: new Date().toISOString(),
      },
    };
  });

  app.get('/ecosystem', async () => ({ data: loadEcosystem(app.config.repoRoot) }));

  app.get('/releases', async (req) => {
    const query = req.query as { limit?: string };
    const releases = await getReleases(app.db, app.config, Math.min(20, Math.max(1, Number(query.limit ?? 10) || 10)));
    return {
      data: {
        releases,
        available: releases.length > 0,
        source: `https://github.com/${app.config.github.repo}/releases`,
        note: releases.length
          ? null
          : 'GitHub did not return release data. The hub does not fabricate version numbers.',
      },
    };
  });

  app.get('/stats', async () => ({
    data: {
      packages: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM packages')?.n ?? 0),
      versions: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM package_versions')?.n ?? 0),
      downloads: Number(app.db.get<{ n: number }>('SELECT COALESCE(SUM(downloads),0) AS n FROM packages')?.n ?? 0),
      discussions: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM discussions WHERE deleted_at IS NULL')?.n ?? 0),
      projects: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM projects WHERE deleted_at IS NULL')?.n ?? 0),
      developers: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n ?? 0),
      playgroundRuns: Number(app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM playground_jobs')?.n ?? 0),
    },
  }));
};
