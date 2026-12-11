import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSignature,
  Loader2,
  Plus,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import type { AuthSpace } from '../types';

export interface SignatureRecipientDraft {
  name: string;
  email: string;
  type: 'signer' | 'approver';
}

export interface SignatureEnvelopeSummary {
  id: string;
  title: string;
  label?: string | null;
  status: string;
  mode: string;
  routing: string;
  language: string;
  createdAt: string;
  completedAt?: string | null;
  sourceType: 'GED' | 'CRM' | 'PV' | 'CONTRAT' | 'UPLOAD';
  sourceId?: string;
  sourceRef?: string;
  createdByName?: string;
  deliverable: {
    status: string;
    url: string | null;
    generatedAt?: string | null;
  };
  recipients: Array<{
    id: string;
    type: string;
    key: string;
    name: string;
    email: string;
    status: string;
    completedAt?: string | null;
    authType: string;
    ceremonyUrl: string | null;
  }>;
}

export interface SignatureApiModalProps {
  open: boolean;
  space: AuthSpace;
  onClose: () => void;
  onCreated?: (envelope: SignatureEnvelopeSummary) => void;
  defaultTitle?: string;
  defaultMessage?: string;
  sourceType?: 'GED' | 'CRM' | 'PV' | 'CONTRAT' | 'UPLOAD';
  sourceId?: string;
  sourceRef?: string;
  gedDocumentId?: string;
  preloadedPdf?: () => Promise<{ base64: string; fileName: string }>;
  defaultRecipients?: SignatureRecipientDraft[];
}

