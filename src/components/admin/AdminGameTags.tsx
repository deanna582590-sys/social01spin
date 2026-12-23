import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Save, RotateCcw, EyeOff, Loader2, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { GAMES_CATALOG } from '../../data/gamingData';
import {
  MAX_TAG_LENGTH,
  TAG_COLORS,
  refreshGameTags,
  resolveTag,
  type TagColor,
  type TagOverride,
} from '../../lib/gameTags';

const input =
  'w-full px-3 py-2 rounded-xl bg-[#041413] border border-[#0e3330] text-xs text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]';

interface Draft {
  label: string;
  color: TagColor;
}

const QUICK: Array<{ label: string; color: TagColor }> = [
  { label: 'HOT', color: 'red' },
  { label: 'NEW', color: 'yellow' },
  { label: 'LIVE', color: 'green' },
];

/** Admin control for the badge (HOT / NEW / LIVE or any text) on each game card. */
export const AdminGameTags: React.FC = () => {
  const [saved, setSaved] = useState<Record<string, TagOverride>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<{ tags: Record<string, TagOverride> }>('/api/public/game-tags');
      setSaved(r.tags ?? {});
    } catch {
      setMsg({ ok: false, text: 'Could not load tags.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const games = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GAMES_CATALOG.filter((g) => !q || g.name.toLowerCase().includes(q));
  }, [search]);

  /** What the card currently shows (saved override, else the built-in tag). */
  const current = (slug: string, statusTag: string): Draft => {
    const t = resolveTag({ slug, statusTag }, saved);
    return t ? { label: t.label, color: t.color } : { label: '', color: 'red' };
  };

  const draftFor = (slug: string, statusTag: string): Draft => drafts[slug] ?? current(slug, statusTag);

  const setDraft = (slug: string, statusTag: string, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [slug]: { ...(prev[slug] ?? current(slug, statusTag)), ...patch } }));

  const clearDraft = (slug: string) =>
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[slug];
      return next;
    });

  const save = async (slug: string, name: string, d: Draft) => {
    setBusy(slug);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/game-tags/${slug}`, {
        method: 'PUT',
        body: JSON.stringify({ label: d.label.trim(), color: d.color }),
      });
      clearDraft(slug);
      await load();
      void refreshGameTags();
      setMsg({ ok: true, text: d.label.trim() ? `${name}: tag set to “${d.label.trim()}”.` : `${name}: tag removed.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not save.' });
    } finally {
      setBusy(null);
    }
  };

  const reset = async (slug: string, name: string) => {
    setBusy(slug);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/game-tags/${slug}`, { method: 'DELETE' });
      clearDraft(slug);
      await load();
      void refreshGameTags();
      setMsg({ ok: true, text: `${name}: back to the default tag.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not reset.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#0e3330] bg-[#08201e] p-5 space-y-4 lg:col-span-2">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-white">🏷️ Game tags (the badge on each game card)</h3>
        <p className="text-[11px] text-[#9bbdb6]">
          Write anything up to {MAX_TAG_LENGTH} characters (HOT, NEW, LIVE, “BONUS”, “2x WINS”…), pick a colour and save.
          Leave it empty to hide the tag. Changes show to players straight away.
        </p>
      </div>

      <div className="relative max-w-xs">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#9bbdb6]" />
        <input
          className={`${input} pl-8`}
          placeholder="Search games…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading && <Loader2 className="w-4 h-4 animate-spin text-[#ff5d73]" />}
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {games.map((g) => {
          const d = draftFor(g.slug, g.statusTag);
          const live = current(g.slug, g.statusTag);
          const dirty = d.label.trim() !== live.label || (d.label.trim() !== '' && d.color !== live.color);
          const hasOverride = g.slug in saved;
          const working = busy === g.slug;
          return (
            <div key={g.id} className="p-3 rounded-xl bg-[#041413] border border-[#0e3330] space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-[#08201e] shrink-0">
                  <img src={g.image} alt="" loading="lazy" className="w-full h-full object-cover" />
                  {d.label.trim() && (
                    <span
                      className={`absolute top-0.5 left-0.5 max-w-[90%] truncate px-1 py-px rounded text-[7px] font-black uppercase ${TAG_COLORS[d.color].pill}`}
                    >
                      {d.label.trim()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">{g.name}</p>
                  <p className="text-[10px] text-[#9bbdb6]">
                    {hasOverride ? (saved[g.slug].label ? `Custom: ${saved[g.slug].label}` : 'Tag hidden') : g.statusTag ? `Default: ${g.statusTag}` : 'No tag'}
                  </p>
                </div>
              </div>

              <input
                className={input}
                placeholder="Tag text (empty = no tag)"
                maxLength={MAX_TAG_LENGTH}
                value={d.label}
                onChange={(e) => setDraft(g.slug, g.statusTag, { label: e.target.value })}
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setDraft(g.slug, g.statusTag, { label: q.label, color: q.color })}
                    className={`px-2 py-1 rounded text-[9px] font-black cursor-pointer ${TAG_COLORS[q.color].pill}`}
                  >
                    {q.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setDraft(g.slug, g.statusTag, { label: '' })}
                  className="px-2 py-1 rounded text-[9px] font-bold bg-slate-700/60 text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <EyeOff className="w-3 h-3" /> None
                </button>
                <span className="mx-1 h-4 w-px bg-[#0e3330]" />
                {(Object.keys(TAG_COLORS) as TagColor[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={TAG_COLORS[c].label}
                    aria-label={`${TAG_COLORS[c].label} colour`}
                    onClick={() => setDraft(g.slug, g.statusTag, { color: c })}
                    className={`w-5 h-5 rounded-full cursor-pointer ${TAG_COLORS[c].dot} ${
                      d.color === c ? 'ring-2 ring-offset-2 ring-offset-[#041413] ring-white' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-end gap-2">
                {hasOverride && (
                  <button
                    type="button"
                    disabled={working}
                    onClick={() => reset(g.slug, g.name)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700/50 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title={`Back to the default (${g.statusTag || 'no tag'})`}
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                )}
                <button
                  type="button"
                  disabled={!dirty || working}
                  onClick={() => save(g.slug, g.name, d)}
                  className="px-3 py-1.5 rounded-lg bg-[#F59E0B] text-[#041413] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-default"
                >
                  {working ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} Save
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
