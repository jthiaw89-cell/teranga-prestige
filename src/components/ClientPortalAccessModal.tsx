import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Mail,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthSpace, ClientPortalAccessDispatch } from '../types';
import { buildAuthHeaders } from '../lib/authHeaders';

interface Props {
  access: ClientPortalAccessDispatch | null;
  onClose: () => void;
}

export interface ManualClientAccessTarget {
  sourceType: 'EVENT' | 'TRAINING' | 'CRM_QUOTE';
  sourceId: string;
  clientName: string;
  companyName: string;
  defaultEmail: string;
  phone?: string;
  quoteNumber: string;
  requestRef: string;
  offerTitle: string;
  amountFcfa: number;
  depositPaidFcfa?: number;
}

interface ManualModalProps {
  target: ManualClientAccessTarget | null;
  activeSpace?: AuthSpace;
  onClose: () => void;
  onCreated: (dispatch: ClientPortalAccessDispatch) => void;
}

export interface RecordClientDepositTarget {
  sourceKind: 'EVENT' | 'TRAINING';
  sourceId: string;
  reference: string;
  title: string;
  clientName: string;
  companyName: string;
  totalClientTtcFcfa: number;
  depositRequiredFcfa: number;
  depositPaidFcfa: number;
}

interface DepositModalProps {
  target: RecordClientDepositTarget | null;
  activeSpace?: AuthSpace;
  onClose: () => void;
  onRecorded: (payload: unknown) => void;
}

