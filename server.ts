import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import type { Request, Response } from 'express';
import { db, generateId, generateReferralCode, initDatabase } from './src/server/db.ts';
import {
  clearSessionCookie,
  extractTokenFromRequest,
  createSessionToken,
  hashPassword,
  mapDbUser,
  purgeExpiredRevocations,
  requireAdmin,
  requireAuth,
  requireStaff,
  revokeToken,
  setSessionCookie,
  verifyPassword,
} from './src/server/auth.ts';
import type { AuthenticatedRequest } from './src/server/auth.ts';
import type { GameLinkPayload, PlayerTier, UserRole } from './src/types/portal.ts';
import {
  getSubscriptionOwner,
  getVapidKeys,
  initPush,
  isAllowedPushEndpoint,
  markPlayerPushOffIfNone,
  pushToAdmins,
  pushToUsers,
  removeSubscription,
  saveSubscription,
} from './src/server/push.ts';

import { normalizePhone, PHONE_HELP } from './src/lib/phone.ts';

initDatabase();
initPush();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SITE_NAME = process.env.SITE_NAME?.trim() || 'Social Spin';
const SITE_URL = (process.env.SITE_URL?.trim() || process.env.APP_URL?.trim() || 'https://your-domain.com').replace(/\/+$/, '');

// Supabase Auth (email verification + Google sign-in). Only the public URL and publishable key are used here.
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/[\\/\s]+$/, '');
const SUPABASE_KEY = (
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
).trim();
const SUPABASE_ENABLED = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(SUPABASE_URL) && !SUPABASE_URL.includes('your-project') && SUPABASE_KEY.length > 20 && !SUPABASE_KEY.startsWith('your-');

app.set('trust proxy', 1);

// --- Bandwidth (egress) savers ---
// 1) Gzip every text response (JSON, HTML, JS, CSS) — usually 70-80% smaller.
app.use(compression({ threshold: 512 }));
// 2) API GETs: let the browser revalidate with an ETag. When nothing changed (most chat polls) the server
//    answers "304 Not Modified" with an empty body instead of re-sending the whole message list.
//    Routes that set their own Cache-Control (e.g. no-store) still override this.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('Vary', 'Authorization, Cookie, Accept-Encoding');
  }
  next();
});
// Chat routes accept base64 file attachments, so they get a larger body limit than the rest of the API.
// Login is checked BEFORE the body is parsed, so anonymous visitors can't make the server chew through 8 MB requests.
app.use('/api/conversations', requireAuth, express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));

// Basic security headers without an additional runtime dependency.
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.NODE_ENV === 'production') {
    // Tell browsers to always use HTTPS for this site (1 year). No includeSubDomains/preload on purpose.
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    // Only run scripts/styles/media from this site (+ Google Fonts). Blocks injected third-party scripts.
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: data:",
        `connect-src 'self'${SUPABASE_ENABLED ? ` ${SUPABASE_URL}` : ''}`,
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ')
    );
  }
  next();
});

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(limit: number, windowMs: number) {
  return (req: Request, res: Response, next: () => void) => {
    const key = `${req.ip || req.socket.remoteAddress || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) if (bucket.resetAt <= now) rateBuckets.delete(key);
}, 60_000).unref();

// Per-player limiter (support staff and admins are exempt). Keyed by account, not IP, so it can't be dodged by switching networks.
function userRateLimit(name: string, limit: number, windowMs: number) {
  return (req: AuthenticatedRequest, res: Response, next: () => void) => {
    const user = req.user;
    if (!user || user.role === 'staff' || user.role === 'admin') {
      next();
      return;
    }
    const key = `u:${user.id}:${name}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      const minutes = Math.max(1, Math.ceil((bucket.resetAt - now) / 60_000));
      res.status(429).json({ error: `Message limit reached. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });
      return;
    }
    next();
  };
}

// Daily upload allowance per player (kept in memory; resets if the server restarts).
const MAX_UPLOADS_PER_DAY = 20;
const MAX_UPLOAD_BYTES_PER_DAY = 40 * 1024 * 1024;
const uploadUsage = new Map<string, { count: number; bytes: number; resetAt: number }>();
function consumeUploadQuota(userId: string, bytes: number): boolean {
  const now = Date.now();
  let usage = uploadUsage.get(userId);
  if (!usage || usage.resetAt <= now) {
    usage = { count: 0, bytes: 0, resetAt: now + 24 * 60 * 60_000 };
    uploadUsage.set(userId, usage);
  }
  if (usage.count + 1 > MAX_UPLOADS_PER_DAY || usage.bytes + bytes > MAX_UPLOAD_BYTES_PER_DAY) return false;
  usage.count += 1;
  usage.bytes += bytes;
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, usage] of uploadUsage) if (usage.resetAt <= now) uploadUsage.delete(key);
}, 10 * 60_000).unref();

// Generic counter: returns false once `limit` hits inside the window. Used for referral abuse limits.
function hitBucket(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

// Account lockout after repeated wrong passwords (per account, so many IPs can't guess one password).
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60_000;
// Referral abuse limits.
const MAX_REFERRALS_PER_PLAYER = 25;
const MAX_REFERRAL_SIGNUPS_PER_IP_PER_DAY = 3;
// Used so a login for an unknown account takes as long as one for a real account.
let dummyPasswordHash: string | null = null;

purgeExpiredRevocations();
setInterval(() => {
  try { purgeExpiredRevocations(); } catch (e) { console.error('[revoked_tokens cleanup]', e); }
}, 60 * 60_000).unref();

function requireProductionConfig(): void {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET is required in production and must be at least 32 characters.');
}
requireProductionConfig();

function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.length <= 160;
}

/** Players (not staff/admins) must have a phone number on file. */
function needsPhone(user: { role: UserRole; phone?: string | null }): boolean {
  return user.role === 'customer' && !user.phone;
}

function requirePhone(req: AuthenticatedRequest, res: Response, next: () => void): void {
  if (needsPhone(req.user!)) {
    res.status(403).json({ error: 'Please add your phone number to continue. Refresh the page to see the form.', code: 'phone_required' });
    return;
  }
  next();
}

function isValidUsername(username: unknown): username is string {
  return typeof username === 'string' && /^[a-zA-Z0-9_]{3,24}$/.test(username.trim());
}

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  const siteName = SITE_NAME;
  const siteUrl = SITE_URL;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[password-reset] Configure RESEND_API_KEY and MAIL_FROM. Reset URL: ${resetUrl}`);
      return;
    }
    throw new Error('Password reset email service is not configured.');
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#041413;font-family:'Segoe UI',system-ui,sans-serif;color:#e2f0ef;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#041413;padding:40px 0;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0"
             style="background:linear-gradient(135deg,#0a2725,#071c1a);border:1px solid rgba(232,89,12,0.4);
                    border-radius:16px;overflow:hidden;max-width:520px;width:100%;">
        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#e11d48,#e8590c);padding:28px 32px;text-align:center;">
            <h1 style="margin:0;font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px;">
              🎰 ${siteName}
            </h1>
            <p style="margin:6px 0 0;font-size:13px;color:rgba(255,255,255,0.75);">Reset your password</p>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:32px;">
            <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#cbe1df;">
              We received a request to reset the password for your <strong>${siteName}</strong> account.
            </p>
            <p style="margin:0 0 24px;font-size:14px;color:#94b8b4;">
              Click the button below — this link expires in <strong style="color:#ff5d73;">30 minutes</strong>
              and can only be used once.
            </p>
            <!-- CTA Button -->
            <div style="text-align:center;margin:0 0 24px;">
              <a href="${resetUrl}"
                 style="display:inline-block;padding:14px 32px;border-radius:50px;
                        background:linear-gradient(135deg,#e11d48,#e8590c);
                        color:#fff;font-weight:900;font-size:15px;text-decoration:none;
                        letter-spacing:0.3px;box-shadow:0 4px 20px rgba(225,29,72,0.5);">
                Reset your password
              </a>
            </div>
            <!-- Fallback link -->
            <p style="margin:0 0 8px;font-size:12px;color:#648b87;">If the button doesn't work, copy and paste this link:</p>
            <p style="margin:0 0 24px;font-size:11px;word-break:break-all;color:#e8590c;">${resetUrl}</p>
            <hr style="border:none;border-top:1px solid rgba(232,89,12,0.2);margin:0 0 20px;">
            <p style="margin:0;font-size:12px;color:#648b87;line-height:1.5;">
              If you did not request a password reset, you can safely ignore this email.
              Your password will not change.<br><br>
              — The <a href="${siteUrl}" style="color:#e8590c;text-decoration:none;">${siteName}</a> Team
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `Reset your ${siteName} password`,
      html,
    }),
  });
  if (!response.ok) throw new Error(`Password reset email failed with status ${response.status}.`);
}

function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/** Players may type anything in a referral box: ignore case and stray spaces, then match against real codes. */
function normalizeReferralInput(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, '').toUpperCase().slice(0, 24);
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function computeTierFromPoints(points: number): PlayerTier {
  if (points >= 10000) return 'Diamond';
  if (points >= 5000) return 'Platinum';
  if (points >= 2000) return 'Gold';
  if (points >= 750) return 'Silver';
  return 'Bronze';
}

// Track short-lived OAuth state values in memory
const pendingOAuthStates = new Map<string, number>();

function cleanupOAuthStates(): void {
  const now = Date.now();
  for (const [k, exp] of pendingOAuthStates.entries()) {
    if (exp < now) pendingOAuthStates.delete(k);
  }
}

// ==========================================
// AUTHENTICATION & BOOTSTRAP ROUTES
// ==========================================

app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
  const adminRow = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
  const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());

  res.json({
    hasAdmin: adminRow.count > 0,
    envPasscodeConfigured,
    googleOAuthConfigured: googleConfigured,
  });
});

