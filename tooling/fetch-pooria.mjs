#!/usr/bin/env node
/**
 * Bootstraps the POORIA toolchain used by the playground, the content verifier
 * and the registry seed: clones the language repository, builds `por` with make,
 * and keeps the official registry tree next to it.
 *
 * Idempotent. Override the source with POORIA_LANGUAGE_DIR (an existing checkout)
 * or POORIA_REPO / POORIA_REF.
 *
 * Requires: git, make, a C11 compiler and python3 (the stdlib embed step).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const vendor = path.join(root, 'vendor');
const checkout = path.join(vendor, 'pooria-language');
const binary = path.join(vendor, 'pooria', 'por');
const repo = process.env.POORIA_REPO ?? 'https://github.com/xpoorib/pooria-language.git';
const ref = process.env.POORIA_REF ?? 'main';
const isSha = /^[0-9a-f]{7,40}$/i.test(ref);
// Some upstream revisions are only known-good with GCC <= 14; callers can pin a
// compiler with POORIA_CC. The CI workflow deliberately does not pin one (a
// gcc-12 pin was tried and reverted after it failed to explain a CI failure).
const cc = process.env.POORIA_CC ?? '';

function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, stdio: 'inherit' });
}

fs.mkdirSync(path.join(vendor, 'pooria'), { recursive: true });

const external = process.env.POORIA_LANGUAGE_DIR;
let sourceDir = external ? path.resolve(external) : checkout;

if (!external) {
  if (!fs.existsSync(path.join(checkout, '.git'))) {
    fs.mkdirSync(vendor, { recursive: true });
    if (isSha) {
      // A commit cannot be passed to `git clone --branch`; fetch it directly so
      // CI builds exactly the revision this repository was verified against.
      console.log(`[por] fetching ${ref} from ${repo} -> ${checkout}`);
      fs.mkdirSync(checkout, { recursive: true });
      run('git', ['init', '--quiet'], checkout);
      run('git', ['remote', 'add', 'origin', repo], checkout);
      run('git', ['fetch', '--depth', '1', 'origin', ref], checkout);
      run('git', ['checkout', '--quiet', 'FETCH_HEAD'], checkout);
    } else {
      console.log(`[por] cloning ${repo} (${ref}) -> ${checkout}`);
      run('git', ['clone', '--depth', '1', '--branch', ref, repo, checkout], root);
    }
  } else {
    // A cached checkout (CI restores vendor/pooria-language from the Actions
    // cache) may point at an older pin. Sync it to the requested ref instead of
    // silently building the wrong revision while SOURCE.json claims otherwise.
    const head = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    let wanted;
    try {
      wanted = execFileSync('git', ['-C', checkout, 'rev-parse', ref], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      wanted = ref; // Not present locally yet: fetch it below.
    }
    if (head === wanted) {
      console.log(`[por] existing checkout already at ${head}`);
    } else {
      console.log(`[por] updating checkout ${head} -> ${wanted}`);
      run('git', ['fetch', '--depth', '1', 'origin', ref], checkout);
      run('git', ['checkout', '--quiet', 'FETCH_HEAD'], checkout);
    }
  }
}

const porInSource = path.join(sourceDir, 'por');
const buildFile = path.join(vendor, 'pooria', 'BUILD.json');
const headSha = execFileSync('git', ['-C', sourceDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
let previousBuild = null;
try {
  previousBuild = JSON.parse(fs.readFileSync(buildFile, 'utf8'));
} catch {
  previousBuild = null;
}
const wantedCc = cc || 'default';
const compilerChanged = previousBuild && previousBuild.cc !== wantedCc;
const revisionChanged = previousBuild && previousBuild.commit !== headSha;
if (!fs.existsSync(porInSource) || compilerChanged || revisionChanged) {
  const why = compilerChanged
    ? ' — compiler changed, rebuilding'
    : revisionChanged
      ? ' — checkout changed, rebuilding'
      : '';
  console.log(
    `[por] building the toolchain (make${cc ? ` CC=${cc}` : ''})${why} — this takes about 10 seconds`,
  );
  if (compilerChanged || revisionChanged) execFileSync('make', ['clean'], { cwd: sourceDir, stdio: 'inherit' });
  execFileSync('make', [], {
    cwd: sourceDir,
    stdio: 'inherit',
    env: cc ? { ...process.env, CC: cc } : process.env,
  });
} else {
  console.log('[por] toolchain already built');
}

fs.copyFileSync(porInSource, binary);
fs.chmodSync(binary, 0o755);

const version = execFileSync(binary, ['version'], { encoding: 'utf8' }).trim();
console.log(`[por] ready: ${binary} (${version})`);

// Record which compiler produced the binary so a cached checkout built with a
// different compiler is rebuilt instead of silently reused.
fs.writeFileSync(
  buildFile,
  JSON.stringify({ ref, commit: headSha, cc: wantedCc, builtAt: new Date().toISOString() }, null, 2) + '\n',
);

// Persist where the toolchain came from so the API and seed can report it.
fs.writeFileSync(
  path.join(vendor, 'pooria', 'SOURCE.json'),
  JSON.stringify(
    {
      repo,
      ref,
      commit: execFileSync('git', ['-C', sourceDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      version,
      source: path.relative(root, sourceDir),
      registry: fs.existsSync(path.join(sourceDir, 'registry'))
        ? path.relative(root, path.join(sourceDir, 'registry'))
        : null,
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
);
