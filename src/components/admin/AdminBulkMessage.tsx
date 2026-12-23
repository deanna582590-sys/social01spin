import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Send, Loader2, Search, Megaphone } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { UserProfile } from '../../types/portal';

const input = 'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';
const card = 'rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-3';

const TAGS: Array<{ tag: string; label: string }> = [
  { tag: '{first}', label: 'First name' },
  { tag: '{last}', label: 'Last name' },
  { tag: '{name}', label: 'Full name' },
];

// Mirrors the server-side personalisation so the preview matches what players receive.
const personalize = (text: string, p?: UserProfile) => {
  const full = ((p?.name || p?.username || 'Player') as string).trim().replace(/\s+/g, ' ');
  const parts = full.split(' ');
  const first = parts[0] || 'Player';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  return text
    .replace(/\{first\}/gi, first)
    .replace(/\{last\}/gi, last)
    .replace(/\{(name|full)\}/gi, full)
    .replace(/[ \t]{2,}/g, ' ');
};

// Message box keeps its own state so typing only re-renders this small component, not the player list.
const MessageBox = memo(
  React.forwardRef<{ get: () => string; clear: () => void }, { sample?: UserProfile; onEmptyChange: (empty: boolean) => void }>(
    ({ sample, onEmptyChange }, ref) => {
      const [body, setBody] = useState('');
      const taRef = useRef<HTMLTextAreaElement>(null);
      const deferredBody = useDeferredValue(body);
      const wasEmpty = useRef(true);

      React.useImperativeHandle(ref, () => ({ get: () => body, clear: () => setBody('') }), [body]);

      useEffect(() => {
        const empty = body.trim().length < 2;
        if (empty !== wasEmpty.current) {
          wasEmpty.current = empty;
          onEmptyChange(empty);
        }
      }, [body, onEmptyChange]);

      const insertTag = (tag: string) => {
        const ta = taRef.current;
        const start = ta?.selectionStart ?? body.length;
        const end = ta?.selectionEnd ?? body.length;
        const next = (body.slice(0, start) + tag + body.slice(end)).slice(0, 2000);
        setBody(next);
        requestAnimationFrame(() => {
          if (!ta) return;
          ta.focus();
          const pos = start + tag.length;
          ta.setSelectionRange(pos, pos);
        });
      };

      const hasTags = /\{(first|last|name|full)\}/i.test(deferredBody);

      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#9bbdb6]">Insert:</span>
            {TAGS.map((t) => (
              <button
                key={t.tag}
                type="button"
                onClick={() => insertTag(t.tag)}
                className="px-2.5 py-1 rounded-lg bg-[#ff5d73]/15 text-[#fcabb7] text-[11px] font-bold border border-[#ff5d73]/30 cursor-pointer"
              >
                {t.label}
              </button>
            ))}
          </div>
          <textarea
            ref={taRef}
            className={input}
            rows={5}
            placeholder="Message to everyone… e.g. Hi {first}, new bonus is live!"
            value={body}
            maxLength={2000}
            onChange={(e) => setBody(e.target.value)}
            required
          />
          {hasTags && (
            <p className="text-[11px] text-[#9bbdb6]">
              Preview{sample ? ` (${sample.username || sample.name})` : ''}:{' '}
              <span className="text-slate-200 whitespace-pre-wrap">{personalize(deferredBody, sample)}</span>
            </p>
          )}
        </div>
      );
    }
  )
);

const PlayerRow = memo(({ p, checked, support, onToggle }: { p: UserProfile; checked: boolean; support: boolean; onToggle: (id: string) => void }) => (
  <label className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-white/5">
    <input type="checkbox" checked={checked} onChange={() => onToggle(p.id)} />
    <span className={`truncate ${checked ? 'text-red-300 line-through' : 'text-slate-200'}`}>
      {p.username || p.name} {!support && <span className="text-[#9bbdb6]">— {p.email}</span>}
    </span>
  </label>
));

const PlayerList = memo(
  ({ players, excluded, support, onToggle }: { players: UserProfile[]; excluded: Set<string>; support: boolean; onToggle: (id: string) => void }) => (
    <div className="max-h-64 overflow-y-auto rounded-xl border border-[#0e3330] divide-y divide-[#0e3330]/60">
      {players.length === 0 && <p className="p-3 text-[11px] text-slate-500">No players found.</p>}
      {players.map((p) => (
        <PlayerRow key={p.id} p={p} checked={excluded.has(p.id)} support={support} onToggle={onToggle} />
      ))}
    </div>
  )
);

