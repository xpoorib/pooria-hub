import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { openApiDocument } from '../src/openapi.js';
import { loadConfig } from '../src/config.js';
import { hashPassword } from '../src/lib/crypto.js';
import { newId } from '../src/lib/ids.js';
import { createZip, manifestFor, packageZip } from './helpers/zip.js';
import { sha256Hex } from '../src/lib/crypto.js';
import { loadLessonFiles, upsertLessons } from '../src/services/lessons.js';

const root = path.resolve(process.cwd(), '../..');
const por = path.join(root, 'vendor/pooria/por');
const hasPor = fs.existsSync(por);

let app: FastifyInstance;
let dataDir: string;
let cookie = '';
let csrf = '';
let otherCookie = '';
let otherCsrf = '';

function headers(extra: Record<string, string> = {}, withCsrf = true) {
  const out: Record<string, string> = { cookie, origin: 'http://localhost:5173', ...extra };
  if (withCsrf && csrf) out['x-csrf-token'] = csrf;
  return out;
}

async function createUser(username: string, password = 'CorrectHorse1!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: 'http://localhost:5173' },
    payload: { username, email: `${username}@example.test`, password },
  });
  const setCookie = response.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie].filter(Boolean) as string[];
  const session = cookies.find((value) => value.startsWith('ph_session='))!.split(';')[0]!;
  const csrfCookie = cookies.find((value) => value.startsWith('ph_csrf='))!.split(';')[0]!;
  return {
    id: response.json().data.user.id,
    cookie: `${session}; ${csrfCookie}`,
    csrf: decodeURIComponent(csrfCookie.split('=')[1]!),
    response,
  };
}

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-api-'));
  const base = loadConfig();
  app = await buildApp({
    config: {
      ...base,
      env: 'test',
      dataDir,
      publicOrigin: 'http://localhost:5173',
      logLevel: 'silent',
      playground: {
        ...base.playground,
        enabled: true,
        isolation: hasPor ? 'subprocess' : 'disabled',
        maxSourceBytes: 65536,
      },
      porBinary: hasPor ? por : null,
    } as any,
  });
  await app.ready();
  // Lessons ship as files; load them into the test database exactly as the seed does.
  upsertLessons(app.db, app.config, loadLessonFiles(app.config.repoRoot), { verify: false });

  const primary = await createUser('alice');
  cookie = primary.cookie;
  csrf = primary.csrf;
  const secondary = await createUser('bob');
  otherCookie = secondary.cookie;
  otherCsrf = secondary.csrf;
});

afterAll(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('meta endpoints', () => {
  it('reports health with the real runtime version', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.checks.database).toBe('ok');
    expect(['ok', 'missing']).toContain(body.checks.pooriaRuntime);
  });

  it('serves OpenAPI 3.1', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    expect(response.json().openapi).toBe('3.1.0');
    expect(response.json().paths['/packages/publish']).toBeTruthy();
  });

  it('returns homepage counters that are numbers, not fixtures', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/home' });
    const data = response.json().data;
    expect(typeof data.stats.packages).toBe('number');
    expect(Array.isArray(data.featuredPackages)).toBe(true);
    expect(data.repository.available === false || typeof data.repository.stars === 'number').toBe(true);
  });

  it('lists ecosystem components with explicit statuses', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/ecosystem' });
    const components = response.json().data.components;
    expect(components.length).toBeGreaterThan(5);
    for (const component of components) {
      expect(['available', 'experimental', 'planned', 'unavailable']).toContain(component.status);
    }
  });
});