app.post('/api/auth/claim-admin', rateLimit(5, 15 * 60_000), (req: Request, res: Response) => {
  const { name, username, email, password, passcode } = req.body ?? {};
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (existingAdmin) {
    res.status(403).json({ error: 'An administrator account has already been established.' });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (!envPasscode) {
    res.status(503).json({ error: 'Administrator bootstrap is disabled until ADMIN_PASSCODE is configured.' });
    return;
  }
  if (typeof passcode !== 'string' || passcode.length !== envPasscode.length) {
    res.status(403).json({ error: 'Invalid administrator setup passcode.' });
    return;
  }
  const a = Buffer.from(passcode);
  const b = Buffer.from(envPasscode);
  if (!crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ error: 'Invalid administrator setup passcode.' });
    return;
  }

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const cleanName = clampString(name, 80);
  const cleanUsername = clampString(username, 24);
  if (!isValidUsername(cleanUsername)) {
    res.status(400).json({ error: 'Username must be 3-24 characters using letters, numbers, or underscores.' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const duplicate = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(normalizedEmail, cleanUsername);
  if (duplicate) {
    res.status(409).json({ error: 'An account with this email or username already exists.' });
    return;
  }

  const id = generateId('usr');
  const now = new Date().toISOString();
  const refCode = generateReferralCode(cleanName);
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, email, username, name, password_hash, oauth_provider, role, tier, points, referral_code, referred_by, status, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, 'admin', 'Diamond', 12000, ?, NULL, 'active', ?)
  `).run(id, normalizedEmail, cleanUsername, cleanName, passwordHash, refCode, now);

  db.prepare(`
    INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at)
    VALUES (?, ?, ?, ?, 'system', 0, 'admin', ?)
  `).run(
    generateId('ntf'),
    id,
    'Administrator Access Activated',
    'Your primary administrator account is active. You can manage game links, payment templates, staff permissions, and support queues.',
    now
  );

  const token = createSessionToken(id, 'admin');
  setSessionCookie(req, res, token);

  const user = db
    .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users WHERE id = ?')
    .get(id) as Parameters<typeof mapDbUser>[0];

  res.status(201).json({ user: mapDbUser(user), token });
});

app.post('/api/auth/register', rateLimit(8, 10 * 60_000), (req: Request, res: Response) => {
  // With Supabase configured, accounts must be created through the verified-email sign-up (or Google),
  // otherwise anyone could skip email verification by calling this endpoint directly.
  if (SUPABASE_ENABLED && process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: 'Please sign up from the Sign Up page. Email verification is required.' });
    return;
  }
  const { name, email, password, referralCode, phone } = req.body ?? {};
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const cleanName = clampString(name, 80);
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Display name must be at least 2 characters.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  // A phone number is mandatory for every player.
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) {
    res.status(400).json({ error: PHONE_HELP });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email is already registered.' });
    return;
  }

  // Auto-derive a unique username from the display name (same logic as Google OAuth)
  const baseUsername = cleanName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || `player`;
  let cleanUsername = baseUsername;
  let suffix = 1;
  while (db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUsername)) {
    cleanUsername = `${baseUsername}${suffix++}`;
  }

  let referrerId: string | null = null;
  const cleanRef = normalizeReferralInput(referralCode);
  if (cleanRef) {
    const referrer = db.prepare('SELECT id, points FROM users WHERE referral_code = ?').get(cleanRef) as
      | { id: string; points: number }
      | undefined;
    if (referrer) {
      const paidSoFar = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by = ?').get(referrer.id) as { c: number }).c;
      const ipOk = hitBucket(`ref-ip:${req.ip || 'unknown'}`, MAX_REFERRAL_SIGNUPS_PER_IP_PER_DAY, 24 * 60 * 60_000);
      // Over the limit: the account is still created, it just gets no referral bonus (nobody gets an error to probe).
      if (paidSoFar < MAX_REFERRALS_PER_PLAYER && ipOk) {
        referrerId = referrer.id;
      }
    }
  }

  const id = generateId('usr');
  const now = new Date().toISOString();
  const myRefCode = generateReferralCode(cleanName);
  const passwordHash = hashPassword(password);
  const startingPoints = referrerId ? 1200 : 1000;

  const createTx = db.transaction(() => {
    db.prepare(`
      INSERT INTO users (id, email, username, name, password_hash, oauth_provider, role, tier, points, referral_code, referred_by, status, phone, created_at, referral_entered)
      VALUES (?, ?, ?, ?, ?, NULL, 'customer', ?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(id, normalizedEmail, cleanUsername, cleanName, passwordHash, computeTierFromPoints(startingPoints), startingPoints, myRefCode, referrerId, cleanPhone, now, cleanRef || null);

    db.prepare(`
      INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at)
      VALUES (?, ?, ?, ?, 'promo', 0, 'dashboard', ?)
    `).run(
      generateId('ntf'),
      id,
      'Welcome to Social Spin',
      'Select any game title to automatically open a concierge setup request in Support Chat.',
      now
    );

    db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`).run(
      generateId('pts'), id, startingPoints, 0, startingPoints, 'Welcome points', now
    );

    if (referrerId) {
      const refUser = db.prepare('SELECT points FROM users WHERE id = ?').get(referrerId) as { points: number };
      const newPoints = refUser.points + 200;
      db.prepare('UPDATE users SET points = ?, tier = ? WHERE id = ?').run(
        newPoints,
        computeTierFromPoints(newPoints),
        referrerId
      );
      db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
        generateId('pts'), referrerId, 200, refUser.points, newPoints, `Referral from ${cleanName}`, id, now
      );
      db.prepare(`
        INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at)
        VALUES (?, ?, ?, ?, 'tier', 0, 'refer-earn', ?)
      `).run(
        generateId('ntf'),
        referrerId,
        'New referral joined',
        `${cleanName} joined using your referral link.`,
        now
      );
    }
  });

  createTx();

  const token = createSessionToken(id, 'customer');
  setSessionCookie(req, res, token);

  const user = db
    .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users WHERE id = ?')
    .get(id) as Parameters<typeof mapDbUser>[0];

  res.status(201).json({ user: mapDbUser(user), token });
});

// ---------------------------------------------------------------------------
// Admin / staff sign-in: password first, then a 6-digit code emailed to the account.
// Emergency switch: ADMIN_OTP=off (server env only) turns the code step off.
// ---------------------------------------------------------------------------
const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS = 4;
const OTP_RESEND_COOLDOWN_MS = 60_000;
const adminOtpEnabled = () => (process.env.ADMIN_OTP || '').trim().toLowerCase() !== 'off';

function otpHash(challengeId: string, code: string): string {
  const secret = process.env.SESSION_SECRET?.trim() || 'dev-only-otp-secret';
  return crypto.createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(6, local.length - 1)))}@${domain}`;
}

// Chat-support agents (role 'staff') don't receive their own codes: the code goes to the admin's mailbox
// (SUPPORT_OTP_EMAIL, default below) so the admin approves every agent sign-in. Admins get their own code.
const SUPPORT_OTP_EMAIL = () => (process.env.SUPPORT_OTP_EMAIL || 'technical123pc@gmail.com').trim().toLowerCase();
const otpRecipient = (role: string, email: string): string => (role === 'staff' ? SUPPORT_OTP_EMAIL() : email);

async function sendAdminOtpEmail(to: string, code: string, who?: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[admin-otp] RESEND_API_KEY/MAIL_FROM not set. Code for ${to}: ${code}`);
      return;
    }
    throw new Error('Email service is not configured.');
  }
  const html = `<div style="font-family:'Segoe UI',system-ui,sans-serif;background:#041413;padding:32px;color:#e2f0ef">
    <div style="max-width:460px;margin:auto;background:#0a2725;border:1px solid rgba(232,89,12,.4);border-radius:16px;padding:28px;text-align:center">
      <h2 style="margin:0 0 8px;color:#fff">🎰 ${SITE_NAME} Admin</h2>
      <p style="margin:0 0 20px;font-size:14px;color:#94b8b4">${who ? `Sign-in code for chat support agent <b style="color:#fff">${who.replace(/[<>&"]/g, '')}</b>` : 'Your sign-in code'}</p>
      <div style="font-size:34px;font-weight:900;letter-spacing:10px;color:#ff5d73;margin:0 0 20px">${code}</div>
      <p style="margin:0;font-size:12px;color:#648b87;line-height:1.5">This code expires in 10 minutes and can be used once.<br>If you did not try to sign in, change your password now and ignore this email. Never share this code.</p>
    </div></div>`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: who ? `${code} is the ${SITE_NAME} support sign-in code for ${who.replace(/[<>&"\r\n]/g, '')}` : `${code} is your ${SITE_NAME} admin sign-in code`, html }),
  });
  if (!response.ok) throw new Error(`Admin code email failed with status ${response.status}.`);
}

/** Creates (or re-sends, when challengeId is given) a code and emails it. */
async function issueAdminOtp(userId: string, email: string, challengeId?: string): Promise<string> {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const now = Date.now();
  const id = challengeId || crypto.randomBytes(24).toString('base64url');
  if (challengeId) {
    db.prepare('UPDATE admin_otps SET code_hash = ?, expires_at = ?, attempts = 0, sends = sends + 1, last_sent_at = ? WHERE id = ?').run(
      otpHash(id, code), now + OTP_TTL_MS, now, id
    );
  } else {
    db.prepare('DELETE FROM admin_otps WHERE user_id = ? OR expires_at < ?').run(userId, now - 3_600_000);
    db.prepare('INSERT INTO admin_otps (id, user_id, code_hash, expires_at, attempts, sends, last_sent_at, created_at) VALUES (?, ?, ?, ?, 0, 1, ?, ?)').run(
      id, userId, otpHash(id, code), now + OTP_TTL_MS, now, now
    );
  }
  const u = db.prepare('SELECT role, email, name FROM users WHERE id = ?').get(userId) as { role: string; email: string; name: string } | undefined;
  const role = u?.role || 'admin';
  await sendAdminOtpEmail(otpRecipient(role, u?.email || email), code, role === 'staff' ? `${u?.name || ''} (${u?.email || email})` : undefined);
  return id;
}

app.post('/api/auth/admin-otp/verify', rateLimit(15, 10 * 60_000), (req: Request, res: Response) => {
  const { challengeId, code } = req.body ?? {};
  if (typeof challengeId !== 'string' || challengeId.length > 80 || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Enter the 6-digit code.' });
    return;
  }
  const row = db.prepare('SELECT * FROM admin_otps WHERE id = ?').get(challengeId) as
    | { id: string; user_id: string; code_hash: string; expires_at: number; attempts: number }
    | undefined;
  if (!row || row.expires_at < Date.now()) {
    if (row) db.prepare('DELETE FROM admin_otps WHERE id = ?').run(row.id);
    res.status(401).json({ error: 'This code has expired. Sign in again.', code: 'otp_expired' });
    return;
  }
  const expected = Buffer.from(row.code_hash, 'hex');
  const given = Buffer.from(otpHash(row.id, code), 'hex');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    const attempts = row.attempts + 1;
    if (attempts >= OTP_MAX_ATTEMPTS) {
      db.prepare('DELETE FROM admin_otps WHERE id = ?').run(row.id);
      console.warn(`[admin-otp] too many wrong codes for user ${row.user_id} from ${req.ip}`);
      res.status(429).json({ error: 'Too many wrong codes. Sign in again.', code: 'otp_expired' });
      return;
    }
    db.prepare('UPDATE admin_otps SET attempts = ? WHERE id = ?').run(attempts, row.id);
    res.status(401).json({ error: `Incorrect code. ${OTP_MAX_ATTEMPTS - attempts} attempt${OTP_MAX_ATTEMPTS - attempts === 1 ? '' : 's'} left.` });
    return;
  }
  db.prepare('DELETE FROM admin_otps WHERE id = ?').run(row.id); // one use only
  const user = db
    .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, session_version, phone FROM users WHERE id = ?')
    .get(row.user_id) as (Parameters<typeof mapDbUser>[0] & { session_version: number }) | undefined;
  if (!user || user.status !== 'active' || (user.role !== 'admin' && user.role !== 'staff')) {
    res.status(403).json({ error: 'Account is not allowed to sign in.' });
    return;
  }
  console.log(`[admin-otp] ${user.email} signed in from ${req.ip}`);
  const token = createSessionToken(user.id, user.role, user.session_version ?? 0);
  setSessionCookie(req, res, token);
  res.json({ user: mapDbUser(user), token });
});

app.post('/api/auth/admin-otp/resend', rateLimit(6, 10 * 60_000), async (req: Request, res: Response) => {
  const { challengeId } = req.body ?? {};
  if (typeof challengeId !== 'string' || challengeId.length > 80) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  const row = db.prepare('SELECT o.id, o.user_id, o.sends, o.last_sent_at, u.email FROM admin_otps o JOIN users u ON u.id = o.user_id WHERE o.id = ?').get(challengeId) as
    | { id: string; user_id: string; sends: number; last_sent_at: number; email: string }
    | undefined;
  if (!row) {
    res.status(401).json({ error: 'Sign in again.', code: 'otp_expired' });
    return;
  }
  if (Date.now() - row.last_sent_at < OTP_RESEND_COOLDOWN_MS) {
    res.status(429).json({ error: 'Please wait a minute before requesting another code.' });
    return;
  }
  if (row.sends >= OTP_MAX_SENDS) {
    res.status(429).json({ error: 'Too many codes requested. Sign in again later.', code: 'otp_expired' });
    return;
  }
  try {
    await issueAdminOtp(row.user_id, row.email, row.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin-otp] resend failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'Could not send the code right now. Try again shortly.' });
  }
});

app.post('/api/auth/login', rateLimit(10, 10 * 60_000), async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};
  const identifier = typeof email === 'string' ? email.trim() : '';
  if ((!isValidEmail(identifier) && !isValidUsername(identifier)) || typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Valid email/username and password are required.' });
    return;
  }

  const normalizedIdentifier = identifier.toLowerCase();
  const row = db
    .prepare(
      'SELECT id, email, username, name, password_hash, role, tier, points, referral_code, status, oauth_provider, created_at, session_version, failed_logins, locked_until, phone FROM users WHERE email = ? OR lower(username) = ?'
    )
    .get(normalizedIdentifier, normalizedIdentifier) as
    | (Parameters<typeof mapDbUser>[0] & { password_hash: string | null; failed_logins: number; locked_until: string | null })
    | undefined;

  if (!row) {
    // Same work as a real login so response time doesn't reveal whether the account exists.
    if (!dummyPasswordHash) dummyPasswordHash = hashPassword('not-a-real-password');
    verifyPassword(password, dummyPasswordHash);
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  // Accounts created through Supabase (email sign-up / Google) have no local password. Don't count this as a
  // failed attempt (it would lock them out); the sign-in page then tries Supabase with the same credentials.
  if (!row.password_hash) {
    if (!dummyPasswordHash) dummyPasswordHash = hashPassword('not-a-real-password');
    verifyPassword(password, dummyPasswordHash);
    res.status(401).json({ error: 'Invalid email or password.', code: 'no_local_password' });
    return;
  }

  const lockedUntilMs = row.locked_until ? new Date(row.locked_until).getTime() : 0;
  if (lockedUntilMs > Date.now()) {
    const minutes = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60_000));
    res.setHeader('Retry-After', Math.ceil((lockedUntilMs - Date.now()) / 1000));
    res.status(429).json({ error: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.` });
    return;
  }

  if (!verifyPassword(password, row.password_hash)) {
    const failed = (row.failed_logins ?? 0) + 1;
    if (failed >= MAX_FAILED_LOGINS) {
      db.prepare('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?').run(new Date(Date.now() + LOCKOUT_MS).toISOString(), row.id);
    } else {
      db.prepare('UPDATE users SET failed_logins = ?, locked_until = NULL WHERE id = ?').run(failed, row.id);
    }
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({ error: 'Account is suspended. Please reach out to support.' });
    return;
  }

  if (row.failed_logins || row.locked_until) {
    db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(row.id);
  }

  // Admins sign in at /admin, chat-support agents (role 'staff') at /support. Never the other way round.
  if (row.role === 'admin' || row.role === 'staff') {
    const portal = req.body?.portal === 'support' ? 'support' : 'admin';
    if (row.role === 'admin' && portal !== 'admin') {
      res.status(403).json({ error: 'Administrators sign in at the admin page (/admin).' });
      return;
    }
    if (row.role === 'staff' && portal !== 'support') {
      res.status(403).json({ error: 'Chat support agents sign in at /support.' });
      return;
    }
  }

  // Admin & staff: password is only step one. A code emailed to the account is required, and only the /admin page can finish it.
  if ((row.role === 'admin' || row.role === 'staff') && adminOtpEnabled()) {
    if (req.body?.adminPortal !== true) {
      res.status(403).json({ error: 'Staff and admin accounts sign in at /admin (admins) or /support (chat support agents).' });
      return;
    }
    try {
      const challengeId = await issueAdminOtp(row.id, row.email);
      res.json({ otpRequired: true, challengeId, emailHint: maskEmail(otpRecipient(row.role, row.email)), toAdmin: row.role === 'staff' });
    } catch (err) {
      console.error('[admin-otp] could not send code:', err instanceof Error ? err.message : err);
      res.status(503).json({ error: 'Could not email your sign-in code. Check RESEND_API_KEY and MAIL_FROM on the server.' });
    }
    return;
  }

  const token = createSessionToken(row.id, row.role, row.session_version ?? 0);
  setSessionCookie(req, res, token);
  res.json({ user: mapDbUser(row), token });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  // Cancel this login token on the server too, so a copied token stops working immediately.
  try {
    const { token } = extractTokenFromRequest(req);
    if (token) revokeToken(token);
  } catch (e) {
    console.error('[logout]', e);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.patch('/api/auth/me', requireAuth, rateLimit(10, 15 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const newPassword = req.body?.password;
  const currentPassword = req.body?.currentPassword;
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  const row = db.prepare('SELECT password_hash, session_version FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string | null; session_version: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  // Accounts that already have a password must prove they know it (Google-only accounts have none yet).
  if (row.password_hash) {
    if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
  }
  const nextVersion = (row.session_version ?? 0) + 1;
  db.prepare('UPDATE users SET password_hash = ?, oauth_provider = NULL, session_version = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(
    hashPassword(newPassword),
    nextVersion,
    req.user!.id
  );
  // Every other device is signed out; this device gets a fresh login so the player isn't kicked out.
  const token = createSessionToken(req.user!.id, req.user!.role, nextVersion);
  setSessionCookie(req, res, token);
  res.json({ ok: true, token });
});

app.post('/api/auth/forgot-password', rateLimit(5, 15 * 60_000), async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const row = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email) as { id: string; email: string } | undefined;
  // Do not reveal whether an account exists.
  if (!row) {
    res.json({ ok: true });
    return;
  }
  db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(new Date().toISOString(), row.id);
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 60_000);
  db.prepare('INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(
    generateId('prt'), row.id, hashResetToken(rawToken), expires.toISOString(), now.toISOString()
  );
  const resetUrl = `${SITE_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendPasswordResetEmail(row.email, resetUrl);
  } catch (error) {
    db.prepare('DELETE FROM password_reset_tokens WHERE token_hash = ?').run(hashResetToken(rawToken));
    console.error('[password-reset]', error);
    res.status(503).json({ error: 'Password reset email service is temporarily unavailable. Please contact support.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/auth/reset-password', rateLimit(8, 15 * 60_000), (req: Request, res: Response) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const password = req.body?.password;
  if (!token || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'A valid reset token and password are required.' });
    return;
  }
  const row = db.prepare('SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?').get(hashResetToken(token)) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    return;
  }
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, oauth_provider = NULL, session_version = session_version + 1, failed_logins = 0, locked_until = NULL WHERE id = ?').run(hashPassword(password), row.user_id);
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, row.id);
  });
  tx();
  res.json({ ok: true });
});

