import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, UserPlus, KeyRound, Ban, UserCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';

const input =
  'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';
const card = 'rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-3';

interface Agent { id: string; name: string; email: string; status: 'active' | 'suspended'; createdAt: string }

/** Admin: create and manage chat support agents (they sign in at /support). */
export const AdminAgents: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ agents: Agent[] }>('/api/admin/agents');
      setAgents(r.agents);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiFetch('/api/admin/agents', { method: 'POST', body: JSON.stringify(form) });
      setMsg({ ok: true, text: `Agent created. They sign in at ${window.location.origin}/support` });
      setForm({ name: '', email: '', password: '' });
      void load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not create the agent.' });
    } finally {
      setSaving(false);
    }
  };

  const patch = async (a: Agent, body: Record<string, unknown>, okText: string) => {
    setBusyId(a.id);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/agents/${a.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setMsg({ ok: true, text: okText });
      void load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = (a: Agent) => {
    const pw = window.prompt(`New password for ${a.name} (8+ characters). They will be signed out everywhere.`);
    if (pw) void patch(a, { password: pw }, `Password changed for ${a.name}.`);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        <form onSubmit={create} className={card}>
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><UserPlus className="w-4 h-4 text-[#ff5d73]" /> Create chat support agent</h3>
          <p className="text-[11px] text-[#9bbdb6]">Agents sign in at <b>/support</b> with this email and password. Their sign-in codes are sent to the admin email.</p>
          <input className={input} placeholder="Full name" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input className={input} type="email" placeholder="Login email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input className={input} type="text" placeholder="Password (8+ characters)" value={form.password} minLength={8} maxLength={128} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="new-password" />
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />} Create agent
          </button>
          {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
        </form>

        <div className={card}>
          <h3 className="text-sm font-bold text-white">Chat support agents</h3>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />}
          {!loading && agents.length === 0 && <p className="text-[11px] text-slate-500">No agents yet.</p>}
          <div className="divide-y divide-[#0e3330]/60">
            {agents.map((a) => (
              <div key={a.id} className="py-3 flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white truncate">{a.name} {a.status === 'suspended' && <span className="ml-1 text-[10px] text-red-300 font-black uppercase">Suspended</span>}</p>
                  <p className="text-[11px] text-[#9bbdb6] truncate">{a.email}</p>
                </div>
                <button type="button" disabled={busyId === a.id} onClick={() => resetPassword(a)} className="px-3 py-1.5 rounded-lg bg-[#041413] border border-[#0e3330] text-[11px] font-bold text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer disabled:opacity-50">
                  <KeyRound className="w-3 h-3" /> Reset password
                </button>
                <button
                  type="button"
                  disabled={busyId === a.id}
                  onClick={() => patch(a, { status: a.status === 'active' ? 'suspended' : 'active' }, a.status === 'active' ? `${a.name} suspended.` : `${a.name} reactivated.`)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${a.status === 'active' ? 'bg-red-500/15 text-red-400' : 'bg-emerald-500/15 text-emerald-300'}`}
                >
                  {a.status === 'active' ? <><Ban className="w-3 h-3" /> Suspend</> : <><UserCheck className="w-3 h-3" /> Reactivate</>}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
