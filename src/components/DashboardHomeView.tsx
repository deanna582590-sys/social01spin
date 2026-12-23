import React, { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Minus, Heart } from 'lucide-react';
import { GAMES_CATALOG, RECENT_WINS, type GameItem } from '../data/gamingData';
import { soundEngine } from '../lib/soundEngine';
import { apiFetch } from '../lib/api';
import { visiblePoll } from '../lib/poll';
import { useFavorites } from '../lib/favorites';
import { useGameTags, resolveTag, TAG_COLORS } from '../lib/gameTags';
import type { Promotion } from '../types/portal';

interface DashboardHomeViewProps {
  user: {
    username: string;
    fullName: string;
    points: number;
    tier: string;
    referralCode: string;
  };
  onPlayGame: (game: GameItem) => void;
  onOpenBonusModal: () => void;
  onOpenSupportChat: () => void;
  onNavigateTab: (tab: any) => void;
}

type Tab = 'all' | 'fish' | 'slots' | 'table';

const HEADLINES = ['READY TO WIN BIG?', 'CRAVING ACTION?', 'NON-STOP THRILLS!', 'FEELING LUCKY?'];

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'all', label: 'All games' },
  { id: 'fish', label: 'Fish games' },
  { id: 'slots', label: 'Slots' },
  { id: 'table', label: 'Table' },
];

const FAQS = [
  { q: 'Can I win real money and cash out?', a: 'Yes! Social Spin features real-money games. You can deposit, play our games, and cash out your winnings anytime through our 24/7 concierge and cashier.' },
  { q: 'How do I get the app on my phone?', a: 'Open the site in your phone browser and choose "Add to Home screen" from the browser menu.' },
  { q: 'I forgot my login details. What should I do?', a: 'Open Support Chat and our team will help you get back into your account.' },
  { q: 'Who can play?', a: 'Players must be 18 or older. Please play responsibly.' },
];

const STEPS = [
  { n: 1, t: 'Get the app', d: 'Add Social Spin to your home screen for one-tap access on Android or iPhone.' },
  { n: 2, t: 'Create your account', d: 'Sign up with your name, email and phone, then log in.' },
  { n: 3, t: 'Pick a game', d: 'Choose fish, slots or keno and start playing.' },
];

const TYPE_CARDS: Array<{ tab: Tab; title: string; desc: string; img: string }> = [
  { tab: 'fish', title: 'Fish games', desc: 'Aim, shoot and team up against giant sea bosses in fast arcade rounds.', img: '/src/assets/images/category_fish_games.jpg' },
  { tab: 'slots', title: 'Slots', desc: 'Colourful reels, bonus rounds and free-spin features in every theme.', img: '/src/assets/images/category_slots.jpg' },
  { tab: 'table', title: 'Keno', desc: 'Pick your lucky numbers and watch the draw — simple and quick.', img: '/src/assets/images/category_keno.jpg' },
];

const panel = 'card-neon';

