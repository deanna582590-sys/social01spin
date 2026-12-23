import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, ShieldCheck, Sparkles, Check, AlertCircle, MailCheck } from 'lucide-react';
import { ApiError, apiFetch, setAuthToken } from '../../lib/api';
import type { UserProfile } from '../../types/portal';
import { soundEngine } from '../../lib/soundEngine';
import { normalizePhone, PHONE_HELP } from '../../lib/phone';
import { getStoredReferral, clearStoredReferral } from '../../lib/referral';
import {
  EmailNotVerifiedError,
  getSupabaseAuth,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../lib/supabaseAuth';
interface AuthPageProps {
  onSuccess: (user: UserProfile) => void;
  onNavigate: (route: string) => void;
  /** Message to show on arrival (e.g. an expired email link). */
  notice?: string | null;
}

// True once we know Supabase (verified email + Google) is configured on the server.
function useSupabaseAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    getSupabaseAuth().then((c) => alive && setAvailable(Boolean(c)));
    return () => {
      alive = false;
    };
  }, []);
  return available;
}

const GoogleIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-4 h-4" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const GoogleButton: React.FC<{ onError: (msg: string) => void; disabled?: boolean; beforeRedirect?: () => void }> = ({ onError, disabled, beforeRedirect }) => {
  const [busy, setBusy] = useState(false);
  const handleClick = async () => {
    setBusy(true);
    onError('');
    try {
      beforeRedirect?.();
      await signInWithGoogle(); // leaves the page for Google; comes back signed in
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || busy}
        className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 shadow-lg disabled:opacity-60 transition-all"
      >
        <GoogleIcon />
        <span>{busy ? 'Opening Google...' : 'Continue with Google'}</span>
      </button>
      <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider text-[#648b87]">
        <span className="flex-1 h-px bg-[#0e3330]" />
        or
        <span className="flex-1 h-px bg-[#0e3330]" />
      </div>
    </>
  );
};

// Shown after sign-up (or a login with an unverified email): tells the person to check their inbox.
const VerifyEmailPanel: React.FC<{ email: string; onBack: () => void; backLabel: string }> = ({ email, onBack, backLabel }) => {
  const [cooldown, setCooldown] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    setMsg(null);
    try {
      await resendVerificationEmail(email);
      setMsg({ ok: true, text: 'Verification email sent again.' });
      setCooldown(60);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not resend the email.' });
    }
  };

  return (
    <div className="space-y-4 text-center">
      <div className="w-14 h-14 rounded-full bg-[#ff5d73]/15 border border-[#ff5d73]/40 flex items-center justify-center mx-auto">
        <MailCheck className="w-7 h-7 text-[#ff5d73]" />
      </div>
      <h1 className="text-2xl font-extrabold text-white tracking-tight">Verify your email</h1>
      <p className="text-xs text-[#9bbdb6] leading-relaxed">
        We sent a confirmation link to <strong className="text-white break-all">{email}</strong>.
        Open it to activate your account — you'll be signed in automatically.
      </p>
      <p className="text-[11px] text-[#648b87]">Can't find it? Check your spam or promotions folder.</p>
      {msg && (
        <div className={`p-2.5 rounded-xl text-xs border ${msg.ok ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' : 'bg-red-500/15 border-red-500/30 text-red-400'}`}>
          {msg.text}
        </div>
      )}
      <button
        type="button"
        onClick={resend}
        disabled={cooldown > 0}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg disabled:opacity-60"
      >
        {cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend verification email'}
      </button>
      <button type="button" onClick={onBack} className="text-xs text-[#9bbdb6] hover:text-white">
        {backLabel}
      </button>
    </div>
  );
};

