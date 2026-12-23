import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import type { UserProfile, UserRole } from '../types/portal.ts';

// Fallback signing secret when SESSION_SECRET isn't configured. It is saved to the data folder so it
// survives restarts/redeploys; a secret that changes on every start would sign every admin out.
function loadPersistentSecret(): string {
  const file = path.resolve(process.cwd(), 'data', '.session_secret');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch { /* not created yet */ }
  const fresh = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, fresh, { mode: 0o600 });
  } catch (e) {
    console.error('[auth] could not persist session secret; set SESSION_SECRET in the environment.', e);
  }
  return fresh;
}
const EPHEMERAL_SECRET = loadPersistentSecret();
const SESSION_COOKIE_NAME = 'socialspin_session';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days (players)
// Admin/staff stay signed in "forever" (10 years) until they press Logout, change their password,
// or are suspended. The login is still revoked server-side on logout (revoked_tokens / session_version).
const STAFF_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 365 * 10;
// Browsers cap cookie lifetime (~400 days); we re-send the cookie on every request so it keeps sliding forward.
const STAFF_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 400;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be configured with at least 32 characters in production.');
  }
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
  /** Session version. Bumped on password change/reset so every older login stops working. Old tokens without it count as 0. */
  sv?: number;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Cancels one specific login token (used by logout) until it would have expired anyway. */
export function revokeToken(token: string): void {
  const payload = verifySessionToken(token);
  if (!payload) return;
  db.prepare('INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)').run(hashToken(token), payload.exp);
}

export function purgeExpiredRevocations(): void {
  db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(Date.now());
}

export function createSessionToken(userId: string, role: UserRole, sessionVersion = 0): string {
  const payload: SessionPayload = {
    uid: userId,
    role,
    exp: Date.now() + (role === 'admin' || role === 'staff' ? STAFF_TOKEN_TTL_MS : TOKEN_TTL_MS),
    sv: sessionVersion,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (process.env.APP_URL?.startsWith('https://') ?? false);

  const role = verifySessionToken(token)?.role;
  const maxAgeSec =
    role === 'admin' || role === 'staff' ? STAFF_COOKIE_MAX_AGE_SEC : Math.floor(TOKEN_TTL_MS / 1000);
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];

  if (isHttps) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', attributes.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (process.env.APP_URL?.startsWith('https://') ?? false);

  const attributes = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttps) {
    attributes.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attributes.join('; '));
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authViaBearer?: boolean;
}

interface DbUserRow {
  id: string;
  email: string;
  name: string;
  username?: string | null;
  phone?: string | null;
  role: UserRole;
  tier: UserProfile['tier'];
  points: number;
  referral_code: string;
  status: UserProfile['status'];
  oauth_provider: string | null;
  created_at: string;
  session_version?: number;
}

export function mapDbUser(row: DbUserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: row.username || row.name,
    phone: row.phone ?? null,
    role: row.role,
    tier: row.tier,
    points: row.points,
    referralCode: row.referral_code,
    status: row.status,
    oauthProvider: row.oauth_provider,
    createdAt: row.created_at,
  };
}

export function extractTokenFromRequest(req: Request): { token: string | null; viaBearer: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaBearer: true };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, viaBearer: false };
  return { token: null, viaBearer: false };
}

export function csrfProtectIfCookie(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.authViaBearer) {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'XMLHttpRequest') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }
  res.status(403).json({ error: 'CSRF validation failed for cookie-authenticated mutation.' });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const { token, viaBearer } = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }

  const row = db
    .prepare(
      'SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, session_version, phone FROM users WHERE id = ?'
    )
    .get(payload.uid) as DbUserRow | undefined;

  if (!row) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  // Logged-out token, or a login from before the last password change/reset.
  if ((payload.sv ?? 0) !== (row.session_version ?? 0)) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }
  const revoked = db.prepare('SELECT 1 FROM revoked_tokens WHERE token_hash = ?').get(hashToken(token));
  if (revoked) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({ error: 'This account has been suspended. Contact support.' });
    return;
  }

  req.user = mapDbUser(row);
  req.authViaBearer = viaBearer;

  // Keep admin/staff cookies sliding forward so the browser never lets them lapse.
  if (!viaBearer && (row.role === 'admin' || row.role === 'staff')) {
    setSessionCookie(req, res, token);
  }

  csrfProtectIfCookie(req, res, next);
}

export function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || (req.user.role !== 'staff' && req.user.role !== 'admin')) {
      res.status(403).json({ error: 'Authorized support staff access required.' });
      return;
    }
    next();
  });
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}
