import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Search,
  Gamepad2,
  RefreshCw,
  LogOut,
  AlertCircle,
  Loader2,
  ChevronRight,
  Inbox,
  ArrowLeft,
  FileText,
  X,
  Bell,
  Users,
  Trophy,
  CreditCard,
  Tag,
  BellOff,
  Phone,
  Ban,
  UserCheck,
  ShieldAlert,
  Megaphone,
  Smartphone,
} from 'lucide-react';
import {
  apiFetch,
  fileToOutgoingAttachment,
  formatFileSize,
  validateAttachmentFile,
} from '../../lib/api';
import { visiblePoll } from '../../lib/poll';
import { ConversationList, isNewConversation, MessageThread, ReplyComposer, type ReplyComposerHandle } from './InboxParts';
import { AdminBroadcast, type AdminSection } from './AdminBroadcast';
import { ConversationLabel } from './ConversationLabel';
import { PinnedBar } from '../PinnedBar';
import type { ChatMessage, Conversation, GameLinkPayload, UserProfile } from '../../types/portal';
import { soundEngine } from '../../lib/soundEngine';
import { GAMES_CATALOG, type GameItem } from '../../data/gamingData';
import { useChatAutoScroll } from '../../lib/scroll';
import { PushPrompt } from '../PushPrompt';
import { resyncPush } from '../../lib/push';

// ---------------------------------------------------------------------------
// "New message" tracking (client-side, per browser).
// This is deliberately separate from the server's unreadCount, which keeps driving the
// "Unread" tab and its red badge exactly as before.
// ---------------------------------------------------------------------------
const SEEN_KEY = 'lv_admin_seen_v1';

