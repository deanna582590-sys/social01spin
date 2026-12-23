import React, { useEffect, useRef, useState } from 'react';
import { X, Volume2, VolumeX, Maximize2, Trophy, RotateCcw, Zap, Play, Sparkles, Flame, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundEngine } from '../lib/soundEngine';
import type { GameItem } from '../data/gamingData';

interface PlayableGameModalProps {
  game: GameItem;
  userPoints: number;
  onAwardPoints: (points: number, reason: string) => void;
  onClose: () => void;
  onOpenChatWithGame: (game: GameItem) => void;
}

export const PlayableGameModal: React.FC<PlayableGameModalProps> = ({
  game,
  userPoints,
  onAwardPoints,
  onClose,
  onOpenChatWithGame,
}) => {
  const [activeTab, setActiveTab] = useState<'arcade' | 'info'>('arcade');
  const [gameMode, setGameMode] = useState<'fish' | 'slots' | 'keno' | 'cards'>(
    game.category === 'slots' ? 'slots' : game.category === 'table' ? 'cards' : 'fish'
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl shadow-[#ff5d73]/15 overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#041413] border-b border-[#0e3330]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg overflow-hidden border border-[#ff5d73]/40 shrink-0">
              <img src={game.image} alt={game.name} className="w-full h-full object-cover" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">{game.name}</h3>
                <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-[#f76707] text-white uppercase">
                  {game.statusTag || 'FREE PLAY'}
                </span>
              </div>
              <p className="text-xs text-[#9bbdb6] flex items-center gap-2">
                <span>{game.categoryLabel}</span>
                <span>•</span>
                <span className="text-[#ff5d73] font-medium">{game.activePlayers} active players</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0e3330] border border-[#e8590c]/30 text-xs font-mono-num text-[#ff5d73]">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>{userPoints.toLocaleString()} PTS</span>
            </div>
            <button
              onClick={() => onOpenChatWithGame(game)}
              className="hidden sm:flex items-center gap-1 px-3 py-1 rounded-lg bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/30 text-xs text-slate-200 transition-colors"
            >
              <span>💬 Concierge Link</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Game Simulator Area */}
        <div className="flex-1 overflow-y-auto bg-[#041413] p-4 flex flex-col items-center justify-center min-h-[380px]">
          {gameMode === 'fish' && (
            <FishHunterGame
              gameName={game.name}
              onWin={(pts) => onAwardPoints(pts, `Arcade strike in ${game.name}`)}
            />
          )}

          {gameMode === 'slots' && (
            <NeonSlotsGame
              gameName={game.name}
              onWin={(pts) => onAwardPoints(pts, `Jackpot spin in ${game.name}`)}
            />
          )}

          {gameMode === 'cards' && (
            <CyberBlackjackGame
              gameName={game.name}
              onWin={(pts) => onAwardPoints(pts, `Card showdown victory in ${game.name}`)}
            />
          )}
        </div>

        {/* Footer controls & Mode Switcher */}
        <div className="px-5 py-3 bg-[#08201e] border-t border-[#0e3330] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#9bbdb6]">Arcade Engine:</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#041413] p-1 border border-[#0e3330]">
              <button
                onClick={() => setGameMode('fish')}
                className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                  gameMode === 'fish' ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                🐟 Fish Hunter
              </button>
              <button
                onClick={() => setGameMode('slots')}
                className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                  gameMode === 'slots' ? 'bg-[#f76707] text-white font-bold shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                🎰 Cyber Reel
              </button>
              <button
                onClick={() => setGameMode('cards')}
                className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                  gameMode === 'cards' ? 'bg-[#e8590c] text-white font-bold shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                🃏 21 Clash
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#ff5d73] font-semibold">Real-Money Game • Cashout Available</span>
            <button
              onClick={() => {
                soundEngine.playClickSound();
                onOpenChatWithGame(game);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold hover:brightness-110 transition-all flex items-center gap-1.5"
            >
              <span>Get APK / Client</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// FISH HUNTER INTERACTIVE CANVAS ARCADE MINI-GAME
// ============================================================================

interface FishTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  type: 'minnow' | 'jelly' | 'goldfish' | 'dragon';
  points: number;
  color: string;
  health: number;
}

interface LaserBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const FishHunterGame: React.FC<{ gameName: string; onWin: (pts: number) => void }> = ({
  gameName,
  onWin,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [score, setScore] = useState(0);
  const [combos, setCombos] = useState(0);
  const [lastWin, setLastWin] = useState<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = canvas.parentElement?.clientWidth || 700);
    let height = (canvas.height = 360);

    const fishTypes = [
      { type: 'minnow' as const, size: 16, points: 15, color: '#ff5d73', health: 1 },
      { type: 'jelly' as const, size: 24, points: 30, color: '#f76707', health: 2 },
      { type: 'goldfish' as const, size: 30, points: 75, color: '#eab308', health: 3 },
      { type: 'dragon' as const, size: 48, points: 250, color: '#ef4444', health: 6 },
    ];

    let fishList: FishTarget[] = [];
    let bullets: LaserBullet[] = [];

    const spawnFish = () => {
      if (fishList.length >= 8) return;
      const typeDef = fishTypes[Math.floor(Math.random() * (Math.random() > 0.8 ? 4 : 3))];
      const fromLeft = Math.random() > 0.5;
      fishList.push({
        x: fromLeft ? -40 : width + 40,
        y: Math.random() * (height - 100) + 40,
        vx: (fromLeft ? 1 : -1) * (1.2 + Math.random() * 1.8),
        vy: (Math.random() - 0.5) * 0.8,
        size: typeDef.size,
        type: typeDef.type,
        points: typeDef.points,
        color: typeDef.color,
        health: typeDef.health,
      });
    };

    // Pre-populate fish
    for (let i = 0; i < 6; i++) spawnFish();
    const spawnTimer = setInterval(spawnFish, 1200);

    const handleCanvasClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;

      const cannonX = width / 2;
      const cannonY = height - 15;
      const angle = Math.atan2(clickY - cannonY, clickX - cannonX);

      bullets.push({
        x: cannonX,
        y: cannonY,
        vx: Math.cos(angle) * 14,
        vy: Math.sin(angle) * 14,
      });
      soundEngine.playClickSound();
    };

    canvas.addEventListener('click', handleCanvasClick);

    // Animation Loop
    const render = () => {
      ctx.fillStyle = '#041413';
      ctx.fillRect(0, 0, width, height);

      // Ambient underwater neon grid & bubbles
      ctx.strokeStyle = 'rgba(46, 230, 197, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // Draw and move bullets
      ctx.fillStyle = '#ff5d73';
      ctx.shadowBlur = 10;
      ctx.shadowColor = '#ff5d73';

      for (let b = bullets.length - 1; b >= 0; b--) {
        const bullet = bullets[b];
        bullet.x += bullet.vx;
        bullet.y += bullet.vy;

        ctx.beginPath();
        ctx.arc(bullet.x, bullet.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // Check bullet collisions with fish
        let hit = false;
        for (let f = fishList.length - 1; f >= 0; f--) {
          const fish = fishList[f];
          const dist = Math.hypot(fish.x - bullet.x, fish.y - bullet.y);
          if (dist < fish.size) {
            hit = true;
            fish.health--;
            if (fish.health <= 0) {
              const pts = fish.points;
              setScore((s) => s + pts);
              setCombos((c) => c + 1);
              setLastWin(pts);
              onWin(pts);
              soundEngine.playWinSound();

              if (fish.type === 'dragon') {
                confetti({ particleCount: 40, spread: 60, origin: { y: 0.6 } });
              }

              fishList.splice(f, 1);
            }
            break;
          }
        }

        if (hit || bullet.x < 0 || bullet.x > width || bullet.y < 0) {
          bullets.splice(b, 1);
        }
      }

      // Draw and move fish
      ctx.shadowBlur = 12;
      for (let f = fishList.length - 1; f >= 0; f--) {
        const fish = fishList[f];
        fish.x += fish.vx;
        fish.y += fish.vy;

        ctx.shadowColor = fish.color;
        ctx.fillStyle = fish.color;

        // Simple stylized fish rendering
        ctx.beginPath();
        ctx.ellipse(fish.x, fish.y, fish.size, fish.size * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tail fin
        const tailDir = fish.vx > 0 ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(fish.x + tailDir * fish.size, fish.y);
        ctx.lineTo(fish.x + tailDir * (fish.size + 14), fish.y - 8);
        ctx.lineTo(fish.x + tailDir * (fish.size + 14), fish.y + 8);
        ctx.closePath();
        ctx.fill();

        // Label points on fish
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 9px Outfit, sans-serif';
        ctx.fillText(`+${fish.points}`, fish.x - 8, fish.y + 3);

        if (fish.x < -80 || fish.x > width + 80) {
          fishList.splice(f, 1);
        }
      }

      // Draw Cannon Base at bottom center
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#e8590c';
      ctx.fillStyle = '#0e3330';
      ctx.beginPath();
      ctx.arc(width / 2, height, 34, Math.PI, 0, false);
      ctx.fill();
      ctx.strokeStyle = '#ff5d73';
      ctx.lineWidth = 3;
      ctx.stroke();

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      clearInterval(spawnTimer);
      canvas.removeEventListener('click', handleCanvasClick);
    };
  }, [onWin]);

  return (
    <div className="w-full flex flex-col items-center">
      <div className="w-full flex items-center justify-between mb-2 px-2">
        <div className="flex items-center gap-3">
          <span className="text-xs text-[#9bbdb6]">Tap screen to aim laser cannon</span>
          {lastWin && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold animate-bounce">
              +{lastWin} PTS!
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-[#ff5d73] font-mono-num font-bold">Arcade Score: {score}</span>
          <span className="text-amber-400 font-mono-num font-bold">Streak: x{combos}</span>
        </div>
      </div>

      <div className="w-full border border-[#0e3330] rounded-xl overflow-hidden relative shadow-inner cursor-crosshair">
        <canvas ref={canvasRef} className="w-full block" />
        <div className="absolute top-2 left-2 pointer-events-none px-2.5 py-1 rounded-md bg-[#041413]/80 backdrop-blur-sm border border-[#0e3330] text-[11px] text-[#ff5d73]">
          🎯 Click to fire
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// NEON CYBER SLOTS MINI-GAME
// ============================================================================

const SYMBOLS = [
  { char: '7️⃣', name: 'Lucky 7', multiplier: 25 },
  { char: '💎', name: 'Diamond', multiplier: 15 },
  { char: '⚡', name: 'Lightning', multiplier: 10 },
  { char: '🍒', name: 'Cherry', multiplier: 5 },
  { char: '🔔', name: 'Neon Bell', multiplier: 4 },
  { char: '🍀', name: 'Clover', multiplier: 3 },
];

const NeonSlotsGame: React.FC<{ gameName: string; onWin: (pts: number) => void }> = ({
  gameName,
  onWin,
}) => {
  const [reels, setReels] = useState(['7️⃣', '💎', '7️⃣']);
  const [spinning, setSpinning] = useState(false);
  const [betPoints, setBetPoints] = useState(20);
  const [winMessage, setWinMessage] = useState<string | null>(null);

  const handleSpin = () => {
    if (spinning) return;
    setSpinning(true);
    setWinMessage(null);
    soundEngine.playClickSound();

    let spinCount = 0;
    const interval = setInterval(() => {
      setReels([
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
        SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
      ]);
      spinCount++;

      if (spinCount > 15) {
        clearInterval(interval);
        // Determine final outcome with generous community winning odds
        const roll = Math.random();
        let final: string[];
        if (roll > 0.6) {
          // 3 of a kind jackpot!
          const sym = SYMBOLS[Math.floor(Math.random() * (roll > 0.9 ? 2 : SYMBOLS.length))];
          final = [sym.char, sym.char, sym.char];
        } else if (roll > 0.3) {
          // 2 matching symbols
          const sym = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
          const other = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
          final = [sym.char, sym.char, other.char];
        } else {
          final = [
            SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
            SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
            SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)].char,
          ];
        }

        setReels(final);
        setSpinning(false);

        // Check payout
        if (final[0] === final[1] && final[1] === final[2]) {
          const matchSym = SYMBOLS.find((s) => s.char === final[0]) || SYMBOLS[0];
          const won = betPoints * matchSym.multiplier;
          setWinMessage(`💥 TRIPLE JACKPOT! You won +${won} PTS!`);
          soundEngine.playWinSound();
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
          onWin(won);
        } else if (final[0] === final[1] || final[1] === final[2] || final[0] === final[2]) {
          const won = Math.round(betPoints * 1.5);
          setWinMessage(`✨ Dual Match! +${won} PTS!`);
          soundEngine.playWinSound();
          onWin(won);
        } else {
          setWinMessage(`Nice spin! Spin again for triple match bonus.`);
        }
      }
    }, 70);
  };

  return (
    <div className="flex flex-col items-center justify-center p-6 w-full max-w-md">
      <div className="w-full p-6 rounded-2xl bg-gradient-to-b from-[#0e3330] to-[#08201e] border-2 border-[#f76707]/50 shadow-xl shadow-[#f76707]/20 text-center">
        <h4 className="text-sm font-bold text-[#ff5d73] uppercase tracking-wider mb-4">
          Neon Cyber Reel Simulator
        </h4>

        {/* Reels container */}
        <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#041413] border border-[#0e3330] shadow-inner mb-4">
          {reels.map((char, i) => (
            <div
              key={i}
              className={`h-24 flex items-center justify-center text-4xl rounded-xl bg-gradient-to-b from-[#08201e] to-[#0e3330] border border-[#ff5d73]/30 select-none ${
                spinning ? 'animate-pulse' : ''
              }`}
            >
              <span className="transform transition-transform hover:scale-110">{char}</span>
            </div>
          ))}
        </div>

        {winMessage && (
          <p className="text-sm font-bold text-amber-300 mb-3 animate-fade-in">{winMessage}</p>
        )}

        {/* Spin Button */}
        <button
          onClick={handleSpin}
          disabled={spinning}
          className={`w-full py-3 rounded-xl font-extrabold text-base tracking-wide uppercase transition-all shadow-lg ${
            spinning
              ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
              : 'bg-gradient-to-r from-[#f76707] via-[#ff5d73] to-[#e8590c] text-white hover:brightness-110 shadow-[#ff5d73]/20 active:scale-95'
          }`}
        >
          {spinning ? 'Spinning Reels...' : '⚡ SPIN FREE REEL'}
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// CYBER BLACKJACK 21 MINI-GAME
// ============================================================================

const CyberBlackjackGame: React.FC<{ gameName: string; onWin: (pts: number) => void }> = ({
  gameName,
  onWin,
}) => {
  const [playerScore, setPlayerScore] = useState(18);
  const [dealerScore, setDealerScore] = useState(17);
  const [gameState, setGameState] = useState<'playing' | 'won' | 'lost' | 'push'>('playing');
  const [roundPoints, setRoundPoints] = useState(50);

  const handleHit = () => {
    soundEngine.playClickSound();
    const draw = Math.floor(Math.random() * 10) + 1;
    const newScore = playerScore + draw;
    setPlayerScore(newScore);

    if (newScore > 21) {
      setGameState('lost');
    }
  };

  const handleStand = () => {
    soundEngine.playClickSound();
    let dScore = dealerScore;
    while (dScore < 17) {
      dScore += Math.floor(Math.random() * 10) + 1;
    }
    setDealerScore(dScore);

    if (dScore > 21 || playerScore > dScore) {
      setGameState('won');
      soundEngine.playWinSound();
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
      onWin(roundPoints * 2);
    } else if (playerScore === dScore) {
      setGameState('push');
      onWin(roundPoints);
    } else {
      setGameState('lost');
    }
  };

  const handleNewRound = () => {
    setPlayerScore(Math.floor(Math.random() * 6) + 14);
    setDealerScore(Math.floor(Math.random() * 7) + 12);
    setGameState('playing');
  };

  return (
    <div className="flex flex-col items-center justify-center p-6 w-full max-w-md">
      <div className="w-full p-6 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 text-center">
        <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-5">
          Quantum 21 Card Table
        </h4>

        {/* Dealer Area */}
        <div className="mb-4 p-3 rounded-xl bg-[#041413] border border-[#0e3330]">
          <span className="text-xs text-[#9bbdb6]">Dealer's Hand:</span>
          <p className="text-2xl font-bold font-mono-num text-amber-400">
            {gameState === 'playing' ? '?' : dealerScore}
          </p>
        </div>

        {/* Player Area */}
        <div className="mb-5 p-3 rounded-xl bg-[#041413] border border-[#0e3330]">
          <span className="text-xs text-[#9bbdb6]">Your Hand:</span>
          <p className="text-3xl font-extrabold font-mono-num text-[#ff5d73]">{playerScore}</p>
        </div>

        {gameState === 'won' && (
          <p className="text-emerald-400 font-bold mb-3">🏆 You Beat The Dealer! +{roundPoints * 2} PTS</p>
        )}
        {gameState === 'lost' && (
          <p className="text-red-400 font-bold mb-3">Bust or Dealer Won. Try again!</p>
        )}
        {gameState === 'push' && (
          <p className="text-amber-400 font-bold mb-3">Push / Tie! Points Returned.</p>
        )}

        {gameState === 'playing' ? (
          <div className="flex items-center gap-3">
            <button
              onClick={handleHit}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold hover:brightness-110"
            >
              HIT CARD
            </button>
            <button
              onClick={handleStand}
              className="flex-1 py-2.5 rounded-xl bg-[#f76707] text-white font-bold hover:brightness-110"
            >
              STAND
            </button>
          </div>
        ) : (
          <button
            onClick={handleNewRound}
            className="w-full py-2.5 rounded-xl bg-[#e8590c] text-[#041413] font-bold hover:brightness-110"
          >
            NEXT HAND
          </button>
        )}
      </div>
    </div>
  );
};
