import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Mail,
  User,
  Key,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../../lib/api';
import type { UserProfile } from '../../types/portal';
import { soundEngine } from '../../lib/soundEngine';

interface AdminLoginPageProps {
  portal?: 'admin' | 'support';
  onSuccess: (admin: UserProfile) => void;
  onNavigateHome: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ portal = 'admin', onSuccess, onNavigateHome }) => {
  const isSupport = portal === 'support';
  const [isBootstrap, setIsBootstrap] = useState(false);
  const [bootstrapLoading, setBootstrapLoading] = useState(true);
  const [passcodeRequired, setPasscodeRequired] = useState(false);

  // Form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');

  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState<{ challengeId: string; hint: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // Check bootstrap status on mount
  useEffect(() => {
    if (isSupport) { setBootstrapLoading(false); return; }
    let mounted = true;
    apiFetch<{ hasAdmin: boolean; envPasscodeConfigured: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        if (!mounted) return;
        setIsBootstrap(!res.hasAdmin);
        setPasscodeRequired(res.envPasscodeConfigured);
        setBootstrapLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setIsBootstrap(false);
        setBootstrapLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    soundEngine.playClickSound();

    try {
      const res = await apiFetch<{ user?: UserProfile; token?: string; otpRequired?: boolean; challengeId?: string; emailHint?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), password, adminPortal: true, portal }),
      });

      if (res.otpRequired && res.challengeId) {
        setOtp({ challengeId: res.challengeId, hint: res.emailHint || 'your email' });
        setOtpCode('');
        setPassword('');
        setLoading(false);
        return;
      }
      if (!res.user || !res.token) throw new Error('Sign-in failed.');
      finishLogin(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
      setLoading(false);
    }
  };

  const finishLogin = async (user: UserProfile, token: string) => {
    if (user.role !== (isSupport ? 'staff' : 'admin')) {
      // Player tried to login to admin console - reject with 403
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      setAuthToken(null);
      setError(isSupport ? 'Access Denied: chat support agent account required.' : 'Access Denied: Administrator account required to access this portal.');
      setLoading(false);
      return;
    }
    setAuthToken(token);
    soundEngine.playWinSound();
    onSuccess(user);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp) return;
    setLoading(true);
    setError(null);
    setOtpInfo(null);
    try {
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/admin-otp/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeId: otp.challengeId, code: otpCode.trim() }),
      });
      await finishLogin(res.user, res.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not verify the code.';
      setError(msg);
      if (/sign in again|expired/i.test(msg)) { setOtp(null); setOtpCode(''); }
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otp) return;
    setError(null);
    setOtpInfo(null);
    try {
      await apiFetch('/api/auth/admin-otp/resend', { method: 'POST', body: JSON.stringify({ challengeId: otp.challengeId }) });
      setOtpInfo('A new code was sent.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resend the code.';
      setError(msg);
      if (/sign in again/i.test(msg)) setOtp(null);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the reset link.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    soundEngine.playClickSound();

    try {
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim(),
          email: email.trim().toLowerCase(),
          password,
          passcode: passcodeRequired ? passcode : undefined,
        }),
      });

      setAuthToken(res.token);
      soundEngine.playWinSound();
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to establish primary administrator account.');
      setLoading(false);
    }
  };

  if (bootstrapLoading) {
    return (
      <div className="min-h-screen bg-[#041413] flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#ff5d73]" />
          <span className="text-xs uppercase tracking-widest text-[#9bbdb6]">Verifying security policies...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#041413] text-white flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Background ambient glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[350px] bg-gradient-to-tr from-[#ff5d73]/10 to-[#f76707]/15 blur-3xl pointer-events-none" />

      {/* Return to website link */}
      <div className="absolute top-6 left-6 z-10">
        <button
          onClick={onNavigateHome}
          className="flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors px-3 py-1.5 rounded-lg bg-[#08201e] border border-[#0e3330]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Player Website</span>
        </button>
      </div>

      <div className="w-full max-w-md bg-[#08201e] border border-[#ff5d73]/30 rounded-2xl p-6 sm:p-8 shadow-2xl relative z-10 space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#ff5d73] to-[#f76707] p-0.5 mx-auto shadow-lg shadow-[#ff5d73]/20 flex items-center justify-center">
            <div className="w-full h-full bg-[#041413] rounded-[14px] flex items-center justify-center text-[#ff5d73]">
              <ShieldCheck className="w-7 h-7" />
            </div>
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-[#ff5d73] bg-[#ff5d73]/10 px-2.5 py-0.5 rounded-full border border-[#ff5d73]/20">
              Restricted Area • Port 3000
            </span>
            <h1 className="text-xl font-black text-white tracking-tight mt-2">
              {isBootstrap ? 'Admin Initialization' : isSupport ? 'Chat Support Panel' : 'Administrator Console'}
            </h1>
            <p className="text-xs text-[#9bbdb6] mt-0.5">
              {isBootstrap
                ? 'Create the primary root administrator account for Social Spin'
                : isSupport ? 'Sign in to answer player chats' : 'Sign in to access real-time player tickets and support inbox'}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isBootstrap ? (
          /* Initial Admin Setup Form */
          <form onSubmit={handleClaimAdmin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Admin Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Master Administrator"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Admin Username</label>
              <input type="text" required minLength={3} maxLength={24} value={username} onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))} placeholder="admin" className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Admin Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@your-domain.com"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Master Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>
            </div>

            {passcodeRequired && (
              <div>
                <label className="block text-xs font-semibold text-[#ff5d73] mb-1">
                  Server ADMIN_PASSCODE
                </label>
                <div className="relative">
                  <Key className="w-4 h-4 text-[#ff5d73] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter server bootstrap passcode"
                    className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#ff5d73]/40 text-white focus:outline-none focus:border-[#ff5d73]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{loading ? 'Establishing Root Admin...' : 'Claim Root Administrator'}</span>
            </button>
          </form>
        ) : otp ? (
          /* Email code step */
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <p className="text-xs text-[#9bbdb6] text-center">
              {isSupport ? 'A 6-digit code was sent to the administrator at' : 'We emailed a 6-digit code to'} <span className="text-white font-semibold">{otp.hint}</span>. It expires in 10 minutes.
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              maxLength={6}
              pattern="\d{6}"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full px-3 py-3 text-center text-2xl font-black tracking-[0.5em] rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
            />
            {otpInfo && <p className="text-[11px] text-emerald-400 text-center">{otpInfo}</p>}
            <button
              type="submit"
              disabled={loading || otpCode.length !== 6}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{loading ? 'Verifying...' : 'Verify & Sign In'}</span>
            </button>
            <div className="flex items-center justify-between text-[11px]">
              <button type="button" onClick={handleResendOtp} className="text-[#ff5d73] hover:underline cursor-pointer">Resend code</button>
              <button type="button" onClick={() => { setOtp(null); setOtpCode(''); setError(null); }} className="text-[#9bbdb6] hover:text-white cursor-pointer">Back</button>
            </div>
          </form>
        ) : forgot ? (
          /* Forgot password: same email reset as players */
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {resetSent ? (
              <p className="text-xs text-emerald-400 text-center">
                If that account exists, a reset link was sent. It works for 30 minutes. After changing your password, come back to {isSupport ? '/support' : '/admin'} to sign in.
              </p>
            ) : (
              <>
                <label className="block text-xs font-semibold text-[#9bbdb6]">{isSupport ? 'Agent Email' : 'Admin Email'}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs disabled:opacity-60"
                >
                  {loading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </>
            )}
            <button type="button" onClick={() => { setForgot(false); setResetSent(false); setError(null); }} className="block mx-auto text-[11px] text-[#9bbdb6] hover:text-white cursor-pointer">
              Back to sign in
            </button>
          </form>
        ) : (
          /* Normal Admin Login Form */
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">{isSupport ? 'Agent Email' : 'Admin Email'}</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@your-domain.com"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-extrabold text-xs hover:brightness-110 shadow-lg shadow-[#ff5d73]/20 transition-all flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              <span>{loading ? 'Signing in...' : isSupport ? 'Sign In to Chat Support' : 'Sign In to Admin Panel'}</span>
            </button>
            <button type="button" onClick={() => { setForgot(true); setPassword(''); setError(null); }} className="block mx-auto text-[11px] text-[#ff5d73] hover:underline cursor-pointer">
              Forgot password?
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-[#0e3330] text-center">
          <p className="text-[11px] text-[#9bbdb6]">
            🔒 All administrative actions are cryptographically signed and logged with audit timestamps.
          </p>
        </div>
      </div>
    </div>
  );
};
