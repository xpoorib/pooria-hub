import type { FastifyInstance, FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import { addHours, nowIso, type Db } from '../db/index.js';
import {
  constantTimeEqual,
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword,
} from '../lib/crypto.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import type { Config } from '../config.js';
import { bearerToken } from '../lib/http.js';

export const SESSION_COOKIE = 'ph_session';
export const CSRF_COOKIE = 'ph_csrf';

export type Role = 'user' | 'moderator' | 'admin';

export interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string | null;
  role: Role;
  display_name: string | null;
  bio: string | null;
  website: string | null;
  github: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  disabled_at: string | null;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string | null;
  role: Role;
  bio: string | null;
  website: string | null;
  github: string | null;
  avatarUrl: string | null;
  createdAt: string;
  email?: string;
}

export interface AuthContext {
  user: PublicUser | null;
  sessionId: string | null;
  csrfToken?: string | null;
}

export function toPublicUser(row: UserRow, includeEmail = false): PublicUser {
  const user: PublicUser = {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    bio: row.bio,
    website: row.website,
    github: row.github,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
  if (includeEmail) user.email = row.email;
  return user;
}

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])?$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;
const RESERVED = new Set([
  'admin', 'administrator', 'root', 'api', 'system', 'pooria', 'registry', 'playground',
  'docs', 'learn', 'community', 'projects', 'moderator', 'support', 'security', 'hub',
  'null', 'undefined', 'anonymous', 'me', 'settings', 'login', 'register', 'publish',
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(username: string): string {
  if (!USERNAME_RE.test(username)) {
    throw ApiError.validation(
      'Username must be 3-32 characters: lowercase letters, digits, hyphen or underscore, starting and ending with a letter or digit.',
      { field: 'username' },
    );
  }
  if (RESERVED.has(username)) throw ApiError.validation('That username is reserved.', { field: 'username' });
  return username;
}

export function validateEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    throw ApiError.validation('Enter a valid email address.', { field: 'email' });
  }
  return email;
}

export function validatePassword(password: string): string {
  if (password.length < 10) {
    throw ApiError.validation('Passwords must be at least 10 characters.', { field: 'password' });
  }
  if (password.length > 200) throw ApiError.validation('Password is too long.', { field: 'password' });
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes < 3) {
    throw ApiError.validation(
      'Use at least three of: lowercase, uppercase, digits, symbols.',
      { field: 'password' },
    );
  }
  return password;
}

export interface SessionInfo {
  token: string;
  csrfToken: string;
  sessionId: string;
  expiresAt: string;
  user: PublicUser;
}

export function createSession(
  db: Db,
  user: UserRow,
  opts: { ttlHours: number; ipHash?: string | null; userAgent?: string | null },
): SessionInfo {
  const token = randomToken(32);
  const csrfToken = randomToken(24);
  const sessionId = newId();
  const now = nowIso();
  const expiresAt = addHours(opts.ttlHours);
  db.run(
    `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, ip_hash, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    sessionId,
    user.id,
    sha256Hex(token),
    now,
    expiresAt,
    now,
    opts.ipHash ?? null,
    (opts.userAgent ?? '').slice(0, 300),
  );
  return { token, csrfToken, sessionId, expiresAt, user: toPublicUser(user, true) };
}

export function findSessionUser(
  db: Db,
  token: string | undefined | null,
): { user: UserRow; sessionId: string } | null {
  if (!token) return null;
  const hash = sha256Hex(token);
  const session = db.get<{ id: string; user_id: string; expires_at: string; revoked_at: string | null; last_seen_at: string }>(
    'SELECT id, user_id, expires_at, revoked_at, last_seen_at FROM sessions WHERE token_hash = ?',
    hash,
  );
  if (!session) return null;
  if (session.revoked_at) return null;
  if (Date.parse(session.expires_at) <= Date.now()) return null;
  const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', session.user_id);
  if (!user || user.disabled_at) return null;
  // Touch at most once every five minutes to keep write pressure low.
  if (Date.now() - Date.parse(session.last_seen_at) > 300_000) {
    db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), session.id);
  }
  return { user, sessionId: session.id };
}

export function revokeSession(db: Db, sessionId: string): void {
  db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', nowIso(), sessionId);
}

export function revokeAllSessions(db: Db, userId: string, exceptId?: string): number {
  const result = db.run(
    'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id <> ?',
    nowIso(),
    userId,
    exceptId ?? '',
  );
  return Number(result.changes ?? 0);
}

export async function registerUser(
  db: Db,
  cfg: Config,
  input: { username: string; email: string; password: string; displayName?: string | null },
  meta: { ipHash?: string | null; userAgent?: string | null },
): Promise<SessionInfo> {
  if (!cfg.allowRegistration) throw ApiError.forbidden('Registration is disabled on this instance.');
  const username = validateUsername(normalizeUsername(input.username));
  const email = validateEmail(input.email);
  validatePassword(input.password);

  const existing = db.get<{ id: string }>('SELECT id FROM users WHERE username = ? OR email = ?', username, email);
  if (existing) throw ApiError.conflict('That username or email is already registered.');

  const passwordHash = await hashPassword(input.password);
  const now = nowIso();
  const id = newId();
  const role: Role = cfg.adminUsers.includes(username) ? 'admin' : 'user';
  db.run(
    `INSERT INTO users (id, username, email, password_hash, role, display_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    username,
    email,
    passwordHash,
    role,
    input.displayName?.trim()?.slice(0, 80) || null,
    now,
    now,
  );
  const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id)!;
  return createSession(db, user, { ttlHours: cfg.sessionTtlHours, ...meta });
}

