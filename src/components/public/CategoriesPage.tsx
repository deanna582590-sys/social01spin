import React from 'react';
import { Shield, Sparkles, Trophy, Users, HelpCircle, Mail, Phone, MessageSquare, ArrowRight } from 'lucide-react';
import { GAMES_CATALOG } from '../../data/gamingData';

export const CategoriesPage: React.FC<{ onNavigate: (route: string) => void }> = ({ onNavigate }) => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10 animate-fade-in">
      <div className="text-center space-y-2">
        <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">Lounge Architecture</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">Game Categories</h1>
        <p className="text-xs text-[#9bbdb6] max-w-xl mx-auto">
          Explore the distinct arcade mechanics powering the Social Spin gaming ecosystem.
        </p>
      </div>

      <div className="space-y-6">
        {/* Category 1: Fish */}
        <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 flex flex-col md:flex-row gap-6 items-center">
          <div className="w-28 h-24 sm:w-40 sm:h-28 rounded-2xl overflow-hidden shrink-0 border border-[#0e3330] bg-[#041413] shadow-lg">
            <img
              src="/src/assets/images/category_fish_games.jpg"
              alt="Fish Games"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2 flex-1">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-white">Fish Games &amp; Sea Boss Arcades</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#ff5d73]/20 text-[#ff5d73] text-xs font-bold">14 Platforms</span>
            </div>
            <p className="text-xs text-[#9bbdb6] leading-relaxed">
              Real-time multi-player arcade shooting where up to 4 players simultaneously aim precision laser turrets at swimming aquatic targets. Defeat fire dragons, electrical stingrays, golden turtles, and kraken bosses to trigger massive combo point multipliers.
            </p>
            <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-semibold text-slate-300">
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Dragon Fury</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Juwa</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Orion Stars</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Fire Kirin</span>
            </div>
          </div>
          <button
            onClick={() => onNavigate('games')}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold text-xs hover:brightness-110 shrink-0 self-start md:self-center"
          >
            Play Fish Games →
          </button>
        </div>

        {/* Category 2: Slots */}
        <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#f76707]/40 flex flex-col md:flex-row gap-6 items-center">
          <div className="w-28 h-24 sm:w-40 sm:h-28 rounded-2xl overflow-hidden shrink-0 border border-[#0e3330] bg-[#041413] shadow-lg">
            <img
              src="/src/assets/images/category_slots.jpg"
              alt="Cyber Slots"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2 flex-1">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-white">Cyber Slots &amp; Reel Simulators</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#f76707]/20 text-[#f76707] text-xs font-bold">10 Platforms</span>
            </div>
            <p className="text-xs text-[#9bbdb6] leading-relaxed">
              Classic and 5-reel futuristic slot mechanics. Features cascading neon symbols, expanding wilds, free-spin frenzy bonuses, and real cash jackpot payouts that can be cashed out directly.
            </p>
            <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-semibold text-slate-300">
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Mafia City</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Mega Spin</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Cash Frenzy</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Juwa 2.0 Slots</span>
            </div>
          </div>
          <button
            onClick={() => onNavigate('games')}
            className="px-4 py-2 rounded-xl bg-[#f76707] text-white font-bold text-xs hover:brightness-110 shrink-0 self-start md:self-center"
          >
            Play Slots →
          </button>
        </div>

        {/* Category 3: Table & Keno */}
        <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-amber-500/40 flex flex-col md:flex-row gap-6 items-center">
          <div className="w-28 h-24 sm:w-40 sm:h-28 rounded-2xl overflow-hidden shrink-0 border border-[#0e3330] bg-[#041413] shadow-lg">
            <img
              src="/src/assets/images/category_keno.jpg"
              alt="Table & Keno"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2 flex-1">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-white">Table Games &amp; Keno Numbers</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs font-bold">2 Platforms</span>
            </div>
            <p className="text-xs text-[#9bbdb6] leading-relaxed">
              Thrilling card duels including Quantum Blackjack 21 and 80-ball Cosmic Keno draws. Test your probabilities and number luck with rapid rounds, high stakes, and instant cashout payouts.
            </p>
            <div className="flex flex-wrap gap-2 pt-2 text-[11px] font-semibold text-slate-300">
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Ding Ding Table</span>
              <span className="px-2.5 py-1 rounded-md bg-[#041413]">Cosmic 80 Keno</span>
            </div>
          </div>
          <button
            onClick={() => onNavigate('games')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-[#041413] font-bold text-xs hover:brightness-110 shrink-0 self-start md:self-center"
          >
            Play Table Games →
          </button>
        </div>
      </div>
    </div>
  );
};

