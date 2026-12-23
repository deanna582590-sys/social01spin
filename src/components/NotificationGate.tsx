import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2, ShieldAlert } from 'lucide-react';
import { enablePush, getPushStatus, resyncPush, type PushStatus } from '../lib/push';

/**
 * Mandatory notification popup for signed-in players.
 * - No close button, no "later", no backdrop dismiss: the only way through is "Allow notifications".
 * - Disappears on its own as soon as notifications are allowed (and stays gone).
 * - If the browser has them blocked, it explains how to unblock and re-checks automatically.
 * - Unsupported browsers, and iPhone Safari before "Add to Home Screen" (where the browser itself
 *   cannot ask), are never blocked behind it.
 */
export const NotificationGate: React.FC = () => {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const s = await getPushStatus();
    setStatus(s);
    return s;
  }, []);

  useEffect(() => {
    void (async () => {
      const s = await refresh();
      // Permission was already granted earlier (e.g. after a logout wiped our local marker):
      // re-attach silently, no popup and no extra tap needed.
      if (s === 'off' && 'Notification' in window && Notification.permission === 'granted') {
        const res = await enablePush();
        if (res.ok) {
          await refresh();
          void resyncPush();
        }
      }
    })();
    // Re-check when the player comes back from browser settings.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refresh]);

  const allow = async () => {
    setBusy(true);
    setError(null);
    const res = await enablePush();
    if (!res.ok) setError(res.error);
    const s = await refresh();
    if (s === 'on') void resyncPush();
    setBusy(false);
  };

  // Only 'off' (can ask now) and 'blocked' (must unblock) are gated.
  if (status !== 'off' && status !== 'blocked') return null;

  const blocked = status === 'blocked';

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="notif-gate-title"
      aria-describedby="notif-gate-desc"
    >
      <div className="w-full max-w-sm rounded-3xl border border-[#ff5d73]/40 bg-[#08201e] p-6 text-center shadow-2xl shadow-[#ff5d73]/20">
        <div className="mx-auto mb-4 w-16 h-16 rounded-2xl bg-[#ff5d73]/15 text-[#ff5d73] flex items-center justify-center">
          {blocked ? <ShieldAlert className="w-8 h-8" /> : <BellRing className="w-8 h-8" />}
        </div>
        <h2 id="notif-gate-title" className="text-xl font-extrabold text-white">
          {blocked ? 'Notifications are blocked' : 'Enable notifications'}
        </h2>
        <p id="notif-gate-desc" className="mt-2 text-sm text-[#9bbdb6]">
          {blocked
            ? 'To use Social Spin you need to allow notifications. Open your browser’s site settings for this website, set Notifications to “Allow”, then come back here.'
            : 'Notifications are required so you never miss a support reply, bonus or new offer. Tap the button below, then choose “Allow”.'}
        </p>
        {error && !blocked && <p className="mt-3 text-xs text-red-300">{error}</p>}

        {!blocked && (
          <button
            type="button"
            onClick={allow}
            disabled={busy}
            className="mt-5 w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#e11d48] to-[#e8590c] shadow-lg shadow-[#ff5d73]/25 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
            Allow notifications
          </button>
        )}
        {blocked && (
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-5 w-full py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#e11d48] to-[#e8590c] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
          >
            I’ve allowed it — check again
          </button>
        )}
      </div>
    </div>
  );
};
