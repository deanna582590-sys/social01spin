import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, CheckCircle2, AlertCircle, KeyRound, Mail, User } from 'lucide-react';
import { ApiError, apiFetch, setAuthToken } from '../lib/api';
import type { UserProfile } from '../types/portal';

interface AuthLandingProps {
  onAuthenticated: (user: UserProfile) => void;
}

interface BootstrapStatus {
  hasAdmin: boolean;
  envPasscodeConfigured: boolean;
  googleOAuthConfigured: boolean;
}

const PREVIEW_TITLES = [
  { name: 'Juwa 2.0', tag: 'New', img: '/src/assets/images/logo_juwa_2_slots.webp' },
  { name: 'Fire Kirin', tag: 'Hot', img: '/src/assets/images/logo_fire_kirin.webp' },
  { name: 'Orion Stars', tag: 'Live', img: '/src/assets/images/logo_orion_stars.webp' },
  { name: 'Panda Master', tag: 'New', img: '/src/assets/images/logo_panda_master.webp' },
];

export const AuthLanding: React.FC<AuthLandingProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'claim-admin'>('login');
  const [bootstrap, setBootstrap] = useState<BootstrapStatus>({
    hasAdmin: true,
    envPasscodeConfigured: false,
    googleOAuthConfigured: false,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<{ message: string; callbackUrl?: string } | null>(null);

  useEffect(() => {
    apiFetch<BootstrapStatus>('/api/auth/bootstrap-status')
      .then((data) => {
        setBootstrap(data);
      })
      .catch(() => {
        // Keep defaults
      });
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (typeof event.data.token === 'string') {
          setAuthToken(event.data.token);
        }
        apiFetch<{ user: UserProfile }>('/api/auth/me')
          .then((res) => onAuthenticated(res.user))
          .catch((err) => setError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.'));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onAuthenticated]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setOauthNotice(null);
    setLoading(true);
    try {
      const { url } = await apiFetch<{ url: string }>('/api/auth/google/url');
      const popup = window.open(url, 'socialspin_google_oauth', 'width=540,height=660');
      if (!popup) {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setOauthNotice({
          message: err.message,
          callbackUrl: typeof err.data.callbackUrl === 'string' ? err.data.callbackUrl : undefined,
        });
      } else {
        setError(err instanceof Error ? err.message : 'Google sign-in unavailable.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOauthNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, referralCode }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/claim-admin', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, passcode: adminPasscode }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#041413] text-[#f1f9f8] flex flex-col">
      {/* Top Bar Contract: Brand Wordmark - Concise Nav Links - 1 Primary Action */}
      <header className="border-b border-[#175049] bg-[#041413]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display">
            Social Spin
          </a>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#catalog" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Game Suite
            </a>
            <a href="#concierge" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Concierge Desk
            </a>
            <a href="#compliance" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Compliance
            </a>
          </nav>
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setMode('register')}
              className="px-4 py-2 text-xs font-semibold bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left Column: Editorial Value Proposition & Visual Showcase */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="relative rounded-2xl overflow-hidden border border-[#175049] bg-[#08201e] aspect-[16/9]">
              <img
                src="/src/assets/images/portal_hero_banner_1795217163708.jpg"
                alt="Social Spin Real Money Gaming Lobby"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#041413] via-[#041413]/45 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8">
                <p className="text-xs font-medium tracking-wide text-[#2ee6c5] mb-2">
                  Real Money Gaming &amp; Fast Cashouts
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.15] [text-wrap:balance]">
                  Curated arcade platforms, unified under live concierge access
                </h1>
              </div>
            </div>

            <p className="text-base text-slate-300 leading-relaxed max-w-2xl">
              Access verified game clients including Juwa, Juwa 2.0, Fire Kirin, Orion Stars, Milky Way, and Ultra Panda from one encrypted dashboard. Authenticated members receive automated client link delivery, dedicated support staff queues, and loyalty tier progression.
            </p>

            {/* Game Catalog Preview Strip */}
            <div id="catalog" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PREVIEW_TITLES.map((item) => (
                <div
                  key={item.name}
                  className="group rounded-xl overflow-hidden border border-[#175049] bg-[#08201e]"
                >
                  <div className="aspect-[4/3] relative overflow-hidden bg-[#0a201e]">
                    <img
                      src={item.img}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#041413]/90 via-transparent to-transparent" />
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#041413]/85 border border-[#2ee6c5]/40 text-[11px] font-semibold text-[#2ee6c5]">
                      {item.tag}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div id="concierge" className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#175049]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-[#2ee6c5]" />
                <span>Authenticated Access</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Google OAuth or encrypted email registration required before opening any platform link.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-[#F59E0B]" />
                <span>Instant Link Concierge</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Selecting Play on any title routes directly to Support Chat with automated client delivery.
              </p>
            </div>
            <div id="compliance" className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Lock className="w-4 h-4 text-slate-400" />
                <span>Compliance-First Gate</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Financial and funding features remain disabled until legal authorization is finalized.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Authentication Gate Card */}
        <div className="lg:col-span-5 flex flex-col justify-center">
          <div className="rounded-2xl border border-[#175049] bg-[#08201e] p-6 sm:p-8 shadow-2xl">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-white tracking-tight">
                {mode === 'login' && 'Sign in to Member Portal'}
                {mode === 'register' && 'Create Player Account'}
                {mode === 'claim-admin' && 'Claim Initial Administrator'}
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {mode === 'login' && 'Enter your credentials or continue with Google to access the game floor.'}
                {mode === 'register' && 'Register a verified player profile to launch games and chat with support.'}
                {mode === 'claim-admin' && 'Establish the first portal administrator account. This setup locks once claimed.'}
              </p>
            </div>

            {/* Segmented Mode Tabs */}
            <div className="flex items-center gap-1 p-1 bg-[#041413] border border-[#175049] rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#0f766e] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#0f766e] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Register
              </button>
              {!bootstrap.hasAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('claim-admin');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'claim-admin'
                      ? 'bg-[#F59E0B] text-[#041413]'
                      : 'text-[#F59E0B] hover:bg-[#F59E0B]/10'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            {/* Google OAuth Button */}
            {mode !== 'claim-admin' && (
              <div className="mb-6">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full py-2.5 px-4 rounded-xl border border-[#2a6660] bg-[#133834] hover:bg-[#194843] text-white text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                {oauthNotice && (
                  <div className="mt-3 p-3 rounded-xl border border-[#0d9488]/40 bg-[#0a2926] text-xs text-slate-300 space-y-1.5">
                    <p className="font-semibold text-[#2ee6c5]">{oauthNotice.message}</p>
                    {oauthNotice.callbackUrl && (
                      <p className="font-mono text-[11px] text-slate-400 break-all">
                        Callback URI: {oauthNotice.callbackUrl}
                      </p>
                    )}
                  </div>
                )}

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#175049]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 bg-[#08201e] text-slate-400">or with email</span>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-xl border border-rose-500/40 bg-rose-950/30 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {(mode === 'register' || mode === 'claim-admin') && (
                <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#041413] border border-[#175049] focus:border-[#2ee6c5] focus:outline-none text-sm text-white placeholder:text-slate-600"
                    />
                  </div>
                </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#041413] border border-[#175049] focus:border-[#2ee6c5] focus:outline-none text-sm text-white placeholder:text-slate-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password {mode !== 'login' && <span className="text-slate-500">(min 8 characters)</span>}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={mode === 'login' ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#041413] border border-[#175049] focus:border-[#2ee6c5] focus:outline-none text-sm text-white placeholder:text-slate-600"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Referral Code <span className="text-slate-500">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value)}
                    placeholder="ALEX-4F9A"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#041413] border border-[#175049] focus:border-[#2ee6c5] focus:outline-none text-sm text-white placeholder:text-slate-600 uppercase font-mono"
                  />
                </div>
              )}

              {mode === 'claim-admin' && bootstrap.envPasscodeConfigured && (
                <div>
                  <label className="block text-xs font-medium text-[#F59E0B] mb-1.5">
                    Server Admin Setup Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Enter ADMIN_PASSCODE"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#041413] border border-[#F59E0B]/40 focus:border-[#F59E0B] focus:outline-none text-sm text-white placeholder:text-slate-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 mt-2"
              >
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                      ? 'Access Portal'
                      : mode === 'register'
                        ? 'Create Account & Enter'
                        : 'Activate Admin Account'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
              Social Spin does not collect or store bank cards or sensitive payment credentials directly. Financial transactions remain locked pending business legal authorization.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
