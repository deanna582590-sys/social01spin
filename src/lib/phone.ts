/** Shared by the website and the server, so both accept exactly the same phone numbers. */
export const PHONE_HELP = 'Please enter a valid phone number: 7–15 digits, for example +1 555 000 0000.';

/** Removes spaces, dashes, dots and brackets. Returns the clean number, or null if it isn't a usable phone number. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[\s().\-]/g, '');
  if (!/^\+?\d{7,15}$/.test(cleaned)) return null;
  // 0000000, 1111111… are obviously not real numbers.
  if (/^\+?(\d)\1+$/.test(cleaned)) return null;
  return cleaned;
}
