import React, { useState } from 'react';
import {
  Home,
  MessageSquare,
  Bell,
  Gift,
  Trophy,
  Award,
  User,
  Globe,
  FileText,
  Lock,
  LogOut,
  Smartphone,
  Volume2,
  VolumeX,
  Music,
  Play,
  Pause,
  ShoppingCart,
  Menu,
  X,
  Coins,
  ChevronDown,
  Camera,
  Key,
  Gamepad2,
} from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { soundEngine } from '../lib/soundEngine';

export type DashboardTab =
  | 'overview'
  | 'chat'
  | 'notifications'
  | 'refer'
  | 'mygames'
  | 'leaderboard'
  | 'profile'
  | 'operator'
  | 'terms'
  | 'privacy';

interface DashboardLayoutProps {
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    avatarUrl: string;
    tier: string;
    points: number;
    referralCode: string;
  };
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  onLogout: () => void;
  onOpenBonusModal: () => void;
  onOpenDepositModal?: () => void;
  onOpenLeaderboardModal: () => void;
  onOpenAvatarModal: () => void;
  onNavigatePublic: (route: string) => void;
  unreadChatCount?: number;
  unreadNotificationCount?: number;
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  onOpenBonusModal,
  onOpenDepositModal,
  onOpenLeaderboardModal,
  onOpenAvatarModal,
  onNavigatePublic,
  unreadChatCount = 0,
  unreadNotificationCount = 6,
  children,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [soundMenuOpen, setSoundMenuOpen] = useState(false);

  // Audio states synced with SoundEngine
  const [isMusicOn, setIsMusicOn] = useState(soundEngine.getIsMusicPlaying());
  const [isMuted, setIsMuted] = useState(soundEngine.getIsMuted());
  const [volume, setVolume] = useState(Math.round(soundEngine.getVolume() * 100));

  React.useEffect(() => {
    const unsub = soundEngine.subscribe(() => {
      setIsMusicOn(soundEngine.getIsMusicPlaying());
      setIsMuted(soundEngine.getIsMuted());
      setVolume(Math.round(soundEngine.getVolume() * 100));
    });
    return unsub;
  }, []);

  const toggleMusic = () => {
    soundEngine.playClickSound();
    const nextState = soundEngine.toggleMusic();
    setIsMusicOn(nextState);
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundEngine.setMuted(next);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    soundEngine.setVolume(val / 100);
    if (isMuted && val > 0) {
      setIsMuted(false);
      soundEngine.setMuted(false);
    }
  };

  const navItems = [
    { id: 'overview' as const, label: 'Dashboard', icon: '🏠' },
    { id: 'chat' as const, label: 'Support chat', icon: '💬', badge: unreadChatCount },
    { id: 'notifications' as const, label: 'Notifications', icon: '🔔', badge: unreadNotificationCount, badgeRed: true },
    { id: 'refer' as const, label: 'Refer & earn', icon: '🎁' },
    { id: 'mygames' as const, label: 'My games', icon: '❤️' },
    { id: 'leaderboard' as const, label: 'Leaderboard', icon: '🏆' },
    { id: 'profile' as const, label: 'My profile', icon: '👤' },
  ];

  return (
    <div className="min-h-screen bg-[#041413] text-white flex flex-col antialiased">
      <div className="flex-1 flex overflow-hidden">
        {/* ========================================================
            1. LEFT SIDEBAR (matching reference screenshots exactly)
            ======================================================== */}
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden animate-fade-in"
          />
        )}

        <aside
          className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#072a27] border-r border-[#0e3330] flex flex-col justify-between transition-transform duration-300 ease-in-out ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Top Brand Logo */}
          <div className="p-4 border-b border-[#0e3330] flex items-center justify-between">
            <button
              onClick={() => onSelectTab('overview')}
              className="flex items-center gap-3 text-left group cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full overflow-hidden border border-[#ff5d73]/40 shadow-md shadow-[#ff5d73]/20 group-hover:scale-105 transition-transform shrink-0">
                <img
                  src="/logo.svg"
                  alt="Social Spin"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <span className="text-sm font-black tracking-tight text-white block leading-tight">
                  SOCIAL <span className="text-[#ff5d73]">SPIN</span>
                </span>
                <span className="text-[9px] font-bold text-[#9bbdb6] tracking-wider uppercase">
                  Arcade Lounge
                </span>
              </div>
            </button>

            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Links Scroll Area */}
          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
            <div>
              <span className="px-3 text-xs font-black uppercase tracking-wider text-[#ff5d73]">
                MY ACCOUNT
              </span>
              <nav className="mt-3 space-y-1.5">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        soundEngine.playClickSound();
                        onSelectTab(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-lg shadow-[#ff5d73]/25 font-black'
                          : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={`w-7 h-7 rounded-xl flex items-center justify-center text-sm ${isActive ? 'bg-[#041413]/15' : 'bg-[#041413]/60 border border-[#0e3330]'}`}>
                          {item.icon}
                        </span>
                        <span className="tracking-wide">{item.label}</span>
                      </div>
                      {item.badge && item.badge > 0 ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            item.badgeRed
                              ? 'bg-red-500 text-white'
                              : 'bg-[#041413] text-[#ff5d73]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                <button
                  onClick={() => onNavigatePublic('home')}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-slate-300 hover:text-white hover:bg-[#0e3330] transition-all cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-xl bg-[#041413]/60 border border-[#0e3330] flex items-center justify-center text-sm">
                    🏠
                  </span>
                  <span className="tracking-wide">View site</span>
                </button>
              </nav>
            </div>

            <div>
              <span className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#9bbdb6]">
                Legal
              </span>
              <nav className="mt-2 space-y-1">
                <button
                  onClick={() => {
                    onSelectTab('terms');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'terms'
                      ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                  }`}
                >
                  <span className="text-base">📄</span>
                  <span>Terms &amp; Conditions</span>
                </button>

                <button
                  onClick={() => {
                    onSelectTab('privacy');
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'privacy'
                      ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-[#0e3330]'
                  }`}
                >
                  <span className="text-base">🔒</span>
                  <span>Privacy Policy</span>
                </button>
              </nav>
            </div>

            {/* Quick Actions in Sidebar */}
            <div className="pt-2 border-t border-[#0e3330] space-y-2">
              <button
                onClick={() => alert('To install: Use "Add to Home screen" from your browser settings!')}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs font-semibold text-[#ff5d73] hover:border-[#ff5d73]/40 transition-colors"
              >
                <span className="text-base">📲</span>
                <span>Get the app</span>
              </button>

              <button
                onClick={() => setSoundMenuOpen(!soundMenuOpen)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs font-semibold text-slate-300 hover:text-white transition-colors"
              >
                <div className="flex items-center gap-2">
                  {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-[#ff5d73]" />}
                  <span>Message sound</span>
                </div>
                <span className="text-[10px] text-[#9bbdb6]">{isMuted ? 'Muted' : `${volume}%`}</span>
              </button>

              {soundMenuOpen && (
                <div className="p-3 rounded-xl bg-[#041413] border border-[#ff5d73]/30 space-y-3 animate-fade-in text-xs">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMuted}
                      onChange={toggleMute}
                      className="rounded bg-[#08201e] border-[#0e3330] text-[#ff5d73] focus:ring-0"
                    />
                    <span>Mute message sound</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={volume}
                      onChange={handleVolumeChange}
                      className="w-full accent-[#ff5d73] h-1.5 bg-[#0e3330] rounded-lg cursor-pointer"
                    />
                    <Volume2 className="w-3.5 h-3.5 text-[#ff5d73]" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* User Info Footer in Sidebar (sidebar footer) */}
          <div className="p-3 bg-[#041413] border-t border-[#0e3330] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarDisplay avatarId={user.avatarUrl} size="md" />
              <div className="truncate">
                <strong className="block text-xs font-bold text-white truncate">{user.fullName}</strong>
                <span className="block text-[10px] text-[#9bbdb6] truncate">{user.email}</span>
              </div>
            </div>
            <button
              onClick={onLogout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-[#0e3330] transition-colors shrink-0"
              title="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </aside>

        {/* ========================================================
            2. MAIN CONTENT AREA WITH TOP USERBAR
            ======================================================== */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          {/* Top Userbar Header (matching reference screenshot) */}
          <header className="sticky top-0 z-30 h-16 bg-[#041413]/95 backdrop-blur-md border-b border-[rgba(232,89,12,0.3)] px-2.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="hidden p-2 rounded-xl bg-[#08201e] border border-[#0e3330] text-slate-300 hover:text-white cursor-pointer"
                aria-label="Open sidebar"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Brand Logo in Top Header */}
              <button
                onClick={() => onSelectTab('overview')}
                className="flex items-center gap-2.5 cursor-pointer text-left"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden border border-[#ff5d73]/50 shadow-md shadow-[#ff5d73]/20 shrink-0">
                  <img
                    src="/logo.svg"
                    alt="Social Spin"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="hidden sm:block leading-tight">
                  <span className="text-sm font-black tracking-tight text-white block">
                    SOCIAL <span className="text-[#ff5d73]">SPIN</span>
                  </span>
                  <span className="text-[10px] text-[#ff5d73] font-bold">
                    Player dashboard
                  </span>
                </div>
              </button>
            </div>

            {/* Header Right Actions */}
            <div className="flex items-center gap-1.5 sm:gap-3">
              {/* Elegant Background Music Player Controls */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#08201e] border border-[#0e3330] text-xs">
                <button
                  type="button"
                  onClick={toggleMusic}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:text-white cursor-pointer transition-colors"
                  title={isMusicOn ? 'Pause background music' : 'Play background music (Rock Loop)'}
                >
                  {isMusicOn ? (
                    <Pause className="w-3.5 h-3.5 text-[#ff5d73] fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-slate-300 fill-current" />
                  )}
                  <span className="hidden xl:inline text-[11px] font-bold text-slate-300">
                    {isMusicOn ? 'Rock Loop' : 'Music'}
                  </span>
                  {isMusicOn && (
                    <span className="flex gap-0.5 items-end h-3">
                      <span className="w-0.5 h-2 bg-[#ff5d73] animate-pulse"></span>
                      <span className="w-0.5 h-3.5 bg-[#ff5d73] animate-pulse delay-75"></span>
                      <span className="w-0.5 h-1.5 bg-[#ff5d73] animate-pulse delay-150"></span>
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  className="hidden sm:block p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                  title={isMuted ? 'Unmute music' : 'Mute music'}
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-red-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#ff5d73]" />
                  )}
                </button>

                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={volume}
                  onChange={handleVolumeChange}
                  className="hidden md:inline-block w-14 h-1 accent-[#ff5d73] bg-[#0e3330] rounded-lg cursor-pointer"
                  title={`Music Volume: ${volume}%`}
                  aria-label="Volume slider"
                />
              </div>

              {/* 💰 DEPOSIT button (gold gradient) */}
              <button
                onClick={onOpenDepositModal ?? onOpenBonusModal}
                className="btn-gold flex items-center gap-1.5 px-4 py-1.5 rounded-full font-black text-xs tracking-wider uppercase transition-all cursor-pointer"
              >
                <span>💰</span>
                <span>DEPOSIT</span>
              </button>

              {/* Notification bell */}
              <button
                onClick={() => onSelectTab('notifications')}
                className="relative p-2 rounded-xl bg-[#0a2725] border border-[rgba(232,89,12,0.35)] text-slate-300 hover:text-white hover:border-[rgba(255,93,115,0.5)] transition-all cursor-pointer"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white font-black text-[9px] flex items-center justify-center border border-[#041413]">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {/* Shopping cart / Cashier icon button */}
              <button
                onClick={onOpenDepositModal ?? onOpenBonusModal}
                className="hidden sm:block p-2 rounded-xl bg-[#0a2725] border border-[rgba(232,89,12,0.35)] text-slate-300 hover:text-white hover:border-[rgba(232,89,12,0.6)] transition-all cursor-pointer"
                title="Deposit / Cashier"
                aria-label="Cashier"
              >
                <ShoppingCart className="w-4 h-4 text-slate-300" />
              </button>

              {/* User Avatar Menu Dropdown Trigger */}
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-1 p-0.5 rounded-full border-2 border-[#ff5d73]/50 hover:border-[#ff5d73] shadow-sm transition-all cursor-pointer"
                  aria-label="Account menu"
                  aria-expanded={userMenuOpen}
                >
                  <AvatarDisplay avatarId={user.avatarUrl} size="md" />
                </button>

                {/* User Dropdown Menu (matching HTML source user-menu-pop) */}
                {userMenuOpen && (
                  <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl overflow-hidden animate-fade-in text-xs divide-y divide-[#0e3330]">
                    {/* Header */}
                    <div className="p-4 bg-[#041413] flex items-center gap-3">
                      <AvatarDisplay avatarId={user.avatarUrl} size="md" />
                      <div className="truncate">
                        <strong className="block font-bold text-white truncate">{user.fullName}</strong>
                        <span className="block text-[10px] text-[#9bbdb6] truncate">{user.email}</span>
                      </div>
                    </div>

                    {/* Menu items */}
                    <div className="p-2 space-y-0.5">
                      <button
                        onClick={() => {
                          onSelectTab('operator');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#ff5d73] hover:bg-[#0e3330] font-bold transition-colors text-left"
                      >
                        <span>🎧</span>
                        <span>Staff Concierge Desk</span>
                      </button>

                      <button
                        onClick={() => {
                          onOpenAvatarModal();
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] hover:text-[#ff5d73] transition-colors text-left"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Choose Avatar</span>
                      </button>

                      <button
                        onClick={() => {
                          onSelectTab('refer');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] hover:text-[#ff5d73] transition-colors text-left"
                      >
                        <span>🎁</span>
                        <span>Refer &amp; Earn</span>
                      </button>

                      <button
                        onClick={() => {
                          onSelectTab('profile');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] hover:text-[#ff5d73] transition-colors text-left"
                      >
                        <Key className="w-4 h-4" />
                        <span>Update Password</span>
                      </button>

                      <button
                        onClick={() => {
                          alert('Add to Home screen from your browser menu to install Social Spin as a native PWA app!');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] hover:text-[#ff5d73] transition-colors text-left"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Get the App</span>
                      </button>

                      <button
                        onClick={() => {
                          onSelectTab('terms');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] transition-colors text-left"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Terms &amp; Conditions</span>
                      </button>

                      <button
                        onClick={() => {
                          onSelectTab('privacy');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-[#0e3330] transition-colors text-left"
                      >
                        <Lock className="w-4 h-4" />
                        <span>Privacy Policy</span>
                      </button>
                    </div>

                    {/* Logout */}
                    <div className="p-2">
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-red-400 hover:bg-red-500/10 font-bold transition-colors text-left"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Log out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Content Workspace */}
          <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* ========================================================
          3. RESPONSIVE MOBILE BOTTOM TABBAR
          ======================================================== */}
      <nav className="lg:hidden sticky bottom-0 z-40 bg-[#041413]/95 backdrop-blur-md border-t border-[rgba(232,89,12,0.3)] px-2 py-1.5 flex items-center justify-around text-center">
        <button
          onClick={() => onSelectTab('overview')}
          className={`flex flex-col items-center py-1 px-3 text-[10px] font-semibold transition-all ${
            activeTab === 'overview' ? 'text-[#ff5d73] scale-105' : 'text-slate-400'
          }`}
        >
          <Home className={`w-5 h-5 mb-0.5 ${activeTab === 'overview' ? 'text-[#ff5d73]' : ''}`} />
          <span>Home</span>
        </button>

        <button
          onClick={() => onSelectTab('mygames')}
          className={`flex flex-col items-center py-1 px-3 text-[10px] font-semibold transition-all ${
            activeTab === 'mygames' ? 'text-[#ff5d73] scale-105' : 'text-slate-400'
          }`}
        >
          <Gamepad2 className={`w-5 h-5 mb-0.5 ${activeTab === 'mygames' ? 'text-[#ff5d73]' : ''}`} />
          <span>My Games</span>
        </button>

        <button
          onClick={onOpenDepositModal ?? onOpenBonusModal}
          className="flex flex-col items-center py-1 px-3 text-[10px] font-black text-[#f59e0b] relative"
        >
          <span className="text-lg leading-none mb-0.5">💰</span>
          <span>Deposit</span>
        </button>

        <button
          onClick={() => onSelectTab('chat')}
          className={`flex flex-col items-center py-1 px-3 text-[10px] font-semibold transition-all relative ${
            activeTab === 'chat' ? 'text-[#ff5d73] scale-105' : 'text-slate-400'
          }`}
        >
          <MessageSquare className={`w-5 h-5 mb-0.5 ${activeTab === 'chat' ? 'text-[#ff5d73]' : ''}`} />
          <span>Support</span>
          {unreadChatCount > 0 && (
            <span className="absolute top-0 right-1.5 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          )}
        </button>

        <button
          onClick={() => setSidebarOpen(true)}
          className="flex flex-col items-center py-1 px-3 text-[10px] font-semibold text-slate-400 hover:text-white transition-all"
        >
          <Menu className="w-5 h-5 mb-0.5" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
};
