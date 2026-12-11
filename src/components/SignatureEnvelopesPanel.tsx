import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSignature,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import type { AuthSpace } from '../types';
import { SignatureApiModal, type SignatureEnvelopeSummary } from './SignatureApiModal';

interface Props {
  space: AuthSpace;
  onSyncCompleted?: () => void;
}

const ENVELOPE_STATUS_META: Record<
  string,
  { label: string; dotClass: string; textClass: string }
> = {
  processing: {
    label: 'Préparation',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-600 dark:text-slate-400',
  },
  in_progress: {
    label: 'En attente de signatures',
    dotClass: 'bg-blue-500',
    textClass: 'text-blue-700 dark:text-blue-400',
  },
  completed: {
    label: 'Signée & scellée',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  canceled: {
    label: 'Annulée',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  failed: {
    label: 'Échec',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-400',
  },
};

const RECIPIENT_STATUS_LABEL: Record<string, string> = {
  pending: 'En file',
  awaiting: 'En attente',
  sent: 'Invitation envoyée',
  completed: 'Signé',
  rejected: 'Refusé',
  bounced: 'Rejet e-mail',
  soft_bounced: 'E-mail différé',
  replaced: 'Remplacé',
};

export const SignatureEnvelopesPanel: React.FC<Props> = ({ space, onSyncCompleted }) => {
  const [envelopes, setEnvelopes] = useState<SignatureEnvelopeSummary[]>([]);
  const [configured, setConfigured] = useState<boolean>(true);
  const [mode, setMode] = useState<'test' | 'live' | string>('test');
  const [loading, setLoading] = useState(true);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [busyRecipientId, setBusyRecipientId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newModalOpen, setNewModalOpen] = useState(false);

  const loadEnvelopes = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/signature/envelopes', {
          headers: buildAuthHeaders(space, false),
          credentials: 'include',
        });
        const { data: payload, isHtmlOrInvalid } = await readApiJson<{
          configured?: boolean;
          mode?: string;
          envelopes?: SignatureEnvelopeSummary[];
          error?: string;
        }>(res);

        if (isHtmlOrInvalid || !payload) {
          setError('Impossible de contacter SignatureAPI.');
          return;
        }
        if (payload.configured === false) {
          setConfigured(false);
          setEnvelopes([]);
          setError(payload.error || 'Clé API SignatureAPI absente.');
          return;
        }
        if (!res.ok) {
          setError(payload.error || 'Chargement SignatureAPI impossible.');
          return;
        }
        setConfigured(true);
        setMode(payload.mode || 'test');
        setEnvelopes(payload.envelopes || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur réseau SignatureAPI.');
      } finally {
        setLoading(false);
      }
    },
    [space],
  );

  useEffect(() => {
    void loadEnvelopes(false);
  }, [loadEnvelopes]);

  async function refreshOne(envelopeId: string) {
    setRefreshingId(envelopeId);
    setError('');
    try {
      const res = await fetch(`/api/signature/envelopes/${encodeURIComponent(envelopeId)}`, {
        headers: buildAuthHeaders(space, false),
        credentials: 'include',
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        envelope?: SignatureEnvelopeSummary;
        error?: string;
      }>(res);
      if (isHtmlOrInvalid || !payload || !res.ok || !payload.envelope) {
        setError(payload?.error || 'Actualisation impossible.');
        return;
      }
      const updatedEnv = payload.envelope;
      setEnvelopes((prev) => prev.map((e) => (e.id === envelopeId ? updatedEnv : e)));
      if (updatedEnv.status === 'completed') {
        onSyncCompleted?.();
      }
      setNotice(`Statut actualisé pour « ${updatedEnv.title} ».`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setRefreshingId(null);
    }
  }

  async function cancelOne(envelope: SignatureEnvelopeSummary) {
    setRefreshingId(envelope.id);
    setError('');
    try {
      const res = await fetch(`/api/signature/envelopes/${encodeURIComponent(envelope.id)}/cancel`, {
        method: 'POST',
        headers: buildAuthHeaders(space, true),
        credentials: 'include',
        body: JSON.stringify({ reason: 'Annulation demandée depuis le parapheur.' }),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        envelope?: SignatureEnvelopeSummary;
        error?: string;
      }>(res);
      if (isHtmlOrInvalid || !payload || !res.ok || !payload.envelope) {
        setError(payload?.error || 'Annulation impossible.');
        return;
      }
      const canceledEnv = payload.envelope;
      setEnvelopes((prev) => prev.map((e) => (e.id === envelope.id ? canceledEnv : e)));
      setNotice(`Enveloppe « ${envelope.title} » annulée.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setRefreshingId(null);
    }
  }

  async function resendRecipient(recipientId: string, recipientName: string) {
    setBusyRecipientId(recipientId);
    setError('');
    try {
      const res = await fetch(`/api/signature/recipients/${encodeURIComponent(recipientId)}/resend`, {
        method: 'POST',
        headers: buildAuthHeaders(space, true),
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        ok?: boolean;
        error?: string;
      }>(res);
      if (isHtmlOrInvalid || !res.ok) {
        setError(payload?.error || 'Relance e-mail impossible.');
        return;
      }
      setNotice(`Relance envoyée à ${recipientName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setBusyRecipientId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 flex items-center justify-center shrink-0">
            <FileSignature className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Parapheur Électronique SignatureAPI
              </h3>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                <span
                  className={`w-2 h-2 rounded-full ${
                    !configured
                      ? 'bg-rose-500'
                      : mode === 'live' || mode === 'internal'
                        ? 'bg-emerald-500'
                        : 'bg-blue-500'
                  }`}
                />
                {!configured
                  ? 'Clé non détectée'
                  : mode === 'internal'
                    ? 'Connecté · Parapheur interne'
                    : mode === 'live'
                      ? 'Connecté · Mode Production'
                      : 'Connecté · Mode Test'}
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Suivi temps réel des enveloppes de signature, cérémonies signataires et PDF scellés.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadEnvelopes(false)}
            disabled={loading}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            disabled={!configured}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Nouvelle enveloppe
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="text-xs font-semibold hover:underline">
            Fermer
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl text-xs text-gray-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          Chargement des enveloppes SignatureAPI…
        </div>
      ) : envelopes.length === 0 ? (
        <div className="p-10 text-center border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl space-y-3">
          <FileSignature className="w-8 h-8 text-gray-400 mx-auto" />
          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Aucune enveloppe SignatureAPI pour le moment.
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            Envoyez un document GED, un devis CRM, un Procès-Verbal ou importez un PDF/DOCX pour démarrer une signature électronique.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {envelopes.map((env) => {
            const st = ENVELOPE_STATUS_META[env.status] || ENVELOPE_STATUS_META.in_progress;
            const busy = refreshingId === env.id;
            return (
              <div
                key={env.id}
                className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                        {env.title}
                      </h4>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${st.textClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                        {st.label}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-gray-500 dark:text-gray-400 flex flex-wrap items-center gap-x-2">
                      <span>
                        {env.mode === 'internal'
                          ? 'PARAPHEUR INTERNE'
                          : env.mode === 'live'
                            ? 'PRODUCTION'
                            : 'MODE TEST'}
                      </span>
                      <span>·</span>
                      <span>{env.routing === 'sequential' ? 'Séquentiel' : 'Parallèle'}</span>
                      {env.sourceRef && (
                        <>
                          <span>·</span>
                          <span>Réf. {env.sourceRef}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>Créée le {new Date(env.createdAt).toLocaleDateString('fr-FR')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void refreshOne(env.id)}
                      disabled={busy}
                      className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                      Actualiser
                    </button>

                    {env.deliverable.status === 'generated' && env.deliverable.url && (
                      <a
                        href={env.deliverable.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF signé (scellé)
                      </a>
                    )}

                    {env.status === 'in_progress' && (
                      <button
                        type="button"
                        onClick={() => void cancelOne(env)}
                        disabled={busy}
                        className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Annuler
                      </button>
                    )}
                  </div>
                </div>

                <div className="border-t border-gray-100 dark:border-gray-800 pt-2.5 divide-y divide-gray-100 dark:divide-gray-800/70">
                  {env.recipients.map((rec) => {
                    const canResend =
                      env.status === 'in_progress' &&
                      rec.authType === 'email_link' &&
                      (rec.status === 'sent' || rec.status === 'soft_bounced');
                    return (
                      <div
                        key={rec.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-gray-900 dark:text-gray-100">
                            {rec.name}
                          </span>
                          <span className="text-gray-400 mx-1.5">·</span>
                          <span className="font-mono text-gray-500 dark:text-gray-400">
                            {rec.email}
                          </span>
                          <span className="text-gray-400 mx-1.5">·</span>
                          <span className="text-gray-500 dark:text-gray-400">
                            {rec.type === 'approver' ? 'Approbateur' : 'Signataire'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-medium ${
                              rec.status === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : rec.status === 'rejected' || rec.status === 'bounced'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-gray-600 dark:text-gray-400'
                            }`}
                          >
                            {RECIPIENT_STATUS_LABEL[rec.status] || rec.status}
                          </span>

                          {rec.ceremonyUrl && env.status === 'in_progress' && rec.status !== 'completed' && (
                            <a
                              href={rec.ceremonyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-[11px] font-semibold"
                            >
                              <span>Signer</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}

                          {canResend && (
                            <button
                              type="button"
                              onClick={() => void resendRecipient(rec.id, rec.name)}
                              disabled={busyRecipientId === rec.id}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 text-[11px] font-medium"
                            >
                              <Mail className="w-3 h-3" />
                              {busyRecipientId === rec.id ? 'Envoi…' : 'Relancer'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SignatureApiModal
        open={newModalOpen}
        space={space}
        onClose={() => setNewModalOpen(false)}
        onCreated={(created) => {
          setEnvelopes((prev) => [created, ...prev.filter((e) => e.id !== created.id)]);
          setNotice(`Enveloppe « ${created.title} » transmise à SignatureAPI.`);
        }}
      />
    </div>
  );
};
