import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  KeyRound,
  Lock,
  MessageSquare,
  PackageCheck,
  Paperclip,
  Percent,
  Radio,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  Unlock,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  downloadCommercialDocumentPdf,
  resolveActiveIssuerProfile,
  type CommercialDocType,
  type CommercialDocumentPdfInput,
} from '../lib/commercialDocumentPdf';
import { getApiBaseUrl, readApiJson } from '../lib/apiBase';
import { buildAuthHeaders, getSpaceToken } from '../lib/authHeaders';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import type {
  AuthSessionSummary,
  ChatFileAttachment,
  ClientDossier,
  ClientInvoiceDocument,
  ClientPortalOverviewPayload,
} from '../types';
import { MessageAttachmentList, PendingChatAttachments } from './ui/ChatAttachments';
import { CommercialDocumentSheet } from './ui/CommercialDocumentSheet';
import { TriPartyChannelPanel } from './TriPartyChannelPanel';

interface Props {
  session: AuthSessionSummary;
}

type PortalTab =
  | 'all'
  | 'deposits'
  | 'quotes'
  | 'orders'
  | 'deliveries'
  | 'unpaid_invoices'
  | 'paid_invoices'
  | 'account';

type PaymentMethod = 'WAVE' | 'ORANGE_MONEY' | 'VIREMENT' | 'CHEQUE' | 'ESPECES';

