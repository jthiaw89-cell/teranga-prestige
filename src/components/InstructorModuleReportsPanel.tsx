import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Layers,
  ListChecks,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { exportInstructorModuleReportPdf } from '../lib/reportPdfExport';
import type {
  CourseOrganizationSession,
  InstructorCourse,
  InstructorModuleReport,
  InstructorModuleReportActionItem,
  InstructorModuleReportStatus,
  InstructorProfile,
  TrainingModality,
} from '../types';

export interface ModuleReportDraftLaunchRequest {
  courseId?: string;
  moduleId?: string;
  sessionId?: string;
  nonce: number;
}

interface Props {
  instructor: InstructorProfile;
  courses: InstructorCourse[];
  sessions: CourseOrganizationSession[];
  reports: InstructorModuleReport[];
  authHeaders: Record<string, string>;
  initialDraftRequest: ModuleReportDraftLaunchRequest | null;
  onDraftRequestConsumed: () => void;
  onReportsChange: React.Dispatch<React.SetStateAction<InstructorModuleReport[]>>;
  onNotify: (msg: string) => void;
}

interface DraftState {
  editingId: string | null;
  courseId: string;
  moduleId: string;
  sessionId: string;
  clientOrCohortLabel: string;
  title: string;
  moduleEndDate: string;
  modality: TrainingModality;
  durationDeliveredHours: number;
  enrolledCount: number;
  presentCount: number;
  completionRatePct: number;
  averageEvaluationPct: number;
  pedagogicalSummary: string;
  acquiredSkillsAndStrengths: string;
  difficultiesAndBlockers: string;
  assessmentsAndExercises: string;
  recommendationsNextModule: string;
  actionItems: InstructorModuleReportActionItem[];
}

const STATUS_META: Record<
  InstructorModuleReportStatus,
  { label: string; className: string }
