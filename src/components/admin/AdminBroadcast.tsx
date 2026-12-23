import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Send, Trash2, Save, Plus, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { AdminLeaderboard } from './AdminLeaderboard';
import { AdminGameTags } from './AdminGameTags';
import { AdminUsers } from './AdminUsers';
import { AdminBulkMessage } from './AdminBulkMessage';
import { AdminAgents } from './AdminAgents';
import type { Promotion, UserProfile } from '../../types/portal';

const input = 'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';
const card = 'rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-3';

export type AdminSection = 'broadcast' | 'notifications' | 'players' | 'leaderboard' | 'gametags' | 'payments' | 'agents';

export const AdminBroadcast: React.FC<{ section: AdminSection; mode?: 'admin' | 'support' }> = ({ section, mode = 'admin' }) => {
  const support = mode === 'support';
  // ---- notifications ----
  const [players, setPlayers] = useState<UserProfile[]>([]);
  const [target, setTarget] = useState('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState<'system' | 'promo' | 'tier'>('system');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // ---- payment links ----
  const [pay, setPay] = useState<Array<{ id: string; label: string; subtitle: string; kind: 'link' | 'chat'; url: string; isActive: boolean }>>([]);
  const [payMsg, setPayMsg] = useState<string | null>(null);
  const loadPay = useCallback(async () => {
    const r = await apiFetch<{ methods: typeof pay }>('/api/admin/deposit-methods');
    setPay(r.methods);
  }, []);
  const savePay = async (m: (typeof pay)[number]) => {
    try {
      await apiFetch(`/api/admin/deposit-methods/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ label: m.label, subtitle: m.subtitle, url: m.url, isActive: m.isActive }),
      });
      setPayMsg(`${m.label} saved.`);
      loadPay();
    } catch (err) {
      setPayMsg(err instanceof Error ? err.message : 'Could not save.');
    }
  };

  // ---- offers ----
  const [offers, setOffers] = useState<Promotion[]>([]);
  const [loadingOffers, setLoadingOffers] = useState(true);
  const [draft, setDraft] = useState({ title: '', summary: '', bonusLabel: '', expiresAt: '' });

  const loadOffers = useCallback(async () => {
    try {
      const r = await apiFetch<{ promotions: Promotion[] }>('/api/promotions');
      setOffers(r.promotions);
    } finally {
      setLoadingOffers(false);
    }
  }, []);

  useEffect(() => {
    if (support) {
      // Chat support agents only get player names.
      apiFetch<{ players: Array<{ id: string; name: string }> }>('/api/staff/players')
        .then((r) => setPlayers(r.players.map((p) => ({ id: p.id, name: p.name, username: p.name, email: '', role: 'customer', status: 'active' }) as unknown as UserProfile)))
        .catch(() => {});
      return;
    }
    apiFetch<{ users: UserProfile[] }>('/api/admin/users')
      .then((r) => setPlayers(r.users.filter((u) => u.role === 'customer')))
      .catch(() => {});
    loadOffers();
    loadPay().catch(() => {});
  }, [loadOffers, loadPay, support]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const r = await apiFetch<{ sent: number }>('/api/admin/notifications', {
        method: 'POST',
        body: JSON.stringify({ target, title, body, type }),
      });
      setNotice({ ok: true, text: `Sent to ${r.sent} player${r.sent === 1 ? '' : 's'}.` });
      setTitle('');
      setBody('');
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Could not send.' });
    } finally {
      setSending(false);
    }
  };

  // Built once per player-list change so typing in the message box doesn't rebuild every <option>.
  const playerOptions = useMemo(
    () => [
      <option key="all" value="all">All active players ({players.filter((p) => p.status === 'active').length})</option>,
      ...players.map((p) => (
        <option key={p.id} value={p.id}>
          {p.username || p.name}{support ? '' : ` — ${p.email}`}
        </option>
      )),
    ],
    [players, support]
  );

  const patchLocal = (id: string, patch: Partial<Promotion>) =>
    setOffers((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));

  const saveOffer = async (o: Promotion) => {
    await apiFetch(`/api/admin/promotions/${o.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: o.title, summary: o.summary, bonusLabel: o.bonusLabel, expiresAt: o.expiresAt, isActive: o.isActive }),
    });
    loadOffers();
  };

  const removeOffer = async (id: string) => {
    if (!window.confirm('Delete this offer?')) return;
    await apiFetch(`/api/admin/promotions/${id}`, { method: 'DELETE' });
    loadOffers();
  };

  const addOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/promotions', { method: 'POST', body: JSON.stringify(draft) });
    setDraft({ title: '', summary: '', bonusLabel: '', expiresAt: '' });
    loadOffers();
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        {section === 'broadcast' && <AdminBulkMessage mode={mode} />}

        {section === 'agents' && !support && <AdminAgents />}

        {section === 'notifications' && (
        <>
        {/* SEND NOTIFICATION */}
        <form onSubmit={send} className={card}>
          <h3 className="text-sm font-bold text-white">🔔 Send notification to players</h3>
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={input}>
            {playerOptions}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className={input}>
            <option value="system">Announcement</option>
            <option value="promo">Offer / Bonus</option>
            <option value="tier">Tier update</option>
          </select>
          <input className={input} placeholder="Title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} required />
          <textarea className={input} rows={4} placeholder="Message" value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} required />
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send
          </button>
          {notice && <p className={`text-xs ${notice.ok ? 'text-emerald-400' : 'text-red-400'}`}>{notice.text}</p>}
        </form>

        {/* DAILY OFFERS (admin only) */}
        {!support && (
        <div className={card}>
          <h3 className="text-sm font-bold text-white">🔥 Daily offers (shown on the website &amp; player dashboard)</h3>
          {loadingOffers && <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />}
          <div className="space-y-3">
            {offers.map((o) => (
              <div key={o.id} className="p-3 rounded-xl bg-[#041413] border border-[#0e3330] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input className={input} value={o.title} placeholder="Title" onChange={(e) => patchLocal(o.id, { title: e.target.value })} />
                  <input className={input} value={o.bonusLabel} placeholder="Badge (e.g. +50%)" onChange={(e) => patchLocal(o.id, { bonusLabel: e.target.value })} />
                  <input className={`${input} col-span-2`} type="date" value={o.expiresAt.slice(0, 10)} onChange={(e) => patchLocal(o.id, { expiresAt: e.target.value })} />
                </div>
                <input className={input} value={o.summary} placeholder="Description" onChange={(e) => patchLocal(o.id, { summary: e.target.value })} />
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={o.isActive} onChange={(e) => patchLocal(o.id, { isActive: e.target.checked })} />
                    Show on website
                  </label>
                  <span className="flex-1" />
                  <button type="button" onClick={() => saveOffer(o)} className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                    <Save className="w-3 h-3" /> Save
                  </button>
                  <button type="button" onClick={() => removeOffer(o.id)} className="px-2.5 py-1.5 rounded-lg bg-red-500/15 text-red-400 cursor-pointer" title="Delete">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={addOffer} className="pt-3 border-t border-[#0e3330] space-y-2">
            <p className="text-[11px] font-semibold text-[#9bbdb6]">Add new offer</p>
            <div className="grid grid-cols-2 gap-2">
              <input className={input} placeholder="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
              <input className={input} placeholder="Badge (e.g. +50%)" value={draft.bonusLabel} onChange={(e) => setDraft({ ...draft, bonusLabel: e.target.value })} />
              <input className={`${input} col-span-2`} type="date" value={draft.expiresAt} onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })} />
            </div>
            <input className={input} placeholder="Description" value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#041413] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add offer
            </button>
          </form>
        </div>
        )}

        </>
        )}

        {section === 'players' && !support && <AdminUsers />}

        {section === 'leaderboard' && <AdminLeaderboard />}

        {section === 'gametags' && <AdminGameTags />}

        {section === 'payments' && (
        <>
        {/* PAYMENT LINKS */}
        <div className={`${card}`}>
          <h3 className="text-sm font-bold text-white">💳 Deposit methods &amp; payment links</h3>
          <p className="text-[11px] text-[#9bbdb6]">Link methods open your URL for the player. Chat methods (Chime, PayPal, Bitcoin) send the player to support with a pre-filled message.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {pay.map((m) => (
              <div key={m.id} className="p-3 rounded-xl bg-[#041413] border border-[#0e3330] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input className={input} value={m.label} onChange={(e) => setPay((p) => p.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)))} />
                  <input className={input} value={m.subtitle} onChange={(e) => setPay((p) => p.map((x) => (x.id === m.id ? { ...x, subtitle: e.target.value } : x)))} />
                </div>
                {m.kind === 'link' ? (
                  <input className={input} placeholder="https://..." value={m.url} onChange={(e) => setPay((p) => p.map((x) => (x.id === m.id ? { ...x, url: e.target.value } : x)))} />
                ) : (
                  <p className="text-[11px] text-slate-500">Opens support chat with an auto-filled message.</p>
                )}
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={m.isActive} onChange={(e) => setPay((p) => p.map((x) => (x.id === m.id ? { ...x, isActive: e.target.checked } : x)))} />
                    Visible to players
                  </label>
                  <span className="flex-1" />
                  <button type="button" onClick={() => savePay(m)} className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                    <Save className="w-3 h-3" /> Save
                  </button>
                </div>
              </div>
            ))}
          </div>
          {payMsg && <p className="text-xs text-[#ff5d73]">{payMsg}</p>}
        </div>
        </>
        )}
      </div>
    </div>
  );
};
