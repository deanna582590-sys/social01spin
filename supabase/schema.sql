-- ====================================================================
-- SOCIAL SPIN - SUPABASE POSTGRESQL SCHEMA & ROW LEVEL SECURITY (RLS)
-- Free-to-play social gaming community platform
-- ====================================================================

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. User Profiles Table (Linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    avatar_url TEXT DEFAULT 'avatar_1',
    tier TEXT NOT NULL DEFAULT 'Bronze' CHECK (tier IN ('Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond')),
    points BIGINT NOT NULL DEFAULT 1000 CHECK (points >= 0),
    referral_code TEXT UNIQUE NOT NULL,
    referred_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'admin')),
    sound_enabled BOOLEAN NOT NULL DEFAULT true,
    music_enabled BOOLEAN NOT NULL DEFAULT false,
    notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Enable RLS for Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public profiles are viewable by everyone."
    ON public.profiles FOR SELECT
    USING (true);

CREATE POLICY "Users can insert their own profile."
    ON public.profiles FOR INSERT
    WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update their own profile."
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND auth.uid() = OLD.id THEN
        IF NEW.role IS DISTINCT FROM OLD.role
           OR NEW.points IS DISTINCT FROM OLD.points
           OR NEW.tier IS DISTINCT FROM OLD.tier
           OR NEW.referral_code IS DISTINCT FROM OLD.referral_code
           OR NEW.referred_by IS DISTINCT FROM OLD.referred_by THEN
            RAISE EXCEPTION 'Protected profile fields may only be changed by trusted server operations';
        END IF;
    END IF;
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS protect_profile_sensitive_fields ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- Sensitive profile fields are server-controlled; clients may only update presentation/preferences.

-- 3. Game Categories Table
CREATE TABLE IF NOT EXISTS public.game_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.game_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Categories are viewable by everyone."
    ON public.game_categories FOR SELECT
    USING (true);

-- 4. Games Catalog Table
CREATE TABLE IF NOT EXISTS public.games (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    category_slug TEXT NOT NULL REFERENCES public.game_categories(slug) ON DELETE CASCADE,
    status_tag TEXT CHECK (status_tag IN ('NEW', 'HOT', 'LIVE', '')),
    thumbnail TEXT NOT NULL,
    description TEXT NOT NULL,
    active_players INT NOT NULL DEFAULT 120,
    is_featured BOOLEAN NOT NULL DEFAULT false,
    rating NUMERIC(3, 2) NOT NULL DEFAULT 4.90,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Games catalog is viewable by everyone."
    ON public.games FOR SELECT
    USING (true);

-- 5. Leaderboard Entries Table
CREATE TABLE IF NOT EXISTS public.leaderboard (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT 'avatar_1',
    tier TEXT NOT NULL DEFAULT 'Bronze',
    points_won BIGINT NOT NULL DEFAULT 0,
    period TEXT NOT NULL DEFAULT 'daily' CHECK (period IN ('daily', 'weekly', 'all_time')),
    rank INT NOT NULL DEFAULT 999,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.leaderboard ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Leaderboard entries are viewable by everyone."
    ON public.leaderboard FOR SELECT
    USING (true);

-- 6. Player Tiers Master Table
CREATE TABLE IF NOT EXISTS public.player_tiers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    min_points BIGINT NOT NULL,
    multiplier NUMERIC(3, 1) NOT NULL DEFAULT 1.0,
    badge_color TEXT NOT NULL,
    perks JSONB NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE public.player_tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Player tiers are viewable by everyone."
    ON public.player_tiers FOR SELECT
    USING (true);

-- 7. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    link_tab TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own notifications."
    ON public.notifications FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own notifications (mark read)."
    ON public.notifications FOR UPDATE
    USING (auth.uid() = user_id);

-- 8. Support Chat Conversations Table
CREATE TABLE IF NOT EXISTS public.support_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject TEXT NOT NULL DEFAULT 'General Support',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'resolved')),
    agent_name TEXT NOT NULL DEFAULT 'John (Senior Concierge)',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.support_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own support conversations."
    ON public.support_conversations FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own support conversations."
    ON public.support_conversations FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- 9. Support Messages Table
