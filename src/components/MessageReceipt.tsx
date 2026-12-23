import React from 'react';
import { Check, CheckCheck, Clock } from 'lucide-react';

export type ReceiptStatus = 'sending' | 'sent' | 'seen';

/** Little "Sending / Sent / Seen" indicator shown under your own chat messages. */
export function receiptFor(id: string, createdAt: string | undefined, otherSeenAt: string | null | undefined): ReceiptStatus {
  if (id.startsWith('opt')) return 'sending';
  if (otherSeenAt && createdAt && otherSeenAt >= createdAt) return 'seen';
  return 'sent';
}

export const MessageReceipt: React.FC<{ status: ReceiptStatus }> = ({ status }) => {
  if (status === 'sending') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
        <Clock className="w-3 h-3" /> Sending
      </span>
    );
  }
  if (status === 'seen') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2ee6c5]">
        <CheckCheck className="w-3.5 h-3.5" /> Seen
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-[#9bbdb6]">
      <Check className="w-3.5 h-3.5" /> Sent
    </span>
  );
};
