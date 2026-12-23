import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './lib/api';
import { visiblePoll } from './lib/poll';
import { completeSupabaseSignIn } from './lib/supabaseAuth';
import { soundEngine } from './lib/soundEngine';
import type { GameItem } from './data/gamingData';
import { GAMES_CATALOG } from './data/gamingData';
import type { UserProfile } from './types/portal';

// Public Components
import { PublicHeader } from './components/public/PublicHeader';
import { PublicFooter } from './components/public/PublicFooter';
import { HomePage } from './components/public/HomePage';
import { GamesPage } from './components/public/GamesPage';
import { CategoriesPage, AboutPage, ContactPage } from './components/public/CategoriesPage';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage } from './components/public/AuthPages';
import { TermsPage, PrivacyPage } from './components/public/LegalPages';

// Dashboard Components
import { DashboardLayout, type DashboardTab } from './components/DashboardLayout';
import { DashboardHomeView } from './components/DashboardHomeView';
import { MyGamesView } from './components/MyGamesView';
import { SupportChatWidget } from './components/SupportChatWidget';
import { NotificationsView } from './components/NotificationsView';
import { ReferEarnView } from './components/ReferEarnView';
import { UserProfileView } from './components/UserProfileView';

// Dedicated Admin Portal
import { AdminPortal, SupportPortal } from './components/admin/AdminPortal';

// Modals
import { PlayableGameModal } from './components/PlayableGameModal';
import { DepositModal } from './components/DepositModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { ChooseAvatarModal } from './components/ChooseAvatarModal';

// Floating Chat Launcher
import { MessageSquare } from 'lucide-react';
import { captureReferralFromUrl } from './lib/referral';
import { ReferralPromptModal } from './components/ReferralPromptModal';
import { PushPrompt } from './components/PushPrompt';
import { NotificationGate } from './components/NotificationGate';
import { PhoneGate } from './components/PhoneGate';
import { InstallPrompt } from './components/InstallPrompt';
import { detachPushForLogout, resyncPush } from './lib/push';

export interface CurrentUserData {
  id: string;
  email: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
  points: number;
  referralCode: string;
  phone: string | null;
  /** Players must have a phone number on file; staff/admins are exempt. */
  needsPhone: boolean;
  soundEnabled: boolean;
  musicEnabled: boolean;
}

// A friend opened someone's referral link (/r/CODE or ?ref=CODE): remember it and open Register.
const INITIAL_REFERRAL = captureReferralFromUrl();

