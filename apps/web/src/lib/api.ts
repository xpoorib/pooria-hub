/** Typed client for the POORIA Hub API. One place for CSRF, errors and JSON. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

let csrfToken: string | null = null;
export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  formData?: FormData;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json' };
  let body: BodyInit | undefined;

  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken;

  const response = await fetch(path, { method, headers, body, credentials: 'same-origin', signal: options.signal });
  const text = await response.text();
  let payload: any = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }
  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new ApiError(
      response.status,
      error.code ?? 'http_error',
      error.message ?? `Request failed with ${response.status}`,
      error.details,
    );
  }
  return payload as T;
}

export interface Pagination {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

export interface PackageSummary {
  name: string;
  description: string;
  latest: string | null;
  versionCount: number;
  downloads: number;
  keywords: string[];
  categories: string[];
  repository: string | null;
  homepage: string | null;
  license: string | null;
  deprecated: boolean;
  deprecationMessage: string | null;
  official: boolean;
  featured: boolean;
  updatedAt: string;
  owner: string;
}

export interface PackageVersion {
  version: string;
  sha256: string;
  sizeBytes: number;
  dependencies: Record<string, string>;
  pooria: string | null;
  publishedAt: string;
  yanked: boolean;
  downloads: number;
  manifest: Record<string, unknown>;
}

export interface PackageDetail extends PackageSummary {
  readmeHtml: string | null;
  readmeMarkdown: string | null;
  versions: PackageVersion[];
  owners: { username: string; role: string }[];
}

export interface Diagnostic {
  line: number | null;
  column: number | null;
  severity: 'error' | 'warning' | 'note';
  message: string;
  raw: string;
}

export interface RunResult {
  status: 'succeeded' | 'failed' | 'timeout' | 'error' | 'blocked';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  diagnostics: Diagnostic[];
  isolation: string;
  jobId?: string;
  message?: string;
}

export interface PlaygroundStatus {
  enabled: boolean;
  isolation: string;
  runtime: string | null;
  limits: {
    timeoutMs: number;
    memoryMb: number;
    cpuSeconds: number;
    maxOutputBytes: number;
    maxSourceBytes: number;
    maxConcurrent: number;
    blockedModules: string[];
  };
}

export interface ExampleMeta {
  slug: string;
  title: string;
  description: string;
}

export interface Author {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role?: string;
}

export interface DiscussionSummary {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  status: 'open' | 'answered' | 'closed';
  views: number;
  pinned: boolean;
  locked: boolean;
  author: Author;
  commentCount: number;
  reactions: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface CommentNode {
  id: string;
  body: string;
  bodyHtml: string | null;
  deleted: boolean;
  author: Author | null;
  reactions: Record<string, number>;
  parentId: string | null;
  createdAt: string;
  replies: CommentNode[];
}

export interface DiscussionDetail extends DiscussionSummary {
  body: string;
  bodyHtml: string;
  comments: CommentNode[];
  deleted?: boolean;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  description: string;
  repoUrl: string | null;
  homepage: string | null;
  screenshots: string[];
  technologies: string[];
  tags: string[];
  pooriaVersion: string | null;
  featured: boolean;
  status: string;
  author: Author;
  reactions: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface LessonSummary {
  slug: string;
  track: 'beginner' | 'intermediate';
  position: number;
  title: string;
  summary: string;
  minutes: number;
  status: 'stable' | 'experimental';
  completed: boolean;
  started: boolean;
  attempts: number;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
}

export interface QuizResult {
  score: number;
  total: number;
  answers: number[];
  submittedAt: string;
}

export interface QuizGrade {
  score: number;
  total: number;
  passed: boolean;
  results: { id: string; correct: boolean; correctIndex: number; explanation: string }[];
}

export interface SnippetSummary {
  slug: string;
  title: string;
  author: string | null;
  views: number;
  createdAt: string;
  expiresAt: string | null;
  preview: string;
}

export interface NotificationItem {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

export interface LessonDetail extends Omit<LessonSummary, 'completed' | 'started' | 'attempts'> {
  content: string;
  contentHtml: string;
  starterCode: string;
  exercise: string;
  expectedOutput: string | null;
  solution: string | null;
  quiz: QuizQuestion[];
  quizResult: QuizResult | null;
  progress: { status: string; attempts: number; lastCode: string | null };
}

export interface DocNavItem {
  slug: string;
  title: string;
  group: string;
  summary: string;
}

export interface DocPage extends DocNavItem {
  version?: string;
  html: string;
  markdown: string;
  headings: { id: string; text: string; level: number }[];
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string | null;
  role: string;
  bio: string | null;
  website: string | null;
  github: string | null;
  avatarUrl: string | null;
  createdAt: string;
  email?: string;
}

export interface SessionInfo {
  user: UserProfile | null;
  csrfToken: string;
  registrationOpen: boolean;
  githubOAuth: boolean;
}

export interface HomeData {
  featuredPackages: PackageSummary[];
  projects: Project[];
  discussions: DiscussionSummary[];
  latestRelease: {
    available: boolean;
    tag: string | null;
    name: string | null;
    publishedAt: string | null;
    url: string | null;
    body: string | null;
    assets: { name: string; size: number; url: string }[];
    error?: string;
  };
  repository: {
    available: boolean;
    repo: string;
    stars: number | null;
    forks: number | null;
    openIssues: number | null;
    description: string | null;
    url: string;
    error?: string;
  };
  playground: PlaygroundStatus;
  stats: Record<string, number>;
  generatedAt: string;
}

export const api = {
  session: () => request<{ data: SessionInfo }>('/api/v1/auth/session'),
  login: (identifier: string, password: string) =>
    request<{ data: { user: UserProfile; csrfToken: string } }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier, password },
    }),
  register: (input: { username: string; email: string; password: string; displayName?: string }) =>
    request<{ data: { user: UserProfile; csrfToken: string } }>('/api/v1/auth/register', { method: 'POST', body: input }),
  logout: () => request<{ data: { ok: boolean } }>('/api/v1/auth/logout', { method: 'POST' }),
  me: () => request<{ data: { user: UserProfile } }>('/api/v1/me'),
  updateMe: (input: Record<string, unknown>) =>
    request<{ data: { user: UserProfile } }>('/api/v1/me', { method: 'PATCH', body: input }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ data: { ok: boolean } }>('/api/v1/me/password', { method: 'POST', body: { currentPassword, newPassword } }),

  home: () => request<{ data: HomeData }>('/api/v1/home'),
  stats: () => request<{ data: Record<string, number> }>('/api/v1/stats'),
  ecosystem: () => request<{ data: { components: any[]; updatedAt: string } }>('/api/v1/ecosystem'),
  releases: () => request<{ data: { releases: any[]; available: boolean; note: string | null } }>('/api/v1/releases'),
  search: (q: string) => request<{ data: any }>(`/api/v1/search?q=${encodeURIComponent(q)}`),

  packages: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
    return request<{ data: PackageSummary[]; pagination: Pagination }>(`/api/v1/packages?${query.toString()}`);
  },
  packageCategories: () => request<{ data: { name: string; count: number }[] }>('/api/v1/packages/categories'),
  packageDetail: (name: string) => request<{ data: PackageDetail }>(`/api/v1/packages/${encodeURIComponent(name)}`),
  packageStats: (name: string) => request<{ data: any }>(`/api/v1/packages/${encodeURIComponent(name)}/stats`),
  myPackages: () => request<{ data: PackageSummary[] }>('/api/v1/me/packages'),
  publish: (file: File) => {
    const form = new FormData();
    form.append('archive', file);
    return request<{ data: { name: string; version: string; sha256: string; created: boolean } }>('/api/v1/packages/publish', {
      method: 'POST',
      formData: form,
    });
  },
  yank: (name: string, version: string, action: 'yank' | 'unyank') =>
    request<{ data: { ok: boolean } }>(
      `/api/v1/packages/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}/${action}`,
      { method: 'POST' },
    ),
  deprecate: (name: string, message: string | null) =>
    request<{ data: { ok: boolean } }>(`/api/v1/packages/${encodeURIComponent(name)}/deprecate`, {
      method: 'POST',
      body: { message },
    }),
  addOwner: (name: string, username: string) =>
    request<{ data: { ok: boolean } }>(`/api/v1/packages/${encodeURIComponent(name)}/owners`, {
      method: 'POST',
      body: { username },
    }),
  verifyPackage: (name: string) =>
    request<{ data: { ok: boolean; results: any[] } }>(`/api/v1/packages/${encodeURIComponent(name)}/verify`, { method: 'POST' }),

  playgroundStatus: () => request<{ data: PlaygroundStatus }>('/api/v1/playground/status'),
  examples: () => request<{ data: ExampleMeta[] }>('/api/v1/playground/examples'),
  example: (slug: string) => request<{ data: ExampleMeta & { code: string } }>(`/api/v1/playground/examples/${slug}`),
  run: (source: string) => request<{ data: RunResult }>('/api/v1/playground/run', { method: 'POST', body: { source } }),
  createSnippet: (title: string, source: string) =>
    request<{ data: { slug: string; url: string; expiresAt: string } }>('/api/v1/snippets', {
      method: 'POST',
      body: { title, source },
    }),
  snippet: (slug: string) => request<{ data: { slug: string; title: string; source: string; expiresAt: string } }>(`/api/v1/snippets/${slug}`),

  discussions: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
    return request<{ data: DiscussionSummary[]; pagination: Pagination }>(`/api/v1/discussions?${query.toString()}`);
  },
  discussionCategories: () => request<{ data: { name: string; count: number }[] }>('/api/v1/discussions/categories'),
  discussion: (id: string) => request<{ data: DiscussionDetail }>(`/api/v1/discussions/${id}`),
  createDiscussion: (input: { title: string; body: string; category: string; tags: string[] }) =>
    request<{ data: DiscussionSummary }>('/api/v1/discussions', { method: 'POST', body: input }),
  updateDiscussion: (id: string, patch: Record<string, unknown>) =>
    request<{ data: DiscussionSummary }>(`/api/v1/discussions/${id}`, { method: 'PATCH', body: patch }),
  deleteDiscussion: (id: string) =>
    request<{ data: { ok: boolean } }>(`/api/v1/discussions/${id}`, { method: 'DELETE' }),
  deleteComment: (id: string) =>
    request<{ data: { ok: boolean } }>(`/api/v1/comments/${id}`, { method: 'DELETE' }),
  createComment: (id: string, body: string, parentId?: string) =>
    request<{ data: { id: string } }>(`/api/v1/discussions/${id}/comments`, { method: 'POST', body: { body, parentId } }),
  react: (targetType: string, targetId: string, kind: string) =>
    request<{ data: { active: boolean; counts: Record<string, number> } }>('/api/v1/reactions', {
      method: 'POST',
      body: { targetType, targetId, kind },
    }),
  report: (input: { targetType: string; targetId: string; reason: string; details?: string }) =>
    request<{ data: { id: string } }>('/api/v1/reports', { method: 'POST', body: input }),
  notifications: () => request<{ data: NotificationItem[] }>('/api/v1/notifications'),
  markNotificationsRead: (id?: string) =>
    request<{ data: { ok: boolean } }>('/api/v1/notifications/read', { method: 'POST', body: id ? { id } : {} }),

  projects: (params: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
    return request<{ data: Project[]; pagination: Pagination }>(`/api/v1/projects?${query.toString()}`);
  },
  project: (slug: string) => request<{ data: Project }>(`/api/v1/projects/${encodeURIComponent(slug)}`),
  createProject: (input: Record<string, unknown>) =>
    request<{ data: Project }>('/api/v1/projects', { method: 'POST', body: input }),

  lessons: (track?: string) => request<{ data: LessonSummary[] }>(`/api/v1/learn/lessons${track ? `?track=${track}` : ''}`),
  lesson: (slug: string) => request<{ data: LessonDetail }>(`/api/v1/learn/lessons/${slug}`),
  runLesson: (slug: string, code: string) =>
    request<{ data: { passed: boolean; expectedOutput: string | null; result: RunResult } }>(
      `/api/v1/learn/lessons/${slug}/run`,
      { method: 'POST', body: { code } },
    ),
  submitQuiz: (slug: string, answers: number[]) =>
    request<{ data: QuizGrade }>(`/api/v1/learn/lessons/${slug}/quiz`, { method: 'POST', body: { answers } }),
  snippets: () => request<{ data: SnippetSummary[] }>('/api/v1/snippets?limit=50'),
  progress: () => request<{ data: { tracks: { track: string; total: number; completed: number }[]; lessons: LessonSummary[] } }>(
    '/api/v1/learn/progress',
  ),

  docs: () => request<{ data: { version: string; versions: string[]; pages: DocNavItem[] } }>('/api/v1/docs'),
  doc: (slug: string, version?: string) =>
    request<{ data: DocPage }>(`/api/v1/docs/${slug}${version ? `?version=${encodeURIComponent(version)}` : ''}`),

  profile: (username: string) => request<{ data: { profile: UserProfile; packages: PackageSummary[]; projects: Project[]; discussions: DiscussionSummary[] } }>(`/api/v1/users/${username}`),

  admin: {
    stats: () => request<{ data: Record<string, number> }>('/api/v1/admin/stats'),
    reports: (status = 'open') => request<{ data: any[] }>(`/api/v1/admin/reports?status=${status}`),
    resolveReport: (id: string, status: 'resolved' | 'dismissed', note?: string) =>
      request<{ data: { ok: boolean } }>(`/api/v1/admin/reports/${id}/resolve`, { method: 'POST', body: { status, note } }),
    users: () => request<{ data: any[] }>('/api/v1/admin/users'),
    setUserDisabled: (id: string, disabled: boolean) =>
      request<{ data: { ok: boolean } }>(`/api/v1/admin/users/${id}/status`, { method: 'POST', body: { disabled } }),
    featurePackage: (name: string, featured: boolean) =>
      request<{ data: { ok: boolean } }>(`/api/v1/admin/packages/${encodeURIComponent(name)}/feature`, {
        method: 'POST',
        body: { featured },
      }),
    audit: () => request<{ data: any[] }>('/api/v1/admin/audit'),
  },
};

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value > 9999 ? 'compact' : 'standard' }).format(value);
}

export function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function relativeTime(value: string): string {
  const date = new Date(value).getTime();
  const diff = Date.now() - date;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
