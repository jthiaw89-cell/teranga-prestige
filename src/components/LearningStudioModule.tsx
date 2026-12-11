import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  FileText,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  Target,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';
import type {
  AuthSessionSummary,
  LearningArtifactKind,
  LearningAudioBriefing,
  LearningChatMessage,
  LearningChatMode,
  LearningNotebookRecord,
  LearningOverviewPayload,
  LearningResearchNote,
  LearningSourceRecord,
  LearningSourceType,
  LearningStudyArtifact,
} from '../types';

interface Props {
  session: AuthSessionSummary;
}

type WorkspaceTab = 'rag' | 'studio' | 'audio' | 'notes';
type IngestMode = 'TEXT' | 'FILE' | 'URL' | 'GED';

const SOURCE_TYPE_OPTIONS: Array<{
  value: LearningSourceType;
  label: string;
  shortLabel: string;
}> = [
  { value: 'NOTES_COURS', label: 'Notes de cours', shortLabel: 'Cours' },
  { value: 'PDF', label: 'Document PDF', shortLabel: 'PDF' },
  { value: 'DOC_TECHNIQUE', label: 'Documentation technique', shortLabel: 'Doc tech' },
  { value: 'LIVRE', label: 'Livre / Manuel', shortLabel: 'Livre' },
  { value: 'ARTICLE_RECHERCHE', label: 'Article', shortLabel: 'Article' },
  { value: 'RAPPORT', label: 'Rapport', shortLabel: 'Rapport' },
  { value: 'SITE_WEB', label: 'Page web', shortLabel: 'Web' },
  { value: 'YOUTUBE', label: 'Vidéo YouTube', shortLabel: 'YouTube' },
];

const CHAT_MODES: Array<{
  id: LearningChatMode;
  label: string;
  placeholder: string;
}> = [
  {
    id: 'RAG_STRICT',
    label: 'Réponse sourcée',
    placeholder: 'Posez une question sur vos documents sélectionnés…',
  },
  {
    id: 'TUTEUR_PAS_A_PAS',
    label: 'Tuteur guidé',
    placeholder: 'Demandez une explication pas à pas ou répondez au tuteur…',
  },
  {
    id: 'COMPARER_SOURCES',
    label: 'Comparer',
    placeholder: 'Comparez un concept entre vos documents sélectionnés…',
  },
  {
    id: 'ESPRIT_CRITIQUE',
    label: 'Analyse critique',
    placeholder: 'Identifiez les limites, hypothèses ou points à vérifier…',
  },
];

const QUICK_STARTERS: Array<{
  label: string;
  mode: LearningChatMode;
  prompt: string;
}> = [
  {
    label: 'Résumer les points clés',
    mode: 'RAG_STRICT',
    prompt: 'Expliquer les cinq concepts clés de ces sources, comme si j’étais débutant.',
  },
  {
    label: 'M’expliquer étape par étape',
    mode: 'TUTEUR_PAS_A_PAS',
    prompt:
      'Enseigne-moi ce contenu étape par étape. Explique un concept à la fois et vérifie ma compréhension.',
  },
  {
    label: 'Comparer les documents',
    mode: 'COMPARER_SOURCES',
    prompt:
      'Comparez ces sources : quels sont les points communs, les différences et les idées complémentaires ?',
  },
];

const STUDIO_ACTIONS: Array<{
  kind: LearningArtifactKind;
  label: string;
}> = [
  { kind: 'QUIZ', label: 'Créer un Quiz' },
  { kind: 'FLASHCARDS', label: 'Créer des Cartes mémo' },
  { kind: 'SYNTHESE', label: 'Fiche de synthèse' },
  { kind: 'GUIDE_ETUDE', label: 'Guide de révision' },
];

function renderSourceIcon(type: LearningSourceType) {
  switch (type) {
    case 'LIVRE':
      return <BookMarked className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'ARTICLE_RECHERCHE':
      return <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
    case 'PDF':
      return <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
    case 'SITE_WEB':
      return <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'YOUTUBE':
      return <Youtube className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
    case 'NOTES_COURS':
      return <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    case 'RAPPORT':
      return <Layers className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />;
    case 'DOC_TECHNIQUE':
      return <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
  }
}

function getSourceTypeLabel(type: LearningSourceType): string {
  return SOURCE_TYPE_OPTIONS.find((t) => t.value === type)?.shortLabel ?? type;
}