function readFileAsBase64(file: File): Promise<{ base64: string; fileName: string; format: 'pdf' | 'docx' }> {
  return new Promise((resolve, reject) => {
    if (file.size > 4_500_000) {
      reject(new Error('Le fichier dépasse la taille maximale de 4,5 Mo pour SignatureAPI.'));
      return;
    }
    const lower = file.name.toLowerCase();
    const format: 'pdf' | 'docx' = lower.endsWith('.docx') ? 'docx' : 'pdf';
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      reject(new Error('Formats acceptés par SignatureAPI : PDF ou DOCX uniquement.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
      resolve({ base64, fileName: file.name, format });
    };
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

export const SignatureApiModal: React.FC<SignatureApiModalProps> = ({
  open,
  space,
  onClose,
  onCreated,
  defaultTitle = '',
  defaultMessage = '',
  sourceType = 'UPLOAD',
  sourceId,
  sourceRef,
  gedDocumentId,
  preloadedPdf,
  defaultRecipients,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [message, setMessage] = useState(defaultMessage);
  const [routing, setRouting] = useState<'parallel' | 'sequential'>('parallel');
  const [ceremonyMode, setCeremonyMode] = useState<'email_link' | 'custom'>('email_link');
  const [recipients, setRecipients] = useState<SignatureRecipientDraft[]>(
    defaultRecipients && defaultRecipients.length > 0
      ? defaultRecipients
      : [{ name: '', email: '', type: 'signer' }],
  );
  const [uploadedFile, setUploadedFile] = useState<{
    base64: string;
    fileName: string;
    format: 'pdf' | 'docx';
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdEnvelope, setCreatedEnvelope] = useState<SignatureEnvelopeSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setMessage(defaultMessage);
    setRouting('parallel');
    setCeremonyMode('email_link');
    setRecipients(
      defaultRecipients && defaultRecipients.length > 0
        ? defaultRecipients
        : [{ name: '', email: '', type: 'signer' }],
    );
    setUploadedFile(null);
    setError('');
    setCreatedEnvelope(null);
  }, [open, defaultTitle, defaultMessage, defaultRecipients]);

  if (!open) return null;

  function updateRecipient(idx: number, patch: Partial<SignatureRecipientDraft>) {
    setRecipients((prev) => {
      const next = prev.map((r, i) => (i === idx ? { ...r, ...patch } : r));
      if (next.some((r) => r.type === 'approver')) {
        setRouting('sequential');
      }
      return next;
    });
  }

  function addRecipient() {
    if (recipients.length >= 10) return;
    setRecipients((prev) => [...prev, { name: '', email: '', type: 'signer' }]);
  }

  function removeRecipient(idx: number) {
    if (recipients.length <= 1) return;
    setRecipients((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const parsed = await readFileAsBase64(file);
      setUploadedFile(parsed);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(pdf|docx)$/i, ''));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la lecture du fichier.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Veuillez saisir un titre pour le document à signer.');
      return;
    }

    const validRecipients = recipients.filter((r) => r.name.trim() && r.email.trim());
    if (validRecipients.length === 0) {
      setError('Ajoutez au moins un destinataire avec son nom et son adresse e-mail.');
      return;
    }

    setSubmitting(true);
    try {
      let fileBase64 = uploadedFile?.base64;
      let fileName = uploadedFile?.fileName;
      let format: 'pdf' | 'docx' = uploadedFile?.format || 'pdf';

      if (!fileBase64 && preloadedPdf) {
        const generated = await preloadedPdf();
        fileBase64 = generated.base64;
        fileName = generated.fileName;
        format = 'pdf';
      }

      if (!fileBase64 && !gedDocumentId) {
        setError('Veuillez importer un fichier PDF ou DOCX à faire signer.');
        setSubmitting(false);
        return;
      }

      const res = await fetch('/api/signature/envelopes', {
        method: 'POST',
        headers: buildAuthHeaders(space, true),
        credentials: 'include',
        body: JSON.stringify({
          title: cleanTitle,
          message: message.trim() || undefined,
          routing,
          ceremonyMode,
          sourceType,
          sourceId,
          sourceRef,
          gedDocumentId,
          ...(fileBase64 ? { fileBase64, fileName, format } : {}),
          recipients: validRecipients.map((r) => ({
            name: r.name.trim(),
            email: r.email.trim(),
            type: r.type,
          })),
        }),
      });

      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        envelope?: SignatureEnvelopeSummary;
        error?: string;
      }>(res);
      if (isHtmlOrInvalid || !payload) {
        setError('Réponse invalide du serveur SignatureAPI.');
        return;
      }
      if (!res.ok || !payload.envelope) {
        setError(payload.error || 'Échec de l’envoi vers SignatureAPI.');
        return;
      }

      setCreatedEnvelope(payload.envelope);
      onCreated?.(payload.envelope);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la transmission à SignatureAPI.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2.5">
            <FileSignature className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Signature électronique · SignatureAPI
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {sourceRef ? `Pièce associée : ${sourceRef}` : 'Envoi sécurisé pour signature horodatée'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdEnvelope ? (
          <div className="p-6 space-y-5">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-emerald-900 dark:text-emerald-200">
                  Enveloppe créée avec succès (
                  {createdEnvelope.mode === 'internal'
                    ? 'Parapheur interne'
                    : createdEnvelope.mode === 'live'
                      ? 'Mode Production'
                      : 'Mode Test'}
                  )
                </div>
                <p className="text-emerald-800 dark:text-emerald-300">
                  « {createdEnvelope.title} » · Statut : <span className="font-mono font-semibold">{createdEnvelope.status}</span>
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Destinataires ({createdEnvelope.recipients.length})
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-lg">
                {createdEnvelope.recipients.map((r) => (
                  <div key={r.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-gray-900 dark:text-gray-100">{r.name}</div>
                      <div className="text-gray-500 dark:text-gray-400 font-mono">
                        {r.email} · {r.type === 'approver' ? 'Approbateur' : 'Signataire'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-gray-600 dark:text-gray-300">
                        {r.status}
                      </span>
                      {r.ceremonyUrl ? (
                        <a
                          href={r.ceremonyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                        >
                          <span>Ouvrir le lien de signature</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-blue-700 dark:text-blue-300">
                          Lien envoyé par e-mail
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-gray-900 dark:bg-blue-600 text-white text-xs font-semibold"
              >
                Terminer
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Titre de l&apos;enveloppe *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Contrat de prestation Sommet Diamniadio"
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Ordre de signature
                </label>
                <select
                  value={routing}
                  onChange={(e) => setRouting(e.target.value as 'parallel' | 'sequential')}
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  <option value="parallel">Parallèle (tous en même temps)</option>
                  <option value="sequential">Séquentiel (dans l&apos;ordre)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Mode de remise du lien
                </label>
                <select
                  value={ceremonyMode}
                  onChange={(e) => setCeremonyMode(e.target.value as 'email_link' | 'custom')}
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  <option value="email_link">Envoi automatique par e-mail</option>
                  <option value="custom">Générer des liens directs dans l&apos;application</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Document PDF ou DOCX {preloadedPdf || gedDocumentId ? '(optionnel — PDF automatique prêt)' : '*'}
              </label>
              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-950/60 cursor-pointer hover:border-blue-400">
                <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 truncate">
                  <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">
                    {uploadedFile
                      ? `${uploadedFile.fileName} (${uploadedFile.format.toUpperCase()})`
                      : preloadedPdf
                        ? `PDF généré automatiquement (${sourceRef || 'document officiel'}) — cliquer pour remplacer`
                        : gedDocumentId
                          ? 'Document GED sélectionné — cliquer pour joindre un autre PDF/DOCX'
                          : 'Choisir un fichier PDF ou DOCX (max 4,5 Mo)'}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                  Parcourir
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => void handleFileSelect(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Destinataires &amp; signataires ({recipients.length}/10)
                </label>
                {recipients.length < 10 && (
                  <button
                    type="button"
                    onClick={addRecipient}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Ajouter un signataire
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {recipients.map((rec, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      required
                      value={rec.name}
                      onChange={(e) => updateRecipient(idx, { name: e.target.value })}
                      placeholder="Nom complet"
                      className="sm:col-span-4 px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                    />
                    <input
                      type="email"
                      required
                      value={rec.email}
                      onChange={(e) => updateRecipient(idx, { email: e.target.value })}
                      placeholder="email@entreprise.sn"
                      className="sm:col-span-4 px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                    />
                    <select
                      value={rec.type}
                      onChange={(e) =>
                        updateRecipient(idx, { type: e.target.value as 'signer' | 'approver' })
                      }
                      className="sm:col-span-3 px-2.5 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                    >
                      <option value="signer">Signataire</option>
                      <option value="approver">Approbateur</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeRecipient(idx)}
                      disabled={recipients.length <= 1}
                      aria-label="Retirer ce destinataire"
                      className="sm:col-span-1 p-2 rounded-lg text-gray-400 hover:text-rose-600 disabled:opacity-30 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Message d&apos;accompagnement (optionnel)
              </label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Merci de relire et signer ce document dans les meilleurs délais."
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-300"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {submitting ? 'Envoi vers SignatureAPI…' : 'Envoyer pour signature'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
