import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'socialspin.db');

// One-time rename of the pre-rebrand database so existing accounts and balances are kept.
const LEGACY_DB_PATH = path.join(DATA_DIR, 'vanguard.db');
if (!fs.existsSync(DB_PATH) && fs.existsSync(LEGACY_DB_PATH)) {
  for (const suffix of ['-wal', '-shm', '']) {
    if (fs.existsSync(LEGACY_DB_PATH + suffix)) fs.renameSync(LEGACY_DB_PATH + suffix, DB_PATH + suffix);
  }
}
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      username TEXT,
      name TEXT NOT NULL,
      password_hash TEXT,
      oauth_provider TEXT,
      role TEXT NOT NULL DEFAULT 'customer',
      tier TEXT NOT NULL DEFAULT 'Bronze',
      points INTEGER NOT NULL DEFAULT 250,
      referral_code TEXT NOT NULL UNIQUE,
      referred_by TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      phone TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      status_tag TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      play_url TEXT NOT NULL,
      download_url TEXT NOT NULL,
      image_path TEXT NOT NULL,
      active_players INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS service_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      sla_minutes INTEGER NOT NULL DEFAULT 15,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      bonus_label TEXT NOT NULL,
      code TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leaderboard_entries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      game_id TEXT,
      subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      assigned_staff_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      body TEXT NOT NULL,
      game_link_payload TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'system',
      is_read INTEGER NOT NULL DEFAULT 0,
      link_tab TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      method_type TEXT NOT NULL,
      label TEXT NOT NULL,
      instructions TEXT NOT NULL,
      account_or_address TEXT NOT NULL,
      network_or_routing TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      staff_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS compliance_settings (
      id TEXT PRIMARY KEY,
      legal_authorized INTEGER NOT NULL DEFAULT 0,
      jurisdiction_notice TEXT NOT NULL,
      compliance_banner TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS point_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_before INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      actor_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Backward-compatible migrations for databases created by older versions.
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((c) => c.name === 'username')) {
    db.exec('ALTER TABLE users ADD COLUMN username TEXT');
  }
  // Part D: optional phone column (safe – existing rows get NULL)
  if (!userColumns.some((c) => c.name === 'phone')) {
    db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
  }
  // Custom chat labels set by admin/staff (safe: existing rows get NULL)
  const conversationColumns = db.prepare('PRAGMA table_info(conversations)').all() as Array<{ name: string }>;
  if (!conversationColumns.some((c) => c.name === 'label')) {
    db.exec('ALTER TABLE conversations ADD COLUMN label TEXT');
  }
  const messageColumns = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
  if (!messageColumns.some((c) => c.name === 'attachment')) {
    db.exec('ALTER TABLE messages ADD COLUMN attachment TEXT');
  }
  // Security columns (sessions + login lockout). Safe to run on every start; existing rows get the defaults.
  const hasCol = (name: string) => (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).some((c) => c.name === name);
  if (!hasCol('session_version')) db.exec('ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0');
  if (!hasCol('failed_logins')) db.exec('ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0');
  if (!hasCol('locked_until')) db.exec('ALTER TABLE users ADD COLUMN locked_until TEXT');
  // Read receipts: when each side last had the chat open. Safe: existing rows get NULL.
  const convCols2 = db.prepare('PRAGMA table_info(conversations)').all() as Array<{ name: string }>;
  if (!convCols2.some((c) => c.name === 'customer_seen_at')) db.exec('ALTER TABLE conversations ADD COLUMN customer_seen_at TEXT');
  if (!convCols2.some((c) => c.name === 'staff_seen_at')) db.exec('ALTER TABLE conversations ADD COLUMN staff_seen_at TEXT');
  // Pinned messages (shared by player and staff). Safe: existing rows get NULL.
  const msgCols = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
  if (!msgCols.some((c) => c.name === 'pinned_at')) db.exec('ALTER TABLE messages ADD COLUMN pinned_at TEXT');
  if (!msgCols.some((c) => c.name === 'pinned_by_name')) db.exec('ALTER TABLE messages ADD COLUMN pinned_by_name TEXT');
  // Google sign-ups are asked once for a referral code. Existing accounts are marked as already asked.
  if (!hasCol('referral_prompted')) {
    db.exec('ALTER TABLE users ADD COLUMN referral_prompted INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE users SET referral_prompted = 1');
  }
  // The referral code a player typed at sign-up (or in the Google popup), exactly as entered, even if it
  // did not match anyone. Shown to admins in the chat header. Older accounts are filled in from their referrer.
  // One-time email codes for admin/staff sign-in (stored hashed, short-lived, limited attempts).
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_otps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      sends INTEGER NOT NULL DEFAULT 1,
      last_sent_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  // Player's website-notification state as last reported by their browser: 'on' | 'off' | 'blocked' (NULL = unknown).
  if (!hasCol('push_status')) db.exec('ALTER TABLE users ADD COLUMN push_status TEXT');
  // Spam box: chats the admin moved out of the main inbox.
  if (!(db.prepare('PRAGMA table_info(conversations)').all() as Array<{ name: string }>).some((c) => c.name === 'is_spam')) {
    db.exec('ALTER TABLE conversations ADD COLUMN is_spam INTEGER NOT NULL DEFAULT 0');
  }
  if (!hasCol('app_installed')) {
    db.exec('ALTER TABLE users ADD COLUMN app_installed INTEGER NOT NULL DEFAULT 0');
  }
  if (!hasCol('referral_entered')) {
    db.exec('ALTER TABLE users ADD COLUMN referral_entered TEXT');
    db.exec(`
      UPDATE users SET referral_entered = (SELECT r.referral_code FROM users r WHERE r.id = users.referred_by)
      WHERE referred_by IS NOT NULL
    `);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires ON revoked_tokens(expires_at);
  `);
  // Players' favourite games ("My Games"). Keyed by the game's slug.
  db.exec(`
    CREATE TABLE IF NOT EXISTS favorite_games (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_slug TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, game_slug)
    );
  `);
  // Admin-editable badge text/colour shown on game cards (HOT / NEW / LIVE or anything custom).
  // Keyed by the game's slug. A row with an empty label hides the badge; no row = built-in default.
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_tags (
      slug TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'red',
      updated_at TEXT NOT NULL
    );
  `);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username) WHERE username IS NOT NULL');

  // Performance indexes. Safe to run on every start; existing data is untouched.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_conv_role_created ON messages(conversation_id, sender_role, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_attachment_id ON messages(json_extract(attachment, '$.id')) WHERE attachment IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_enquiries_user ON enquiries(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_point_tx_user ON point_transactions(user_id);
    CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by);
    CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(lower(username));
  `);

  const existingUsers = db.prepare('SELECT id, name, username FROM users').all() as Array<{ id: string; name: string; username: string | null }>;
  const used = new Set(existingUsers.map((u) => u.username).filter(Boolean) as string[]);
  const updateUsername = db.prepare('UPDATE users SET username = ? WHERE id = ?');
  for (const user of existingUsers) {
    if (user.username) continue;
    const base = (user.name || 'player').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase().slice(0, 18) || 'player';
    let candidate = base;
    let i = 1;
    while (used.has(candidate)) candidate = `${base}_${i++}`;
    used.add(candidate);
    updateUsername.run(candidate, user.id);
  }

  seedInitialData();
}

function seedInitialData(): void {
  const now = new Date().toISOString();

  const gameCount = (db.prepare('SELECT COUNT(*) as count FROM games').get() as { count: number }).count;
  if (gameCount === 0) {
    const games = [
      {
        id: 'game_juwa',
        slug: 'juwa',
        name: 'Juwa',
        category: 'Sweepstakes Slots',
        status_tag: 'Hot',
        description: 'Signature multi-reel sweepstakes lounge featuring deep-sea reels and classic 777 tables.',
        play_url: 'https://dl.juwa777.com/',
        download_url: 'https://dl.juwa777.com/',
        image_path: '/src/assets/images/logo_juwa.webp',
        active_players: 418,
        is_enabled: 1,
        sort_order: 1,
      },
      {
        id: 'game_juwa_2',
        slug: 'juwa-2-0',
        name: 'Juwa 2.0',
        category: 'Sweepstakes Slots',
        status_tag: 'New',
        description: 'Next-generation Juwa engine with upgraded sapphire jackpot lobbies and faster mobile rendering.',
        play_url: 'https://m.juwa777.com/',
        download_url: 'https://m.juwa777.com/',
        image_path: '/src/assets/images/logo_juwa_2_slots.webp',
        active_players: 362,
        is_enabled: 1,
        sort_order: 2,
      },
      {
        id: 'game_fire_kirin',
        slug: 'fire-kirin',
        name: 'Fire Kirin',
        category: 'Fish Arcade',
        status_tag: 'Hot',
        description: 'High-tempo multiplayer fish arcade arena with gilded dragon boss encounters and precision turrets.',
        play_url: 'https://firekirin.xyz:8580/',
        download_url: 'https://firekirin.xyz:8580/',
        image_path: '/src/assets/images/logo_fire_kirin.webp',
        active_players: 529,
        is_enabled: 1,
        sort_order: 3,
      },
      {
        id: 'game_orion_stars',
        slug: 'orion-stars',
        name: 'Orion Stars',
        category: 'Cosmic Jackpot',
        status_tag: 'Live',
        description: 'Celestial sweepstakes suite combining astral reel chambers with progressive starlight multipliers.',
        play_url: 'https://start.orionstars.vip:8580/',
        download_url: 'https://start.orionstars.vip:8580/',
        image_path: '/src/assets/images/logo_orion_stars.webp',
        active_players: 484,
        is_enabled: 1,
        sort_order: 4,
      },
      {
        id: 'game_milky_way',
        slug: 'milky-way',
        name: 'Milky Way',
        category: 'Cosmic Jackpot',
        status_tag: 'Hot',
        description: 'Deep-space arcade floor hosting classic planetary reels, nebulae bonus rounds, and swift lobbies.',
        play_url: 'https://milkywayapp.xyz:8580/',
        download_url: 'https://milkywayapp.xyz:8580/',
        image_path: '/src/assets/images/logo_milky_way.webp',
        active_players: 391,
        is_enabled: 1,
        sort_order: 5,
      },
      {
        id: 'game_panda_master',
        slug: 'panda-master',
        name: 'Panda Master',
        category: 'Sweepstakes Slots',
        status_tag: 'Live',
        description: 'Martial-arts themed sweepstakes catalog with high-contrast cabinet reels and dual-screen play.',
        play_url: 'https://pandamaster.vip:8888/',
        download_url: 'https://pandamaster.vip:8888/',
        image_path: '/src/assets/images/logo_panda_master.webp',
        active_players: 295,
        is_enabled: 1,
        sort_order: 6,
      },
      {
        id: 'game_dragon_fury',
        slug: 'dragon-fury',
        name: 'Dragon Fury',
        category: 'Fish Arcade',
        status_tag: 'New',
        description: 'Imperial dragon fish-table and reel hybrid engineered for low-latency touch and desktop play.',
        play_url: 'https://dragonfury.club/',
        download_url: 'https://dragonfury.club/',
        image_path: '/src/assets/images/logo_dragon_fury.jpg',
        active_players: 214,
        is_enabled: 1,
        sort_order: 7,
      },
      {
        id: 'game_ding_ding',
        slug: 'ding-ding',
        name: 'Ding Ding',
        category: 'Table & Vault',
        status_tag: 'Live',
        description: 'Classic brass bell sweepstakes wheel and rapid-spin arcade lounge with curated daily rooms.',
        play_url: 'https://dingdingding.com/',
        download_url: 'https://dingdingding.com/',
        image_path: '/src/assets/images/logo_ding_ding.jpg',
        active_players: 187,
        is_enabled: 1,
        sort_order: 8,
      },
      {
        id: 'game_vault',
        slug: 'game-vault',
        name: 'Game Vault',
        category: 'Table & Vault',
        status_tag: 'Hot',
        description: 'Vault-grade multi-platform gaming suite featuring keno, reels, and armored VIP rooms.',
        play_url: 'https://download.gamevault999.com/',
        download_url: 'https://download.gamevault999.com/',
        image_path: '/src/assets/images/logo_game_vault.webp',
        active_players: 446,
        is_enabled: 1,
        sort_order: 9,
      },
      {
        id: 'game_gameroom',
        slug: 'gameroom',
        name: 'Gameroom',
        category: 'Table & Vault',
        status_tag: 'Live',
        description: 'Private parlor table games, gilded card rooms, and precision arcade cabinets under one client.',
        play_url: 'https://www.gameroom777.com/',
        download_url: 'https://www.gameroom777.com/',
        image_path: '/src/assets/images/logo_gameroom_online.webp',
        active_players: 263,
        is_enabled: 1,
        sort_order: 10,
      },
      {
        id: 'game_ultra_panda',
        slug: 'ultra-panda',
        name: 'Ultra Panda',
        category: 'Sweepstakes Slots',
        status_tag: 'New',
        description: 'Crown-edition sweepstakes lounge offering smooth cross-device cabinet sync and exclusive rooms.',
        play_url: 'https://www.ultrapanda.mobi/',
        download_url: 'https://www.ultrapanda.mobi/',
        image_path: '/src/assets/images/logo_ultrathunder.jpg',
        active_players: 338,
        is_enabled: 1,
        sort_order: 11,
      },
    ];

    const insertGame = db.prepare(`
      INSERT INTO games (id, slug, name, category, status_tag, description, play_url, download_url, image_path, active_players, is_enabled, sort_order)
      VALUES (@id, @slug, @name, @category, @status_tag, @description, @play_url, @download_url, @image_path, @active_players, @is_enabled, @sort_order)
    `);
    const insertMany = db.transaction((items: typeof games) => {
      for (const item of items) insertGame.run(item);
    });
    insertMany(games);
  }

  const catCount = (db.prepare('SELECT COUNT(*) as count FROM service_categories').get() as { count: number }).count;
  if (catCount === 0) {
    const insertCat = db.prepare(`
      INSERT INTO service_categories (id, name, description, sla_minutes, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertCat.run('cat_onboarding', 'Game Access & Client Links', 'Request external platform credentials, iOS/Android/Web download links, and setup guidance.', 5, 1, 1);
    insertCat.run('cat_technical', 'Client & Connectivity Support', 'Troubleshoot game client installation, browser compatibility, or session disconnects.', 15, 1, 2);
    insertCat.run('cat_tiers', 'Player Tiers & Loyalty Points', 'Questions regarding Bronze through Diamond progression, referral tracking, and VIP cashout perks.', 30, 1, 3);
    insertCat.run('cat_compliance', 'Compliance & Legal Verification', 'Review jurisdiction eligibility, age verification policy, and external payment compliance status.', 60, 1, 4);
  }

  const promoCount = (db.prepare('SELECT COUNT(*) as count FROM promotions').get() as { count: number }).count;
  if (promoCount === 0) {
    const insertPromo = db.prepare(`
      INSERT INTO promotions (id, title, summary, bonus_label, code, is_active, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertPromo.run('promo_welcome', 'VIP Concierge Onboarding', 'Receive priority game-client setup and 500 Loyalty Tier Points upon completing profile onboarding.', '+500 Tier Pts', 'LUCKY500', 1, '2026-12-31');
    insertPromo.run('promo_juwa2', 'Juwa 2.0 Launch Spotlight', 'Explore the refreshed Juwa 2.0 client via Support Chat for instant link delivery and lobby walkthrough.', 'Featured Client', 'JUWA2VIP', 1, '2026-12-15');
    insertPromo.run('promo_referral', 'Ambassador Referral Milestone', 'Earn 200 Loyalty Points for every verified player who joins with your personal referral code.', '+200 Pts / Invite', 'INVITEVIP', 1, '2026-12-31');
  }

  const payCount = (db.prepare('SELECT COUNT(*) as count FROM payment_methods').get() as { count: number }).count;
  if (payCount === 0) {
    const insertPay = db.prepare(`
      INSERT INTO payment_methods (id, method_type, label, instructions, account_or_address, network_or_routing, is_active, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPay.run(
      'pm_bank_template',
      'bank_transfer',
      'External ACH / Wire Reference (Staff Only)',
      'Share verified settlement details only after legal compliance authorization is active. Never collect card numbers in chat.',
      'Configure via Admin Console -> Payment Info',
      'Routing / SWIFT (Pending Legal Authorization)',
      1,
      'system',
      now
    );
    insertPay.run(
      'pm_crypto_template',
      'cryptocurrency',
      'USDC / BTC Treasury Settlement (Staff Only)',
      'Provide treasury wallet address strictly to compliance-cleared enquiries via verified staff response.',
      'Configure via Admin Console -> Payment Info',
      'USDC (ERC-20 / Base) — Pending Authorization',
      1,
      'system',
      now
    );
  }

  const complianceCount = (db.prepare('SELECT COUNT(*) as count FROM compliance_settings').get() as { count: number }).count;
  if (complianceCount === 0) {
    db.prepare(`
      INSERT INTO compliance_settings (id, legal_authorized, jurisdiction_notice, compliance_banner, updated_at)
      VALUES ('singleton', 0, ?, ?, ?)
    `).run(
      'Financial deposits, cashouts, and wallet funding remain disabled until business legal authorization and regional sweepstakes compliance requirements are verified.',
      'Compliance Gate Active: Financial & account funding actions are currently disabled. Browse games, request external client links via Support Chat, and track loyalty tiers.',
      now
    );
  }
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function generateReferralCode(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'VIP';
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${clean}-${suffix}`;
}