export async function loginUser(
  db: Db,
  cfg: Config,
  input: { identifier: string; password: string },
  meta: { ipHash?: string | null; userAgent?: string | null },
): Promise<SessionInfo> {
  const identifier = input.identifier.trim().toLowerCase();
  const user = db.get<UserRow>(
    'SELECT * FROM users WHERE username = ? OR email = ?',
    identifier,
    identifier,
  );
  // Always run a hash comparison so timing does not reveal account existence.
  const stored = user?.password_hash ?? 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$';
  const ok = await verifyPassword(input.password, stored);
  if (!user || !ok || user.disabled_at) {
    if (user) db.run('UPDATE users SET failed_logins = failed_logins + 1 WHERE id = ?', user.id);
    throw new ApiError(401, 'invalid_credentials', 'Invalid credentials.');
  }
  db.run('UPDATE users SET failed_logins = 0 WHERE id = ?', user.id);
  return createSession(db, user, { ttlHours: cfg.sessionTtlHours, ...meta });
}

export async function changePassword(
  db: Db,
  userId: string,
  currentPassword: string,
  newPassword: string,
  keepSessionId?: string,
): Promise<void> {
  const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', userId);
  if (!user) throw ApiError.notFound('Account not found.');
  const ok = await verifyPassword(currentPassword, user.password_hash);
  if (!ok) throw ApiError.forbidden('Current password is incorrect.');
  validatePassword(newPassword);
  db.run(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    await hashPassword(newPassword),
    nowIso(),
    userId,
  );
  revokeAllSessions(db, userId, keepSessionId);
}

export function requestPasswordReset(db: Db, email: string): { token: string | null; user: UserRow | null } {
  const user = db.get<UserRow>('SELECT * FROM users WHERE email = ?', email.trim().toLowerCase());
  if (!user) return { token: null, user: null };
  const token = randomToken(32);
  db.run(
    'UPDATE users SET password_reset_hash = ?, password_reset_expires = ? WHERE id = ?',
    sha256Hex(token),
    addHours(1),
    user.id,
  );
  return { token, user };
}

export async function confirmPasswordReset(db: Db, token: string, newPassword: string): Promise<void> {
  const user = db.get<UserRow>(
    'SELECT * FROM users WHERE password_reset_hash = ? AND password_reset_expires > ?',
    sha256Hex(token),
    nowIso(),
  );
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired.');
  validatePassword(newPassword);
  db.run(
    'UPDATE users SET password_hash = ?, password_reset_hash = NULL, password_reset_expires = NULL, updated_at = ? WHERE id = ?',
    await hashPassword(newPassword),
    nowIso(),
    user.id,
  );
  revokeAllSessions(db, user.id);
}

export function requireUser(req: FastifyRequest): PublicUser {
  if (!req.auth?.user) throw ApiError.unauthorized();
  return req.auth.user;
}

export function requireRole(req: FastifyRequest, roles: Role[]): PublicUser {
  const user = requireUser(req);
  if (!roles.includes(user.role)) throw ApiError.forbidden();
  return user;
}

export function setSessionCookies(
  reply: { setCookie: (name: string, value: string, opts?: Record<string, unknown>) => unknown; clearCookie: (name: string, opts?: Record<string, unknown>) => unknown },
  cfg: Config,
  session: { token: string; csrfToken: string; expiresAt: string },
): void {
  const secure =
    cfg.cookieSecure === 'always' || (cfg.cookieSecure === 'auto' && cfg.publicOrigin.startsWith('https://'));
  const maxAge = Math.max(60, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000));
  reply.setCookie(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge,
  });
  reply.setCookie(CSRF_COOKIE, session.csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge,
  });
}

export function clearSessionCookies(reply: {
  clearCookie: (name: string, opts?: Record<string, unknown>) => unknown;
}): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
  reply.clearCookie(CSRF_COOKIE, { path: '/' });
}

/** Reads the session cookie or bearer token on every request. */
export function attachAuth(app: FastifyInstance): void {
  app.addHook('onRequest', async (req) => {
    req.auth = { user: null, sessionId: null };
    const cookieToken = req.cookies?.[SESSION_COOKIE];
    const bearer = bearerToken(req);
    const token = cookieToken || bearer;
    if (!token) return;
    const found = findSessionUser(app.db, token);
    if (!found) return;
    req.auth = {
      user: toPublicUser(found.user, cookieToken ? true : false),
      sessionId: found.sessionId,
      csrfToken: req.cookies?.[CSRF_COOKIE] ?? null,
    };
  });
}

export function csrfMatches(req: FastifyRequest): boolean {
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.headers['x-csrf-token'];
  return Boolean(cookie && typeof header === 'string' && constantTimeEqual(cookie, header));
}

export function newCsrfToken(): string {
  return randomToken(24);
}

export function fingerprintToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
}
