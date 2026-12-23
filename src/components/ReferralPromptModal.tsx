import React, { useEffect, useState } from 'react';
import { Gift, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface ReferralPromptModalProps {
  /** Called after a code is accepted, with the bonus points that were added. */
  onApplied: (bonus: number) => void;
}

/**
 * One-time popup for players who signed up with Google: "Do you have a referral code?"
 * Shows only while the server says the account still needs the prompt.
 */
export const ReferralPromptModal: React.FC<ReferralPromptModalProps> = ({ onApplied }) => {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;
    apiFetch<{ needsPrompt: boolean }>('/api/referrals/prompt-status')
      .then((r) => {
        if (alive && r.needsPrompt) setOpen(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || notice) return;
    if (!code.trim()) {
      setError('Enter a referral code, or choose "No, I don\'t".');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ bonus: number; applied?: boolean; message?: string }>('/api/referrals/apply', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      });
      if (res.bonus > 0) onApplied(res.bonus);
      if (res.applied === false) {
        // Any code is accepted; one that isn't a real player's code just earns no bonus.
        setNotice(res.message || 'No bonus was added. You\'re all set!');
        setTimeout(() => setOpen(false), 2600);
      } else {
        setOpen(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply that code.');
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await apiFetch('/api/referrals/skip', { method: 'POST' });
    } catch {
      // Closing is fine even if this fails; the popup may show once more next visit.
    }
    setBusy(false);
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="ref-prompt-title">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] flex items-center justify-center text-white shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 id="ref-prompt-title" className="text-base font-extrabold text-white">Have a referral code?</h2>
            <p className="text-xs text-[#9bbdb6]">Enter it now and you both get 200 bonus points.</p>
          </div>
        </div>

        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={24}
          placeholder="Referral code"
          className="w-full bg-[#041413] border border-[#0e3330] focus:border-[#ff5d73] outline-none rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[#9bbdb6] tracking-wider font-semibold"
        />
        {error && <p className="text-xs text-red-400">{error}</p>}
        {notice && <p className="text-xs text-[#9bbdb6]">{notice}</p>}

        <div className="flex flex-col gap-2">
          <button
            type="submit"
            disabled={busy || !!notice}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-sm disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Apply code
          </button>
          <button
            type="button"
            onClick={skip}
            disabled={busy || !!notice}
            className="w-full py-2.5 rounded-xl bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white font-bold text-sm disabled:opacity-60 cursor-pointer"
          >
            No, I don&apos;t
          </button>
        </div>
      </form>
    </div>
  );
};