// ==========================================
// SUPABASE AUTH (verified email sign-up + Google)
// The browser talks to Supabase to sign up / sign in. It then sends us the Supabase access token, we ask
// Supabase who it belongs to, and (only if the email is verified) we issue the normal Social Spin session.
// ==========================================
app.get('/api/auth/config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ supabase: SUPABASE_ENABLED ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null });
});

interface SupabaseUser {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  app_metadata?: { provider?: string };
  user_metadata?: { full_name?: string; name?: string; phone?: string };
}

async function fetchSupabaseUser(accessToken: string): Promise<SupabaseUser | null> {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) return null;
  return (await r.json()) as SupabaseUser;
}

// If "Confirm email" is switched off in Supabase, anyone can sign up with an address they don't own.
// We refuse email/password identities in that case instead of trusting them.
let emailConfirmationCache: { enabled: boolean; at: number } | null = null;
async function isSupabaseEmailConfirmationOn(): Promise<boolean> {
  if (emailConfirmationCache && Date.now() - emailConfirmationCache.at < 60_000) return emailConfirmationCache.enabled;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    if (!r.ok) return false;
    const s = (await r.json()) as { mailer_autoconfirm?: boolean };
    const enabled = s.mailer_autoconfirm === false;
    emailConfirmationCache = { enabled, at: Date.now() };
    return enabled;
  } catch {
    return false;
  }
}

function createCustomerAccount(opts: {
  email: string;
  name: string;
  phone: string | null;
  referralCode: string;
  provider: string;
  ip: string;
}): string {
  const { email, name, phone, provider } = opts;
  const baseUsername = name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'player';
  let username = baseUsername;
  let suffix = 1;
  while (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username)) {
    username = `${baseUsername}${suffix++}`;
  }

  let referrerId: string | null = null;
  const cleanRef = normalizeReferralInput(opts.referralCode);
  if (cleanRef) {
    const referrer = db.prepare('SELECT id FROM users WHERE referral_code = ?').get(cleanRef) as { id: string } | undefined;
    if (referrer) {
      const paidSoFar = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by = ?').get(referrer.id) as { c: number }).c;
      const ipOk = hitBucket(`ref-ip:${opts.ip}`, MAX_REFERRAL_SIGNUPS_PER_IP_PER_DAY, 24 * 60 * 60_000);
      if (paidSoFar < MAX_REFERRALS_PER_PLAYER && ipOk) referrerId = referrer.id;
    }
  }

  const id = generateId('usr');
  const now = new Date().toISOString();
  const startingPoints = referrerId ? 1200 : 1000;

  db.transaction(() => {
    db.prepare(`
      INSERT INTO users (id, email, username, name, password_hash, oauth_provider, role, tier, points, referral_code, referred_by, status, phone, created_at, referral_entered)
      VALUES (?, ?, ?, ?, NULL, ?, 'customer', ?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(id, email, username, name, provider, computeTierFromPoints(startingPoints), startingPoints, generateReferralCode(name), referrerId, phone, now, cleanRef || null);

    db.prepare(`INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at) VALUES (?, ?, ?, ?, 'promo', 0, 'dashboard', ?)`).run(
      generateId('ntf'), id, 'Welcome to Social Spin',
      'Select any game title to automatically open a concierge setup request in Support Chat.', now
    );
    db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`).run(
      generateId('pts'), id, startingPoints, 0, startingPoints, 'Welcome points', now
    );

    if (referrerId) {
      const refUser = db.prepare('SELECT points FROM users WHERE id = ?').get(referrerId) as { points: number };
      const newPoints = refUser.points + 200;
      db.prepare('UPDATE users SET points = ?, tier = ? WHERE id = ?').run(newPoints, computeTierFromPoints(newPoints), referrerId);
      db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
        generateId('pts'), referrerId, 200, refUser.points, newPoints, `Referral from ${name}`, id, now
      );
      db.prepare(`INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at) VALUES (?, ?, ?, ?, 'tier', 0, 'refer-earn', ?)`).run(
        generateId('ntf'), referrerId, 'New referral joined', `${name} joined using your referral link.`, now
      );
    }
  })();
  return id;
}

app.post('/api/auth/supabase-session', rateLimit(20, 10 * 60_000), async (req: Request, res: Response) => {
  if (!SUPABASE_ENABLED) {
    res.status(503).json({ error: 'Sign-in with email verification is not configured on this server.' });
    return;
  }
  const { accessToken, referralCode } = req.body ?? {};
  if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 8192) {
    res.status(400).json({ error: 'Missing sign-in token.' });
    return;
  }

  try {
    const sbUser = await fetchSupabaseUser(accessToken);
    if (!sbUser || !isValidEmail(sbUser.email)) {
      res.status(401).json({ error: 'Your sign-in link has expired. Please sign in again.' });
      return;
    }
    if (!sbUser.email_confirmed_at && !sbUser.confirmed_at) {
      res.status(403).json({ error: 'Please verify your email address first. Check your inbox for the confirmation link.', code: 'email_not_verified' });
      return;
    }
    const provider = sbUser.app_metadata?.provider || 'email';
    if (provider === 'email' && !(await isSupabaseEmailConfirmationOn())) {
      console.error('[supabase-auth] Refusing email/password identity: enable "Confirm email" in Supabase → Authentication → Sign In / Providers → Email.');
      res.status(503).json({ error: 'Email verification is unavailable right now. Please try again later or contact support.' });
      return;
    }

    const email = sbUser.email.trim().toLowerCase();
    const meta = sbUser.user_metadata ?? {};
    const name = clampString(meta.full_name || meta.name || email.split('@')[0], 80) || 'Player';
    // Google gives no phone number: those players get the mandatory phone popup right after signing in.
    const phone = normalizePhone(meta.phone);

    let userRow = db.prepare('SELECT id, role, status, session_version FROM users WHERE email = ?').get(email) as
      | { id: string; role: UserRole; status: string; session_version: number }
      | undefined;

    if (!userRow) {
      const id = createCustomerAccount({
        email, name, phone,
        // Prefer the code saved with the signup itself (works even if the verification link is opened on
        // another phone/browser); fall back to the one remembered in this browser.
        referralCode: normalizeReferralInput(meta.referral_code) || normalizeReferralInput(referralCode),
        provider: provider === 'email' ? 'supabase' : provider,
        ip: req.ip || 'unknown',
      });
      userRow = { id, role: 'customer', status: 'active', session_version: 0 };
    } else if (userRow.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Please reach out to support.' });
      return;
    }
    if (userRow.role !== 'customer' && adminOtpEnabled()) {
      res.status(403).json({ error: 'Staff and admin accounts sign in at the admin page (/admin) with a password and email code.' });
      return;
    }

    const token = createSessionToken(userRow.id, userRow.role, userRow.session_version ?? 0);
    setSessionCookie(req, res, token);
    const row = db
      .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users WHERE id = ?')
      .get(userRow.id) as Parameters<typeof mapDbUser>[0];
    res.json({ user: mapDbUser(row), token });
  } catch (err) {
    console.error('[supabase-auth]', err);
    res.status(500).json({ error: 'Could not complete sign-in. Please try again.' });
  }
});

// Google OAuth 2.0 Popup Flow
app.get('/api/auth/google/url', (req: Request, res: Response) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    res.status(503).json({
      error: 'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in AI Studio Secrets.',
      callbackUrl: `${getAppBaseUrl(req)}/auth/callback`,
    });
    return;
  }

  cleanupOAuthStates();
  const state = crypto.randomBytes(20).toString('hex');
  pendingOAuthStates.set(state, Date.now() + 1000 * 60 * 10);

  const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });

  res.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
});

async function handleGoogleCallback(req: Request, res: Response): Promise<void> {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  cleanupOAuthStates();
  if (!code || !state || !pendingOAuthStates.has(state)) {
    res.status(400).send('Invalid or expired OAuth state. Please close this window and retry.');
    return;
  }
  pendingOAuthStates.delete(state);

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    res.status(503).send('Google OAuth environment variables are missing.');
    return;
  }

  try {
    const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (!tokenRes.ok) {
      res.status(401).send('Failed to verify Google authorization code.');
      return;
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      res.status(401).send('Missing access token from Google.');
      return;
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userInfoRes.ok) {
      res.status(401).send('Failed to fetch Google user profile.');
      return;
    }

    const profile = (await userInfoRes.json()) as { email?: string; name?: string; email_verified?: boolean };
    if (!profile.email || !profile.email_verified) {
      res.status(403).send('Verified Google email address is required.');
      return;
    }

    const normalizedEmail = profile.email.trim().toLowerCase();
    const displayName = clampString(profile.name || normalizedEmail.split('@')[0], 80) || 'Player';
    const now = new Date().toISOString();

    let userRow = db
      .prepare('SELECT id, role, status, session_version FROM users WHERE email = ?')
      .get(normalizedEmail) as { id: string; role: UserRole; status: string; session_version: number } | undefined;

    if (!userRow) {
      const id = generateId('usr');
      const refCode = generateReferralCode(displayName);
      // Two Google users can share a name, so make the username unique (same approach as normal sign-up).
      const baseUsername = displayName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || `player_${id.slice(-6)}`;
      let googleUsername = baseUsername;
      let nameSuffix = 1;
      while (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(googleUsername)) {
        googleUsername = `${baseUsername}${nameSuffix++}`;
      }
      db.prepare(`
        INSERT INTO users (id, email, username, name, password_hash, oauth_provider, role, tier, points, referral_code, referred_by, status, created_at)
        VALUES (?, ?, ?, ?, NULL, 'google', 'customer', 'Bronze', 1000, ?, NULL, 'active', ?)
      `).run(id, normalizedEmail, googleUsername, displayName, refCode, now);
      userRow = { id, role: 'customer', status: 'active', session_version: 0 };
    } else if (userRow.status !== 'active') {
      res.status(403).send('This account is currently suspended.');
      return;
    }
    if (userRow.role !== 'customer' && adminOtpEnabled()) {
      res.status(403).send('Staff and admin accounts sign in at the admin page (/admin) with a password and email code.');
      return;
    }

    const sessionToken = createSessionToken(userRow.id, userRow.role, userRow.session_version ?? 0);
    setSessionCookie(req, res, sessionToken);

    const safePayload = JSON.stringify({ type: 'OAUTH_AUTH_SUCCESS', token: sessionToken }).replace(/</g, '\\u003c');
    const nonce = crypto.randomBytes(16).toString('base64');
    // This one page needs an inline script, so it gets its own strict policy (only that script, by nonce).
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`);
    res.send(`<!doctype html>
<html>
  <body style="background:#061816;color:#f1f9f8;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <p>Authentication complete. Returning to Social Spin...</p>
    <script nonce="${nonce}">
      if (window.opener) {
        window.opener.postMessage(${safePayload}, window.location.origin);
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
  } catch {
    res.status(500).send('Unexpected error during Google OAuth sign-in.');
  }
}

app.get(['/auth/callback', '/auth/callback/'], (req: Request, res: Response) => {
  void handleGoogleCallback(req, res);
});

// ==========================================
app.get('/api/health', (_req: Request, res: Response) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({ ok: true, database: 'sqlite', supabaseConfigured: SUPABASE_ENABLED });
  } catch { res.status(503).json({ ok: false }); }
});

// GAMES, CATEGORIES & PROMOTIONS
// ==========================================

interface DbGameRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  status_tag: 'Hot' | 'New' | 'Live' | '';
  description: string;
  play_url: string;
  download_url: string;
  image_path: string;
  active_players: number;
  is_enabled: number;
  sort_order: number;
}

function mapGame(row: DbGameRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    statusTag: row.status_tag,
    description: row.description,
    playUrl: row.play_url,
    downloadUrl: row.download_url,
    imagePath: row.image_path,
    activePlayers: row.active_players,
    isEnabled: Boolean(row.is_enabled),
    sortOrder: row.sort_order,
  };
}

app.get('/api/games', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isStaffOrAdmin = req.user?.role === 'admin' || req.user?.role === 'staff';
  const rows = isStaffOrAdmin
    ? (db.prepare('SELECT * FROM games ORDER BY sort_order ASC, name ASC').all() as DbGameRow[])
    : (db.prepare('SELECT * FROM games WHERE is_enabled = 1 ORDER BY sort_order ASC, name ASC').all() as DbGameRow[]);
  res.json({ games: rows.map(mapGame) });
});

