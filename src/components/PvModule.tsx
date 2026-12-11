import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSignature,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';
import { exportPvPdf, generatePvPdfBase64 } from '../lib/reportPdfExport';
import { SignatureApiModal, type SignatureRecipientDraft } from './SignatureApiModal';
import type { AuthSessionSummary } from './LoginScreen';
import type {
  OrganizationOption,
  PvActionFollowUp,
  PvAgendaDecisionItem,
  PvOverviewPayload,
  PvParticipant,
  PvPresenceStatus,
  PvRecord,
  PvStatus,
  PvTemplate,
  PvType,
} from '../types';

interface Props {
  session: AuthSessionSummary;
  organization?: OrganizationOption;
}

type PvTab = 'list' | 'editor' | 'templates';

const PV_TYPE_META: Record<
  PvType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  PV_REUNION: {
    label: 'PV de Réunion / Comité',
    shortLabel: 'Réunion',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  },
  PV_ASSEMBLEE: {
    label: 'PV d’Assemblée / Conseil',
    shortLabel: 'Assemblée',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
  },
  PV_RECEPTION: {
    label: 'PV de Réception Technique',
    shortLabel: 'Réception',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  PV_CONSTAT: {
    label: 'PV de Constat / Audit',
    shortLabel: 'Constat',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  PV_PASSATION: {
    label: 'PV de Passation de Service',
    shortLabel: 'Passation',
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
  },
};

const PV_STATUS_META: Record<PvStatus, { label: string; className: string }> = {
  BROUILLON: {
    label: 'Brouillon',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  EN_LECTURE: {
    label: 'En relecture',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  VALIDE_SIGNE: {
    label: 'Validé & Signé',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  ARCHIVE: {
    label: 'Archivé',
    className:
      'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  },
};

const PRESENCE_LABELS: Record<PvPresenceStatus, string> = {
  PRESENT: 'Présent',
  VISIO: 'Visio',
  EXCUSE: 'Excusé',
  ABSENT: 'Absent',
};

interface PvDraftState {
  editingId: string | null;
  type: PvType;
  title: string;
  department: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  location: string;
  chairpersonName: string;
  secretaryName: string;
  quorumReached: boolean;
  participants: PvParticipant[];
  openingStatement: string;
  agendaItems: PvAgendaDecisionItem[];
  resolutionsSummary: string;
  actionItems: PvActionFollowUp[];
  attachmentsNote: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function createEmptyPvDraft(
  authorName: string,
  defaultType: PvType = 'PV_REUNION',
  defaultDepartment = 'Direction Générale',
): PvDraftState {
  const today = getTodayIso();
  return {
    editingId: null,
    type: defaultType,
    title: '',
    department: defaultDepartment,
    sessionDate: today,
    startTime: '09:30',
    endTime: '11:00',
    location: 'Salle de réunion · Siège Dakar',
    chairpersonName: authorName,
    secretaryName: authorName,
    quorumReached: true,
    participants: authorName
      ? [
          {
            id: `pvp-${Date.now()}-0`,
            name: authorName,
            roleOrTitle: 'Secrétaire de séance',
            organization: defaultDepartment,
            presence: 'PRESENT',
            signed: false,
          },
        ]
      : [],
    openingStatement: '',
    agendaItems: [
      {
        id: `pva-${Date.now()}-0`,
        topic: '',
        discussionSummary: '',
        decisionAdopted: '',
        voteResult: '',
      },
    ],
    resolutionsSummary: '',
    actionItems: [],
    attachmentsNote: '',
  };
}

function computeDraftMetrics(d: PvDraftState): { pct: number; words: number } {
  const checks = [
    Boolean(d.title.trim()),
    Boolean(d.chairpersonName.trim()),
    d.participants.some((p) => p.name.trim()),
    Boolean(d.openingStatement.trim().length >= 15),
    d.agendaItems.some((a) => a.topic.trim().length > 0),
    d.agendaItems.some((a) => a.decisionAdopted.trim().length >= 10),
    Boolean(d.resolutionsSummary.trim().length >= 15),
    d.actionItems.some((a) => a.action.trim().length > 0),
  ];
  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const full = [
    d.title,
    d.openingStatement,
    ...d.agendaItems.flatMap((a) => [a.topic, a.discussionSummary, a.decisionAdopted]),
    d.resolutionsSummary,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  const words = full ? full.split(/\s+/).filter(Boolean).length : 0;
  return { pct, words };
}

export const PvModule: React.FC<Props> = ({ session, organization }) => {
  const [data, setData] = useState<PvOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PvTab>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | PvType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PvStatus>('ALL');

  const [previewPv, setPreviewPv] = useState<PvRecord | null>(null);
  const [signaturePvTarget, setSignaturePvTarget] = useState<PvRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedDirectoryUserId, setSelectedDirectoryUserId] = useState('');

  const [draft, setDraft] = useState<PvDraftState>(() =>
    createEmptyPvDraft(session.name, 'PV_REUNION', session.organizationName || 'Direction Générale'),
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/pv/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Chargement des procès-verbaux impossible.');
      }
      const payload = (await res.json()) as PvOverviewPayload;
      setData(payload);
      setPreviewPv((prev) =>
        prev ? payload.records.find((r) => r.id === prev.id) || null : null,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [session.space]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const templates = data?.templates || [];
  const directoryUsers = data?.directoryUsers || [];
  const canValidate = Boolean(data?.canValidate);

  const draftStats = useMemo(() => computeDraftMetrics(draft), [draft]);

  const filteredRecords = useMemo(() => {
    const records = data?.records || [];
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.chairpersonName.toLowerCase().includes(q) ||
        r.secretaryName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q)
      );
    });
  }, [data?.records, searchQuery, typeFilter, statusFilter]);

  function handleStartNewPv(type: PvType = 'PV_REUNION') {
    const tpl = templates.find((t) => t.type === type);
    const fresh = createEmptyPvDraft(
      session.name,
      type,
      organization?.name || session.organizationName || 'Direction Générale',
    );
    if (tpl) {
      fresh.openingStatement = tpl.defaultOpening;
      fresh.resolutionsSummary = tpl.defaultClosing;
      fresh.agendaItems = tpl.suggestedAgenda.map((item, idx) => ({
        id: `pva-tpl-${Date.now()}-${idx}`,
        topic: `${idx + 1}. ${item.topic}`,
        discussionSummary: '',
        decisionAdopted: '',
        voteResult: '',
      }));
    }
    setDraft(fresh);
    setActiveTab('editor');
    setError(null);
    setFeedback(null);
  }

  function applyTemplate(tpl: PvTemplate, preserveExisting = false) {
    setDraft((prev) => ({
      ...prev,
      editingId: preserveExisting ? prev.editingId : null,
      type: tpl.type,
      title:
        preserveExisting && prev.title.trim()
          ? prev.title
          : `${tpl.title} — ${getTodayIso()}`,
      openingStatement:
        preserveExisting && prev.openingStatement.trim()
          ? prev.openingStatement
          : tpl.defaultOpening,
      resolutionsSummary:
        preserveExisting && prev.resolutionsSummary.trim()
          ? prev.resolutionsSummary
          : tpl.defaultClosing,
      agendaItems:
        preserveExisting && prev.agendaItems.some((a) => a.topic.trim())
          ? prev.agendaItems
          : tpl.suggestedAgenda.map((item, idx) => ({
              id: `pva-tpl-${Date.now()}-${idx}`,
              topic: `${idx + 1}. ${item.topic}`,
              discussionSummary: '',
              decisionAdopted: '',
              voteResult: '',
            })),
    }));
    setActiveTab('editor');
    setError(null);
    setFeedback(`Modèle « ${tpl.code} » appliqué dans le rédacteur.`);
  }

  function handleEditPv(pv: PvRecord) {
    setDraft({
      editingId: pv.id,
      type: pv.type,
      title: pv.title,
      department: pv.department,
      sessionDate: pv.sessionDate,
      startTime: pv.startTime,
      endTime: pv.endTime,
      location: pv.location,
      chairpersonName: pv.chairpersonName,
      secretaryName: pv.secretaryName,
      quorumReached: pv.quorumReached,
      participants:
        pv.participants.length > 0 ? structuredClone(pv.participants) : [],
      openingStatement: pv.openingStatement,
      agendaItems:
        pv.agendaItems.length > 0
          ? structuredClone(pv.agendaItems)
          : [
              {
                id: `pva-${Date.now()}`,
                topic: '',
                discussionSummary: '',
                decisionAdopted: '',
                voteResult: '',
              },
            ],
      resolutionsSummary: pv.resolutionsSummary,
      actionItems: structuredClone(pv.actionItems),
      attachmentsNote: pv.attachmentsNote || '',
    });
    setPreviewPv(null);
    setActiveTab('editor');
    setError(null);
    setFeedback(null);
  }

  function handleAddDirectoryParticipant() {
    if (!selectedDirectoryUserId) return;
    const u = directoryUsers.find((item) => item.userId === selectedDirectoryUserId);
    if (!u) return;
    const alreadyAdded = draft.participants.some(
      (p) => p.name.toLowerCase() === u.name.toLowerCase(),
    );
    if (alreadyAdded) {
      setFeedback(`${u.name} figure déjà sur la feuille de présence.`);
      return;
    }
    setDraft((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        {
          id: `pvp-${Date.now()}`,
          name: u.name,
          roleOrTitle: u.jobTitle,
          organization: u.department,
          presence: 'PRESENT',
          signed: false,
        },
      ],
    }));
    setSelectedDirectoryUserId('');
  }

  function handleAddManualParticipant() {
    setDraft((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        {
          id: `pvp-${Date.now()}`,
          name: '',
          roleOrTitle: 'Participant',
          organization: '',
          presence: 'PRESENT',
          signed: false,
        },
      ],
    }));
  }

  function handleAddAgendaItem() {
    setDraft((prev) => ({
      ...prev,
      agendaItems: [
        ...prev.agendaItems,
        {
          id: `pva-${Date.now()}`,
          topic: `${prev.agendaItems.length + 1}. `,
          discussionSummary: '',
          decisionAdopted: '',
          voteResult: '',
        },
      ],
    }));
  }

  function handleAddActionItem() {
    setDraft((prev) => ({
      ...prev,
      actionItems: [
        ...prev.actionItems,
        {
          id: `pvact-${Date.now()}`,
          action: '',
          ownerName: prev.secretaryName || session.name,
          dueDate: prev.sessionDate || getTodayIso(),
          priority: 'NORMALE',
          done: false,
        },
      ],
    }));
  }

  async function handleSavePv(targetStatus: PvStatus) {
    if (!draft.title.trim()) {
      setError('Veuillez saisir l’intitulé du procès-verbal.');
      return;
    }
    if (
      (targetStatus === 'EN_LECTURE' || targetStatus === 'VALIDE_SIGNE') &&
      !draft.agendaItems.some((a) => a.topic.trim() || a.decisionAdopted.trim())
    ) {
      setError('Ajoutez au moins un point à l’ordre du jour ou une décision avant soumission.');
      return;
    }

    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const payloadBody = {
        type: draft.type,
        title: draft.title.trim(),
        department: draft.department.trim(),
        sessionDate: draft.sessionDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
        location: draft.location.trim(),
        chairpersonName: draft.chairpersonName.trim(),
        secretaryName: draft.secretaryName.trim(),
        quorumReached: draft.quorumReached,
        participants: draft.participants.filter((p) => p.name.trim()),
        openingStatement: draft.openingStatement.trim(),
        agendaItems: draft.agendaItems.filter(
          (a) => a.topic.trim() || a.discussionSummary.trim() || a.decisionAdopted.trim(),
        ),
        resolutionsSummary: draft.resolutionsSummary.trim(),
        actionItems: draft.actionItems.filter((a) => a.action.trim()),
        attachmentsNote: draft.attachmentsNote.trim() || undefined,
        targetStatus,
      };

      const url = draft.editingId ? `/api/pv/${draft.editingId}` : '/api/pv';
      const method = draft.editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify(payloadBody),
      });
      const json = (await res.json()) as PvOverviewPayload & {
        record?: PvRecord;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Enregistrement impossible.');

      setData(json);
      setActiveTab('list');
      setFeedback(
        targetStatus === 'VALIDE_SIGNE'
          ? `Procès-verbal ${json.record?.reference || ''} validé et signé.`
          : targetStatus === 'EN_LECTURE'
            ? `Procès-verbal ${json.record?.reference || ''} transmis pour relecture.`
            : `Brouillon ${json.record?.reference || ''} enregistré.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusAction(
    pvId: string,
    action: 'SUBMIT' | 'VALIDATE' | 'RETURN_DRAFT' | 'ARCHIVE',
  ) {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pv/${pvId}/status`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as PvOverviewPayload & {
        record?: PvRecord;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Changement de statut impossible.');
      setData(json);
      if (previewPv && json.record && previewPv.id === json.record.id) {
        setPreviewPv(json.record);
      }
      setFeedback(
        action === 'VALIDATE'
          ? `PV ${json.record?.reference || ''} validé et signé officiellement.`
          : action === 'SUBMIT'
            ? `PV ${json.record?.reference || ''} envoyé pour relecture.`
            : action === 'ARCHIVE'
              ? `PV ${json.record?.reference || ''} archivé.`
              : `PV ${json.record?.reference || ''} remis en brouillon.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicatePv(pvId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/pv/${pvId}/duplicate`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
      });
      const json = (await res.json()) as PvOverviewPayload & {
        record?: PvRecord;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Duplication impossible.');
      setData(json);
      setFeedback(`PV dupliqué sous la référence ${json.record?.reference || ''}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la duplication.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePv(pvId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/pv/${pvId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const json = (await res.json()) as PvOverviewPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Suppression impossible.');
      setData(json);
      setConfirmDeleteId(null);
      if (previewPv?.id === pvId) setPreviewPv(null);
      setFeedback('Procès-verbal supprimé.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la suppression.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportDraftPdf() {
    const tempRecord: PvRecord = {
      id: draft.editingId || 'pv-preview',
      reference: draft.editingId
        ? data?.records.find((r) => r.id === draft.editingId)?.reference || 'PV-BROUILLON'
        : 'PV-BROUILLON',
      type: draft.type,
      status: 'BROUILLON',
      title: draft.title.trim() || 'Procès-Verbal sans titre',
      organizationId: session.organizationId,
      department: draft.department.trim() || 'Direction Générale',
      authorUserId: session.userId,
      authorName: session.name,
      authorJobTitle: session.role,
      chairpersonName: draft.chairpersonName.trim() || session.name,
      secretaryName: draft.secretaryName.trim() || session.name,
      sessionDate: draft.sessionDate || getTodayIso(),
      startTime: draft.startTime || '09:00',
      endTime: draft.endTime || '11:00',
      location: draft.location.trim() || 'Dakar',
      quorumReached: draft.quorumReached,
      participants: draft.participants.filter((p) => p.name.trim()),
      openingStatement: draft.openingStatement.trim(),
      agendaItems: draft.agendaItems.filter(
        (a) => a.topic.trim() || a.discussionSummary.trim() || a.decisionAdopted.trim(),
      ),
      resolutionsSummary: draft.resolutionsSummary.trim(),
      actionItems: draft.actionItems.filter((a) => a.action.trim()),
      attachmentsNote: draft.attachmentsNote.trim() || undefined,
      completenessPct: draftStats.pct,
      wordCount: draftStats.words,
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const file = exportPvPdf(tempRecord, organization?.name || session.organizationName);
    setFeedback(`PDF exporté : ${file}`);
  }

  const orgName = organization?.name || session.organizationName || 'Teranga Prestige Digital';
  const stats = data?.stats || { total: 0, drafts: 0, inReview: 0, validated: 0, openActions: 0 };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 shrink-0">
            <ScrollText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                Rédacteur de Procès-Verbaux (PV)
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {data?.actorRoleGroup === 'DIRECTION'
                  ? 'Visa Direction'
                  : data?.actorRoleGroup === 'MANAGER'
                    ? 'Visa Manager'
                    : 'Rédacteur'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {session.name} · {orgName} · Bureau Numérique
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleStartNewPv('PV_REUNION')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Rédiger un PV
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            Modèles ({templates.length})
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total PV</span>
            <ScrollText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.drafts} brouillon(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>En relecture</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.inReview}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Attente visa / signature
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Validés &amp; Signés</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.validated}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Actes authentifiés
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Actions ouvertes</span>
            <CheckSquare className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.openActions}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Suivi des résolutions
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'list'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Registre des PV ({data?.records.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'editor'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {draft.editingId ? 'Édition du PV' : 'Rédacteur de PV'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'templates'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Modèles de PV ({templates.length})
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="p-1 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: REGISTRE DES PV */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par référence, intitulé, président, lieu..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | PvType)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">Tous les types de PV</option>
                {(Object.keys(PV_TYPE_META) as PvType[]).map((t) => (
                  <option key={t} value={t}>
                    {PV_TYPE_META[t].label}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PvStatus)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">Tous les statuts</option>
                {(Object.keys(PV_STATUS_META) as PvStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {PV_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && !data ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
              Chargement du registre des procès-verbaux...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Aucun procès-verbal ne correspond aux critères sélectionnés.
              </p>
              <button
                type="button"
                onClick={() => handleStartNewPv('PV_REUNION')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Rédiger un nouveau PV
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRecords.map((pv) => {
                const typeMeta = PV_TYPE_META[pv.type];
                const statusMeta = PV_STATUS_META[pv.status];
                const canEditThis =
                  pv.status !== 'ARCHIVE' &&
                  (pv.authorUserId === session.userId || canValidate);
                const canDeleteThis =
                  (pv.authorUserId === session.userId || data?.actorRoleGroup === 'DIRECTION') &&
                  (pv.status !== 'VALIDE_SIGNE' || data?.actorRoleGroup === 'DIRECTION');

                return (
                  <div
                    key={pv.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {pv.reference}
                          </span>
                          <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${typeMeta.badgeClass}`}>
                            {typeMeta.shortLabel}
                          </span>
                          <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${statusMeta.className}`}>
                            {statusMeta.label}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Complétude {pv.completenessPct}%
                          </span>
                        </div>

                        <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                          {pv.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5" />
                            {pv.sessionDate} ({pv.startTime}–{pv.endTime})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {pv.location}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5" />
                            {pv.participants.length} participant(s) ·{' '}
                            {pv.quorumReached ? 'Quorum atteint' : 'Quorum non atteint'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          Présidence : <span className="font-medium">{pv.chairpersonName}</span> ·
                          Secrétariat : <span className="font-medium">{pv.secretaryName}</span> ·
                          {` ${pv.agendaItems.length} point(s) ODJ · ${pv.actionItems.length} action(s)`}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewPv(pv)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Aperçu
                        </button>

                        {canEditThis && (
                          <button
                            type="button"
                            onClick={() => handleEditPv(pv)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {pv.status === 'BROUILLON' ? 'Continuer' : 'Modifier'}
                          </button>
                        )}

                        {pv.status === 'BROUILLON' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleStatusAction(pv.id, 'SUBMIT')}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Soumettre
                          </button>
                        )}

                        {canValidate && pv.status !== 'VALIDE_SIGNE' && pv.status !== 'ARCHIVE' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleStatusAction(pv.id, 'VALIDATE')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Valider &amp; Signer
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            const f = exportPvPdf(pv, orgName);
                            setFeedback(`PDF généré : ${f}`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => setSignaturePvTarget(pv)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <FileSignature className="w-3.5 h-3.5" />
                          SignatureAPI
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDuplicatePv(pv.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Dupliquer
                        </button>

                        {canDeleteThis &&
                          (confirmDeleteId === pv.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleDeletePv(pv.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                              >
                                Confirmer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                              >
                                Annuler
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(pv.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Supprimer
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REDACTEUR DE PV */}
      {activeTab === 'editor' && (
        <div className="space-y-5">
          {/* Completeness & Template Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Complétude du procès-verbal : <span className="tabular-nums">{draftStats.pct}%</span>
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {draftStats.words} mot(s) rédigé(s)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all"
                  style={{ width: `${draftStats.pct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value=""
                onChange={(e) => {
                  const found = templates.find((t) => t.id === e.target.value);
                  if (found) applyTemplate(found, true);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="">Appliquer un modèle...</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.code} — {tpl.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bloc 1: En-tête & Bureau de séance */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1. Identification &amp; Bureau de séance
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Type de Procès-Verbal
                </label>
                <select
                  value={draft.type}
                  onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value as PvType }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(PV_TYPE_META) as PvType[]).map((t) => (
                    <option key={t} value={t}>
                      {PV_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Intitulé du PV *
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex : Comité de Direction Mensuel — Arbitrages Budgétaires T4"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Département / Pôle
                </label>
                <input
                  type="text"
                  value={draft.department}
                  onChange={(e) => setDraft((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date de la séance *
                </label>
                <input
                  type="date"
                  value={draft.sessionDate}
                  onChange={(e) => setDraft((p) => ({ ...p, sessionDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Heure début
                  </label>
                  <input
                    type="time"
                    value={draft.startTime}
                    onChange={(e) => setDraft((p) => ({ ...p, startTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Heure fin
                  </label>
                  <input
                    type="time"
                    value={draft.endTime}
                    onChange={(e) => setDraft((p) => ({ ...p, endTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Lieu / Salle / Lien visio
                </label>
                <input
                  type="text"
                  value={draft.location}
                  onChange={(e) => setDraft((p) => ({ ...p, location: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Président de séance
                </label>
                <input
                  type="text"
                  value={draft.chairpersonName}
                  onChange={(e) => setDraft((p) => ({ ...p, chairpersonName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Secrétaire de séance
                </label>
                <input
                  type="text"
                  value={draft.secretaryName}
                  onChange={(e) => setDraft((p) => ({ ...p, secretaryName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.quorumReached}
                onChange={(e) => setDraft((p) => ({ ...p, quorumReached: e.target.checked }))}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Quorum statutaire atteint (séance apte à délibérer valablement)
            </label>
          </div>

          {/* Bloc 2: Feuille de présence */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                2. Feuille de présence &amp; Émargement ({draft.participants.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {directoryUsers.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedDirectoryUserId}
                      onChange={(e) => setSelectedDirectoryUserId(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                    >
                      <option value="">Depuis l’annuaire interne...</option>
                      {directoryUsers.map((u) => (
                        <option key={u.userId} value={u.userId}>
                          {u.name} — {u.jobTitle}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddDirectoryParticipant}
                      disabled={!selectedDirectoryUserId}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      Ajouter
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleAddManualParticipant}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Ajouter participant
                </button>
              </div>
            </div>

            {draft.participants.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aucun participant enregistré. Ajoutez des membres depuis l’annuaire ou manuellement.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.participants.map((p, idx) => (
                  <div
                    key={p.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                  >
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          participants: prev.participants.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Nom & Prénom"
                      className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="text"
                      value={p.roleOrTitle}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          participants: prev.participants.map((item, i) =>
                            i === idx ? { ...item, roleOrTitle: e.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Fonction / Qualité"
                      className="sm:col-span-3 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="text"
                      value={p.organization || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          participants: prev.participants.map((item, i) =>
                            i === idx ? { ...item, organization: e.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Service / Organisme"
                      className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <select
                      value={p.presence}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          participants: prev.participants.map((item, i) =>
                            i === idx
                              ? { ...item, presence: e.target.value as PvPresenceStatus }
                              : item,
                          ),
                        }))
                      }
                      className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      {(Object.keys(PRESENCE_LABELS) as PvPresenceStatus[]).map((pr) => (
                        <option key={pr} value={pr}>
                          {PRESENCE_LABELS[pr]}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-2 flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.signed}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              participants: prev.participants.map((item, i) =>
                                i === idx ? { ...item, signed: e.target.checked } : item,
                              ),
                            }))
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        Émargé
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            participants: prev.participants.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Retirer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bloc 3: Ouverture & Ordre du jour / Délibérations */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              3. Ouverture de séance &amp; Délibérations
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Ouverture de séance &amp; constat du quorum
              </label>
              <textarea
                rows={3}
                value={draft.openingStatement}
                onChange={(e) => setDraft((p) => ({ ...p, openingStatement: e.target.value }))}
                placeholder="Ex : La séance est ouverte à 09h30 sous la présidence de..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Points à l’ordre du jour &amp; Résolutions ({draft.agendaItems.length})
              </span>
              <button
                type="button"
                onClick={handleAddAgendaItem}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter un point
              </button>
            </div>

            <div className="space-y-3">
              {draft.agendaItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={item.topic}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          agendaItems: prev.agendaItems.map((ag, i) =>
                            i === idx ? { ...ag, topic: e.target.value } : ag,
                          ),
                        }))
                      }
                      placeholder={`Point ${idx + 1} à l’ordre du jour`}
                      className="flex-1 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={item.voteResult || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          agendaItems: prev.agendaItems.map((ag, i) =>
                            i === idx ? { ...ag, voteResult: e.target.value } : ag,
                          ),
                        }))
                      }
                      placeholder="Vote / Consensus (optionnel)"
                      className="w-48 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    {draft.agendaItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            agendaItems: prev.agendaItems.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Supprimer ce point"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Synthèse des échanges / Constats
                      </label>
                      <textarea
                        rows={3}
                        value={item.discussionSummary}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            agendaItems: prev.agendaItems.map((ag, i) =>
                              i === idx ? { ...ag, discussionSummary: e.target.value } : ag,
                            ),
                          }))
                        }
                        placeholder="Résumé factuel des présentations, interventions et arguments..."
                        className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Décision / Résolution adoptée
                      </label>
                      <textarea
                        rows={3}
                        value={item.decisionAdopted}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            agendaItems: prev.agendaItems.map((ag, i) =>
                              i === idx ? { ...ag, decisionAdopted: e.target.value } : ag,
                            ),
                          }))
                        }
                        placeholder="Décision formelle actée par la séance..."
                        className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bloc 4: Plan d'actions post-PV */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                4. Plan d’actions &amp; Décisions à suivre ({draft.actionItems.length})
              </h3>
              <button
                type="button"
                onClick={handleAddActionItem}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter une action
              </button>
            </div>

            {draft.actionItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aucune action de suivi ajoutée pour le moment.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.actionItems.map((act, idx) => (
                  <div
                    key={act.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <input
                      type="text"
                      value={act.action}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          actionItems: prev.actionItems.map((it, i) =>
                            i === idx ? { ...it, action: e.target.value } : it,
                          ),
                        }))
                      }
                      placeholder="Libellé de l’action à exécuter"
                      className="sm:col-span-5 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="text"
                      value={act.ownerName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          actionItems: prev.actionItems.map((it, i) =>
                            i === idx ? { ...it, ownerName: e.target.value } : it,
                          ),
                        }))
                      }
                      placeholder="Responsable"
                      className="sm:col-span-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="date"
                      value={act.dueDate}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          actionItems: prev.actionItems.map((it, i) =>
                            i === idx ? { ...it, dueDate: e.target.value } : it,
                          ),
                        }))
                      }
                      className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                    />
                    <select
                      value={act.priority}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          actionItems: prev.actionItems.map((it, i) =>
                            i === idx
                              ? { ...it, priority: e.target.value as PvActionFollowUp['priority'] }
                              : it,
                          ),
                        }))
                      }
                      className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="NORMALE">Normale</option>
                      <option value="HAUTE">Haute</option>
                      <option value="URGENTE">Urgente</option>
                    </select>
                    <div className="sm:col-span-1 flex items-center justify-end gap-1.5">
                      <input
                        type="checkbox"
                        checked={act.done}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            actionItems: prev.actionItems.map((it, i) =>
                              i === idx ? { ...it, done: e.target.checked } : it,
                            ),
                          }))
                        }
                        title="Marquer clôturée"
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            actionItems: prev.actionItems.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bloc 5: Synthèse de clôture & Annexes */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              5. Synthèse de clôture &amp; Pièces annexées
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Clôture de séance &amp; prochain rendez-vous
              </label>
              <textarea
                rows={3}
                value={draft.resolutionsSummary}
                onChange={(e) => setDraft((p) => ({ ...p, resolutionsSummary: e.target.value }))}
                placeholder="Ex : L’ordre du jour étant épuisé, la séance est levée à 11h45..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Pièces annexées / Références documentaires
              </label>
              <input
                type="text"
                value={draft.attachmentsNote}
                onChange={(e) => setDraft((p) => ({ ...p, attachmentsNote: e.target.value }))}
                placeholder="Ex : Feuille_Emargement.pdf, Rapport_Financier_T4.xlsx"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              Retour au registre
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDraftPdf}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter PDF
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePv('BROUILLON')}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Enregistrer brouillon
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePv('EN_LECTURE')}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Soumettre pour relecture
              </button>
              {canValidate && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePv('VALIDE_SIGNE')}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Valider &amp; Signer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MODELES DE PV */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => {
            const meta = PV_TYPE_META[tpl.type];
            return (
              <div
                key={tpl.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                      {tpl.code}
                    </span>
                    <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${meta.badgeClass}`}>
                      {meta.shortLabel}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tpl.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {tpl.description}
                  </p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Points types à l’ordre du jour :
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {tpl.suggestedAgenda.map((item, idx) => (
                        <li key={idx}>• {item.topic}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => applyTemplate(tpl, false)}
                  className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Utiliser ce modèle
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewPv && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
            {/* Modal Header */}
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                    {previewPv.reference}
                  </span>
                  <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${PV_TYPE_META[previewPv.type].badgeClass}`}>
                    {PV_TYPE_META[previewPv.type].label}
                  </span>
                  <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${PV_STATUS_META[previewPv.status].className}`}>
                    {PV_STATUS_META[previewPv.status].label}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {previewPv.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setPreviewPv(null)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 space-y-5 text-xs text-slate-700 dark:text-slate-300">
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Date &amp; Horaire</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {previewPv.sessionDate} ({previewPv.startTime} – {previewPv.endTime})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Lieu / Salle</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewPv.location}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Département &amp; Quorum</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewPv.department} · {previewPv.quorumReached ? 'Quorum atteint' : 'Quorum non atteint'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Président de séance</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewPv.chairpersonName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Secrétaire de séance</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewPv.secretaryName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Visa Direction</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewPv.validatedByName || 'En attente de validation'}
                  </span>
                </div>
              </div>

              {/* Feuille de présence */}
              {previewPv.participants.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Feuille de présence ({previewPv.participants.length})
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Nom &amp; Prénom</th>
                          <th className="px-3 py-2 font-semibold">Fonction / Structure</th>
                          <th className="px-3 py-2 font-semibold">Présence</th>
                          <th className="px-3 py-2 font-semibold">Émargement</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewPv.participants.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                              {p.name}
                            </td>
                            <td className="px-3 py-2">
                              {p.roleOrTitle}
                              {p.organization ? ` · ${p.organization}` : ''}
                            </td>
                            <td className="px-3 py-2">{PRESENCE_LABELS[p.presence]}</td>
                            <td className="px-3 py-2">
                              {p.signed ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  Signé
                                </span>
                              ) : (
                                <span className="text-slate-400">Non signé</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Opening */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                  Ouverture de séance
                </h4>
                <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 leading-relaxed">
                  {previewPv.openingStatement || 'Non renseignée.'}
                </div>
              </div>

              {/* Agenda */}
              {previewPv.agendaItems.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Ordre du jour &amp; Résolutions
                  </h4>
                  <div className="space-y-2.5">
                    {previewPv.agendaItems.map((ag) => (
                      <div
                        key={ag.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {ag.topic}
                          </span>
                          {ag.voteResult && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                              {ag.voteResult}
                            </span>
                          )}
                        </div>
                        {ag.discussionSummary && (
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            <span className="font-semibold">Échanges :</span> {ag.discussionSummary}
                          </p>
                        )}
                        {ag.decisionAdopted && (
                          <p className="text-emerald-700 dark:text-emerald-300 leading-relaxed">
                            <span className="font-semibold">Décision :</span> {ag.decisionAdopted}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Plan */}
              {previewPv.actionItems.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Plan d’actions post-PV
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Action</th>
                          <th className="px-3 py-2 font-semibold">Responsable</th>
                          <th className="px-3 py-2 font-semibold">Échéance</th>
                          <th className="px-3 py-2 font-semibold">Priorité</th>
                          <th className="px-3 py-2 font-semibold">État</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewPv.actionItems.map((act) => (
                          <tr key={act.id}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                              {act.action}
                            </td>
                            <td className="px-3 py-2">{act.ownerName}</td>
                            <td className="px-3 py-2 tabular-nums">{act.dueDate}</td>
                            <td className="px-3 py-2">{act.priority}</td>
                            <td className="px-3 py-2">
                              {act.done ? 'Clôturée' : 'À exécuter'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Closing */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                  Synthèse de clôture
                </h4>
                <p className="leading-relaxed">
                  {previewPv.resolutionsSummary || 'Non renseignée.'}
                </p>
                {previewPv.attachmentsNote && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pièces annexées : {previewPv.attachmentsNote}
                  </p>
                )}
              </div>

              {/* History */}
              {previewPv.history.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Historique &amp; Traçabilité
                  </h4>
                  <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {previewPv.history.map((h) => (
                      <li key={h.id}>
                        • <span className="font-semibold text-slate-700 dark:text-slate-200">{h.label}</span> —{' '}
                        {h.actorName} ({new Date(h.timestamp).toLocaleString('fr-FR')})
                        {h.note ? ` · ${h.note}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="sticky bottom-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {previewPv.status !== 'ARCHIVE' &&
                  (previewPv.authorUserId === session.userId || canValidate) && (
                    <button
                      type="button"
                      onClick={() => handleEditPv(previewPv)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Modifier
                    </button>
                  )}

                {previewPv.status === 'EN_LECTURE' &&
                  (canValidate || previewPv.authorUserId === session.userId) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewPv.id, 'RETURN_DRAFT')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Remettre en brouillon
                    </button>
                  )}

                {previewPv.status === 'VALIDE_SIGNE' &&
                  (data?.actorRoleGroup === 'DIRECTION' ||
                    previewPv.authorUserId === session.userId) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewPv.id, 'ARCHIVE')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Archiver
                    </button>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canValidate &&
                  previewPv.status !== 'VALIDE_SIGNE' &&
                  previewPv.status !== 'ARCHIVE' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewPv.id, 'VALIDATE')}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Valider &amp; Signer
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setSignaturePvTarget(previewPv)}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  SignatureAPI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const f = exportPvPdf(previewPv, orgName);
                    setFeedback(`PDF généré : ${f}`);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exporter PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <SignatureApiModal
        open={Boolean(signaturePvTarget)}
        space={session.space}
        onClose={() => setSignaturePvTarget(null)}
        sourceType="PV"
        sourceId={signaturePvTarget?.id}
        sourceRef={signaturePvTarget?.reference}
        defaultTitle={signaturePvTarget ? signaturePvTarget.title : ''}
        defaultRecipients={
          signaturePvTarget
            ? ([
                signaturePvTarget.chairpersonName
                  ? { name: signaturePvTarget.chairpersonName, email: '', type: 'signer' }
                  : null,
                signaturePvTarget.secretaryName &&
                signaturePvTarget.secretaryName !== signaturePvTarget.chairpersonName
                  ? { name: signaturePvTarget.secretaryName, email: '', type: 'signer' }
                  : null,
              ].filter(Boolean) as SignatureRecipientDraft[])
            : undefined
        }
        preloadedPdf={
          signaturePvTarget
            ? () => Promise.resolve(generatePvPdfBase64(signaturePvTarget, orgName))
            : undefined
        }
        onCreated={(env) => {
          setFeedback(`PV transmis pour signature via SignatureAPI (« ${env.title} »).`);
        }}
      />
    </div>
  );
};
