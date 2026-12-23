import React, { useEffect, useRef, useState } from 'react';
import { Tag, X, Check, Loader2, Plus } from 'lucide-react';
import { labelClasses, MAX_LABEL_LENGTH, MAX_LABELS_PER_CHAT, PRESET_LABELS } from './labelColors';

interface ConversationLabelProps {
  /** The chat's current labels (can be several). */
  labels: string[];
  /** Labels already used on other chats, offered as one-tap suggestions. */
  existingLabels: string[];
  saving: boolean;
  /** Save the full new list of labels. */
  onSave: (labels: string[]) => void;
}

/** Strip under the chat header: shows the chat's labels and lets the admin add or remove as many as needed. */
export const ConversationLabel: React.FC<ConversationLabelProps> = ({ labels, existingLabels, saving, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const key = labels.join('|');

  // Switching to another chat closes the editor and resets the text.
  useEffect(() => {
    setEditing(false);
    setDraft('');
  }, [key]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const has = (text: string) => labels.some((l) => l.toLowerCase() === text.toLowerCase());
  const full = labels.length >= MAX_LABELS_PER_CHAT;

  const suggestions = Array.from(new Set([...existingLabels, ...PRESET_LABELS]))
    .filter((s) => !has(s))
    .slice(0, 8);

  const add = (value: string) => {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (!clean || has(clean) || full) {
      setDraft('');
      return;
    }
    onSave([...labels, clean]);
    setDraft('');
    inputRef.current?.focus();
  };

  const remove = (text: string) => onSave(labels.filter((l) => l !== text));

  return (
    <div className="px-4 sm:px-6 py-2 bg-[#07201e] border-b border-[#0e3330] shrink-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs text-[#9bbdb6] font-semibold">
          <Tag className="w-3.5 h-3.5" />
          Labels:
        </span>

        {labels.map((l) => (
          <span key={l} className={`inline-flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-full text-xs font-bold border ${labelClasses(l)}`}>
            {l}
            <button
              type="button"
              onClick={() => remove(l)}
              disabled={saving}
              className="p-0.5 rounded-full hover:bg-black/30 cursor-pointer disabled:opacity-50"
              aria-label={`Remove label ${l}`}
              title="Remove label"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}

        {!editing && !full && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={saving}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white hover:border-[#ff5d73] transition-all cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
            Add label
          </button>
        )}

        {editing && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(draft);
            }}
          >
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, MAX_LABEL_LENGTH))}
              onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
              placeholder="Type your own label..."
              maxLength={MAX_LABEL_LENGTH}
              className="w-44 px-2.5 py-1 text-xs rounded-lg bg-[#041413] border border-[#0e3330] text-white placeholder-[#9bbdb6] focus:outline-none focus:border-[#ff5d73]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || saving}
              className="p-1.5 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white disabled:opacity-40 cursor-pointer"
              aria-label="Add label"
              title="Add label"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#041413] border border-[#0e3330] text-slate-300 hover:text-white cursor-pointer"
            >
              Done
            </button>
          </form>
        )}
      </div>

      {editing && suggestions.length > 0 && !full && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Quick pick:</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer hover:brightness-125 ${labelClasses(s)}`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