CREATE TABLE IF NOT EXISTS public.support_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
    sender_id UUID,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'agent', 'bot')),
    body TEXT NOT NULL,
    game_link_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view messages from their conversations."
    ON public.support_messages FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.support_conversations
            WHERE id = support_messages.conversation_id AND user_id = auth.uid()
        )
    );

CREATE POLICY "Users can insert messages into their conversations."
    ON public.support_messages FOR INSERT
    WITH CHECK (
        sender_id = auth.uid()
        AND sender_role = 'user'
        AND EXISTS (
            SELECT 1 FROM public.support_conversations
            WHERE id = support_messages.conversation_id AND user_id = auth.uid()
        )
    );

-- 10. Referrals Table
CREATE TABLE IF NOT EXISTS public.referrals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    referee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    referee_username TEXT NOT NULL,
    bonus_points BIGINT NOT NULL DEFAULT 500,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own referral logs."
    ON public.referrals FOR SELECT
    USING (auth.uid() = referrer_id);

-- 11. Profile Auto-Creation Trigger on Supabase Auth SignUp
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        username,
        full_name,
        avatar_url,
        referral_code
    )
    VALUES (
        new.id,
        COALESCE(new.raw_user_meta_data->>'username', 'player_' || SUBSTRING(new.id::text, 1, 8)),
        COALESCE(new.raw_user_meta_data->>'full_name', 'Player'),
        COALESCE(new.raw_user_meta_data->>'avatar_url', 'avatar_1'),
        UPPER('CG' || SUBSTRING(md5(random()::text), 1, 6))
    );

    -- Insert Welcome Notification
    INSERT INTO public.notifications (
        user_id,
        title,
        body,
        link_tab
    )
    VALUES (
        new.id,
        'Welcome to Social Spin! 🎉',
        'Your account was created with 1,000 free bonus achievement points. Explore the games floor and climb the leaderboard!',
        'dashboard'
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 12. Storage Bucket for Avatars & Game Assets
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Avatar images are publicly accessible."
    ON storage.objects FOR SELECT
    USING (bucket_id = 'avatars');

CREATE POLICY "Users can upload their own avatar."
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'avatars' AND auth.uid() = (storage.foldername(name))[1]::uuid);

-- ====================================================================
-- 13. SEED INITIAL DATA (Categories, Player Tiers, Games & Leaderboard)
-- ====================================================================

-- Seed Categories
INSERT INTO public.game_categories (slug, name, icon, description, sort_order)
VALUES
    ('fish', 'Fish Games', '🐟', 'Aim, shoot and team up against underwater boss dragons in fast multi-player rounds.', 1),
    ('slots', 'Cyber Slots', '🎰', 'Futuristic reels, bonus multipliers, wild respins, and jackpot frenzy features.', 2),
    ('table', 'Table Games', '🃏', 'Social card duels, Quantum Blackjack 21, and Cosmic 80 Keno draws.', 3)
ON CONFLICT (slug) DO NOTHING;

