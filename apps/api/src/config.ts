/**
 * Runtime configuration for the POORIA Hub API.
 *
 * Everything is environment-driven so the same build runs locally, in CI and
 * in containers. No secret has a non-empty default.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/**
 * The repository root (contains package.json workspaces + content/).
 * Discovered by walking up from the working directory so the API can be started
 * from the repo root, from apps/api, or from a built dist directory.
 */
export function findRepoRoot(start = process.cwd()): string {
  let current = path.resolve(start);
  for (let depth = 0; depth < 6; depth++) {
    const manifest = path.join(current, 'package.json');
    if (existsSync(manifest) && existsSync(path.join(current, 'content'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(process.env.HUB_ROOT ?? process.cwd());
}

const repoRoot = findRepoRoot();

/** Candidate locations for the POORIA toolchain binary. */
function resolvePorBinary(explicit: string | undefined): string | null {
  const candidates = [
    explicit ? path.resolve(explicit) : undefined,
    path.join(repoRoot, 'vendor/pooria/por'),
    '/usr/local/bin/por',
    'por',
  ].filter((c): c is string => Boolean(c));
  for (const candidate of candidates) {
    if (candidate === 'por') {
      // Let spawn() resolve it through PATH.
      return candidate;
    }
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export type IsolationMode = 'docker' | 'subprocess' | 'disabled';

export interface Config {
  env: 'development' | 'test' | 'production';
  repoRoot: string;
  host: string;
  port: number;
  dataDir: string;
  publicOrigin: string;
  sessionTtlHours: number;
  cookieSecure: 'auto' | 'always' | 'never';
  allowRegistration: boolean;
  adminUsers: string[];
  porBinary: string | null;
  playground: {
    enabled: boolean;
    isolation: IsolationMode;
    dockerImage: string;
    timeoutMs: number;
    memoryMb: number;
    cpuSeconds: number;
    maxOutputBytes: number;
    maxSourceBytes: number;
    maxConcurrent: number;
    queueLimit: number;
    blockedModules: string[];
    snippetTtlDays: number;
  };
  github: {
    token: string | null;
    repo: string;
    oauthClientId: string | null;
    oauthClientSecret: string | null;
  };
  limits: {
    maxPackageBytes: number;
    maxEntries: number;
    maxEntryBytes: number;
    totalUncompressedBytes: number;
    reportBodyBytes: number;
    jsonBodyBytes: number;
  };
  trustProxy: boolean;
  logLevel: string;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = (process.env.NODE_ENV as Config['env']) || 'development';
  const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(repoRoot, 'data'));
  const publicOrigin = (process.env.PUBLIC_ORIGIN ?? 'http://localhost:5173').replace(/\/$/, '');

  const isolation = (process.env.PLAYGROUND_ISOLATION ?? 'auto') as IsolationMode | 'auto';
  const dockerSocket = existsSync('/var/run/docker.sock');
  const resolvedIsolation: IsolationMode =
    isolation === 'auto' ? (dockerSocket ? 'docker' : 'subprocess') : isolation;

  const base: Config = {
    env,
    repoRoot,
    host: process.env.HOST ?? '0.0.0.0',
    port: int(process.env.PORT, 8787),
    dataDir,
    publicOrigin,
    sessionTtlHours: int(process.env.SESSION_TTL_HOURS, 24 * 30),
    cookieSecure: (process.env.COOKIE_SECURE as Config['cookieSecure']) ?? 'auto',
    allowRegistration: bool(process.env.ALLOW_REGISTRATION, true),
    adminUsers: (process.env.ADMIN_USERS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    porBinary: resolvePorBinary(process.env.POR_BIN),
    playground: {
      enabled: bool(process.env.PLAYGROUND_ENABLED, true),
      isolation: resolvedIsolation,
      dockerImage: process.env.PLAYGROUND_DOCKER_IMAGE ?? 'pooria/pooria-sandbox:0.1.0',
      timeoutMs: int(process.env.PLAYGROUND_TIMEOUT_MS, 5000),
      memoryMb: int(process.env.PLAYGROUND_MEMORY_MB, 256),
      cpuSeconds: int(process.env.PLAYGROUND_CPU_SECONDS, 2),
      maxOutputBytes: int(process.env.PLAYGROUND_MAX_OUTPUT_BYTES, 64 * 1024),
      maxSourceBytes: int(process.env.PLAYGROUND_MAX_SOURCE_BYTES, 64 * 1024),
      maxConcurrent: int(process.env.PLAYGROUND_MAX_CONCURRENT, 2),
      queueLimit: int(process.env.PLAYGROUND_QUEUE_LIMIT, 20),
      blockedModules: (
        process.env.PLAYGROUND_BLOCKED_MODULES ??
        'Files,Net,HTTP,Web,API,DB,Binary'
      )
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      snippetTtlDays: int(process.env.SNIPPET_TTL_DAYS, 90),
    },
    github: {
      token: process.env.GITHUB_TOKEN ?? null,
      repo: process.env.GITHUB_REPO ?? 'xpoorib/pooria-language',
      oauthClientId: process.env.GITHUB_OAUTH_CLIENT_ID ?? null,
      oauthClientSecret: process.env.GITHUB_OAUTH_CLIENT_SECRET ?? null,
    },
    limits: {
      maxPackageBytes: int(process.env.MAX_PACKAGE_BYTES, 32 * 1024 * 1024),
      maxEntries: int(process.env.MAX_PACKAGE_ENTRIES, 1024),
      maxEntryBytes: int(process.env.MAX_ENTRY_BYTES, 32 * 1024 * 1024),
      totalUncompressedBytes: int(process.env.MAX_TOTAL_UNCOMPRESSED, 64 * 1024 * 1024),
      reportBodyBytes: int(process.env.MAX_REPORT_BYTES, 16 * 1024),
      jsonBodyBytes: int(process.env.MAX_JSON_BYTES, 1024 * 1024),
    },
    trustProxy: bool(process.env.TRUST_PROXY, true),
    logLevel: process.env.LOG_LEVEL ?? (env === 'test' ? 'silent' : 'info'),
  };

  return { ...base, ...overrides };
}
