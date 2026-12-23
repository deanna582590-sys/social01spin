import React from 'react';
import { Shield, Smartphone, Apple } from 'lucide-react';

interface PublicFooterProps {
  onNavigate: (route: string) => void;
}

export const PublicFooter: React.FC<PublicFooterProps> = ({ onNavigate }) => {
  return (
    <footer className="bg-[#041a18] border-t border-[#0e3330] pt-12 pb-8 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-col items-center text-center space-y-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden border border-[#ff5d73]/40 shadow-sm shrink-0">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-base font-black tracking-tight text-white">
            SOCIAL <span className="text-[#ff5d73]">SPIN</span>
          </span>
        </div>

        {/* Navigation row */}
        <nav className="flex flex-wrap justify-center gap-6 text-xs text-[#9bbdb6]">
          <button onClick={() => onNavigate('home')} className="hover:text-white transition-colors">
            Home
          </button>
          <button onClick={() => onNavigate('games')} className="hover:text-white transition-colors">
            Games
          </button>
          <button onClick={() => onNavigate('leaderboard')} className="hover:text-white transition-colors">
            Leaderboard
          </button>
          <button onClick={() => onNavigate('about')} className="hover:text-white transition-colors">
            About Us
          </button>
          <button onClick={() => onNavigate('contact')} className="hover:text-white transition-colors">
            Support
          </button>
          <button onClick={() => onNavigate('terms')} className="hover:text-white transition-colors">
            Terms & Conditions
          </button>
          <button onClick={() => onNavigate('privacy')} className="hover:text-white transition-colors">
            Privacy Policy
          </button>
        </nav>

        {/* PWA App Badges (matching reference HTML) */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => alert('To install on Android: Tap your browser menu (⋮) and select "Add to Home screen" or "Install App".')}
            className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/40 text-left transition-all"
          >
            <Smartphone className="w-5 h-5 text-emerald-400" />
            <div>
              <span className="block text-[9px] uppercase tracking-wider text-[#9bbdb6]">Get it for</span>
              <span className="text-xs font-bold text-white">Android PWA</span>
            </div>
          </button>

          <button
            onClick={() => alert('To install on iPhone/iPad: Tap the Share button (⎋) in Safari and choose "Add to Home Screen".')}
            className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/40 text-left transition-all"
          >
            <Apple className="w-5 h-5 text-white" />
            <div>
              <span className="block text-[9px] uppercase tracking-wider text-[#9bbdb6]">Download for</span>
              <span className="text-xs font-bold text-white">iPhone iOS</span>
            </div>
          </button>
        </div>

        {/* Legal Disclaimer */}
        <div className="max-w-2xl text-[11px] text-[#9bbdb6] leading-relaxed pt-2">
          <span className="inline-block px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 font-extrabold text-[10px] mr-2">
            18+
          </span>
          Social Spin offers real-money gaming where players can play, win, and cash out real funds. 18+ only. Play responsibly.
        </div>

        <p className="text-[11px] text-slate-500">
          © 2026 Social Spin. All rights reserved.
        </p>
      </div>
    </footer>
  );
};
