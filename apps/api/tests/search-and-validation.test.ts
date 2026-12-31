/**
 * Regression tests for the behaviours a real registry must get right:
 *
 *  - FTS search must work for kebab-case names, multi-word queries and input
 *    that looks like FTS syntax, without ever raising a SQL/FTS error.
 *  - `includeDeprecated` must actually switch the package list (deprecated
 *    packages stay discoverable on request, but are hidden by default).
 *  - Publishing must reject an archive whose declared entry point is missing.
 *  - Yanking hides a version from `latest` resolution but keeps explicit
 *    version downloads working for reproducible builds.
 *  - LIKE-based search treats `%` and `_` literally instead of as wildcards.
 *  - Removing a non-maintainer is a 404, not a silent success.
 *
 * The suite boots its own app on a throwaway data directory, so it does not
 * depend on the ordering of the larger `api.test.ts` suite.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createZip, manifestFor, packageZip } from './helpers/zip.js';

let app: FastifyInstance;
let dataDir: string;
let cookie = '';
let csrf = '';

const headers = (extra: Record<string, string> = {}) => ({
  cookie,
  origin: 'http://localhost:5173',
  'x-csrf-token': csrf,
  ...extra,
});

async function register(username: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: 'http://localhost:5173' },
    payload: { username, email: `${username}@example.test`, password: 'CorrectHorse1!' },
  });
  expect(response.statusCode).toBe(201);
  const raw = response.headers['set-cookie'];
  const cookies = (Array.isArray(raw) ? raw : [raw].filter(Boolean)) as string[];
  const session = cookies.find((value) => value.startsWith('ph_session='))!.split(';')[0]!;
  const csrfCookie = cookies.find((value) => value.startsWith('ph_csrf='))!.split(';')[0]!;
  return { cookie: `${session}; ${csrfCookie}`, csrf: decodeURIComponent(csrfCookie.split('=')[1]!) };
}

async function publish(name: string, version: string, archive?: Buffer) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/packages/publish',
    headers: headers({ 'content-type': 'application/octet-stream' }),
    payload: archive ?? packageZip(name, version),
  });
}

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-search-'));
  const base = loadConfig();
  app = await buildApp({
    config: {
      ...base,
      env: 'test',
      dataDir,
      publicOrigin: 'http://localhost:5173',
      logLevel: 'silent',
      playground: { ...base.playground, enabled: false, isolation: 'disabled' },
      porBinary: null,
    } as any,
  });
  await app.ready();
  const owner = await register('carol');
  cookie = owner.cookie;
  csrf = owner.csrf;
});

afterAll(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('package search', () => {
  beforeAll(async () => {
    expect((await publish('kebab-case-pkg', '1.0.0')).statusCode).toBe(201);
    expect((await publish('deprecated-pkg', '1.0.0')).statusCode).toBe(201);
    const deprecate = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/deprecated-pkg/deprecate',
      headers: headers(),
      payload: { message: 'use kebab-case-pkg instead' },
    });
    expect(deprecate.statusCode).toBe(200);
  });

  it('finds a kebab-case package by its full hyphenated name', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/packages?q=kebab-case-pkg' });
    expect(response.statusCode).toBe(200);
    const names = response.json().data.map((pkg: { name: string }) => pkg.name);
    expect(names).toContain('kebab-case-pkg');
  });

  it('matches multi-word queries as terms rather than one literal token', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/packages?q=kebab+case' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.map((pkg: { name: string }) => pkg.name)).toContain('kebab-case-pkg');
  });

  it('never raises a server error for FTS syntax or punctuation', async () => {
    for (const query of ['"', '-', 'foo:bar', 'a*b', '(kebab)', '^kebab', 'kebab OR']) {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/packages?q=${encodeURIComponent(query)}`,
      });
      expect(response.statusCode, `query ${query}`).toBe(200);
    }
  });

  it('hides deprecated packages by default and returns them with includeDeprecated=true', async () => {
    const hidden = await app.inject({ method: 'GET', url: '/api/v1/packages?q=deprecated-pkg' });
    expect(hidden.json().data).toHaveLength(0);

    const shown = await app.inject({
      method: 'GET',
      url: '/api/v1/packages?q=deprecated-pkg&includeDeprecated=true',
    });
    expect(shown.json().data.map((pkg: { name: string }) => pkg.name)).toEqual(['deprecated-pkg']);
    expect(shown.json().data[0].deprecated).toBe(true);
  });

  it('still finds deprecated packages through the global search while flagging them', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/search?q=deprecated-pkg' });
    expect(response.statusCode).toBe(200);
    const hit = response.json().data.packages.find((pkg: { name: string }) => pkg.name === 'deprecated-pkg');
    expect(hit?.deprecated).toBe(true);
  });
});

describe('global search', () => {
  it('finds discussions by a hyphenated word', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/discussions',
      headers: headers(),
      payload: {
        title: 'How do I structure a kebab-case module?',
        body: 'I keep the naming consistent with the kebab-case package convention.',
        category: 'questions',
      },
    });
    expect(created.statusCode).toBe(201);

    const search = await app.inject({ method: 'GET', url: '/api/v1/search?q=kebab-case' });
    expect(search.statusCode).toBe(200);
    expect(search.json().data.discussions.length).toBeGreaterThan(0);
  });

  it('treats % and _ in queries as literal characters', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: headers(),
      payload: {
        name: 'Literal Wildcard Project',
        description: 'A showcase entry used to prove wildcard escaping in search.',
      },
    });
    expect(create.statusCode).toBe(201);

    const wildcard = await app.inject({ method: 'GET', url: '/api/v1/projects?q=%25' });
    expect(wildcard.statusCode).toBe(200);
    expect(wildcard.json().data).toHaveLength(0);

    const underscore = await app.inject({ method: 'GET', url: '/api/v1/projects?q=_' });
    expect(underscore.statusCode).toBe(200);
    expect(underscore.json().data).toHaveLength(0);

    const global = await app.inject({ method: 'GET', url: '/api/v1/search?q=%25%25' });
    expect(global.statusCode).toBe(200);
    expect(global.json().data.total).toBe(0);
  });

  it('rejects deleted discussions from global search', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/discussions',
      headers: headers(),
      payload: {
        title: 'Temporary thread with marker quokkaterm',
        body: 'This discussion is created and then deleted by the regression suite.',
        category: 'general',
      },
    });
    const id = created.json().data.id;
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/discussions/${id}`,
      headers: headers(),
    });
    expect(deleted.statusCode).toBe(200);

    const search = await app.inject({ method: 'GET', url: '/api/v1/search?q=quokkaterm' });
    expect(search.statusCode).toBe(200);
    expect(search.json().data.discussions).toHaveLength(0);
  });
});

describe('publish validation', () => {
  it('rejects an archive whose declared entry point is missing', async () => {
    const archive = createZip([
      {
        name: 'pooria.json',
        data: manifestFor('missing-main-pkg', '1.0.0', { main: 'src/nowhere.pooria' }),
      },
      { name: 'src/main.pooria', data: 'print("hi").\n' },
    ]);
    const response = await publish('missing-main-pkg', '1.0.0', archive);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.message).toMatch(/entry point/i);
  });

  it('accepts the default entry point when the manifest omits main', async () => {
    const response = await publish('default-main-pkg', '1.0.0');
    expect(response.statusCode).toBe(201);
  });
});

describe('yank semantics', () => {
  it('serves an explicitly requested yanked version but skips it for latest', async () => {
    expect((await publish('yankable-pkg', '1.0.0')).statusCode).toBe(201);
    expect((await publish('yankable-pkg', '1.1.0')).statusCode).toBe(201);

    const yank = await app.inject({
      method: 'POST',
      url: '/api/v1/packages/yankable-pkg/versions/1.1.0/yank',
      headers: headers(),
    });
    expect(yank.statusCode).toBe(200);

    const latest = await app.inject({ method: 'GET', url: '/api/v1/packages/yankable-pkg' });
    expect(latest.json().data.latest).toBe('1.0.0');

    const explicit = await app.inject({ method: 'GET', url: '/api/v1/packages/yankable-pkg/1.1.0/download' });
    expect(explicit.statusCode).toBe(200);
    expect(explicit.headers['x-checksum-sha256']).toBeTruthy();

    const resolved = await app.inject({ method: 'GET', url: '/api/v1/packages/yankable-pkg/download' });
    expect(resolved.statusCode).toBe(200);

    const versions = await app.inject({ method: 'GET', url: '/registry/packages/yankable-pkg/versions.json' });
    const docs = versions.json().versions as { version: string; yanked: boolean }[];
    expect(docs.find((doc) => doc.version === '1.1.0')?.yanked).toBe(true);
    expect(docs.find((doc) => doc.version === '1.0.0')?.yanked).toBe(false);
  });
});

describe('ownership', () => {
  it('returns 404 when removing a user who is not a maintainer', async () => {
    const other = await register('dave');
    const response = await app.inject({
      method: 'DELETE',
      url: '/api/v1/packages/kebab-case-pkg/owners/dave',
      headers: { cookie: other.cookie, origin: 'http://localhost:5173', 'x-csrf-token': other.csrf },
    });
    // Dave is not the owner, so the ownership check fires first.
    expect(response.statusCode).toBe(403);

    const ownerAttempt = await app.inject({
      method: 'DELETE',
      url: '/api/v1/packages/kebab-case-pkg/owners/dave',
      headers: headers(),
    });
    expect(ownerAttempt.statusCode).toBe(404);
  });
});
