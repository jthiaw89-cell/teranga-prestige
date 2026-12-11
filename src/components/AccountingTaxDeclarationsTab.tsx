import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Landmark,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ChatFileAttachment,
  TaxDeclarationRecord,
  TaxDeclarationsOverviewPayload,
  TaxDeclarationStatus,
  TaxDeclarationType,
  TaxPaymentMethod,
  TaxRegimeCode,
} from '../types';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import { exportTaxDeclarationPdf } from '../lib/taxDeclarationPdf';
import { MessageAttachmentList } from './ui/ChatAttachments';

interface AccountingTaxDeclarationsTabProps {
  authHeaders: Record<string, string>;
  userRole: 'OWNER' | 'ACCOUNTANT' | 'READ_ONLY';
  organizationName: string;
  onAccountingEntriesChanged: () => void | Promise<void>;
  onJumpToEntry?: (entryNumber: string) => void;
}

type FiscalSubView = 'declarations' | 'calendar' | 'synthesis';

const TYPE_LABELS: Record<TaxDeclarationType, string> = {
  TVA_MENSUELLE: 'TVA mensuelle (18%)',
  VRS_SALAIRES: 'VRS — Retenues salaires (IR, TRIMF, CFCE)',
  BRS_PRESTATAIRES: 'BRS — Retenue 5% prestataires',
  IS_IMF_ACOMPTE: 'Acompte IS (30%) / IMF (0,5%)',
  LIASSE_FISCALE_SYSCOHADA: 'Liasse fiscale annuelle SYSCOHADA',
};

const TYPE_SHORT_LABELS: Record<TaxDeclarationType, string> = {
  TVA_MENSUELLE: 'TVA 18%',
  VRS_SALAIRES: 'VRS Salaires',
  BRS_PRESTATAIRES: 'BRS 5%',
  IS_IMF_ACOMPTE: 'Acompte IS / IMF',
  LIASSE_FISCALE_SYSCOHADA: 'Liasse SYSCOHADA',
};

const STATUS_LABELS: Record<TaxDeclarationStatus, string> = {
  BROUILLON: 'Brouillon',
  A_VALIDER: 'À valider',
  DEPOSEE_DGID: 'Déposée DGID',
  PAYEE: 'Acquittée',
};

const STATUS_TEXT_CLASS: Record<TaxDeclarationStatus, string> = {
  BROUILLON: 'text-gray-600 dark:text-gray-400',
  A_VALIDER: 'text-amber-700 dark:text-amber-400',
  DEPOSEE_DGID: 'text-blue-700 dark:text-blue-400',
  PAYEE: 'text-emerald-700 dark:text-emerald-400',
};

const STATUS_DOT_CLASS: Record<TaxDeclarationStatus, string> = {
  BROUILLON: 'bg-gray-400',
  A_VALIDER: 'bg-amber-500',
  DEPOSEE_DGID: 'bg-blue-600',
  PAYEE: 'bg-emerald-600',
};

const REGIME_LABELS: Record<TaxRegimeCode, string> = {
  REEL_NORMAL: 'Réel Normal (SYSCOHADA complet)',
  REEL_SIMPLIFIE: 'Réel Simplifié',
  CGU: 'Contribution Globale Unique (CGU)',
};

const PAYMENT_METHOD_LABELS: Record<TaxPaymentMethod, string> = {
  VIREMENT_E_TAX: 'Virement bancaire E-Tax / DGID',
  CHEQUE_TRESOR: 'Chèque certifié Trésor Public',
  MOBILE_MONEY_TRESOR: 'Télépaiement Mobile Trésor',
  COMPENSATION_CREDIT: 'Compensation crédit antérieur',
};

function formatAmount(n: number): string {
  return new Intl.NumberFormat('fr-FR')
    .format(Math.round(n || 0))
    .replace(/[\u00A0\u202F]/g, ' ');
}

function formatFcfa(n: number): string {
  return `${formatAmount(n)} FCFA`;
}

function defaultPeriodForType(type: TaxDeclarationType): string {
  if (type === 'IS_IMF_ACOMPTE') return '2026-Q2';
  if (type === 'LIASSE_FISCALE_SYSCOHADA') return '2026';
  return '2026-11';
}

