import React, { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import {
  Ban, Bell, BellOff, ExternalLink, Loader2, Mail, Paperclip, Pin, PinOff, Send, Smartphone, Tag,
} from 'lucide-react';
import { ATTACHMENT_ACCEPT } from '../../lib/api';
import type { ChatMessage, Conversation } from '../../types/portal';
import { ChatAttachment } from '../ChatAttachment';
import Linkify from '../Linkify';
import { MessageReceipt, receiptFor, type ReceiptStatus } from '../MessageReceipt';
import { labelClasses } from './labelColors';

/*
 * The heavy parts of the admin inbox. Each one re-renders only when its own data changes, so typing a reply
 * stays instant no matter how many players or messages there are.
 */

function formatDateTime(isoString?: string): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** A player message nobody has looked at yet in this browser. */
export function isNewConversation(c: Conversation, seenMap: Record<string, string>): boolean {
  return !c.isSpam && c.lastSenderRole === 'customer' && (c.lastMessageAt || '') > (seenMap[c.id] || '');
}

// ---------------------------------------------------------------------------
// Conversation list (left side)
// ---------------------------------------------------------------------------
interface RowProps {
  conv: Conversation;
  isSelected: boolean;
  isNew: boolean;
  support: boolean;
  onOpen: (id: string) => void;
}

const ConversationRow = memo(({ conv, isSelected, isNew, support, onOpen }: RowProps) => {
  const hasUnread = (conv.unreadCount || 0) > 0;
  return (
    <button
      onClick={() => onOpen(conv.id)}
      className={`w-full text-left p-3.5 transition-all flex flex-col gap-1.5 relative ${
        isSelected
          ? 'bg-[#0e3330] border-l-4 border-l-[#ff5d73]'
          : isNew
          ? 'lv-row-new'
          : 'hover:bg-[#041413]/60'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isNew && <span className="lv-new-dot w-2.5 h-2.5 rounded-full bg-[#ff5d73] shrink-0" />}
          <span className={`truncate ${isNew ? 'text-[13px] font-black text-white' : 'text-xs font-bold text-slate-200'}`}>
            {conv.customerName || 'Unknown Player'}
          </span>
          {conv.customerTier && (
            <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider bg-[#f76707]/20 text-[#f9a06d] border border-[#f76707]/30 shrink-0">
              {conv.customerTier}
            </span>
          )}
        </div>

        <span className={`text-[10px] shrink-0 ${isNew ? 'text-[#ff5d73] font-bold' : 'text-[#9bbdb6] font-medium'}`}>
          {formatDateTime(conv.lastMessageAt || conv.updatedAt)}
        </span>
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#9bbdb6]">
        <span className="truncate text-slate-400 font-mono text-[10px]">
          {support ? '' : (conv.customerEmail || conv.userId)}
          {conv.referredByCode && <span className="text-[#F59E0B] font-sans font-semibold"> · Ref: {conv.referredByCode}</span>}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {conv.customerStatus === 'suspended' && <Ban className="w-3 h-3 text-red-400" aria-label="Suspended" />}
          {conv.notifStatus === 'on' ? (
            <Bell className="w-3 h-3 text-emerald-400" aria-label="Notifications on" />
          ) : conv.notifStatus ? (
            <BellOff className="w-3 h-3 text-red-400" aria-label="Notifications off" />
          ) : null}
          <Smartphone
            className={`w-3 h-3 ${conv.appInstalled ? 'text-emerald-400' : 'text-slate-400/50'}`}
            aria-label={conv.appInstalled ? 'App installed' : 'App not installed'}
          />
          {isNew && (
            <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-[0_0_12px_rgba(46,230,197,0.6)]">
              <Mail className="w-2.5 h-2.5" />
              New
            </span>
          )}
        </div>
      </div>

      <p className={`text-xs line-clamp-1 mt-0.5 ${isNew ? 'text-white font-semibold' : 'text-slate-400'}`}>
        {conv.lastMessage || conv.subject}
      </p>

      {(conv.labels || []).length > 0 && (
        <div className="flex flex-wrap gap-1">
          {(conv.labels || []).map((l) => (
            <span key={l} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border max-w-full ${labelClasses(l)}`}>
              <Tag className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{l}</span>
            </span>
          ))}
        </div>
      )}

      {hasUnread && !isNew && (
        <span className="text-[10px] font-semibold text-amber-300/80 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          Awaiting reply
        </span>
      )}
    </button>
  );
});