app.post('/api/admin/games', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { name, category, statusTag, description, playUrl, downloadUrl, imagePath, activePlayers } = req.body ?? {};
  const cleanName = clampString(name, 60);
  const cleanCat = clampString(category, 50) || 'Sweepstakes Slots';
  const cleanDesc = clampString(description, 280);
  const cleanImg = clampString(imagePath, 240) || '/src/assets/images/game_juwa_1795217163023.jpg';
  const tag = statusTag === 'Hot' || statusTag === 'New' || statusTag === 'Live' ? statusTag : '';

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Game name is required.' });
    return;
  }
  if (!isSafeHttpUrl(playUrl) || !isSafeHttpUrl(downloadUrl)) {
    res.status(400).json({ error: 'Play URL and Download URL must be valid http/https links.' });
    return;
  }

  const id = generateId('game');
  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + id.slice(-4);
  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as maxSort FROM games').get() as { maxSort: number }).maxSort;
  const players = Number.isFinite(Number(activePlayers)) ? Math.max(0, Math.min(99999, Math.floor(Number(activePlayers)))) : 120;

  db.prepare(`
    INSERT INTO games (id, slug, name, category, status_tag, description, play_url, download_url, image_path, active_players, is_enabled, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(id, slug, cleanName, cleanCat, tag, cleanDesc, playUrl.trim(), downloadUrl.trim(), cleanImg, players, maxSort + 1);

  const created = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as DbGameRow;
  res.status(201).json({ game: mapGame(created) });
});

app.patch('/api/admin/games/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const gameId = req.params.id;
  const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as DbGameRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }

  const { name, category, statusTag, description, playUrl, downloadUrl, isEnabled } = req.body ?? {};
  const nextName = name !== undefined ? clampString(name, 60) : existing.name;
  const nextCat = category !== undefined ? clampString(category, 50) : existing.category;
  const nextDesc = description !== undefined ? clampString(description, 280) : existing.description;
  const nextTag =
    statusTag === 'Hot' || statusTag === 'New' || statusTag === 'Live' || statusTag === ''
      ? statusTag
      : existing.status_tag;
  const nextPlay = playUrl !== undefined ? playUrl : existing.play_url;
  const nextDownload = downloadUrl !== undefined ? downloadUrl : existing.download_url;
  const nextEnabled = typeof isEnabled === 'boolean' ? (isEnabled ? 1 : 0) : existing.is_enabled;

  if (!nextName || !isSafeHttpUrl(nextPlay) || !isSafeHttpUrl(nextDownload)) {
    res.status(400).json({ error: 'Valid name, Play URL, and Download URL (http/https) are required.' });
    return;
  }

  db.prepare(`
    UPDATE games
    SET name = ?, category = ?, status_tag = ?, description = ?, play_url = ?, download_url = ?, is_enabled = ?
    WHERE id = ?
  `).run(nextName, nextCat, nextTag, nextDesc, nextPlay.trim(), nextDownload.trim(), nextEnabled, gameId);

  const updated = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as DbGameRow;
  res.json({ game: mapGame(updated) });
});

app.delete('/api/admin/games/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const info = db.prepare('DELETE FROM games WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  res.json({ ok: true });
});

// Game card badges (HOT / NEW / LIVE or any custom text), edited from the admin panel.
const GAME_TAG_COLORS = ['red', 'yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'teal'] as const;
const GAME_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

// Public (no login) so the website and the player dashboard can both show the badges.
app.get('/api/public/game-tags', (_req: Request, res: Response) => {
  const rows = db.prepare('SELECT slug, label, color FROM game_tags').all() as Array<{ slug: string; label: string; color: string }>;
  const tags: Record<string, { label: string; color: string }> = {};
  for (const r of rows) tags[r.slug] = { label: r.label, color: r.color };
  res.setHeader('Cache-Control', 'no-store');
  res.json({ tags });
});

app.put('/api/admin/game-tags/:slug', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const slug = String(req.params.slug ?? '');
  if (!GAME_SLUG_RE.test(slug)) {
    res.status(400).json({ error: 'Invalid game.' });
    return;
  }
  // Collapse whitespace, cap the length so it always fits on a card. Empty = hide the badge.
  const label = clampString(req.body?.label, 14).replace(/\s+/g, ' ');
  const color = (GAME_TAG_COLORS as readonly string[]).includes(req.body?.color) ? (req.body.color as string) : 'red';
  db.prepare(`
    INSERT INTO game_tags (slug, label, color, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET label = excluded.label, color = excluded.color, updated_at = excluded.updated_at
  `).run(slug, label, color, new Date().toISOString());
  res.json({ ok: true, slug, label, color });
});

// Remove the override so the game goes back to its built-in badge.
app.delete('/api/admin/game-tags/:slug', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM game_tags WHERE slug = ?').run(String(req.params.slug ?? ''));
  res.json({ ok: true });
});

// Service Categories
app.get('/api/categories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isAdmin = req.user?.role === 'admin';
  const rows = isAdmin
    ? db.prepare('SELECT * FROM service_categories ORDER BY sort_order ASC').all()
    : db.prepare('SELECT * FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC').all();

  res.json({
    categories: (rows as Array<{ id: string; name: string; description: string; sla_minutes: number; is_active: number; sort_order: number }>).map(
      (r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        slaMinutes: r.sla_minutes,
        isActive: Boolean(r.is_active),
        sortOrder: r.sort_order,
      })
    ),
  });
});

app.post('/api/admin/categories', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { name, description, slaMinutes } = req.body ?? {};
  const cleanName = clampString(name, 80);
  const cleanDesc = clampString(description, 240);
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const sla = Math.max(1, Math.min(1440, Math.floor(Number(slaMinutes) || 15)));
  const id = generateId('cat');
  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM service_categories').get() as { m: number }).m;

  db.prepare(`
    INSERT INTO service_categories (id, name, description, sla_minutes, is_active, sort_order)
    VALUES (?, ?, ?, ?, 1, ?)
  `).run(id, cleanName, cleanDesc, sla, maxSort + 1);

  res.status(201).json({
    category: { id, name: cleanName, description: cleanDesc, slaMinutes: sla, isActive: true, sortOrder: maxSort + 1 },
  });
});

app.patch('/api/admin/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { name, description, slaMinutes, isActive } = req.body ?? {};
  const existing = db.prepare('SELECT * FROM service_categories WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; description: string; sla_minutes: number; is_active: number; sort_order: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  const nextName = name !== undefined ? clampString(name, 80) : existing.name;
  const nextDesc = description !== undefined ? clampString(description, 240) : existing.description;
  const nextSla = slaMinutes !== undefined ? Math.max(1, Math.min(1440, Math.floor(Number(slaMinutes) || 15))) : existing.sla_minutes;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;

  db.prepare('UPDATE service_categories SET name = ?, description = ?, sla_minutes = ?, is_active = ? WHERE id = ?').run(
    nextName,
    nextDesc,
    nextSla,
    nextActive,
    req.params.id
  );
  res.json({
    category: {
      id: existing.id,
      name: nextName,
      description: nextDesc,
      slaMinutes: nextSla,
      isActive: Boolean(nextActive),
      sortOrder: existing.sort_order,
    },
  });
});

// Promotions
app.get('/api/promotions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isAdmin = req.user?.role === 'admin';
  const rows = isAdmin
    ? db.prepare('SELECT * FROM promotions ORDER BY expires_at DESC').all()
    : db.prepare('SELECT * FROM promotions WHERE is_active = 1 ORDER BY expires_at DESC').all();

  res.json({
    promotions: (rows as Array<{ id: string; title: string; summary: string; bonus_label: string; code: string; is_active: number; expires_at: string }>).map(
      (r) => ({
        id: r.id,
        title: r.title,
        summary: r.summary,
        bonusLabel: r.bonus_label,
        code: r.code,
        isActive: Boolean(r.is_active),
        expiresAt: r.expires_at,
      })
    ),
  });
});

app.post('/api/admin/promotions', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { title, summary, bonusLabel, expiresAt } = req.body ?? {};
  const cleanTitle = clampString(title, 80);
  const cleanSummary = clampString(summary, 240);
  const cleanBonus = clampString(bonusLabel, 40) || 'VIP Offer';
  const cleanCode = ''; // offer codes were removed; column kept for DB compatibility
  const cleanExpires = clampString(expiresAt, 30) || '2026-12-31';

  if (cleanTitle.length < 2) {
    res.status(400).json({ error: 'Promotion title is required.' });
    return;
  }
  const id = generateId('promo');
  db.prepare(`
    INSERT INTO promotions (id, title, summary, bonus_label, code, is_active, expires_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(id, cleanTitle, cleanSummary, cleanBonus, cleanCode, cleanExpires);

  res.status(201).json({
    promotion: {
      id,
      title: cleanTitle,
      summary: cleanSummary,
      bonusLabel: cleanBonus,
      code: cleanCode,
      isActive: true,
      expiresAt: cleanExpires,
    },
  });
});

app.patch('/api/admin/promotions/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const existing = db.prepare('SELECT * FROM promotions WHERE id = ?').get(req.params.id) as
    | { id: string; title: string; summary: string; bonus_label: string; code: string; is_active: number; expires_at: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Promotion not found.' });
    return;
  }
  const { title, summary, bonusLabel, isActive, expiresAt } = req.body ?? {};
  const nextTitle = title !== undefined ? clampString(title, 80) : existing.title;
  const nextSummary = summary !== undefined ? clampString(summary, 240) : existing.summary;
  const nextBonus = bonusLabel !== undefined ? clampString(bonusLabel, 40) : existing.bonus_label;
  const nextCode = existing.code;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;
  const nextExp = expiresAt !== undefined ? clampString(expiresAt, 30) : existing.expires_at;

  db.prepare('UPDATE promotions SET title = ?, summary = ?, bonus_label = ?, code = ?, is_active = ?, expires_at = ? WHERE id = ?').run(
    nextTitle,
    nextSummary,
    nextBonus,
    nextCode,
    nextActive,
    nextExp,
    req.params.id
  );
  res.json({
    promotion: {
      id: existing.id,
      title: nextTitle,
      summary: nextSummary,
      bonusLabel: nextBonus,
      code: nextCode,
      isActive: Boolean(nextActive),
      expiresAt: nextExp,
    },
  });
});

// ==========================================
// SUPPORT CHAT & AUTOMATED GAME LINK BOT
// ==========================================


// ==========================================
// CHAT ATTACHMENTS
// ==========================================

const UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'chat-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_ATTACHMENT_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

interface AttachmentMeta {
  id: string;
  name: string;
  type: string;
  size: number;
}

function sniffMatchesType(buf: Buffer, type: string): boolean {
  switch (type) {
    case 'image/png':
      return buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/gif':
      return buf.length > 6 && buf.subarray(0, 3).toString('ascii') === 'GIF';
    case 'image/webp':
      return buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'application/pdf':
      return buf.length > 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'text/plain':
      return !buf.subarray(0, 2048).includes(0);
    default:
      return false;
  }
}

