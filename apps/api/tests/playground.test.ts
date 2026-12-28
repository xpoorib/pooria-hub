import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, type Config } from '../src/config.js';
import { PlaygroundRunner, checkSource, parseDiagnostics } from '../src/services/playground/runner.js';

const root = path.resolve(process.cwd(), '../..');
const por = path.join(root, 'vendor/pooria/por');
const hasPor = fs.existsSync(por);

let dir: string;
let cfg: Config;
let runner: PlaygroundRunner;

beforeAll(async () => {
  dir = fs.mkdtempSync('/tmp/hub-pg-');
  cfg = loadConfig({
    env: 'test',
    dataDir: dir,
    porBinary: hasPor ? por : null,
    playground: {
      ...loadConfig().playground,
      enabled: true,
      isolation: hasPor ? 'subprocess' : 'disabled',
      timeoutMs: 1500,
      memoryMb: 128,
      cpuSeconds: 1,
      maxOutputBytes: 4096,
      maxSourceBytes: 4096,
      maxConcurrent: 2,
      queueLimit: 2,
    },
  });
  runner = new PlaygroundRunner(cfg);
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('admission control', () => {
  it('blocks filesystem and network modules', () => {
    for (const moduleName of ['Files', 'Net', 'HTTP', 'Web', 'API', 'DB', 'Binary']) {
      const result = checkSource(`use ${moduleName}.\nprint("x").`, cfg);
      expect(result.ok, moduleName).toBe(false);
    }
  });

  it('allows pure modules', () => {
    for (const moduleName of ['Strings', 'Collections', 'Math', 'JSON', 'Conversion', 'Time', 'Encoding', 'IO']) {
      expect(checkSource(`use ${moduleName}.\nprint("x").`, cfg).ok, moduleName).toBe(true);
    }
  });

  it('rejects oversized sources and NUL bytes', () => {
    expect(checkSource('x'.repeat(5000), cfg).ok).toBe(false);
    expect(checkSource('print("a\u0000b").', cfg).ok).toBe(false);
  });

  it('parses compiler diagnostics', () => {
    const diagnostics = parseDiagnostics("/tmp/main.pooria:3:5: error: undefined name 'x'\nerror: second problem");
    expect(diagnostics[0]).toMatchObject({ line: 3, column: 5, severity: 'error' });
    expect(diagnostics[1]?.message).toBe('second problem');
  });
});

describe.skipIf(!hasPor)('sandbox execution', () => {
  it('runs a program and captures stdout', async () => {
    const result = await runner.run('print("hi").\nprint(to_text(2+2)).');
    expect(result.status).toBe('succeeded');
    expect(result.stdout).toBe('hi\n4\n');
    expect(result.exitCode).toBe(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reports compile errors as diagnostics, not successes', async () => {
    const result = await runner.run('let x be .\n');
    expect(result.status).toBe('failed');
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it('surfaces runtime errors on stderr with a non-zero exit code', async () => {
    const result = await runner.run('print([1, 2][9]).');
    expect(result.status).toBe('failed');
    expect(result.stderr).toMatch(/out of bounds/);
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(result.exitCode).not.toBe(0);
  });

  it('kills infinite loops at the wall-clock limit', async () => {
    const result = await runner.run('let i be 0.\nwhile true do\n  set i to i + 1.\nend\n');
    expect(result.status).toBe('timeout');
    expect(result.timedOut).toBe(true);
  });

  it('caps output and flags truncation', async () => {
    const result = await runner.run('for i from 1 to 100000 do\n  print(to_text(i)).\nend\n');
    expect(result.truncated || result.status === 'timeout').toBe(true);
  });

  it('refuses blocked modules without spawning anything', async () => {
    const result = await runner.run('use Files.\nprint("x").');
    expect(result.status).toBe('error');
    expect(result.diagnostics[0]?.message).toMatch(/Files/);
  });

  it('leaves no working directory behind', async () => {
    await runner.run('print("clean").');
    const leftovers = fs.existsSync(path.join(dir, 'playground')) ? fs.readdirSync(path.join(dir, 'playground')) : [];
    expect(leftovers).toEqual([]);
  });
});