describe('authentication', () => {
  it('issues a CSRF token to anonymous clients', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/session' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.csrfToken).toBeTruthy();
    expect(String(response.headers['set-cookie'])).toContain('ph_csrf=');
  });

  it('rejects weak passwords and reserved usernames', async () => {
    const weak = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: 'http://localhost:5173' },
      payload: { username: 'weakling', email: 'weak@example.test', password: 'short' },
    });
    expect(weak.statusCode).toBe(422);

    const reserved = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: 'http://localhost:5173' },
      payload: { username: 'admin', email: 'admin@example.test', password: 'CorrectHorse1!' },
    });
    expect(reserved.statusCode).toBe(422);
  });

  it('rejects duplicate usernames with 409', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: 'http://localhost:5173' },
      payload: { username: 'alice', email: 'other@example.test', password: 'CorrectHorse1!' },
    });
    expect(response.statusCode).toBe(409);
  });

  it('logs in and rejects a wrong password', async () => {
    const good = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:5173' },
      payload: { identifier: 'alice', password: 'CorrectHorse1!' },
    });
    expect(good.statusCode).toBe(200);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:5173' },
      payload: { identifier: 'alice', password: 'WrongPassword1!' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('invalid_credentials');
  });

  it('returns the current user for a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/me', headers: headers() });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.user.username).toBe('alice');
  });

  it('requires the CSRF header for cookie-authenticated writes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/discussions',
      headers: headers({}, false),
      payload: { title: 'A discussion without csrf', body: 'This request should be rejected by the csrf guard.', category: 'general' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('csrf_failed');
  });

  it('rejects foreign origins for writes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/discussions',
      headers: { ...headers(), origin: 'https://evil.example' },
      payload: { title: 'Cross site attempt', body: 'This should never be accepted.', category: 'general' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('origin_not_allowed');
  });

  it('revokes a session on logout', async () => {
    const session = await createUser('carol');
    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, origin: 'http://localhost:5173' },
    });
    expect(logout.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie: session.cookie } });
    expect(me.statusCode).toBe(401);
  });
});