function getArtifactKindLabel(kind: LearningArtifactKind): string {
  switch (kind) {
    case 'QUIZ':
      return 'Quiz de révision';
    case 'FLASHCARDS':
      return 'Cartes mémo';
    case 'SYNTHESE':
      return 'Fiche de synthèse';
    case 'GUIDE_ETUDE':
      return 'Guide de révision';
    case 'FAQ':
      return 'Questions fréquentes';
    case 'NOTES_STRUCTUREES':
      return 'Notes structurées';
  }
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  const renderInlineBold = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900 dark:text-slate-100">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
    });
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      elements.push(<div key={`sp-${index}`} className="h-2" />);
      return;
    }
    if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      const clean = trimmed.replace(/^#{1,3}\s+/, '');
      elements.push(
        <h4
          key={`h-${index}`}
          className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-3 mb-1"
        >
          {renderInlineBold(clean, `h-${index}`)}
        </h4>,
      );
      return;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s+/.test(trimmed)) {
      const clean = trimmed.replace(/^([-*]|\d+\.)\s+/, '');
      const bulletPrefix = /^\d+\.\s+/.test(trimmed) ? trimmed.match(/^\d+\./)?.[0] || '•' : '•';
      elements.push(
        <div
          key={`li-${index}`}
          className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed pl-1"
        >
          <span className="text-blue-600 dark:text-blue-400 font-semibold shrink-0">{bulletPrefix}</span>
          <span className="min-w-0 flex-1">{renderInlineBold(clean, `li-${index}`)}</span>
        </div>,
      );
      return;
    }
    elements.push(
      <p key={`p-${index}`} className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        {renderInlineBold(trimmed, `p-${index}`)}
      </p>,
    );
  });

  return <div className="space-y-1">{elements}</div>;
}

