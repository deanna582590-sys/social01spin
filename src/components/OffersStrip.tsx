import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { visiblePoll } from '../lib/poll';
import type { Promotion } from '../types/portal';

/** Shows today's active offers. Managed from the admin console (Offers tab). */
export const OffersStrip: React.FC = () => {
  const [offers, setOffers] = useState<Promotion[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await apiFetch<{ promotions: Promotion[] }>('/api/public/promotions');
        if (alive) setOffers(r.promotions);
      } catch {
        /* hide on error */
      }
    };
    load();
    const stop = visiblePoll(load, 120000);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  if (offers.length === 0) return null;

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-extrabold text-white tracking-tight">🔥 Today&apos;s Offers</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {offers.map((o) => (
          <div key={o.id} className="p-4 rounded-2xl bg-gradient-to-br from-[#0e3330] to-[#08201e] border border-[#ff5d73]/30 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm text-white truncate">{o.title}</strong>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">{o.bonusLabel}</span>
            </div>
            <p className="text-xs text-[#9bbdb6]">{o.summary}</p>
            <span className="text-[10px] text-slate-500">Ends {o.expiresAt}</span>
          </div>
        ))}
      </div>
    </section>
  );
};