describe('package registry', () => {
  const archive = packageZip('hello', '1.0.0', { readme: '# hello\n\nA test package.', deps: {} });
  let sha = '';

  it('rejects anonymous publishing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: { origin: 'http://localhost:5173', 'content-type': 'application/octet-stream' },
      payload: archive,
    });
    expect(response.statusCode).toBe(401);
  });

  it('rejects an archive without pooria.json', async () => {
    const bad = createZip([{ name: 'src/main.pooria', data: 'print("x").\n' }]);
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: bad,
    });
    expect(response.statusCode).toBe(400);
  });

  it('rejects a manifest that por would reject', async () => {
    const bad = createZip([{ name: 'pooria.json', data: JSON.stringify({ name: 'Bad Name', version: '1.0' }) }]);
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: bad,
    });
    expect(response.statusCode).toBe(400);
  });

  it('publishes a valid archive and records its checksum', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: archive,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json().data;
    expect(body.name).toBe('hello');
    expect(body.version).toBe('1.0.0');
    expect(body.sha256).toBe(sha256Hex(archive));
    sha = body.sha256;

    const stored = path.join(dataDir, 'packages/hello/hello-1.0.0.ppkg');
    expect(fs.existsSync(stored)).toBe(true);
    expect(sha256Hex(fs.readFileSync(stored))).toBe(sha);
  });

  it('rejects a duplicate version', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: archive,
    });
    expect(response.statusCode).toBe(409);
  });

  it('rejects publishing a name owned by another account', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: { cookie: otherCookie, 'x-csrf-token': otherCsrf, origin: 'http://localhost:5173', 'content-type': 'application/octet-stream' },
      payload: packageZip('hello', '2.0.0'),
    });
    expect(response.statusCode).toBe(403);
  });

  it('lists and searches packages', async () => {
    const list = await app.inject({ method: 'GET', url: '/api/v1/packages' });
    expect(list.json().data.map((pkg: any) => pkg.name)).toContain('hello');
    const search = await app.inject({ method: 'GET', url: '/api/v1/packages?q=hello' });
    expect(search.json().data[0].name).toBe('hello');
    expect(search.json().data[0].latest).toBe('1.0.0');
  });

  it('serves the detail with rendered README and owners', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/packages/hello' });
    const data = response.json().data;
    expect(data.readmeHtml).toContain('<h1>hello</h1>');
    expect(data.owners[0].username).toBe('alice');
  });

  it('serves POORIA-compatible registry documents', async () => {
    const index = await app.inject({ method: 'GET', url: '/registry/index.json' });
    expect(index.json().registryVersion).toBe(1);
    const entry = index.json().packages.find((pkg: any) => pkg.name === 'hello');
    expect(entry.latest).toBe('1.0.0');

    const versions = await app.inject({ method: 'GET', url: '/registry/packages/hello/versions.json' });
    const version = versions.json().versions[0];
    expect(version.version).toBe('1.0.0');
    expect(version.sha256).toBe(sha);
    expect(version.url).toBe('http://localhost:5173/registry/releases/hello/hello-1.0.0.ppkg');
    expect(version.yanked).toBe(false);
  });

  it('serves the archive with a matching checksum and counts the download', async () => {
    const response = await app.inject({ method: 'GET', url: '/registry/releases/hello/hello-1.0.0.ppkg' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['x-checksum-sha256']).toBe(undefined); // registry path is CDN-style
    expect(response.headers['content-type']).toContain('application/zip');
    expect(sha256Hex(Buffer.from(response.rawPayload))).toBe(sha);

    const api = await app.inject({ method: 'GET', url: '/api/v1/packages/hello/1.0.0/download' });
    expect(api.headers['x-checksum-sha256']).toBe(sha);

    const stats = await app.inject({ method: 'GET', url: '/api/v1/packages/hello/stats' });
    expect(stats.json().data.totalDownloads).toBeGreaterThanOrEqual(2);
  });

  it('tracks concurrent downloads without losing counted events', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/v1/packages/hello/stats' })).json().data.totalDownloads;
    await Promise.all(Array.from({ length: 8 }, () => app.inject({ method: 'GET', url: '/api/v1/packages/hello/download' })));
    const after = (await app.inject({ method: 'GET', url: '/api/v1/packages/hello/stats' })).json().data.totalDownloads;
    expect(after - before).toBe(8);
  });

  it('yanks a version and refuses to yank the last installable one', async () => {
    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: packageZip('hello', '1.1.0'),
    });
    expect(publish.statusCode).toBe(201);

    const yank = await app.inject({ method: 'POST', url: '/api/v1/packages/hello/versions/1.1.0/yank', headers: headers() });
    expect(yank.statusCode).toBe(200);

    const detail = await app.inject({ method: 'GET', url: '/api/v1/packages/hello' });
    expect(detail.json().data.latest).toBe('1.0.0');

    await app.inject({ method: 'POST', url: '/api/v1/packages/hello/versions/1.0.0/yank', headers: headers() })
      .then((response) => expect(response.statusCode).toBe(409));
  });

  it('lets owners deprecate and add maintainers, and blocks strangers', async () => {
    const deprecate = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/hello/deprecate',
      headers: { cookie: otherCookie, 'x-csrf-token': otherCsrf, origin: 'http://localhost:5173' },
      payload: { message: 'superseded' },
    });
    expect(deprecate.statusCode).toBe(403);

    const own = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/hello/deprecate',
      headers: headers(),
      payload: { message: 'superseded' },
    });
    expect(own.statusCode).toBe(200);

    const detail = await app.inject({ method: 'GET', url: '/api/v1/packages/hello' });
    expect(detail.json().data.deprecated).toBe(true);
    expect(detail.json().data.deprecationMessage).toBe('superseded');

    const addOwner = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/hello/owners',
      headers: headers(),
      payload: { username: 'bob', role: 'maintainer' },
    });
    expect(addOwner.statusCode).toBe(200);

    const verify = await app.inject({ method: 'POST', url: '/api/v1/packages/hello/verify', headers: headers() });
    expect(verify.json().data.ok).toBe(true);
  });

  it('refuses packages with an unsatisfiable dependency', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/publish',
      headers: headers({ 'content-type': 'application/octet-stream' }),
      payload: packageZip('needy', '1.0.0', { deps: { missing: '^1.0.0' } }),
    });
    expect(response.statusCode).toBe(422);
  });
});

