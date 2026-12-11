import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { jsPDF } from 'jspdf';
import { getCahierCollections } from './cahierModules.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';

export interface SignatureApiActor {
  id: string;
  space: string;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface SignatureApiDeps {
  getActiveActor: (req: Request) => SignatureApiActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'superadmin';
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

type SignatureSourceType = 'GED' | 'CRM' | 'PV' | 'CONTRAT' | 'UPLOAD';

interface TrackedSignatureEnvelope {
  envelopeId: string;
  organizationId: string;
  title: string;
  sourceType: SignatureSourceType;
  sourceId?: string;
  sourceRef?: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  lastKnownStatus?: string;
  deliverableUrl?: string | null;
}

interface SignatureApiRecipientResponse {
  id: string;
  type: string;
  key: string;
  name: string;
  email: string;
  status: string;
  completed_at?: string | null;
  ceremony?: {
    url?: string | null;
    authentication?: Array<{ type?: string }>;
  };
}

interface SignatureApiEnvelopeResponse {
  id: string;
  title: string;
  label?: string | null;
  message?: string | null;
  status: string;
  mode?: 'test' | 'live' | string;
  routing?: string;
  language?: string;
  created_at?: string;
  completed_at?: string | null;
  recipients?: SignatureApiRecipientResponse[];
  deliverable?: {
    id?: string;
    status?: string;
    url?: string | null;
    generated_at?: string | null;
  } | null;
  metadata?: Record<string, string>;
}

interface LocalSignatureRecipient {
  id: string;
  type: 'signer' | 'approver';
  key: string;
  name: string;
  email: string;
  status: 'pending' | 'sent' | 'completed' | 'rejected';
  completedAt: string | null;
  ceremonyToken: string;
  signatureText?: string;
}

interface LocalSignatureEnvelope {
  id: string;
  organizationId: string;
  organizationName: string;
  title: string;
  label: string | null;
  message: string;
  status: 'in_progress' | 'completed' | 'canceled' | 'failed';
  routing: 'parallel' | 'sequential';
  language: string;
  sourceType: SignatureSourceType;
  sourceId?: string;
  sourceRef?: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  completedAt: string | null;
  fileFormat: 'pdf' | 'docx';
  fileName: string;
  fileBase64: string;
  documentSha256: string;
  recipients: LocalSignatureRecipient[];
}

const SIGNATUREAPI_BASE_URL = 'https://api.signatureapi.com/v1';
const MAX_UPLOAD_BYTES = 4_500_000;
const ALLOWED_SIGNATUREAPI_DOWNLOAD_HOSTS = new Set([
  'vault.signatureapi.com',
  'api.signatureapi.com',
  'ceremony.signatureapi.com',
  'app.signatureapi.com',
]);

const trackedEnvelopes: TrackedSignatureEnvelope[] = [];
const localEnvelopes: LocalSignatureEnvelope[] = [];

function getSignatureApiKey(): string {
  return (
    process.env.SIGNATUREAPI_API_KEY ||
    process.env.SIGNATUREAPI_KEY ||
    process.env.SIGNATURE_API_KEY ||
    ''
  ).trim();
}

function detectKeyModeHint(apiKey: string): 'test' | 'live' | null {
  if (!apiKey) return null;
  if (apiKey.startsWith('key_test_')) return 'test';
  if (apiKey.startsWith('key_live_')) return 'live';
  return null;
}

function sanitizeSafeExternalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (
    (trimmed.startsWith('/api/signature/') || trimmed.startsWith('/#/signer/')) &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      ALLOWED_SIGNATUREAPI_DOWNLOAD_HOSTS.has(host) ||
      host.endsWith('.signatureapi.com')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizePdfLine(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/[\u00A0\u202F\u2007\u2009\u200B]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ');
}

/**
 * SignatureAPI rejects envelope titles and messages that look like URLs or phone numbers
 * (e.g. hyphenated document references like "CTR-2026-003" trigger the 7-digit phone check).
 */
function sanitizeAntiSpamText(raw: string): string {
  return String(raw || '')
    .replace(/\b([A-Z]{2,8})[-_/](\d{4})[-_/](\d{2,6})\b/gi, '$1 $2 n°$3')
    .replace(/\b(\d{4})[-_](\d{3,4})\b/g, '$1 n°$2')
    .replace(/https?:\/\/[^\s]+/gi, '[lien]')
    .replace(/\bwww\.[^\s]+/gi, '[lien]')
    .replace(/\+\d{1,3}[\s.-]?\d{2,3}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g, '[tél]')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildGedSummaryPdfBuffer(params: {
  reference: string;
  title: string;
  classification: string;
  ownerName: string;
  retentionUntil: string;
  tags: string[];
  organizationName: string;
}): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;

  doc.setFillColor(11, 30, 51);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 30, pageWidth, 1.5, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('PARAPHEUR ELECTRONIQUE GED', margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(sanitizePdfLine(params.organizationName.toUpperCase()), margin, 20);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  const titleLines = doc.splitTextToSize(sanitizePdfLine(params.title), pageWidth - margin * 2);
  doc.text(titleLines.slice(0, 3), margin, 46);

  let y = 46 + titleLines.slice(0, 3).length * 6.5 + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);

  const metaLines = [
    `Référence documentaire : ${params.reference}`,
    `Classification : ${params.classification}`,
    `Responsable / Émetteur : ${params.ownerName}`,
    `Durée de rétention : ${params.retentionUntil}`,
    `Mots-clés : ${params.tags.length > 0 ? params.tags.join(', ') : 'Officiel'}`,
    `Date d’émission pour signature : ${new Date().toLocaleDateString('fr-FR')}`,
  ];
  for (const line of metaLines) {
    doc.text(sanitizePdfLine(line), margin, y);
    y += 7;
  }

  y += 6;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const bodyLines = doc.splitTextToSize(
    sanitizePdfLine(
      'Document officiel extrait du coffre-fort GED pour validation et signature électronique horodatée.',
    ),
    pageWidth - margin * 2,
  );
  doc.text(bodyLines, margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Signatures électroniques des parties :', margin, 235);

  return Buffer.from(doc.output('arraybuffer'));
}

function buildLocalSealedCertificatePdfBuffer(env: LocalSignatureEnvelope): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;

  doc.setFillColor(11, 30, 51);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 32, pageWidth, 1.5, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CERTIFICAT DE SIGNATURE ELECTRONIQUE SCELLE', margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(sanitizePdfLine(env.organizationName.toUpperCase()), margin, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Enveloppe ${env.id}`, margin, 27);

  let y = 44;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const titleLines = doc.splitTextToSize(sanitizePdfLine(env.title), pageWidth - margin * 2) as string[];
  doc.text(titleLines.slice(0, 3), margin, y);
  y += titleLines.slice(0, 3).length * 6 + 4;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const infoLines = [
    `Référence : ${env.sourceRef || env.sourceType} · Émetteur : ${env.createdByName}`,
    `Création : ${new Date(env.createdAt).toLocaleString('fr-FR')} · Scellement : ${
      env.completedAt ? new Date(env.completedAt).toLocaleString('fr-FR') : 'En cours'
    }`,
    `Fichier d'origine : ${env.fileName} (${env.fileFormat.toUpperCase()})`,
    `Empreinte SHA-256 : ${env.documentSha256}`,
  ];
  let boxY = y + 7;
  for (const line of infoLines) {
    doc.text(sanitizePdfLine(line), margin + 4, boxY);
    boxY += 6.5;
  }
  y += 42;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(11, 30, 51);
  doc.text('PISTE D’AUDIT DES SIGNATAIRES', margin, y);
  y += 6;

  for (const rec of env.recipients) {
    if (y > pageHeight - 36) {
      doc.addPage();
      y = 20;
    }
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 20, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      sanitizePdfLine(`${rec.name} (${rec.type === 'approver' ? 'Approbateur' : 'Signataire'})`),
      margin + 4,
      y + 6.5,
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfLine(rec.email), margin + 4, y + 12);

    const statusLabel =
      rec.status === 'completed'
        ? `Signé le ${rec.completedAt ? new Date(rec.completedAt).toLocaleString('fr-FR') : '-'}`
        : rec.status === 'rejected'
          ? 'Refusé'
          : 'En attente';
    doc.text(sanitizePdfLine(statusLabel), margin + 4, y + 17);

    if (rec.signatureText) {
      doc.setFont('times', 'italic');
      doc.setFontSize(12);
      doc.setTextColor(11, 30, 51);
      doc.text(sanitizePdfLine(rec.signatureText), pageWidth - margin - 4, y + 12, {
        align: 'right',
      });
    }
    y += 23;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    sanitizePdfLine(
      `${env.organizationName} · Certificat d'intégrité horodaté (${env.documentSha256.slice(0, 16)}...)`,
    ),
    margin,
    pageHeight - 10,
  );

  return Buffer.from(doc.output('arraybuffer'));
}

function normalizeLocalEnvelopeForClient(env: LocalSignatureEnvelope) {
  return {
    id: env.id,
    title: env.title,
    label: env.label,
    status: env.status,
    mode: 'internal',
    routing: env.routing,
    language: env.language,
    createdAt: env.createdAt,
    completedAt: env.completedAt,
    sourceType: env.sourceType,
    sourceId: env.sourceId,
    sourceRef: env.sourceRef,
    createdByName: env.createdByName,
    deliverable: {
      status: env.status === 'completed' ? 'generated' : 'pending',
      url:
        env.status === 'completed'
          ? `/api/signature/deliverables/${encodeURIComponent(env.id)}`
          : null,
      generatedAt: env.completedAt,
    },
    recipients: env.recipients.map((r) => ({
      id: r.id,
      type: r.type,
      key: r.key,
      name: r.name,
      email: r.email,
      status: r.status,
      completedAt: r.completedAt,
      authType: 'email_link',
      ceremonyUrl:
        env.status === 'in_progress' && r.status !== 'completed' && r.status !== 'rejected'
          ? `/#/signer/${encodeURIComponent(r.ceremonyToken)}`
          : null,
    })),
  };
}

function normalizeEnvelopeForClient(
  remote: SignatureApiEnvelopeResponse,
  tracked?: TrackedSignatureEnvelope,
) {
  const safeDeliverableUrl = sanitizeSafeExternalUrl(remote.deliverable?.url);
  return {
    id: remote.id,
    title: remote.title,
    label: remote.label || null,
    status: remote.status,
    mode: remote.mode || 'test',
    routing: remote.routing || 'parallel',
    language: remote.language || 'fr',
    createdAt: remote.created_at || tracked?.createdAt || new Date().toISOString(),
    completedAt: remote.completed_at || null,
    sourceType: tracked?.sourceType || (remote.metadata?.source_type as SignatureSourceType | undefined) || 'UPLOAD',
    sourceId: tracked?.sourceId || remote.metadata?.source_id,
    sourceRef: tracked?.sourceRef || remote.metadata?.source_ref,
    createdByName: tracked?.createdByName,
    deliverable: {
      status: remote.deliverable?.status || 'pending',
      url: safeDeliverableUrl,
      generatedAt: remote.deliverable?.generated_at || null,
    },
    recipients: (remote.recipients || []).map((r) => ({
      id: r.id,
      type: r.type,
      key: r.key,
      name: r.name,
      email: r.email,
      status: r.status,
      completedAt: r.completed_at || null,
      authType: r.ceremony?.authentication?.[0]?.type || 'email_link',
      ceremonyUrl: sanitizeSafeExternalUrl(r.ceremony?.url),
    })),
  };
}

function parseApiErrorMessage(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      title?: string;
      detail?: string;
      message?: string;
      type?: string;
      errors?: Array<{
        detail?: string;
        message?: string;
        pointer?: string;
        path?: string | string[];
        field?: string;
        location?: string;
      }> | Record<string, unknown>;
    };
    const msg = parsed.detail || parsed.message || parsed.title;
    let extraDetails = '';
    if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
      const parts = parsed.errors
        .slice(0, 4)
        .map((item) => {
          const where =
            item.pointer ||
            item.field ||
            item.location ||
            (Array.isArray(item.path) ? item.path.join('.') : item.path) ||
            '';
          const reason = item.detail || item.message || '';
          if (where && reason) return `${where} (${reason})`;
          return reason || where || JSON.stringify(item);
        })
        .filter(Boolean);
      if (parts.length > 0) extraDetails = ` — ${parts.join(' ; ')}`;
    } else if (parsed.errors && typeof parsed.errors === 'object') {
      extraDetails = ` — ${JSON.stringify(parsed.errors)}`;
    }
    if (msg) return `SignatureAPI (${status}) : ${msg}${extraDetails}`;
  } catch {
    // ignore non-json
  }
  if (status === 401 || status === 403) {
    return 'Clé API SignatureAPI invalide ou refusée. Vérifiez SIGNATUREAPI_API_KEY dans les Secrets.';
  }
  return `SignatureAPI a retourné une erreur HTTP ${status}.`;
}

