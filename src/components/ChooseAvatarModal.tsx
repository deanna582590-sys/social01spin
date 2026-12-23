import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import { AVATAR_OPTIONS } from '../data/gamingData';
import { AvatarDisplay } from './AvatarDisplay';
import { soundEngine } from '../lib/soundEngine';

interface ChooseAvatarModalProps {
  currentAvatar: string;
  onSelectAvatar: (avatarId: string) => void;
  onClose: () => void;
}

export const ChooseAvatarModal: React.FC<ChooseAvatarModalProps> = ({
  currentAvatar,
  onSelectAvatar,
  onClose,
}) => {
  const [selected, setSelected] = useState(currentAvatar);

  const handleSave = () => {
    soundEngine.playWinSound();
    onSelectAvatar(selected);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md rounded-2xl bg-[#08201e] border border-[#ff5d73]/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-[#041413] border-b border-[#0e3330]">
          <h3 className="text-base font-bold text-white tracking-tight">Choose Your Avatar</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#0e3330] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5">
          <p className="text-xs text-[#9bbdb6] mb-4">
            Select a custom cyber avatar to represent your profile across the gaming floor and global leaderboard:
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-h-[300px] overflow-y-auto p-1">
            {AVATAR_OPTIONS.map((av) => (
              <button
                key={av.id}
                onClick={() => {
                  soundEngine.playClickSound();
                  setSelected(av.id);
                }}
                className={`flex flex-col items-center p-2.5 rounded-xl border transition-all text-center relative ${
                  selected === av.id
                    ? 'bg-[#0e3330] border-[#ff5d73] shadow-md shadow-[#ff5d73]/20 ring-2 ring-[#ff5d73]/40'
                    : 'bg-[#041413] border-[#0e3330] hover:border-slate-500'
                }`}
              >
                {selected === av.id && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white flex items-center justify-center text-[10px]">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
                <AvatarDisplay avatarId={av.id} size="lg" className="mb-2" />
                <span className="text-[11px] font-semibold text-white truncate w-full">{av.name}</span>
              </button>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-[#0e3330]">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-[#0e3330] transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[#e11d48] to-[#e8590c] text-white hover:brightness-110 shadow-md shadow-[#ff5d73]/20 transition-all"
            >
              Save Avatar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
