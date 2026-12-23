import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** Nearest ancestor that actually scrolls vertically. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body) {
    const oy = getComputedStyle(node).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Keeps a chat pinned to its newest message by scrolling ONLY the chat's own
 * scroll box (never the whole page, unlike element.scrollIntoView), and only
 * when a message was actually added — not on every background poll.
 */
export function useChatAutoScroll(endRef: RefObject<HTMLElement | null>, messages: Array<{ id?: string }>) {
  const prev = useRef({ len: 0, last: '' });
  useEffect(() => {
    const last = String(messages[messages.length - 1]?.id ?? '');
    if (messages.length === prev.current.len && last === prev.current.last) return;
    const firstLoad = prev.current.len === 0;
    prev.current = { len: messages.length, last };
    const box = scrollParent(endRef.current);
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: firstLoad ? 'auto' : 'smooth' });
  }, [messages, endRef]);
}
