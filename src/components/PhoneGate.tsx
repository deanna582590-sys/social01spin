import React, { useState } from 'react';
import { Loader2, Phone } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { normalizePhone, PHONE_HELP } from '../lib/phone';

interface PhoneGateProps {
  onSaved: (phone: string) => void;
  onLogout: () => void;
}

/**
 * Mandatory phone number popup for signed-in players who have none on file (every Google sign-up, and older
 * accounts). It has no close button: the player either saves a number or logs out. The server enforces the same
 * rule on chat messages, so skipping this popup does not help.
 */
export const PhoneGate: React.FC<PhoneGateProps> = ({ onSaved, onLogout }) => {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clean = normalizePhone(phone);
    if (!clean) {
      setError(PHONE_HELP);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ phone: string }>('/api/profile/phone', {
        method: 'POST',
        body: JSON.stringify({ phone: clean }),
      });
      onSaved(res.phone);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your phone number. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[310] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-gate-title"
      aria-describedby="phone-gate-desc"
    >
      <form
        onSubmit={submit}
        noValidate
        className="w-full max-w-sm rounded-3xl border border-[#ff5d73]/40 bg-[#08201e] p-6 text-center shadow-2xl shadow-[#ff5d73]/20"
      >
        <div className="mx-auto mb-4 w-16 h-16 rounded-2xl bg-[#ff5d73]/15 text-[#ff5d73] flex items-center justify-center">
          <Phone className="w-8 h-8" />
        </div>
        <h2 id="phone-gate-title" className="text-xl font-extrabold text-white">Add your phone number</h2>
        <p id="phone-gate-desc" className="mt-2 text-sm text-[#9bbdb6]">
          A phone number is required to use your Social Spin account.
        </p>
        <input
          autoFocus
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-label="Phone number"
          aria-invalid={error ? true : undefined}
          maxLength={25}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(null);
          }}
          placeholder="+1 555 000 0000"
          className="mt-5 w-full bg-[#041413] border border-[#0e3330] focus:border-[#ff5d73] outline-none rounded-xl px-3.5 py-3 text-base text-white placeholder-[#9bbdb6] text-center"
        />
        {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#e11d48] to-[#e8590c] shadow-lg shadow-[#ff5d73]/25 hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Save and continue
        </button>
        <button type="button" onClick={onLogout} className="mt-3 text-xs text-[#9bbdb6] hover:text-white underline cursor-pointer">
          Log out
        </button>
      </form>
    </div>
  );
};