/** Validates an incoming `{ name, type, data }` attachment and writes it to disk. Returns metadata or an error message. */
function saveAttachment(raw: unknown, uploader?: { id: string; role: UserRole }): { meta: AttachmentMeta } | { error: string } | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object') return { error: 'Invalid attachment.' };
  const { name, type, data } = raw as { name?: unknown; type?: unknown; data?: unknown };
  if (typeof type !== 'string' || !(type in ALLOWED_ATTACHMENT_TYPES)) {
    return { error: 'Unsupported file type. Please attach an image (PNG, JPG, GIF, WEBP), a PDF, or a text file.' };
  }
  if (typeof data !== 'string' || !data) return { error: 'Attachment is empty.' };
  const base64 = data.includes(',') ? data.slice(data.indexOf(',') + 1) : data;
  const buf = Buffer.from(base64, 'base64');
  if (buf.length === 0) return { error: 'Attachment is empty.' };
  if (buf.length > MAX_ATTACHMENT_BYTES) return { error: 'File is too large. Maximum size is 5 MB.' };
  if (!sniffMatchesType(buf, type)) return { error: 'The file contents do not match its type.' };
  if (uploader && uploader.role === 'customer' && !consumeUploadQuota(uploader.id, buf.length)) {
    return { error: 'Daily upload limit reached. Please try again tomorrow or describe the issue in text.' };
  }

  const id = generateId('att');
  const safeName = clampString(name, 120).replace(/[\\/\r\n"]/g, '_') || `attachment.${ALLOWED_ATTACHMENT_TYPES[type]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, `${id}.${ALLOWED_ATTACHMENT_TYPES[type]}`), buf);
  return { meta: { id, name: safeName, type, size: buf.length } };
}

function parseAttachment(raw: string | null | undefined): AttachmentMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AttachmentMeta;
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function findMatchedGame(messageText: string, gameId?: string | null): DbGameRow | undefined {
  if (gameId) {
    const byId = db.prepare('SELECT * FROM games WHERE id = ? AND is_enabled = 1').get(gameId) as DbGameRow | undefined;
    if (byId) return byId;
  }
  const lower = messageText.toLowerCase();
  const allGames = db.prepare('SELECT * FROM games WHERE is_enabled = 1 ORDER BY LENGTH(name) DESC').all() as DbGameRow[];
  for (const g of allGames) {
    if (lower.includes(g.name.toLowerCase())) {
      return g;
    }
  }
  // Support common spelling variations like "Jua" for Juwa and "Orion Star" for Orion Stars
  if (lower.includes('jua') && !lower.includes('juwa')) {
    const juwa = allGames.find((g) => g.slug === 'juwa' || g.slug === 'juwa-2-0');
    if (juwa) return juwa;
  }
  if (lower.includes('orion star') && !lower.includes('orion stars')) {
    const orion = allGames.find((g) => g.slug === 'orion-stars');
    if (orion) return orion;
  }
  return undefined;
}

function maybeInsertBotGameResponse(conversationId: string, customerId: string, messageText: string, gameId?: string | null): void {
  const lower = messageText.toLowerCase();
  const isPlayIntent =
    lower.includes('want to play') ||
    lower.includes('play ') ||
    lower.includes('download') ||
    lower.includes('link') ||
    Boolean(gameId);

  if (!isPlayIntent) return;
  const matched = findMatchedGame(messageText, gameId);
  if (!matched) return;

  const now = new Date(Date.now() + 25).toISOString();
  const payload: GameLinkPayload = {
    gameId: matched.id,
    gameName: matched.name,
    downloadUrl: matched.download_url,
    playUrl: matched.play_url,
  };

  const botText = `Here are the official external client access links for ${matched.name}. Use the download or web launcher below, and a support specialist will assist if you need onboarding credentials.`;

  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, sender_role, sender_name, body, game_link_payload, created_at)
    VALUES (?, ?, 'bot_concierge', 'bot', 'Social Spin Concierge', ?, ?, ?)
  `).run(generateId('msg'), conversationId, botText, JSON.stringify(payload), now);

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, conversationId);

  db.prepare(`
    INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at)
    VALUES (?, ?, ?, ?, 'chat', 0, 'support-chat', ?)
  `).run(
    generateId('ntf'),
    customerId,
    `${matched.name} Client Link Ready`,
    `Social Spin Concierge delivered your external download and launcher link for ${matched.name}.`,
    now
  );
}

// Chat labels are stored as a JSON array in conversations.label (older single-text labels are still understood).
function parseLabels(raw: string | null | undefined): string[] {
  if (!raw) return [];
  if (raw.trim().startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.filter((x): x is string => typeof x === 'string' && x.length > 0);
    } catch {
      /* fall through to legacy */
    }
  }
  return [raw];
}

/**
 * For screens that poll every few seconds. The client sends back the version it already has (?v=...); when nothing
 * changed it gets a tiny "unchanged" answer instead of the whole list again (over 1 MB with 1700 chats).
 * Clients that don't send ?v= always get the full answer.
 */
function sendIfChanged(req: Request, res: Response, payload: Record<string, unknown>): void {
  const version = crypto.createHash('sha1').update(JSON.stringify(payload)).digest('base64url');
  res.json(req.query.v === version ? { unchanged: true, version } : { ...payload, version });
}

app.get('/api/conversations', requireAuth,(req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const isPlayerContext = req.headers['x-portal-context'] === 'player';
  const isStaffOrAdmin = (user.role === 'staff' || user.role === 'admin') && !isPlayerContext;
  // Chat-support agents only ever see a player's name: no email, phone, referral or notification status.
  const isAgent = user.role === 'staff' && isStaffOrAdmin;

  const rows = isStaffOrAdmin
    ? db
        .prepare(`
        SELECT c.*, u.name as customer_name, u.email as customer_email, u.tier as customer_tier, u.referral_entered as referral_entered, u.phone as customer_phone, u.status as customer_status, u.role as customer_role, u.push_status as push_status, u.app_installed as app_installed, ru.referral_code as referred_code, ru.name as referred_by_name, sc.name as category_name,
          (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
          (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message_at,
          (SELECT m.attachment FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_attachment,
          (SELECT m.sender_role FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_sender_role,
          (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_role = 'customer' AND m.created_at > COALESCE((SELECT MAX(m2.created_at) FROM messages m2 WHERE m2.conversation_id = c.id AND m2.sender_role IN ('admin', 'staff')), '1970-01-01')) as unread_count
        FROM conversations c
        JOIN users u ON u.id = c.user_id
        LEFT JOIN users ru ON ru.id = u.referred_by
        LEFT JOIN service_categories sc ON sc.id = c.category_id
        ORDER BY c.updated_at DESC
      `)
        .all()
    : db
        .prepare(`
        SELECT c.*, u.name as customer_name, u.email as customer_email, u.tier as customer_tier, u.referral_entered as referral_entered, ru.referral_code as referred_code, ru.name as referred_by_name, sc.name as category_name,
          (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
          (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message_at,
          (SELECT m.attachment FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_attachment,
          (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_role IN ('admin', 'staff') AND m.created_at > COALESCE((SELECT MAX(m2.created_at) FROM messages m2 WHERE m2.conversation_id = c.id AND m2.sender_role = 'customer'), '1970-01-01')) as unread_count
        FROM conversations c
        JOIN users u ON u.id = c.user_id
        LEFT JOIN users ru ON ru.id = u.referred_by
        LEFT JOIN service_categories sc ON sc.id = c.category_id
        WHERE c.user_id = ?
        ORDER BY c.updated_at DESC
      `)
        .all(user.id);

  sendIfChanged(req, res, {
    conversations: (rows as Array<Record<string, unknown>>).map((r) => ({
      id: r.id,
      userId: r.user_id,
      customerName: r.customer_name,
      customerEmail: isAgent ? '' : (r.customer_email || ''),
      customerTier: r.customer_tier,
      categoryId: r.category_id,
      categoryName: r.category_name || 'General Support',
      gameId: r.game_id,
      subject: r.subject,
      status: r.status,
      assignedStaffId: r.assigned_staff_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastMessage: r.last_message || (r.last_attachment ? '📎 Attachment' : ''),
      lastMessageAt: r.last_message_at || r.updated_at,
      lastSenderRole: (r.last_sender_role as string | undefined) || null,
      unreadCount: Number(r.unread_count) || 0,
      // Admin-only: players never receive the label.
      ...(isStaffOrAdmin
        ? {
            labels: parseLabels(r.label as string | null),
            // What the player typed (even if it matched nobody), falling back to the referrer's code.
            referredByCode: (r.referral_entered as string | null) || (r.referred_code as string | null) || null,
            referredByName: isAgent ? null : (r.referred_by_name as string | null) || null,
            isSpam: Number(r.is_spam) === 1,
            customerPhone: isAgent ? null : (r.customer_phone as string | null) || null,
            customerStatus: (r.customer_status as string | null) || 'active',
            customerRole: (r.customer_role as string | null) || 'customer',
            notifStatus: (r.push_status as string | null) || null,
            appInstalled: Number(r.app_installed) === 1,
          }
        : {}),
    })),
  });
});

app.post('/api/conversations', requireAuth, requirePhone, userRateLimit('new-chat', 10, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { categoryId, gameId, subject, initialMessage, attachment } = req.body ?? {};
  const cleanMsg = clampString(initialMessage, 2000);
  if (!cleanMsg && !attachment) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }
  const savedAttachment = saveAttachment(attachment, user);
  if (savedAttachment && 'error' in savedAttachment) {
    res.status(400).json({ error: savedAttachment.error });
    return;
  }
  const attachmentJson = savedAttachment ? JSON.stringify(savedAttachment.meta) : null;

  const cleanCat = clampString(categoryId, 60) || 'cat_onboarding';
  const matchedGame = findMatchedGame(cleanMsg, typeof gameId === 'string' ? gameId : null);
  const cleanSubject =
    clampString(subject, 120) ||
    (matchedGame ? `Game Access: ${matchedGame.name}` : 'Support Request');

  const convId = generateId('conv');
  const now = new Date().toISOString();

  // The conversation creator on the player side is always identified as a customer message
  const senderRole = 'customer';

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO conversations (id, user_id, category_id, game_id, subject, status, assigned_staff_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'open', NULL, ?, ?)
    `).run(convId, user.id, cleanCat, matchedGame?.id ?? null, cleanSubject, now, now);

    db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, sender_role, sender_name, body, game_link_payload, attachment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `).run(generateId('msg'), convId, user.id, senderRole, user.name, cleanMsg, attachmentJson, now);
  });

  tx();

  // Phone/desktop alert for the support team.
  pushToAdmins({
    title: `New ticket from ${user.name}`,
    body: cleanMsg || '📎 Sent an attachment',
    url: `/admin?c=${convId}`,
    tag: `conv-${convId}`,
  });

  res.status(201).json({ conversationId: convId });
});

app.get('/api/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | { id: string; user_id: string; customer_seen_at: string | null; staff_seen_at: string | null }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';
  if (conv.user_id !== user.id && !isStaffOrAdmin) {
    res.status(403).json({ error: 'Access denied to this conversation.' });
    return;
  }

  // Read receipts: the client sends ?viewing=1 only while the chat is actually on screen.
  const isCustomerSide = conv.user_id === user.id;
  if (req.query.viewing === '1') {
    const nowIso = new Date().toISOString();
    db.prepare(`UPDATE conversations SET ${isCustomerSide ? 'customer_seen_at' : 'staff_seen_at'} = ? WHERE id = ?`).run(nowIso, conv.id);
    if (isCustomerSide) conv.customer_seen_at = nowIso;
    else conv.staff_seen_at = nowIso;
  }
  const otherSeenAt = isCustomerSide ? conv.staff_seen_at : conv.customer_seen_at;

  const rows = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id) as Array<{
    id: string;
    conversation_id: string;
    sender_id: string;
    sender_role: UserRole | 'bot';
    sender_name: string;
    body: string;
    game_link_payload: string | null;
    attachment: string | null;
    pinned_at: string | null;
    pinned_by_name: string | null;
    created_at: string;
  }>;

  sendIfChanged(req, res, {
    otherSeenAt: otherSeenAt || null,
    messages: rows.map((m) => {
      let parsedPayload: GameLinkPayload | null = null;
      if (m.game_link_payload) {
        try {
          parsedPayload = JSON.parse(m.game_link_payload) as GameLinkPayload;
        } catch {
          parsedPayload = null;
        }
      }
      return {
        id: m.id,
        conversationId: m.conversation_id,
        senderId: m.sender_id,
        senderRole: m.sender_role,
        senderName: m.sender_name,
        body: m.body,
        gameLinkPayload: parsedPayload,
        attachment: parseAttachment(m.attachment),
        pinnedAt: m.pinned_at || null,
        pinnedByName: m.pinned_by_name || null,
        createdAt: m.created_at,
      };
    }),
  });
});

// Pin / unpin a message. Allowed for the player who owns the chat and for staff/admins; everyone in the chat sees it.
const MAX_PINNED_PER_CHAT = 5;
app.post('/api/conversations/:id/messages/:mid/pin', requireAuth, userRateLimit('pin-msg', 30, 5 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const conv = db.prepare('SELECT id, user_id FROM conversations WHERE id = ?').get(req.params.id) as { id: string; user_id: string } | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';
  if (conv.user_id !== user.id && !isStaffOrAdmin) {
    res.status(403).json({ error: 'Access denied to this conversation.' });
    return;
  }
  const msg = db.prepare('SELECT id FROM messages WHERE id = ? AND conversation_id = ?').get(req.params.mid, conv.id);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const pinned = (req.body ?? {}).pinned !== false;
  if (pinned) {
    const count = (db.prepare('SELECT COUNT(*) AS c FROM messages WHERE conversation_id = ? AND pinned_at IS NOT NULL').get(conv.id) as { c: number }).c;
    const already = db.prepare('SELECT pinned_at FROM messages WHERE id = ?').get(req.params.mid) as { pinned_at: string | null };
    if (!already.pinned_at && count >= MAX_PINNED_PER_CHAT) {
      res.status(400).json({ error: `You can pin up to ${MAX_PINNED_PER_CHAT} messages. Unpin one first.` });
      return;
    }
  }
  const pinnedAt = pinned ? new Date().toISOString() : null;
  const pinnedByName = pinned ? (isStaffOrAdmin ? 'Support' : user.name || 'Player') : null;
  db.prepare('UPDATE messages SET pinned_at = ?, pinned_by_name = ? WHERE id = ?').run(pinnedAt, pinnedByName, req.params.mid);
  res.json({ ok: true, pinnedAt, pinnedByName });
});

// Attachments are served only to the conversation owner and staff/admins.
app.get('/api/attachments/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const attId = String(req.params.id || '');
  if (!/^att_[A-Za-z0-9_-]+$/.test(attId)) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  const row = db
    .prepare('SELECT m.attachment AS attachment, c.user_id AS owner_id FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.attachment IS NOT NULL AND json_extract(m.attachment, \'$.id\') = ?')
    .get(attId) as { attachment: string; owner_id: string } | undefined;
  const meta = row ? parseAttachment(row.attachment) : null;
  if (!row || !meta || meta.id !== attId) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';
  if (row.owner_id !== user.id && !isStaffOrAdmin) {
    res.status(403).json({ error: 'Access denied to this attachment.' });
    return;
  }
  const ext = ALLOWED_ATTACHMENT_TYPES[meta.type];
  const filePath = path.join(UPLOAD_DIR, `${meta.id}.${ext}`);
  if (!ext || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Attachment file is missing.' });
    return;
  }
  res.setHeader('Content-Type', meta.type);
  res.setHeader('Content-Disposition', `${meta.type.startsWith('image/') ? 'inline' : 'attachment'}; filename="${meta.name.replace(/[^\x20-\x7e]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(filePath);
});

app.post('/api/conversations/:id/messages', requireAuth, requirePhone, userRateLimit('chat-msg', 7, 5 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | { id: string; user_id: string; subject: string; game_id: string | null; is_spam?: number }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';
  if (conv.user_id !== user.id && !isStaffOrAdmin) {
    res.status(403).json({ error: 'Access denied to this conversation.' });
    return;
  }

  const { body, gamePayload, attachment } = req.body ?? {};
  const cleanBody = clampString(body, 2000);
  if (!cleanBody && !attachment) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  const savedAttachment = saveAttachment(attachment, user);
  if (savedAttachment && 'error' in savedAttachment) {
    res.status(400).json({ error: savedAttachment.error });
    return;
  }
  const attachmentJson = savedAttachment ? JSON.stringify(savedAttachment.meta) : null;

  // Game link cards: players can only attach a game that really exists in the games list, and the name/links always
  // come from the database (never from what the browser sent), so nobody can slip a fake link into the admin inbox.
  // Staff/admins may also send a custom link, but only a plain http(s) one.
  let payloadString: string | null = null;
  if (gamePayload && typeof gamePayload === 'object') {
    const matched = typeof gamePayload.gameId === 'string'
      ? (db.prepare('SELECT id, name, play_url, download_url FROM games WHERE id = ?').get(gamePayload.gameId) as
          | { id: string; name: string; play_url: string; download_url: string }
          | undefined)
      : undefined;
    if (matched) {
      payloadString = JSON.stringify({
        gameId: matched.id,
        gameName: matched.name,
        downloadUrl: isSafeHttpUrl(matched.download_url) ? matched.download_url : '',
        playUrl: isSafeHttpUrl(matched.play_url) ? matched.play_url : '',
      });
    } else if (isStaffOrAdmin && isSafeHttpUrl(gamePayload.downloadUrl)) {
      payloadString = JSON.stringify({
        gameId: clampString(gamePayload.gameId, 60),
        gameName: clampString(gamePayload.gameName, 80),
        downloadUrl: clampString(gamePayload.downloadUrl, 300),
        playUrl: isSafeHttpUrl(gamePayload.playUrl) ? clampString(gamePayload.playUrl, 300) : '',
      });
    }
  }

  const now = new Date().toISOString();

  // Explicitly associate message sender:
  // - If message sent by staff/admin from admin console or replying to another user's conversation -> admin/staff
  // - If message sent by the conversation owner on player side -> customer
  const portalContext = req.headers['x-portal-context'];
  const isPlayerContext = portalContext === 'player';

  let senderRole: string;
  if (isStaffOrAdmin && !isPlayerContext) {
    senderRole = user.role === 'staff' ? 'staff' : 'admin';
  } else {
    senderRole = 'customer';
  }

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, sender_role, sender_name, body, game_link_payload, attachment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(generateId('msg'), conv.id, user.id, senderRole, user.name, cleanBody, payloadString, attachmentJson, now);

    db.prepare('UPDATE conversations SET updated_at = ?, assigned_staff_id = COALESCE(assigned_staff_id, ?) WHERE id = ?').run(
      now,
      isStaffOrAdmin ? user.id : null,
      conv.id
    );

    if (isStaffOrAdmin && conv.user_id !== user.id) {
      db.prepare(`
        INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at)
        VALUES (?, ?, ?, ?, 'chat', 0, 'support-chat', ?)
      `).run(
        generateId('ntf'),
        conv.user_id,
        `New Support Reply: ${conv.subject}`,
        cleanBody
          ? `${user.name} replied: "${cleanBody.slice(0, 90)}${cleanBody.length > 90 ? '...' : ''}"`
          : `${user.name} sent you an attachment.`,
        now
      );
    }
  });

  tx();

  // Push alerts: player message -> support team; staff reply -> that player's phone.
  if (senderRole === 'customer') {
    if (Number(conv.is_spam) !== 1) pushToAdmins({
      title: user.name,
      body: cleanBody || '📎 Sent an attachment',
      url: `/admin?c=${conv.id}`,
      tag: `conv-${conv.id}`,
    });
  } else if (conv.user_id !== user.id) {
    pushToUsers([conv.user_id], 'player', {
      title: `Social Spin Support: ${conv.subject}`,
      body: cleanBody ? `${user.name}: ${cleanBody}` : `${user.name} sent you an attachment.`,
      url: '/?tab=chat',
      tag: `reply-${conv.id}`,
    });
  }

  res.status(201).json({ ok: true });
});

app.patch('/api/staff/conversations/:id', requireStaff, (req: AuthenticatedRequest, res: Response) => {
  const { status } = req.body ?? {};
  if (status !== 'open' && status !== 'pending' && status !== 'resolved') {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const info = db
    .prepare('UPDATE conversations SET status = ?, updated_at = ?, assigned_staff_id = ? WHERE id = ?')
    .run(status, new Date().toISOString(), req.user!.id, req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});

// Admin/staff: move a chat into (or out of) the spam box. Does not touch updated_at.
app.patch('/api/staff/conversations/:id/spam', requireStaff, (req: AuthenticatedRequest, res: Response) => {
  const spam = (req.body ?? {}).spam === true;
  const info = db.prepare('UPDATE conversations SET is_spam = ? WHERE id = ?').run(spam ? 1 : 0, req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true, isSpam: spam });
});

// Admin/staff: set the custom labels on a chat (several allowed). Does not touch updated_at, so the inbox order never changes.
app.patch('/api/staff/conversations/:id/label', requireStaff, (req: AuthenticatedRequest, res: Response) => {
  const body = req.body ?? {};
  const input: unknown = Array.isArray(body.labels) ? body.labels : body.label === null || body.label === undefined ? [] : [body.label];
  if (!Array.isArray(input) || input.some((x) => typeof x !== 'string')) {
    res.status(400).json({ error: 'Labels must be text.' });
    return;
  }
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const raw of input as string[]) {
    // Strip control characters, collapse spaces, trim. Empty ones are skipped.
    const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (cleaned.length > 30) {
      res.status(400).json({ error: 'Each label can be at most 30 characters.' });
      return;
    }
    if (seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    labels.push(cleaned);
  }
  if (labels.length > 10) {
    res.status(400).json({ error: 'A chat can have at most 10 labels.' });
    return;
  }
  const info = db.prepare('UPDATE conversations SET label = ? WHERE id = ?').run(labels.length ? JSON.stringify(labels) : null, req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true, labels });
});

// ---------- Admin-only: clear or delete a chat ----------
// Removes the messages from the database AND the attachment files from the data/ volume.
function removeConversationData(convId: string, deleteConversation: boolean): { messages: number; files: number } {
  const rows = db
    .prepare('SELECT attachment FROM messages WHERE conversation_id = ?')
    .all(convId) as Array<{ attachment: string | null }>;
  const fileNames: string[] = [];
  for (const r of rows) {
    const meta = parseAttachment(r.attachment);
    const ext = meta ? ALLOWED_ATTACHMENT_TYPES[meta.type] : undefined;
    if (meta && ext && /^att_[A-Za-z0-9_-]+$/.test(meta.id)) fileNames.push(`${meta.id}.${ext}`);
  }

  db.transaction(() => {
    db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(convId);
    if (deleteConversation) db.prepare('DELETE FROM conversations WHERE id = ?').run(convId);
  })();

  // Database rows are gone, now remove the files. A missing file is fine.
  let files = 0;
  for (const name of fileNames) {
    try {
      fs.unlinkSync(path.join(UPLOAD_DIR, name));
      files += 1;
    } catch {
      /* already gone */
    }
  }

  // Give the freed space back to the volume (SQLite keeps it reserved otherwise).
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.exec('VACUUM');
  } catch (err) {
    console.warn('[admin] could not compact database after delete:', err);
  }
  return { messages: rows.length, files };
}

app.post('/api/admin/conversations/:id/clear', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const conv = db.prepare('SELECT id FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const result = removeConversationData(String(req.params.id), false);
  console.log(`[admin] ${req.user!.email} cleared conversation ${req.params.id} (${result.messages} messages, ${result.files} files)`);
  res.json({ ok: true, ...result });
});

app.delete('/api/admin/conversations/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const conv = db.prepare('SELECT id FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const result = removeConversationData(String(req.params.id), true);
  console.log(`[admin] ${req.user!.email} deleted conversation ${req.params.id} (${result.messages} messages, ${result.files} files)`);
  res.json({ ok: true, ...result });
});

