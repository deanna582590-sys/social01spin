/**
 * Bandwidth-friendly polling. Runs `fn` every `ms` while the tab is visible.
 * While the tab is hidden it pauses (or, if `hiddenMs` is given, runs at that slower rate).
 * When the tab becomes visible again it runs `fn` immediately.
 * Returns a cleanup function.
 */
export function visiblePoll(fn: () => unknown, ms: number, hiddenMs?: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const schedule = () => {
    if (stopped) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (hidden && !hiddenMs) return; // paused until visible again
    timer = setTimeout(() => {
      void fn();
      schedule();
    }, hidden ? hiddenMs : ms);
  };

  const onVisibility = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!document.hidden) void fn();
    schedule();
  };

  document.addEventListener('visibilitychange', onVisibility);
  schedule();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
