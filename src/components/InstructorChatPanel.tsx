import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  FileText,
  GraduationCap,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { resolveWsUrl } from '../lib/apiBase';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import type {
  AuthSpace,
  ChatFileAttachment,
  InstructorChatContact,
  InstructorChatDossierRef,
  InstructorChatMessage,
  InstructorChatThread,
  InstructorChatWorkspacePayload,
  InstructorCourse,
  TrainingModality,
  TrainingRequestRecord,
} from '../types';
import { MessageAttachmentList, PendingChatAttachments } from './ui/ChatAttachments';
import { ProfileAvatar } from './ui/MediaAvatar';

export interface InstructorChatInitialTarget {
  targetUserId?: string;
  trainingRequestId?: string;
  courseId?: string;
  trainingTitle?: string;
  desiredStartDate?: string;
}

interface InstructorChatPanelProps {
  wsToken: string;
  wsSpace: AuthSpace;
  authHeaders: Record<string, string>;
  initialTarget?: InstructorChatInitialTarget | null;
  onTargetConsumed?: () => void;
  contextRequests?: TrainingRequestRecord[];
  contextCourses?: Pick<
    InstructorCourse,
    'id' | 'title' | 'modality' | 'priceFcfa' | 'nextSessionDate' | 'category'
  >[];
  onUnreadChange?: (unreadTotal: number) => void;
}

