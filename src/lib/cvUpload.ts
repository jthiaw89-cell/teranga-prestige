import { buildAuthHeaders } from './authHeaders';
import type { AuthSpace } from '../types';

export interface PreparedCvPayload {
  fileName: string;
  mimeType: string;
  sizeKb: number;
  fileDataUrl: string;
}

const ALLOWED_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'odt', 'png', 'jpg', 'jpeg', 'webp']);
const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const MAX_CV_BYTES = 8 * 1024 * 1024;

export const CV_FILE_INPUT_ACCEPT = '.pdf,.doc,.docx,.odt,.png,.jpg,.jpeg,.webp';

export function isPreviewableCvMime(mimeType?: string): boolean {
  if (!mimeType) return false;
  return mimeType === 'application/pdf' || mimeType.startsWith('image/');
}

export async function readCvFileAsDataUrl(file: File): Promise<PreparedCvPayload> {
  const ext = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() || '' : '';
  const resolvedMime = file.type || MIME_BY_EXT[ext] || '';

  if (!ALLOWED_EXTENSIONS.has(ext) && !Object.values(MIME_BY_EXT).includes(resolvedMime)) {
    throw new Error('Format non pris en charge. Utilisez PDF, DOC, DOCX, ODT, PNG, JPG ou WebP.');
  }
  if (file.size === 0) {
    throw new Error('Le fichier sélectionné est vide.');
  }
  if (file.size > MAX_CV_BYTES) {
    throw new Error('Le fichier CV dépasse la limite autorisée de 8 Mo.');
  }

  const fileDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire le fichier CV.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier CV.'));
    reader.readAsDataURL(file);
  });

  return {
    fileName: file.name,
    mimeType: resolvedMime || 'application/pdf',
    sizeKb: Math.max(1, Math.round(file.size / 1024)),
    fileDataUrl,
  };
}

export async function fetchEmployeeCvBlob(
  userId: string,
  space: AuthSpace,
  download = false,
): Promise<{ blob: Blob; objectUrl: string }> {
  const url = `/api/employees/${encodeURIComponent(userId)}/cv/file${download ? '?download=1' : ''}`;
  const res = await fetch(url, {
    headers: buildAuthHeaders(space, false),
    credentials: 'include',
  });
  if (!res.ok) {
    let message = 'Impossible de récupérer le CV.';
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return { blob, objectUrl };
}
