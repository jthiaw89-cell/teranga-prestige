import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  Filter,
  Globe,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  MessageSquareReply,
  Percent,
  Play,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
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
import { buildAuthHeaders, getSpaceToken } from '../lib/authHeaders';
import { CalendarView } from './CalendarView';
import {
  ClientPortalAccessModal,
  ManualClientAccessModal,
  RecordClientDepositModal,
  type ManualClientAccessTarget,
  type RecordClientDepositTarget,
} from './ClientPortalAccessModal';
import {
  PreDepositMailModal,
  type PreDepositMailTarget,
} from './PreDepositMailModal';
import {
  InstructorChatPanel,
  type InstructorChatInitialTarget,
} from './InstructorChatPanel';
import { TrainingRequestsRealtimePanel } from './TrainingRequestsRealtimePanel';
import { TriPartyChannelPanel } from './TriPartyChannelPanel';
import { ProfileAvatar } from './ui/MediaAvatar';
import { CommercialDocumentSheet } from './ui/CommercialDocumentSheet';
import { OfficialAttestationSheet } from './ui/OfficialAttestationSheet';
import {
  resolveActiveIssuerProfile,
  type CommercialDocumentPdfInput,
} from '../lib/commercialDocumentPdf';
import type {
  AuthSessionSummary,
  ClientPortalAccessDispatch,
  CourseStatus,
  InstructorCourse,
  OrganizationOption,
  TrainingAnnualPlanItem,
  TrainingAttendeeCheckInStatus,
  TrainingHabilitationStatus,
  TrainingManagerOverviewPayload,
  TrainingManagerSessionItem,
  TrainingModality,
  TrainingPlanItemStatus,
  TrainingRegistrationStatus,
  TrainingRequestRecord,
  TrainingRequestStage,
  TrainingSessionAttendee,
} from '../types';

interface Props {
  organization: OrganizationOption;
  session?: AuthSessionSummary;
}

type TrainingManagerTab =
  | 'overview'
  | 'sessions'
  | 'attendance'
  | 'plan_budget'
  | 'requests'
  | 'chat'
  | 'triparty';

const REG_STATUS_LABELS: Record<TrainingRegistrationStatus, string> = {
  OUVERTE: 'Inscriptions ouvertes',
  DERNIERES_PLACES: 'Dernières places',
  COMPLET: 'Session complète',
};

const REG_STATUS_CLASSES: Record<TrainingRegistrationStatus, string> = {
  OUVERTE: 'text-emerald-700 dark:text-emerald-300',
  DERNIERES_PLACES: 'text-amber-700 dark:text-amber-300',
  COMPLET: 'text-rose-700 dark:text-rose-300',
};

const MODALITY_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: 'En ligne',
  HYBRIDE: 'Hybride',
  PRESENTIEL: 'Présentiel',
};

const CHECKIN_LABELS: Record<TrainingAttendeeCheckInStatus, string> = {
  INSCRIT: 'Inscrit',
  PRESENT: 'Émargé présent',
  ABSENT: 'Absent',
  ATTESTE: 'Attestation délivrée',
};

const PLAN_STATUS_LABELS: Record<TrainingPlanItemStatus, string> = {
  PLANIFIE: 'Planifié',
  EN_COURS: 'En cours',
  REALISE: 'Réalisé',
};

const HAB_STATUS_META: Record<
  TrainingHabilitationStatus,
  { label: string; badgeClass: string }
> = {
  VALIDE: {
    label: 'Valide',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300',
  },
  A_RENOUVELER: {
    label: 'À renouveler',
    badgeClass: 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300',
  },
  EXPIRE: {
    label: 'Expirée',
    badgeClass: 'bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300',
  },
};

const REQUEST_STAGE_LABELS: Record<TrainingRequestStage, string> = {
  RECUE_RESPONSABLE_FORMATION: 'Reçue (À transmettre)',
  NOUVELLE_DEMANDE: 'Transmise au formateur',
  ANALYSE_BESOIN: 'Analyse besoin',
  DEVIS_ENVOYE: 'Devis formateur reçu',
  DEVIS_FINAL_CLIENT: 'Devis final envoyé au client',
  VALIDEE_PLANIFIEE: 'Validée & Planifiée',
  EN_COURS: 'En cours',
  TERMINEE: 'Terminée',
  REFUSEE: 'Déclinée',
};

const COURSE_STATUS_LABELS: Record<CourseStatus, { label: string; className: string }> = {
  PUBLISHED: { label: 'Publié sur la vitrine', className: 'text-emerald-700 dark:text-emerald-300' },
  PENDING_VALIDATION: { label: 'En attente de validation', className: 'text-indigo-700 dark:text-indigo-300' },
  REJECTED: { label: 'Refusé — révision demandée', className: 'text-rose-700 dark:text-rose-300' },
  DRAFT: { label: 'Brouillon', className: 'text-amber-700 dark:text-amber-300' },
  ARCHIVED: { label: 'Archivé', className: 'text-gray-500 dark:text-gray-400' },
};

function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16);
  }
}

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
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

