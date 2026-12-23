import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Copy,
  Check,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  ComplianceState,
  EnquiryItem,
  GameItem,
  PaymentMethodInfo,
  Promotion,
  ServiceCategory,
  UserProfile,
  UserRole,
} from '../types/portal';

// ==========================================
// STAFF-ONLY EXTERNAL PAYMENT INFORMATION DESK
// ==========================================

export const StaffPaymentsView: React.FC = () => {
  const [methods, setMethods] = useState<PaymentMethodInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ paymentMethods: PaymentMethodInfo[] }>('/api/staff/payment-methods')
      .then((res) => {
        setMethods(res.paymentMethods);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load payment instructions.');
        setLoading(false);
      });
  }, []);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="text-xl font-bold text-white tracking-tight">Staff External Payment Reference</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Restricted to authorized support staff and administrators. Never exposed in customer-facing views.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 rounded-2xl border border-[#175049] bg-[#08201e] text-xs text-slate-400">
          Loading staff-only payment instructions...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {methods.map((pm) => (
            <div key={pm.id} className="rounded-2xl border border-[#175049] bg-[#08201e] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-[#2ee6c5]">
                    {pm.methodType.replace('_', ' ')}
                  </span>
                  <h3 className="text-base font-bold text-white mt-0.5">{pm.label}</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-400">
                  {pm.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#041413] border border-[#175049] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Account / Treasury Address</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(pm.id, pm.accountOrAddress)}
                    className="text-[11px] text-[#F59E0B] hover:text-[#FBBF24] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === pm.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === pm.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="font-mono text-xs text-white break-all">{pm.accountOrAddress}</p>
                <p className="text-[11px] text-slate-400">Network / Routing: {pm.networkOrRouting}</p>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{pm.instructions}</p>

              <p className="text-[11px] text-slate-500 font-mono-num">
                Updated by {pm.updatedBy} · {new Date(pm.updatedAt).toLocaleString()}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ==========================================
// ADMIN CONSOLE VIEW
// ==========================================

interface AdminConsoleViewProps {
  currentUser: UserProfile;
  games: GameItem[];
  categories: ServiceCategory[];
  promotions: Promotion[];
  compliance: ComplianceState | null;
  onRefreshAll: () => void;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  currentUser,
  games,
  categories,
  promotions,
  compliance,
  onRefreshAll,
}) => {
  const [tab, setTab] = useState<'games' | 'payments' | 'enquiries' | 'catalog' | 'users' | 'compliance'>('games');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Games editing state
  const [editingGames, setEditingGames] = useState<Record<string, Partial<GameItem>>>({});
  const [newGame, setNewGame] = useState({
    name: '',
    category: 'Sweepstakes Slots',
    statusTag: 'New',
    playUrl: 'https://',
    downloadUrl: 'https://',
    description: '',
  });

  // Payment methods state
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodInfo[]>([]);
  const [newPm, setNewPm] = useState({
    methodType: 'bank_transfer' as 'bank_transfer' | 'cryptocurrency' | 'wire',
    label: '',
    accountOrAddress: '',
    networkOrRouting: '',
    instructions: '',
  });

  // Enquiries state
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);

  // Categories & Promos add state
  const [newCat, setNewCat] = useState({ name: '', description: '', slaMinutes: 15 });
  const [newPromo, setNewPromo] = useState({ title: '', summary: '', bonusLabel: '', expiresAt: '2026-12-31' });

  // Users state
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Compliance state
  const [noticeText, setNoticeText] = useState(compliance?.jurisdictionNotice || '');
  const [bannerText, setBannerText] = useState(compliance?.complianceBanner || '');

  const loadAdminExtras = useCallback(async () => {
    try {
      const [pmRes, enqRes, usrRes] = await Promise.all([
        apiFetch<{ paymentMethods: PaymentMethodInfo[] }>('/api/staff/payment-methods'),
        apiFetch<{ enquiries: EnquiryItem[] }>('/api/enquiries'),
        apiFetch<{ users: UserProfile[] }>('/api/admin/users'),
      ]);
      setPaymentMethods(pmRes.paymentMethods);
      setEnquiries(enqRes.enquiries);
      setUsers(usrRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin datasets.');
    }
  }, []);

  useEffect(() => {
    void loadAdminExtras();
  }, [loadAdminExtras]);

  useEffect(() => {
    if (compliance) {
      setNoticeText(compliance.jurisdictionNotice);
      setBannerText(compliance.complianceBanner);
    }
  }, [compliance]);

  const showSuccess = (msg: string) => {
    setError(null);
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleSaveGame = async (game: GameItem) => {
    const patch = editingGames[game.id] || {};
    try {
      await apiFetch(`/api/admin/games/${game.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          playUrl: patch.playUrl ?? game.playUrl,
          downloadUrl: patch.downloadUrl ?? game.downloadUrl,
          statusTag: patch.statusTag ?? game.statusTag,
          category: patch.category ?? game.category,
          isEnabled: patch.isEnabled ?? game.isEnabled,
        }),
      });
      showSuccess(`Updated ${game.name} settings.`);
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update game.');
    }
  };

  const handleAddGame = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/games', {
        method: 'POST',
        body: JSON.stringify(newGame),
      });
      setNewGame({ name: '', category: 'Sweepstakes Slots', statusTag: 'New', playUrl: 'https://', downloadUrl: 'https://', description: '' });
      showSuccess('Added new game platform.');
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create game.');
    }
  };

  const handleCreatePm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/payment-methods', {
        method: 'POST',
        body: JSON.stringify(newPm),
      });
      setNewPm({ methodType: 'bank_transfer', label: '', accountOrAddress: '', networkOrRouting: '', instructions: '' });
      showSuccess('Saved external payment instruction.');
      void loadAdminExtras();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create payment method.');
    }
  };

  const handleDeletePm = async (id: string) => {
    await apiFetch(`/api/admin/payment-methods/${id}`, { method: 'DELETE' });
    showSuccess('Removed payment instruction.');
    void loadAdminExtras();
  };

  const handleUpdateEnquiry = async (id: string, status: EnquiryItem['status'], staffNotes: string) => {
    await apiFetch(`/api/admin/enquiries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, staffNotes }),
    });
    showSuccess('Enquiry updated.');
    void loadAdminExtras();
  };

  const handleUpdateUser = async (id: string, updates: { role?: UserRole; status?: 'active' | 'suspended' }) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      showSuccess('Account permissions updated.');
      void loadAdminExtras();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account.');
    }
  };

  const handleSaveCompliance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/compliance', {
        method: 'PATCH',
        body: JSON.stringify({ jurisdictionNotice: noticeText, complianceBanner: bannerText }),
      });
      showSuccess('Compliance notices updated. Financial lock remains enforced.');
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save compliance settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Administrator Console</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage game links, staff-only payment instructions, enquiries, categories, promotions, accounts, and compliance.
          </p>
        </div>
        <span className="text-xs font-medium text-[#2ee6c5] flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          <span>Signed in as Admin ({currentUser.email})</span>
        </span>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['games', 'Games & Links'],
            ['payments', 'Payment Info'],
            ['enquiries', 'Enquiries'],
            ['catalog', 'Categories & Promos'],
            ['users', 'Accounts & Staff'],
            ['compliance', 'Compliance'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === key
                ? 'bg-[#0d9488] text-white'
                : 'bg-[#08201e] border border-[#175049] text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3 rounded-xl border border-emerald-700/40 bg-emerald-950/40 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 1. GAMES & LINKS */}
      {tab === 'games' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#175049] bg-[#08201e] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#175049]">
              <h3 className="text-sm font-bold text-white">External Platform &amp; Download URLs</h3>
            </div>
            <div className="divide-y divide-[#175049]">
              {games.map((g) => {
                const draft = editingGames[g.id] || {};
                const enabled = draft.isEnabled ?? g.isEnabled;
                return (
                  <div key={g.id} className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                    <div className="lg:col-span-3 flex items-center gap-3">
                      <img
                        src={g.imagePath}
                        alt={g.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-9 rounded object-cover border border-[#175049]"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{g.name}</p>
                        <p className="text-[11px] text-slate-400">{g.category}</p>
                      </div>
                    </div>

                    <div className="lg:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">Web Play URL</label>
                      <input
                        type="url"
                        value={draft.playUrl ?? g.playUrl}
                        onChange={(e) =>
                          setEditingGames((prev) => ({ ...prev, [g.id]: { ...prev[g.id], playUrl: e.target.value } }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#041413] border border-[#175049] text-xs font-mono text-white"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">Client Download URL</label>
                      <input
                        type="url"
                        value={draft.downloadUrl ?? g.downloadUrl}
                        onChange={(e) =>
                          setEditingGames((prev) => ({
                            ...prev,
                            [g.id]: { ...prev[g.id], downloadUrl: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#041413] border border-[#175049] text-xs font-mono text-white"
                      />
                    </div>

                    <div className="lg:col-span-3 flex items-end justify-end gap-2">
                      <select
                        value={draft.statusTag ?? g.statusTag}
                        onChange={(e) =>
                          setEditingGames((prev) => ({
                            ...prev,
                            [g.id]: { ...prev[g.id], statusTag: e.target.value as GameItem['statusTag'] },
                          }))
                        }
                        className="px-2 py-1.5 rounded-lg bg-[#041413] border border-[#175049] text-xs text-white"
                      >
                        <option value="Hot">Hot</option>
                        <option value="New">New</option>
                        <option value="Live">Live</option>
                        <option value="">None</option>
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          setEditingGames((prev) => ({
                            ...prev,
                            [g.id]: { ...prev[g.id], isEnabled: !enabled },
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          enabled ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/40' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {enabled ? 'Active' : 'Hidden'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSaveGame(g)}
                        className="px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleAddGame} className="rounded-2xl border border-[#175049] bg-[#08201e] p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Add External Game Title</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Game Name"
                value={newGame.name}
                onChange={(e) => setNewGame({ ...newGame, name: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <input
                type="text"
                required
                placeholder="Category"
                value={newGame.category}
                onChange={(e) => setNewGame({ ...newGame, category: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <input
                type="url"
                required
                placeholder="Play URL (https://...)"
                value={newGame.playUrl}
                onChange={(e) => setNewGame({ ...newGame, playUrl: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white font-mono"
              />
              <input
                type="url"
                required
                placeholder="Download URL (https://...)"
                value={newGame.downloadUrl}
                onChange={(e) => setNewGame({ ...newGame, downloadUrl: e.target.value })}
                className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white font-mono"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                placeholder="Short description"
                value={newGame.description}
                onChange={(e) => setNewGame({ ...newGame, description: e.target.value })}
                className="flex-1 px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Game</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. STAFF-ONLY EXTERNAL PAYMENT INFORMATION */}
      {tab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreatePm} className="lg:col-span-5 rounded-2xl border border-[#175049] bg-[#08201e] p-5 space-y-3 self-start">
            <h3 className="text-sm font-bold text-white">Add Staff-Only Payment Instruction</h3>
            <p className="text-[11px] text-slate-400">
              Stored securely on the backend and accessible only to authorized staff and admins.
            </p>
            <select
              value={newPm.methodType}
              onChange={(e) => setNewPm({ ...newPm, methodType: e.target.value as typeof newPm.methodType })}
              className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            >
              <option value="bank_transfer">Bank Transfer / ACH</option>
              <option value="cryptocurrency">Cryptocurrency Address</option>
              <option value="wire">Wire Settlement</option>
            </select>
            <input
              type="text"
              required
              placeholder="Label (e.g., Treasury USDC ERC-20)"
              value={newPm.label}
              onChange={(e) => setNewPm({ ...newPm, label: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            />
            <input
              type="text"
              required
              placeholder="Account / Wallet Address"
              value={newPm.accountOrAddress}
              onChange={(e) => setNewPm({ ...newPm, accountOrAddress: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white font-mono"
            />
            <input
              type="text"
              placeholder="Network or Routing Details"
              value={newPm.networkOrRouting}
              onChange={(e) => setNewPm({ ...newPm, networkOrRouting: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            />
            <textarea
              required
              rows={3}
              placeholder="Handling instructions for support staff..."
              value={newPm.instructions}
              onChange={(e) => setNewPm({ ...newPm, instructions: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] text-xs font-bold cursor-pointer"
            >
              Save Payment Method
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {paymentMethods.map((pm) => (
              <div key={pm.id} className="rounded-2xl border border-[#175049] bg-[#08201e] p-4 flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-white">{pm.label}</span>
                    <span className="text-[#2ee6c5] uppercase text-[10px]">{pm.methodType.replace('_', ' ')}</span>
                  </div>
                  <p className="font-mono text-xs text-slate-200 break-all">{pm.accountOrAddress}</p>
                  <p className="text-[11px] text-slate-400">{pm.networkOrRouting}</p>
                  <p className="text-xs text-slate-300 pt-1">{pm.instructions}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeletePm(pm.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 cursor-pointer shrink-0"
                  title="Delete payment instruction"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. ENQUIRIES */}
      {tab === 'enquiries' && (
        <div className="rounded-2xl border border-[#175049] bg-[#08201e] divide-y divide-[#175049]">
          {enquiries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No customer enquiries submitted yet.</div>
          ) : (
            enquiries.map((enq) => (
              <div key={enq.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">{enq.subject}</p>
                    <p className="text-xs text-slate-400">
                      {enq.customerName} · {enq.category}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['new', 'in_review', 'resolved'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleUpdateEnquiry(enq.id, st, enq.staffNotes)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize cursor-pointer ${
                          enq.status === st
                            ? 'bg-[#0d9488] text-white'
                            : 'bg-[#041413] border border-[#175049] text-slate-400 hover:text-white'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-slate-300">{enq.details}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. CATEGORIES & PROMOTIONS */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#175049] bg-[#08201e] p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Service Categories</h3>
            <div className="space-y-2">
              {categories.map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-[#041413] border border-[#175049] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{c.name}</p>
                    <p className="text-[11px] text-slate-400 truncate">{c.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/categories/${c.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isActive: !c.isActive }),
                      });
                      onRefreshAll();
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      c.isActive ? 'bg-emerald-950/60 text-emerald-300' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {c.isActive ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify(newCat) });
                setNewCat({ name: '', description: '', slaMinutes: 15 });
                showSuccess('Category added.');
                onRefreshAll();
              }}
              className="pt-3 border-t border-[#175049] space-y-2.5"
            >
              <input
                type="text"
                required
                placeholder="New Category Name"
                value={newCat.name}
                onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <input
                type="text"
                placeholder="Description"
                value={newCat.description}
                onChange={(e) => setNewCat({ ...newCat, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#041413] text-xs font-bold cursor-pointer">
                Add Category
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-[#175049] bg-[#08201e] p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Promotions</h3>
            <div className="space-y-2">
              {promotions.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-[#041413] border border-[#175049] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {p.title}{p.bonusLabel ? <> · <span className="text-[#F59E0B]">{p.bonusLabel}</span></> : null}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">{p.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/promotions/${p.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isActive: !p.isActive }),
                      });
                      onRefreshAll();
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      p.isActive ? 'bg-emerald-950/60 text-emerald-300' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.isActive ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/promotions', { method: 'POST', body: JSON.stringify(newPromo) });
                setNewPromo({ title: '', summary: '', bonusLabel: '', expiresAt: '2026-12-31' });
                showSuccess('Promotion added.');
                onRefreshAll();
              }}
              className="pt-3 border-t border-[#175049] space-y-2.5"
            >
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Promo Title"
                  value={newPromo.title}
                  onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Badge (e.g. +50%)"
                  value={newPromo.bonusLabel}
                  onChange={(e) => setNewPromo({ ...newPromo, bonusLabel: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
                />
              </div>
              <input
                type="text"
                placeholder="Summary"
                value={newPromo.summary}
                onChange={(e) => setNewPromo({ ...newPromo, summary: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#041413] text-xs font-bold cursor-pointer">
                Add Promotion
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 5. ACCOUNTS & STAFF PERMISSIONS */}
      {tab === 'users' && (
        <div className="rounded-2xl border border-[#175049] bg-[#08201e] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#041413] text-slate-400 border-b border-[#175049]">
              <tr>
                <th className="py-3.5 px-5 font-medium">Member</th>
                <th className="py-3.5 px-5 font-medium">Email</th>
                <th className="py-3.5 px-5 font-medium">Tier / Pts</th>
                <th className="py-3.5 px-5 font-medium">Role Permission</th>
                <th className="py-3.5 px-5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#175049]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#103632]">
                  <td className="py-3.5 px-5 font-semibold text-white">{u.name}</td>
                  <td className="py-3.5 px-5 text-slate-300">{u.email}</td>
                  <td className="py-3.5 px-5 font-mono-num text-[#F59E0B]">
                    {u.tier} ({u.points})
                  </td>
                  <td className="py-3.5 px-5">
                    <select
                      value={u.role}
                      onChange={(e) => void handleUpdateUser(u.id, { role: e.target.value as UserRole })}
                      className="px-2.5 py-1 rounded-lg bg-[#041413] border border-[#175049] text-xs text-white"
                    >
                      <option value="customer">Customer</option>
                      <option value="staff">Support Staff</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateUser(u.id, {
                          status: u.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        u.status === 'active'
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/40'
                          : 'bg-rose-950/60 text-rose-300 border border-rose-700/40'
                      }`}
                    >
                      {u.status === 'active' ? 'Active' : 'Suspended'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 6. COMPLIANCE GATE */}
      {tab === 'compliance' && (
        <form onSubmit={handleSaveCompliance} className="rounded-2xl border border-[#175049] bg-[#08201e] p-6 space-y-4 max-w-3xl">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#175049]">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-[#F59E0B]" />
              <div>
                <h3 className="text-sm font-bold text-white">Legal Authorization &amp; Compliance Gate</h3>
                <p className="text-xs text-slate-400">
                  All financial and account-funding actions are disabled at the API and UI layers until legal authorization is established.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-[#041413] border border-[#F59E0B]/40 text-xs font-semibold text-[#F59E0B] whitespace-nowrap">
              Locked by Policy
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Dashboard Compliance Banner</label>
            <textarea
              rows={2}
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Profile &amp; Legal Notice</label>
            <textarea
              rows={3}
              value={noticeText}
              onChange={(e) => setNoticeText(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#041413] border border-[#175049] text-xs text-white"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-[#041413] text-xs font-bold cursor-pointer"
          >
            Update Compliance Notices
          </button>
        </form>
      )}
    </div>
  );
};
