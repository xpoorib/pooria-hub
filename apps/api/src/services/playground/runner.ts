/**
 * Isolated execution of untrusted POORIA programs.
 *
 * Layers, outermost first:
 *  1. `docker` mode — one-shot container, no network, read-only rootfs,
 *     memory/cpu/pids limits, non-root user, tmpfs workdir (used whenever a
 *     Docker socket is present; see docs/SECURITY.md).
 *  2. `subprocess` mode — the real `por` binary under `prlimit` rlimits with a
 *     scrubbed environment, a private temp directory, a wall-clock timeout,
 *     output caps, a process-group kill, and a stdlib `use` allow-list that
 *     removes filesystem, network and native-volume modules.
 *  3. `disabled` — public execution is refused and reported as blocked.
 *
 * The POORIA binary is never run with the caller's environment or cwd.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Config } from '../../config.js';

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
  message?: string;
}

const ALLOWED_MODULES_NOTE =
  'The playground blocks modules that reach the filesystem, the network or native storage (Files, Net, HTTP, Web, API, DB, Binary).';

export function checkSource(source: string, cfg: Config): { ok: true } | { ok: false; message: string; diagnostics: Diagnostic[] } {
  if (Buffer.byteLength(source, 'utf8') > cfg.playground.maxSourceBytes) {
    return {
      ok: false,
      message: `Source is larger than ${cfg.playground.maxSourceBytes} bytes.`,
      diagnostics: [],
    };
  }
  if (source.includes('\u0000')) {
    return { ok: false, message: 'Source contains a NUL byte.', diagnostics: [] };
  }
  const blocked = new Set(cfg.playground.blockedModules.map((m) => m.toLowerCase()));
  const diagnostics: Diagnostic[] = [];
  source.split('\n').forEach((lineText, index) => {
    const match = /^\s*use\s+([A-Za-z_][A-Za-z0-9_]*)\s*\./.exec(lineText);
    if (!match) return;
    const moduleName = match[1]!;
    if (blocked.has(moduleName.toLowerCase())) {
      diagnostics.push({
        line: index + 1,
        column: lineText.indexOf('use') + 1,
        severity: 'error',
        message: `Module "${moduleName}" is not available in the playground. ${ALLOWED_MODULES_NOTE}`,
        raw: lineText.trim(),
      });
    }
  });
  if (diagnostics.length > 0) {
    return {
      ok: false,
      message: 'This program uses modules that are disabled in the playground.',
      diagnostics,
    };
  }
  return { ok: true };
}

/** Parses `file:line:col: error: message` diagnostics out of compiler output. */
export function parseDiagnostics(stderr: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const line of stderr.split('\n')) {
    const match = /^(.*?):(\d+):(\d+):\s*(error|warning|note):\s*(.*)$/.exec(line.trim());
    if (match) {
      diagnostics.push({
        line: Number(match[2]),
        column: Number(match[3]),
        severity: match[4] as Diagnostic['severity'],
        message: match[5]!,
        raw: line.trim(),
      });
      continue;
    }
    const severity = /^\s*(error|runtime|panic|warning|note)\b:?\s*(.*)$/i.exec(line);
    if (severity && line.trim()) {
      diagnostics.push({
        line: null,
        column: null,
        severity: severity[1]!.toLowerCase() === 'warning' ? 'warning' : 'error',
        message: severity[2]?.trim() || line.trim(),
        raw: line.trim(),
      });
    }
  }
  return diagnostics;
}

class Semaphore {
  private active = 0;
  private queue: (() => void)[] = [];
  constructor(private readonly max: number, private readonly queueLimit: number) {}

  tryAcquire(): (() => void) | null {
    if (this.active < this.max) {
      this.active++;
      return () => this.release();
    }
    if (this.queue.length >= this.queueLimit) return null;
    let released = false;
    const waiter = new Promise<void>((resolve) => {
      this.queue.push(() => {
        this.active++;
        resolve();
      });
    });
    return () => {
      if (released) return;
      released = true;
      void waiter.then(() => this.release());
    };
  }

  private release(): void {
    this.active--;
    const next = this.queue.shift();
    if (next) next();
  }
}

export class PlaygroundRunner {
  private readonly semaphore: Semaphore;
  readonly isolation: Config['playground']['isolation'];

  constructor(private readonly cfg: Config) {
    this.semaphore = new Semaphore(cfg.playground.maxConcurrent, cfg.playground.queueLimit);
    this.isolation = cfg.playground.isolation;
  }

