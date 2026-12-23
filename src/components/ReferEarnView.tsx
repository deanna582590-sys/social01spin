import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';
import { apiFetch } from '../lib/api';
import { visiblePoll } from '../lib/poll';

interface ReferEarnViewProps {
  referralCode: string;
  onClaimPromo?: (pts: number) => void;
}

interface Referral {
  id: string;
  displayName: string;
  joinedAt: string;
}

function timeAgo(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

const chip =
  'px-4 py-2 rounded-xl border border-[#1b635c] bg-[#08201e] hover:border-[#ff5d73] text-[11px] font-extrabold uppercase tracking-wide text-white transition-colors cursor-pointer';

export const ReferEarnView: React.FC<ReferEarnViewProps> = ({ referralCode }) => {
  const [copied, setCopied] = useState(false);
  const [friends, setFriends] = useState<Referral[]>([]);
  const [loading, setLoading] = useState(true);

  // Friends open this link -> /r/CODE -> register page remembers the code.
  const shareUrl = `${window.location.origin}/r/${referralCode}`;
  const shareText = `Join me on Social Spin! Sign up with my link: ${shareUrl}`;

  // Live-tracked friends list (refreshes while the page is open)
  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ referrals: Referral[] }>('/api/referrals');
      setFriends(r.referrals);
    } catch {
      /* keep previous list */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return visiblePoll(load, 60000);
  }, [load]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    soundEngine.playClickSound();
    setTimeout(() => setCopied(false), 2000);
  };

  const open = (url: string) => {
    soundEngine.playClickSound();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const more = async () => {
    soundEngine.playClickSound();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Social Spin', text: shareText, url: shareUrl });
        return;
      } catch {
        /* cancelled */
      }
    }
    handleCopy();
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto animate-fade-in">
      <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#0e3330] to-[#08201e] border border-[#1b635c] text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#041413] border border-[#0e3330] flex items-center justify-center text-3xl mx-auto">🎁</div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight">Earn a 50% bonus</h2>
        <p className="text-sm text-[#9bbdb6]">
          Invite friends with your link below. You earn a <strong className="text-[#ff5d73]">50% Referral bonus</strong> on their{' '}
          <strong className="text-[#ff5d73]">first deposit</strong>.
        </p>

        <div className="text-left space-y-2">
          <p className="text-xs font-bold text-white">Your invite link</p>
          <div className="flex items-stretch gap-2">
            <div className="flex-1 min-w-0 flex items-center px-4 py-3 rounded-xl bg-[#041413] border border-[#0e3330] text-sm text-white truncate">
              {shareUrl}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-5 rounded-xl bg-[#22f1dc] hover:brightness-110 text-[#041413] text-xs font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : null}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={chip} onClick={() => open(`https://wa.me/?text=${encodeURIComponent(shareText)}`)}>WhatsApp</button>
            <button type="button" className={chip} onClick={() => open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent('Join me on Social Spin!')}`)}>Telegram</button>
            <button type="button" className={chip} onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`)}>Facebook</button>
            <button type="button" className={chip} onClick={more}>More…</button>
          </div>

          <p className="text-[11px] text-[#9bbdb6] pt-1">
            Your referral code: <span className="font-mono font-bold text-white">{referralCode}</span>
          </p>
        </div>
      </div>

      <div className="p-5 sm:p-6 rounded-2xl bg-[#08201e] border border-[#1b635c]">
        <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
          Friends who joined
          {friends.length > 0 && (
            <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-black flex items-center justify-center">
              {friends.length}
            </span>
          )}
        </h3>

        <div className="mt-3 divide-y divide-[#0e3330]">
          {loading && (
            <div className="py-6 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />
            </div>
          )}
          {!loading && friends.length === 0 && (
            <p className="py-5 text-xs text-[#9bbdb6]">
              No one has joined with your link yet. Share it and your friends will show up here automatically.
            </p>
          )}
          {friends.map((f) => (
            <div key={f.id} className="py-3 flex items-center justify-between gap-3">
              <span className="text-sm font-bold text-white truncate">{f.displayName}</span>
              <span className="text-xs text-[#9bbdb6] shrink-0">joined {timeAgo(f.joinedAt)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
