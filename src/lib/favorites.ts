import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';

/** Loads the signed-in player's favourite game slugs and lets them add/remove one. */
export function useFavorites() {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const slugsRef = useRef<string[]>([]);

  const commit = (next: string[]) => {
    slugsRef.current = next;
    setSlugs(next);
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ slugs: string[] }>('/api/favorites')
      .then((d) => {
        if (!cancelled) commit(Array.isArray(d.slugs) ? d.slugs : []);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load your games. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isFavorite = useCallback((slug: string) => slugs.includes(slug), [slugs]);

  const toggleFavorite = useCallback(async (slug: string) => {
    const before = slugsRef.current;
    const adding = !before.includes(slug);
    setError(null);
    // Update the screen right away, undo if the server says no.
    commit(adding ? [...before, slug] : before.filter((s) => s !== slug));
    try {
      await apiFetch(`/api/favorites/${encodeURIComponent(slug)}`, { method: adding ? 'PUT' : 'DELETE' });
    } catch (e) {
      commit(before);
      setError(e instanceof Error ? e.message : 'Could not update My Games.');
    }
  }, []);

  return { slugs, loading, error, isFavorite, toggleFavorite };
}
