import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Gift, Trophy, MessageSquare, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { visiblePoll } from '../lib/poll';
import { soundEngine } from '../lib/soundEngine';
import { PushPrompt } from './PushPrompt';

interface ServerNotification {
  id: string;
  title: string;
  body: string;
  type: 'chat' | 'promo' | 'tier' | 'system';
  isRead: boolean;
  createdAt: string;
}

interface NotificationsViewProps {
  onMarkAllRead: () => void;
  onNavigateTab: (tab: any) => void;
  onUnreadChange?: (count: number) => void;
}

function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(iso).toLocaleDateString();
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({ onMarkAllRead, onUnreadChange }) => {
  const [notifications, setNotifications] = useState<ServerNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ notifications: ServerNotification[] }>('/api/notifications');
      setNotifications(r.notifications);
      onUnreadChange?.(r.notifications.filter((n) => !n.isRead).length);
    } catch {
      /* keep last known list */
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    load();
    return visiblePoll(load, 20000);
  }, [load]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    soundEngine.playWinSound();
    onMarkAllRead();
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      load();
    }
  };

  const markSingleRead = async (id: string) => {
    const was = notifications.find((n) => n.id === id);
    if (!was || was.isRead) return;
    const next = notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
    setNotifications(next);
    onUnreadChange?.(next.filter((n) => !n.isRead).length);
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    } catch {
      load();
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'promo':
        return <Gift className="w-5 h-5 text-amber-400" />;
      case 'tier':
        return <Trophy className="w-5 h-5 text-[#ff5d73]" />;
      case 'chat':
        return <MessageSquare className="w-5 h-5 text-emerald-400" />;
      default:
        return <Bell className="w-5 h-5 text-[#f76707]" />;
    }
  };

  return (
    <div className="space-y-6 max-w-4xl animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Notifications</h2>
          <p className="text-xs text-[#9bbdb6]">Offers, announcements and updates from the team.</p>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="px-3.5 py-1.5 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/40 text-xs font-semibold text-[#ff5d73] flex items-center gap-1.5 self-start cursor-pointer transition-colors"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read ({unreadCount})</span>
          </button>
        )}
      </div>

      <PushPrompt variant="toggle" />

      <div className="rounded-2xl border border-[#0e3330] bg-[#08201e] divide-y divide-[#0e3330] overflow-hidden">
        {loading && (
          <div className="p-8 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#ff5d73]" />
          </div>
        )}
        {!loading && notifications.length === 0 && (
          <div className="p-8 text-center text-xs text-[#9bbdb6]">No notifications yet.</div>
        )}
        {notifications.map((notif) => (
          <div
            key={notif.id}
            onClick={() => markSingleRead(notif.id)}
            className={`p-4 flex items-start gap-4 transition-colors cursor-pointer ${
              notif.isRead ? 'opacity-70 bg-[#08201e]' : 'bg-[#0e3330]/70 hover:bg-[#0e3330]'
            }`}
          >
            <div className="p-2.5 rounded-xl bg-[#041413] border border-[#0e3330] shrink-0">{getIcon(notif.type)}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h4 className="text-sm font-bold text-white truncate">{notif.title}</h4>
                {!notif.isRead && <span className="w-2 h-2 rounded-full bg-[#ff5d73] shrink-0 animate-pulse" />}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap break-words">{notif.body}</p>
              <span className="text-[10px] text-[#9bbdb6] mt-1 block">{timeAgo(notif.createdAt)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
