import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Send,
  User,
  Shield,
  Search,
  CheckCircle2,
  ExternalLink,
  Gift,
  Coins,
  Copy,
  Check,
  Sparkles,
  Gamepad2,
  Clock,
  Filter,
  Flame,
  ArrowRight,
} from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { GAMES_CATALOG, type GameItem } from '../data/gamingData';
import { soundEngine } from '../lib/soundEngine';
import confetti from 'canvas-confetti';
import { useChatAutoScroll } from '../lib/scroll';
import Linkify from './Linkify';

export interface PlayerTicket {
  id: string;
  username: string;
  fullName: string;
  email: string;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
  points: number;
  avatarUrl: string;
  status: 'open' | 'pending' | 'resolved';
  lastMessage: string;
  lastTimestamp: string;
  unread: boolean;
}

const INITIAL_TICKETS: PlayerTicket[] = [
  {
    id: 'ticket_1',
    username: 'FB_sandJ',
    fullName: 'Joseph Sander',
    email: 'auto02mobile@gmail.com',
    tier: 'Silver',
    points: 1850,
    avatarUrl: 'avatar_1',
    status: 'open',
    lastMessage: 'Hi John, can I get the access details and download link for Dragon Fury?',
    lastTimestamp: '2m ago',
    unread: true,
  },
  {
    id: 'ticket_2',
    username: 'CyberQueen_99',
    fullName: 'Samantha Sterling',
    email: 'samantha@example.com',
    tier: 'Silver',
    points: 2150,
    avatarUrl: 'avatar_6',
    status: 'open',
    lastMessage: 'Hello! How do I claim the 500 friend referral bonus?',
    lastTimestamp: '15m ago',
    unread: true,
  },
  {
    id: 'ticket_3',
    username: 'Alex_Vortex',
    fullName: 'Alexandre Mercer',
    email: 'alex.vortex@example.com',
    tier: 'Gold',
    points: 2940,
    avatarUrl: 'avatar_5',
    status: 'pending',
    lastMessage: 'Can you check my Gold Tier point multiplier for the tournament?',
    lastTimestamp: '1h ago',
    unread: false,
  },
  {
    id: 'ticket_4',
    username: 'NeonHunter',
    fullName: 'Marcus Vance',
    email: 'marcus@example.com',
    tier: 'Silver',
    points: 1980,
    avatarUrl: 'avatar_7',
    status: 'resolved',
    lastMessage: 'All set! Thanks for the instant client link John.',
    lastTimestamp: 'Yesterday',
    unread: false,
  },
];

interface StaffConciergeDeskProps {
  currentAdminName: string;
  onGrantPointsToUser: (username: string, pts: number) => void;
  onNavigateTab: (tab: any) => void;
}