const ROWS_PER_STEP = 60;

interface ListProps {
  conversations: Conversation[];
  /** Changes when the search or a filter changes: the list starts again from the first rows. */
  resetKey: string;
  activeConvId: string | null;
  seenMap: Record<string, string>;
  support: boolean;
  onOpen: (id: string) => void;
}

/** Draws the first 60 chats and adds 60 more each time the admin scrolls near the end. */
export const ConversationList = memo(({ conversations, resetKey, activeConvId, seenMap, support, onOpen }: ListProps) => {
  const [limit, setLimit] = useState(ROWS_PER_STEP);
  const endRef = useRef<HTMLDivElement>(null);
  const hasMore = conversations.length > limit;

  useEffect(() => setLimit(ROWS_PER_STEP), [resetKey]);

  useEffect(() => {
    if (!hasMore || !endRef.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + ROWS_PER_STEP);
      },
      { root: endRef.current.parentElement, rootMargin: '600px' }
    );
    io.observe(endRef.current);
    return () => io.disconnect();
  }, [hasMore, limit]);

  return (
    <>
      {conversations.slice(0, limit).map((conv) => (
        <ConversationRow
          key={conv.id}
          conv={conv}
          isSelected={conv.id === activeConvId}
          isNew={isNewConversation(conv, seenMap)}
          support={support}
          onOpen={onOpen}
        />
      ))}
      {hasMore && <div ref={endRef} className="h-10" aria-hidden="true" />}
    </>
  );
});

// ---------------------------------------------------------------------------
// Message thread (right side)
// ---------------------------------------------------------------------------
interface MessageItemProps {
  m: ChatMessage;
  receipt: ReceiptStatus;
  onTogglePin: (m: ChatMessage) => void;
}

