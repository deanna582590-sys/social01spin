// Colours for admin chat labels. Each label text always gets the same colour (picked from its text),
// so "VIP" looks the same everywhere without storing a colour in the database.
const PALETTE = [
  'bg-rose-500/20 text-rose-300 border-rose-500/40',
  'bg-orange-500/20 text-orange-300 border-orange-500/40',
  'bg-lime-500/20 text-lime-300 border-lime-500/40',
  'bg-teal-500/20 text-teal-300 border-teal-500/40',
  'bg-teal-500/20 text-teal-300 border-teal-500/40',
  'bg-teal-500/20 text-teal-300 border-teal-500/40',
  'bg-rose-500/20 text-rose-300 border-rose-500/40',
  'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
];

export function labelClasses(label: string): string {
  let h = 0;
  const text = label.trim().toLowerCase();
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Quick suggestions shown before the admin has made any labels of their own. */
export const PRESET_LABELS = ['VIP', 'Deposit', 'Cashout', 'Bug', 'Follow up'];

export const MAX_LABEL_LENGTH = 30;
export const MAX_LABELS_PER_CHAT = 10;