const MODALITY_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: 'En ligne',
  HYBRIDE: 'Hybride',
  PRESENTIEL: 'Présentiel',
};

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = yesterday.toISOString().slice(0, 10);
  const key = d.toISOString().slice(0, 10);
  if (key === todayKey) return 'Aujourd’hui';
  if (key === yesterdayKey) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatRelative(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'À l’instant';
  if (diffMin < 60) return `${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} h`;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function formatFcfa(n?: number): string {
  if (typeof n !== 'number' || Number.isNaN(n)) return '';
  return `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
}

export const InstructorChatPanel: React.FC<InstructorChatPanelProps> = ({
  wsToken,
  wsSpace,
  authHeaders,
  initialTarget,
  onTargetConsumed,
  contextRequests = [],
  contextCourses = [],
  onUnreadChange,
}) => {
  const [workspace, setWorkspace] = useState<InstructorChatWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNREAD'>('ALL');
  const [showNewPicker, setShowNewPicker] = useState(false);

  const [draftMessage, setDraftMessage] = useState('');
  const [attachedDossier, setAttachedDossier] = useState<InstructorChatDossierRef | null>(null);
  const [pendingFiles, setPendingFiles] = useState<ChatFileAttachment[]>([]);
  const [showDossierPicker, setShowDossierPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [typingByThread, setTypingByThread] = useState<
    Record<string, { userId: string; userName: string; expiresAt: number }>
  >({});

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const typingStopTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedThreadIdRef = useRef<string | null>(null);
  selectedThreadIdRef.current = selectedThreadId;
  const currentUserIdRef = useRef<string | undefined>(undefined);
  currentUserIdRef.current = workspace?.currentUser.userId;

  const isInstructorViewer = wsSpace === 'instructor';

  const loadWorkspace = useCallback(async () => {
    try {
      const hdrs: Record<string, string> = {};
      if (authHeaders.Authorization) hdrs.Authorization = authHeaders.Authorization;
      const res = await fetch('/api/instructor-chat/overview', {
        headers: hdrs,
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json()) as InstructorChatWorkspacePayload;
      setWorkspace(data);
      onUnreadChange?.(data.unreadTotal || 0);
      setSelectedThreadId((prev) => {
        if (prev && data.threads.some((t) => t.id === prev)) return prev;
        return data.threads[0]?.id || null;
      });
    } finally {
      setLoading(false);
    }
  }, [authHeaders.Authorization, onUnreadChange]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const markThreadAsRead = useCallback(
    async (threadId: string) => {
      try {
        const res = await fetch(`/api/instructor-chat/threads/${threadId}/read`, {
          method: 'PATCH',
          headers: authHeaders,
          credentials: 'include',
        });
        if (!res.ok) return;
        const data = (await res.json()) as InstructorChatWorkspacePayload;
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                threads: data.threads,
                messages: data.messages,
                unreadTotal: data.unreadTotal,
              }
            : data,
        );
        onUnreadChange?.(data.unreadTotal || 0);
      } catch {
        // non-blocking read sync
      }
    },
    [authHeaders, onUnreadChange],
  );

  // Open or create targeted conversation from training request / course buttons
  useEffect(() => {
    if (!initialTarget) return;
    if (!initialTarget.targetUserId && !initialTarget.trainingRequestId && !initialTarget.courseId) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/instructor-chat/threads', {
          method: 'POST',
          headers: authHeaders,
          credentials: 'include',
          body: JSON.stringify(initialTarget),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as InstructorChatWorkspacePayload & {
          thread?: InstructorChatThread;
        };
        setWorkspace(data);
        onUnreadChange?.(data.unreadTotal || 0);
        if (data.thread?.id) {
          setSelectedThreadId(data.thread.id);
          setMobileShowThread(true);
        }
      } finally {
        if (!cancelled) onTargetConsumed?.();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialTarget, authHeaders, onTargetConsumed, onUnreadChange]);

  // Live WebSocket connection with automatic reconnect + state resync
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const params = new URLSearchParams();
      if (wsToken) params.set('token', wsToken);
      if (wsSpace) params.set('space', wsSpace);
      const url = resolveWsUrl(`/ws/instructor-chat?${params.toString()}`);

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setWsConnected(true);
        void loadWorkspace();
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: Record<string, unknown>;
          };
          const p = parsed.payload || {};

          if (parsed.type === 'message:created') {
            const incomingMsg = p.message as InstructorChatMessage | undefined;
            const incomingThread = p.thread as InstructorChatThread | undefined;
            if (!incomingMsg) return;

            setWorkspace((prev) => {
              if (!prev) return prev;
              const exists = prev.messages.some((m) => m.id === incomingMsg.id);
              const nextMessages = exists
                ? prev.messages
                : [...prev.messages, incomingMsg].sort((a, b) =>
                    a.createdAt.localeCompare(b.createdAt),
                  );

              let nextThreads = prev.threads;
              if (incomingThread) {
                const threadIdx = prev.threads.findIndex((t) => t.id === incomingThread.id);
                if (threadIdx >= 0) {
                  nextThreads = prev.threads.map((t) =>
                    t.id === incomingThread.id ? incomingThread : t,
                  );
                } else {
                  nextThreads = [incomingThread, ...prev.threads];
                }
                nextThreads = [...nextThreads].sort((a, b) =>
                  b.lastMessageAt.localeCompare(a.lastMessageAt),
                );
              }

              const nextUnreadTotal = nextThreads.reduce((s, t) => s + (t.unreadCount || 0), 0);
              onUnreadChange?.(nextUnreadTotal);

              return {
                ...prev,
                threads: nextThreads,
                messages: nextMessages,
                unreadTotal: nextUnreadTotal,
              };
            });

            setTypingByThread((prev) => {
              const cur = prev[incomingMsg.threadId];
              if (!cur || cur.userId !== incomingMsg.senderId) return prev;
              const copy = { ...prev };
              delete copy[incomingMsg.threadId];
              return copy;
            });

            if (
              selectedThreadIdRef.current === incomingMsg.threadId &&
              incomingMsg.senderId !== currentUserIdRef.current
            ) {
              void markThreadAsRead(incomingMsg.threadId);
            }
          } else if (parsed.type === 'thread:created') {
            const createdThread = p.thread as InstructorChatThread | undefined;
            if (!createdThread) return;
            setWorkspace((prev) => {
              if (!prev) return prev;
              if (prev.threads.some((t) => t.id === createdThread.id)) return prev;
              const nextThreads = [createdThread, ...prev.threads].sort((a, b) =>
                b.lastMessageAt.localeCompare(a.lastMessageAt),
              );
              return { ...prev, threads: nextThreads };
            });
          } else if (parsed.type === 'thread:read') {
            const threadId = String(p.threadId || '');
            const readerId = String(p.readerId || '');
            if (!threadId || !readerId) return;
            setWorkspace((prev) => {
              if (!prev) return prev;
              const nextMessages = prev.messages.map((m) =>
                m.threadId === threadId && !m.readByUserIds.includes(readerId)
                  ? { ...m, readByUserIds: [...m.readByUserIds, readerId] }
                  : m,
              );
              const nextThreads =
                readerId === prev.currentUser.userId
                  ? prev.threads.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
                  : prev.threads;
              const nextUnreadTotal = nextThreads.reduce((s, t) => s + (t.unreadCount || 0), 0);
              onUnreadChange?.(nextUnreadTotal);
              return {
                ...prev,
                messages: nextMessages,
                threads: nextThreads,
                unreadTotal: nextUnreadTotal,
              };
            });
          } else if (parsed.type === 'presence:update') {
            const userId = String(p.userId || '');
            const presence = p.presence === 'ONLINE' ? 'ONLINE' : 'OFFLINE';
            if (!userId) return;
            setWorkspace((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                contacts: prev.contacts.map((c) =>
                  c.userId === userId ? { ...c, presence } : c,
                ),
              };
            });
          } else if (parsed.type === 'typing:update') {
            const threadId = String(p.threadId || '');
            const userId = String(p.userId || '');
            const userName = String(p.userName || '');
            const isTyping = Boolean(p.isTyping);
            if (!threadId || !userId) return;
            setTypingByThread((prev) => {
              const copy = { ...prev };
              if (!isTyping) {
                delete copy[threadId];
              } else {
                copy[threadId] = {
                  userId,
                  userName,
                  expiresAt: Date.now() + 3500,
                };
              }
              return copy;
            });
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (disposed) return;
        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current = Math.min(attempt + 1, 5);
        const delay = Math.min(1200 * Math.pow(1.8, attempt), 12000);
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        setWsConnected(false);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [wsToken, wsSpace, loadWorkspace, markThreadAsRead, onUnreadChange]);

  // Periodically expire stale typing indicators
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingByThread((prev) => {
        let mutated = false;
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) {
            next[k] = v;
          } else {
            mutated = true;
          }
        }
        return mutated ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const contactPresenceMap = useMemo(() => {
    const map = new Map<string, 'ONLINE' | 'OFFLINE'>();
    for (const c of workspace?.contacts || []) {
      map.set(c.userId, c.presence);
    }
    return map;
  }, [workspace?.contacts]);

  const filteredThreads = useMemo(() => {
    const list = workspace?.threads || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
      if (filterMode === 'UNREAD' && t.unreadCount <= 0) return false;
      if (!q) return true;
      const haystack = [
        t.instructorName,
        t.instructorSpecialty,
        t.managerName,
        t.managerOrg,
        t.trainingTitle || '',
        t.lastMessagePreview,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [workspace?.threads, searchQuery, filterMode]);

  const activeThread = useMemo(() => {
    if (!workspace || !selectedThreadId) return null;
    return workspace.threads.find((t) => t.id === selectedThreadId) || null;
  }, [workspace, selectedThreadId]);

  const activeMessages = useMemo(() => {
    if (!workspace || !selectedThreadId) return [];
    return workspace.messages.filter((m) => m.threadId === selectedThreadId);
  }, [workspace, selectedThreadId]);

  useEffect(() => {
    if (!activeThread || activeThread.unreadCount <= 0) return;
    void markThreadAsRead(activeThread.id);
  }, [activeThread, markThreadAsRead]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, selectedThreadId]);

  const emitTyping = useCallback(
    (isTyping: boolean) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !selectedThreadId) return;
      ws.send(
        JSON.stringify({
          type: 'typing:update',
          payload: { threadId: selectedThreadId, isTyping },
        }),
      );
    },
    [selectedThreadId],
  );

  function handleDraftChange(val: string) {
    setDraftMessage(val);
    emitTyping(val.trim().length > 0);
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      emitTyping(false);
    }, 2200);
  }

  async function handleStartThreadWithContact(contact: InstructorChatContact) {
    setErrorBanner(null);
    setShowNewPicker(false);
    try {
      const res = await fetch('/api/instructor-chat/threads', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({ targetUserId: contact.userId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || 'Impossible d’ouvrir la conversation.');
        return;
      }
      setWorkspace(data as InstructorChatWorkspacePayload);
      onUnreadChange?.((data as InstructorChatWorkspacePayload).unreadTotal || 0);
      if (data.thread?.id) {
        setSelectedThreadId(data.thread.id);
        setMobileShowThread(true);
      }
    } catch {
      setErrorBanner('Connexion au serveur de messagerie impossible.');
    }
  }

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files;
    e.target.value = '';
    const { files, error } = await readChatFilesFromInput(picked, pendingFiles.length);
    if (error) setErrorBanner(error);
    else setErrorBanner(null);
    if (files.length > 0) {
      setPendingFiles((prev) => [...prev, ...files]);
    }
  }

  async function handleSendMessage(e?: React.FormEvent) {
    e?.preventDefault();
    if (!selectedThreadId) return;
    const text = draftMessage.trim();
    if (!text && !attachedDossier && pendingFiles.length === 0) return;

    setSending(true);
    setErrorBanner(null);
    emitTyping(false);

    try {
      const res = await fetch(`/api/instructor-chat/threads/${selectedThreadId}/messages`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          content: text,
          dossierRef: attachedDossier || undefined,
          attachments: pendingFiles.length > 0 ? pendingFiles : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || 'Échec de l’envoi du message.');
        return;
      }

      setDraftMessage('');
      setAttachedDossier(null);
      setPendingFiles([]);
      setShowDossierPicker(false);

      const payload = data as InstructorChatWorkspacePayload & {
        message?: InstructorChatMessage;
      };
      setWorkspace((prev) => {
        if (!prev) return payload;
        const mergedIds = new Set(payload.messages.map((m) => m.id));
        const extra = prev.messages.filter((m) => !mergedIds.has(m.id));
        return {
          ...payload,
          messages: [...payload.messages, ...extra].sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt),
          ),
        };
      });
      onUnreadChange?.(payload.unreadTotal || 0);
    } catch {
      setErrorBanner('Erreur réseau lors de l’envoi.');
    } finally {
      setSending(false);
    }
  }

  const counterparty = useMemo(() => {
    if (!activeThread) return null;
    if (isInstructorViewer) {
      return {
        userId: activeThread.managerId,
        name: activeThread.managerName,
        subtitle: `${activeThread.managerRoleTitle} · ${activeThread.managerOrg}`,
        avatarUrl: activeThread.managerAvatarUrl,
        presence: contactPresenceMap.get(activeThread.managerId) || 'OFFLINE',
      };
    }
    return {
      userId: activeThread.instructorId,
      name: activeThread.instructorName,
      subtitle: `${activeThread.instructorSpecialty} · ${activeThread.instructorCity}`,
      avatarUrl: activeThread.instructorAvatarUrl,
      presence: contactPresenceMap.get(activeThread.instructorId) || 'OFFLINE',
    };
  }, [activeThread, isInstructorViewer, contactPresenceMap]);

  const activeTyping = selectedThreadId ? typingByThread[selectedThreadId] : undefined;

  if (loading) {
    return (
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-12 flex items-center justify-center gap-3 text-sm text-gray-500">
        <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
        Connexion à la messagerie directe formateurs…
      </div>
    );
  }

  const contactsList = workspace?.contacts || [];

  return (
    <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-sm">
      {/* Top Status & Quick Action Bar */}
      <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 bg-gray-50/70 dark:bg-gray-950/60">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/60">
            <MessageSquare className="w-4 h-4 text-orange-600 dark:text-orange-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                {isInstructorViewer
                  ? 'Messagerie directe avec les Responsables Formations'
                  : 'Messagerie directe avec les Formateurs'}
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                  wsConnected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {wsConnected ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <Wifi className="w-3 h-3" />
                    Temps réel actif
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3" />
                    Reconnexion…
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {isInstructorViewer
                ? 'Échangez en direct sur les demandes intra-entreprise, syllabus, conventions et planning de vos sessions.'
                : 'Coordonnez les programmes, dates de cohortes et besoins pédagogiques en direct avec vos formateurs.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowNewPicker((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Nouvelle discussion
        </button>
      </div>

      {/* Optional New Conversation Picker */}
      {showNewPicker && (
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-orange-50/40 dark:bg-orange-950/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
              {isInstructorViewer
                ? 'Choisir un Responsable Formation à contacter'
                : 'Choisir un Formateur à contacter'}
            </span>
            <button
              type="button"
              onClick={() => setShowNewPicker(false)}
              className="text-xs text-gray-500 hover:text-gray-900 dark:hover:text-gray-200"
            >
              Fermer
            </button>
          </div>
          {contactsList.length === 0 ? (
            <p className="text-xs text-gray-500">Aucun contact disponible.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {contactsList.map((c) => (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() => void handleStartThreadWithContact(c)}
                  className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-orange-400 text-left flex items-center gap-2.5 transition"
                >
                  <ProfileAvatar src={c.avatarUrl} name={c.name} size="sm" tone="amber" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                        {c.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          c.presence === 'ONLINE'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-400'
                        }`}
                      >
                        {c.presence === 'ONLINE' ? 'En ligne' : 'Hors ligne'}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                      {c.roleTitle}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {errorBanner && (
        <div className="px-5 py-2.5 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      {/* Main 2-Pane Real-Time Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[560px] max-h-[700px]">
        {/* Left Pane: Thread List */}
        <div
          className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-gray-800 flex flex-col bg-white dark:bg-gray-900 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3.5 border-b border-gray-200 dark:border-gray-800 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un contact, une formation…"
                className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-gray-100 dark:bg-gray-800/70 rounded-lg">
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition ${
                  filterMode === 'ALL'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Toutes ({workspace?.threads.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('UNREAD')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition ${
                  filterMode === 'UNREAD'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Non lus ({workspace?.unreadTotal || 0})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Aucune conversation correspondante.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewPicker(true)}
                  className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
                >
                  Démarrer une nouvelle discussion
                </button>
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isActive = thread.id === selectedThreadId;
                const peerId = isInstructorViewer ? thread.managerId : thread.instructorId;
                const peerName = isInstructorViewer ? thread.managerName : thread.instructorName;
                const peerSub = isInstructorViewer
                  ? thread.managerRoleTitle
                  : thread.instructorSpecialty;
                const peerAvatar = isInstructorViewer
                  ? thread.managerAvatarUrl
                  : thread.instructorAvatarUrl;
                const isOnline = contactPresenceMap.get(peerId) === 'ONLINE';
                const peerTyping = typingByThread[thread.id];

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(thread.id);
                      setMobileShowThread(true);
                    }}
                    className={`w-full text-left p-3.5 transition flex items-start gap-3 ${
                      isActive
                        ? 'bg-orange-50/70 dark:bg-orange-950/30'
                        : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <ProfileAvatar src={peerAvatar} name={peerName} size="md" tone="amber" />
                      {isOnline && (
                        <span
                          title="En ligne"
                          className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-gray-900 absolute -bottom-0.5 -right-0.5"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                          {peerName}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-gray-400 shrink-0">
                          {formatRelative(thread.lastMessageAt)}
                        </span>
                      </div>

                      <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                        {peerSub}
                      </div>

                      {thread.trainingTitle && (
                        <div className="text-[11px] font-medium text-orange-700 dark:text-orange-400 truncate flex items-center gap-1">
                          <GraduationCap className="w-3 h-3 shrink-0" />
                          <span className="truncate">{thread.trainingTitle}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span
                          className={`text-xs truncate ${
                            peerTyping
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium italic'
                              : thread.unreadCount > 0
                              ? 'text-gray-900 dark:text-gray-100 font-semibold'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {peerTyping ? 'En train d’écrire…' : thread.lastMessagePreview}
                        </span>
                        {thread.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-orange-600 text-white font-mono tabular-nums text-[10px] font-bold shrink-0">
                            {thread.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active Thread Messages & Composer */}
        <div
          className={`lg:col-span-8 flex flex-col bg-gray-50/40 dark:bg-gray-950/40 ${
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread || !counterparty ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
              <div className="p-3 rounded-full bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/60">
                <MessageSquare className="w-6 h-6 text-orange-600 dark:text-orange-400" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Sélectionnez une conversation
                </h4>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {isInstructorViewer
                    ? 'Choisissez un échange à gauche ou démarrez une nouvelle discussion avec un responsable de formation.'
                    : 'Choisissez un échange à gauche ou contactez un formateur certifié.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewPicker(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouvelle discussion
              </button>
            </div>
          ) : (
            <>
              {/* Active Conversation Header */}
              <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="lg:hidden p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300"
                    aria-label="Retour aux conversations"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <ProfileAvatar
                    src={counterparty.avatarUrl}
                    name={counterparty.name}
                    size="md"
                    tone="amber"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                        {counterparty.name}
                      </h4>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          counterparty.presence === 'ONLINE'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-gray-400'
                        }`}
                      >
                        {counterparty.presence === 'ONLINE' ? 'En ligne' : 'Hors ligne'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {counterparty.subtitle}
                    </p>
                  </div>
                </div>

                {activeThread.trainingTitle && (
                  <div className="text-right hidden sm:block max-w-xs">
                    <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">
                      {activeThread.trainingTitle}
                    </div>
                    {activeThread.desiredStartDate && (
                      <div className="text-[11px] font-mono tabular-nums text-gray-500 flex items-center justify-end gap-1">
                        <Calendar className="w-3 h-3" />
                        Session cible : {activeThread.desiredStartDate}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {activeMessages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-gray-500 dark:text-gray-400">
                    Conversation prête. Envoyez votre premier message ci-dessous.
                  </div>
                ) : (
                  activeMessages.map((msg, idx) => {
                    const isMine = msg.senderId === workspace?.currentUser.userId;
                    const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
                    const showDay =
                      !prevMsg || formatDayLabel(prevMsg.createdAt) !== formatDayLabel(msg.createdAt);
                    const readByCounterparty = msg.readByUserIds.includes(counterparty.userId);

                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="flex items-center justify-center my-2">
                            <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500">
                              {formatDayLabel(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div className={`flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                          {!isMine && (
                            <ProfileAvatar
                              src={msg.senderAvatarUrl || counterparty.avatarUrl}
                              name={msg.senderName}
                              size="xs"
                              tone="amber"
                            />
                          )}

                          <div className={`max-w-[78%] space-y-1 ${isMine ? 'items-end flex flex-col' : ''}`}>
                            <div
                              className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed border ${
                                isMine
                                  ? 'bg-orange-600 text-white border-orange-600 rounded-br-sm'
                                  : 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-800 rounded-bl-sm'
                              }`}
                            >
                              {!isMine && (
                                <div className="text-[11px] font-bold text-orange-600 dark:text-orange-400 mb-0.5">
                                  {msg.senderName} · {msg.senderRoleTitle}
                                </div>
                              )}

                              <p className="whitespace-pre-wrap break-words text-[13px]">{msg.content}</p>

                              <MessageAttachmentList attachments={msg.attachments} isMine={isMine} />

                              {msg.dossierRef && (
                                <div
                                  className={`mt-2.5 p-2.5 rounded-xl border text-xs space-y-1 ${
                                    isMine
                                      ? 'bg-orange-700/60 border-orange-400/50 text-white'
                                      : 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800 text-gray-800 dark:text-gray-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 font-semibold">
                                    <span className="inline-flex items-center gap-1.5">
                                      <FileText className="w-3.5 h-3.5 shrink-0" />
                                      {msg.dossierRef.reference || 'Programme / Formation'}
                                    </span>
                                    {msg.dossierRef.stageLabel && (
                                      <span className="text-[10px] opacity-90">
                                        {msg.dossierRef.stageLabel}
                                      </span>
                                    )}
                                  </div>
                                  {msg.dossierRef.title && (
                                    <div className="font-bold">{msg.dossierRef.title}</div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-90 font-mono tabular-nums">
                                    {msg.dossierRef.modality && (
                                      <span>{MODALITY_LABELS[msg.dossierRef.modality]}</span>
                                    )}
                                    {msg.dossierRef.participantsCount && (
                                      <span>· {msg.dossierRef.participantsCount} apprenants</span>
                                    )}
                                    {msg.dossierRef.desiredStartDate && (
                                      <span>· {msg.dossierRef.desiredStartDate}</span>
                                    )}
                                    {typeof msg.dossierRef.amountFcfa === 'number' && (
                                      <span>· {formatFcfa(msg.dossierRef.amountFcfa)}</span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1 text-[10px] font-mono tabular-nums text-gray-400 px-1">
                              <span>{formatTime(msg.createdAt)}</span>
                              {isMine &&
                                (readByCounterparty ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-emerald-500" aria-label="Lu" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-gray-400" aria-label="Envoyé" />
                                ))}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}

                {activeTyping && activeTyping.userId !== workspace?.currentUser.userId && (
                  <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium pl-1">
                    <span className="inline-flex gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:120ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:240ms]" />
                    </span>
                    {activeTyping.userName} est en train d’écrire…
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Optional Attached Dossier Preview & Picker */}
              {attachedDossier && (
                <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-orange-800 dark:text-orange-300">
                      Dossier joint : {attachedDossier.reference || attachedDossier.title}
                    </span>
                    {attachedDossier.title && attachedDossier.reference && (
                      <span className="text-gray-600 dark:text-gray-400 ml-2 truncate">
                        {attachedDossier.title}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedDossier(null)}
                    className="text-gray-500 hover:text-gray-900 dark:hover:text-gray-100"
                    aria-label="Retirer la pièce jointe"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showDossierPicker && (contextRequests.length > 0 || contextCourses.length > 0) && (
                <div className="mx-4 mb-2 p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2 max-h-48 overflow-y-auto">
                  <div className="flex items-center justify-between text-xs font-bold text-gray-800 dark:text-gray-200">
                    <span>Joindre une demande ou un cours à votre message</span>
                    <button
                      type="button"
                      onClick={() => setShowDossierPicker(false)}
                      className="text-gray-400 hover:text-gray-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {contextRequests.map((reqItem) => (
                    <button
                      key={reqItem.id}
                      type="button"
                      onClick={() => {
                        setAttachedDossier({
                          trainingRequestId: reqItem.id,
                          courseId: reqItem.courseId,
                          reference: reqItem.reference,
                          title: reqItem.title,
                          desiredStartDate: reqItem.desiredStartDate,
                          modality: reqItem.modality,
                          participantsCount: reqItem.participantsCount,
                          amountFcfa: reqItem.quotedAmountFcfa ?? reqItem.budgetEstimatedFcfa,
                          stageLabel: reqItem.stage,
                        });
                        setShowDossierPicker(false);
                      }}
                      className="w-full text-left p-2 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/30 border border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {reqItem.reference} · {reqItem.title}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {reqItem.organizationName} · {reqItem.participantsCount} participants
                          </div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] font-semibold shrink-0">
                        {formatFcfa(reqItem.quotedAmountFcfa ?? reqItem.budgetEstimatedFcfa)}
                      </span>
                    </button>
                  ))}

                  {contextCourses.map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => {
                        setAttachedDossier({
                          courseId: course.id,
                          title: course.title,
                          desiredStartDate: course.nextSessionDate,
                          modality: course.modality,
                          stageLabel: course.category,
                        });
                        setShowDossierPicker(false);
                      }}
                      className="w-full text-left p-2 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/30 border border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <BookOpen className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {course.title}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {course.category} · {MODALITY_LABELS[course.modality]}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] font-semibold shrink-0 text-emerald-700 dark:text-emerald-400">
                        Sur devis
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="p-3.5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2"
              >
                <PendingChatAttachments
                  attachments={pendingFiles}
                  onRemove={(id) => setPendingFiles((prev) => prev.filter((f) => f.id !== id))}
                />

                <div className="flex items-end gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={DIRECT_CHAT_FILE_ACCEPT}
                    onChange={(e) => void handleFilePick(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Joindre un fichier (PDF, Excel, PowerPoint, Word, PNG, JPG, TXT…)"
                    className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {(contextRequests.length > 0 || contextCourses.length > 0) && (
                    <button
                      type="button"
                      onClick={() => setShowDossierPicker((v) => !v)}
                      title="Joindre une demande ou un cours"
                      className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                  )}

                  <textarea
                    rows={1}
                    value={draftMessage}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder={`Écrire un message à ${counterparty.name}…`}
                    className="flex-1 resize-none px-3.5 py-2.5 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 max-h-28"
                  />

                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!draftMessage.trim() && !attachedDossier && pendingFiles.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold transition shrink-0"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Envoyer
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
