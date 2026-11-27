import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AuthSessionSummary,
  NgoBudgetLine,
  NgoCurrency,
  NgoIndicator,
  NgoOverviewPayload,
  NgoProject,
  NgoProjectStatus,
} from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import { loadCachedNgoOverview, saveCachedNgoOverview } from '../../lib/ngoOfflineSync';
import {
  exportCsvRows,
  exportDonorReportPdf,
  formatDateFr,
  formatMoney,
  PROJECT_STATUS_META,
  REGION_LABELS,
} from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
  initialTab?: 'projects' | 'finance' | 'reports';
}

type SubTab =
  | 'overview'
  | 'logframe'
  | 'budget_fx'
  | 'expenses_purchases'
  | 'team_timesheets'
  | 'reports_deadlines';

export const NgoProjectsModule: React.FC<Props> = ({ session, initialTab = 'projects' }) => {
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [tab, setTab] = useState<SubTab>(
    initialTab === 'finance'
      ? 'expenses_purchases'
      : initialTab === 'reports'
        ? 'reports_deadlines'
        : 'overview',
  );

  useEffect(() => {
    setTab(
      initialTab === 'finance'
        ? 'expenses_purchases'
        : initialTab === 'reports'
          ? 'reports_deadlines'
          : 'overview',
    );
  }, [initialTab]);

  // Modals / Forms
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pCode, setPCode] = useState('');
  const [pSector, setPSector] = useState<NgoProject['sector']>('SANTE');
  const [pConvention, setPConvention] = useState('');
  const [pStartDate, setPStartDate] = useState('2026-01-01');
  const [pEndDate, setPEndDate] = useState('2027-12-31');
  const [pBudget, setPBudget] = useState('150000000');
  const [pCurrency, setPCurrency] = useState<NgoCurrency>('FCFA');
  const [pRegion, setPRegion] = useState<NgoProject['regionCode']>('DAKAR');
  const [pDonorId, setPDonorId] = useState('');

  // Logframe / Indicator
  const [lfLevel, setLfLevel] = useState<'OBJECTIF_GENERAL' | 'OBJECTIF_SPECIFIQUE' | 'RESULTAT' | 'ACTIVITE'>('RESULTAT');
  const [lfTitle, setLfTitle] = useState('');
  const [indLabel, setIndLabel] = useState('');
  const [indTarget, setIndTarget] = useState('100');
  const [indUnit, setIndUnit] = useState('unités');
  const [indEdits, setIndEdits] = useState<Record<string, string>>({});

  // Budget Line & FX Rate
  const [blCode, setBlCode] = useState('');
  const [blLabel, setBlLabel] = useState('');
  const [blDonorId, setBlDonorId] = useState('');
  const [blCurrency, setBlCurrency] = useState<NgoCurrency>('FCFA');
  const [blAmount, setBlAmount] = useState('10000000');
  const [fxCurrency, setFxCurrency] = useState<'EUR' | 'USD'>('EUR');
  const [fxRate, setFxRate] = useState('655.957');
  const [fxDate, setFxDate] = useState(new Date().toISOString().slice(0, 10));

  // Expense Form + Derogation + Reversal
  const [expProjectId, setExpProjectId] = useState('');
  const [expDonorId, setExpDonorId] = useState('');
  const [expLineId, setExpLineId] = useState('');
  const [expSupplier, setExpSupplier] = useState('');
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState<NgoCurrency>('FCFA');
  const [expDocName, setExpDocName] = useState('');
  const [derogModalOpen, setDerogModalOpen] = useState(false);
  const [derogMessage, setDerogMessage] = useState('');
  const [derogJustification, setDerogJustification] = useState('');
  const [reverseExpenseId, setReverseExpenseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [attachDocExpId, setAttachDocExpId] = useState<string | null>(null);
  const [attachDocName, setAttachDocName] = useState('');

  // Purchase Request & Quotes
  const [prTitle, setPrTitle] = useState('');
  const [prEstimate, setPrEstimate] = useState('');
  const [quoteSupplier, setQuoteSupplier] = useState<Record<string, string>>({});
  const [quoteAmount, setQuoteAmount] = useState<Record<string, string>>({});

  // Allocations & Timesheets
  const [allocEmpId, setAllocEmpId] = useState('');
  const [allocPct, setAllocPct] = useState('25');
  const [tsMonth, setTsMonth] = useState(new Date().toISOString().slice(0, 7));
  const [tsHours, setTsHours] = useState('160');
  const [tsPct, setTsPct] = useState('100');

  // Reports & Deadlines
  const [repDonorId, setRepDonorId] = useState('');
  const [repTemplateId, setRepTemplateId] = useState('');
  const [repType, setRepType] = useState<'NARRATIF' | 'FINANCIER' | 'COMBINE'>('COMBINE');
  const [repPeriod, setRepPeriod] = useState('T4 2026');
  const [repCurrency, setRepCurrency] = useState<NgoCurrency>('EUR');
  const [repSummary, setRepSummary] = useState('');
  const [repShared, setRepShared] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch('/v1/ngo/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Chargement impossible.');
        return;
      }
      const typed = payload as NgoOverviewPayload;
      setData(typed);
      saveCachedNgoOverview(session.organizationId, typed);
      if (typed.projects[0]) {
        const firstPid = typed.projects[0].id;
        setExpProjectId((prev) => prev || firstPid);
        const firstDonor = typed.projects[0].donors[0]?.donorId || typed.donors[0]?.id || '';
        setExpDonorId((prev) => prev || firstDonor);
        setBlDonorId((prev) => prev || firstDonor);
        setRepDonorId((prev) => prev || firstDonor);
        setPDonorId((prev) => prev || firstDonor);
      }
      if (typed.budgetLines[0]) {
        setExpLineId((prev) => prev || typed.budgetLines[0].id);
      }
    } catch {
      const cached = loadCachedNgoOverview<NgoOverviewPayload>(session.organizationId);
      if (cached) setData(cached);
      else setError('Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [session.organizationId, session.space]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const activeProject = useMemo(() => {
    if (!data) return null;
    if (selectedProjectId === 'ALL') return data.projects[0] || null;
    return data.projects.find((p) => p.id === selectedProjectId) || data.projects[0] || null;
  }, [data, selectedProjectId]);

  const scopedFilter = useCallback(
    <T extends { projectId: string }>(items: T[]) => {
      if (selectedProjectId === 'ALL') return items;
      return items.filter((item) => item.projectId === selectedProjectId);
    },
    [selectedProjectId],
  );

  async function postAction(
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    successMsg?: string,
  ): Promise<{ ok: boolean; status: number; payload: Record<string, unknown> }> {
    setError('');
    setNotice('');
    try {
      const res = await fetch(url, {
        method,
        headers: buildAuthHeaders(session.space, Boolean(body)),
        credentials: 'include',
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        return { ok: false, status: res.status, payload };
      }
      if ('projects' in payload) {
        setData(payload as unknown as NgoOverviewPayload);
      } else {
        await loadData(true);
      }
      if (successMsg) setNotice(successMsg);
      return { ok: true, status: res.status, payload };
    } catch {
      setError('Erreur réseau.');
      return { ok: false, status: 500, payload: {} };
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    const res = await postAction(
      '/v1/ngo/projects',
      'POST',
      {
        code: pCode.trim() || undefined,
        title: pTitle.trim(),
        sector: pSector,
        conventionNumber: pConvention.trim() || undefined,
        startDate: pStartDate,
        endDate: pEndDate,
        totalBudgetAmount: Number(pBudget),
        currency: pCurrency,
        regionCode: pRegion,
        interventionZone: REGION_LABELS[pRegion],
        primaryDonorId: pDonorId || undefined,
        status: 'ACTIF',
      },
      'Projet créé.',
    );
    if (!res.ok) {
      setError(String(res.payload.error || 'Création refusée.'));
      return;
    }
    setCreateProjectOpen(false);
    setPTitle('');
    setPCode('');
    setPConvention('');
  }

  async function handleCreateExpense(e: React.FormEvent, withDerogation = false) {
    e.preventDefault();
    const pid = expProjectId || activeProject?.id || '';
    const res = await postAction(
      '/v1/ngo/expenses',
      'POST',
      {
        projectId: pid,
        donorId: expDonorId,
        budgetLineId: expLineId,
        supplierOrBeneficiary: expSupplier.trim(),
        label: expLabel.trim(),
        amountOriginal: Number(expAmount),
        currency: expCurrency,
        supportingDocName: expDocName.trim() || undefined,
        derogationJustification: withDerogation ? derogJustification.trim() : undefined,
      },
      'Dépense enregistrée.',
    );
    if (res.status === 409) {
      setDerogMessage(String(res.payload.error || 'Seuil budgétaire dépassé.'));
      setDerogModalOpen(true);
      return;
    }
    if (!res.ok) {
      setError(String(res.payload.error || 'Saisie refusée.'));
      return;
    }
    setDerogModalOpen(false);
    setDerogJustification('');
    setExpSupplier('');
    setExpLabel('');
    setExpAmount('');
    setExpDocName('');
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement de l’espace Projets &amp; Bailleurs...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center space-y-3">
        <FolderKanban className="w-8 h-8 text-gray-400 mx-auto" />
        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Module Projets indisponible
        </div>
        <button
          type="button"
          onClick={() => void loadData(false)}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
        >
          Actualiser
        </button>
      </div>
    );
  }

  const canCreateProject =
    !data.isReadOnlyExternal &&
    (data.ngoRole === 'NGO_COUNTRY_DIRECTOR' ||
      data.ngoRole === 'NGO_PROJECT_MANAGER' ||
      data.ngoRole === 'NGO_FINANCE_ADMIN' ||
      !data.ngoRole);
  const canValidateFinance =
    data.ngoRole === 'NGO_COUNTRY_DIRECTOR' ||
    data.ngoRole === 'NGO_FINANCE_ADMIN' ||
    !data.ngoRole;
  const canApproveTimesheet = canCreateProject;

  const visibleBudgetLines = scopedFilter(data.budgetLines);
  const visibleExpenses = scopedFilter(data.expenses);
  const visiblePurchases = scopedFilter(data.purchaseRequests);
  const visibleLogframe = scopedFilter(data.logframeNodes);
  const visibleIndicators = scopedFilter(data.indicators);
  const visibleDeadlines = scopedFilter(data.deadlines);
  const visibleReports = scopedFilter(data.generatedReports);
  const visibleAllocations = scopedFilter(data.allocations);

  return (
    <div className="space-y-5">
      {/* Header & Project Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProjectId}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedProjectId(val);
              if (val !== 'ALL') {
                setExpProjectId(val);
                const firstBl = data.budgetLines.find((b) => b.projectId === val);
                if (firstBl) {
                  setExpLineId(firstBl.id);
                  setExpDonorId(firstBl.donorId);
                }
              }
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-900 dark:text-gray-100"
          >
            <option value="ALL">Tous les projets ({data.projects.length})</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.title}
              </option>
            ))}
          </select>
          <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
            {formatMoney(data.stats.totalSpentFcfa)} / {formatMoney(data.stats.totalBudgetFcfa)} ({data.stats.budgetExecutionPct}%)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canCreateProject && (
            <button
              type="button"
              onClick={() => setCreateProjectOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau projet</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData(false)}
            className="p-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300"
            aria-label="Actualiser"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2.5">
        {(
          [
            { id: 'overview', label: 'Projets' },
            { id: 'logframe', label: 'Cadre logique & Indicateurs' },
            { id: 'budget_fx', label: 'Budget & Devises' },
            { id: 'expenses_purchases', label: 'Dépenses & Achats' },
            { id: 'team_timesheets', label: 'Équipe & Temps' },
            { id: 'reports_deadlines', label: 'Rapports & Échéancier' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* TAB 1: PROJECTS OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.projects
            .filter((p) => selectedProjectId === 'ALL' || p.id === selectedProjectId)
            .map((p) => {
              const st = PROJECT_STATUS_META[p.status];
              const pLines = data.budgetLines.filter((b) => b.projectId === p.id);
              const spent = pLines.reduce((acc, b) => acc + b.spentFcfa, 0);
              const execPct = p.totalBudgetFcfa > 0 ? Math.round((spent / p.totalBudgetFcfa) * 100) : 0;
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                        {p.code} · {p.conventionNumber}
                      </div>
                      <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                        {p.title}
                      </h3>
                    </div>
                    {canCreateProject ? (
                      <select
                        value={p.status}
                        onChange={(e) =>
                          void postAction(
                            `/v1/ngo/projects/${p.id}`,
                            'PATCH',
                            { status: e.target.value as NgoProjectStatus },
                            'Statut projet mis à jour.',
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs font-semibold ${st.textClass}`}
                      >
                        <option value="MONTAGE">Montage</option>
                        <option value="ACTIF">Actif</option>
                        <option value="CLOTURE">Clôture</option>
                        <option value="TERMINE">Terminé</option>
                      </select>
                    ) : (
                      <span className={`text-xs font-semibold ${st.textClass}`}>{st.label}</span>
                    )}
                  </div>

                  <div className="text-xs text-gray-600 dark:text-gray-400 font-mono tabular-nums">
                    {REGION_LABELS[p.regionCode]} · {formatDateFr(p.startDate)} → {formatDateFr(p.endDate)} · {p.managerName}
                  </div>

                  <div className="text-xs text-gray-600 dark:text-gray-300 font-mono tabular-nums">
                    Bailleurs : {p.donors.map((d) => `${d.donorName} (${formatMoney(d.committedAmount, d.currency)})`).join(' · ') || '—'}
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-mono tabular-nums">
                      <span className="text-gray-600 dark:text-gray-400">
                        Budget : {formatMoney(p.totalBudgetAmount, p.currency)}
                      </span>
                      <span className="font-semibold text-gray-900 dark:text-gray-100">
                        Exécuté {execPct}% · Avancement {p.progressPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                      <div className="h-full bg-blue-600" style={{ width: `${Math.min(100, execPct)}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* TAB 2: LOGFRAME & INDICATORS */}
      {tab === 'logframe' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Cadre logique ({visibleLogframe.length})
            </h3>
            {!data.isReadOnlyExternal && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/logframe',
                    'POST',
                    { projectId: activeProject.id, level: lfLevel, title: lfTitle.trim() },
                    'Élément ajouté.',
                  ).then((r) => {
                    if (r.ok) setLfTitle('');
                  });
                }}
                className="flex flex-wrap gap-2 text-xs"
              >
                <select
                  value={lfLevel}
                  onChange={(e) => setLfLevel(e.target.value as typeof lfLevel)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="OBJECTIF_GENERAL">Objectif général</option>
                  <option value="OBJECTIF_SPECIFIQUE">Objectif spécifique</option>
                  <option value="RESULTAT">Résultat</option>
                  <option value="ACTIVITE">Activité</option>
                </select>
                <input
                  type="text"
                  required
                  value={lfTitle}
                  onChange={(e) => setLfTitle(e.target.value)}
                  placeholder="Intitulé..."
                  className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  +
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {visibleLogframe.map((lf) => (
                <div key={lf.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                    {lf.code} · {lf.level.replace(/_/g, ' ')}
                  </div>
                  <div className="text-gray-900 dark:text-gray-100 font-medium">{lf.title}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Indicateurs de performance ({visibleIndicators.length})
            </h3>
            {!data.isReadOnlyExternal && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/indicators',
                    'POST',
                    {
                      projectId: activeProject.id,
                      label: indLabel.trim(),
                      targetValue: Number(indTarget),
                      unit: indUnit.trim(),
                    },
                    'Indicateur créé.',
                  ).then((r) => {
                    if (r.ok) setIndLabel('');
                  });
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={indLabel}
                  onChange={(e) => setIndLabel(e.target.value)}
                  placeholder="Libellé indicateur..."
                  className="sm:col-span-6 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <input
                  type="number"
                  required
                  value={indTarget}
                  onChange={(e) => setIndTarget(e.target.value)}
                  placeholder="Cible"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="text"
                  value={indUnit}
                  onChange={(e) => setIndUnit(e.target.value)}
                  placeholder="Unité"
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <button
                  type="submit"
                  className="sm:col-span-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  +
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {visibleIndicators.map((ind: NgoIndicator) => {
                const pct = Math.min(100, Math.round((ind.actualValue / Math.max(1, ind.targetValue)) * 100));
                return (
                  <div key={ind.id} className="py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold mr-2">
                          {ind.code}
                        </span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{ind.label}</span>
                      </div>
                      <span
                        className={`font-semibold ${
                          ind.status === 'EN_RETARD'
                            ? 'text-rose-600 dark:text-rose-400'
                            : ind.status === 'ATTEINT'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-gray-600 dark:text-gray-300'
                        }`}
                      >
                        {ind.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                        <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="font-mono tabular-nums text-gray-700 dark:text-gray-300 shrink-0">
                        {ind.actualValue} / {ind.targetValue} {ind.unit} ({pct}%)
                      </span>
                    </div>
                    {!data.isReadOnlyExternal && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          value={indEdits[ind.id] ?? String(ind.actualValue)}
                          onChange={(e) =>
                            setIndEdits((prev) => ({ ...prev, [ind.id]: e.target.value }))
                          }
                          className="w-24 px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void postAction(
                              `/v1/ngo/indicators/${ind.id}`,
                              'PATCH',
                              {
                                actualValue: Number(indEdits[ind.id] ?? ind.actualValue),
                                validate: true,
                              },
                              'Indicateur validé.',
                            )
                          }
                          className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          Valider S&amp;E
                        </button>
                        {ind.validatedBy && (
                          <span className="text-[11px] text-gray-500 font-mono">
                            Validé par {ind.validatedBy} ({formatDateFr(ind.lastValidatedAt)})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BUDGET LINES & FX RATES */}
      {tab === 'budget_fx' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Lignes budgétaires multi-bailleurs ({visibleBudgetLines.length})
              </h3>
            </div>
            {!data.isReadOnlyExternal && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/budget-lines',
                    'POST',
                    {
                      projectId: activeProject.id,
                      donorId: blDonorId || data.donors[0]?.id,
                      code: blCode.trim(),
                      label: blLabel.trim(),
                      currency: blCurrency,
                      plannedAmount: Number(blAmount),
                    },
                    'Ligne ajoutée.',
                  ).then((r) => {
                    if (r.ok) {
                      setBlCode('');
                      setBlLabel('');
                    }
                  });
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={blCode}
                  onChange={(e) => setBlCode(e.target.value)}
                  placeholder="Code (ex. BL-04)"
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="text"
                  required
                  value={blLabel}
                  onChange={(e) => setBlLabel(e.target.value)}
                  placeholder="Libellé de la ligne..."
                  className="sm:col-span-4 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <select
                  value={blDonorId}
                  onChange={(e) => setBlDonorId(e.target.value)}
                  className="sm:col-span-2 px-2 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.donors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.shortCode}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  value={blAmount}
                  onChange={(e) => setBlAmount(e.target.value)}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
                <select
                  value={blCurrency}
                  onChange={(e) => setBlCurrency(e.target.value as NgoCurrency)}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                >
                  <option value="FCFA">FCFA</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
                <button
                  type="submit"
                  className="sm:col-span-1 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  +
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Ligne</th>
                    <th className="py-2 pr-3">Bailleur</th>
                    <th className="py-2 pr-3 text-right">Prévu</th>
                    <th className="py-2 pr-3 text-right">Engagé</th>
                    <th className="py-2 pr-3 text-right">Dépensé</th>
                    <th className="py-2 pr-3 text-right">Solde</th>
                    <th className="py-2 text-right">Taux</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {visibleBudgetLines.map((b: NgoBudgetLine) => {
                    const balance = b.plannedFcfa - b.spentFcfa - b.committedFcfa;
                    const pct =
                      b.plannedFcfa > 0
                        ? Math.round(((b.spentFcfa + b.committedFcfa) / b.plannedFcfa) * 100)
                        : 0;
                    const donor = data.donors.find((d) => d.id === b.donorId);
                    const isAlert = pct >= b.alertThresholdPct;
                    return (
                      <tr key={b.id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {b.code}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-gray-900 dark:text-gray-100">{b.label}</td>
                        <td className="py-2.5 pr-3 font-mono text-gray-600 dark:text-gray-400">
                          {donor?.shortCode || b.donorId}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(b.plannedFcfa)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(b.committedFcfa)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(b.spentFcfa)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMoney(balance)}</td>
                        <td
                          className={`py-2.5 text-right font-mono tabular-nums font-semibold ${
                            isAlert ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {pct}% {isAlert ? '⚠' : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* FX Rates History */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Taux de change datés &amp; historisés ({data.fxRates.length})
            </h3>
            {canValidateFinance && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/fx-rates',
                    'POST',
                    { fromCurrency: fxCurrency, rate: Number(fxRate), effectiveDate: fxDate },
                    'Taux FX enregistré.',
                  );
                }}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <select
                  value={fxCurrency}
                  onChange={(e) => setFxCurrency(e.target.value as 'EUR' | 'USD')}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                >
                  <option value="EUR">1 EUR → FCFA</option>
                  <option value="USD">1 USD → FCFA</option>
                </select>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={fxRate}
                  onChange={(e) => setFxRate(e.target.value)}
                  className="w-32 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
                <input
                  type="date"
                  required
                  value={fxDate}
                  onChange={(e) => setFxDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  Enregistrer taux
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.fxRates.map((fx) => (
                <div key={fx.id} className="py-2 flex items-center justify-between gap-3">
                  <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">
                    1 {fx.fromCurrency} = {fx.rate} {fx.toCurrency}
                  </span>
                  <span className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                    Effet {formatDateFr(fx.effectiveDate)} · {fx.source} · {fx.updatedBy}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSES & PURCHASES */}
      {tab === 'expenses_purchases' && (
        <div className="space-y-6">
          {/* Mandatory Analytical Expense Form */}
          {!data.isReadOnlyExternal && (
            <form
              onSubmit={(e) => void handleCreateExpense(e, false)}
              className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Nouvelle dépense (imputation analytique obligatoire)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                <select
                  required
                  value={expProjectId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExpProjectId(val);
                    const bl = data.budgetLines.find((b) => b.projectId === val);
                    if (bl) {
                      setExpLineId(bl.id);
                      setExpDonorId(bl.donorId);
                    }
                  }}
                  className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={expDonorId}
                  onChange={(e) => setExpDonorId(e.target.value)}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.donors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.shortCode}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={expLineId}
                  onChange={(e) => setExpLineId(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.budgetLines
                    .filter((b) => !expProjectId || b.projectId === expProjectId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · {b.label}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  required
                  value={expSupplier}
                  onChange={(e) => setExpSupplier(e.target.value)}
                  placeholder="Fournisseur / Bénéficiaire"
                  className="sm:col-span-4 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <input
                  type="text"
                  required
                  value={expLabel}
                  onChange={(e) => setExpLabel(e.target.value)}
                  placeholder="Objet de la dépense"
                  className="sm:col-span-5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Montant"
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
                <select
                  value={expCurrency}
                  onChange={(e) => setExpCurrency(e.target.value as NgoCurrency)}
                  className="sm:col-span-1 px-2 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                >
                  <option value="FCFA">FCFA</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
                <input
                  type="text"
                  value={expDocName}
                  onChange={(e) => setExpDocName(e.target.value)}
                  placeholder="Pièce GED (optionnel)"
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Imputer dépense
                </button>
              </div>
            </form>
          )}

          {/* Expenses Ledger */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Journal des dépenses ({visibleExpenses.length})
              </h3>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {visibleExpenses.map((exp) => {
                const line = data.budgetLines.find((b) => b.id === exp.budgetLineId);
                return (
                  <div key={exp.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                        <span className="font-mono text-blue-600 dark:text-blue-400">{exp.reference}</span>
                        <span>{exp.label}</span>
                        {exp.missingSupportingDoc && !exp.isReversal && (
                          <span className="text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Pièce manquante
                          </span>
                        )}
                      </div>
                      <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                        {formatDateFr(exp.date)} · {exp.supplierOrBeneficiary} · {line?.code || exp.budgetLineId} ·{' '}
                        {exp.status}
                        {exp.supportingDocName ? ` · ${exp.supportingDocName}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-bold text-sm text-gray-900 dark:text-gray-100 mr-2">
                        {formatMoney(exp.amountFcfa)}
                      </span>
                      {exp.status === 'EN_VALIDATION' && !data.isReadOnlyExternal && (
                        <>
                          {exp.missingSupportingDoc && (
                            <button
                              type="button"
                              onClick={() => {
                                setAttachDocExpId(exp.id);
                                setAttachDocName('');
                              }}
                              className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold inline-flex items-center gap-1"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>Joindre pièce</span>
                            </button>
                          )}
                          {canValidateFinance && (
                            <button
                              type="button"
                              onClick={() =>
                                void postAction(
                                  `/v1/ngo/expenses/${exp.id}/validate`,
                                  'PATCH',
                                  {},
                                  'Dépense validée (immuable).',
                                )
                              }
                              className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Valider</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void postAction(`/v1/ngo/expenses/${exp.id}`, 'DELETE', undefined, 'Brouillon supprimé.')
                            }
                            className="p-1.5 rounded border border-gray-200 dark:border-gray-700 text-rose-600"
                            aria-label="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {exp.status === 'VALIDE' && !exp.isReversal && canValidateFinance && (
                        <button
                          type="button"
                          onClick={() => {
                            setReverseExpenseId(exp.id);
                            setReverseReason('');
                          }}
                          className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Extourner</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Purchases & Quote Comparison */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Demandes d’achat &amp; Mise en concurrence ({visiblePurchases.length})
            </h3>
            {!data.isReadOnlyExternal && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const line =
                    data.budgetLines.find((b) => b.projectId === activeProject.id) || data.budgetLines[0];
                  if (!line) return;
                  void postAction(
                    '/v1/ngo/purchases',
                    'POST',
                    {
                      projectId: activeProject.id,
                      donorId: line.donorId,
                      budgetLineId: line.id,
                      title: prTitle.trim(),
                      estimatedFcfa: Number(prEstimate),
                    },
                    'Demande d’achat créée.',
                  ).then((r) => {
                    if (r.ok) {
                      setPrTitle('');
                      setPrEstimate('');
                    }
                  });
                }}
                className="flex flex-wrap gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  placeholder="Objet de la demande d’achat..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <input
                  type="number"
                  required
                  value={prEstimate}
                  onChange={(e) => setPrEstimate(e.target.value)}
                  placeholder="Budget estimé FCFA"
                  className="w-40 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  Créer DA
                </button>
              </form>
            )}

            <div className="divide-y divide-gray-100 dark:divide-gray-800 space-y-3">
              {visiblePurchases.map((pr) => (
                <div key={pr.id} className="pt-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold mr-2">
                        {pr.reference}
                      </span>
                      <span className="font-semibold text-gray-900 dark:text-gray-100">{pr.title}</span>
                      <span className="ml-2 text-gray-500 font-mono">
                        · {pr.approvalThresholdLevel} · {pr.status}
                        {pr.poNumber ? ` · ${pr.poNumber}` : ''}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-bold">{formatMoney(pr.estimatedFcfa)}</span>
                  </div>

                  {/* Quotes list */}
                  <div className="flex flex-wrap gap-2">
                    {pr.quotes.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() =>
                          void postAction(`/v1/ngo/purchases/${pr.id}`, 'PATCH', { selectQuoteId: q.id })
                        }
                        className={`px-2.5 py-1 rounded border text-[11px] font-mono ${
                          q.selected
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                        }`}
                      >
                        {q.supplierName} · {formatMoney(q.amountFcfa)} ({q.deliveryDays}j)
                      </button>
                    ))}
                  </div>

                  {!data.isReadOnlyExternal && pr.status !== 'RECEPTIONNE' && pr.status !== 'REFUSE' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Fournisseur devis"
                        value={quoteSupplier[pr.id] || ''}
                        onChange={(e) => setQuoteSupplier((p) => ({ ...p, [pr.id]: e.target.value }))}
                        className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                      <input
                        type="number"
                        placeholder="Montant FCFA"
                        value={quoteAmount[pr.id] || ''}
                        onChange={(e) => setQuoteAmount((p) => ({ ...p, [pr.id]: e.target.value }))}
                        className="w-28 px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void postAction(`/v1/ngo/purchases/${pr.id}`, 'PATCH', {
                            addQuote: {
                              supplierName: quoteSupplier[pr.id] || 'Fournisseur',
                              amountFcfa: Number(quoteAmount[pr.id] || pr.estimatedFcfa),
                              deliveryDays: 7,
                            },
                          })
                        }
                        className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold"
                      >
                        + Devis
                      </button>
                      {pr.status !== 'BON_COMMANDE' && (
                        <button
                          type="button"
                          onClick={() =>
                            void postAction(
                              `/v1/ngo/purchases/${pr.id}`,
                              'PATCH',
                              { action: 'ISSUE_PO' },
                              'Bon de commande émis.',
                            )
                          }
                          className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold"
                        >
                          Émettre BC
                        </button>
                      )}
                      {pr.status === 'BON_COMMANDE' && (
                        <button
                          type="button"
                          onClick={() =>
                            void postAction(
                              `/v1/ngo/purchases/${pr.id}`,
                              'PATCH',
                              { action: 'MARK_RECEIVED' },
                              'Réception confirmée.',
                            )
                          }
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                        >
                          Réceptionner
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: TEAM ALLOCATIONS & TIMESHEETS */}
      {tab === 'team_timesheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Affectations multi-projets (≤ 100%)
            </h3>
            {canCreateProject && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/allocations',
                    'POST',
                    {
                      employeeUserId: allocEmpId.trim() || session.userId,
                      projectId: activeProject.id,
                      allocationPct: Number(allocPct),
                    },
                    'Affectation ajoutée.',
                  ).then((r) => {
                    if (!r.ok) setError(String(r.payload.error || 'Dépassement 100%'));
                  });
                }}
                className="flex flex-wrap gap-2 text-xs"
              >
                <input
                  type="text"
                  value={allocEmpId}
                  onChange={(e) => setAllocEmpId(e.target.value)}
                  placeholder={`ID agent (défaut: ${session.userId})`}
                  className="flex-1 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={allocPct}
                  onChange={(e) => setAllocPct(e.target.value)}
                  className="w-20 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <button type="submit" className="px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                  Affecter %
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {visibleAllocations.map((al) => (
                <div key={al.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">{al.employeeName}</div>
                    <div className="text-gray-500 font-mono">
                      {al.projectCode} · {formatDateFr(al.startDate)} → {formatDateFr(al.endDate)}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                    {al.allocationPct}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Feuilles de temps par projet ({data.timesheets.length})
            </h3>
            {!data.isReadOnlyExternal && activeProject && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void postAction(
                    '/v1/ngo/timesheets',
                    'POST',
                    {
                      month: tsMonth,
                      entries: [
                        {
                          projectId: activeProject.id,
                          projectCode: activeProject.code,
                          donorId: activeProject.donors[0]?.donorId || '',
                          hours: Number(tsHours),
                          pct: Number(tsPct),
                        },
                      ],
                    },
                    'Feuille de temps soumise.',
                  ).then((r) => {
                    if (!r.ok) setError(String(r.payload.error || 'Soumission refusée.'));
                  });
                }}
                className="flex flex-wrap gap-2 text-xs"
              >
                <input
                  type="month"
                  value={tsMonth}
                  onChange={(e) => setTsMonth(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="number"
                  value={tsHours}
                  onChange={(e) => setTsHours(e.target.value)}
                  placeholder="Heures"
                  className="w-20 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="number"
                  value={tsPct}
                  onChange={(e) => setTsPct(e.target.value)}
                  placeholder="%"
                  className="w-20 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <button type="submit" className="px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                  Soumettre
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.timesheets.map((ts) => (
                <div key={ts.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                      {ts.employeeName} · {ts.month}
                    </div>
                    <div className="text-gray-500 font-mono tabular-nums">
                      {ts.totalHours}h · {ts.entries.map((e) => `${e.projectCode} (${e.pct}%)`).join(', ')} · {ts.status}
                    </div>
                  </div>
                  {canApproveTimesheet && ts.status === 'SOUMIS' && (
                    <button
                      type="button"
                      onClick={() =>
                        void postAction(
                          `/v1/ngo/timesheets/${ts.id}/validate`,
                          'PATCH',
                          { action: 'APPROVE' },
                          'Feuille validée.',
                        )
                      }
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                    >
                      Valider
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: REPORTS & DONOR DEADLINES */}
      {tab === 'reports_deadlines' && (
        <div className="space-y-6">
          {!data.isReadOnlyExternal && activeProject && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postAction(
                  '/v1/ngo/reports/generate',
                  'POST',
                  {
                    projectId: activeProject.id,
                    donorId: repDonorId || activeProject.donors[0]?.donorId || data.donors[0]?.id,
                    templateId: repTemplateId || undefined,
                    reportType: repType,
                    periodLabel: repPeriod,
                    currency: repCurrency,
                    narrativeSummary: repSummary,
                    sharedWithDonor: repShared,
                  },
                  'Rapport bailleur généré.',
                );
              }}
              className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Générer un rapport bailleur ({activeProject.code})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                <select
                  value={repDonorId}
                  onChange={(e) => setRepDonorId(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.donors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={repTemplateId}
                  onChange={(e) => setRepTemplateId(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {data.reportTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
                <select
                  value={repType}
                  onChange={(e) => setRepType(e.target.value as typeof repType)}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="COMBINE">Combiné</option>
                  <option value="FINANCIER">Financier</option>
                  <option value="NARRATIF">Narratif</option>
                </select>
                <input
                  type="text"
                  value={repPeriod}
                  onChange={(e) => setRepPeriod(e.target.value)}
                  placeholder="Période"
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <select
                  value={repCurrency}
                  onChange={(e) => setRepCurrency(e.target.value as NgoCurrency)}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                >
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                  <option value="FCFA">FCFA</option>
                </select>
                <input
                  type="text"
                  value={repSummary}
                  onChange={(e) => setRepSummary(e.target.value)}
                  placeholder="Synthèse narrative..."
                  className="sm:col-span-8 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <label className="sm:col-span-2 flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={repShared}
                    onChange={(e) => setRepShared(e.target.checked)}
                  />
                  <span>Partager bailleur</span>
                </label>
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  Générer
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Generated Reports */}
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Rapports générés ({visibleReports.length})
              </h3>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {visibleReports.map((rep) => {
                  const prj = data.projects.find((p) => p.id === rep.projectId);
                  const dnr = data.donors.find((d) => d.id === rep.donorId);
                  const pLines = data.budgetLines.filter((b) => b.projectId === rep.projectId);
                  const pInds = data.indicators.filter((i) => i.projectId === rep.projectId);
                  return (
                    <div key={rep.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {prj?.code} · {rep.reportType} · {rep.periodLabel}
                        </div>
                        <div className="text-gray-500 font-mono tabular-nums">
                          {dnr?.shortCode} · {formatMoney(rep.totalSpentConverted, rep.currency)} /{' '}
                          {formatMoney(rep.totalBudgetConverted, rep.currency)} ·{' '}
                          {rep.sharedWithDonor ? 'Partagé bailleur' : 'Interne'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            exportDonorReportPdf({
                              report: rep,
                              project: prj,
                              donorName: dnr?.name || 'Bailleur',
                              budgetLines: pLines,
                              indicators: pInds,
                            })
                          }
                          className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportCsvRows(
                              `Rapport_${prj?.code || 'ONG'}_${rep.periodLabel}`,
                              ['Code', 'Ligne', 'Prévu FCFA', 'Engagé FCFA', 'Dépensé FCFA'],
                              pLines.map((l) => [l.code, l.label, l.plannedFcfa, l.committedFcfa, l.spentFcfa]),
                            )
                          }
                          className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold inline-flex items-center gap-1"
                        >
                          <FileSpreadsheet className="w-3 h-3" /> Excel
                        </button>
                        {!data.isReadOnlyExternal && (
                          <button
                            type="button"
                            onClick={() => void postAction(`/v1/ngo/reports/${rep.id}/share`, 'PATCH')}
                            className="px-2.5 py-1 rounded border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400 font-semibold"
                          >
                            {rep.sharedWithDonor ? 'Masquer' : 'Partager'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Deadlines */}
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Échéancier bailleurs ({visibleDeadlines.length})
              </h3>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {visibleDeadlines.map((dl) => (
                  <div key={dl.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-gray-900 dark:text-gray-100">{dl.title}</div>
                      <div className="text-gray-500 font-mono tabular-nums">
                        {dl.donorName} · {dl.kind} · {formatDateFr(dl.dueDate)} · {dl.status}
                        {dl.amountFcfa ? ` · ${formatMoney(dl.amountFcfa)}` : ''}
                      </div>
                    </div>
                    {!data.isReadOnlyExternal && dl.status === 'A_VENIR' && (
                      <button
                        type="button"
                        onClick={() =>
                          void postAction(`/v1/ngo/deadlines/${dl.id}`, 'PATCH', { status: 'SOUMIS' })
                        }
                        className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold"
                      >
                        Marquer soumis
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      {createProjectOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateProject(e)}
            className="w-full max-w-lg rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">Nouveau projet ONG</h3>
              <button type="button" onClick={() => setCreateProjectOpen(false)}>
                <X className="w-4 h-4 text-gray-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                placeholder="Code (auto si vide)"
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
              <input
                type="text"
                value={pConvention}
                onChange={(e) => setPConvention(e.target.value)}
                placeholder="N° Convention"
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
              <input
                type="text"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="Titre du projet *"
                className="col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <select
                value={pSector}
                onChange={(e) => setPSector(e.target.value as NgoProject['sector'])}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              >
                <option value="SANTE">Santé</option>
                <option value="EDUCATION">Éducation</option>
                <option value="EAU_ASSAINISSEMENT">Eau &amp; Assainissement</option>
                <option value="AGRICULTURE">Agriculture</option>
                <option value="PROTECTION">Protection</option>
                <option value="GOUVERNANCE">Gouvernance</option>
              </select>
              <select
                value={pRegion}
                onChange={(e) => setPRegion(e.target.value as NgoProject['regionCode'])}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              >
                {(Object.keys(REGION_LABELS) as NgoProject['regionCode'][]).map((r) => (
                  <option key={r} value={r}>
                    {REGION_LABELS[r]}
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={pStartDate}
                onChange={(e) => setPStartDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
              <input
                type="date"
                required
                value={pEndDate}
                onChange={(e) => setPEndDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
              <input
                type="number"
                required
                value={pBudget}
                onChange={(e) => setPBudget(e.target.value)}
                placeholder="Budget total"
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
              <select
                value={pCurrency}
                onChange={(e) => setPCurrency(e.target.value as NgoCurrency)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              >
                <option value="FCFA">FCFA</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
              </select>
              <select
                value={pDonorId}
                onChange={(e) => setPDonorId(e.target.value)}
                className="col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              >
                {data.donors.map((d) => (
                  <option key={d.id} value={d.id}>
                    Bailleur principal : {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateProjectOpen(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                Créer projet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Derogation Modal (>80%) */}
      {derogModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateExpense(e, true)}
            className="w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-rose-600 dark:text-rose-400">
              Dérogation budgétaire requise
            </h3>
            <div className="text-gray-700 dark:text-gray-300">{derogMessage}</div>
            <textarea
              required
              rows={3}
              value={derogJustification}
              onChange={(e) => setDerogJustification(e.target.value)}
              placeholder="Justification pour workflow RAF / Direction..."
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDerogModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-semibold"
              >
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold">
                Soumettre avec dérogation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reverse (Extourne) Modal */}
      {reverseExpenseId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postAction(
                `/v1/ngo/expenses/${reverseExpenseId}/reverse`,
                'POST',
                { reason: reverseReason.trim() },
                'Écriture d’extourne générée.',
              ).then((r) => {
                if (r.ok) setReverseExpenseId(null);
              });
            }}
            className="w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Écriture d’extourne (dépense validée)
            </h3>
            <input
              type="text"
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Motif de l’extourne..."
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseExpenseId(null)}
                className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-semibold"
              >
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold">
                Confirmer l’extourne
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Attach Supporting Doc Modal */}
      {attachDocExpId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void postAction(
                `/v1/ngo/expenses/${attachDocExpId}`,
                'PATCH',
                { supportingDocName: attachDocName.trim() },
                'Pièce justificative rattachée.',
              ).then((r) => {
                if (r.ok) setAttachDocExpId(null);
              });
            }}
            className="w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Rattacher pièce justificative
            </h3>
            <input
              type="text"
              required
              value={attachDocName}
              onChange={(e) => setAttachDocName(e.target.value)}
              placeholder="Ex. Facture_Fournisseur_2026.pdf"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttachDocExpId(null)}
                className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-semibold"
              >
                Annuler
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold">
                Joindre
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
