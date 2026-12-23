import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Environment variables for Supabase
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl !== 'https://your-project.supabase.co' &&
  !supabaseUrl.includes('placeholder')
);

// Real client or mock client export
export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : (createMockSupabaseClient() as unknown as SupabaseClient);

// ============================================================================
// High-Fidelity Local/Mock Fallback Engine for Out-of-the-Box Functionality
// ============================================================================

export interface MockUser {
  id: string;
  email: string;
  user_metadata: {
    full_name: string;
    username: string;
    avatar_url: string;
  };
}

export interface MockProfile {
  id: string;
  username: string;
  full_name: string;
  email: string;
  avatar_url: string;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
  points: number;
  referral_code: string;
  role: 'member' | 'moderator' | 'admin';
  sound_enabled: boolean;
  music_enabled: boolean;
  notifications_enabled: boolean;
  created_at: string;
}

const STORAGE_KEYS = {
  SESSION: 'ss_session_user',
  PROFILES: 'ss_profiles_db',
  CHAT_MESSAGES: 'ss_chat_messages',
  NOTIFICATIONS: 'ss_notifications',
  LEADERBOARD: 'ss_leaderboard',
};

// Initial default seed profile
const DEFAULT_USER_ID = 'usr_socialspin_vip_001';
const DEFAULT_PROFILE: MockProfile = {
  id: DEFAULT_USER_ID,
  username: 'FB_sandJ',
  full_name: 'Joseph Sander',
  email: 'auto02mobile@gmail.com',
  avatar_url: 'avatar_1',
  tier: 'Silver',
  points: 1850,
  referral_code: 'SS-SANDJ8',
  role: 'member',
  sound_enabled: true,
  music_enabled: false,
  notifications_enabled: true,
  created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
};

function getStoredProfiles(): Record<string, MockProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROFILES);
    if (!raw) {
      const initial = { [DEFAULT_PROFILE.id]: DEFAULT_PROFILE };
      localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch {
    return { [DEFAULT_PROFILE.id]: DEFAULT_PROFILE };
  }
}

function saveStoredProfiles(profiles: Record<string, MockProfile>) {
  try {
    localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(profiles));
  } catch (e) {
    console.error('Failed to save profiles to localStorage', e);
  }
}

function getStoredSession(): MockUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SESSION);
    if (raw) return JSON.parse(raw);
    // If not set yet, set the default session so the app immediately renders the logged-in experience like in the reference screenshots
    const defaultUser: MockUser = {
      id: DEFAULT_PROFILE.id,
      email: DEFAULT_PROFILE.email,
      user_metadata: {
        full_name: DEFAULT_PROFILE.full_name,
        username: DEFAULT_PROFILE.username,
        avatar_url: DEFAULT_PROFILE.avatar_url,
      },
    };
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(defaultUser));
    return defaultUser;
  } catch {
    return null;
  }
}

// Simple event listeners for realtime mock subscriptions
type Listener = (payload: any) => void;
const eventListeners: Record<string, Listener[]> = {};

export function emitMockRealtimeEvent(channel: string, payload: any) {
  if (eventListeners[channel]) {
    eventListeners[channel].forEach((cb) => cb(payload));
  }
}

