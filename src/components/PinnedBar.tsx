import React from 'react';
import { Pin, X } from 'lucide-react';

export interface PinnedItem {
  id: string;
  author: string;
  text: string;
}

interface PinnedBarProps {
  items: PinnedItem[];
  onJump: (id: string) => void;
  onUnpin: (id: string) => void;
}

/** Strip above the chat thread listing pinned messages. Click one to jump to it; X unpins it. */
export const PinnedBar: React.FC<PinnedBarProps> = ({ items, onJump, onUnpin }) => {
  if (items.length === 0) return null;
  return (
    <div className="px-3 py-2 bg-[#08201e] border-b border-[#0e3330] shrink-0 max-h-28 overflow-y-auto space-y-1">
      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#F59E0B]">
        <Pin className="w-3 h-3" />
        Pinned ({items.length})
      </div>
      {items.map((it) => (
        <div key={it.id} className="flex items-center gap-2 rounded-lg bg-[#041413] border border-[#0e3330] px-2.5 py-1.5">
          <button type="button" onClick={() => onJump(it.id)} className="flex-1 min-w-0 text-left cursor-pointer" title="Jump to message">
            <span className="text-[10px] font-bold text-[#9bbdb6] mr-1.5">{it.author}</span>
            <span className="text-xs text-white truncate inline-block max-w-full align-bottom">{it.text}</span>
          </button>
          <button
            type="button"
            onClick={() => onUnpin(it.id)}
            className="p-1 rounded-md text-[#9bbdb6] hover:text-white cursor-pointer shrink-0"
            aria-label="Unpin message"
            title="Unpin"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
