import React, { useState } from 'react';
import { X, Sparkles, Gift, Zap, ShieldCheck, Check, Clock, Trophy } from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundEngine } from '../lib/soundEngine';

interface DailyBonusModalProps {
  isOpen: boolean;
  onClose: () => void;
  onClaimPoints: (amount: number, reason: string) => void;
}

export const DailyBonusModal: React.FC<DailyBonusModalProps> = ({
  isOpen,
  onClose,
  onClaimPoints,
}) => {
  const [dailyClaimed, setDailyClaimed] = useState(false);
  const [scratchClaimed, setScratchClaimed] = useState(false);
  const [scratchReward, setScratchReward] = useState<number | null>(null);

  if (!isOpen) return null;

  const handleClaimDaily = () => {
    if (dailyClaimed) return;
    setDailyClaimed(true);
    soundEngine.playWinSound();
    confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
    onClaimPoints(250, 'Daily community login bonus');
  };

  const handleScratch = () => {
    if (scratchClaimed) return;
    const pts = Math.floor(Math.random() * 350) + 150;
    setScratchReward(pts);
    setScratchClaimed(true);
    soundEngine.playWinSound();
    confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
    onClaimPoints(pts, 'Lucky cyber scratch bonus');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#041413] border-b border-[#0e3330]">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">💰</span>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">Free Token &amp; Points Reload</h3>
              <p className="text-[11px] text-[#ff5d73]">Real Money Games • Daily Player Rewards</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content list */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Card 1: Daily Grant */}
          <div className="p-4 rounded-xl bg-[#041413] border border-[#0e3330] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xl shrink-0">
                🎁
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">Daily Community Token Grant</h4>
                <p className="text-xs text-[#9bbdb6]">Claim 250 free achievement points every 24 hours.</p>
              </div>
            </div>
            <button
              onClick={handleClaimDaily}
              disabled={dailyClaimed}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                dailyClaimed
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 cursor-default'
                  : 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white hover:brightness-110 shadow-sm'
              }`}
            >
              {dailyClaimed ? 'Claimed ✓' : 'Claim +250'}
            </button>
          </div>

          {/* Card 2: Mystery Scratch Box */}
          <div className="p-4 rounded-xl bg-[#041413] border border-[#f76707]/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#f76707]/20 text-[#f76707] flex items-center justify-center text-xl shrink-0">
                ⚡
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">Cyber Mystery Scratch Box</h4>
                <p className="text-xs text-[#9bbdb6]">Tap to reveal a mystery bonus boost (150 - 500 PTS).</p>
              </div>
            </div>
            <button
              onClick={handleScratch}
              disabled={scratchClaimed}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                scratchClaimed
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-default'
                  : 'bg-gradient-to-r from-[#f76707] to-[#ff5d73] text-white hover:brightness-110 shadow-sm'
              }`}
            >
              {scratchClaimed ? `+${scratchReward} PTS ✓` : 'Scratch Box'}
            </button>
          </div>

          {/* Card 3: Referral Earn Boost */}
          <div className="p-4 rounded-xl bg-[#041413] border border-[#0e3330] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-500/20 text-[#ff5d73] flex items-center justify-center text-xl shrink-0">
                👥
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">Friend Referral Bonus</h4>
                <p className="text-xs text-[#9bbdb6]">Receive +500 points for every friend who joins with your link.</p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#ff5d73] px-2.5 py-1 rounded bg-[#0e3330]">
              +500 / Friend
            </span>
          </div>

          {/* Compliance notice */}
          <div className="p-3 rounded-xl bg-[#041413]/60 border border-slate-700/50 text-[11px] text-[#9bbdb6] leading-relaxed flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Social Spin offers real-money games with fast payouts and instant cashouts. Players must be 18+ to register and play. Play responsibly.
            </span>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-[#041413] border-t border-[#0e3330] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-[#0e3330] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
