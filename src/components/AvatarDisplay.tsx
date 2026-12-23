import React from 'react';

interface AvatarDisplayProps {
  avatarId?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  avatarId = 'avatar_1',
  size = 'md',
  className = '',
}) => {
  const sizeMap = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
  };

  // Color mappings for different avatar identifiers
  const colorMap: Record<string, { bg: string; hair: string; suit: string }> = {
    avatar_1: { bg: '#f76707', hair: '#ff5d73', suit: '#047857' },
    avatar_2: { bg: '#ff5d73', hair: '#3bf6e3', suit: '#1b4b46' },
    avatar_3: { bg: '#eab308', hair: '#f97316', suit: '#7c2d12' },
    avatar_4: { bg: '#ec4899', hair: '#f76707', suit: '#4c0519' },
    avatar_5: { bg: '#10b981', hair: '#064e3b', suit: '#041413' },
    avatar_6: { bg: '#3bf6e3', hair: '#0f766e', suit: '#17544e' },
    avatar_7: { bg: '#f97316', hair: '#ea580c', suit: '#431407' },
    avatar_8: { bg: '#06b6d4', hair: '#08b2a1', suit: '#16635b' },
    avatar_9: { bg: '#f79055', hair: '#e8590c', suit: '#07645b' },
    avatar_10: { bg: '#ef4444', hair: '#dc2626', suit: '#450a0a' },
  };

  const scheme = colorMap[avatarId] || colorMap.avatar_1;

  return (
    <div
      className={`rounded-full overflow-hidden shrink-0 border border-white/20 select-none ${sizeMap[size]} ${className}`}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full block">
        {/* Background plate */}
        <rect width="64" height="64" fill={scheme.bg} />
        {/* Shoulders / jacket */}
        <path d="M8 64c0-13 10-20 24-20s24 7 24 20z" fill={scheme.suit} />
        {/* Neck */}
        <rect x="27" y="36" width="10" height="10" rx="3" fill="#f1c27d" />
        {/* Face */}
        <ellipse cx="32" cy="28" rx="12" ry="13" fill="#f1c27d" />
        {/* Cyber hair / visor */}
        <path
          d="M19 27c-1-11 6-17 13-17s14 6 13 17c-3-6-8-8-13-8s-10 2-13 8z"
          fill={scheme.hair}
        />
        {/* Cyber neon eyes */}
        <circle cx="27" cy="29.5" r="2" fill="#041413" />
        <circle cx="27" cy="29.5" r="1" fill="#ff5d73" />
        <circle cx="37" cy="29.5" r="2" fill="#041413" />
        <circle cx="37" cy="29.5" r="1" fill="#ff5d73" />
        {/* Smile */}
        <path
          d="M27 35.5c2.5 3 7.5 3 10 0"
          fill="none"
          stroke="#041413"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