export const AboutPage: React.FC<{ onNavigate: (route: string) => void }> = ({ onNavigate }) => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8 animate-fade-in text-slate-300 text-xs leading-relaxed">
      <div className="text-center space-y-2">
        <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">Our Gaming Experience</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">About Social Spin</h1>
        <p className="text-xs text-[#9bbdb6]">
          The premier real-money arcade lounge and gaming destination with instant cashouts.
        </p>
      </div>

      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-4">
        <h2 className="text-base font-bold text-white">An Elite Real-Money Arcade &amp; Gaming Hub</h2>
        <p>
          Social Spin was founded with one clear vision: to bring the electrifying thrill, visual splendor, and big cash payouts of arcade fish shooting, classic slots, and keno to players everywhere—offering an authentic, high-octane real-money gaming experience.
        </p>
        <p>
          At Social Spin, you play real-money games and can cash out your winnings quickly and securely. Players climb through five prestigious tiers—from Bronze to Diamond—unlocking higher limits, VIP reload bonuses, and priority fast-track cashouts on our real-time global platform.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl bg-[#08201e] border border-[#0e3330] space-y-2">
          <Shield className="w-6 h-6 text-[#ff5d73]" />
          <h3 className="text-sm font-bold text-white">Real Money &amp; Cashouts</h3>
          <p className="text-[#9bbdb6]">
            Strictly 18+ real-money gaming with fast withdrawals, instant cashouts, and responsible play safeguards.
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[#08201e] border border-[#0e3330] space-y-2">
          <Sparkles className="w-6 h-6 text-[#f76707]" />
          <h3 className="text-sm font-bold text-white">26 Curated Titles</h3>
          <p className="text-[#9bbdb6]">
            From Dragon Fury to Juwa and Orion Stars, we curate top-tier HTML5 and native client experiences.
          </p>
        </div>
        <div className="p-5 rounded-xl bg-[#08201e] border border-[#0e3330] space-y-2">
          <MessageSquare className="w-6 h-6 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">24/7 Concierge Support</h3>
          <p className="text-[#9bbdb6]">
            Real support agents and automated concierge links standing by around the clock for deposits and cashouts.
          </p>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC<{ onOpenChat: () => void }> = ({ onOpenChat }) => {
  const [sent, setSent] = React.useState(false);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8 animate-fade-in">
      <div className="text-center space-y-2">
        <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">Get in Touch</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">Contact Concierge Support</h1>
        <p className="text-xs text-[#9bbdb6]">
          Have questions about game access, tier upgrades, or your referral code? We are here 24/7.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-5 p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-6">
          <h2 className="text-base font-bold text-white">Immediate Live Assistance</h2>
          <p className="text-xs text-[#9bbdb6] leading-relaxed">
            For fastest service, launch our live Support Chat. Real human concierge agents are online 24/7.
          </p>

          <button
            onClick={onOpenChat}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold text-xs hover:brightness-110 shadow-md flex items-center justify-center gap-2"
          >
            <MessageSquare className="w-4 h-4 fill-current" />
            <span>Open 24/7 Support Chat</span>
          </button>

          <div className="pt-4 border-t border-[#0e3330] space-y-3 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-[#ff5d73]" />
              <span>support@your-domain.com</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>Response SLA: Under 3 Minutes</span>
            </div>
          </div>
        </div>

        <div className="md:col-span-7 p-6 rounded-2xl bg-[#08201e] border border-[#0e3330]">
          <h3 className="text-base font-bold text-white mb-4">Send an Enquiry</h3>
          {sent ? (
            <div className="p-6 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs text-center space-y-2">
              <p className="font-bold text-sm">Enquiry Dispatched! ✓</p>
              <p className="text-slate-300">A concierge ticket has been created and our team will reply shortly.</p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alex Morgan"
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="alex@example.com"
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  placeholder="How can our community concierge assist you today?"
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/40 text-white font-bold text-xs transition-all"
              >
                Dispatch Message
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
