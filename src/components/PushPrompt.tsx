import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Loader2, Share, X } from 'lucide-react';
import { disablePush, enablePush, getPushStatus, type PushStatus } from '../lib/push';

interface PushPromptProps {
  /**
   * banner  - dismissible card inviting players to turn on phone alerts
   * toggle  - on/off row for settings-style pages
   * admin   - compact header button for the admin console
   * chat    - slim "turn on notifications" strip inside the player's chat (hidden once on / blocked / unsupported)
   */
  variant: 'banner' | 'toggle' | 'admin' | 'chat';
}

const DISMISS_KEY = 'lv_push_banner_dismissed';

export const PushPrompt: React.FC<PushPromptProps> = ({ variant }) => {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const refresh = useCallback(async () => setStatus(await getPushStatus()), []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const turnOn = async () => {
    setBusy(true);
    setError(null);
    const res = await enablePush();
    if (!res.ok) setError(res.error);
    await refresh();
    setBusy(false);
  };

  const turnOff = async () => {
    setBusy(true);
    setError(null);
    await disablePush();
    await refresh();
    setBusy(false);
  };

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  if (status === null) return null;

  // ---------------------------------------------------------------- admin header button
  if (variant === 'admin') {
    if (status === 'unsupported') return null;
    if (status === 'on') {
      return (
        <button
          type="button"
          onClick={turnOff}
          disabled={busy}
          title="Alerts are on for this device. Click to turn off."
          className="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-bold transition-colors cursor-pointer"
        >
          <BellRing className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Alerts on</span>
        </button>
      );
    }
    if (status === 'blocked') {
      return (
        <span
          title="Notifications are blocked for this site. Allow them in your browser's site settings, then reload."
          className="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold"
        >
          <BellOff className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Alerts blocked</span>
        </span>
      );
    }
    return (
      <div className="relative">
        <button
          type="button"
          onClick={turnOn}
          disabled={busy || status === 'needs-install'}
          title={
            status === 'needs-install'
              ? 'On iPhone: tap Share → Add to Home Screen, then open the app from your home screen.'
              : 'Get a notification on this device whenever a player writes.'
          }
          className="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap rounded-xl bg-[#ff5d73]/15 border border-[#ff5d73]/40 text-[#ff5d73] hover:bg-[#ff5d73]/25 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
          <span className="hidden lg:inline">{status === 'needs-install' ? 'Install app for alerts' : 'Enable alerts'}</span>
        </button>
        {error && (
          <div className="absolute right-0 top-full mt-2 w-64 z-50 p-2.5 rounded-xl bg-[#08201e] border border-red-500/40 text-[11px] text-red-300 shadow-xl">
            {error}
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- player chat strip
  if (variant === 'chat') {
    if (status !== 'off' && status !== 'needs-install') return null;
    return (
      <div className="px-4 py-2 bg-[#ff5d73]/10 border-b border-[#ff5d73]/20 flex items-center gap-2.5 shrink-0">
        <BellRing className="w-4 h-4 text-[#ff5d73] shrink-0" />
        <p className={`flex-1 min-w-0 text-[11px] ${error ? 'text-red-300' : 'text-slate-300'}`}>
          {error || 'Turn on notifications to know the moment support replies.'}
        </p>
        <button
          type="button"
          onClick={turnOn}
          disabled={busy}
          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-[11px] font-bold shrink-0 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
        >
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Bell className="w-3 h-3" />}
          Turn on
        </button>
      </div>
    );
  }

  // ---------------------------------------------------------------- player toggle row
  if (variant === 'toggle') {
    if (status === 'unsupported') return null;
    return (
      <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[#08201e] border border-[#0e3330]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#ff5d73]/15 text-[#ff5d73] flex items-center justify-center shrink-0">
            {status === 'on' ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">Phone notifications</p>
            <p className="text-xs text-[#9bbdb6]">
              {status === 'on' && 'On — you will get an alert when support replies.'}
              {status === 'off' && 'Get an alert on this device when support replies or new offers drop.'}
              {status === 'blocked' && 'Blocked in your browser. Allow notifications for this site in settings, then reload.'}
              {status === 'needs-install' && 'On iPhone: tap Share → "Add to Home Screen", then open Social Spin from your home screen.'}
            </p>
            {error && <p className="text-xs text-red-300 mt-1">{error}</p>}
          </div>
        </div>
        {(status === 'on' || status === 'off') && (
          <button
            type="button"
            onClick={status === 'on' ? turnOff : turnOn}
            disabled={busy}
            className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
              status === 'on'
                ? 'bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white'
                : 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-lg shadow-[#ff5d73]/20 hover:brightness-110'
            }`}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : status === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- player banner
  if (dismissed || status === 'on' || status === 'blocked' || status === 'unsupported') return null;

  return (
    <div className="mb-4 flex items-start sm:items-center gap-3 p-3.5 rounded-2xl bg-gradient-to-r from-[#ff5d73]/15 to-[#f76707]/15 border border-[#ff5d73]/30">
      <div className="w-10 h-10 rounded-xl bg-[#ff5d73]/20 text-[#ff5d73] flex items-center justify-center shrink-0">
        {status === 'needs-install' ? <Share className="w-5 h-5" /> : <BellRing className="w-5 h-5" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-white">Never miss a reply</p>
        <p className="text-xs text-[#9bbdb6]">
          {status === 'needs-install'
            ? 'On iPhone: tap Share → "Add to Home Screen", then open Social Spin from your home screen to turn on notifications.'
            : 'Get a notification on your phone the moment support answers you.'}
        </p>
        {error && <p className="text-xs text-red-300 mt-1">{error}</p>}
      </div>
      {status === 'off' && (
        <button
          type="button"
          onClick={turnOn}
          disabled={busy}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-xs font-bold shrink-0 shadow-lg shadow-[#ff5d73]/20 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Turn on'}
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="p-1 rounded-lg text-[#9bbdb6] hover:text-white shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
