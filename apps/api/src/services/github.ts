/**
 * GitHub integration with explicit degradability: every value returned is
 * fetched from the GitHub API (optionally authenticated) and cached for a short
 * window. When the API is unreachable the response says `available: false` —
 * the UI never invents stars, downloads or release numbers.
 */
import type { Db } from '../db/index.js';
import type { Config } from '../config.js';
import { nowIso } from '../db/index.js';

export interface RepoSummary {
  available: boolean;
  repo: string;
  stars: number | null;
  forks: number | null;
  openIssues: number | null;
  language: string | null;
  description: string | null;
  url: string;
  fetchedAt: string | null;
  error?: string;
}

export interface ReleaseSummary {
  available: boolean;
  tag: string | null;
  name: string | null;
  publishedAt: string | null;
  url: string | null;
  prerelease: boolean | null;
  body: string | null;
  assets: { name: string; size: number; url: string }[];
  fetchedAt: string | null;
  error?: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;

async function cachedFetch<T>(db: Db, key: string, url: string, cfg: Config, map: (json: any) => T): Promise<T | null> {
  const cached = db.get<{ payload: string; fetched_at: string }>(
    'SELECT payload, fetched_at FROM github_cache WHERE key = ?',
    key,
  );
  const fresh = cached && Date.now() - Date.parse(cached.fetched_at) < CACHE_TTL_MS;
  if (fresh) {
    try {
      return JSON.parse(cached.payload) as T;
    } catch {
      /* refetch */
    }
  }
  try {
    const headers: Record<string, string> = {
      accept: 'application/vnd.github+json',
      'user-agent': 'pooria-hub/0.1',
      'x-github-api-version': '2022-11-28',
    };
    if (cfg.github.token) headers.authorization = `Bearer ${cfg.github.token}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);
    if (!response.ok) throw new Error(`GitHub responded ${response.status}`);
    const json = await response.json();
    const mapped = map(json);
    db.run(
      `INSERT INTO github_cache (key, payload, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
      key,
      JSON.stringify(mapped),
      nowIso(),
    );
    return mapped;
  } catch (error) {
    if (cached) {
      const stale = JSON.parse(cached.payload) as T;
      return stale;
    }
    void error;
    return null;
  }
}

export async function getRepoSummary(db: Db, cfg: Config): Promise<RepoSummary> {
  const repo = cfg.github.repo;
  const data = await cachedFetch(db, 'repo', `https://api.github.com/repos/${repo}`, cfg, (json) => ({
    stars: json.stargazers_count as number,
    forks: json.forks_count as number,
    openIssues: json.open_issues_count as number,
    language: (json.language as string) ?? null,
    description: (json.description as string) ?? null,
    url: json.html_url as string,
  }));
  if (!data) {
    return {
      available: false,
      repo,
      stars: null,
      forks: null,
      openIssues: null,
      language: null,
      description: null,
      url: `https://github.com/${repo}`,
      fetchedAt: null,
      error: 'GitHub is unreachable from this server right now.',
    };
  }
  return { available: true, repo, ...data, fetchedAt: nowIso() };
}

export async function getLatestRelease(db: Db, cfg: Config): Promise<ReleaseSummary> {
  const repo = cfg.github.repo;
  const data = await cachedFetch(db, 'latest-release', `https://api.github.com/repos/${repo}/releases/latest`, cfg, (json) => ({
    tag: json.tag_name as string,
    name: (json.name as string) ?? null,
    publishedAt: (json.published_at as string) ?? null,
    url: (json.html_url as string) ?? null,
    prerelease: Boolean(json.prerelease),
    body: (json.body as string)?.slice(0, 20000) ?? null,
    assets: Array.isArray(json.assets)
      ? json.assets.map((a: any) => ({ name: a.name as string, size: Number(a.size), url: a.browser_download_url as string }))
      : [],
  }));
  if (!data) {
    return {
      available: false,
      tag: null,
      name: null,
      publishedAt: null,
      url: null,
      prerelease: null,
      body: null,
      assets: [],
      fetchedAt: null,
      error: 'GitHub is unreachable from this server right now.',
    };
  }
  return { available: true, ...data, fetchedAt: nowIso() };
}

export async function getReleases(db: Db, cfg: Config, limit = 10): Promise<ReleaseSummary[]> {
  const repo = cfg.github.repo;
  const data = await cachedFetch(db, `releases-${limit}`, `https://api.github.com/repos/${repo}/releases?per_page=${limit}`, cfg, (json) =>
    (json as any[]).map((release) => ({
      tag: release.tag_name as string,
      name: (release.name as string) ?? null,
      publishedAt: (release.published_at as string) ?? null,
      url: (release.html_url as string) ?? null,
      prerelease: Boolean(release.prerelease),
      body: (release.body as string)?.slice(0, 20000) ?? null,
      assets: Array.isArray(release.assets)
        ? release.assets.map((a: any) => ({ name: a.name as string, size: Number(a.size), url: a.browser_download_url as string }))
        : [],
    })),
  );
  if (!data) return [];
  return data.map((release) => ({ available: true, ...release, fetchedAt: nowIso() }));
}

export function githubOAuthConfigured(cfg: Config): boolean {
  return Boolean(cfg.github.oauthClientId && cfg.github.oauthClientSecret);
}

export function oauthAuthorizeUrl(cfg: Config, state: string): string {
  const params = new URLSearchParams({
    client_id: cfg.github.oauthClientId ?? '',
    redirect_uri: `${cfg.publicOrigin}/api/v1/auth/github/callback`,
    scope: 'read:user user:email',
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export async function exchangeOAuthCode(cfg: Config, code: string): Promise<{ login: string; id: number; email: string | null; avatar: string | null }> {
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: cfg.github.oauthClientId,
      client_secret: cfg.github.oauthClientSecret,
      code,
      redirect_uri: `${cfg.publicOrigin}/api/v1/auth/github/callback`,
    }),
  });
  if (!tokenResponse.ok) throw new Error(`GitHub token exchange failed (${tokenResponse.status})`);
  const tokenJson = (await tokenResponse.json()) as { access_token?: string; error?: string };
  if (!tokenJson.access_token) throw new Error(tokenJson.error ?? 'No access token returned.');
  const userResponse = await fetch('https://api.github.com/user', {
    headers: { authorization: `Bearer ${tokenJson.access_token}`, 'user-agent': 'pooria-hub' },
  });
  if (!userResponse.ok) throw new Error(`GitHub user lookup failed (${userResponse.status})`);
  const user = (await userResponse.json()) as { login: string; id: number; email: string | null; avatar_url: string | null };
  return { login: user.login, id: user.id, email: user.email, avatar: user.avatar_url };
}
