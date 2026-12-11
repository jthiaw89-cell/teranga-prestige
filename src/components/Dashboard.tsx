import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  DollarSign,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileSignature,
  FileText,
  FolderOpen,
  GitBranch,
  GraduationCap,
  Inbox,
  Library,
  Megaphone,
  MessageSquareLock,
  Package,
  Plane,
  Presentation,
  ScrollText,
  Settings2,
  ShieldCheck,
  Stamp,
  TrendingUp,
  UserCog,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildAuthHeaders } from '../lib/authHeaders';
import {
  DashboardActivityD3,
  type ActivityD3Metrics,
} from './DashboardActivityD3';
import { NgoDashboardWidgets } from './ngo/NgoDashboardWidgets';
import { SupabaseSyncBanner } from './SupabaseSyncBanner';
import {
  DashboardChannelBreakdown,
  DashboardOrdersTable,
  DashboardRangeControl,
  DashboardRevenueChart,
  DashboardSparkKpiCard,
  formatAsciiCompactFcfa,
  formatAsciiFcfa,
  type AppDashboardShellLabels,
  type DashboardKpi,
  type DashboardOrder,
  type DashboardPoint,
  type DashboardRange,
} from './ui/app-dashboard-shell';
import { BlockButton, useAnnouncer } from './ui/app-dashboard-shell-utils/app-block-kit';
import type {
  AuthSessionSummary,
  CrmPipelineStage,
  EventRecord,
  OrganizationOption,
} from '../types';

export type DashboardTargetSection =
  | 'crm'
  | 'accounting'
  | 'intranet'
  | 'events'
  | 'training'
  | 'learner'
  | 'instructor'
  | 'provider'
  | 'client'
  | 'superadmin'
  | 'tenants'
  | 'tasks'
  | 'planning'
  | 'employees'
  | 'hr'
  | 'workflows'
  | 'ged'
  | 'comms'
  | 'operations'
  | 'missions'
  | 'reports'
  | 'pv'
  | 'contracts'
  | 'doc_templates'
  | 'org_admin'
  | 'settings'
  | 'notifications'
  | 'learning'
  | 'ngo_projects'
  | 'ngo_finance'
  | 'ngo_reports'
  | 'ngo_field'
  | 'ngo_partners'
  | 'ngo_fundraising'
  | 'ngo_governance'
  | 'ngo_portal';

interface Props {
  session: AuthSessionSummary;
  organization: OrganizationOption;
  allowedSections?: string[];
  onNavigate: (section: DashboardTargetSection) => void;
}

interface PipelineChartDatum {
  stage: CrmPipelineStage;
  label: string;
  count: number;
  fill: string;
}

interface PendingQuotesChartDatum {
  label: string;
  amount: number;
  count: number;
  fill: string;
}

interface CrmStatsPayload {
  recentCount: number;
  latestNumber: string;
  totalTtc: number;
  totalPaid: number;
  remainingBalance: number;
  pipelineData: PipelineChartDatum[];
  totalLeads: number;
  convertedLeads: number;
  qualifiedLeads: number;
  conversionRate: number;
  qualificationRate: number;
  pendingQuotesCount: number;
  pendingQuotesTotal: number;
  pendingQuotesByStatus: PendingQuotesChartDatum[];
  recentOrders?: DashboardOrder[];
}

interface PlatformDashboardPayload {
  activityD3?: ActivityD3Metrics;
  crmStats?: CrmStatsPayload;
  events?: EventRecord[];
  trainings?: Array<{
    id: string;
    title: string;
    date: string;
    seatsTaken: number;
    maxSeats: number;
    hours: number;
    instructor: string;
  }>;
  intranetChannelsCount?: number;
  providerRequestsCount?: number;
  accountingEntriesCount?: number;
  recentMessages?: Array<{
    id: string;
    senderName: string;
    content: string;
    createdAt: string;
  }>;
  accountingSummary?: {
    entriesCount: number;
    accountsCount: number;
    journalsCount: number;
    syncedInvoicesCount: number;
    totalVolume: number;
    byJournal: Array<{ code: string; name: string; count: number; amount: number }>;
    recentEntries: Array<{
      id: string;
      entryNumber: string;
      entryDate: string;
      description: string;
      journalCode: string;
    }>;
  };
  learnerSummary?: {
    coursesCount: number;
    overallProgress: number;
    certificatesCount: number;
    availableCatalogCount: number;
    coursesChart: Array<{ title: string; progress: number; modality: string }>;
  };
  instructorSummary?: {
    totalCourses: number;
    publishedCourses: number;
    enrollmentsCount: number;
    certifiedCount: number;
    avgCompletion: number;
    coursesChart: Array<{ title: string; enrolled: number; status: string }>;
    recentEnrollments: Array<{
      id: string;
      learnerName: string;
      courseTitle: string;
      progressPct: number;
      attendanceStatus: string;
    }>;
  };
  providerSummary?: {
    offersCount: number;
    publishedOffers: number;
    requestsCount: number;
    pipelineFcfa: number;
    paidFcfa: number;
    stageChart: Array<{ label: string; amount: number; count: number }>;
    recentRequests: Array<{
      id: string;
      offerTitle: string;
      clientCompany: string;
      stage: string;
      amountFcfa: number;
      eventDate: string;
    }>;
  };
  superadminSummary?: {
    kpis: {
      totalUsers: number;
      activeUsers: number;
      suspendedUsers: number;
      activeSessionsTotal: number;
      organizationsCount: number;
    };
    usersBySpace: Array<{
      space: string;
      label: string;
      total: number;
      active: number;
      suspended: number;
      sessions: number;
    }>;
    recentUsers: Array<{
      userId: string;
      space: string;
      name: string;
      email: string;
      role: string;
      status: string;
    }>;
    recentAuditLogs: Array<{
      id: string;
      action: string;
      actorName: string;
      details: string;
      severity: string;
      timestamp: string;
    }>;
  };
}

const ACCOUNTING_DEADLINES = [
  {
    id: 'dl-1',
    title: 'Déclaration TVA mensuelle (DGID)',
    dueDate: '2026-12-15',
    obligation: 'Journal VE & AC — Exercice 2026',
    priority: 'URGENT' as const,
  },
  {
    id: 'dl-2',
    title: 'Cotisations sociales IPRES & CSS',
    dueDate: '2026-12-10',
    obligation: 'Paie & charges sociales',
    priority: 'URGENT' as const,
  },
  {
    id: 'dl-3',
    title: 'Pré-clôture SYSCOHADA Exercice 2026',
    dueDate: '2026-12-31',
    obligation: 'Balance générale & inventaire',
    priority: 'A_VENIR' as const,
  },
];

function formatFcfa(amount: number): string {
  return formatAsciiFcfa(amount);
}

function formatShortFcfa(amount: number): string {
  return formatAsciiCompactFcfa(amount);
}

const FR_DASHBOARD_LABELS: AppDashboardShellLabels = {
  ranges: {
    '7d': { label: '7J', long: '7 derniers jours' },
    '30d': { label: '30J', long: '30 derniers jours' },
    '90d': { label: '90J', long: '90 derniers jours' },
    '12m': { label: '12M', long: '12 derniers mois' },
  },
  vsPrior: 'vs période préc.',
  comparedPrefix: 'comparé à la période précédente',
  revenueTitle: 'Chiffre d’affaires & Encaissements',
  thisPeriod: 'Période en cours',
  priorPeriod: 'Période préc.',
  periodCol: 'Période',
  channelTitle: 'Revenus par pôle d’activité',
  recentOrdersTitle: 'Documents CRM & Commandes récentes',
  allStatus: 'Tout',
  searchPlaceholder: 'Rechercher client ou réf.',
  exportLabel: 'Exporter CSV',
  noOrdersTitle: 'Aucun document trouvé',
  noOrdersHint: 'Essayez un autre nom ou réinitialisez les filtres.',
  clearFilters: 'Réinitialiser',
  colOrder: 'Référence',
  colCustomer: 'Client / Organisation',
  colStatus: 'Statut',
  colChannel: 'Pôle',
  colDate: 'Date',
  colAmount: 'Montant TTC',
  statuses: {
    paid: 'Payée',
    pending: 'En attente',
    refunded: 'Annulée',
    failed: 'Refusée',
  },
};