  get enabled(): boolean {
    if (!this.cfg.playground.enabled) return false;
    if (this.cfg.playground.isolation === 'disabled') return false;
    if (this.cfg.playground.isolation === 'docker') return true;
    return Boolean(this.cfg.pooriaBinary);
  }

  describe(): { enabled: boolean; isolation: string; runtime: string | null; limits: Record<string, unknown> } {
    return {
      enabled: this.enabled,
      isolation: this.cfg.playground.isolation,
      runtime: this.cfg.pooriaBinary,
      limits: {
        timeoutMs: this.cfg.playground.timeoutMs,
        memoryMb: this.cfg.playground.memoryMb,
        cpuSeconds: this.cfg.playground.cpuSeconds,
        maxOutputBytes: this.cfg.playground.maxOutputBytes,
        maxSourceBytes: this.cfg.playground.maxSourceBytes,
        maxConcurrent: this.cfg.playground.maxConcurrent,
        blockedModules: this.cfg.playground.blockedModules,
      },
    };
  }

  async run(source: string): Promise<RunResult> {
    const started = Date.now();
    if (!this.cfg.playground.enabled || this.cfg.playground.isolation === 'disabled') {
      return this.blocked(started, 'Public execution is disabled: no secure sandbox is available on this host.');
    }
    const sourceCheck = checkSource(source, this.cfg);
    if (!sourceCheck.ok) {
      return {
        status: 'error',
        stdout: '',
        stderr: sourceCheck.message + '\n',
        exitCode: null,
        durationMs: Date.now() - started,
        timedOut: false,
        truncated: false,
        diagnostics: sourceCheck.diagnostics,
        isolation: this.cfg.playground.isolation,
        message: sourceCheck.message,
      };
    }

    const release = this.semaphore.tryAcquire();
    if (!release) {
      return {
        status: 'error',
        stdout: '',
        stderr: 'The playground is busy. Try again in a moment.\n',
        exitCode: null,
        durationMs: Date.now() - started,
        timedOut: false,
        truncated: false,
        diagnostics: [],
        isolation: this.cfg.playground.isolation,
        message: 'busy',
      };
    }

    const workRoot = path.join(this.cfg.dataDir, 'playground');
    const dir = path.join(workRoot, randomUUID());
    try {
      await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
      const file = path.join(dir, 'main.pooria');
      await fsp.writeFile(file, source, { mode: 0o600 });
      if (this.cfg.playground.isolation === 'docker') return await this.runDocker(dir, started);
      return await this.runSubprocess(dir, started);
    } catch (error) {
      return {
        status: 'error',
        stdout: '',
        stderr: `Playground runner failure: ${(error as Error).message}\n`,
        exitCode: null,
        durationMs: Date.now() - started,
        timedOut: false,
        truncated: false,
        diagnostics: [],
        isolation: this.cfg.playground.isolation,
        message: 'runner_error',
      };
    } finally {
      release();
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private blocked(started: number, message: string): RunResult {
    return {
      status: 'blocked',
      stdout: '',
      stderr: `${message}\n`,
      exitCode: null,
      durationMs: Date.now() - started,
      timedOut: false,
      truncated: false,
      diagnostics: [],
      isolation: 'disabled',
      message,
    };
  }

  private runDocker(dir: string, started: number): Promise<RunResult> {
    const { timeoutMs, memoryMb, cpuSeconds, maxOutputBytes } = this.cfg.playground;
    const args = [
      'run', '--rm', '--init',
      '--network', 'none',
      '--memory', `${memoryMb}m`,
      '--memory-swap', `${memoryMb}m`,
      '--cpus', '0.5',
      '--pids-limit', '64',
      '--read-only',
      '--tmpfs', '/tmp:rw,noexec,nosuid,size=8m',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--user', '65534:65534',
      '-v', `${dir}:/work:ro`,
      this.cfg.playground.dockerImage,
      'run', '/work/main.pooria',
    ];
    return this.spawnAndCollect('docker', args, dir, started, { limitOverride: maxOutputBytes, cpuSeconds, timeoutMs });
  }

  private runSubprocess(dir: string, started: number): Promise<RunResult> {
    const por = this.cfg.pooriaBinary;
    if (!por) {
      return Promise.resolve(this.blocked(started, 'The POORIA toolchain (`por`) is not installed on this host.'));
    }
    const { timeoutMs, memoryMb, cpuSeconds, maxOutputBytes } = this.cfg.playground;
    const args = [
      `--cpu=${cpuSeconds}`,
      `--as=${memoryMb * 1024 * 1024}`,
      '--nproc=64',
      '--nofile=128',
      `--fsize=${Math.max(1024 * 1024, maxOutputBytes)}`,
      '--core=0',
      por,
      'run',
      'main.pooria',
    ];
    return this.spawnAndCollect('prlimit', args, dir, started, { limitOverride: maxOutputBytes, cpuSeconds, timeoutMs });
  }

  private spawnAndCollect(
    command: string,
    args: string[],
    cwd: string,
    started: number,
    opts: { limitOverride: number; cpuSeconds: number; timeoutMs: number },
  ): Promise<RunResult> {
    return new Promise<RunResult>((resolve) => {
      const child = spawn(command, args, {
        cwd,
        env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: cwd, TMPDIR: cwd, LANG: 'C.UTF-8' },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
        shell: false,
      });

      let stdout = '';
      let stderr = '';
      let truncated = false;
      let timedOut = false;

      const cap = (chunk: Buffer, target: 'out' | 'err') => {
        const text = chunk.toString('utf8');
        if (target === 'out') {
          stdout += text;
          if (stdout.length > opts.limitOverride) {
            stdout = stdout.slice(0, opts.limitOverride);
            truncated = true;
            kill();
          }
        } else {
          stderr += text;
          if (stderr.length > opts.limitOverride) {
            stderr = stderr.slice(0, opts.limitOverride);
            truncated = true;
            kill();
          }
        }
      };

      const kill = () => {
        try {
          if (child.pid) process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            /* already gone */
          }
        }
      };

      const timer = setTimeout(() => {
        timedOut = true;
        kill();
      }, opts.timeoutMs);

      child.stdout?.on('data', (c: Buffer) => cap(c, 'out'));
      child.stderr?.on('data', (c: Buffer) => cap(c, 'err'));
      child.on('error', (error) => {
        clearTimeout(timer);
        resolve({
          status: 'error',
          stdout,
          stderr: `Failed to start the sandbox: ${error.message}\n`,
          exitCode: null,
          durationMs: Date.now() - started,
          timedOut: false,
          truncated,
          diagnostics: [],
          isolation: this.cfg.playground.isolation,
          message: 'spawn_failed',
        });
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        // Clean up any process the program managed to leave behind.
        kill();
        const durationMs = Date.now() - started;
        const diagnostics = parseDiagnostics(stderr);
        // A runtime fault prints a bare message; surface it as one diagnostic so
        // the UI can show it next to compiler errors.
        if (diagnostics.length === 0 && stderr.trim()) {
          const first = stderr.trim().split('\n')[0]!.trim();
          if (first) diagnostics.push({ line: null, column: null, severity: 'error', message: first, raw: first });
        }
        // prlimit kills a CPU-bound program with SIGKILL before the wall-clock
        // timer fires; that is still a time-limit termination, not a crash.
        const cpuKilled = signal === 'SIGKILL' && !timedOut;
        const killed = timedOut || cpuKilled;
        let status: RunResult['status'];
        if (killed) status = 'timeout';
        else if (code === 0) status = 'succeeded';
        else if (code === null) status = 'error';
        else status = 'failed';
        let notice = '';
        if (timedOut) notice = `Execution exceeded the ${opts.timeoutMs} ms time limit and was killed.\n`;
        else if (cpuKilled) notice = `Execution exceeded the ${opts.cpuSeconds}s CPU limit and was killed.\n`;
        if (truncated) notice += `Output was truncated at ${opts.limitOverride} bytes.\n`;
        resolve({
          status,
          stdout,
          stderr: notice + stderr,
          exitCode: code === null ? null : code,
          durationMs,
          timedOut: killed,
          truncated,
          diagnostics,
          isolation: this.cfg.playground.isolation,
        });
      });
    });
  }
}

export function cleanupPlaygroundDirs(cfg: Config, maxAgeMs = 60 * 60 * 1000): void {
  const root = path.join(cfg.dataDir, 'playground');
  if (!fs.existsSync(root)) return;
  for (const entry of fs.readdirSync(root)) {
    const full = path.join(root, entry);
    try {
      const stat = fs.statSync(full);
      if (Date.now() - stat.mtimeMs > maxAgeMs) fs.rmSync(full, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