// ==========================================
// NOTIFICATIONS
// ==========================================

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.user!.id) as Array<{
    id: string;
    user_id: string;
    title: string;
    body: string;
    type: 'chat' | 'promo' | 'tier' | 'system';
    is_read: number;
    link_tab: string | null;
    created_at: string;
  }>;

  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      body: r.body,
      type: r.type,
      isRead: Boolean(r.is_read),
      linkTab: r.link_tab,
      createdAt: r.created_at,
    })),
  });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

// ==========================================
// DEPOSIT METHODS (links editable by admin)
// ==========================================

db.exec(`CREATE TABLE IF NOT EXISTS deposit_methods (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'link',
  url TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
)`);
if ((db.prepare('SELECT COUNT(*) AS c FROM deposit_methods').get() as { c: number }).c === 0) {
  const seed = db.prepare('INSERT INTO deposit_methods (id, label, subtitle, kind, url, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)');
  [
    ['cashapp', 'Cash App', 'Pay via Cash App link', 'link', 'https://cachmeout.one/'],
    ['applepay', 'Apple Pay', 'Pay with Apple Pay', 'link', 'https://cachmeout.one/'],
    ['googlepay', 'Google Pay', 'Pay via Google Pay link', 'link', 'https://check.dollarpay.club/pay.php?uid=DBNQD'],
    ['chime', 'Chime', 'Ask support for the Chime tag', 'chat', ''],
    ['paypal', 'PayPal', 'Ask support for the PayPal details', 'chat', ''],
    ['bitcoin', 'Bitcoin', 'Ask support for the BTC address', 'chat', ''],
  ].forEach((m, i) => seed.run(m[0], m[1], m[2], m[3], m[4], i));
}

type DepositRow = { id: string; label: string; subtitle: string; kind: 'link' | 'chat'; url: string; is_active: number; sort_order: number };
const mapDeposit = (r: DepositRow) => ({ id: r.id, label: r.label, subtitle: r.subtitle, kind: r.kind, url: r.url, isActive: Boolean(r.is_active) });

app.get('/api/deposit-methods', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db.prepare('SELECT * FROM deposit_methods WHERE is_active = 1 ORDER BY sort_order').all() as DepositRow[];
  res.setHeader('Cache-Control', 'no-store');
  res.json({ methods: rows.map(mapDeposit) });
});

app.get('/api/admin/deposit-methods', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db.prepare('SELECT * FROM deposit_methods ORDER BY sort_order').all() as DepositRow[];
  res.json({ methods: rows.map(mapDeposit) });
});

app.patch('/api/admin/deposit-methods/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const row = db.prepare('SELECT * FROM deposit_methods WHERE id = ?').get(req.params.id) as DepositRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Payment method not found.' });
    return;
  }
  const { label, subtitle, url, isActive } = req.body ?? {};
  const nextUrl = url !== undefined ? clampString(url, 500) : row.url;
  if (row.kind === 'link' && nextUrl) {
    try {
      const u = new URL(nextUrl);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
    } catch {
      res.status(400).json({ error: 'Link must be a valid http(s) URL.' });
      return;
    }
  }
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : row.is_active;
  if (row.kind === 'link' && nextActive && !nextUrl) {
    res.status(400).json({ error: 'Add a link before enabling this method.' });
    return;
  }
  db.prepare('UPDATE deposit_methods SET label = ?, subtitle = ?, url = ?, is_active = ? WHERE id = ?').run(
    label !== undefined ? clampString(label, 40) || row.label : row.label,
    subtitle !== undefined ? clampString(subtitle, 80) : row.subtitle,
    nextUrl,
    nextActive,
    row.id
  );
  res.json({ ok: true });
});

// ==========================================
// WEB PUSH SUBSCRIPTIONS (phone / desktop notifications)
// ==========================================

// Public: the browser needs the VAPID public key before it can subscribe.
app.get('/api/push/public-key', (_req: Request, res: Response) => {
  res.json({ publicKey: getVapidKeys().publicKey });
});

app.post('/api/push/subscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const sub = (req.body ?? {}).subscription as
    | { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
    | undefined;
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!isAllowedPushEndpoint(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 50) {
    res.status(400).json({ error: 'Invalid push subscription.' });
    return;
  }
  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';
  const audience = isStaffOrAdmin && req.headers['x-portal-context'] !== 'player' ? 'admin' : 'player';
  saveSubscription(user.id, audience, { endpoint, p256dh, auth }, String(req.headers['user-agent'] || ''));
  if (audience === 'player') db.prepare("UPDATE users SET push_status = 'on' WHERE id = ?").run(user.id);
  res.status(201).json({ ok: true, audience });
});

app.post('/api/push/unsubscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { endpoint, explicit } = req.body ?? {};
  if (typeof endpoint === 'string' && endpoint.length <= 1024) {
    const owner = getSubscriptionOwner(endpoint);
    removeSubscription(endpoint);
    // Only an explicit "turn off" counts; signing out also detaches the device but is not the player opting out.
    if (explicit === true && owner && owner.audience === 'player' && owner.user_id === req.user!.id) markPlayerPushOffIfNone(owner.user_id);
  }
  res.json({ ok: true });
});

// The player's device reports that the Social Spin app (PWA) is installed / open as an installed app.
app.post('/api/app/installed', requireAuth, userRateLimit('app-installed', 20, 5 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  if (req.headers['x-portal-context'] === 'player' && req.user!.role === 'customer') {
    db.prepare('UPDATE users SET app_installed = 1 WHERE id = ?').run(req.user!.id);
  }
  res.json({ ok: true });
});

// A player's browser reports whether website notifications are on, off, or blocked (shown to admins in the chat).
app.post('/api/push/report', requireAuth, userRateLimit('push-report', 30, 5 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const status = (req.body ?? {}).status;
  if (status !== 'on' && status !== 'off' && status !== 'blocked') {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  if (req.headers['x-portal-context'] !== 'player' && (req.user!.role === 'admin' || req.user!.role === 'staff')) {
    res.json({ ok: true });
    return;
  }
  db.prepare('UPDATE users SET push_status = ? WHERE id = ?').run(status, req.user!.id);
  res.json({ ok: true });
});

// ==========================================
// ADMIN -> PLAYER NOTIFICATIONS, PUBLIC DAILY OFFERS
// ==========================================

app.post('/api/admin/notifications', requireStaff, (req: AuthenticatedRequest, res: Response) => {
  const { target, title, body, type } = req.body ?? {};
  const cleanTitle = clampString(title, 80);
  const cleanBody = clampString(body, 500);
  if (cleanTitle.length < 2 || cleanBody.length < 2) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }
  const validType = type === 'promo' || type === 'tier' || type === 'chat' || type === 'system' ? type : 'system';

  let recipientIds: string[] = [];
  if (target === 'all') {
    recipientIds = (db.prepare("SELECT id FROM users WHERE role = 'customer' AND status = 'active'").all() as Array<{ id: string }>).map((r) => r.id);
  } else if (typeof target === 'string' && target) {
    const u = db.prepare('SELECT id FROM users WHERE id = ?').get(target) as { id: string } | undefined;
    if (!u) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }
    recipientIds = [u.id];
  } else {
    res.status(400).json({ error: 'Choose a player or "all players".' });
    return;
  }
  if (recipientIds.length === 0) {
    res.status(400).json({ error: 'No active players to notify.' });
    return;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?)'
  );
  db.transaction(() => {
    for (const uid of recipientIds) insert.run(generateId('ntf'), uid, cleanTitle, cleanBody, validType, now);
  })();
  pushToUsers(recipientIds, 'player', {
    title: cleanTitle,
    body: cleanBody,
    url: '/?tab=notifications',
    tag: `broadcast-${now}`,
  });
  res.status(201).json({ ok: true, sent: recipientIds.length });
});

// Bulk message: posts the same admin message into every player's support chat (creating a chat when a player has none),
// skipping the players the admin excluded. Optionally also sends a phone/browser alert.
app.post('/api/admin/broadcast', requireStaff, userRateLimit('broadcast', 10, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const admin = req.user!;
  const { body, excludeIds, skipSpam, notify } = req.body ?? {};
  const text = clampString(body, 2000);
  if (text.length < 2) {
    res.status(400).json({ error: 'Type a message first.' });
    return;
  }
  const excluded = new Set<string>(Array.isArray(excludeIds) ? excludeIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 5000) : []);
  const players = db.prepare("SELECT id, name, username FROM users WHERE role = 'customer' AND status = 'active'").all() as Array<{ id: string; name: string | null; username: string | null }>;
  const nameOf = new Map(players.map((p) => [p.id, p]));
  // Personalisation tags: {first}, {last}, {name} (full name). Case-insensitive.
  const hasTags = /\{(first|last|name|full)\}/i.test(text);
  const personalize = (uid: string): string => {
    if (!hasTags) return text;
    const p = nameOf.get(uid);
    const full = (p?.name || p?.username || 'Player').trim().replace(/\s+/g, ' ');
    const parts = full.split(' ');
    const first = parts[0] || 'Player';
    const last = parts.length > 1 ? parts[parts.length - 1] : '';
    return text
      .replace(/\{first\}/gi, first)
      .replace(/\{last\}/gi, last)
      .replace(/\{(name|full)\}/gi, full)
      .replace(/[ \t]{2,}/g, ' ');
  };
  const spamUsers = skipSpam === false
    ? new Set<string>()
    : new Set((db.prepare('SELECT DISTINCT user_id FROM conversations WHERE is_spam = 1').all() as Array<{ user_id: string }>).map((r) => r.user_id));
  const recipients = players.map((p) => p.id).filter((id) => !excluded.has(id) && !spamUsers.has(id));
  if (recipients.length === 0) {
    res.status(400).json({ error: 'No players to send to.' });
    return;
  }

  const now = new Date().toISOString();
  const findConv = db.prepare('SELECT id FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1');
  const newConv = db.prepare(
    "INSERT INTO conversations (id, user_id, category_id, game_id, subject, status, assigned_staff_id, created_at, updated_at) VALUES (?, ?, 'cat_onboarding', NULL, 'Social Spin Announcement', 'open', ?, ?, ?)"
  );
  const insMsg = db.prepare(
    "INSERT INTO messages (id, conversation_id, sender_id, sender_role, sender_name, body, game_link_payload, attachment, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)"
  );
  const touch = db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?');
  const insNtf = db.prepare(
    "INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at) VALUES (?, ?, ?, ?, 'chat', 0, 'support-chat', ?)"
  );
  const senderRole = admin.role === 'staff' ? 'staff' : 'admin';
  db.transaction(() => {
    for (const uid of recipients) {
      const existing = findConv.get(uid) as { id: string } | undefined;
      let convId = existing?.id;
      if (!convId) {
        convId = generateId('conv');
        newConv.run(convId, uid, admin.id, now, now);
      } else {
        touch.run(now, convId);
      }
      const msg = personalize(uid);
      insMsg.run(generateId('msg'), convId, admin.id, senderRole, admin.name, msg, now);
      insNtf.run(generateId('ntf'), uid, 'New message from Social Spin', msg.slice(0, 140), now);
    }
  })();

  if (notify !== false) {
    if (hasTags) {
      for (const uid of recipients) {
        pushToUsers([uid], 'player', { title: 'Social Spin Support', body: personalize(uid), url: '/?tab=chat', tag: `broadcast-${now}` });
      }
    } else {
      pushToUsers(recipients, 'player', {
        title: 'Social Spin Support',
        body: text,
        url: '/?tab=chat',
        tag: `broadcast-${now}`,
      });
    }
  }
  console.log(`[admin] ${admin.email} broadcast a message to ${recipients.length} players`);
  res.status(201).json({ ok: true, sent: recipients.length, skipped: players.length - recipients.length });
});

