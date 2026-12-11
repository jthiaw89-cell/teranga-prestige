import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  Link2,
  Mail,
  MessageSquareReply,
  Send,
  X,
} from 'lucide-react';
import type { AuthSpace, ConfirmationEmailDispatch } from '../types';
import { buildAuthHeaders } from '../lib/authHeaders';

export interface PreDepositMailTarget {
  sourceType: 'EVENT' | 'TRAINING';
  sourceId: string;
  reference: string;
  title: string;
  clientName: string;
  companyName: string;
  clientEmail: string;
  clientPhone?: string;
  eventDateLabel: string;
  totalAmountFcfa: number;
  depositRequiredFcfa: number;
  depositPaidFcfa?: number;
  depositPaymentToken?: string;
  existingMessage?: string;
  confirmationEmailsSent?: ConfirmationEmailDispatch[];
  clientConfirmationReply?: string;
  clientReplyAt?: string;
}

interface Props {
  target: PreDepositMailTarget | null;
  activeSpace?: AuthSpace;
  onClose: () => void;
  onSent: (sentEmail: ConfirmationEmailDispatch, responsePayload: unknown) => void;
}

function formatFcfa(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

function formatShortDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const PreDepositMailModal: React.FC<Props> = ({
  target,
  activeSpace = 'intranet',
  onClose,
  onSent,
}) => {
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [depositAmountFcfa, setDepositAmountFcfa] = useState<string>('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentReceipt, setSentReceipt] = useState<ConfirmationEmailDispatch | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!target) {
      setSentReceipt(null);
      setError(null);
      return;
    }

    const defaultDeposit =
      target.depositRequiredFcfa > 0
        ? target.depositRequiredFcfa
        : target.totalAmountFcfa > 0
          ? Math.round(target.totalAmountFcfa * 0.5)
          : 500000;

    setToEmail(target.clientEmail || '');
    setSubject(
      `Confirmation de votre demande de devis (${target.reference}) & Lien de paiement acompte — TERANGA PRESTIGE`,
    );
    setDepositAmountFcfa(String(defaultDeposit));
    setMessage(
      target.existingMessage ||
        `Bonjour ${target.clientName},\n\nNous accusons bonne réception de votre demande de devis (${target.reference}) pour « ${target.title} » (${target.eventDateLabel}).\n\nAfin de confirmer votre dossier et lancer le traitement avant émission de vos accès Portail Client, nous vous invitons à répondre à ce mail de confirmation et à procéder au règlement de l’acompte demandé (${formatFcfa(defaultDeposit)}) via le lien sécurisé ci-dessous.\n\nCordialement,\nL’équipe TERANGA PRESTIGE`,
    );
    setSentReceipt(null);
    setError(null);
    setCopiedLink(false);
  }, [target]);

  if (!target) return null;

  const existingDepositLink = target.depositPaymentToken
    ? `${window.location.origin}/#/paiement-acompte?token=${encodeURIComponent(target.depositPaymentToken)}`
    : null;

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // clipboard fallback ignored
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;

    const cleanEmail = toEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Veuillez saisir une adresse e-mail client valide.');
      return;
    }
    if (!message.trim()) {
      setError('Veuillez rédiger le message de confirmation à envoyer par mail.');
      return;
    }

    const numericDeposit = Math.max(0, Math.round(Number(depositAmountFcfa) || 0));

    setSubmitting(true);
    setError(null);
    try {
      const endpoint =
        target.sourceType === 'EVENT'
          ? `/api/organizer/provider-requests/${target.sourceId}/confirm-client`
          : `/api/training-manager/training-requests/${target.sourceId}/confirm-client`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          toEmail: cleanEmail,
          subject: subject.trim(),
          message: message.trim(),
          depositAmountFcfa: numericDeposit > 0 ? numericDeposit : undefined,
          originUrl: window.location.origin,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        sentEmail?: ConfirmationEmailDispatch;
      };
      if (!res.ok || !payload.sentEmail) {
        setError(payload.error || 'Échec de l’envoi du mail de confirmation.');
        return;
      }

      setSentReceipt(payload.sentEmail);
      onSent(payload.sentEmail, payload);
    } catch {
      setError('Erreur réseau lors de l’envoi du mail.');
    } finally {
      setSubmitting(false);
    }
  }

  const activeReceiptLink = sentReceipt?.depositLink || existingDepositLink;
  const activeRoutePath = activeReceiptLink
    ? activeReceiptLink.includes('#/')
      ? activeReceiptLink.slice(activeReceiptLink.indexOf('#/') + 1)
      : ''
    : '';

  const mailtoHref = sentReceipt
    ? `mailto:${encodeURIComponent(sentReceipt.toEmail)}?subject=${encodeURIComponent(sentReceipt.subject)}&body=${encodeURIComponent(sentReceipt.body)}`
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between gap-3 bg-amber-50/70 dark:bg-amber-950/25 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-gray-950 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Processus avant versement acompte · {target.reference}
              </div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Envoyer le mail de confirmation de devis &amp; lien d’acompte
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                {target.clientName} ({target.companyName}) · {target.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-white/70 dark:hover:bg-gray-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {target.clientReplyAt && target.clientConfirmationReply && (
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-1">
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <MessageSquareReply className="w-4 h-4 shrink-0" />
                Réponse client reçue le {formatShortDateTime(target.clientReplyAt)}
              </div>
              <p className="text-xs text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap">
                « {target.clientConfirmationReply} »
              </p>
            </div>
          )}

          {sentReceipt ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  Mail de confirmation envoyé à {sentReceipt.toEmail}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300">
                  Objet : <strong>{sentReceipt.subject}</strong> · Acompte demandé :{' '}
                  <strong className="font-mono tabular-nums">
                    {formatFcfa(sentReceipt.depositAmountFcfa)}
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-blue-600" />
                  Lien de paiement de l’acompte inclus dans le mail
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-0 text-xs font-mono text-gray-900 dark:text-gray-100 truncate bg-white dark:bg-gray-900 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800">
                    {sentReceipt.depositLink}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyLink(sentReceipt.depositLink)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 whitespace-nowrap shrink-0"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedLink ? 'Copié' : 'Copier le lien'}
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  Le client ouvre ce lien sans mot de passe pour répondre à votre mail de confirmation et régler son acompte. Dès réception, la création manuelle de ses accès Portail Client sera débloquée.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <div className="flex flex-wrap items-center gap-2">
                  {activeRoutePath && (
                    <Link
                      to={activeRoutePath}
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Ouvrir la page réponse &amp; paiement client
                    </Link>
                  )}
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ouvrir dans votre messagerie
                  </a>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-semibold"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    E-mail du client destinataire *
                  </label>
                  <input
                    type="email"
                    required
                    value={toEmail}
                    onChange={(e) => setToEmail(e.target.value)}
                    placeholder="client@organisation.sn"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Montant de l’acompte demandé (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={depositAmountFcfa}
                    onChange={(e) => setDepositAmountFcfa(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono tabular-nums"
                  />
                  <div className="text-[11px] text-gray-500 mt-0.5 font-mono tabular-nums">
                    Soit {formatFcfa(Number(depositAmountFcfa) || 0)}
                    {target.totalAmountFcfa > 0
                      ? ` (sur devis/estimé ${formatFcfa(target.totalAmountFcfa)})`
                      : ''}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Objet du mail de confirmation *
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/20 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    Lien de paiement d’acompte joint automatiquement au mail
                  </div>
                  <div className="text-[11px] font-mono text-blue-700 dark:text-blue-400 truncate mt-0.5">
                    {existingDepositLink ||
                      `${window.location.origin}/#/paiement-acompte?token=dep_... (généré à l’envoi)`}
                  </div>
                </div>
                {existingDepositLink && (
                  <button
                    type="button"
                    onClick={() => void copyLink(existingDepositLink)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-gray-900 text-[11px] font-semibold text-blue-700 dark:text-blue-300"
                  >
                    {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedLink ? 'Copié' : 'Copier'}
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Corps du mail envoyé au client *
                </label>
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Rédigez le mail de confirmation de demande de devis avec le lien de paiement de l’acompte..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 leading-relaxed"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Le lien sécurisé permettant au client de répondre à ce mail et de payer son acompte est automatiquement annexé au message.
                </p>
              </div>

              {target.confirmationEmailsSent && target.confirmationEmailsSent.length > 0 && (
                <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 space-y-2">
                  <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    Mails précédemment envoyés ({target.confirmationEmailsSent.length})
                  </div>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                    {target.confirmationEmailsSent.map((mail) => (
                      <div
                        key={mail.id}
                        className="text-[11px] text-gray-600 dark:text-gray-400 flex items-center justify-between gap-2 border-b border-gray-200/60 dark:border-gray-800/60 pb-1 last:border-b-0 last:pb-0"
                      >
                        <span className="truncate">
                          {formatShortDateTime(mail.sentAt)} · {mail.toEmail} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatFcfa(mail.depositAmountFcfa)}
                          </span>
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">
                          {mail.deliveryStatus === 'ENVOYE_SMTP' ? 'Envoyé SMTP' : 'Envoyé ✓'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting || !message.trim() || !toEmail.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? 'Envoi en cours...' : 'Envoyer le mail & lien acompte'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
