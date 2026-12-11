import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Lock,
  Mail,
  MapPin,
  MessageSquareReply,
  ShieldCheck,
} from 'lucide-react';

type PublicPaymentMethod =
  | 'WAVE'
  | 'ORANGE_MONEY'
  | 'CARTE'
  | 'VIREMENT'
  | 'CHEQUE'
  | 'ESPECES';

interface PublicDepositCheckoutPayload {
  kind: 'EVENT' | 'TRAINING';
  requestId: string;
  reference: string;
  title: string;
  category: string;
  clientName: string;
  companyName: string;
  clientEmail: string;
  eventDate: string;
  eventLocation: string;
  detailsLabel: string;
  stage: string;
  totalAmountFcfa: number;
  depositRequiredFcfa: number;
  depositPaidFcfa: number;
  remainingDepositFcfa: number;
  isDepositPaid: boolean;
  depositPaidAt?: string;
  depositPaymentRef?: string;
  lastEmailSent: {
    subject: string;
    body: string;
    sentAt: string;
    sentByName: string;
  } | null;
  clientConfirmationReply?: string;
  clientReplyAt?: string;
  clientReplyEmail?: string;
  clientAccessSentAt?: string;
}

function formatFcfa(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

function formatDateTime(iso: string): string {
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

export const PublicDepositPaymentPage: React.FC = () => {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const token = (paramToken || searchParams.get('token') || '').trim();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<PublicDepositCheckoutPayload | null>(null);

  const [senderEmail, setSenderEmail] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PublicPaymentMethod>('WAVE');
  const [amountFcfa, setAmountFcfa] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<{
    reference?: string;
    amountPaid?: number;
    repliedAt: string;
  } | null>(null);

  const loadCheckout = useCallback(async () => {
    if (!token) {
      setError('Aucun jeton de paiement d’acompte fourni dans le lien.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/deposit-checkout/${encodeURIComponent(token)}`);
      const json = (await res.json().catch(() => ({}))) as {
        checkout?: PublicDepositCheckoutPayload;
        error?: string;
      };
      if (!res.ok || !json.checkout) {
        setError(json.error || 'Lien de paiement d’acompte invalide ou introuvable.');
        setCheckout(null);
        return;
      }
      setCheckout(json.checkout);
      setSenderEmail(json.checkout.clientReplyEmail || json.checkout.clientEmail || '');
      setAmountFcfa(
        String(
          json.checkout.remainingDepositFcfa > 0
            ? json.checkout.remainingDepositFcfa
            : json.checkout.depositRequiredFcfa || 0,
        ),
      );
      if (!replyMessage) {
        setReplyMessage(
          json.checkout.clientConfirmationReply ||
            `Bonjour, nous accusons bonne réception de votre mail de confirmation pour le dossier ${json.checkout.reference} (« ${json.checkout.title} ») et confirmons le règlement de l’acompte demandé.`,
        );
      }
    } catch {
      setError('Impossible de charger les informations du devis.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCheckout();
  }, [loadCheckout]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!checkout || !token) return;
    if (!replyMessage.trim()) {
      setSubmitError('Veuillez saisir votre réponse au mail de confirmation.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/public/deposit-checkout/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          replyMessage: replyMessage.trim(),
          senderEmail: senderEmail.trim(),
          paymentMethod,
          amountFcfa: Number(amountFcfa) || checkout.remainingDepositFcfa,
          paymentReference: paymentReference.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        payment?: { amount: number; reference: string };
        checkout?: PublicDepositCheckoutPayload;
      };
      if (!res.ok || !json.ok || !json.checkout) {
        setSubmitError(json.error || 'Échec lors de l’envoi de la réponse ou du paiement.');
        return;
      }

      setCheckout(json.checkout);
      setConfirmationResult({
        reference: json.payment?.reference || json.checkout.depositPaymentRef,
        amountPaid: json.payment?.amount ?? json.checkout.depositPaidFcfa,
        repliedAt: json.checkout.clientReplyAt || new Date().toISOString(),
      });
    } catch {
      setSubmitError('Erreur réseau lors du traitement de votre confirmation.');
    } finally {
      setSubmitting(false);
    }
  }

  const PAYMENT_METHODS: Array<{ id: PublicPaymentMethod; label: string }> = [
    { id: 'WAVE', label: 'Wave' },
    { id: 'ORANGE_MONEY', label: 'Orange Money' },
    { id: 'CARTE', label: 'Carte bancaire' },
    { id: 'VIREMENT', label: 'Virement' },
    { id: 'CHEQUE', label: 'Chèque' },
    { id: 'ESPECES', label: 'Espèces' },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div className="space-y-1">
          <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-300 hover:underline font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Accueil Teranga Prestige
            </Link>
            <span aria-hidden="true">·</span>
            <span>Réponse confirmation devis &amp; Règlement acompte</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            Confirmation de Devis &amp; Paiement d’Acompte
          </h1>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          <span>Lien sécurisé dossier client</span>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
          Chargement du dossier de confirmation de devis...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-6 space-y-3">
          <div className="text-sm font-bold text-rose-800 dark:text-rose-200">{error}</div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retourner à l’accueil
          </Link>
        </div>
      )}

      {!loading && checkout && (
        <div className="space-y-6">
          {(confirmationResult || (checkout.isDepositPaid && checkout.clientReplyAt)) && (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-base font-bold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>
                  Réponse au mail de confirmation enregistrée &amp; acompte réglé
                </span>
              </div>
              <div className="text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                <div>
                  Montant réglé :{' '}
                  <strong className="font-mono tabular-nums">
                    {formatFcfa(confirmationResult?.amountPaid ?? checkout.depositPaidFcfa)}
                  </strong>
                  {(confirmationResult?.reference || checkout.depositPaymentRef) && (
                    <span>
                      {' '}
                      · Référence :{' '}
                      <strong className="font-mono">
                        {confirmationResult?.reference || checkout.depositPaymentRef}
                      </strong>
                    </span>
                  )}
                </div>
                <div>
                  Le responsable de votre dossier a été notifié en temps réel. Il va maintenant créer et vous transmettre vos accès personnels au Portail Client (lien, login et mot de passe).
                </div>
              </div>
            </div>
          )}

          {/* Summary Card */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-gray-800 dark:text-gray-200">
                    {checkout.reference}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{checkout.kind === 'EVENT' ? 'Événementiel' : 'Formation'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{checkout.category}</span>
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {checkout.title}
                </h2>
                <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap items-center gap-3">
                  <span>
                    Client : <strong className="text-gray-900 dark:text-gray-100">{checkout.clientName}</strong> ({checkout.companyName})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5" />
                    {checkout.eventDate}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {checkout.eventLocation}
                  </span>
                  <span>{checkout.detailsLabel}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-gray-100 dark:border-gray-800 text-xs">
              <div>
                <div className="text-gray-500 dark:text-gray-400">Montant devis / estimé</div>
                <div className="font-mono tabular-nums font-bold text-sm text-gray-900 dark:text-gray-100 mt-0.5">
                  {formatFcfa(checkout.totalAmountFcfa)}
                </div>
              </div>
              <div>
                <div className="text-gray-500 dark:text-gray-400">Acompte demandé</div>
                <div className="font-mono tabular-nums font-bold text-sm text-amber-700 dark:text-amber-300 mt-0.5">
                  {formatFcfa(checkout.depositRequiredFcfa)}
                </div>
              </div>
              <div>
                <div className="text-gray-500 dark:text-gray-400">Déjà réglé</div>
                <div className="font-mono tabular-nums font-bold text-sm text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatFcfa(checkout.depositPaidFcfa)}
                </div>
              </div>
              <div>
                <div className="text-gray-500 dark:text-gray-400">Reste à régler</div>
                <div className="font-mono tabular-nums font-bold text-sm text-gray-900 dark:text-gray-100 mt-0.5">
                  {formatFcfa(checkout.remainingDepositFcfa)}
                </div>
              </div>
            </div>
          </div>

          {/* Email received from Responsable */}
          {checkout.lastEmailSent && (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-amber-600" />
                  <span>{checkout.lastEmailSent.subject}</span>
                </div>
                <span className="text-gray-500 dark:text-gray-400">
                  Par {checkout.lastEmailSent.sentByName} · {formatDateTime(checkout.lastEmailSent.sentAt)}
                </span>
              </div>
              <p className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed border-t border-gray-200/70 dark:border-gray-800 pt-2">
                {checkout.lastEmailSent.body}
              </p>
            </div>
          )}

          {/* Client Reply + Deposit Payment Form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <MessageSquareReply className="w-4 h-4 text-blue-600" />
                <span>
                  {checkout.isDepositPaid
                    ? 'Envoyer ou compléter votre réponse au responsable'
                    : 'Répondre au mail de confirmation & Régler l’acompte'}
                </span>
              </h2>
              <span className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Sans connexion portail requise
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Votre adresse e-mail
              </label>
              <input
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="votre@email.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Votre réponse au mail de confirmation de demande de devis *
              </label>
              <textarea
                rows={4}
                required
                value={replyMessage}
                onChange={(e) => setReplyMessage(e.target.value)}
                placeholder="Confirmez votre accord, précisez vos instructions éventuelles et validez le règlement de l’acompte..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
            </div>

            {!checkout.isDepositPaid && checkout.depositRequiredFcfa > 0 && (
              <div className="space-y-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                <div>
                  <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Moyen de paiement de l’acompte
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                          paymentMethod === pm.id
                            ? 'border-gray-900 dark:border-gray-100 bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Montant de l’acompte versé (FCFA) *
                    </label>
                    <input
                      type="number"
                      required
                      min={checkout.remainingDepositFcfa}
                      max={Math.max(
                        checkout.remainingDepositFcfa,
                        checkout.totalAmountFcfa - checkout.depositPaidFcfa,
                      )}
                      value={amountFcfa}
                      onChange={(e) => setAmountFcfa(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono tabular-nums"
                    />
                    <div className="text-[11px] text-gray-500 mt-1 font-mono tabular-nums">
                      Minimum requis : {formatFcfa(checkout.remainingDepositFcfa)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Référence transaction (Wave / OM / Virement)
                    </label>
                    <input
                      type="text"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="Ex: WAVE-2026-9914 (auto si vide)"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {submitError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-[11px] text-gray-500 dark:text-gray-400">
                Vos accès Portail Client vous seront envoyés manuellement par le responsable après validation de ce paiement.
              </div>
              <button
                type="submit"
                disabled={submitting || !replyMessage.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-sm font-bold whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <CreditCard className="w-4 h-4" />
                {submitting
                  ? 'Traitement en cours...'
                  : checkout.isDepositPaid
                    ? 'Envoyer ma réponse'
                    : `Envoyer ma réponse & Payer ${formatFcfa(Number(amountFcfa) || checkout.remainingDepositFcfa)}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