function loadSeen(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface LookState {
  activeConvId: string | null;
  showMobileThread: boolean;
  view: 'inbox' | AdminSection;
}

/** True when the admin is actually looking at this conversation right now. */
function isLookingAt(convId: string, look: LookState): boolean {
  return (
    look.view === 'inbox' &&
    look.activeConvId === convId &&
    document.visibilityState === 'visible' &&
    document.hasFocus() &&
    (window.matchMedia('(min-width: 768px)').matches || look.showMobileThread)
  );
}

interface InboxToast {
  id: string;
  convId: string;
  name: string;
  preview: string;
}

interface AdminInboxProps {
  adminUser: UserProfile;
  /** 'support' = the chat support panel (/support): limited menu, no player personal info. */
  mode?: 'admin' | 'support';
  onLogout: () => void;
  onNavigateHome: () => void;
}

export const AdminInbox: React.FC<AdminInboxProps> = ({ adminUser, mode = 'admin', onLogout, onNavigateHome }) => {
  const support = mode === 'support';
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [otherSeenAt, setOtherSeenAt] = useState<string | null>(null);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [savingLabel, setSavingLabel] = useState(false);
  const [labelFilter, setLabelFilter] = useState<string>(''); // '' = every label, '__none__' = chats without a label
  const [showMobileThread, setShowMobileThread] = useState(false);
  const [view, setView] = useState<'inbox' | AdminSection>('inbox');

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'unread' | 'spam'>('all');

  // Reply Draft
  // The text lives inside <ReplyComposer>, so typing re-renders only that box, never the chat list.
  const composerRef = useRef<ReplyComposerHandle>(null);
  const draftRef = useRef('');
  const [selectedGamePayload, setSelectedGamePayload] = useState<GameItem | null>(null);
  const [showGamePicker, setShowGamePicker] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const navCloseTimer = useRef<number | null>(null);
  const openNav = () => {
    if (navCloseTimer.current) window.clearTimeout(navCloseTimer.current);
    setNavOpen(true);
  };
  const scheduleCloseNav = () => {
    if (navCloseTimer.current) window.clearTimeout(navCloseTimer.current);
    navCloseTimer.current = window.setTimeout(() => setNavOpen(false), 350);
  };
  const [error, setError] = useState<string | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const previousMessageCountRef = useRef<number>(0);

  // New-message alerts
  const [seenMap, setSeenMap] = useState<Record<string, string>>(loadSeen);
  const [toasts, setToasts] = useState<InboxToast[]>([]);
  // Versions of the data on screen; the server answers a poll with "unchanged" when they still match.
  const convsVersionRef = useRef('');
  const msgsVersionRef = useRef({ convId: '', version: '' });
  const prevLastAtRef = useRef<Map<string, string> | null>(null); // conversation -> lastMessageAt from previous poll
  const lookRef = useRef<LookState>({ activeConvId: null, showMobileThread: false, view: 'inbox' });
  lookRef.current = { activeConvId, showMobileThread, view };

  const isNewConv = useCallback((c: Conversation) => isNewConversation(c, seenMap), [seenMap]);

  const markSeen = useCallback((convId: string, at?: string) => {
    if (!at) return;
    setSeenMap((prev) => {
      if ((prev[convId] || '') >= at) return prev;
      const next = { ...prev, [convId]: at };
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const openConversation = useCallback((id: string) => {
    soundEngine.playClickSound();
    setView('inbox');
    setActiveConvId(id);
    setShowMobileThread(true);
    setToasts((prev) => prev.filter((t) => t.convId !== id));
  }, []);

  // Active conversation object
  const activeConversation = conversations.find((c) => c.id === activeConvId);

  // Load conversations from backend
  const loadConversations = useCallback(async (isPolling = false) => {
    try {
      const res = await apiFetch<{ conversations?: Conversation[]; version?: string; unchanged?: boolean }>(
        `/api/conversations${isPolling && convsVersionRef.current ? `?v=${convsVersionRef.current}` : ''}`
      );
      if (res.conversations) {
        convsVersionRef.current = res.version || '';
        setConversations(res.conversations);

        // Detect player messages that arrived since the previous poll (skipped on the very first load).
        const prev = prevLastAtRef.current;
        if (prev) {
          const incoming = res.conversations.filter(
            (c) => !c.isSpam && c.lastSenderRole === 'customer' && (c.lastMessageAt || '') > (prev.get(c.id) ?? '')
          );
          if (incoming.length > 0) {
            // The open thread already plays its own sound while polling; every other conversation gets one here.
            if (incoming.some((c) => c.id !== lookRef.current.activeConvId)) soundEngine.playMessageSound();
            const fresh = incoming.filter((c) => !isLookingAt(c.id, lookRef.current)).slice(0, 3);
            if (fresh.length > 0) {
              const added: InboxToast[] = fresh.map((c) => ({
                id: `${c.id}_${c.lastMessageAt}`,
                convId: c.id,
                name: c.customerName || 'Player',
                preview: c.lastMessage || c.subject,
              }));
              setToasts((p) => [...added, ...p.filter((t) => !added.some((a) => a.convId === t.convId))].slice(0, 3));
              added.forEach((a) => setTimeout(() => dismissToast(a.id), 9000));
            }
          }
        }
        prevLastAtRef.current = new Map(res.conversations.map((c) => [c.id, c.lastMessageAt || '']));

        // Auto-select a conversation if none selected yet (a tapped push notification deep-links via ?c=)
        if (!lookRef.current.activeConvId && res.conversations.length > 0 && !isPolling) {
          const deepLinked = new URLSearchParams(window.location.search).get('c');
          const target = deepLinked && res.conversations.some((c) => c.id === deepLinked) ? deepLinked : (res.conversations.find((c) => !c.isSpam) || res.conversations[0]).id;
          setActiveConvId(target);
          if (target === deepLinked) setShowMobileThread(true);
        }
      }
    } catch (err) {
      if (!isPolling) {
        setError(err instanceof Error ? err.message : 'Unable to load conversations.');
      }
    } finally {
      if (!isPolling) {
        setLoadingConvs(false);
      }
    }
  }, [dismissToast]);

  // Load message thread for active conversation
  const loadMessages = useCallback(async (convId: string, isPolling = false) => {
    if (!isPolling) setLoadingMessages(true);
    try {
      const params = new URLSearchParams();
      if (isLookingAt(convId, lookRef.current)) params.set('viewing', '1');
      if (isPolling && msgsVersionRef.current.convId === convId) params.set('v', msgsVersionRef.current.version);
      const res = await apiFetch<{ messages?: ChatMessage[]; otherSeenAt?: string | null; version?: string; unchanged?: boolean }>(
        `/api/conversations/${convId}/messages?${params}`
      );
      // A slow answer for a chat the admin has already left must not be shown under the new player's name.
      if (convId !== lookRef.current.activeConvId || res.unchanged) return;
      msgsVersionRef.current = { convId, version: res.version || '' };
      setOtherSeenAt(res.otherSeenAt ?? null);
      if (res.messages) {
        if (isPolling && res.messages.length > previousMessageCountRef.current) {
          // Play sound on incoming new customer message
          const lastMsg = res.messages[res.messages.length - 1];
          if (lastMsg.senderRole === 'customer') {
            soundEngine.playMessageSound();
          }
        }
        previousMessageCountRef.current = res.messages.length;
        setMessages(res.messages);
      }
    } catch (err) {
      if (!isPolling) {
        setError(err instanceof Error ? err.message : 'Failed to load messages.');
      }
    } finally {
      if (!isPolling && convId === lookRef.current.activeConvId) {
        setLoadingMessages(false);
      }
    }
  }, []);

  // Mount effect
  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // When active conversation changes, load its messages
  useEffect(() => {
    if (activeConvId) {
      loadMessages(activeConvId);
    } else {
      setMessages([]);
    }
  }, [activeConvId, loadMessages]);

  // Polling (see visiblePoll) & instant sync on window focus
  useEffect(() => {
    // Every 3s while visible; every 30s while hidden (so new-message alerts still arrive).
    const stopPoll = visiblePoll(() => {
      loadConversations(true);
      if (activeConvId) {
        loadMessages(activeConvId, true);
      }
    }, 3000, 30000);

    const onFocus = () => {
      loadConversations(true);
      if (activeConvId) {
        loadMessages(activeConvId, true);
      }
    };
    window.addEventListener('focus', onFocus);

    return () => {
      stopPoll();
      window.removeEventListener('focus', onFocus);
    };
  }, [activeConvId, loadConversations, loadMessages]);

  useChatAutoScroll(messagesEndRef, messages);

  // Conversation counts as "seen" once the admin is really looking at it (tab visible + focused).
  useEffect(() => {
    if (!activeConvId) return;
    const conv = conversations.find((c) => c.id === activeConvId);
    if (!conv) return;
    const check = () => {
      if (isLookingAt(conv.id, lookRef.current)) markSeen(conv.id, conv.lastMessageAt);
    };
    check();
    window.addEventListener('focus', check);
    window.addEventListener('resize', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('resize', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [activeConvId, conversations, showMobileThread, view, markSeen]);

  // Number of conversations with a player message nobody has looked at yet.
  const newCount = useMemo(() => conversations.filter(isNewConv).length, [conversations, isNewConv]);

  // Browser tab title + app-icon badge: visible even when this tab is in the background.
  const baseTitleRef = useRef(typeof document !== 'undefined' ? document.title : '');
  useEffect(() => {
    const base = baseTitleRef.current;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (newCount === 0) {
      document.title = base;
      nav.clearAppBadge?.().catch(() => {});
      return;
    }
    nav.setAppBadge?.(newCount).catch(() => {});
    let flip = false;
    const tick = () => {
      flip = !flip;
      document.title = document.hidden && flip ? '🔴 New message!' : `(${newCount}) New message${newCount > 1 ? 's' : ''} • Social Spin Admin`;
    };
    tick();
    const timer = setInterval(tick, 1200);
    return () => clearInterval(timer);
  }, [newCount]);
  useEffect(() => {
    const base = baseTitleRef.current;
    return () => {
      document.title = base;
    };
  }, []);

  // Keep this device's alert subscription linked to the signed-in admin; handle notification taps.
  useEffect(() => {
    resyncPush();
    const onSwMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'open-url' || typeof e.data.url !== 'string') return;
      try {
        const c = new URL(e.data.url).searchParams.get('c');
        if (c) {
          openConversation(c);
          loadConversations(true);
        }
      } catch {
        /* ignore */
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onSwMessage);
  }, [openConversation, loadConversations]);

  const jumpToNewest = () => {
    const target = conversations.find(isNewConv);
    if (!target) return;
    setSearchQuery('');
    setFilterTab('all');
    openConversation(target.id);
  };

  // Filter conversations based on tab and search
  const deferredSearch = useDeferredValue(searchQuery);
  const filteredConversations = useMemo(() => conversations.filter((c) => {
    // Search by name, email, or user id
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      const matchName = (c.customerName || '').toLowerCase().includes(q);
      const matchEmail = support ? false : (c.customerEmail || '').toLowerCase().includes(q);
      const matchId = (c.userId || '').toLowerCase().includes(q);
      const matchSubj = (c.subject || '').toLowerCase().includes(q);
      const matchLabel = (c.labels || []).some((l) => l.toLowerCase().includes(q));
      if (!matchName && !matchEmail && !matchId && !matchSubj && !matchLabel) {
        return false;
      }
    }

    if (labelFilter === '__none__' && (c.labels || []).length > 0) return false;
    if (labelFilter && labelFilter !== '__none__' && !(c.labels || []).some((l) => l.toLowerCase() === labelFilter.toLowerCase())) return false;

    if (filterTab === 'spam') return !!c.isSpam;
    if (c.isSpam) return false;
    if (filterTab === 'unread') return isNewConv(c);
    return true;
  }), [conversations, deferredSearch, labelFilter, filterTab, isNewConv, support]);

  // Calculate badge counts
  const spamCount = useMemo(() => conversations.filter((c) => c.isSpam).length, [conversations]);
  const totalCount = conversations.length - spamCount;
  // Unread = player messages nobody has opened yet; the badge drops as you open chats.
  const unreadCount = newCount;
  // Every label currently in use (case-insensitive), with how many chats carry it.
  const usedLabels = useMemo(() => {
    const labelCounts = new Map<string, { text: string; count: number }>();
    conversations.forEach((c) => {
      (c.labels || []).forEach((label) => {
        const key = label.toLowerCase();
        const entry = labelCounts.get(key);
        if (entry) entry.count += 1;
        else labelCounts.set(key, { text: label, count: 1 });
      });
    });
    return Array.from(labelCounts.values()).sort((a, b) => a.text.localeCompare(b.text));
  }, [conversations]);

  // Send admin reply
  const handleSendReply = async (text: string) => {
    const trimmed = text.trim();
    if (!activeConvId || (!trimmed && !pendingFile) || sending) return;

    const fileToSend = pendingFile;
    let outgoing: Awaited<ReturnType<typeof fileToOutgoingAttachment>> | undefined;
    if (fileToSend) {
      const problem = validateAttachmentFile(fileToSend);
      if (problem) {
        setError(problem);
        return;
      }
      try {
        outgoing = await fileToOutgoingAttachment(fileToSend);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read the selected file.');
        return;
      }
    }
    const payload: Partial<GameLinkPayload> | undefined = selectedGamePayload
      ? {
          gameId: selectedGamePayload.id,
          gameName: selectedGamePayload.name,
          downloadUrl: selectedGamePayload.downloadUrl || `https://dl.your-domain.com/${selectedGamePayload.slug}`,
          playUrl: selectedGamePayload.downloadUrl || `https://play.your-domain.com/${selectedGamePayload.slug}`,
        }
      : undefined;

    composerRef.current?.setText('');
    setPendingFile(null);
    setSelectedGamePayload(null);
    setShowGamePicker(false);
    setSending(true);
    setError(null);
    soundEngine.playMessageSound();

    // Optimistically show reply in thread immediately
    const optMsg: ChatMessage = {
      id: 'opt_' + Date.now(),
      conversationId: activeConvId,
      senderId: adminUser.id,
      senderRole: 'admin',
      senderName: adminUser.name,
      body: trimmed,
      createdAt: new Date().toISOString(),
      gameLinkPayload: payload as GameLinkPayload,
      attachment:
        fileToSend && outgoing
          ? {
              id: '',
              name: fileToSend.name,
              type: outgoing.type,
              size: fileToSend.size,
              localUrl: outgoing.type.startsWith('image/') ? URL.createObjectURL(fileToSend) : undefined,
            }
          : null,
    };
    setMessages((prev) => [...prev, optMsg]);

    try {
      await apiFetch<{ ok: boolean }>(`/api/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: trimmed,
          gamePayload: payload,
          attachment: outgoing,
        }),
      });

      // Refresh messages and conversations list immediately
      await loadMessages(activeConvId, true);
      await loadConversations(true);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optMsg.id));
      draftRef.current = trimmed;
      composerRef.current?.setText(trimmed);
      if (fileToSend) setPendingFile(fileToSend);
      setError(err instanceof Error ? err.message : 'Failed to deliver reply.');
    } finally {
      setSending(false);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateAttachmentFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPendingFile(file);
  };

  // Update conversation status (Open, Pending, Resolved)
  // Save the full list of custom labels on the open chat (admin-only; players never see them).
  const handleSetLabels = async (labels: string[]) => {
    if (!activeConvId || savingLabel) return;
    setSavingLabel(true);
    soundEngine.playClickSound();
    try {
      const res = await apiFetch<{ ok: boolean; labels: string[] }>(`/api/staff/conversations/${activeConvId}/label`, {
        method: 'PATCH',
        body: JSON.stringify({ labels }),
      });
      setConversations((prev) => prev.map((c) => (c.id === activeConvId ? { ...c, labels: res.labels } : c)));
      // If this was the last chat with the label we are filtering by, go back to showing everything.
      const f = labelFilter.toLowerCase();
      if (f && f !== '__none__') {
        const stillUsed = conversations.some(
          (c) => (c.id === activeConvId ? res.labels : c.labels || []).some((l) => l.toLowerCase() === f)
        );
        if (!stillUsed) setLabelFilter('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save labels.');
    } finally {
      setSavingLabel(false);
    }
  };

  // Pin or unpin a message (shared with the player: they see the same pins).
  const handleTogglePin = useCallback(async (m: ChatMessage, forcePinned?: boolean) => {
    if (!activeConvId || m.id.startsWith('opt')) return;
    const pinned = forcePinned ?? !m.pinnedAt;
    try {
      const res = await apiFetch<{ pinnedAt: string | null; pinnedByName: string | null }>(
        `/api/conversations/${activeConvId}/messages/${m.id}/pin`,
        { method: 'POST', body: JSON.stringify({ pinned }) }
      );
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, pinnedAt: res.pinnedAt, pinnedByName: res.pinnedByName } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pin the message.');
    }
  }, [activeConvId]);

  const jumpToMessage = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Move the open chat into / out of the spam box.
  const handleToggleSpam = async () => {
    if (!activeConvId || !activeConversation || busyAction) return;
    const next = !activeConversation.isSpam;
    setBusyAction(true);
    soundEngine.playClickSound();
    try {
      await apiFetch(`/api/staff/conversations/${activeConvId}/spam`, { method: 'PATCH', body: JSON.stringify({ spam: next }) });
      setConversations((prev) => prev.map((c) => (c.id === activeConvId ? { ...c, isSpam: next } : c)));
      if (next) {
        // Chat left the main inbox: go back to the list (mobile) and pick the next normal chat on desktop.
        setShowMobileThread(false);
        const nextConv = conversations.find((c) => c.id !== activeConvId && !c.isSpam);
        setActiveConvId(nextConv ? nextConv.id : null);
      } else {
        setFilterTab('all');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the spam box.');
    } finally {
      setBusyAction(false);
    }
  };

  // Suspend / reactivate the player's account (admins only).
  const handleToggleSuspend = async () => {
    if (!activeConversation || busyAction) return;
    const suspending = activeConversation.customerStatus !== 'suspended';
    const who = activeConversation.customerName || 'this player';
    if (!window.confirm(suspending ? `Suspend ${who}'s account? They will be signed out and unable to log in.` : `Reactivate ${who}'s account?`)) return;
    setBusyAction(true);
    soundEngine.playClickSound();
    try {
      await apiFetch(`/api/admin/users/${activeConversation.userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: suspending ? 'suspended' : 'active' }),
      });
      const uid = activeConversation.userId;
      setConversations((prev) => prev.map((c) => (c.userId === uid ? { ...c, customerStatus: suspending ? 'suspended' : 'active' } : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the account.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="h-screen bg-[#041413] text-white flex flex-col antialiased overflow-hidden">
      {/* ====================================================================
          1. TOP ADMIN CONTROL BAR
          ==================================================================== */}
      <header className="h-16 px-6 bg-[#08201e] border-b border-[#0e3330] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {(adminUser.role === 'admin' || support) && (
            <button
              type="button"
              aria-label="Menu"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((o) => !o)}
              onMouseEnter={openNav}
              onMouseLeave={scheduleCloseNav}
              className="w-10 h-10 rounded-xl bg-[#041413] border border-[#0e3330] hover:border-[#ff5d73]/60 flex flex-col items-center justify-center gap-[5px] cursor-pointer transition-colors duration-200"
            >
              <span className="block w-5 h-0.5 rounded bg-white" />
              <span className="block w-5 h-0.5 rounded bg-white" />
              <span className="block w-5 h-0.5 rounded bg-white" />
            </button>
          )}
          <div className="w-9 h-9 rounded-full overflow-hidden border border-[#ff5d73]/40 shadow-md shadow-[#ff5d73]/20 shrink-0">
            <img
              src="/logo.svg"
              alt="Social Spin"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-tight text-white">
                SOCIAL SPIN <span className="text-[#ff5d73]">{support ? 'CHAT SUPPORT' : 'ADMIN CONSOLE'}</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold flex items-center gap-1 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Sync (2.5s)
              </span>
            </div>
            <span className="text-[10px] font-semibold text-[#9bbdb6]">
              Real-Time Player Support Inbox &amp; Message Dispatch
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {newCount > 0 && (
            <button
              type="button"
              onClick={jumpToNewest}
              title="Open the newest unseen message"
              className="relative flex items-center gap-2 px-3.5 py-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-xs font-black shadow-lg shadow-[#ff5d73]/40 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              <Bell className="w-4 h-4 fill-current lv-bell-ring" />
              <span>
                {newCount} new message{newCount > 1 ? 's' : ''}
              </span>
            </button>
          )}

          <PushPrompt variant="admin" />

          <button
            onClick={() => {
              loadConversations();
              if (activeConvId) loadMessages(activeConvId);
            }}
            className="p-2 rounded-xl bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white hover:border-[#ff5d73]/40 transition-colors"
            title="Refresh inbox"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {!support && <button
            onClick={onNavigateHome}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#041413] border border-[#0e3330] text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            <span>🌐 View Website</span>
          </button>}

          <div className="h-6 w-px bg-[#0e3330] hidden sm:block" />

          {/* Admin User Info */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#041413] border border-[#0e3330]">
            <div className="w-7 h-7 rounded-lg bg-[#f76707]/20 text-[#f76707] flex items-center justify-center font-bold text-xs">
              🛡️
            </div>
            <div className="text-left hidden md:block">
              <span className="text-xs font-bold text-white block leading-tight">{adminUser.name}</span>
              <span className="text-[10px] font-semibold text-[#ff5d73] uppercase tracking-wider">
                {adminUser.role}
              </span>
            </div>
          </div>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 hover:bg-red-500/25 text-xs font-bold transition-colors"
            title="Sign out of Administrator Session"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* ====================================================================
          2. MAIN SPLIT INBOX (SIDEBAR + CONVERSATION THREAD)
          ==================================================================== */}
      <div className="flex-1 flex overflow-hidden relative">
        {(adminUser.role === 'admin' || support) && (
          <div className="absolute inset-y-0 left-0 z-40 group flex">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setNavOpen((o) => !o)}
              className="w-3 h-full bg-gradient-to-r from-[#ff5d73]/25 to-transparent hover:from-[#ff5d73]/50 flex items-center cursor-pointer"
            >
              <ChevronRight className="w-3 h-3 text-[#ff5d73] opacity-70" />
            </button>
          <nav aria-label="Admin sections" onMouseEnter={openNav} onMouseLeave={scheduleCloseNav} className={`absolute left-0 inset-y-0 w-56 bg-[#08201e] border-r border-[#0e3330] shadow-2xl shadow-black/60 py-3 flex flex-col gap-1 transition-transform duration-200 ease-out ${navOpen ? 'translate-x-0' : '-translate-x-full group-hover:translate-x-0'}`}>
            {([
              { id: 'inbox' as const, label: 'Inbox', Icon: Inbox },
              { id: 'broadcast' as const, label: 'Broadcast', Icon: Megaphone },
              { id: 'notifications' as const, label: 'Notifications', Icon: Bell },
              { id: 'players' as const, label: 'Player accounts', Icon: Users },
              { id: 'leaderboard' as const, label: 'Leaderboard', Icon: Trophy },
              { id: 'gametags' as const, label: 'Game tags', Icon: Tag },
              { id: 'payments' as const, label: 'Payment links', Icon: CreditCard },
              { id: 'agents' as const, label: 'Support agents', Icon: UserCheck },
            ]).filter((item) => !support || item.id === 'inbox' || item.id === 'broadcast' || item.id === 'notifications').map(({ id, label, Icon }) => {
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setView(id);
                    setNavOpen(false);
                  }}
                  aria-current={active ? 'page' : undefined}
                  title={label}
                  className={`relative flex items-center justify-start gap-3 px-4 py-3 text-sm font-bold border-l-4 transition-colors duration-200 cursor-pointer ${
                    active
                      ? 'border-[#ff5d73] bg-gradient-to-r from-[#ff5d73]/20 to-transparent text-white'
                      : 'border-transparent text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#ff5d73]' : ''}`} />
                  <span>{label}</span>
                  {id === 'inbox' && newCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 md:static md:ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center">
                      {newCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          </div>
        )}
        <div className="flex-1 min-w-0 flex overflow-hidden">
      {view !== 'inbox' && (adminUser.role === 'admin' || support) ? (
        <AdminBroadcast section={view} mode={mode} />
      ) : (
      <div className="flex-1 flex overflow-hidden">
        {/* ==========================================
            LEFT SIDEBAR: INBOX CONVERSATION LIST
            ========================================== */}
        <aside className={`w-full md:w-80 lg:w-96 bg-[#08201e] border-r border-[#0e3330] flex flex-col shrink-0 ${showMobileThread ? 'hidden md:flex' : 'flex'}`}>
          {/* Search bar */}
          <div className="p-3 border-b border-[#0e3330] space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player name, email, ID..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73] transition-all"
              />
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1">
              <button
                onClick={() => setFilterTab('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all ${
                  filterTab === 'all'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                All ({totalCount})
              </button>
              <button
                onClick={() => setFilterTab('unread')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all flex items-center gap-1 ${
                  filterTab === 'unread'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                <span>Unread</span>
                {unreadCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[9px] flex items-center justify-center font-black">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setFilterTab('spam')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all ${
                  filterTab === 'spam'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-[#0e3330]'
                }`}
              >
                Spam ({spamCount})
              </button>
            </div>

            {/* Label filter: only shown once at least one chat has a label */}
            {usedLabels.length > 0 && (
              <div className="flex items-center gap-2 pt-1">
                <Tag className="w-3.5 h-3.5 text-[#9bbdb6] shrink-0" />
                <select
                  value={labelFilter}
                  onChange={(e) => setLabelFilter(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-lg bg-[#041413] border border-[#0e3330] text-slate-200 focus:outline-none focus:border-[#ff5d73] cursor-pointer"
                  aria-label="Filter chats by label"
                >
                  <option value="">All labels</option>
                  {usedLabels.map((l) => (
                    <option key={l.text.toLowerCase()} value={l.text}>
                      {l.text} ({l.count})
                    </option>
                  ))}
                  <option value="__none__">No label</option>
                </select>
              </div>
            )}
          </div>

          {/* Conversation Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#0e3330]/60">
            {loadingConvs ? (
              <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#ff5d73]" />
                <span>Loading real player messages...</span>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <Inbox className="w-8 h-8 text-slate-600 mb-1" />
                <span className="font-semibold text-slate-300">No support tickets found</span>
                <span className="text-[11px] text-[#9bbdb6]">
                  {searchQuery ? 'Try clearing your search query' : 'New player messages will appear here live'}
                </span>
              </div>
            ) : (
              <ConversationList
                conversations={filteredConversations}
                resetKey={`${deferredSearch}|${labelFilter}|${filterTab}`}
                activeConvId={activeConvId}
                seenMap={seenMap}
                support={support}
                onOpen={openConversation}
              />
            )}
          </div>
        </aside>

        {/* ==========================================
            RIGHT PANEL: ACTIVE CONVERSATION THREAD
            ========================================== */}
        <main className={`flex-1 flex flex-col bg-[#041413] overflow-hidden ${!showMobileThread ? 'hidden md:flex' : 'flex'}`}>
          {activeConversation ? (
            <>
              {/* Conversation Header */}
              <div className="px-4 sm:px-6 py-3.5 bg-[#08201e] border-b border-[#0e3330] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowMobileThread(false)}
                    className="md:hidden p-1.5 rounded-lg bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white shrink-0 cursor-pointer"
                    aria-label="Back to conversations"
                    title="Back to inbox"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="w-10 h-10 rounded-xl bg-[#ff5d73]/20 text-[#ff5d73] flex items-center justify-center font-bold text-base">
                    👤
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-extrabold text-white">
                        {activeConversation.customerName || 'Player'}
                      </h2>
                      {activeConversation.customerTier && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#f76707]/20 text-rose-300 border border-[#f76707]/40">
                          {activeConversation.customerTier} Tier
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-[#9bbdb6] font-mono mt-0.5">
                      <span>{activeConversation.customerEmail}</span>
                      {activeConversation.referredByCode && (
                        <>
                          <span>•</span>
                          <span
                            className="text-[#F59E0B] font-sans font-semibold text-[11px]"
                            title={activeConversation.referredByName ? `Referred by ${activeConversation.referredByName}` : 'Code the player entered (not linked to a player)'}
                          >
                            Referral: {activeConversation.referredByCode}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                      {!support && <span className="flex items-center gap-1 text-slate-300 font-mono">
                        <Phone className="w-3 h-3 text-[#9bbdb6]" />
                        {activeConversation.customerPhone || 'No phone number'}
                      </span>}
                      {activeConversation.notifStatus === 'on' ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                          <Bell className="w-3 h-3" /> Notifications on
                        </span>
                      ) : activeConversation.notifStatus === 'blocked' ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                          <BellOff className="w-3 h-3" /> Notifications blocked
                        </span>
                      ) : activeConversation.notifStatus === 'off' ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30 font-bold">
                          <BellOff className="w-3 h-3" /> Notifications off
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-400 border border-slate-500/30 font-bold">
                          <BellOff className="w-3 h-3" /> Notifications unknown
                        </span>
                      )}
                      {activeConversation.appInstalled ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                          <Smartphone className="w-3 h-3" /> App installed
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-400 border border-slate-500/30 font-bold">
                          <Smartphone className="w-3 h-3" /> App not installed
                        </span>
                      )}
                      {activeConversation.customerStatus === 'suspended' && (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 font-black uppercase tracking-wider">
                          Suspended
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSpam}
                    disabled={busyAction}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#041413] border border-[#0e3330] text-xs font-bold text-slate-300 hover:text-white hover:border-amber-400/50 disabled:opacity-50 cursor-pointer transition-colors"
                    title={activeConversation.isSpam ? 'Move back to the inbox' : 'Move this chat to the spam box'}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    {activeConversation.isSpam ? 'Not spam' : 'Spam'}
                  </button>
                  {adminUser.role === 'admin' && activeConversation.customerRole === 'customer' && (
                    <button
                      type="button"
                      onClick={handleToggleSuspend}
                      disabled={busyAction}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors ${
                        activeConversation.customerStatus === 'suspended'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-red-500/15 border-red-500/30 text-red-400 hover:bg-red-500/25'
                      }`}
                      title={activeConversation.customerStatus === 'suspended' ? 'Reactivate this account' : 'Suspend this account'}
                    >
                      {activeConversation.customerStatus === 'suspended' ? <UserCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                      {activeConversation.customerStatus === 'suspended' ? 'Unsuspend' : 'Suspend'}
                    </button>
                  )}
                </div>
              </div>

              {/* Custom label for this chat (admin-only) */}
              <ConversationLabel
                labels={activeConversation.labels || []}
                existingLabels={usedLabels.map((l) => l.text)}
                saving={savingLabel}
                onSave={handleSetLabels}
              />

              {/* Pinned messages (visible to the player too) */}
              <PinnedBar
                items={messages
                  .filter((m) => m.pinnedAt)
                  .sort((a, b) => String(a.pinnedAt).localeCompare(String(b.pinnedAt)))
                  .map((m) => ({
                    id: m.id,
                    author: m.senderName,
                    text: m.body || (m.attachment ? '📎 Attachment' : m.gameLinkPayload ? `🎮 ${m.gameLinkPayload.gameName}` : ''),
                  }))}
                onJump={jumpToMessage}
                onUnpin={(id) => {
                  const m = messages.find((x) => x.id === id);
                  if (m) void handleTogglePin(m, false);
                }}
              />

              {/* Message Thread History */}
              <MessageThread
                messages={messages}
                loading={loadingMessages}
                otherSeenAt={otherSeenAt}
                onTogglePin={handleTogglePin}
                endRef={messagesEndRef}
              />

              {/* Game Link Picker Drawer if opened */}
              {showGamePicker && (
                <div className="p-4 bg-[#08201e] border-t border-[#0e3330] animate-fade-in space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Gamepad2 className="w-4 h-4 text-[#ff5d73]" />
                      <span>Select Verified Game Link to Deliver to Player</span>
                    </span>
                    <button
                      onClick={() => setShowGamePicker(false)}
                      className="text-xs text-[#9bbdb6] hover:text-white"
                    >
                      Close
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-40 overflow-y-auto">
                    {GAMES_CATALOG.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setSelectedGamePayload(g);
                          setShowGamePicker(false);
                          if (!draftRef.current) {
                            composerRef.current?.setText(`Here are the official access and launcher details for ${g.name}. Enjoy playing!`);
                          }
                        }}
                        className={`p-2 rounded-xl text-left border text-xs transition-all ${
                          selectedGamePayload?.id === g.id
                            ? 'bg-[#ff5d73]/20 border-[#ff5d73] text-white'
                            : 'bg-[#041413] border-[#0e3330] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span className="font-bold block truncate">{g.name}</span>
                        <span className="text-[10px] text-[#9bbdb6]">{g.categoryLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Attached Game Badge */}
              {selectedGamePayload && (
                <div className="px-6 py-2 bg-[#08201e] border-t border-[#0e3330] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-[#ff5d73] font-bold">Attached Game Pass:</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#ff5d73]/10 text-white font-medium border border-[#ff5d73]/30">
                      🎮 {selectedGamePayload.name}
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedGamePayload(null)}
                    className="text-xs text-rose-400 hover:underline font-semibold"
                  >
                    Remove
                  </button>
                </div>
              )}

              {/* Pending attachment preview */}
              {pendingFile && (
                <div className="px-6 py-2 bg-[#08201e] border-t border-[#0e3330] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#ff5d73] shrink-0" />
                    <span className="text-white font-medium truncate">{pendingFile.name}</span>
                    <span className="text-[10px] text-[#9bbdb6] shrink-0">{formatFileSize(pendingFile.size)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="text-xs text-rose-400 hover:underline font-semibold flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              )}

              {/* Admin Reply Composer */}
              <ReplyComposer
                ref={composerRef}
                draftRef={draftRef}
                playerName={activeConversation.customerName || 'player'}
                hasFile={!!pendingFile}
                sending={sending}
                onSend={handleSendReply}
                onFileSelected={handleFileSelected}
              />
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-[#08201e] border border-[#0e3330] flex items-center justify-center text-[#ff5d73] text-2xl shadow-xl">
                💬
              </div>
              <h3 className="text-base font-bold text-white">Select a Conversation</h3>
              <p className="text-xs text-[#9bbdb6] max-w-sm">
                Choose a player support ticket from the list on the left to view the thread history, change status, and dispatch replies.
              </p>
            </div>
          )}
        </main>
      </div>
      )}
        </div>
      </div>

      {/* New-message toasts: slide in from the top right, click to open the conversation */}
      {toasts.length > 0 && (
        <div className="fixed top-20 right-4 z-50 flex flex-col gap-2 w-[min(22rem,calc(100vw-2rem))]" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="button"
              tabIndex={0}
              onClick={() => openConversation(t.convId)}
              onKeyDown={(e) => e.key === 'Enter' && openConversation(t.convId)}
              className="lv-toast flex items-start gap-3 p-3.5 rounded-2xl bg-[#08201e] border border-[#ff5d73]/60 shadow-2xl shadow-[#ff5d73]/25 cursor-pointer hover:border-[#ff5d73] transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 fill-current" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white truncate">{t.name}</span>
                  <span className="text-[9px] font-black text-[#ff5d73] tracking-wider shrink-0">NEW MESSAGE</span>
                </div>
                <p className="text-xs text-slate-300 line-clamp-2 mt-0.5 break-words">{t.preview}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissToast(t.id);
                }}
                className="p-1 rounded-lg text-[#9bbdb6] hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