export const DashboardHomeView: React.FC<DashboardHomeViewProps> = ({ onPlayGame, onOpenSupportChat }) => {
  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [headIdx, setHeadIdx] = useState(0);
  const [offers, setOffers] = useState<Promotion[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const { isFavorite, toggleFavorite, error: favError } = useFavorites();
  const gameTags = useGameTags();

  useEffect(() => {
    const t = setInterval(() => setHeadIdx((i) => (i + 1) % HEADLINES.length), 3200);
    return () => clearInterval(t);
  }, []);

  // Daily offers managed from the admin panel
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await apiFetch<{ promotions: Promotion[] }>('/api/public/promotions');
        if (alive && r.promotions) setOffers(r.promotions);
      } catch {
        /* ignore */
      }
    };
    load();
    const stop = visiblePoll(load, 60000);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GAMES_CATALOG.filter((g) => {
      const okCat = activeTab === 'all' || g.category === activeTab;
      return okCat && (!q || g.name.toLowerCase().includes(q) || g.category.toLowerCase().includes(q));
    });
  }, [activeTab, search]);

  const play = (g: GameItem) => {
    soundEngine.playClickSound();
    onPlayGame(g);
  };

  const pickTab = (t: Tab) => {
    soundEngine.playClickSound();
    setActiveTab(t);
  };

  const jumpToGames = (t: Tab) => {
    pickTab(t);
    document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="space-y-5 animate-fade-in max-w-3xl mx-auto">
      {/* Daily offers (admin controlled) */}
      {offers.length > 0 && (
        <div className="space-y-2">
          {offers.map((o) => (
            <div key={o.id} className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500/15 to-[#08201e] border border-amber-400/30">
              <span className="text-xl">🔥</span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-white truncate">{o.title}</p>
                {o.summary && <p className="text-[11px] text-[#9bbdb6] truncate">{o.summary}</p>}
              </div>
              {o.bonusLabel && (
                <span className="px-2.5 py-1 rounded-full bg-amber-400 text-[#041413] text-[10px] font-black shrink-0">{o.bonusLabel}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* HERO */}
      <section className={`${panel} p-4 text-center space-y-4 overflow-hidden`}>
        <h1 className="text-[26px] sm:text-4xl font-black tracking-tight uppercase text-white">
          {HEADLINES[headIdx].split(' ').map((w, i, arr) =>
            i === arr.length - 1 ? (
              <span key={i} className="gradient-text">{w}</span>
            ) : (
              <span key={i}>{w} </span>
            )
          )}
        </h1>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {[`🛡️ Safe & secure`, `🏆 ${GAMES_CATALOG.length} games`, `⚡ Fast & fun`].map((b) => (
            <span key={b} className="px-3 py-1 rounded-full bg-[#0e3330]/70 border border-[rgba(232,89,12,0.35)] text-[11px] font-bold text-slate-200">
              {b}
            </span>
          ))}
        </div>

        <div className="overflow-hidden select-none -mx-1">
          <div className="animate-strip flex items-center gap-3">
            {[...GAMES_CATALOG, ...GAMES_CATALOG].map((g, i) => (
              <button
                key={`${g.id}-${i}`}
                type="button"
                onClick={() => play(g)}
                className="shrink-0 w-[72px] h-[72px] rounded-xl overflow-hidden border border-[rgba(232,89,12,0.35)] bg-[#041413] hover:border-[#ff5d73] transition-colors"
                title={g.name}
              >
                <img src={g.image} alt={g.name} loading="lazy" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#0e3330] bg-[#041413] py-2 overflow-hidden">
          <div className="animate-ticker flex items-center gap-8 text-[11px] font-bold">
            {[...RECENT_WINS, ...RECENT_WINS].map((w, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono-num text-slate-300">
                <span className="text-amber-400">🏆</span>
                <span className="text-[#2ee6c5]">{w.player}</span>
                <span className="text-white">WON ${w.points}</span>
              </span>
            ))}
          </div>
        </div>

        <p className="text-[10px] font-extrabold tracking-wider text-slate-300 uppercase">
          Endless games. Non-stop fun. 24/7 support. <span className="text-[#2ee6c5]">♦ ♥ ♣ ♠</span>
        </p>
      </section>

      {/* FILTERS + SEARCH */}
      <section id="games" className="space-y-3 scroll-mt-20">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => pickTab(t.id)}
              className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#ff5d73] border-[#ff5d73] text-[#041413]'
                  : 'bg-[#08201e] border-[#0e3330] text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#9bbdb6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search games"
            className="w-full pl-10 pr-3 py-3 text-sm rounded-xl bg-[#08201e] border border-[#0e3330] text-white placeholder-[#6fa8a2] focus:outline-none focus:border-[#ff5d73]"
          />
        </div>

        {favError && <p className="text-[11px] text-red-400">{favError}</p>}
        {filtered.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#9bbdb6]">No games found</p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {filtered.map((g) => (
              <div key={g.id} className="relative">
              <button
                type="button"
                onClick={() => play(g)}
                className="group w-full rounded-xl overflow-hidden border border-[#1b635c] bg-[#08201e] text-left hover:border-[#ff5d73]/70 transition-colors cursor-pointer"
              >
                <div className="relative aspect-square bg-[#041413] overflow-hidden">
                  <img src={g.image} alt={g.name} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  {(() => {
                    const tag = resolveTag(g, gameTags);
                    return tag ? (
                      <span className={`absolute top-1.5 left-1.5 max-w-[62%] truncate px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${TAG_COLORS[tag.color].pill}`}>
                        {tag.label}
                      </span>
                    ) : null;
                  })()}
                </div>
                <div className="px-2 py-2 flex items-center gap-1 bg-[#07332f] border-t border-[#0e3330]">
                  <span className="text-[#ff5d73] text-[8px]">▶</span>
                  <span className="text-[9px] sm:text-[10px] font-extrabold text-white uppercase truncate">{g.name}</span>
                </div>
              </button>
              <button
                type="button"
                aria-label={isFavorite(g.slug) ? `Remove ${g.name} from My Games` : `Add ${g.name} to My Games`}
                aria-pressed={isFavorite(g.slug)}
                onClick={() => {
                  soundEngine.playClickSound();
                  void toggleFavorite(g.slug);
                }}
                className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-[#041413]/75 backdrop-blur flex items-center justify-center cursor-pointer hover:scale-110 transition-transform"
              >
                <Heart className={`w-4 h-4 ${isFavorite(g.slug) ? 'fill-[#ff5d73] text-[#ff5d73]' : 'text-white/80'}`} />
              </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* PICK YOUR GAME TYPE */}
      <section className="space-y-3">
        <h2 className="text-lg font-black uppercase tracking-tight text-white">Pick your game type</h2>
        <div className="space-y-3">
          {TYPE_CARDS.map((c) => (
            <button
              key={c.title}
              type="button"
              onClick={() => jumpToGames(c.tab)}
              className="w-full text-left p-3 rounded-2xl border border-[#1b635c] bg-gradient-to-b from-[#0e4842] to-[#08201e] hover:border-[#ff5d73]/60 transition-colors cursor-pointer"
            >
              <div className="rounded-xl overflow-hidden aspect-[16/9] bg-[#041413]">
                <img src={c.img} alt={c.title} loading="lazy" className="w-full h-full object-cover" />
              </div>
              <h3 className="mt-3 text-sm font-extrabold text-white">{c.title}</h3>
              <p className="text-xs text-[#9bbdb6] mt-1 leading-relaxed">{c.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* 3 STEPS */}
      <section className="space-y-3">
        <h2 className="text-lg font-black uppercase tracking-tight text-white">Start playing in 3 steps</h2>
        <div className="space-y-3">
          {STEPS.map((s) => (
            <div key={s.n} className="p-4 rounded-2xl border border-[#0e3330] bg-[#08201e]">
              <span className="w-7 h-7 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-black text-xs flex items-center justify-center">{s.n}</span>
              <h3 className="mt-3 text-sm font-extrabold text-white">{s.t}</h3>
              <p className="text-xs text-[#9bbdb6] mt-1">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* SUPPORT */}
      <section className="p-5 rounded-2xl border border-[#1b635c] bg-gradient-to-br from-[#0e3330] to-[#08201e]">
        <h2 className="text-lg font-extrabold text-white leading-snug">Questions? Our team is online 24/7.</h2>
        <p className="text-xs text-[#9bbdb6] mt-2">Message our support agents directly — a real person replies in the chat.</p>
        <button
          type="button"
          onClick={onOpenSupportChat}
          className="mt-4 px-4 py-2.5 rounded-lg bg-[#22f1dc] hover:brightness-110 text-[#041413] text-xs font-black uppercase tracking-wide cursor-pointer"
        >
          💬 Open support chat
        </button>
      </section>

      {/* FAQ */}
      <section className="space-y-3">
        <h2 className="text-lg font-black uppercase tracking-tight text-white">Frequently asked questions</h2>
        <div className="space-y-2">
          {FAQS.map((f, i) => {
            const open = openFaq === i;
            return (
              <div key={f.q} className="rounded-xl border border-[#0e3330] bg-[#08201e]">
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : i)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-bold text-white cursor-pointer"
                >
                  <span>{f.q}</span>
                  {open ? <Minus className="w-4 h-4 text-[#ff5d73] shrink-0" /> : <Plus className="w-4 h-4 text-[#ff5d73] shrink-0" />}
                </button>
                {open && <p className="px-4 pb-4 text-xs text-[#9bbdb6] leading-relaxed">{f.a}</p>}
              </div>
            );
          })}
        </div>
      </section>

      <p className="flex items-start gap-3 text-[11px] text-[#9bbdb6] leading-relaxed pb-6">
        <span className="shrink-0 w-8 h-8 rounded-full border border-red-500/60 text-red-400 text-[10px] font-black flex items-center justify-center">18+</span>
        <span>Real-money games with fast and secure cashouts. Only adults 18+ may register. Play responsibly.</span>
      </p>
    </div>
  );
};
