import React, { useEffect, useState } from 'react';
import { ApiError, apiFetch, setAuthToken } from '../../lib/api';
import type { UserProfile } from '../../types/portal';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminInbox } from './AdminInbox';
import { Loader2 } from 'lucide-react';
import { detachPushForLogout } from '../../lib/push';
import { soundEngine } from '../../lib/soundEngine';

interface AdminPortalProps {
  onNavigateHome: () => void;
  /** 'admin' = the admin console (/admin); 'support' = the chat support panel (/support). */
  portal?: 'admin' | 'support';
}

const AdminPortalInner: React.FC<AdminPortalProps> = ({ onNavigateHome, portal = 'admin' }) => {
  const requiredRole = portal === 'support' ? 'staff' : 'admin';
  // Background music is for the player dashboard only: silence it here.
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    soundEngine.stopMusic();
  }, [adminUser]);
  const [loading, setLoading] = useState(true);

  // White admin theme: scoped to this portal only (see .admin-light in index.css).
  useEffect(() => {
    document.body.classList.add('admin-light-body');
    return () => document.body.classList.remove('admin-light-body');
  }, []);

  // Installing the admin console to a phone's home screen should open /admin, not the player site.
  useEffect(() => {
    const link = document.getElementById('app-manifest') as HTMLLinkElement | null;
    const original = link?.getAttribute('href') ?? null;
    link?.setAttribute('href', portal === 'support' ? '/support.webmanifest' : '/admin.webmanifest');
    return () => {
      if (link && original) link.setAttribute('href', original);
    };
  }, []);

  // Check admin session on mount or refresh
  useEffect(() => {
    let mounted = true;

    // Only a real "not signed in" answer (401/403) shows the login page. A sleeping/restarting server,
    // a network blip or a 5xx keeps the saved login and simply retries.
    const checkSession = async () => {
      for (let attempt = 0; mounted; attempt++) {
        try {
          const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
          if (!mounted) return;
          if (res.user && res.user.role === 'staff' && portal === 'admin') {
            // Chat support agents work at /support (alert links may still point here).
            window.location.replace('/support' + window.location.search);
            return;
          }
          if (res.user && res.user.role === requiredRole) {
            setAdminUser(res.user);
          } else {
            setAdminUser(null);
          }
          break;
        } catch (err) {
          if (!mounted) return;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setAdminUser(null);
            break;
          }
          await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** attempt, 8000)));
        }
      }
      if (mounted) setLoading(false);
    };

    checkSession();
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    await detachPushForLogout();
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    } finally {
      setAuthToken(null);
      setAdminUser(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#041413] flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#ff5d73]" />
          <span className="text-xs uppercase tracking-widest text-[#9bbdb6]">
            Verifying Administrator Credentials...
          </span>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <AdminLoginPage
        portal={portal}
        onSuccess={(user) => setAdminUser(user)}
        onNavigateHome={onNavigateHome}
      />
    );
  }

  return (
    <AdminInbox
      adminUser={adminUser}
      mode={portal}
      onLogout={handleLogout}
      onNavigateHome={onNavigateHome}
    />
  );
};

export const AdminPortal: React.FC<AdminPortalProps> = (props) => (
  <div className="admin-light">
    <AdminPortalInner {...props} />
  </div>
);

export const SupportPortal: React.FC<Omit<AdminPortalProps, 'portal'>> = (props) => <AdminPortal {...props} portal="support" />;
