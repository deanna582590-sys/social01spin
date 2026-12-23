import { useEffect, useState } from 'react';
import { apiFetch } from './api';

/** Colours the admin can pick for a card badge. Class strings are written out in full so Tailwind keeps them. */
export const TAG_COLORS = {
  red: { label: 'Red', pill: 'bg-[#ef4444] text-white', dot: 'bg-[#ef4444]' },
  yellow: { label: 'Yellow', pill: 'bg-[#eab308] text-[#041413]', dot: 'bg-[#eab308]' },
  green: { label: 'Green', pill: 'bg-[#10b981] text-white', dot: 'bg-[#10b981]' },
  blue: { label: 'Blue', pill: 'bg-[#0d9488] text-white', dot: 'bg-[#0d9488]' },
  purple: { label: 'Purple', pill: 'bg-[#e8590c] text-white', dot: 'bg-[#e8590c]' },
  pink: { label: 'Pink', pill: 'bg-[#ec4899] text-white', dot: 'bg-[#ec4899]' },
  orange: { label: 'Orange', pill: 'bg-[#f97316] text-white', dot: 'bg-[#f97316]' },
  teal: { label: 'Teal', pill: 'bg-[#14b8a6] text-[#041413]', dot: 'bg-[#14b8a6]' },
} as const;

export type TagColor = keyof typeof TAG_COLORS;
export interface TagOverride {
  label: string;
  color: string;
}
export interface ResolvedTag {
  label: string;
  color: TagColor;
}

export const MAX_TAG_LENGTH = 14;

const isColor = (c: string): c is TagColor => c in TAG_COLORS;

/** Colour used for the classic badges when the admin hasn't chosen one. */
export function defaultColorFor(label: string): TagColor {
  const t = label.trim().toUpperCase();
  return t === 'NEW' ? 'yellow' : t === 'LIVE' ? 'green' : 'red';
}

/** Admin override wins; no override falls back to the built-in tag; an empty override hides the badge. */
export function resolveTag(
  game: { slug: string; statusTag: string },
  overrides: Record<string, TagOverride>,
): ResolvedTag | null {
  const o = overrides[game.slug];
  const label = (o ? o.label : game.statusTag).trim();
  if (!label) return null;
  const color = o && isColor(o.color) ? o.color : defaultColorFor(label);
  return { label, color };
}

// One shared copy so every grid on the page uses a single request.
let cache: Record<string, TagOverride> | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<(t: Record<string, TagOverride>) => void>();

export function refreshGameTags(): Promise<void> {
  inflight = apiFetch<{ tags: Record<string, TagOverride> }>('/api/public/game-tags')
    .then((r) => {
      cache = r.tags ?? {};
      listeners.forEach((fn) => fn(cache!));
    })
    .catch(() => {
      if (!cache) cache = {}; // fall back to built-in tags if the request fails
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Badge overrides set in the admin panel (Game tags). Re-fetched each time a page mounts. */
export function useGameTags(): Record<string, TagOverride> {
  const [tags, setTags] = useState<Record<string, TagOverride>>(cache ?? {});
  useEffect(() => {
    listeners.add(setTags);
    if (!inflight) void refreshGameTags();
    return () => {
      listeners.delete(setTags);
    };
  }, []);
  return tags;
}