// ==========================================
// LOGIN VIEW
// ==========================================
export const LoginPage: React.FC<AuthPageProps> = ({ onSuccess, onNavigate, notice }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(notice || null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const supabaseAvailable = useSupabaseAvailable();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Start music immediately inside this user-gesture handler (browser allows autoplay here)
    soundEngine.startMusic();

    const identifier = email.trim().toLowerCase();
    try {
      const storedRef = getStoredReferral();
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: identifier,
          password,
          referralCode: storedRef || undefined,
        }),
      });

      if (res.token) {
        setAuthToken(res.token);
      }
      clearStoredReferral();
      soundEngine.playWinSound();
      onSuccess(res.user);
    } catch (err) {
      // Accounts made through the verified sign-up live in Supabase, so try there before giving up.
      if (err instanceof ApiError && err.status === 401 && supabaseAvailable && identifier.includes('@')) {
        try {
          const res = await signInWithEmail(identifier, password);
          soundEngine.playWinSound();
          onSuccess(res.user);
          return;
        } catch (sbErr) {
          soundEngine.stopMusic();
          if (sbErr instanceof EmailNotVerifiedError) {
            setUnverifiedEmail(identifier);
          } else {
            setError(sbErr instanceof Error ? sbErr.message : 'Invalid email or password.');
          }
          setLoading(false);
          return;
        }
      }
      soundEngine.stopMusic();
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
      setLoading(false);
    }
  };

  if (unverifiedEmail) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 animate-fade-in">
        <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl">
          <VerifyEmailPanel email={unverifiedEmail} onBack={() => setUnverifiedEmail(null)} backLabel="← Back to Login" />
        </div>
      </div>
    );
  }

  const handleDemoLogin = async () => {
    setLoading(true);
    setError(null);

    const demoEmail = 'auto02mobile@gmail.com';
    const demoPassword = 'password123';

    try {
      // First attempt login
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: demoEmail,
          password: demoPassword,
        }),
      });

      if (res.token) setAuthToken(res.token);
      soundEngine.playWinSound();
      onSuccess(res.user);
    } catch {
      // If demo user does not exist yet in database, register it automatically!
      try {
        const regRes = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: 'Joseph Sander',
            email: demoEmail,
            password: demoPassword,
          }),
        });

        if (regRes.token) setAuthToken(regRes.token);
        soundEngine.playWinSound();
        onSuccess(regRes.user);
      } catch (regErr) {
        setError(regErr instanceof Error ? regErr.message : 'Demo login failed.');
        setLoading(false);
      }
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 animate-fade-in">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl space-y-6">
        <div className="text-center space-y-1">
          <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#ff5d73]/50 shadow-lg shadow-[#ff5d73]/20 mx-auto mb-2">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Welcome Back</h1>
          <p className="text-xs text-[#9bbdb6]">Log in to your Social Spin account</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {supabaseAvailable && <GoogleButton onError={(m) => setError(m || null)} disabled={loading} />}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Email or Username</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="auto02mobile@gmail.com"
                className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#9bbdb6]">Password</label>
              <button
                type="button"
                onClick={() => onNavigate('forgot-password')}
                className="text-xs text-[#ff5d73] hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-10 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center">
            <label className="flex items-center gap-2 text-xs text-[#9bbdb6] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-[#0e3330] bg-[#041413] text-[#ff5d73] focus:ring-0"
              />
              <span>Remember session</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all"
          >
            {loading ? 'Logging in...' : 'Log In'}
          </button>
        </form>

        <div className="pt-2 text-center space-y-3">
          <p className="text-xs text-[#9bbdb6]">
            Don't have an account?{' '}
            <button
              onClick={() => onNavigate('register')}
              className="text-[#ff5d73] font-bold hover:underline"
            >
              Sign up free
            </button>
          </p>

          <button
            type="button"
            onClick={handleDemoLogin}
            className="w-full py-2 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/30 text-xs font-semibold text-slate-200 transition-all"
          >
            ⚡ Test with VIP Demo Account (1-Click)
          </button>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// REGISTER VIEW
