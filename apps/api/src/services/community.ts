import { nowIso, type Db } from '../db/index.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { renderMarkdown } from '../lib/markdown.js';
import { audit } from './audit.js';
import type { PublicUser } from './auth.js';

export const CATEGORIES = ['questions', 'general', 'bugs', 'features', 'showcase'] as const;
export type Category = (typeof CATEGORIES)[number];

export const REACTIONS = ['like', 'insightful', 'thanks'] as const;

export interface DiscussionRow {
  id: string;
  user_id: string;
  title: string;
  body: string;
  category: string;
  tags: string;
  status: 'open' | 'answered' | 'closed';
  views: number;
  pinned: number;
  locked: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommentRow {
  id: string;
  discussion_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorRef {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
}

function author(db: Db, userId: string): AuthorRef {
  const row = db.get<{ username: string; display_name: string | null; avatar_url: string | null; role: string }>(
    'SELECT username, display_name, avatar_url, role FROM users WHERE id = ?',
    userId,
  );
  return {
    username: row?.username ?? 'deleted',
    displayName: row?.display_name ?? null,
    avatarUrl: row?.avatar_url ?? null,
    role: row?.role ?? 'user',
  };
}

function reactionsFor(db: Db, targetType: string, targetIds: string[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (targetIds.length === 0) return out;
  const placeholders = targetIds.map(() => '?').join(',');
  const rows = db.all<{ target_id: string; kind: string; n: number }>(
    `SELECT target_id, kind, COUNT(*) AS n FROM reactions
     WHERE target_type = ? AND target_id IN (${placeholders}) GROUP BY target_id, kind`,
    targetType,
    ...targetIds,
  );
  for (const row of rows) {
    out[row.target_id] ??= {};
    out[row.target_id]![row.kind] = Number(row.n);
  }
  return out;
}

export function discussionSummary(db: Db, row: DiscussionRow) {
  const counts = db.get<{ n: number }>(
    'SELECT COUNT(*) AS n FROM comments WHERE discussion_id = ? AND deleted_at IS NULL',
    row.id,
  );
  const reactions = reactionsFor(db, 'discussion', [row.id])[row.id] ?? {};
  return {
    id: row.id,
    title: row.title,
    excerpt: row.body.slice(0, 240),
    category: row.category,
    tags: JSON.parse(row.tags) as string[],
    status: row.status,
    views: row.views,
    pinned: Boolean(row.pinned),
    locked: Boolean(row.locked),
    author: author(db, row.user_id),
    commentCount: Number(counts?.n ?? 0),
    reactions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ListDiscussionsOptions {
  q?: string;
  category?: string;
  tag?: string;
  status?: string;
  author?: string;
  sort?: 'recent' | 'active' | 'unanswered' | 'top';
  limit: number;
  offset: number;
  includeDeleted?: boolean;
}

export function listDiscussions(db: Db, opts: ListDiscussionsOptions) {
  const where = ['d.deleted_at IS NULL'];
  const params: (string | number)[] = [];
  if (opts.q) {
    const terms = opts.q
      .split(/\s+/)
      .map((t) => t.replace(/["'*^:()-]/g, '').trim())
      .filter(Boolean)
      .slice(0, 8);
    if (terms.length) {
      where.push('d.rowid IN (SELECT rowid FROM discussions_fts WHERE discussions_fts MATCH ?)');
      params.push(terms.map((t) => `"${t}"*`).join(' AND '));
    }
  }
  if (opts.category) {
    where.push('d.category = ?');
    params.push(opts.category);
  }
  if (opts.status) {
    where.push('d.status = ?');
    params.push(opts.status);
  }
  if (opts.tag) {
    where.push('d.tags LIKE ?');
    params.push(`%"${opts.tag}"%`);
  }
  if (opts.author) {
    where.push('u.username = ?');
    params.push(opts.author.toLowerCase());
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const base = `FROM discussions d JOIN users u ON u.id = d.user_id ${whereSql}`;

  const total = Number(db.get<{ n: number }>(`SELECT COUNT(*) AS n ${base}`, ...params)?.n ?? 0);
  const order =
    opts.sort === 'top'
      ? 'pinned DESC, (SELECT COUNT(*) FROM comments c WHERE c.discussion_id = d.id) DESC, d.created_at DESC'
      : opts.sort === 'unanswered'
        ? 'pinned DESC, (SELECT COUNT(*) FROM comments c WHERE c.discussion_id = d.id) ASC, d.created_at DESC'
        : opts.sort === 'active'
          ? 'pinned DESC, d.updated_at DESC'
          : 'pinned DESC, d.created_at DESC';
  const rows = db.all<DiscussionRow>(
    `SELECT d.* ${base} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...params,
    opts.limit,
    opts.offset,
  );
  return { rows, total };
}

export function commentTree(db: Db, discussionId: string) {
  const rows = db.all<CommentRow>(
    'SELECT * FROM comments WHERE discussion_id = ? ORDER BY created_at ASC',
    discussionId,
  );
  const reactions = reactionsFor(db, 'comment', rows.map((r) => r.id));
  const nodes = new Map<string, any>();
  const roots: any[] = [];
  for (const row of rows) {
    const node = {
      id: row.id,
      body: row.deleted_at ? '' : row.body,
      bodyHtml: row.deleted_at ? null : renderMarkdown(row.body),
      deleted: Boolean(row.deleted_at),
      author: row.deleted_at ? null : author(db, row.user_id),
      reactions: reactions[row.id] ?? {},
      parentId: row.parent_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      replies: [] as any[],
    };
    nodes.set(row.id, node);
  }
  for (const row of rows) {
    const node = nodes.get(row.id)!;
    const parent = row.parent_id ? nodes.get(row.parent_id) : null;
    if (parent) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

export function getDiscussion(db: Db, id: string, opts: { countView?: boolean } = {}) {
  const row = db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', id);
  if (!row) return null;
  if (row.deleted_at) {
    const user = null;
    void user;
    return { deleted: true as const, id: row.id };
  }
  if (opts.countView) db.run('UPDATE discussions SET views = views + 1 WHERE id = ?', id);
  return {
    deleted: false as const,
    ...discussionSummary(db, row),
    bodyHtml: renderMarkdown(row.body),
    body: row.body,
    comments: commentTree(db, id),
  };
}

export function createDiscussion(
  db: Db,
  user: PublicUser,
  input: { title: string; body: string; category: string; tags: string[] },
  ipHash?: string | null,
): DiscussionRow {
  if (!CATEGORIES.includes(input.category as Category)) {
    throw ApiError.validation(`'category' must be one of: ${CATEGORIES.join(', ')}`, { field: 'category' });
  }
  const id = newId();
  const now = nowIso();
  db.run(
    `INSERT INTO discussions (id, user_id, title, body, category, tags, status, views, pinned, locked, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', 0, 0, 0, ?, ?)`,
    id,
    user.id,
    input.title,
    input.body,
    input.category,
    JSON.stringify(input.tags),
    now,
    now,
  );
  audit(db, { actorId: user.id, action: 'discussion.create', targetType: 'discussion', targetId: id, ipHash });
  return db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', id)!;
}

export function updateDiscussion(
  db: Db,
  user: PublicUser,
  id: string,
  patch: { title?: string; body?: string; category?: string; tags?: string[]; status?: string; pinned?: boolean; locked?: boolean },
): DiscussionRow {
  const row = db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', id);
  if (!row || row.deleted_at) throw ApiError.notFound('Discussion not found.');
  const isModerator = user.role === 'moderator' || user.role === 'admin';
  const isAuthor = row.user_id === user.id;
  if (!isAuthor && !isModerator) throw ApiError.forbidden();

  const moderationOnly = patch.status !== undefined || patch.pinned !== undefined || patch.locked !== undefined;
  if (moderationOnly && !isModerator) throw ApiError.forbidden('Only moderators can change status, pinning or locking.');

  if (patch.title !== undefined) db.run('UPDATE discussions SET title = ? WHERE id = ?', patch.title, id);
  if (patch.body !== undefined) db.run('UPDATE discussions SET body = ? WHERE id = ?', patch.body, id);
  if (patch.category !== undefined) {
    if (!CATEGORIES.includes(patch.category as Category)) throw ApiError.validation('Invalid category.', { field: 'category' });
    db.run('UPDATE discussions SET category = ? WHERE id = ?', patch.category, id);
  }
  if (patch.tags !== undefined) db.run('UPDATE discussions SET tags = ? WHERE id = ?', JSON.stringify(patch.tags), id);
  if (patch.status !== undefined) db.run('UPDATE discussions SET status = ? WHERE id = ?', patch.status, id);
  if (patch.pinned !== undefined) db.run('UPDATE discussions SET pinned = ? WHERE id = ?', patch.pinned ? 1 : 0, id);
  if (patch.locked !== undefined) db.run('UPDATE discussions SET locked = ? WHERE id = ?', patch.locked ? 1 : 0, id);
  db.run('UPDATE discussions SET updated_at = ? WHERE id = ?', nowIso(), id);
  if (isModerator) {
    audit(db, { actorId: user.id, action: 'discussion.update', targetType: 'discussion', targetId: id, metadata: patch });
  }
  return db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', id)!;
}

export function softDeleteDiscussion(db: Db, user: PublicUser, id: string): void {
  const row = db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', id);
  if (!row || row.deleted_at) throw ApiError.notFound('Discussion not found.');
  const isModerator = user.role === 'moderator' || user.role === 'admin';
  if (row.user_id !== user.id && !isModerator) throw ApiError.forbidden();
  db.run('UPDATE discussions SET deleted_at = ?, deleted_by = ? WHERE id = ?', nowIso(), user.id, id);
  audit(db, { actorId: user.id, action: 'discussion.delete', targetType: 'discussion', targetId: id });
}

export function createComment(
  db: Db,
  user: PublicUser,
  discussionId: string,
  input: { body: string; parentId?: string | null },
  ipHash?: string | null,
): CommentRow {
  const discussion = db.get<DiscussionRow>('SELECT * FROM discussions WHERE id = ?', discussionId);
  if (!discussion || discussion.deleted_at) throw ApiError.notFound('Discussion not found.');
  if (discussion.locked) throw ApiError.forbidden('This discussion is locked.');
  if (input.parentId) {
    const parent = db.get<CommentRow>('SELECT * FROM comments WHERE id = ? AND discussion_id = ?', input.parentId, discussionId);
    if (!parent) throw ApiError.validation('Parent comment not found.', { field: 'parentId' });
  }
  const id = newId();
  const now = nowIso();
  db.run(
    `INSERT INTO comments (id, discussion_id, user_id, parent_id, body, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    discussionId,
    user.id,
    input.parentId ?? null,
    input.body,
    now,
    now,
  );
  db.run('UPDATE discussions SET updated_at = ? WHERE id = ?', now, discussionId);
  if (discussion.user_id !== user.id) {
    db.run(
      'INSERT INTO notifications (id, user_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)',
      newId(),
      discussion.user_id,
      'comment',
      JSON.stringify({ discussionId, commentId: id, by: user.username }),
      now,
    );
  }
  audit(db, { actorId: user.id, action: 'comment.create', targetType: 'comment', targetId: id, ipHash });
  return db.get<CommentRow>('SELECT * FROM comments WHERE id = ?', id)!;
}

export function softDeleteComment(db: Db, user: PublicUser, id: string): void {
  const row = db.get<CommentRow>('SELECT * FROM comments WHERE id = ?', id);
  if (!row || row.deleted_at) throw ApiError.notFound('Comment not found.');
  const isModerator = user.role === 'moderator' || user.role === 'admin';
  if (row.user_id !== user.id && !isModerator) throw ApiError.forbidden();
  db.run('UPDATE comments SET deleted_at = ?, deleted_by = ? WHERE id = ?', nowIso(), user.id, id);
  audit(db, { actorId: user.id, action: 'comment.delete', targetType: 'comment', targetId: id });
}

export function toggleReaction(
  db: Db,
  user: PublicUser,
  targetType: 'discussion' | 'comment' | 'project',
  targetId: string,
  kind: string,
): { active: boolean; counts: Record<string, number> } {
  if (!REACTIONS.includes(kind as (typeof REACTIONS)[number])) {
    throw ApiError.validation(`'kind' must be one of: ${REACTIONS.join(', ')}`, { field: 'kind' });
  }
  const table = targetType === 'discussion' ? 'discussions' : targetType === 'comment' ? 'comments' : 'projects';
  const exists = db.get(`SELECT 1 AS ok FROM ${table} WHERE id = ?`, targetId);
  if (!exists) throw ApiError.notFound('Reaction target not found.');

  const existing = db.get<{ id: string }>(
    'SELECT id FROM reactions WHERE user_id = ? AND target_type = ? AND target_id = ? AND kind = ?',
    user.id,
    targetType,
    targetId,
    kind,
  );
  if (existing) db.run('DELETE FROM reactions WHERE id = ?', existing.id);
  else
    db.run(
      'INSERT INTO reactions (id, user_id, target_type, target_id, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      newId(),
      user.id,
      targetType,
      targetId,
      kind,
      nowIso(),
    );
  return { active: !existing, counts: reactionsFor(db, targetType, [targetId])[targetId] ?? {} };
}

export function createReport(
  db: Db,
  user: PublicUser | null,
  input: { targetType: string; targetId: string; reason: string; details?: string | null },
  ipHash?: string | null,
): { id: string } {
  const allowed = ['package', 'package_version', 'discussion', 'comment', 'project', 'user'];
  if (!allowed.includes(input.targetType)) {
    throw ApiError.validation(`'targetType' must be one of: ${allowed.join(', ')}`, { field: 'targetType' });
  }
  if (user) {
    const recent = db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ? AND created_at > ?',
      user.id,
      new Date(Date.now() - 3_600_000).toISOString(),
    );
    if (Number(recent?.n ?? 0) >= 5) throw ApiError.tooMany('Too many reports in the last hour.');
  }
  const id = newId();
  db.run(
    `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    id,
    user?.id ?? null,
    input.targetType,
    input.targetId,
    input.reason.slice(0, 200),
    input.details?.slice(0, 4000) ?? null,
    nowIso(),
  );
  audit(db, {
    actorId: user?.id ?? null,
    action: 'report.create',
    targetType: input.targetType,
    targetId: input.targetId,
    metadata: { reason: input.reason },
    ipHash,
  });
  return { id };
}

export function listNotifications(db: Db, userId: string, limit = 30) {
  return db.all<{ id: string; kind: string; payload: string; read_at: string | null; created_at: string }>(
    'SELECT id, kind, payload, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
    userId,
    limit,
  ).map((n) => ({
    id: n.id,
    kind: n.kind,
    payload: JSON.parse(n.payload),
    read: Boolean(n.read_at),
    createdAt: n.created_at,
  }));
}

export function markNotificationsRead(db: Db, userId: string, id?: string): void {
  if (id) db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', nowIso(), id, userId);
  else db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', nowIso(), userId);
}