describe('community', () => {
  let discussionId = '';

  it('creates a discussion and sanitises markdown', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/discussions',
      headers: headers(),
      payload: {
        title: 'How do I catch a runtime fault?',
        body: 'I want to catch bad indexing.\n\n<script>alert(1)</script>\n\n```pooria\nattempt\n  print([1][9]).\nrescue e as Error\n  print(e.message).\nend\n```',
        category: 'questions',
        tags: ['errors'],
      },
    });
    expect(response.statusCode).toBe(201);
    discussionId = response.json().data.id;

    const detail = await app.inject({ method: 'GET', url: `/api/v1/discussions/${discussionId}` });
    const html = detail.json().data.bodyHtml;
    expect(html).not.toContain('<script>');
    expect(html).toContain('attempt');
  });

  it('adds comments and reactions, and notifies the author', async () => {
    const comment = await app.inject({
      method: 'POST',
      url: `/api/v1/discussions/${discussionId}/comments`,
      headers: { cookie: otherCookie, 'x-csrf-token': otherCsrf, origin: 'http://localhost:5173' },
      payload: { body: 'Use attempt/rescue, as in the docs example.' },
    });
    expect(comment.statusCode).toBe(201);

    const reaction = await app.inject({
      method: 'POST',
      url: '/api/v1/reactions',
      headers: headers(),
      payload: { targetType: 'discussion', targetId: discussionId, kind: 'like' },
    });
    expect(reaction.json().data.active).toBe(true);

    const notifications = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: headers() });
    expect(notifications.json().data.length).toBeGreaterThan(0);
  });

  it('only lets moderators change status, pin or lock', async () => {
    const forbidden = await app.inject({
      method: 'PATCH',
      url: `/api/v1/discussions/${discussionId}`,
      headers: headers(),
      payload: { status: 'answered' },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('records reports and exposes them to moderators only', async () => {
    const report = await app.inject({
      method: 'POST',
      url: '/api/v1/reports',
      headers: headers(),
      payload: { targetType: 'discussion', targetId: discussionId, reason: 'spam', details: 'test' },
    });
    expect(report.statusCode).toBe(201);

    const queue = await app.inject({ method: 'GET', url: '/api/v1/admin/reports', headers: headers() });
    expect(queue.statusCode).toBe(403);
  });

  it('hides quiz answers until submission and grades them', async () => {
    const lesson = await app.inject({ method: 'GET', url: '/api/v1/learn/lessons/loops' });
    const quiz = lesson.json().data.quiz;
    expect(quiz.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(quiz)).not.toContain('answer');
    expect(JSON.stringify(quiz)).not.toContain('explanation');

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/learn/lessons/loops/quiz',
      headers: headers(),
      payload: { answers: quiz.map(() => 3) },
    });
    expect(wrong.statusCode).toBe(200);
    expect(wrong.json().data.score).toBeLessThan(wrong.json().data.total);
    expect(wrong.json().data.results[0].explanation).toBeTruthy();

    const source = JSON.parse(fs.readFileSync(path.join(root, 'content/lessons/loops.json'), 'utf8'));
    const correct = await app.inject({
      method: 'POST',
      url: '/api/v1/learn/lessons/loops/quiz',
      headers: headers(),
      payload: { answers: source.quiz.map((question: any) => question.answer) },
    });
    expect(correct.json().data.passed).toBe(true);

    const detail = await app.inject({ method: 'GET', url: '/api/v1/learn/lessons/loops', headers: headers() });
    expect(detail.json().data.quizResult.score).toBe(detail.json().data.quizResult.total);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/learn/lessons/loops/quiz',
      headers: headers(),
      payload: { answers: [0] },
    });
    expect(invalid.statusCode).toBe(422);
  });

  it('lists public snippets and creates them through the playground', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/snippets',
      headers: headers(),
      payload: { title: 'unit snippet', source: 'print("hi").\n' },
    });
    expect(created.statusCode).toBe(201);
    const list = await app.inject({ method: 'GET', url: '/api/v1/snippets' });
    const entry = list.json().data.find((snippet: any) => snippet.slug === created.json().data.slug);
    expect(entry.author).toBe('alice');
    expect(entry.preview).toContain('print("hi")');
  });

  it('sets hardening headers on every response', async () => {
    const html = await app.inject({ method: 'GET', url: '/' });
    const csp = html.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(html.headers['x-content-type-options']).toBe('nosniff');
    expect(html.headers['x-frame-options']).toBe('DENY');
    expect(html.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(String(html.headers['permissions-policy'])).toContain('camera=()');
    const api = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(api.headers['x-content-type-options']).toBe('nosniff');
  });

  it('documents every registered API route in the OpenAPI document', async () => {
    const documented = new Set(Object.keys(openApiDocument.paths));
    const missing = app
      .routeTable()
      .map((route) => ({ method: route.method.toLowerCase(), path: route.url.replace(/:(\w+)/g, '{$1}') }))
      .filter((route) => route.path.startsWith('/api/v1') || route.path.startsWith('/registry'))
      .filter((route) => !route.path.includes('*'))
      .filter((route) => {
        const path = route.path.replace(/^\/api\/v1/, '');
        return !documented.has(path === '' ? '/' : path);
      })
      .map((route) => `${route.method.toUpperCase()} ${route.path}`);
    expect(missing, `undocumented routes: ${missing.join(', ')}`).toEqual([]);
  });

  it('searches across communities, docs and packages', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/search?q=attempt' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.total).toBeGreaterThan(0);
  });
});

