// "Install app" support. Chrome/Edge fire `beforeinstallprompt` once, early, so main.tsx calls
// captureInstallPrompt() before React starts and the banner component picks the event up later.

import { apiFetch, currentPortal, getActiveToken } from './api';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const EVENT_NAME = 'lv-install-available';
let deferred: BeforeInstallPromptEvent | null = null;

/** Tells the server this player has the app installed (only ever reports "yes"; sticky on the server). */
export async function reportAppInstalled(): Promise<void> {
  try {
    if (currentPortal() !== 'player' || !getActiveToken()) return;
    await apiFetch('/api/app/installed', { method: 'POST' });
  } catch {
    /* try again next time */
  }
}

/** Call when signed in: reports installs seen as "running as the installed app". */
export function reportInstallIfStandalone(): void {
  if (isStandalone()) void reportAppInstalled();
}

export function captureInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // stop Chrome's own mini-bar; we show our own banner instead
    deferred = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event(EVENT_NAME));
  });
  window.addEventListener('appinstalled', () => {
    void reportAppInstalled();
    deferred = null;
    window.dispatchEvent(new Event(EVENT_NAME));
  });
}

export const INSTALL_EVENT = EVENT_NAME;
export const getInstallPrompt = (): BeforeInstallPromptEvent | null => deferred;
export const clearInstallPrompt = (): void => {
  deferred = null;
};

/** True when the site is already running as an installed app. */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone/iPad Safari has no install event; people must use Share -> Add to Home Screen. */
export function isIosSafari(): boolean {
  const ua = window.navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return iOS && !otherBrowser;
}