export default function App() {
  const [user, setUser] = useState<CurrentUserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Routing state - checks if URL is /admin or public
  const isSupportInitial = typeof window !== 'undefined' && window.location.pathname.startsWith('/support');
  const isAdminInitial = typeof window !== 'undefined' && (window.location.pathname.startsWith('/admin') || isSupportInitial);
  const isResetInitial = typeof window !== 'undefined' && window.location.pathname.startsWith('/reset-password');
  const [currentRoute, setCurrentRoute] = useState<string>(isSupportInitial ? 'support' : isAdminInitial ? 'admin' : isResetInitial ? 'reset-password' : INITIAL_REFERRAL ? 'register' : 'home');
  // A tapped push notification opens the app at /?tab=chat or /?tab=notifications.
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'chat' || t === 'notifications' ? t : 'overview';
  });

  // Modals state
  const [selectedGameForPlay, setSelectedGameForPlay] = useState<GameItem | null>(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [chatGameIntent, setChatGameIntent] = useState<GameItem | null>(null);

  // Counters
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadChat, setUnreadChat] = useState(0);


  // Keep the unread-notification badge in sync with the server (admin broadcasts arrive here).
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = async () => {
      try {
        const r = await apiFetch<{ notifications: Array<{ isRead: boolean }> }>('/api/notifications');
        if (alive) setUnreadNotifications(r.notifications.filter((n) => !n.isRead).length);
      } catch {
        /* ignore transient errors */
      }
    };
    load();
    const stop = visiblePoll(load, 30000);
    return () => {
      alive = false;
      stop();
    };
  }, [user]);

  // Keep this device's push subscription linked to whoever is signed in, and react to notification taps
  // that arrive while the app is already open.
  useEffect(() => {
    if (!user) return;
    resyncPush();
    const onFocusSync = () => { void resyncPush(); };
    window.addEventListener('focus', onFocusSync);
    const onSwMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'open-url' || typeof e.data.url !== 'string') return;
      try {
        const t = new URL(e.data.url).searchParams.get('tab');
        if (t === 'chat' || t === 'notifications') {
          setCurrentRoute('dashboard');
          setDashboardTab(t);
        }
      } catch {
        /* ignore */
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('focus', onFocusSync);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [user]);

  // Helper to calculate tier
  const calculateTier = (pts: number): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' => {
    if (pts >= 10000) return 'Diamond';
    if (pts >= 5000) return 'Platinum';
    if (pts >= 2000) return 'Gold';
    if (pts >= 750) return 'Silver';
    return 'Bronze';
  };

  // Sync session on mount
  useEffect(() => {
    const initAuth = async () => {
      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
        if (res.user) {
          const u = res.user;
          const savedAvatar = localStorage.getItem('ss_user_avatar') || 'avatar_1';

          setUser({
            id: u.id,
            email: u.email,
            username: u.username || u.name,
            fullName: u.name,
            avatarUrl: savedAvatar,
            tier: (u.tier as CurrentUserData['tier']) || calculateTier(u.points),
            points: u.points,
            referralCode: u.referralCode || 'SS-SPIN',
            phone: u.phone || null,
            needsPhone: u.role === 'customer' && !u.phone,
            soundEnabled: true,
            musicEnabled: false,
          });

          // If on root path and customer session is active, go to dashboard
          if (
            (window.location.pathname === '/' || window.location.pathname === '') &&
            !isAdminInitial
          ) {
            setCurrentRoute('dashboard');
          }
        }
      } catch {
        setUser(null);
        // Not signed in here — maybe the person just came back from Google or from the
        // email-confirmation link, so finish that sign-in.
        if (!isAdminInitial) {
          try {
            const signedIn = await completeSupabaseSignIn();
            if (signedIn) handleAuthSuccess(signedIn.user);
          } catch (err) {
            setAuthNotice(err instanceof Error ? err.message : 'Sign-in could not be completed.');
            setCurrentRoute('login');
          }
        }
      } finally {
        setLoading(false);
      }
    };

    initAuth();
  }, [isAdminInitial]);

  // Synchronize browser history / URL with route state
  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname.startsWith('/admin')) {
        setCurrentRoute('admin');
      } else if (window.location.pathname.startsWith('/support')) {
        setCurrentRoute('support');
      } else {
        setCurrentRoute((prev) => (prev === 'admin' || prev === 'support' ? 'home' : prev));
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Award Points callback
  const handleAwardPoints = useCallback((pts: number, reason: string) => {
    setUser((prev) => {
      if (!prev) return prev;
      const newPoints = prev.points + pts;
      localStorage.setItem('ss_user_points', String(newPoints));
      const newTier = calculateTier(newPoints);
      return {
        ...prev,
        points: newPoints,
        tier: newTier,
      };
    });
  }, []);

  // Update Avatar callback
  const handleSelectAvatar = (avatarId: string) => {
    localStorage.setItem('ss_user_avatar', avatarId);
    setUser((prev) => (prev ? { ...prev, avatarUrl: avatarId } : null));
  };

  // Update Profile Name callback
  const handleUpdateProfile = async ({ fullName, phone }: { fullName: string; phone?: string }) => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: fullName, phone }),
      });
      const saved = res.user;
      setUser((prev) => (prev ? { ...prev, fullName: saved.name, phone: saved.phone || null } : null));
    } catch {
      setUser((prev) => (prev ? { ...prev, fullName } : null));
    }
  };

  // Update Password callback
  const handleUpdatePassword = async (newPass: string, currentPass: string): Promise<string | null> => {
    try {
      const res = await apiFetch<{ ok: boolean; token?: string }>('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ password: newPass, currentPassword: currentPass }),
      });
      // Other devices are signed out by the server; keep this one signed in with the fresh token.
      if (res.token) setAuthToken(res.token);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not update password.';
    }
  };

  // Logout callback
  const handleLogout = async () => {
    soundEngine.stopMusic();
    soundEngine.playClickSound();

    // 1. Tell the server to revoke the token server-side
    await detachPushForLogout();
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}

    // 2. Wipe the client token from localStorage immediately
    setAuthToken(null);

    // 3. Clear ALL client-side storage so no data leaks to the next user
    // Keep the admin / support consoles' logins: they share this browser's storage and must not be wiped by a player logout.
    const KEEP = ['socialspin_admin_token', 'socialspin_support_token'];
    for (const store of [localStorage, sessionStorage]) {
      try {
        const kept = KEEP.map((k) => [k, store.getItem(k)] as const);
        store.clear();
        for (const [k, v] of kept) if (v) store.setItem(k, v);
      } catch {}
    }

    // 4. Clear all caches stored by the service worker
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {}

    // 5. Clear IndexedDB databases
    try {
      if ('indexedDB' in window && indexedDB.databases) {
        const dbs = await indexedDB.databases();
        await Promise.all(dbs.map((d) => d.name ? indexedDB.deleteDatabase(d.name) : Promise.resolve()));
      }
    } catch {}

    // 6. Reset in-memory React state (closes floating chat, clears messages, etc.)
    setUser(null);
    setFloatingChatOpen(false);
    setUnreadChat(0);
    setUnreadNotifications(0);
    setCurrentRoute('home');
  };

  // Auth success callback
  const handleAuthSuccess = (u: UserProfile) => {
    const savedAvatar = localStorage.getItem('ss_user_avatar') || 'avatar_1';
    setUser({
      id: u.id,
      email: u.email,
      username: u.username || u.name,
      fullName: u.name,
      avatarUrl: savedAvatar,
      tier: (u.tier as CurrentUserData['tier']) || calculateTier(u.points),
      points: u.points,
      referralCode: u.referralCode || 'SS-SPIN',
      phone: u.phone || null,
      needsPhone: u.role === 'customer' && !u.phone,
      soundEnabled: true,
      musicEnabled: false,
    });
    setCurrentRoute('dashboard');
    setDashboardTab('overview');
  };

  // Navigation router
  const handleNavigate = (route: string) => {
    soundEngine.playClickSound();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (route === 'admin') {
      window.history.pushState({}, '', '/admin');
      setCurrentRoute('admin');
      return;
    }

    if (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/support')) {
      window.history.pushState({}, '', '/');
    }

    if (route === 'dashboard') {
      if (user) {
        setCurrentRoute('dashboard');
        setDashboardTab('overview');
      } else {
        setCurrentRoute('login');
      }
      return;
    }

    if (route === 'leaderboard') {
      setLeaderboardModalOpen(true);
      return;
    }

    if (route === 'tiers') {
      // Player tiers were removed from the player dashboard.
      if (user) {
        setCurrentRoute('dashboard');
        setDashboardTab('overview');
      } else {
        setCurrentRoute('home');
      }
      return;
    }

    setCurrentRoute(route);
  };

  // Game Selection: Directly open Live Chat smoothly with pre-filled game intent
  const handlePlayGame = (game: GameItem) => {
    soundEngine.playClickSound();
    setChatGameIntent(game);
    setFloatingChatOpen(true);
  };

  const handleOpenChatWithGame = (game: GameItem) => {
    setChatGameIntent(game);
    setFloatingChatOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#041413] flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#ff5d73]/40 shadow-lg shadow-[#ff5d73]/20 animate-pulse">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-xs font-bold text-[#ff5d73] tracking-wider uppercase">
            Loading Social Spin...
          </span>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // VIEW MODE 1: DEDICATED SEPARATE ADMIN PORTAL (/admin)
  // ==========================================================================
  if (currentRoute === 'admin') {
    return <AdminPortal onNavigateHome={() => handleNavigate('home')} />;
  }
  if (currentRoute === 'support') {
    return <SupportPortal onNavigateHome={() => handleNavigate('home')} />;
  }

  // Mandatory phone number: shown before anything else until the player saves one.
  const phoneGate = user?.needsPhone ? (
    <PhoneGate
      onSaved={(phone) => setUser((prev) => (prev ? { ...prev, phone, needsPhone: false } : null))}
      onLogout={handleLogout}
    />
  ) : null;

  // ==========================================================================
  // VIEW MODE 2: AUTHENTICATED USER DASHBOARD
  // ==========================================================================
  if (user && currentRoute === 'dashboard') {
    return (
      <DashboardLayout
        user={user}
        activeTab={dashboardTab}
        onSelectTab={setDashboardTab}
        onLogout={handleLogout}
        onOpenBonusModal={() => setDepositModalOpen(true)}
        onOpenDepositModal={() => setDepositModalOpen(true)}
        onOpenLeaderboardModal={() => setLeaderboardModalOpen(true)}
        onOpenAvatarModal={() => setAvatarModalOpen(true)}
        onNavigatePublic={handleNavigate}
        unreadChatCount={unreadChat}
        unreadNotificationCount={unreadNotifications}
      >
        {dashboardTab === 'overview' && <PushPrompt variant="banner" />}
        {phoneGate || <NotificationGate />}
        <InstallPrompt />

        {dashboardTab === 'overview' && (
          <DashboardHomeView
            user={user}
            onPlayGame={handlePlayGame}
            onOpenBonusModal={() => setDepositModalOpen(true)}
            onOpenSupportChat={() => setDashboardTab('chat')}
            onNavigateTab={setDashboardTab}
          />
        )}

        {dashboardTab === 'mygames' && (
          <MyGamesView onPlayGame={handlePlayGame} onBrowseGames={() => setDashboardTab('overview')} />
        )}

        {dashboardTab === 'chat' && (
          <SupportChatWidget
            key={`docked-${user.id}`}
            isFloating={false}
            currentUser={user}
            initialGameIntent={chatGameIntent}
            prefillMessage={chatPrefill}
            onAwardPoints={handleAwardPoints}
          />
        )}

        {dashboardTab === 'notifications' && (
          <NotificationsView
            onMarkAllRead={() => setUnreadNotifications(0)}
            onUnreadChange={setUnreadNotifications}
            onNavigateTab={setDashboardTab}
          />
        )}

        {dashboardTab === 'refer' && (
          <ReferEarnView
            referralCode={user.referralCode}
            onClaimPromo={(pts) => handleAwardPoints(pts, 'Referral pass starter claim')}
          />
        )}

        {dashboardTab === 'leaderboard' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-white tracking-tight">Community Leaderboard</h2>
            <LeaderboardModal
              isOpen={true}
              onClose={() => setDashboardTab('overview')}
              currentUser={user}
            />
          </div>
        )}

        {dashboardTab === 'profile' && (
          <UserProfileView
            user={user}
            onUpdateAvatar={() => setAvatarModalOpen(true)}
            onUpdateProfile={handleUpdateProfile}
            onUpdatePassword={handleUpdatePassword}
          />
        )}

        {dashboardTab === 'terms' && <TermsPage onNavigate={handleNavigate} />}
        {dashboardTab === 'privacy' && <PrivacyPage onNavigate={handleNavigate} />}

        {/* Global Modals */}

        {!user.needsPhone && (
          <ReferralPromptModal key={`refprompt-${user.id}`} onApplied={(bonus) => handleAwardPoints(bonus, 'Referral code bonus')} />
        )}

        <DepositModal
          isOpen={depositModalOpen}
          onClose={() => setDepositModalOpen(false)}
          onAskSupport={(msg) => {
            setChatPrefill(msg);
            setDashboardTab('chat');
            setDepositModalOpen(false);
          }}
        />

        <LeaderboardModal
          isOpen={leaderboardModalOpen}
          onClose={() => setLeaderboardModalOpen(false)}
          currentUser={user}
        />

        {avatarModalOpen && (
          <ChooseAvatarModal
            currentAvatar={user.avatarUrl}
            onSelectAvatar={handleSelectAvatar}
            onClose={() => setAvatarModalOpen(false)}
          />
        )}

        {/* Floating Chat launcher */}
        {dashboardTab !== 'chat' && (
          <>
            <button
              onClick={() => {
                soundEngine.playClickSound();
                setFloatingChatOpen(!floatingChatOpen);
              }}
              className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-40 w-14 h-14 rounded-full btn-gradient flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-transform"
              aria-label="Open support chat"
            >
              <MessageSquare className="w-6 h-6 fill-current" />
              {unreadChat > 0 && (
                <span className="absolute top-0 right-0 w-4 h-4 rounded-full bg-red-500 text-white font-black text-[10px] flex items-center justify-center border-2 border-[#041413]">
                  {unreadChat}
                </span>
              )}
            </button>

            <SupportChatWidget
              key={`floating-${user.id}`}
              isFloating={true}
              isOpen={floatingChatOpen}
              onClose={() => setFloatingChatOpen(false)}
              currentUser={user}
              initialGameIntent={chatGameIntent}
              onAwardPoints={handleAwardPoints}
            />
          </>
        )}
      </DashboardLayout>
    );
  }

  // ==========================================================================
  // VIEW MODE 3: PUBLIC WEBSITE
  // ==========================================================================
  return (
    <div className="min-h-screen bg-[#041413] text-white flex flex-col antialiased">
      <PublicHeader
        user={user}
        onNavigate={handleNavigate}
        onOpenLeaderboard={() => setLeaderboardModalOpen(true)}
        onOpenBonus={() => setDepositModalOpen(true)}
        currentRoute={currentRoute}
      />

      <main className="flex-1">
        {currentRoute === 'home' && (
          <HomePage
            onPlayGame={handlePlayGame}
            onNavigate={handleNavigate}
            onOpenLeaderboard={() => setLeaderboardModalOpen(true)}
            onOpenSupportChat={() => setFloatingChatOpen(true)}
          />
        )}

        {currentRoute === 'games' && (
          <GamesPage onPlayGame={handlePlayGame} onNavigate={handleNavigate} />
        )}

        {currentRoute === 'categories' && <CategoriesPage onNavigate={handleNavigate} />}
        {currentRoute === 'about' && <AboutPage onNavigate={handleNavigate} />}
        {currentRoute === 'contact' && (
          <ContactPage onOpenChat={() => setFloatingChatOpen(true)} />
        )}

        {currentRoute === 'login' && (
          <LoginPage
            onSuccess={handleAuthSuccess}
            onNavigate={handleNavigate}
            notice={authNotice}
          />
        )}

        {currentRoute === 'register' && (
          <RegisterPage
            onSuccess={handleAuthSuccess}
            onNavigate={handleNavigate}
          />
        )}

        {currentRoute === 'forgot-password' && (
          <ForgotPasswordPage onNavigate={handleNavigate} />
        )}

        {currentRoute === 'reset-password' && (
          <ResetPasswordPage onNavigate={handleNavigate} />
        )}

        {currentRoute === 'terms' && <TermsPage onNavigate={handleNavigate} />}
        {currentRoute === 'privacy' && <PrivacyPage onNavigate={handleNavigate} />}
      </main>

      <PublicFooter onNavigate={handleNavigate} />

      {/* Global Modals for Public Site */}

      <LeaderboardModal
        isOpen={leaderboardModalOpen}
        onClose={() => setLeaderboardModalOpen(false)}
        currentUser={user || { username: 'GuestPlayer', points: 1000, tier: 'Bronze' }}
      />

      {avatarModalOpen && (
        <ChooseAvatarModal
          currentAvatar={user?.avatarUrl || 'avatar_1'}
          onSelectAvatar={handleSelectAvatar}
          onClose={() => setAvatarModalOpen(false)}
        />
      )}

      {/* Floating Chat Launcher (only active for signed-in players; logged-out visitors go to Login) */}
      <button
        onClick={() => {
          soundEngine.playClickSound();
          if (!user) {
            handleNavigate('login');
            return;
          }
          setFloatingChatOpen(!floatingChatOpen);
        }}
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full btn-gradient flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-transform"
        aria-label="Open support chat"
      >
        <MessageSquare className="w-6 h-6 fill-current" />
        {user && unreadChat > 0 && (
          <span className="absolute top-0 right-0 w-4 h-4 rounded-full bg-red-500 text-white font-black text-[10px] flex items-center justify-center border-2 border-[#041413]">
            {unreadChat}
          </span>
        )}
      </button>

      {phoneGate || (user && <NotificationGate />)}
      <InstallPrompt />

      {user && (
        <SupportChatWidget
          key={user.id}
          isFloating={true}
          isOpen={floatingChatOpen}
          onClose={() => setFloatingChatOpen(false)}
          currentUser={user}
          initialGameIntent={chatGameIntent}
          onAwardPoints={handleAwardPoints}
        />
      )}
    </div>
  );
}
