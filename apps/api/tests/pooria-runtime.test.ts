/**
 * Contract tests against the *real* POORIA toolchain.
 *
 * These pin the behaviours the Hub depends on (module resolution, cycle
 * detection, bytecode builds and archive validation) so an upstream change is
 * caught here instead of surfacing as a broken playground or registry.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(process.cwd(), '../..');
const por = path.join(root, 'vendor/pooria/por');
const hasPor = fs.existsSync(por);
const tmp = hasPor ? fs.mkdtempSync(path.join(os.tmpdir(), 'pooria-runtime-')) : '';

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

function write(name: string, source: string): string {
  const file = path.join(tmp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source);
  return file;
}

describe.skipIf(!hasPor)('POORIA toolchain contract', () => {
  it('runs a program from a file and exits 0', () => {
    const file = write('hello.pooria', 'print("runtime contract").\n');
    const stdout = execFileSync(por, ['run', file], { encoding: 'utf8', cwd: tmp });
    expect(stdout).toBe('runtime contract\n');
  });

  it('resolves a quoted local module relative to the importing file', () => {
    write('mod/helpers.pooria', 'function greeting() as Text\n  return "hi from helpers".\nend\n');
    const main = write('mod/main.pooria', 'use "helpers".\nprint(helpers.greeting()).\n');
    const stdout = execFileSync(por, ['run', main], { encoding: 'utf8', cwd: tmp });
    expect(stdout).toBe('hi from helpers\n');
  });

  it('rejects cyclic imports with a diagnostic instead of looping', () => {
    write('cycle/a.pooria', 'use "b".\nprint("a").\n');
    const b = write('cycle/b.pooria', 'use "a".\nprint("b").\n');
    const result = spawnSync(por, ['check', b], { encoding: 'utf8', cwd: tmp, timeout: 10_000 });
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toMatch(/cyclic import/);
  });

  it('compiles to bytecode that runs identically to the source', () => {
    const source = write('build/main.pooria', 'let total be 0.\nfor i from 1 to 5 do\n  set total to total + i.\nend\nprint(to_text(total)).\n');
    execFileSync(por, ['build', source], { encoding: 'utf8', cwd: tmp });
    const bytecode = source.replace(/\.pooria$/, '.pbc');
    expect(fs.existsSync(bytecode)).toBe(true);
    expect(execFileSync(por, ['run', bytecode], { encoding: 'utf8', cwd: tmp })).toBe('15\n');
  });

  it('reports a compile error with file, line and column', () => {
    const file = write('broken.pooria', 'print(unknown_name).\n');
    const result = spawnSync(por, ['check', file], { encoding: 'utf8', cwd: tmp });
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toMatch(/broken\.pooria:1:\d+: error: undefined name 'unknown_name'/);
  });

  it('validates a package directory the way `por validate` does', () => {
    const project = path.join(tmp, 'pack');
    fs.mkdirSync(path.join(project, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(project, 'pooria.json'),
      JSON.stringify({ name: 'runtime-pack', version: '0.1.0', main: 'src/main.pooria' }),
    );
    fs.writeFileSync(path.join(project, 'src/main.pooria'), 'print("packed").\n');
    execFileSync(por, ['validate', project], { encoding: 'utf8', cwd: tmp });
  });
});