function formatFcfa(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

export const ClientPortalAccessModal: React.FC<Props> = ({ access, onClose }) => {
  const [copiedKey, setCopiedKey] = useState<'url' | 'email' | 'password' | 'all' | null>(null);

  if (!access) return null;

  const fullUrl =
    access.portalUrl.startsWith('http')
      ? access.portalUrl
      : `${window.location.origin}${access.portalUrl.startsWith('/') ? '' : '/'}${access.portalUrl}`;

  const passwordValue = access.manualPassword || access.generatedPassword || '';

  async function copyValue(value: string, key: 'url' | 'email' | 'password' | 'all') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // clipboard fallback ignored
    }
  }

  const fullMessage = [
    `Bonjour ${access.clientName},`,
    ``,
    `Suite au règlement de votre acompte pour « ${access.offerTitle} » (${access.quoteNumber} · ${formatFcfa(access.amountFcfa)}), vos accès au Portail Client TERANGA PRESTIGE sont désormais actifs :`,
    ``,
    `Lien du Portail Client : ${fullUrl}`,
    `Login (E-mail) : ${access.email}`,
    passwordValue
      ? `Mot de passe : ${passwordValue}`
      : `Utilisez votre mot de passe Portail Client personnel.`,
    ``,
    `Depuis votre espace client, vous pouvez suivre votre dossier en temps réel, consulter vos documents (devis, bon de commande, factures) et échanger sur votre canal tripartite.`,
  ].join('\n');

  const mailtoHref = `mailto:${encodeURIComponent(access.email)}?subject=${encodeURIComponent(
    `Vos accès Portail Client TERANGA PRESTIGE — ${access.quoteNumber}`,
  )}&body=${encodeURIComponent(fullMessage)}`;

  return (
    <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between gap-3 bg-emerald-50/70 dark:bg-emerald-950/30">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Accès Portail Client créés &amp; prêts à envoyer
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                {access.clientName} · {access.companyName} · {access.quoteNumber} ({formatFcfa(access.amountFcfa)})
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

        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
            Les accès du client ont été enregistrés suite au paiement de son acompte. Transmettez-lui son lien portail, son login et le mot de passe que vous avez défini.
          </p>

          <div className="space-y-2.5">
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-blue-600" />
                  Lien Portail Client
                </div>
                <div className="text-xs font-mono text-gray-900 dark:text-gray-100 truncate mt-1">
                  {fullUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue(fullUrl, 'url')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'url' ? 'Copié' : 'Copier'}
              </button>
            </div>

            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-indigo-600" />
                  Login (E-mail de connexion)
                </div>
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate mt-0.5">
                  {access.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue(access.email, 'email')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
              >
                {copiedKey === 'email' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'email' ? 'Copié' : 'Copier'}
              </button>
            </div>

            <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Mot de passe défini par le responsable
                </div>
                <div className="text-base font-mono font-bold text-gray-900 dark:text-gray-100 mt-0.5 tracking-wide">
                  {passwordValue || 'Mot de passe personnel conservé'}
                </div>
              </div>
              {passwordValue && (
                <button
                  type="button"
                  onClick={() => void copyValue(passwordValue, 'password')}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-gray-900 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50"
                >
                  {copiedKey === 'password' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'password' ? 'Copié' : 'Copier'}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyValue(fullMessage, 'all')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
              >
                {copiedKey === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'all' ? 'Message d’accès copié !' : 'Copier le message complet'}
              </button>
              <a
                href={mailtoHref}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
              >
                <Send className="w-3.5 h-3.5" />
                Envoyer par e-mail
              </a>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={access.portalUrl}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Tester
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Identifiants actifs immédiatement sur l’onglet Client du portail de connexion.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ManualClientAccessModal: React.FC<ManualModalProps> = ({
  target,
  activeSpace = 'intranet',
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!target) return;
    setName(target.clientName || '');
    setCompanyName(target.companyName || '');
    setLoginEmail(target.defaultEmail || '');
    setPassword('');
    setShowPassword(true);
    setError(null);
  }, [target]);

  if (!target) return null;

  const portalUrl = `${window.location.origin}/#/connexion?space=client`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    const cleanEmail = loginEmail.trim().toLowerCase();
    const cleanPass = password.trim();
    if (!cleanEmail || cleanEmail.length < 3) {
      setError('Veuillez saisir le login (e-mail) du client.');
      return;
    }
    if (cleanPass.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/client-portal/manual-access', {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          sourceType: target.sourceType,
          sourceId: target.sourceId,
          email: cleanEmail,
          password: cleanPass,
          name: name.trim() || target.clientName,
          companyName: companyName.trim() || target.companyName,
          phone: target.phone,
          quoteNumber: target.quoteNumber,
          requestRef: target.requestRef,
          offerTitle: target.offerTitle,
          amountFcfa: target.amountFcfa,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        clientPortalAccess?: ClientPortalAccessDispatch;
        error?: string;
      };
      if (!res.ok || !json.clientPortalAccess) {
        setError(json.error || 'Impossible de créer les accès du client.');
        return;
      }
      onCreated(json.clientPortalAccess);
    } catch {
      setError('Erreur réseau lors de la création des accès.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between gap-3 bg-indigo-50/70 dark:bg-indigo-950/30">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Créer &amp; envoyer les accès Portail Client
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                {target.quoteNumber} · {target.offerTitle}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Acompte client validé ({formatFcfa(target.depositPaidFcfa || target.amountFcfa)})
            </span>
            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
              {target.requestRef}
            </span>
          </div>

          <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-blue-600" />
                Lien Portail Client à transmettre
              </div>
              <div className="text-xs font-mono text-gray-900 dark:text-gray-100 truncate mt-1">
                {portalUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(portalUrl);
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 1800);
                } catch {
                  // ignore
                }
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Copié' : 'Copier'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Nom du client
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Entreprise / Organisation
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Login (E-mail de connexion client) *
            </label>
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="client@organisation.sn"
              className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Mot de passe créé manuellement (min. 6 caractères) *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Saisissez le mot de passe du client"
                className="w-full px-3 py-2 pr-10 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Masquer' : 'Afficher'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {submitting ? 'Création…' : 'Créer les accès & Envoyer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const RecordClientDepositModal: React.FC<DepositModalProps> = ({
  target,
  activeSpace = 'intranet',
  onClose,
  onRecorded,
}) => {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'MOBILE_MONEY' | 'VIREMENT' | 'ESPECES' | 'CHEQUE'>('MOBILE_MONEY');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const minRemaining = Math.max(1, target.depositRequiredFcfa - target.depositPaidFcfa);
    setAmount(String(minRemaining));
    setMethod('MOBILE_MONEY');
    setReference('');
    setError(null);
  }, [target]);

  if (!target) return null;

  const minRemaining = Math.max(1, target.depositRequiredFcfa - target.depositPaidFcfa);
  const maxRemaining = Math.max(minRemaining, target.totalClientTtcFcfa - target.depositPaidFcfa);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    const numAmount = Math.round(Number(amount || 0));
    if (!Number.isFinite(numAmount) || numAmount < minRemaining || numAmount > maxRemaining) {
      setError(
        `Le montant doit être compris entre ${formatFcfa(minRemaining)} et ${formatFcfa(maxRemaining)}.`,
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint =
        target.sourceKind === 'EVENT'
          ? `/api/organizer/provider-requests/${target.sourceId}/record-deposit`
          : `/api/training-manager/training-requests/${target.sourceId}/record-deposit`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          amount: numAmount,
          method,
          reference: reference.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Impossible d’enregistrer le paiement de l’acompte.');
        return;
      }
      onRecorded(json);
    } catch {
      setError('Erreur réseau lors de l’enregistrement.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between gap-3 bg-amber-50/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Enregistrer l’acompte client (50%)
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                {target.clientName} · {target.companyName} · {target.reference}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-gray-500">Total devis client :</span>
              <span className="font-bold font-mono">{formatFcfa(target.totalClientTtcFcfa)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Acompte 50% requis :</span>
              <span className="font-bold font-mono text-amber-700 dark:text-amber-300">
                {formatFcfa(target.depositRequiredFcfa)}
              </span>
            </div>
            {target.depositPaidFcfa > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Déjà encaissé :</span>
                <span className="font-bold font-mono text-emerald-700 dark:text-emerald-400">
                  {formatFcfa(target.depositPaidFcfa)}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Montant encaissé (FCFA) *
            </label>
            <input
              type="number"
              required
              min={minRemaining}
              max={maxRemaining}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Mode de règlement
              </label>
              <select
                value={method}
                onChange={(e) =>
                  setMethod(e.target.value as 'MOBILE_MONEY' | 'VIREMENT' | 'ESPECES' | 'CHEQUE')
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                <option value="MOBILE_MONEY">Wave / Orange Money</option>
                <option value="VIREMENT">Virement bancaire</option>
                <option value="ESPECES">Espèces</option>
                <option value="CHEQUE">Chèque</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Référence transaction
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Ex: WAVE-849201"
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
            </div>
          </div>

          <p className="text-[11px] text-gray-500">
            Une fois l’acompte confirmé, vous pourrez créer manuellement et envoyer les accès Portail Client au client, ouvrir le canal tripartite et démarrer l’exécution.
          </p>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {submitting ? 'Validation…' : 'Confirmer le paiement acompte'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