async function signatureApiJson<T>(
  apiKey: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  endpointPath: string,
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const response = await fetch(`${SIGNATUREAPI_BASE_URL}${endpointPath}`, {
    method,
    headers: {
      'X-API-Key': apiKey,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) {
    return { ok: false, status: response.status, error: parseApiErrorMessage(response.status, text) };
  }
  try {
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, status: 502, error: 'Réponse JSON invalide reçue de SignatureAPI.' };
  }
}

async function uploadBufferToSignatureApi(
  apiKey: string,
  buffer: Buffer,
  format: 'pdf' | 'docx',
): Promise<{ ok: true; url: string } | { ok: false; status: number; error: string }> {
  if (buffer.byteLength === 0) {
    return { ok: false, status: 400, error: 'Le fichier documentaire est vide.' };
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      status: 400,
      error: 'Le document dépasse la limite de 4,5 Mo imposée par SignatureAPI.',
    };
  }
  const contentType =
    format === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';

  const response = await fetch(`${SIGNATUREAPI_BASE_URL}/uploads`, {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': contentType,
    },
    body: new Uint8Array(buffer),
  });
  const text = await response.text();
  if (!response.ok) {
    return { ok: false, status: response.status, error: parseApiErrorMessage(response.status, text) };
  }
  try {
    const parsed = JSON.parse(text) as { url?: string };
    const safeUrl = sanitizeSafeExternalUrl(parsed.url);
    if (!safeUrl) {
      return { ok: false, status: 502, error: 'URL de téléversement invalide retournée par SignatureAPI.' };
    }
    return { ok: true, url: safeUrl };
  } catch {
    return { ok: false, status: 502, error: 'Réponse invalide lors de l’envoi du fichier.' };
  }
}

