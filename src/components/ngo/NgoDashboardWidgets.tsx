import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileWarning,
  FolderKanban,
  MapPin,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AuthSessionSummary, NgoOverviewPayload, NgoRoleCode } from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import {
  loadCachedNgoOverview,
  readOfflineQueue,
  saveCachedNgoOverview,
} from '../../lib/ngoOfflineSync';
import { formatDateFr, formatMoney, NGO_ROLE_LABELS } from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
  onNavigate: (section: string) => void;
}

export const NgoDashboardWidgets: React.FC<Props> = ({ session, onNavigate }) => {
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineFallback, setOfflineFallback] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/ngo/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('HTTP error');
      const payload = (await res.json()) as NgoOverviewPayload;
      setData(payload);
      saveCachedNgoOverview(session.organizationId, payload);
      setOfflineFallback(false);
    } catch {
      const cached = loadCachedNgoOverview<NgoOverviewPayload>(session.organizationId);
      if (cached) {
        setData(cached);
        setOfflineFallback(true);
      }
    } finally {
      setLoading(false);
    }
  }, [session.organizationId, session.space]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const roleCode: NgoRoleCode =
    data?.ngoRole || session.ngoRole || 'NGO_COUNTRY_DIRECTOR';
  const pendingOfflineCount = useMemo(
    () => readOfflineQueue(session.organizationId).length,
    [session.organizationId],
  );

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.projects.slice(0, 6).map((p) => {
      const spent = data.budgetLines
        .filter((b) => b.projectId === p.id)
        .reduce((acc, b) => acc + b.spentFcfa, 0);
      return {
        code: p.code,
        prevuM: Math.round(p.totalBudgetFcfa / 1_000_000),
        depenseM: Math.round(spent / 1_000_000),
      };
    });
  }, [data]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-white bg-white dark:bg-gray-900"
          />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-white bg-white dark:bg-gray-900 p-8 flex flex-col items-center justify-center gap-3 text-center">
        <FolderKanban className="w-8 h-8 text-gray-400" />
        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Données ONG indisponibles
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
        >
          Actualiser
        </button>
      </div>
    );
  }

  const s = data.stats;
  const openDistributions = data.distributions.filter((d) => d.status !== 'CLOTUREE');
  const openPurchases = data.purchaseRequests.filter(
    (p) => p.status !== 'RECEPTIONNE' && p.status !== 'REFUSE',
  );
  const unsignedPolicies = data.policies.filter(
    (p) => !p.signedByUserIds.some((sig) => sig.userId === session.userId),
  );
  const myTimesheets = data.timesheets.filter((t) => t.employeeUserId === session.userId);
  const upcomingDeadlines = data.deadlines.filter(
    (d) => d.status === 'A_VENIR' || d.status === 'EN_RETARD',
  );
  const unvalidatedFieldForms = data.fieldSubmissions.filter(
    (f) => f.status !== 'VALIDE_SE',
  );

  type WidgetCard = {
    id: string;
    label: string;
    value: string;
    meta?: string;
    icon: React.ComponentType<{ className?: string }>;
    target: string;
  };

  let roleWidgets: WidgetCard[] = [];
  if (roleCode === 'NGO_COUNTRY_DIRECTOR') {
    roleWidgets = [
      { id: 'w1', label: 'Projets actifs', value: String(s.activeProjectsCount), meta: `${data.projects.length} total`, icon: FolderKanban, target: 'ngo_projects' },
      { id: 'w2', label: 'Budget consommé', value: `${s.budgetExecutionPct}%`, meta: formatMoney(s.totalSpentFcfa), icon: DollarSign, target: 'ngo_finance' },
      { id: 'w3', label: 'Échéances bailleurs', value: String(s.upcomingDeadlinesCount), meta: `${upcomingDeadlines.filter((d) => d.status === 'EN_RETARD').length} en retard`, icon: CalendarClock, target: 'ngo_reports' },
      { id: 'w4', label: 'Alertes budgétaires', value: String(s.overBudgetLinesCount + s.missingSupportingDocsCount), meta: `${s.missingSupportingDocsCount} pièces manquantes`, icon: AlertTriangle, target: 'ngo_finance' },
      { id: 'w5', label: 'Validations en attente', value: String(s.pendingValidationsCount), meta: 'Dépenses · Temps', icon: CheckCircle2, target: 'ngo_finance' },
    ];
  } else if (roleCode === 'NGO_PROJECT_MANAGER') {
    roleWidgets = [
      { id: 'w1', label: 'Mes projets actifs', value: String(s.activeProjectsCount), meta: `${s.totalBeneficiaries} bénéficiaires`, icon: FolderKanban, target: 'ngo_projects' },
      { id: 'w2', label: 'Exécution budgétaire', value: `${s.budgetExecutionPct}%`, meta: formatMoney(s.totalSpentFcfa), icon: DollarSign, target: 'ngo_finance' },
      { id: 'w3', label: 'Indicateurs à suivre', value: String(data.indicators.length), meta: `${s.laggingIndicatorsCount} en retard`, icon: TrendingUp, target: 'ngo_projects' },
      { id: 'w4', label: 'Rapports à rendre', value: String(upcomingDeadlines.length), meta: 'Échéancier bailleurs', icon: CalendarClock, target: 'ngo_reports' },
      { id: 'w5', label: 'Achats & temps', value: String(openPurchases.length), meta: `${myTimesheets.length} feuilles de temps`, icon: ClipboardList, target: 'ngo_finance' },
    ];
  } else if (roleCode === 'NGO_FINANCE_ADMIN') {
    const pendingExp = data.expenses.filter((e) => e.status === 'EN_VALIDATION').length;
    roleWidgets = [
      { id: 'w1', label: 'Dépenses à valider', value: String(pendingExp), meta: `${data.expenses.length} écritures`, icon: CheckCircle2, target: 'ngo_finance' },
      { id: 'w2', label: 'Pièces manquantes', value: String(s.missingSupportingDocsCount), meta: 'Justificatifs requis', icon: FileWarning, target: 'ngo_finance' },
      { id: 'w3', label: 'Lignes à risque (>80%)', value: String(s.overBudgetLinesCount), meta: `${data.budgetLines.length} lignes`, icon: AlertTriangle, target: 'ngo_finance' },
      { id: 'w4', label: 'Achats en cours', value: String(openPurchases.length), meta: 'Devis & BC', icon: Truck, target: 'ngo_finance' },
      { id: 'w5', label: 'Taux FX actifs', value: `${data.fxRates.length}`, meta: 'FCFA · EUR · USD', icon: DollarSign, target: 'ngo_finance' },
    ];
  } else if (roleCode === 'NGO_MEAL') {
    roleWidgets = [
      { id: 'w1', label: 'Indicateurs en retard', value: String(s.laggingIndicatorsCount), meta: `${data.indicators.length} suivis`, icon: AlertTriangle, target: 'ngo_projects' },
      { id: 'w2', label: 'Collectes reçues', value: String(data.fieldSubmissions.length), meta: `${unvalidatedFieldForms.length} à valider`, icon: ClipboardList, target: 'ngo_field' },
      { id: 'w3', label: 'Bénéficiaires', value: String(s.totalBeneficiaries), meta: `${data.distributions.length} distributions`, icon: Users, target: 'ngo_field' },
      { id: 'w4', label: 'Zones actives', value: String(new Set(data.projects.map((p) => p.regionCode)).size), meta: 'Cartographie Sénégal', icon: MapPin, target: 'ngo_field' },
    ];
  } else if (roleCode === 'NGO_FIELD_AGENT') {
    roleWidgets = [
      { id: 'w1', label: 'Collectes saisies', value: String(data.fieldSubmissions.length), meta: `${data.projects.length} projets`, icon: ClipboardList, target: 'ngo_field' },
      { id: 'w2', label: 'Distributions ouvertes', value: String(openDistributions.length), meta: `${data.stockItems.length} articles stock`, icon: Truck, target: 'ngo_field' },
      { id: 'w3', label: 'Bénéficiaires enregistrés', value: String(data.beneficiaries.length), meta: 'Check-in QR', icon: Users, target: 'ngo_field' },
      { id: 'w4', label: 'Synchro hors-ligne', value: String(pendingOfflineCount), meta: offlineFallback ? 'Hors-ligne' : 'En ligne', icon: WifiOff, target: 'ngo_field' },
    ];
  } else if (roleCode === 'NGO_DONOR') {
    roleWidgets = [
      { id: 'w1', label: 'Projets financés', value: String(data.projects.length), meta: `${data.donors.length} convention(s)`, icon: FolderKanban, target: 'ngo_portal' },
      { id: 'w2', label: 'Budget consommé', value: `${s.budgetExecutionPct}%`, meta: formatMoney(s.totalSpentFcfa), icon: DollarSign, target: 'ngo_portal' },
      { id: 'w3', label: 'Rapports partagés', value: String(data.generatedReports.length), meta: `${data.deadlines.length} échéances`, icon: CalendarClock, target: 'ngo_portal' },
    ];
  } else if (roleCode === 'NGO_PARTNER') {
    const partner = data.partners[0];
    roleWidgets = [
      { id: 'w1', label: 'Mes conventions', value: String(data.partners.length), meta: partner?.conventionRef || '—', icon: FolderKanban, target: 'ngo_partners' },
      { id: 'w2', label: 'Budget alloué', value: formatMoney(partner?.budgetAllocatedFcfa || 0), meta: `${formatMoney(partner?.disbursedFcfa || 0)} décaissés`, icon: DollarSign, target: 'ngo_partners' },
      { id: 'w3', label: 'Rapports soumis', value: `${partner?.reportsSubmitted || 0}/${partner?.reportsExpected || 0}`, meta: partner ? formatDateFr(partner.nextDeadlineDate) : '—', icon: CalendarClock, target: 'ngo_partners' },
    ];
  } else if (roleCode === 'NGO_BOARD') {
    const openResolutions = data.boardMeetings.reduce(
      (acc, m) => acc + m.resolutions.filter((r) => r.status === 'EN_COURS').length,
      0,
    );
    roleWidgets = [
      { id: 'w1', label: 'Réunions CA / AG', value: String(data.boardMeetings.length), meta: 'Convocations & PV', icon: CalendarClock, target: 'ngo_governance' },
      { id: 'w2', label: 'Résolutions en vote', value: String(openResolutions), meta: 'Gouvernance', icon: CheckCircle2, target: 'ngo_governance' },
      { id: 'w3', label: 'Politiques à signer', value: String(unsignedPolicies.length), meta: `${data.policies.length} chartes`, icon: ShieldCheck, target: 'ngo_governance' },
      { id: 'w4', label: 'Risques ouverts', value: String(data.riskIncidents.filter((r) => r.status === 'OUVERT').length), meta: 'Registre sécurité', icon: AlertTriangle, target: 'ngo_governance' },
    ];
  } else if (roleCode === 'NGO_AUDITOR') {
    roleWidgets = [
      { id: 'w1', label: 'Écritures auditées', value: String(data.expenses.length), meta: `${data.budgetLines.length} lignes`, icon: ClipboardList, target: 'ngo_portal' },
      { id: 'w2', label: 'Pièces manquantes', value: String(s.missingSupportingDocsCount), meta: 'Justificatifs', icon: FileWarning, target: 'ngo_portal' },
      { id: 'w3', label: 'Événements journal', value: String(data.auditTrail.length), meta: 'Piste d’audit', icon: ShieldCheck, target: 'ngo_portal' },
      { id: 'w4', label: 'Plaintes confidentielles', value: String(data.complaints.length), meta: 'Conformité', icon: AlertTriangle, target: 'ngo_governance' },
    ];
  } else {
    // NGO_VOLUNTEER
    roleWidgets = [
      { id: 'w1', label: 'Mes affectations', value: String(data.allocations.length), meta: `${data.projects.length} projet(s)`, icon: FolderKanban, target: 'ngo_projects' },
      { id: 'w2', label: 'Mes feuilles de temps', value: String(myTimesheets.length), meta: `${myTimesheets.filter((t) => t.status === 'VALIDE').length} validées`, icon: CalendarClock, target: 'ngo_projects' },
      { id: 'w3', label: 'Politiques à signer', value: String(unsignedPolicies.length), meta: 'Charte & PSEA', icon: ShieldCheck, target: 'ngo_governance' },
    ];
  }

  const cappedWidgets = roleWidgets.slice(0, 4);
  const ngoPriorities: Array<{ id: string; title: string; detail: string; target: string }> = [
    ...(upcomingDeadlines.length > 0
      ? [
          {
            id: 'ngo-p1',
            title: 'Échéances bailleurs à venir',
            detail: `${upcomingDeadlines.length} rapport(s) · ${upcomingDeadlines.filter((d) => d.status === 'EN_RETARD').length} en retard`,
            target: 'ngo_reports',
          },
        ]
      : []),
    ...(s.pendingValidationsCount > 0 || s.missingSupportingDocsCount > 0
      ? [
          {
            id: 'ngo-p2',
            title: 'Contrôles finance & justificatifs',
            detail: `${s.pendingValidationsCount} validation(s) · ${s.missingSupportingDocsCount} pièce(s) manquante(s)`,
            target: 'ngo_finance',
          },
        ]
      : []),
    ...(unvalidatedFieldForms.length > 0
      ? [
          {
            id: 'ngo-p3',
            title: 'Collectes terrain à valider',
            detail: `${unvalidatedFieldForms.length} formulaire(s) S&E en attente`,
            target: 'ngo_field',
          },
        ]
      : []),
    ...(unsignedPolicies.length > 0
      ? [
          {
            id: 'ngo-p4',
            title: 'Politiques & chartes à signer',
            detail: `${unsignedPolicies.length} document(s) de conformité`,
            target: 'ngo_governance',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            {session.organizationName} · {NGO_ROLE_LABELS[roleCode]}
          </h2>
          <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
            {s.activeProjectsCount} projets actifs · {s.totalBeneficiaries} bénéficiaires · {formatMoney(s.totalBudgetFcfa)}
            {offlineFallback ? ' · Cache hors-ligne' : ''}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate(cappedWidgets[0]?.target || 'ngo_projects')}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Ouvrir l’espace métier</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 3 to 4 Clean Role KPI Widgets */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          cappedWidgets.length >= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
        } gap-4`}
      >
        {cappedWidgets.map((w) => {
          const Icon = w.icon;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => onNavigate(w.target)}
              className="text-left rounded-xl border border-white bg-white dark:bg-gray-900 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span className="font-medium truncate">{w.label}</span>
                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100 font-mono tabular-nums">
                {w.value}
              </div>
              {w.meta && (
                <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400 font-mono tabular-nums truncate">
                  {w.meta}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Priorités du jour + Budget Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {chartData.length > 0 && roleCode !== 'NGO_VOLUNTEER' && roleCode !== 'NGO_BOARD' && (
          <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Budget prévu vs dépensé par projet (M FCFA)
              </h3>
              <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                {s.budgetExecutionPct}% exécuté
              </span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="prevuM" name="Prévu (M FCFA)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="depenseM" name="Dépensé (M FCFA)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div
          className={`${
            chartData.length > 0 && roleCode !== 'NGO_VOLUNTEER' && roleCode !== 'NGO_BOARD'
              ? 'lg:col-span-5'
              : 'lg:col-span-12'
          } rounded-xl border border-white bg-white dark:bg-gray-900 p-5 space-y-3`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              Actions prioritaires
            </h3>
            <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
              {ngoPriorities.length} point(s)
            </span>
          </div>
          {ngoPriorities.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
              Aucune alerte ou validation en attente.
            </div>
          ) : (
            <div className="space-y-2">
              {ngoPriorities.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onNavigate(p.target)}
                  className="w-full text-left p-3 rounded-lg border border-white hover:bg-gray-50 dark:hover:bg-gray-800/50 flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                      {p.title}
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                      {p.detail}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
