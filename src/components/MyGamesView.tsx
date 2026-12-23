import React, { useMemo } from 'react';
import { Heart } from 'lucide-react';
import { GAMES_CATALOG, type GameItem } from '../data/gamingData';
import { soundEngine } from '../lib/soundEngine';
import { useFavorites } from '../lib/favorites';

interface MyGamesViewProps {
  onPlayGame: (game: GameItem) => void;
  onBrowseGames: () => void;
}

export const MyGamesView: React.FC<MyGamesViewProps> = ({ onPlayGame, onBrowseGames }) => {
  const { slugs, loading, error, toggleFavorite } = useFavorites();

  const games = useMemo(
    () => slugs.map((s) => GAMES_CATALOG.find((g) => g.slug === s)).filter((g): g is GameItem => Boolean(g)),
    [slugs]
  );

  return (
    <div className="space-y-4 animate-fade-in max-w-3xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-white tracking-tight">My Games</h2>
        <p className="text-xs text-[#9bbdb6] mt-1">Your favourite games, all in one place. Tap the heart on any game to add or remove it.</p>
      </div>

      {error && <p className="text-[11px] text-red-400">{error}</p>}

      {loading ? (
        <p className="py-10 text-center text-xs text-[#9bbdb6]">Loading your games...</p>
      ) : games.length === 0 ? (
        <div className="rounded-2xl border border-[#0e3330] bg-[#08201e] p-8 text-center space-y-3">
          <Heart className="w-8 h-8 mx-auto text-[#ff5d73]" />
          <p className="text-sm font-bold text-white">No favourite games yet</p>
          <p className="text-xs text-[#9bbdb6]">Tap the heart on a game to save it here.</p>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              onBrowseGames();
            }}
            className="px-4 py-2 rounded-xl bg-[#ff5d73] text-[#041413] text-xs font-black cursor-pointer"
          >
            Browse games
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {games.map((g) => (
            <div key={g.id} className="relative">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClickSound();
                  onPlayGame(g);
                }}
                className="group w-full rounded-xl overflow-hidden border border-[#1b635c] bg-[#08201e] text-left hover:border-[#ff5d73]/70 transition-colors cursor-pointer"
              >
                <div className="relative aspect-square bg-[#041413] overflow-hidden">
                  <img src={g.image} alt={g.name} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div>
                <div className="px-2 py-2 flex items-center gap-1 bg-[#07332f] border-t border-[#0e3330]">
                  <span className="text-[#ff5d73] text-[8px]">▶</span>
                  <span className="text-[9px] sm:text-[10px] font-extrabold text-white uppercase truncate">{g.name}</span>
                </div>
              </button>
              <button
                type="button"
                aria-label={`Remove ${g.name} from My Games`}
                onClick={() => {
                  soundEngine.playClickSound();
                  void toggleFavorite(g.slug);
                }}
                className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-[#041413]/75 backdrop-blur flex items-center justify-center cursor-pointer hover:scale-110 transition-transform"
              >
                <Heart className="w-4 h-4 fill-[#ff5d73] text-[#ff5d73]" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
