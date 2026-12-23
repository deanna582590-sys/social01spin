import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  Minus,
  Paperclip,
  ExternalLink,
  Bot,
  User,
  Shield,
  Loader2,
  RefreshCw,
  AlertCircle,
  X,
  FileText,
  Pin,
  PinOff,
} from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';
import type { GameItem } from '../data/gamingData';
import {
  apiFetch,
  ATTACHMENT_ACCEPT,
  fileToOutgoingAttachment,
  formatFileSize,
  validateAttachmentFile,
  getActiveToken,
} from '../lib/api';
import { visiblePoll } from '../lib/poll';
import type { ChatAttachmentMeta, ChatMessage as ApiChatMessage, Conversation, GameLinkPayload } from '../types/portal';
import { ChatAttachment } from './ChatAttachment';
import { useChatAutoScroll } from '../lib/scroll';
import Linkify from './Linkify';
import { PinnedBar } from './PinnedBar';
import { PushPrompt } from './PushPrompt';
import { MessageReceipt, receiptFor } from './MessageReceipt';

export interface ChatMessage {
  id: string;
  sender: 'agent' | 'user' | 'bot';
  senderName: string;
  text: string;
  timestamp: string;
  attachment?: ChatAttachmentMeta | null;
  pinnedAt?: string | null;
  createdAt?: string;
  gamePayload?: {
    gameName: string;
    downloadUrl: string;
    playUrl?: string;
    accountUsername?: string;
  };
}

interface SupportChatProps {
  isFloating?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  currentUser: {
    id?: string;
    username: string;
    email: string;
    fullName: string;
  };
  initialGameIntent?: GameItem | null;
  prefillMessage?: string | null;
  onAwardPoints?: (pts: number, reason: string) => void;
}

