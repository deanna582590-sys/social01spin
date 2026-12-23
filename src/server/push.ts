/**
 * Web Push (RFC 8030 / 8291 / 8292) with zero extra dependencies — uses only node:crypto + fetch.
 *
 * - VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY env vars if set; otherwise they are
 *   generated once and stored in the SQLite database (data/ volume), so no setup is needed.
 * - Subscriptions are stored per user + audience ('player' phone/browser vs 'admin' console).
 */
import crypto from 'node:crypto';
import { db, generateId } from './db.ts';

export type PushAudience = 'player' | 'admin';

export interface PushPayload {
  title: string;
  body: string;
  /** Path opened when the notification is clicked, e.g. "/admin?c=conv_123". */
  url?: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string;
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  user_id: string;
  audience: PushAudience;
  p256dh: string;
  auth: string;
}

// ---------------------------------------------------------------------------
// base64url helpers
// ---------------------------------------------------------------------------
export const b64u = {
  enc: (buf: Buffer): string => buf.toString('base64url'),
  dec: (s: string): Buffer => Buffer.from(s, 'base64url'),
};

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
export function initPush(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      audience TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id, audience);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

// ---------------------------------------------------------------------------
// VAPID keys
// ---------------------------------------------------------------------------
interface VapidKeys {
  publicKey: string; // base64url, 65-byte uncompressed point
  privateKey: string; // base64url, 32-byte scalar
}

let cachedKeys: VapidKeys | null = null;

export function getVapidKeys(): VapidKeys {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv };
    return cachedKeys;
  }

  const get = db.prepare('SELECT value FROM app_settings WHERE key = ?');
  const pub = (get.get('vapid_public') as { value: string } | undefined)?.value;
  const priv = (get.get('vapid_private') as { value: string } | undefined)?.value;
  if (pub && priv) {
    cachedKeys = { publicKey: pub, privateKey: priv };
    return cachedKeys;
  }

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  cachedKeys = { publicKey: b64u.enc(ecdh.getPublicKey()), privateKey: b64u.enc(ecdh.getPrivateKey()) };
  const set = db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)');
  set.run('vapid_public', cachedKeys.publicKey);
  set.run('vapid_private', cachedKeys.privateKey);
  console.log('[push] Generated new VAPID keys and stored them in the database.');
  return cachedKeys;
}

function vapidSubject(): string {
  const s = process.env.VAPID_SUBJECT?.trim();
  if (s) return s;
  const app = process.env.APP_URL?.trim();
  if (app && app.startsWith('https://')) return app;
  return 'mailto:admin@your-domain.com';
}

