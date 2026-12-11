import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  Loader2,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ProviderBudgetCategory,
  ProviderBudgetEntryType,
  ProviderBudgetEnvelope,
  ProviderBudgetExpense,
  ProviderBudgetExpenseStatus,
  ProviderBudgetPaymentMethod,
  ProviderServiceRequest,
} from '../types';

interface Props {
  authHeaders: Record<string, string>;
  requests: ProviderServiceRequest[];
  envelopes: ProviderBudgetEnvelope[];
  expenses: ProviderBudgetExpense[];
  initialRequestFilterId?: string | null;
  onClearInitialFilter?: () => void;
  onBudgetUpdated: (
    envelopes: ProviderBudgetEnvelope[],
    expenses: ProviderBudgetExpense[],
  ) => void;
  onRefreshDashboard: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CATEGORY_META: Record<
  ProviderBudgetCategory,
  { label: string; shortLabel: string; color: string }
> = {
  MATERIEL: { label: 'Matériel & Équipement', shortLabel: 'Matériel', color: '#D97706' },
  ACHATS_FOURNITURES: {
    label: 'Achats & Fournitures',
    shortLabel: 'Fournitures',
    color: '#2563EB',
  },
  MAIN_OEUVRE: { label: 'Main d’œuvre & Cachets', shortLabel: 'Main d’œuvre', color: '#7C3AED' },
  TRANSPORT_LOGISTIQUE: {
    label: 'Transport & Logistique',
    shortLabel: 'Logistique',
    color: '#0891B2',
  },
  SOUS_TRAITANCE: { label: 'Sous-traitance', shortLabel: 'Sous-traitance', color: '#059669' },
  COMMUNICATION_DIVERS: { label: 'Communication & Divers', shortLabel: 'Divers', color: '#64748B' },
};

const TYPE_META: Record<
  ProviderBudgetEntryType,
  { label: string; badgeClass: string; color: string }
> = {
  ACHAT: {
    label: 'Achat',
    badgeClass: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
    color: '#2563EB',
  },
  DEPENSE: {
    label: 'Dépense',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
    color: '#D97706',
  },
  LOCATION: {
    label: 'Location',
    badgeClass: 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300',
    color: '#7C3AED',
  },
  MAIN_OEUVRE: {
    label: 'Main d’œuvre',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
    color: '#059669',
  },
};

const PAYMENT_METHOD_LABELS: Record<ProviderBudgetPaymentMethod, string> = {
  WAVE_OM: 'Wave / Orange Money',
  VIREMENT: 'Virement bancaire',
  ESPECES: 'Espèces',
  CHEQUE: 'Chèque',
  CARTE: 'Carte bancaire',
};

const STATUS_META: Record<ProviderBudgetExpenseStatus, { label: string; className: string }> = {
  PREVU: {
    label: 'Prévu (Budgété)',
    className: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
  ENGAGE: {
    label: 'Engagé (À payer)',
    className: 'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  },
  PARTIEL: {
    label: 'Acompte payé',
    className: 'bg-indigo-100 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300',
  },
  PAYE: {
    label: 'Payé 100%',
    className: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
  },
};

function formatFcfa(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csv = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join(
    '\r\n',
  );
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ProviderBudgetPanel: React.FC<Props> = ({
  authHeaders,
  requests,
  envelopes,
  expenses,
  initialRequestFilterId,
  onClearInitialFilter,
  onBudgetUpdated,
  onRefreshDashboard,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ProviderBudgetEntryType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ProviderBudgetCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNPAID' | ProviderBudgetExpenseStatus>('ALL');
  const [envelopeFilter, setEnvelopeFilter] = useState<string>('ALL');
  const [requestFilter, setRequestFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [alertThresholdPct, setAlertThresholdPct] = useState<number>(80);
  const [alertsExpanded, setAlertsExpanded] = useState<boolean>(true);

  // Confirmations
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [confirmDeleteEnvelopeId, setConfirmDeleteEnvelopeId] = useState<string | null>(null);

  // Modals: Add/Edit Expense
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ProviderBudgetExpense | null>(null);
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expType, setExpType] = useState<ProviderBudgetEntryType>('ACHAT');
  const [expCategory, setExpCategory] = useState<ProviderBudgetCategory>('ACHATS_FOURNITURES');
  const [expLabel, setExpLabel] = useState('');
  const [expSupplier, setExpSupplier] = useState('');
  const [expEnvelopeId, setExpEnvelopeId] = useState('');
  const [expRequestId, setExpRequestId] = useState('');
  const [expQty, setExpQty] = useState(1);
  const [expUnitCost, setExpUnitCost] = useState(50000);
  const [expPlanned, setExpPlanned] = useState(50000);
  const [expCommitted, setExpCommitted] = useState(50000);
  const [expPaid, setExpPaid] = useState(0);
  const [expMethod, setExpMethod] = useState<ProviderBudgetPaymentMethod>('WAVE_OM');
  const [expReceiptRef, setExpReceiptRef] = useState('');
  const [expNotes, setExpNotes] = useState('');

  // Modals: Add/Edit Envelope
  const [envelopeModalOpen, setEnvelopeModalOpen] = useState(false);
  const [editingEnvelope, setEditingEnvelope] = useState<ProviderBudgetEnvelope | null>(null);
  const [envTitle, setEnvTitle] = useState('');
  const [envRequestId, setEnvRequestId] = useState('');
  const [envAllocated, setEnvAllocated] = useState(300000);
  const [envTargetMargin, setEnvTargetMargin] = useState(30);
  const [envNotes, setEnvNotes] = useState('');

  // Modal: Partial Payment
  const [payModalExpense, setPayModalExpense] = useState<ProviderBudgetExpense | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<ProviderBudgetPaymentMethod>('WAVE_OM');
  const [payReceiptRef, setPayReceiptRef] = useState('');

  // Modal: Import from Request / Quote
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRequestId, setImportRequestId] = useState('');
  const [importMarginPct, setImportMarginPct] = useState(30);

  // Quick inline add form (modeled after Suivi Budgétaire)
  const [quickLabel, setQuickLabel] = useState('');
  const [quickSupplier, setQuickSupplier] = useState('');
  const [quickCommitted, setQuickCommitted] = useState('150000');
  const [quickPaid, setQuickPaid] = useState('0');
  const [quickPlanned, setQuickPlanned] = useState('');
  const [quickType, setQuickType] = useState<ProviderBudgetEntryType>('ACHAT');
  const [quickCategory, setQuickCategory] = useState<ProviderBudgetCategory>('ACHATS_FOURNITURES');
  const [quickEnvelopeId, setQuickEnvelopeId] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  useEffect(() => {
    if (initialRequestFilterId) {
      const matchingEnv = envelopes.find((e) => e.requestId === initialRequestFilterId);
      if (matchingEnv) {
        setEnvelopeFilter(matchingEnv.id);
        setRequestFilter('ALL');
        setQuickEnvelopeId(matchingEnv.id);
      } else {
        setRequestFilter(initialRequestFilterId);
        setEnvelopeFilter('ALL');
      }
    }
  }, [initialRequestFilterId, envelopes]);

  useEffect(() => {
    if (envelopeFilter !== 'ALL' && envelopeFilter !== 'UNASSIGNED') {
      setQuickEnvelopeId(envelopeFilter);
    }
  }, [envelopeFilter]);

  useEffect(() => {
    setLastSyncedAt(
      new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }, [envelopes, expenses]);

  const requestMap = useMemo(() => {
    const map = new Map<string, ProviderServiceRequest>();
    requests.forEach((r) => map.set(r.id, r));
    return map;
  }, [requests]);

  const envelopeMap = useMemo(() => {
    const map = new Map<string, ProviderBudgetEnvelope>();
    envelopes.forEach((e) => map.set(e.id, e));
    return map;
  }, [envelopes]);

  // Real-time KPI summary
  const summary = useMemo(() => {
    const totalAllocated = envelopes.reduce((s, e) => s + (e.allocatedBudgetFcfa || 0), 0);
    const totalPlanned = expenses.reduce((s, x) => s + (x.plannedFcfa || 0), 0);
    const totalCommitted = expenses.reduce((s, x) => s + (x.committedFcfa || 0), 0);
    const totalPaid = expenses.reduce((s, x) => s + (x.paidFcfa || 0), 0);
    const remainingToPay = Math.max(0, totalCommitted - totalPaid);
    const budgetRemaining = totalAllocated - totalCommitted;
    const budgetUtilizationPct =
      totalAllocated > 0 ? Math.round((totalCommitted / totalAllocated) * 100) : 0;

    const confirmedOrInvoicedRevenue = requests
      .filter((r) =>
        ['COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE', 'PAYEE'].includes(r.stage),
      )
      .reduce((s, r) => s + (r.providerTotalFcfa || r.amountFcfa || 0), 0);

    const estimatedMarginFcfa = confirmedOrInvoicedRevenue - totalCommitted;
    const estimatedMarginPct =
      confirmedOrInvoicedRevenue > 0
        ? Math.round((estimatedMarginFcfa / confirmedOrInvoicedRevenue) * 100)
        : 0;

    const pendingExpensesCount = expenses.filter((x) => x.status !== 'PAYE').length;

    return {
      totalAllocated,
      totalPlanned,
      totalCommitted,
      totalPaid,
      remainingToPay,
      budgetRemaining,
      budgetUtilizationPct,
      confirmedOrInvoicedRevenue,
      estimatedMarginFcfa,
      estimatedMarginPct,
      pendingExpensesCount,
    };
  }, [envelopes, expenses, requests]);

  // Charts data
  const categoryChartData = useMemo(() => {
    return (Object.keys(CATEGORY_META) as ProviderBudgetCategory[]).map((cat) => {
      const rows = expenses.filter((x) => x.category === cat);
      return {
        name: CATEGORY_META[cat].shortLabel,
        Prevu: rows.reduce((s, x) => s + x.plannedFcfa, 0),
        Engage: rows.reduce((s, x) => s + x.committedFcfa, 0),
        Paye: rows.reduce((s, x) => s + x.paidFcfa, 0),
      };
    });
  }, [expenses]);

  const typeChartData = useMemo(() => {
    return (Object.keys(TYPE_META) as ProviderBudgetEntryType[])
      .map((tp) => {
        const value = expenses
          .filter((x) => x.type === tp)
          .reduce((s, x) => s + (x.committedFcfa || x.plannedFcfa), 0);
        return {
          name: TYPE_META[tp].label,
          value,
          color: TYPE_META[tp].color,
        };
      })
      .filter((d) => d.value > 0);
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((x) => {
      if (typeFilter !== 'ALL' && x.type !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && x.category !== categoryFilter) return false;
      if (statusFilter === 'UNPAID') {
        const target = x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa;
        if (x.status === 'PAYE' && x.paidFcfa >= target) return false;
      } else if (statusFilter !== 'ALL' && x.status !== statusFilter) {
        return false;
      }
      if (envelopeFilter === 'UNASSIGNED') {
        if (x.envelopeId) return false;
      } else if (envelopeFilter !== 'ALL' && x.envelopeId !== envelopeFilter) {
        return false;
      }
      if (requestFilter !== 'ALL' && x.requestId !== requestFilter) return false;
      if (dateFrom && x.date < dateFrom) return false;
      if (dateTo && x.date > dateTo) return false;
      if (q) {
        const envTitle = x.envelopeId ? envelopeMap.get(x.envelopeId)?.title || '' : '';
        const reqObj = x.requestId ? requestMap.get(x.requestId) : undefined;
        const hay = `${x.label} ${x.supplierName} ${x.receiptRef || ''} ${x.notes || ''} ${envTitle} ${reqObj?.eventType || ''} ${reqObj?.clientCompany || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    expenses,
    search,
    typeFilter,
    categoryFilter,
    statusFilter,
    envelopeFilter,
    requestFilter,
    dateFrom,
    dateTo,
    envelopeMap,
    requestMap,
  ]);

  const filteredTotals = useMemo(() => {
    const planned = filteredExpenses.reduce((s, x) => s + x.plannedFcfa, 0);
    const committed = filteredExpenses.reduce((s, x) => s + x.committedFcfa, 0);
    const paid = filteredExpenses.reduce((s, x) => s + x.paidFcfa, 0);
    const remaining = filteredExpenses.reduce((s, x) => {
      const target = x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa;
      return s + Math.max(0, target - x.paidFcfa);
    }, 0);
    return { planned, committed, paid, remaining };
  }, [filteredExpenses]);

  type BudgetAlertItem = {
    id: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    title: string;
    detail: string;
    actionLabel?: string;
    onAction?: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  };

  const budgetAlerts = useMemo<BudgetAlertItem[]>(() => {
    const alerts: BudgetAlertItem[] = [];

    // 1. Envelope overruns and threshold warnings + margin checks
    envelopes.forEach((env) => {
      const envRows = expenses.filter(
        (x) =>
          x.envelopeId === env.id ||
          (env.requestId && x.requestId === env.requestId && !x.envelopeId),
      );
      const committed = envRows.reduce((s, x) => s + x.committedFcfa, 0);
      const allocated = env.allocatedBudgetFcfa || 0;

      if (allocated > 0) {
        const ratioPct = Math.round((committed / allocated) * 100);
        if (committed > allocated) {
          const overrun = committed - allocated;
          alerts.push({
            id: `env-over-${env.id}`,
            severity: 'CRITICAL',
            title: `Dépassement sur l’enveloppe « ${env.title} »`,
            detail: `Engagé ${formatFcfa(committed)} pour ${formatFcfa(allocated)} alloués (+${formatFcfa(overrun)} soit ${ratioPct}%).`,
            actionLabel: 'Voir les postes',
            onAction: () => {
              setEnvelopeFilter(env.id);
              setRequestFilter('ALL');
            },
            secondaryLabel: 'Ajuster budget',
            onSecondary: () => openEditEnvelopeModal(env),
          });
        } else if (ratioPct >= alertThresholdPct) {
          const available = allocated - committed;
          alerts.push({
            id: `env-warn-${env.id}`,
            severity: 'WARNING',
            title: `Seuil d’alerte atteint (${ratioPct}%) — « ${env.title} »`,
            detail: `Solde budgétaire disponible : ${formatFcfa(available)} sur ${formatFcfa(allocated)}.`,
            actionLabel: 'Filtrer l’enveloppe',
            onAction: () => {
              setEnvelopeFilter(env.id);
              setRequestFilter('ALL');
            },
            secondaryLabel: 'Ajuster budget',
            onSecondary: () => openEditEnvelopeModal(env),
          });
        }
      }

      if (env.requestId) {
        const linkedReq = requestMap.get(env.requestId);
        const rev = linkedReq ? linkedReq.providerTotalFcfa || linkedReq.amountFcfa || 0 : 0;
        if (rev > 0) {
          const marginFcfa = rev - committed;
          const marginPct = Math.round((marginFcfa / rev) * 100);
          if (marginFcfa < 0) {
            alerts.push({
              id: `margin-neg-${env.id}`,
              severity: 'CRITICAL',
              title: `Marge déficitaire sur « ${env.title} »`,
              detail: `Coûts engagés (${formatFcfa(committed)}) supérieurs au CA mission (${formatFcfa(rev)}). Perte estimée : ${formatFcfa(Math.abs(marginFcfa))}.`,
              actionLabel: 'Analyser la mission',
              onAction: () => {
                setEnvelopeFilter(env.id);
                setRequestFilter('ALL');
              },
            });
          } else if (marginPct < env.targetMarginPercent) {
            alerts.push({
              id: `margin-low-${env.id}`,
              severity: 'WARNING',
              title: `Marge sous l’objectif (${marginPct}% vs ${env.targetMarginPercent}%) — « ${env.title} »`,
              detail: `Marge nette actuelle : ${formatFcfa(marginFcfa)} sur un CA de ${formatFcfa(rev)}.`,
              actionLabel: 'Voir les postes',
              onAction: () => {
                setEnvelopeFilter(env.id);
                setRequestFilter('ALL');
              },
            });
          }
        }
      }
    });

    // 2. Expense lines exceeding planned amount
    const overrunLines = expenses.filter(
      (x) => x.plannedFcfa > 0 && x.committedFcfa > x.plannedFcfa,
    );
    if (overrunLines.length > 0) {
      const totalLineOverrun = overrunLines.reduce(
        (s, x) => s + (x.committedFcfa - x.plannedFcfa),
        0,
      );
      const firstLine = overrunLines[0];
      alerts.push({
        id: 'lines-over-planned',
        severity: 'WARNING',
        title: `${overrunLines.length} poste(s) au-dessus du prévisionnel (+${formatFcfa(totalLineOverrun)})`,
        detail: `Ex. « ${firstLine.label} » : engagé ${formatFcfa(firstLine.committedFcfa)} pour ${formatFcfa(firstLine.plannedFcfa)} prévus.`,
        actionLabel: 'Modifier le poste',
        onAction: () => openEditExpenseModal(firstLine),
      });
    }

    // 3. Pending supplier payments (Solde restant > 0)
    const unpaidLines = expenses.filter((x) => {
      const target = x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa;
      return x.status !== 'PAYE' || x.paidFcfa < target;
    });
    if (unpaidLines.length > 0) {
      const totalRemaining = unpaidLines.reduce((s, x) => {
        const target = x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa;
        return s + Math.max(0, target - x.paidFcfa);
      }, 0);
      if (totalRemaining > 0) {
        alerts.push({
          id: 'unpaid-suppliers',
          severity: 'INFO',
          title: `${unpaidLines.length} poste(s) avec solde restant à payer (${formatFcfa(totalRemaining)})`,
          detail: `Cliquez pour afficher uniquement les lignes à régler ou à solder à 100%.`,
          actionLabel: 'Afficher soldes restants',
          onAction: () => {
            setStatusFilter('UNPAID');
            setEnvelopeFilter('ALL');
            setRequestFilter('ALL');
          },
        });
      }
    }

    // 4. Unassigned expenses (Hors enveloppe)
    const unassignedLines = expenses.filter((x) => !x.envelopeId);
    if (unassignedLines.length > 0) {
      const unassignedCommitted = unassignedLines.reduce((s, x) => s + x.committedFcfa, 0);
      alerts.push({
        id: 'unassigned-expenses',
        severity: 'INFO',
        title: `${unassignedLines.length} dépense(s) hors enveloppe (${formatFcfa(unassignedCommitted)})`,
        detail: `Ces postes ne sont rattachés à aucune enveloppe budgétaire dédiée.`,
        actionLabel: 'Voir hors enveloppe',
        onAction: () => {
          setEnvelopeFilter('UNASSIGNED');
          setRequestFilter('ALL');
        },
      });
    }

    return alerts;
  }, [envelopes, expenses, alertThresholdPct, requestMap]);

  const activeEnvelope = useMemo(
    () =>
      envelopeFilter !== 'ALL' && envelopeFilter !== 'UNASSIGNED'
        ? envelopeMap.get(envelopeFilter) || null
        : null,
    [envelopeFilter, envelopeMap],
  );

  const activeRequest = useMemo(
    () =>
      requestFilter !== 'ALL'
        ? requestMap.get(requestFilter) || null
        : activeEnvelope?.requestId
          ? requestMap.get(activeEnvelope.requestId) || null
          : null,
    [requestFilter, requestMap, activeEnvelope],
  );

  const activeHeaderSummary = useMemo(() => {
    if (activeEnvelope) {
      const envRows = expenses.filter(
        (x) =>
          x.envelopeId === activeEnvelope.id ||
          (activeEnvelope.requestId && x.requestId === activeEnvelope.requestId && !x.envelopeId),
      );
      return {
        title: activeEnvelope.title,
        allocated: activeEnvelope.allocatedBudgetFcfa,
        committed: envRows.reduce((s, x) => s + x.committedFcfa, 0),
        paid: envRows.reduce((s, x) => s + x.paidFcfa, 0),
      };
    }
    if (activeRequest) {
      const reqRows = expenses.filter((x) => x.requestId === activeRequest.id);
      const rev = activeRequest.providerTotalFcfa || activeRequest.amountFcfa || 0;
      return {
        title: `${activeRequest.eventType} — ${activeRequest.clientCompany}`,
        allocated: rev,
        committed: reqRows.reduce((s, x) => s + x.committedFcfa, 0),
        paid: reqRows.reduce((s, x) => s + x.paidFcfa, 0),
      };
    }
    return {
      title: 'Toutes les enveloppes & prestations',
      allocated: summary.totalAllocated,
      committed: summary.totalCommitted,
      paid: summary.totalPaid,
    };
  }, [activeEnvelope, activeRequest, expenses, summary]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    typeFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    envelopeFilter !== 'ALL' ||
    requestFilter !== 'ALL' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  function resetAllFilters() {
    setSearch('');
    setTypeFilter('ALL');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setEnvelopeFilter('ALL');
    setRequestFilter('ALL');
    setDateFrom('');
    setDateTo('');
    onClearInitialFilter?.();
  }

  async function handleRefreshNow() {
    setRefreshing(true);
    try {
      await onRefreshDashboard();
      onNotify('Suivi budgétaire actualisé en temps réel.');
    } finally {
      setRefreshing(false);
    }
  }

  function openNewExpenseModal(opts?: { envelopeId?: string; requestId?: string }) {
    setEditingExpense(null);
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpType('ACHAT');
    setExpCategory('ACHATS_FOURNITURES');
    setExpLabel('');
    setExpSupplier('');
    setExpEnvelopeId(opts?.envelopeId || '');
    const linkedEnv = opts?.envelopeId ? envelopeMap.get(opts.envelopeId) : undefined;
    setExpRequestId(opts?.requestId || linkedEnv?.requestId || '');
    setExpQty(1);
    setExpUnitCost(50000);
    setExpPlanned(50000);
    setExpCommitted(50000);
    setExpPaid(0);
    setExpMethod('WAVE_OM');
    setExpReceiptRef('');
    setExpNotes('');
    setExpenseModalOpen(true);
  }

  function openEditExpenseModal(item: ProviderBudgetExpense) {
    setEditingExpense(item);
    setExpDate(item.date);
    setExpType(item.type);
    setExpCategory(item.category);
    setExpLabel(item.label);
    setExpSupplier(item.supplierName);
    setExpEnvelopeId(item.envelopeId || '');
    setExpRequestId(item.requestId || '');
    setExpQty(item.quantity || 1);
    setExpUnitCost(item.unitCostFcfa || 0);
    setExpPlanned(item.plannedFcfa || 0);
    setExpCommitted(item.committedFcfa || 0);
    setExpPaid(item.paidFcfa || 0);
    setExpMethod(item.paymentMethod || 'WAVE_OM');
    setExpReceiptRef(item.receiptRef || '');
    setExpNotes(item.notes || '');
    setExpenseModalOpen(true);
  }

  async function handleQuickAddPost(e: React.FormEvent) {
    e.preventDefault();
    if (!quickLabel.trim()) return;
    setBusy(true);
    try {
      const committedNum = Math.max(0, Number(quickCommitted) || 0);
      const paidNum = Math.max(0, Number(quickPaid) || 0);
      const plannedNum =
        quickPlanned.trim() !== ''
          ? Math.max(0, Number(quickPlanned) || 0)
          : Math.max(committedNum, paidNum);

      const targetEnvelopeId =
        quickEnvelopeId ||
        (envelopeFilter !== 'ALL' && envelopeFilter !== 'UNASSIGNED' ? envelopeFilter : '');
      const linkedEnv = targetEnvelopeId ? envelopeMap.get(targetEnvelopeId) : undefined;
      const targetRequestId =
        linkedEnv?.requestId || (requestFilter !== 'ALL' ? requestFilter : '');

      const res = await fetch('/api/provider/budget/expenses', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          date: new Date().toISOString().slice(0, 10),
          type: quickType,
          category: quickCategory,
          label: quickLabel.trim(),
          supplierName: quickSupplier.trim() || 'Fournisseur / Interne',
          envelopeId: targetEnvelopeId || null,
          requestId: targetRequestId || null,
          quantity: 1,
          unitCostFcfa: plannedNum || committedNum,
          plannedFcfa: plannedNum,
          committedFcfa: committedNum,
          paidFcfa: paidNum,
          paymentMethod: 'WAVE_OM',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Impossible d’ajouter le poste budgétaire.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      setQuickLabel('');
      setQuickSupplier('');
      setQuickPlanned('');
      setQuickPaid('0');
      onNotify(`Poste budgétaire « ${quickLabel.trim()} » ajouté.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!expLabel.trim()) return;
    setBusy(true);
    try {
      const endpoint = editingExpense
        ? `/api/provider/budget/expenses/${editingExpense.id}`
        : '/api/provider/budget/expenses';
      const method = editingExpense ? 'PATCH' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          date: expDate,
          type: expType,
          category: expCategory,
          label: expLabel.trim(),
          supplierName: expSupplier.trim() || 'Fournisseur local',
          envelopeId: expEnvelopeId || null,
          requestId: expRequestId || null,
          quantity: Math.max(1, Number(expQty) || 1),
          unitCostFcfa: Math.max(0, Number(expUnitCost) || 0),
          plannedFcfa: Math.max(0, Number(expPlanned) || 0),
          committedFcfa: Math.max(0, Number(expCommitted) || 0),
          paidFcfa: Math.max(0, Number(expPaid) || 0),
          paymentMethod: expMethod,
          receiptRef: expReceiptRef.trim(),
          notes: expNotes.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Impossible d’enregistrer cette ligne budgétaire.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      setExpenseModalOpen(false);
      onNotify(
        editingExpense
          ? `Achat / dépense « ${expLabel.trim()} » mis à jour.`
          : `Achat / dépense « ${expLabel.trim()} » enregistré dans le suivi budgétaire.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickExpensePatch(
    expenseId: string,
    payload: Record<string, unknown>,
    successMsg: string,
  ) {
    setBusy(true);
    try {
      const res = await fetch(`/api/provider/budget/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Mise à jour impossible.', true);
        return false;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      onNotify(successMsg);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateExpense(item: ProviderBudgetExpense) {
    setBusy(true);
    try {
      const res = await fetch('/api/provider/budget/expenses', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          envelopeId: item.envelopeId,
          requestId: item.requestId,
          date: new Date().toISOString().slice(0, 10),
          type: item.type,
          category: item.category,
          label: `${item.label} (Copie)`,
          supplierName: item.supplierName,
          quantity: item.quantity,
          unitCostFcfa: item.unitCostFcfa,
          plannedFcfa: item.plannedFcfa,
          committedFcfa: item.committedFcfa,
          paidFcfa: 0,
          paymentMethod: item.paymentMethod,
          notes: item.notes,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Duplication impossible.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      onNotify(`Ligne dupliquée : « ${item.label} ».`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteExpense(expenseId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/provider/budget/expenses/${expenseId}`, {
        method: 'DELETE',
        headers: authHeaders,
        credentials: 'include',
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Suppression impossible.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      setConfirmDeleteExpenseId(null);
      onNotify('Achat / dépense supprimé.');
    } finally {
      setBusy(false);
    }
  }

  function openNewEnvelopeModal() {
    setEditingEnvelope(null);
    setEnvTitle('');
    setEnvRequestId('');
    setEnvAllocated(300000);
    setEnvTargetMargin(30);
    setEnvNotes('');
    setEnvelopeModalOpen(true);
  }

  function openEditEnvelopeModal(env: ProviderBudgetEnvelope) {
    setEditingEnvelope(env);
    setEnvTitle(env.title);
    setEnvRequestId(env.requestId || '');
    setEnvAllocated(env.allocatedBudgetFcfa);
    setEnvTargetMargin(env.targetMarginPercent);
    setEnvNotes(env.notes || '');
    setEnvelopeModalOpen(true);
  }

  async function handleSubmitEnvelope(e: React.FormEvent) {
    e.preventDefault();
    if (!envTitle.trim()) return;
    setBusy(true);
    try {
      const endpoint = editingEnvelope
        ? `/api/provider/budget/envelopes/${editingEnvelope.id}`
        : '/api/provider/budget/envelopes';
      const method = editingEnvelope ? 'PATCH' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          title: envTitle.trim(),
          requestId: envRequestId || null,
          allocatedBudgetFcfa: Math.max(0, Number(envAllocated) || 0),
          targetMarginPercent: Math.max(0, Math.min(100, Number(envTargetMargin) || 0)),
          notes: envNotes.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Impossible d’enregistrer l’enveloppe budgétaire.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      setEnvelopeModalOpen(false);
      onNotify(
        editingEnvelope
          ? `Enveloppe « ${envTitle.trim()} » mise à jour.`
          : `Enveloppe budgétaire « ${envTitle.trim()} » créée.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEnvelope(envelopeId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/provider/budget/envelopes/${envelopeId}`, {
        method: 'DELETE',
        headers: authHeaders,
        credentials: 'include',
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Suppression impossible.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      if (envelopeFilter === envelopeId) setEnvelopeFilter('ALL');
      setConfirmDeleteEnvelopeId(null);
      onNotify('Enveloppe budgétaire supprimée (les dépenses associées restent conservées).');
    } finally {
      setBusy(false);
    }
  }

  function openPartialPayModal(item: ProviderBudgetExpense) {
    const base = item.committedFcfa > 0 ? item.committedFcfa : item.plannedFcfa;
    const remaining = Math.max(1, base - item.paidFcfa);
    setPayModalExpense(item);
    setPayAmount(remaining);
    setPayMethod(item.paymentMethod || 'WAVE_OM');
    setPayReceiptRef(item.receiptRef || '');
  }

  async function handleSubmitPartialPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payModalExpense || payAmount <= 0) return;
    const ok = await handleQuickExpensePatch(
      payModalExpense.id,
      {
        payDeltaFcfa: Math.round(payAmount),
        paymentMethod: payMethod,
        receiptRef: payReceiptRef.trim() || payModalExpense.receiptRef,
      },
      `Règlement de ${formatFcfa(payAmount)} enregistré pour « ${payModalExpense.label} ».`,
    );
    if (ok) setPayModalExpense(null);
  }

  async function handleImportFromRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!importRequestId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/provider/budget/import-from-request/${importRequestId}`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({ targetMarginPercent: importMarginPct }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        budgetEnvelopes?: ProviderBudgetEnvelope[];
        budgetExpenses?: ProviderBudgetExpense[];
        addedLines?: number;
        envelope?: ProviderBudgetEnvelope;
        error?: string;
      };
      if (!res.ok || !json.budgetEnvelopes || !json.budgetExpenses) {
        onNotify(json.error || 'Import impossible.', true);
        return;
      }
      onBudgetUpdated(json.budgetEnvelopes, json.budgetExpenses);
      setImportModalOpen(false);
      if (json.envelope) setEnvelopeFilter(json.envelope.id);
      onNotify(
        `Enveloppe créée & ${json.addedLines ?? 0} poste(s) prévisionnel(s) importé(s) depuis le devis.`,
      );
    } finally {
      setBusy(false);
    }
  }

  function handleExportCsv() {
    downloadCsv(
      `suivi-budgetaire-prestataire-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Date',
        'Type',
        'Catégorie',
        'Libellé',
        'Fournisseur',
        'Enveloppe / Mission',
        'Qté',
        'Coût unitaire (FCFA)',
        'Prévu (FCFA)',
        'Engagé (FCFA)',
        'Payé (FCFA)',
        'Reste à payer (FCFA)',
        'Mode règlement',
        'Référence pièce',
        'Statut',
      ],
      filteredExpenses.map((x) => {
        const env = x.envelopeId ? envelopeMap.get(x.envelopeId)?.title : '';
        const reqObj = x.requestId ? requestMap.get(x.requestId) : undefined;
        const missionLabel = env || (reqObj ? `${reqObj.eventType} (${reqObj.clientCompany})` : 'Exploitation générale');
        const rem = Math.max(0, (x.committedFcfa || x.plannedFcfa) - x.paidFcfa);
        return [
          x.date,
          TYPE_META[x.type].label,
          CATEGORY_META[x.category].label,
          x.label,
          x.supplierName,
          missionLabel,
          x.quantity,
          x.unitCostFcfa,
          x.plannedFcfa,
          x.committedFcfa,
          x.paidFcfa,
          rem,
          PAYMENT_METHOD_LABELS[x.paymentMethod],
          x.receiptRef || '',
          STATUS_META[x.status].label,
        ];
      }),
    );
    onNotify('Export CSV du suivi budgétaire téléchargé.');
  }

  return (
    <div className="space-y-6 no-print">
      {/* Header & Global Active Actions */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-amber-500" />
              Suivi Budgétaire, Achats &amp; Dépenses en Temps Réel
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Sync {lastSyncedAt}
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Pilotez vos enveloppes par mission, achats fournisseurs, locations, cachets et marge nette en FCFA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing || busy}
            onClick={() => void handleRefreshNow()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            disabled={busy || requests.length === 0}
            onClick={() => {
              setImportRequestId(requests[0]?.id || '');
              setImportMarginPct(30);
              setImportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 hover:bg-purple-100 text-purple-800 dark:text-purple-200 text-xs font-bold disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Importer d’un devis
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={openNewEnvelopeModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 text-amber-900 dark:text-amber-200 text-xs font-bold"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Nouvelle enveloppe
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openNewExpenseModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nouvel achat / dépense
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 6 Real-Time Financial KPI Cards (2 balanced rows of 3 on desktop so FCFA never wraps) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs flex flex-col justify-between gap-2.5 transition hover:border-amber-300 dark:hover:border-amber-700/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Budget Alloué
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-gray-900 dark:text-gray-100 whitespace-nowrap">
            {formatFcfa(summary.totalAllocated)}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800/80">
            <span>{envelopes.length} enveloppe(s) active(s)</span>
            <span className="font-mono">Prévu : {formatFcfa(summary.totalPlanned)}</span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs flex flex-col justify-between gap-2.5 transition hover:border-blue-300 dark:hover:border-blue-700/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Engagé (Achats &amp; Coûts)
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-gray-900 dark:text-gray-100 whitespace-nowrap">
            {formatFcfa(summary.totalCommitted)}
          </div>
          <div className="space-y-1.5 pt-1 border-t border-gray-100 dark:border-gray-800/80">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-blue-600 dark:text-blue-400 font-semibold">
                {summary.budgetUtilizationPct}% du budget alloué
              </span>
              <span className="text-gray-400">{expenses.length} poste(s)</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  summary.budgetUtilizationPct > 100
                    ? 'bg-rose-500'
                    : summary.budgetUtilizationPct >= alertThresholdPct
                      ? 'bg-amber-500'
                      : 'bg-blue-500'
                }`}
                style={{ width: `${Math.min(100, summary.budgetUtilizationPct)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs flex flex-col justify-between gap-2.5 transition hover:border-emerald-300 dark:hover:border-emerald-700/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Décaissé Réel (Payé)
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            {formatFcfa(summary.totalPaid)}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800/80">
            <span>
              {expenses.filter((x) => x.status === 'PAYE').length}/{expenses.length} poste(s) soldé(s)
            </span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {summary.totalCommitted > 0
                ? `${Math.round((summary.totalPaid / summary.totalCommitted) * 100)}% réglé`
                : '0% réglé'}
            </span>
          </div>
        </div>

        <div
          className={`p-4 rounded-xl border shadow-xs flex flex-col justify-between gap-2.5 transition ${
            summary.remainingToPay > 0
              ? 'border-orange-200 dark:border-orange-900/70 bg-orange-50/30 dark:bg-orange-950/10'
              : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Solde Restant à Payer
            </span>
            <div className="w-8 h-8 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-orange-700 dark:text-orange-400 whitespace-nowrap">
            {formatFcfa(summary.remainingToPay)}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800/80">
            <span>{summary.pendingExpensesCount} ligne(s) en attente</span>
            {summary.remainingToPay > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('UNPAID');
                  setEnvelopeFilter('ALL');
                  setRequestFilter('ALL');
                }}
                className="font-semibold text-orange-700 dark:text-orange-300 hover:underline"
              >
                Filtrer
              </button>
            )}
          </div>
        </div>

        <div
          className={`p-4 rounded-xl border shadow-xs flex flex-col justify-between gap-2.5 transition ${
            summary.budgetRemaining < 0
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20'
              : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Disponible / Écart Enveloppes
            </span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                summary.budgetRemaining < 0
                  ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600'
              }`}
            >
              {summary.budgetRemaining < 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums tracking-tight whitespace-nowrap ${
              summary.budgetRemaining < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-gray-900 dark:text-gray-100'
            }`}
          >
            {formatFcfa(summary.budgetRemaining)}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 pt-1 border-t border-gray-100 dark:border-gray-800/80">
            {summary.budgetRemaining < 0 ? (
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                Dépassement budgétaire détecté
              </span>
            ) : (
              'Marge budgétaire disponible'
            )}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xs flex flex-col justify-between gap-2.5 transition hover:border-purple-300 dark:hover:border-purple-700/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
              Marge Nette Estimée
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-purple-700 dark:text-purple-300 whitespace-nowrap">
            {formatFcfa(summary.estimatedMarginFcfa)}
          </div>
          <div className="text-[11px] text-purple-700 dark:text-purple-300 font-semibold flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800/80">
            <span>Taux : {summary.estimatedMarginPct}%</span>
            <span className="font-mono text-gray-500 dark:text-gray-400">
              CA {formatFcfa(summary.confirmedOrInvoicedRevenue)}
            </span>
          </div>
        </div>
      </div>

      {/* Real-Time Budget Alerts Banner / Panel */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                budgetAlerts.some((a) => a.severity === 'CRITICAL')
                  ? 'bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                  : budgetAlerts.some((a) => a.severity === 'WARNING')
                    ? 'bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Alertes Budgétaires en Temps Réel
                </h4>
                {budgetAlerts.filter((a) => a.severity === 'CRITICAL').length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
                    {budgetAlerts.filter((a) => a.severity === 'CRITICAL').length} critique(s)
                  </span>
                )}
                {budgetAlerts.filter((a) => a.severity === 'WARNING').length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                    {budgetAlerts.filter((a) => a.severity === 'WARNING').length} attention
                  </span>
                )}
                {budgetAlerts.filter((a) => a.severity === 'INFO').length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
                    {budgetAlerts.filter((a) => a.severity === 'INFO').length} suivi(s)
                  </span>
                )}
                {budgetAlerts.length === 0 && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                    Situation saine
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
              <span>Seuil d’alerte :</span>
              <select
                value={alertThresholdPct}
                onChange={(e) => setAlertThresholdPct(Number(e.target.value))}
                className="px-2 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-semibold text-gray-800 dark:text-gray-200"
              >
                <option value={75}>75%</option>
                <option value={80}>80%</option>
                <option value={85}>85%</option>
                <option value={90}>90%</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setAlertsExpanded((v) => !v)}
              className="px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              {alertsExpanded ? 'Réduire' : `Afficher (${budgetAlerts.length})`}
            </button>
          </div>
        </div>

        {alertsExpanded && (
          budgetAlerts.length === 0 ? (
            <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              Aucune alerte budgétaire critique — vos enveloppes, marges cibles et règlements sont maîtrisés.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {budgetAlerts.map((alert) => {
                const borderAccent =
                  alert.severity === 'CRITICAL'
                    ? 'border-l-4 border-l-rose-500 border-gray-200 dark:border-gray-800'
                    : alert.severity === 'WARNING'
                      ? 'border-l-4 border-l-amber-500 border-gray-200 dark:border-gray-800'
                      : 'border-l-4 border-l-blue-500 border-gray-200 dark:border-gray-800';
                const iconBox =
                  alert.severity === 'CRITICAL'
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                    : alert.severity === 'WARNING'
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                      : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400';
                const badgeClass =
                  alert.severity === 'CRITICAL'
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    : alert.severity === 'WARNING'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300';
                const badgeLabel =
                  alert.severity === 'CRITICAL'
                    ? 'Critique'
                    : alert.severity === 'WARNING'
                      ? 'Attention'
                      : 'Suivi';

                return (
                  <div
                    key={alert.id}
                    className={`p-3.5 rounded-xl border bg-gray-50/50 dark:bg-gray-950/50 flex flex-col justify-between gap-3 ${borderAccent}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}>
                        {alert.severity === 'CRITICAL' ? (
                          <ShieldAlert className="w-4 h-4" />
                        ) : alert.severity === 'WARNING' ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <Receipt className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                          <div className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {alert.title}
                          </div>
                        </div>
                        <div className="text-[11px] text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                          {alert.detail}
                        </div>
                      </div>
                    </div>

                    {(alert.actionLabel || alert.secondaryLabel) && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-gray-200/70 dark:border-gray-800/80">
                        {alert.secondaryLabel && alert.onSecondary && (
                          <button
                            type="button"
                            onClick={alert.onSecondary}
                            className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 text-gray-700 dark:text-gray-200 text-[11px] font-semibold"
                          >
                            {alert.secondaryLabel}
                          </button>
                        )}
                        {alert.actionLabel && alert.onAction && (
                          <button
                            type="button"
                            onClick={alert.onAction}
                            className="px-2.5 py-1 rounded-lg bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 hover:opacity-90 text-[11px] font-bold"
                          >
                            {alert.actionLabel}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Context Envelope Switcher Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setEnvelopeFilter('ALL');
            setRequestFilter('ALL');
            onClearInitialFilter?.();
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
            envelopeFilter === 'ALL' && requestFilter === 'ALL'
              ? 'bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 border-gray-900 dark:border-amber-400 shadow-xs'
              : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:bg-gray-50'
          }`}
        >
          Toutes les enveloppes ({expenses.length})
        </button>
        {envelopes.map((env) => {
          const isSelected = envelopeFilter === env.id;
          const envCount = expenses.filter(
            (x) =>
              x.envelopeId === env.id ||
              (env.requestId && x.requestId === env.requestId && !x.envelopeId),
          ).length;
          return (
            <button
              key={env.id}
              type="button"
              onClick={() => {
                setEnvelopeFilter(env.id);
                setRequestFilter('ALL');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                isSelected
                  ? 'bg-amber-400 text-gray-950 border-amber-500 font-bold shadow-xs'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:bg-amber-50/60 dark:hover:bg-amber-950/20'
              }`}
            >
              {env.title} ({envCount})
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setEnvelopeFilter('UNASSIGNED');
            setRequestFilter('ALL');
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
            envelopeFilter === 'UNASSIGNED'
              ? 'bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 border-gray-900 dark:border-amber-400'
              : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-800 hover:bg-gray-50'
          }`}
        >
          Hors enveloppe
        </button>
      </div>

      {/* MAIN BUDGET PANEL (ADAPTED TO REFERENCE SUIVI BUDGÉTAIRE MODEL) */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
              Suivi Budgétaire — {activeHeaderSummary.title}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums mt-0.5">
              Enveloppe : {formatFcfa(activeHeaderSummary.allocated)} · Engagé :{' '}
              {formatFcfa(activeHeaderSummary.committed)} · Payé :{' '}
              {formatFcfa(activeHeaderSummary.paid)} ·{' '}
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                Solde restant : {formatFcfa(Math.max(0, activeHeaderSummary.committed - activeHeaderSummary.paid))}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeEnvelope && (
              <>
                <button
                  type="button"
                  onClick={() => openEditEnvelopeModal(activeEnvelope)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Éditer enveloppe
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                showAdvancedFilters || hasActiveFilters
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Filtres{hasActiveFilters ? ' (actifs)' : ''}
            </button>
            <button
              type="button"
              onClick={() =>
                openNewExpenseModal({
                  envelopeId: activeEnvelope?.id,
                  requestId: activeRequest?.id,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 text-xs font-semibold text-gray-700 dark:text-gray-200"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-500" />
              Saisie complète
            </button>
          </div>
        </div>

        {/* Inline Quick-Add Form matching reference model */}
        <form
          onSubmit={(e) => void handleQuickAddPost(e)}
          className="space-y-2.5 p-3.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <input
              type="text"
              required
              value={quickLabel}
              onChange={(e) => setQuickLabel(e.target.value)}
              placeholder="Intitulé du poste (ex. Sonorisation)"
              className="lg:col-span-2 px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
            />
            <input
              type="text"
              value={quickSupplier}
              onChange={(e) => setQuickSupplier(e.target.value)}
              placeholder="Prestataire / Fournisseur"
              className="px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
            />
            <input
              type="number"
              min={0}
              value={quickCommitted}
              onChange={(e) => setQuickCommitted(e.target.value)}
              placeholder="Engagé FCFA"
              title="Montant engagé (FCFA)"
              className="px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
            />
            <input
              type="number"
              min={0}
              value={quickPaid}
              onChange={(e) => setQuickPaid(e.target.value)}
              placeholder="Payé FCFA"
              title="Montant déjà payé (FCFA)"
              className="px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-1 transition"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Ajouter poste
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-gray-200/70 dark:border-gray-800/70">
            <select
              value={quickType}
              onChange={(e) => setQuickType(e.target.value as ProviderBudgetEntryType)}
              className="px-2.5 py-1 text-[11px] rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200"
              title="Nature"
            >
              {(Object.keys(TYPE_META) as ProviderBudgetEntryType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].label}
                </option>
              ))}
            </select>
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as ProviderBudgetCategory)}
              className="px-2.5 py-1 text-[11px] rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200"
              title="Catégorie"
            >
              {(Object.keys(CATEGORY_META) as ProviderBudgetCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
            <select
              value={quickEnvelopeId}
              onChange={(e) => setQuickEnvelopeId(e.target.value)}
              className="px-2.5 py-1 text-[11px] rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200"
              title="Enveloppe cible"
            >
              <option value="">Hors enveloppe / Général</option>
              {envelopes.map((env) => (
                <option key={env.id} value={env.id}>
                  Enveloppe : {env.title}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              value={quickPlanned}
              onChange={(e) => setQuickPlanned(e.target.value)}
              placeholder="Prévu (optionnel, défaut = Engagé)"
              className="w-52 px-2.5 py-1 text-[11px] font-mono rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
            />
          </div>
        </form>

        {/* Optional Multi-Criteria Filter Bar */}
        {(showAdvancedFilters || hasActiveFilters) && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 p-3 rounded-xl bg-gray-50/70 dark:bg-gray-950/60 border border-gray-200 dark:border-gray-800">
              <div className="relative xl:col-span-2">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher poste, fournisseur, N° reçu..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ProviderBudgetEntryType)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              >
                <option value="ALL">Tous types</option>
                {(Object.keys(TYPE_META) as ProviderBudgetEntryType[]).map((t) => (
                  <option key={t} value={t}>
                    {TYPE_META[t].label}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ProviderBudgetCategory)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              >
                <option value="ALL">Toutes catégories</option>
                {(Object.keys(CATEGORY_META) as ProviderBudgetCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'UNPAID' | ProviderBudgetExpenseStatus)
                }
                className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              >
                <option value="ALL">Tous statuts</option>
                <option value="UNPAID">Avec solde restant à payer</option>
                {(Object.keys(STATUS_META) as ProviderBudgetExpenseStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5 xl:col-span-2">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="Du"
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Au"
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                />
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    title="Réinitialiser filtres"
                    className="p-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-gray-500 font-mono">
              {filteredExpenses.length} poste(s) affiché(s) · Prévu {formatFcfa(filteredTotals.planned)} ·
              Engagé {formatFcfa(filteredTotals.committed)} · Payé {formatFcfa(filteredTotals.paid)} ·{' '}
              Solde restant : {formatFcfa(filteredTotals.remaining)}
            </p>
          </div>
        )}

        {/* Clean 6-Column Table modeled after reference Suivi Budgétaire */}
        {filteredExpenses.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-gray-200 dark:border-gray-800 space-y-2.5">
            <p className="text-xs text-gray-500">
              Aucun poste budgétaire enregistré pour cette sélection.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Tout afficher
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Poste de dépense</th>
                  <th className="py-2.5 px-4 font-semibold">Prestataire / Fournisseur</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Prévu</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Engagé</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Payé</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredExpenses.map((item) => {
                  const typeMeta = TYPE_META[item.type];
                  const catMeta = CATEGORY_META[item.category];
                  const env = item.envelopeId ? envelopeMap.get(item.envelopeId) : undefined;
                  const reqObj = item.requestId ? requestMap.get(item.requestId) : undefined;
                  const baseTarget = item.committedFcfa > 0 ? item.committedFcfa : item.plannedFcfa;
                  const remaining = Math.max(0, baseTarget - item.paidFcfa);
                  const canSettle100 = item.status !== 'PAYE' || item.paidFcfa < baseTarget;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-gray-50/70 dark:hover:bg-gray-800/30 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-gray-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{catMeta.label}</span>
                          <span>·</span>
                          <span>{typeMeta.label}</span>
                          <span>·</span>
                          <span className="font-mono">{item.date}</span>
                          {item.receiptRef && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-gray-600 dark:text-gray-400">
                                {item.receiptRef}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-gray-600 dark:text-gray-400">
                        <div className="font-medium text-gray-700 dark:text-gray-300">
                          {item.supplierName || 'Interne'}
                        </div>
                        {!activeEnvelope && (env || reqObj) && (
                          <div className="text-[11px] text-gray-400 truncate max-w-[220px]">
                            {env ? env.title : `${reqObj?.eventType} (${reqObj?.clientCompany})`}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300 whitespace-nowrap">
                        {formatFcfa(item.plannedFcfa)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                        {formatFcfa(item.committedFcfa)}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                          {formatFcfa(item.paidFcfa)}
                        </div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                            remaining > 0
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Solde restant : {formatFcfa(remaining)}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteExpenseId === item.id ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className="text-[11px] text-rose-600 font-semibold">
                              Supprimer ?
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteExpense(item.id)}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                            >
                              Oui
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExpenseId(null)}
                              className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 text-[11px]"
                            >
                              Non
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {item.status === 'PREVU' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleQuickExpensePatch(
                                    item.id,
                                    { markCommitted: true },
                                    `Poste « ${item.label} » engagé.`,
                                  )
                                }
                                title="Engager ce poste"
                                className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-500 text-gray-950 text-[11px] font-bold"
                              >
                                Engager
                              </button>
                            )}
                            {canSettle100 && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => openPartialPayModal(item)}
                                  title="Enregistrer un règlement partiel / acompte"
                                  className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 text-gray-700 dark:text-gray-200 text-[11px] font-semibold"
                                >
                                  Régler
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleQuickExpensePatch(
                                      item.id,
                                      { markPaid: true },
                                      `Poste « ${item.label} » soldé à 100%.`,
                                    )
                                  }
                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                                >
                                  Solder 100%
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditExpenseModal(item)}
                              title="Modifier ce poste"
                              className="p-1.5 rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDuplicateExpense(item)}
                              title="Dupliquer ce poste"
                              className="p-1.5 rounded border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExpenseId(item.id)}
                              title="Supprimer ce poste"
                              className="p-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-gray-50 dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800">
                <tr>
                  <td colSpan={2} className="py-3 px-4 text-xs font-bold text-gray-700 dark:text-gray-200">
                    Total ({filteredExpenses.length} poste{filteredExpenses.length > 1 ? 's' : ''})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                    {formatFcfa(filteredTotals.planned)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                    {formatFcfa(filteredTotals.committed)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                      {formatFcfa(filteredTotals.paid)}
                    </div>
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-0.5 font-semibold ${
                        filteredTotals.remaining > 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      Solde restant : {formatFcfa(filteredTotals.remaining)}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right text-[11px] font-semibold text-gray-500 whitespace-nowrap">
                    {filteredTotals.remaining > 0
                      ? `${filteredExpenses.filter((x) => (x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa) > x.paidFcfa).length} à solder`
                      : 'Tout soldé'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Prévu vs Engagé vs Payé par Catégorie (FCFA)
            </h4>
            <span className="text-[11px] text-gray-500">Temps réel</span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatFcfa(Number(val ?? 0))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Prevu" name="Prévu" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Engage" name="Engagé" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Paye" name="Payé" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 shadow-sm">
          <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-3">
            Répartition par Nature d’Opération
          </h4>
          {typeChartData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-gray-400">
              Ajoutez un achat ou une dépense pour visualiser la répartition.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={typeChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {typeChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatFcfa(Number(val ?? 0))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Budget Envelopes Section */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Enveloppes Budgétaires &amp; Budgets par Mission ({envelopes.length})
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Suivez la consommation de chaque chantier ou enveloppe et basculez d’un clic vers son tableau.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewEnvelopeModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter enveloppe
          </button>
        </div>

        {envelopes.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-gray-200 dark:border-gray-800 text-xs text-gray-500">
            Aucune enveloppe budgétaire définie. Créez-en une ou importez un devis.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {envelopes.map((env) => {
              const linkedReq = env.requestId ? requestMap.get(env.requestId) : undefined;
              const envExpenses = expenses.filter(
                (x) =>
                  x.envelopeId === env.id ||
                  (env.requestId && x.requestId === env.requestId && !x.envelopeId),
              );
              const committed = envExpenses.reduce((s, x) => s + x.committedFcfa, 0);
              const paid = envExpenses.reduce((s, x) => s + x.paidFcfa, 0);
              const planned = envExpenses.reduce((s, x) => s + x.plannedFcfa, 0);
              const unpaidBalance = envExpenses.reduce((s, x) => {
                const target = x.committedFcfa > 0 ? x.committedFcfa : x.plannedFcfa;
                return s + Math.max(0, target - x.paidFcfa);
              }, 0);
              const remaining = env.allocatedBudgetFcfa - committed;
              const pct =
                env.allocatedBudgetFcfa > 0
                  ? Math.round((committed / env.allocatedBudgetFcfa) * 100)
                  : 0;
              const barPct = Math.min(100, pct);
              const isOver = env.allocatedBudgetFcfa > 0 && committed > env.allocatedBudgetFcfa;
              const isWarn = !isOver && pct >= alertThresholdPct;
              const isFiltered = envelopeFilter === env.id;

              return (
                <div
                  key={env.id}
                  className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition shadow-xs ${
                    isFiltered
                      ? 'border-amber-400 dark:border-amber-600 bg-amber-50/30 dark:bg-amber-950/20 ring-1 ring-amber-400/50'
                      : isOver
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50/25 dark:bg-rose-950/10'
                        : isWarn
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/20 dark:bg-amber-950/10'
                          : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                          {env.title}
                        </div>
                        {linkedReq ? (
                          <div className="text-[11px] text-blue-700 dark:text-blue-300 mt-0.5 truncate">
                            Mission : {linkedReq.clientCompany} · CA{' '}
                            {formatFcfa(linkedReq.providerTotalFcfa || linkedReq.amountFcfa)}
                          </div>
                        ) : (
                          <div className="text-[11px] text-gray-500 mt-0.5">
                            Enveloppe transversale · Marge cible {env.targetMarginPercent}%
                          </div>
                        )}
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-bold font-mono ${
                          isOver
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : isWarn
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOver ? 'bg-rose-500' : isWarn ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-gray-50/80 dark:bg-gray-950/60 border border-gray-100 dark:border-gray-800/80 text-[11px]">
                      <div>
                        <div className="text-gray-500 dark:text-gray-400 text-[10px]">Alloué</div>
                        <div className="font-mono font-bold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                          {formatFcfa(env.allocatedBudgetFcfa)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-gray-500 dark:text-gray-400 text-[10px]">Engagé</div>
                        <div className="font-mono font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                          {formatFcfa(committed)}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-500 dark:text-gray-400 text-[10px]">Payé</div>
                        <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatFcfa(paid)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-gray-500 dark:text-gray-400 text-[10px]">
                          Solde restant
                        </div>
                        <div
                          className={`font-mono font-bold whitespace-nowrap ${
                            unpaidBalance > 0
                              ? 'text-orange-700 dark:text-orange-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatFcfa(unpaidBalance)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
                      <span>
                        {envExpenses.length} poste(s) · Prévu {formatFcfa(planned)}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          remaining < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        Dispo : {formatFcfa(remaining)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        openNewExpenseModal({ envelopeId: env.id, requestId: env.requestId })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-[11px] font-bold"
                    >
                      <Plus className="w-3 h-3" />
                      Ajouter poste
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvelopeFilter(isFiltered ? 'ALL' : env.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        isFiltered
                          ? 'border-amber-500 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200'
                          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {isFiltered ? 'Tout afficher' : 'Filtrer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditEnvelopeModal(env)}
                      title="Modifier l’enveloppe"
                      className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-100"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    {confirmDeleteEnvelopeId === env.id ? (
                      <div className="inline-flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteEnvelope(env.id)}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold"
                        >
                          Oui
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEnvelopeId(null)}
                          className="px-2 py-0.5 rounded border border-gray-300 text-[11px]"
                        >
                          Non
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEnvelopeId(env.id)}
                        title="Supprimer l’enveloppe"
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 ml-auto"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL 1: ADD / EDIT EXPENSE OR PURCHASE */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-2xl w-full shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-amber-500" />
                {editingExpense
                  ? 'Modifier l’achat / la dépense'
                  : 'Enregistrer un achat ou une dépense'}
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitExpense(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Nature *
                  </label>
                  <select
                    value={expType}
                    onChange={(e) => setExpType(e.target.value as ProviderBudgetEntryType)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    {(Object.keys(TYPE_META) as ProviderBudgetEntryType[]).map((t) => (
                      <option key={t} value={t}>
                        {TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Catégorie *
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ProviderBudgetCategory)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    {(Object.keys(CATEGORY_META) as ProviderBudgetCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Libellé de l’achat / dépense *
                  </label>
                  <input
                    type="text"
                    required
                    value={expLabel}
                    onChange={(e) => setExpLabel(e.target.value)}
                    placeholder="Ex: Achat denrées fraîches ou location projecteurs"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Fournisseur / Bénéficiaire *
                  </label>
                  <input
                    type="text"
                    required
                    value={expSupplier}
                    onChange={(e) => setExpSupplier(e.target.value)}
                    placeholder="Ex: Dakar Audio Pro SARL"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Enveloppe budgétaire
                  </label>
                  <select
                    value={expEnvelopeId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setExpEnvelopeId(id);
                      const env = envelopeMap.get(id);
                      if (env?.requestId) setExpRequestId(env.requestId);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    <option value="">Aucune enveloppe</option>
                    {envelopes.map((env) => (
                      <option key={env.id} value={env.id}>
                        {env.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Mission / Dossier lié (optionnel)
                  </label>
                  <select
                    value={expRequestId}
                    onChange={(e) => setExpRequestId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    <option value="">Exploitation générale</option>
                    {requests.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.eventType} — {r.clientCompany}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Qté
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={expQty}
                    onChange={(e) => {
                      const q = Math.max(1, Number(e.target.value) || 1);
                      setExpQty(q);
                      const tot = q * expUnitCost;
                      setExpPlanned(tot);
                      setExpCommitted(tot);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    PU (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={expUnitCost}
                    onChange={(e) => {
                      const pu = Math.max(0, Number(e.target.value) || 0);
                      setExpUnitCost(pu);
                      const tot = expQty * pu;
                      setExpPlanned(tot);
                      setExpCommitted(tot);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Prévu (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={expPlanned}
                    onChange={(e) => setExpPlanned(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Engagé (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={expCommitted}
                    onChange={(e) => setExpCommitted(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Payé (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={expPaid}
                    onChange={(e) => setExpPaid(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Mode de règlement
                  </label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as ProviderBudgetPaymentMethod)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as ProviderBudgetPaymentMethod[]).map(
                      (m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    N° Facture / Reçu / BC
                  </label>
                  <input
                    type="text"
                    value={expReceiptRef}
                    onChange={(e) => setExpReceiptRef(e.target.value)}
                    placeholder="Ex: FACT-2026-042"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Notes / Détails (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-gray-950 text-xs font-bold"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingExpense ? 'Enregistrer modifications' : 'Ajouter au suivi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT ENVELOPE */}
      {envelopeModalOpen && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-lg w-full shadow-2xl">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-amber-500" />
                {editingEnvelope
                  ? 'Modifier l’enveloppe budgétaire'
                  : 'Créer une enveloppe budgétaire'}
              </h3>
              <button
                type="button"
                onClick={() => setEnvelopeModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitEnvelope(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Mission / Dossier associé (optionnel)
                </label>
                <select
                  value={envRequestId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setEnvRequestId(id);
                    const reqObj = requestMap.get(id);
                    if (reqObj && !editingEnvelope) {
                      setEnvTitle(`${reqObj.eventType} — ${reqObj.clientCompany}`);
                      const rev = reqObj.providerTotalFcfa || reqObj.amountFcfa || 0;
                      setEnvAllocated(Math.round(rev * (1 - envTargetMargin / 100)));
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                >
                  <option value="">Budget transversal / Exploitation générale</option>
                  {requests.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.eventType} — {r.clientCompany} ({formatFcfa(r.providerTotalFcfa || r.amountFcfa)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Intitulé de l’enveloppe *
                </label>
                <input
                  type="text"
                  required
                  value={envTitle}
                  onChange={(e) => setEnvTitle(e.target.value)}
                  placeholder="Ex: Budget Logistique Gala Décembre"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Budget alloué (FCFA) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={envAllocated}
                    onChange={(e) => setEnvAllocated(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Marge cible (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={envTargetMargin}
                    onChange={(e) =>
                      setEnvTargetMargin(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                    }
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Notes (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={envNotes}
                  onChange={(e) => setEnvNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setEnvelopeModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-gray-950 text-xs font-bold"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingEnvelope ? 'Mettre à jour' : 'Créer l’enveloppe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: PARTIAL PAYMENT */}
      {payModalExpense && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full shadow-2xl">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                Enregistrer un règlement fournisseur
              </h3>
              <button
                type="button"
                onClick={() => setPayModalExpense(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitPartialPay(e)} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
                <div className="font-bold text-gray-900 dark:text-gray-100">
                  {payModalExpense.label}
                </div>
                <div className="text-gray-500">Fournisseur : {payModalExpense.supplierName}</div>
                <div className="font-mono pt-1 flex justify-between">
                  <span>Engagé : {formatFcfa(payModalExpense.committedFcfa || payModalExpense.plannedFcfa)}</span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Déjà payé : {formatFcfa(payModalExpense.paidFcfa)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Montant du règlement (FCFA) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Mode
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as ProviderBudgetPaymentMethod)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as ProviderBudgetPaymentMethod[]).map(
                      (m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Réf. reçu / transaction
                  </label>
                  <input
                    type="text"
                    value={payReceiptRef}
                    onChange={(e) => setPayReceiptRef(e.target.value)}
                    placeholder="WAVE-..."
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setPayModalExpense(null)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valider le paiement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: IMPORT BUDGET FROM MISSION / QUOTE */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-lg w-full shadow-2xl">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <ArrowDownUp className="w-4 h-4 text-purple-600" />
                Générer un budget depuis un devis / mission
              </h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleImportFromRequest(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Sélectionner le dossier / devis *
                </label>
                <select
                  required
                  value={importRequestId}
                  onChange={(e) => setImportRequestId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                >
                  {requests.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.eventType} — {r.clientCompany} ({formatFcfa(r.providerTotalFcfa || r.amountFcfa)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Marge bénéficiaire cible à réserver (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={importMarginPct}
                  onChange={(e) =>
                    setImportMarginPct(Math.max(0, Math.min(80, Number(e.target.value) || 0)))
                  }
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  L’enveloppe budgétaire maximale et les postes prévisionnels seront calculés automatiquement à partir de votre devis prestataire net de marge.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Importer enveloppe &amp; postes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
