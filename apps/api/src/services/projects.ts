import { nowIso, type Db } from '../db/index.js';
import { ApiError } from '../lib/errors.js';
import { newId, slugify } from '../lib/ids.js';
import { likeContains } from '../lib/fts.js';
import { audit } from './audit.js';
import type { PublicUser } from './auth.js';

export interface ProjectRow {
  id: string;
  slug: string;
  user_id: string;
  name: string;
  description: string;
  repo_url: string | null;
  homepage: string | null;
  screenshots: string;
  technologies: string;
  tags: string;
  pooria_version: string | null;
  featured: number;
  status: 'published' | 'hidden';
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapProject(db: Db, row: ProjectRow) {
  const author = db.get<{ username: string; display_name: string | null; avatar_url: string | null }>(
    'SELECT username, display_name, avatar_url FROM users WHERE id = ?',
    row.user_id,
  );
  const reactionRows = db.all<{ kind: string; n: number }>(
    `SELECT kind, COUNT(*) AS n FROM reactions WHERE target_type = 'project' AND target_id = ? GROUP BY kind`,
    row.id,
  );
  const reactionCounts: Record<string, number> = {};
  for (const r of reactionRows) reactionCounts[r.kind] = Number(r.n);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    repoUrl: row.repo_url,
    homepage: row.homepage,
    screenshots: JSON.parse(row.screenshots) as string[],
    technologies: JSON.parse(row.technologies) as string[],
    tags: JSON.parse(row.tags) as string[],
    pooriaVersion: row.pooria_version,
    featured: Boolean(row.featured),
    status: row.status,
    author: {
      username: author?.username ?? 'unknown',
      displayName: author?.display_name ?? null,
      avatarUrl: author?.avatar_url ?? null,
    },
    reactions: reactionCounts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listProjects(
  db: Db,
  opts: { q?: string; tag?: string; technology?: string; featured?: boolean; author?: string; sort?: string; limit: number; offset: number },
) {
  const where = ["p.deleted_at IS NULL", "p.status = 'published'"];
  const params: (string | number)[] = [];
  if (opts.q) {
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')");
    params.push(likeContains(opts.q), likeContains(opts.q));
  }
  if (opts.tag) {
    where.push('p.tags LIKE ?');
    params.push(`%"${opts.tag}"%`);
  }
  if (opts.technology) {
    where.push('p.technologies LIKE ?');
    params.push(`%"${opts.technology}"%`);
  }
  if (opts.featured) where.push('p.featured = 1');
  if (opts.author) {
    where.push('u.username = ?');
    params.push(opts.author.toLowerCase());
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const base = `FROM projects p JOIN users u ON u.id = p.user_id ${whereSql}`;
  const total = Number(db.get<{ n: number }>(`SELECT COUNT(*) AS n ${base}`, ...params)?.n ?? 0);
  const order = opts.sort === 'name' ? 'p.name ASC' : opts.sort === 'oldest' ? 'p.created_at ASC' : 'p.featured DESC, p.created_at DESC';
  const rows = db.all<ProjectRow>(`SELECT p.* ${base} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, opts.limit, opts.offset);
  return { items: rows.map((r) => mapProject(db, r)), total };
}

export function getProject(db: Db, slugOrId: string) {
  const row = db.get<ProjectRow>(
    'SELECT * FROM projects WHERE (slug = ? OR id = ?) AND deleted_at IS NULL',
    slugOrId,
    slugOrId,
  );
  if (!row) return null;
  return mapProject(db, row);
}

export function createProject(db: Db, user: PublicUser, input: Record<string, any>): ProjectRow {
  const slugBase = slugify(input.name);
  let slug = slugBase;
  for (let i = 2; db.get('SELECT 1 AS ok FROM projects WHERE slug = ?', slug); i++) slug = `${slugBase}-${i}`;
  const id = newId();
  const now = nowIso();
  db.run(
    `INSERT INTO projects (id, slug, user_id, name, description, repo_url, homepage, screenshots,
       technologies, tags, pooria_version, featured, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'published', ?, ?)`,
    id,
    slug,
    user.id,
    input.name,
    input.description,
    input.repoUrl ?? null,
    input.homepage ?? null,
    JSON.stringify(input.screenshots ?? []),
    JSON.stringify(input.technologies ?? []),
    JSON.stringify(input.tags ?? []),
    input.pooriaVersion ?? null,
    now,
    now,
  );
  audit(db, { actorId: user.id, action: 'project.create', targetType: 'project', targetId: id });
  return db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!;
}

export function updateProject(db: Db, user: PublicUser, id: string, input: Record<string, any>): ProjectRow {
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', id);
  if (!row) throw ApiError.notFound('Project not found.');
  const isModerator = user.role === 'moderator' || user.role === 'admin';
  if (row.user_id !== user.id && !isModerator) throw ApiError.forbidden();

  const fields: string[] = [];
  const params: (string | number | null)[] = [];
  const set = (column: string, value: string | number | null) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (input.repoUrl !== undefined) set('repo_url', input.repoUrl);
  if (input.homepage !== undefined) set('homepage', input.homepage);
  if (input.screenshots !== undefined) set('screenshots', JSON.stringify(input.screenshots));
  if (input.technologies !== undefined) set('technologies', JSON.stringify(input.technologies));
  if (input.tags !== undefined) set('tags', JSON.stringify(input.tags));
  if (input.pooriaVersion !== undefined) set('pooria_version', input.pooriaVersion);
  if (input.status !== undefined && isModerator) set('status', input.status);
  if (input.featured !== undefined && isModerator) set('featured', input.featured ? 1 : 0);
  if (fields.length === 0) return row;
  set('updated_at', nowIso());
  db.run(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`, ...params, id);
  return db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!;
}

export function deleteProject(db: Db, user: PublicUser, id: string): void {
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id);
  if (!row || row.deleted_at) throw ApiError.notFound('Project not found.');
  const isModerator = user.role === 'moderator' || user.role === 'admin';
  if (row.user_id !== user.id && !isModerator) throw ApiError.forbidden();
  db.run('UPDATE projects SET deleted_at = ?, status = ? WHERE id = ?', nowIso(), 'hidden', id);
  audit(db, { actorId: user.id, action: 'project.delete', targetType: 'project', targetId: id });
}