export const SupportChatWidget: React.FC<SupportChatProps> = ({
  isFloating = false,
  isOpen = true,
  onClose,
  currentUser,
  initialGameIntent,
  prefillMessage,
  onAwardPoints,
}) => {
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [otherSeenAt, setOtherSeenAt] = useState<string | null>(null);
  // True only while the player can actually see this chat (floating panel open, tab visible and focused).
  const viewingRef = useRef(false);
  viewingRef.current =
    (!isFloating || isOpen) && typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastMessageCountRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const messagesBoxRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const [keyboardHeight, setKeyboardHeight] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // Format timestamp for display
  const formatTime = (isoString?: string) => {
    if (!isoString) return 'Just now';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return 'Just now';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'Just now';
    }
  };

  // Convert API message to UI message
  const mapApiMessage = (m: ApiChatMessage): ChatMessage => {
    const isPlayer = m.senderRole === 'customer' || (Boolean(currentUser?.id) && m.senderId === currentUser.id);
    return {
      id: m.id,
      sender: isPlayer ? 'user' : 'agent',
      senderName: isPlayer
        ? (m.senderName || currentUser.fullName || currentUser.username || 'Player')
        : (m.senderName || 'Social Spin Support'),
      text: m.body,
      timestamp: formatTime(m.createdAt),
      attachment: m.attachment || null,
      pinnedAt: m.pinnedAt || null,
      createdAt: m.createdAt,
      gamePayload: m.gameLinkPayload
        ? {
            gameName: m.gameLinkPayload.gameName,
            downloadUrl: m.gameLinkPayload.downloadUrl,
            playUrl: m.gameLinkPayload.playUrl,
          }
        : undefined,
    };
  };

  // Pin or unpin a message (staff see the same pins).
  const handleTogglePin = async (msg: ChatMessage, forcePinned?: boolean) => {
    if (!activeConvId || msg.id.startsWith('opt')) return;
    const pinned = forcePinned ?? !msg.pinnedAt;
    try {
      const res = await apiFetch<{ pinnedAt: string | null }>(`/api/conversations/${activeConvId}/messages/${msg.id}/pin`, {
        method: 'POST',
        body: JSON.stringify({ pinned }),
      });
      setMessages((prev) => prev.map((x) => (x.id === msg.id ? { ...x, pinnedAt: res.pinnedAt } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pin the message.');
    }
  };

  const jumpToMessage = (id: string) => {
    document.getElementById(`chatmsg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Load conversations from backend
  const loadConversation = useCallback(async () => {
    // If not authenticated, do not attempt to load conversations
    const token = localStorage.getItem('socialspin_player_token');
    if (!token && !currentUser?.id) {
      return null;
    }
    try {
      const res = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
      if (res.conversations && res.conversations.length > 0) {
        const primaryConv = res.conversations[0];
        setActiveConvId(primaryConv.id);
        return primaryConv.id;
      }
      return null;
    } catch (e: any) {
      if (e?.message?.includes('Authentication required') || e?.status === 401) {
        return null;
      }
      console.error('Failed to load conversations:', e);
      return null;
    }
  }, [currentUser?.id]);

  // Load messages for the active conversation
  const loadMessages = useCallback(async (convId: string, isPolling = false) => {
    try {
      const res = await apiFetch<{ messages: ApiChatMessage[]; otherSeenAt?: string | null }>(
        `/api/conversations/${convId}/messages${viewingRef.current ? '?viewing=1' : ''}`
      );
      setOtherSeenAt(res.otherSeenAt ?? null);
      if (res.messages) {
        const mapped = res.messages.map(mapApiMessage);
        
        // Play sound if new message arrived from staff
        if (isPolling && mapped.length > lastMessageCountRef.current) {
          const lastNew = mapped[mapped.length - 1];
          if (lastNew.sender === 'agent') {
            soundEngine.playMessageSound();
          }
        }
        lastMessageCountRef.current = mapped.length;
        setMessages(mapped);
      }
    } catch (e) {
      if (!isPolling) {
        console.error('Failed to load messages:', e);
      }
    } finally {
      if (!isPolling) {
        setLoading(false);
      }
    }
  }, [currentUser?.id, currentUser?.username, currentUser?.fullName]);

  // Clear all chat state when the user logs out (currentUser.id goes undefined/falsy).
  // This prevents data leaking to the next user on the same browser.
  useEffect(() => {
    if (!currentUser?.id) {
      setActiveConvId(null);
      setMessages([]);
      setInput('');
      setPendingFile(null);
      setError(null);
      setLoading(false);
      lastMessageCountRef.current = 0;
    }
  }, [currentUser?.id]);

  // Initial mount load
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setLoading(true);
      const convId = await loadConversation();
      if (mounted && convId) {
        await loadMessages(convId);
      } else if (mounted) {
        setLoading(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [loadConversation, loadMessages]);

  // Polling for live replies every 2 seconds & instant sync on window focus
  useEffect(() => {
    if (!activeConvId) return;
    // Every 4s while visible; paused while the tab is hidden (refreshes instantly when shown again).
    const stopPoll = visiblePoll(() => loadMessages(activeConvId, true), 4000);

    const onFocus = () => {
      loadMessages(activeConvId, true);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      stopPoll();
      window.removeEventListener('focus', onFocus);
    };
  }, [activeConvId, loadMessages]);

  useChatAutoScroll(messagesEndRef, messages);

  const scrollMessagesToBottom = () => {
    const box = messagesBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  };

  // Remember whether the user is reading the latest messages or has scrolled up to older ones.
  const handleMessagesScroll = () => {
    const box = messagesBoxRef.current;
    if (!box) return;
    stickToBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  };

  // Mobile keyboard handling for the docked chat: when the on-screen keyboard opens
  // (visual viewport shrinks), fit the chat into the visible area so the header and
  // composer stay on screen and only the message list scrolls.
  useEffect(() => {
    if (isFloating) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const el = rootRef.current;
      if (!el) return;
      const keyboardOpen = window.innerHeight - vv.height > 120;
      if (!keyboardOpen) {
        setKeyboardHeight(null);
        return;
      }
      setKeyboardHeight(Math.max(Math.round(vv.height - 8), 200));
      const offset = el.getBoundingClientRect().top - vv.offsetTop;
      if (Math.abs(offset) > 2) el.scrollIntoView({ block: 'start' });
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [isFloating]);

  // Keep the latest message visible whenever the chat area is resized by the keyboard.
  useEffect(() => {
    scrollMessagesToBottom();
  }, [keyboardHeight]);

  // Automatically prefill message when user clicks a game (Do NOT send automatically)
  useEffect(() => {
    if (initialGameIntent) {
      setInput(`I want to play ${initialGameIntent.name}.`);
    }
  }, [initialGameIntent]);

  // Prefill (not auto-send) a message coming from the Deposit window
  useEffect(() => {
    if (prefillMessage) setInput(prefillMessage);
  }, [prefillMessage]);

  // Send message to real backend with optimistic immediate feedback
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    const fileToSend = textToSend ? null : pendingFile;
    if ((!text && !fileToSend) || sending) return;

    setSending(true);
    setError(null);

    // Read + validate the attachment before touching the UI so a bad file never clears the composer.
    let outgoing: Awaited<ReturnType<typeof fileToOutgoingAttachment>> | undefined;
    if (fileToSend) {
      const problem = validateAttachmentFile(fileToSend);
      if (problem) {
        setError(problem);
        setSending(false);
        return;
      }
      try {
        outgoing = await fileToOutgoingAttachment(fileToSend);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read the selected file.');
        setSending(false);
        return;
      }
    }

    if (!textToSend) {
      setInput('');
      setPendingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
    soundEngine.playMessageSound();

    // Optimistically show message immediately for butter-smooth chat UX
    const optId = 'opt_' + Date.now();
    const optMsg: ChatMessage = {
      id: optId,
      sender: 'user',
      senderName: currentUser.fullName || currentUser.username || 'You',
      text,
      timestamp: 'Just now',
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
      if (!activeConvId) {
        // Create new conversation on backend
        const res = await apiFetch<{ conversationId: string }>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({
            categoryId: 'cat_onboarding',
            gameId: initialGameIntent?.id ?? null,
            subject: initialGameIntent ? `Game Access: ${initialGameIntent.name}` : 'Support Request',
            initialMessage: text,
            attachment: outgoing,
          }),
        });

        setActiveConvId(res.conversationId);
        await loadMessages(res.conversationId);
      } else {
        // Send message to existing conversation
        await apiFetch<{ ok: boolean }>(`/api/conversations/${activeConvId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            body: text,
            attachment: outgoing,
          }),
        });

        await loadMessages(activeConvId);
      }
    } catch (err) {
      console.error('Failed to send message:', err);
      setMessages((prev) => prev.filter((m) => m.id !== optId));
      if (!textToSend) {
        setInput(text);
        if (fileToSend) setPendingFile(fileToSend);
      }
      setError(err instanceof Error && err.message && !/^Request failed/.test(err.message) ? err.message : 'Unable to deliver message. Please retry.');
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

  const handleQuickChip = (chip: 'games') => {
    if (chip === 'games') {
      handleSendMessage('Can you recommend the most popular games right now?');
    }
  };

  if (isFloating && !isOpen) return null;

  const containerClasses = isFloating
    ? 'fixed inset-x-2 bottom-20 sm:inset-auto sm:bottom-20 sm:right-6 z-50 w-auto sm:w-[420px] max-h-[85vh] h-[530px] sm:h-[580px] rounded-2xl bg-[#041413] border border-[rgba(232,89,12,0.5)] shadow-2xl shadow-[rgba(247,103,7,0.3)] flex flex-col overflow-hidden animate-chat-open'
    : 'chat-docked w-full rounded-2xl bg-[#041413] border border-[rgba(232,89,12,0.3)] flex flex-col overflow-hidden';
  const containerStyle: React.CSSProperties | undefined =
    !isFloating && keyboardHeight !== null ? { height: keyboardHeight, minHeight: 0 } : undefined;

  return (
    <div ref={rootRef} className={containerClasses} style={containerStyle}>
      {/* Header */}
      <div className="px-4 py-3 bg-[#08201e] border-b border-[#0e3330] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#ff5d73]/20 text-[#ff5d73] flex items-center justify-center font-bold">
            🎧
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white tracking-tight">Live chat</h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Concierge
              </span>
            </div>
            <p className="text-[11px] text-[#9bbdb6]">Official Support Desk • Direct Admin Dispatch</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {activeConvId && (
            <button
              onClick={() => loadMessages(activeConvId)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors"
              title="Refresh conversation"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          {isFloating && onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors"
              aria-label="Close"
              title="Close chat"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <PushPrompt variant="chat" />

      <PinnedBar
        items={messages
          .filter((m) => m.pinnedAt)
          .sort((a, b) => String(a.pinnedAt).localeCompare(String(b.pinnedAt)))
          .map((m) => ({
            id: m.id,
            author: m.sender === 'user' ? 'You' : m.senderName,
            text: m.text || (m.attachment ? '📎 Attachment' : m.gamePayload ? m.gamePayload.gameName : ''),
          }))}
        onJump={jumpToMessage}
        onUnpin={(id) => {
          const m = messages.find((x) => x.id === id);
          if (m) void handleTogglePin(m, false);
        }}
      />

      {/* Messages Scroll Area */}
      <div
        ref={messagesBoxRef}
        onScroll={handleMessagesScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3 bg-[#041413]"
      >
        {loading ? (
          <div className="h-full flex items-center justify-center text-slate-400 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />
            <span>Connecting to Social Spin Support Desk...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 text-slate-400">
            <div className="w-12 h-12 rounded-2xl bg-[#08201e] border border-[#0e3330] flex items-center justify-center text-[#ff5d73] text-xl">
              💬
            </div>
            <div>
              <p className="text-xs font-semibold text-white">Welcome to Social Spin Support</p>
              <p className="text-[11px] text-[#9bbdb6] max-w-[280px] mt-1">
                Send a message below to connect directly with an administrator for game access links, bonus help, or questions.
              </p>
            </div>
          </div>
        ) : (() => {
          // Build a list with date-dividers injected between groups
          const items: React.ReactNode[] = [];
          let lastDateLabel = '';
          messages.forEach((msg) => {
            // Compute a date label from the timestamp string or fall back to 'Today'
            const dateLabel = (() => {
              const ts = msg.timestamp;
              if (!ts || ts === 'Just now') return 'Today';
              const d = new Date(ts);
              if (isNaN(d.getTime())) return 'Today';
              const now = new Date();
              const diff = now.setHours(0,0,0,0) - d.setHours(0,0,0,0);
              if (diff <= 0) return 'Today';
              if (diff <= 86400000) return 'Yesterday';
              return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(ts));
            })();
            if (dateLabel !== lastDateLabel) {
              lastDateLabel = dateLabel;
              items.push(
                <div key={`divider-${dateLabel}`} className="flex items-center gap-2 my-2">
                  <div className="flex-1 h-px bg-[#175049]" />
                  <span className="text-[10px] text-[#9bbdb6] font-medium px-2">{dateLabel}</span>
                  <div className="flex-1 h-px bg-[#175049]" />
                </div>
              );
            }
            items.push(
              <div
                key={msg.id}
                id={`chatmsg-${msg.id}`}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1 mb-1 px-1">
                  <span className="text-[10px] text-[#9bbdb6]">
                    {msg.sender === 'user' ? `${msg.senderName} (You)` : `${msg.senderName} (Support)`} • {msg.timestamp}
                  </span>
                  {!msg.id.startsWith('opt') && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(msg)}
                      className={`p-1 rounded-md cursor-pointer transition-colors ${msg.pinnedAt ? 'text-[#F59E0B]' : 'text-slate-500 hover:text-white'}`}
                      aria-label={msg.pinnedAt ? 'Unpin message' : 'Pin message'}
                      title={msg.pinnedAt ? 'Unpin message' : 'Pin message'}
                    >
                      {msg.pinnedAt ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                    </button>
                  )}
                </div>

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-gradient-to-r from-[#ff5d73] to-[#e8590c] text-white font-medium rounded-tr-none shadow-md shadow-rose-500/20'
                      : 'bg-[#0e3330] text-slate-100 rounded-tl-none border border-slate-700/50'
                  }`}
                >
                  {msg.text && <p className="chat-bubble whitespace-pre-line break-words"><Linkify text={msg.text} /></p>}

                  {msg.attachment && (
                    <ChatAttachment
                      attachment={msg.attachment}
                      onMediaLoad={() => {
                        if (stickToBottomRef.current || msg.id === messages[messages.length - 1]?.id) scrollMessagesToBottom();
                      }}
                    />
                  )}

                  {/* Game link payload card if delivered */}
                  {msg.gamePayload && (
                    <div className="mt-3 p-2.5 rounded-xl bg-[#041413] border border-[#ff5d73]/40 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#ff5d73] text-[11px]">
                          {msg.gamePayload.gameName}
                        </span>
                        <span className="text-[10px] text-emerald-400 font-semibold">Verified Link</span>
                      </div>
                      {msg.gamePayload.downloadUrl && (
                        <a
                          href={msg.gamePayload.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:underline break-all font-mono"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>Download Client</span>
                        </a>
                      )}
                      {msg.gamePayload.playUrl && (
                        <a
                          href={msg.gamePayload.playUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-rose-300 hover:underline break-all font-mono ml-3"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>Web Launcher</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
                {msg.sender === 'user' && (
                  <div className="mt-1 px-1">
                    <MessageReceipt status={receiptFor(msg.id, msg.createdAt, otherSeenAt)} />
                  </div>
                )}
              </div>
            );
          });
          return <>{items}</>;
        })()}

        {error && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Pending attachment preview */}
      {pendingFile && (
        <div className="px-3 pt-2 bg-[#041413] border-t border-[#0e3330] shrink-0">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#08201e] border border-[#ff5d73]/30 text-xs">
            <FileText className="w-4 h-4 text-[#ff5d73] shrink-0" />
            <span className="flex-1 min-w-0 truncate text-white">{pendingFile.name}</span>
            <span className="text-[10px] text-[#9bbdb6] shrink-0">{formatFileSize(pendingFile.size)}</span>
            <button
              type="button"
              onClick={() => setPendingFile(null)}
              className="p-0.5 text-slate-400 hover:text-white"
              aria-label="Remove attachment"
              title="Remove attachment"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Message Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="p-3 bg-[#041413] border-t border-[#0e3330] flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          onChange={handleFileSelected}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => {
            soundEngine.playClickSound();
            fileInputRef.current?.click();
          }}
          className={`p-2 rounded-lg hover:bg-[#0e3330] transition-colors ${pendingFile ? 'text-[#ff5d73]' : 'text-slate-400 hover:text-white'}`}
          title="Attach a file"
          aria-label="Attach a file"
        >
          <Paperclip className="w-4 h-4" />
        </button>

        <textarea
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = Math.min(e.target.scrollHeight, window.innerHeight * 0.4) + 'px';
          }}
          onFocus={() => setTimeout(scrollMessagesToBottom, 300)}
          onKeyDown={(e) => {
            // Desktop: Enter sends; Shift+Enter = newline
            if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width:640px)').matches) {
              e.preventDefault();
              handleSendMessage();
              (e.target as HTMLTextAreaElement).style.height = 'auto';
            }
          }}
          placeholder="Type a message to support..."
          rows={1}
          className="auto-grow-textarea flex-1 px-3 py-2 text-base sm:text-xs rounded-xl bg-[#08201e] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73] transition-all min-w-0"
        />

        <button
          type="submit"
          disabled={(!input.trim() && !pendingFile) || sending}
          className={`p-2.5 rounded-full transition-all shrink-0 ${
            (input.trim() || pendingFile) && !sending
              ? 'btn-gradient shadow-lg hover:scale-105 active:scale-95'
              : 'bg-slate-800 text-slate-600 cursor-not-allowed'
          }`}
          aria-label="Send message"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 fill-current" />}
        </button>
      </form>
    </div>
  );
};
