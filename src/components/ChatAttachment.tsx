import React, { useEffect, useState } from 'react';
import { FileText, Download, Loader2, ImageOff } from 'lucide-react';
import { fetchAttachmentBlob, formatFileSize } from '../lib/api';
import type { ChatAttachmentMeta } from '../types/portal';

interface ChatAttachmentProps {
  attachment: ChatAttachmentMeta;
  /** Called when an image finishes loading (its height changes the chat's scroll height). */
  onMediaLoad?: () => void;
}

/** Renders a chat attachment: inline thumbnail for images, a download chip for everything else. */
export const ChatAttachment: React.FC<ChatAttachmentProps> = ({ attachment, onMediaLoad }) => {
  const isImage = attachment.type.startsWith('image/');
  const [imgUrl, setImgUrl] = useState<string | null>(attachment.localUrl || null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isImage || attachment.localUrl || !attachment.id) return;
    let revoked = false;
    let url: string | null = null;
    fetchAttachmentBlob(attachment.id)
      .then((blob) => {
        if (revoked) return;
        url = URL.createObjectURL(blob);
        setImgUrl(url);
      })
      .catch(() => {
        if (!revoked) setFailed(true);
      });
    return () => {
      revoked = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachment.id, attachment.localUrl, isImage]);

  const download = async () => {
    if (!attachment.id || downloading) return;
    setDownloading(true);
    try {
      const blob = await fetchAttachmentBlob(attachment.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  if (isImage) {
    if (failed) {
      return (
        <div className="mt-2 flex items-center gap-2 text-[11px] opacity-80">
          <ImageOff className="w-4 h-4" />
          <span className="break-all">{attachment.name} (unavailable)</span>
        </div>
      );
    }
    return (
      <div className="mt-2">
        {imgUrl ? (
          <a href={imgUrl} target="_blank" rel="noopener noreferrer" title={attachment.name}>
            <img
              src={imgUrl}
              alt={attachment.name}
              onLoad={onMediaLoad}
              className="max-h-48 max-w-full rounded-lg border border-black/20 object-contain bg-black/10"
            />
          </a>
        ) : (
          <div className="h-24 w-40 rounded-lg bg-black/10 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={!attachment.id}
      className="mt-2 w-full max-w-[260px] flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/20 hover:bg-black/30 border border-white/10 text-left transition-colors disabled:opacity-60"
      title={`Download ${attachment.name}`}
    >
      <FileText className="w-5 h-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold truncate">{attachment.name}</span>
        <span className="block text-[10px] opacity-70">{formatFileSize(attachment.size)}</span>
      </span>
      {downloading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
    </button>
  );
};