// ==========================================
export const RegisterPage: React.FC<AuthPageProps> = ({ onSuccess, onNavigate }) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState(() => getStoredReferral());
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const supabaseAvailable = useSupabaseAvailable();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreeTerms) {
      setError('Please accept the Terms and Conditions to proceed.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    // Phone number is mandatory
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      setError(PHONE_HELP);
      return;
    }

    setLoading(true);
    setError(null);

    // Start music immediately inside this user-gesture handler (browser allows autoplay here)
    soundEngine.startMusic();

    try {
      // Verified sign-up through Supabase: it emails a confirmation link, and the account is only
      // activated once that link is opened.
      if (await getSupabaseAuth()) {
        // Remember the code before signing up so it is also used if the account is created right away.
        if (referralCode.trim()) {
          try { localStorage.setItem('lv_referral_code', referralCode.trim()); } catch { /* storage unavailable */ }
        }
        const result = await signUpWithEmail({
          email: email.trim().toLowerCase(),
          password,
          fullName: fullName.trim(),
          phone: cleanPhone,
          referralCode: referralCode.trim() || undefined,
        });
        if (result.status === 'signed-in') {
          soundEngine.playWinSound();
          onSuccess(result.session.user);
          return;
        }
        soundEngine.stopMusic();
        setVerifyEmail(result.email);
        setLoading(false);
        return;
      }

      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          phone: cleanPhone,
          referralCode: referralCode || undefined,
        }),
      });

      if (res.token) {
        setAuthToken(res.token);
      }
      clearStoredReferral();
      soundEngine.playWinSound();
      onSuccess(res.user);
    } catch (err) {
      soundEngine.stopMusic();
      setError(err instanceof Error ? err.message : 'Registration failed.');
      setLoading(false);
    }
  };

  if (verifyEmail) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 animate-fade-in">
        <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl">
          <VerifyEmailPanel email={verifyEmail} onBack={() => onNavigate('login')} backLabel="← Back to Login" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-8 animate-fade-in">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl space-y-5">
        <div className="text-center space-y-1">
          <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#ff5d73]/50 shadow-lg shadow-[#ff5d73]/20 mx-auto mb-2">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Create Free Account</h1>
          <p className="text-xs text-[#ff5d73] font-semibold">
            🎉 Free to join — create your account in a minute!
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {referralCode && (
          <div className="p-3 rounded-xl bg-[#ff5d73]/10 border border-[#ff5d73]/30 text-xs text-slate-200 flex items-center gap-2">
            <span className="text-base">🎁</span>
            <span>
              Referral code <strong className="font-mono text-[#ff5d73]">{referralCode}</strong> will be used when you sign up.
            </span>
          </div>
        )}

        {supabaseAvailable && (
          <GoogleButton
            onError={(m) => setError(m || null)}
            disabled={loading}
            beforeRedirect={() => {
              if (referralCode) {
                try { localStorage.setItem('lv_referral_code', referralCode); } catch { /* storage unavailable */ }
              }
            }}
          />
        )}

        <form onSubmit={handleRegister} className="space-y-3.5">
          {/* Full Name */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Joseph Sander"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          {/* Phone (required) */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Phone number</label>
            <input
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 000 0000"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@example.com"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          {/* Referral code */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Referral code (optional)</label>
            <input
              type="text"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase().slice(0, 24))}
              placeholder="Friend's code"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white font-mono focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Password (min 8 characters)</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full px-3.5 py-2 pr-10 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Confirm Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
            />
          </div>

          {/* Terms */}
          <div className="pt-1">
            <label className="flex items-start gap-2 text-xs text-[#9bbdb6] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="rounded border-[#0e3330] bg-[#041413] text-[#ff5d73] focus:ring-0 mt-0.5"
              />
              <span className="leading-snug">
                I am 18+ and agree to the{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('terms')}
                  className="text-[#ff5d73] underline"
                >
                  Terms &amp; Conditions
                </button>{' '}
                and Privacy Policy.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all mt-2"
          >
            {loading ? 'Creating Account...' : 'Complete Free Registration'}
          </button>
        </form>

        <p className="text-center text-xs text-[#9bbdb6]">
          Already have an account?{' '}
          <button
            onClick={() => onNavigate('login')}
            className="text-[#ff5d73] font-bold hover:underline"
          >
            Log in here
          </button>
        </p>
      </div>
    </div>
  );
};

// ==========================================
// FORGOT PASSWORD VIEW
// ==========================================
export const ForgotPasswordPage: React.FC<{ onNavigate: (route: string) => void }> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setSent(true);
      soundEngine.playWinSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 animate-fade-in">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl space-y-5 text-center">
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Reset Password</h1>
        <p className="text-xs text-[#9bbdb6]">Enter your registered email and we will send you a secure reset link.</p>
        {error && <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs">{error}</div>}
        {sent ? (
          <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs space-y-2">
            <p className="font-bold">If that account exists, a reset link has been sent. ✓</p>
            <p className="text-slate-300">Check your inbox and use the link within 30 minutes.</p>
            <button onClick={() => onNavigate('login')} className="mt-3 px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold text-xs">Back to Login</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Account Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="player@example.com" className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]" />
            </div>
            <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg disabled:opacity-60">{loading ? 'Sending...' : 'Send Reset Link'}</button>
          </form>
        )}
        <button onClick={() => onNavigate('login')} className="text-xs text-[#9bbdb6] hover:text-white">← Back to Login</button>
      </div>
    </div>
  );
};

export const ResetPasswordPage: React.FC<{ onNavigate: (route: string) => void }> = ({ onNavigate }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('token') || '' : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) { setError('This reset link is missing or invalid.'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setLoading(true); setError(null);
    try {
      await apiFetch('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      setDone(true); soundEngine.playWinSound();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to reset password.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 animate-fade-in">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#ff5d73]/30 shadow-2xl space-y-5">
        <div className="text-center"><h1 className="text-2xl font-extrabold text-white">Choose a New Password</h1><p className="text-xs text-[#9bbdb6] mt-1">Your reset link is valid for 30 minutes and can only be used once.</p></div>
        {error && <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs">{error}</div>}
        {done ? (
          <div className="text-center space-y-3"><p className="text-sm text-emerald-400 font-semibold">Password updated successfully.</p><button onClick={() => onNavigate('login')} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs">Back to Login</button></div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password" className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white" />
            <input type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white" />
            <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs disabled:opacity-60">{loading ? 'Updating...' : 'Update Password'}</button>
          </form>
        )}
      </div>
    </div>
  );
};