interface KpiCardProps {
  onClick: () => void;
  icon: React.ReactNode;
  iconBgClass: string;
  trailingIcon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: string;
  hintClass?: string;
}

const DashboardKpiCard: React.FC<KpiCardProps> = ({
  onClick,
  icon,
  iconBgClass,
  trailingIcon,
  label,
  value,
  hint,
  hintClass = 'text-[color:var(--bjork-text-muted)]',
}) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full text-left p-4 sm:p-5 min-h-[76px] rounded-[16px] border border-white bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)] hover:bg-[var(--bjork-surface-hover)] active:scale-[0.99] touch-manipulation transition-all flex items-center justify-between gap-3 sm:block"
  >
    <div className="hidden sm:flex items-center justify-between mb-3.5">
      <div className={`p-2 rounded-[10px] ${iconBgClass}`}>{icon}</div>
      {trailingIcon ?? <TrendingUp className="h-4 w-4 text-[color:var(--blk-accent-ink)]" />}
    </div>

    <div className="flex items-center gap-3 min-w-0 sm:block">
      <div className={`p-2.5 rounded-[10px] shrink-0 sm:hidden ${iconBgClass}`}>{icon}</div>
      <div className="min-w-0">
        <h3 className="text-xs sm:text-[13px] font-medium text-[color:var(--bjork-text-muted)] truncate sm:mb-1">
          {label}
        </h3>
        <p className="hidden sm:block font-display text-2xl font-semibold tracking-[-0.02em] tabular-nums text-[color:var(--bjork-text)] truncate">
          {value}
        </p>
        {hint && (
          <p className={`text-[11px] sm:text-xs mt-0.5 sm:mt-1 truncate ${hintClass}`}>{hint}</p>
        )}
      </div>
    </div>

    <div className="sm:hidden text-right shrink-0">
      <p className="font-display text-base font-bold tabular-nums text-[color:var(--bjork-text)]">
        {value}
      </p>
    </div>
  </button>
);

interface CrossModuleMetrics {
  employeesActiveCount: number;
  employeesOnboardingPct: number;
  hrRemainingDays: number;
  hrPendingApprovals: number;
  workflowInboxCount: number;
  workflowMyCount: number;
  gedDocsCount: number;
  gedAckPending: number;
  commsUnreadMemos: number;
  commsOpenPolls: number;
  opsPendingMail: number;
  opsActiveVisitors: number;
  tasksOpenCount: number;
  notificationsUnread: number;
  tenantsCount: number;
  tenantsMrrFcfa: number;
  missionsOpenCount: number;
  missionsPendingVisa: number;
  reportsTotalCount: number;
  reportsSubmittedCount: number;
  pvTotalCount: number;
  pvPendingCount: number;
}

interface HubWidgetDef {
  id: DashboardTargetSection;
  title: string;
  metric: string;
  icon: React.ReactNode;
  iconBg: string;
}

