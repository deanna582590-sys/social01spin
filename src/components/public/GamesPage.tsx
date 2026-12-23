import React, { useMemo, useState } from 'react';
import { Play, Search, Filter, Sparkles, Trophy, Users } from 'lucide-react';
import { GAMES_CATALOG, type GameItem } from '../../data/gamingData';
import { useGameTags, resolveTag, TAG_COLORS } from '../../lib/gameTags';
import { soundEngine } from '../../lib/soundEngine';

interface GamesPageProps {
  onPlayGame: (game: GameItem) => void;
  onNavigate: (route: string) => void;
}

export const GamesPage: React.FC<GamesPageProps> = ({ onPlayGame, onNavigate }) => {
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'popular' | 'name'>('popular');
  const gameTags = useGameTags();

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let result = GAMES_CATALOG.filter((g) => {
      const matchCat = selectedCat === 'all' || g.category === selectedCat;
      const matchSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    if (sortBy === 'popular') {
      result = [...result].sort((a, b) => b.activePlayers - a.activePlayers);
    } else {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    }

    return result;
  }, [selectedCat, search, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 animate-fade-in">
      {/* Page Title */}
      <div className="space-y-2 text-center sm:text-left">
        <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">
          Complete Games Catalog
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
          26 Real-Money Arcade Platforms
        </h1>
        <p className="text-xs text-[#9bbdb6] max-w-2xl">
          Dive into our full suite of fish hunters, neon reels, table arcades, and keno. Play for real money with huge jackpots and instant cashouts.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-[#08201e] border border-[#0e3330]">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {[
            { id: 'all', label: 'All 26 Games' },
            { id: 'fish', label: '🐟 Fish Hunter (14)' },
            { id: 'slots', label: '🎰 Cyber Slots (10)' },
            { id: 'table', label: '🃏 Table Games (2)' },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => {
                soundEngine.playClickSound();
                setSelectedCat(cat.id);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                selectedCat === cat.id
                  ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-60">
            <Search className="w-3.5 h-3.5 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search games..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-1.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-slate-200 focus:outline-none focus:border-[#ff5d73]"
          >
            <option value="popular">Most Active</option>
            <option value="name">Alphabetical</option>
          </select>
        </div>
      </div>

      {/* Grid of Games */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {filteredGames.map((game) => (
          <div
            key={game.id}
            onClick={() => {
              soundEngine.playClickSound();
              onPlayGame(game);
            }}
            className="group relative flex flex-col rounded-2xl overflow-hidden bg-gradient-to-b from-[#0e3330] to-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/60 hover:shadow-xl hover:shadow-[#ff5d73]/15 transition-all duration-300 cursor-pointer transform hover:-translate-y-1"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0e3330]">
              <img
                src={game.image}
                alt={game.name}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />

              {(() => {
                    const tag = resolveTag(game, gameTags);
                    return tag ? (
                      <span className={`absolute top-2 left-2 max-w-[70%] truncate px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md ${TAG_COLORS[tag.color].pill}`}>
                        {tag.label}
                      </span>
                    ) : null;
                  })()}

              <div className="absolute inset-0 bg-[#041413]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <span className="w-11 h-11 rounded-full bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white flex items-center justify-center shadow-lg transform scale-75 group-hover:scale-100 transition-transform">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </div>
            </div>

            <div className="p-3 bg-[#041413] border-t border-[#0e3330] flex items-center justify-between">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-[#ff5d73] text-xs">▶</span>
                <span className="text-xs font-bold text-white uppercase tracking-tight truncate">
                  {game.name}
                </span>
              </div>
              <span className="text-[10px] text-[#9bbdb6] shrink-0 font-medium font-mono-num">
                {game.activePlayers} online
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
