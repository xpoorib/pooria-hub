import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../lib/errors.js';
import { optionalString, requireString } from '../lib/http.js';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  changePassword,
  clearSessionCookies,
  confirmPasswordReset,
  createSession,
  csrfMatches,
  loginUser,
  newCsrfToken,
  registerUser,
  requestPasswordReset,
  requireUser,
  revokeSession,
  setSessionCookies,
  toPublicUser,
  type UserRow,
} from '../services/auth.js';
import { audit } from '../services/audit.js';
import { nowIso, type Db } from '../db/index.js';
import { newId } from '../lib/ids.js';
import { exchangeOAuthCode, githubOAuthConfigured, oauthAuthorizeUrl } from '../services/github.js';

const registerSchema = z.object({
  username: z.string(),
  email: z.string(),
  password: z.string(),
  displayName: z.string().optional(),
});

const loginSchema = z.object({
  identifier: z.string().optional(),
  username: z.string().optional(),
  email: z.string().optional(),
  password: z.string(),
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw ApiError.validation('Invalid request body.', {
      issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return result.data;
}

function upsertOAuthUser(
  db: Db,
  profile: { login: string; id: number; email: string | null; avatar: string | null },
): UserRow {
  const githubName = `gh-${profile.id}`;
  const existing = db.get<UserRow>('SELECT * FROM users WHERE github = ?', githubName);
  if (existing) return existing;

  let username = profile.login.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 28) || `gh${profile.id}`;
  while (db.get('SELECT 1 AS ok FROM users WHERE username = ?', username)) username = `${username.slice(0, 24)}${Math.floor(Math.random() * 900 + 100)}`;
  const email = profile.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(profile.email) && !db.get('SELECT 1 AS ok FROM users WHERE email = ?', profile.email)
    ? profile.email.toLowerCase()
    : `${username}@users.noreply.pooria-hub.local`;
  const id = newId();
  const now = nowIso();
  db.run(
    `INSERT INTO users (id, username, email, password_hash, role, display_name, github, avatar_url, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 'user', ?, ?, ?, ?, ?)`,
    id,
    username,
    email,
    profile.login,
    githubName,
    profile.avatar,
    now,
    now,
  );
  return db.get<UserRow>('SELECT * FROM users WHERE id = ?', id)!;
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.get('/auth/session', async (req, reply) => {
    let csrf = req.cookies?.[CSRF_COOKIE];
    if (!csrf) {
      csrf = newCsrfToken();
      reply.setCookie(CSRF_COOKIE, csrf, {
        httpOnly: false,
        sameSite: 'lax',
        secure: app.config.cookieSecure === 'always' || app.config.publicOrigin.startsWith('https://'),
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return {
      data: {
        user: req.auth.user,
        csrfToken: csrf,
        registrationOpen: app.config.allowRegistration,
        githubOAuth: githubOAuthConfigured(app.config),
      },
    };
  });

  app.post(
    '/auth/register',
    { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const body = parseBody(registerSchema, req.body);
      const session = await registerUser(
        app.db,
        app.config,
        {
          username: body.username,
          email: body.email,
          password: body.password,
          displayName: optionalString(body.displayName, 'displayName', 80),
        },
        { ipHash: req.ipHash, userAgent: req.headers['user-agent'] ?? null },
      );
      setSessionCookies(reply, app.config, session);
      audit(app.db, {
        actorId: session.user.id,
        action: 'auth.register',
        ipHash: req.ipHash,
      });
      return reply.status(201).send({ data: { user: session.user, expiresAt: session.expiresAt, csrfToken: session.csrfToken } });
    },
  );

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    async (req, reply) => {
      const body = parseBody(loginSchema, req.body);
      const identifier = body.identifier ?? body.username ?? body.email;
      if (!identifier) throw ApiError.validation('Provide a username or email.', { field: 'identifier' });
      const session = await loginUser(
        app.db,
        app.config,
        { identifier, password: body.password },
        { ipHash: req.ipHash, userAgent: req.headers['user-agent'] ?? null },
      );
      setSessionCookies(reply, app.config, session);
      audit(app.db, { actorId: session.user.id, action: 'auth.login', ipHash: req.ipHash });
      return { data: { user: session.user, expiresAt: session.expiresAt, csrfToken: session.csrfToken } };
    },
  );

  app.post('/auth/logout', async (req, reply) => {
    if (req.auth.sessionId) {
      if (req.cookies?.[SESSION_COOKIE] && !csrfMatches(req)) {
        throw new ApiError(403, 'csrf_failed', 'Missing or invalid CSRF token.');
      }
      revokeSession(app.db, req.auth.sessionId);
      audit(app.db, { actorId: req.auth.user?.id ?? null, action: 'auth.logout', ipHash: req.ipHash });
    }
    clearSessionCookies(reply);
    return { data: { ok: true } };
  });

  app.post(
    '/auth/password/reset-request',
    { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
    async (req) => {
      const body = parseBody(z.object({ email: z.string() }), req.body);
      const { token } = requestPasswordReset(app.db, body.email);
      const exposed = token && process.env.EXPOSE_RESET_TOKEN === 'true';
      // Identical response whether or not the account exists (no enumeration).
      return {
        data: {
          message: 'If that email has an account, a reset link has been issued.',
          token: exposed ? token : undefined,
        },
      };
    },
  );

  app.post(
    '/auth/password/reset',
    { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (req) => {
      const body = parseBody(z.object({ token: z.string(), password: z.string() }), req.body);
      await confirmPasswordReset(app.db, requireString(body.token, 'token', { max: 200 }), body.password);
      return { data: { ok: true } };
    },
  );

  app.post('/me/password', async (req) => {
    const user = requireUser(req);
    if (req.cookies?.[SESSION_COOKIE] && !csrfMatches(req)) {
      throw new ApiError(403, 'csrf_failed', 'Missing or invalid CSRF token.');
    }
    const body = parseBody(
      z.object({ currentPassword: z.string(), newPassword: z.string() }),
      req.body,
    );
    await changePassword(app.db, user.id, body.currentPassword, body.newPassword, req.auth.sessionId ?? undefined);
    audit(app.db, { actorId: user.id, action: 'auth.password_change' });
    return { data: { ok: true } };
  });

  app.get('/auth/github', async (req, reply) => {
    if (!githubOAuthConfigured(app.config)) throw ApiError.unavailable('GitHub OAuth is not configured on this instance.');
    const state = newCsrfToken();
    reply.setCookie('ph_oauth_state', state, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 600 });
    return reply.redirect(oauthAuthorizeUrl(app.config, state));
  });

  app.get('/auth/github/callback', async (req, reply) => {
    if (!githubOAuthConfigured(app.config)) throw ApiError.unavailable('GitHub OAuth is not configured on this instance.');
    const query = req.query as { code?: string; state?: string };
    const expectedState = req.cookies?.ph_oauth_state;
    if (!query.code || !query.state || !expectedState || query.state !== expectedState) {
      throw ApiError.badRequest('OAuth state validation failed.');
    }
    reply.clearCookie('ph_oauth_state', { path: '/' });
    const profile = await exchangeOAuthCode(app.config, query.code);
    const user = upsertOAuthUser(app.db, profile);
    const session = createSession(app.db, user, {
      ttlHours: app.config.sessionTtlHours,
      ipHash: req.ipHash,
      userAgent: req.headers['user-agent'] ?? null,
    });
    setSessionCookies(reply, app.config, session);
    audit(app.db, { actorId: user.id, action: 'auth.github_login', ipHash: req.ipHash });
    return reply.redirect('/');
  });

  app.get('/auth/sessions', async (req) => {
    const user = requireUser(req);
    const rows = app.db.all<{ id: string; created_at: string; last_seen_at: string; expires_at: string; user_agent: string | null; revoked_at: string | null }>(
      `SELECT id, created_at, last_seen_at, expires_at, user_agent, revoked_at FROM sessions
       WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      user.id,
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        current: row.id === req.auth.sessionId,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        expiresAt: row.expires_at,
        userAgent: row.user_agent,
        revoked: Boolean(row.revoked_at),
      })),
    };
  });

  app.delete('/auth/sessions/:id', async (req) => {
    const user = requireUser(req);
    if (req.cookies?.[SESSION_COOKIE] && !csrfMatches(req)) {
      throw new ApiError(403, 'csrf_failed', 'Missing or invalid CSRF token.');
    }
    const { id } = req.params as { id: string };
    const row = app.db.get('SELECT 1 AS ok FROM sessions WHERE id = ? AND user_id = ?', id, user.id);
    if (!row) throw ApiError.notFound('Session not found.');
    revokeSession(app.db, id);
    audit(app.db, { actorId: user.id, action: 'auth.session_revoke', targetType: 'session', targetId: id });
    return { data: { ok: true } };
  });

  app.get('/me', async (req) => {
    const user = requireUser(req);
    const row = app.db.get<UserRow>('SELECT * FROM users WHERE id = ?', user.id);
    return { data: { user: row ? toPublicUser(row, true) : user } };
  });
};