export const TrainingManagerPortalModule: React.FC<Props> = ({ organization, session }) => {
  const activeSpace = session?.space || 'intranet';

  const [overview, setOverview] = useState<TrainingManagerOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<TrainingManagerTab>('overview');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [chatTarget, setChatTarget] = useState<InstructorChatInitialTarget | null>(null);
  const [showOverviewCharts, setShowOverviewCharts] = useState(false);

  // Filters
  const [sessionsLayout, setSessionsLayout] = useState<'cards' | 'calendar'>('cards');
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionModalityFilter, setSessionModalityFilter] = useState<'ALL' | TrainingModality>('ALL');
  const [sessionLifecycleFilter, setSessionLifecycleFilter] = useState<
    'ACTIVE' | 'CLOTUREE' | 'ARCHIVEE' | 'ALL'
  >('ACTIVE');
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  const [attendeeSearch, setAttendeeSearch] = useState('');
  const [attendeeStatusFilter, setAttendeeStatusFilter] = useState<'ALL' | TrainingAttendeeCheckInStatus>('ALL');
  const [certificatePreview, setCertificatePreview] = useState<{
    session: TrainingManagerSessionItem;
    attendee: TrainingSessionAttendee;
  } | null>(null);

  // Session Create / Edit Modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<TrainingManagerSessionItem | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sCategory, setSCategory] = useState('Management & Gouvernance');
  const [sInstructorId, setSInstructorId] = useState('');
  const [sModality, setSModality] = useState<TrainingModality>('HYBRIDE');
  const [sDate, setSDate] = useState('2027-01-19');
  const [sStartHour, setSStartHour] = useState(9);
  const [sDurationHours, setSDurationHours] = useState(14);
  const [sMaxSeats, setSMaxSeats] = useState(25);
  const [sFeeFcfa, setSFeeFcfa] = useState(350000);
  const [sLocation, setSLocation] = useState('Campus Teranga Dakar Plateau');
  const [sDescription, setSDescription] = useState('');

  // Enroll Attendee Modal
  const [attendeeModalOpen, setAttendeeModalOpen] = useState(false);
  const [aName, setAName] = useState('');
  const [aDepartment, setADepartment] = useState('Direction Financière');
  const [aEmail, setAEmail] = useState('');

  // Annual Plan inline form
  const [planAxis, setPlanAxis] = useState('Transformation Digitale');
  const [planTitle, setPlanTitle] = useState('');
  const [planDepartment, setPlanDepartment] = useState('Toutes directions');
  const [planModality, setPlanModality] = useState<TrainingModality>('HYBRIDE');
  const [planQuarter, setPlanQuarter] = useState('T1 2027');
  const [planLearners, setPlanLearners] = useState(15);
  const [planBudget, setPlanBudget] = useState(1800000);

  // Budget inline form
  const [bdgLabel, setBdgLabel] = useState('');
  const [bdgCategory, setBdgCategory] = useState('Pédagogie & Formateurs');
  const [bdgTrainer, setBdgTrainer] = useState('Ibrahima Diallo');
  const [bdgEstimated, setBdgEstimated] = useState(1500000);
  const [bdgCommitted, setBdgCommitted] = useState(1500000);
  const [bdgPaid, setBdgPaid] = useState(0);

  // Habilitation inline form
  const [habEmployee, setHabEmployee] = useState('');
  const [habDepartment, setHabDepartment] = useState('Opérations & Sécurité');
  const [habCert, setHabCert] = useState('');
  const [habIssued, setHabIssued] = useState('2026-11-22');
  const [habExpiry, setHabExpiry] = useState('2028-11-22');

  // Assign trainer selector map per request
  const [assignTrainerMap, setAssignTrainerMap] = useState<Record<string, string>>({});

  // Section 1: Devis & Demandes de formation (arrival order + advanced filters + mediation modals)
  const [reqQuickFilter, setReqQuickFilter] = useState<
    | 'ALL'
    | 'TO_FORWARD'
    | 'QUOTES_RECEIVED'
    | 'FINAL_CLIENT'
    | 'WITH_TRAINER'
    | 'CONFIRMED'
    | 'DECLINED'
    | 'ARCHIVED'
  >('ALL');
  const [showReqAdvancedFilter, setShowReqAdvancedFilter] = useState(false);
  const [reqSearch, setReqSearch] = useState('');
  const [reqStageFilter, setReqStageFilter] = useState<'ALL' | TrainingRequestStage>('ALL');
  const [reqSourceFilter, setReqSourceFilter] = useState<'ALL' | 'VITRINE_CLIENT' | 'INTERNAL'>(
    'ALL',
  );
  const [reqCategoryFilter, setReqCategoryFilter] = useState('ALL');
  const [reqMinAmount, setReqMinAmount] = useState('');
  const [reqMaxAmount, setReqMaxAmount] = useState('');
  const [reqDateFrom, setReqDateFrom] = useState('');
  const [reqDateTo, setReqDateTo] = useState('');
  const [reqSortOrder, setReqSortOrder] = useState<
    'arrival_desc' | 'arrival_asc' | 'amount_desc' | 'desired_asc'
  >('arrival_desc');
  const [showRealtimePipeline, setShowRealtimePipeline] = useState(false);

  // Section 2: Course offers validation filter & rejection modal
  const [courseValidationFilter, setCourseValidationFilter] = useState<
    'ALL' | 'PENDING_VALIDATION' | 'PUBLISHED' | 'REJECTED' | 'DRAFT'
  >('ALL');
  const [rejectCourseModal, setRejectCourseModal] = useState<InstructorCourse | null>(null);
  const [rejectCourseReason, setRejectCourseReason] = useState('');

  // Mediation Modals: Send Confirmation Email + Deposit Link, Forward to Trainer, Commission/Taxes/Extra Fees & Final Quote
  const [preDepositMailTarget, setPreDepositMailTarget] =
    useState<PreDepositMailTarget | null>(null);
  const [forwardModalReq, setForwardModalReq] = useState<TrainingRequestRecord | null>(null);
  const [forwardInstructorId, setForwardInstructorId] = useState('');
  const [forwardInstruction, setForwardInstruction] = useState('');
  const [commissionModalReq, setCommissionModalReq] = useState<TrainingRequestRecord | null>(null);
  const [dispatchedClientAccess, setDispatchedClientAccess] =
    useState<ClientPortalAccessDispatch | null>(null);
  const [manualAccessTarget, setManualAccessTarget] =
    useState<ManualClientAccessTarget | null>(null);
  const [depositTarget, setDepositTarget] =
    useState<RecordClientDepositTarget | null>(null);
  const [commissionPercent, setCommissionPercent] = useState<number>(10);
  const [taxRatePercent, setTaxRatePercent] = useState<number>(0);
  const [extraFeesFcfa, setExtraFeesFcfa] = useState<number>(0);
  const [extraFeesLabel, setExtraFeesLabel] = useState<string>('');
  const [commissionNotes, setCommissionNotes] = useState('');
  const [finalQuotePreviewReq, setFinalQuotePreviewReq] = useState<TrainingRequestRecord | null>(
    null,
  );
  const [triPartyModalChannelId, setTriPartyModalChannelId] = useState<string | null>(null);
  const [closeArchiveTarget, setCloseArchiveTarget] = useState<
    | { kind: 'SESSION'; item: TrainingManagerSessionItem }
    | { kind: 'REQUEST'; item: TrainingRequestRecord }
    | null
  >(null);
  const [closureNotesInput, setClosureNotesInput] = useState('');

  const notify = useCallback((kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  const loadOverview = useCallback(async () => {
    const hdrs = buildAuthHeaders(activeSpace, false);
    try {
      const [ovRes, chatRes] = await Promise.all([
        fetch('/api/training-manager/overview', { headers: hdrs, credentials: 'include' }),
        fetch('/api/instructor-chat/overview', { headers: hdrs, credentials: 'include' }),
      ]);
      if (ovRes.ok) {
        const data = (await ovRes.json()) as TrainingManagerOverviewPayload;
        setOverview(data);
        setSelectedSessionId((prev) => {
          if (prev && data.sessions.some((s) => s.id === prev)) return prev;
          return data.sessions[0]?.id || '';
        });
      }
      if (chatRes.ok) {
        const chatData = (await chatRes.json()) as { unreadTotal?: number };
        setChatUnreadCount(chatData.unreadTotal || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [activeSpace]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const mutateOverview = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    successMsg?: string,
  ): Promise<boolean> => {
    setBusyAction(true);
    try {
      const res = await fetch(url, {
        method,
        headers: buildAuthHeaders(activeSpace, body !== undefined),
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as TrainingManagerOverviewPayload & {
        error?: string;
        sessionId?: string;
        clientPortalAccess?: ClientPortalAccessDispatch | null;
      };
      if (!res.ok) {
        notify('err', json.error || 'Action impossible.');
        return false;
      }
      setOverview(json);
      if (json.sessionId) {
        setSelectedSessionId(json.sessionId);
      }
      if (json.clientPortalAccess) {
        setDispatchedClientAccess(json.clientPortalAccess);
      }
      if (successMsg) notify('ok', successMsg);
      return true;
    } catch {
      notify('err', 'Erreur réseau lors de la sauvegarde.');
      return false;
    } finally {
      setBusyAction(false);
    }
  };

  async function handleCreateTriPartyChannel(reqItem: TrainingRequestRecord) {
    setBusyAction(true);
    try {
      const res = await fetch('/api/tri-party-channels', {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          sourceKind: 'TRAINING',
          sourceId: reqItem.id,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        channel?: { id: string };
        alreadyExists?: boolean;
        error?: string;
      };
      if (!res.ok || !json.channel) {
        notify('err', json.error || 'Impossible de créer le canal tripartite.');
        return;
      }
      await loadOverview();
      setTriPartyModalChannelId(json.channel.id);
      notify(
        'ok',
        json.alreadyExists
          ? 'Canal tripartite ouvert.'
          : 'Canal Client · Responsable · Formateur créé avec succès.',
      );
    } catch {
      notify('err', 'Erreur réseau lors de la création du canal tripartite.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleStartTrainingRequest(reqItem: TrainingRequestRecord) {
    await mutateOverview(
      `/api/training-manager/training-requests/${reqItem.id}/start`,
      'PATCH',
      {},
      `Formation « ${reqItem.title} » démarrée (En cours).`,
    );
  }

  const sessions = useMemo(() => overview?.sessions || [], [overview?.sessions]);
  const selectedSession = useMemo(
    () =>
      sessions.find((s) => s.id === selectedSessionId) ||
      sessions.find((s) => s.lifecycleStatus !== 'ARCHIVEE') ||
      sessions[0] ||
      null,
    [sessions, selectedSessionId],
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessions.filter((s) => {
      const life = s.lifecycleStatus || 'PLANIFIEE';
      if (sessionLifecycleFilter === 'ACTIVE' && life === 'ARCHIVEE') return false;
      if (sessionLifecycleFilter === 'CLOTUREE' && life !== 'CLOTUREE') return false;
      if (sessionLifecycleFilter === 'ARCHIVEE' && life !== 'ARCHIVEE') return false;
      if (sessionModalityFilter !== 'ALL' && s.modality !== sessionModalityFilter) return false;
      if (q) {
        const hay = `${s.title} ${s.category} ${s.instructor} ${s.locationOrPlatform}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, sessionSearch, sessionModalityFilter, sessionLifecycleFilter]);

  const filteredAttendees = useMemo(() => {
    if (!selectedSession) return [];
    const q = attendeeSearch.trim().toLowerCase();
    return selectedSession.attendees.filter((a) => {
      if (attendeeStatusFilter !== 'ALL' && a.status !== attendeeStatusFilter) return false;
      if (q) {
        const hay = `${a.name} ${a.department} ${a.email} ${a.certificateCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedSession, attendeeSearch, attendeeStatusFilter]);

  const budgetChartData = useMemo(() => {
    return (overview?.budgetLines || []).slice(0, 6).map((b) => ({
      name: b.label.length > 20 ? `${b.label.slice(0, 18)}…` : b.label,
      estime: Math.round(b.estimatedFcfa / 1000),
      engage: Math.round(b.committedFcfa / 1000),
      paye: Math.round(b.paidFcfa / 1000),
    }));
  }, [overview?.budgetLines]);

  const requestsPieData = useMemo(() => {
    const reqs = overview?.trainingRequests || [];
    const pending = reqs.filter((r) =>
      [
        'RECUE_RESPONSABLE_FORMATION',
        'NOUVELLE_DEMANDE',
        'ANALYSE_BESOIN',
        'DEVIS_ENVOYE',
        'DEVIS_FINAL_CLIENT',
      ].includes(r.stage),
    ).length;
    const active = reqs.filter((r) => ['VALIDEE_PLANIFIEE', 'EN_COURS'].includes(r.stage)).length;
    const done = reqs.filter((r) => r.stage === 'TERMINEE').length;
    return [
      { name: 'À traiter / Devis', value: pending, fill: '#D9A441' },
      { name: 'Validées / En cours', value: active, fill: '#0F9D73' },
      { name: 'Terminées', value: done, fill: '#0B1F3A' },
    ].filter((d) => d.value > 0);
  }, [overview?.trainingRequests]);

  const requestCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of overview?.trainingRequests || []) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [overview?.trainingRequests]);

  const filteredRequests = useMemo(() => {
    const reqs = overview?.trainingRequests || [];
    const q = reqSearch.trim().toLowerCase();
    const minAmt = reqMinAmount.trim() ? Number(reqMinAmount) : null;
    const maxAmt = reqMaxAmount.trim() ? Number(reqMaxAmount) : null;

    const list = reqs.filter((r) => {
      if (reqQuickFilter === 'ARCHIVED') {
        if (!r.isArchived) return false;
      } else {
        if (r.isArchived) return false;
      }
      if (reqQuickFilter === 'TO_FORWARD' && r.stage !== 'RECUE_RESPONSABLE_FORMATION') return false;
      if (reqQuickFilter === 'QUOTES_RECEIVED' && r.stage !== 'DEVIS_ENVOYE') return false;
      if (reqQuickFilter === 'FINAL_CLIENT' && r.stage !== 'DEVIS_FINAL_CLIENT') return false;
      if (
        reqQuickFilter === 'WITH_TRAINER' &&
        !['NOUVELLE_DEMANDE', 'ANALYSE_BESOIN'].includes(r.stage)
      ) {
        return false;
      }
      if (
        reqQuickFilter === 'CONFIRMED' &&
        !['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(r.stage)
      ) {
        return false;
      }
      if (reqQuickFilter === 'DECLINED' && r.stage !== 'REFUSEE') return false;

      if (reqStageFilter !== 'ALL' && r.stage !== reqStageFilter) return false;
      if (reqSourceFilter !== 'ALL') {
        const src = r.source === 'VITRINE_CLIENT' ? 'VITRINE_CLIENT' : 'INTERNAL';
        if (src !== reqSourceFilter) return false;
      }
      if (reqCategoryFilter !== 'ALL' && r.category !== reqCategoryFilter) return false;

      const amt = r.finalClientTotalFcfa ?? r.quotedAmountFcfa ?? r.budgetEstimatedFcfa;
      if (minAmt !== null && Number.isFinite(minAmt) && amt < minAmt) return false;
      if (maxAmt !== null && Number.isFinite(maxAmt) && amt > maxAmt) return false;

      const arrivalIso = (r.updatedAt || r.createdAt || '').slice(0, 10);
      if (reqDateFrom && arrivalIso && arrivalIso < reqDateFrom) return false;
      if (reqDateTo && arrivalIso && arrivalIso > reqDateTo) return false;

      if (q) {
        const hay = `${r.reference} ${r.quoteNumber || ''} ${r.finalQuoteNumber || ''} ${r.title} ${r.requesterName} ${r.organizationName} ${r.instructorName || ''} ${r.courseTitle || ''} ${r.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (reqSortOrder === 'arrival_asc') {
        return (
          (new Date(a.updatedAt || a.createdAt).getTime() || 0) -
          (new Date(b.updatedAt || b.createdAt).getTime() || 0)
        );
      }
      if (reqSortOrder === 'amount_desc') {
        const amtA = a.finalClientTotalFcfa ?? a.quotedAmountFcfa ?? a.budgetEstimatedFcfa;
        const amtB = b.finalClientTotalFcfa ?? b.quotedAmountFcfa ?? b.budgetEstimatedFcfa;
        return amtB - amtA;
      }
      if (reqSortOrder === 'desired_asc') {
        return (a.desiredStartDate || '').localeCompare(b.desiredStartDate || '');
      }
      return (
        (new Date(b.updatedAt || b.createdAt).getTime() || 0) -
        (new Date(a.updatedAt || a.createdAt).getTime() || 0)
      );
    });
  }, [
    overview?.trainingRequests,
    reqQuickFilter,
    reqStageFilter,
    reqSourceFilter,
    reqCategoryFilter,
    reqMinAmount,
    reqMaxAmount,
    reqDateFrom,
    reqDateTo,
    reqSearch,
    reqSortOrder,
  ]);

  const filteredValidationCourses = useMemo(() => {
    const list = overview?.coursesForValidation || [];
    if (courseValidationFilter === 'ALL') return list;
    return list.filter((c) => c.status === courseValidationFilter);
  }, [overview?.coursesForValidation, courseValidationFilter]);

  // Actions
  function openCreateSessionModal() {
    setEditingSession(null);
    setSTitle('');
    setSCategory('Management & Gouvernance');
    setSInstructorId(overview?.instructorsCatalog[0]?.id || '');
    setSModality('HYBRIDE');
    setSDate('2027-01-19');
    setSStartHour(9);
    setSDurationHours(14);
    setSMaxSeats(25);
    setSFeeFcfa(350000);
    setSLocation('Campus Teranga Dakar Plateau');
    setSDescription('');
    setSessionModalOpen(true);
  }

  function openEditSessionModal(s: TrainingManagerSessionItem) {
    setEditingSession(s);
    setSTitle(s.title);
    setSCategory(s.category);
    setSInstructorId(s.instructorId || overview?.instructorsCatalog[0]?.id || '');
    setSModality(s.modality || 'HYBRIDE');
    setSDate(s.nextSession);
    setSStartHour(s.startHour || 9);
    setSDurationHours(s.durationHours);
    setSMaxSeats(s.maxSeats);
    setSFeeFcfa(s.feeFcfa);
    setSLocation(s.locationOrPlatform);
    setSDescription(s.description || '');
    setSessionModalOpen(true);
  }

  async function handleSaveSession(e: React.FormEvent) {
    e.preventDefault();
    if (!sTitle.trim()) return;
    const inst = overview?.instructorsCatalog.find((i) => i.id === sInstructorId);
    const payload = {
      title: sTitle.trim(),
      category: sCategory.trim(),
      instructorId: sInstructorId,
      instructorName: inst?.name,
      modality: sModality,
      nextSession: sDate,
      startHour: Number(sStartHour),
      durationHours: Number(sDurationHours),
      maxSeats: Number(sMaxSeats),
      feeFcfa: Number(sFeeFcfa),
      locationOrPlatform: sLocation.trim(),
      description: sDescription.trim(),
    };
    const ok = editingSession
      ? await mutateOverview(
          `/api/training-manager/sessions/${editingSession.id}`,
          'PATCH',
          payload,
          'Session de formation mise à jour.',
        )
      : await mutateOverview(
          '/api/training-manager/sessions',
          'POST',
          payload,
          'Nouvelle session de formation publiée au catalogue.',
        );
    if (ok) setSessionModalOpen(false);
  }

  function openCloseArchiveSession(s: TrainingManagerSessionItem) {
    setCloseArchiveTarget({ kind: 'SESSION', item: s });
    setClosureNotesInput(s.closureNotes || '');
  }

  function openCloseArchiveTrainingRequest(reqItem: TrainingRequestRecord) {
    setCloseArchiveTarget({ kind: 'REQUEST', item: reqItem });
    setClosureNotesInput(reqItem.closureNotes || '');
  }

  async function handleCloseArchiveAction(
    action: 'CLOSE' | 'ARCHIVE' | 'CLOSE_AND_ARCHIVE' | 'UNARCHIVE',
    targetOverride?:
      | { kind: 'SESSION'; item: TrainingManagerSessionItem }
      | { kind: 'REQUEST'; item: TrainingRequestRecord },
    notesOverride?: string,
  ) {
    const target = targetOverride || closeArchiveTarget;
    if (!target) return;
    const notes = notesOverride !== undefined ? notesOverride : closureNotesInput;
    const url =
      target.kind === 'SESSION'
        ? `/api/training-manager/sessions/${target.item.id}/close-archive`
        : `/api/training-manager/training-requests/${target.item.id}/close-archive`;
    const msg =
      action === 'CLOSE'
        ? `« ${target.item.title} » clôturée.`
        : action === 'UNARCHIVE'
          ? `« ${target.item.title} » désarchivée.`
          : `« ${target.item.title} » clôturée et archivée.`;
    const ok = await mutateOverview(url, 'POST', { action, closureNotes: notes }, msg);
    if (ok) {
      setCloseArchiveTarget(null);
      setClosureNotesInput('');
    }
  }

  async function handleEnrollAttendee(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSession || !aName.trim()) return;
    const ok = await mutateOverview(
      `/api/training-manager/sessions/${selectedSession.id}/attendees`,
      'POST',
      { name: aName.trim(), department: aDepartment.trim(), email: aEmail.trim() },
      `Apprenant "${aName.trim()}" inscrit à la session.`,
    );
    if (ok) {
      setAttendeeModalOpen(false);
      setAName('');
      setAEmail('');
    }
  }

  async function handleAttendeeAction(
    sessionId: string,
    attendeeId: string,
    action: 'SIGN' | 'ISSUE_CERTIFICATE' | 'MARK_ABSENT',
  ) {
    const labelMap = {
      SIGN: 'Émargement mis à jour.',
      ISSUE_CERTIFICATE: 'Attestation officielle QR code générée et archivée.',
      MARK_ABSENT: 'Participant marqué absent.',
    };
    await mutateOverview(
      `/api/training-manager/sessions/${sessionId}/attendees/${attendeeId}/checkin`,
      'PATCH',
      { action },
      labelMap[action],
    );
  }

  async function handleCalendarReschedule(itemId: string, newDate: string, newStartHour: number) {
    await mutateOverview(
      `/api/training-manager/sessions/${itemId}`,
      'PATCH',
      { nextSession: newDate, startHour: newStartHour },
      `Session replanifiée au ${newDate} à ${String(newStartHour).padStart(2, '0')}h00.`,
    );
  }

  async function handleAddPlanItem(e: React.FormEvent) {
    e.preventDefault();
    if (!planTitle.trim()) return;
    const ok = await mutateOverview(
      '/api/training-manager/plan',
      'POST',
      {
        axis: planAxis,
        title: planTitle.trim(),
        department: planDepartment.trim(),
        modality: planModality,
        targetQuarter: planQuarter,
        targetLearners: Number(planLearners),
        estimatedFcfa: Number(planBudget),
      },
      'Action ajoutée au plan annuel de formation.',
    );
    if (ok) setPlanTitle('');
  }

  async function handleAddBudgetLine(e: React.FormEvent) {
    e.preventDefault();
    if (!bdgLabel.trim()) return;
    const ok = await mutateOverview(
      '/api/training-manager/budget',
      'POST',
      {
        label: bdgLabel.trim(),
        category: bdgCategory,
        providerOrTrainer: bdgTrainer.trim(),
        estimatedFcfa: Number(bdgEstimated),
        committedFcfa: Number(bdgCommitted),
        paidFcfa: Number(bdgPaid),
      },
      'Ligne budgétaire enregistrée.',
    );
    if (ok) setBdgLabel('');
  }

  async function handleAddHabilitation(e: React.FormEvent) {
    e.preventDefault();
    if (!habEmployee.trim() || !habCert.trim()) return;
    const ok = await mutateOverview(
      '/api/training-manager/habilitations',
      'POST',
      {
        employeeName: habEmployee.trim(),
        department: habDepartment.trim(),
        certificationName: habCert.trim(),
        issuedDate: habIssued,
        expiryDate: habExpiry,
        status: 'VALIDE',
      },
      `Habilitation enregistrée pour ${habEmployee.trim()}.`,
    );
    if (ok) {
      setHabEmployee('');
      setHabCert('');
    }
  }

  function handleExportAttendanceCsv(sess: TrainingManagerSessionItem) {
    downloadCsv(
      `emargement_${sess.id}.csv`,
      ['Participant', 'Direction / Service', 'E-mail', 'Statut', 'Horodatage émargement', 'Code attestation QR'],
      sess.attendees.map((a) => [
        a.name,
        a.department,
        a.email || '—',
        CHECKIN_LABELS[a.status],
        a.signedAt ? new Date(a.signedAt).toLocaleString('fr-FR') : '—',
        a.certificateCode || '—',
      ]),
    );
    notify('ok', 'Feuille d’émargement exportée au format CSV.');
  }

  function handleExportReport() {
    if (!overview) return;
    downloadCsv(
      `bilan_formation_${organization.id}.csv`,
      ['Session', 'Formateur', 'Modalité', 'Date', 'Inscrits', 'Capacité', 'Émargés', 'Attestations', 'Coût unitaire FCFA'],
      overview.sessions.map((s) => [
        s.title,
        s.instructor,
        MODALITY_LABELS[s.modality || 'HYBRIDE'],
        s.nextSession,
        s.enrolled,
        s.maxSeats,
        s.signedCount,
        s.certificatesIssuedCount,
        s.feeFcfa,
      ]),
    );
    notify('ok', 'Rapport consolidé des sessions exporté.');
  }

  async function handleReviewCourse(
    course: InstructorCourse,
    action: 'APPROVE_PUBLISH' | 'REJECT' | 'UNPUBLISH',
    rejectionReason?: string,
  ) {
    const msg =
      action === 'APPROVE_PUBLISH'
        ? `Offre « ${course.title} » validée et publiée sur le site vitrine.`
        : action === 'REJECT'
        ? `Offre « ${course.title} » refusée et renvoyée au formateur.`
        : `Offre « ${course.title} » retirée du site vitrine.`;
    const ok = await mutateOverview(
      `/api/training-manager/courses/${course.id}/review`,
      'PATCH',
      { action, rejectionReason },
      msg,
    );
    if (ok) {
      setRejectCourseModal(null);
      setRejectCourseReason('');
    }
  }

  function openConfirmClientModal(reqItem: TrainingRequestRecord) {
    const totalAmount =
      reqItem.finalClientTotalFcfa ?? reqItem.quotedAmountFcfa ?? reqItem.budgetEstimatedFcfa ?? 0;
    const depRequired =
      reqItem.depositRequiredFcfa ?? (totalAmount > 0 ? Math.round(totalAmount * 0.5) : 0);
    setPreDepositMailTarget({
      sourceType: 'TRAINING',
      sourceId: reqItem.id,
      reference: reqItem.reference,
      title: reqItem.title,
      clientName: reqItem.requesterName,
      companyName: reqItem.organizationName || reqItem.requesterName,
      clientEmail: reqItem.requesterEmail,
      clientPhone: reqItem.requesterPhone,
      eventDateLabel: `${reqItem.desiredStartDate} · ${reqItem.participantsCount} participant(s) · ${reqItem.locationOrCity}`,
      totalAmountFcfa: totalAmount,
      depositRequiredFcfa: depRequired,
      depositPaidFcfa: reqItem.depositPaidFcfa,
      depositPaymentToken: reqItem.depositPaymentToken,
      existingMessage: reqItem.clientConfirmationMessage,
      confirmationEmailsSent: reqItem.confirmationEmailsSent,
      clientConfirmationReply: reqItem.clientConfirmationReply,
      clientReplyAt: reqItem.clientReplyAt,
    });
  }

  function openCommissionQuoteModal(reqItem: TrainingRequestRecord) {
    setCommissionModalReq(reqItem);
    setCommissionPercent(reqItem.commissionRatePercent ?? 10);
    setTaxRatePercent(reqItem.taxRatePercent ?? 0);
    setExtraFeesFcfa(reqItem.extraFeesFcfa ?? 0);
    setExtraFeesLabel(reqItem.extraFeesLabel || '');
    setCommissionNotes(reqItem.finalQuoteNotes || '');
  }

  async function handleForwardRequestSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!forwardModalReq || !forwardInstructorId) return;
    const ok = await mutateOverview(
      `/api/training-manager/training-requests/${forwardModalReq.id}/forward`,
      'POST',
      {
        instructorId: forwardInstructorId,
        managerInstruction: forwardInstruction.trim() || undefined,
      },
      `Demande ${forwardModalReq.reference} transmise au formateur pour devis détaillé.`,
    );
    if (ok) {
      setForwardModalReq(null);
      setForwardInstruction('');
    }
  }

  async function handleFinalizeQuoteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commissionModalReq) return;
    const safeCommission = Math.max(0, Math.min(100, Number(commissionPercent) || 0));
    const safeTax = Math.max(0, Math.min(100, Number(taxRatePercent) || 0));
    const safeExtra = Math.max(0, Math.round(Number(extraFeesFcfa) || 0));
    const ok = await mutateOverview(
      `/api/training-manager/training-requests/${commissionModalReq.id}/finalize-quote`,
      'POST',
      {
        commissionRatePercent: safeCommission,
        taxRatePercent: safeTax,
        extraFeesFcfa: safeExtra,
        extraFeesLabel: extraFeesLabel.trim() || undefined,
        finalQuoteNotes: commissionNotes.trim() || undefined,
      },
      `Devis final client généré (Commission ${safeCommission}%${safeTax > 0 ? `, Taxes ${safeTax}%` : ''}${safeExtra > 0 ? `, Frais +${formatFcfa(safeExtra)}` : ''}). Les accès Portail Client pourront être créés manuellement après règlement de l’acompte.`,
    );
    if (ok) {
      setCommissionModalReq(null);
      setCommissionNotes('');
    }
  }

  if (loading && !overview) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement du Portail Responsable Formation...
      </div>
    );
  }

  const kpis = overview?.kpis;
  const authToken = getSpaceToken(activeSpace) || '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <GraduationCap className="w-4 h-4" />
            <span>Portail Responsable Formation · {organization.name}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100">
            Pilotage Formation, Émargement &amp; Habilitations
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Planifiez les cohortes, pilotez l’émargement numérique, délivrez les attestations QR et suivez le budget.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void loadOverview()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateSessionModal()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Planifier une session
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between no-print ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold ml-4">
            Fermer
          </button>
        </div>
      )}

      {/* Navigation Tabs — Simplified 6-Tab Bar + Messages Sub-switch */}
      <nav
        aria-label="Sections du portail responsable formation"
        className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-2.5 space-y-2 no-print"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: 'overview',
                label: 'Tableau de bord',
                fullTitle: 'Tableau de bord & indicateurs',
                icon: TrendingUp,
              },
              {
                id: 'sessions',
                label: 'Sessions',
                fullTitle: 'Sessions & Calendrier des cohortes',
                icon: Calendar,
                badge: sessions.length,
              },
              {
                id: 'attendance',
                label: 'Émargement & QR',
                fullTitle: 'Émargement & Attestations QR',
                icon: QrCode,
                badge: kpis?.certificatesCount,
              },
              {
                id: 'plan_budget',
                label: 'Plan & Budget',
                fullTitle: 'Plan annuel, Budget & Habilitations',
                icon: Wallet,
                badge: kpis?.expiringHabilitationsCount,
              },
              {
                id: 'requests',
                label: 'Devis & Formateurs',
                fullTitle: 'Devis, Offres & Formateurs',
                icon: Send,
                badge:
                  (kpis?.pendingRequestsCount || 0) +
                    (kpis?.pendingValidationCoursesCount || 0) || undefined,
              },
            ] as Array<{
              id: TrainingManagerTab;
              label: string;
              fullTitle: string;
              icon: React.ComponentType<{ className?: string }>;
              badge?: number;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                title={tab.fullTitle}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                      isActive
                        ? 'bg-white text-emerald-700'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              if (activeTab !== 'chat' && activeTab !== 'triparty') setActiveTab('chat');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 transition whitespace-nowrap ${
              activeTab === 'chat' || activeTab === 'triparty'
                ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white font-medium'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Messages</span>
            {chatUnreadCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                  activeTab === 'chat' || activeTab === 'triparty'
                    ? 'bg-white text-emerald-700'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {chatUnreadCount}
              </span>
            )}
          </button>
        </div>

        {(activeTab === 'chat' || activeTab === 'triparty') && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100 dark:border-gray-800 px-1">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                activeTab === 'chat'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Messagerie Formateurs{chatUnreadCount > 0 ? ` (${chatUnreadCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('triparty')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                activeTab === 'triparty'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              Canaux tripartites (
              {(overview?.trainingRequests || []).filter((r) => Boolean(r.triPartyChannelId)).length}
              )
            </button>
          </div>
        )}
      </nav>

      {/* TAB 1: TABLEAU DE BORD ESSENTIEL */}
      {activeTab === 'overview' && kpis && (
        <div className="space-y-5">
          {((kpis.pendingValidationCoursesCount || 0) > 0 ||
            (kpis.vitrineRequestsToDispatchCount || 0) > 0) && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 mt-0.5 text-amber-600 shrink-0" />
                <div>
                  <span className="font-semibold">À traiter en priorité :</span>{' '}
                  {(kpis.vitrineRequestsToDispatchCount || 0) > 0 && (
                    <span>
                      <strong className="font-mono tabular-nums">
                        {kpis.vitrineRequestsToDispatchCount}
                      </strong>{' '}
                      demande(s) client à transmettre aux formateurs
                    </span>
                  )}
                  {(kpis.vitrineRequestsToDispatchCount || 0) > 0 &&
                    (kpis.pendingValidationCoursesCount || 0) > 0 && <span> · </span>}
                  {(kpis.pendingValidationCoursesCount || 0) > 0 && (
                    <span>
                      <strong className="font-mono tabular-nums">
                        {kpis.pendingValidationCoursesCount}
                      </strong>{' '}
                      offre(s) de formation à valider
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Traiter maintenant
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Clean 4-Column Summary Strip */}
          <div className="rounded-2xl border border-white bg-white dark:bg-gray-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 dark:divide-gray-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setActiveTab('sessions')}
              className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
            >
              <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
                <span>Sessions actives</span>
                <BookOpen className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
                {kpis.totalSessions}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {kpis.openSessionsCount} ouverte(s) · {kpis.totalEnrolled}/{kpis.totalSeats} places
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
            >
              <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
                <span>Émargements &amp; QR</span>
                <ClipboardCheck className="w-4 h-4 text-blue-600" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
                {kpis.signedCount} / {kpis.certificatesCount}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {kpis.signedCount} émargé(s) · {kpis.certificatesCount} attestation(s) QR
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('plan_budget')}
              className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
            >
              <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
                <span>Budget engagé</span>
                <Wallet className="w-4 h-4 text-amber-600" />
              </div>
              <div className="font-display text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5 truncate">
                {formatFcfa(kpis.budgetCommittedFcfa)}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 tabular-nums truncate">
                {formatFcfa(kpis.budgetPaidFcfa)} payé / {formatFcfa(kpis.budgetEstimatedFcfa)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('plan_budget')}
              className="text-left p-4 sm:p-5 hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
            >
              <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400">
                <span>Plan annuel</span>
                <ShieldCheck className="w-4 h-4 text-rose-600" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1.5">
                {kpis.planCompletionPct}%
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {kpis.expiringHabilitationsCount} habilitation(s) à renouveler
              </div>
            </button>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setShowOverviewCharts((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              {showOverviewCharts
                ? 'Masquer analytique budget & pipeline'
                : 'Voir analytique budget & pipeline'}
            </button>
          </div>

          {showOverviewCharts && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl border border-white bg-white dark:bg-gray-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      Exécution budgétaire par action (k FCFA)
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Comparatif Prévu / Engagé / Réglé
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('plan_budget')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Gérer le budget →
                  </button>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={budgetChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} />
                      <Tooltip
                        formatter={(val) => [`${new Intl.NumberFormat('fr-FR').format(Number(val ?? 0))} k FCFA`, '']}
                      />
                      <Bar dataKey="estime" name="Prévu" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="engage" name="Engagé" fill="#0F9D73" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="paye" name="Payé" fill="#D9A441" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-white bg-white dark:bg-gray-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      Pipeline des demandes intra-entreprise
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {overview.trainingRequests.length} dossier(s) de formation suivi(s)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('requests')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Voir les dossiers →
                  </button>
                </div>
                {requestsPieData.length === 0 ? (
                  <div className="h-52 flex items-center justify-center text-sm text-gray-400">
                    Aucune demande enregistrée.
                  </div>
                ) : (
                  <div className="h-52 w-full flex items-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={requestsPieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={72}
                          paddingAngle={3}
                        >
                          {requestsPieData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => [`${Number(v ?? 0)} dossier(s)`, '']} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <div className="flex flex-wrap gap-3 text-xs text-gray-600 dark:text-gray-300">
                  {requestsPieData.map((item) => (
                    <span key={item.name} className="inline-flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.fill }}
                      />
                      {item.name} ({item.value})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Cockpit: Session active + Pending Requests Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Active Session Quick Cockpit */}
            <div className="lg:col-span-5 rounded-xl border border-white bg-white dark:bg-gray-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Cockpit session prioritaire
                </h3>
                <select
                  aria-label="Sélectionner une session"
                  value={selectedSession?.id || ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-medium text-gray-800 dark:text-gray-200 max-w-[200px]"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              {selectedSession ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-gray-900 dark:text-gray-100">
                        {selectedSession.title}
                      </div>
                      {selectedSession.lifecycleStatus === 'CLOTUREE' && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-200 text-[11px] font-semibold">
                          Clôturée
                        </span>
                      )}
                      {selectedSession.lifecycleStatus === 'ARCHIVEE' && (
                        <span className="px-2 py-0.5 rounded-md bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-[11px] font-semibold">
                          Archivée
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {selectedSession.nextSession} ({String(selectedSession.startHour || 9).padStart(2, '0')}h00)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {selectedSession.locationOrPlatform}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      Formateur : {selectedSession.instructor} ·{' '}
                      {MODALITY_LABELS[selectedSession.modality || 'HYBRIDE']}
                    </div>
                    {selectedSession.closureNotes && (
                      <div className="text-[11px] text-purple-700 dark:text-purple-300">
                        Bilan clôture : {selectedSession.closureNotes}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg border border-gray-100 dark:border-gray-800">
                      <div className="font-display text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100">
                        {selectedSession.enrolled}/{selectedSession.maxSeats}
                      </div>
                      <div className="text-[11px] text-gray-500">Inscrits</div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-gray-100 dark:border-gray-800">
                      <div className="font-display text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                        {selectedSession.signedCount}
                      </div>
                      <div className="text-[11px] text-gray-500">Émargés</div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-gray-100 dark:border-gray-800">
                      <div className="font-display text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {selectedSession.certificatesIssuedCount}
                      </div>
                      <div className="text-[11px] text-gray-500">Attestations QR</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('attendance')}
                      className="flex-1 min-h-[38px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Émarger &amp; Attester
                    </button>
                    {selectedSession.lifecycleStatus === 'ARCHIVEE' ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          void handleCloseArchiveAction('UNARCHIVE', {
                            kind: 'SESSION',
                            item: selectedSession,
                          })
                        }
                        className="min-h-[38px] px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        Désarchiver
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => openCloseArchiveSession(selectedSession)}
                        className="min-h-[38px] px-3 py-2 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 text-xs font-semibold text-purple-800 dark:text-purple-200 inline-flex items-center gap-1.5"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        Clôturer / Archiver
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setChatTarget({
                          targetUserId: selectedSession.instructorId,
                          courseId: selectedSession.id,
                          trainingTitle: selectedSession.title,
                          desiredStartDate: selectedSession.nextSession,
                        });
                        setActiveTab('chat');
                      }}
                      className="min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Formateur
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-gray-400 py-6 text-center">
                  Aucune session planifiée.
                </div>
              )}
            </div>

            {/* Actionable Training Requests Queue */}
            <div className="lg:col-span-7 rounded-xl border border-white bg-white dark:bg-gray-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                    Demandes de formation à arbitrer
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Validez les propositions pédagogiques, assignez un formateur ou discutez en direct.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Vue complète →
                </button>
              </div>

              <div className="space-y-3">
                {overview.trainingRequests.slice(0, 4).map((reqItem) => {
                  const chosenTrainerId =
                    assignTrainerMap[reqItem.id] ||
                    reqItem.instructorId ||
                    overview.instructorsCatalog[0]?.id ||
                    '';
                  const canDecide = !['VALIDEE_PLANIFIEE', 'TERMINEE', 'REFUSEE'].includes(
                    reqItem.stage,
                  );

                  return (
                    <div
                      key={reqItem.id}
                      className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/60 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-semibold text-gray-500">
                              {reqItem.reference}
                            </span>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                              {REQUEST_STAGE_LABELS[reqItem.stage]}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 mt-1">
                            {reqItem.title}
                          </div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {reqItem.participantsCount} apprenant(s) · {reqItem.desiredStartDate} · Formateur :{' '}
                            <span className="font-medium text-gray-700 dark:text-gray-300">
                              {reqItem.instructorName || 'À assigner'}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                            {formatFcfa(
                              reqItem.finalClientTotalFcfa ??
                                reqItem.quotedAmountFcfa ??
                                reqItem.budgetEstimatedFcfa,
                            )}
                          </div>
                          {reqItem.finalQuoteNumber && (
                            <div className="text-[11px] font-mono text-purple-700 dark:text-purple-400">
                              {reqItem.finalQuoteNumber}
                            </div>
                          )}
                          {reqItem.conventionNumber && (
                            <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                              {reqItem.conventionNumber}
                            </div>
                          )}
                        </div>
                      </div>

                      {reqItem.clientConfirmedAt && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex flex-wrap items-center gap-2 pt-0.5">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Mail + lien acompte envoyé le {formatShortDateTime(reqItem.clientConfirmedAt)}
                          </span>
                          {reqItem.depositPaymentToken && (
                            <Link
                              to={`/paiement-acompte?token=${encodeURIComponent(reqItem.depositPaymentToken)}`}
                              className="underline font-semibold text-blue-700 dark:text-blue-300"
                            >
                              Lien acompte
                            </Link>
                          )}
                        </div>
                      )}
                      {reqItem.clientReplyAt && reqItem.clientConfirmationReply && (
                        <div className="text-[11px] text-blue-700 dark:text-blue-300 flex items-center gap-1 pt-0.5">
                          <MessageSquareReply className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Réponse client : « {reqItem.clientConfirmationReply} »
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {reqItem.stage !== 'REFUSEE' && (
                          <button
                            type="button"
                            onClick={() => openConfirmClientModal(reqItem)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                              reqItem.clientConfirmedAt
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                            }`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                            {reqItem.clientConfirmedAt ? 'Mail envoyé ✓ · Renvoyer' : 'Envoyer mail'}
                          </button>
                        )}
                        {reqItem.stage === 'RECUE_RESPONSABLE_FORMATION' && (
                          <button
                            type="button"
                            onClick={() => {
                              setForwardModalReq(reqItem);
                              setForwardInstructorId(
                                reqItem.instructorId ||
                                  overview.instructorsCatalog[0]?.id ||
                                  '',
                              );
                              setForwardInstruction('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Transmettre au formateur
                          </button>
                        )}
                        {reqItem.stage === 'DEVIS_ENVOYE' && (
                          <button
                            type="button"
                            onClick={() => openCommissionQuoteModal(reqItem)}
                            className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Percent className="w-3.5 h-3.5" />
                            Commission, Taxes &amp; Devis final
                          </button>
                        )}
                        {canDecide && reqItem.stage !== 'RECUE_RESPONSABLE_FORMATION' && (
                          <>
                            <select
                              aria-label="Choisir un formateur"
                              value={chosenTrainerId}
                              onChange={(e) =>
                                setAssignTrainerMap((m) => ({ ...m, [reqItem.id]: e.target.value }))
                              }
                              className="px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs text-gray-700 dark:text-gray-200"
                            >
                              {overview.instructorsCatalog.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/training-manager/requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'ASSIGN_TRAINER', instructorId: chosenTrainerId },
                                  'Formateur assigné au dossier.',
                                )
                              }
                              className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap shrink-0"
                            >
                              Assigner formateur
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/training-manager/requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'ACCEPT_AND_SCHEDULE' },
                                  'Formation validée, convention émise et budget engagé.',
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Accepter &amp; planifier
                            </button>
                          </>
                        )}
                        {canDecide && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void mutateOverview(
                                `/api/training-manager/requests/${reqItem.id}/decision`,
                                'PATCH',
                                { action: 'DECLINE' },
                                'Demande déclinée.',
                              )
                            }
                            className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Refuser
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setChatTarget({
                              targetUserId: reqItem.instructorId || overview.instructorsCatalog[0]?.id || '',
                              trainingRequestId: reqItem.id,
                              trainingTitle: reqItem.title,
                              desiredStartDate: reqItem.desiredStartDate,
                            });
                            setActiveTab('chat');
                          }}
                          className="ml-auto px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Discuter en direct
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SESSIONS & CALENDRIER */}
      {activeTab === 'sessions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder="Rechercher session, formateur, lieu..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <select
                aria-label="Filtrer par modalité"
                value={sessionModalityFilter}
                onChange={(e) =>
                  setSessionModalityFilter(e.target.value as 'ALL' | TrainingModality)
                }
                className="px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-800 dark:text-gray-200"
              >
                <option value="ALL">Toutes modalités</option>
                <option value="HYBRIDE">Hybride</option>
                <option value="PRESENTIEL">Présentiel</option>
                <option value="EN_LIGNE">En ligne</option>
              </select>

              <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 p-0.5 text-xs">
                {(
                  [
                    { id: 'ACTIVE', label: 'Actives' },
                    {
                      id: 'CLOTUREE',
                      label: `Clôturées (${sessions.filter((s) => s.lifecycleStatus === 'CLOTUREE').length})`,
                    },
                    {
                      id: 'ARCHIVEE',
                      label: `Archives (${sessions.filter((s) => s.lifecycleStatus === 'ARCHIVEE').length})`,
                    },
                    { id: 'ALL', label: 'Toutes' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSessionLifecycleFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                      sessionLifecycleFilter === tab.id
                        ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-2xs'
                        : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
                <button
                  type="button"
                  onClick={() => setSessionsLayout('cards')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
                    sessionsLayout === 'cards'
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-500'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Cartes
                </button>
                <button
                  type="button"
                  onClick={() => setSessionsLayout('calendar')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
                    sessionsLayout === 'calendar'
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-500'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  Calendrier
                </button>
              </div>
              <button
                type="button"
                onClick={() => openCreateSessionModal()}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouvelle session
              </button>
            </div>
          </div>

          {sessionsLayout === 'calendar' ? (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                Glissez-déposez une session dans le calendrier pour mettre à jour automatiquement sa date et son heure de début.
              </div>
              <CalendarView
                events={[]}
                programs={sessions.filter((s) => s.lifecycleStatus !== 'ARCHIVEE')}
                defaultFilter="trainings"
                canRescheduleEvent={false}
                canRescheduleTraining={true}
                onReschedule={(item, date, hour) =>
                  void handleCalendarReschedule(item.id, date, hour ?? 9)
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {s.category} · {MODALITY_LABELS[s.modality || 'HYBRIDE']}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {s.lifecycleStatus === 'CLOTUREE' && (
                          <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-200 text-[11px] font-semibold">
                            Clôturée
                          </span>
                        )}
                        {s.lifecycleStatus === 'ARCHIVEE' && (
                          <span className="px-2 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-[11px] font-semibold">
                            Archivée
                          </span>
                        )}
                        <span
                          className={`text-xs font-semibold ${
                            REG_STATUS_CLASSES[s.registrationStatus]
                          }`}
                        >
                          {REG_STATUS_LABELS[s.registrationStatus]}
                        </span>
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      {s.title}
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                      {s.description || 'Programme certifiant Teranex.'}
                    </p>
                    {s.closureNotes && (
                      <p className="text-[11px] text-purple-700 dark:text-purple-300">
                        Bilan clôture : {s.closureNotes}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-gray-600 dark:text-gray-300">
                      <span className="inline-flex items-center gap-1.5">
                        <ProfileAvatar src={s.instructorAvatarUrl} name={s.instructor} size="xs" />
                        {s.instructor}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        {s.nextSession} · {String(s.startHour || 9).padStart(2, '0')}h00 ({s.durationHours}h)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-gray-400" />
                        {s.locationOrPlatform}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-gray-100 dark:border-gray-800">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-gray-600 dark:text-gray-300">
                        Inscrits : <strong>{s.enrolled}</strong>/{s.maxSeats} · Émargés :{' '}
                        <strong>{s.signedCount}</strong> · QR : <strong>{s.certificatesIssuedCount}</strong>
                      </span>
                      <span className="font-sans font-bold text-gray-900 dark:text-gray-100">
                        Sur devis
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(s.id);
                          setActiveTab('attendance');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Émargement
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(s.id);
                          setAttendeeModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 inline-flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Inscrire
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditSessionModal(s)}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Modifier
                      </button>
                      {s.lifecycleStatus === 'ARCHIVEE' ? (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            void handleCloseArchiveAction('UNARCHIVE', {
                              kind: 'SESSION',
                              item: s,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          Désarchiver
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => openCloseArchiveSession(s)}
                          className="px-2.5 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 text-xs font-semibold text-purple-800 dark:text-purple-200 inline-flex items-center gap-1"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Clôturer / Archiver
                        </button>
                      )}
                      {confirmDeleteSessionId === s.id ? (
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={async () => {
                              await mutateOverview(
                                `/api/training-manager/sessions/${s.id}`,
                                'DELETE',
                                undefined,
                                'Session supprimée.',
                              );
                              setConfirmDeleteSessionId(null);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSessionId(null)}
                            className="px-2 py-1.5 rounded-lg border border-gray-200 text-xs"
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSessionId(s.id)}
                          aria-label={`Supprimer ${s.title}`}
                          className="ml-auto p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ÉMARGEMENT & ATTESTATIONS QR */}
      {activeTab === 'attendance' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <select
                aria-label="Session pour émargement"
                value={selectedSession?.id || ''}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-semibold text-gray-900 dark:text-gray-100 min-w-[240px]"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.nextSession})
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={attendeeSearch}
                  onChange={(e) => setAttendeeSearch(e.target.value)}
                  placeholder="Rechercher apprenant, direction, code..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <select
                aria-label="Filtrer par statut émargement"
                value={attendeeStatusFilter}
                onChange={(e) =>
                  setAttendeeStatusFilter(e.target.value as 'ALL' | TrainingAttendeeCheckInStatus)
                }
                className="px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-800 dark:text-gray-200"
              >
                <option value="ALL">Tous statuts</option>
                <option value="INSCRIT">Inscrits</option>
                <option value="PRESENT">Émargés présents</option>
                <option value="ATTESTE">Attestations délivrées</option>
                <option value="ABSENT">Absents</option>
              </select>
            </div>

            {selectedSession && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportAttendanceCsv(selectedSession)}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Feuille CSV
                </button>
                <button
                  type="button"
                  onClick={() => setAttendeeModalOpen(true)}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Inscrire un collaborateur
                </button>
              </div>
            )}
          </div>

          {selectedSession ? (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="py-3 px-4">Collaborateur</th>
                    <th className="py-3 px-4">Direction / Service</th>
                    <th className="py-3 px-4">Statut émargement</th>
                    <th className="py-3 px-4">Attestation QR</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                  {filteredAttendees.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-gray-400">
                        Aucun apprenant inscrit pour ce filtre. Cliquez sur « Inscrire un collaborateur ».
                      </td>
                    </tr>
                  ) : (
                    filteredAttendees.map((att) => (
                      <tr key={att.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-950/50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {att.name}
                          </div>
                          <div className="text-[11px] font-mono text-gray-400">
                            {att.email || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-600 dark:text-gray-300">
                          {att.department}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              att.status === 'ATTESTE'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : att.status === 'PRESENT'
                                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                                : att.status === 'ABSENT'
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {CHECKIN_LABELS[att.status]}
                          </span>
                          {att.signedAt && (
                            <div className="text-[10px] font-mono text-gray-400 mt-0.5">
                              Signé le {new Date(att.signedAt).toLocaleString('fr-FR')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {att.certificateCode ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCertificatePreview({ session: selectedSession, attendee: att })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-semibold hover:bg-amber-100"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              {att.certificateCode}
                            </button>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void handleAttendeeAction(selectedSession.id, att.id, 'SIGN')
                              }
                              className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-blue-50 text-gray-700 dark:text-gray-200 font-semibold"
                            >
                              {att.status === 'PRESENT' || att.status === 'ATTESTE'
                                ? 'Annuler émargement'
                                : 'Émarger présent'}
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void handleAttendeeAction(selectedSession.id, att.id, 'MARK_ABSENT')
                              }
                              className="px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-rose-50 text-rose-600 font-semibold"
                            >
                              Absent
                            </button>
                            <button
                              type="button"
                              disabled={busyAction || att.status === 'ABSENT'}
                              title={
                                att.status === 'ABSENT'
                                  ? 'Impossible : un apprenant absent ne peut jamais obtenir d’attestation'
                                  : 'Générer et délivrer l’attestation QR sur le portail apprenant'
                              }
                              onClick={() =>
                                void handleAttendeeAction(
                                  selectedSession.id,
                                  att.id,
                                  'ISSUE_CERTIFICATE',
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition ${
                                att.status === 'ABSENT'
                                  ? 'bg-gray-200 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              }`}
                            >
                              <Award className="w-3.5 h-3.5" />
                              Délivrer QR
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              aria-label={`Retirer ${att.name}`}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/training-manager/sessions/${selectedSession.id}/attendees/${att.id}`,
                                  'DELETE',
                                  undefined,
                                  'Participant retiré de la session.',
                                )
                              }
                              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 4: PLAN ANNUEL, BUDGET & HABILITATIONS */}
      {activeTab === 'plan_budget' && overview && (
        <div className="space-y-6">
          {/* Annual Training Plan */}
          <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Plan de Formation Annuel ({overview.planItems.length} actions)
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Cliquez sur le badge d’avancement pour basculer entre Planifié → En cours → Réalisé.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Réalisation : {overview.kpis.planCompletionPct}%
              </span>
            </div>

            <form
              onSubmit={(e) => void handleAddPlanItem(e)}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800"
            >
              <input
                type="text"
                required
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                placeholder="Intitulé action plan..."
                className="lg:col-span-2 px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
              />
              <input
                type="text"
                value={planAxis}
                onChange={(e) => setPlanAxis(e.target.value)}
                placeholder="Axe stratégique"
                className="px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
              />
              <input
                type="text"
                value={planDepartment}
                onChange={(e) => setPlanDepartment(e.target.value)}
                placeholder="Direction cible"
                className="px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
              />
              <input
                type="number"
                min={0}
                value={planBudget}
                onChange={(e) => setPlanBudget(Number(e.target.value))}
                placeholder="Budget FCFA"
                className="px-3 py-2 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
              />
              <div className="flex gap-2">
                <select
                  aria-label="Trimestre cible"
                  value={planQuarter}
                  onChange={(e) => setPlanQuarter(e.target.value)}
                  className="flex-1 px-2 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                >
                  <option value="T4 2026">T4 2026</option>
                  <option value="T1 2027">T1 2027</option>
                  <option value="T2 2027">T2 2027</option>
                </select>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Ajouter
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {overview.planItems.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.axis} · {item.targetQuarter}
                    </div>
                    <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {item.title}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {item.department} · {item.targetLearners} collaborateur(s) ·{' '}
                      <span className="font-mono font-semibold">{formatFcfa(item.estimatedFcfa)}</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void mutateOverview(
                          `/api/training-manager/plan/${item.id}`,
                          'PATCH',
                          {},
                          'Statut du plan annuel mis à jour.',
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        item.status === 'REALISE'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : item.status === 'EN_COURS'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {PLAN_STATUS_LABELS[item.status]}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      aria-label={`Supprimer ${item.title}`}
                      onClick={() =>
                        void mutateOverview(
                          `/api/training-manager/plan/${item.id}`,
                          'DELETE',
                          undefined,
                          'Action retirée du plan annuel.',
                        )
                      }
                      className="p-1 text-gray-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Budget & Regulatory Habilitations */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Budget Lines */}
            <section className="lg:col-span-6 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Suivi Budgétaire Formation
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                  Engagé : {formatFcfa(overview.kpis.budgetCommittedFcfa)} · Payé :{' '}
                  {formatFcfa(overview.kpis.budgetPaidFcfa)}
                </p>
              </div>

              <form
                onSubmit={(e) => void handleAddBudgetLine(e)}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800"
              >
                <input
                  type="text"
                  required
                  value={bdgLabel}
                  onChange={(e) => setBdgLabel(e.target.value)}
                  placeholder="Libellé dépense..."
                  className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                />
                <input
                  type="number"
                  min={0}
                  value={bdgEstimated}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setBdgEstimated(v);
                    setBdgCommitted(v);
                  }}
                  placeholder="Montant FCFA"
                  className="px-3 py-2 text-xs font-mono rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Ajouter
                </button>
              </form>

              <div className="space-y-2.5">
                {overview.budgetLines.map((line) => {
                  const settled = line.paidFcfa >= line.committedFcfa && line.committedFcfa > 0;
                  return (
                    <div
                      key={line.id}
                      className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                          {line.label}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400">
                          {line.category} {line.providerOrTrainer ? `· ${line.providerOrTrainer}` : ''}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-gray-600 dark:text-gray-300 mt-1">
                          Prévu : {formatFcfa(line.estimatedFcfa)} · Payé :{' '}
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {formatFcfa(line.paidFcfa)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!settled ? (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void mutateOverview(
                                `/api/training-manager/budget/${line.id}`,
                                'PATCH',
                                { paidFcfa: line.committedFcfa || line.estimatedFcfa },
                                'Ligne budgétaire marquée soldée.',
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-[11px] font-bold"
                          >
                            Solder
                          </button>
                        ) : (
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                            Soldé
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          aria-label={`Supprimer ${line.label}`}
                          onClick={() =>
                            void mutateOverview(
                              `/api/training-manager/budget/${line.id}`,
                              'DELETE',
                              undefined,
                              'Ligne budgétaire supprimée.',
                            )
                          }
                          className="p-1.5 text-gray-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Regulatory Habilitations */}
            <section className="lg:col-span-6 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Suivi des Habilitations &amp; Recyclages
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Anticipez les échéances réglementaires (SYSCOHADA, Cybersécurité, Sécurité).
                </p>
              </div>

              <form
                onSubmit={(e) => void handleAddHabilitation(e)}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800"
              >
                <input
                  type="text"
                  required
                  value={habEmployee}
                  onChange={(e) => setHabEmployee(e.target.value)}
                  placeholder="Collaborateur..."
                  className="px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                />
                <input
                  type="text"
                  required
                  value={habCert}
                  onChange={(e) => setHabCert(e.target.value)}
                  placeholder="Habilitation..."
                  className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Ajouter
                </button>
              </form>

              <div className="space-y-2.5">
                {overview.habilitations.map((hab) => {
                  const meta = HAB_STATUS_META[hab.status];
                  return (
                    <div
                      key={hab.id}
                      className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {hab.employeeName}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <div className="text-xs text-gray-700 dark:text-gray-300 mt-0.5 truncate">
                          {hab.certificationName}
                        </div>
                        <div className="text-[11px] font-mono text-gray-400 mt-0.5">
                          {hab.department} · Échéance : {hab.expiryDate}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            void mutateOverview(
                              `/api/training-manager/habilitations/${hab.id}`,
                              'PATCH',
                              { action: 'RENEW' },
                              `Habilitation de ${hab.employeeName} renouvelée (+2 ans).`,
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          Renouveler +2 ans
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          aria-label={`Supprimer habilitation ${hab.employeeName}`}
                          onClick={() =>
                            void mutateOverview(
                              `/api/training-manager/habilitations/${hab.id}`,
                              'DELETE',
                              undefined,
                              'Habilitation supprimée.',
                            )
                          }
                          className="p-1.5 text-gray-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 5: DEVIS, OFFRES VITRINE & FORMATEURS */}
      {activeTab === 'requests' && overview && (
        <div className="space-y-6">
          {/* POSITION 1: DEVIS & DEMANDES DE FORMATION (ARRIVAL ORDER + MEDIATION + COMMISSION) */}
          <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Devis &amp; Demandes de Formation — Médiation &amp; Commission
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Classés par ordre d’arrivée · Transmettez les demandes clients aux formateurs, recevez leurs devis détaillés et appliquez la commission avant envoi final au client.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowReqAdvancedFilter((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    showReqAdvancedFilter
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                      : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  Filtre avancé
                </button>
                <button
                  type="button"
                  onClick={() => setShowRealtimePipeline((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    showRealtimePipeline
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300'
                      : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  {showRealtimePipeline ? 'Masquer Kanban SSE' : 'Vue Pipeline Kanban SSE'}
                </button>
              </div>
            </div>

            {/* Quick Status Filters */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  {
                    id: 'ALL',
                    label: `Actives (${
                      overview.trainingRequests.filter((r) => !r.isArchived).length
                    })`,
                  },
                  {
                    id: 'TO_FORWARD',
                    label: `À transmettre (${
                      overview.trainingRequests.filter(
                        (r) => !r.isArchived && r.stage === 'RECUE_RESPONSABLE_FORMATION',
                      ).length
                    })`,
                  },
                  {
                    id: 'QUOTES_RECEIVED',
                    label: `Devis formateurs reçus (${
                      overview.trainingRequests.filter(
                        (r) => !r.isArchived && r.stage === 'DEVIS_ENVOYE',
                      ).length
                    })`,
                  },
                  {
                    id: 'FINAL_CLIENT',
                    label: `Devis finals clients (${
                      overview.trainingRequests.filter(
                        (r) => !r.isArchived && r.stage === 'DEVIS_FINAL_CLIENT',
                      ).length
                    })`,
                  },
                  {
                    id: 'WITH_TRAINER',
                    label: `En cours formateur (${
                      overview.trainingRequests.filter(
                        (r) =>
                          !r.isArchived &&
                          ['NOUVELLE_DEMANDE', 'ANALYSE_BESOIN'].includes(r.stage),
                      ).length
                    })`,
                  },
                  {
                    id: 'CONFIRMED',
                    label: `Validées / Planifiées (${
                      overview.trainingRequests.filter(
                        (r) =>
                          !r.isArchived &&
                          ['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(r.stage),
                      ).length
                    })`,
                  },
                  {
                    id: 'DECLINED',
                    label: `Refusées (${
                      overview.trainingRequests.filter((r) => !r.isArchived && r.stage === 'REFUSEE')
                        .length
                    })`,
                  },
                  {
                    id: 'ARCHIVED',
                    label: `Archives (${
                      overview.trainingRequests.filter((r) => Boolean(r.isArchived)).length
                    })`,
                  },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setReqQuickFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    reqQuickFilter === chip.id
                      ? 'bg-[#0B1F3A] text-white dark:bg-emerald-600'
                      : 'bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Advanced Multi-Criteria Filter Panel */}
            {showReqAdvancedFilter && (
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Recherche (référence, client, entreprise, formateur, cours)
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={reqSearch}
                      onChange={(e) => setReqSearch(e.target.value)}
                      placeholder="Ex. DEM-FRM-2026, Sonatel, Ibrahima..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Étape précise
                  </label>
                  <select
                    value={reqStageFilter}
                    onChange={(e) =>
                      setReqStageFilter(e.target.value as 'ALL' | TrainingRequestStage)
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  >
                    <option value="ALL">Toutes les étapes</option>
                    {(Object.keys(REQUEST_STAGE_LABELS) as TrainingRequestStage[]).map((st) => (
                      <option key={st} value={st}>
                        {REQUEST_STAGE_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Origine de la demande
                  </label>
                  <select
                    value={reqSourceFilter}
                    onChange={(e) =>
                      setReqSourceFilter(
                        e.target.value as 'ALL' | 'VITRINE_CLIENT' | 'INTERNAL',
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  >
                    <option value="ALL">Toutes origines</option>
                    <option value="VITRINE_CLIENT">Site vitrine (Client externe)</option>
                    <option value="INTERNAL">Portail interne / Entreprise</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Domaine / Catégorie
                  </label>
                  <select
                    value={reqCategoryFilter}
                    onChange={(e) => setReqCategoryFilter(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  >
                    <option value="ALL">Tous domaines</option>
                    {requestCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Montant min / max (FCFA)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      placeholder="Min"
                      value={reqMinAmount}
                      onChange={(e) => setReqMinAmount(e.target.value)}
                      className="w-1/2 px-2 py-1.5 font-mono tabular-nums rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Max"
                      value={reqMaxAmount}
                      onChange={(e) => setReqMaxAmount(e.target.value)}
                      className="w-1/2 px-2 py-1.5 font-mono tabular-nums rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Arrivée du / au
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={reqDateFrom}
                      onChange={(e) => setReqDateFrom(e.target.value)}
                      className="w-1/2 px-2 py-1.5 font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                    />
                    <input
                      type="date"
                      value={reqDateTo}
                      onChange={(e) => setReqDateTo(e.target.value)}
                      className="w-1/2 px-2 py-1.5 font-mono rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                    />
                  </div>
                </div>
                <div className="flex flex-col justify-between">
                  <div>
                    <label className="block font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Ordre d’affichage
                    </label>
                    <select
                      value={reqSortOrder}
                      onChange={(e) =>
                        setReqSortOrder(
                          e.target.value as
                            | 'arrival_desc'
                            | 'arrival_asc'
                            | 'amount_desc'
                            | 'desired_asc',
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                    >
                      <option value="arrival_desc">Ordre d’arrivée (plus récentes)</option>
                      <option value="arrival_asc">Ordre d’arrivée (plus anciennes)</option>
                      <option value="amount_desc">Montant décroissant</option>
                      <option value="desired_asc">Date formation souhaitée</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReqQuickFilter('ALL');
                      setReqSearch('');
                      setReqStageFilter('ALL');
                      setReqSourceFilter('ALL');
                      setReqCategoryFilter('ALL');
                      setReqMinAmount('');
                      setReqMaxAmount('');
                      setReqDateFrom('');
                      setReqDateTo('');
                      setReqSortOrder('arrival_desc');
                    }}
                    className="mt-2 text-left text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Réinitialiser tous les filtres
                  </button>
                </div>
              </div>
            )}

            {/* Arrival-ordered Requests & Quotes List */}
            {filteredRequests.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-gray-200 dark:border-gray-800 text-sm text-gray-500">
                Aucun devis ou demande de formation ne correspond aux critères sélectionnés.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((reqItem) => {
                  const stageLabel = REQUEST_STAGE_LABELS[reqItem.stage];
                  const isQuoteReceived = reqItem.stage === 'DEVIS_ENVOYE';
                  const isFinalClient = reqItem.stage === 'DEVIS_FINAL_CLIENT';
                  const isToForward = reqItem.stage === 'RECUE_RESPONSABLE_FORMATION';
                  const displayTotal =
                    reqItem.finalClientTotalFcfa ??
                    reqItem.trainerTotalFcfa ??
                    reqItem.quotedAmountFcfa ??
                    reqItem.budgetEstimatedFcfa;

                  return (
                    <div
                      key={reqItem.id}
                      className={`p-4 rounded-xl border transition space-y-3 ${
                        isQuoteReceived
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/15'
                          : isToForward
                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/15'
                          : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                            <span
                              className={`font-bold ${
                                isQuoteReceived
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : isToForward
                                  ? 'text-indigo-700 dark:text-indigo-300'
                                  : isFinalClient
                                  ? 'text-purple-700 dark:text-purple-300'
                                  : reqItem.stage === 'VALIDEE_PLANIFIEE'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-gray-700 dark:text-gray-300'
                              }`}
                            >
                              {stageLabel}
                            </span>
                            <span>·</span>
                            <span>{reqItem.category}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              Arrivée {formatShortDateTime(reqItem.updatedAt || reqItem.createdAt)}
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums font-semibold text-gray-700 dark:text-gray-300">
                              {reqItem.reference}
                            </span>
                            {reqItem.quoteNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300">
                                  Devis form. {reqItem.quoteNumber}
                                </span>
                              </>
                            )}
                            {reqItem.finalQuoteNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums text-purple-700 dark:text-purple-300 font-semibold">
                                  Devis client {reqItem.finalQuoteNumber}
                                </span>
                              </>
                            )}
                            {reqItem.conventionNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {reqItem.conventionNumber}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-base font-bold text-gray-900 dark:text-gray-100">
                            {reqItem.title}
                          </div>

                          <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>
                              Client :{' '}
                              <strong className="text-gray-800 dark:text-gray-200">
                                {reqItem.requesterName}
                              </strong>{' '}
                              ({reqItem.organizationName})
                            </span>
                            {reqItem.requesterEmail && (
                              <>
                                <span>·</span>
                                <span>{reqItem.requesterEmail}</span>
                              </>
                            )}
                            {reqItem.requesterPhone && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">
                                  {reqItem.requesterPhone}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              Souhaitée le {reqItem.desiredStartDate} · {reqItem.participantsCount} pers. · {reqItem.durationHours}h
                            </span>
                            <span>·</span>
                            <span>
                              Formateur :{' '}
                              <strong className="text-gray-800 dark:text-gray-200">
                                {reqItem.instructorName || 'À attribuer'}
                              </strong>
                            </span>
                          </div>

                          {reqItem.clientConfirmedAt && (
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex flex-wrap items-center gap-2 pt-0.5">
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Mail de confirmation + lien acompte envoyé le {formatShortDateTime(reqItem.clientConfirmedAt)}
                                {reqItem.clientConfirmedByName ? ` par ${reqItem.clientConfirmedByName}` : ''}
                              </span>
                              {reqItem.depositPaymentToken && (
                                <Link
                                  to={`/paiement-acompte?token=${encodeURIComponent(reqItem.depositPaymentToken)}`}
                                  className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                                >
                                  <Link2 className="w-3 h-3" />
                                  Ouvrir lien acompte
                                </Link>
                              )}
                            </div>
                          )}

                          {reqItem.clientReplyAt && reqItem.clientConfirmationReply && (
                            <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 text-[11px] text-blue-900 dark:text-blue-200 space-y-0.5 mt-1">
                              <div className="font-bold flex items-center gap-1.5">
                                <MessageSquareReply className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                <span>
                                  Réponse client reçue le {formatShortDateTime(reqItem.clientReplyAt)}
                                  {reqItem.clientReplyEmail ? ` (${reqItem.clientReplyEmail})` : ''}
                                </span>
                              </div>
                              <div className="italic text-blue-800 dark:text-blue-300">
                                « {reqItem.clientConfirmationReply} »
                              </div>
                            </div>
                          )}

                          {(reqItem.quoteItems && reqItem.quoteItems.length > 0) ||
                          reqItem.finalClientTotalFcfa !== undefined ? (
                            <div className="text-xs text-gray-600 dark:text-gray-300 pt-0.5 font-mono tabular-nums">
                              {reqItem.quoteItems && reqItem.quoteItems.length > 0 && (
                                <span>
                                  {reqItem.quoteItems.length} poste(s) chiffré(s) par le formateur · Total formateur :{' '}
                                  <strong>
                                    {formatFcfa(
                                      reqItem.trainerTotalFcfa ?? reqItem.quotedAmountFcfa ?? 0,
                                    )}
                                  </strong>
                                </span>
                              )}
                              {reqItem.finalClientTotalFcfa !== undefined && (
                                <span className="text-purple-700 dark:text-purple-300 font-semibold">
                                  {reqItem.quoteItems?.length ? ' · ' : ''}
                                  Commission {reqItem.commissionRatePercent ?? 0}% (+
                                  {formatFcfa(reqItem.commissionAmountFcfa ?? 0)})
                                  {reqItem.extraFeesFcfa ? ` · Frais (+${formatFcfa(reqItem.extraFeesFcfa)})` : ''}
                                  {reqItem.taxRatePercent ? ` · Taxes ${reqItem.taxRatePercent}% (+${formatFcfa(reqItem.taxAmountFcfa ?? 0)})` : ''}
                                  {' '}→ Devis client :{' '}
                                  {formatFcfa(reqItem.finalClientTotalFcfa)}
                                </span>
                              )}
                            </div>
                          ) : null}

                          {(() => {
                            const reqDep =
                              reqItem.depositRequiredFcfa ?? Math.round((displayTotal || 0) * 0.5);
                            const paidDep = reqItem.depositPaidFcfa || 0;
                            const isDepPaid = reqDep > 0 ? paidDep >= reqDep : true;
                            const showDepositFlow =
                              [
                                'DEVIS_FINAL_CLIENT',
                                'VALIDEE_PLANIFIEE',
                                'EN_COURS',
                                'TERMINEE',
                              ].includes(reqItem.stage) ||
                              Boolean(reqItem.confirmationEmailsSent?.length) ||
                              paidDep > 0;
                            if (!showDepositFlow || reqDep <= 0) {
                              return null;
                            }
                            return (
                              <div className="space-y-1 pt-0.5">
                                <div
                                  className={`text-[11px] flex flex-wrap items-center gap-1.5 font-medium ${
                                    isDepPaid
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {isDepPaid ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>
                                    {isDepPaid
                                      ? `Acompte 50% réglé (${formatFcfa(paidDep)}) — Création des accès portail, démarrage & canal tripartite débloqués`
                                      : `Acompte 50% en attente : ${formatFcfa(reqDep)} requis (reçu : ${formatFcfa(paidDep)}) avant création des accès portail & démarrage`}
                                  </span>
                                </div>
                                {reqItem.clientAccessSentAt && (
                                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 flex flex-wrap items-center gap-1.5 font-medium">
                                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      Accès Portail Client créés ({reqItem.clientPortalLogin || reqItem.requesterEmail}) le {formatShortDateTime(reqItem.clientAccessSentAt)}
                                      {reqItem.clientAccessSentByName ? ` par ${reqItem.clientAccessSentByName}` : ''}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        <div className="shrink-0 text-left lg:text-right">
                          <div className="text-sm font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                            {formatFcfa(displayTotal)}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {reqItem.finalClientTotalFcfa !== undefined
                              ? 'Total final client TTC'
                              : reqItem.trainerTotalFcfa !== undefined || reqItem.quotedAmountFcfa
                              ? 'Devis formateur'
                              : 'Budget estimé'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-gray-200/70 dark:border-gray-800">

                          {reqItem.stage !== 'REFUSEE' && (
                            <button
                              type="button"
                              onClick={() => openConfirmClientModal(reqItem)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                                reqItem.clientConfirmedAt
                                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                  : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              <Mail className="w-3.5 h-3.5" />
                              {reqItem.clientConfirmedAt ? 'Mail envoyé ✓ · Renvoyer' : 'Envoyer mail'}
                            </button>
                          )}

                          {isToForward && (
                            <button
                              type="button"
                              onClick={() => {
                                setForwardModalReq(reqItem);
                                setForwardInstructorId(
                                  reqItem.instructorId ||
                                    overview.instructorsCatalog[0]?.id ||
                                    '',
                                );
                                setForwardInstruction('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Transmettre au formateur
                            </button>
                          )}

                          {isQuoteReceived && (
                            <button
                              type="button"
                              onClick={() => openCommissionQuoteModal(reqItem)}
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Percent className="w-3.5 h-3.5" />
                              Commission, Taxes &amp; Devis final client
                            </button>
                          )}

                          {reqItem.finalClientTotalFcfa !== undefined && (
                            <button
                              type="button"
                              onClick={() => setFinalQuotePreviewReq(reqItem)}
                              className="px-3 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Voir devis final client
                            </button>
                          )}

                          {isFinalClient && (
                            <button
                              type="button"
                              onClick={() => openCommissionQuoteModal(reqItem)}
                              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Ajuster devis
                            </button>
                          )}

                          {['NOUVELLE_DEMANDE', 'ANALYSE_BESOIN'].includes(reqItem.stage) && (
                            <button
                              type="button"
                              onClick={() => {
                                setForwardModalReq(reqItem);
                                setForwardInstructorId(
                                  reqItem.instructorId ||
                                    overview.instructorsCatalog[0]?.id ||
                                    '',
                                );
                                setForwardInstruction(reqItem.managerInstruction || '');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 whitespace-nowrap shrink-0"
                            >
                              Réassigner
                            </button>
                          )}

                          {['DEVIS_ENVOYE', 'DEVIS_FINAL_CLIENT', 'ANALYSE_BESOIN'].includes(
                            reqItem.stage,
                          ) && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/training-manager/requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'ACCEPT_AND_SCHEDULE' },
                                  'Formation validée, convention émise et séance planifiée.',
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Valider &amp; Planifier
                            </button>
                          )}

                          {reqItem.stage === 'VALIDEE_PLANIFIEE' && (() => {
                            const reqDep =
                              reqItem.depositRequiredFcfa ?? Math.round((displayTotal || 0) * 0.5);
                            const paidDep = reqItem.depositPaidFcfa || 0;
                            const isDepPaid = reqDep > 0 ? paidDep >= reqDep : true;
                            return (
                              <button
                                type="button"
                                disabled={busyAction || !isDepPaid}
                                title={
                                  isDepPaid
                                    ? 'Démarrer la formation'
                                    : `Bloqué : acompte 50% (${formatFcfa(reqDep)}) requis avant démarrage`
                                }
                                onClick={() => void handleStartTrainingRequest(reqItem)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                  isDepPaid
                                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                    : 'bg-gray-100 dark:bg-gray-800 text-gray-500 border border-gray-200 dark:border-gray-700 cursor-not-allowed'
                                }`}
                              >
                                {isDepPaid ? (
                                  <Play className="w-3.5 h-3.5" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5" />
                                )}
                                {isDepPaid ? 'Démarrer la formation' : 'Démarrer (acompte 50% requis)'}
                              </button>
                            );
                          })()}

                          {['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(reqItem.stage) &&
                            (() => {
                              const reqDep =
                                reqItem.depositRequiredFcfa ?? Math.round((displayTotal || 0) * 0.5);
                              const paidDep = reqItem.depositPaidFcfa || 0;
                              const isDepPaid = reqDep > 0 ? paidDep >= reqDep : true;
                              if (reqItem.triPartyChannelId) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTriPartyModalChannelId(reqItem.triPartyChannelId!)
                                    }
                                    className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                  >
                                    <Users className="w-3.5 h-3.5" />
                                    Canal tripartite ouvert ✓
                                  </button>
                                );
                              }
                              const canCreate = isDepPaid && Boolean(reqItem.instructorId);
                              return (
                                <button
                                  type="button"
                                  disabled={busyAction || !canCreate}
                                  title={
                                    !isDepPaid
                                      ? 'Disponible après paiement de l’acompte 50% par le client'
                                      : !reqItem.instructorId
                                      ? 'Assignez d’abord un formateur'
                                      : 'Créer le canal Client · Responsable · Formateur'
                                  }
                                  onClick={() => void handleCreateTriPartyChannel(reqItem)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
                                    canCreate
                                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-600 hover:bg-emerald-700 text-white'
                                      : 'border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed'
                                  }`}
                                >
                                  {canCreate ? (
                                    <Users className="w-3.5 h-3.5" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5" />
                                  )}
                                  Créer canal Client · Resp. · Formateur
                                </button>
                              );
                            })()}

                          {(
                            ['DEVIS_FINAL_CLIENT', 'VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(
                              reqItem.stage,
                            ) ||
                            Boolean(reqItem.confirmationEmailsSent?.length) ||
                            (reqItem.depositPaidFcfa || 0) > 0
                          ) &&
                            (() => {
                              const reqDep =
                                reqItem.depositRequiredFcfa ?? Math.round((displayTotal || 0) * 0.5);
                              const paidDep = reqItem.depositPaidFcfa || 0;
                              const isDepPaid = reqDep > 0 ? paidDep >= reqDep : true;
                              return (
                                <>
                                  {!isDepPaid && reqDep > 0 && (
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() =>
                                        setDepositTarget({
                                          sourceKind: 'TRAINING',
                                          sourceId: reqItem.id,
                                          reference: reqItem.finalQuoteNumber || reqItem.reference || reqItem.id,
                                          title: reqItem.title,
                                          clientName: reqItem.requesterName,
                                          companyName: reqItem.organizationName || reqItem.requesterName,
                                          totalClientTtcFcfa: displayTotal,
                                          depositRequiredFcfa: reqDep,
                                          depositPaidFcfa: paidDep,
                                        })
                                      }
                                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      Enregistrer acompte 50%
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busyAction || !isDepPaid}
                                    title={
                                      isDepPaid
                                        ? 'Créer manuellement et envoyer les accès Portail Client'
                                        : `Bloqué : enregistrez d’abord le paiement de l’acompte (${formatFcfa(reqDep)})`
                                    }
                                    onClick={() =>
                                      setManualAccessTarget({
                                        sourceType: 'TRAINING',
                                        sourceId: reqItem.id,
                                        clientName: reqItem.requesterName,
                                        companyName: reqItem.organizationName || reqItem.requesterName,
                                        defaultEmail: reqItem.clientPortalLogin || reqItem.requesterEmail || '',
                                        phone: reqItem.requesterPhone,
                                        quoteNumber: reqItem.finalQuoteNumber || reqItem.quoteNumber || reqItem.reference,
                                        requestRef: reqItem.reference,
                                        offerTitle: reqItem.title,
                                        amountFcfa: displayTotal,
                                        depositPaidFcfa: paidDep,
                                      })
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
                                      !isDepPaid
                                        ? 'border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed'
                                        : reqItem.clientAccessSentAt
                                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100'
                                          : 'border-indigo-600 bg-indigo-600 hover:bg-indigo-700 text-white'
                                    }`}
                                  >
                                    {isDepPaid ? (
                                      <KeyRound className="w-3.5 h-3.5" />
                                    ) : (
                                      <Lock className="w-3.5 h-3.5" />
                                    )}
                                    {!isDepPaid
                                      ? 'Accès Portail (acompte requis)'
                                      : reqItem.clientAccessSentAt
                                        ? 'Accès envoyés ✓ · Renvoyer'
                                        : 'Créer & envoyer accès Portail'}
                                  </button>
                                </>
                              );
                            })()}

                          {!['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE', 'REFUSEE'].includes(
                            reqItem.stage,
                          ) && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/training-manager/requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'DECLINE' },
                                  'Demande déclinée.',
                                )
                              }
                              className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Refuser
                            </button>
                          )}

                          {reqItem.isArchived ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void handleCloseArchiveAction('UNARCHIVE', {
                                  kind: 'REQUEST',
                                  item: reqItem,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" />
                              Désarchiver
                            </button>
                          ) : ['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(reqItem.stage) ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => openCloseArchiveTrainingRequest(reqItem)}
                              className="px-3 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 text-purple-800 dark:text-purple-200 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              {reqItem.stage === 'TERMINEE' ? 'Archiver' : 'Clôturer / Archiver'}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => {
                              setChatTarget({
                                targetUserId: reqItem.instructorId || overview.instructorsCatalog[0]?.id || '',
                                trainingRequestId: reqItem.id,
                                trainingTitle: reqItem.title,
                                desiredStartDate: reqItem.desiredStartDate,
                              });
                              setActiveTab('chat');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Discuter en direct
                          </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Collapsible Live Kanban / SSE Pipeline inside Section 1 */}
            {showRealtimePipeline && (
              <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                <TrainingRequestsRealtimePanel
                  actorSpace={activeSpace}
                  actorId={session?.userId}
                  actorName={session?.name}
                  actorOrgName={organization.name}
                  coursesCatalog={overview.coursesCatalog}
                  allowCreateRequest
                  onRequestsUpdated={() => void loadOverview()}
                  onOpenDirectChat={(target) => {
                    setChatTarget(target);
                    setActiveTab('chat');
                  }}
                  onNotify={(msg) => notify('ok', msg)}
                />
              </div>
            )}
          </section>

          {/* POSITION 2: VALIDATION & PUBLICATION DES OFFRES DE FORMATION SUR LE SITE VITRINE */}
          <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Validation &amp; Publication des Offres de Formation sur le Site Vitrine
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Contrôlez la qualité pédagogique des formations soumises par les formateurs avant leur mise en ligne sur le site vitrine public.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: `Toutes (${overview.coursesForValidation.length})` },
                    {
                      id: 'PENDING_VALIDATION',
                      label: `À valider (${
                        overview.coursesForValidation.filter(
                          (c) => c.status === 'PENDING_VALIDATION',
                        ).length
                      })`,
                    },
                    {
                      id: 'PUBLISHED',
                      label: `Publiées (${
                        overview.coursesForValidation.filter((c) => c.status === 'PUBLISHED')
                          .length
                      })`,
                    },
                    {
                      id: 'REJECTED',
                      label: `Refusées (${
                        overview.coursesForValidation.filter((c) => c.status === 'REJECTED').length
                      })`,
                    },
                    {
                      id: 'DRAFT',
                      label: `Brouillons (${
                        overview.coursesForValidation.filter((c) => c.status === 'DRAFT').length
                      })`,
                    },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setCourseValidationFilter(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      courseValidationFilter === st.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredValidationCourses.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-500 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl">
                Aucune offre de formation dans ce statut.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredValidationCourses.map((course) => {
                  const statusMeta = COURSE_STATUS_LABELS[course.status];
                  const lessonsCount = course.chapters.reduce(
                    (sum, ch) => sum + ch.lessons.length,
                    0,
                  );
                  return (
                    <div
                      key={course.id}
                      className={`p-4 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                        course.status === 'PENDING_VALIDATION'
                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/15'
                          : 'border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/40'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {course.images[0] ? (
                          <img
                            src={course.images[0]}
                            alt={course.title}
                            referrerPolicy="no-referrer"
                            className="w-20 h-14 rounded-lg object-cover border border-gray-200 dark:border-gray-800 shrink-0"
                          />
                        ) : (
                          <div className="w-20 h-14 rounded-lg bg-gray-200 dark:bg-gray-800 flex items-center justify-center shrink-0">
                            <BookOpen className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                            <span className={`font-bold ${statusMeta.className}`}>
                              {statusMeta.label}
                            </span>
                            <span>·</span>
                            <span>{course.category}</span>
                            <span>·</span>
                            <span>{MODALITY_LABELS[course.modality]}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {course.chapters.length} ch. / {lessonsCount} leçons
                            </span>
                            {course.submittedAt && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">
                                  Soumis le {formatShortDateTime(course.submittedAt)}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                            {course.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                            <span className="inline-flex items-center gap-1.5">
                              <ProfileAvatar
                                src={course.instructorAvatarUrl}
                                name={course.instructorName}
                                size="xs"
                                tone="amber"
                              />
                              <strong className="text-gray-800 dark:text-gray-200">
                                {course.instructorName}
                              </strong>
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-gray-800 dark:text-gray-200">
                              Sur devis
                            </span>
                            <span>·</span>
                            <span>{course.estimatedDuration}</span>
                          </div>
                          {course.status === 'REJECTED' && course.rejectionReason && (
                            <div className="text-xs text-rose-600 dark:text-rose-400">
                              Motif du refus : {course.rejectionReason}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {course.status !== 'PUBLISHED' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleReviewCourse(course, 'APPROVE_PUBLISH')}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            Valider &amp; Publier sur la vitrine
                          </button>
                        )}
                        {course.status === 'PUBLISHED' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleReviewCourse(course, 'UNPUBLISH')}
                            className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Dépublier
                          </button>
                        )}
                        {course.status !== 'REJECTED' && course.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setRejectCourseModal(course);
                              setRejectCourseReason('');
                            }}
                            className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Refuser / Révision
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* POSITION 3: ANNUAIRE DES FORMATEURS CERTIFIÉS */}
          <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Annuaire des Formateurs Certifiés
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Démarrez une discussion directe ou planifiez une nouvelle cohorte avec un intervenant.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {overview.instructorsCatalog.map((inst) => (
                <div
                  key={inst.id}
                  className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/50 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    <ProfileAvatar src={inst.avatarUrl} name={inst.name} size="md" tone="amber" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                        {inst.name}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                        {inst.specialty}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {inst.city} · {inst.publishedCoursesCount} cours publié(s)
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSInstructorId(inst.id);
                        openCreateSessionModal();
                      }}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Planifier session
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChatTarget({ targetUserId: inst.id });
                        setActiveTab('chat');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Contacter
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: MESSAGERIE TEMPS RÉEL FORMATEURS */}
      {activeTab === 'chat' && (
        <InstructorChatPanel
          wsToken={authToken}
          wsSpace={activeSpace}
          authHeaders={buildAuthHeaders(activeSpace, false)}
          initialTarget={chatTarget}
          onTargetConsumed={() => setChatTarget(null)}
          contextRequests={overview?.trainingRequests}
          contextCourses={overview?.coursesCatalog}
          onUnreadChange={(n) => setChatUnreadCount(n)}
        />
      )}

      {/* TAB 7: CANAUX TRIPARTITES CLIENT · RESPONSABLE · FORMATEUR */}
      {activeTab === 'triparty' && (
        <TriPartyChannelPanel
          authSpace="intranet"
          defaultSourceKind="TRAINING"
          canManage={true}
          onChannelsChanged={() => void loadOverview()}
        />
      )}

      {/* MODAL: CREATE / EDIT SESSION */}
      {sessionModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {editingSession ? 'Modifier la session de formation' : 'Planifier une nouvelle session'}
              </h3>
              <button
                type="button"
                onClick={() => setSessionModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveSession(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Intitulé de la formation *
                </label>
                <input
                  type="text"
                  required
                  value={sTitle}
                  onChange={(e) => setSTitle(e.target.value)}
                  placeholder="Ex. Cybersécurité Opérationnelle & Loi 2008-12"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Catégorie
                  </label>
                  <input
                    type="text"
                    value={sCategory}
                    onChange={(e) => setSCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Formateur assigné
                  </label>
                  <select
                    value={sInstructorId}
                    onChange={(e) => setSInstructorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    {(overview?.instructorsCatalog || []).map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Modalité
                  </label>
                  <select
                    value={sModality}
                    onChange={(e) => setSModality(e.target.value as TrainingModality)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    <option value="HYBRIDE">Hybride</option>
                    <option value="PRESENTIEL">Présentiel</option>
                    <option value="EN_LIGNE">En ligne</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Date de début
                  </label>
                  <input
                    type="date"
                    value={sDate}
                    onChange={(e) => setSDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Heure début (h)
                  </label>
                  <input
                    type="number"
                    min={7}
                    max={20}
                    value={sStartHour}
                    onChange={(e) => setSStartHour(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Durée (heures)
                  </label>
                  <input
                    type="number"
                    min={2}
                    value={sDurationHours}
                    onChange={(e) => setSDurationHours(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Places max
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={sMaxSeats}
                    onChange={(e) => setSMaxSeats(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Tarif / participant (FCFA)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={sFeeFcfa}
                    onChange={(e) => setSFeeFcfa(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Salle ou lien de classe virtuelle
                </label>
                <input
                  type="text"
                  value={sLocation}
                  onChange={(e) => setSLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Objectifs &amp; programme succinct
                </label>
                <textarea
                  rows={3}
                  value={sDescription}
                  onChange={(e) => setSDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSessionModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {busyAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingSession ? 'Enregistrer' : 'Publier la session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ENROLL ATTENDEE */}
      {attendeeModalOpen && selectedSession && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Inscrire un collaborateur
              </h3>
              <button
                type="button"
                onClick={() => setAttendeeModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-gray-500">
              Session : <strong className="text-gray-800 dark:text-gray-200">{selectedSession.title}</strong>
            </div>
            <form onSubmit={(e) => void handleEnrollAttendee(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Nom complet *
                </label>
                <input
                  type="text"
                  required
                  value={aName}
                  onChange={(e) => setAName(e.target.value)}
                  placeholder="Ex. Ousmane Bâ"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Direction / Service
                </label>
                <input
                  type="text"
                  value={aDepartment}
                  onChange={(e) => setADepartment(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  E-mail professionnel
                </label>
                <input
                  type="email"
                  value={aEmail}
                  onChange={(e) => setAEmail(e.target.value)}
                  placeholder="o.ba@entreprise.sn"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAttendeeModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Confirmer l’inscription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: OFFICIAL QR CERTIFICATE PREVIEW & PRINT */}
      {certificatePreview && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-4xl w-full p-4 sm:p-5 shadow-2xl max-h-[94vh] overflow-y-auto">
            <OfficialAttestationSheet
              attestation={{
                certificateNumber:
                  certificatePreview.attendee.certificateCode || 'ATT-TRN-2026',
                recipientName: certificatePreview.attendee.name,
                recipientRoleOrDepartment: certificatePreview.attendee.department,
                organizationName: organization.name,
                courseTitle: certificatePreview.session.title,
                instructorName: certificatePreview.session.instructor,
                modalityLabel:
                  MODALITY_LABELS[certificatePreview.session.modality || 'HYBRIDE'],
                durationHours: certificatePreview.session.durationHours,
                issuedAt:
                  certificatePreview.attendee.issuedAt ||
                  new Date().toISOString().slice(0, 10),
                issuedBy:
                  certificatePreview.attendee.issuedByName ||
                  `Responsable de Formation · ${resolveActiveIssuerProfile().nomCommercial}`,
              }}
              onClose={() => setCertificatePreview(null)}
              onNavigateVerify={() => setCertificatePreview(null)}
            />
          </div>
        </div>
      )}

      {/* MODAL: REJECT / REQUEST REVISION FOR COURSE OFFER */}
      {rejectCourseModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Refuser ou demander une révision
              </h3>
              <button
                type="button"
                onClick={() => setRejectCourseModal(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-gray-600 dark:text-gray-400">
              Offre : <strong className="text-gray-900 dark:text-gray-100">{rejectCourseModal.title}</strong> ({rejectCourseModal.instructorName})
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleReviewCourse(
                  rejectCourseModal,
                  'REJECT',
                  rejectCourseReason.trim() || 'Compléments pédagogiques demandés avant publication.',
                );
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Motif communiqué au formateur *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectCourseReason}
                  onChange={(e) => setRejectCourseReason(e.target.value)}
                  placeholder="Précisez les ajustements attendus (syllabus, durée, tarif, supports)..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectCourseModal(null)}
                  className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                >
                  Confirmer le refus
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ENVOI MAIL DE CONFIRMATION & LIEN ACOMPTE AU CLIENT */}
      <PreDepositMailModal
        target={preDepositMailTarget}
        activeSpace="intranet"
        onClose={() => setPreDepositMailTarget(null)}
        onSent={(sentEmail) => {
          notify(
            'ok',
            `Mail de confirmation + lien acompte envoyé à ${sentEmail.toEmail}.`,
          );
          void loadOverview();
        }}
      />

      {/* MODAL: FORWARD TRAINING REQUEST TO TRAINER */}
      {forwardModalReq && overview && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Transmettre la demande au formateur
              </h3>
              <button
                type="button"
                onClick={() => setForwardModalReq(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
              <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                {forwardModalReq.reference}
              </div>
              <div className="font-semibold text-gray-900 dark:text-gray-100">
                {forwardModalReq.title}
              </div>
              <div className="text-gray-500">
                Client : {forwardModalReq.requesterName} ({forwardModalReq.organizationName}) ·{' '}
                {forwardModalReq.participantsCount} pers. · {forwardModalReq.desiredStartDate}
              </div>
              {forwardModalReq.clientConfirmedAt && (
                <div className="text-emerald-700 dark:text-emerald-400 pt-1 font-medium">
                  ✓ Client confirmé le {formatShortDateTime(forwardModalReq.clientConfirmedAt)}
                </div>
              )}
            </div>

            <form onSubmit={(e) => void handleForwardRequestSubmit(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Formateur destinataire *
                </label>
                <select
                  required
                  value={forwardInstructorId}
                  onChange={(e) => setForwardInstructorId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                >
                  {overview.instructorsCatalog.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} — {inst.specialty} ({inst.city})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Consigne au formateur (optionnel)
                </label>
                <textarea
                  rows={3}
                  value={forwardInstruction}
                  onChange={(e) => setForwardInstruction(e.target.value)}
                  placeholder="Ex. Merci d'établir un devis détaillé incluant l'animation, les supports de cours et l'évaluation finale..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setForwardModalReq(null)}
                  className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction || !forwardInstructorId}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Transmettre pour chiffrage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: APPLY COMMISSION (%), TAXES & EXTRA FEES & DISPATCH FINAL CLIENT QUOTE */}
      {commissionModalReq && (() => {
        const trainerBase =
          commissionModalReq.trainerTotalFcfa ??
          commissionModalReq.quotedAmountFcfa ??
          commissionModalReq.budgetEstimatedFcfa;
        const rate = Math.max(0, Math.min(100, Number(commissionPercent) || 0));
        const safeTaxRate = Math.max(0, Math.min(100, Number(taxRatePercent) || 0));
        const safeExtraFees = Math.max(0, Math.round(Number(extraFeesFcfa) || 0));
        const commissionAmount = Math.round((trainerBase * rate) / 100);
        const subTotalHt = trainerBase + commissionAmount + safeExtraFees;
        const taxAmount = Math.round((subTotalHt * safeTaxRate) / 100);
        const clientTotal = subTotalHt + taxAmount;

        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Commission, Taxes &amp; Frais supplémentaires — Devis final client
                </h3>
                <button
                  type="button"
                  onClick={() => setCommissionModalReq(null)}
                  className="p-1 text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
                <div className="font-mono font-bold text-amber-700 dark:text-amber-300">
                  {commissionModalReq.reference}
                  {commissionModalReq.quoteNumber ? ` · ${commissionModalReq.quoteNumber}` : ''}
                </div>
                <div className="font-semibold text-gray-900 dark:text-gray-100">
                  {commissionModalReq.title}
                </div>
                <div className="text-gray-500">
                  Formateur : {commissionModalReq.instructorName || '—'} · Client :{' '}
                  {commissionModalReq.requesterName} ({commissionModalReq.organizationName})
                </div>
              </div>

              {commissionModalReq.quoteItems && commissionModalReq.quoteItems.length > 0 && (
                <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-700 dark:text-gray-300">
                    Devis détaillé reçu du formateur
                  </div>
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {commissionModalReq.quoteItems.map((it) => (
                      <div
                        key={it.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {it.label}
                          </div>
                          {it.details && (
                            <div className="text-[11px] text-gray-500">{it.details}</div>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-right shrink-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {formatFcfa(it.quantity * it.unitPriceFcfa)}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            {it.quantity} × {formatFcfa(it.unitPriceFcfa)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleFinalizeQuoteSubmit(e)} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20">
                  {/* Commission (%) */}
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                    <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                      Commission Teranex (%)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        required
                        value={commissionPercent}
                        onChange={(e) => setCommissionPercent(Number(e.target.value))}
                        className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                      <span className="text-xs font-bold text-gray-500">%</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[5, 10, 12, 15, 20].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCommissionPercent(preset)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition ${
                            rate === preset
                              ? 'bg-amber-400 border-amber-500 text-gray-950'
                              : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {preset}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Taxes (optionnel) */}
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                    <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                      Taxes / TVA (%) <span className="font-normal text-gray-400">(optionnel)</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={taxRatePercent}
                        onChange={(e) => setTaxRatePercent(Number(e.target.value))}
                        className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                      <span className="text-xs font-bold text-gray-500">%</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[0, 10, 18].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTaxRatePercent(preset)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition ${
                            safeTaxRate === preset
                              ? 'bg-amber-400 border-amber-500 text-gray-950'
                              : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {preset === 0 ? 'Exonéré (0%)' : `${preset}%`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Frais supplémentaires (optionnel) */}
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                    <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                      Frais supplémentaires <span className="font-normal text-gray-400">(optionnel)</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={extraFeesFcfa}
                        onChange={(e) => setExtraFeesFcfa(Number(e.target.value))}
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                      <span className="text-[11px] font-bold text-gray-500 shrink-0">FCFA</span>
                    </div>
                    <input
                      type="text"
                      value={extraFeesLabel}
                      onChange={(e) => setExtraFeesLabel(e.target.value)}
                      placeholder="Libellé (ex. Supports / salle / dossier)"
                      className="w-full px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5 text-xs font-mono tabular-nums">
                  <div className="flex justify-between text-gray-700 dark:text-gray-300">
                    <span>Total devis formateur (base)</span>
                    <span>{formatFcfa(trainerBase)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 dark:text-amber-300">
                    <span>Commission appliquée ({rate}%)</span>
                    <span>+ {formatFcfa(commissionAmount)}</span>
                  </div>
                  {safeExtraFees > 0 && (
                    <div className="flex justify-between text-indigo-700 dark:text-indigo-300">
                      <span>{extraFeesLabel.trim() || 'Frais supplémentaires'} (optionnel)</span>
                      <span>+ {formatFcfa(safeExtraFees)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-gray-700 dark:text-gray-300 pt-1 border-t border-dashed border-emerald-200 dark:border-emerald-800">
                    <span>Sous-total HT</span>
                    <span>{formatFcfa(subTotalHt)}</span>
                  </div>
                  {safeTaxRate > 0 && (
                    <div className="flex justify-between text-blue-700 dark:text-blue-300">
                      <span>Taxes / TVA ({safeTaxRate}%)</span>
                      <span>+ {formatFcfa(taxAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1.5 border-t border-emerald-200 dark:border-emerald-800 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                    <span>Montant total devis final client TTC</span>
                    <span>{formatFcfa(clientTotal)}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Note / Conditions commerciales jointes au devis client (optionnel)
                  </label>
                  <textarea
                    rows={2}
                    value={commissionNotes}
                    onChange={(e) => setCommissionNotes(e.target.value)}
                    placeholder="Ex. Validité du devis 30 jours, supports et attestations QR inclus..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCommissionModalReq(null)}
                    className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Envoyer le devis final au client ({formatFcfa(clientTotal)})
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL: FINAL CLIENT QUOTE PREVIEW */}
      {finalQuotePreviewReq && (() => {
        const trainerBase =
          finalQuotePreviewReq.trainerTotalFcfa ??
          finalQuotePreviewReq.quotedAmountFcfa ??
          finalQuotePreviewReq.budgetEstimatedFcfa;
        const finalTotal =
          finalQuotePreviewReq.finalClientTotalFcfa ??
          finalQuotePreviewReq.quotedAmountFcfa ??
          trainerBase;
        const taxAmount = Math.max(0, Math.round(finalQuotePreviewReq.taxAmountFcfa || 0));
        const extraFees = Math.max(0, Math.round(finalQuotePreviewReq.extraFeesFcfa || 0));
        const totalHt = Math.max(0, finalTotal - taxAmount);
        const servicesHt = Math.max(0, totalHt - extraFees);
        const factor = trainerBase > 0 ? servicesHt / trainerBase : 1;
        const rawItems = finalQuotePreviewReq.quoteItems || [];
        let running = 0;
        const clientItems = rawItems.map((it, idx) => {
          const baseSub = it.quantity * it.unitPriceFcfa;
          const lineTotal =
            idx === rawItems.length - 1
              ? Math.max(0, servicesHt - running)
              : Math.round(baseSub * factor);
          running += lineTotal;
          return { ...it, clientLineTotal: lineTotal };
        });

        const docLines =
          clientItems.length > 0
            ? clientItems.map((it) => {
                const qty = Math.max(1, it.quantity || 1);
                return {
                  label: it.label,
                  details: it.details,
                  quantity: qty,
                  unitPriceHt: Math.round(it.clientLineTotal / qty),
                  totalHt: it.clientLineTotal,
                };
              })
            : [
                {
                  label: finalQuotePreviewReq.title,
                  details: `${finalQuotePreviewReq.participantsCount} participant(s) · ${finalQuotePreviewReq.durationHours}h`,
                  quantity: 1,
                  unitPriceHt: servicesHt,
                  totalHt: servicesHt,
                },
              ];
        if (extraFees > 0) {
          docLines.push({
            label: finalQuotePreviewReq.extraFeesLabel || 'Frais supplémentaires & ingénierie',
            details: 'Frais annexes optionnels',
            quantity: 1,
            unitPriceHt: extraFees,
            totalHt: extraFees,
          });
        }

        const officialTrainingQuote: CommercialDocumentPdfInput = {
          docType: 'DEVIS',
          docNumber: finalQuotePreviewReq.finalQuoteNumber || finalQuotePreviewReq.reference,
          date:
            finalQuotePreviewReq.finalQuoteSentAt ||
            finalQuotePreviewReq.updatedAt ||
            new Date().toISOString().slice(0, 10),
          dueLabel: 'Validité :',
          dueDateOrValidity: '30 jours',
          reference: finalQuotePreviewReq.reference,
          subject: `${finalQuotePreviewReq.title} (${finalQuotePreviewReq.participantsCount} pers. · ${finalQuotePreviewReq.durationHours}h)`,
          client: {
            name: finalQuotePreviewReq.requesterName,
            company: finalQuotePreviewReq.organizationName,
            address: finalQuotePreviewReq.requesterEmail,
            city: finalQuotePreviewReq.locationOrCity || 'Dakar, Sénégal',
            email: finalQuotePreviewReq.requesterEmail,
          },
          lines: docLines,
          totals: {
            ht: totalHt,
            tva: taxAmount,
            ttc: finalTotal,
            vatRatePercent: finalQuotePreviewReq.taxRatePercent ?? (taxAmount > 0 ? 18 : 0),
          },
          paymentTerms: resolveActiveIssuerProfile().quotePaymentTerms,
          notes: finalQuotePreviewReq.finalQuoteNotes,
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-4 no-print">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-purple-700 dark:text-purple-400">
                    Devis Final Client · Formation Professionnelle
                  </div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                    {officialTrainingQuote.docNumber} — {finalQuotePreviewReq.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setFinalQuotePreviewReq(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <CommercialDocumentSheet
                document={officialTrainingQuote}
                extraActions={
                  <button
                    type="button"
                    onClick={() => setFinalQuotePreviewReq(null)}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                  >
                    Fermer
                  </button>
                }
              />
            </div>
          </div>
        );
      })()}

      <ClientPortalAccessModal
        access={dispatchedClientAccess}
        onClose={() => setDispatchedClientAccess(null)}
      />
      <ManualClientAccessModal
        target={manualAccessTarget}
        activeSpace={activeSpace}
        onClose={() => setManualAccessTarget(null)}
        onCreated={(dispatch) => {
          setManualAccessTarget(null);
          setDispatchedClientAccess(dispatch);
          void loadOverview();
          notify('ok', `Accès Portail Client créés pour ${dispatch.clientName} (${dispatch.email}).`);
        }}
      />
      <RecordClientDepositModal
        target={depositTarget}
        activeSpace={activeSpace}
        onClose={() => setDepositTarget(null)}
        onRecorded={() => {
          setDepositTarget(null);
          void loadOverview();
          notify('ok', 'Acompte client enregistré. Vous pouvez maintenant créer et envoyer les accès Portail Client.');
        }}
      />

      {triPartyModalChannelId && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <TriPartyChannelPanel
              authSpace="intranet"
              initialChannelId={triPartyModalChannelId}
              defaultSourceKind="TRAINING"
              canManage={true}
              onChannelsChanged={() => void loadOverview()}
              onCloseModal={() => setTriPartyModalChannelId(null)}
            />
          </div>
        </div>
      )}

      {/* MODAL: CLÔTURER / ARCHIVER UNE SESSION OU DOSSIER DE FORMATION */}
      {closeArchiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print">
          <div className="max-w-lg w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <Archive className="w-4 h-4 text-purple-600" />
                  Clôturer &amp; Archiver{' '}
                  {closeArchiveTarget.kind === 'SESSION' ? 'la session de formation' : 'le dossier formation'}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {closeArchiveTarget.item.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCloseArchiveTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                Bilan / Notes de clôture (optionnel)
              </label>
              <textarea
                rows={3}
                value={closureNotesInput}
                onChange={(e) => setClosureNotesInput(e.target.value)}
                placeholder="Ex. Formation terminée, émargement complet, attestations QR délivrées…"
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950"
              />
              <p className="text-[11px] text-gray-500">
                L’archivage retire la session du catalogue actif et passe les canaux tripartites liés en lecture seule.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setCloseArchiveTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCloseArchiveAction('CLOSE')}
                className="px-3.5 py-2 rounded-xl border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/30 text-purple-800 dark:text-purple-200 text-xs font-bold disabled:opacity-50"
              >
                Clôturer uniquement
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCloseArchiveAction('CLOSE_AND_ARCHIVE')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                Clôturer &amp; Archiver
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrainingManagerPortalModule;
