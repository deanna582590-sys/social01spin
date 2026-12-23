import React from 'react';
import { Trophy, Gift, User, LogIn, LayoutGrid, Sparkles, Menu, X } from 'lucide-react';
import { AvatarDisplay } from '../AvatarDisplay';

interface PublicHeaderProps {
  user: any | null;
  onNavigate: (route: string) => void;
  onOpenLeaderboard: () => void;
  onOpenBonus: () => void;
  currentRoute: string;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  user,
  onNavigate,
  onOpenLeaderboard,
  onOpenBonus,
  currentRoute,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const navLinks = [
    { label: 'Home', path: 'home' },
    { label: 'Games', path: 'games' },
    { label: 'Categories', path: 'categories' },
    { label: 'Leaderboard', path: 'leaderboard' },
    { label: 'About Us', path: 'about' },
    { label: 'Contact', path: 'contact' },
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-[#041413]/90 backdrop-blur-md border-b border-[#0e3330]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 group text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-full overflow-hidden border border-[#ff5d73]/40 shadow-md shadow-[#ff5d73]/20 group-hover:scale-105 transition-transform shrink-0">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <span className="text-base font-black tracking-tight text-white block leading-none">
              SOCIAL <span className="text-[#ff5d73]">SPIN</span>
            </span>
            <span className="text-[9px] font-bold text-[#9bbdb6] tracking-wider uppercase">
              Online Gaming Lounge
            </span>
          </div>
        </button>

        {/* Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-1">
          {navLinks.map((link) => {
            const isActive = currentRoute === link.path;
            return (
              <button
                key={link.path}
                onClick={() => onNavigate(link.path)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'text-[#ff5d73] bg-[#0e3330]'
                    : 'text-slate-300 hover:text-white hover:bg-[#08201e]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenLeaderboard}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-400/50 bg-amber-950/20 text-amber-400 hover:bg-amber-950/40 text-xs font-bold transition-all"
          >
            <span>🏆</span>
            <span>Leaderboard</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onNavigate('dashboard')}
                className="flex items-center gap-2 pl-2 pr-3 py-1 rounded-xl bg-[#08201e] border border-[#0e3330] hover:border-[#ff5d73]/50 transition-all"
              >
                <AvatarDisplay avatarId={user.avatar_url || 'avatar_1'} size="sm" />
                <span className="text-xs font-semibold text-white hidden md:inline">
                  {user.name || user.username}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onNavigate('login')}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-[#0e3330] transition-colors"
              >
                Log In
              </button>
              <button
                onClick={() => onNavigate('register')}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-md shadow-[#ff5d73]/20 transition-all"
              >
                Sign Up Free
              </button>
            </div>
          )}

          {/* Mobile hamburger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#0e3330]"
            aria-label="Toggle mobile menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#041413] border-b border-[#0e3330] px-4 py-3 space-y-1 animate-fade-in">
          {navLinks.map((link) => (
            <button
              key={link.path}
              onClick={() => {
                onNavigate(link.path);
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-slate-200 hover:bg-[#0e3330] hover:text-[#ff5d73]"
            >
              {link.label}
            </button>
          ))}
          {user && (
            <button
              onClick={() => {
                onNavigate('dashboard');
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-[#ff5d73] bg-[#0e3330]/60 flex items-center gap-2"
            >
              <span>🏠 Enter User Dashboard</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
};
