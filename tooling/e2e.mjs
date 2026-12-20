#!/usr/bin/env node
/**
 * End-to-end acceptance run against a freshly seeded, production-mode instance.
 *
 * Every request goes over real HTTP to the built server (the same binary that
 * serves the SPA), and the package journey finishes by installing the uploaded
 * archive with the real `por` client. Nothing is mocked: assertions read the
 * JSON the browser would receive.
 *
 * Usage: node tooling/e2e.mjs [--keep] [--port 8911]
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
const portIndex = process.argv.indexOf('--port');
const PORT = Number(portIndex > -1 ? process.argv[portIndex + 1] : process.env.E2E_PORT ?? 8911);
const BASE = `http://127.0.0.1:${PORT}`;
const POR = path.resolve(root, process.env.POR_BIN ?? path.join(root, 'vendor/pooria/por'));
const hasPor = fs.existsSync(POR);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pooria-e2e-'));
const dataDir = path.join(tmp, 'data');

let server;
let passed = 0;
const failures = [];

function ok(cond, message) {
  if (!cond) throw new Error(message);
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  \u2713 ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    failures.push({ name, message: error.message });
    console.log(`  \u2717 ${name}\n      ${error.message}`);
  }
}
const section = (title) => console.log(`\n${title}`);

/* ---------------------------------------------------------------- HTTP client */
class Client {
  constructor(label = 'anon') {
    this.label = label;
    this.jar = new Map();
  }
  get csrf() {
    return this.jar.get('ph_csrf');
  }
  absorb(response) {
    const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    for (const cookie of cookies) {
      const [pair] = cookie.split(';');
      const [name, value] = pair.split('=');
      if (value === '' || /Expires=Thu, 01 Jan 1970/i.test(cookie)) this.jar.delete(name);
      else this.jar.set(name, decodeURIComponent(value));
    }
  }
  async raw(method, pathname, options = {}) {
    const headers = { origin: options.origin ?? BASE, ...(options.headers ?? {}) };
    if (this.jar.size) headers.cookie = [...this.jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    if (options.csrf !== false && this.csrf && method !== 'GET') headers['x-csrf-token'] = this.csrf;
    let body = options.body;
    if (options.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.json);
    }
    const response = await fetch(BASE + pathname, { method, headers, body, redirect: 'manual' });
    this.absorb(response);
    return response;
  }
  async json(method, pathname, options = {}) {
    const response = await this.raw(method, pathname, options);
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }
    return { status: response.status, body: parsed, headers: response.headers };
  }
  async register(username, password = 'CorrectHorse1!') {
    const result = await this.json('POST', '/api/v1/auth/register', {
      json: { username, email: `${username}@e2e.test`, password },
    });
    ok(result.status === 201, `register ${username} -> ${result.status} ${JSON.stringify(result.body).slice(0, 200)}`);
    this.user = result.body.data.user;
    return this;
  }
  async login(username, password) {
    const result = await this.json('POST', '/api/v1/auth/login', { json: { username, password } });
    ok(result.status === 200, `login ${username} -> ${result.status} ${JSON.stringify(result.body).slice(0, 200)}`);
    this.user = result.body.data.user;
    return this;
  }
}

/* ------------------------------------------------------------ ZIP writer (store) */
function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x21, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x21, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function packageArchive(name, version, extra = {}) {
  return zip([
    ['pooria.json', JSON.stringify({ name, version, description: `${name} built in the E2E run`, license: 'MIT', ...extra })],
    ['src/main.pooria', 'print("hello from the hub e2e").\n'],
    ['README.md', `# ${name}\n\nVerified by the end-to-end suite.\n`],
  ]);
}

/* ------------------------------------------------------------------ bootstrap */
function runNode(args, env) {
  return execFileSync(process.execPath, ['--no-warnings', '--import', 'tsx', ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: 'pipe',
  });
}

