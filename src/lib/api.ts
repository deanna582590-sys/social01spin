const PLAYER_TOKEN_KEY = 'socialspin_player_token';
const ADMIN_TOKEN_KEY = 'socialspin_admin_token';
const SUPPORT_TOKEN_KEY = 'socialspin_support_token';

export type Portal = 'admin' | 'support' | 'player';

/** Which site area is open: /admin (admins), /support (chat support agents) or the player site. */
export function currentPortal(): Portal {
  if (typeof window === 'undefined') return 'player';
  const p = window.location.pathname;
  if (p.startsWith('/admin')) return 'admin';
  if (p.startsWith('/support')) return 'support';
  return 'player';
}

/** True on /admin and /support (the staff consoles). */
export const isStaffPath = (): boolean => currentPortal() !== 'player';

function staffKey(portal: Portal): string {
  return portal === 'support' ? SUPPORT_TOKEN_KEY : ADMIN_TOKEN_KEY;
}

export function getActiveToken(): string | null {
  if (typeof window === 'undefined') return null;
  const portal = currentPortal();
  if (portal !== 'player') {
    const key = staffKey(portal);
    return sessionStorage.getItem(key) || localStorage.getItem(key);
  }
  return localStorage.getItem(PLAYER_TOKEN_KEY);
}

export function setPlayerAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    localStorage.setItem(PLAYER_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(PLAYER_TOKEN_KEY);
  }
}

export function setAdminAuthToken(token: string | null, portal: Portal = 'admin'): void {
  if (typeof window === 'undefined') return;
  const key = staffKey(portal);
  if (token) {
    sessionStorage.setItem(key, token);
    localStorage.setItem(key, token);
  } else {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  }
}

export function setAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  const portal = currentPortal();
  if (portal !== 'player') {
    setAdminAuthToken(token, portal);
  } else {
    setPlayerAuthToken(token);
  }
}

export function getAuthToken(): string | null {
  return getActiveToken();
}

export function safeHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');

  // Attach authenticated session token if available
  const token = getActiveToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Set portal context header (admin vs player)
  if (typeof window !== 'undefined' && !headers.has('X-Portal-Context')) {
    if (isStaffPath()) {
      headers.set('X-Portal-Context', 'admin');
    } else {
      headers.set('X-Portal-Context', 'player');
    }
  }

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers, credentials: 'include' });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }
  if (!res.ok) {
    const msg = typeof json.error === 'string' ? json.error : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, json);
  }
  return json as T;
}

// ---------- Chat attachments ----------

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt';
const ALLOWED_ATTACHMENT_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain'];

export interface OutgoingAttachment {
  name: string;
  type: string;
  data: string; // base64 (no data: prefix)
}

function guessMimeFromName(name: string): string {
  const ext = name.toLowerCase().split('.').pop() || '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    pdf: 'application/pdf',
    txt: 'text/plain',
  };
  return map[ext] || '';
}

/** Returns an error message if the file can't be attached, otherwise null. */
export function validateAttachmentFile(file: File): string | null {
  const type = file.type || guessMimeFromName(file.name);
  if (!ALLOWED_ATTACHMENT_MIME.includes(type)) {
    return 'Unsupported file type. Attach an image (PNG, JPG, GIF, WEBP), a PDF, or a text file.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_ATTACHMENT_BYTES) return 'File is too large. Maximum size is 5 MB.';
  return null;
}

export function fileToOutgoingAttachment(file: File): Promise<OutgoingAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve({
        name: file.name,
        type: file.type || guessMimeFromName(file.name),
        data: result.includes(',') ? result.slice(result.indexOf(',') + 1) : result,
      });
    };
    reader.readAsDataURL(file);
  });
}

export async function fetchAttachmentBlob(attachmentId: string): Promise<Blob> {
  const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
  const token = getActiveToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  headers.set('X-Portal-Context', isStaffPath() ? 'admin' : 'player');
  const res = await fetch(`/api/attachments/${encodeURIComponent(attachmentId)}`, { headers, credentials: 'include' });
  if (!res.ok) throw new ApiError(`Could not load attachment (${res.status})`, res.status);
  return res.blob();
}

export async function fetchAdminBackup(): Promise<Blob> {
  const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest', 'X-Portal-Context': 'admin' });
  const token = getActiveToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch('/api/admin/backup', { headers, credentials: 'include' });
  if (!res.ok) throw new ApiError(res.status === 429 ? 'Too many backups, try again in a few minutes.' : `Backup failed (${res.status})`, res.status);
  return res.blob();
}

export async function fetchPlayersExport(): Promise<Blob> {
  const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest', 'X-Portal-Context': 'admin' });
  const token = getActiveToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch('/api/admin/export/players', { headers, credentials: 'include' });
  if (!res.ok) throw new ApiError(res.status === 429 ? 'Too many exports, try again in a few minutes.' : `Export failed (${res.status})`, res.status);
  return res.blob();
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