function createMockSupabaseClient() {
  return {
    auth: {
      getSession: async () => {
        const user = getStoredSession();
        return {
          data: {
            session: user ? { user, access_token: 'mock_token_' + user.id } : null,
          },
          error: null,
        };
      },
      getUser: async () => {
        const user = getStoredSession();
        return { data: { user }, error: null };
      },
      signUp: async ({ email, password, options }: any) => {
        const profiles = getStoredProfiles();
        const existingEmail = Object.values(profiles).find((p) => p.email.toLowerCase() === email.toLowerCase());
        if (existingEmail) {
          return { data: null, error: { message: 'An account with this email already exists.' } };
        }

        const username = options?.data?.username || 'player_' + Math.random().toString(36).substring(2, 7);
        const existingUsername = Object.values(profiles).find(
          (p) => p.username.toLowerCase() === username.toLowerCase()
        );
        if (existingUsername) {
          return { data: null, error: { message: 'This username is already taken. Please choose another.' } };
        }

        const newId = 'usr_' + Math.random().toString(36).substring(2, 9);
        const newProfile: MockProfile = {
          id: newId,
          email,
          username,
          full_name: options?.data?.full_name || username,
          avatar_url: options?.data?.avatar_url || 'avatar_1',
          tier: 'Bronze',
          points: 1000, // 1,000 Free signup achievement points
          referral_code: 'SS-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
          role: 'member',
          sound_enabled: true,
          music_enabled: false,
          notifications_enabled: true,
          created_at: new Date().toISOString(),
        };

        profiles[newId] = newProfile;
        saveStoredProfiles(profiles);

        const newUser: MockUser = {
          id: newId,
          email,
          user_metadata: {
            full_name: newProfile.full_name,
            username: newProfile.username,
            avatar_url: newProfile.avatar_url,
          },
        };

        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(newUser));
        emitMockRealtimeEvent('auth_state_change', { event: 'SIGNED_IN', user: newUser });

        return {
          data: {
            user: newUser,
            session: { user: newUser, access_token: 'mock_token_' + newId },
          },
          error: null,
        };
      },
      signInWithPassword: async ({ email, password }: any) => {
        const profiles = getStoredProfiles();
        const found = Object.values(profiles).find(
          (p) => p.email.toLowerCase() === email.toLowerCase() || p.username.toLowerCase() === email.toLowerCase()
        );

        if (!found) {
          return { data: null, error: { message: 'Invalid login credentials. Please check your email and password.' } };
        }

        const user: MockUser = {
          id: found.id,
          email: found.email,
          user_metadata: {
            full_name: found.full_name,
            username: found.username,
            avatar_url: found.avatar_url,
          },
        };

        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(user));
        emitMockRealtimeEvent('auth_state_change', { event: 'SIGNED_IN', user });

        return {
          data: {
            user,
            session: { user, access_token: 'mock_token_' + user.id },
          },
          error: null,
        };
      },
      signOut: async () => {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        emitMockRealtimeEvent('auth_state_change', { event: 'SIGNED_OUT', user: null });
        return { error: null };
      },
      resetPasswordForEmail: async (_email: string) => {
        return { data: {}, error: null };
      },
      updateUser: async (attributes: any) => {
        const current = getStoredSession();
        if (!current) return { data: null, error: { message: 'No active session.' } };
        const profiles = getStoredProfiles();
        const p = profiles[current.id];
        if (p) {
          if (attributes?.data?.full_name) p.full_name = attributes.data.full_name;
          if (attributes?.data?.avatar_url) p.avatar_url = attributes.data.avatar_url;
          profiles[current.id] = p;
          saveStoredProfiles(profiles);
        }
        current.user_metadata = { ...current.user_metadata, ...attributes?.data };
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(current));
        return { data: { user: current }, error: null };
      },
      onAuthStateChange: (callback: (event: string, session: any) => void) => {
        const handler = ({ event, user }: any) => {
          callback(event, user ? { user, access_token: 'mock_token_' + user.id } : null);
        };
        if (!eventListeners['auth_state_change']) eventListeners['auth_state_change'] = [];
        eventListeners['auth_state_change'].push(handler);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                eventListeners['auth_state_change'] = (eventListeners['auth_state_change'] || []).filter(
                  (h) => h !== handler
                );
              },
            },
          },
        };
      },
    },
    from: (table: string) => {
      return {
        select: (cols: string = '*') => ({
          eq: (col: string, val: any) => ({
            single: async () => {
              if (table === 'profiles') {
                const profiles = getStoredProfiles();
                const profile = profiles[val] || Object.values(profiles).find((p) => (p as any)[col] === val);
                return { data: profile || null, error: profile ? null : { message: 'Profile not found' } };
              }
              return { data: null, error: null };
            },
            then: (resolve: any) => {
              if (table === 'profiles') {
                const profiles = getStoredProfiles();
                const match = Object.values(profiles).filter((p) => (p as any)[col] === val);
                resolve({ data: match, error: null });
              } else {
                resolve({ data: [], error: null });
              }
            },
          }),
          order: (_col: string, _opts: any) => ({
            then: (resolve: any) => resolve({ data: [], error: null }),
          }),
          then: (resolve: any) => resolve({ data: [], error: null }),
        }),
        update: (values: any) => ({
          eq: (col: string, val: any) => ({
            then: (resolve: any) => {
              if (table === 'profiles') {
                const profiles = getStoredProfiles();
                if (profiles[val]) {
                  profiles[val] = { ...profiles[val], ...values };
                  saveStoredProfiles(profiles);
                }
              }
              resolve({ data: values, error: null });
            },
          }),
        }),
      };
    },
    channel: (name: string) => ({
      on: () => ({
        subscribe: () => ({
          unsubscribe: () => {},
        }),
      }),
    }),
    storage: {
      from: (_bucket: string) => ({
        upload: async (_path: string, _file: any) => ({ data: { path: _path }, error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      }),
    },
  };
}