async function boot() {
  console.log(`Preparing isolated instance in ${tmp}`);
  const env = {
    PORT: String(PORT),
    DATA_DIR: dataDir,
    PUBLIC_ORIGIN: BASE,
    POR_BIN: POR,
    PLAYGROUND_ISOLATION: hasPor ? 'subprocess' : 'disabled',
    NODE_ENV: 'production',
    LOG_LEVEL: 'warn',
  };
  runNode(['apps/api/src/scripts/seed.ts', '--skip-verify'], env);
  server = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'apps/api/src/server.ts'], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logFile = path.join(tmp, 'server.log');
  server.stdout.on('data', (chunk) => fs.appendFileSync(logFile, chunk));
  server.stderr.on('data', (chunk) => fs.appendFileSync(logFile, chunk));
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(`${BASE}/api/v1/health`);
      if (response.ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not become healthy; log:\n${fs.readFileSync(logFile, 'utf8')}`);
}

function seededAdmin() {
  const file = path.join(dataDir, 'SEED-CREDENTIALS.txt');
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((line) => line && !line.startsWith('#'));
  const [username, password] = lines[0].split(':').map((part) => part.trim());
  return { username, password };
}

/* ---------------------------------------------------------------- the journeys */
async function main() {
  await boot();
  const anon = new Client();
  const alice = await new Client('alice').register('e2e-alice');
  const bob = await new Client('bob').register('e2e-bob');
  const admin = new Client('admin');
  const credentials = seededAdmin();
  await admin.login(credentials.username, credentials.password);

  section('Static shell & platform metadata');
  await test('serves the built SPA with hashed assets', async () => {
    const html = await anon.raw('GET', '/');
    equal(html.status, 200, 'GET /');
    const text = await html.text();
    ok(text.includes('<div id="root">'), 'index.html lost its root element');
    const asset = text.match(/\/assets\/[A-Za-z0-9._-]+\.js/);
    ok(asset, 'no hashed script tag in index.html');
    const js = await anon.raw('GET', asset[0]);
    equal(js.status, 200, `GET ${asset[0]}`);
    ok((js.headers.get('content-type') ?? '').includes('javascript'), 'asset served with wrong content type');
  });
  await test('serves hardening headers without weakening the bundle', async () => {
    const page = await anon.raw('GET', '/');
    const csp = page.headers.get('content-security-policy') ?? '';
    ok(csp.includes("default-src 'self'"), 'CSP missing');
    ok(csp.includes("frame-ancestors 'none'"), 'CSP does not block framing');
    ok(!csp.includes('unsafe-eval'), 'CSP grants unsafe-eval');
    equal(page.headers.get('x-content-type-options'), 'nosniff', 'nosniff');
    equal(page.headers.get('x-frame-options'), 'DENY', 'frame options');
    ok((page.headers.get('referrer-policy') ?? '').startsWith('strict-origin'), 'referrer policy');
  });
  await test('deep links fall back to the SPA (client-side routing)', async () => {
    for (const route of ['/packages', '/docs/quickstart', '/learn/basics', '/community']) {
      const response = await anon.raw('GET', route);
      equal(response.status, 200, `GET ${route}`);
      ok((await response.text()).includes('<div id="root">'), `${route} did not return the SPA shell`);
    }
  });
  await test('health, version and OpenAPI describe a live runtime', async () => {
    const health = await anon.json('GET', '/api/v1/health');
    equal(health.body.checks.database, 'ok', 'database check');
    equal(health.body.checks.pooriaRuntime, 'ok', 'runtime check');
    const version = await anon.json('GET', '/api/v1/version');
    ok(/^\d+\.\d+\.\d+$/.test(version.body.data.hub), `hub version is not semver: ${JSON.stringify(version.body.data)}`);
    ok(/^\d+\.\d+\.\d+$/.test(version.body.data.pooria), 'pooria version is not semver');
    const openapi = await anon.json('GET', '/api/v1/openapi.json');
    ok(openapi.body.openapi.startsWith('3.'), 'OpenAPI document missing');
    ok(Object.keys(openapi.body.paths).length > 30, 'OpenAPI is suspiciously small');
  });

  section('Accounts and sessions');
  await test('registration issues a session with a CSRF cookie', async () => {
    ok(alice.jar.has('ph_session'), 'no session cookie');
    ok((alice.csrf ?? '').length >= 16, 'csrf token too short');
    const session = await alice.json('GET', '/api/v1/auth/session');
    equal(session.body.data.user.username, 'e2e-alice', 'session user');
    ok(!JSON.stringify(session.body).includes('password'), 'session leaks password material');
  });
  await test('logout revokes the session for every later request', async () => {
    const throwaway = await new Client('temp').register('e2e-temp');
    const logout = await throwaway.json('POST', '/api/v1/auth/logout');
    equal(logout.status, 200, 'logout');
    const after = await throwaway.json('GET', '/api/v1/auth/session');
    ok(!after.body.data?.user, 'session still valid after logout');
  });
  await test('rejects weak passwords and duplicate usernames', async () => {
    const weak = await anon.json('POST', '/api/v1/auth/register', {
      json: { username: 'weakling', email: 'weak@e2e.test', password: 'short' },
    });
    ok([400, 422].includes(weak.status), `weak password -> ${weak.status}`);
    const dup = await anon.json('POST', '/api/v1/auth/register', {
      json: { username: 'e2e-alice', email: 'other@e2e.test', password: 'CorrectHorse1!' },
    });
    ok(dup.status === 409 || dup.status === 400, `duplicate username -> ${dup.status}`);
  });

  section('Package publishing and discovery');
  const archive = packageArchive('e2e-demo', '1.0.0', { keywords: ['demo', 'e2e'] });
  const digest = sha256(archive);
  const archive110 = packageArchive('e2e-demo', '1.1.0');
  const digest110 = sha256(archive110);
  let releaseUrl = '';
  await test('anonymous publish is refused', async () => {
    const response = await anon.raw('POST', '/api/v1/packages/publish', {
      headers: { 'content-type': 'application/octet-stream' },
      body: archive,
    });
    equal(response.status, 401, 'anonymous publish');
  });
  await test('a member publishes a real .ppkg and the checksum is recorded', async () => {
    const result = await alice.json('POST', '/api/v1/packages/publish', {
      headers: { 'content-type': 'application/octet-stream' },
      body: archive,
    });
    equal(result.status, 201, `publish -> ${JSON.stringify(result.body).slice(0, 300)}`);
    equal(result.body.data.name, 'e2e-demo', 'published name');
    equal(result.body.data.version, '1.0.0', 'published version');
    equal(result.body.data.sha256, digest, 'published checksum');
    releaseUrl = result.body.data.sha256;
  });
  await test('duplicate versions are rejected with 409', async () => {
    const result = await alice.json('POST', '/api/v1/packages/publish', {
      headers: { 'content-type': 'application/octet-stream' },
      body: archive,
    });
    equal(result.status, 409, 'duplicate publish');
  });
  await test('another account cannot publish over the name', async () => {
    const result = await bob.json('POST', '/api/v1/packages/publish', {
      headers: { 'content-type': 'application/octet-stream' },
      body: packageArchive('e2e-demo', '2.0.0'),
    });
    equal(result.status, 403, 'foreign publish');
  });
  await test('detail renders README, owners and version history', async () => {
    const detail = await alice.json('GET', '/api/v1/packages/e2e-demo');
    equal(detail.status, 200, 'detail status');
    ok(detail.body.data.readmeHtml.includes('<h1>e2e-demo</h1>'), 'README not rendered to HTML');
    equal(detail.body.data.owners[0].username, 'e2e-alice', 'owner list');
    const versions = await alice.json('GET', '/api/v1/packages/e2e-demo/versions');
    ok(Array.isArray(versions.body.data) && versions.body.data.length === 1, 'version history');
  });
  await test('search finds the package by keyword and category', async () => {
    const search = await alice.json('GET', '/api/v1/search?q=e2e-demo');
    ok(JSON.stringify(search.body).includes('e2e-demo'), 'search missed the package');
    const filtered = await alice.json('GET', '/api/v1/packages?q=demo');
    ok(filtered.body.data.some((pkg) => pkg.name === 'e2e-demo'), 'list filter missed the package');
  });
  await test('download endpoint returns the exact bytes and counts the hit', async () => {
    const direct = await anon.raw('GET', '/api/v1/packages/e2e-demo/1.0.0/download');
    equal(direct.status, 200, 'download status');
    equal(direct.headers.get('x-checksum-sha256'), digest, 'checksum header');
    equal(sha256(Buffer.from(await direct.arrayBuffer())), digest, 'downloaded bytes');
    const stats = await anon.json('GET', '/api/v1/packages/e2e-demo/stats');
    ok(stats.body.data.totalDownloads >= 1, 'download counter did not move');
  });
  await test('registry documents are byte-compatible with the POORIA client format', async () => {
    const index = await anon.json('GET', '/registry/index.json');
    equal(index.body.registryVersion, 1, 'registryVersion');
    const entry = index.body.packages.find((pkg) => pkg.name === 'e2e-demo');
    ok(entry, 'package missing from registry index');
    equal(entry.latest, '1.0.0', 'registry latest');
    const versions = await anon.json('GET', '/registry/packages/e2e-demo/versions.json');
    const version = versions.body.versions[0];
    equal(version.sha256, digest, 'registry checksum');
    equal(version.version, '1.0.0', 'registry version');
    ok(version.url.startsWith(BASE), 'release url must be absolute');
    const release = await anon.raw('GET', new URL(version.url).pathname);
    equal(sha256(Buffer.from(await release.arrayBuffer())), version.sha256, 'served release checksum');
  });
  await test('deprecate, yank and unyank change what clients see', async () => {
    const deprecate = await alice.json('POST', '/api/v1/packages/e2e-demo/deprecate', { json: { message: 'superseded in e2e' } });
    equal(deprecate.status, 200, 'deprecate');
    const detail = await anon.json('GET', '/api/v1/packages/e2e-demo');
    ok(detail.body.data.deprecated, 'package not marked deprecated');
    equal(detail.body.data.deprecationMessage, 'superseded in e2e', 'deprecation message');
    const second = await alice.json('POST', '/api/v1/packages/publish', {
      headers: { 'content-type': 'application/octet-stream' },
      body: archive110,
    });
    equal(second.status, 201, 'publish 1.1.0 before yanking 1.0.0');
    const yank = await alice.json('POST', '/api/v1/packages/e2e-demo/versions/1.0.0/yank');
    equal(yank.status, 200, 'yank');
    const versions = await anon.json('GET', '/registry/packages/e2e-demo/versions.json');
    equal(versions.body.versions.find((v) => v.version === '1.0.0').yanked, true, 'registry did not mark the version yanked');
    const unyank = await alice.json('POST', '/api/v1/packages/e2e-demo/versions/1.0.0/unyank');
    equal(unyank.status, 200, 'unyank');
  });
  await test('plain-text error bodies never leak stack traces', async () => {
    const missing = await anon.json('GET', '/api/v1/packages/does-not-exist');
    equal(missing.status, 404, 'missing package');
    const text = JSON.stringify(missing.body);
    ok(!/at .*\.ts:\d+/.test(text), 'stack trace leaked into the response');
  });

  section('Real POORIA client integration');
  if (!hasPor) {
    console.log('  - skipped: POORIA toolchain not built (npm run bootstrap:por)');
  } else {
    await test('por installs the uploaded package from this registry and verifies it', async () => {
      const project = path.join(tmp, 'install-project');
      fs.mkdirSync(project, { recursive: true });
      execFileSync(POR, ['init', 'app'], { cwd: tmp, stdio: 'pipe' });
      const dir = path.join(tmp, 'app');
      const install = execFileSync(POR, ['install', 'e2e-demo', '--registry', `${BASE}/registry`], {
        cwd: dir,
        encoding: 'utf8',
        stdio: 'pipe',
      });
      ok(/install/i.test(install), `unexpected install output: ${install}`);
      const verify = execFileSync(POR, ['verify'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
      ok(/e2e-demo@1\.1\.0/.test(verify), `verify output: ${verify}`);
      const lock = fs.readFileSync(path.join(dir, 'pooria.lock'), 'utf8');
      ok(lock.includes(digest110), 'lockfile does not pin the served checksum');
      void project;
    });
  }

  section('Playground (real POORIA runtime, isolated)');
  await test('runs a program and returns stdout plus timing', async () => {
    const result = await alice.json('POST', '/api/v1/playground/run', {
      json: { source: 'print("e2e says hello").\nprint(to_text(6 * 7)).' },
    });
    equal(result.status, 200, 'run status');
    equal(result.body.data.status, 'succeeded', `run state: ${JSON.stringify(result.body.data).slice(0, 300)}`);
    equal(result.body.data.stdout, 'e2e says hello\n42\n', 'stdout');
    ok(result.body.data.durationMs >= 0, 'duration missing');
  });
  await test('blocks modules that could reach the host', async () => {
    const result = await alice.json('POST', '/api/v1/playground/run', { json: { source: 'use Files.\nprint("x").' } });
    equal(result.status, 200, 'blocked-module status');
    equal(result.body.data.status, 'error', 'blocked module was allowed to run');
    ok(result.body.data.diagnostics.some((d) => /Files/.test(d.message)), 'no diagnostic for the blocked module');
  });
  await test('rejects oversized sources before execution', async () => {
    const result = await alice.json('POST', '/api/v1/playground/run', { json: { source: 'print("x").'.repeat(6000) } });
    ok([413, 422].includes(result.status), `oversized source -> ${result.status}`);
  });
  await test('serves curated examples that actually run', async () => {
    const examples = await anon.json('GET', '/api/v1/playground/examples');
    ok(Array.isArray(examples.body.data) && examples.body.data.length >= 3, `examples payload: ${JSON.stringify(examples.body).slice(0, 200)}`);
    const first = await anon.json('GET', `/api/v1/playground/examples/${examples.body.data[0].slug}`);
    ok(first.body.data?.code, `example detail payload: ${JSON.stringify(first.body).slice(0, 200)}`);
    const run = await alice.json('POST', '/api/v1/playground/run', { json: { source: first.body.data.code } });
    equal(run.body.data?.status, 'succeeded', `example ${first.body.data.slug} run: ${JSON.stringify(run.body).slice(0, 300)}`);
  });

  section('Learn, docs and ecosystem');
  await test('lessons are published with tracks and solutions', async () => {
    const lessons = await anon.json('GET', '/api/v1/learn/lessons');
    ok(lessons.body.data.length >= 9, `only ${lessons.body.data.length} lessons`);
    const tracks = new Set(lessons.body.data.map((lesson) => lesson.track));
    ok(tracks.has('beginner') && tracks.has('intermediate'), 'both tracks expected');
    const detail = await anon.json('GET', '/api/v1/learn/lessons/hello-pooria');
    ok(detail.body.data.starterCode, 'starter code missing');
    equal(detail.body.data.solution, null, 'solutions must stay hidden until the exercise passes');
  });
  await test('a learner runs the exercise and progress is recorded', async () => {
    const source = JSON.parse(fs.readFileSync(path.join(root, 'content/lessons/hello-pooria.json'), 'utf8'));
    const run = await alice.json('POST', '/api/v1/learn/lessons/hello-pooria/run', { json: { code: source.solution } });
    equal(run.status, 200, 'exercise run');
    equal(run.body.data.passed, true, `exercise not marked passed: ${JSON.stringify(run.body.data).slice(0, 200)}`);
    const progress = await alice.json('GET', '/api/v1/learn/progress');
    ok(JSON.stringify(progress.body.data).includes('hello-pooria'), 'progress did not record the lesson');
    const unlocked = await alice.json('GET', '/api/v1/learn/lessons/hello-pooria');
    ok(typeof unlocked.body.data.solution === 'string' && unlocked.body.data.solution.includes('print'), 'solution did not unlock after passing');
  });
  await test('lesson quizzes are graded on the server with explanations', async () => {
    const lesson = await anon.json('GET', '/api/v1/learn/lessons/loops');
    ok(lesson.body.data.quiz.length >= 2, 'lesson has no quiz');
    ok(!JSON.stringify(lesson.body.data.quiz).includes('answer'), 'quiz leaks the answer key');
    const source = JSON.parse(fs.readFileSync(path.join(root, 'content/lessons/loops.json'), 'utf8'));
    const wrong = source.quiz.map(() => (source.quiz[0].answer + 1) % source.quiz[0].options.length);
    const failed = await alice.json('POST', '/api/v1/learn/lessons/loops/quiz', { json: { answers: wrong } });
    equal(failed.status, 200, 'quiz submit');
    ok(failed.body.data.score < failed.body.data.total, 'wrong answers scored full marks');
    ok(failed.body.data.results.every((r) => r.explanation), 'explanations missing');
    const right = source.quiz.map((question) => question.answer);
    const passed = await alice.json('POST', '/api/v1/learn/lessons/loops/quiz', { json: { answers: right } });
    equal(passed.body.data.score, passed.body.data.total, 'correct answers did not score full marks');
    equal(passed.body.data.passed, true, 'quiz not marked passed');
    const after = await alice.json('GET', '/api/v1/learn/lessons/loops');
    equal(after.body.data.quizResult.score, after.body.data.quizResult.total, 'latest quiz attempt not recorded');
    const tooFew = await alice.json('POST', '/api/v1/learn/lessons/loops/quiz', { json: { answers: [0] } });
    equal(tooFew.status, 422, 'incomplete answers must be rejected');
  });
  await test('shared snippets are listed and open in the playground', async () => {
    const created = await alice.json('POST', '/api/v1/snippets', {
      json: { title: 'E2E shared snippet', source: 'print("shared from the e2e run").\n' },
    });
    equal(created.status, 201, `snippet create -> ${JSON.stringify(created.body).slice(0, 200)}`);
    const slug = created.body.data.slug;
    const list = await anon.json('GET', '/api/v1/snippets');
    const entry = list.body.data.find((snippet) => snippet.slug === slug);
    ok(entry, 'snippet missing from the public list');
    equal(entry.author, 'e2e-alice', 'snippet author');
    ok(entry.preview.includes('shared from the e2e run'), 'snippet preview missing');
    const open = await anon.json('GET', `/api/v1/snippets/${slug}`);
    equal(open.body.data.title, 'E2E shared snippet', 'snippet title');
    ok(open.body.data.source.includes('print('), 'snippet source missing');
  });
  await test('docs expose versions and render every page', async () => {
    const docs = await anon.json('GET', '/api/v1/docs');
    ok(docs.body.data.pages.length >= 20, `only ${docs.body.data.pages.length} docs pages`);
    ok(docs.body.data.version, 'docs do not declare a version');
    const slug = docs.body.data.pages.find((page) => page.slug === 'getting-started')?.slug ?? docs.body.data.pages[0].slug;
    const page = await anon.json('GET', `/api/v1/docs/${slug}?version=${docs.body.data.version}`);
    ok(page.body.data.html.includes('<'), 'doc page not rendered');
    equal(page.body.data.requestedVersion, docs.body.data.version, 'requested docs version not honoured');
    const unknown = await anon.json('GET', '/api/v1/docs/getting-started?version=99.0.0');
    equal(unknown.status, 404, 'unknown docs version must 404');
  });
  await test('ecosystem statuses separate verified from planned work', async () => {
    const ecosystem = await anon.json('GET', '/api/v1/ecosystem');
    const components = ecosystem.body.data.components;
    const statuses = new Set(components.map((item) => item.status));
    for (const status of ['available', 'experimental', 'planned', 'unavailable']) {
      ok(statuses.has(status), `missing status ${status}`);
    }
    const available = components.filter((item) => item.status === 'available');
    ok(available.every((item) => item.evidence), 'available components need evidence');
  });

  section('Community and moderation');
  let discussionId = '';
  await test('a member opens a discussion with tags', async () => {
    const result = await alice.json('POST', '/api/v1/discussions', {
      json: {
        title: 'How do I structure a larger POORIA project?',
        body: 'I am splitting a program into modules and would like to hear how others organise them.',
        category: 'questions',
        tags: ['structure', 'modules'],
      },
    });
    equal(result.status, 201, `discussion -> ${JSON.stringify(result.body).slice(0, 200)}`);
    discussionId = result.body.data.id;
    ok(result.body.data.tags.includes('structure'), 'tags not stored');
  });
  await test('comments, reactions and notifications work together', async () => {
    const comment = await bob.json('POST', `/api/v1/discussions/${discussionId}/comments`, {
      json: { body: 'Keep one module per file and export a single entry function.' },
    });
    equal(comment.status, 201, 'comment');
    const reaction = await bob.json('POST', '/api/v1/reactions', {
      json: { targetType: 'discussion', targetId: discussionId, kind: 'insightful' },
    });
    equal(reaction.status, 200, 'reaction');
    const thread = await anon.json('GET', `/api/v1/discussions/${discussionId}`);
    equal(thread.body.data.comments.length, 1, 'comment count');
    const notifications = await alice.json('GET', '/api/v1/notifications');
    ok(notifications.body.data.length >= 1, 'author got no notification');
  });
  await test('a report reaches moderators and can be resolved', async () => {
    const report = await bob.json('POST', '/api/v1/reports', {
      json: { targetType: 'discussion', targetId: discussionId, reason: 'e2e spam check', details: 'Automated acceptance run.' },
    });
    equal(report.status, 201, 'report');
    const queue = await admin.json('GET', '/api/v1/admin/reports?status=open');
    const item = queue.body.data.find((row) => row.id === report.body.data.id);
    ok(item, 'report missing from the moderator queue');
    const resolve = await admin.json('POST', `/api/v1/admin/reports/${item.id}/resolve`, { json: { status: 'resolved' } });
    equal(resolve.status, 200, 'resolve');
    const after = await admin.json('GET', '/api/v1/admin/reports?status=open');
    ok(!after.body.data.some((row) => row.id === item.id), 'report still open after resolution');
  });
  await test('authorisation separates members from moderators', async () => {
    const asMember = await alice.json('GET', '/api/v1/admin/users');
    equal(asMember.status, 403, 'member reached the admin area');
    const asAdmin = await admin.json('GET', '/api/v1/admin/users');
    equal(asAdmin.status, 200, 'admin could not list users');
    const audit = await admin.json('GET', '/api/v1/admin/audit');
    ok(audit.body.data.length >= 1, 'audit log empty after moderation actions');
  });
  await test('a member edits and deletes their own discussion', async () => {
    const patch = await alice.json('PATCH', `/api/v1/discussions/${discussionId}`, {
      json: { body: 'Edited: solved it by exporting a single entry function per module.' },
    });
    equal(patch.status, 200, 'author patch');
    const selfStatus = await alice.json('PATCH', `/api/v1/discussions/${discussionId}`, { json: { status: 'answered' } });
    equal(selfStatus.status, 403, 'members must not moderate their own thread');
    const moderated = await admin.json('PATCH', `/api/v1/discussions/${discussionId}`, { json: { status: 'answered' } });
    equal(moderated.status, 200, 'moderator status change');
    equal(moderated.body.data.status, 'answered', 'status not applied');
    const foreign = await bob.json('PATCH', `/api/v1/discussions/${discussionId}`, { json: { title: 'hijacked title' } });
    equal(foreign.status, 403, 'non-author edited the discussion');
    const removed = await alice.json('DELETE', `/api/v1/discussions/${discussionId}`);
    equal(removed.status, 200, 'delete');
  });

  section('Security boundaries');
  await test('writes without the CSRF token are refused', async () => {
    const response = await alice.raw('POST', '/api/v1/discussions', {
      json: { title: 'csrf should stop this', body: 'This request omits the double-submit token entirely.' },
      csrf: false,
    });
    equal(response.status, 403, 'CSRF-less write');
  });
  await test('writes from a foreign origin are refused', async () => {
    const response = await alice.raw('POST', '/api/v1/discussions', {
      origin: 'https://evil.example',
      json: { title: 'cross origin write attempt', body: 'The origin guard must reject this request before routing.' },
    });
    equal(response.status, 403, 'cross-origin write');
  });
  await test('registry paths cannot escape the release directory', async () => {
    for (const attempt of [
      '/registry/releases/e2e-demo/..%2f..%2f..%2fdata%2fhub.db',
      '/registry/releases/e2e-demo/%2e%2e%2f%2e%2e%2fhub.db',
      '/registry/releases/e2e-demo/..\..\data\hub.db',
    ]) {
      const response = await anon.raw('GET', attempt);
      const body = Buffer.from(await response.arrayBuffer());
      ok(response.status === 400 || response.status === 404, `${attempt} -> ${response.status}`);
      ok(!body.subarray(0, 16).toString('latin1').includes('SQLite format'), `traversal served the database via ${attempt}`);
    }
  });
  await test('rate limiting kicks in on the auth endpoints', async () => {
    let limited = false;
    for (let i = 0; i < 25; i++) {
      const response = await anon.json('POST', '/api/v1/auth/login', { json: { username: 'e2e-alice', password: 'wrong-password' } });
      if (response.status === 429) {
        limited = true;
        break;
      }
    }
    ok(limited, 'login endpoint never returned 429');
  });
  await test('unknown API routes return structured JSON errors', async () => {
    const response = await anon.json('GET', '/api/v1/definitely-not-a-route');
    equal(response.status, 404, 'unknown route');
    ok(response.body.error, 'error envelope missing');
  });

  /* ------------------------------------------------------------------ teardown */
  console.log('\n' + '-'.repeat(64));
  if (failures.length === 0) {
    console.log(`E2E PASS: ${passed} checks green against ${BASE}`);
  } else {
    console.log(`E2E FAIL: ${failures.length} of ${passed + failures.length} checks failed`);
    for (const failure of failures) console.log(`  - ${failure.name}: ${failure.message}`);
    if (!keep) {
      const logFile = path.join(tmp, 'server.log');
      const tail = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').slice(-25).join('\n') : '(no log)';
      console.log(`\nServer log tail:\n${tail}`);
    }
  }
  if (keep) console.log(`Kept workspace: ${tmp}`);
  return failures.length === 0 ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  console.error(`E2E crashed: ${error.stack ?? error.message}`);
  exitCode = 1;
} finally {
  if (server) server.kill('SIGTERM');
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(exitCode);
