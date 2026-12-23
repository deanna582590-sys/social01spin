import React from 'react';
import { Award, Check, Sparkles, Trophy, Zap, Shield, ChevronRight } from 'lucide-react';
import { PLAYER_TIERS } from '../data/gamingData';

interface PlayerTiersViewProps {
  currentPoints: number;
  currentTier: string;
  onOpenBonusModal: () => void;
}

export const PlayerTiersView: React.FC<PlayerTiersViewProps> = ({
  currentPoints,
  currentTier,
  onOpenBonusModal,
}) => {
  // Calculate next tier target
  const tierOrder = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
  const currentIdx = tierOrder.indexOf(currentTier);
  const nextTierInfo = currentIdx < tierOrder.length - 1 ? PLAYER_TIERS[currentIdx + 1] : null;

  const currentTierInfo = PLAYER_TIERS.find((t) => t.tier === currentTier) || PLAYER_TIERS[0];
  const progressPercent = nextTierInfo
    ? Math.min(100, Math.round(((currentPoints - currentTierInfo.minPoints) / (nextTierInfo.minPoints - currentTierInfo.minPoints)) * 100))
    : 100;

  return (
    <div className="space-y-6 max-w-5xl animate-fade-in">
      {/* Hero Tier Progress Card */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#08201e] via-[#0e3330] to-[#08201e] border border-[#ff5d73]/40 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-[#ff5d73]/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="text-3xl">{currentTierInfo.icon}</span>
              <div>
                <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">Current Status</span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {currentTier} Tier Member
                </h2>
              </div>
            </div>
            <p className="text-xs text-[#9bbdb6] max-w-lg">
              You are currently enjoying a <b className="text-[#ff5d73]">{currentTierInfo.multiplier}x point multiplier</b> on all community arcade games and tournaments.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="p-4 rounded-xl bg-[#041413]/80 border border-[#0e3330] text-center min-w-[140px]">
              <span className="text-xs text-[#9bbdb6]">Total Points</span>
              <p className="text-2xl font-black font-mono-num text-[#ff5d73]">{currentPoints.toLocaleString()}</p>
            </div>
          </div>
        </div>

        {/* Progress bar to next tier */}
        {nextTierInfo && (
          <div className="mt-6 pt-6 border-t border-[#0e3330]/80 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-white">Progress to {nextTierInfo.name} Tier</span>
              <span className="text-[#ff5d73] font-mono-num">{progressPercent}% ({nextTierInfo.minPoints - currentPoints} PTS needed)</span>
            </div>
            <div className="w-full h-3 rounded-full bg-[#041413] overflow-hidden p-0.5 border border-[#0e3330]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#e8590c] via-[#ff5d73] to-[#f76707] transition-all duration-500 shadow-sm"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Tiers Breakdown Grid */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white tracking-tight">Tier Hierarchy & VIP Perks</h3>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {PLAYER_TIERS.map((tier) => {
            const isCurrent = tier.tier === currentTier;
            return (
              <div
                key={tier.tier}
                className={`rounded-2xl p-5 border flex flex-col justify-between transition-all ${
                  isCurrent
                    ? 'bg-[#0e3330] border-[#ff5d73] shadow-lg shadow-[#ff5d73]/20 ring-1 ring-[#ff5d73]'
                    : 'bg-[#08201e] border-[#0e3330] hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-2xl">{tier.icon}</span>
                    <span className="text-xs font-mono-num font-bold text-[#ff5d73]">
                      {tier.multiplier}x Boost
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-white">{tier.name}</h4>
                  <p className="text-xs text-[#9bbdb6] font-mono-num mb-4">
                    {tier.minPoints === 0 ? 'Starting tier' : `${tier.minPoints.toLocaleString()}+ PTS`}
                  </p>

                  <ul className="space-y-2 text-[11px] text-slate-300">
                    {tier.perks.map((perk, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-[#ff5d73] shrink-0 mt-0.5" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-3 border-t border-[#0e3330]/60">
                  {isCurrent ? (
                    <span className="w-full block py-1.5 rounded-lg bg-[#ff5d73]/20 border border-[#ff5d73]/40 text-[#ff5d73] text-center text-[11px] font-bold">
                      Current Tier
                    </span>
                  ) : currentPoints >= tier.minPoints ? (
                    <span className="w-full block py-1.5 text-emerald-400 text-center text-[11px] font-semibold">
                      Unlocked ✓
                    </span>
                  ) : (
                    <span className="w-full block py-1.5 text-[#9bbdb6] text-center text-[11px]">
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