function syncCompletedEnvelopeToGed(
  tracked: { sourceType?: SignatureSourceType; sourceId?: string; recipients?: Array<{ name: string }>; completedAt?: string | null },
  actorName: string,
): void {
  if (!tracked || tracked.sourceType !== 'GED' || !tracked.sourceId) {
    return;
  }
  const { gedDocuments } = getCahierCollections();
  const gedDoc = gedDocuments.find((d) => d.id === tracked.sourceId);
  if (gedDoc && !gedDoc.signedAt) {
    const signers = (tracked.recipients || []).map((r) => r.name).filter(Boolean).join(', ');
    gedDoc.signedByName = signers || actorName;
    gedDoc.signedAt = tracked.completedAt || new Date().toISOString();
    gedDoc.updatedAt = gedDoc.signedAt;
  }
}

function findLocalRecipientByToken(token: string): {
  envelope: LocalSignatureEnvelope;
  recipient: LocalSignatureRecipient;
} | null {
  for (const env of localEnvelopes) {
    const rec = env.recipients.find((r) => r.ceremonyToken === token);
    if (rec) return { envelope: env, recipient: rec };
  }
  return null;
}

export function registerSignatureApiModule(app: Express, deps: SignatureApiDeps): void {
  registerModulePersistence('signatureApi', {
    getState: () => ({
      trackedEnvelopes,
      localEnvelopes,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.trackedEnvelopes)) {
        trackedEnvelopes.splice(
          0,
          trackedEnvelopes.length,
          ...(data.trackedEnvelopes as TrackedSignatureEnvelope[]),
        );
      }
      if (Array.isArray(data.localEnvelopes)) {
        localEnvelopes.splice(
          0,
          localEnvelopes.length,
          ...(data.localEnvelopes as LocalSignatureEnvelope[]),
        );
      }
    },
  });

  app.get('/api/signature/status', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      const orgCount = localEnvelopes.filter((e) => e.organizationId === actor.organizationId).length;
      return res.json({
        configured: true,
        connected: true,
        mode: 'internal',
        provider: 'internal',
        envelopesCount: orgCount,
      });
    }

    const shouldVerify = req.query.verify === '1';
    const hintedMode = detectKeyModeHint(apiKey);
    if (!shouldVerify) {
      return res.json({
        configured: true,
        connected: true,
        mode: hintedMode || 'test',
      });
    }

    const probe = await signatureApiJson<{ data?: SignatureApiEnvelopeResponse[] }>(
      apiKey,
      'GET',
      '/envelopes?limit=5',
    );
    if (!probe.ok) {
      return res.json({
        configured: true,
        connected: false,
        mode: hintedMode,
        error: probe.error,
      });
    }

    const remoteMode = probe.data.data?.[0]?.mode;
    return res.json({
      configured: true,
      connected: true,
      mode: remoteMode || hintedMode || 'test',
      envelopesCount: probe.data.data?.length || 0,
    });
  });

  app.get('/api/signature/envelopes', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const localOrgEnvelopes = localEnvelopes
      .filter((e) => e.organizationId === actor.organizationId)
      .map(normalizeLocalEnvelopeForClient);

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      return res.json({
        configured: true,
        mode: 'internal',
        provider: 'internal',
        envelopes: localOrgEnvelopes,
      });
    }

    const result = await signatureApiJson<{ data?: SignatureApiEnvelopeResponse[] }>(
      apiKey,
      'GET',
      '/envelopes?limit=20',
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const trackedMap = new Map(trackedEnvelopes.map((t) => [t.envelopeId, t]));
    const remoteList = result.data.data || [];
    const remoteEnvelopes = remoteList
      .filter((env) => {
        const tracked = trackedMap.get(env.id);
        const metaOrg = env.metadata?.organization_id;
        if (tracked && tracked.organizationId !== actor.organizationId) return false;
        if (!tracked && metaOrg && metaOrg !== actor.organizationId) return false;
        return true;
      })
      .map((env) => {
        const tracked = trackedMap.get(env.id);
        if (tracked) {
          tracked.lastKnownStatus = env.status;
          tracked.deliverableUrl = sanitizeSafeExternalUrl(env.deliverable?.url);
          if (env.status === 'completed') {
            syncCompletedEnvelopeToGed(
              {
                sourceType: tracked.sourceType,
                sourceId: tracked.sourceId,
                recipients: env.recipients,
                completedAt: env.completed_at,
              },
              actor.name,
            );
          }
        }
        return normalizeEnvelopeForClient(env, tracked);
      });

    return res.json({
      configured: true,
      mode: remoteList[0]?.mode || detectKeyModeHint(apiKey) || 'test',
      envelopes: [...localOrgEnvelopes, ...remoteEnvelopes],
    });
  });

  app.get('/api/signature/envelopes/:id', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const envelopeId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(envelopeId)) {
      return res.status(400).json({ error: 'Identifiant d’enveloppe invalide.' });
    }

    const localEnv = localEnvelopes.find((e) => e.id === envelopeId);
    if (localEnv) {
      if (localEnv.organizationId !== actor.organizationId) {
        return res.status(403).json({ error: 'Accès refusé à cette enveloppe.' });
      }
      return res.json({ envelope: normalizeLocalEnvelopeForClient(localEnv) });
    }

    const tracked = trackedEnvelopes.find((t) => t.envelopeId === envelopeId);
    if (tracked && tracked.organizationId !== actor.organizationId) {
      return res.status(403).json({ error: 'Accès refusé à cette enveloppe.' });
    }

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      return res.status(404).json({ error: 'Enveloppe introuvable dans le parapheur interne.' });
    }

    const result = await signatureApiJson<SignatureApiEnvelopeResponse>(
      apiKey,
      'GET',
      `/envelopes/${encodeURIComponent(envelopeId)}`,
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    if (
      !tracked &&
      result.data.metadata?.organization_id &&
      result.data.metadata.organization_id !== actor.organizationId
    ) {
      return res.status(403).json({ error: 'Accès refusé à cette enveloppe.' });
    }

    if (tracked) {
      tracked.lastKnownStatus = result.data.status;
      tracked.deliverableUrl = sanitizeSafeExternalUrl(result.data.deliverable?.url);
      if (result.data.status === 'completed') {
        syncCompletedEnvelopeToGed(
          {
            sourceType: tracked.sourceType,
            sourceId: tracked.sourceId,
            recipients: result.data.recipients,
            completedAt: result.data.completed_at,
          },
          actor.name,
        );
      }
      scheduleServerSave();
    }

    return res.json({
      envelope: normalizeEnvelopeForClient(result.data, tracked),
    });
  });

  app.post('/api/signature/envelopes', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const body = req.body as {
      title?: string;
      label?: string;
      message?: string;
      routing?: 'parallel' | 'sequential';
      ceremonyMode?: 'email_link' | 'custom';
      sourceType?: SignatureSourceType;
      sourceId?: string;
      sourceRef?: string;
      gedDocumentId?: string;
      fileBase64?: string;
      fileName?: string;
      format?: 'pdf' | 'docx';
      recipients?: Array<{
        name?: string;
        email?: string;
        type?: 'signer' | 'approver';
      }>;
    };

    const rawTitle = String(body.title || '').trim().slice(0, 500);
    const title = sanitizeAntiSpamText(rawTitle).slice(0, 500);
    if (!title) {
      return res.status(400).json({ error: 'Le titre du document à signer est requis.' });
    }

    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
    if (rawRecipients.length === 0 || rawRecipients.length > 10) {
      return res.status(400).json({ error: 'Veuillez indiquer entre 1 et 10 signataires.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const normalizedRecipients: Array<{
      key: string;
      name: string;
      email: string;
      type: 'signer' | 'approver';
    }> = [];

    for (let idx = 0; idx < rawRecipients.length; idx += 1) {
      const rec = rawRecipients[idx];
      const name = String(rec?.name || '').trim();
      const email = String(rec?.email || '').trim().toLowerCase();
      const recType = rec?.type === 'approver' ? 'approver' : 'signer';
      if (!name || !emailRegex.test(email)) {
        return res.status(400).json({
          error: `Signataire #${idx + 1} invalide : nom complet et e-mail valide requis.`,
        });
      }
      normalizedRecipients.push({
        key: `signataire_${idx + 1}`,
        name: name.slice(0, 200),
        email: email.slice(0, 320),
        type: recType,
      });
    }

    const sourceType: SignatureSourceType =
      body.sourceType === 'GED' ||
      body.sourceType === 'CRM' ||
      body.sourceType === 'PV' ||
      body.sourceType === 'CONTRAT' ||
      body.sourceType === 'UPLOAD'
        ? body.sourceType
        : body.gedDocumentId
          ? 'GED'
          : 'UPLOAD';

    let fileBuffer: Buffer | null = null;
    let fileFormat: 'pdf' | 'docx' = body.format === 'docx' ? 'docx' : 'pdf';
    let resolvedFileName = String(body.fileName || '').trim() || `document-${Date.now()}.${fileFormat}`;
    let resolvedSourceRef = String(body.sourceRef || '').trim();

    if (body.fileBase64) {
      const cleanedBase64 = String(body.fileBase64).replace(/^data:[^;]+;base64,/, '').trim();
      fileBuffer = Buffer.from(cleanedBase64, 'base64');
      if (body.fileName && body.fileName.toLowerCase().endsWith('.docx')) {
        fileFormat = 'docx';
      }
      if (fileFormat === 'pdf' && !fileBuffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
        return res.status(400).json({ error: 'Le fichier PDF transmis est invalide.' });
      }
      if (fileFormat === 'docx' && !fileBuffer.subarray(0, 2).toString('ascii').startsWith('PK')) {
        return res.status(400).json({ error: 'Le fichier DOCX transmis est invalide.' });
      }
    } else if (body.gedDocumentId) {
      const { gedDocuments, gedVersionBinaries } = getCahierCollections();
      const gedDoc = gedDocuments.find((d) => d.id === body.gedDocumentId);
      if (!gedDoc) {
        return res.status(404).json({ error: 'Document GED introuvable.' });
      }
      if (gedDoc.organizationId !== actor.organizationId && gedDoc.organizationId !== 'global') {
        return res.status(403).json({ error: 'Accès refusé à ce document GED.' });
      }
      resolvedSourceRef = resolvedSourceRef || gedDoc.reference;

      const stored = gedVersionBinaries.get(`${gedDoc.id}:v${gedDoc.currentVersion}`);
      if (
        stored &&
        (stored.mimeType === 'application/pdf' || stored.fileName.toLowerCase().endsWith('.pdf'))
      ) {
        fileBuffer = stored.buffer;
        fileFormat = 'pdf';
        resolvedFileName = stored.fileName;
      } else if (
        stored &&
        (stored.mimeType.includes('wordprocessingml') ||
          stored.fileName.toLowerCase().endsWith('.docx'))
      ) {
        fileBuffer = stored.buffer;
        fileFormat = 'docx';
        resolvedFileName = stored.fileName;
      } else {
        fileBuffer = buildGedSummaryPdfBuffer({
          reference: gedDoc.reference,
          title: gedDoc.title,
          classification: gedDoc.classification,
          ownerName: gedDoc.ownerName,
          retentionUntil: gedDoc.retentionUntil,
          tags: gedDoc.tags,
          organizationName: actor.organizationName,
        });
        fileFormat = 'pdf';
        resolvedFileName = `${gedDoc.reference || 'document-ged'}.pdf`;
      }
    } else {
      return res.status(400).json({
        error: 'Veuillez joindre un document PDF/DOCX ou sélectionner une pièce du coffre GED.',
      });
    }

    if (fileBuffer.byteLength === 0) {
      return res.status(400).json({ error: 'Le fichier documentaire est vide.' });
    }
    if (fileBuffer.byteLength > MAX_UPLOAD_BYTES) {
      return res.status(400).json({
        error: 'Le document dépasse la limite de 4,5 Mo imposée par le parapheur.',
      });
    }

    const hasApprover = normalizedRecipients.some((r) => r.type === 'approver');
    const resolvedRouting: 'parallel' | 'sequential' =
      hasApprover || body.routing === 'sequential' ? 'sequential' : 'parallel';
    const safeMessage = sanitizeAntiSpamText(
      body.message?.trim().slice(0, 2000) ||
        `Bonjour, merci de consulter et signer électroniquement le document « ${title} ».`,
    );

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      const nowIso = new Date().toISOString();
      const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
      const localEnv: LocalSignatureEnvelope = {
        id: `env_${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        organizationName: actor.organizationName,
        title,
        label: body.label?.trim() || `${sourceType} · ${resolvedSourceRef || title}`.slice(0, 200),
        message: safeMessage,
        status: 'in_progress',
        routing: resolvedRouting,
        language: 'fr',
        sourceType,
        sourceId: body.sourceId || body.gedDocumentId,
        sourceRef: resolvedSourceRef || undefined,
        createdByUserId: actor.id,
        createdByName: actor.name,
        createdAt: nowIso,
        completedAt: null,
        fileFormat,
        fileName: resolvedFileName,
        fileBase64: fileBuffer.toString('base64'),
        documentSha256: sha256,
        recipients: normalizedRecipients.map((r, idx) => ({
          id: `rec_${crypto.randomUUID()}`,
          type: r.type,
          key: r.key,
          name: r.name,
          email: r.email,
          status: resolvedRouting === 'sequential' && idx > 0 ? 'pending' : 'sent',
          completedAt: null,
          ceremonyToken: crypto.randomBytes(16).toString('hex'),
        })),
      };

      localEnvelopes.unshift(localEnv);
      scheduleServerSave();

      const auditSpace = (
        ['intranet', 'accounting', 'learner', 'instructor', 'provider', 'superadmin'].includes(
          actor.space,
        )
          ? actor.space
          : 'intranet'
      ) as 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'superadmin';

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: auditSpace,
        action: 'SIGNATURE_ENVELOPE_CREATED',
        target: resolvedSourceRef || localEnv.id,
        details: `Enveloppe Parapheur interne créée pour « ${title} » (${normalizedRecipients.length} destinataire(s), SHA-256 ${sha256.slice(0, 12)}).`,
        severity: 'INFO',
      });

      return res.status(201).json({
        envelope: normalizeLocalEnvelopeForClient(localEnv),
      });
    }

    const uploadRes = await uploadBufferToSignatureApi(apiKey, fileBuffer, fileFormat);
    if (!uploadRes.ok) {
      return res.status(uploadRes.status).json({ error: uploadRes.error });
    }

    const signersOnly = normalizedRecipients.filter((r) => r.type === 'signer');
    const places =
      fileFormat === 'pdf'
        ? signersOnly.map((r) => ({
            key: `sig_${r.key}`,
            type: 'signature',
            recipient_key: r.key,
          }))
        : [];
    const fixedPositions =
      fileFormat === 'pdf'
        ? signersOnly.map((r, idx) => ({
            place_key: `sig_${r.key}`,
            page: 1,
            top: 760 - Math.floor(idx / 3) * 75,
            left: 48 + (idx % 3) * 175,
          }))
        : [];

    const ceremonyMode = body.ceremonyMode === 'custom' ? 'custom' : 'email_link';
    const sessionNonce = crypto.randomBytes(8).toString('hex');

    const envelopePayload: Record<string, unknown> = {
      title,
      label: body.label?.trim() || `${sourceType} · ${resolvedSourceRef || title}`.slice(0, 200),
      message: safeMessage,
      routing: resolvedRouting,
      language: 'fr',
      branding: {
        accent_color: '#0B1E33',
      },
      metadata: {
        organization_id: actor.organizationId,
        source_type: sourceType,
        ...(body.sourceId || body.gedDocumentId
          ? { source_id: String(body.sourceId || body.gedDocumentId).slice(0, 120) }
          : {}),
        ...(resolvedSourceRef ? { source_ref: resolvedSourceRef.slice(0, 120) } : {}),
      },
      documents: [
        {
          key: 'document_principal',
          title,
          url: uploadRes.url,
          format: fileFormat,
          ...(places.length > 0 ? { places, fixed_positions: fixedPositions } : {}),
        },
      ],
      recipients: normalizedRecipients.map((r) => ({
        type: r.type,
        key: r.key,
        name: r.name,
        email: r.email,
        ceremony: {
          authentication:
            ceremonyMode === 'custom'
              ? [
                  {
                    type: 'custom',
                    provider: actor.organizationName || 'Parapheur Entreprise',
                    data: {
                      Organisation: actor.organizationName,
                      Reference: resolvedSourceRef || title,
                      Session: sessionNonce,
                    },
                  },
                ]
              : [{ type: 'email_link' }],
        },
      })),
    };

    const created = await signatureApiJson<SignatureApiEnvelopeResponse>(
      apiKey,
      'POST',
      '/envelopes',
      envelopePayload,
    );
    if (!created.ok) {
      return res.status(created.status).json({ error: created.error });
    }

    const trackedRecord: TrackedSignatureEnvelope = {
      envelopeId: created.data.id,
      organizationId: actor.organizationId,
      title: created.data.title,
      sourceType,
      sourceId: body.sourceId || body.gedDocumentId,
      sourceRef: resolvedSourceRef || undefined,
      createdByUserId: actor.id,
      createdByName: actor.name,
      createdAt: created.data.created_at || new Date().toISOString(),
      lastKnownStatus: created.data.status,
      deliverableUrl: sanitizeSafeExternalUrl(created.data.deliverable?.url),
    };
    trackedEnvelopes.unshift(trackedRecord);
    scheduleServerSave();

    const auditSpace = (
      ['intranet', 'accounting', 'learner', 'instructor', 'provider', 'superadmin'].includes(
        actor.space,
      )
        ? actor.space
        : 'intranet'
    ) as 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'superadmin';

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: auditSpace,
      action: 'SIGNATUREAPI_ENVELOPE_CREATED',
      target: resolvedSourceRef || created.data.id,
      details: `Enveloppe SignatureAPI (${created.data.mode || 'test'}) envoyée pour « ${title} » à ${normalizedRecipients.length} destinataire(s).`,
      severity: 'INFO',
    });

    return res.status(201).json({
      envelope: normalizeEnvelopeForClient(created.data, trackedRecord),
    });
  });

  app.post('/api/signature/envelopes/:id/cancel', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const envelopeId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(envelopeId)) {
      return res.status(400).json({ error: 'Identifiant d’enveloppe invalide.' });
    }

    const localEnv = localEnvelopes.find((e) => e.id === envelopeId);
    if (localEnv) {
      if (localEnv.organizationId !== actor.organizationId) {
        return res.status(403).json({ error: 'Accès refusé à cette enveloppe.' });
      }
      localEnv.status = 'canceled';
      scheduleServerSave();
      return res.json({ envelope: normalizeLocalEnvelopeForClient(localEnv) });
    }

    const tracked = trackedEnvelopes.find((t) => t.envelopeId === envelopeId);
    if (tracked && tracked.organizationId !== actor.organizationId) {
      return res.status(403).json({ error: 'Accès refusé à cette enveloppe.' });
    }

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      return res.status(404).json({ error: 'Enveloppe introuvable.' });
    }

    const reason = String((req.body as { reason?: string })?.reason || '').trim().slice(0, 1000);
    const result = await signatureApiJson<SignatureApiEnvelopeResponse>(
      apiKey,
      'POST',
      `/envelopes/${encodeURIComponent(envelopeId)}/cancel`,
      reason ? { reason } : {},
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    if (tracked) {
      tracked.lastKnownStatus = result.data.status;
      scheduleServerSave();
    }

    return res.json({
      envelope: normalizeEnvelopeForClient(result.data, tracked),
    });
  });

  app.post('/api/signature/recipients/:recipientId/resend', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const recipientId = String(req.params.recipientId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,80}$/.test(recipientId)) {
      return res.status(400).json({ error: 'Identifiant destinataire invalide.' });
    }

    for (const env of localEnvelopes) {
      if (env.organizationId !== actor.organizationId) continue;
      const rec = env.recipients.find((r) => r.id === recipientId);
      if (rec) {
        if (rec.status === 'pending') rec.status = 'sent';
        scheduleServerSave();
        return res.json({ ok: true, resent: true });
      }
    }

    const apiKey = getSignatureApiKey();
    if (!apiKey) {
      return res.status(404).json({ error: 'Destinataire introuvable.' });
    }

    const result = await signatureApiJson<Record<string, unknown>>(
      apiKey,
      'POST',
      `/recipients/${encodeURIComponent(recipientId)}/resend`,
      {},
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.json({ ok: true, result: result.data });
  });

  // Public internal signature ceremony endpoints (secured by unguessable 128-bit ceremonyToken)
  app.get('/api/signature/ceremony/:token', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).json({ error: 'Jeton de signature invalide.' });
    }
    const found = findLocalRecipientByToken(token);
    if (!found) {
      return res.status(404).json({ error: 'Lien de signature introuvable ou expiré.' });
    }
    const { envelope, recipient } = found;
    return res.json({
      envelopeId: envelope.id,
      title: envelope.title,
      organizationName: envelope.organizationName,
      message: envelope.message,
      status: envelope.status,
      sourceRef: envelope.sourceRef,
      fileName: envelope.fileName,
      fileFormat: envelope.fileFormat,
      documentSha256: envelope.documentSha256,
      createdAt: envelope.createdAt,
      completedAt: envelope.completedAt,
      documentUrl: `/api/signature/ceremony/${encodeURIComponent(token)}/document`,
      deliverableUrl:
        envelope.status === 'completed'
          ? `/api/signature/deliverables/${encodeURIComponent(envelope.id)}`
          : null,
      recipient: {
        name: recipient.name,
        email: recipient.email,
        type: recipient.type,
        status: recipient.status,
        completedAt: recipient.completedAt,
        signatureText: recipient.signatureText,
      },
    });
  });

  app.get('/api/signature/ceremony/:token/document', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).json({ error: 'Jeton invalide.' });
    }
    const found = findLocalRecipientByToken(token);
    if (!found) {
      return res.status(404).json({ error: 'Document introuvable.' });
    }
    const { envelope } = found;
    const buf = Buffer.from(envelope.fileBase64, 'base64');
    const contentType =
      envelope.fileFormat === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
    const safeName = envelope.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    return res.send(buf);
  });

  app.post('/api/signature/ceremony/:token/sign', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).json({ error: 'Jeton invalide.' });
    }
    const found = findLocalRecipientByToken(token);
    if (!found) {
      return res.status(404).json({ error: 'Lien de signature introuvable ou expiré.' });
    }
    const { envelope, recipient } = found;
    if (envelope.status === 'canceled') {
      return res.status(400).json({ error: 'Cette enveloppe a été annulée.' });
    }
    if (recipient.status === 'completed') {
      return res.status(400).json({ error: 'Vous avez déjà signé ce document.' });
    }
    if (recipient.status === 'pending') {
      return res.status(400).json({
        error: 'Signature séquentielle : votre tour sera activé dès validation du signataire précédent.',
      });
    }

    const body = req.body as { decision?: 'sign' | 'reject'; signatureText?: string };
    const decision = body.decision === 'reject' ? 'reject' : 'sign';
    const nowIso = new Date().toISOString();

    if (decision === 'reject') {
      recipient.status = 'rejected';
      recipient.completedAt = nowIso;
      envelope.status = 'failed';
      scheduleServerSave();
      return res.json({ ok: true, status: envelope.status, recipientStatus: recipient.status });
    }

    const sigText = String(body.signatureText || recipient.name).trim().slice(0, 120);
    if (!sigText) {
      return res.status(400).json({ error: 'Veuillez saisir votre signature nominative.' });
    }

    recipient.status = 'completed';
    recipient.completedAt = nowIso;
    recipient.signatureText = sigText;

    if (envelope.routing === 'sequential') {
      const nextPending = envelope.recipients.find((r) => r.status === 'pending');
      if (nextPending) {
        nextPending.status = 'sent';
      }
    }

    const allDone = envelope.recipients.every((r) => r.status === 'completed');
    if (allDone) {
      envelope.status = 'completed';
      envelope.completedAt = nowIso;
      syncCompletedEnvelopeToGed(
        {
          sourceType: envelope.sourceType,
          sourceId: envelope.sourceId,
          recipients: envelope.recipients,
          completedAt: nowIso,
        },
        recipient.name,
      );
    }

    scheduleServerSave();
    return res.json({
      ok: true,
      status: envelope.status,
      recipientStatus: recipient.status,
      deliverableUrl:
        envelope.status === 'completed'
          ? `/api/signature/deliverables/${encodeURIComponent(envelope.id)}`
          : null,
    });
  });

  app.get('/api/signature/deliverables/:id', (req: Request, res: Response) => {
    const envelopeId = String(req.params.id || '').trim();
    const env = localEnvelopes.find((e) => e.id === envelopeId);
    if (!env || env.status !== 'completed') {
      return res.status(404).json({ error: 'Certificat signé introuvable.' });
    }
    const pdfBuffer = buildLocalSealedCertificatePdfBuffer(env);
    const safeSlug = env.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'document';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Certificat-Signature-${safeSlug}.pdf"`,
    );
    return res.send(pdfBuffer);
  });
}
