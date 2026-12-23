import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Search,
  Sparkles,
  Trophy,
  Shield,
  Zap,
  Gift,
  MessageSquare,
  HelpCircle,
  ChevronDown,
  ExternalLink,
  Flame,
  ArrowRight,
} from 'lucide-react';
import {
  GAMES_CATALOG,
  GAME_CATEGORIES,
  ANNOUNCEMENTS,
  RECENT_WINS,
  type GameItem,
} from '../../data/gamingData';
import { useGameTags, resolveTag, TAG_COLORS } from '../../lib/gameTags';
import { soundEngine } from '../../lib/soundEngine';

interface HomePageProps {
  onPlayGame: (game: GameItem) => void;
  onNavigate: (route: string) => void;
  onOpenLeaderboard: () => void;
  onOpenSupportChat: () => void;
}

const ROTATOR_HEADLINES = [
  'CRAVING ACTION?',
  'NON-STOP THRILLS!',
  'READY TO WIN BIG?',
  'FEELING LUCKY?',
];

export const HomePage: React.FC<HomePageProps> = ({
  onPlayGame,
  onNavigate,
  onOpenLeaderboard,
  onOpenSupportChat,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'fish' | 'slots' | 'table'>('all');
  const [search, setSearch] = useState('');
  const [rotatorIdx, setRotatorIdx] = useState(0);
  const gameTags = useGameTags();

  // Rotating headline timer
  useEffect(() => {
    const timer = setInterval(() => {
      setRotatorIdx((prev) => (prev + 1) % ROTATOR_HEADLINES.length);
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GAMES_CATALOG.filter((g) => {
      const matchCat = activeTab === 'all' || g.category === activeTab;
      const matchSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [activeTab, search]);

  return (
    <div className="space-y-10 pb-16 animate-fade-in">
      {/* 1. Announcements Ticker (matching reference HTML) */}
      <div className="w-full bg-[#08201e] border-y border-[#0e3330] py-2 overflow-hidden select-none">
        <div className="animate-ticker flex items-center space-x-12 text-xs text-slate-200">
          {[...ANNOUNCEMENTS, ...ANNOUNCEMENTS].map((ann, i) => (
            <span key={i} className="inline-flex items-center gap-2 whitespace-nowrap font-medium">
              {ann}
            </span>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        {/* 3. Hero Showcase Section (layout) */}
        <section className="text-center space-y-5 pt-4">
          <div className="inline-block px-3 py-1 rounded-full bg-[#0e3330] border border-[#ff5d73]/30 text-[11px] font-extrabold uppercase tracking-widest text-[#ff5d73]">
            Social Spin Arcade Lounge
          </div>

          <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight uppercase [text-wrap:balance] h-16 sm:h-20 flex items-center justify-center">
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#ff5d73] via-white to-[#f76707] animate-neon-pulse">
              {ROTATOR_HEADLINES[rotatorIdx]}
            </span>
          </h1>

          {/* Pills */}
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-slate-300">
            <span className="px-3.5 py-1.5 rounded-full bg-[#08201e] border border-[#0e3330] flex items-center gap-1.5">
              <span>🛡️</span> Safe &amp; secure
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-[#08201e] border border-[#0e3330] flex items-center gap-1.5">
              <span>🏆</span> 26 games online
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-[#08201e] border border-[#0e3330] flex items-center gap-1.5">
              <span>⚡</span> Fast &amp; fun
            </span>
          </div>

          {/* 4. Horizontal Animated Strip Carousel */}
          <div className="w-full py-4 overflow-hidden select-none">
            <div className="animate-strip flex items-center space-x-4">
              {[...GAMES_CATALOG, ...GAMES_CATALOG].map((g, i) => (
                <button
                  key={i}
                  onClick={() => onPlayGame(g)}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 border-[#f76707]/40 hover:border-[#ff5d73] hover:scale-105 transition-all shrink-0 relative group shadow-lg bg-[#08201e]"
                >
                  <img src={g.image} alt={g.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                    <span className="text-[10px] font-bold text-white truncate w-full text-left">
                      {g.name}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 5. Recent Wins Ticker (matching reference HTML) */}
          <div className="w-full bg-[#041413] rounded-xl border border-[#0e3330] py-2.5 overflow-hidden">
            <div className="animate-ticker flex items-center space-x-8 text-xs">
              {[...RECENT_WINS, ...RECENT_WINS].map((win, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 font-mono-num text-slate-300">
                  <span className="text-amber-400">🏆</span>
                  <strong className="text-white">{win.player}</strong>
                  <span className="text-[#ff5d73] font-bold">WON ${win.points}</span>
                </span>
              ))}
            </div>
          </div>

          <p className="text-xs text-[#9bbdb6] pt-1">
            Endless arcade thrills. Non-stop fun. 24/7 concierge support. <span className="text-amber-400">♦ ♥ ♣ ♠</span>
          </p>
        </section>

        {/* 6. Main Games Grid with Filters */}
        <section id="games" className="space-y-6 pt-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3 rounded-2xl bg-[#08201e] border border-[#0e3330]">
            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              <button
                onClick={() => {
                  soundEngine.playClickSound();
                  setActiveTab('all');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'all'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-md shadow-[#ff5d73]/20'
                    : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                All games
              </button>
              <button
                onClick={() => {
                  soundEngine.playClickSound();
                  setActiveTab('fish');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'fish'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-md shadow-[#ff5d73]/20'
                    : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                Fish games
              </button>
              <button
                onClick={() => {
                  soundEngine.playClickSound();
                  setActiveTab('slots');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'slots'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-md shadow-[#ff5d73]/20'
                    : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                Slots
              </button>
              <button
                onClick={() => {
                  soundEngine.playClickSound();
                  setActiveTab('table');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'table'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-md shadow-[#ff5d73]/20'
                    : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                Table
              </button>

            </div>

            {/* Search input */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search games..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73] transition-all"
              />
            </div>
          </div>

          {/* Cards Grid (matching screenshot 2) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
            {filteredGames.map((game) => (
              <div
                key={game.id}
                onClick={() => {
                  soundEngine.playClickSound();
                  onPlayGame(game);
                }}
                className="group relative flex flex-col rounded-2xl overflow-hidden bg-gradient-to-b from-[#0e3330] to-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/60 hover:shadow-xl hover:shadow-[#ff5d73]/15 transition-all duration-300 cursor-pointer transform hover:-translate-y-1"
              >
                {/* Thumbnail container */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-tr from-[#e8590c] to-[#1b4b46]">
                  <img
                    src={game.image}
                    alt={game.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />

                  {/* Status Badge in Top-Left (matching NEW/HOT/LIVE from screenshot) */}
                  {(() => {
                    const tag = resolveTag(game, gameTags);
                    return tag ? (
                      <span className={`absolute top-2 left-2 max-w-[70%] truncate px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md ${TAG_COLORS[tag.color].pill}`}>
                        {tag.label}
                      </span>
                    ) : null;
                  })()}

                  {/* Play Overlay on Hover */}
                  <div className="absolute inset-0 bg-[#041413]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="w-12 h-12 rounded-full bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white flex items-center justify-center shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </span>
                  </div>
                </div>

                {/* Bottom title bar */}
                <div className="p-3 bg-[#041413] border-t border-[#0e3330] flex items-center justify-between">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="text-[#ff5d73] text-xs">▶</span>
                    <span className="text-xs font-bold text-white uppercase tracking-tight truncate">
                      {game.name}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#9bbdb6] shrink-0 font-medium hidden sm:inline">
                    {game.categoryLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {filteredGames.length === 0 && (
            <div className="p-12 text-center rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-2">
              <p className="text-base font-bold text-white">No games found</p>
              <p className="text-xs text-[#9bbdb6]">Try searching for "Fish", "Juwa", or "Slots".</p>
            </div>
          )}
        </section>

        {/* 7. Pick Your Game Type Showcase Section */}
        <section className="space-y-4 pt-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Pick Your Game Type
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div
              onClick={() => {
                setActiveTab('fish');
                document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#0e3330] to-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/50 transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#041413]">
                <img
                  src="/src/assets/images/category_fish_games.jpg"
                  alt="Fish Games"
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white mb-1.5">Fish Games</h3>
                  <p className="text-xs text-[#9bbdb6] leading-relaxed">
                    Aim, shoot and team up against giant sea dragons and kraken bosses in fast multi-player arcade rounds.
                  </p>
                </div>
                <span className="mt-4 text-xs font-bold text-[#ff5d73] flex items-center gap-1">
                  Explore 14 fish games →
                </span>
              </div>
            </div>

            <div
              onClick={() => {
                setActiveTab('slots');
                document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#0e3330] to-[#08201e] border border-[#0e3330] hover:border-[#f76707]/50 transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#041413]">
                <img
                  src="/src/assets/images/category_slots.jpg"
                  alt="Cyber Slots"
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white mb-1.5">Cyber Slots</h3>
                  <p className="text-xs text-[#9bbdb6] leading-relaxed">
                    Colourful reels, bonus multipliers, wild respins, and jackpot mini-games in cyberpunk themes.
                  </p>
                </div>
                <span className="mt-4 text-xs font-bold text-[#f76707] flex items-center gap-1">
                  Explore 10 slot games →
                </span>
              </div>
            </div>

            <div
              onClick={() => {
                setActiveTab('table');
                document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#0e3330] to-[#08201e] border border-[#0e3330] hover:border-amber-400/50 transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#041413]">
                <img
                  src="/src/assets/images/category_keno.jpg"
                  alt="Table & Keno"
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white mb-1.5">Table &amp; Keno</h3>
                  <p className="text-xs text-[#9bbdb6] leading-relaxed">
                    Pick your numbers, roll dice, and challenge the house in real-money card and keno tables.
                  </p>
                </div>
                <span className="mt-4 text-xs font-bold text-amber-400 flex items-center gap-1">
                  Explore table arcade →
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Start Playing in 3 Steps */}
        <section className="space-y-5 pt-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight text-center">
            Start Playing in 3 Simple Steps
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] text-center space-y-2">
              <span className="w-9 h-9 rounded-full bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-sm flex items-center justify-center mx-auto">
                1
              </span>
              <h3 className="text-base font-bold text-white">Get the Free App</h3>
              <p className="text-xs text-[#9bbdb6]">
                Open Social Spin on your smartphone and tap "Add to Home Screen" for instant PWA access.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] text-center space-y-2">
              <span className="w-9 h-9 rounded-full bg-[#f76707] text-white font-extrabold text-sm flex items-center justify-center mx-auto">
                2
              </span>
              <h3 className="text-base font-bold text-white">Create Your Free Account</h3>
              <p className="text-xs text-[#9bbdb6]">
                Sign up free in under 60 seconds and receive 1,000 complimentary starting points.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] text-center space-y-2">
              <span className="w-9 h-9 rounded-full bg-emerald-400 text-[#041413] font-extrabold text-sm flex items-center justify-center mx-auto">
                3
              </span>
              <h3 className="text-base font-bold text-white">Pick a Game &amp; Play</h3>
              <p className="text-xs text-[#9bbdb6]">
                Choose fish hunter, neon reels, or keno and climb the community leaderboard ranks!
              </p>
            </div>
          </div>
        </section>

        {/* 9. 24/7 Support Banner */}
        <section className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#0e3330] to-[#08201e] border border-[#ff5d73]/40 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              Questions? Our Concierge Team is Online 24/7.
            </h2>
            <p className="text-xs text-[#9bbdb6]">
              Message our real support agents directly — an instant live response arrives right in the chat.
            </p>
          </div>
          <button
            onClick={onOpenSupportChat}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all shrink-0 flex items-center gap-2"
          >
            <span>💬</span>
            <span>Open Support Chat</span>
          </button>
        </section>

        {/* 10. FAQ Section */}
        <section className="space-y-4 pt-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight text-center">
            Frequently Asked Questions
          </h2>

          <div className="max-w-3xl mx-auto space-y-3">
            {[
              {
                q: 'How does Social Spin work?',
                a: 'Creating an account is 100% free! Once registered, you can deposit, play real-money fish games, slots, and table games, and cash out your winnings securely anytime.',
              },
              {
                q: 'How do I add Social Spin to my mobile home screen?',
                a: 'Open Social Spin in Safari (iOS) and tap the Share button -> "Add to Home Screen", or in Chrome (Android) tap the 3-dots menu -> "Install App" or "Add to Home screen".',
              },
              {
                q: 'What are Player Tiers and how do I rank up?',
                a: 'You progress from Bronze to Silver, Gold, Platinum and Diamond by playing games, claiming daily bonuses, and referring friends. Higher tiers unlock points multipliers and VIP avatars!',
              },
              {
                q: 'Can I win real money or cash out?',
                a: 'Yes! Social Spin features real-money games where your winnings can be cashed out directly. Contact our 24/7 concierge support in the chat or use the cashier to request your cashout anytime.',
              },
              {
                q: 'Who is eligible to register?',
                a: 'Social Spin is intended exclusively for adults aged 18 and older. Responsible gaming is encouraged.',
              },
            ].map((faq, i) => (
              <details
                key={i}
                className="group p-4 rounded-xl bg-[#08201e] border border-[#0e3330] text-xs transition-colors open:border-[#ff5d73]/40"
              >
                <summary className="font-bold text-white cursor-pointer list-none flex items-center justify-between">
                  <span>{faq.q}</span>
                  <ChevronDown className="w-4 h-4 text-[#9bbdb6] group-open:rotate-180 transition-transform" />
                </summary>
                <p className="mt-3 text-[#9bbdb6] leading-relaxed border-t border-[#0e3330]/60 pt-3">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
