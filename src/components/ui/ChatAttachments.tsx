import React from 'react';
import { Download, FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import type { ChatFileAttachment } from '../../types';
import { formatFileSize, getAttachmentBadgeMeta } from '../../lib/chatAttachments';

interface PendingChatAttachmentsProps {
  attachments: ChatFileAttachment[];
  onRemove: (id: string) => void;
}

export const PendingChatAttachments: React.FC<PendingChatAttachmentsProps> = ({
  attachments,
  onRemove,
}) => {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {attachments.map((att) => {
        const meta = getAttachmentBadgeMeta(att.filename, att.mimeType);
        return (
          <div
            key={att.id}
            className="inline-flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs max-w-[260px]"
          >
            {meta.isImage ? (
              <img
                src={att.dataUrl}
                alt={att.filename}
                className="w-7 h-7 rounded object-cover border border-gray-200 dark:border-gray-700 shrink-0"
              />
            ) : (
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${meta.badgeClass}`}
              >
                {meta.extLabel}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate font-medium text-gray-800 dark:text-gray-200">
                {att.filename}
              </div>
              <div className="text-[10px] font-mono text-gray-400">
                {formatFileSize(att.sizeBytes)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRemove(att.id)}
              aria-label={`Retirer ${att.filename}`}
              className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-gray-200/60 dark:hover:bg-gray-800 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

interface MessageAttachmentListProps {
  attachments?: ChatFileAttachment[];
  isMine?: boolean;
}

export const MessageAttachmentList: React.FC<MessageAttachmentListProps> = ({
  attachments,
  isMine = false,
}) => {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="space-y-1.5 pt-1">
      {attachments.map((att) => {
        const meta = getAttachmentBadgeMeta(att.filename, att.mimeType);
        if (meta.isImage) {
          return (
            <div
              key={att.id}
              className={`rounded-lg overflow-hidden border ${
                isMine
                  ? 'border-white/20 dark:border-gray-950/20 bg-black/10'
                  : 'border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950'
              }`}
            >
              <a
                href={att.dataUrl}
                download={att.filename}
                title={`Télécharger ${att.filename}`}
                className="block group relative"
              >
                <img
                  src={att.dataUrl}
                  alt={att.filename}
                  className="max-h-52 w-auto max-w-full object-contain mx-auto"
                />
              </a>
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border-t border-black/10 dark:border-white/10">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <ImageIcon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate font-medium">{att.filename}</span>
                  <span className="opacity-70 font-mono shrink-0">
                    ({formatFileSize(att.sizeBytes)})
                  </span>
                </span>
                <a
                  href={att.dataUrl}
                  download={att.filename}
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                >
                  <Download className="w-3 h-3" />
                  Télécharger
                </a>
              </div>
            </div>
          );
        }

        return (
          <a
            key={att.id}
            href={att.dataUrl}
            download={att.filename}
            className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border text-xs transition ${
              isMine
                ? 'bg-white/15 dark:bg-gray-950/15 border-white/25 dark:border-gray-950/25 hover:bg-white/25'
                : 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${meta.badgeClass}`}
              >
                {meta.extLabel}
              </span>
              <div className="min-w-0">
                <div className="font-medium truncate flex items-center gap-1">
                  <FileText className="w-3 h-3 shrink-0 opacity-75" />
                  <span className="truncate">{att.filename}</span>
                </div>
                <div className="text-[10px] opacity-75 font-mono">
                  {formatFileSize(att.sizeBytes)}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 opacity-90">
              <Download className="w-3.5 h-3.5" />
            </span>
          </a>
        );
      })}
    </div>
  );
};

export const AttachFileButtonIcon = Paperclip;