export const StaffConciergeDesk: React.FC<StaffConciergeDeskProps> = ({
  currentAdminName,
  onGrantPointsToUser,
  onNavigateTab,
}) => {
  const [tickets, setTickets] = useState<PlayerTicket[]>(INITIAL_TICKETS);
  const [selectedTicketId, setSelectedTicketId] = useState<string>('ticket_1');
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'pending' | 'resolved'>('all');
  const [search, setSearch] = useState('');

  // Chat message thread for the selected player
  const [replyText, setReplyText] = useState('');
  const [selectedGameForPayload, setSelectedGameForPayload] = useState<string>(GAMES_CATALOG[0].name);
  const [messages, setMessages] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem('ss_support_messages');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: 'msg_1',
        sender: 'agent',
        senderName: 'John',
        text: `👉 Here are your account details\n\n👤 Username: FB_sandJ\n🔒 Security Pass: 111222\n\n📢 Update your password anytime in Profile settings.\n🔗 Official Real-Money Arcade Client ⬇️ ⬇️`,
        timestamp: 'Nov 20, 5:33 AM',
        gamePayload: {
          gameName: 'Juwa 2.0 Client',
          downloadUrl: 'https://dl.your-domain.com/juwa',
          accountUsername: 'FB_sandJ',
        },
      },
      {
        id: 'msg_2',
        sender: 'user',
        senderName: 'FB_sandJ',
        text: 'Hi John, can I get the access details and download link for Dragon Fury?',
        timestamp: 'Just now',
      },
    ];
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('ss_support_messages', JSON.stringify(messages));
    } catch {}
  }, [messages]);
  useChatAutoScroll(messagesEndRef, messages as Array<{ id?: string }>);

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0];

  const filteredTickets = tickets.filter((t) => {
    const matchStatus = filterStatus === 'all' || t.status === filterStatus;
    const matchSearch =
      !search ||
      t.username.toLowerCase().includes(search.toLowerCase()) ||
      t.fullName.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  // Operator Action 1: Send Standard Reply
  const handleSendReply = (customBody?: string, payload?: any) => {
    const text = (customBody || replyText).trim();
    if (!text && !payload) return;

    soundEngine.playMessageSound();
    const newMsg = {
      id: 'msg_agent_' + Date.now(),
      sender: 'agent' as const,
      senderName: `${currentAdminName} (Staff)`,
      text: text || 'Here are your requested game details:',
      timestamp: 'Just now',
      gamePayload: payload,
    };

    setMessages((prev) => [...prev, newMsg]);
    setReplyText('');

    // Update ticket state to show last message
    setTickets((prev) =>
      prev.map((t) =>
        t.id === activeTicket.id
          ? {
              ...t,
              lastMessage: text.slice(0, 50) + (text.length > 50 ? '...' : ''),
              lastTimestamp: 'Just now',
              unread: false,
            }
          : t
      )
    );
  };

  // Operator Macro 1: Send Account Credentials & Link Template (matching screenshot 1 exactly)
  const handleSendAccountTemplate = () => {
    const game = GAMES_CATALOG.find((g) => g.name === selectedGameForPayload) || GAMES_CATALOG[0];
    const text = `👉 Here are your account details\n\n👤 Username: ${activeTicket.username}\n🔒 Password: 111222\n\n📢 Update your password after login.\n🔗 Link ⬇️ ⬇️`;
    const payload = {
      gameName: game.name,
      downloadUrl: game.downloadUrl || `https://dl.your-domain.com/${game.slug}`,
      accountUsername: activeTicket.username,
    };
    handleSendReply(text, payload);
  };

  // Operator Macro 2: Quick Credit Bonus Points
  const handleCreditPoints = (pts: number) => {
    soundEngine.playWinSound();
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
    onGrantPointsToUser(activeTicket.username, pts);

    const text = `🎁 Staff Courtesy Grant: I have credited +${pts.toLocaleString()} free achievement points to your account balance! Enjoy your games and climb the leaderboard!`;
    handleSendReply(text);

    // Update local ticket points
    setTickets((prev) =>
      prev.map((t) => (t.id === activeTicket.id ? { ...t, points: t.points + pts } : t))
    );
  };

  // Toggle Ticket Status
  const handleToggleStatus = (status: 'open' | 'pending' | 'resolved') => {
    soundEngine.playClickSound();
    setTickets((prev) =>
      prev.map((t) => (t.id === activeTicket.id ? { ...t, status } : t))
    );
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto animate-fade-in">
      {/* Top Operator Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-[#0e3330] via-[#08201e] to-[#0e3330] border border-[#ff5d73]/40 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ff5d73]/20 text-[#ff5d73] flex items-center justify-center font-bold text-xl">
            🎧
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-white tracking-tight">
                Staff Concierge Desk &amp; Chat Operator
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                OPERATOR ACTIVE
              </span>
            </div>
            <p className="text-xs text-[#9bbdb6]">
              Logged in as <strong className="text-white">{currentAdminName}</strong> • Real-time player ticket management &amp; link delivery
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1 rounded-xl bg-[#041413] border border-[#0e3330] text-center">
            <span className="block text-[10px] text-[#9bbdb6]">Open Tickets</span>
            <strong className="text-xs font-mono-num text-[#ff5d73]">
              {tickets.filter((t) => t.status === 'open').length} Active
            </strong>
          </div>
          <button
            onClick={() => onNavigateTab('overview')}
            className="px-3.5 py-1.5 rounded-xl bg-[#0e3330] hover:bg-[#1a6860] border border-[#0e3330] text-xs font-semibold text-slate-300 transition-colors"
          >
            ← Back to Floor
          </button>
        </div>
      </div>

      {/* Main 3-Column Desk Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[680px]">
        {/* ========================================================
            COLUMN 1: PLAYER TICKET INBOX (4 COLS)
            ======================================================== */}
        <div className="lg:col-span-4 rounded-2xl bg-[#08201e] border border-[#0e3330] flex flex-col overflow-hidden">
          {/* Search & Filter Header */}
          <div className="p-3.5 bg-[#041413] border-b border-[#0e3330] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search players..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-[#08201e] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]"
              />
            </div>

            <div className="flex items-center gap-1">
              {(['all', 'open', 'pending', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-bold uppercase transition-all ${
                    filterStatus === st
                      ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white'
                      : 'text-slate-400 hover:text-white hover:bg-[#0e3330]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Ticket List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#0e3330]">
            {filteredTickets.map((ticket) => {
              const isSelected = ticket.id === activeTicket.id;
              return (
                <div
                  key={ticket.id}
                  onClick={() => {
                    soundEngine.playClickSound();
                    setSelectedTicketId(ticket.id);
                  }}
                  className={`p-3.5 transition-colors cursor-pointer flex items-start gap-3 ${
                    isSelected
                      ? 'bg-[#0e3330] border-l-4 border-l-[#ff5d73]'
                      : 'hover:bg-[#0e3330]/40'
                  }`}
                >
                  <AvatarDisplay avatarId={ticket.avatarUrl} size="md" />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-xs text-white truncate">
                        {ticket.fullName}
                      </span>
                      <span className="text-[10px] text-[#9bbdb6] font-mono-num">
                        {ticket.lastTimestamp}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[10px] text-[#ff5d73] font-semibold">@{ticket.username}</span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#041413] text-amber-400 font-bold">
                        {ticket.tier}
                      </span>
                      {ticket.unread && (
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse ml-auto" />
                      )}
                    </div>

                    <p className="text-[11px] text-slate-300 truncate">{ticket.lastMessage}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ========================================================
            COLUMN 2: LIVE CONVERSATION & DISPATCH DESK (8 COLS)
            ======================================================== */}
        <div className="lg:col-span-8 rounded-2xl bg-[#041413] border border-[#0e3330] flex flex-col overflow-hidden">
          {/* Thread Header */}
          <div className="px-5 py-3.5 bg-[#08201e] border-b border-[#0e3330] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AvatarDisplay avatarId={activeTicket.avatarUrl} size="md" />
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">{activeTicket.fullName}</h3>
                  <span className="text-xs text-[#ff5d73] font-mono">@{activeTicket.username}</span>
                </div>
                <p className="text-[11px] text-[#9bbdb6]">
                  {activeTicket.email} • {activeTicket.points.toLocaleString()} PTS
                </p>
              </div>
            </div>

            {/* Ticket Status Selector */}
            <div className="flex items-center gap-1.5 bg-[#041413] p-1 rounded-xl border border-[#0e3330]">
              <button
                onClick={() => handleToggleStatus('open')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                  activeTicket.status === 'open'
                    ? 'bg-emerald-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                OPEN
              </button>
              <button
                onClick={() => handleToggleStatus('resolved')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                  activeTicket.status === 'resolved'
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                RESOLVED
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#041413]">
            {messages.map((msg) => {
              const isOperator = msg.sender === 'agent';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isOperator ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[10px] text-[#9bbdb6] mb-1 px-1">
                    {msg.senderName} • {msg.timestamp}
                  </span>

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      isOperator
                        ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white font-medium rounded-tr-none shadow-md shadow-[#ff5d73]/10'
                        : 'bg-[#0e3330] text-slate-100 rounded-tl-none border border-slate-700/50'
                    }`}
                  >
                    <p className="whitespace-pre-line break-words [overflow-wrap:anywhere]"><Linkify text={msg.text} /></p>

                    {/* Game payload preview */}
                    {msg.gamePayload && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-[#041413] border border-[#ff5d73]/40 text-white space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#ff5d73] text-[11px]">
                            {msg.gamePayload.gameName}
                          </span>
                          <span className="text-[10px] text-emerald-400 font-semibold">Verified Link</span>
                        </div>
                        <a
                          href={msg.gamePayload.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-teal-300 hover:underline break-all font-mono"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{msg.gamePayload.downloadUrl}</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Operator Action Bar & Macros (Quick Credentials & Game Link Dispatch) */}
          <div className="p-3 bg-[#08201e] border-t border-[#0e3330] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#9bbdb6] text-[11px] font-semibold">1-Click Dispatch Macros:</span>

              <div className="flex flex-wrap items-center gap-2">
                {/* Select target game */}
                <select
                  value={selectedGameForPayload}
                  onChange={(e) => setSelectedGameForPayload(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg bg-[#041413] border border-[#0e3330] text-white focus:outline-none focus:border-[#ff5d73]"
                >
                  {GAMES_CATALOG.slice(0, 10).map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name} ({g.categoryLabel})
                    </option>
                  ))}
                </select>

                {/* Account Details & Link Template (from screenshot 1) */}
                <button
                  onClick={handleSendAccountTemplate}
                  className="px-3 py-1 rounded-lg bg-[#0e3330] hover:bg-[#1a6860] border border-[#ff5d73]/40 text-[#ff5d73] font-bold text-xs flex items-center gap-1 transition-colors"
                  title="Sends the exact formatted credentials & link card"
                >
                  <span>📋 Send Account &amp; Link</span>
                </button>

                {/* Credit Points */}
                <button
                  onClick={() => handleCreditPoints(250)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1 hover:bg-amber-500/30 transition-colors"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>+250 PTS</span>
                </button>

                <button
                  onClick={() => handleCreditPoints(500)}
                  className="px-2.5 py-1 rounded-lg bg-[#f76707]/20 border border-[#f76707]/40 text-rose-300 font-bold text-xs flex items-center gap-1 hover:bg-[#f76707]/30 transition-colors"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>+500 PTS</span>
                </button>
              </div>
            </div>

            {/* Quick response chips */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
              <button
                onClick={() =>
                  setReplyText('Welcome to Social Spin! How can I assist with your gaming session today?')
                }
                className="px-2.5 py-0.5 rounded-full bg-[#041413] text-slate-300 hover:text-white border border-[#0e3330] whitespace-nowrap"
              >
                👋 Greeting
              </button>
              <button
                onClick={() =>
                  setReplyText(
                    'Your verified client download link is ready below. Please let me know if you need assistance configuring it!'
                  )
                }
                className="px-2.5 py-0.5 rounded-full bg-[#041413] text-slate-300 hover:text-white border border-[#0e3330] whitespace-nowrap"
              >
                🎮 Client Link Ready
              </button>
              <button
                onClick={() =>
                  setReplyText(
                    'Your referral bonus has been confirmed and credited to your points balance!'
                  )
                }
                className="px-2.5 py-0.5 rounded-full bg-[#041413] text-slate-300 hover:text-white border border-[#0e3330] whitespace-nowrap"
              >
                🎁 Referral Bonus
              </button>
            </div>

            {/* Message Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendReply();
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${activeTicket.fullName} as Staff/Agent...`}
                className="flex-1 px-3.5 py-2 text-xs rounded-xl bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]"
              />

              <button
                type="submit"
                disabled={!replyText.trim()}
                className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all ${
                  replyText.trim()
                    ? 'bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white hover:brightness-110 shadow-md shadow-[#ff5d73]/20'
                    : 'bg-slate-800 text-slate-600 cursor-not-allowed'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send as Agent</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
