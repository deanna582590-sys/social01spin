import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { apiFetch, setAuthToken } from './api';
import type { UserProfile } from '../types/portal';
import { clearStoredReferral, getStoredReferral } from './referral';

/**
 * Supabase Auth is used for verified-email sign-up and Google sign-in. The app keeps its own session:
 * after Supabase confirms who the person is, the server swaps the Supabase token for a normal Social Spin session.
 *
 * The Supabase URL + publishable key come from the server at runtime (/api/auth/config), so they only
 * need to be set as server environment variables — no rebuild required.
 */

let clientPromise: Promise<SupabaseClient | null> | null = null;

export function getSupabaseAuth(): Promise<SupabaseClient | null> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const cfg = await apiFetch<{ supabase: { url: string; key: string } | null }>('/api/auth/config');
      if (!cfg.supabase) return null;
      return createClient(cfg.supabase.url, cfg.supabase.key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // Reads the tokens Supabase puts in the URL when someone returns from Google or an email link.
          detectSessionInUrl: true,
          flowType: 'implicit', // email links keep working when opened on a different device/browser
        },
      });
    })().catch(() => null);
  }
  return clientPromise;
}

export function redirectUrl(): string {
  return `${window.location.origin}/`;
}

type Session = { user: UserProfile; token: string };

async function exchangeSupabaseSession(accessToken: string): Promise<Session> {
  const res = await apiFetch<Session>('/api/auth/supabase-session', {
    method: 'POST',
    body: JSON.stringify({ accessToken, referralCode: getStoredReferral() || undefined }),
  });
  if (res.token) setAuthToken(res.token);
  clearStoredReferral();
  return res;
}

function cleanUrl(): void {
  try {
    window.history.replaceState({}, '', window.location.pathname);
  } catch {
    /* ignore */
  }
}

/** Drops the Supabase browser session; the app uses its own session from here on. */
async function dropSupabaseSession(sb: SupabaseClient): Promise<void> {
  try {
    await sb.auth.signOut({ scope: 'local' });
  } catch {
    /* ignore */
  }
}

/**
 * Called on page load when nobody is signed in. Handles coming back from Google or from the
 * email-confirmation link. Returns the signed-in session, null if there is nothing to complete,
 * or throws with a readable message (e.g. an expired confirmation link).
 */
export async function completeSupabaseSignIn(): Promise<Session | null> {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const urlError = hash.get('error_description') || query.get('error_description');

  const sb = await getSupabaseAuth();
  if (!sb) return null;

  if (urlError) {
    cleanUrl();
    throw new Error(
      hash.get('error_code') === 'otp_expired'
        ? 'That confirmation link has expired or was already used. Log in, or sign up again to get a new one.'
        : urlError
    );
  }

  const { data } = await sb.auth.getSession();
  if (!data.session) return null;
  try {
    return await exchangeSupabaseSession(data.session.access_token);
  } finally {
    await dropSupabaseSession(sb);
    cleanUrl();
  }
}

export async function signInWithGoogle(): Promise<void> {
  const sb = await getSupabaseAuth();
  if (!sb) throw new Error('Google sign-in is not available right now.');
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectUrl(), queryParams: { prompt: 'select_account' } },
  });
  if (error) throw new Error(error.message);
}

export type SignUpResult = { status: 'verify'; email: string } | { status: 'signed-in'; session: Session };

export async function signUpWithEmail(input: { email: string; password: string; fullName: string; phone?: string; referralCode?: string }): Promise<SignUpResult> {
  const sb = await getSupabaseAuth();
  if (!sb) throw new Error('Sign-up is not available right now.');
  const { data, error } = await sb.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: redirectUrl(),
      // The referral code travels with the signup, so it still counts when the confirmation link is opened
      // in a different browser or app (where the saved copy would be missing).
      data: {
        full_name: input.fullName,
        ...(input.phone ? { phone: input.phone } : {}),
        ...(input.referralCode ? { referral_code: input.referralCode.slice(0, 24) } : {}),
      },
    },
  });
  if (error) throw new Error(friendlySupabaseError(error));
  // Supabase hides "already registered" by returning a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Please log in instead.');
  }
  if (data.session) {
    // Only happens if "Confirm email" is off in Supabase; the server will refuse it.
    try {
      return { status: 'signed-in', session: await exchangeSupabaseSession(data.session.access_token) };
    } finally {
      await dropSupabaseSession(sb);
    }
  }
  return { status: 'verify', email: input.email };
}

export async function resendVerificationEmail(email: string): Promise<void> {
  const sb = await getSupabaseAuth();
  if (!sb) throw new Error('Not available right now.');
  const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw new Error(friendlySupabaseError(error));
}

export class EmailNotVerifiedError extends Error {}

/** Email + password sign-in against Supabase (for accounts created through the verified sign-up). */
export async function signInWithEmail(email: string, password: string): Promise<Session> {
  const sb = await getSupabaseAuth();
  if (!sb) throw new Error('Invalid email or password.');
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) {
      throw new EmailNotVerifiedError('Please verify your email first. We sent you a confirmation link.');
    }
    throw new Error(friendlySupabaseError(error));
  }
  try {
    return await exchangeSupabaseSession(data.session.access_token);
  } finally {
    await dropSupabaseSession(sb);
  }
}

function friendlySupabaseError(error: { message: string; code?: string; status?: number }): string {
  if (error.code === 'over_email_send_rate_limit' || error.status === 429 || /rate limit/i.test(error.message)) {
    return 'Too many emails requested. Please wait a few minutes and try again.';
  }
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message)) {
    return 'Invalid email or password.';
  }
  if (error.code === 'weak_password') return 'That password is too weak. Please choose a stronger one.';
  if (error.code === 'user_already_exists') return 'An account with this email already exists. Please log in instead.';
  return error.message;
}