export function createVapidJwt(audience: string, keys: VapidKeys): string {
  const header = b64u.enc(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u.enc(
    Buffer.from(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: vapidSubject() }))
  );
  const pub = b64u.dec(keys.publicKey);
  const privateKey = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey,
      x: b64u.enc(pub.subarray(1, 33)),
      y: b64u.enc(pub.subarray(33, 65)),
    },
    format: 'jwk',
  });
  const signature = crypto.sign('sha256', Buffer.from(`${header}.${claims}`), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${claims}.${b64u.enc(signature)}`;
}

// ---------------------------------------------------------------------------
// RFC 8291 payload encryption (aes128gcm)
// ---------------------------------------------------------------------------
export function encryptPayload(
  payload: Buffer,
  uaPublicB64: string,
  authB64: string,
  testing?: { asPrivate: Buffer; salt: Buffer }
): Buffer {
  const uaPublic = b64u.dec(uaPublicB64);
  const authSecret = b64u.dec(authB64);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw new Error('Invalid subscription public key.');
  if (authSecret.length !== 16) throw new Error('Invalid subscription auth secret.');

  const asEcdh = crypto.createECDH('prime256v1');
  if (testing) asEcdh.setPrivateKey(testing.asPrivate);
  else asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey();
  const ecdhSecret = asEcdh.computeSecret(uaPublic);

  const salt = testing ? testing.salt : crypto.randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));

  // Single record: data || 0x02 (last-record delimiter)
  const plaintext = Buffer.concat([payload, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);
  return Buffer.concat([header, ciphertext]);
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------
const ALLOWED_PUSH_HOSTS: Array<(h: string) => boolean> = [
  (h) => h === 'fcm.googleapis.com',
  (h) => h === 'android.googleapis.com',
  (h) => h === 'updates.push.services.mozilla.com' || h.endsWith('.push.services.mozilla.com'),
  (h) => h.endsWith('.push.apple.com'),
  (h) => h.endsWith('.notify.windows.com'),
];

/** Only accept endpoints that belong to the real browser push services (prevents SSRF via fake subscriptions). */
export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && ALLOWED_PUSH_HOSTS.some((ok) => ok(u.hostname.toLowerCase()));
  } catch {
    return false;
  }
}

async function sendOne(sub: SubscriptionRow, body: Buffer): Promise<void> {
  const keys = getVapidKeys();
  const audience = new URL(sub.endpoint).origin;
  const jwt = createVapidJwt(audience, keys);
  const encrypted = encryptPayload(body, sub.p256dh, sub.auth);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: new Uint8Array(encrypted),
    signal: AbortSignal.timeout(10_000),
  });

  if (res.status === 404 || res.status === 410) {
    // Subscription expired or user revoked permission.
    db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
    if (sub.audience === 'player') markPlayerPushOffIfNone(sub.user_id);
    return;
  }
  if (!res.ok) {
    console.warn(`[push] ${new URL(sub.endpoint).hostname} responded ${res.status}`);
  }
}

async function deliver(subs: SubscriptionRow[], payload: PushPayload): Promise<void> {
  if (subs.length === 0) return;
  const body = Buffer.from(
    JSON.stringify({
      title: payload.title.slice(0, 80),
      body: payload.body.slice(0, 160),
      url: payload.url || '/',
      tag: payload.tag,
    })
  );
  // Small worker pool so a broadcast to many players doesn't open hundreds of sockets at once.
  const queue = [...subs];
  const workers = Array.from({ length: Math.min(8, queue.length) }, async () => {
    while (queue.length) {
      const sub = queue.shift()!;
      try {
        await sendOne(sub, body);
      } catch (err) {
        console.warn('[push] send failed:', err instanceof Error ? err.message : err);
      }
    }
  });
  await Promise.all(workers);
}

/** Fire-and-forget: never throws, never blocks the HTTP response. */
export function pushToUsers(userIds: string[], audience: PushAudience, payload: PushPayload): void {
  if (userIds.length === 0) return;
  try {
    const placeholders = userIds.map(() => '?').join(',');
    const subs = db
      .prepare(`SELECT * FROM push_subscriptions WHERE audience = ? AND user_id IN (${placeholders})`)
      .all(audience, ...userIds) as SubscriptionRow[];
    void deliver(subs, payload);
  } catch (err) {
    console.warn('[push] lookup failed:', err instanceof Error ? err.message : err);
  }
}

/** Notify every admin/staff device that has alerts enabled. */
export function pushToAdmins(payload: PushPayload): void {
  try {
    const subs = db.prepare("SELECT * FROM push_subscriptions WHERE audience = 'admin'").all() as SubscriptionRow[];
    void deliver(subs, payload);
  } catch (err) {
    console.warn('[push] lookup failed:', err instanceof Error ? err.message : err);
  }
}

// ---------------------------------------------------------------------------
// Subscription management
// ---------------------------------------------------------------------------
export function saveSubscription(
  userId: string,
  audience: PushAudience,
  sub: { endpoint: string; p256dh: string; auth: string },
  userAgent: string
): void {
  // endpoint is UNIQUE: if the device switches accounts, the subscription moves to the new user.
  db.prepare(
    `INSERT INTO push_subscriptions (id, endpoint, user_id, audience, p256dh, auth, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, audience = excluded.audience,
       p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`
  ).run(generateId('psub'), sub.endpoint, userId, audience, sub.p256dh, sub.auth, userAgent.slice(0, 200), new Date().toISOString());
}

export function removeSubscription(endpoint: string): void {
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
}

/** The player has no player-side subscription left, so the admin should see their notifications as off. */
export function markPlayerPushOffIfNone(userId: string): void {
  const left = db.prepare("SELECT COUNT(*) as c FROM push_subscriptions WHERE user_id = ? AND audience = 'player'").get(userId) as { c: number };
  if (left.c === 0) db.prepare("UPDATE users SET push_status = 'off' WHERE id = ? AND COALESCE(push_status, '') != 'blocked'").run(userId);
}

export function getSubscriptionOwner(endpoint: string): { user_id: string; audience: PushAudience } | undefined {
  return db.prepare('SELECT user_id, audience FROM push_subscriptions WHERE endpoint = ?').get(endpoint) as
    | { user_id: string; audience: PushAudience }
    | undefined;
}
