import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  FileText,
  FolderOpen,
  GitCompare,
  Globe,
  GraduationCap,
  Headphones,
  HelpCircle,
  Layers,
  Library,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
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
  LearningWorkflowStage,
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
  { value: 'LIVRE', label: 'Livre / Ouvrage', shortLabel: 'Livre' },
  { value: 'ARTICLE_RECHERCHE', label: 'Article de recherche', shortLabel: 'Article' },
  { value: 'PDF', label: 'Fichier PDF', shortLabel: 'PDF' },
  { value: 'SITE_WEB', label: 'Site web', shortLabel: 'Site web' },
  { value: 'YOUTUBE', label: 'Vidéo YouTube', shortLabel: 'YouTube' },
  { value: 'NOTES_COURS', label: 'Notes de cours', shortLabel: 'Cours' },
  { value: 'RAPPORT', label: 'Rapport sectoriel', shortLabel: 'Rapport' },
  { value: 'DOC_TECHNIQUE', label: 'Documentation technique', shortLabel: 'Doc tech' },
];

const WORKFLOW_STEPS: Array<{ id: LearningWorkflowStage; label: string; stepNum: number }> = [
  { id: 'COLLECTER', label: 'Collecter', stepNum: 1 },
  { id: 'ORGANISER', label: 'Organiser', stepNum: 2 },
  { id: 'QUESTIONS_GLOBALES', label: 'Questions globales', stepNum: 3 },
  { id: 'THEMES_CLES', label: 'Thèmes clés', stepNum: 4 },
  { id: 'COMPARER', label: 'Comparer', stepNum: 5 },
  { id: 'QUESTIONNER', label: 'Questionner', stepNum: 6 },
  { id: 'NOTES', label: 'Prendre des notes', stepNum: 7 },
  { id: 'REVISER', label: 'Réviser', stepNum: 8 },
];

const CHAT_MODES: Array<{
  id: LearningChatMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'RAG_STRICT',
    label: 'Sources citées (RAG)',
    hint: 'Répond uniquement à partir des sources cochées avec citations exactes.',
  },
  {
    id: 'TUTEUR_PAS_A_PAS',
    label: 'Tuteur Pas-à-Pas',
    hint: 'Explique un concept à la fois, vérifie votre compréhension puis progresse.',
  },
  {
    id: 'COMPARER_SOURCES',
    label: 'Comparer Sources',
    hint: 'Identifie accords, divergences et perspectives entre au moins 2 sources.',
  },
  {
    id: 'TRANSVERSAL',
    label: 'Transversal',
    hint: 'Dégage les tendances communes et affirmations étayées par plusieurs sources.',
  },
  {
    id: 'ESPRIT_CRITIQUE',
    label: 'Esprit Critique',
    hint: 'Questionne les conclusions, hypothèses implicites et contre-arguments.',
  },
];

const GUIDED_PROMPTS: Array<{
  label: string;
  mode: LearningChatMode;
  prompt: string;
}> = [
  {
    label: '5 concepts clés (débutant)',
    mode: 'RAG_STRICT',
    prompt: 'Expliquer les cinq concepts clés de ces sources, comme si j’étais débutant.',
  },
  {
    label: 'Concepts préalables',
    mode: 'RAG_STRICT',
    prompt: 'Quels sont les concepts préalables nécessaires pour bien comprendre ces éléments ?',
  },
  {
    label: 'Tuteur étape par étape',
    mode: 'TUTEUR_PAS_A_PAS',
    prompt:
      'Enseigne-moi ce contenu étape par étape. Ne me donne pas tout d’un coup : explique un concept, vérifie ma compréhension, puis passe au suivant.',
  },
  {
    label: 'Comparer les sources',
    mode: 'COMPARER_SOURCES',
    prompt:
      'Comparez la manière dont ces sources expliquent ce sujet. Identifiez les points sur lesquels elles s’accordent, ceux sur lesquels elles divergent, et relevez les différentes perspectives proposées.',
  },
  {
    label: 'Affirmations multi-sources',
    mode: 'TRANSVERSAL',
    prompt:
      'Que disent ces sources dans leur ensemble et quelles affirmations sont étayées par plusieurs sources ?',
  },
  {
    label: 'Réponse strictement sourcée',
    mode: 'RAG_STRICT',
    prompt:
      'Répondez en vous appuyant uniquement sur les sources fournies. Citez la source spécifique qui justifie chaque affirmation importante.',
  },
  {
    label: 'Remettre en question',
    mode: 'ESPRIT_CRITIQUE',
    prompt:
      'Quelles hypothèses sont formulées dans ces sources ? Quels éléments manquent et quels arguments pourraient contredire ces conclusions ?',
  },
];

