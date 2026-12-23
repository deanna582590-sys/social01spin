import React, { useState } from 'react';
import { User, Mail, Shield, Trophy, Key, Bell, Volume2, Camera, Check, AlertCircle, Phone } from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { soundEngine } from '../lib/soundEngine';
import { normalizePhone, PHONE_HELP } from '../lib/phone';

interface UserProfileViewProps {
  user: {
    username: string;
    fullName: string;
    email: string;
    avatarUrl: string;
    tier: string;
    points: number;
    referralCode: string;
    soundEnabled: boolean;
    musicEnabled: boolean;
    phone?: string | null;
  };
  onUpdateAvatar: () => void;
  onUpdateProfile: (data: { fullName: string; phone?: string }) => void;
  /** Returns null on success, or an error message to show the player. */
  onUpdatePassword: (newPass: string, currentPass: string) => Promise<string | null>;
}

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  user,
  onUpdateAvatar,
  onUpdateProfile,
  onUpdatePassword,
}) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone || '');
  const [phoneError, setPhoneError] = useState('');
  const [isSaved, setIsSaved] = useState(false);

  // Password state
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      setPhoneError(PHONE_HELP);
      return;
    }
    setPhoneError('');
    onUpdateProfile({ fullName, phone: cleanPhone });
    setIsSaved(true);
    soundEngine.playWinSound();
    setTimeout(() => setIsSaved(false), 2500);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 8) {
      setPassMsg({ text: 'New password must be at least 8 characters.', error: true });
      return;
    }
    if (newPass !== confirmPass) {
      setPassMsg({ text: 'Passwords do not match.', error: true });
      return;
    }

    const failure = await onUpdatePassword(newPass, currentPass);
    if (failure) {
      setPassMsg({ text: failure, error: true });
      return;
    }
    {
      setPassMsg({ text: 'Password updated successfully! ✓' });
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      soundEngine.playWinSound();
      setTimeout(() => setPassMsg(null), 3500);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl animate-fade-in">
      {/* Top Profile Card */}
      <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#0e3330] flex flex-col sm:flex-row items-center sm:items-start gap-6">
        <div className="relative group">
          <AvatarDisplay avatarId={user.avatarUrl} size="xl" />
          <button
            onClick={onUpdateAvatar}
            className="absolute -bottom-1 -right-1 p-2 rounded-full bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white hover:scale-110 shadow-md transition-transform"
            title="Choose Avatar"
          >
            <Camera className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>

        <div className="space-y-1 text-center sm:text-left flex-1">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <h2 className="text-xl font-bold text-white tracking-tight">{user.fullName}</h2>
          </div>
          <p className="text-xs text-[#9bbdb6]">@{user.username} • {user.email}</p>

          <div className="pt-3 flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs font-mono-num">
            <div className="px-3 py-1 rounded-lg bg-[#041413] border border-[#0e3330]">
              <span className="text-[#9bbdb6] mr-1.5">Referral Code:</span>
              <strong className="text-white">{user.referralCode}</strong>
            </div>
          </div>
        </div>

        <button
          onClick={onUpdateAvatar}
          className="px-4 py-2 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/30 text-xs font-semibold text-[#ff5d73] transition-all"
        >
          Change Avatar
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Personal Details Form */}
        <div className="p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-4">
          <h3 className="text-base font-bold text-white">Account Details</h3>

          <form onSubmit={handleProfileSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Username</label>
              <input
                type="text"
                value={user.username}
                disabled
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413]/60 border border-[#0e3330] text-slate-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Phone Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setPhoneError(''); }}
                placeholder="+1 555 000 0000"
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
              />
              {phoneError && <p className="text-[10px] text-rose-400 mt-1">{phoneError}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Email Address</label>
              <input
                type="email"
                value={user.email}
                disabled
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413]/60 border border-[#0e3330] text-slate-400 cursor-not-allowed"
              />
            </div>

            {isSaved && (
              <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Changes saved successfully!
              </p>
            )}

            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-bold text-xs hover:brightness-110 transition-all"
            >
              Update Profile
            </button>
          </form>
        </div>

        {/* Change Password Form */}
        <div id="change-password" className="p-6 rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-4">
          <h3 className="text-base font-bold text-white">Security & Password</h3>

          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Current Password</label>
              <input
                type="password"
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="Your current password"
                autoComplete="current-password"
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
              />
              <p className="text-[10px] text-[#9bbdb6] mt-1">Signed up with Google and never set a password? Leave this empty.</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">New Password</label>
              <input
                type="password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#9bbdb6] mb-1">Confirm New Password</label>
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Confirm password"
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                required
              />
            </div>

            {passMsg && (
              <p
                className={`text-xs font-semibold flex items-center gap-1 ${
                  passMsg.error ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {passMsg.error ? <AlertCircle className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                {passMsg.text}
              </p>
            )}

            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/40 text-white font-bold text-xs transition-all"
            >
              Update Password
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
