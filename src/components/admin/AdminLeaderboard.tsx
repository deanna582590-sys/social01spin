import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, Save, Plus, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface Entry {
  id: string;
  rank: number;
  name: string;
  amount: number;
}

const input =
  'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';

/** Admin control for the Leaderboard shown to players and on the website. */
export const AdminLeaderboard: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({ name: '', amount: '' });
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ entries: Entry[] }>('/api/public/leaderboard');
      setEntries(r.entries);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const patchLocal = (id: string, patch: Partial<Entry>) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const save = async (e: Entry) => {
    await apiFetch(`/api/admin/leaderboard/${e.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: e.name, amount: e.amount }),
    });
    setMsg(`${e.name} saved.`);
    load();
  };

  const remove = async (e: Entry) => {
    if (!window.confirm(`Remove ${e.name} from the leaderboard?`)) return;
    await apiFetch(`/api/admin/leaderboard/${e.id}`, { method: 'DELETE' });
    load();
  };

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault();
    await apiFetch('/api/admin/leaderboard', { method: 'POST', body: JSON.stringify(draft) });
    setDraft({ name: '', amount: '' });
    setMsg('Player added.');
    load();
  };

  return (
    <div className="rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-3 lg:col-span-2">
      <h3 className="text-sm font-bold text-white">🏆 Leaderboard (shown to players &amp; on the website)</h3>
      <p className="text-[11px] text-[#9bbdb6]">Edit the name and amount. Ranking is automatic — highest amount is #1.</p>
      {loading && <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />}

      <div className="grid gap-2 md:grid-cols-2">
        {entries.map((e) => (
          <div key={e.id} className="p-3 rounded-xl bg-[#041413] border border-[#0e3330] flex items-center gap-2">
            <span className="w-7 text-center text-xs font-bold text-amber-400 shrink-0">#{e.rank}</span>
            <input className={input} value={e.name} placeholder="Name" onChange={(ev) => patchLocal(e.id, { name: ev.target.value })} />
            <div className="relative w-28 shrink-0">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#9bbdb6]">$</span>
              <input
                className={`${input} pl-6`}
                type="number"
                min="0"
                step="any"
                value={e.amount}
                onChange={(ev) => patchLocal(e.id, { amount: Number(ev.target.value) })}
              />
            </div>
            <button type="button" onClick={() => save(e)} className="px-2.5 py-2 rounded-lg bg-emerald-500/20 text-emerald-300 cursor-pointer" title="Save">
              <Save className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => remove(e)} className="px-2.5 py-2 rounded-lg bg-red-500/15 text-red-400 cursor-pointer" title="Delete">
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={add} className="pt-3 border-t border-[#0e3330] flex flex-wrap items-center gap-2">
        <input className={`${input} flex-1 min-w-[160px]`} placeholder="Player name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
        <input className={`${input} w-32`} type="number" min="0" step="any" placeholder="Amount $" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} required />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#041413] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add player
        </button>
      </form>
      {msg && <p className="text-xs text-[#ff5d73]">{msg}</p>}
    </div>
  );
};