function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount || 0))} FCFA`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

const STAGE_BADGE_CLASS: Record<string, string> = {
  DEVIS_FINAL_CLIENT: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  DEVIS_ENVOYE: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  COMMANDE_CONFIRMEE: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
  VALIDEE_PLANIFIEE: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
  EN_COURS: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  LIVREE: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  LIVRAISON_CONFIRMEE: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800',
  FACTURE_EMISE: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  PAIEMENT_PARTIEL: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  PAYEE: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  REFUSEE: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
};

function buildClientCommercialDocument(
  docType: CommercialDocType,
  docNumber: string,
  dateStr: string,
  dossier: ClientDossier,
  rows: Array<{ label: string; details?: string; qty: number; unit: number; vat: number }>,
  totals: {
    ht: number;
    tva: number;
    ttc: number;
    vatRatePercent?: number;
    paid?: number;
    remaining?: number;
  },
  notes?: string,
): CommercialDocumentPdfInput {
  return {
    docType,
    docNumber,
    date: dateStr,
    dueLabel: docType === 'DEVIS' ? 'Validité :' : 'Échéance :',
    dueDateOrValidity: docType === 'DEVIS' ? '15 jours' : 'À réception',
    reference: dossier.reference,
    subject: dossier.title,
    client: {
      name: dossier.clientName,
      company: dossier.clientCompany,
      address: dossier.clientEmail,
      city: dossier.location || 'Dakar, Sénégal',
      email: dossier.clientEmail,
    },
    lines: rows.map((r) => ({
      label: r.label,
      details: r.details,
      quantity: r.qty,
      unitPriceHt: r.unit,
      totalHt: Math.round(r.qty * r.unit),
      vatRate: r.vat,
    })),
    totals,
    paymentTerms:
      docType === 'DEVIS'
        ? resolveActiveIssuerProfile().quotePaymentTerms
        : resolveActiveIssuerProfile().invoicePaymentTerms,
    notes,
  };
}

function generateClientPdf(
  docType: CommercialDocType,
  docNumber: string,
  dateStr: string,
  dossier: ClientDossier,
  rows: Array<{ label: string; details?: string; qty: number; unit: number; vat: number }>,
  totals: {
    ht: number;
    tva: number;
    ttc: number;
    vatRatePercent?: number;
    paid?: number;
    remaining?: number;
  },
  notes?: string,
) {
  const payload = buildClientCommercialDocument(
    docType,
    docNumber,
    dateStr,
    dossier,
    rows,
    totals,
    notes,
  );
  void downloadCommercialDocumentPdf(payload);
}

export const ClientPortalModule: React.FC<Props> = ({ session }) => {
  const [overview, setOverview] = useState<ClientPortalOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [lastLiveEvent, setLastLiveEvent] = useState<string>('');

  const [activeTab, setActiveTab] = useState<PortalTab>('all');
  const [depositStatusFilter, setDepositStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'PAID'>('ALL');
  const [depositKindFilter, setDepositKindFilter] = useState<'ALL' | 'EVENT' | 'TRAINING'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDossierId, setSelectedDossierId] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Interactive modals / inputs
  const [quoteActionModal, setQuoteActionModal] = useState<{
    dossier: ClientDossier;
    action: 'ACCEPT' | 'DECLINE' | 'REQUEST_REVISION';
  } | null>(null);
  const [quoteComment, setQuoteComment] = useState('');

  const [deliveryIssueModal, setDeliveryIssueModal] = useState<{
    docId: string;
    number: string;
  } | null>(null);
  const [deliveryFeedback, setDeliveryFeedback] = useState('');

  const [payModalInvoice, setPayModalInvoice] = useState<ClientInvoiceDocument | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('WAVE');
  const [payReference, setPayReference] = useState('');

  const [depositModalDossier, setDepositModalDossier] = useState<ClientDossier | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('WAVE');
  const [depositReference, setDepositReference] = useState('');

  const [messageInput, setMessageInput] = useState('');
  const [messageAttachments, setMessageAttachments] = useState<ChatFileAttachment[]>([]);
  const [copiedAccessId, setCopiedAccessId] = useState<string | null>(null);
  const [previewDocSheet, setPreviewDocSheet] = useState<CommercialDocumentPdfInput | null>(null);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const fetchOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await fetch('/api/client/overview', {
        headers: buildAuthHeaders('client', false),
        credentials: 'include',
      });
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de charger votre Portail Client.');
        return;
      }
      setOverview(parsed.data);
      setError('');
      setSelectedDossierId((prev) => {
        if (prev && parsed.data!.dossiers.some((d) => d.id === prev)) return prev;
        return parsed.data!.dossiers[0]?.id || '';
      });
    } catch {
      setError('Connexion au Portail Client interrompue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview, session.userId]);

  // Real-time SSE tracking
  useEffect(() => {
    const token = getSpaceToken('client') || '';
    const base = getApiBaseUrl();
    const qs = new URLSearchParams({ space: 'client' });
    if (token) qs.set('token', token);
    const streamUrl = `${base}/api/client/stream?${qs.toString()}`;
    let source: EventSource | null = null;
    try {
      source = new EventSource(streamUrl, { withCredentials: true });
      source.addEventListener('connected', () => {
        setLiveConnected(true);
      });
      source.addEventListener('client_update', (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent).data) as {
            eventType?: string;
            message?: string;
          };
          setLastLiveEvent(payload.message || payload.eventType || 'Mise à jour en direct');
        } catch {
          setLastLiveEvent('Mise à jour en direct');
        }
        void fetchOverview(true);
      });
      source.onerror = () => {
        setLiveConnected(false);
      };
    } catch {
      setLiveConnected(false);
    }
    return () => {
      source?.close();
    };
  }, [fetchOverview]);

  const filteredDossiers = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.dossiers.filter((d) => {
      if (activeTab === 'quotes' && !d.quote) return false;
      if (activeTab === 'orders' && !d.purchaseOrder) return false;
      if (activeTab === 'deliveries' && !d.deliveryNote) return false;
      if (
        activeTab === 'unpaid_invoices' &&
        !d.invoices.some((i) => i.status === 'UNPAID' || i.status === 'PARTIAL')
      ) {
        return false;
      }
      if (activeTab === 'paid_invoices' && !d.invoices.some((i) => i.status === 'PAID')) {
        return false;
      }
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.reference.toLowerCase().includes(q) ||
        d.stageLabel.toLowerCase().includes(q) ||
        (d.quote?.quoteNumber.toLowerCase().includes(q) ?? false) ||
        (d.purchaseOrder?.number.toLowerCase().includes(q) ?? false) ||
        (d.deliveryNote?.number.toLowerCase().includes(q) ?? false) ||
        d.invoices.some((i) => i.number.toLowerCase().includes(q))
      );
    });
  }, [overview, activeTab, searchQuery]);

  const activeDossier = useMemo(() => {
    if (filteredDossiers.length === 0) return null;
    return filteredDossiers.find((d) => d.id === selectedDossierId) || filteredDossiers[0];
  }, [filteredDossiers, selectedDossierId]);

  const allUnpaidInvoices = useMemo(() => {
    if (!overview) return [];
    return overview.dossiers.flatMap((d) =>
      d.invoices
        .filter((i) => i.status !== 'PAID')
        .map((inv) => ({ dossier: d, invoice: inv })),
    );
  }, [overview]);

  const allPaidInvoices = useMemo(() => {
    if (!overview) return [];
    return overview.dossiers.flatMap((d) =>
      d.invoices
        .filter((i) => i.status === 'PAID')
        .map((inv) => ({ dossier: d, invoice: inv })),
    );
  }, [overview]);

  const depositTracking = useMemo(() => {
    const dossiers = overview?.dossiers || [];
    const items = dossiers
      .filter(
        (d) =>
          (d.sourceKind === 'EVENT' ||
            d.sourceKind === 'TRAINING' ||
            (d.depositRequiredFcfa || 0) > 0) &&
          d.stage !== 'REFUSEE' &&
          (d.amountTtcFcfa > 0 || (d.depositRequiredFcfa || 0) > 0),
      )
      .map((d) => {
        const totalTtcFcfa = Math.max(0, Math.round(d.amountTtcFcfa || 0));
        const requiredFcfa = Math.max(
          0,
          Math.round(d.depositRequiredFcfa || Math.round(totalTtcFcfa * 0.5)),
        );
        const invoicePaidSum = d.invoices.reduce((s, inv) => s + (inv.totalPaidFcfa || 0), 0);
        const paidFcfa = Math.max(0, Math.round(d.depositPaidFcfa || invoicePaidSum));
        const paidTowardDepositFcfa = Math.min(requiredFcfa, paidFcfa);
        const remainingDepositFcfa = Math.max(0, requiredFcfa - paidFcfa);
        const isPaid =
          Boolean(d.isDepositPaid) || (requiredFcfa > 0 && paidFcfa >= requiredFcfa);
        const statusCategory: 'PAID' | 'PARTIAL' | 'PENDING' = isPaid
          ? 'PAID'
          : paidFcfa > 0
          ? 'PARTIAL'
          : 'PENDING';
        const progressPct =
          requiredFcfa > 0 ? Math.min(100, Math.round((paidFcfa / requiredFcfa) * 100)) : 100;
        const globalCoveragePct =
          totalTtcFcfa > 0 ? Math.min(100, Math.round((paidFcfa / totalTtcFcfa) * 100)) : 0;
        const payments = d.invoices.flatMap((inv) =>
          inv.payments.map((p) => ({
            ...p,
            invoiceNumber: inv.number,
          })),
        );
        return {
          dossier: d,
          totalTtcFcfa,
          requiredFcfa,
          paidFcfa,
          paidTowardDepositFcfa,
          remainingDepositFcfa,
          isPaid,
          statusCategory,
          progressPct,
          globalCoveragePct,
          payments,
        };
      });

    const totalRequiredFcfa = items.reduce((s, it) => s + it.requiredFcfa, 0);
    const totalPaidTowardDepositsFcfa = items.reduce(
      (s, it) => s + it.paidTowardDepositFcfa,
      0,
    );
    const totalPaidGrossFcfa = items.reduce((s, it) => s + it.paidFcfa, 0);
    const remainingRequiredFcfa = items.reduce((s, it) => s + it.remainingDepositFcfa, 0);
    const paidCount = items.filter((it) => it.statusCategory === 'PAID').length;
    const partialCount = items.filter((it) => it.statusCategory === 'PARTIAL').length;
    const pendingCount = items.filter((it) => it.statusCategory === 'PENDING').length;
    const blockedCount = items.filter((it) => !it.isPaid).length;
    const overallDepositPct =
      totalRequiredFcfa > 0
        ? Math.min(100, Math.round((totalPaidTowardDepositsFcfa / totalRequiredFcfa) * 100))
        : 100;

    return {
      items,
      eligibleCount: items.length,
      paidCount,
      partialCount,
      pendingCount,
      blockedCount,
      totalRequiredFcfa,
      totalPaidTowardDepositsFcfa,
      totalPaidGrossFcfa,
      remainingRequiredFcfa,
      overallDepositPct,
    };
  }, [overview]);

  const filteredDepositItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return depositTracking.items.filter((it) => {
      if (depositStatusFilter !== 'ALL' && it.statusCategory !== depositStatusFilter) {
        return false;
      }
      if (depositKindFilter !== 'ALL' && it.dossier.sourceKind !== depositKindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        it.dossier.title.toLowerCase().includes(q) ||
        it.dossier.reference.toLowerCase().includes(q) ||
        it.dossier.category.toLowerCase().includes(q) ||
        (it.dossier.quote?.quoteNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [depositTracking.items, depositStatusFilter, depositKindFilter, searchQuery]);

  async function handleQuoteDecisionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quoteActionModal) return;
    const { dossier, action } = quoteActionModal;
    setBusyKey(`quote-${dossier.id}`);
    setError('');
    setNotice('');
    try {
      const res = await fetch(
        `/api/client/dossiers/${dossier.sourceKind}/${encodeURIComponent(dossier.sourceId)}/quote-response`,
        {
          method: 'POST',
          headers: buildAuthHeaders('client', true),
          credentials: 'include',
          body: JSON.stringify({ action, comment: quoteComment }),
        },
      );
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Impossible d’enregistrer votre décision sur le devis.');
        return;
      }
      setOverview(parsed.data);
      setQuoteActionModal(null);
      setQuoteComment('');
      setNotice(
        action === 'ACCEPT'
          ? `Devis ${dossier.quote?.quoteNumber || dossier.reference} accepté ! Votre Bon de commande a été généré automatiquement.`
          : action === 'REQUEST_REVISION'
          ? 'Votre demande de révision a été transmise à votre conseiller Teranex.'
          : 'Votre refus du devis a bien été enregistré.',
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirmDelivery(
    docId: string,
    status: 'CONFIRMED_BY_CLIENT' | 'ISSUE_REPORTED',
    feedback?: string,
  ) {
    setBusyKey(`deliv-${docId}`);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/client/deliveries/${encodeURIComponent(docId)}/confirm`, {
        method: 'POST',
        headers: buildAuthHeaders('client', true),
        credentials: 'include',
        body: JSON.stringify({ status, feedback }),
      });
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de mettre à jour le bon de livraison.');
        return;
      }
      setOverview(parsed.data);
      setDeliveryIssueModal(null);
      setDeliveryFeedback('');
      setNotice(
        status === 'CONFIRMED_BY_CLIENT'
          ? 'Réception confirmée ! Votre facture est disponible dans votre espace Facturation.'
          : 'Votre réserve sur la livraison a été signalée à l’équipe logistique.',
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePayInvoiceSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payModalInvoice) return;
    const numeric = Number(payAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError('Veuillez saisir un montant valide supérieur à 0 FCFA.');
      return;
    }
    setBusyKey(`pay-${payModalInvoice.id}`);
    setError('');
    setNotice('');
    try {
      const apiMethod =
        payMethod === 'WAVE' || payMethod === 'ORANGE_MONEY' ? 'MOBILE_MONEY' : payMethod;
      const providerTag =
        payMethod === 'WAVE' || payMethod === 'ORANGE_MONEY' ? payMethod : undefined;
      const res = await fetch(`/api/client/invoices/${encodeURIComponent(payModalInvoice.id)}/pay`, {
        method: 'POST',
        headers: buildAuthHeaders('client', true),
        credentials: 'include',
        body: JSON.stringify({
          amount: numeric,
          method: apiMethod,
          providerTag,
          reference: payReference.trim() || undefined,
        }),
      });
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Échec de l’enregistrement du paiement.');
        return;
      }
      setOverview(parsed.data);
      setPayModalInvoice(null);
      setPayAmount('');
      setPayReference('');
      setNotice(`Paiement de ${formatFcfa(numeric)} enregistré sur la facture ${payModalInvoice.number} et comptabilisé.`);
    } finally {
      setBusyKey(null);
    }
  }

  function openDepositModal(dossier: ClientDossier) {
    const req = Math.max(0, Math.round(dossier.depositRequiredFcfa || dossier.amountTtcFcfa * 0.5));
    const paid = Math.max(0, Math.round(dossier.depositPaidFcfa || 0));
    const remaining = Math.max(0, req - paid);
    setDepositModalDossier(dossier);
    setDepositAmount(String(remaining > 0 ? remaining : req));
    setDepositMethod('WAVE');
    setDepositReference('');
  }

  async function handlePayDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositModalDossier) return;
    const numeric = Number(depositAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError('Veuillez saisir un montant d’acompte valide supérieur à 0 FCFA.');
      return;
    }
    setBusyKey(`deposit-${depositModalDossier.id}`);
    setError('');
    setNotice('');
    try {
      const apiMethod =
        depositMethod === 'WAVE' || depositMethod === 'ORANGE_MONEY' ? 'MOBILE_MONEY' : depositMethod;
      const providerTag =
        depositMethod === 'WAVE' || depositMethod === 'ORANGE_MONEY' ? depositMethod : undefined;
      const res = await fetch(
        `/api/client/dossiers/${depositModalDossier.sourceKind}/${encodeURIComponent(
          depositModalDossier.sourceId,
        )}/pay-deposit`,
        {
          method: 'POST',
          headers: buildAuthHeaders('client', true),
          credentials: 'include',
          body: JSON.stringify({
            amount: numeric,
            method: apiMethod,
            providerTag,
            reference: depositReference.trim() || undefined,
          }),
        },
      );
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Impossible d’enregistrer le paiement de l’acompte 50%.');
        return;
      }
      setOverview(parsed.data);
      setDepositModalDossier(null);
      setDepositAmount('');
      setDepositReference('');
      setNotice(
        `Acompte de ${formatFcfa(numeric)} réglé et comptabilisé en SYSCOHADA. Le responsable peut désormais démarrer la mission et ouvrir votre canal tripartite.`,
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleClientFilesPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files;
    e.target.value = '';
    const { files, error: readErr } = await readChatFilesFromInput(picked, messageAttachments.length);
    if (readErr) setError(readErr);
    if (files.length > 0) {
      setMessageAttachments((prev) => [...prev, ...files]);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDossier || (!messageInput.trim() && messageAttachments.length === 0)) return;
    setBusyKey(`msg-${activeDossier.id}`);
    setError('');
    try {
      const res = await fetch(
        `/api/client/dossiers/${activeDossier.sourceKind}/${encodeURIComponent(activeDossier.sourceId)}/messages`,
        {
          method: 'POST',
          headers: buildAuthHeaders('client', true),
          credentials: 'include',
          body: JSON.stringify({
            content: messageInput.trim(),
            attachments: messageAttachments.length > 0 ? messageAttachments : undefined,
          }),
        },
      );
      const parsed = await readApiJson<ClientPortalOverviewPayload & { error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
        setError(parsed.data?.error || 'Impossible d’envoyer le message.');
        return;
      }
      setOverview(parsed.data);
      setMessageInput('');
      setMessageAttachments([]);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleMarkNotificationsRead() {
    setBusyKey('notif-read');
    try {
      const res = await fetch('/api/client/notifications/read', {
        method: 'POST',
        headers: buildAuthHeaders('client', true),
        credentials: 'include',
      });
      const parsed = await readApiJson<ClientPortalOverviewPayload>(res);
      if (res.ok && parsed.data) {
        setOverview(parsed.data);
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmation du mot de passe ne correspond pas.');
      return;
    }
    setBusyKey('pwd-update');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/client/account/password', {
        method: 'POST',
        headers: buildAuthHeaders('client', true),
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const parsed = await readApiJson<{ ok?: boolean; message?: string; error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid) {
        setError(parsed.data?.error || 'Impossible de modifier le mot de passe.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(parsed.data?.message || 'Mot de passe mis à jour avec succès.');
    } finally {
      setBusyKey(null);
    }
  }

  function openPayModal(inv: ClientInvoiceDocument) {
    setPayModalInvoice(inv);
    setPayAmount(String(Math.max(0, inv.remainingFcfa)));
    setPayMethod('WAVE');
    setPayReference(`PAY-${inv.number}-${String(Date.now()).slice(-4)}`);
  }

  if (loading && !overview) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement de votre Portail Client Teranex…
      </div>
    );
  }

  const kpis = overview?.kpis || {
    totalDossiers: 0,
    pendingQuotesCount: 0,
    activeOrdersCount: 0,
    deliveriesToConfirmCount: 0,
    unpaidInvoicesCount: 0,
    unpaidTotalFcfa: 0,
    paidInvoicesCount: 0,
    paidTotalFcfa: 0,
  };

  const unreadCount = (overview?.notifications || []).filter((n) => !n.read).length;

  const isCommercialDocTab =
    activeTab === 'quotes' || activeTab === 'orders' || activeTab === 'deliveries';
  const isInvoiceTab = activeTab === 'unpaid_invoices' || activeTab === 'paid_invoices';

  const priorityActions: Array<{
    key: string;
    label: string;
    detail: string;
    tone: string;
    onClick: () => void;
  }> = [];
  if (kpis.pendingQuotesCount > 0) {
    priorityActions.push({
      key: 'quotes',
      label: `${kpis.pendingQuotesCount} devis à valider`,
      detail: 'Décision attendue',
      tone: 'text-blue-700 dark:text-blue-300',
      onClick: () => setActiveTab('quotes'),
    });
  }
  if (depositTracking.blockedCount > 0) {
    priorityActions.push({
      key: 'deposits',
      label: `${depositTracking.blockedCount} acompte(s) 50%`,
      detail: formatFcfa(depositTracking.remainingRequiredFcfa),
      tone: 'text-amber-700 dark:text-amber-300',
      onClick: () => setActiveTab('deposits'),
    });
  }
  if (kpis.deliveriesToConfirmCount > 0) {
    priorityActions.push({
      key: 'deliveries',
      label: `${kpis.deliveriesToConfirmCount} livraison(s) à confirmer`,
      detail: 'Réception BL',
      tone: 'text-indigo-700 dark:text-indigo-300',
      onClick: () => setActiveTab('deliveries'),
    });
  }
  if (kpis.unpaidInvoicesCount > 0) {
    priorityActions.push({
      key: 'invoices',
      label: `${kpis.unpaidInvoicesCount} facture(s) à régler`,
      detail: formatFcfa(kpis.unpaidTotalFcfa),
      tone: 'text-rose-700 dark:text-rose-300',
      onClick: () => setActiveTab('unpaid_invoices'),
    });
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 truncate">
            Portail Client — {overview?.client.companyName || session.organizationName}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-gray-700 dark:text-gray-300">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveConnected ? 'bg-emerald-500' : 'bg-gray-400'
                }`}
              />
              {liveConnected ? 'Suivi temps réel actif' : 'Synchronisation manuelle'}
            </span>
            <span>·</span>
            <span>Devis, commandes, livraisons et règlements en ligne</span>
            {lastLiveEvent && (
              <>
                <span>·</span>
                <span>MàJ {lastLiveEvent}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('account')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-900 whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5 text-amber-600" />
            Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchOverview(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clean 4-Metric Summary Strip */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 dark:divide-gray-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setActiveTab('quotes')}
          className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span>Devis en attente</span>
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
            {kpis.pendingQuotesCount}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            Sur {kpis.totalDossiers} dossier(s) suivi(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('deposits')}
          className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span>Acomptes 50% ({depositTracking.paidCount}/{depositTracking.eligibleCount})</span>
            <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
            {formatFcfa(depositTracking.remainingRequiredFcfa)}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {depositTracking.blockedCount > 0
              ? `${depositTracking.blockedCount} prestation(s) à débloquer`
              : 'Tous les acomptes requis réglés'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span>Commandes &amp; Livraisons</span>
            <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
            {kpis.activeOrdersCount}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {kpis.deliveriesToConfirmCount} livraison(s) à confirmer
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveTab(kpis.unpaidInvoicesCount > 0 ? 'unpaid_invoices' : 'paid_invoices')
          }
          className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span>
              {kpis.unpaidInvoicesCount > 0
                ? `Factures à régler (${kpis.unpaidInvoicesCount})`
                : `Factures payées (${kpis.paidInvoicesCount})`}
            </span>
            <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
            {formatFcfa(
              kpis.unpaidInvoicesCount > 0 ? kpis.unpaidTotalFcfa : kpis.paidTotalFcfa,
            )}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            Déjà réglé : {formatFcfa(kpis.paidTotalFcfa)} ({kpis.paidInvoicesCount})
          </div>
        </button>
      </div>

      {/* Priority Action Queue (only when actions pending) */}
      {priorityActions.length > 0 && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>À traiter en priorité</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {priorityActions.slice(0, 3).map((act) => (
              <button
                key={act.key}
                type="button"
                onClick={act.onClick}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs transition whitespace-nowrap"
              >
                <span className={`font-semibold ${act.tone}`}>{act.label}</span>
                <span className="text-gray-400">·</span>
                <span className="text-gray-600 dark:text-gray-300 tabular-nums">{act.detail}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Simplified 5-Tab Navigation + Contextual Sub-filters + Search */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Dossiers ({overview?.dossiers.length || 0})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('deposits')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'deposits'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              <span>Acomptes 50% ({depositTracking.eligibleCount})</span>
              {depositTracking.blockedCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    activeTab === 'deposits'
                      ? 'bg-amber-400 text-gray-950'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                  }`}
                >
                  {depositTracking.blockedCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isCommercialDocTab) setActiveTab('quotes');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                isCommercialDocTab
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Documents commerciaux
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isInvoiceTab) {
                  setActiveTab(allUnpaidInvoices.length > 0 ? 'unpaid_invoices' : 'paid_invoices');
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                isInvoiceTab
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              <span>Factures ({allUnpaidInvoices.length + allPaidInvoices.length})</span>
              {allUnpaidInvoices.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    isInvoiceTab
                      ? 'bg-amber-400 text-gray-950'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                  }`}
                >
                  {allUnpaidInvoices.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'account'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Mon compte &amp; Accès
            </button>
          </div>

          {activeTab !== 'account' && (
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher devis, BC, BL, facture…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-900 dark:text-gray-100"
              />
            </div>
          )}
        </div>

        {isCommercialDocTab && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100 dark:border-gray-800">
            {(
              [
                { id: 'quotes', label: 'Devis' },
                { id: 'orders', label: 'Bons de commande' },
                { id: 'deliveries', label: 'Bons de livraison' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setActiveTab(sub.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  activeTab === sub.id
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}

        {isInvoiceTab && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setActiveTab('unpaid_invoices')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                activeTab === 'unpaid_invoices'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              À payer ({allUnpaidInvoices.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('paid_invoices')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                activeTab === 'paid_invoices'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Payées ({allPaidInvoices.length})
            </button>
          </div>
        )}
      </div>

      {/* Dedicated 50% Deposit Tracking Dashboard */}
      {activeTab === 'deposits' && overview && (
        <div className="space-y-5">
          {/* Header & Rules Explanation */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-amber-600" />
                  <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                    Tableau de bord de suivi des acomptes (50%)
                  </h3>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                  Suivez en temps réel l&apos;état d&apos;avancement de vos paiements d&apos;acomptes de 50 % requis avant le démarrage des prestations événementielles et des formations. Chaque règlement valide automatiquement votre échéancier SYSCOHADA et débloque le démarrage ainsi que l&apos;ouverture de votre canal tripartite.
                </p>
              </div>

              <div className="text-right">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Avancement global des acomptes
                </div>
                <div className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-0.5">
                  {depositTracking.overallDepositPct}%
                </div>
              </div>
            </div>

            {/* Global Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    depositTracking.overallDepositPct >= 100
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${depositTracking.overallDepositPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
                <span>
                  Versé sur acomptes :{' '}
                  <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatFcfa(depositTracking.totalPaidTowardDepositsFcfa)}
                  </strong>
                </span>
                <span>
                  Total requis (50 %) :{' '}
                  <strong className="font-mono tabular-nums text-gray-900 dark:text-gray-100">
                    {formatFcfa(depositTracking.totalRequiredFcfa)}
                  </strong>
                </span>
              </div>
            </div>

            {/* 4 Deposit KPI Breakdown Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>Acomptes requis (50%)</span>
                  <Percent className="w-3.5 h-3.5 text-blue-600" />
                </div>
                <div className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
                  {formatFcfa(depositTracking.totalRequiredFcfa)}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  Sur {depositTracking.eligibleCount} prestation(s) suivie(s)
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20">
                <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                  <span>Déjà versé</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200 mt-1">
                  {formatFcfa(depositTracking.totalPaidGrossFcfa)}
                </div>
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400 mt-0.5">
                  {depositTracking.paidCount} acompte(s) soldé(s)
                </div>
              </div>

              <div
                className={`p-3.5 rounded-xl border ${
                  depositTracking.remainingRequiredFcfa > 0
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/25'
                    : 'border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-amber-800 dark:text-amber-300 font-semibold">
                  <span>Reste requis avant démarrage</span>
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                </div>
                <div className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
                  {formatFcfa(depositTracking.remainingRequiredFcfa)}
                </div>
                <div className="text-[11px] text-amber-800/90 dark:text-amber-300 mt-0.5">
                  {depositTracking.pendingCount} en attente · {depositTracking.partialCount} partiel(s)
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>Démarrages débloqués</span>
                  <Unlock className="w-3.5 h-3.5 text-indigo-600" />
                </div>
                <div className="text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
                  {depositTracking.paidCount} / {depositTracking.eligibleCount}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {depositTracking.blockedCount === 0
                    ? 'Toutes vos prestations sont débloquées'
                    : `${depositTracking.blockedCount} prestation(s) en attente`}
                </div>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: `Tous (${depositTracking.eligibleCount})` },
                    { id: 'PENDING', label: `En attente (${depositTracking.pendingCount})` },
                    { id: 'PARTIAL', label: `Partiels (${depositTracking.partialCount})` },
                    { id: 'PAID', label: `Réglés ✓ (${depositTracking.paidCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDepositStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      depositStatusFilter === f.id
                        ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 border-gray-900 dark:border-gray-100'
                        : 'bg-white dark:bg-gray-950 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:bg-gray-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Toutes catégories' },
                    { id: 'EVENT', label: 'Événementiel' },
                    { id: 'TRAINING', label: 'Formations' },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setDepositKindFilter(k.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      depositKindFilter === k.id
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                        : 'bg-white dark:bg-gray-950 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Per-Prestation Deposit Tracking Cards */}
          {filteredDepositItems.length === 0 ? (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-10 text-center text-xs text-gray-500">
              Aucune prestation ou formation soumise à l&apos;acompte de 50 % ne correspond à vos filtres actuels.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredDepositItems.map((item) => {
                const d = item.dossier;
                const partnerRoleLabel =
                  d.sourceKind === 'EVENT' ? 'Prestataire' : 'Formateur';
                return (
                  <div
                    key={d.id}
                    className={`bg-white dark:bg-gray-900 border rounded-2xl p-5 space-y-4 transition ${
                      item.isPaid
                        ? 'border-emerald-200 dark:border-emerald-800/70'
                        : 'border-amber-300 dark:border-amber-700/80'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-300">
                            {d.reference}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                            {d.sourceKind === 'EVENT' ? 'Événementiel' : 'Formation'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              STAGE_BADGE_CLASS[d.stage] ||
                              'bg-gray-100 text-gray-700 border-gray-200'
                            }`}
                          >
                            {d.stageLabel}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                              item.statusCategory === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : item.statusCategory === 'PARTIAL'
                                ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            {item.statusCategory === 'PAID' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Acompte 50% réglé ✓ · Démarrage autorisé
                              </>
                            ) : item.statusCategory === 'PARTIAL' ? (
                              <>
                                <Clock className="w-3 h-3" />
                                Acompte partiel · Complément requis
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" />
                                Paiement 50% requis avant démarrage
                              </>
                            )}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-gray-900 dark:text-gray-100">
                          {d.title}
                        </h4>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                          {d.scheduledDate && (
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays className="w-3.5 h-3.5" />
                              Date prévue : {formatDate(d.scheduledDate)}
                            </span>
                          )}
                          {d.location && <span>· {d.location}</span>}
                          {d.managerName && <span>· Responsable : {d.managerName}</span>}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isPaid && (
                          <button
                            type="button"
                            onClick={() => openDepositModal(d)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold shadow-xs"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Payer l&apos;acompte ({formatFcfa(item.remainingDepositFcfa)})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDossierId(d.id);
                            setActiveTab('all');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          Détails dossier
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Financial Breakdown & Progress */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs">
                      <div>
                        <div className="text-[11px] text-gray-500">Total TTC prestation</div>
                        <div className="font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-0.5">
                          {formatFcfa(item.totalTtcFcfa)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-gray-500">Acompte requis (50%)</div>
                        <div className="font-bold tabular-nums text-blue-700 dark:text-blue-300 mt-0.5">
                          {formatFcfa(item.requiredFcfa)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-gray-500">Montant déjà versé</div>
                        <div className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatFcfa(item.paidFcfa)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-gray-500">Solde acompte restant</div>
                        <div
                          className={`font-bold tabular-nums mt-0.5 ${
                            item.remainingDepositFcfa > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {item.remainingDepositFcfa > 0
                            ? formatFcfa(item.remainingDepositFcfa)
                            : '0 FCFA (Soldé)'}
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar toward 50% milestone */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-gray-600 dark:text-gray-300">
                          Progression de l&apos;acompte requis ({item.progressPct}%)
                        </span>
                        <span className="font-mono tabular-nums text-gray-500">
                          Couverture du devis total : {item.globalCoveragePct}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            item.isPaid ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${item.progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Startup & Tri-Party Gate Indicators + Payment History */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100 dark:border-gray-800 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            item.isPaid
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {item.isPaid ? (
                            <Unlock className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          Démarrage :{' '}
                          {item.isPaid
                            ? 'Autorisé ✓'
                            : 'Bloqué en attente du paiement de 50%'}
                        </span>
                        <span className="text-gray-300 dark:text-gray-700">|</span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            d.triPartyChannelId
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : item.isPaid
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          Canal Client · Resp. · {partnerRoleLabel} :{' '}
                          {d.triPartyChannelId
                            ? 'Ouvert et actif ✓'
                            : item.isPaid
                            ? 'Débloqué (prêt à ouvrir)'
                            : 'Verrouillé avant acompte'}
                        </span>
                      </div>

                      {d.depositPaidAt && (
                        <span className="text-[11px] text-gray-500">
                          Validé le {formatDateTime(d.depositPaidAt)}
                        </span>
                      )}
                    </div>

                    {item.payments.length > 0 && (
                      <div className="p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/15 border border-emerald-200/70 dark:border-emerald-900/50 space-y-1">
                        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                          Règlements enregistrés ({item.payments.length}) :
                        </div>
                        {item.payments.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-700 dark:text-gray-300"
                          >
                            <span>
                              {formatDate(p.date)} · {p.method} · Facture{' '}
                              <span className="font-mono">{p.invoiceNumber}</span> · Réf.{' '}
                              <span className="font-mono">{p.reference}</span>
                            </span>
                            <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatFcfa(p.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dedicated Paid / Unpaid Invoice Summary View when on invoice tabs */}
      {(activeTab === 'unpaid_invoices' || activeTab === 'paid_invoices') && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              {activeTab === 'unpaid_invoices'
                ? 'Factures impayées & Soldes à régler'
                : 'Factures réglées & Quittances'}
            </h3>
            <span className="text-xs text-gray-500">
              {(activeTab === 'unpaid_invoices' ? allUnpaidInvoices : allPaidInvoices).length} document(s)
            </span>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {(activeTab === 'unpaid_invoices' ? allUnpaidInvoices : allPaidInvoices).length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">
                {activeTab === 'unpaid_invoices'
                  ? 'Aucune facture impayée en attente.'
                  : 'Aucune facture payée enregistrée pour le moment.'}
              </div>
            ) : (
              (activeTab === 'unpaid_invoices' ? allUnpaidInvoices : allPaidInvoices).map(
                ({ dossier, invoice }) => (
                  <div
                    key={invoice.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-gray-50/70 dark:hover:bg-gray-800/40"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-gray-900 dark:text-gray-100 font-mono">
                          {invoice.number}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            invoice.status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : invoice.status === 'PARTIAL'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {invoice.status === 'PAID'
                            ? 'Payée'
                            : invoice.status === 'PARTIAL'
                            ? 'Paiement partiel'
                            : 'Impayée'}
                        </span>
                        <span className="text-xs text-gray-500">{formatDate(invoice.date)}</span>
                      </div>
                      <div className="text-xs text-gray-700 dark:text-gray-300 truncate">
                        {dossier.title} ({dossier.reference})
                      </div>
                    </div>

                    <div className="flex items-center gap-4 flex-wrap">
                      <div className="text-right">
                        <div className="text-sm font-bold tabular-nums text-gray-900 dark:text-gray-100">
                          {formatFcfa(invoice.totalTtcFcfa)}
                        </div>
                        <div className="text-[11px] tabular-nums text-gray-500">
                          Payé : {formatFcfa(invoice.totalPaidFcfa)} · Reste : {formatFcfa(invoice.remainingFcfa)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDossierId(dossier.id);
                            setActiveTab('all');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                          Voir dossier
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDocSheet(
                              buildClientCommercialDocument(
                                'FACTURE',
                                invoice.number,
                                invoice.date,
                                dossier,
                                invoice.lines.map((l) => ({
                                  label: l.label,
                                  qty: l.quantity,
                                  unit: l.unitPrice,
                                  vat: l.vatRate,
                                })),
                                {
                                  ht: invoice.totalHtFcfa,
                                  tva: invoice.totalTvaFcfa,
                                  ttc: invoice.totalTtcFcfa,
                                  paid: invoice.totalPaidFcfa,
                                  remaining: invoice.remainingFcfa,
                                },
                                invoice.notes,
                              ),
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Aperçu
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            generateClientPdf(
                              'FACTURE',
                              invoice.number,
                              invoice.date,
                              dossier,
                              invoice.lines.map((l) => ({
                                label: l.label,
                                qty: l.quantity,
                                unit: l.unitPrice,
                                vat: l.vatRate,
                              })),
                              {
                                ht: invoice.totalHtFcfa,
                                tva: invoice.totalTvaFcfa,
                                ttc: invoice.totalTtcFcfa,
                                paid: invoice.totalPaidFcfa,
                                remaining: invoice.remainingFcfa,
                              },
                              invoice.notes,
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        {invoice.status !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(invoice)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Payer maintenant
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ),
              )
            )}
          </div>
        </div>
      )}

      {/* Account, Received Credentials & Notifications View */}
      {activeTab === 'account' && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Notifications &amp; Envois de devis reçus
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Historique de vos notifications et accès Portail Client transmis par votre responsable après règlement de votre acompte.
                  </p>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={busyKey === 'notif-read'}
                    onClick={() => void handleMarkNotificationsRead()}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                  >
                    Tout marquer comme lu
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {overview.notifications.length === 0 ? (
                  <p className="text-xs text-gray-500 py-4 text-center">Aucune notification client.</p>
                ) : (
                  overview.notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-3.5 rounded-xl border ${
                        n.read
                          ? 'bg-gray-50/60 dark:bg-gray-950 border-gray-200 dark:border-gray-800'
                          : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                          {n.title}
                        </span>
                        <span className="text-[11px] text-gray-500">{formatDateTime(n.createdAt)}</span>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">{n.message}</p>
                    </div>
                  ))
                )}
              </div>

              {overview.accessDispatches.length > 0 && (
                <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Accès Portail Client transmis par le responsable
                  </h4>
                  {overview.accessDispatches.map((disp) => {
                    const pwd = disp.manualPassword || disp.generatedPassword;
                    return (
                    <div
                      key={disp.id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="text-xs space-y-0.5">
                        <div className="font-bold text-gray-900 dark:text-gray-100">
                          Devis {disp.quoteNumber} · {formatFcfa(disp.amountFcfa)}
                        </div>
                        <div className="text-gray-500">
                          Lien : <span className="font-mono">{disp.portalUrl}</span> · Login : {disp.email}
                        </div>
                        {pwd && (
                          <div className="text-emerald-700 dark:text-emerald-300 font-mono">
                            Mot de passe attribué : {pwd}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            `Portail Client: ${disp.portalUrl} | Login: ${disp.email}${
                              pwd ? ` | Mot de passe: ${pwd}` : ''
                            }`,
                          );
                          setCopiedAccessId(disp.id);
                          window.setTimeout(() => setCopiedAccessId(null), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold"
                      >
                        {copiedAccessId === disp.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedAccessId === disp.id ? 'Copié' : 'Copier'}
                      </button>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Mon profil &amp; Sécurité du mot de passe
                  </h3>
                  <p className="text-xs text-gray-500">
                    {overview.client.name} · {overview.client.email}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-500">Organisation :</span>
                  <span className="font-semibold text-gray-900 dark:text-gray-100">
                    {overview.client.companyName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Téléphone :</span>
                  <span className="font-semibold text-gray-900 dark:text-gray-100">
                    {overview.client.phone || 'Non renseigné'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Mot de passe personnel :</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {overview.client.hasCustomPassword ? 'Configuré' : 'Mot de passe provisoire actif'}
                  </span>
                </div>
              </div>

              <form onSubmit={(e) => void handleUpdatePassword(e)} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Mot de passe actuel (remis par votre responsable)
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Nouveau mot de passe (min. 6 caractères)
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Confirmer le nouveau mot de passe
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyKey === 'pwd-update'}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Mettre à jour mon mot de passe
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace (Dossiers List + Detailed Real-Time Dossier Cockpit) */}
      {activeTab !== 'account' && activeTab !== 'deposits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Dossiers List */}
          <div className="lg:col-span-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Mes demandes &amp; commandes ({filteredDossiers.length})
              </span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-[760px] overflow-y-auto">
              {filteredDossiers.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-500">
                  Aucun dossier ne correspond à ce filtre.
                </div>
              ) : (
                filteredDossiers.map((dossier) => {
                  const isSelected = activeDossier?.id === dossier.id;
                  const unpaidCount = dossier.invoices.filter((i) => i.status !== 'PAID').length;
                  return (
                    <button
                      key={dossier.id}
                      type="button"
                      onClick={() => setSelectedDossierId(dossier.id)}
                      className={`w-full text-left p-4 transition space-y-2 ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-500/30'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-mono font-bold text-gray-900 dark:text-gray-100">
                          {dossier.reference}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            STAGE_BADGE_CLASS[dossier.stage] ||
                            'bg-gray-100 text-gray-700 border-gray-200'
                          }`}
                        >
                          {dossier.stageLabel}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 line-clamp-2">
                        {dossier.title}
                      </div>
                      <div className="flex items-center justify-between text-xs text-gray-500">
                        <span>{dossier.category}</span>
                        <span className="font-bold tabular-nums text-gray-900 dark:text-gray-100">
                          {formatFcfa(dossier.amountTtcFcfa)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-medium text-gray-500">
                        {dossier.quote && <span>Devis {dossier.quote.quoteNumber}</span>}
                        {dossier.purchaseOrder && <span>· BC {dossier.purchaseOrder.number}</span>}
                        {dossier.deliveryNote && <span>· BL {dossier.deliveryNote.number}</span>}
                        {unpaidCount > 0 && (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            · {unpaidCount} facture(s) à payer
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Full Dossier Cockpit */}
          <div className="lg:col-span-8 space-y-5">
            {!activeDossier ? (
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-10 text-center text-sm text-gray-500">
                Sélectionnez un dossier à gauche pour voir son devis, son bon de commande, son bon de livraison, ses factures et son suivi en temps réel.
              </div>
            ) : (
              <>
                {/* Dossier Summary Header + Real-time Timeline */}
                <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-300">
                          {activeDossier.reference}
                        </span>
                        <span className="text-xs text-gray-400">·</span>
                        <span className="text-xs text-gray-500">{activeDossier.category}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            STAGE_BADGE_CLASS[activeDossier.stage] ||
                            'bg-gray-100 text-gray-700 border-gray-200'
                          }`}
                        >
                          {activeDossier.stageLabel}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mt-1">
                        {activeDossier.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 mt-1.5">
                        {activeDossier.scheduledDate && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5" />
                            Date prévue : {formatDate(activeDossier.scheduledDate)}
                          </span>
                        )}
                        {activeDossier.location && <span>Lieu : {activeDossier.location}</span>}
                        {activeDossier.managerName && <span>Conseiller : {activeDossier.managerName}</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-wider font-semibold text-gray-400">
                        Montant total dossier
                      </div>
                      <div className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                        {formatFcfa(activeDossier.amountTtcFcfa)}
                      </div>
                    </div>
                  </div>

                  {/* Live Order Stepper */}
                  <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-blue-600" />
                        Suivi en temps réel de votre commande
                      </span>
                      <span className="text-[11px] text-gray-400">
                        Mis à jour : {formatDateTime(activeDossier.updatedAt)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {activeDossier.timeline.map((step, idx) => (
                        <div
                          key={step.key}
                          className={`p-3 rounded-xl border ${
                            step.status === 'DONE'
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                              : step.status === 'CURRENT'
                              ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-700'
                              : 'bg-gray-50/70 dark:bg-gray-950 border-gray-200 dark:border-gray-800 opacity-75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                              Étape {idx + 1}
                            </span>
                            {step.status === 'DONE' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : step.status === 'CURRENT' ? (
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs font-bold text-gray-900 dark:text-gray-100 mt-1">
                            {step.label}
                          </div>
                          <div className="text-[11px] text-gray-600 dark:text-gray-400 mt-1 leading-snug">
                            {step.description}
                          </div>
                          {step.timestamp && (
                            <div className="text-[10px] text-gray-400 mt-1.5">
                              {formatDateTime(step.timestamp)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Acompte 50% obligatoire avant démarrage */}
                {(activeDossier.sourceKind === 'EVENT' || activeDossier.sourceKind === 'TRAINING') &&
                  activeDossier.amountTtcFcfa > 0 &&
                  activeDossier.stage !== 'REFUSEE' &&
                  (activeDossier.depositRequiredFcfa || 0) > 0 && (
                    <div
                      className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
                        activeDossier.isDepositPaid
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20'
                          : 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/25'
                      }`}
                    >
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeDossier.isDepositPaid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          )}
                          <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                            {activeDossier.isDepositPaid
                              ? 'Acompte de 50% réglé ✓ — Démarrage autorisé'
                              : 'Acompte obligatoire de 50% avant démarrage'}
                          </h4>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-300">
                          {activeDossier.isDepositPaid ? (
                            <>
                              Acompte reçu :{' '}
                              <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                {formatFcfa(activeDossier.depositPaidFcfa || 0)}
                              </strong>{' '}
                              (requis : {formatFcfa(activeDossier.depositRequiredFcfa || 0)}).
                              {activeDossier.depositPaidAt
                                ? ` Réglé le ${formatDateTime(activeDossier.depositPaidAt)}.`
                                : ''}{' '}
                              {activeDossier.triPartyChannelId
                                ? 'Votre canal de discussion tripartite est actif ci-dessous.'
                                : 'Le responsable peut désormais démarrer et ouvrir le canal de discussion tripartite.'}
                            </>
                          ) : (
                            <>
                              Montant requis (50% du devis TTC) :{' '}
                              <strong className="font-mono tabular-nums text-amber-900 dark:text-amber-200">
                                {formatFcfa(activeDossier.depositRequiredFcfa || 0)}
                              </strong>
                              {(activeDossier.depositPaidFcfa || 0) > 0 && (
                                <> · Déjà versé : {formatFcfa(activeDossier.depositPaidFcfa || 0)}</>
                              )}
                              . Le paiement de cet acompte de 50% est requis avant le démarrage de la{' '}
                              {activeDossier.sourceKind === 'EVENT' ? 'prestation' : 'formation'} et
                              l’ouverture du canal Client · Responsable ·{' '}
                              {activeDossier.sourceKind === 'EVENT' ? 'Prestataire' : 'Formateur'}.
                            </>
                          )}
                        </p>
                      </div>

                      {!activeDossier.isDepositPaid && (
                        <button
                          type="button"
                          onClick={() => openDepositModal(activeDossier)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold shadow-xs shrink-0"
                        >
                          <CreditCard className="w-4 h-4" />
                          Régler l&apos;acompte de 50% (
                          {formatFcfa(
                            Math.max(
                              0,
                              (activeDossier.depositRequiredFcfa || 0) -
                                (activeDossier.depositPaidFcfa || 0),
                            ),
                          )}
                          )
                        </button>
                      )}
                    </div>
                  )}

                {/* 1. Devis Card */}
                {activeDossier.quote && (
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <div>
                          <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                            Devis {activeDossier.quote.quoteNumber}
                          </h4>
                          <p className="text-xs text-gray-500">
                            Émis le {formatDate(activeDossier.quote.issuedAt)}
                            {activeDossier.managerName ? ` · par ${activeDossier.managerName}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const q = activeDossier.quote!;
                            setPreviewDocSheet(
                              buildClientCommercialDocument(
                                'DEVIS',
                                q.quoteNumber,
                                q.issuedAt || activeDossier.createdAt,
                                activeDossier,
                                q.items.map((it) => ({
                                  label: it.label,
                                  details: it.details,
                                  qty: it.quantity,
                                  unit: it.unitPriceFcfa,
                                  vat: it.vatRate || 0,
                                })),
                                {
                                  ht: q.totalHtFcfa,
                                  tva: q.totalTvaFcfa,
                                  ttc: q.totalTtcFcfa,
                                  vatRatePercent: q.taxRatePercent,
                                },
                                q.notes,
                              ),
                            );
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Aperçu modèle
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const q = activeDossier.quote!;
                            generateClientPdf(
                              'DEVIS',
                              q.quoteNumber,
                              q.issuedAt || activeDossier.createdAt,
                              activeDossier,
                              q.items.map((it) => ({
                                label: it.label,
                                details: it.details,
                                qty: it.quantity,
                                unit: it.unitPriceFcfa,
                                vat: it.vatRate || 0,
                              })),
                              {
                                ht: q.totalHtFcfa,
                                tva: q.totalTvaFcfa,
                                ttc: q.totalTtcFcfa,
                                vatRatePercent: q.taxRatePercent,
                              },
                              q.notes,
                            );
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Télécharger Devis PDF
                        </button>

                        {!activeDossier.purchaseOrder &&
                          activeDossier.quote.status !== 'DECLINED' &&
                          activeDossier.quote.status !== 'CONVERTED' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteActionModal({ dossier: activeDossier, action: 'REQUEST_REVISION' })
                                }
                                className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              >
                                Demander révision
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteActionModal({ dossier: activeDossier, action: 'DECLINE' })
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Refuser
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteActionModal({ dossier: activeDossier, action: 'ACCEPT' })
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Accepter &amp; Générer Bon de commande
                              </button>
                            </>
                          )}
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-50 dark:bg-gray-950 text-gray-500">
                          <tr>
                            <th className="text-left px-3 py-2 font-semibold">Prestation / Désignation</th>
                            <th className="text-right px-3 py-2 font-semibold">Qté</th>
                            <th className="text-right px-3 py-2 font-semibold">PU</th>
                            <th className="text-right px-3 py-2 font-semibold">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {activeDossier.quote.items.map((it) => (
                            <tr key={it.id}>
                              <td className="px-3 py-2 text-gray-900 dark:text-gray-100">
                                <div className="font-medium">{it.label}</div>
                                {it.details && <div className="text-[11px] text-gray-500">{it.details}</div>}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{formatFcfa(it.unitPriceFcfa)}</td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                                {formatFcfa(it.totalFcfa)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-gray-50/70 dark:bg-gray-950 font-semibold">
                          {(activeDossier.quote.totalTvaFcfa > 0 || activeDossier.quote.extraFeesFcfa) && (
                            <tr>
                              <td colSpan={3} className="px-3 py-1.5 text-right text-gray-500 dark:text-gray-400">
                                Sous-total HT
                              </td>
                              <td className="px-3 py-1.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                                {formatFcfa(activeDossier.quote.totalHtFcfa)}
                              </td>
                            </tr>
                          )}
                          {activeDossier.quote.totalTvaFcfa > 0 && (
                            <tr>
                              <td colSpan={3} className="px-3 py-1.5 text-right text-blue-700 dark:text-blue-300">
                                Taxes / TVA
                                {activeDossier.quote.taxRatePercent
                                  ? ` (${activeDossier.quote.taxRatePercent}%)`
                                  : ''}
                              </td>
                              <td className="px-3 py-1.5 text-right tabular-nums text-blue-700 dark:text-blue-300">
                                + {formatFcfa(activeDossier.quote.totalTvaFcfa)}
                              </td>
                            </tr>
                          )}
                          <tr>
                            <td colSpan={3} className="px-3 py-2 text-right text-gray-600 dark:text-gray-400">
                              Total TTC du devis
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-gray-900 dark:text-gray-100">
                              {formatFcfa(activeDossier.quote.totalTtcFcfa)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {activeDossier.quote.notes && (
                      <p className="text-xs text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-950 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
                        {activeDossier.quote.notes}
                      </p>
                    )}
                  </div>
                )}

                {/* 2. Bon de Commande & 3. Bon de Livraison Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Bon de Commande */}
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileCheck2 className="w-4 h-4 text-indigo-600" />
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                          Bon de commande
                        </h4>
                      </div>
                      {activeDossier.purchaseOrder && (
                        <button
                          type="button"
                          onClick={() => {
                            const po = activeDossier.purchaseOrder!;
                            const poHt = po.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
                            const poTva = po.lines.reduce(
                              (s, l) => s + l.quantity * l.unitPrice * (l.vatRate / 100),
                              0,
                            );
                            generateClientPdf(
                              'BON DE COMMANDE',
                              po.number,
                              po.date,
                              activeDossier,
                              po.lines.map((l) => ({
                                label: l.label,
                                qty: l.quantity,
                                unit: l.unitPrice,
                                vat: l.vatRate,
                              })),
                              {
                                ht: poHt,
                                tva: poTva,
                                ttc: po.totalTtcFcfa,
                              },
                              po.notes,
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-[11px] font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>
                      )}
                    </div>

                    {!activeDossier.purchaseOrder ? (
                      <p className="text-xs text-gray-500 py-3">
                        Le bon de commande sera généré automatiquement dès que vous aurez validé le devis ci-dessus.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                            {activeDossier.purchaseOrder.number}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                            Confirmé
                          </span>
                        </div>
                        <div className="text-gray-500">
                          Émis le {formatDate(activeDossier.purchaseOrder.date)} · Total :{' '}
                          <span className="font-bold text-gray-900 dark:text-gray-100 tabular-nums">
                            {formatFcfa(activeDossier.purchaseOrder.totalTtcFcfa)}
                          </span>
                        </div>
                        {activeDossier.purchaseOrder.notes && (
                          <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-[11px] text-gray-600 dark:text-gray-400">
                            {activeDossier.purchaseOrder.notes}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bon de Livraison */}
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <PackageCheck className="w-4 h-4 text-teal-600" />
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                          Bon de livraison
                        </h4>
                      </div>
                      {activeDossier.deliveryNote && (
                        <button
                          type="button"
                          onClick={() => {
                            const bl = activeDossier.deliveryNote!;
                            const blRows = bl.lines.map((l) => {
                              const matchedPoLine = activeDossier.purchaseOrder?.lines.find(
                                (pl) => pl.label === l.label,
                              );
                              const unit = matchedPoLine?.unitPrice || 0;
                              const vat = matchedPoLine?.vatRate || 0;
                              const qty = l.deliveredQuantity || l.quantity;
                              return {
                                label: l.label,
                                qty,
                                unit,
                                vat,
                              };
                            });
                            const blHt = blRows.reduce((s, r) => s + r.qty * r.unit, 0);
                            const blTva = blRows.reduce((s, r) => s + r.qty * r.unit * (r.vat / 100), 0);
                            generateClientPdf(
                              'BON DE LIVRAISON',
                              bl.number,
                              bl.date,
                              activeDossier,
                              blRows,
                              {
                                ht: blHt,
                                tva: blTva,
                                ttc: blHt + blTva,
                              },
                              bl.notes,
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-[11px] font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>
                      )}
                    </div>

                    {!activeDossier.deliveryNote ? (
                      <p className="text-xs text-gray-500 py-3">
                        Aucun bon de livraison émis pour le moment. Vous recevrez une mise à jour en direct dès l’expédition.
                      </p>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                            {activeDossier.deliveryNote.number}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              activeDossier.deliveryNote.status === 'CONFIRMED_BY_CLIENT'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : activeDossier.deliveryNote.status === 'ISSUE_REPORTED'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {activeDossier.deliveryNote.status === 'CONFIRMED_BY_CLIENT'
                              ? 'Réception confirmée'
                              : activeDossier.deliveryNote.status === 'ISSUE_REPORTED'
                              ? 'Réserve signalée'
                              : 'En attente de votre confirmation'}
                          </span>
                        </div>
                        <div className="text-gray-500">
                          Date BL : {formatDate(activeDossier.deliveryNote.date)}
                        </div>
                        {activeDossier.deliveryNote.clientFeedback && (
                          <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-[11px]">
                            Note client : {activeDossier.deliveryNote.clientFeedback}
                          </div>
                        )}
                        {activeDossier.deliveryNote.status !== 'CONFIRMED_BY_CLIENT' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={busyKey === `deliv-${activeDossier.deliveryNote.id}`}
                              onClick={() =>
                                void handleConfirmDelivery(
                                  activeDossier.deliveryNote!.id,
                                  'CONFIRMED_BY_CLIENT',
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              Confirmer réception
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeliveryIssueModal({
                                  docId: activeDossier.deliveryNote!.id,
                                  number: activeDossier.deliveryNote!.number,
                                })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Signaler réserve
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Factures (Payées & Impayées) */}
                <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-emerald-600" />
                      <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                        Factures liées ({activeDossier.invoices.length})
                      </h4>
                    </div>
                  </div>

                  {activeDossier.invoices.length === 0 ? (
                    <p className="text-xs text-gray-500">
                      Aucune facture émise sur ce dossier pour le moment. La facture est émise dès validation du bon de livraison ou de la prestation.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {activeDossier.invoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold font-mono text-gray-900 dark:text-gray-100">
                                  {inv.number}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                    inv.status === 'PAID'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : inv.status === 'PARTIAL'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {inv.status === 'PAID'
                                    ? 'Facture payée'
                                    : inv.status === 'PARTIAL'
                                    ? 'Partiellement payée'
                                    : 'Facture impayée'}
                                </span>
                                <span className="text-xs text-gray-500">Émise le {formatDate(inv.date)}</span>
                              </div>
                              <div className="text-xs text-gray-600 dark:text-gray-400">
                                Total TTC : <span className="font-bold tabular-nums">{formatFcfa(inv.totalTtcFcfa)}</span> · Payé :{' '}
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {formatFcfa(inv.totalPaidFcfa)}
                                </span>{' '}
                                · Reste dû :{' '}
                                <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                                  {formatFcfa(inv.remainingFcfa)}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDocSheet(
                                    buildClientCommercialDocument(
                                      'FACTURE',
                                      inv.number,
                                      inv.date,
                                      activeDossier,
                                      inv.lines.map((l) => ({
                                        label: l.label,
                                        qty: l.quantity,
                                        unit: l.unitPrice,
                                        vat: l.vatRate,
                                      })),
                                      {
                                        ht: inv.totalHtFcfa,
                                        tva: inv.totalTvaFcfa,
                                        ttc: inv.totalTtcFcfa,
                                        paid: inv.totalPaidFcfa,
                                        remaining: inv.remainingFcfa,
                                      },
                                      inv.notes,
                                    ),
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Aperçu
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  generateClientPdf(
                                    'FACTURE',
                                    inv.number,
                                    inv.date,
                                    activeDossier,
                                    inv.lines.map((l) => ({
                                      label: l.label,
                                      qty: l.quantity,
                                      unit: l.unitPrice,
                                      vat: l.vatRate,
                                    })),
                                    {
                                      ht: inv.totalHtFcfa,
                                      tva: inv.totalTvaFcfa,
                                      ttc: inv.totalTtcFcfa,
                                      paid: inv.totalPaidFcfa,
                                      remaining: inv.remainingFcfa,
                                    },
                                    inv.notes,
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Facture PDF
                              </button>

                              {inv.status !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(inv)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  Payer en ligne
                                </button>
                              )}
                            </div>
                          </div>

                          {inv.payments.length > 0 && (
                            <div className="pt-2 border-t border-gray-200/70 dark:border-gray-800 space-y-1">
                              <div className="text-[11px] font-semibold text-gray-500">
                                Historique des règlements :
                              </div>
                              {inv.payments.map((p) => (
                                <div
                                  key={p.id}
                                  className="flex items-center justify-between text-xs text-gray-700 dark:text-gray-300"
                                >
                                  <span>
                                    {formatDate(p.date)} · {p.method} · Réf. <span className="font-mono">{p.reference}</span>
                                  </span>
                                  <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                                    {formatFcfa(p.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4b. Canal de discussion tripartite (Client · Responsable · Prestataire/Formateur) */}
                {activeDossier.triPartyChannelId && (
                  <TriPartyChannelPanel
                    authSpace="client"
                    initialChannelId={activeDossier.triPartyChannelId}
                    compact
                  />
                )}

                {/* 5. Messagerie directe du dossier */}
                <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-blue-600" />
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      Échanges en direct avec votre équipe Teranex
                    </h4>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {activeDossier.messages.length === 0 ? (
                      <p className="text-xs text-gray-500 py-2">
                        Aucun message pour le moment. Posez une question ou envoyez une précision logistique ci-dessous.
                      </p>
                    ) : (
                      activeDossier.messages.map((msg) => (
                        <div
                          key={msg.id}
                          className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-900 dark:text-gray-100">
                              {msg.senderName} <span className="font-normal text-gray-500">· {msg.senderRole}</span>
                            </span>
                            <span className="text-[11px] text-gray-400">{formatDateTime(msg.createdAt)}</span>
                          </div>
                          <p className="text-gray-700 dark:text-gray-300 mt-1">{msg.content}</p>
                          <MessageAttachmentList attachments={msg.attachments} />
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2 pt-1">
                    <PendingChatAttachments
                      attachments={messageAttachments}
                      onRemove={(id) =>
                        setMessageAttachments((prev) => prev.filter((f) => f.id !== id))
                      }
                    />
                    <div className="flex items-center gap-2">
                      <label
                        title="Joindre un fichier (PDF, Excel, PowerPoint, Word, PNG, JPG, TXT…)"
                        className="cursor-pointer p-2 rounded-xl border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 shrink-0"
                      >
                        <Paperclip className="w-4 h-4" />
                        <input
                          type="file"
                          multiple
                          accept={DIRECT_CHAT_FILE_ACCEPT}
                          onChange={(e) => void handleClientFilesPick(e)}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={messageInput}
                        onChange={(e) => setMessageInput(e.target.value)}
                        placeholder="Écrire un message à votre conseiller ou chef de projet…"
                        className="flex-1 px-3.5 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
                      />
                      <button
                        type="submit"
                        disabled={
                          busyKey === `msg-${activeDossier.id}` ||
                          (!messageInput.trim() && messageAttachments.length === 0)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Envoyer
                      </button>
                    </div>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Quote Decision Modal */}
      {quoteActionModal && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleQuoteDecisionSubmit(e)}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                {quoteActionModal.action === 'ACCEPT'
                  ? 'Accepter le devis & Générer le Bon de commande'
                  : quoteActionModal.action === 'REQUEST_REVISION'
                  ? 'Demander une révision du devis'
                  : 'Refuser le devis'}
              </h3>
              <button
                type="button"
                onClick={() => setQuoteActionModal(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              Dossier : <span className="font-semibold">{quoteActionModal.dossier.reference}</span> —{' '}
              {formatFcfa(quoteActionModal.dossier.quote?.totalTtcFcfa || quoteActionModal.dossier.amountTtcFcfa)}
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                {quoteActionModal.action === 'ACCEPT'
                  ? 'Instructions ou référence interne (optionnel)'
                  : 'Précisez votre demande ou motif'}
              </label>
              <textarea
                rows={3}
                required={quoteActionModal.action !== 'ACCEPT'}
                value={quoteComment}
                onChange={(e) => setQuoteComment(e.target.value)}
                placeholder="Ex. Validé pour livraison le lundi matin à Dakar Plateau…"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteActionModal(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyKey === `quote-${quoteActionModal.dossier.id}`}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                  quoteActionModal.action === 'ACCEPT'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : quoteActionModal.action === 'REQUEST_REVISION'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                Confirmer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delivery Issue Modal */}
      {deliveryIssueModal && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Signaler une réserve sur {deliveryIssueModal.number}
              </h3>
              <button
                type="button"
                onClick={() => setDeliveryIssueModal(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={deliveryFeedback}
              onChange={(e) => setDeliveryFeedback(e.target.value)}
              placeholder="Décrivez l’écart constaté lors de la livraison…"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliveryIssueModal(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!deliveryFeedback.trim() || busyKey === `deliv-${deliveryIssueModal.docId}`}
                onClick={() =>
                  void handleConfirmDelivery(
                    deliveryIssueModal.docId,
                    'ISSUE_REPORTED',
                    deliveryFeedback.trim(),
                  )
                }
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Envoyer la réserve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Online Invoice Payment Modal */}
      {payModalInvoice && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handlePayInvoiceSubmit(e)}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Règlement facture {payModalInvoice.number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPayModalInvoice(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs flex justify-between">
              <span className="text-gray-500">Solde restant dû :</span>
              <span className="font-bold tabular-nums text-gray-900 dark:text-gray-100">
                {formatFcfa(payModalInvoice.remainingFcfa)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Mode de paiement
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
              >
                <option value="WAVE">Wave Sénégal</option>
                <option value="ORANGE_MONEY">Orange Money</option>
                <option value="VIREMENT">Virement bancaire</option>
                <option value="CHEQUE">Chèque certifié</option>
                <option value="ESPECES">Espèces / Caisse</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Montant à régler (FCFA)
              </label>
              <input
                type="number"
                min={1}
                max={payModalInvoice.remainingFcfa}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Référence transaction
              </label>
              <input
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Ex. WV-2026-9841"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl font-mono"
              />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Règlement immédiatement synchronisé en comptabilité SYSCOHADA.</span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModalInvoice(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyKey === `pay-${payModalInvoice.id}`}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Confirmer le paiement
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 50% Deposit Payment Modal */}
      {depositModalDossier && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handlePayDepositSubmit(e)}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Acompte de 50% avant démarrage — {depositModalDossier.reference}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDepositModalDossier(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-600 dark:text-gray-300">Total TTC du dossier :</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatFcfa(depositModalDossier.amountTtcFcfa)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600 dark:text-gray-300">Acompte minimum requis (50%) :</span>
                <span className="font-mono font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {formatFcfa(depositModalDossier.depositRequiredFcfa || 0)}
                </span>
              </div>
              {(depositModalDossier.depositPaidFcfa || 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-300">Déjà réglé :</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatFcfa(depositModalDossier.depositPaidFcfa || 0)}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Mode de paiement
              </label>
              <select
                value={depositMethod}
                onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
              >
                <option value="WAVE">Wave Sénégal</option>
                <option value="ORANGE_MONEY">Orange Money</option>
                <option value="VIREMENT">Virement bancaire</option>
                <option value="CHEQUE">Chèque certifié</option>
                <option value="ESPECES">Espèces / Caisse</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Montant de l&apos;acompte (FCFA)
              </label>
              <input
                type="number"
                min={Math.max(
                  1,
                  (depositModalDossier.depositRequiredFcfa || 0) -
                    (depositModalDossier.depositPaidFcfa || 0),
                )}
                max={Math.max(
                  depositModalDossier.amountTtcFcfa - (depositModalDossier.depositPaidFcfa || 0),
                  depositModalDossier.depositRequiredFcfa || depositModalDossier.amountTtcFcfa,
                )}
                required
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Référence transaction
              </label>
              <input
                type="text"
                value={depositReference}
                onChange={(e) => setDepositReference(e.target.value)}
                placeholder="Ex. ACP-WV-2026-001"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl font-mono"
              />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Débloque le démarrage immédiat et le canal Client · Responsable ·{' '}
                {depositModalDossier.sourceKind === 'EVENT' ? 'Prestataire' : 'Formateur'}.
              </span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDepositModalDossier(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyKey === `deposit-${depositModalDossier.id}`}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold disabled:opacity-50"
              >
                Payer l&apos;acompte 50%
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Official Document Preview Modal (TERANGA PRESTIGE / T-AGENCY CONNECT SASU) */}
      {previewDocSheet && (
        <div className="fixed inset-0 z-50 bg-gray-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-3xl w-full max-h-[92vh] overflow-y-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Aperçu officiel — {previewDocSheet.docType} {previewDocSheet.docNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewDocSheet(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <CommercialDocumentSheet document={previewDocSheet} />
          </div>
        </div>
      )}
    </div>
  );
};
