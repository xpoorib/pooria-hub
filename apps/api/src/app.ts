import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, type Config } from './config.js';
import { Db, nowIso } from './db/index.js';
import { ApiError } from './lib/errors.js';
import { hashIp } from './lib/crypto.js';
import { attachAuth, type AuthContext } from './services/auth.js';
import { registerRoutes } from './routes/index.js';
import { PlaygroundRunner } from './services/playground/runner.js';
import { DocStore } from './services/docs.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext;
    ipHash: string | null;
    startedAt: number;
  }
  interface FastifyInstance {
    config: Config;
    db: Db;
    playground: PlaygroundRunner;
    docs: DocStore;
    /** Every route registered on this instance (used to keep OpenAPI complete). */
    routeTable: () => { method: string; url: string }[];
  }
}

export interface BuildOptions {
  config?: Partial<Config>;
}

export function isAllowedOrigin(origin: string | undefined, cfg: Config, requestHost?: string): boolean {
  if (!origin) return true; // non-browser client: CSRF token / bearer still required
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const allowed = new Set(
    (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean),
  );
  allowed.add(cfg.publicOrigin);
  if (allowed.has(origin.replace(/\/$/, ''))) return true;
  if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') return true;
  // Workspace previews serve the SPA from a per-port *.e2b.app host while the
  // API sits on another port; allow that suffix outside production only, and
  // still require the CSRF double-submit token.
  if (cfg.env !== 'production' && parsed.hostname.endsWith('.e2b.app')) return true;
  void requestHost;
  return false;
}

export async function buildApp(options: BuildOptions = {}): Promise<FastifyInstance> {
  const config = loadConfig(options.config);
  const logOpts: FastifyServerOptions['logger'] =
    config.logLevel === 'silent'
      ? false
      : {
          level: config.logLevel,
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        };

  const app = Fastify({
    logger: logOpts,
    trustProxy: config.trustProxy,
    bodyLimit: config.limits.jsonBodyBytes,
    disableRequestLogging: config.env === 'test',
    requestIdHeader: 'x-request-id',
  });

  app.decorate('config', config);
  app.decorate('db', new Db(path.join(config.dataDir, 'hub.db')));
  app.decorate('playground', new PlaygroundRunner(config));
  const routeTable: { method: string; url: string }[] = [];
  app.addHook('onRoute', (route) => {
    for (const method of Array.isArray(route.method) ? route.method : [route.method]) {
      if (method === 'HEAD' || method === 'OPTIONS') continue;
      routeTable.push({ method, url: route.url });
    }
  });
  app.decorate('routeTable', () => routeTable);
  app.decorate('docs', new DocStore(path.join(config.repoRoot, 'content/docs')));
  app.decorateRequest('ipHash', null);
  app.decorateRequest('startedAt', 0);

  const ipSalt = process.env.IP_HASH_SALT ?? `hub-${config.publicOrigin}`;

  app.addHook('onRequest', async (req) => {
    req.startedAt = Date.now();
    req.ipHash = hashIp(req.ip, ipSalt);
  });

  // CSRF: cookie-authenticated writes need the double-submit token, and any
  // browser Origin we do not recognise is rejected outright.
  app.addHook('preHandler', async (req) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, config, req.headers.host)) {
      throw new ApiError(403, 'origin_not_allowed', 'Request origin is not allowed.');
    }
    const cookieToken = req.cookies?.ph_csrf;
    if (!cookieToken) return; // unauthenticated or bearer-token client
    const header = req.headers['x-csrf-token'];
    if (typeof header !== 'string' || header !== cookieToken) {
      throw new ApiError(403, 'csrf_failed', 'Missing or invalid CSRF token.');
    }
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: Number(process.env.RATE_LIMIT_MAX ?? 600),
    timeWindow: '1 minute',
    allowList: (req) => req.url === '/api/v1/health',
    keyGenerator: (req) => req.ip,
  });
  app.addContentTypeParser(
    ['application/octet-stream', 'application/zip', 'application/x-zip-compressed'],
    { parseAs: 'buffer', bodyLimit: config.limits.maxPackageBytes },
    (_req, body, done) => done(null, body),
  );
  await app.register(multipart, {
    limits: {
      fileSize: config.limits.maxPackageBytes,
      files: 1,
      fields: 12,
      fieldSize: 256 * 1024,
      parts: 16,
    },
  });

  // Hardening headers. The CSP allows blob: workers because Monaco boots its
  // language worker from a blob URL; no eval is used by the shipped bundle
  // (verified against the build output), so 'unsafe-eval' is not granted.
  const secureOrigin = config.publicOrigin.startsWith('https://');
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    secureOrigin ? 'upgrade-insecure-requests' : '',
  ]
    .filter(Boolean)
    .join('; ');
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('content-security-policy', csp);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    reply.header('permissions-policy', 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()');
    reply.header('cross-origin-opener-policy', 'same-origin');
    if (secureOrigin || config.env === 'production') {
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
    void req;
    return payload;
  });

  attachAuth(app);

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.status).send({
        error: { code: error.code, message: error.message, details: error.details },
        requestId: req.id,
      });
    }
    const anyError = error as any;
    if (anyError.statusCode === 413) {
      return reply.status(413).send({
        error: { code: 'payload_too_large', message: 'The request body is too large.' },
        requestId: req.id,
      });
    }
    if (anyError.statusCode === 429) {
      return reply.status(429).send({
        error: { code: 'rate_limited', message: 'Too many requests. Slow down and try again.' },
        requestId: req.id,
      });
    }
    if (anyError.statusCode && anyError.statusCode < 500) {
      return reply.status(anyError.statusCode).send({
        error: { code: anyError.code ?? 'bad_request', message: anyError.message },
        requestId: req.id,
      });
    }
    req.log.error({ err: error }, 'unhandled request error');
    return reply.status(500).send({
      error: { code: 'internal_error', message: 'Internal server error.' },
      requestId: req.id,
    });
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/registry/')) {
      const candidate = path.join(config.repoRoot, 'apps/web/dist/index.html');
      if (fs.existsSync(candidate)) {
        return reply.type('text/html').send(fs.readFileSync(candidate));
      }
    }
    return reply.status(404).send({
      error: { code: 'not_found', message: `No route for ${req.method} ${req.url}` },
      requestId: req.id,
    });
  });

  await registerRoutes(app);

  // Built SPA (production image): served from the same origin as the API.
  const webDist = path.join(config.repoRoot, 'apps/web/dist');
  if (fs.existsSync(path.join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
      decorateReply: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes('/assets/')) res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      },
    });
  }

  app.addHook('onClose', async () => {
    app.db.close();
  });

  app.addHook('onResponse', async (req, reply) => {
    const duration = Date.now() - req.startedAt;
    if (duration > 2000) {
      req.log.warn({ url: req.url, method: req.method, duration, status: reply.statusCode }, 'slow request');
    }
    void nowIso;
  });

  return app;
}
