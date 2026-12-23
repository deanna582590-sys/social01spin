import { apiFetch } from './api';
import { reportInstallIfStandalone } from './install';

export type PushStatus =
  | 'unsupported' // browser can't do push at all
  | 'needs-install' // iPhone/iPad: must "Add to Home Screen" first
  | 'blocked' // user denied permission in browser settings
  | 'off' // supported, not subscribed
  | 'on'; // subscribed on this device

// One browser has a single push subscription, shared by the player site and /admin.
// We remember which of the two it is currently attached to so they never steal it from each other.
const AUDIENCE_KEY = 'lv_push_audience';

function currentAudience(): 'admin' | 'player' {
  return /^\/(admin|support)/.test(window.location.pathname) ? 'admin' : 'player';
}
function getStoredAudience(): string | null {
  try { return localStorage.getItem(AUDIENCE_KEY); } catch { return null; }
}
function setStoredAudience(v: 'admin' | 'player' | null): void {
  try { if (v) localStorage.setItem(AUDIENCE_KEY, v); else localStorage.removeItem(AUDIENCE_KEY); } catch { /* ignore */ }
}

function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function hasPushApi(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

export async function getPushStatus(): Promise<PushStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (!hasPushApi()) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' && getStoredAudience() === currentAudience() ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

async function sendSubscriptionToServer(sub: PushSubscription): Promise<void> {
  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
}

/** Asks permission (must be called from a click), subscribes this device and registers it with the server. */
export async function enablePush(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!hasPushApi()) {
    return {
      ok: false,
      error: isIOS()
        ? 'On iPhone: tap Share → "Add to Home Screen", open Social Spin from your home screen, then turn this on.'
        : 'This browser does not support notifications.',
    };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, error: 'Notifications are blocked. Allow them for this site in your browser settings, then try again.' };
    }
    const reg = await getRegistration();
    const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/public-key');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await sendSubscriptionToServer(sub);
    setStoredAudience(currentAudience());
    // Instant confirmation so the person knows it works.
    try {
      await reg.showNotification('Notifications are on ✅', {
        body: currentAudience() === 'admin' ? 'You will be alerted when a player sends a message.' : "We'll alert you when support replies.",
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        tag: 'push-enabled',
      });
    } catch {
      /* not critical */
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not turn on notifications.' };
  }
}

/** Turns notifications off for this device. */
export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      try {
        await apiFetch('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, explicit: true }) });
      } catch {
        /* server cleans up dead endpoints on its own */
      }
      await sub.unsubscribe();
    }
    setStoredAudience(null);
  } catch {
    /* ignore */
  }
}

/**
 * Call after sign-in / on app start: if this device already allowed notifications, make sure the
 * server links the subscription to the account that is signed in right now.
 */
export async function resyncPush(): Promise<void> {
  reportInstallIfStandalone();
  try {
    if (!hasPushApi()) return;
    if (Notification.permission === 'granted' && getStoredAudience() === currentAudience()) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) await sendSubscriptionToServer(sub);
    }
    // Tell the server whether this player has website notifications on, so the admin sees it (and sees when they turn it off).
    if (currentAudience() === 'player') {
      const s = await getPushStatus();
      await apiFetch('/api/push/report', { method: 'POST', body: JSON.stringify({ status: s === 'on' ? 'on' : s === 'blocked' ? 'blocked' : 'off' }) });
    }
  } catch {
    /* ignore */
  }
}

/** Call right before signing out so a shared device stops receiving that account's alerts. */
export async function detachPushForLogout(): Promise<void> {
  try {
    if (!hasPushApi() || getStoredAudience() !== currentAudience()) return;
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await apiFetch('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
    }
    // Keep the audience marker: the browser still holds the subscription, and resyncPush()
    // re-attaches it when the next person signs in on this device.
  } catch {
    /* ignore */
  }
}
