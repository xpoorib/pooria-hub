import type { Db } from '../db/index.js';
import type { DocStore } from './docs.js';
import { likeContains } from '../lib/fts.js';
import { listPackages, summarizePackage } from './packages.js';
import { listDiscussions, discussionSummary } from './community.js';
import { listProjects } from './projects.js';

export interface SearchResults {
  query: string;
  packages: unknown[];
  discussions: unknown[];
  projects: unknown[];
  docs: { slug: string; title: string; excerpt: string }[];
  lessons: { slug: string; title: string; summary: string; track: string }[];
  total: number;
}

/** One query across every searchable surface, each capped to stay responsive. */
export function globalSearch(db: Db, docs: DocStore, query: string, limit = 5): SearchResults {
  // Deprecated packages stay in the global results (flagged as deprecated) so
  // that users looking for a retired name still find its migration guidance.
  const packages = listPackages(db, {
    q: query,
    limit,
    offset: 0,
    sort: 'relevance',
    includeDeprecated: true,
  }).items.map((row) => summarizePackage(db, row));
  const discussions = listDiscussions(db, { q: query, limit, offset: 0, sort: 'recent' }).rows.map((row) =>
    discussionSummary(db, row),
  );
  const projects = listProjects(db, { q: query, limit, offset: 0 }).items;
  const docHits = docs.search(query, limit);
  const lessons = db
    .all<{ slug: string; title: string; summary: string; track: string }>(
      `SELECT slug, title, summary, track FROM lessons
       WHERE title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\'
       ORDER BY track, position LIMIT ?`,
      likeContains(query),
      likeContains(query),
      likeContains(query),
      limit,
    )
    .map((row) => ({ slug: row.slug, title: row.title, summary: row.summary, track: row.track }));
  return {
    query,
    packages,
    discussions,
    projects,
    docs: docHits,
    lessons,
    total: packages.length + discussions.length + projects.length + docHits.length + lessons.length,
  };
}
