import type { ChatFileAttachment } from '../types';

export const MAX_CHAT_ATTACHMENTS = 5;
export const MAX_CHAT_FILE_BYTES = 5 * 1024 * 1024; // 5 Mo

export const DIRECT_CHAT_FILE_ACCEPT = [
  '.pdf',
  '.xls',
  '.xlsx',
  '.csv',
  '.ppt',
  '.pptx',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.txt',
  '.rtf',
  '.odt',
  '.ods',
  '.odp',
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'application/rtf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
].join(',');

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
  'doc',
  'docx',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'txt',
  'rtf',
  'odt',
  'ods',
  'odp',
]);

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase().trim();
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '1 Ko';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export function getAttachmentBadgeMeta(
  filename: string,
  mimeType: string,
): { extLabel: string; badgeClass: string; isImage: boolean } {
  const ext = getExtension(filename);
  const mime = (mimeType || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    ext === 'png' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'webp' ||
    ext === 'gif';

  if (isImage) {
    return {
      extLabel: ext ? ext.toUpperCase() : 'IMG',
      badgeClass:
        'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
      isImage: true,
    };
  }
  if (ext === 'pdf' || mime === 'application/pdf') {
    return {
      extLabel: 'PDF',
      badgeClass:
        'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      isImage: false,
    };
  }
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv' || ext === 'ods') {
    return {
      extLabel: ext ? ext.toUpperCase() : 'XLS',
      badgeClass:
        'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      isImage: false,
    };
  }
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') {
    return {
      extLabel: ext ? ext.toUpperCase() : 'PPT',
      badgeClass:
        'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      isImage: false,
    };
  }
  if (ext === 'doc' || ext === 'docx' || ext === 'odt' || ext === 'rtf') {
    return {
      extLabel: ext ? ext.toUpperCase() : 'DOC',
      badgeClass:
        'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      isImage: false,
    };
  }
  return {
    extLabel: ext ? ext.toUpperCase().slice(0, 5) : 'FICHIER',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    isImage: false,
  };
}

function readSingleFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Impossible de lire ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function readChatFilesFromInput(
  fileList: FileList | null,
  existingCount = 0,
): Promise<{ files: ChatFileAttachment[]; error?: string }> {
  if (!fileList || fileList.length === 0) return { files: [] };

  const remainingSlots = Math.max(0, MAX_CHAT_ATTACHMENTS - existingCount);
  if (remainingSlots <= 0) {
    return {
      files: [],
      error: `Vous pouvez joindre au maximum ${MAX_CHAT_ATTACHMENTS} fichiers par message.`,
    };
  }

  const candidates = Array.from(fileList).slice(0, remainingSlots);
  const errors: string[] = [];
  const results: ChatFileAttachment[] = [];

  if (fileList.length > remainingSlots) {
    errors.push(`Maximum ${MAX_CHAT_ATTACHMENTS} fichiers par message.`);
  }

  for (const file of candidates) {
    const ext = getExtension(file.name);
    const mime = (file.type || '').toLowerCase();
    const isAllowed =
      (ext && ALLOWED_EXTENSIONS.has(ext)) ||
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      mime === 'text/plain' ||
      mime === 'text/csv';

    if (!isAllowed) {
      errors.push(`Format non pris en charge : ${file.name}`);
      continue;
    }

    if (file.size > MAX_CHAT_FILE_BYTES) {
      errors.push(`${file.name} dépasse la limite de 5 Mo.`);
      continue;
    }

    try {
      const dataUrl = await readSingleFileAsDataUrl(file);
      if (!dataUrl.startsWith('data:')) {
        errors.push(`Lecture invalide pour ${file.name}`);
        continue;
      }
      results.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl,
      });
    } catch {
      errors.push(`Impossible de charger ${file.name}`);
    }
  }

  return {
    files: results,
    error: errors.length > 0 ? errors.join(' ') : undefined,
  };
}
