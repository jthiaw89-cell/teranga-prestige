import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FileSignature,
  FileText,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';

interface CeremonyPayload {
  envelopeId: string;
  title: string;
  organizationName: string;
  message: string;
  status: string;
  sourceRef?: string;
  fileName: string;
  fileFormat: 'pdf' | 'docx';
  documentSha256: string;
  createdAt: string;
  completedAt: string | null;
  documentUrl: string;
  deliverableUrl: string | null;
  recipient: {
    name: string;
    email: string;
    type: 'signer' | 'approver';
    status: string;
    completedAt: string | null;
    signatureText?: string;
  };
  error?: string;
}

export const SignatureCeremonyPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [data, setData] = useState<CeremonyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signatureText, setSignatureText] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionDone, setActionDone] = useState<'signed' | 'rejected' | null>(null);

  const loadCeremony = useCallback(async () => {
    if (!token) {
      setError('Lien de signature manquant.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/signature/ceremony/${encodeURIComponent(token)}`);
      const { data: payload, isHtmlOrInvalid } = await readApiJson<CeremonyPayload>(res);
      if (isHtmlOrInvalid || !payload) {
        setError('Réponse serveur invalide.');
        return;
      }
      if (!res.ok) {
        setError(payload.error || 'Lien de signature invalide ou expiré.');
        return;
      }
      setData(payload);
      setSignatureText(payload.recipient?.name || '');
    } catch {
      setError('Impossible de charger le document à signer.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCeremony();
  }, [loadCeremony]);

  async function handleAction(decision: 'sign' | 'reject') {
    if (!data) return;
    if (decision === 'sign' && !consentChecked) {
      setError('Veuillez confirmer votre accord électronique avant de signer.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/signature/ceremony/${encodeURIComponent(token)}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          signatureText: signatureText.trim() || data.recipient.name,
        }),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        ok?: boolean;
        error?: string;
        status?: string;
        recipientStatus?: string;
        deliverableUrl?: string | null;
      }>(res);
      if (isHtmlOrInvalid || !payload || !res.ok) {
        setError(payload?.error || 'Impossible d’enregistrer votre signature.');
        return;
      }
      setActionDone(decision === 'reject' ? 'rejected' : 'signed');
      await loadCeremony();
    } catch {
      setError('Erreur réseau lors de la validation.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileSignature className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Parapheur Électronique Horodaté
              </div>
              <h1 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100">
                {data?.organizationName || 'Cérémonie de Signature'}
              </h1>
            </div>
          </div>
          <Link
            to="/app"
            className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            Retour au portail
          </Link>
        </div>

        {loading ? (
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-12 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Chargement du document à signer…
          </div>
        ) : error && !data ? (
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
            <XCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <div className="text-sm font-bold text-gray-900 dark:text-gray-100">{error}</div>
          </div>
        ) : data ? (
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 space-y-5">
            {error && (
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-gray-500 dark:text-gray-400">
                {data.sourceRef ? `Réf. ${data.sourceRef} · ` : ''}
                Empreinte SHA-256 : {data.documentSha256.slice(0, 24)}…
              </div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {data.title}
              </h2>
              {data.message && (
                <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                  {data.message}
                </p>
              )}
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <FileText className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                <div>
                  <div className="font-semibold text-gray-900 dark:text-gray-100">
                    {data.fileName}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Destinataire : {data.recipient.name} ({data.recipient.email})
                  </div>
                </div>
              </div>
              <a
                href={data.documentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Consulter le document
              </a>
            </div>

            {data.recipient.status === 'completed' || actionDone === 'signed' ? (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Signature électronique enregistrée et horodatée</span>
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Signataire : <strong>{data.recipient.signatureText || data.recipient.name}</strong>
                  {data.recipient.completedAt
                    ? ` · Le ${new Date(data.recipient.completedAt).toLocaleString('fr-FR')}`
                    : ''}
                </p>
                {data.deliverableUrl && (
                  <a
                    href={data.deliverableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Télécharger le certificat PDF scellé
                  </a>
                )}
              </div>
            ) : data.recipient.status === 'rejected' || actionDone === 'rejected' ? (
              <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                Vous avez refusé de signer ce document.
              </div>
            ) : data.status === 'canceled' ? (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-amber-800 dark:text-amber-300">
                Cette enveloppe de signature a été annulée par son émetteur.
              </div>
            ) : (
              <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Signature nominative (sera apposée sur le certificat horodaté) *
                  </label>
                  <input
                    type="text"
                    value={signatureText}
                    onChange={(e) => setSignatureText(e.target.value)}
                    placeholder="Saisissez votre nom complet"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100"
                  />
                  {signatureText.trim() && (
                    <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-center">
                      <span className="font-serif italic text-xl text-slate-900 dark:text-slate-100">
                        {signatureText}
                      </span>
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2.5 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 rounded border-gray-300"
                  />
                  <span>
                    Bon pour accord : je certifie avoir pris connaissance du document et j’accepte de le signer électroniquement avec horodatage.
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAction('reject')}
                    className="px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                  >
                    Refuser
                  </button>
                  <button
                    type="button"
                    disabled={submitting || !consentChecked}
                    onClick={() => void handleAction('sign')}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
                    Valider &amp; Signer électroniquement
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
