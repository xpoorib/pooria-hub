#!/usr/bin/env node
/**
 * Verifies that every runnable POORIA sample in this repository actually runs on
 * the real toolchain, and that lesson/example output matches what is stored.
 *
 * Usage: node tooling/verify-content.mjs [--no-docs]
 * Requires the POORIA binary (POR_BIN or vendor/pooria/por). Exits non-zero on
 * any mismatch; used by `npm test`, CI and the seed script.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..');
// Resolve the binary to an absolute path: programs are executed with `cwd` set to
// a scratch directory, so a relative POR_BIN would be looked up there and every
// run would fail without a message.
const POR = path.resolve(root, process.env.POR_BIN ?? path.join(root, 'vendor/pooria/por'));

// Samples that need a network listener, the host filesystem or a database
// connection are compile-checked (`por check`) instead of executed: running them
// would block the validator or touch the host. Everything else must really run.
const DOC_COMPILE_ONLY_MARKERS = [
  'Web.serve', 'DB.open(', 'DB.put(', 'use DB.', 'use Web.', 'use API.',
  'use Files.', 'use Net.', 'use HTTP.', 'use Binary.', 'use "helpers"',
  'function(req as Request', 'req.params', 'return API.', 'let db be',
];

async function checkProgram(source) {
  const dir = await fs.mkdtemp(path.join('/tmp', 'pooria-check-'));
  const file = path.join(dir, 'main.pooria');
  try {
    await fs.writeFile(file, source);
    await execFileAsync(POR, ['check', file], { timeout: 20_000, cwd: dir });
    return { ok: true, stdout: '' };
  } catch (error) {
    const detail = [
      error.code ? `spawn/exit: ${error.code}` : '',
      error.signal ? `signal: ${error.signal}` : '',
      typeof error.status === 'number' ? `exit status: ${error.status}` : '',
      (error.stderr ?? '').toString(),
      (error.stdout ?? '').toString(),
      error.stderr === undefined && !error.status ? String(error.message ?? error) : '',
    ]
      .filter(Boolean)
      .join('\n');
    return { ok: false, stdout: '', stderr: detail };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function runProgram(source) {
  const dir = await fs.mkdtemp(path.join('/tmp', 'pooria-verify-'));
  const file = path.join(dir, 'main.pooria');
  try {
    await fs.writeFile(file, source);
    const { stdout } = await execFileAsync(POR, ['run', file], { timeout: 20_000, cwd: dir });
    return { ok: true, stdout };
  } catch (error) {
    const detail = [
      error.code ? `spawn/exit: ${error.code}` : '',
      error.signal ? `signal: ${error.signal}` : '',
      typeof error.status === 'number' ? `exit status: ${error.status}` : '',
      (error.stderr ?? '').toString(),
      (error.stdout ?? '').toString(),
      error.stderr === undefined && !error.status ? String(error.message ?? error) : '',
    ]
      .filter(Boolean)
      .join('\n');
    return { ok: false, stdout: '', stderr: detail };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function verifyExamples() {
  const dir = path.join(root, 'content/examples');
  const index = JSON.parse(await fs.readFile(path.join(dir, 'index.json'), 'utf8'));
  let checked = 0;
  const failures = [];
  for (const entry of index) {
    const source = await fs.readFile(path.join(dir, entry.file), 'utf8');
    const result = await runProgram(source);
    checked++;
    if (!result.ok) {
      failures.push(`${entry.slug}: run failed\n${result.stderr ?? ''}`);
      continue;
    }
    if (result.stdout.replace(/\s+$/, '') !== (entry.expectedOutput ?? '').replace(/\s+$/, '')) {
      failures.push(`${entry.slug}: output mismatch\n  got:\n${result.stdout}\n  want:\n${entry.expectedOutput}`);
    }
  }
  return { checked, failures };
}

async function verifyLessons() {
  const dir = path.join(root, 'content/lessons');
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'));
  let checked = 0;
  const failures = [];
  for (const file of files) {
    const lesson = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
    const result = await runProgram(lesson.solution);
    checked++;
    if (!result.ok) {
      failures.push(`${lesson.slug}: solution failed\n${result.stderr ?? ''}`);
      continue;
    }
    if (result.stdout.replace(/\s+$/, '') !== (lesson.expectedOutput ?? '').replace(/\s+$/, '')) {
      failures.push(`${lesson.slug}: output mismatch\n  got:  ${JSON.stringify(result.stdout)}\n  want: ${JSON.stringify(lesson.expectedOutput)}`);
    }
    // Starter code must at least compile or run without a parse error.
    const starter = await runProgram(lesson.starterCode);
    if (!starter.ok && /parse|expected|unexpected/i.test(starter.stderr ?? '')) {
      failures.push(`${lesson.slug}: starter code does not parse\n${starter.stderr}`);
    }
  }
  return { checked, failures };
}

async function verifyDocs() {
  const dir = path.join(root, 'content/docs');
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md'));
  let checked = 0;
  let compiled = 0;
  let illustrative = 0;
  const failures = [];
  for (const file of files) {
    const text = await fs.readFile(path.join(dir, file), 'utf8');
    const blocks = [...text.matchAll(/```pooria([^\n]*)\n([\s\S]*?)```/g)].map((m) => ({ info: m[1], block: m[2] }));
    for (const { info, block } of blocks) {
      if (/^\s*(type|function|use|let|fix)\b/m.test(block) === false) continue;
      // `no-check` fences illustrate multi-file projects or host-dependent code
      // that cannot be compiled standalone; they are counted, never silently dropped.
      if (/no-check/.test(info)) {
        illustrative++;
        continue;
      }
      const compileOnly =
        /no-run/.test(info) || DOC_COMPILE_ONLY_MARKERS.some((marker) => block.includes(marker));
      if (compileOnly) {
        const result = await checkProgram(block);
        checked++;
        compiled++;
        if (!result.ok) failures.push(`${file}: block does not compile\n${block}\n${result.stderr ?? ''}`);
        continue;
      }
      const result = await runProgram(block);
      checked++;
      if (!result.ok) failures.push(`${file}: block failed\n${block}\n${result.stderr ?? ''}`);
    }
  }
  return { checked, compiled, illustrative, failures };
}

async function main() {
  try {
    await fs.access(POR);
  } catch {
    console.error(`POORIA toolchain not found at ${POR}. Run: npm run bootstrap:por`);
    process.exit(2);
  }
  const includeDocs = !process.argv.includes('--no-docs');
  const results = [await verifyExamples(), await verifyLessons(), ...(includeDocs ? [await verifyDocs()] : [])];
  const checked = results.reduce((sum, r) => sum + r.checked, 0);
  const compiled = results.reduce((sum, r) => sum + (r.compiled ?? 0), 0);
  const illustrative = results.reduce((sum, r) => sum + (r.illustrative ?? 0), 0);
  const failures = results.flatMap((r) => r.failures);
  if (failures.length) {
    console.error(`content verification FAILED (${failures.length} of ${checked})`);
    for (const failure of failures) console.error(`\n- ${failure}`);
    process.exit(1);
  }
  console.log(
    `content verification passed: ${checked} programs checked on ${POR} ` +
      `(${checked - compiled} executed, ${compiled} compile-only, ${illustrative} illustrative)`,
  );
}

await main();