const MessageItem = memo(({ m, receipt, onTogglePin }: MessageItemProps) => {
  const isStaff = m.senderRole === 'admin' || m.senderRole === 'staff';
  return (
    <div
      id={`msg-${m.id}`}
      className={`flex flex-col ${isStaff ? 'items-end' : 'items-start'}`}
    >
      <div className="flex items-center gap-2 mb-1 px-1">
        <span className="text-[11px] font-bold text-slate-300">
          {isStaff ? `${m.senderName} (Staff Admin)` : `${m.senderName} (Player)`}
        </span>
        <span className="text-[10px] text-[#9bbdb6]">
          {formatDateTime(m.createdAt)}
        </span>
        {!m.id.startsWith('opt') && (
          <button
            type="button"
            onClick={() => onTogglePin(m)}
            className={`p-1 rounded-md cursor-pointer transition-colors ${m.pinnedAt ? 'text-[#F59E0B]' : 'text-slate-500 hover:text-white'}`}
            aria-label={m.pinnedAt ? 'Unpin message' : 'Pin message'}
            title={m.pinnedAt ? 'Unpin message' : 'Pin message'}
          >
            {m.pinnedAt ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
        )}
      </div>

      <div
        className={`max-w-[80%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
          isStaff
            ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-medium rounded-tr-none shadow-md shadow-[#ff5d73]/10'
            : 'bg-[#08201e] text-slate-100 rounded-tl-none border border-[#0e3330]'
        }`}
      >
        {m.body && <p className="whitespace-pre-line break-words [overflow-wrap:anywhere]"><Linkify text={m.body} /></p>}

        {m.attachment && <ChatAttachment attachment={m.attachment} />}

        {/* Verified Game Link Card */}
        {m.gameLinkPayload && (
          <div className="mt-3 p-3 rounded-xl bg-[#041413] border border-[#ff5d73]/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#ff5d73] text-xs">
                🎮 {m.gameLinkPayload.gameName}
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold px-2 py-0.5 rounded bg-emerald-500/10">
                Official Link
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {m.gameLinkPayload.downloadUrl && (
                <a
                  href={m.gameLinkPayload.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:underline font-mono"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Download Client</span>
                </a>
              )}
              {m.gameLinkPayload.playUrl && (
                <a
                  href={m.gameLinkPayload.playUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-rose-300 hover:underline font-mono"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Web Launcher</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
      {isStaff && (
        <div className="mt-1 px-1">
          <MessageReceipt status={receipt} />
        </div>
      )}
    </div>
  );
});

interface ThreadProps {
  messages: ChatMessage[];
  loading: boolean;
  otherSeenAt: string | null;
  onTogglePin: (m: ChatMessage) => void;
  endRef: React.RefObject<HTMLDivElement | null>;
}

export const MessageThread = memo(({ messages, loading, otherSeenAt, onTogglePin, endRef }: ThreadProps) => (
  <div className="flex-1 overflow-y-auto p-6 space-y-4">
    {loading ? (
      <div className="h-full flex items-center justify-center text-slate-400 text-xs gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#ff5d73]" />
        <span>Loading player thread...</span>
      </div>
    ) : messages.length === 0 ? (
      <div className="h-full flex items-center justify-center text-slate-400 text-xs">
        <span>No messages found in this conversation.</span>
      </div>
    ) : (
      messages.map((m) => (
        <MessageItem key={m.id} m={m} receipt={receiptFor(m.id, m.createdAt, otherSeenAt)} onTogglePin={onTogglePin} />
      ))
    )}
    <div ref={endRef} />
  </div>
));

// ---------------------------------------------------------------------------
// Reply box
// ---------------------------------------------------------------------------
export interface ReplyComposerHandle {
  setText: (text: string) => void;
}

interface ComposerProps {
  ref?: React.Ref<ReplyComposerHandle>;
  /** Mirror of the text, kept by the inbox so a draft survives opening another admin page. */
  draftRef: React.RefObject<string>;
  playerName: string;
  hasFile: boolean;
  sending: boolean;
  onSend: (text: string) => void;
  onFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function ReplyComposer({ ref, draftRef, playerName, hasFile, sending, onSend, onFileSelected }: ComposerProps) {
  const [text, setTextState] = useState(draftRef.current);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setText = (value: string) => {
    draftRef.current = value;
    setTextState(value);
  };
  useImperativeHandle(ref, () => ({ setText }), []);

  // Grow with the text (up to 40% of the screen) and shrink back to one line once it is sent.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = 'auto';
    if (text) box.style.height = Math.min(box.scrollHeight, window.innerHeight * 0.4) + 'px';
  }, [text]);

  const canSend = (!!text.trim() || hasFile) && !sending;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend(text);
      }}
      className="p-4 bg-[#08201e] border-t border-[#0e3330] flex items-end gap-3 shrink-0"
    >
      <input ref={fileInputRef} type="file" accept={ATTACHMENT_ACCEPT} onChange={onFileSelected} className="hidden" />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className={`p-2.5 rounded-xl border transition-all text-xs font-semibold flex items-center gap-1.5 ${
          hasFile
            ? 'bg-[#ff5d73]/20 border-[#ff5d73] text-[#ff5d73]'
            : 'bg-[#041413] border-[#0e3330] text-slate-400 hover:text-white'
        }`}
        title="Attach a file"
        aria-label="Attach a file"
      >
        <Paperclip className="w-4 h-4" />
      </button>

      <textarea
        ref={boxRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend(text);
          }
        }}
        rows={1}
        placeholder={`Write official reply to ${playerName}… (Enter sends, Shift+Enter = new line)`}
        className="auto-grow-textarea flex-1 px-3.5 py-2.5 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73] transition-colors resize-none"
      />

      <button
        type="submit"
        disabled={!canSend}
        className={`px-5 py-3 rounded-xl font-bold text-xs transition-all flex items-center gap-2 shrink-0 ${
          canSend
            ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white shadow-lg shadow-[#ff5d73]/20 hover:brightness-110 active:scale-95'
            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
        }`}
      >
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 fill-current" />}
        <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send Reply'}</span>
      </button>
    </form>
  );
}
