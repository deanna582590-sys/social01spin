const KEY = 'lv_referral_code';

/**
 * Reads a referral code from the URL (/r/CODE or ?ref=CODE), remembers it in
 * localStorage so it survives navigation, and returns it (or null).
 */
export function captureReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  let code: string | null = null;
  try {
    const m = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]{3,24})\/?$/);
    if (m) code = m[1];
    if (!code) code = new URLSearchParams(window.location.search).get('ref');
    if (code) {
      code = code.trim().toUpperCase().slice(0, 24);
      localStorage.setItem(KEY, code);
    }
  } catch {
    /* storage unavailable */
  }
  return code || null;
}

export function getStoredReferral(): string {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function clearStoredReferral(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