const SynchronizedModulesHub: React.FC<{
  session: AuthSessionSummary;
  allowedSections: string[];
  metrics: CrossModuleMetrics;
  excludeIds?: string[];
  onNavigate: (section: DashboardTargetSection) => void;
}> = ({ session, allowedSections, metrics, excludeIds = [], onNavigate }) => {
  const storageKey = `tpd_dash_hidden_widgets_${session.userId}`;
  const [customizing, setCustomizing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  function toggleHidden(id: string) {
    setHiddenIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const catalog: HubWidgetDef[] = [
    {
      id: 'employees',
      title: 'Gestion des Employés',
      metric: `${metrics.employeesActiveCount} actif(s) · ${metrics.employeesOnboardingPct}% intégration`,
      icon: <UserCog className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      iconBg: 'bg-blue-50 dark:bg-blue-950/40',
    },
    {
      id: 'hr',
      title: 'RH, Congés & Pointage',
      metric: `${metrics.hrRemainingDays}j solde${metrics.hrPendingApprovals > 0 ? ` · ${metrics.hrPendingApprovals} à valider` : ''}`,
      icon: <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'workflows',
      title: 'Demandes & Validations',
      metric:
        metrics.workflowInboxCount > 0
          ? `${metrics.workflowInboxCount} à traiter · ${metrics.workflowMyCount} suivie(s)`
          : `${metrics.workflowMyCount} demande(s) suivie(s)`,
      icon: <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      iconBg: 'bg-blue-50 dark:bg-blue-950/40',
    },
    {
      id: 'ged',
      title: 'GED & Documents',
      metric: `${metrics.gedDocsCount} doc(s)${metrics.gedAckPending > 0 ? ` · ${metrics.gedAckPending} à lire` : ''}`,
      icon: <FolderOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    },
    {
      id: 'learning',
      title: 'Documentation & Apprentissage',
      metric: 'Carnets RAG · Tuteur & Audio',
      icon: <Library className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      iconBg: 'bg-blue-50 dark:bg-blue-950/40',
    },
    {
      id: 'comms',
      title: 'Notes, Sondages & Annuaire',
      metric: `${metrics.commsUnreadMemos} note(s) non lue(s) · ${metrics.commsOpenPolls} sondage(s)`,
      icon: <Megaphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      iconBg: 'bg-amber-50 dark:bg-amber-950/40',
    },
    {
      id: 'operations',
      title: 'Courrier, Visiteurs & Ressources',
      metric: `${metrics.opsPendingMail} courrier(s) · ${metrics.opsActiveVisitors} visiteur(s)`,
      icon: <Inbox className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />,
      iconBg: 'bg-cyan-50 dark:bg-cyan-950/40',
    },
    {
      id: 'missions',
      title: 'Ordres de Mission & Frais',
      metric:
        metrics.missionsPendingVisa > 0
          ? `${metrics.missionsPendingVisa} à viser · ${metrics.missionsOpenCount} total`
          : `${metrics.missionsOpenCount} ordre(s) suivi(s)`,
      icon: <Plane className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'reports',
      title: 'Rapports Mission & Travail',
      metric:
        metrics.reportsSubmittedCount > 0
          ? `${metrics.reportsSubmittedCount} à viser · ${metrics.reportsTotalCount} total`
          : `${metrics.reportsTotalCount} rapport(s)`,
      icon: <FileCheck2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
      iconBg: 'bg-teal-50 dark:bg-teal-950/40',
    },
    {
      id: 'pv',
      title: 'Procès-Verbaux (PV)',
      metric:
        metrics.pvPendingCount > 0
          ? `${metrics.pvPendingCount} en relecture · ${metrics.pvTotalCount} PV`
          : `${metrics.pvTotalCount} PV enregistré(s)`,
      icon: <ScrollText className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      iconBg: 'bg-blue-50 dark:bg-blue-950/40',
    },
    {
      id: 'contracts',
      title: 'Rédacteur de Contrats',
      metric: 'OHADA & SignatureAPI',
      icon: <FileSignature className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    },
    {
      id: 'doc_templates',
      title: 'Modèles & Factures',
      metric: 'Logo, Devis & Rapports',
      icon: <Stamp className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      iconBg: 'bg-amber-50 dark:bg-amber-950/40',
    },
    {
      id: 'tasks',
      title: 'Tâches & Kanban',
      metric: `${metrics.tasksOpenCount} tâche(s) active(s)`,
      icon: <CheckSquare className="w-4 h-4 text-violet-600 dark:text-violet-400" />,
      iconBg: 'bg-violet-50 dark:bg-violet-950/40',
    },
    {
      id: 'planning',
      title: 'Planning Unifié',
      metric: 'Planning',
      icon: <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
      iconBg: 'bg-sky-50 dark:bg-sky-950/40',
    },
    {
      id: 'org_admin',
      title: 'Admin Org & Marque Blanche',
      metric: 'Direction',
      icon: <Settings2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      iconBg: 'bg-rose-50 dark:bg-rose-950/40',
    },
    {
      id: 'tenants',
      title: 'Multi-Tenants & Facturation FCFA',
      metric: `${metrics.tenantsCount} tenant(s) · ${formatShortFcfa(metrics.tenantsMrrFcfa)} FCFA MRR`,
      icon: <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      id: 'notifications',
      title: 'Centre de Notifications',
      metric:
        metrics.notificationsUnread > 0
          ? `${metrics.notificationsUnread} alerte(s) non lue(s)`
          : 'À jour',
      icon: <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      iconBg: 'bg-amber-50 dark:bg-amber-950/40',
    },
  ];

  const available = catalog.filter(
    (w) => allowedSections.includes(w.id) && !excludeIds.includes(w.id),
  );
  if (available.length === 0) return null;

  const isPendingMetric = (id: DashboardTargetSection): boolean => {
    if (id === 'workflows' && metrics.workflowInboxCount > 0) return true;
    if (id === 'hr' && metrics.hrPendingApprovals > 0) return true;
    if (id === 'missions' && metrics.missionsPendingVisa > 0) return true;
    if (id === 'reports' && metrics.reportsSubmittedCount > 0) return true;
    if (id === 'pv' && metrics.pvPendingCount > 0) return true;
    if (id === 'ged' && metrics.gedAckPending > 0) return true;
    if (id === 'comms' && metrics.commsUnreadMemos > 0) return true;
    if (id === 'notifications' && metrics.notificationsUnread > 0) return true;
    return false;
  };

  const unhidden = available.filter((w) => !hiddenIds.includes(w.id));
  const prioritized = [
    ...unhidden.filter((w) => isPendingMetric(w.id)),
    ...unhidden.filter((w) => !isPendingMetric(w.id)),
  ];
  const visibleWidgets = customizing
    ? available
    : expanded
      ? prioritized
      : prioritized.slice(0, 6);
  const hasMore = !customizing && prioritized.length > 6;

  return (
    <section className="rounded-[16px] border border-white bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[14px] font-semibold text-[color:var(--bjork-text)]">
          Accès rapides aux services
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {hasMore && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="min-h-[34px] px-3 py-1.5 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--blk-accent-ink)] hover:bg-[var(--bjork-surface-hover)] transition-colors whitespace-nowrap"
            >
              {expanded ? 'Réduire' : `Voir tous les services (${prioritized.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className="min-h-[34px] px-3 py-1.5 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {customizing ? 'Terminer' : 'Personnaliser'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleWidgets.map((w) => {
          const isHidden = hiddenIds.includes(w.id);
          return (
            <div
              key={w.id}
              className={`rounded-[12px] border p-3.5 transition ${
                isHidden
                  ? 'border-dashed border-white/70 opacity-60 bg-[var(--bjork-panel)]'
                  : 'border-white hover:border-[color:var(--bjork-accent)] bg-[var(--bjork-bg)]/55'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate(w.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                >
                  <div className={`p-2 rounded-[9px] shrink-0 ${w.iconBg}`}>{w.icon}</div>
                  <div className="font-display text-sm font-semibold text-[color:var(--bjork-text)] truncate">
                    {w.title}
                  </div>
                </button>
                {customizing ? (
                  <button
                    type="button"
                    onClick={() => toggleHidden(w.id)}
                    aria-label={isHidden ? 'Afficher' : 'Masquer'}
                    className="p-1.5 rounded-[8px] border border-[color:var(--bjork-border)] text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)] shrink-0"
                  >
                    {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(w.id)}
                    aria-label={`Ouvrir ${w.title}`}
                    className="p-1 text-[color:var(--bjork-text-soft)] hover:text-[color:var(--blk-accent-ink)] shrink-0"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate(w.id)}
                className="mt-2.5 pt-2 border-t border-[color:var(--bjork-border)] w-full text-left text-xs tabular-nums font-semibold text-[color:var(--blk-accent-ink)]"
              >
                {w.metric}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const Dashboard: React.FC<Props> = ({
  session,
  organization,
  allowedSections = [
    'hr',
    'workflows',
    'ged',
    'comms',
    'operations',
    'tasks',
    'planning',
    'notifications',
  ],
  onNavigate,
}) => {
  const [data, setData] = useState<PlatformDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [execRange, setExecRange] = useState<DashboardRange>('30d');
  const [execView, setExecView] = useState<'essential' | 'analytics'>('essential');
  const [showCrossStats, setShowCrossStats] = useState(false);
  const [ordersQuery, setOrdersQuery] = useState('');
  const { announce, region: announcerRegion } = useAnnouncer();
  const [crossMetrics, setCrossMetrics] = useState<CrossModuleMetrics>({
    employeesActiveCount: 0,
    employeesOnboardingPct: 100,
    hrRemainingDays: 0,
    hrPendingApprovals: 0,
    workflowInboxCount: 0,
    workflowMyCount: 0,
    gedDocsCount: 0,
    gedAckPending: 0,
    commsUnreadMemos: 0,
    commsOpenPolls: 0,
    opsPendingMail: 0,
    opsActiveVisitors: 0,
    tasksOpenCount: 0,
    notificationsUnread: 0,
    tenantsCount: 0,
    tenantsMrrFcfa: 0,
    missionsOpenCount: 0,
    missionsPendingVisa: 0,
    reportsTotalCount: 0,
    reportsSubmittedCount: 0,
    pvTotalCount: 0,
    pvPendingCount: 0,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    const headers = buildAuthHeaders(session.space, false);

    fetch('/api/platform/dashboard', { headers, credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: PlatformDashboardPayload | null) => {
        if (active && payload) {
          setData(payload);
        }
      })
      .catch(() => {
        // handled cleanly below
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Fetch live summaries from Cahier des Charges modules in parallel strictly gated by allowedSections
    const has = (sec: DashboardTargetSection) => allowedSections.includes(sec);
    Promise.allSettled([
      has('hr')
        ? fetch('/api/hr/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('workflows')
        ? fetch('/api/workflows/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('ged')
        ? fetch('/api/ged/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('comms')
        ? fetch('/api/comms/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('operations')
        ? fetch('/api/operations/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('notifications')
        ? fetch('/api/notifications/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('tasks')
        ? fetch('/api/tasks', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      session.space === 'superadmin' && has('tenants')
        ? fetch('/api/superadmin/tenants/overview', { headers, credentials: 'include' }).then((r) =>
            r.ok ? r.json() : null,
          )
        : Promise.resolve(null),
      has('missions')
        ? fetch('/api/missions/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('reports')
        ? fetch('/api/reports/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('employees')
        ? fetch('/api/employees/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      has('pv')
        ? fetch('/api/pv/overview', { headers, credentials: 'include' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ]).then((results) => {
      if (!active) return;
      const val = (idx: number) =>
        results[idx]?.status === 'fulfilled' ? (results[idx] as PromiseFulfilledResult<any>).value : null;

      const hr = val(0);
      const wf = val(1);
      const ged = val(2);
      const comms = val(3);
      const ops = val(4);
      const notifs = val(5);
      const tsk = val(6);
      const ten = val(7);
      const mis = val(8);
      const rpt = val(9);
      const emp = val(10);
      const pv = val(11);

      const unreadMemos = Array.isArray(comms?.memos)
        ? comms.memos.filter(
            (m: { requireAck: boolean; acknowledgedByUserIds?: string[] }) =>
              m.requireAck && !(m.acknowledgedByUserIds || []).includes(session.userId),
          ).length
        : 0;
      const gedAck = Array.isArray(ged?.documents)
        ? ged.documents.filter(
            (d: { requireAck: boolean; acknowledgedByUserIds?: string[] }) =>
              d.requireAck && !(d.acknowledgedByUserIds || []).includes(session.userId),
          ).length
        : 0;
      const openTasks = Array.isArray(tsk?.tasks)
        ? tsk.tasks.filter((t: { status: string }) => t.status !== 'DONE').length
        : 0;

      setCrossMetrics({
        employeesActiveCount: emp?.stats?.totalActive ?? 0,
        employeesOnboardingPct: emp?.stats?.avgOnboardingPct ?? 100,
        hrRemainingDays: hr?.myBalance?.remainingDays ?? 0,
        hrPendingApprovals: Array.isArray(hr?.teamPendingLeaves) ? hr.teamPendingLeaves.length : 0,
        workflowInboxCount: Array.isArray(wf?.pendingForMe) ? wf.pendingForMe.length : 0,
        workflowMyCount: Array.isArray(wf?.myRequests) ? wf.myRequests.length : 0,
        gedDocsCount: Array.isArray(ged?.documents) ? ged.documents.length : 0,
        gedAckPending: gedAck,
        commsUnreadMemos: unreadMemos,
        commsOpenPolls: Array.isArray(comms?.polls) ? comms.polls.length : 0,
        opsPendingMail: Array.isArray(ops?.mail)
          ? ops.mail.filter((m: { status: string }) => m.status !== 'TRAITE' && m.status !== 'ARCHIVE').length
          : 0,
        opsActiveVisitors: Array.isArray(ops?.visitors)
          ? ops.visitors.filter((v: { status: string }) => v.status === 'EN_COURS').length
          : 0,
        tasksOpenCount: openTasks,
        notificationsUnread: notifs?.unreadCount ?? 0,
        tenantsCount: ten?.kpis?.totalTenants ?? 0,
        tenantsMrrFcfa: ten?.kpis?.mrrFcfa ?? 0,
        missionsOpenCount: mis?.stats?.total ?? 0,
        missionsPendingVisa: mis?.stats?.inApproval ?? 0,
        reportsTotalCount: rpt?.stats?.total ?? 0,
        reportsSubmittedCount: rpt?.stats?.submitted ?? 0,
        pvTotalCount: pv?.stats?.total ?? 0,
        pvPendingCount: pv?.stats?.inReview ?? 0,
      });
    });

    return () => {
      active = false;
    };
  }, [session.space, session.userId, allowedSections]);

  const crmStats = data?.crmStats;
  const conversionDonutData = useMemo(() => {
    if (!crmStats) return [];
    return [
      { name: 'Convertis (Gagné)', value: Math.max(0, crmStats.convertedLeads), fill: '#10b981' },
      {
        name: 'Pipeline actif',
        value: Math.max(0, crmStats.totalLeads - crmStats.convertedLeads),
        fill: '#e2e8f0',
      },
    ];
  }, [crmStats]);

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-white bg-white dark:bg-gray-900 p-6 sm:p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement de votre tableau de bord personnel ({session.name})...
      </div>
    );
  }

  if (session.ngoRole || session.organizationType === 'ONG_ASSOCIATION') {
    return (
      <NgoDashboardWidgets
        session={session}
        onNavigate={(sec) => onNavigate(sec as DashboardTargetSection)}
      />
    );
  }

  // =========================================================================
  // 1. TABLEAU PERSONNEL APPRENANT B2B
  // =========================================================================
  if (session.space === 'learner' && data?.learnerSummary) {
    const ls = data.learnerSummary;
    return (
      <div className="space-y-5 sm:space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('learner')}
            icon={<BookOpen className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Mes formations inscrites"
            value={ls.coursesCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('learner')}
            icon={<CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
            iconBgClass="bg-emerald-50 dark:bg-emerald-900/20"
            label="Progression globale"
            value={`${ls.overallProgress}%`}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('learner')}
            icon={<Award className="h-5 w-5 text-amber-600 dark:text-amber-400" />}
            iconBgClass="bg-amber-50 dark:bg-amber-900/20"
            label="Certificats obtenus"
            value={ls.certificatesCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('learner')}
            icon={<GraduationCap className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            trailingIcon={<ArrowUpRight className="h-4 w-4 text-purple-500" />}
            label="Nouvelles formations"
            value={ls.availableCatalogCount}
          />
        </div>

        <div className="rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100">
              Avancement de mes parcours B2B
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('learner')}
              className="self-start sm:self-auto min-h-[40px] inline-flex items-center text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
            >
              Ouvrir Espace Apprenant →
            </button>
          </div>
          {ls.coursesChart.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
              Aucune formation suivie.
            </div>
          ) : (
            <div className="h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ls.coursesChart} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis
                    dataKey="title"
                    tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 12)}…` : v)}
                    tick={{ fontSize: 10, fill: '#6b7280' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => [`${v ?? 0}%`, 'Progression']} />
                  <Bar dataKey="progress" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // =========================================================================
  // 2. TABLEAU PERSONNEL FORMATEUR PRO
  // =========================================================================
  if (session.space === 'instructor' && data?.instructorSummary) {
    const is = data.instructorSummary;
    return (
      <div className="space-y-5 sm:space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('instructor')}
            icon={<Presentation className="h-5 w-5 text-orange-600 dark:text-orange-400" />}
            iconBgClass="bg-orange-50 dark:bg-orange-900/20"
            label="Mes cours créés"
            value={is.totalCourses}
            hint={`${is.publishedCourses} publié(s)`}
            hintClass="text-orange-600 dark:text-orange-400"
          />
          <DashboardKpiCard
            onClick={() => onNavigate('instructor')}
            icon={<GraduationCap className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Apprenants suivis"
            value={is.enrollmentsCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('instructor')}
            icon={<Award className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
            iconBgClass="bg-emerald-50 dark:bg-emerald-900/20"
            label="Apprenants certifiés"
            value={is.certifiedCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('instructor')}
            icon={<Activity className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            label="Complétion moyenne"
            value={`${is.avgCompletion}%`}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Inscriptions par formation ({session.name})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('instructor')}
                className="self-start sm:self-auto min-h-[36px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
              >
                Gérer mes cours →
              </button>
            </div>
            {is.coursesChart.length === 0 ? (
              <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                Aucun cours créé.
              </div>
            ) : (
              <div className="h-52 sm:h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={is.coursesChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                    <XAxis
                      dataKey="title"
                      tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 12)}…` : v)}
                      tick={{ fontSize: 10, fill: '#6b7280' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => [`${v ?? 0} apprenant(s)`, 'Inscrits']} />
                    <Bar dataKey="enrolled" fill="#ea580c" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
              Suivi récent de vos apprenants
            </h3>
            {is.recentEnrollments.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400">Aucun apprenant inscrit pour l’instant.</p>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                {is.recentEnrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="p-3.5 min-h-[56px] rounded-xl border border-white flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {enr.learnerName}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{enr.courseTitle}</div>
                    </div>
                    <span className="tabular-nums text-xs font-semibold text-blue-700 dark:text-blue-300 shrink-0">
                      {enr.progressPct}% · {enr.attendanceStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {data?.activityD3 && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowCrossStats((v) => !v)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                {showCrossStats ? 'Masquer l’activité transversale' : 'Afficher l’activité transversale'}
              </button>
            </div>
            {showCrossStats && (
              <DashboardActivityD3
                metrics={data.activityD3}
                space={session.space}
                allowedSections={allowedSections}
                onNavigate={onNavigate}
              />
            )}
          </div>
        )}

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // =========================================================================
  // 3. TABLEAU PERSONNEL PRESTATAIRE ÉVÉNEMENTIEL
  // =========================================================================
  if (session.space === 'provider' && data?.providerSummary) {
    const ps = data.providerSummary;
    return (
      <div className="space-y-5 sm:space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('provider')}
            icon={<Package className="h-5 w-5 text-amber-600 dark:text-amber-400" />}
            iconBgClass="bg-amber-50 dark:bg-amber-900/20"
            label="Mes prestations"
            value={ps.offersCount}
            hint={`${ps.publishedOffers} publiée(s)`}
            hintClass="text-amber-600 dark:text-amber-400"
          />
          <DashboardKpiCard
            onClick={() => onNavigate('provider')}
            icon={<ClipboardList className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Demandes clients"
            value={ps.requestsCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('provider')}
            icon={<Briefcase className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            label="Pipeline prestations"
            value={formatFcfa(ps.pipelineFcfa)}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('provider')}
            icon={<DollarSign className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
            iconBgClass="bg-emerald-50 dark:bg-emerald-900/20"
            label="Revenus encaissés"
            value={formatFcfa(ps.paidFcfa)}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Volume par étape — {session.organizationName}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('provider')}
                className="self-start sm:self-auto min-h-[36px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
              >
                Ouvrir mon espace →
              </button>
            </div>
            <div className="h-52 sm:h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ps.stageChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v: number) => formatShortFcfa(v)}
                    tick={{ fontSize: 10, fill: '#6b7280' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip formatter={(v) => [formatFcfa(Number(v ?? 0)), 'Montant']} />
                  <Bar dataKey="amount" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
              Dernières demandes reçues
            </h3>
            {ps.recentRequests.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400">Aucune demande reçue pour le moment.</p>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                {ps.recentRequests.map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => onNavigate('provider')}
                    className="w-full text-left p-3.5 min-h-[56px] rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-[0.99] transition-all flex items-center justify-between gap-3 touch-manipulation"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {req.clientCompany}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                        {req.offerTitle} · {req.eventDate}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="tabular-nums text-xs font-bold text-gray-900 dark:text-gray-100">
                        {formatFcfa(req.amountFcfa)}
                      </div>
                      <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">{req.stage}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {data?.activityD3 && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowCrossStats((v) => !v)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                {showCrossStats ? 'Masquer l’activité transversale' : 'Afficher l’activité transversale'}
              </button>
            </div>
            {showCrossStats && (
              <DashboardActivityD3
                metrics={data.activityD3}
                space={session.space}
                allowedSections={allowedSections}
                onNavigate={onNavigate}
              />
            )}
          </div>
        )}

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // =========================================================================
  // 3B. TABLEAU EXÉCUTIF SUPERADMIN
  // =========================================================================
  if (session.space === 'superadmin' && data?.superadminSummary) {
    const ss = data.superadminSummary;
    return (
      <div className="space-y-5 sm:space-y-8">
        <SupabaseSyncBanner />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('superadmin')}
            icon={<Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Utilisateurs plateforme"
            value={ss.kpis.totalUsers}
            hint={`${ss.kpis.activeUsers} actif(s) · ${ss.kpis.suspendedUsers} suspendu(s)`}
            hintClass="text-blue-600 dark:text-blue-400"
          />
          <DashboardKpiCard
            onClick={() => onNavigate('superadmin')}
            icon={<Activity className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
            iconBgClass="bg-emerald-50 dark:bg-emerald-900/20"
            label="Sessions actives"
            value={ss.kpis.activeSessionsTotal}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('superadmin')}
            icon={<ShieldCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />}
            iconBgClass="bg-amber-50 dark:bg-amber-900/20"
            label="Organisations isolées"
            value={ss.kpis.organizationsCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('tenants')}
            icon={<Building2 className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            trailingIcon={<ArrowUpRight className="h-4 w-4 text-purple-500" />}
            label="Tenants gérés"
            value={crossMetrics.tenantsCount}
            hint={`${formatShortFcfa(crossMetrics.tenantsMrrFcfa)} FCFA MRR`}
            hintClass="text-purple-600 dark:text-purple-400"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Comptes & sessions par espace
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('superadmin')}
                className="self-start sm:self-auto min-h-[36px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
              >
                Gérer les utilisateurs →
              </button>
            </div>
            <div className="h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ss.usersBySpace} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="total" name="Comptes" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="sessions" name="Sessions actives" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Journal de sécurité récent
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('superadmin')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Tout voir
              </button>
            </div>
            <div className="space-y-2.5">
              {ss.recentAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl border border-white space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-wide px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                      {log.action}
                    </span>
                    <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 truncate">
                      {log.actorName}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2">{log.details}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // =========================================================================
  // 4. TABLEAU PERSONNEL COMPTABILITÉ SYSCOHADA
  // =========================================================================
  if (session.space === 'accounting' && data?.accountingSummary) {
    const as = data.accountingSummary;
    return (
      <div className="space-y-5 sm:space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('accounting')}
            icon={<Calculator className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Écritures SYSCOHADA"
            value={as.entriesCount}
            hint={`${as.journalsCount} journaux`}
            hintClass="text-blue-600 dark:text-blue-400"
          />
          <DashboardKpiCard
            onClick={() => onNavigate('accounting')}
            icon={<DollarSign className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
            iconBgClass="bg-emerald-50 dark:bg-emerald-900/20"
            label="Volume équilibré"
            value={formatFcfa(as.totalVolume)}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('crm')}
            icon={<FileText className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            label="Factures CRM synchronisées"
            value={as.syncedInvoicesCount}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('accounting')}
            icon={<CalendarClock className="h-5 w-5 text-orange-600 dark:text-orange-400" />}
            iconBgClass="bg-orange-50 dark:bg-orange-900/20"
            label="Plan comptable"
            value={as.accountsCount}
            hint={session.role}
            hintClass="text-orange-600 dark:text-orange-400"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-4">
              Répartition des mouvements par journal SYSCOHADA
            </h3>
            <div className="h-52 sm:h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={as.byJournal} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v: number) => formatShortFcfa(v)}
                    tick={{ fontSize: 10, fill: '#6b7280' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip formatter={(v) => [formatFcfa(Number(v ?? 0)), 'Volume']} />
                  <Bar dataKey="amount" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-2.5 sm:space-y-3">
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
              Dernières écritures comptables
            </h3>
            {as.recentEntries.map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() => onNavigate('accounting')}
                className="w-full text-left p-3.5 min-h-[56px] rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-[0.99] transition-all flex items-center justify-between gap-3 touch-manipulation"
              >
                <div className="min-w-0">
                  <div className="text-xs tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {ent.entryNumber} · {ent.journalCode}
                  </div>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                    {ent.description}
                  </div>
                </div>
                <span className="text-xs tabular-nums text-gray-400 shrink-0">{ent.entryDate}</span>
              </button>
            ))}
          </div>
        </div>

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // =========================================================================
  // 5. TABLEAU PERSONNEL EMPLOYÉ (INTRANET, RH, TÂCHES, MISSIONS — SANS CRM NI COMPTA)
  // =========================================================================
  if (session.space === 'intranet' && session.role === 'EMPLOYEE') {
    const messages = data?.recentMessages || [];

    return (
      <div className="space-y-5 sm:space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-6">
          <DashboardKpiCard
            onClick={() => onNavigate('intranet')}
            icon={<MessageSquareLock className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            iconBgClass="bg-blue-50 dark:bg-blue-900/20"
            label="Mes canaux Teams"
            value={data?.intranetChannelsCount ?? 1}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('hr')}
            icon={<CalendarDays className="h-5 w-5 text-orange-600 dark:text-orange-400" />}
            iconBgClass="bg-orange-50 dark:bg-orange-900/20"
            label="Solde de congés"
            value={`${crossMetrics.hrRemainingDays} j`}
          />
          <DashboardKpiCard
            onClick={() => onNavigate('tasks')}
            icon={<ClipboardList className="h-5 w-5 text-purple-600 dark:text-purple-400" />}
            iconBgClass="bg-purple-50 dark:bg-purple-900/20"
            label="Tâches ouvertes"
            value={crossMetrics.tasksOpenCount}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          <div className="rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Mes démarches &amp; dossiers — {session.name}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('workflows')}
                className="min-h-[36px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
              >
                Ouvrir Workflows
              </button>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('missions')}
                className="w-full text-left p-3.5 rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between gap-3 transition"
              >
                <div>
                  <div className="font-semibold text-sm text-gray-900 dark:text-gray-100">Ordres de mission</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Suivi des déplacements &amp; justificatifs</div>
                </div>
                <span className="tabular-nums text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {crossMetrics.missionsOpenCount} dossier(s)
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="w-full text-left p-3.5 rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between gap-3 transition"
              >
                <div>
                  <div className="font-semibold text-sm text-gray-900 dark:text-gray-100">Rapports de travail &amp; mission</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Rédaction et transmission hiérarchique</div>
                </div>
                <span className="tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {crossMetrics.reportsTotalCount} rapport(s)
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pv')}
                className="w-full text-left p-3.5 rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between gap-3 transition"
              >
                <div>
                  <div className="font-semibold text-sm text-gray-900 dark:text-gray-100">Procès-Verbaux (PV)</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Rédaction de PV, présences &amp; délibérations</div>
                </div>
                <span className="tabular-nums text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {crossMetrics.pvTotalCount} PV
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ged')}
                className="w-full text-left p-3.5 rounded-xl border border-white hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-between gap-3 transition"
              >
                <div>
                  <div className="font-semibold text-sm text-gray-900 dark:text-gray-100">Documents &amp; GED</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">Procédures et pièces accessibles</div>
                </div>
                <span className="tabular-nums text-xs font-semibold text-purple-600 dark:text-purple-400">
                  {crossMetrics.gedDocsCount} document(s)
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white bg-white dark:bg-gray-900 p-4 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Derniers échanges Intranet
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('intranet')}
                className="min-h-[36px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline touch-manipulation"
              >
                Ouvrir le chat
              </button>
            </div>
            {messages.map((m) => (
              <div key={m.id} className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 text-xs space-y-1">
                <div className="font-semibold text-gray-900 dark:text-gray-100">{m.senderName}</div>
                <p className="text-gray-600 dark:text-gray-300 leading-relaxed">{m.content}</p>
              </div>
            ))}
          </div>
        </div>

        <SynchronizedModulesHub
          session={session}
          allowedSections={allowedSections}
          metrics={crossMetrics}
          onNavigate={onNavigate}
          excludeIds={['missions', 'reports', 'pv', 'ged']}
        />
      </div>
    );
  }

  // =========================================================================
  // 6. TABLEAU PERSONNEL DIRECTION (OWNER) & MANAGER (MODÈLE EXÉCUTIF UNIFIÉ)
  // =========================================================================
  const events = data?.events || [];
  const trainings = data?.trainings || [];
  const safeCrm: CrmStatsPayload = crmStats || {
    recentCount: 0,
    latestNumber: '—',
    totalTtc: 0,
    totalPaid: 0,
    remainingBalance: 0,
    pipelineData: [],
    totalLeads: 0,
    convertedLeads: 0,
    qualifiedLeads: 0,
    conversionRate: 0,
    qualificationRate: 0,
    pendingQuotesCount: 0,
    pendingQuotesTotal: 0,
    pendingQuotesByStatus: [],
    recentOrders: [],
  };

  const totalEnrolled = trainings.reduce((sum, t) => sum + t.seatsTaken, 0);
  const totalSeats = trainings.reduce((sum, t) => sum + t.maxSeats, 0);
  const recoveryPct = safeCrm.totalTtc > 0 ? Math.round((safeCrm.totalPaid / safeCrm.totalTtc) * 100) : 0;
  const trainingFillPct = totalSeats > 0 ? Math.round((totalEnrolled / totalSeats) * 100) : 0;
  const urgentDeadlines = ACCOUNTING_DEADLINES.filter((d) => d.priority === 'URGENT').length;

  const execOrders: DashboardOrder[] = safeCrm.recentOrders && safeCrm.recentOrders.length > 0
    ? safeCrm.recentOrders
    : events.map((ev) => ({
        id: ev.id.toUpperCase(),
        customer: ev.client,
        email: ev.title,
        status: ev.status === 'TERMINE' || ev.status === 'CLOTURE' || ev.status === 'ARCHIVE' ? 'paid' : 'pending',
        channel: 'Événementiel',
        date: (ev.date || '2026-11-30').slice(0, 10),
        amount: ev.budgetFcfa || 0,
      }));

  const rangeWeights: Record<DashboardRange, { count: number; labels: string[]; factor: number }> = {
    '7d': {
      count: 7,
      labels: ['J-6', 'J-5', 'J-4', 'J-3', 'J-2', 'Hier', 'Auj.'],
      factor: 0.28,
    },
    '30d': {
      count: 10,
      labels: ['S1', 'S1+', 'S2', 'S2+', 'S3', 'S3+', 'S4', 'S4+', 'Fin', 'Actuel'],
      factor: 1,
    },
    '90d': {
      count: 12,
      labels: ['M-3', 'M-3+', 'M-2', 'M-2+', 'M-1', 'M-1+', 'S7', 'S8', 'S9', 'S10', 'S11', 'Actuel'],
      factor: 2.35,
    },
    '12m': {
      count: 12,
      labels: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'],
      factor: 6.2,
    },
  };

  const activeShape = rangeWeights[execRange];
  const baseTotalRevenue = Math.max(
    safeCrm.totalTtc + (data?.activityD3?.activeServicesVolumeFcfa ?? 0),
    execOrders.reduce((s, o) => s + o.amount, 0),
    150_000,
  );
  const periodRevenue = Math.round(baseTotalRevenue * activeShape.factor);

  const execPoints: DashboardPoint[] = activeShape.labels.map((lbl, idx) => {
    const progress = (idx + 1) / activeShape.labels.length;
    const wave = 0.72 + Math.sin((idx + 1) * 0.9) * 0.14 + progress * 0.28;
    const curVal = Math.round((periodRevenue / activeShape.count) * wave);
    const prevVal = Math.round(curVal * (0.81 + Math.cos(idx * 0.7) * 0.08));
    return {
      label: `${lbl} — ${FR_DASHBOARD_LABELS.ranges?.[execRange].long ?? ''}`,
      tick: lbl,
      current: curVal,
      previous: prevVal,
    };
  });

  const execKpis: DashboardKpi[] = [
    {
      id: 'crm-ttc',
      label: 'Chiffre CRM TTC',
      value: safeCrm.totalTtc,
      previous: Math.round(safeCrm.totalTtc * 0.88),
      format: 'currency',
      spark: execPoints.map((p) => p.current),
      onClick: () => onNavigate('crm'),
    },
    {
      id: 'crm-paid',
      label: 'Encaissements validés',
      value: safeCrm.totalPaid,
      previous: Math.round(safeCrm.totalPaid * 0.84),
      format: 'currency',
      spark: execPoints.map((p) => Math.round(p.current * (recoveryPct / 100 || 0.55))),
      onClick: () => onNavigate('crm'),
    },
    {
      id: 'conversion',
      label: 'Conversion pipeline',
      value: safeCrm.conversionRate,
      previous: Math.max(1, safeCrm.conversionRate - 6),
      format: 'percent',
      spark: [32, 38, 41, 39, 44, 48, 52, Math.max(10, safeCrm.conversionRate)],
      onClick: () => onNavigate('crm'),
    },
    session.role === 'OWNER' && allowedSections.includes('accounting')
      ? {
          id: 'accounting',
          label: 'Écritures SYSCOHADA',
          value: data?.accountingEntriesCount ?? 0,
          previous: Math.max(1, (data?.accountingEntriesCount ?? 0) - 3),
          format: 'number',
          spark: [4, 7, 8, 10, 11, 13, Math.max(1, data?.accountingEntriesCount ?? 0)],
          onClick: () => onNavigate('accounting'),
        }
      : {
          id: 'events-trainings',
          label: 'Événements & Formations',
          value: events.length + trainings.length,
          previous: Math.max(1, events.length + trainings.length - 1),
          format: 'number',
          spark: [2, 3, 3, 4, 5, Math.max(1, events.length + trainings.length)],
          onClick: () => onNavigate('events'),
        },
  ];

  const eventsVolume = data?.activityD3?.activeServicesVolumeFcfa ?? events.reduce((s, e) => s + (e.budgetFcfa || 0), 0);
  const execChannels = [
    { label: 'Factures & Devis CRM', value: Math.max(safeCrm.totalTtc, 1) },
    { label: 'Événementiel & Prestations', value: Math.max(eventsVolume, Math.round(safeCrm.totalTtc * 0.42)) },
    { label: 'Formations Pro B2B', value: Math.max(totalEnrolled * 75_000, Math.round(safeCrm.totalTtc * 0.25)) },
    { label: 'Devis en attente', value: Math.max(safeCrm.pendingQuotesTotal, 0) },
  ];

  const handleExportCsv = () => {
    const header = ['Reference', 'Client', 'Details', 'Statut', 'Pole', 'Date', 'Montant TTC (FCFA)'];
    const lines = execOrders.map((o) =>
      [o.id, o.customer, o.email, o.status, o.channel, o.date, String(o.amount)]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(';'),
    );
    const csv = [header.join(';'), ...lines].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teranga-tableau-bord-${execRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    announce('Export CSV téléchargé.');
  };

  const priorityItems = [
    ...(crossMetrics.workflowInboxCount > 0
      ? [
          {
            id: 'prio-wf',
            title: 'Demandes & validations à arbitrer',
            detail: `${crossMetrics.workflowInboxCount} dossier(s) en attente de votre décision`,
            target: 'workflows' as DashboardTargetSection,
            count: crossMetrics.workflowInboxCount,
          },
        ]
      : []),
    ...(crossMetrics.hrPendingApprovals > 0
      ? [
          {
            id: 'prio-hr',
            title: 'Demandes de congés d’équipe',
            detail: `${crossMetrics.hrPendingApprovals} demande(s) RH à approuver`,
            target: 'hr' as DashboardTargetSection,
            count: crossMetrics.hrPendingApprovals,
          },
        ]
      : []),
    ...(safeCrm.pendingQuotesCount > 0
      ? [
          {
            id: 'prio-crm',
            title: 'Devis CRM en attente',
            detail: `${safeCrm.pendingQuotesCount} devis · ${formatFcfa(safeCrm.pendingQuotesTotal)}`,
            target: 'crm' as DashboardTargetSection,
            count: safeCrm.pendingQuotesCount,
          },
        ]
      : []),
    ...(crossMetrics.missionsPendingVisa > 0
      ? [
          {
            id: 'prio-mis',
            title: 'Ordres de mission à viser',
            detail: `${crossMetrics.missionsPendingVisa} déplacement(s) en attente`,
            target: 'missions' as DashboardTargetSection,
            count: crossMetrics.missionsPendingVisa,
          },
        ]
      : []),
    ...(crossMetrics.reportsSubmittedCount > 0 || crossMetrics.pvPendingCount > 0
      ? [
          {
            id: 'prio-rpt',
            title: 'Rapports & Procès-verbaux',
            detail: `${crossMetrics.reportsSubmittedCount} rapport(s) · ${crossMetrics.pvPendingCount} PV en relecture`,
            target: (crossMetrics.reportsSubmittedCount > 0 ? 'reports' : 'pv') as DashboardTargetSection,
            count: crossMetrics.reportsSubmittedCount + crossMetrics.pvPendingCount,
          },
        ]
      : []),
    ...(session.role === 'OWNER' && allowedSections.includes('accounting') && urgentDeadlines > 0
      ? [
          {
            id: 'prio-acc',
            title: 'Échéances fiscales & sociales',
            detail: `${urgentDeadlines} échéance(s) urgente(s) ce mois-ci`,
            target: 'accounting' as DashboardTargetSection,
            count: urgentDeadlines,
          },
        ]
      : []),
  ];

  return (
    <div className="@container/main space-y-5 sm:space-y-6">
      {announcerRegion}

      {/* En-tête exécutif & bascule Essentiel / Analytique */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-bjork-display text-[20px] sm:text-[24px] font-bold italic leading-none tracking-[-0.02em] text-[color:var(--bjork-text)]">
            {execView === 'essential' ? 'Vue essentielle' : 'Analytique détaillée'} — {organization.name}
          </h2>
          <p className="mt-1.5 text-[13px] text-[color:var(--bjork-text-muted)]">
            {session.name} · {FR_DASHBOARD_LABELS.ranges?.[execRange].long}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-panel)]">
            <button
              type="button"
              onClick={() => setExecView('essential')}
              className={`px-3 py-1 rounded-[7px] text-xs font-semibold transition whitespace-nowrap ${
                execView === 'essential'
                  ? 'bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]'
                  : 'text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]'
              }`}
            >
              Essentiel
            </button>
            <button
              type="button"
              onClick={() => setExecView('analytics')}
              className={`px-3 py-1 rounded-[7px] text-xs font-semibold transition whitespace-nowrap ${
                execView === 'analytics'
                  ? 'bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]'
                  : 'text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]'
              }`}
            >
              Analytique &amp; Documents
            </button>
          </div>
          <DashboardRangeControl
            value={execRange}
            onChange={(next) => {
              setExecRange(next);
              announce(`Période : ${FR_DASHBOARD_LABELS.ranges?.[next].long ?? next}`);
            }}
            ranges={FR_DASHBOARD_LABELS.ranges}
          />
          {execView === 'analytics' && (
            <BlockButton variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download aria-hidden="true" />
              Exporter CSV
            </BlockButton>
          )}
        </div>
      </div>

      {/* 4 KPI Cards avec Sparklines & Deltas */}
      <section
        aria-label="Indicateurs clés"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {execKpis.map((kpi) => (
          <DashboardSparkKpiCard
            key={kpi.id}
            kpi={kpi}
            format={(val, fmt) =>
              fmt === 'currency'
                ? formatFcfa(val)
                : fmt === 'percent'
                  ? `${val.toFixed(0)}%`
                  : String(Math.round(val))
            }
            vsPriorLabel={FR_DASHBOARD_LABELS.vsPrior}
          />
        ))}
      </section>

      {execView === 'essential' ? (
        <>
          {/* Vue Essentielle : 1 graphique principal + 1 file de priorités actionnables */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <DashboardRevenueChart
                key={execRange}
                points={execPoints}
                rangeLabel={FR_DASHBOARD_LABELS.ranges?.[execRange].long ?? '30 derniers jours'}
                money={formatFcfa}
                compact={formatShortFcfa}
                labels={FR_DASHBOARD_LABELS}
              />
            </div>

            <div className="lg:col-span-5 rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-5 shadow-[var(--bjork-shadow-surface)] flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-semibold text-[color:var(--bjork-text)]">
                  À traiter en priorité
                </h3>
                <span className="text-xs font-mono tabular-nums text-[color:var(--bjork-text-muted)]">
                  {priorityItems.length} action(s)
                </span>
              </div>

              {priorityItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-[color:var(--bjork-text-muted)]">
                  Tout est à jour sur vos dossiers prioritaires.
                </div>
              ) : (
                <div className="space-y-2">
                  {priorityItems.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.target)}
                      className="w-full text-left px-3 py-2.5 rounded-[11px] border border-white hover:bg-[var(--bjork-surface-hover)] flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[color:var(--bjork-text)] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[color:var(--bjork-text-muted)] truncate">
                          {item.detail}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums text-[color:var(--blk-accent-ink)] shrink-0">
                        {item.count} →
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[color:var(--bjork-border)] flex items-center justify-between text-xs">
                <span className="text-[color:var(--bjork-text-muted)]">
                  Recouvrement CRM : <strong className="tabular-nums text-[color:var(--bjork-text)]">{recoveryPct}%</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setExecView('analytics')}
                  className="font-semibold text-[color:var(--blk-accent-ink)] hover:underline"
                >
                  Voir les graphiques détaillés →
                </button>
              </div>
            </div>
          </div>

          <SynchronizedModulesHub
            session={session}
            allowedSections={allowedSections}
            metrics={crossMetrics}
            onNavigate={onNavigate}
          />
        </>
      ) : (
        <>
          {/* Courbe interactive Revenus + Répartition par pôle d'activité */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
            <DashboardRevenueChart
              key={execRange}
              points={execPoints}
              rangeLabel={FR_DASHBOARD_LABELS.ranges?.[execRange].long ?? '30 derniers jours'}
              money={formatFcfa}
              compact={formatShortFcfa}
              labels={FR_DASHBOARD_LABELS}
            />
            <DashboardChannelBreakdown
              channels={execChannels}
              money={formatShortFcfa}
              title={FR_DASHBOARD_LABELS.channelTitle}
            />
          </div>

          {/* Tableau filtrable, triable & paginé des documents CRM et prestations */}
          <DashboardOrdersTable
            orders={execOrders}
            query={ordersQuery}
            onQueryChange={setOrdersQuery}
            cents={formatFcfa}
            announce={announce}
            labels={FR_DASHBOARD_LABELS}
            frDate
            onOrderClick={(order) => {
              onNavigate(
                order.channel === 'Événementiel' && allowedSections.includes('events')
                  ? 'events'
                  : 'crm',
              );
            }}
          />

          {/* Statistiques CRM détaillées (Recharts) */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[color:var(--bjork-text)]">
                Détail Pipeline &amp; Devis CRM — {organization.name}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('crm')}
                className="self-start sm:self-auto min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-[color:var(--blk-accent-ink)] hover:underline touch-manipulation"
              >
                Ouvrir mon CRM &amp; campagnes
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Chart 1: Pipeline commercial */}
              <div className="lg:col-span-5 rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h4 className="text-sm font-semibold text-[color:var(--bjork-text)]">Pipeline commercial</h4>
                  <span className="text-xs tabular-nums font-semibold text-[color:var(--blk-accent-ink)] shrink-0">
                    {safeCrm.totalLeads} fiche(s)
                  </span>
                </div>

                <div className="h-52 sm:h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={safeCrm.pipelineData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--bjork-border)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        cursor={{ fill: 'rgba(236, 125, 67, 0.08)' }}
                        contentStyle={{ borderRadius: '0.75rem', border: '1px solid var(--bjork-border)', fontSize: '12px' }}
                        formatter={(value) => [`${value ?? 0} contact(s)`, 'Volume']}
                      />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={38}>
                        {safeCrm.pipelineData.map((entry) => (
                          <Cell key={entry.stage} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2: Taux de conversion des leads */}
              <div className="lg:col-span-3 rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-5 shadow-[var(--bjork-shadow-surface)] flex flex-col justify-between">
                <h4 className="text-sm font-semibold text-[color:var(--bjork-text)]">Taux de conversion</h4>

                <div className="relative h-44 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={conversionDonutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={68}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {conversionDonutData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ borderRadius: '0.75rem', border: '1px solid var(--bjork-border)', fontSize: '12px' }}
                        formatter={(value) => [`${value ?? 0} fiche(s)`, '']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-2xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                      {safeCrm.conversionRate}%
                    </span>
                    <span className="text-[11px] text-[color:var(--bjork-text-muted)]">convertis</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[color:var(--bjork-border)] text-xs">
                  <div>
                    <span className="text-[color:var(--bjork-text-muted)] block">Gagnés</span>
                    <span className="tabular-nums font-semibold text-[color:var(--blk-success)]">
                      {safeCrm.convertedLeads}/{safeCrm.totalLeads}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[color:var(--bjork-text-muted)] block">Qualification</span>
                    <span className="tabular-nums font-semibold text-[color:var(--blk-accent-ink)]">
                      {safeCrm.qualificationRate}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Chart 3: Volume de devis en attente */}
              <div className="lg:col-span-4 rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-[color:var(--bjork-text)]">Devis en attente</h4>
                    <span className="text-xs tabular-nums text-[color:var(--bjork-text-muted)]">
                      {safeCrm.pendingQuotesCount} devis
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display text-sm font-bold tabular-nums text-[color:var(--blk-warning)]">
                      {formatFcfa(safeCrm.pendingQuotesTotal)}
                    </div>
                    <div className="text-[11px] text-[color:var(--bjork-text-soft)]">Volume TTC</div>
                  </div>
                </div>

                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={safeCrm.pendingQuotesByStatus}
                      margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--bjork-border)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tickFormatter={(v: number) => formatShortFcfa(v)}
                        tick={{ fontSize: 10, fill: '#78716c' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(236, 125, 67, 0.08)' }}
                        contentStyle={{ borderRadius: '0.75rem', border: '1px solid var(--bjork-border)', fontSize: '12px' }}
                        formatter={(value) => [formatFcfa(Number(value ?? 0)), 'Montant TTC']}
                      />
                      <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={44}>
                        {safeCrm.pendingQuotesByStatus.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>

          {data?.activityD3 && (
            <DashboardActivityD3
              metrics={data.activityD3}
              space={session.space}
              allowedSections={allowedSections}
              onNavigate={onNavigate}
            />
          )}

          {/* Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            <div className="lg:col-span-2 space-y-4 sm:space-y-6">
              {session.role === 'OWNER' && allowedSections.includes('accounting') ? (
                <div className="rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-6 shadow-[var(--bjork-shadow-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
                    <h3 className="text-base font-semibold text-[color:var(--bjork-text)] flex items-center gap-2">
                      <CalendarClock className="h-5 w-5 text-[color:var(--blk-accent-ink)] shrink-0" />
                      <span>Prochaines échéances comptables — Direction ({urgentDeadlines} urgentes)</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('accounting')}
                      className="min-h-[36px] inline-flex items-center text-xs font-semibold text-[color:var(--blk-accent-ink)] hover:underline touch-manipulation"
                    >
                      Voir comptabilité
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {ACCOUNTING_DEADLINES.map((dl) => (
                      <button
                        key={dl.id}
                        type="button"
                        onClick={() => onNavigate('accounting')}
                        className="w-full text-left flex items-center gap-3 sm:gap-4 p-3 min-h-[56px] rounded-[12px] border border-white hover:bg-[var(--bjork-surface-hover)] active:scale-[0.99] transition-all touch-manipulation"
                      >
                        <div
                          className={`p-2 rounded-[9px] shrink-0 ${
                            dl.priority === 'URGENT'
                              ? 'bg-[var(--bjork-accent-soft)]'
                              : 'bg-[var(--bjork-surface-active)]'
                          }`}
                        >
                          <Activity
                            className={`h-4 w-4 ${
                              dl.priority === 'URGENT'
                                ? 'text-[color:var(--blk-accent-ink)]'
                                : 'text-[color:var(--bjork-text-medium)]'
                            }`}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[color:var(--bjork-text)] truncate">{dl.title}</p>
                          <p className="text-xs text-[color:var(--bjork-text-muted)] truncate">{dl.obligation}</p>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[color:var(--bjork-text-muted)] shrink-0">
                          {dl.dueDate}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-6 shadow-[var(--bjork-shadow-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
                    <h3 className="text-base font-semibold text-[color:var(--bjork-text)] flex items-center gap-2">
                      <CalendarDays className="h-5 w-5 text-[color:var(--blk-accent-ink)] shrink-0" />
                      <span>Mes événements assignés — {session.name}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('events')}
                      className="min-h-[36px] inline-flex items-center text-xs font-semibold text-[color:var(--blk-accent-ink)] hover:underline touch-manipulation"
                    >
                      Ouvrir Événementiel
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onNavigate('events')}
                        className="w-full text-left flex items-center justify-between gap-3 p-3 min-h-[56px] rounded-[12px] border border-white hover:bg-[var(--bjork-surface-hover)] active:scale-[0.99] transition-all touch-manipulation"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[color:var(--bjork-text)] truncate">{ev.title}</p>
                          <p className="text-xs text-[color:var(--bjork-text-muted)] truncate">
                            {ev.client} · {ev.venue}
                          </p>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[color:var(--bjork-text-muted)] shrink-0">
                          {ev.date}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 sm:space-y-6">
              <div className="rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-6 shadow-[var(--bjork-shadow-surface)]">
                <h3 className="text-base font-semibold text-[color:var(--bjork-text)] mb-4">
                  Statistiques rapides
                </h3>
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-[color:var(--bjork-text-medium)]">Mon recouvrement CRM</span>
                    <span className="text-sm font-mono font-medium tabular-nums text-[color:var(--bjork-text)]">
                      {recoveryPct}%
                    </span>
                  </div>
                  <div className="w-full bg-[var(--bjork-surface-active)] rounded-full h-2 overflow-hidden">
                    <div className="bg-[var(--bjork-accent)] h-2 rounded-full" style={{ width: `${recoveryPct}%` }} />
                  </div>

                  {allowedSections.includes('training') && (
                    <>
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-[color:var(--bjork-text-medium)]">Remplissage formations</span>
                        <span className="text-sm font-mono font-medium tabular-nums text-[color:var(--bjork-text)]">
                          {trainingFillPct}%
                        </span>
                      </div>
                      <div className="w-full bg-[var(--bjork-surface-active)] rounded-full h-2 overflow-hidden">
                        <div className="bg-[var(--blk-success)] h-2 rounded-full" style={{ width: `${trainingFillPct}%` }} />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {allowedSections.includes('training') && (
                <div className="rounded-[16px] border border-white bg-[var(--bjork-surface)] p-4 sm:p-6 shadow-[var(--bjork-shadow-surface)]">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h3 className="text-base font-semibold text-[color:var(--bjork-text)]">
                      Catalogue Formation Pro
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('training')}
                      className="min-h-[36px] inline-flex items-center text-xs font-semibold text-[color:var(--blk-accent-ink)] hover:underline touch-manipulation"
                    >
                      Catalogue
                    </button>
                  </div>
                  <div className="space-y-2">
                    {trainings.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => onNavigate('training')}
                        className="w-full text-left flex items-center justify-between py-2.5 min-h-[52px] border-b last:border-b-0 border-[color:var(--bjork-border)] active:opacity-80 touch-manipulation"
                      >
                        <div className="min-w-0 pr-3">
                          <div className="text-sm font-medium text-[color:var(--bjork-text)] truncate">{tr.title}</div>
                          <div className="text-xs text-[color:var(--bjork-text-muted)] tabular-nums truncate">
                            {tr.date} · {tr.instructor}
                          </div>
                        </div>
                        <span className="text-sm font-mono font-semibold tabular-nums text-[color:var(--bjork-text)] shrink-0">
                          {tr.seatsTaken}/{tr.maxSeats}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