// Public (no login) so the website front page can show today's active offers.
app.get('/api/public/promotions', (_req: Request, res: Response) => {
  const rows = db.prepare('SELECT * FROM promotions WHERE is_active = 1 ORDER BY expires_at ASC').all() as Array<{
    id: string; title: string; summary: string; bonus_label: string; code: string; expires_at: string;
  }>;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const live = rows.filter((r) => {
    const t = Date.parse(r.expires_at);
    return Number.isNaN(t) || t + 86_400_000 > startOfToday;
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    promotions: live.map((r) => ({
      id: r.id, title: r.title, summary: r.summary, bonusLabel: r.bonus_label, code: r.code, isActive: true, expiresAt: r.expires_at,
    })),
  });
});

app.delete('/api/admin/promotions/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM promotions WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// ENQUIRIES
// ==========================================

app.get('/api/enquiries', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isStaffOrAdmin = req.user!.role === 'staff' || req.user!.role === 'admin';
  const rows = isStaffOrAdmin
    ? db
        .prepare(`
        SELECT e.*, u.name as customer_name
        FROM enquiries e
        JOIN users u ON u.id = e.user_id
        ORDER BY e.created_at DESC
      `)
        .all()
    : db
        .prepare(`
        SELECT e.*, u.name as customer_name
        FROM enquiries e
        JOIN users u ON u.id = e.user_id
        WHERE e.user_id = ?
        ORDER BY e.created_at DESC
      `)
        .all(req.user!.id);

  res.json({
    enquiries: (rows as Array<Record<string, unknown>>).map((r) => ({
      id: r.id,
      userId: r.user_id,
      customerName: r.customer_name,
      category: r.category,
      subject: r.subject,
      details: r.details,
      status: r.status,
      staffNotes: isStaffOrAdmin ? r.staff_notes : '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

app.post('/api/enquiries', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { category, subject, details } = req.body ?? {};
  const cleanSubject = clampString(subject, 120);
  const cleanDetails = clampString(details, 2000);
  const cleanCat = clampString(category, 80) || 'General';
  if (cleanSubject.length < 3 || cleanDetails.length < 5) {
    res.status(400).json({ error: 'Subject and detailed description are required.' });
    return;
  }

  const id = generateId('enq');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO enquiries (id, user_id, category, subject, details, status, staff_notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'new', '', ?, ?)
  `).run(id, req.user!.id, cleanCat, cleanSubject, cleanDetails, now, now);

  res.status(201).json({ id });
});

app.patch('/api/admin/enquiries/:id', requireStaff, (req: AuthenticatedRequest, res: Response) => {
  const { status, staffNotes } = req.body ?? {};
  if (status !== 'new' && status !== 'in_review' && status !== 'resolved') {
    res.status(400).json({ error: 'Invalid enquiry status.' });
    return;
  }
  const cleanNotes = clampString(staffNotes, 1000);
  const info = db
    .prepare('UPDATE enquiries SET status = ?, staff_notes = ?, updated_at = ? WHERE id = ?')
    .run(status, cleanNotes, new Date().toISOString(), req.params.id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  res.json({ ok: true });
});

// ==========================================
// REFERRALS, LEADERBOARD & PROFILE
// ==========================================

app.get('/api/referrals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const referred = db
    .prepare('SELECT id, name, created_at FROM users WHERE referred_by = ? ORDER BY created_at DESC')
    .all(req.user!.id) as Array<{ id: string; name: string; created_at: string }>;

  res.json({
    referralCode: req.user!.referralCode,
    referredCount: referred.length,
    referrals: referred.map((r) => ({
      id: r.id,
      displayName: r.name,
      joinedAt: r.created_at,
    })),
  });
});

// Google sign-ups: one-time "have a referral code?" popup on the dashboard.
app.get('/api/referrals/prompt-status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const row = db
    .prepare('SELECT oauth_provider, referred_by, referral_prompted, role FROM users WHERE id = ?')
    .get(req.user!.id) as { oauth_provider: string | null; referred_by: string | null; referral_prompted: number; role: string } | undefined;
  const needsPrompt = !!row && row.role === 'customer' && row.oauth_provider === 'google' && !row.referred_by && !row.referral_prompted;
  res.json({ needsPrompt });
});

app.post('/api/referrals/skip', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE users SET referral_prompted = 1 WHERE id = ?').run(req.user!.id);
  res.json({ ok: true });
});

app.post('/api/referrals/apply', requireAuth, userRateLimit('ref-apply', 10, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const me = db
    .prepare('SELECT id, name, points, oauth_provider, referred_by, referral_prompted, role FROM users WHERE id = ?')
    .get(req.user!.id) as
    | { id: string; name: string; points: number; oauth_provider: string | null; referred_by: string | null; referral_prompted: number; role: string }
    | undefined;
  if (!me || me.role !== 'customer' || me.oauth_provider !== 'google' || me.referred_by || me.referral_prompted) {
    res.status(400).json({ error: 'A referral code can no longer be added to this account.' });
    return;
  }
  const code = normalizeReferralInput(req.body?.code);
  if (!code) {
    res.status(400).json({ error: 'Enter a referral code.' });
    return;
  }
  // Players can type anything. A code that doesn't earn a bonus is not an error: the account is simply
  // marked as done (so the popup doesn't come back) and the player is told why no bonus was added.
  const noBonus = (message: string) => {
    db.prepare('UPDATE users SET referral_prompted = 1, referral_entered = ? WHERE id = ?').run(code, me.id);
    res.json({ ok: true, applied: false, bonus: 0, message });
  };
  const referrer = db.prepare('SELECT id, points FROM users WHERE referral_code = ?').get(code) as { id: string; points: number } | undefined;
  if (!referrer) {
    noBonus("That code isn't linked to a player, so no bonus was added. You're all set!");
    return;
  }
  if (referrer.id === me.id) {
    noBonus("That's your own code, so no bonus was added. Share it with friends to earn points!");
    return;
  }
  const paidSoFar = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by = ?').get(referrer.id) as { c: number }).c;
  if (paidSoFar >= MAX_REFERRALS_PER_PLAYER) {
    noBonus('That code has reached its referral limit, so no bonus was added. You\'re all set!');
    return;
  }
  if (!hitBucket(`ref-ip:${req.ip || 'unknown'}`, MAX_REFERRAL_SIGNUPS_PER_IP_PER_DAY, 24 * 60 * 60_000)) {
    noBonus('Too many referral bonuses were claimed from this network today, so none was added. You\'re all set!');
    return;
  }

  const now = new Date().toISOString();
  const BONUS = 200;
  let myPoints = me.points;
  db.transaction(() => {
    myPoints = me.points + BONUS;
    db.prepare('UPDATE users SET referred_by = ?, referral_prompted = 1, referral_entered = ?, points = ?, tier = ? WHERE id = ?').run(
      referrer.id, code, myPoints, computeTierFromPoints(myPoints), me.id
    );
    db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`).run(
      generateId('pts'), me.id, BONUS, me.points, myPoints, 'Referral code bonus', now
    );
    const newRefPoints = referrer.points + BONUS;
    db.prepare('UPDATE users SET points = ?, tier = ? WHERE id = ?').run(newRefPoints, computeTierFromPoints(newRefPoints), referrer.id);
    db.prepare(`INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      generateId('pts'), referrer.id, BONUS, referrer.points, newRefPoints, `Referral from ${me.name}`, me.id, now
    );
    db.prepare(`INSERT INTO notifications (id, user_id, title, body, type, is_read, link_tab, created_at) VALUES (?, ?, ?, ?, 'tier', 0, 'refer-earn', ?)`).run(
      generateId('ntf'), referrer.id, 'New referral joined', `${me.name} joined using your referral link.`, now
    );
  })();
  res.json({ ok: true, applied: true, bonus: BONUS, points: myPoints });
});

// Leaderboard is fully controlled from the admin panel (name + amount in $).
const DEFAULT_LEADERBOARD: Array<[string, number]> = [
  ['Brian Lee Smith', 7500],
  ['Milo N Kayla Cortez', 5800],
  ['Daniels', 3200],
  ['Alex_Vortex', 2940],
  ['Sarah_Jade', 2500],
  ['Ryan_K', 2100],
  ['Maria_L', 1800],
  ['Tony_B', 1500],
  ['Nina_P', 1200],
  ['Chris_D', 900],
];
{
  const n = (db.prepare('SELECT COUNT(*) AS c FROM leaderboard_entries').get() as { c: number }).c;
  if (n === 0) {
    const ins = db.prepare('INSERT INTO leaderboard_entries (id, name, amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?)');
    const now = new Date().toISOString();
    DEFAULT_LEADERBOARD.forEach(([name, amount], i) => ins.run(generateId('lb'), name, amount, i, now));
  }
}

function readLeaderboard() {
  const rows = db
    .prepare('SELECT id, name, amount FROM leaderboard_entries ORDER BY amount DESC, sort_order ASC, created_at ASC')
    .all() as Array<{ id: string; name: string; amount: number }>;
  return rows.map((r, i) => ({ id: r.id, rank: i + 1, name: r.name, amount: r.amount }));
}

function cleanAmount(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
}

app.get('/api/public/leaderboard', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries: readLeaderboard() });
});

app.get('/api/leaderboard', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries: readLeaderboard() });
});

app.post('/api/admin/leaderboard', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const name = clampString(req.body?.name, 60);
  if (name.length < 1) {
    res.status(400).json({ error: 'Name is required.' });
    return;
  }
  const id = generateId('lb');
  db.prepare('INSERT INTO leaderboard_entries (id, name, amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?)').run(
    id, name, cleanAmount(req.body?.amount), 999, new Date().toISOString()
  );
  res.status(201).json({ ok: true, id });
});

app.patch('/api/admin/leaderboard/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const existing = db.prepare('SELECT * FROM leaderboard_entries WHERE id = ?').get(req.params.id) as { name: string; amount: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Entry not found.' });
    return;
  }
  const name = req.body?.name !== undefined ? clampString(req.body.name, 60) || existing.name : existing.name;
  const amount = req.body?.amount !== undefined ? cleanAmount(req.body.amount) : existing.amount;
  db.prepare('UPDATE leaderboard_entries SET name = ?, amount = ? WHERE id = ?').run(name, amount, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/admin/leaderboard/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM leaderboard_entries WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Saves the number from the mandatory phone popup.
app.post('/api/profile/phone', requireAuth, userRateLimit('phone', 20, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const phone = normalizePhone(req.body?.phone);
  if (!phone) {
    res.status(400).json({ error: PHONE_HELP });
    return;
  }
  db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(phone, req.user!.id);
  res.json({ ok: true, phone });
});

app.patch('/api/profile', requireAuth,(req: AuthenticatedRequest, res: Response) => {
  const cleanName = clampString(req.body?.name, 80);
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Display name must be at least 2 characters.' });
    return;
  }
  // Leaving the phone out keeps the saved one; a player without a saved number must provide it.
  const rawPhone = req.body?.phone;
  let cleanPhone: string | null = null;
  if ((rawPhone !== undefined && rawPhone !== null && rawPhone !== '') || needsPhone(req.user!)) {
    cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone) {
      res.status(400).json({ error: PHONE_HELP });
      return;
    }
  }
  if (cleanPhone !== null) {
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(cleanName, cleanPhone, req.user!.id);
  } else {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(cleanName, req.user!.id);
  }
  const updated = db
    .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users WHERE id = ?')
    .get(req.user!.id) as Parameters<typeof mapDbUser>[0];
  res.json({ user: mapDbUser(updated) });
});

// ==========================================
// STAFF-ONLY EXTERNAL PAYMENT INFORMATION
// (Strictly excluded from customer endpoints & client bundle)
// ==========================================

app.get('/api/staff/payment-methods', requireStaff, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db.prepare('SELECT * FROM payment_methods ORDER BY updated_at DESC').all() as Array<{
    id: string;
    method_type: 'bank_transfer' | 'cryptocurrency' | 'wire';
    label: string;
    instructions: string;
    account_or_address: string;
    network_or_routing: string;
    is_active: number;
    updated_by: string;
    updated_at: string;
  }>;

  res.json({
    paymentMethods: rows.map((r) => ({
      id: r.id,
      methodType: r.method_type,
      label: r.label,
      instructions: r.instructions,
      accountOrAddress: r.account_or_address,
      networkOrRouting: r.network_or_routing,
      isActive: Boolean(r.is_active),
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
    })),
  });
});

app.post('/api/admin/payment-methods', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { methodType, label, instructions, accountOrAddress, networkOrRouting } = req.body ?? {};
  const validType =
    methodType === 'bank_transfer' || methodType === 'cryptocurrency' || methodType === 'wire'
      ? methodType
      : 'bank_transfer';
  const cleanLabel = clampString(label, 100);
  const cleanInstructions = clampString(instructions, 1000);
  const cleanAccount = clampString(accountOrAddress, 240);
  const cleanNetwork = clampString(networkOrRouting, 120);

  if (cleanLabel.length < 2 || cleanInstructions.length < 4) {
    res.status(400).json({ error: 'Label and instructions are required.' });
    return;
  }

  const id = generateId('pm');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO payment_methods (id, method_type, label, instructions, account_or_address, network_or_routing, is_active, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(id, validType, cleanLabel, cleanInstructions, cleanAccount, cleanNetwork, req.user!.email, now);

  res.status(201).json({
    paymentMethod: {
      id,
      methodType: validType,
      label: cleanLabel,
      instructions: cleanInstructions,
      accountOrAddress: cleanAccount,
      networkOrRouting: cleanNetwork,
      isActive: true,
      updatedBy: req.user!.email,
      updatedAt: now,
    },
  });
});

app.patch('/api/admin/payment-methods/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const existing = db.prepare('SELECT * FROM payment_methods WHERE id = ?').get(req.params.id) as
    | {
        id: string;
        method_type: 'bank_transfer' | 'cryptocurrency' | 'wire';
        label: string;
        instructions: string;
        account_or_address: string;
        network_or_routing: string;
        is_active: number;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Payment instruction record not found.' });
    return;
  }

  const { methodType, label, instructions, accountOrAddress, networkOrRouting, isActive } = req.body ?? {};
  const nextType =
    methodType === 'bank_transfer' || methodType === 'cryptocurrency' || methodType === 'wire'
      ? methodType
      : existing.method_type;
  const nextLabel = label !== undefined ? clampString(label, 100) : existing.label;
  const nextInst = instructions !== undefined ? clampString(instructions, 1000) : existing.instructions;
  const nextAcc = accountOrAddress !== undefined ? clampString(accountOrAddress, 240) : existing.account_or_address;
  const nextNet = networkOrRouting !== undefined ? clampString(networkOrRouting, 120) : existing.network_or_routing;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE payment_methods
    SET method_type = ?, label = ?, instructions = ?, account_or_address = ?, network_or_routing = ?, is_active = ?, updated_by = ?, updated_at = ?
    WHERE id = ?
  `).run(nextType, nextLabel, nextInst, nextAcc, nextNet, nextActive, req.user!.email, now, req.params.id);

  res.json({ ok: true });
});

app.delete('/api/admin/payment-methods/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('DELETE FROM payment_methods WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// ADMIN USERS, ROLES & COMPLIANCE GATE
// ==========================================

app.get('/api/admin/users', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  // Optional search (?q=) and page size (?limit=). With neither, the full list is returned as before.
  const q = clampString(req.query.q, 80).toLowerCase();
  const limitRaw = Number(req.query.limit);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : -1;
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = db
    .prepare(
      `SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users
       ${q ? "WHERE lower(email) LIKE @like ESCAPE '\\' OR lower(username) LIKE @like ESCAPE '\\' OR lower(name) LIKE @like ESCAPE '\\'" : ''}
       ORDER BY created_at DESC LIMIT @limit`
    )
    .all(q ? { like, limit } : { limit }) as Array<Parameters<typeof mapDbUser>[0]>;
  res.json({ users: rows.map(mapDbUser) });
});

app.patch('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const targetId = req.params.id;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as Parameters<typeof mapDbUser>[0] | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const { role, status, points } = req.body ?? {};
  const nextRole: UserRole =
    role === 'customer' || role === 'staff' || role === 'admin' ? role : target.role;
  const nextStatus = status === 'active' || status === 'suspended' ? status : target.status;
  const nextPoints =
    points !== undefined && Number.isFinite(Number(points))
      ? Math.max(0, Math.min(1000000, Math.floor(Number(points))))
      : target.points;
  const nextTier = computeTierFromPoints(nextPoints);

  if (targetId === req.user!.id && (nextRole !== 'admin' || nextStatus !== 'active')) {
    res.status(400).json({ error: "You can't suspend or demote your own account." });
    return;
  }

  if (target.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active')) {
    const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND status = 'active'").get() as { c: number }).c;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'Cannot demote or suspend the last active administrator.' });
      return;
    }
  }

  const applyUserUpdate = db.transaction(() => {
    db.prepare('UPDATE users SET role = ?, status = ?, points = ?, tier = ? WHERE id = ?').run(
      nextRole,
      nextStatus,
      nextPoints,
      nextTier,
      targetId
    );
    // Every manual points change is written to the points history with the admin who made it.
    if (nextPoints !== target.points) {
      db.prepare(
        'INSERT INTO point_transactions (id, user_id, amount, balance_before, balance_after, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(generateId('pts'), targetId, nextPoints - target.points, target.points, nextPoints, 'Admin adjustment', req.user!.id, new Date().toISOString());
    }
    if (nextStatus !== target.status || nextRole !== target.role) {
      console.log(`[admin] ${req.user!.email} changed ${target.email}: status ${target.status}->${nextStatus}, role ${target.role}->${nextRole}`);
    }
  });
  applyUserUpdate();

  const updated = db
    .prepare('SELECT id, email, username, name, role, tier, points, referral_code, status, oauth_provider, created_at, phone FROM users WHERE id = ?')
    .get(targetId) as Parameters<typeof mapDbUser>[0];
  res.json({ user: mapDbUser(updated) });
});

// Admin-only database backup. Makes a consistent copy of socialspin.db (safe while the site is running) and downloads it.
// Admin-only player export as CSV (opens in Excel, imports into Google Sheets).
app.get('/api/admin/export/players', requireAdmin, rateLimit(10, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.name, u.username, u.email, u.phone, u.tier, u.points, u.status, u.created_at, u.push_status, u.referral_code,
              COALESCE(u.referral_entered, ru.referral_code) AS referral_used
       FROM users u LEFT JOIN users ru ON ru.id = u.referred_by
       WHERE u.role = 'customer' ORDER BY u.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  // Cells starting with = + - @ are prefixed with ' so spreadsheets never run them as formulas.
  const cell = (v: unknown): string => {
    let t = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const header = ['Name', 'Username', 'Email', 'Phone', 'Tier', 'Points', 'Status', 'Referral used', 'Own referral code', 'Notifications', 'Joined'];
  const lines = [header.map(cell).join(',')];
  for (const r of rows) {
    lines.push([r.name, r.username, r.email, r.phone, r.tier, r.points, r.status, r.referral_used, r.referral_code, r.push_status, r.created_at].map(cell).join(','));
  }
  console.log(`[admin] ${req.user!.email} exported ${rows.length} players`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="socialspin-players-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send('\uFEFF' + lines.join('\r\n'));
});

app.get('/api/admin/backup', requireAdmin, rateLimit(3, 10 * 60_000), async (req: AuthenticatedRequest, res: Response) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const tmpPath = path.join(os.tmpdir(), `socialspin-backup-${stamp}.db`);
  try {
    await db.backup(tmpPath);
    console.log(`[admin] ${req.user!.email} downloaded a database backup`);
    res.setHeader('Cache-Control', 'no-store');
    res.download(tmpPath, `socialspin-backup-${stamp}.db`, () => {
      fs.rm(tmpPath, { force: true }, () => undefined);
    });
  } catch (error) {
    console.error('[backup]', error);
    fs.rm(tmpPath, { force: true }, () => undefined);
    if (!res.headersSent) res.status(500).json({ error: 'Backup failed.' });
  }
});

// ==========================================
// MY GAMES (player favourites)
// ==========================================
const MAX_FAVORITES = 100;
const FAVORITE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT game_slug FROM favorite_games WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user!.id) as Array<{ game_slug: string }>;
  res.json({ slugs: rows.map((r) => r.game_slug) });
});

app.put('/api/favorites/:slug', requireAuth, userRateLimit('favorites', 60, 60_000), (req: AuthenticatedRequest, res: Response) => {
  const slug = String(req.params.slug || '').toLowerCase();
  if (!FAVORITE_SLUG_RE.test(slug)) {
    res.status(400).json({ error: 'Invalid game.' });
    return;
  }
  const count = (db.prepare('SELECT COUNT(*) as c FROM favorite_games WHERE user_id = ?').get(req.user!.id) as { c: number }).c;
  if (count >= MAX_FAVORITES) {
    res.status(400).json({ error: `You can save up to ${MAX_FAVORITES} games.` });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO favorite_games (user_id, game_slug, created_at) VALUES (?, ?, ?)').run(
    req.user!.id,
    slug,
    new Date().toISOString()
  );
  res.json({ ok: true });
});

app.delete('/api/favorites/:slug', requireAuth, userRateLimit('favorites', 60, 60_000), (req: AuthenticatedRequest, res: Response) => {
  const slug = String(req.params.slug || '').toLowerCase();
  db.prepare('DELETE FROM favorite_games WHERE user_id = ? AND game_slug = ?').run(req.user!.id, slug);
  res.json({ ok: true });
});

app.get('/api/compliance', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const row = db.prepare("SELECT * FROM compliance_settings WHERE id = 'singleton'").get() as {
    legal_authorized: number;
    jurisdiction_notice: string;
    compliance_banner: string;
    updated_at: string;
  };
  res.json({
    compliance: {
      legalAuthorized: Boolean(row.legal_authorized),
      jurisdictionNotice: row.jurisdiction_notice,
      complianceBanner: row.compliance_banner,
      updatedAt: row.updated_at,
    },
  });
});

app.patch('/api/admin/compliance', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { jurisdictionNotice, complianceBanner } = req.body ?? {};
  const existing = db.prepare("SELECT * FROM compliance_settings WHERE id = 'singleton'").get() as {
    legal_authorized: number;
    jurisdiction_notice: string;
    compliance_banner: string;
  };
  const nextNotice = jurisdictionNotice !== undefined ? clampString(jurisdictionNotice, 600) : existing.jurisdiction_notice;
  const nextBanner = complianceBanner !== undefined ? clampString(complianceBanner, 400) : existing.compliance_banner;
  const now = new Date().toISOString();

  // Financial actions remain locked (legal_authorized = 0) until business legal authorization is completed
  db.prepare(`
    UPDATE compliance_settings
    SET jurisdiction_notice = ?, compliance_banner = ?, updated_at = ?
    WHERE id = 'singleton'
  `).run(nextNotice, nextBanner, now);

  res.json({
    compliance: {
      legalAuthorized: Boolean(existing.legal_authorized),
      jurisdictionNotice: nextNotice,
      complianceBanner: nextBanner,
      updatedAt: now,
    },
  });
});