> = {
  BROUILLON: {
    label: 'Brouillon',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  FINALISE: {
    label: 'Finalisé',
    className:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  },
  SOUMIS_RESPONSABLE: {
    label: 'Transmis au Resp. Formation',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
};

const MODALITY_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: 'En ligne',
  HYBRIDE: 'Hybride',
  PRESENTIEL: 'Présentiel',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeDraftCompleteness(d: DraftState): { pct: number; words: number } {
  const checks = [
    Boolean(d.title.trim()),
    Boolean(d.moduleEndDate.trim()),
    Boolean(d.pedagogicalSummary.trim().length >= 20),
    Boolean(d.acquiredSkillsAndStrengths.trim().length >= 15),
    Boolean(d.difficultiesAndBlockers.trim().length >= 10),
    Boolean(d.assessmentsAndExercises.trim().length >= 15),
    Boolean(d.recommendationsNextModule.trim().length >= 15),
    Boolean(d.actionItems.some((a) => a.label.trim().length > 0)),
  ];
  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const full = [
    d.title,
    d.pedagogicalSummary,
    d.acquiredSkillsAndStrengths,
    d.difficultiesAndBlockers,
    d.assessmentsAndExercises,
    d.recommendationsNextModule,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  return { pct, words: full ? full.split(/\s+/).filter(Boolean).length : 0 };
}

export const InstructorModuleReportsPanel: React.FC<Props> = ({
  instructor,
  courses,
  sessions,
  reports,
  authHeaders,
  initialDraftRequest,
  onDraftRequestConsumed,
  onReportsChange,
  onNotify,
}) => {
  const [subView, setSubView] = useState<'list' | 'editor'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<InstructorModuleReportStatus | 'ALL'>('ALL');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewReport, setPreviewReport] = useState<InstructorModuleReport | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const buildDraftForTarget = useCallback(
    (courseId?: string, moduleId?: string, sessionId?: string): DraftState => {
      const targetSession = sessionId
        ? sessions.find((s) => s.id === sessionId)
        : undefined;
      const targetCourse =
        courses.find((c) => c.id === (courseId || targetSession?.courseId)) || courses[0];
      const chapterIdx = targetCourse
        ? Math.max(
            0,
            targetCourse.chapters.findIndex(
              (ch) => ch.id === (moduleId || targetSession?.chapterId),
            ),
          )
        : 0;
      const targetChapter = targetCourse?.chapters[chapterIdx] || targetCourse?.chapters[0];
      const autoSession =
        targetSession ||
        sessions.find(
          (s) =>
            s.courseId === targetCourse?.id &&
            (!targetChapter || s.chapterId === targetChapter.id),
        );

      const enrolled =
        autoSession?.enrolledCount ?? targetCourse?.enrolledCount ?? 12;
      const endDate = autoSession?.sessionDate || todayIso();
      const totalMinutes = targetChapter
        ? targetChapter.lessons.reduce((sum, l) => sum + (l.durationMinutes || 0), 0)
        : 180;
      const deliveredHours = Math.max(1, Math.round((totalMinutes / 60) * 10) / 10);

      return {
        editingId: null,
        courseId: targetCourse?.id || '',
        moduleId: targetChapter?.id || '',
        sessionId: autoSession?.id || '',
        clientOrCohortLabel: autoSession?.cohortName || 'Cohorte active',
        title: targetChapter
          ? `Rapport de fin de Module ${chapterIdx + 1} — ${targetChapter.title}`
          : 'Rapport de fin de module',
        moduleEndDate: endDate,
        modality: autoSession?.modality || targetCourse?.modality || 'EN_LIGNE',
        durationDeliveredHours: deliveredHours,
        enrolledCount: enrolled,
        presentCount: enrolled,
        completionRatePct: 90,
        averageEvaluationPct: 84,
        pedagogicalSummary: '',
        acquiredSkillsAndStrengths: '',
        difficultiesAndBlockers: '',
        assessmentsAndExercises: '',
        recommendationsNextModule: '',
        actionItems: [
          {
            id: `act-${Date.now()}`,
            label: '',
            owner: instructor.name,
            dueDate: endDate,
            done: false,
          },
        ],
      };
    },
    [courses, sessions, instructor.name],
  );

  const [draft, setDraft] = useState<DraftState>(() => buildDraftForTarget());

  const openReportInEditor = useCallback((r: InstructorModuleReport) => {
    setFormError(null);
    setDraft({
      editingId: r.id,
      courseId: r.courseId,
      moduleId: r.moduleId,
      sessionId: r.sessionId || '',
      clientOrCohortLabel: r.clientOrCohortLabel || r.sessionCohortName || '',
      title: r.title,
      moduleEndDate: r.moduleEndDate,
      modality: r.modality,
      durationDeliveredHours: r.durationDeliveredHours,
      enrolledCount: r.enrolledCount,
      presentCount: r.presentCount,
      completionRatePct: r.completionRatePct,
      averageEvaluationPct: r.averageEvaluationPct,
      pedagogicalSummary: r.pedagogicalSummary,
      acquiredSkillsAndStrengths: r.acquiredSkillsAndStrengths,
      difficultiesAndBlockers: r.difficultiesAndBlockers,
      assessmentsAndExercises: r.assessmentsAndExercises,
      recommendationsNextModule: r.recommendationsNextModule,
      actionItems:
        r.actionItems.length > 0
          ? r.actionItems
          : [
              {
                id: `act-${Date.now()}`,
                label: '',
                owner: r.instructorName,
                dueDate: r.moduleEndDate,
                done: false,
              },
            ],
    });
    setSubView('editor');
  }, []);

  // Respond to quick-launch requests from courses/chapters/sessions tabs
  useEffect(() => {
    if (!initialDraftRequest) return;
    const { courseId, moduleId, sessionId } = initialDraftRequest;
    const existing = reports.find(
      (r) =>
        (!courseId || r.courseId === courseId) &&
        (!moduleId || r.moduleId === moduleId) &&
        (!sessionId || r.sessionId === sessionId || !r.sessionId),
    );
    if (existing) {
      openReportInEditor(existing);
    } else {
      setFormError(null);
      setDraft(buildDraftForTarget(courseId, moduleId, sessionId));
      setSubView('editor');
    }
    onDraftRequestConsumed();
  }, [
    initialDraftRequest,
    reports,
    buildDraftForTarget,
    openReportInEditor,
    onDraftRequestConsumed,
  ]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === draft.courseId) || courses[0] || null,
    [courses, draft.courseId],
  );

  const selectedChapterIdx = useMemo(() => {
    if (!selectedCourse) return 0;
    const idx = selectedCourse.chapters.findIndex((ch) => ch.id === draft.moduleId);
    return idx >= 0 ? idx : 0;
  }, [selectedCourse, draft.moduleId]);

  const selectedChapter = useMemo(
    () => selectedCourse?.chapters[selectedChapterIdx] || null,
    [selectedCourse, selectedChapterIdx],
  );

  const matchingSessions = useMemo(
    () => sessions.filter((s) => s.courseId === draft.courseId),
    [sessions, draft.courseId],
  );

  const draftStats = useMemo(() => computeDraftCompleteness(draft), [draft]);

  const kpis = useMemo(() => {
    const total = reports.length;
    const submitted = reports.filter((r) => r.status === 'SOUMIS_RESPONSABLE').length;
    const drafts = reports.filter((r) => r.status === 'BROUILLON').length;
    const finalized = reports.filter((r) => r.status === 'FINALISE').length;
    const avgAttendancePct =
      total > 0
        ? Math.round(
            reports.reduce(
              (sum, r) =>
                sum + (r.enrolledCount > 0 ? (r.presentCount / r.enrolledCount) * 100 : 100),
              0,
            ) / total,
          )
        : 0;
    const avgCompletionPct =
      total > 0
        ? Math.round(reports.reduce((sum, r) => sum + r.completionRatePct, 0) / total)
        : 0;
    return { total, submitted, drafts, finalized, avgAttendancePct, avgCompletionPct };
  }, [reports]);

  // Modules across instructor courses that do not have a report yet
  const modulesWithoutReport = useMemo(() => {
    const reportedKeys = new Set(reports.map((r) => `${r.courseId}::${r.moduleId}`));
    const items: Array<{
      course: InstructorCourse;
      chapterId: string;
      chapterTitle: string;
      moduleOrder: number;
      lessonsCount: number;
    }> = [];
    for (const course of courses) {
      course.chapters.forEach((ch, idx) => {
        if (!reportedKeys.has(`${course.id}::${ch.id}`)) {
          items.push({
            course,
            chapterId: ch.id,
            chapterTitle: ch.title,
            moduleOrder: idx + 1,
            lessonsCount: ch.lessons.length,
          });
        }
      });
    }
    return items;
  }, [courses, reports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      const matchSearch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.courseTitle.toLowerCase().includes(q) ||
        r.moduleTitle.toLowerCase().includes(q) ||
        (r.clientOrCohortLabel || '').toLowerCase().includes(q);
      const matchCourse = courseFilter === 'ALL' || r.courseId === courseFilter;
      const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
      return matchSearch && matchCourse && matchStatus;
    });
  }, [reports, searchQuery, courseFilter, statusFilter]);

  function handleCourseSelectChange(nextCourseId: string) {
    const c = courses.find((x) => x.id === nextCourseId);
    const firstCh = c?.chapters[0];
    const matchingSess = sessions.find(
      (s) => s.courseId === nextCourseId && (!firstCh || s.chapterId === firstCh.id),
    );
    const totalMinutes = firstCh
      ? firstCh.lessons.reduce((sum, l) => sum + (l.durationMinutes || 0), 0)
      : 180;
    const hours = Math.max(1, Math.round((totalMinutes / 60) * 10) / 10);
    const enrolled = matchingSess?.enrolledCount ?? c?.enrolledCount ?? 12;

    setDraft((prev) => ({
      ...prev,
      courseId: nextCourseId,
      moduleId: firstCh?.id || '',
      sessionId: matchingSess?.id || '',
      clientOrCohortLabel: matchingSess?.cohortName || prev.clientOrCohortLabel,
      modality: matchingSess?.modality || c?.modality || prev.modality,
      durationDeliveredHours: hours,
      enrolledCount: enrolled,
      presentCount: Math.min(prev.presentCount || enrolled, enrolled),
      title: firstCh
        ? `Rapport de fin de Module 1 — ${firstCh.title}`
        : prev.title,
    }));
  }

  function handleModuleSelectChange(nextModuleId: string) {
    if (!selectedCourse) return;
    const idx = selectedCourse.chapters.findIndex((ch) => ch.id === nextModuleId);
    const ch = selectedCourse.chapters[idx];
    const matchingSess = sessions.find(
      (s) => s.courseId === selectedCourse.id && s.chapterId === nextModuleId,
    );
    const totalMinutes = ch
      ? ch.lessons.reduce((sum, l) => sum + (l.durationMinutes || 0), 0)
      : 180;
    const hours = Math.max(1, Math.round((totalMinutes / 60) * 10) / 10);

    setDraft((prev) => ({
      ...prev,
      moduleId: nextModuleId,
      sessionId: matchingSess?.id || prev.sessionId,
      clientOrCohortLabel: matchingSess?.cohortName || prev.clientOrCohortLabel,
      durationDeliveredHours: hours,
      title: ch
        ? `Rapport de fin de Module ${idx >= 0 ? idx + 1 : 1} — ${ch.title}`
        : prev.title,
    }));
  }

  function handleSessionSelectChange(nextSessionId: string) {
    const sess = sessions.find((s) => s.id === nextSessionId);
    if (!sess) {
      setDraft((prev) => ({ ...prev, sessionId: '' }));
      return;
    }
    setDraft((prev) => ({
      ...prev,
      sessionId: sess.id,
      clientOrCohortLabel: sess.cohortName,
      modality: sess.modality,
      moduleEndDate: sess.sessionDate || prev.moduleEndDate,
      enrolledCount: sess.enrolledCount || prev.enrolledCount,
      presentCount: Math.min(prev.presentCount || sess.enrolledCount, sess.enrolledCount || prev.enrolledCount),
      moduleId: sess.chapterId || prev.moduleId,
    }));
  }

  function handleApplyPedagogicalTemplate() {
    if (!selectedCourse || !selectedChapter) return;
    const lessonNames = selectedChapter.lessons.map((l) => l.title).join(', ');
    const presencePct =
      draft.enrolledCount > 0
        ? Math.round((draft.presentCount / draft.enrolledCount) * 100)
        : 100;

    setDraft((prev) => ({
      ...prev,
      pedagogicalSummary:
        prev.pedagogicalSummary.trim() ||
        `Le Module ${selectedChapterIdx + 1} (« ${selectedChapter.title} ») du programme « ${selectedCourse.title} » s’est achevé le ${prev.moduleEndDate} en modalité ${MODALITY_LABELS[prev.modality]} (${prev.durationDeliveredHours}h dispensées). La participation a atteint ${prev.presentCount}/${prev.enrolledCount} apprenants (${presencePct}%). ${selectedChapter.description ? `Objectif central traité : ${selectedChapter.description}` : ''}`,
      acquiredSkillsAndStrengths:
        prev.acquiredSkillsAndStrengths.trim() ||
        `Les participants ont validé les notions clés abordées dans les séquences (${lessonNames || 'supports du module'}). Forte implication collective lors des phases d’échanges et de mise en situation.`,
      difficultiesAndBlockers:
        prev.difficultiesAndBlockers.trim() ||
        'Aucun blocage majeur bloquant la progression du groupe. Quelques points techniques ponctuels nécessitent une fiche de révision synthétique avant le module suivant.',
      assessmentsAndExercises:
        prev.assessmentsAndExercises.trim() ||
        `Évaluation de fin de module complétée avec un score moyen de ${prev.averageEvaluationPct}% et revue pratique des livrables attendus sur la base des ressources du chapitre.`,
      recommendationsNextModule:
        prev.recommendationsNextModule.trim() ||
        `Pour le module suivant, transmettre les supports préparatoires 48h à l’avance et prévoir un rappel introductif de 15 minutes sur les acquis du Module ${selectedChapterIdx + 1}.`,
      actionItems: prev.actionItems.some((a) => a.label.trim())
        ? prev.actionItems
        : [
            {
              id: `act-${Date.now()}-1`,
              label: `Partager le corrigé et la synthèse du Module ${selectedChapterIdx + 1} aux apprenants`,
              owner: instructor.name,
              dueDate: prev.moduleEndDate,
              done: false,
            },
            {
              id: `act-${Date.now()}-2`,
              label: 'Vérifier les prérequis et accès avant le démarrage du module suivant',
              owner: instructor.name,
              dueDate: prev.moduleEndDate,
              done: false,
            },
          ],
    }));
    onNotify('Trame pédagogique pré-remplie à partir du module sélectionné.');
  }

  function handleAddActionItem() {
    setDraft((prev) => ({
      ...prev,
      actionItems: [
        ...prev.actionItems,
        {
          id: `act-${Date.now()}`,
          label: '',
          owner: instructor.name,
          dueDate: prev.moduleEndDate || todayIso(),
          done: false,
        },
      ],
    }));
  }

  function handleUpdateActionItem(
    id: string,
    patch: Partial<InstructorModuleReportActionItem>,
  ) {
    setDraft((prev) => ({
      ...prev,
      actionItems: prev.actionItems.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  }

  function handleRemoveActionItem(id: string) {
    setDraft((prev) => ({
      ...prev,
      actionItems: prev.actionItems.filter((item) => item.id !== id),
    }));
  }

  async function handleSaveReport(targetStatus: InstructorModuleReportStatus) {
    setFormError(null);
    if (!draft.courseId || !draft.moduleId) {
      setFormError('Veuillez sélectionner un cours et un module.');
      return;
    }
    if (!draft.title.trim()) {
      setFormError('Veuillez renseigner un intitulé pour ce rapport.');
      return;
    }
    if (
      targetStatus !== 'BROUILLON' &&
      draft.pedagogicalSummary.trim().length < 20
    ) {
      setFormError(
        'Pour finaliser ou transmettre le rapport, renseignez au moins le résumé de déroulement (20 caractères min.).',
      );
      return;
    }

    setSaving(true);
    try {
      const endpoint = draft.editingId
        ? `/api/instructor/module-reports/${draft.editingId}`
        : '/api/instructor/module-reports';
      const method = draft.editingId ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          courseId: draft.courseId,
          moduleId: draft.moduleId,
          sessionId: draft.sessionId || undefined,
          clientOrCohortLabel: draft.clientOrCohortLabel.trim() || undefined,
          title: draft.title.trim(),
          moduleEndDate: draft.moduleEndDate,
          modality: draft.modality,
          durationDeliveredHours: Number(draft.durationDeliveredHours) || 1,
          enrolledCount: Number(draft.enrolledCount) || 0,
          presentCount: Number(draft.presentCount) || 0,
          completionRatePct: Number(draft.completionRatePct) || 0,
          averageEvaluationPct: Number(draft.averageEvaluationPct) || 0,
          pedagogicalSummary: draft.pedagogicalSummary.trim(),
          acquiredSkillsAndStrengths: draft.acquiredSkillsAndStrengths.trim(),
          difficultiesAndBlockers: draft.difficultiesAndBlockers.trim(),
          assessmentsAndExercises: draft.assessmentsAndExercises.trim(),
          recommendationsNextModule: draft.recommendationsNextModule.trim(),
          actionItems: draft.actionItems.filter((a) => a.label.trim()),
          status: targetStatus,
        }),
      });
      const data = (await res.json()) as {
        report?: InstructorModuleReport;
        error?: string;
      };
      if (!res.ok || !data.report) {
        setFormError(data.error || 'Enregistrement du rapport impossible.');
        return;
      }

      const saved = data.report;
      onReportsChange((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        if (exists) return prev.map((r) => (r.id === saved.id ? saved : r));
        return [saved, ...prev];
      });
      setSubView('list');
      onNotify(
        targetStatus === 'SOUMIS_RESPONSABLE'
          ? `Rapport ${saved.reference} finalisé et transmis au Responsable Formation.`
          : targetStatus === 'FINALISE'
          ? `Rapport ${saved.reference} finalisé et archivé dans votre espace.`
          : `Brouillon ${saved.reference} enregistré.`,
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusTransition(
    report: InstructorModuleReport,
    status: InstructorModuleReportStatus,
  ) {
    const res = await fetch(`/api/instructor/module-reports/${report.id}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      report?: InstructorModuleReport;
      error?: string;
    };
    if (!res.ok || !data.report) {
      onNotify(data.error || 'Changement de statut impossible.');
      return;
    }
    const updated = data.report;
    onReportsChange((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    if (previewReport?.id === updated.id) setPreviewReport(updated);
    onNotify(
      status === 'SOUMIS_RESPONSABLE'
        ? `Rapport ${updated.reference} transmis au Responsable Formation.`
        : `Statut mis à jour : ${STATUS_META[status].label}.`,
    );
  }

  async function handleDuplicateReport(report: InstructorModuleReport) {
    const res = await fetch(`/api/instructor/module-reports/${report.id}/duplicate`, {
      method: 'POST',
      headers: authHeaders,
      credentials: 'include',
    });
    if (!res.ok) return;
    const data = (await res.json()) as { report: InstructorModuleReport };
    onReportsChange((prev) => [data.report, ...prev]);
    onNotify(`Rapport dupliqué : ${data.report.reference} (Brouillon).`);
  }

  async function handleDeleteReport(reportId: string) {
    const res = await fetch(`/api/instructor/module-reports/${reportId}`, {
      method: 'DELETE',
      headers: authHeaders,
      credentials: 'include',
    });
    if (!res.ok) return;
    onReportsChange((prev) => prev.filter((r) => r.id !== reportId));
    setConfirmDeleteId(null);
    if (previewReport?.id === reportId) setPreviewReport(null);
    onNotify('Rapport de module supprimé.');
  }

  function handleExportDraftOrReportPdf(existing?: InstructorModuleReport) {
    if (existing) {
      const file = exportInstructorModuleReportPdf(existing);
      onNotify(`Export PDF téléchargé : ${file}`);
      return;
    }
    if (!selectedCourse || !selectedChapter) return;
    const tempReport: InstructorModuleReport = {
      id: draft.editingId || 'draft-preview',
      reference: 'BROUILLON-MOD',
      instructorId: instructor.id,
      instructorName: instructor.name,
      courseId: selectedCourse.id,
      courseTitle: selectedCourse.title,
      moduleId: selectedChapter.id,
      moduleTitle: selectedChapter.title,
      moduleOrder: selectedChapterIdx + 1,
      sessionId: draft.sessionId || undefined,
      clientOrCohortLabel: draft.clientOrCohortLabel,
      title: draft.title || `Rapport Module ${selectedChapterIdx + 1}`,
      moduleEndDate: draft.moduleEndDate,
      modality: draft.modality,
      durationDeliveredHours: draft.durationDeliveredHours,
      enrolledCount: draft.enrolledCount,
      presentCount: draft.presentCount,
      completionRatePct: draft.completionRatePct,
      averageEvaluationPct: draft.averageEvaluationPct,
      pedagogicalSummary: draft.pedagogicalSummary,
      acquiredSkillsAndStrengths: draft.acquiredSkillsAndStrengths,
      difficultiesAndBlockers: draft.difficultiesAndBlockers,
      assessmentsAndExercises: draft.assessmentsAndExercises,
      recommendationsNextModule: draft.recommendationsNextModule,
      actionItems: draft.actionItems.filter((a) => a.label.trim()),
      status: 'BROUILLON',
      completenessPct: draftStats.pct,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const file = exportInstructorModuleReportPdf(tempReport);
    onNotify(`Export PDF téléchargé : ${file}`);
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Rapports de modules rédigés
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {kpis.total}
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {kpis.finalized} finalisés · {kpis.drafts} brouillons
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Transmis au Resp. Formation
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {kpis.submitted}
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Suivi pédagogique validé
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Présence moyenne fin de module
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {kpis.avgAttendancePct}%
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Sur l’ensemble des bilans
          </div>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Atteinte moyenne objectifs
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-orange-600 dark:text-orange-400">
            {kpis.avgCompletionPct}%
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {modulesWithoutReport.length} module(s) sans rapport
          </div>
        </div>
      </div>

      {/* Sub-navigation Bar */}
      <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
              subView === 'list'
                ? 'bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800'
                : 'bg-gray-50 dark:bg-gray-950 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Registre des rapports ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              if (subView !== 'editor') {
                setDraft(buildDraftForTarget());
              }
              setSubView('editor');
            }}
            className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
              subView === 'editor'
                ? 'bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800'
                : 'bg-gray-50 dark:bg-gray-950 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-800'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {draft.editingId ? 'Édition du rapport' : 'Rédacteur de rapport'}
          </button>
        </div>

        <button
          type="button"
          disabled={courses.length === 0}
          onClick={() => {
            setFormError(null);
            setDraft(buildDraftForTarget());
            setSubView('editor');
          }}
          className="min-h-[38px] px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nouveau rapport de module
        </button>
      </div>

      {/* VIEW 1: REGISTRY & PENDING MODULES */}
      {subView === 'list' ? (
        <div className="space-y-5">
          {/* Quick-launch for modules without a report yet */}
          {modulesWithoutReport.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Modules de vos cours prêts pour un bilan de fin de module ({modulesWithoutReport.length})
                </div>
                <span className="text-[11px] text-amber-700 dark:text-amber-300">
                  Cliquez sur « Rédiger rapport » à l’issue d’un module dispensé
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {modulesWithoutReport.slice(0, 6).map((item) => (
                  <div
                    key={`${item.course.id}::${item.chapterId}`}
                    className="p-3 rounded-lg border border-amber-200/80 dark:border-amber-900/50 bg-white dark:bg-gray-900 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                        {item.course.title}
                      </div>
                      <div className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                        Module {item.moduleOrder} · {item.chapterTitle}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-gray-400 mt-0.5">
                        {item.lessonsCount} leçon(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setDraft(buildDraftForTarget(item.course.id, item.chapterId));
                        setSubView('editor');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition"
                    >
                      Rédiger rapport
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par référence, cours, module, cohorte..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filtrer les rapports par cours"
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 rounded-lg"
              >
                <option value="ALL">Tous les cours</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as InstructorModuleReportStatus | 'ALL')
                }
                aria-label="Filtrer les rapports par statut"
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 rounded-lg"
              >
                <option value="ALL">Tous les statuts</option>
                <option value="BROUILLON">Brouillons</option>
                <option value="FINALISE">Finalisés</option>
                <option value="SOUMIS_RESPONSABLE">Transmis au Resp. Formation</option>
              </select>
            </div>
          </div>

          {/* Reports List */}
          {filteredReports.length === 0 ? (
            <div className="p-10 text-center rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 space-y-3">
              <FileCheck2 className="w-8 h-8 text-gray-400 mx-auto" />
              <div className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Aucun rapport de module ne correspond à ces critères.
              </div>
              <button
                type="button"
                disabled={courses.length === 0}
                onClick={() => {
                  setFormError(null);
                  setDraft(buildDraftForTarget());
                  setSubView('editor');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                Rédiger mon premier rapport de module
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredReports.map((rep) => {
                const st = STATUS_META[rep.status];
                const presencePct =
                  rep.enrolledCount > 0
                    ? Math.round((rep.presentCount / rep.enrolledCount) * 100)
                    : 0;
                const actionsDone = rep.actionItems.filter((a) => a.done).length;

                return (
                  <div
                    key={rep.id}
                    className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm space-y-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums font-bold text-orange-700 dark:text-orange-400">
                            {rep.reference}
                          </span>
                          <span className="text-gray-300 dark:text-gray-700">·</span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${st.className}`}
                          >
                            {st.label}
                          </span>
                          <span className="text-gray-300 dark:text-gray-700">·</span>
                          <span className="font-mono tabular-nums text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Fin module : {rep.moduleEndDate}
                          </span>
                          <span className="text-gray-300 dark:text-gray-700">·</span>
                          <span className="font-mono tabular-nums text-gray-500 dark:text-gray-400">
                            Complétude {rep.completenessPct}%
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                          {rep.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
                          <span className="inline-flex items-center gap-1 font-semibold text-gray-800 dark:text-gray-200">
                            <BookOpen className="w-3.5 h-3.5 text-orange-500" />
                            {rep.courseTitle}
                          </span>
                          <span>·</span>
                          <span>
                            Module {rep.moduleOrder} : {rep.moduleTitle}
                          </span>
                          {(rep.clientOrCohortLabel || rep.sessionCohortName) && (
                            <>
                              <span>·</span>
                              <span className="text-gray-700 dark:text-gray-300">
                                {rep.clientOrCohortLabel || rep.sessionCohortName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewReport(rep)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Aperçu
                        </button>
                        <button
                          type="button"
                          onClick={() => openReportInEditor(rep)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {rep.status === 'BROUILLON' ? 'Continuer' : 'Modifier'}
                        </button>
                        {rep.status !== 'SOUMIS_RESPONSABLE' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusTransition(rep, 'SOUMIS_RESPONSABLE')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Transmettre
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleExportDraftOrReportPdf(rep)}
                          title="Télécharger en PDF"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200 dark:border-orange-800 bg-orange-50/60 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-orange-100"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateReport(rep)}
                          title="Dupliquer ce rapport"
                          className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === rep.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteReport(rep.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-xs whitespace-nowrap shrink-0"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rep.id)}
                            title="Supprimer"
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {rep.pedagogicalSummary && (
                      <p className="text-xs text-gray-600 dark:text-gray-300 line-clamp-2 leading-relaxed">
                        {rep.pedagogicalSummary}
                      </p>
                    )}

                    {/* Bottom Metrics Bar */}
                    <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-600 dark:text-gray-400">
                      <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-blue-500" />
                          Présence : {rep.presentCount}/{rep.enrolledCount} ({presencePct}%)
                        </span>
                        <span>Atteinte objectifs : {rep.completionRatePct}%</span>
                        <span>Évaluation moy. : {rep.averageEvaluationPct}%</span>
                        <span>Durée : {rep.durationDeliveredHours} h</span>
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
                        {rep.actionItems.length > 0
                          ? `Plan d’actions : ${actionsDone}/${rep.actionItems.length} soldées`
                          : 'Aucune action post-module'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* VIEW 2: STRUCTURED MODULE REPORT WRITER */
        <div className="p-6 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm space-y-6">
          {/* Editor Header & Completeness Gauge */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                {draft.editingId
                  ? 'Modifier le rapport de fin de module'
                  : 'Rédiger un rapport de fin de module'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Synthétisez les acquis, évaluations, difficultés et recommandations à l’issue d’un module.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 min-w-[190px]">
                <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                  <span>Complétude du rapport</span>
                  <span className="font-mono tabular-nums text-orange-600 dark:text-orange-400">
                    {draftStats.pct}% · {draftStats.words} mots
                  </span>
                </div>
                <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-orange-500 rounded-full transition-all"
                    style={{ width: `${draftStats.pct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleApplyPedagogicalTemplate}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-orange-50 dark:bg-orange-950/40 hover:bg-orange-100 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <ListChecks className="w-3.5 h-3.5" />
                Pré-remplir la trame pédagogique
              </button>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {/* Block 1: Module & Cohort Identification */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              1. Identification du cours, module & cohorte
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Cours concerné *
                </label>
                <select
                  value={draft.courseId}
                  onChange={(e) => handleCourseSelectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Module / Chapitre terminé *
                </label>
                <select
                  value={draft.moduleId}
                  onChange={(e) => handleModuleSelectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  {(selectedCourse?.chapters || []).map((ch, idx) => (
                    <option key={ch.id} value={ch.id}>
                      Module {idx + 1} — {ch.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Séance planifiée associée
                </label>
                <select
                  value={draft.sessionId}
                  onChange={(e) => handleSessionSelectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  <option value="">Aucune séance liée (catalogue libre)</option>
                  {matchingSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sessionDate} · {s.cohortName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Client / Cohorte concernée
                </label>
                <input
                  type="text"
                  value={draft.clientOrCohortLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, clientOrCohortLabel: e.target.value }))
                  }
                  placeholder="Ex. Sonatel Business SA · Cohorte Novembre"
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Date de fin du module *
                </label>
                <input
                  type="date"
                  value={draft.moduleEndDate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, moduleEndDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Intitulé du rapport de module *
              </label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex. Rapport de fin de Module 1 — Fondamentaux & Mise en pratique"
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Modalité
                </label>
                <select
                  value={draft.modality}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      modality: e.target.value as TrainingModality,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                >
                  <option value="EN_LIGNE">En ligne</option>
                  <option value="HYBRIDE">Hybride</option>
                  <option value="PRESENTIEL">Présentiel</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Durée (heures)
                </label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={draft.durationDeliveredHours}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      durationDeliveredHours: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Inscrits
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.enrolledCount}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enrolledCount: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Présents
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.presentCount}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      presentCount: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Objectifs atteints (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.completionRatePct}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      completionRatePct: Math.min(100, Math.max(0, Number(e.target.value))),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Évaluation moy. (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draft.averageEvaluationPct}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      averageEvaluationPct: Math.min(100, Math.max(0, Number(e.target.value))),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Block 2: Structured Pedagogical Writing Sections */}
          <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              2. Bilan pédagogique structuré du module
            </h4>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Résumé du déroulement & Objectifs atteints *
              </label>
              <textarea
                rows={3}
                value={draft.pedagogicalSummary}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, pedagogicalSummary: e.target.value }))
                }
                placeholder="Décrivez comment s’est déroulé le module, le respect du timing, l’engagement du groupe et la couverture des objectifs du chapitre..."
                className="w-full px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Compétences acquises & Points forts des apprenants
                </label>
                <textarea
                  rows={3}
                  value={draft.acquiredSkillsAndStrengths}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      acquiredSkillsAndStrengths: e.target.value,
                    }))
                  }
                  placeholder="Notions bien maîtrisées, participation, qualité des livrables remis..."
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Difficultés rencontrées & Points de blocage
                </label>
                <textarea
                  rows={3}
                  value={draft.difficultiesAndBlockers}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      difficultiesAndBlockers: e.target.value,
                    }))
                  }
                  placeholder="Notions à consolider, incidents techniques/logistiques, apprenants en difficulté..."
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Évaluations, quiz & travaux pratiques réalisés
                </label>
                <textarea
                  rows={3}
                  value={draft.assessmentsAndExercises}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      assessmentsAndExercises: e.target.value,
                    }))
                  }
                  placeholder="Résultats aux cas pratiques, exercices corrigés, taux de remise des travaux..."
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Recommandations pour le module suivant
                </label>
                <textarea
                  rows={3}
                  value={draft.recommendationsNextModule}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      recommendationsNextModule: e.target.value,
                    }))
                  }
                  placeholder="Prérequis à envoyer avant la prochaine séance, points de révision, logistique à anticiper..."
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Block 3: Post-module Action Plan */}
          <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 inline-flex items-center gap-1.5">
                <ListChecks className="w-4 h-4 text-orange-500" />
                3. Plan d’actions & suivi post-module
              </h4>
              <button
                type="button"
                onClick={handleAddActionItem}
                className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter une action
              </button>
            </div>

            <div className="space-y-2">
              {draft.actionItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 flex flex-wrap items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => handleUpdateActionItem(item.id, { done: !item.done })}
                    title={item.done ? 'Marquer à faire' : 'Marquer réalisée'}
                    className="p-1 text-gray-600 dark:text-gray-300 shrink-0"
                  >
                    {item.done ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Square className="w-4 h-4 text-gray-400" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) =>
                      handleUpdateActionItem(item.id, { label: e.target.value })
                    }
                    placeholder="Action pédagogique ou logistique (ex. Partager corrigé Word aux apprenants)..."
                    className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                  />
                  <input
                    type="text"
                    value={item.owner}
                    onChange={(e) =>
                      handleUpdateActionItem(item.id, { owner: e.target.value })
                    }
                    placeholder="Responsable"
                    className="w-44 px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                  />
                  <input
                    type="date"
                    value={item.dueDate}
                    onChange={(e) =>
                      handleUpdateActionItem(item.id, { dueDate: e.target.value })
                    }
                    className="w-36 px-2.5 py-1.5 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveActionItem(item.id)}
                    title="Retirer cette action"
                    className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Editor Footer Actions */}
          <div className="pt-4 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 whitespace-nowrap shrink-0"
              >
                Annuler & Retour
              </button>
              <button
                type="button"
                onClick={() => handleExportDraftOrReportPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-300 bg-orange-50/50 dark:bg-orange-950/30 text-xs font-semibold hover:bg-orange-100 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter PDF
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveReport('BROUILLON')}
                className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Enregistrer brouillon
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveReport('FINALISE')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 transition"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Finaliser le rapport
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveReport('SOUMIS_RESPONSABLE')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 transition"
              >
                <Send className="w-3.5 h-3.5" />
                Finaliser & Transmettre au Resp. Formation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewReport && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-orange-700 dark:text-orange-400">
                    {previewReport.reference}
                  </span>
                  <span>·</span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${STATUS_META[previewReport.status].className}`}
                  >
                    {STATUS_META[previewReport.status].label}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-gray-500">
                    Fin module : {previewReport.moduleEndDate}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {previewReport.title}
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {previewReport.courseTitle} · Module {previewReport.moduleOrder} :{' '}
                  {previewReport.moduleTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReport(null)}
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div className="text-[11px] text-gray-500">Participation</div>
                <div className="font-mono tabular-nums text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                  {previewReport.presentCount} / {previewReport.enrolledCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div className="text-[11px] text-gray-500">Objectifs atteints</div>
                <div className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {previewReport.completionRatePct}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div className="text-[11px] text-gray-500">Score évaluation</div>
                <div className="font-mono tabular-nums text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                  {previewReport.averageEvaluationPct}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div className="text-[11px] text-gray-500">Modalité & Durée</div>
                <div className="text-sm font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                  {MODALITY_LABELS[previewReport.modality]} · {previewReport.durationDeliveredHours}h
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 space-y-1">
                <div className="font-bold text-orange-900 dark:text-orange-200">
                  1. Résumé du déroulement & Objectifs atteints
                </div>
                <p className="text-gray-700 dark:text-gray-300 whitespace-pre-line leading-relaxed">
                  {previewReport.pedagogicalSummary || 'Non renseigné.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    2. Compétences acquises & Points forts
                  </div>
                  <p className="text-gray-600 dark:text-gray-300 whitespace-pre-line leading-relaxed">
                    {previewReport.acquiredSkillsAndStrengths || 'Non renseigné.'}
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    3. Difficultés rencontrées & Points de blocage
                  </div>
                  <p className="text-gray-600 dark:text-gray-300 whitespace-pre-line leading-relaxed">
                    {previewReport.difficultiesAndBlockers || 'Non renseigné.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    4. Évaluations & Travaux pratiques
                  </div>
                  <p className="text-gray-600 dark:text-gray-300 whitespace-pre-line leading-relaxed">
                    {previewReport.assessmentsAndExercises || 'Non renseigné.'}
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    5. Recommandations pour le module suivant
                  </div>
                  <p className="text-gray-600 dark:text-gray-300 whitespace-pre-line leading-relaxed">
                    {previewReport.recommendationsNextModule || 'Non renseigné.'}
                  </p>
                </div>
              </div>

              {previewReport.actionItems.length > 0 && (
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-2">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    6. Plan d’actions post-module
                  </div>
                  <div className="space-y-1.5">
                    {previewReport.actionItems.map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-between gap-2 text-xs text-gray-700 dark:text-gray-300"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {act.done ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          )}
                          <span className={act.done ? 'line-through opacity-75' : ''}>
                            {act.label}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-gray-500 shrink-0">
                          {act.owner} · {act.dueDate}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = previewReport;
                  setPreviewReport(null);
                  openReportInEditor(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Modifier
              </button>
              {previewReport.status !== 'SOUMIS_RESPONSABLE' && (
                <button
                  type="button"
                  onClick={() =>
                    void handleStatusTransition(previewReport, 'SOUMIS_RESPONSABLE')
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" />
                  Transmettre au Resp. Formation
                </button>
              )}
              <button
                type="button"
                onClick={() => handleExportDraftOrReportPdf(previewReport)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
