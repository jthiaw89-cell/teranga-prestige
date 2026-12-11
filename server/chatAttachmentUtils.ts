import type { ChatFileAttachment } from '../src/types.js';

const MAX_ATTACHMENTS_PER_MESSAGE = 5;
const MAX_BYTES_PER_FILE = 5 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 7_500_000;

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

export function sanitizeChatAttachments(raw: unknown): ChatFileAttachment[] {
  if (!Array.isArray(raw)) return [];
  const clean: ChatFileAttachment[] = [];

  for (const item of raw.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ChatFileAttachment>;
    const filename = typeof rec.filename === 'string' ? rec.filename.trim().slice(0, 180) : '';
    const mimeType =
      typeof rec.mimeType === 'string' && rec.mimeType.trim()
        ? rec.mimeType.trim().slice(0, 140)
        : 'application/octet-stream';
    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl : '';
    const sizeBytes = typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes)
      ? Math.max(1, Math.min(MAX_BYTES_PER_FILE, Math.round(rec.sizeBytes)))
      : 0;

    if (!filename || !dataUrl.startsWith('data:')) continue;
    if (dataUrl.length > MAX_DATA_URL_LENGTH) continue;
    if (sizeBytes > MAX_BYTES_PER_FILE) continue;

    const ext = getExtension(filename);
    const lowerMime = mimeType.toLowerCase();
    const isAllowed =
      (ext && ALLOWED_EXTENSIONS.has(ext)) ||
      (lowerMime.startsWith('image/') && !lowerMime.includes('svg')) ||
      lowerMime === 'application/pdf' ||
      lowerMime === 'text/plain' ||
      lowerMime === 'text/csv';

    if (!isAllowed) continue;

    clean.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim().slice(0, 64)
          : `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      filename,
      mimeType,
      sizeBytes: sizeBytes || Math.round((dataUrl.length * 3) / 4),
      dataUrl,
    });
  }

  return clean;
}

export function formatAttachmentsPreview(attachments: ChatFileAttachment[]): string {
  if (attachments.length === 0) return '';
  if (attachments.length === 1) return `Pièce jointe : ${attachments[0].filename}`;
  return `${attachments.length} pièces jointes : ${attachments.map((a) => a.filename).join(', ')}`;
}