export const AdminBulkMessage: React.FC<{ mode?: 'admin' | 'support' }> = ({ mode = 'admin' }) => {
  const support = mode === 'support';
  const [players, setPlayers] = useState<UserProfile[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const deferredQ = useDeferredValue(q);
  const [empty, setEmpty] = useState(true);
  const boxRef = useRef<{ get: () => string; clear: () => void }>(null);
  const [notify, setNotify] = useState(true);
  const [skipSpam, setSkipSpam] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (support) {
      apiFetch<{ players: Array<{ id: string; name: string }> }>('/api/staff/players')
        .then((r) => setPlayers(r.players.map((p) => ({ id: p.id, name: p.name, username: p.name, email: '', role: 'customer', status: 'active' }) as unknown as UserProfile)))
        .catch(() => {});
      return;
    }
    apiFetch<{ users: UserProfile[] }>('/api/admin/users')
      .then((r) => setPlayers(r.users.filter((u) => u.role === 'customer' && u.status === 'active')))
      .catch(() => {});
  }, [support]);

  // Pre-build lowercase search strings once, not on every keystroke.
  const indexed = useMemo(
    () => players.map((p) => ({ p, key: `${p.username || ''} ${p.name} ${support ? '' : p.email}`.toLowerCase() })),
    [players, support]
  );

  const visible = useMemo(() => {
    const s = deferredQ.trim().toLowerCase();
    if (!s) return players;
    return indexed.filter((x) => x.key.includes(s)).map((x) => x.p);
  }, [indexed, players, deferredQ]);

  const toggle = useCallback(
    (id: string) =>
      setExcluded((prev) => {
        const n = new Set(prev);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    []
  );

  const recipients = players.length - excluded.size;
  const sample = useMemo(() => players.find((p) => !excluded.has(p.id)), [players, excluded]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = boxRef.current?.get() ?? '';
    if (recipients <= 0 || body.trim().length < 2) return;
    if (!window.confirm(`Send this message to up to ${recipients} player${recipients === 1 ? '' : 's'}?`)) return;
    setSending(true);
    setNotice(null);
    try {
      const r = await apiFetch<{ sent: number; skipped: number }>('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({ body, excludeIds: [...excluded], skipSpam, notify }),
      });
      setNotice({ ok: true, text: `Sent to ${r.sent} player${r.sent === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} skipped)` : ''}.` });
      boxRef.current?.clear();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Could not send.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={send} className={card}>
      <h3 className="text-sm font-bold text-white flex items-center gap-2">
        <Megaphone className="w-4 h-4 text-[#ff5d73]" /> Broadcast message to players
      </h3>
      <p className="text-[11px] text-[#9bbdb6]">
        Posts this message in every player&apos;s support chat. Use the name buttons to personalise it for each player. Tick a player below to exclude them.
      </p>
      <MessageBox ref={boxRef} sample={sample} onEmptyChange={setEmpty} />

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={`${input} pl-8`} placeholder="Search players to exclude…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {excluded.size > 0 && (
            <button type="button" onClick={() => setExcluded(new Set())} className="px-3 py-2 rounded-xl text-[11px] font-bold text-slate-300 bg-[#041413] border border-[#0e3330] cursor-pointer whitespace-nowrap">
              Clear ({excluded.size})
            </button>
          )}
        </div>
        <PlayerList players={visible} excluded={excluded} support={support} onToggle={toggle} />
      </div>

      <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
        <input type="checkbox" checked={skipSpam} onChange={(e) => setSkipSpam(e.target.checked)} /> Skip players whose chat is in the spam box
      </label>
      <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Also send a phone/browser notification
      </label>

      <button
        type="submit"
        disabled={sending || recipients <= 0 || empty}
        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
      >
        {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        Send to {recipients} player{recipients === 1 ? '' : 's'}
      </button>
      {notice && <p className={`text-xs ${notice.ok ? 'text-emerald-400' : 'text-red-400'}`}>{notice.text}</p>}
    </form>
  );
};