export const LearningStudioModule: React.FC<Props> = ({ session }) => {
  const [overview, setOverview] = useState<LearningOverviewPayload | null>(null);
  const [activeNotebookId, setActiveNotebookId] = useState<string>('');
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('rag');

  const [loading, setLoading] = useState(true);
  const [busyMessage, setBusyMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Notebook creation modal
  const [createNbOpen, setCreateNbOpen] = useState(false);
  const [nbTitle, setNbTitle] = useState('');
  const [nbDomain, setNbDomain] = useState('');
  const [nbObjective, setNbObjective] = useState('');

  // Add source modal
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [ingestMode, setIngestMode] = useState<IngestMode>('TEXT');
  const [srcType, setSrcType] = useState<LearningSourceType>('NOTES_COURS');
  const [srcTitle, setSrcTitle] = useState('');
  const [srcOrigin, setSrcOrigin] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcText, setSrcText] = useState('');
  const [srcFile, setSrcFile] = useState<{ fileName: string; dataUrl: string } | null>(null);
  const [srcGedId, setSrcGedId] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Source preview modal
  const [previewSource, setPreviewSource] = useState<LearningSourceRecord | null>(null);

  // Assistant Chat
  const [chatMode, setChatMode] = useState<LearningChatMode>('RAG_STRICT');
  const [promptInput, setPromptInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Study Studio
  const [quizQuestionCount, setQuizQuestionCount] = useState<number>(10);
  const [activeFlashcardIdx, setActiveFlashcardIdx] = useState<Record<string, number>>({});
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});

  // Audio Studio
  const [audioFormat, setAudioFormat] = useState<'DUO_DISCUSSION' | 'SOLO_EXPLICATION'>('DUO_DISCUSSION');
  const [audioFocus, setAudioFocus] = useState('');
  const [audioBlobUrls, setAudioBlobUrls] = useState<Record<string, string>>({});

  // Notes
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const activeNotebook: LearningNotebookRecord | null = useMemo(() => {
    if (!overview?.notebooks?.length) return null;
    return overview.notebooks.find((n) => n.id === activeNotebookId) || overview.notebooks[0];
  }, [overview, activeNotebookId]);

  useEffect(() => {
    if (!activeNotebook) {
      setSelectedSourceIds([]);
      return;
    }
    setSelectedSourceIds((prev) => {
      const validIds = activeNotebook.sources.map((s) => s.id);
      const retained = prev.filter((id) => validIds.includes(id));
      return retained.length > 0 ? retained : validIds;
    });
  }, [activeNotebook?.id, activeNotebook?.sources.length]);

  const audioUrlsRef = useRef<Record<string, string>>({});
  audioUrlsRef.current = audioBlobUrls;
  useEffect(() => {
    return () => {
      Object.values(audioUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/learning-studio/overview', {
        headers: buildAuthHeaders(session.space),
        credentials: 'include',
      });
      const json = (await res.json()) as LearningOverviewPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Chargement impossible.');
      setOverview(json);
      if (json.notebooks.length > 0) {
        setActiveNotebookId((prev) =>
          prev && json.notebooks.some((n) => n.id === prev) ? prev : json.notebooks[0].id,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du module.');
    } finally {
      setLoading(false);
    }
  }, [session.space]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  function updateNotebookInState(updated: LearningNotebookRecord) {
    setOverview((prev) => {
      if (!prev) return prev;
      const notebooks = prev.notebooks.map((n) => (n.id === updated.id ? updated : n));
      return {
        ...prev,
        notebooks,
        stats: {
          totalNotebooks: notebooks.length,
          totalSources: notebooks.reduce((s, n) => s + n.sources.length, 0),
          totalArtifacts: notebooks.reduce((s, n) => s + n.artifacts.length, 0),
          totalAudioBriefings: notebooks.reduce((s, n) => s + n.audioBriefings.length, 0),
          avgReadinessPct:
            notebooks.length > 0
              ? Math.round(
                  notebooks.reduce((s, n) => s + (n.competency?.readinessPct ?? 0), 0) /
                    notebooks.length,
                )
              : 0,
        },
      };
    });
  }

  async function handleCreateNotebook(e: React.FormEvent) {
    e.preventDefault();
    if (!nbTitle.trim() || !nbObjective.trim()) return;
    setBusyMessage('Création du carnet…');
    setError('');
    try {
      const res = await fetch('/api/learning-studio/notebooks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          title: nbTitle.trim(),
          domain: nbDomain.trim() || 'Apprentissage & Documentation',
          objective: nbObjective.trim(),
          isSharedWithOrg: true,
        }),
      });
      const json = (await res.json()) as {
        notebook?: LearningNotebookRecord;
        overview?: LearningOverviewPayload;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Création impossible.');
      if (json.overview) setOverview(json.overview);
      if (json.notebook) setActiveNotebookId(json.notebook.id);
      setCreateNbOpen(false);
      setNbTitle('');
      setNbDomain('');
      setNbObjective('');
      setNotice('Nouveau carnet créé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setBusyMessage('');
    }
  }

  function handleFileSelected(file: File | undefined) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setError('Le fichier dépasse la taille maximale de 12 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSrcFile({ fileName: file.name, dataUrl: String(reader.result || '') });
      if (!srcTitle.trim()) {
        setSrcTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
      if (file.name.toLowerCase().endsWith('.pdf')) {
        setSrcType('PDF');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAddSource(e: React.FormEvent) {
    e.preventDefault();
    if (!activeNotebook) return;
    setBusyMessage('Ajout et indexation du document…');
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/sources`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          ingestMode,
          type: srcType,
          title: srcTitle.trim() || undefined,
          authorOrOrigin: srcOrigin.trim() || undefined,
          rawText: srcText.trim() || undefined,
          url: srcUrl.trim() || undefined,
          fileName: srcFile?.fileName,
          fileDataUrl: srcFile?.dataUrl,
          gedDocId: srcGedId || undefined,
        }),
      });
      const json = (await res.json()) as {
        source?: LearningSourceRecord;
        notebook?: LearningNotebookRecord;
        overview?: LearningOverviewPayload;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Ajout impossible.');
      if (json.overview) setOverview(json.overview);
      else if (json.notebook) updateNotebookInState(json.notebook);
      if (json.source) {
        setSelectedSourceIds((prev) => Array.from(new Set([json.source!.id, ...prev])));
      }
      setAddSourceOpen(false);
      setSrcTitle('');
      setSrcOrigin('');
      setSrcUrl('');
      setSrcText('');
      setSrcFile(null);
      setSrcGedId('');
      setNotice('Document ajouté au carnet.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’ajout.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleDeleteSource(sourceId: string) {
    if (!activeNotebook) return;
    setError('');
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/sources/${sourceId}`,
        {
          method: 'DELETE',
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Suppression impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async function handleSendQuery(customPrompt?: string, overrideMode?: LearningChatMode) {
    if (!activeNotebook) return;
    const textToSend = (customPrompt ?? promptInput).trim();
    const modeToUse = overrideMode ?? chatMode;
    if (!textToSend) return;

    if (overrideMode) setChatMode(overrideMode);
    setActiveTab('rag');
    setBusyMessage('Analyse de vos documents en cours…');
    setError('');

    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/query`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          prompt: textToSend,
          mode: modeToUse,
          selectedSourceIds,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Réponse impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      if (!customPrompt) setPromptInput('');
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’interrogation.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handlePinMessageToNote(msg: LearningChatMessage) {
    if (!activeNotebook) return;
    setError('');
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          title: `Note · ${new Date(msg.createdAt).toLocaleDateString('fr-FR')}`,
          content: msg.content,
          category: 'INSIGHT',
          sourceTitles: msg.citations.map((c) => c.sourceTitle),
          pinned: true,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Enregistrement impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNotice('Réponse enregistrée dans vos Notes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    }
  }

  async function handleGenerateArtifact(kind: LearningArtifactKind) {
    if (!activeNotebook) return;
    setBusyMessage(
      kind === 'QUIZ'
        ? `Création du quiz (${quizQuestionCount} questions)…`
        : 'Création du support de révision…',
    );
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/artifacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          kind,
          selectedSourceIds,
          questionCount: quizQuestionCount,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Création impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNotice('Support créé et ajouté ci-dessous.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de création.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleUpdateFlashcardStatus(
    artifactId: string,
    cardId: string,
    status: 'A_REVOIR' | 'EN_COURS' | 'MAITRISE',
  ) {
    if (!activeNotebook) return;
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/artifacts/${artifactId}/flashcards/${cardId}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...buildAuthHeaders(session.space),
          },
          credentials: 'include',
          body: JSON.stringify({ status }),
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord };
      if (res.ok && json.notebook) updateNotebookInState(json.notebook);
    } catch {
      // ignore silent sync error
    }
  }

  async function handleDeleteArtifact(artifactId: string) {
    if (!activeNotebook) return;
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/artifacts/${artifactId}`,
        {
          method: 'DELETE',
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord };
      if (res.ok && json.notebook) updateNotebookInState(json.notebook);
    } catch {
      // ignore
    }
  }

  async function handleGenerateAudio() {
    if (!activeNotebook) return;
    setBusyMessage('Préparation du résumé audio…');
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/audio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          format: audioFormat,
          focusPrompt: audioFocus.trim() || undefined,
          selectedSourceIds,
        }),
      });
      const json = (await res.json()) as {
        briefing?: LearningAudioBriefing;
        notebook?: LearningNotebookRecord;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Création audio impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      if (json.briefing) {
        void loadAudioBlob(activeNotebook.id, json.briefing.id);
      }
      setNotice('Résumé audio prêt à écouter.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur audio.');
    } finally {
      setBusyMessage('');
    }
  }

  async function loadAudioBlob(notebookId: string, audioId: string) {
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${notebookId}/audio/${audioId}/wav`,
        {
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setAudioBlobUrls((prev) => {
        if (prev[audioId]) URL.revokeObjectURL(prev[audioId]);
        return { ...prev, [audioId]: url };
      });
    } catch {
      // ignore fetch error
    }
  }

  async function handleDownloadAudio(notebookId: string, briefing: LearningAudioBriefing) {
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${notebookId}/audio/${briefing.id}/wav?download=1`,
        {
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      if (!res.ok) throw new Error('Téléchargement impossible.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${briefing.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'synthese'}.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement impossible.');
    }
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeNotebook || !noteTitle.trim() || !noteContent.trim()) return;
    setError('');
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({
          title: noteTitle.trim(),
          content: noteContent.trim(),
          category: 'NOTE',
          sourceTitles: activeNotebook.sources
            .filter((s) => selectedSourceIds.includes(s.id))
            .map((s) => s.title),
          pinned: true,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Enregistrement impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNoteTitle('');
      setNoteContent('');
      setNotice('Note enregistrée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur note.');
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!activeNotebook) return;
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/notes/${noteId}`,
        {
          method: 'DELETE',
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord };
      if (res.ok && json.notebook) updateNotebookInState(json.notebook);
    } catch {
      // ignore
    }
  }

  async function handleRefreshCompetency() {
    if (!activeNotebook) return;
    setBusyMessage('Mise à jour de votre progression…');
    setError('');
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/competency/refresh`,
        {
          method: 'POST',
          headers: buildAuthHeaders(session.space),
          credentials: 'include',
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Analyse impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNotice('Progression mise à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setBusyMessage('');
    }
  }

  useEffect(() => {
    if (activeTab !== 'audio' || !activeNotebook) return;
    for (const b of activeNotebook.audioBriefings) {
      if (b.hasAudio && !audioBlobUrls[b.id]) {
        void loadAudioBlob(activeNotebook.id, b.id);
      }
    }
  }, [activeTab, activeNotebook?.id, activeNotebook?.audioBriefings.length]);

  if (loading && !overview) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Chargement de votre espace d’apprentissage…
      </div>
    );
  }

  const allSelected =
    activeNotebook != null &&
    activeNotebook.sources.length > 0 &&
    selectedSourceIds.length === activeNotebook.sources.length;

  const activeChatModeConfig = CHAT_MODES.find((m) => m.id === chatMode) || CHAT_MODES[0];

  return (
    <div className="space-y-5">
      {/* Compact Header: One Notebook Switcher + Clear Objective + Primary Action */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Sélectionner un carnet"
                value={activeNotebook?.id || ''}
                onChange={(e) => setActiveNotebookId(e.target.value)}
                className="min-h-[40px] pl-3 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 max-w-full sm:max-w-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {(overview?.notebooks || []).map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.title}
                  </option>
                ))}
              </select>
              {activeNotebook && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{activeNotebook.domain}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeNotebook.sources.length} document(s)</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Maîtrise {activeNotebook.competency.readinessPct}%
                  </span>
                </div>
              )}
            </div>
            {activeNotebook && (
              <p className="text-sm text-slate-600 dark:text-slate-300 truncate max-w-3xl">
                {activeNotebook.objective}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCreateNbOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nouveau carnet
            </button>
          </div>
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="p-1 hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="p-1 hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {busyMessage && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-sm text-blue-700 dark:text-blue-300 flex items-center gap-2.5">
          <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      )}

      {/* Clean 2-Column Workspace: Sources (Left) + Active Learning Area (Right) */}
      {activeNotebook && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: DOCUMENTS LIST (Simple, Checkable, Clean Dividers) */}
          <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Documents du carnet
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {selectedSourceIds.length} sur {activeNotebook.sources.length} actif(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddSourceOpen(true)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter
              </button>
            </div>

            {activeNotebook.sources.length > 0 && (
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSourceIds(
                      allSelected ? [] : activeNotebook.sources.map((s) => s.id),
                    )
                  }
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  {allSelected ? 'Tout décocher' : 'Tout cocher'}
                </button>
                <span className="text-slate-400 dark:text-slate-500">
                  Cochez les sources à utiliser
                </span>
              </div>
            )}

            {activeNotebook.sources.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Aucun document dans ce carnet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ajoutez un cours, un PDF, un lien web ou un document GED pour poser vos questions et générer des quiz.
                </p>
                <button
                  type="button"
                  onClick={() => setAddSourceOpen(true)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Ajouter un premier document
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[640px] overflow-y-auto">
                {activeNotebook.sources.map((src) => {
                  const checked = selectedSourceIds.includes(src.id);
                  return (
                    <div
                      key={src.id}
                      className={`px-4 py-3.5 transition ${
                        checked
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-950/40 opacity-65'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Inclure ${src.title}`}
                          onChange={() =>
                            setSelectedSourceIds((prev) =>
                              prev.includes(src.id)
                                ? prev.filter((id) => id !== src.id)
                                : [...prev, src.id],
                            )
                          }
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewSource(src)}
                              className="text-left text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 leading-snug line-clamp-2"
                            >
                              {src.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSource(src.id)}
                              aria-label={`Retirer ${src.title}`}
                              className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {renderSourceIcon(src.type)}
                            <span>{getSourceTypeLabel(src.type)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{src.wordCount} mots</span>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => setPreviewSource(src)}
                              className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              Lire
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* RIGHT WORKSPACE: 4 CLEAN, INTUITIVE TABS */}
          <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {/* Simple Single-Row Tab Bar */}
            <div className="border-b border-slate-200 dark:border-slate-800 px-4 flex items-center gap-2 overflow-x-auto bg-slate-50/50 dark:bg-slate-950/50">
              {(
                [
                  { id: 'rag', label: 'Assistant', icon: MessageSquare },
                  {
                    id: 'studio',
                    label: `Quiz & Fiches (${activeNotebook.artifacts.length})`,
                    icon: GraduationCap,
                  },
                  {
                    id: 'audio',
                    label: `Audio (${activeNotebook.audioBriefings.length})`,
                    icon: Headphones,
                  },
                  {
                    id: 'notes',
                    label: `Notes (${activeNotebook.notes.length})`,
                    icon: Target,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-3 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* ===============================================================
                TAB 1 : ASSISTANT (Clean Q&A Directly Grounded in Sources)
               =============================================================== */}
            {activeTab === 'rag' && (
              <div className="flex flex-col">
                {/* Conversation Area */}
                <div className="p-4 sm:p-5 space-y-4 min-h-[380px] max-h-[520px] overflow-y-auto">
                  {activeNotebook.messages.length === 0 ? (
                    <div className="py-12 px-4 text-center max-w-lg mx-auto space-y-4">
                      <div className="space-y-1.5">
                        <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          Posez vos questions sur vos documents
                        </h4>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          L’assistant s’appuie uniquement sur les {selectedSourceIds.length} source(s) cochée(s) à gauche et cite ses extraits.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        {QUICK_STARTERS.map((qs) => (
                          <button
                            key={qs.label}
                            type="button"
                            disabled={Boolean(busyMessage)}
                            onClick={() => void handleSendQuery(qs.prompt, qs.mode)}
                            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-400 text-xs font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-50"
                          >
                            {qs.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    activeNotebook.messages.map((msg) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-xl p-4 space-y-3 ${
                            isUser
                              ? 'bg-[#0B1F3A] text-white ml-8 sm:ml-20'
                              : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 mr-0 sm:mr-8'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-semibold ${
                                isUser ? 'text-slate-200' : 'text-blue-700 dark:text-blue-400'
                              }`}
                            >
                              {isUser ? session.name : 'Assistant documentaire'}
                            </span>
                            {!isUser && (
                              <button
                                type="button"
                                onClick={() => void handlePinMessageToNote(msg)}
                                className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 font-medium"
                              >
                                <Pin className="w-3.5 h-3.5" />
                                Enregistrer en note
                              </button>
                            )}
                          </div>

                          {isUser ? (
                            <p className="text-sm leading-relaxed text-white">{msg.content}</p>
                          ) : (
                            renderFormattedText(msg.content)
                          )}

                          {/* Optional Tutor Step Question */}
                          {!isUser && msg.tutorCheckQuestion && (
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                              <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                                Question de vérification :
                              </div>
                              <p className="text-sm text-slate-800 dark:text-slate-200">
                                {msg.tutorCheckQuestion}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setChatMode('TUTEUR_PAS_A_PAS');
                                  setPromptInput('Ma réponse : ');
                                }}
                                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Répondre pour continuer →
                              </button>
                            </div>
                          )}

                          {/* Clean Clickable Source Citations */}
                          {!isUser && msg.citations && msg.citations.length > 0 && (
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                              <span className="text-slate-500 dark:text-slate-400">Sources :</span>
                              {msg.citations.map((cit, cIdx) => {
                                const matchedSrc = activeNotebook.sources.find(
                                  (s) => s.id === cit.sourceId,
                                );
                                return (
                                  <button
                                    key={cIdx}
                                    type="button"
                                    onClick={() => {
                                      if (matchedSrc) setPreviewSource(matchedSrc);
                                    }}
                                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium text-left"
                                    title={cit.excerpt}
                                  >
                                    [{cIdx + 1}] {cit.sourceTitle}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Up to 2 Follow-up Suggestions */}
                          {!isUser && msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {msg.followUpPrompts.slice(0, 2).map((fp, fIdx) => (
                                <button
                                  key={fIdx}
                                  type="button"
                                  disabled={Boolean(busyMessage)}
                                  onClick={() => void handleSendQuery(fp, msg.mode)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-400 transition"
                                >
                                  {fp}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Bottom Action & Prompt Composer */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2.5">
                  {activeNotebook.messages.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {QUICK_STARTERS.map((qs) => (
                        <button
                          key={qs.label}
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleSendQuery(qs.prompt, qs.mode)}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 text-xs text-slate-600 dark:text-slate-300 transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {qs.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendQuery();
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <select
                      aria-label="Mode de réponse"
                      value={chatMode}
                      onChange={(e) => setChatMode(e.target.value as LearningChatMode)}
                      className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0"
                    >
                      {CHAT_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder={activeChatModeConfig.placeholder}
                      className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={Boolean(busyMessage) || !promptInput.trim()}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition shrink-0 whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      Envoyer
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* ===============================================================
                TAB 2 : QUIZ & FICHES (Direct, Uncluttered Creation)
               =============================================================== */}
            {activeTab === 'studio' && (
              <div className="p-4 sm:p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Générer un support depuis vos {selectedSourceIds.length} source(s) cochée(s)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Choisissez le format adapté pour réviser ou mémoriser l’essentiel.
                    </p>
                  </div>
                  <select
                    aria-label="Nombre de questions du quiz"
                    value={quizQuestionCount}
                    onChange={(e) => setQuizQuestionCount(Number(e.target.value))}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 self-start sm:self-auto"
                  >
                    <option value={10}>Quiz : 10 questions</option>
                    <option value={15}>Quiz : 15 questions</option>
                    <option value={20}>Quiz : 20 questions</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2">
                  {STUDIO_ACTIONS.map((opt) => (
                    <button
                      key={opt.kind}
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleGenerateArtifact(opt.kind)}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      {opt.label}
                    </button>
                  ))}
                </div>

                {activeNotebook.artifacts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucun support créé pour le moment. Cliquez sur l’un des boutons ci-dessus.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeNotebook.artifacts.map((art) => (
                      <ArtifactViewer
                        key={art.id}
                        artifact={art}
                        activeCardIndex={activeFlashcardIdx[art.id] ?? 0}
                        onChangeCardIndex={(idx) =>
                          setActiveFlashcardIdx((prev) => ({ ...prev, [art.id]: idx }))
                        }
                        flippedCards={flippedCards}
                        onToggleFlip={(cardId) =>
                          setFlippedCards((prev) => ({ ...prev, [cardId]: !prev[cardId] }))
                        }
                        onUpdateCardStatus={(cardId, status) =>
                          void handleUpdateFlashcardStatus(art.id, cardId, status)
                        }
                        quizSelections={quizSelections}
                        onSelectQuizOption={(qId, optIdx) =>
                          setQuizSelections((prev) => ({ ...prev, [qId]: optIdx }))
                        }
                        onDelete={() => void handleDeleteArtifact(art.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ===============================================================
                TAB 3 : AUDIO (Simple Audio Player & Transcript)
               =============================================================== */}
            {activeTab === 'audio' && (
              <div className="p-4 sm:p-5 space-y-5">
                <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Écouter un résumé de vos documents
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Transformez vos sources cochées en podcast à deux voix ou en synthèse vocale.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Format audio"
                      value={audioFormat}
                      onChange={(e) =>
                        setAudioFormat(e.target.value as 'DUO_DISCUSSION' | 'SOLO_EXPLICATION')
                      }
                      className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0"
                    >
                      <option value="DUO_DISCUSSION">Discussion à 2 voix</option>
                      <option value="SOLO_EXPLICATION">Synthèse solo</option>
                    </select>
                    <input
                      type="text"
                      value={audioFocus}
                      onChange={(e) => setAudioFocus(e.target.value)}
                      placeholder="Sujet à privilégier (optionnel)…"
                      className="flex-1 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleGenerateAudio()}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
                    >
                      <Headphones className="w-4 h-4" />
                      Générer l’audio
                    </button>
                  </div>
                </div>

                {activeNotebook.audioBriefings.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucun résumé audio généré pour le moment.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeNotebook.audioBriefings.map((briefing) => {
                      const audioUrl = audioBlobUrls[briefing.id];
                      return (
                        <div
                          key={briefing.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 p-4 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h5 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                                {briefing.title}
                              </h5>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {briefing.format === 'DUO_DISCUSSION'
                                  ? 'Discussion Duo'
                                  : 'Synthèse Solo'}{' '}
                                · {briefing.durationLabel} · {briefing.sourceTitles.length} source(s)
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDownloadAudio(activeNotebook.id, briefing)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Télécharger (.wav)
                            </button>
                          </div>

                          {audioUrl ? (
                            <audio controls src={audioUrl} className="w-full" />
                          ) : (
                            <button
                              type="button"
                              onClick={() => void loadAudioBlob(activeNotebook.id, briefing.id)}
                              className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                            >
                              Charger le lecteur audio
                            </button>
                          )}

                          <div className="space-y-2 max-h-60 overflow-y-auto border-t border-slate-200 dark:border-slate-800 pt-3">
                            {briefing.scriptSegments.map((seg, idx) => (
                              <div key={idx} className="text-xs sm:text-sm leading-relaxed">
                                <span
                                  className={`font-semibold mr-2 ${
                                    seg.speaker === 'Amina'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {seg.speaker} :
                                </span>
                                <span className="text-slate-700 dark:text-slate-200">{seg.text}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ===============================================================
                TAB 4 : NOTES & PROGRESSION (Simple Mastery + Notes)
               =============================================================== */}
            {activeTab === 'notes' && (
              <div className="p-4 sm:p-5 space-y-6">
                {/* Clean Progression Overview */}
                <div className="pb-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Progression sur l’objectif
                        </div>
                        <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {activeNotebook.competency.readinessPct}%
                        </div>
                      </div>
                      <div className="w-36 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${activeNotebook.competency.readinessPct}%` }}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleRefreshCompetency()}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Actualiser
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Notions maîtrisées
                      </div>
                      {activeNotebook.competency.masteredConcepts.map((item, i) => (
                        <div key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                          • {item}
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                        Points à approfondir
                      </div>
                      {activeNotebook.competency.missingConcepts.map((item, i) => (
                        <div key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                          • {item}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Simple Add Note Form */}
                <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-3">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Nouvelle note personnelle
                  </div>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Titre de la note…"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <textarea
                    rows={3}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Écrivez vos points clés, définitions ou rappels…"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!noteTitle.trim() || !noteContent.trim()}
                    className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
                  >
                    Enregistrer la note
                  </button>
                </form>

                {/* Notes List */}
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                  {activeNotebook.notes.map((note) => (
                    <div key={note.id} className="py-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {note.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(note.id)}
                          aria-label={`Supprimer ${note.title}`}
                          className="text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {renderFormattedText(note.content)}
                      {note.sourceTitles.length > 0 && (
                        <div className="text-xs text-slate-400 dark:text-slate-500 pt-1">
                          Sources : {note.sourceTitles.join(' · ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================
          MODAL : NOUVEAU CARNET
         =================================================================== */}
      {createNbOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Créer un nouveau carnet
              </h3>
              <button
                type="button"
                onClick={() => setCreateNbOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateNotebook(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Titre du carnet *
                </label>
                <input
                  required
                  type="text"
                  value={nbTitle}
                  onChange={(e) => setNbTitle(e.target.value)}
                  placeholder="Ex : Analyse de données Power BI & SQL"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Domaine
                </label>
                <input
                  type="text"
                  value={nbDomain}
                  onChange={(e) => setNbDomain(e.target.value)}
                  placeholder="Ex : Data, Finance, Ressources Humaines…"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Objectif principal *
                </label>
                <textarea
                  required
                  rows={2}
                  value={nbObjective}
                  onChange={(e) => setNbObjective(e.target.value)}
                  placeholder="Ex : Maîtriser les requêtes SQL et préparer le test final…"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateNbOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                >
                  Créer le carnet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL : AJOUTER UN DOCUMENT
         =================================================================== */}
      {addSourceOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Ajouter un document au carnet
              </h3>
              <button
                type="button"
                onClick={() => setAddSourceOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'TEXT', label: 'Coller du texte' },
                  { id: 'FILE', label: 'Importer un fichier' },
                  { id: 'URL', label: 'Lien web / YouTube' },
                  { id: 'GED', label: 'Depuis la GED' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setIngestMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${
                    ingestMode === m.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleAddSource(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Type de document
                  </label>
                  <select
                    value={srcType}
                    onChange={(e) => setSrcType(e.target.value as LearningSourceType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {SOURCE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Auteur ou source (optionnel)
                  </label>
                  <input
                    type="text"
                    value={srcOrigin}
                    onChange={(e) => setSrcOrigin(e.target.value)}
                    placeholder="Ex : Documentation interne"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Titre {ingestMode === 'TEXT' ? '*' : '(optionnel)'}
                </label>
                <input
                  type="text"
                  required={ingestMode === 'TEXT'}
                  value={srcTitle}
                  onChange={(e) => setSrcTitle(e.target.value)}
                  placeholder="Ex : Chapitre 3 — Jointures SQL"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              {ingestMode === 'URL' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lien Web ou YouTube *
                  </label>
                  <input
                    type="url"
                    required
                    value={srcUrl}
                    onChange={(e) => setSrcUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              )}

              {ingestMode === 'FILE' && (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.csv,.json"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Upload className="w-4 h-4" />
                    Choisir un fichier (.pdf, .txt, .md, .csv)
                  </button>
                  {srcFile && (
                    <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Fichier prêt : {srcFile.fileName}
                    </div>
                  )}
                </div>
              )}

              {ingestMode === 'GED' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Document GED *
                  </label>
                  <select
                    required
                    value={srcGedId}
                    onChange={(e) => {
                      setSrcGedId(e.target.value);
                      const doc = overview?.gedCatalog.find((g) => g.id === e.target.value);
                      if (doc && !srcTitle.trim()) setSrcTitle(doc.title);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="">Choisir un document…</option>
                    {(overview?.gedCatalog || []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.reference} · {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(ingestMode === 'TEXT' || ingestMode === 'URL') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {ingestMode === 'URL'
                      ? 'Notes ou transcription complémentaire (optionnel)'
                      : 'Contenu du document *'}
                  </label>
                  <textarea
                    required={ingestMode === 'TEXT'}
                    rows={5}
                    value={srcText}
                    onChange={(e) => setSrcText(e.target.value)}
                    placeholder="Collez votre texte ici…"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddSourceOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyMessage)}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Ajouter au carnet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL : LECTURE D'UN DOCUMENT
         =================================================================== */}
      {previewSource && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {getSourceTypeLabel(previewSource.type)} · {previewSource.authorOrOrigin}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {previewSource.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSource(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {previewSource.summary && (
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-slate-100">Résumé :</strong>{' '}
                {previewSource.summary}
              </p>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {previewSource.chunks.map((chk) => (
                <div key={chk.id} className="py-3 space-y-1">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {chk.sectionLabel}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {chk.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// ARTIFACT VIEWER (FLASHCARDS INTERACTIVES, QUIZ & FICHES)
// ============================================================================

const ArtifactViewer: React.FC<{
  artifact: LearningStudyArtifact;
  activeCardIndex: number;
  onChangeCardIndex: (idx: number) => void;
  flippedCards: Record<string, boolean>;
  onToggleFlip: (cardId: string) => void;
  onUpdateCardStatus: (cardId: string, status: 'A_REVOIR' | 'EN_COURS' | 'MAITRISE') => void;
  quizSelections: Record<string, number>;
  onSelectQuizOption: (questionId: string, optIdx: number) => void;
  onDelete: () => void;
}> = ({
  artifact,
  activeCardIndex,
  onChangeCardIndex,
  flippedCards,
  onToggleFlip,
  onUpdateCardStatus,
  quizSelections,
  onSelectQuizOption,
  onDelete,
}) => {
  const flashcards = artifact.flashcards || [];
  const safeCardIdx =
    flashcards.length > 0 ? Math.max(0, Math.min(flashcards.length - 1, activeCardIndex)) : 0;
  const activeCard = flashcards[safeCardIdx];

  const quizQuestions = artifact.quizQuestions || [];
  const answeredCount = quizQuestions.filter((q) => quizSelections[q.id] !== undefined).length;
  const correctCount = quizQuestions.filter(
    (q) => quizSelections[q.id] === q.correctIndex,
  ).length;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {getArtifactKindLabel(artifact.kind)}
          </div>
          <h5 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
            {artifact.title}
          </h5>
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Supprimer ${artifact.title}`}
          className="text-slate-400 hover:text-rose-600 p-1"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {artifact.kind === 'FLASHCARDS' && activeCard ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => onToggleFlip(activeCard.id)}
            className="w-full text-left rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/30 p-5 space-y-2 transition hover:border-blue-400"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span>
                Carte {safeCardIdx + 1} / {flashcards.length} ·{' '}
                {flippedCards[activeCard.id] ? 'Réponse' : 'Question'}
              </span>
              <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold">
                <RotateCw className="w-3.5 h-3.5" />
                Retourner
              </span>
            </div>
            <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
              {flippedCards[activeCard.id] ? activeCard.back : activeCard.front}
            </div>
            {!flippedCards[activeCard.id] && activeCard.hint && (
              <div className="text-xs text-slate-500 italic">Indice : {activeCard.hint}</div>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeCardIndex(Math.max(0, safeCardIdx - 1))}
                disabled={safeCardIdx === 0}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeCardIndex(Math.min(flashcards.length - 1, safeCardIdx + 1))}
                disabled={safeCardIdx === flashcards.length - 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'A_REVOIR', label: 'À revoir' },
                  { id: 'EN_COURS', label: 'En cours' },
                  { id: 'MAITRISE', label: 'Maîtrisé' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdateCardStatus(activeCard.id, st.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition ${
                    activeCard.status === st.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : artifact.kind === 'QUIZ' && quizQuestions.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              {answeredCount} / {quizQuestions.length} question(s) répondue(s)
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">
              Score : {correctCount} / {answeredCount || quizQuestions.length}
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[440px] overflow-y-auto pr-1">
            {quizQuestions.map((q, qIdx) => {
              const chosen = quizSelections[q.id];
              const isAnswered = chosen !== undefined;
              return (
                <div key={q.id} className="py-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      Question {qIdx + 1}
                    </span>
                    <span>{q.difficulty}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {q.question}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {q.options.map((opt, optIdx) => {
                      const isThisChosen = chosen === optIdx;
                      const isRight = q.correctIndex === optIdx;
                      let btnStyle =
                        'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400';
                      if (isAnswered) {
                        if (isRight) {
                          btnStyle =
                            'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-semibold';
                        } else if (isThisChosen) {
                          btnStyle =
                            'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300';
                        }
                      }
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => onSelectQuizOption(q.id, optIdx)}
                          className={`text-left px-3 py-2 rounded-lg border text-xs transition ${btnStyle}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {isAnswered && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <strong>Explication :</strong> {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="max-h-96 overflow-y-auto pr-1">
          {renderFormattedText(artifact.contentMarkdown)}
        </div>
      )}
    </div>
  );
};