describe('projects and learning', () => {
  it('creates and lists a project', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: headers(),
      payload: {
        name: 'Test Toolkit',
        description: 'A project created by the automated test suite to prove the showcase works.',
        repoUrl: 'https://github.com/example/toolkit',
        technologies: ['POORIA'],
        tags: ['tooling'],
        pooriaVersion: '>=0.1.0',
      },
    });
    expect(create.statusCode).toBe(201);
    const project = create.json().data;
    const detail = await app.inject({ method: 'GET', url: `/api/v1/projects/${project.slug}` });
    expect(detail.json().data.name).toBe('Test Toolkit');

    const list = await app.inject({ method: 'GET', url: '/api/v1/projects' });
    expect(list.json().data.length).toBeGreaterThan(0);
  });

  it('rejects javascript: URLs in project links', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: headers(),
      payload: {
        name: 'Bad Links',
        description: 'A project whose homepage uses a javascript URL, which must be rejected.',
        homepage: 'javascript:alert(1)',
      },
    });
    expect(response.statusCode).toBe(422);
  });

  it('serves lessons and validates exercises against the real runtime', async () => {
    const lessons = await app.inject({ method: 'GET', url: '/api/v1/learn/lessons' });
    expect(lessons.json().data.length).toBeGreaterThan(0);
    if (!hasPor) return;

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/learn/lessons/hello-pooria/run',
      headers: headers(),
      payload: { code: 'print("Hello, POORIA!").\nprint(to_text(42)).\n' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.passed).toBe(true);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/learn/lessons/hello-pooria/run',
      headers: headers(),
      payload: { code: 'print("wrong").\n' },
    });
    expect(wrong.json().data.passed).toBe(false);
  });
});

describe('playground endpoints', () => {
  it('reports the sandbox configuration', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/playground/status' });
    expect(response.json().data.limits.maxSourceBytes).toBeGreaterThan(0);
    expect(['subprocess', 'docker', 'disabled']).toContain(response.json().data.isolation);
  });

  it('rejects an oversized program', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/playground/run',
      headers: headers(),
      payload: { source: 'x'.repeat(200_000) },
    });
    expect([413, 422, 400]).toContain(response.statusCode);
  });

  it.skipIf(!hasPor)('runs a program and records the job', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/playground/run',
      headers: headers(),
      payload: { source: 'print("sandboxed").\n' },
    });
    expect(response.statusCode).toBe(200);
    const data = response.json().data;
    expect(data.stdout).toBe('sandboxed\n');
    expect(data.jobId).toBeTruthy();

    const job = await app.inject({ method: 'GET', url: `/api/v1/playground/jobs/${data.jobId}` });
    expect(job.json().data.stdout).toBe('sandboxed\n');
  });

  it('blocks filesystem modules at admission', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/playground/run',
      headers: headers(),
      payload: { source: 'use Files.\nprint("nope").' },
    });
    const data = response.json().data;
    expect(data.status).toBe('error');
    expect(data.diagnostics.length).toBeGreaterThan(0);
  });

  it('creates and fetches shareable snippets', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/snippets',
      headers: headers(),
      payload: { title: 'Snippet test', source: 'print("shared").' },
    });
    expect(create.statusCode).toBe(201);
    const slug = create.json().data.slug;
    const fetch = await app.inject({ method: 'GET', url: `/api/v1/snippets/${slug}` });
    expect(fetch.json().data.source).toContain('shared');
  });
});