-- Seed Player Tiers
INSERT INTO public.player_tiers (id, name, min_points, multiplier, badge_color, perks)
VALUES
    ('tier_bronze', 'Bronze', 0, 1.0, '#CD7F32', '["Access to all 26 free games", "Standard daily 150 points reload", "Community support"]'::jsonb),
    ('tier_silver', 'Silver', 750, 1.25, '#C0C0C0', '["1.25x point multiplier", "Daily 250 points reload", "Silver profile badge"]'::jsonb),
    ('tier_gold', 'Gold', 2000, 1.5, '#FFD700', '["1.5x points multiplier", "Daily 500 bonus points", "Priority support routing", "Gold glow"]'::jsonb),
    ('tier_platinum', 'Platinum', 5000, 2.0, '#00D9FF', '["2.0x points multiplier", "Daily 1,000 points reload", "Exclusive tournaments", "VIP concierge"]'::jsonb),
    ('tier_diamond', 'Diamond', 10000, 3.0, '#8338EC', '["3.0x points multiplier", "Daily 2,500 points reload", "Custom avatar generator unlock", "Hall of Fame"]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Seed Initial Leaderboard
INSERT INTO public.leaderboard (username, avatar_url, tier, points_won, period, rank)
VALUES
    ('Brian Lee Smith', 'avatar_4', 'Diamond', 7500, 'daily', 1),
    ('Milo N Kayla Cortez', 'avatar_2', 'Platinum', 5800, 'daily', 2),
    ('Daniels', 'avatar_3', 'Gold', 3200, 'daily', 3),
    ('Alex_Vortex', 'avatar_5', 'Gold', 2940, 'daily', 4),
    ('CyberQueen_99', 'avatar_6', 'Silver', 2150, 'daily', 5),
    ('NeonHunter', 'avatar_7', 'Silver', 1980, 'daily', 6),
    ('FB_sandJ', 'avatar_1', 'Silver', 1850, 'daily', 7),
    ('GhostRiderX', 'avatar_8', 'Silver', 1420, 'daily', 8),
    ('PixelPilot', 'avatar_9', 'Bronze', 980, 'daily', 9),
    ('RetroStriker', 'avatar_10', 'Bronze', 820, 'daily', 10)
ON CONFLICT DO NOTHING;

-- Seed Games
INSERT INTO public.games (slug, name, category_slug, status_tag, thumbnail, description, active_players, is_featured, rating)
VALUES
    ('dragon-fury', 'Dragon Fury', 'fish', 'NEW', '/src/assets/images/game_dragon_fury_1795217163088.jpg', 'High-octane deep ocean fish shooting arcade with boss dragons and laser cannons.', 482, true, 4.95),
    ('orion-stars', 'Orion Stars', 'fish', 'HOT', '/src/assets/images/game_orion_stars_1795217163552.jpg', 'Stellar space-themed arcade battle with cosmic boss creatures and multiplier orbs.', 615, true, 4.92),
    ('juwa', 'Juwa', 'fish', 'HOT', '/src/assets/images/game_juwa_1795217163023.jpg', 'Legendary multi-player fish hunting lobby with lightning nets and golden treasures.', 934, true, 4.98),
    ('game-vault', 'Game Vault', 'fish', 'HOT', '/src/assets/images/game_game_vault_1795217163192.jpg', 'Premier community arcade suite packed with fast-paced aquatic challenges.', 780, true, 4.89),
    ('milky-way', 'Milky Way', 'fish', 'LIVE', '/src/assets/images/game_milky_way_1795217162898.jpg', 'Intergalactic underwater arcade voyage featuring celestial stingrays and kraken bosses.', 540, true, 4.88),
    ('ultrathunder', 'UltraThunder', 'fish', 'NEW', '/src/assets/images/game_ultra_panda_1795217163433.jpg', 'Thunderous oceanic combat featuring electric sharks and storm multipliers.', 390, false, 4.85),
    ('fire-kirin', 'Fire Kirin', 'fish', 'LIVE', '/src/assets/images/game_fire_kirin_1795217163218.jpg', 'The golden beast awakens. Aim your turrets and team up with community players.', 890, true, 4.96),
    ('mafia-city', 'Mafia City', 'slots', 'HOT', '/src/assets/images/game_gameroom_1795217163697.jpg', 'Neon underworld reels with expanding wild symbols and bonus safe-cracking rounds.', 420, false, 4.84),
    ('vegas-sweeps', 'Vegas Sweeps', 'fish', 'LIVE', '/src/assets/images/portal_hero_banner_1795217163708.jpg', 'Vegas strip neon lights meet fast arcade fish mechanics in a 4-player arena.', 670, true, 4.91),
    ('cash-vault', 'Cash Vault', 'slots', 'NEW', '/src/assets/images/game_game_vault_1795217163192.jpg', 'Triple-seven classic slot reels with vibrant cyber aesthetics and instant respins.', 350, false, 4.82),
    ('vegas-luck', 'Vegas Luck', 'fish', 'HOT', '/src/assets/images/game_dragon_fury_1795217163088.jpg', 'Luck-infused sea hunter with golden horseshoe bonus creatures and pearl multipliers.', 490, false, 4.87),
    ('riversweeps', 'Riversweeps', 'fish', 'NEW', '/src/assets/images/game_milky_way_1795217162898.jpg', 'Scenic river streams with legendary golden carp, vortex traps and free laser bursts.', 530, false, 4.89),
    ('mega-spin', 'Mega Spin', 'slots', 'LIVE', '/src/assets/images/game_juwa_two_1795217163024.jpg', 'High-energy 5-reel slot featuring multiplier wheels, glowing cherries, and mega bars.', 710, true, 4.93),
    ('game-vault-777', 'Game Vault 777', 'fish', 'NEW', '/src/assets/images/game_game_vault_1795217163192.jpg', 'Upgraded edition of Vault with 777 frenzy laser modes and super boss strikes.', 430, false, 4.86),
    ('panda-master', 'Panda Master', 'fish', 'LIVE', '/src/assets/images/game_panda_master_1795217163227.jpg', 'Bamboo forest river arcade with Panda warrior strikes and golden gong multipliers.', 610, true, 4.90),
    ('vblink', 'Vblink', 'fish', 'LIVE', '/src/assets/images/game_juwa_1795217163023.jpg', 'Blink-fast targeting system with neon crosshairs and multi-target electro-nets.', 580, false, 4.88),
    ('mr-all-in-one', 'Mr. All In One', 'fish', 'HOT', '/src/assets/images/game_orion_stars_1795217163552.jpg', 'The ultimate arcade mashup uniting top game modes, bonus mini-games, and combos.', 660, false, 4.92),
    ('juwa-2-slots', 'Juwa 2.0 Slots', 'slots', 'NEW', '/src/assets/images/game_juwa_two_1795217163024.jpg', 'Next-gen slot machine engine with dual reel sets, free spin cascading symbols and neon jackpots.', 820, true, 4.97),
    ('cash-frenzy', 'Cash Frenzy', 'slots', 'HOT', '/src/assets/images/game_gameroom_1795217163697.jpg', 'Frenetic slot celebration loaded with coin rain animations and mega combo streaks.', 490, false, 4.88),
    ('blue-dragon', 'Blue Dragon', 'slots', 'NEW', '/src/assets/images/game_dragon_fury_1795217163088.jpg', 'Mythical blue dragon slot where wild flames burn across reels for bonus multipliers.', 375, false, 4.83),
    ('cash-machine', 'Cash Machine', 'slots', 'HOT', '/src/assets/images/game_fire_kirin_1795217163218.jpg', 'Classic numerical reel action: "Win what you see" style retro slot machine.', 540, false, 4.86),
    ('e-game', 'E Game', 'slots', 'LIVE', '/src/assets/images/game_panda_master_1795217163227.jpg', 'Futuristic electronic slot simulation with cyberpunk sound design and neon visuals.', 320, false, 4.81),
    ('yolo-777', 'Yolo 777', 'slots', 'NEW', '/src/assets/images/game_juwa_two_1795217163024.jpg', 'High volatility thrill ride with triple multipliers and lightning jackpot mini-games.', 460, false, 4.87),
    ('gameroom-online', 'Gameroom Online', 'slots', 'HOT', '/src/assets/images/game_gameroom_1795217163697.jpg', 'Social gaming room packed with high-energy reels, progressive points, and tournaments.', 720, true, 4.94),
    ('cash-master', 'Cash Master', 'fish', 'NEW', '/src/assets/images/game_ultra_panda_1795217163433.jpg', 'Master the aquatic floor with laser lock-on and freeze bomb power-ups.', 510, false, 4.85),
    ('ding-ding', 'Ding Ding', 'table', 'LIVE', '/src/assets/images/game_ding_ding_1795217163445.jpg', 'Classic electronic card and table dice arcade with instant community rounds.', 380, false, 4.89)
ON CONFLICT (slug) DO NOTHING;

-- 5. Admin-editable game card badges (HOT / NEW / LIVE or any custom text)
CREATE TABLE IF NOT EXISTS public.game_tags (
    slug TEXT PRIMARY KEY,
    label TEXT NOT NULL DEFAULT '' CHECK (char_length(label) <= 14),
    color TEXT NOT NULL DEFAULT 'red' CHECK (color IN ('red','yellow','green','blue','purple','pink','orange','teal')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.game_tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Game tags are viewable by everyone."
    ON public.game_tags FOR SELECT
    USING (true);

CREATE POLICY "Only admins can change game tags."
    ON public.game_tags FOR ALL
    USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'));