const ARTIFACT_OPTIONS: Array<{
  kind: LearningArtifactKind;
  label: string;
  desc: string;
}> = [
  { kind: 'GUIDE_ETUDE', label: 'Guide d’étude', desc: 'Prérequis, notions clés & plan de révision' },
  { kind: 'FAQ', label: 'FAQ sourcée', desc: 'Questions critiques & réponses justifiées' },
  { kind: 'FLASHCARDS', label: 'Cartes mémo', desc: 'Recto / verso interactif avec suivi de maîtrise' },
  { kind: 'QUIZ', label: 'Quiz progressif', desc: 'Débutant → Intermédiaire → Avancé (jusqu’à 30 Q.)' },
  { kind: 'SYNTHESE', label: 'Synthèse', desc: 'Convergence & points d’action exécutifs' },
  { kind: 'NOTES_STRUCTUREES', label: 'Notes structurées', desc: 'Plan hiérarchisé prêt à mémoriser' },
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

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  const renderInlineBold = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-gray-900 dark:text-gray-100">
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
          className="font-display text-sm font-bold text-gray-900 dark:text-gray-100 mt-3 mb-1"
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
        <div key={`li-${index}`} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200 leading-relaxed pl-1">
          <span className="text-blue-600 dark:text-blue-400 font-semibold shrink-0">{bulletPrefix}</span>
          <span className="min-w-0 flex-1">{renderInlineBold(clean, `li-${index}`)}</span>
        </div>,
      );
      return;
    }
    elements.push(
      <p key={`p-${index}`} className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">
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
  const [nbOutcome, setNbOutcome] = useState('');

  // Add source drawer/modal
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

  // RAG Chat
  const [chatMode, setChatMode] = useState<LearningChatMode>('RAG_STRICT');
  const [promptInput, setPromptInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Study Studio
  const [quizQuestionCount, setQuizQuestionCount] = useState<number>(12);
  const [artifactFocus, setArtifactFocus] = useState('');
  const [activeFlashcardIdx, setActiveFlashcardIdx] = useState<Record<string, number>>({});
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});

  // Audio Studio
  const [audioFormat, setAudioFormat] = useState<'DUO_DISCUSSION' | 'SOLO_EXPLICATION'>('DUO_DISCUSSION');
  const [audioFocus, setAudioFocus] = useState('');
  const [audioBlobUrls, setAudioBlobUrls] = useState<Record<string, string>>({});

  // Notes
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState<LearningResearchNote['category']>('NOTE');
  const [noteContent, setNoteContent] = useState('');

  const activeNotebook: LearningNotebookRecord | null = useMemo(() => {
    if (!overview?.notebooks?.length) return null;
    return overview.notebooks.find((n) => n.id === activeNotebookId) || overview.notebooks[0];
  }, [overview, activeNotebookId]);

  // Keep selectedSourceIds synced when changing notebook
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

  // Cleanup audio object URLs on unmount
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
    setBusyMessage('Création du carnet ciblé…');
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
          domain: nbDomain.trim() || 'Recherche & Apprentissage',
          objective: nbObjective.trim(),
          targetOutcome: nbOutcome.trim() || undefined,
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
      setNbOutcome('');
      setNotice('Nouveau carnet d’objectif créé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setBusyMessage('');
    }
  }

  async function handleSelectWorkflowStage(stage: LearningWorkflowStage) {
    if (!activeNotebook) return;
    try {
      const res = await fetch(`/api/learning-studio/notebooks/${activeNotebook.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(session.space),
        },
        credentials: 'include',
        body: JSON.stringify({ currentWorkflowStage: stage }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Mise à jour impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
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
    setBusyMessage(
      ingestMode === 'FILE'
        ? 'Extraction & découpage RAG du document…'
        : ingestMode === 'URL'
          ? 'Lecture sécurisée et indexation de la ressource…'
          : 'Indexation RAG de la source…',
    );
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
      if (!res.ok) throw new Error(json.error || 'Ajout de source impossible.');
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
      setNotice('Source indexée dans le moteur RAG avec succès.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’ingestion de source.');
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
    setBusyMessage(
      modeToUse === 'TUTEUR_PAS_A_PAS'
        ? 'Préparation de l’étape pédagogique par votre tuteur…'
        : modeToUse === 'COMPARER_SOURCES'
          ? 'Analyse comparative des sources sélectionnées…'
          : 'Interrogation RAG strictement fondée sur vos sources…',
    );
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
      if (!res.ok) throw new Error(json.error || 'Réponse RAG impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      if (!customPrompt) setPromptInput('');
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur RAG.');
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
          title: `Note RAG · ${new Date(msg.createdAt).toLocaleDateString('fr-FR')}`,
          content: msg.content,
          category: msg.mode === 'ESPRIT_CRITIQUE' ? 'CONTRE_ARGUMENT' : 'INSIGHT',
          sourceTitles: msg.citations.map((c) => c.sourceTitle),
          pinned: true,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Épinglage impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNotice('Réponse enregistrée dans vos Notes de recherche.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    }
  }

  async function handleGenerateArtifact(kind: LearningArtifactKind) {
    if (!activeNotebook) return;
    setBusyMessage(
      kind === 'QUIZ'
        ? `Génération du quiz progressif (${quizQuestionCount} questions)…`
        : kind === 'FLASHCARDS'
          ? 'Création des cartes mémo de révision…'
          : 'Génération du support pédagogique sourcé…',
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
          customFocus: artifactFocus.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { notebook?: LearningNotebookRecord; error?: string };
      if (!res.ok) throw new Error(json.error || 'Génération impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      setNotice('Support d’apprentissage généré et sauvegardé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de génération.');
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
    setBusyMessage(
      audioFormat === 'DUO_DISCUSSION'
        ? 'Rédaction du dialogue et synthèse vocale duo en cours…'
        : 'Rédaction et génération de la synthèse audio…',
    );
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
      if (!res.ok) throw new Error(json.error || 'Synthèse audio impossible.');
      if (json.notebook) updateNotebookInState(json.notebook);
      if (json.briefing) {
        void loadAudioBlob(activeNotebook.id, json.briefing.id);
      }
      setNotice('Synthèse audio générée et prête à écouter.');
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
      setError(err instanceof Error ? err.message : 'Téléchargement audio impossible.');
    }
  }

  async function handleToggleAudioStep(
    audioId: string,
    step: keyof LearningAudioBriefing['listenStepsDone'],
    done: boolean,
  ) {
    if (!activeNotebook) return;
    try {
      const res = await fetch(
        `/api/learning-studio/notebooks/${activeNotebook.id}/audio/${audioId}/steps`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...buildAuthHeaders(session.space),
          },
          credentials: 'include',
          body: JSON.stringify({ step, done }),
        },
      );
      const json = (await res.json()) as { notebook?: LearningNotebookRecord };
      if (res.ok && json.notebook) updateNotebookInState(json.notebook);
    } catch {
      // ignore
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
          category: noteCategory,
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
      setNotice('Note de recherche ajoutée.');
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
    setBusyMessage('Analyse des acquis, lacunes et recoupements multi-sources…');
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
      setNotice('Tableau de maîtrise et lacunes actualisé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’analyse.');
    } finally {
      setBusyMessage('');
    }
  }

  // Auto-load WAV blobs for existing briefings when opening Audio tab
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
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center text-sm text-gray-500">
        Chargement de l’espace Documentation &amp; Apprentissage (RAG)…
      </div>
    );
  }

  const allSelected =
    activeNotebook != null &&
    activeNotebook.sources.length > 0 &&
    selectedSourceIds.length === activeNotebook.sources.length;

  return (
    <div className="space-y-5">
      {/* Top Bar: Objective Notebook Selector & KPIs */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
              <Library className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-gray-900 dark:text-gray-100">
                  Documentation &amp; Apprentissage (RAG)
                </h2>
                <span className="text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-800">
                  Sources vérifiées · Tuteur &amp; Audio
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400">
                Un carnet dédié par objectif. Vos réponses, quiz et synthèses s’appuient exclusivement sur vos sources sélectionnées.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Sélectionner un carnet d’objectif"
              value={activeNotebook?.id || ''}
              onChange={(e) => setActiveNotebookId(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm font-medium text-gray-900 dark:text-gray-100 max-w-xs"
            >
              {(overview?.notebooks || []).map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.title} ({nb.sources.length} sources)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setCreateNbOpen(true)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              Nouveau carnet
            </button>
          </div>
        </div>

        {/* Active Notebook Objective + Readiness Strip */}
        {activeNotebook && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-gray-100 dark:border-gray-800">
            <div className="lg:col-span-8 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span className="font-semibold text-gray-800 dark:text-gray-200">
                  Domaine : {activeNotebook.domain}
                </span>
                <span>·</span>
                <span>
                  Livrable visé : <strong className="text-gray-700 dark:text-gray-300">{activeNotebook.targetOutcome}</strong>
                </span>
              </div>
              <p className="text-sm text-gray-700 dark:text-gray-200">
                <strong className="text-gray-900 dark:text-gray-100">Objectif :</strong> {activeNotebook.objective}
              </p>
            </div>
            <div className="lg:col-span-4 flex items-center justify-between lg:justify-end gap-4">
              <div className="text-right">
                <div className="text-xs text-gray-500 dark:text-gray-400">Maîtrise de l’objectif</div>
                <div className="font-display text-lg font-bold tabular-nums text-gray-900 dark:text-gray-100">
                  {activeNotebook.competency.readinessPct}%
                </div>
              </div>
              <div className="w-28 h-2.5 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${activeNotebook.competency.readinessPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* 8-Step Research Workflow Strip */}
        {activeNotebook && (
          <div className="pt-2 overflow-x-auto">
            <div className="flex items-center gap-1.5 min-w-max">
              {WORKFLOW_STEPS.map((st) => {
                const isDone = activeNotebook.completedStages.includes(st.id);
                const isCurrent = activeNotebook.currentWorkflowStage === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void handleSelectWorkflowStage(st.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition ${
                      isCurrent
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : isDone
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-gray-50 dark:bg-gray-950 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-800 hover:border-gray-300'
                    }`}
                  >
                    <span className="tabular-nums font-semibold">{st.stepNum}.</span>
                    <span>{st.label}</span>
                    {isDone && !isCurrent && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Feedback banners */}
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

      {/* Main Split Workspace */}
      {activeNotebook && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT RAIL: CURATED SOURCES (RAG CORPUS) */}
          <aside className="lg:col-span-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-gray-900 dark:text-gray-100">
                  Sources du carnet ({activeNotebook.sources.length})
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {selectedSourceIds.length} cochée(s) pour le contexte RAG
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddSourceOpen(true)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Source
              </button>
            </div>

            {activeNotebook.sources.length > 0 && (
              <div className="flex items-center justify-between text-xs border-b border-gray-100 dark:border-gray-800 pb-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSourceIds(
                      allSelected ? [] : activeNotebook.sources.map((s) => s.id),
                    )
                  }
                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                >
                  {allSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
                </button>
                <span className="text-gray-400 tabular-nums">
                  {activeNotebook.sources.reduce((sum, s) => sum + s.chunksCount, 0)} segments RAG
                </span>
              </div>
            )}

            {activeNotebook.sources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-5 text-center space-y-2">
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Aucune source dans ce carnet
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Ajoutez des livres, PDF, articles, sites web, vidéos YouTube, notes de cours, rapports ou documents GED.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
                {activeNotebook.sources.map((src) => {
                  const checked = selectedSourceIds.includes(src.id);
                  return (
                    <div
                      key={src.id}
                      className={`rounded-xl border p-3 transition ${
                        checked
                          ? 'border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20'
                          : 'border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/40 opacity-80'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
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
                          className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            {renderSourceIcon(src.type)}
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                              {getSourceTypeLabel(src.type)}
                            </span>
                            <span className="text-[11px] text-gray-400 tabular-nums ml-auto">
                              {src.wordCount} mots
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">
                            {src.title}
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                            {src.summary}
                          </p>
                          <div className="flex items-center justify-between pt-1 text-xs">
                            <span className="text-gray-400 truncate max-w-[140px]">
                              {src.authorOrOrigin}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewSource(src)}
                                className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 font-medium"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Consulter
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSource(src.id)}
                                aria-label={`Retirer ${src.title}`}
                                className="text-gray-400 hover:text-rose-600 p-0.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* RIGHT WORKSPACE: 4 SPECIALIZED TABS */}
          <section className="lg:col-span-8 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            {/* Tab Header */}
            <div className="border-b border-gray-200 dark:border-gray-800 px-4 pt-3 flex flex-wrap gap-1.5 bg-gray-50/70 dark:bg-gray-950/60">
              {(
                [
                  { id: 'rag', label: 'RAG & Tuteur Personnel', icon: MessageSquare },
                  {
                    id: 'studio',
                    label: `Supports (${activeNotebook.artifacts.length})`,
                    icon: GraduationCap,
                  },
                  {
                    id: 'audio',
                    label: `Synthèse Audio (${activeNotebook.audioBriefings.length})`,
                    icon: Headphones,
                  },
                  {
                    id: 'notes',
                    label: `Notes & Compétences (${activeNotebook.notes.length})`,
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
                    className={`px-3.5 py-2.5 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition ${
                      active
                        ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-white dark:bg-gray-900 rounded-t-lg'
                        : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* ===============================================================
                TAB 1 : RAG STRICT, TUTEUR PAS-À-PAS, COMPARAISON & CRITIQUE
               =============================================================== */}
            {activeTab === 'rag' && (
              <div className="p-4 sm:p-5 space-y-4">
                {/* Mode Selector */}
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {CHAT_MODES.map((m) => {
                      const active = chatMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setChatMode(m.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            active
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                              : 'bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{CHAT_MODES.find((m) => m.id === chatMode)?.hint}</span>
                  </p>
                </div>

                {/* Guided Deep Learning Prompts */}
                <div className="flex flex-wrap gap-1.5">
                  {GUIDED_PROMPTS.map((gp) => (
                    <button
                      key={gp.label}
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleSendQuery(gp.prompt, gp.mode)}
                      className="px-2.5 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-medium text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 transition disabled:opacity-50"
                    >
                      {gp.label}
                    </button>
                  ))}
                </div>

                {/* Messages Thread */}
                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1">
                  {activeNotebook.messages.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                      Sélectionnez vos sources à gauche et cliquez sur une consigne ci-dessus ou posez votre question ci-dessous.
                    </div>
                  ) : (
                    activeNotebook.messages.map((msg) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-xl border p-4 space-y-3 ${
                            isUser
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] ml-6 sm:ml-14'
                              : 'bg-gray-50/70 dark:bg-gray-950/70 border-gray-200 dark:border-gray-800 mr-0 sm:mr-6'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-semibold ${
                                isUser ? 'text-amber-300' : 'text-blue-700 dark:text-blue-400'
                              }`}
                            >
                              {isUser
                                ? `${session.name} · ${CHAT_MODES.find((m) => m.id === msg.mode)?.label || msg.mode}`
                                : `Moteur RAG Teranex · ${CHAT_MODES.find((m) => m.id === msg.mode)?.label || msg.mode}`}
                            </span>
                            {!isUser && (
                              <button
                                type="button"
                                onClick={() => void handlePinMessageToNote(msg)}
                                className="inline-flex items-center gap-1 text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 font-medium"
                              >
                                <Pin className="w-3.5 h-3.5" />
                                Épingler en note
                              </button>
                            )}
                          </div>

                          {isUser ? (
                            <p className="text-sm leading-relaxed text-white">{msg.content}</p>
                          ) : (
                            renderFormattedText(msg.content)
                          )}

                          {/* Tutor Comprehension Check */}
                          {!isUser && msg.tutorCheckQuestion && (
                            <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 p-3 space-y-2">
                              <div className="text-xs font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                                <HelpCircle className="w-3.5 h-3.5" />
                                Vérification Tuteur · Étape {msg.tutorStepIndex || 1}
                              </div>
                              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                {msg.tutorCheckQuestion}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setChatMode('TUTEUR_PAS_A_PAS');
                                  setPromptInput('Ma réponse à votre question : ');
                                }}
                                className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                              >
                                Répondre au tuteur pour passer à la suite →
                              </button>
                            </div>
                          )}

                          {/* Multi-Source Corroborated Claims */}
                          {!isUser &&
                            msg.verifiedMultiSourceClaims &&
                            msg.verifiedMultiSourceClaims.length > 0 && (
                              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1.5">
                                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                  <GitCompare className="w-3.5 h-3.5" />
                                  Affirmations étayées par plusieurs sources
                                </div>
                                {msg.verifiedMultiSourceClaims.map((vc, i) => (
                                  <div key={i} className="text-xs text-gray-700 dark:text-gray-200">
                                    • <strong>{vc.claim}</strong>{' '}
                                    <span className="text-emerald-700 dark:text-emerald-400">
                                      ({vc.sourceTitles.join(' + ')})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                          {/* Critical Thinking Prompts */}
                          {!isUser && msg.criticalQuestions && msg.criticalQuestions.length > 0 && (
                            <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5">
                              <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Questions critiques &amp; angles morts
                              </div>
                              {msg.criticalQuestions.map((cq, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => void handleSendQuery(cq, 'ESPRIT_CRITIQUE')}
                                  className="block text-left text-xs text-gray-700 dark:text-gray-200 hover:text-amber-700 dark:hover:text-amber-300 hover:underline"
                                >
                                  → {cq}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Citations List */}
                          {!isUser && msg.citations && msg.citations.length > 0 && (
                            <div className="space-y-1.5 pt-2 border-t border-gray-200 dark:border-gray-800">
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                Sources citées ({msg.citations.length})
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                                      className="text-left rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-2.5 hover:border-blue-400 transition"
                                    >
                                      <div className="text-xs font-semibold text-blue-700 dark:text-blue-400 truncate">
                                        {cit.sourceTitle}
                                      </div>
                                      {cit.sectionLabel && (
                                        <div className="text-[11px] text-gray-400 truncate">
                                          {cit.sectionLabel}
                                        </div>
                                      )}
                                      <p className="text-xs text-gray-600 dark:text-gray-300 italic mt-1 line-clamp-2">
                                        « {cit.excerpt} »
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Follow-up suggestions */}
                          {!isUser && msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {msg.followUpPrompts.map((fp, fIdx) => (
                                <button
                                  key={fIdx}
                                  type="button"
                                  disabled={Boolean(busyMessage)}
                                  onClick={() => void handleSendQuery(fp, msg.mode)}
                                  className="px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs text-gray-700 dark:text-gray-300 hover:border-blue-400 transition"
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

                {/* Query Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendQuery();
                  }}
                  className="pt-2 border-t border-gray-200 dark:border-gray-800 flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder={
                      chatMode === 'TUTEUR_PAS_A_PAS'
                        ? 'Répondez au tuteur ou demandez le concept suivant…'
                        : chatMode === 'COMPARER_SOURCES'
                          ? 'Ex : Comparez comment ces sources expliquent ce concept…'
                          : 'Posez une question fondée sur les sources sélectionnées…'
                    }
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyMessage) || !promptInput.trim()}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132d52] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    Interroger
                  </button>
                </form>
              </div>
            )}

            {/* ===============================================================
                TAB 2 : STUDIO DES SUPPORTS D'APPRENTISSAGE
               =============================================================== */}
            {activeTab === 'studio' && (
              <div className="p-4 sm:p-5 space-y-5">
                <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/50 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-bold text-gray-900 dark:text-gray-100">
                        Transformer vos sources en supports d’apprentissage
                      </h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Générés uniquement à partir des {selectedSourceIds.length} source(s) cochée(s).
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <label htmlFor="quiz-len" className="text-gray-600 dark:text-gray-400 font-medium">
                        Nb questions Quiz :
                      </label>
                      <select
                        id="quiz-len"
                        value={quizQuestionCount}
                        onChange={(e) => setQuizQuestionCount(Number(e.target.value))}
                        className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-semibold"
                      >
                        <option value={10}>10 questions</option>
                        <option value={15}>15 questions</option>
                        <option value={20}>20 questions</option>
                        <option value={30}>30 questions</option>
                      </select>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={artifactFocus}
                    onChange={(e) => setArtifactFocus(e.target.value)}
                    placeholder="Consigne optionnelle (ex : SQL débutant à avancé, ou focus audit interne)…"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs sm:text-sm text-gray-900 dark:text-gray-100"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {ARTIFACT_OPTIONS.map((opt) => (
                      <button
                        key={opt.kind}
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => void handleGenerateArtifact(opt.kind)}
                        className="text-left rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-blue-400 p-3 transition disabled:opacity-50"
                      >
                        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                          + {opt.label}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Saved Artifacts List */}
                {activeNotebook.artifacts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-6 text-center text-sm text-gray-500">
                    Aucun support généré pour le moment. Choisissez un format ci-dessus.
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
                TAB 3 : SYNTHÈSE AUDIO STRATÉGIQUE (GEMINI 3.8 TTS + TRANSCRIPT)
               =============================================================== */}
            {activeTab === 'audio' && (
              <div className="p-4 sm:p-5 space-y-5">
                <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/50 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-bold text-gray-900 dark:text-gray-100">
                        Synthèse audio stratégique des sources
                      </h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Idéal en déplacement, pour approfondir ou réviser. Combinez avec la méthode Lire → Comprendre → Discuter → Mémoriser.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAudioFormat('DUO_DISCUSSION')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        audioFormat === 'DUO_DISCUSSION'
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      Discussion Duo (Amina &amp; Moussa)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudioFormat('SOLO_EXPLICATION')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        audioFormat === 'SOLO_EXPLICATION'
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      Explication structurée (Solo)
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={audioFocus}
                      onChange={(e) => setAudioFocus(e.target.value)}
                      placeholder="Angle de discussion (ex : comparer les points de divergence ou réviser avant examen)…"
                      className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-gray-100"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleGenerateAudio()}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
                    >
                      <Headphones className="w-4 h-4" />
                      Générer la synthèse audio
                    </button>
                  </div>
                </div>

                {activeNotebook.audioBriefings.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-6 text-center text-sm text-gray-500">
                    Aucune synthèse audio générée dans ce carnet. Cliquez sur « Générer la synthèse audio ».
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeNotebook.audioBriefings.map((briefing) => {
                      const audioUrl = audioBlobUrls[briefing.id];
                      return (
                        <div
                          key={briefing.id}
                          className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h5 className="font-display text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">
                                {briefing.title}
                              </h5>
                              <p className="text-xs text-gray-500 dark:text-gray-400">
                                {briefing.format === 'DUO_DISCUSSION' ? 'Discussion Duo' : 'Narration Solo'} ·{' '}
                                {briefing.durationLabel} · {briefing.sourceTitles.length} source(s)
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDownloadAudio(activeNotebook.id, briefing)}
                              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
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
                              className="px-3 py-2 rounded-lg bg-gray-100 dark:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200"
                            >
                              Charger le lecteur audio
                            </button>
                          )}

                          {/* Active Method Checklist */}
                          <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2">
                            <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                              Méthode d’écoute active : Lire → Comprendre → Discuter → Mémoriser
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  { key: 'lire', label: '1. Lire le script' },
                                  { key: 'comprendre', label: '2. Comprendre les notions' },
                                  { key: 'discuter', label: '3. Discuter avec le tuteur' },
                                  { key: 'memoriser', label: '4. Mémoriser (Quiz / Cartes)' },
                                ] as const
                              ).map((st) => {
                                const done = briefing.listenStepsDone[st.key];
                                return (
                                  <button
                                    key={st.key}
                                    type="button"
                                    onClick={() =>
                                      void handleToggleAudioStep(briefing.id, st.key, !done)
                                    }
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium border inline-flex items-center gap-1.5 ${
                                      done
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {st.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Transcript */}
                          <div className="space-y-2 max-h-60 overflow-y-auto border-t border-gray-100 dark:border-gray-800 pt-3">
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
                                <span className="text-gray-700 dark:text-gray-200">{seg.text}</span>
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
                TAB 4 : NOTES DE RECHERCHE, LACUNES & SUIVI COMPÉTENCES
               =============================================================== */}
            {activeTab === 'notes' && (
              <div className="p-4 sm:p-5 space-y-5">
                {/* Competency & Project Readiness Tracker */}
                <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/50 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">
                        Suivi de progression &amp; lacunes sur l’objectif
                      </h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Identifie ce que vous maîtrisez, ce qui manque, les recoupements et vos prochains sujets.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => void handleRefreshCompetency()}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Actualiser l’analyse
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-gray-900 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Ce que vous maîtrisez
                      </div>
                      {activeNotebook.competency.masteredConcepts.map((item, i) => (
                        <div key={i} className="text-xs text-gray-700 dark:text-gray-200 flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-white dark:bg-gray-900 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        Ce qu’il vous manque / Lacunes
                      </div>
                      {activeNotebook.competency.missingConcepts.map((item, i) => (
                        <div key={i} className="text-xs text-gray-700 dark:text-gray-200 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-900 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-blue-700 dark:text-blue-400">
                        Idées qui se recoupent entre sources
                      </div>
                      {activeNotebook.competency.overlappingConcepts.map((item, i) => (
                        <div key={i} className="text-xs text-gray-700 dark:text-gray-200">
                          • {item}
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-gray-900 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
                        Sujets &amp; exercices recommandés ensuite
                      </div>
                      {activeNotebook.competency.nextTopics.map((item, i) => (
                        <div key={i} className="text-xs text-gray-700 dark:text-gray-200">
                          → {item}
                        </div>
                      ))}
                      {activeNotebook.competency.practicePrompts.map((p, i) => (
                        <button
                          key={`pr-${i}`}
                          type="button"
                          onClick={() => void handleSendQuery(p, 'TUTEUR_PAS_A_PAS')}
                          className="block text-left text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-1"
                        >
                          Lancer : « {p} »
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Research Notes Composer + List */}
                <form
                  onSubmit={(e) => void handleSaveNote(e)}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3"
                >
                  <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Ajouter une note de recherche structurée
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Titre de la note…"
                      className="sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                    />
                    <select
                      value={noteCategory}
                      onChange={(e) =>
                        setNoteCategory(e.target.value as LearningResearchNote['category'])
                      }
                      className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                    >
                      <option value="NOTE">Note d’étude</option>
                      <option value="INSIGHT">Point clé</option>
                      <option value="CONTRE_ARGUMENT">Contre-argument</option>
                      <option value="SYNTHESE">Synthèse</option>
                    </select>
                  </div>
                  <textarea
                    rows={3}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Consignez vos conclusions, définitions ou points à vérifier…"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!noteTitle.trim() || !noteContent.trim()}
                    className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Enregistrer la note
                  </button>
                </form>

                <div className="space-y-2.5">
                  {activeNotebook.notes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase text-blue-700 dark:text-blue-400">
                            {note.category}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {note.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(note.id)}
                          className="text-gray-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {renderFormattedText(note.content)}
                      {note.sourceTitles.length > 0 && (
                        <div className="text-[11px] text-gray-400 pt-1">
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
          MODAL : NOUVEAU CARNET PAR OBJECTIF
         =================================================================== */}
      {createNbOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-gray-900 dark:text-gray-100">
                Créer un carnet par objectif
              </h3>
              <button type="button" onClick={() => setCreateNbOpen(false)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateNotebook(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Titre du carnet *
                </label>
                <input
                  required
                  type="text"
                  value={nbTitle}
                  onChange={(e) => setNbTitle(e.target.value)}
                  placeholder="Ex : Analyse de données Power BI & Excel"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Domaine / Thématique
                </label>
                <input
                  type="text"
                  value={nbDomain}
                  onChange={(e) => setNbDomain(e.target.value)}
                  placeholder="Ex : Data, Finance SYSCOHADA, Recherche IA…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Objectif d’apprentissage ou de projet *
                </label>
                <textarea
                  required
                  rows={2}
                  value={nbObjective}
                  onChange={(e) => setNbObjective(e.target.value)}
                  placeholder="Ex : Maîtriser la modélisation Power BI et les requêtes SQL de jointure…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Livrable / Résultat attendu
                </label>
                <input
                  type="text"
                  value={nbOutcome}
                  onChange={(e) => setNbOutcome(e.target.value)}
                  placeholder="Ex : Réussir le test de 30 questions et livrer le rapport mensuel"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateNbOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold"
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
          MODAL : AJOUTER UNE SOURCE CURATÉE (8 TYPES + PDF / URL / YOUTUBE / GED)
         =================================================================== */}
      {addSourceOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-gray-900 dark:text-gray-100">
                Ajouter une source sélectionnée (RAG)
              </h3>
              <button type="button" onClick={() => setAddSourceOpen(false)} className="p-1 text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'TEXT', label: 'Texte / Notes / Livre' },
                  { id: 'FILE', label: 'Fichier PDF / TXT / MD' },
                  { id: 'URL', label: 'Site web / YouTube' },
                  { id: 'GED', label: 'Importer depuis la GED' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setIngestMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    ingestMode === m.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-gray-50 dark:bg-gray-950 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleAddSource(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Type de source
                  </label>
                  <select
                    value={srcType}
                    onChange={(e) => setSrcType(e.target.value as LearningSourceType)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  >
                    {SOURCE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Auteur / Provenance
                  </label>
                  <input
                    type="text"
                    value={srcOrigin}
                    onChange={(e) => setSrcOrigin(e.target.value)}
                    placeholder="Ex : PostgreSQL Docs, Rapport UEMOA…"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Titre de la source {ingestMode === 'TEXT' ? '*' : '(auto-détecté si vide)'}
                </label>
                <input
                  type="text"
                  required={ingestMode === 'TEXT'}
                  value={srcTitle}
                  onChange={(e) => setSrcTitle(e.target.value)}
                  placeholder="Ex : Chapitre 3 — Jointures SQL et Fonctions analytiques"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                />
              </div>

              {ingestMode === 'URL' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Lien Site Web ou Vidéo YouTube *
                  </label>
                  <input
                    type="url"
                    required
                    value={srcUrl}
                    onChange={(e) => setSrcUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  />
                </div>
              )}

              {ingestMode === 'FILE' && (
                <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-4 text-center space-y-2">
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
                    Sélectionner un fichier (.pdf, .txt, .md, .csv)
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
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Document du Coffre-Fort GED *
                  </label>
                  <select
                    required
                    value={srcGedId}
                    onChange={(e) => {
                      setSrcGedId(e.target.value);
                      const doc = overview?.gedCatalog.find((g) => g.id === e.target.value);
                      if (doc && !srcTitle.trim()) setSrcTitle(doc.title);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  >
                    <option value="">Choisir un document GED…</option>
                    {(overview?.gedCatalog || []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.reference} · {g.title} ({g.category})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(ingestMode === 'TEXT' || ingestMode === 'URL') && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    {ingestMode === 'URL'
                      ? 'Transcription YouTube / Extraits complémentaires (recommandé pour YouTube)'
                      : 'Contenu de la source (texte intégral, extraits de livre, notes de cours) *'}
                  </label>
                  <textarea
                    required={ingestMode === 'TEXT'}
                    rows={6}
                    value={srcText}
                    onChange={(e) => setSrcText(e.target.value)}
                    placeholder="Collez ici le texte structuré pour indexation RAG…"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddSourceOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyMessage)}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Indexer dans le carnet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL : CONSULTER UNE SOURCE & SES SEGMENTS RAG
         =================================================================== */}
      {previewSource && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {getSourceTypeLabel(previewSource.type)} · {previewSource.authorOrOrigin}
                </div>
                <h3 className="font-display text-lg font-bold text-gray-900 dark:text-gray-100">
                  {previewSource.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSource(null)}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3 text-xs sm:text-sm text-gray-700 dark:text-gray-200">
              <strong>Synthèse :</strong> {previewSource.summary}
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wide text-gray-500">
                Segments indexés ({previewSource.chunks.length})
              </div>
              {previewSource.chunks.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 p-3 space-y-1"
                >
                  <div className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                    #{chk.index} · {chk.sectionLabel}
                  </div>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 whitespace-pre-line leading-relaxed">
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
// ARTIFACT VIEWER (FLASHCARDS INTERACTIVES, QUIZ PROGRESSIF, GUIDES & FAQ)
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
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">
            {artifact.kind.replace('_', ' ')}
          </span>
          <h5 className="font-display text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">
            {artifact.title}
          </h5>
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Supprimer ${artifact.title}`}
          className="text-gray-400 hover:text-rose-600 p-1"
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
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>
                Carte {safeCardIdx + 1} / {flashcards.length} ·{' '}
                {flippedCards[activeCard.id] ? 'Réponse' : 'Question (cliquez pour retourner)'}
              </span>
              <span className="inline-flex items-center gap-1 text-blue-600 font-semibold">
                <RotateCw className="w-3.5 h-3.5" />
                Retourner
              </span>
            </div>
            <div className="font-display text-sm sm:text-base font-semibold text-gray-900 dark:text-gray-100 leading-relaxed">
              {flippedCards[activeCard.id] ? activeCard.back : activeCard.front}
            </div>
            {!flippedCards[activeCard.id] && activeCard.hint && (
              <div className="text-xs text-gray-500 italic">Indice : {activeCard.hint}</div>
            )}
            <div className="text-[11px] text-gray-400">Source : {activeCard.sourceTitle}</div>
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeCardIndex(Math.max(0, safeCardIdx - 1))}
                disabled={safeCardIdx === 0}
                className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeCardIndex(Math.min(flashcards.length - 1, safeCardIdx + 1))}
                disabled={safeCardIdx === flashcards.length - 1}
                className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 disabled:opacity-40"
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
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                    activeCard.status === st.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700'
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
          <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
            <span>
              Progression : {answeredCount} / {quizQuestions.length} répondu(es)
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
              Score : {correctCount} / {answeredCount || quizQuestions.length}
            </span>
          </div>
          <div className="space-y-3 max-h-[440px] overflow-y-auto pr-1">
            {quizQuestions.map((q, qIdx) => {
              const chosen = quizSelections[q.id];
              const isAnswered = chosen !== undefined;
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-gray-700 dark:text-gray-300">
                      Question {qIdx + 1}
                    </span>
                    <span className="text-[11px] font-semibold uppercase text-blue-600 dark:text-blue-400">
                      {q.difficulty}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                    {q.question}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {q.options.map((opt, optIdx) => {
                      const isThisChosen = chosen === optIdx;
                      const isRight = q.correctIndex === optIdx;
                      let btnStyle =
                        'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:border-blue-400';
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
                    <div className="text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-900 rounded-lg p-2.5">
                      <strong>Explication :</strong> {q.explanation}{' '}
                      <span className="text-gray-400">({q.sourceTitle})</span>
                    </div>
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
