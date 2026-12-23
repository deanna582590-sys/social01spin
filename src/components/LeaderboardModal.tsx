import React, { useEffect, useState } from 'react';
import { X, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: {
    username: string;
    points?: number;
    tier?: string;
  };
}

interface Entry {
  id: string;
  rank: number;
  name: string;
  amount: number;
}

const money = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** Leaderboard is managed from the admin panel (name + amount). */
export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ isOpen, onClose }) => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setLoading(true);
    apiFetch<{ entries: Entry[] }>('/api/public/leaderboard')
      .then((r) => alive && setEntries(r.entries))
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const filtered = entries.filter((u) => u.name.toLowerCase().includes(search.toLowerCase()));
  const medals = ['🥇', '🥈', '🥉'];
  const colors = ['border-amber-400/50 bg-amber-950/20', 'border-slate-300/50 bg-slate-800/30', 'border-amber-700/50 bg-amber-900/20'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#041413] border-b border-[#0e3330]">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🏆</span>
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">Leaderboard</h2>
              <p className="text-xs text-[#9bbdb6]">Top winners</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 bg-[#041413]/60 border-b border-[#0e3330]">
          <div className="relative w-full">
            <Search className="w-3.5 h-3.5 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]"
            />
          </div>
        </div>

        {entries.length >= 3 && (
          <div className="p-4 bg-gradient-to-b from-[#041413]/80 to-transparent border-b border-[#0e3330] grid grid-cols-3 gap-2 text-center">
            {entries.slice(0, 3).map((top, idx) => (
              <div key={top.id} className={`p-3 rounded-xl border flex flex-col items-center ${colors[idx]}`}>
                <span className="text-xl mb-1">{medals[idx]}</span>
                <span className="text-xs font-bold text-white truncate max-w-[120px]">{top.name}</span>
                <span className="text-[11px] font-mono-num font-extrabold text-[#ff5d73] mt-0.5">{money(top.amount)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#0e3330]/60">
          <div className="grid grid-cols-12 px-5 py-2.5 text-[11px] font-bold text-[#9bbdb6] uppercase tracking-wider bg-[#041413]/50 sticky top-0">
            <span className="col-span-2">Rank</span>
            <span className="col-span-6">Player</span>
            <span className="col-span-4 text-right">Amount</span>
          </div>
          {loading && <p className="p-6 text-center text-xs text-[#9bbdb6]">Loading…</p>}
          {!loading && filtered.length === 0 && <p className="p-6 text-center text-xs text-[#9bbdb6]">No players found.</p>}
          {filtered.map((u) => (
            <div key={u.id} className="grid grid-cols-12 items-center px-5 py-3 text-xs hover:bg-[#0e3330]/40 transition-colors">
              <div className="col-span-2 flex items-center gap-1 font-bold">
                {u.rank <= 3 && <span>{medals[u.rank - 1]}</span>}
                <span className={u.rank <= 3 ? 'text-amber-400 font-mono-num' : 'text-[#9bbdb6] font-mono-num'}>#{u.rank}</span>
              </div>
              <p className="col-span-6 font-semibold text-white truncate pr-2">{u.name}</p>
              <div className="col-span-4 text-right font-mono-num font-bold text-white">{money(u.amount)}</div>
            </div>
          ))}
        </div>

        <div className="px-6 py-3 bg-[#041413] border-t border-[#0e3330] flex justify-end">
          <button onClick={onClose} className="px-4 py-1.5 rounded-lg bg-[#0e3330] hover:bg-[#1a6860] text-white text-xs font-semibold transition-colors">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