// Compliance-gated financial endpoint explicitly blocked per compliance policy
app.post('/api/financial/*', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.status(403).json({
    error: 'Financial and account-funding operations are disabled until business legal authorization and compliance verification are completed.',
  });
});

// Names-only player list for the chat-support panel (broadcast / notification pickers).
app.get('/api/staff/players', requireStaff, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare("SELECT id, name, username FROM users WHERE role = 'customer' AND status = 'active' ORDER BY name COLLATE NOCASE")
    .all() as Array<{ id: string; name: string; username: string | null }>;
  res.json({ players: rows.map((r) => ({ id: r.id, name: r.name || r.username || 'Player' })) });
});

// ---------------------------------------------------------------------------
// Chat support agents (admin creates and manages them)
// ---------------------------------------------------------------------------
app.get('/api/admin/agents', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare("SELECT id, name, email, status, created_at FROM users WHERE role = 'staff' ORDER BY created_at DESC")
    .all() as Array<{ id: string; name: string; email: string; status: string; created_at: string }>;
  res.json({ agents: rows.map((r) => ({ id: r.id, name: r.name, email: r.email, status: r.status, createdAt: r.created_at })) });
});

app.post('/api/admin/agents', requireAdmin, rateLimit(30, 10 * 60_000), (req: AuthenticatedRequest, res: Response) => {
  const { name, email, password } = req.body ?? {};
  const cleanName = clampString(name, 60);
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (cleanName.length < 2) { res.status(400).json({ error: 'Name must be at least 2 characters.' }); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 200) { res.status(400).json({ error: 'Enter a valid email address.' }); return; }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) { res.status(400).json({ error: 'Password must be between 8 and 128 characters.' }); return; }
  const username = `agent_${crypto.randomBytes(4).toString('hex')}`;
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) { res.status(409).json({ error: 'An account with this email already exists.' }); return; }
  const id = generateId('usr');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (id, email, username, name, password_hash, oauth_provider, role, tier, points, referral_code, referred_by, status, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, 'staff', 'Bronze', 0, ?, NULL, 'active', ?)
  `).run(id, cleanEmail, username, cleanName, hashPassword(password), generateReferralCode(cleanName), now);
  console.log(`[admin] ${req.user!.email} created chat support agent ${cleanEmail}`);
  res.status(201).json({ agent: { id, name: cleanName, email: cleanEmail, status: 'active', createdAt: now } });
});

app.patch('/api/admin/agents/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const target = db.prepare("SELECT id, email, name, status FROM users WHERE id = ? AND role = 'staff'").get(req.params.id) as
    | { id: string; email: string; name: string; status: string } | undefined;
  if (!target) { res.status(404).json({ error: 'Agent not found.' }); return; }
  const { status, password, name } = req.body ?? {};
  let bump = false;
  if (status === 'active' || status === 'suspended') {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, target.id);
    if (status === 'suspended') bump = true;
  }
  if (typeof name === 'string' && clampString(name, 60).length >= 2) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(clampString(name, 60), target.id);
  }
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) { res.status(400).json({ error: 'Password must be between 8 and 128 characters.' }); return; }
    db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(hashPassword(password), target.id);
    bump = true;
  }
  // Suspending or resetting the password signs the agent out everywhere.
  if (bump) db.prepare('UPDATE users SET session_version = session_version + 1 WHERE id = ?').run(target.id);
  console.log(`[admin] ${req.user!.email} updated chat support agent ${target.email}`);
  const row = db.prepare('SELECT id, name, email, status, created_at FROM users WHERE id = ?').get(target.id) as { id: string; name: string; email: string; status: string; created_at: string };
  res.json({ agent: { id: row.id, name: row.name, email: row.email, status: row.status, createdAt: row.created_at } });
});

// ==========================================
// VITE / STATIC SERVING
// ==========================================

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          // The service worker and manifests must never be served from a stale cache.
          if (/(sw\.js|\.webmanifest)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
          // Vite build files have a content hash in their name, so browsers can keep them for a year.
          else if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          // Other public files (logo, icons, audio): cache for a week.
          else if (!filePath.endsWith('.html')) res.setHeader('Cache-Control', 'public, max-age=604800');
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Social Spin server listening on port ${PORT}`);
  });
}

void startServer();

