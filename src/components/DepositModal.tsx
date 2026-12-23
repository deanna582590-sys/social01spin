import React, { useEffect, useState } from 'react';
import { X, ChevronRight, Loader2 } from 'lucide-react';
import { apiFetch, safeHref } from '../lib/api';

interface DepositMethod {
  id: string;
  label: string;
  subtitle: string;
  kind: 'link' | 'chat';
  url: string;
}

const BRAND: Record<string, { icon: string; bg: string }> = {
  cashapp: { icon: '$', bg: '#00C244' },
  applepay: { icon: '', bg: '#111111' },
  googlepay: { icon: 'G', bg: '#FFFFFF' },
  chime: { icon: 'C', bg: '#1EC677' },
  paypal: { icon: 'P', bg: '#00baa7' },
  bitcoin: { icon: '₿', bg: '#F7931A' },
};

interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAskSupport: (message: string) => void;
}

export const DepositModal: React.FC<DepositModalProps> = ({ isOpen, onClose, onAskSupport }) => {
  const [methods, setMethods] = useState<DepositMethod[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    apiFetch<{ methods: DepositMethod[] }>('/api/deposit-methods')
      .then((r) => setMethods(r.methods))
      .catch(() => setMethods([]))
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const choose = (m: DepositMethod) => {
    if (m.kind === 'chat') {
      onAskSupport(`I need the ${m.label} ${m.id === 'bitcoin' ? 'BTC address' : 'details'} to make a deposit.`);
      return;
    }
    const href = safeHref(m.url);
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70" onClick={onClose}>
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0f4741] border border-[#1e665f] p-5 space-y-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-white">Choose a payment method</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && (
          <div className="py-6 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#ff5d73]" />
          </div>
        )}

        {methods.map((m) => {
          const b = BRAND[m.id] ?? { icon: m.label[0], bg: '#335552' };
          return (
            <button
              key={m.id}
              onClick={() => choose(m)}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-[#08201e] border border-[#1e665f] hover:border-[#ff5d73]/60 text-left cursor-pointer transition-colors"
            >
              <span
                className="w-11 h-11 rounded-xl flex items-center justify-center text-xl font-black shrink-0"
                style={{ background: b.bg, color: m.id === 'googlepay' ? '#4285F4' : '#fff' }}
              >
                {b.icon}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-white">{m.label}</span>
                <span className="block text-xs text-[#9bbdb6] truncate">{m.subtitle}</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full border border-[#ff5d73]/40 text-[10px] font-bold text-[#ff5d73] shrink-0">
                ● INSTANT
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          );
        })}

        <p className="text-xs text-amber-300 pt-1">Please send a screenshot to support after making payment.</p>
      </div>
    </div>
  );
};
