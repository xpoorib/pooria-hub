import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { ApiError } from '../lib/errors.js';
import { newId, slugify } from '../lib/ids.js';
import { nowIso } from '../db/index.js';
import { requireString } from '../lib/http.js';
import { requireUser } from '../services/auth.js';
import type { RunResult } from '../services/playground/runner.js';

interface ExampleFile {
  slug: string;
  title: string;
  description: string;
  code: string;
  expectedOutput?: string;
}

function loadExamples(repoRoot: string): ExampleFile[] {
  const dir = path.join(repoRoot, 'content/examples');
  const indexFile = path.join(dir, 'index.json');
  if (!fs.existsSync(indexFile)) return [];
  const entries = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { slug: string; title: string; description: string; file: string }[];
  return entries.map((entry) => {
    const file = path.join(dir, entry.file);
    const code = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    return { slug: entry.slug, title: entry.title, description: entry.description, code };
  });
}

export const playgroundRoutes: FastifyPluginAsync = async (app) => {
  app.get('/playground/status', async () => ({ data: app.playground.describe() }));

  app.get('/playground/examples', async () => {
    const examples = loadExamples(app.config.repoRoot);
    return { data: examples.map(({ slug, title, description }) => ({ slug, title, description })) };
  });

  app.get('/playground/examples/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    const example = loadExamples(app.config.repoRoot).find((e) => e.slug === slug);
    if (!example) throw ApiError.notFound('Example not found.');
    return { data: example };
  });

  app.post(
    '/playground/run',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = (req.body ?? {}) as { source?: string };
      const source = requireString(body.source, 'source', { max: app.config.playground.maxSourceBytes });
      if (!app.playground.enabled) {
        throw ApiError.unavailable(
          'Code execution is disabled on this instance because no secure sandbox is available.',
          app.playground.describe(),
        );
      }
      const result = await app.playground.run(source);
      const jobId = recordJob(app.db, req.auth.user?.id ?? null, source, result);
      return reply.status(result.status === 'blocked' ? 503 : 200).send({ data: { ...result, jobId } });
    },
  );

  app.get('/playground/jobs/:id', async (req) => {
    const { id } = req.params as { id: string };
    const job = app.db.get<Record<string, any>>('SELECT * FROM playground_jobs WHERE id = ?', id);
    if (!job) throw ApiError.notFound('Job not found.');
    return {
      data: {
        id: job.id,
        status: job.status,
        stdout: job.stdout,
        stderr: job.stderr,
        diagnostics: JSON.parse(job.diagnostics),
        exitCode: job.exit_code,
        durationMs: job.duration_ms,
        truncated: Boolean(job.truncated),
        createdAt: job.created_at,
        finishedAt: job.finished_at,
      },
    };
  });

  app.post(
    '/snippets',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const body = (req.body ?? {}) as { title?: string; source?: string };
      const source = requireString(body.source, 'source', { max: app.config.playground.maxSourceBytes });
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : 'Untitled snippet';
      const id = newId();
      let slug = slugify(title, 40);
      for (let i = 2; app.db.get('SELECT 1 AS ok FROM snippets WHERE slug = ?', slug); i++) {
        slug = `${slugify(title, 36)}-${i}`;
      }
      const expiresAt = new Date(Date.now() + app.config.playground.snippetTtlDays * 86_400_000).toISOString();
      app.db.run(
        'INSERT INTO snippets (id, slug, title, source, author_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id,
        slug,
        title,
        source,
        req.auth.user?.id ?? null,
        nowIso(),
        expiresAt,
      );
      return reply.status(201).send({ data: { slug, title, expiresAt, url: `/playground?snippet=${slug}` } });
    },
  );

  app.get(
    '/snippets',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req) => {
      const query = req.query as { limit?: string };
      const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));
      const now = nowIso();
      const rows = app.db.all<{
        slug: string;
        title: string;
        source: string;
        created_at: string;
        expires_at: string | null;
        views: number;
        author: string | null;
      }>(
        `SELECT s.slug, s.title, s.source, s.created_at, s.expires_at, s.views, u.username AS author
         FROM snippets s LEFT JOIN users u ON u.id = s.author_id
         WHERE s.expires_at IS NULL OR s.expires_at > ?
         ORDER BY s.created_at DESC LIMIT ?`,
        now,
        limit,
      );
      return {
        data: rows.map((row) => ({
          slug: row.slug,
          title: row.title,
          author: row.author,
          views: row.views,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          preview: row.source.split('\n').slice(0, 3).join('\n').slice(0, 200),
        })),
      };
    },
  );

  app.get('/snippets/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    const row = app.db.get<{ slug: string; title: string; source: string; created_at: string; expires_at: string; views: number }>(
      'SELECT slug, title, source, created_at, expires_at, views FROM snippets WHERE slug = ?',
      slug,
    );
    if (!row) throw ApiError.notFound('Snippet not found.');
    app.db.run('UPDATE snippets SET views = views + 1 WHERE slug = ?', slug);
    return { data: { ...row, views: row.views + 1 } };
  });

  app.get('/me/snippets', async (req) => {
    const user = requireUser(req);
    return {
      data: app.db.all<{ slug: string; title: string; created_at: string }>(
        'SELECT slug, title, created_at FROM snippets WHERE author_id = ? ORDER BY created_at DESC LIMIT 100',
        user.id,
      ),
    };
  });
};

function recordJob(db: any, userId: string | null, source: string, result: RunResult): string {
  const id = newId();
  const now = nowIso();
  db.run(
    `INSERT INTO playground_jobs (id, user_id, source, status, stdout, stderr, diagnostics, exit_code,
       duration_ms, truncated, created_at, finished_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    source.slice(0, 64 * 1024),
    result.status,
    result.stdout,
    result.stderr,
    JSON.stringify(result.diagnostics),
    result.exitCode,
    result.durationMs,
    result.truncated ? 1 : 0,
    now,
    now,
  );
  return id;
}