export const AccountingTaxDeclarationsTab: React.FC<AccountingTaxDeclarationsTabProps> = ({
  authHeaders,
  userRole,
  organizationName,
  onAccountingEntriesChanged,
  onJumpToEntry,
}) => {
  const isReadOnly = userRole === 'READ_ONLY';

  const [overview, setOverview] = useState<TaxDeclarationsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [subView, setSubView] = useState<FiscalSubView>('declarations');
  const [selectedId, setSelectedId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Tax profile editor
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [profileNinea, setProfileNinea] = useState('');
  const [profileCofi, setProfileCofi] = useState('');
  const [profileTaxOffice, setProfileTaxOffice] = useState('');
  const [profileRegime, setProfileRegime] = useState<TaxRegimeCode>('REEL_NORMAL');

  // New declaration calculator
  const [showComputeForm, setShowComputeForm] = useState(false);
  const [calcType, setCalcType] = useState<TaxDeclarationType>('TVA_MENSUELLE');
  const [calcPeriod, setCalcPeriod] = useState('2026-11');
  const [calcAdjustments, setCalcAdjustments] = useState('0');
  const [calcNotes, setCalcNotes] = useState('');

  // Inspector edit state
  const [editAdjustments, setEditAdjustments] = useState('0');
  const [editPriorCredit, setEditPriorCredit] = useState('0');
  const [editNotes, setEditNotes] = useState('');

  // Filing & payment controls
  const [fileReceiptNumber, setFileReceiptNumber] = useState('');
  const [fileEntryDate, setFileEntryDate] = useState('2026-12-04');
  const [postLiquidationEntry, setPostLiquidationEntry] = useState(true);

  const [payMethod, setPayMethod] = useState<TaxPaymentMethod>('VIREMENT_E_TAX');
  const [payReceiptNumber, setPayReceiptNumber] = useState('');
  const [payDate, setPayDate] = useState('2026-12-04');
  const [postPaymentEntry, setPostPaymentEntry] = useState(true);

  const fetchFiscalOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/accounting/tax-declarations/overview', {
        headers: authHeaders,
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.error || 'Impossible de charger les déclarations fiscales.');
        return;
      }
      const data = (await res.json()) as TaxDeclarationsOverviewPayload;
      setOverview(data);
      setProfileNinea(data.ninea);
      setProfileCofi(data.cofi);
      setProfileTaxOffice(data.taxOfficeLabel);
      setProfileRegime(data.regimeFiscal);
      setSelectedId((prev) => {
        if (prev && data.declarations.some((d) => d.id === prev)) return prev;
        return data.declarations[0]?.id || '';
      });
    } catch {
      setError('Service des déclarations fiscales indisponible.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void fetchFiscalOverview();
  }, [fetchFiscalOverview]);

  const filteredDeclarations = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.declarations.filter((d) => {
      if (typeFilter !== 'ALL' && d.type !== typeFilter) return false;
      if (!q) return true;
      return (
        d.reference.toLowerCase().includes(q) ||
        d.periodLabel.toLowerCase().includes(q) ||
        d.period.toLowerCase().includes(q) ||
        TYPE_LABELS[d.type].toLowerCase().includes(q) ||
        (d.receiptNumber || '').toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, typeFilter]);

  const selectedDeclaration = useMemo<TaxDeclarationRecord | null>(() => {
    if (!overview) return null;
    return (
      overview.declarations.find((d) => d.id === selectedId) ||
      filteredDeclarations[0] ||
      overview.declarations[0] ||
      null
    );
  }, [filteredDeclarations, overview, selectedId]);

  useEffect(() => {
    if (!selectedDeclaration) return;
    setEditAdjustments(String(selectedDeclaration.adjustmentsFcfa || 0));
    setEditPriorCredit(String(selectedDeclaration.priorCreditCarryforwardFcfa || 0));
    setEditNotes(selectedDeclaration.notes || '');
    setFileReceiptNumber(selectedDeclaration.receiptNumber || '');
    setPayReceiptNumber(selectedDeclaration.receiptNumber || '');
  }, [selectedDeclaration?.id, selectedDeclaration?.updatedAt]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch('/api/accounting/tax-declarations/profile', {
        method: 'PUT',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          ninea: profileNinea,
          cofi: profileCofi,
          taxOfficeLabel: profileTaxOffice,
          regimeFiscal: profileRegime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erreur lors de la mise à jour du profil fiscal.');
        return;
      }
      setOverview(data);
      setShowProfileEditor(false);
      setSuccessMsg('Profil fiscal contribuable (NINEA / COFI / Régime) enregistré.');
    } finally {
      setBusy(false);
    }
  }

  async function runCompute(
    type: TaxDeclarationType,
    period: string,
    adjustmentsFcfa = 0,
    notes = '',
  ) {
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch('/api/accounting/tax-declarations/compute', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          type,
          period,
          adjustmentsFcfa,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Échec du calcul fiscal depuis le Grand Livre.');
        return;
      }
      setOverview(data);
      if (data.declaration?.id) setSelectedId(data.declaration.id);
      setSubView('declarations');
      setShowComputeForm(false);
      setSuccessMsg(
        `Déclaration ${data.declaration?.reference || ''} calculée automatiquement depuis le Grand Livre SYSCOHADA.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleComputeSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runCompute(calcType, calcPeriod, Number(calcAdjustments || 0), calcNotes);
    setCalcNotes('');
  }

  async function saveDraftAdjustments(
    decl: TaxDeclarationRecord,
    overrideAttachments?: ChatFileAttachment[],
    nextStatus?: 'BROUILLON' | 'A_VALIDER',
  ) {
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const payload: Record<string, unknown> = {
        adjustmentsFcfa: Number(editAdjustments || 0),
        priorCreditCarryforwardFcfa: Number(editPriorCredit || 0),
        notes: editNotes,
      };
      if (overrideAttachments !== undefined) {
        payload.supportingAttachments = overrideAttachments;
      }
      if (nextStatus) {
        payload.status = nextStatus;
      }
      const res = await fetch(`/api/accounting/tax-declarations/${encodeURIComponent(decl.id)}`, {
        method: 'PATCH',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Impossible d’enregistrer les ajustements fiscaux.');
        return;
      }
      setOverview(data);
      setSuccessMsg('Déclaration fiscale recalculée et mise à jour.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAttachmentUpload(
    decl: TaxDeclarationRecord,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    if (isReadOnly) return;
    const picked = e.target.files;
    e.target.value = '';
    const existing = decl.supportingAttachments || [];
    const { files, error: readErr } = await readChatFilesFromInput(picked, existing.length);
    if (readErr) {
      setError(readErr);
      return;
    }
    if (files.length === 0) return;
    await saveDraftAdjustments(decl, [...existing, ...files]);
  }

  async function handleFileDeclaration(decl: TaxDeclarationRecord) {
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/accounting/tax-declarations/${encodeURIComponent(decl.id)}/file`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          receiptNumber: fileReceiptNumber.trim() || undefined,
          postLiquidationEntry,
          entryDate: fileEntryDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Impossible de déposer cette déclaration.');
        return;
      }
      setOverview(data);
      await onAccountingEntriesChanged();
      const odRef = data.declaration?.liquidationEntryNumber
        ? ` et écriture ${data.declaration.liquidationEntryNumber} générée`
        : '';
      setSuccessMsg(
        `Déclaration ${decl.reference} déposée DGID (quittance ${data.declaration?.receiptNumber})${odRef}.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePayDeclaration(decl: TaxDeclarationRecord) {
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/accounting/tax-declarations/${encodeURIComponent(decl.id)}/pay`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          paymentMethod: payMethod,
          receiptNumber: payReceiptNumber.trim() || undefined,
          paymentDate: payDate,
          postPaymentEntry,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Impossible d’enregistrer le paiement Trésor.');
        return;
      }
      setOverview(data);
      await onAccountingEntriesChanged();
      const bqRef = data.declaration?.paymentEntryNumber
        ? ` et écriture ${data.declaration.paymentEntryNumber} comptabilisée`
        : '';
      setSuccessMsg(`Règlement Trésor Public confirmé pour ${decl.reference}${bqRef}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft(decl: TaxDeclarationRecord) {
    if (isReadOnly) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/accounting/tax-declarations/${encodeURIComponent(decl.id)}`, {
        method: 'DELETE',
        headers: authHeaders,
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Impossible de supprimer ce brouillon.');
        return;
      }
      setOverview(data);
      setSelectedId(data.declarations?.[0]?.id || '');
      setSuccessMsg(`Brouillon ${decl.reference} supprimé.`);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !overview) {
    return (
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-10 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement des déclarations fiscales SYSCOHADA…
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 rounded-xl p-6 text-sm text-rose-700 dark:text-rose-300">
        {error || 'Données fiscales indisponibles.'}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {error && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-xs font-semibold hover:underline ml-4">
            Fermer
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg('')} className="text-xs font-semibold hover:underline ml-4">
            Fermer
          </button>
        </div>
      )}

      {/* 1. Fiscal KPI Summary Strip (4 Columns, Single Hairline Border) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-gray-200 dark:divide-gray-800">
        <div className="p-4">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Impôts à liquider / régler
          </div>
          <div className="font-display text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
            {formatFcfa(overview.summary.pendingPaymentFcfa)}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            TVA, VRS, BRS &amp; acomptes en cours
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Total acquitté Trésor (exercice)
          </div>
          <div className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatFcfa(overview.summary.totalPaidYtdFcfa)}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            {overview.summary.filedOrPaidCount} / {overview.summary.totalDeclarationsCount} déclaration(s) déposée(s)
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Crédit de TVA reportable (4449)
          </div>
          <div className="font-display text-xl font-bold tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {formatFcfa(overview.summary.vatCreditAvailableFcfa)}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            Imputable sur la prochaine TVA due
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Veille échéances DGID
          </div>
          <div
            className={`font-display text-xl font-bold tabular-nums mt-1 ${
              overview.summary.overdueCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {overview.summary.overdueCount > 0
              ? `${overview.summary.overdueCount} en retard`
              : 'À jour DGID'}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500 mt-1 font-mono">
            NINEA {overview.ninea}
          </div>
        </div>
      </div>

      {/* 2. Sub-view Navigation + Contribuable Bar + Actions */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-gray-100 dark:bg-gray-800/80 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setSubView('declarations')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                subView === 'declarations'
                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              Déclarations &amp; Liquidation
              <span className="font-mono text-[11px] text-gray-400">{overview.declarations.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                subView === 'calendar'
                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Calendrier fiscal DGID
            </button>
            <button
              type="button"
              onClick={() => setSubView('synthesis')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                subView === 'synthesis'
                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Liasse &amp; Synthèse SYSCOHADA
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowProfileEditor((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Profil contribuable
            </button>

            {!isReadOnly && (
              <button
                type="button"
                onClick={() => setShowComputeForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {showComputeForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showComputeForm ? 'Fermer le calculateur' : 'Calculer une déclaration'}
              </button>
            )}
          </div>
        </div>

        {/* Zero-pill taxpayer metadata strip */}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900 dark:text-gray-100">
            <Building2 className="w-3.5 h-3.5 text-gray-400" />
            {organizationName}
          </span>
          <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
          <span className="font-mono">NINEA {overview.ninea}</span>
          <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
          <span className="font-mono">COFI {overview.cofi}</span>
          <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
          <span>{REGIME_LABELS[overview.regimeFiscal]}</span>
          <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
          <span>{overview.taxOfficeLabel}</span>
        </div>

        {/* Inline Taxpayer Profile Editor */}
        {showProfileEditor && (
          <form
            onSubmit={saveProfile}
            className="pt-4 border-t border-gray-200 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                NINEA
              </label>
              <input
                type="text"
                value={profileNinea}
                onChange={(e) => setProfileNinea(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Code COFI / Dossier DGID
              </label>
              <input
                type="text"
                value={profileCofi}
                onChange={(e) => setProfileCofi(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Régime fiscal
              </label>
              <select
                value={profileRegime}
                onChange={(e) => setProfileRegime(e.target.value as TaxRegimeCode)}
                disabled={isReadOnly}
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              >
                {Object.entries(REGIME_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Centre des impôts de rattachement
              </label>
              <input
                type="text"
                value={profileTaxOffice}
                onChange={(e) => setProfileTaxOffice(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>
            {!isReadOnly && (
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileEditor(false)}
                  className="px-3.5 py-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-gray-900 dark:bg-blue-600 hover:bg-gray-800 dark:hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                >
                  Enregistrer le profil fiscal
                </button>
              </div>
            )}
          </form>
        )}

        {/* Inline Calculator Drawer */}
        {showComputeForm && !isReadOnly && (
          <form
            onSubmit={handleComputeSubmit}
            className="pt-4 border-t border-blue-200 dark:border-blue-800/70 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5" />
                Calcul automatique depuis le Grand Livre SYSCOHADA
              </h3>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                Les écritures comptables de la période sont agrégées en temps réel.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Nature de déclaration
                </label>
                <select
                  value={calcType}
                  onChange={(e) => {
                    const nextType = e.target.value as TaxDeclarationType;
                    setCalcType(nextType);
                    setCalcPeriod(defaultPeriodForType(nextType));
                  }}
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  {Object.entries(TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Période fiscale
                </label>
                {calcType === 'IS_IMF_ACOMPTE' ? (
                  <select
                    value={calcPeriod}
                    onChange={(e) => setCalcPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                  >
                    <option value="2026-Q1">2026-Q1 (1er acompte — 15 fév.)</option>
                    <option value="2026-Q2">2026-Q2 (Solde / 2e acompte — 30 avr.)</option>
                    <option value="2026-Q3">2026-Q3 (3e acompte — 15 juin)</option>
                  </select>
                ) : calcType === 'LIASSE_FISCALE_SYSCOHADA' ? (
                  <input
                    type="text"
                    value={calcPeriod}
                    onChange={(e) => setCalcPeriod(e.target.value)}
                    placeholder="2026"
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                  />
                ) : (
                  <input
                    type="month"
                    value={/^\d{4}-\d{2}$/.test(calcPeriod) ? calcPeriod : '2026-11'}
                    onChange={(e) => setCalcPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Régularisation (FCFA)
                </label>
                <input
                  type="number"
                  value={calcAdjustments}
                  onChange={(e) => setCalcAdjustments(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Observation / Note
                </label>
                <input
                  type="text"
                  value={calcNotes}
                  onChange={(e) => setCalcNotes(e.target.value)}
                  placeholder="Ex. Contrôle factures fournisseurs..."
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowComputeForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
              >
                <Calculator className="w-3.5 h-3.5" />
                Générer / Recalculer
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 3A. SUB-VIEW: DECLARATIONS & LIQUIDATION */}
      {subView === 'declarations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Master List */}
          <div className="lg:col-span-5 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-gray-100 dark:border-gray-800 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Référence, période, quittance…"
                  className="w-full pl-8 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 rounded-lg"
              >
                <option value="ALL">Toutes les obligations fiscales</option>
                {Object.entries(TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-[680px] overflow-y-auto">
              {filteredDeclarations.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-500 dark:text-gray-400">
                  Aucune déclaration ne correspond à ce filtre.
                </div>
              ) : (
                filteredDeclarations.map((decl) => {
                  const active = selectedDeclaration?.id === decl.id;
                  return (
                    <button
                      key={decl.id}
                      type="button"
                      onClick={() => setSelectedId(decl.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        active
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              {decl.reference}
                            </span>
                            <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
                            <span className="font-medium text-gray-700 dark:text-gray-300 truncate">
                              {TYPE_SHORT_LABELS[decl.type]}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 mt-1">
                            {decl.periodLabel}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>Échéance {decl.dueDate}</span>
                            <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
                            <span className={`inline-flex items-center gap-1 font-semibold ${STATUS_TEXT_CLASS[decl.status]}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_CLASS[decl.status]}`} />
                              {STATUS_LABELS[decl.status]}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {decl.creditToCarryForwardFcfa > 0 && decl.netPayableFcfa === 0 ? (
                            <>
                              <div className="font-mono tabular-nums text-xs font-bold text-blue-700 dark:text-blue-400">
                                {formatFcfa(decl.creditToCarryForwardFcfa)}
                              </div>
                              <div className="text-[10px] text-gray-400 mt-0.5">Crédit TVA</div>
                            </>
                          ) : (
                            <>
                              <div className="font-mono tabular-nums text-xs font-bold text-gray-900 dark:text-gray-100">
                                {formatFcfa(decl.netPayableFcfa)}
                              </div>
                              <div className="text-[10px] text-gray-400 mt-0.5">Net à payer</div>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Detail & Liquidation Inspector */}
          <div className="lg:col-span-7 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 space-y-5">
            {!selectedDeclaration ? (
              <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                Sélectionnez une déclaration fiscale ou calculez une nouvelle période.
              </div>
            ) : (
              <>
                {/* Inspector Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 dark:border-gray-800 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                        {selectedDeclaration.reference}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Échéance {selectedDeclaration.dueDate}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          STATUS_TEXT_CLASS[selectedDeclaration.status]
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_CLASS[selectedDeclaration.status]}`} />
                        {STATUS_LABELS[selectedDeclaration.status]}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 mt-1">
                      {TYPE_LABELS[selectedDeclaration.type]} — {selectedDeclaration.periodLabel}
                    </h3>
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 font-mono">
                      NINEA {selectedDeclaration.ninea}
                      {selectedDeclaration.cofi ? ` · COFI ${selectedDeclaration.cofi}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(selectedDeclaration.status === 'BROUILLON' ||
                      selectedDeclaration.status === 'A_VALIDER') &&
                      !isReadOnly && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runCompute(
                              selectedDeclaration.type,
                              selectedDeclaration.period,
                              Number(editAdjustments || 0),
                              editNotes,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Recalculer
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => exportTaxDeclarationPdf(selectedDeclaration, organizationName)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Bordereau PDF
                    </button>

                    {(selectedDeclaration.status === 'BROUILLON' ||
                      selectedDeclaration.status === 'A_VALIDER') &&
                      !isReadOnly && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteDraft(selectedDeclaration)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                  </div>
                </div>

                {/* Net Position Summary Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60">
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">Base imposable</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                      {formatFcfa(selectedDeclaration.taxableBaseFcfa)}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60">
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">Impôt brut / Collecté</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                      {formatFcfa(selectedDeclaration.grossTaxFcfa)}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60">
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">Déductible &amp; crédits</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                      {formatFcfa(
                        selectedDeclaration.deductibleOrCreditFcfa +
                          selectedDeclaration.priorCreditCarryforwardFcfa,
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/60 dark:bg-blue-950/30">
                    <div className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
                      {selectedDeclaration.creditToCarryForwardFcfa > 0 &&
                      selectedDeclaration.netPayableFcfa === 0
                        ? 'Crédit à reporter'
                        : 'Net à payer DGID'}
                    </div>
                    <div className="font-mono tabular-nums text-sm font-bold text-blue-800 dark:text-blue-300 mt-0.5">
                      {selectedDeclaration.creditToCarryForwardFcfa > 0 &&
                      selectedDeclaration.netPayableFcfa === 0
                        ? formatFcfa(selectedDeclaration.creditToCarryForwardFcfa)
                        : formatFcfa(selectedDeclaration.netPayableFcfa)}
                    </div>
                  </div>
                </div>

                {/* Liquidation Lines Table */}
                <div className="border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Détail des rubriques calculées (Grand Livre SYSCOHADA)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-gray-100 dark:border-gray-800 text-left text-gray-400 dark:text-gray-500">
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Rubrique</th>
                          <th className="py-2 px-3">Comptes</th>
                          <th className="py-2 px-3 text-right">Base</th>
                          <th className="py-2 px-3 text-right">Taux</th>
                          <th className="py-2 px-3 text-right">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {selectedDeclaration.lines.map((line) => (
                          <tr key={line.id}>
                            <td className="py-2.5 px-3 font-mono font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                              {line.code}
                            </td>
                            <td className="py-2.5 px-3 text-gray-900 dark:text-gray-100">
                              <div className="font-medium">{line.label}</div>
                              {line.note && (
                                <div className="text-[11px] text-gray-400 dark:text-gray-500">{line.note}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">
                              {line.accountCodes || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300 whitespace-nowrap">
                              {line.baseAmountFcfa ? formatAmount(line.baseAmountFcfa) : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-gray-500 dark:text-gray-400 whitespace-nowrap">
                              {typeof line.ratePct === 'number' ? `${line.ratePct}%` : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                              {formatAmount(line.taxAmountFcfa)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Draft Adjustments & Supporting Documents */}
                {(selectedDeclaration.status === 'BROUILLON' ||
                  selectedDeclaration.status === 'A_VALIDER') &&
                !isReadOnly ? (
                  <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-3 bg-gray-50/50 dark:bg-gray-950/40">
                    <div className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                      Ajustements, report de crédit &amp; justificatifs
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                          Crédit antérieur reporté (FCFA)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={editPriorCredit}
                          onChange={(e) => setEditPriorCredit(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                          Régularisation manuelle (+ / - FCFA)
                        </label>
                        <input
                          type="number"
                          value={editAdjustments}
                          onChange={(e) => setEditAdjustments(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                        Observations comptables
                      </label>
                      <textarea
                        rows={2}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Précisions de contrôle fiscal ou pièces justificatives..."
                        className="w-full px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30">
                        <Upload className="w-3.5 h-3.5" />
                        Joindre justificatif ({selectedDeclaration.supportingAttachments?.length || 0}/5)
                        <input
                          type="file"
                          multiple
                          accept={DIRECT_CHAT_FILE_ACCEPT}
                          onChange={(e) => void handleAttachmentUpload(selectedDeclaration, e)}
                          className="hidden"
                        />
                      </label>

                      <div className="flex items-center gap-2">
                        {selectedDeclaration.status === 'BROUILLON' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void saveDraftAdjustments(selectedDeclaration, undefined, 'A_VALIDER')
                            }
                            className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            Marquer « À valider »
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveDraftAdjustments(selectedDeclaration)}
                          className="px-3.5 py-1.5 rounded-lg bg-gray-900 dark:bg-blue-600 hover:bg-gray-800 dark:hover:bg-blue-700 text-white text-xs font-semibold"
                        >
                          Enregistrer les ajustements
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  selectedDeclaration.notes && (
                    <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300">
                      <span className="font-semibold text-gray-800 dark:text-gray-100">Observations : </span>
                      {selectedDeclaration.notes}
                    </div>
                  )
                )}

                {selectedDeclaration.supportingAttachments &&
                  selectedDeclaration.supportingAttachments.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-gray-600 dark:text-gray-400 inline-flex items-center gap-1">
                        <Paperclip className="w-3.5 h-3.5" />
                        Pièces justificatives annexées
                      </div>
                      <MessageAttachmentList attachments={selectedDeclaration.supportingAttachments} />
                    </div>
                  )}

                {/* DGID E-Tax Filing Action Card */}
                {(selectedDeclaration.status === 'BROUILLON' ||
                  selectedDeclaration.status === 'A_VALIDER') &&
                  !isReadOnly && (
                    <div className="border border-blue-200 dark:border-blue-800/80 rounded-lg p-4 space-y-3 bg-blue-50/40 dark:bg-blue-950/20">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                          <Send className="w-3.5 h-3.5" />
                          Dépôt E-Tax DGID &amp; écriture de liquidation SYSCOHADA (OD)
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                            N° Récépissé / Quittance E-Tax (optionnel)
                          </label>
                          <input
                            type="text"
                            value={fileReceiptNumber}
                            onChange={(e) => setFileReceiptNumber(e.target.value)}
                            placeholder="Généré auto si vide (ex. ETAX-202611-...)"
                            className="w-full px-3 py-1.5 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                            Date de l&apos;écriture OD
                          </label>
                          <input
                            type="date"
                            value={fileEntryDate}
                            onChange={(e) => setFileEntryDate(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={postLiquidationEntry}
                          onChange={(e) => setPostLiquidationEntry(e.target.checked)}
                          className="rounded border-gray-300 text-blue-600"
                        />
                        Comptabiliser automatiquement l&apos;écriture de liquidation OD (443/445 → 4441/4449/4472/4478)
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleFileDeclaration(selectedDeclaration)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Valider &amp; Déposer sur E-Tax DGID
                        </button>
                      </div>
                    </div>
                  )}

                {/* Treasury Payment Action Card */}
                {selectedDeclaration.status === 'DEPOSEE_DGID' &&
                  selectedDeclaration.netPayableFcfa > 0 &&
                  !isReadOnly && (
                    <div className="border border-emerald-200 dark:border-emerald-800/80 rounded-lg p-4 space-y-3 bg-emerald-50/40 dark:bg-emerald-950/20">
                      <h4 className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5" />
                        Règlement Trésor Public &amp; écriture bancaire (BQ · 521)
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                            Mode de paiement
                          </label>
                          <select
                            value={payMethod}
                            onChange={(e) => setPayMethod(e.target.value as TaxPaymentMethod)}
                            className="w-full px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                          >
                            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                            Date de paiement
                          </label>
                          <input
                            type="date"
                            value={payDate}
                            onChange={(e) => setPayDate(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                            N° Quittance Trésor
                          </label>
                          <input
                            type="text"
                            value={payReceiptNumber}
                            onChange={(e) => setPayReceiptNumber(e.target.value)}
                            placeholder="Q-TRESOR-..."
                            className="w-full px-3 py-1.5 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={postPaymentEntry}
                          onChange={(e) => setPostPaymentEntry(e.target.checked)}
                          className="rounded border-gray-300 text-emerald-600"
                        />
                        Comptabiliser l&apos;écriture de règlement BQ (Débit 44x / Crédit 521 Banques locales)
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePayDeclaration(selectedDeclaration)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmer le paiement ({formatFcfa(selectedDeclaration.netPayableFcfa)})
                        </button>
                      </div>
                    </div>
                  )}

                {/* Traceability & Linked SYSCOHADA Entries */}
                {(selectedDeclaration.receiptNumber ||
                  selectedDeclaration.liquidationEntryNumber ||
                  selectedDeclaration.paymentEntryNumber) && (
                  <div className="border-t border-gray-100 dark:border-gray-800 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-1 text-gray-600 dark:text-gray-400">
                      {selectedDeclaration.receiptNumber && (
                        <div>
                          Quittance DGID :{' '}
                          <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">
                            {selectedDeclaration.receiptNumber}
                          </span>
                          {selectedDeclaration.filedByName && ` · Déposée par ${selectedDeclaration.filedByName}`}
                        </div>
                      )}
                      {selectedDeclaration.paidAt && selectedDeclaration.paymentMethod && (
                        <div>
                          Règlement : {PAYMENT_METHOD_LABELS[selectedDeclaration.paymentMethod]} · Le{' '}
                          {new Date(selectedDeclaration.paidAt).toLocaleDateString('fr-FR')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedDeclaration.liquidationEntryNumber && onJumpToEntry && (
                        <button
                          type="button"
                          onClick={() => onJumpToEntry(selectedDeclaration.liquidationEntryNumber!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-mono font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                        >
                          Pièce OD {selectedDeclaration.liquidationEntryNumber}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      {selectedDeclaration.paymentEntryNumber && onJumpToEntry && (
                        <button
                          type="button"
                          onClick={() => onJumpToEntry(selectedDeclaration.paymentEntryNumber!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          Pièce BQ {selectedDeclaration.paymentEntryNumber}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 3B. SUB-VIEW: CALENDRIER FISCAL DGID */}
      {subView === 'calendar' && (
        <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Échéancier réglementaire DGID (Sénégal &amp; espace UEMOA)
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Déclarations mensuelles au 15 du mois suivant, acomptes IS/IMF et liasse annuelle SYSCOHADA.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/50 text-left text-xs uppercase text-gray-500 dark:text-gray-400">
                  <th className="py-3 px-4">Échéance DGID</th>
                  <th className="py-3 px-4">Obligation fiscale</th>
                  <th className="py-3 px-4">Période</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {overview.calendarDeadlines.map((dl) => {
                  const statusColor =
                    dl.status === 'REGLE'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : dl.status === 'EN_RETARD'
                      ? 'text-rose-600 dark:text-rose-400'
                      : dl.status === 'ECHEANCE_PROCHE'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-gray-600 dark:text-gray-400';
                  const statusLabel =
                    dl.status === 'REGLE'
                      ? 'Déposée / Réglée'
                      : dl.status === 'EN_RETARD'
                      ? 'En retard'
                      : dl.status === 'ECHEANCE_PROCHE'
                      ? 'Échéance proche'
                      : 'À venir';
                  return (
                    <tr key={dl.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                        {dl.dueDate}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-gray-900 dark:text-gray-100">
                        {dl.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-600 dark:text-gray-400">
                        {dl.periodLabel}
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold ${statusColor} whitespace-nowrap`}>
                        {dl.status === 'EN_RETARD' && (
                          <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                        )}
                        {statusLabel}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {dl.declarationId ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(dl.declarationId!);
                              setSubView('declarations');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                          >
                            Ouvrir le dossier
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : !isReadOnly ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runCompute(dl.type, dl.period)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                          >
                            <Calculator className="w-3 h-3" />
                            Calculer
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3C. SUB-VIEW: LIASSE & SYNTHESE SYSCOHADA */}
      {subView === 'synthesis' && (
        <div className="space-y-5">
          <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                États de synthèse SYSCOHADA &amp; Détermination IS / IMF ({overview.synthesis.fiscalYearLabel})
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Soldes calculés en temps réel depuis la balance générale (Classes 1 à 7).
              </p>
            </div>
            {!isReadOnly && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runCompute('LIASSE_FISCALE_SYSCOHADA', overview.synthesis.period)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Générer la Liasse Fiscale {overview.synthesis.period}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Compte de résultat & IS/IMF */}
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Compte de résultat &amp; Liquidation IS / IMF
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-700 dark:text-gray-300">
                    Produits d&apos;exploitation (Classe 7 — Chiffre d&apos;affaires)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.revenueClass7Fcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-700 dark:text-gray-300">
                    Charges d&apos;exploitation &amp; personnel (Classe 6)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.expensesClass6Fcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between bg-gray-50/70 dark:bg-gray-800/40">
                  <span className="font-semibold text-gray-900 dark:text-gray-100">
                    Résultat net comptable avant impôt
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      overview.synthesis.accountingResultFcfa >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatFcfa(overview.synthesis.accountingResultFcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-400">IS théorique (30% du bénéfice)</span>
                  <span className="font-mono tabular-nums font-medium text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.estimatedIs30PctFcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-400">
                    Impôt Minimum Forfaitaire (IMF 0,5% CA · plancher 500 000 FCFA)
                  </span>
                  <span className="font-mono tabular-nums font-medium text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.estimatedImfFcfa)}
                  </span>
                </div>
                <div className="px-5 py-3.5 flex items-center justify-between bg-blue-50/50 dark:bg-blue-950/30">
                  <span className="font-semibold text-blue-900 dark:text-blue-200">
                    Impôt exigible retenu (Max IS / IMF · Compte 891 / 441)
                  </span>
                  <span className="font-mono tabular-nums font-bold text-blue-800 dark:text-blue-300">
                    {formatFcfa(overview.synthesis.taxDueIsOrImfFcfa)}
                  </span>
                </div>
              </div>
            </div>

            {/* Bilan Synthétique Classes 1-5 */}
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Agrégats du Bilan SYSCOHADA (Classes 1 à 5)
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-700 dark:text-gray-300">
                    Classe 1 — Ressources durables &amp; Capitaux propres (solde net)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.equityClass1Fcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-700 dark:text-gray-300">
                    Classe 2 — Actif immobilisé net
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.fixedAssetsNetClass2Fcfa)}
                  </span>
                </div>
                <div className="px-5 py-3 flex items-center justify-between">
                  <span className="text-gray-700 dark:text-gray-300">
                    Classe 4 — Créances &amp; Dettes tiers / État (position nette)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                    {formatFcfa(overview.synthesis.receivablesAndThirdPartiesClass4Fcfa)}
                  </span>
                </div>
                <div className="px-5 py-3.5 flex items-center justify-between bg-emerald-50/50 dark:bg-emerald-950/25">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Classe 5 — Trésorerie nette (Banques 521 &amp; Caisse 571)
                  </span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    {formatFcfa(overview.synthesis.treasuryNetClass5Fcfa)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
