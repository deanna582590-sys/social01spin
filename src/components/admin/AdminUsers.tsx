import React, { useCallback, useEffect, useState } from 'react';
import { Search, Loader2, ShieldOff, ShieldCheck, Download } from 'lucide-react';
import { apiFetch, fetchAdminBackup, fetchPlayersExport } from '../../lib/api';
import type { UserProfile } from '../../types/portal';

const input =
  'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';

/** Admin control to find player accounts and suspend / reactivate them. */
export const AdminUsers: React.FC = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [meId, setMeId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  const [exporting, setExporting] = useState(false);
  const downloadPlayers = async () => {
    setExporting(true);
    setMsg(null);
    try {
      const blob = await fetchPlayersExport();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `socialspin-players-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg({ ok: true, text: 'Player list downloaded. Open it in Excel, or in Google Sheets via File > Import > Upload.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExporting(false);
    }
  };

  const downloadBackup = async () => {
    setBackingUp(true);
    setMsg(null);
    try {
      const blob = await fetchAdminBackup();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `socialspin-backup-${new Date().toISOString().slice(0, 10)}.db`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg({ ok: true, text: 'Backup downloaded. Keep it somewhere safe: it contains all player data.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Backup failed.' });
    } finally {
      setBackingUp(false);
    }
  };

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const r = await apiFetch<{ users: UserProfile[] }>(`/api/admin/users?limit=50&q=${encodeURIComponent(q)}`);
      setUsers(r.users);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not load accounts.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiFetch<{ user: UserProfile }>('/api/auth/me').then((r) => setMeId(r.user.id)).catch(() => undefined);
  }, []);

  // Search as the admin types (small delay so we don't ask the server on every keystroke).
  useEffect(() => {
    const t = setTimeout(() => void load(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query, load]);

  const update = async (u: UserProfile, updates: { status?: 'active' | 'suspended'; role?: 'customer' | 'staff' }) => {
    const suspending = updates.status === 'suspended';
    if (suspending && !window.confirm(`Suspend ${u.name} (${u.email})? They will be logged out of everything right away.`)) return;
    if (updates.role && !window.confirm(`Change ${u.name} to ${updates.role === 'staff' ? 'Support Staff' : 'Customer'}?`)) return;
    setBusyId(u.id);
    setMsg(null);
    try {
      const r = await apiFetch<{ user: UserProfile }>(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? r.user : x)));
      setMsg({
        ok: true,
        text: updates.status
          ? `${u.name} is now ${updates.status === 'suspended' ? 'suspended' : 'active again'}.`
          : `${u.name}'s role was updated.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-3 lg:col-span-2">
      <div>
        <h3 className="text-sm font-bold text-white">👥 Player accounts</h3>
        <p className="text-[11px] text-[#9bbdb6]">
          Search by name, username or email. A suspended player is blocked immediately: they can&apos;t log in and any open session stops working.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0e3330] bg-[#041413] px-3 py-2">
        <p className="text-[11px] text-[#9bbdb6]">Player list (name, email, phone, referral, tier, status) as a spreadsheet file for Excel or Google Sheets.</p>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void downloadPlayers()}
          className="shrink-0 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 disabled:opacity-50"
        >
          {exporting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
          Download players
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0e3330] bg-[#041413] px-3 py-2">
        <p className="text-[11px] text-[#9bbdb6]">Database backup: a full copy of all accounts, chats and settings. Download one regularly.</p>
        <button
          type="button"
          disabled={backingUp}
          onClick={() => void downloadBackup()}
          className="shrink-0 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 bg-[#ff5d73]/10 text-[#ff5d73] border border-[#ff5d73]/30 disabled:opacity-50"
        >
          {backingUp ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
          Download backup
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#9bbdb6] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          className={`${input} pl-9`}
          placeholder="Search accounts…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {msg && <p className={`text-[11px] ${msg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</p>}

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-5 h-5 animate-spin text-[#ff5d73]" />
        </div>
      ) : users.length === 0 ? (
        <p className="text-xs text-[#9bbdb6] py-4 text-center">No accounts found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[#9bbdb6] border-b border-[#0e3330]">
              <tr>
                <th className="py-2 pr-3 font-medium">Player</th>
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 text-right font-medium">Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0e3330]">
              {users.map((u) => {
                const isMe = u.id === meId;
                const isAdmin = u.role === 'admin';
                const suspended = u.status !== 'active';
                return (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 text-white font-semibold">
                      {u.name}
                      <span className="block text-[10px] font-normal text-[#9bbdb6]">@{u.username || '—'}</span>
                      {u.phone && <span className="block text-[10px] font-normal text-[#2ee6c5]">📞 {u.phone}</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300 break-all">{u.email}</td>
                    <td className="py-2.5 pr-3">
                      {isAdmin ? (
                        <span className="text-[#F59E0B] font-semibold">Admin</span>
                      ) : (
                        <select
                          value={u.role}
                          disabled={busyId === u.id}
                          onChange={(e) => void update(u, { role: e.target.value as 'customer' | 'staff' })}
                          className="px-2 py-1 rounded-lg bg-[#041413] border border-[#0e3330] text-xs text-white"
                        >
                          <option value="customer">Customer</option>
                          <option value="staff">Support Staff</option>
                        </select>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {isMe || isAdmin ? (
                        <span className="text-[10px] text-[#9bbdb6]">{isMe ? 'You' : 'Protected'}</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void update(u, { status: suspended ? 'active' : 'suspended' })}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                            suspended
                              ? 'bg-rose-950/60 text-rose-300 border border-rose-700/40'
                              : 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/40'
                          }`}
                        >
                          {suspended ? <ShieldOff className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                          {suspended ? 'Suspended · Reactivate' : 'Active · Suspend'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-[10px] text-[#9bbdb6] pt-2">Showing up to 50 matches. Type to narrow the list.</p>
        </div>
      )}
    </div>
  );
};
