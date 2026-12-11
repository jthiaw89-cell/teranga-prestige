import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCheck,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { resolveWsUrl } from '../lib/apiBase';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import type {
  AuthSpace,
  ChatFileAttachment,
  ProviderChatContact,
  ProviderChatMessage,
  ProviderChatQuoteRef,
  ProviderChatThread,
  ProviderChatWorkspacePayload,
  ProviderServiceRequest,
} from '../types';
import { MessageAttachmentList, PendingChatAttachments } from './ui/ChatAttachments';
import { CompanyLogo, ProfileAvatar } from './ui/MediaAvatar';

export interface ProviderChatInitialTarget {
  targetUserId?: string;
  requestId?: string;
  offerId?: string;
  eventTitle?: string;
  eventDate?: string;
}

interface ProviderChatPanelProps {
  wsToken: string;
  wsSpace: AuthSpace;
  authHeaders: Record<string, string>;
  initialTarget?: ProviderChatInitialTarget | null;
  onTargetConsumed?: () => void;
  contextRequests?: ProviderServiceRequest[];
  onUnreadChange?: (unreadTotal: number) => void;
}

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

export const ProviderChatPanel: React.FC<ProviderChatPanelProps> = ({
  wsToken,
  wsSpace,
  authHeaders,
  initialTarget,
  onTargetConsumed,
  contextRequests = [],
  onUnreadChange,
}) => {
  const [workspace, setWorkspace] = useState<ProviderChatWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNREAD'>('ALL');
  const [showNewPicker, setShowNewPicker] = useState(false);

  const [draftMessage, setDraftMessage] = useState('');
  const [attachedQuoteRef, setAttachedQuoteRef] = useState<ProviderChatQuoteRef | null>(null);
  const [pendingFiles, setPendingFiles] = useState<ChatFileAttachment[]>([]);
  const [showQuotePicker, setShowQuotePicker] = useState(false);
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

  const isProviderViewer = wsSpace === 'provider';

  const loadWorkspace = useCallback(async () => {
    try {
      const hdrs: Record<string, string> = {};
      if (authHeaders.Authorization) hdrs.Authorization = authHeaders.Authorization;
      const res = await fetch('/api/provider-chat/overview', {
        headers: hdrs,
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json()) as ProviderChatWorkspacePayload;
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
        const res = await fetch(`/api/provider-chat/threads/${threadId}/read`, {
          method: 'PATCH',
          headers: authHeaders,
          credentials: 'include',
        });
        if (!res.ok) return;
        const data = (await res.json()) as ProviderChatWorkspacePayload;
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

  // Open or create targeted thread when requested from request/mission/catalog buttons
  useEffect(() => {
    if (!initialTarget) return;
    if (!initialTarget.targetUserId && !initialTarget.requestId) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/provider-chat/threads', {
          method: 'POST',
          headers: authHeaders,
          credentials: 'include',
          body: JSON.stringify(initialTarget),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as ProviderChatWorkspacePayload & {
          thread?: ProviderChatThread;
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

  // Live WebSocket connection with automatic reconnect + resync
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const params = new URLSearchParams();
      if (wsToken) params.set('token', wsToken);
      if (wsSpace) params.set('space', wsSpace);
      const url = resolveWsUrl(`/ws/provider-chat?${params.toString()}`);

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
            const incomingMsg = p.message as ProviderChatMessage | undefined;
            const incomingThread = p.thread as ProviderChatThread | undefined;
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

            // Clear typing badge for sender
            setTypingByThread((prev) => {
              const cur = prev[incomingMsg.threadId];
              if (!cur || cur.userId !== incomingMsg.senderId) return prev;
              const copy = { ...prev };
              delete copy[incomingMsg.threadId];
              return copy;
            });

            // If this thread is currently open and the message is from counterparty, mark read immediately
            if (
              selectedThreadIdRef.current === incomingMsg.threadId &&
              incomingMsg.senderId !== workspace?.currentUser.userId
            ) {
              void markThreadAsRead(incomingMsg.threadId);
            }
          } else if (parsed.type === 'thread:created') {
            const createdThread = p.thread as ProviderChatThread | undefined;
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
          // ignore malformed event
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
  }, [wsToken, wsSpace, loadWorkspace, markThreadAsRead, onUnreadChange, workspace?.currentUser.userId]);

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
        t.providerName,
        t.providerCompany,
        t.organizerName,
        t.organizerOrg,
        t.eventTitle || '',
        t.offerTitle || '',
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
    if (!workspace || !activeThread) return [];
    return workspace.messages.filter((m) => m.threadId === activeThread.id);
  }, [workspace, activeThread]);

  // Auto-mark selected thread as read when opened
  useEffect(() => {
    if (activeThread && activeThread.unreadCount > 0) {
      void markThreadAsRead(activeThread.id);
    }
  }, [activeThread, markThreadAsRead]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, activeThread?.id]);

  const emitTyping = useCallback((threadId: string, isTyping: boolean) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'typing:update',
          payload: { threadId, isTyping },
        }),
      );
    }
  }, []);

  const handleDraftChange = (val: string) => {
    setDraftMessage(val);
    if (!activeThread) return;
    emitTyping(activeThread.id, val.trim().length > 0);
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      if (activeThread) emitTyping(activeThread.id, false);
    }, 2200);
  };

  const handleStartConversation = async (contact: ProviderChatContact) => {
    setShowNewPicker(false);
    setErrorBanner(null);
    const res = await fetch('/api/provider-chat/threads', {
      method: 'POST',
      headers: authHeaders,
      credentials: 'include',
      body: JSON.stringify({ targetUserId: contact.userId }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setErrorBanner(err.error || 'Impossible d’ouvrir cette conversation.');
      return;
    }
    const data = (await res.json()) as ProviderChatWorkspacePayload & {
      thread?: ProviderChatThread;
    };
    setWorkspace(data);
    onUnreadChange?.(data.unreadTotal || 0);
    if (data.thread?.id) {
      setSelectedThreadId(data.thread.id);
      setMobileShowThread(true);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files;
    e.target.value = '';
    const { files, error } = await readChatFilesFromInput(picked, pendingFiles.length);
    if (error) setErrorBanner(error);
    else setErrorBanner(null);
    if (files.length > 0) {
      setPendingFiles((prev) => [...prev, ...files]);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeThread || sending) return;
    const text = draftMessage.trim();
    if (!text && !attachedQuoteRef && pendingFiles.length === 0) return;

    setSending(true);
    setErrorBanner(null);
    emitTyping(activeThread.id, false);

    try {
      const res = await fetch(`/api/provider-chat/threads/${activeThread.id}/messages`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({
          content: text,
          quoteRef: attachedQuoteRef || undefined,
          attachments: pendingFiles.length > 0 ? pendingFiles : undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorBanner(err.error || 'Échec de l’envoi du message.');
        return;
      }

      const data = (await res.json()) as ProviderChatWorkspacePayload & {
        message?: ProviderChatMessage;
      };
      setWorkspace((prev) => {
        if (!prev) return data;
        // Idempotent merge in case WS frame already delivered the message
        const mergedMsgMap = new Map<string, ProviderChatMessage>();
        for (const m of prev.messages) mergedMsgMap.set(m.id, m);
        for (const m of data.messages) mergedMsgMap.set(m.id, m);
        const nextMessages = Array.from(mergedMsgMap.values()).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        );
        return {
          ...data,
          messages: nextMessages,
        };
      });
      onUnreadChange?.(data.unreadTotal || 0);
      setDraftMessage('');
      setAttachedQuoteRef(null);
      setPendingFiles([]);
      setShowQuotePicker(false);
    } finally {
      setSending(false);
    }
  };

  const getCounterpartyMeta = (t: ProviderChatThread) => {
    if (isProviderViewer) {
      return {
        userId: t.organizerId,
        name: t.organizerName,
        subtitle: `${t.organizerRoleTitle} · ${t.organizerOrg}`,
        avatarUrl: t.organizerAvatarUrl,
        companyLogoUrl: undefined,
        presence: contactPresenceMap.get(t.organizerId) || 'OFFLINE',
      };
    }
    return {
      userId: t.providerId,
      name: t.providerName,
      subtitle: t.providerCompany,
      avatarUrl: t.providerAvatarUrl,
      companyLogoUrl: t.providerLogoUrl,
      presence: contactPresenceMap.get(t.providerId) || 'OFFLINE',
    };
  };

  if (loading) {
    return (
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-12 flex items-center justify-center gap-3 text-sm text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
        Connexion à la messagerie temps réel…
      </div>
    );
  }

  const activeCounterparty = activeThread ? getCounterpartyMeta(activeThread) : null;
  const activeTyping = activeThread ? typingByThread[activeThread.id] : undefined;

  return (
    <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-sm">
      {errorBanner && (
        <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-800 flex items-center justify-between text-xs font-medium text-rose-700 dark:text-rose-300">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="hover:underline">
            Fermer
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[580px] max-h-[720px]">
        {/* LEFT PANE: Conversations & Directory */}
        <div
          className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-gray-800 flex flex-col bg-gray-50/50 dark:bg-gray-950/50 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Left Header */}
          <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-amber-500" />
                  {isProviderViewer ? 'Organisateurs d’événements' : 'Messagerie prestataires'}
                </h3>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {wsConnected ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      <Wifi className="w-3 h-3" />
                      Temps réel actif
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                      <WifiOff className="w-3 h-3" />
                      Reconnexion…
                    </span>
                  )}
                  <span className="text-gray-300 dark:text-gray-700">·</span>
                  <span className="text-[11px] font-mono tabular-nums text-gray-500">
                    {workspace?.threads.length || 0} fil(s)
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowNewPicker((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau
              </button>
            </div>

            {showNewPicker && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {isProviderViewer ? 'Contacter un organisateur' : 'Contacter un prestataire'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewPicker(false)}
                    className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {(workspace?.contacts || []).map((c) => (
                    <button
                      key={c.userId}
                      type="button"
                      onClick={() => void handleStartConversation(c)}
                      className="w-full text-left px-2.5 py-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-amber-400 flex items-center gap-2.5 transition"
                    >
                      <div className="relative">
                        <ProfileAvatar src={c.avatarUrl} name={c.name} size="sm" tone="amber" />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-gray-900 ${
                            c.presence === 'ONLINE' ? 'bg-emerald-500' : 'bg-gray-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                          {c.name}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                          {c.roleTitle} · {c.organizationName}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Search & Filter */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un contact, événement…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterMode('ALL')}
                  className={`px-2.5 py-1.5 ${
                    filterMode === 'ALL'
                      ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                      : 'bg-white dark:bg-gray-900 text-gray-500'
                  }`}
                >
                  Toutes
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('UNREAD')}
                  className={`px-2.5 py-1.5 ${
                    filterMode === 'UNREAD'
                      ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                      : 'bg-white dark:bg-gray-900 text-gray-500'
                  }`}
                >
                  Non lues
                </button>
              </div>
            </div>
          </div>

          {/* Thread List */}
          <div className="flex-1 overflow-y-auto divide-y divide-gray-200/70 dark:divide-gray-800/80">
            {filteredThreads.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500 dark:text-gray-400 space-y-2">
                <p>Aucune conversation trouvée.</p>
                <button
                  type="button"
                  onClick={() => setShowNewPicker(true)}
                  className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                >
                  Démarrer une discussion directe
                </button>
              </div>
            ) : (
              filteredThreads.map((t) => {
                const cp = getCounterpartyMeta(t);
                const selected = t.id === selectedThreadId;
                const isTypingHere = Boolean(typingByThread[t.id]);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(t.id);
                      setMobileShowThread(true);
                    }}
                    className={`w-full text-left p-3.5 transition flex items-start gap-3 ${
                      selected
                        ? 'bg-amber-50/70 dark:bg-amber-950/25 border-l-2 border-l-amber-500'
                        : 'hover:bg-white dark:hover:bg-gray-900/70'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <ProfileAvatar src={cp.avatarUrl} name={cp.name} size="md" tone="amber" />
                      <span
                        title={cp.presence === 'ONLINE' ? 'En ligne' : 'Hors ligne'}
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-gray-900 ${
                          cp.presence === 'ONLINE' ? 'bg-emerald-500' : 'bg-gray-400'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                          {cp.name}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-gray-400 shrink-0">
                          {formatRelative(t.lastMessageAt)}
                        </span>
                      </div>

                      <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                        {cp.subtitle}
                      </div>

                      {t.eventTitle && (
                        <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 truncate">
                          {t.eventTitle}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span
                          className={`text-xs truncate ${
                            isTypingHere
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium italic'
                              : t.unreadCount > 0
                              ? 'text-gray-900 dark:text-gray-100 font-semibold'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {isTypingHere ? 'En train d’écrire…' : t.lastMessagePreview}
                        </span>
                        {t.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-gray-950 font-mono tabular-nums text-[10px] font-bold shrink-0">
                            {t.unreadCount}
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

        {/* RIGHT PANE: Active Conversation Stream */}
        <div
          className={`lg:col-span-8 flex flex-col bg-white dark:bg-gray-900 ${
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread || !activeCounterparty ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 text-gray-500 dark:text-gray-400">
              <MessageSquare className="w-10 h-10 text-gray-300 dark:text-gray-700" />
              <div className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Sélectionnez une discussion ou démarrez un nouvel échange
              </div>
              <p className="text-xs max-w-md">
                Discutez directement en temps réel avec les organisateurs pour coordonner les détails logistiques, devis et horaires d’installation.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="lg:hidden p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="relative shrink-0">
                    <ProfileAvatar
                      src={activeCounterparty.avatarUrl}
                      name={activeCounterparty.name}
                      size="md"
                      tone="amber"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-gray-900 ${
                        activeCounterparty.presence === 'ONLINE'
                          ? 'bg-emerald-500'
                          : 'bg-gray-400'
                      }`}
                    />
                  </div>
                  {activeCounterparty.companyLogoUrl && (
                    <CompanyLogo
                      src={activeCounterparty.companyLogoUrl}
                      name={activeCounterparty.subtitle}
                      size="sm"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                        {activeCounterparty.name}
                      </h4>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          activeCounterparty.presence === 'ONLINE'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        {activeCounterparty.presence === 'ONLINE' ? 'En ligne' : 'Hors ligne'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {activeCounterparty.subtitle}
                    </p>
                  </div>
                </div>

                {(activeThread.eventTitle || activeThread.offerTitle) && (
                  <div className="text-right max-w-xs">
                    {activeThread.eventTitle && (
                      <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">
                        {activeThread.eventTitle}
                      </div>
                    )}
                    <div className="text-[11px] font-mono text-gray-500 dark:text-gray-400 flex items-center justify-end gap-1.5">
                      {activeThread.eventDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {activeThread.eventDate}
                        </span>
                      )}
                      {activeThread.offerTitle && (
                        <span className="truncate">· {activeThread.offerTitle}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/40 dark:bg-gray-950/40">
                {activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs text-gray-400 py-12">
                    Aucun message dans ce fil pour l’instant. Envoyez votre premier message ci-dessous.
                  </div>
                ) : (
                  activeMessages.map((msg, idx) => {
                    const isMine = msg.senderId === workspace?.currentUser.userId;
                    const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
                    const showDay =
                      !prevMsg ||
                      msg.createdAt.slice(0, 10) !== prevMsg.createdAt.slice(0, 10);
                    const readByCounterparty = msg.readByUserIds.some(
                      (uid) => uid !== msg.senderId,
                    );

                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="flex items-center justify-center my-2">
                            <span className="px-2.5 py-0.5 rounded border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-[10px] font-mono uppercase tracking-wider text-gray-500">
                              {formatDayLabel(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${
                            isMine ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {!isMine && (
                            <ProfileAvatar
                              src={msg.senderAvatarUrl}
                              name={msg.senderName}
                              size="xs"
                              tone="amber"
                            />
                          )}

                          <div
                            className={`max-w-[78%] rounded-xl px-3.5 py-2.5 border text-sm space-y-1.5 ${
                              isMine
                                ? 'bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 border-gray-900 dark:border-amber-400'
                                : 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 border-gray-200 dark:border-gray-800'
                            }`}
                          >
                            {!isMine && (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                {msg.senderName}
                              </div>
                            )}

                            {msg.quoteRef && (
                              <div
                                className={`p-2 rounded-lg border text-xs space-y-0.5 ${
                                  isMine
                                    ? 'bg-white/10 dark:bg-gray-950/15 border-white/20 dark:border-gray-950/20'
                                    : 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-semibold">
                                  <span className="inline-flex items-center gap-1">
                                    <FileText className="w-3 h-3" />
                                    {msg.quoteRef.quoteNumber || 'Dossier prestation'}
                                  </span>
                                  {msg.quoteRef.amountFcfa !== undefined && (
                                    <span className="tabular-nums">
                                      {formatFcfa(msg.quoteRef.amountFcfa)}
                                    </span>
                                  )}
                                </div>
                                {msg.quoteRef.eventTitle && (
                                  <div className="font-medium truncate">
                                    {msg.quoteRef.eventTitle}
                                  </div>
                                )}
                                {(msg.quoteRef.stageLabel || msg.quoteRef.eventDate) && (
                                  <div className="text-[10px] opacity-80 font-mono">
                                    {[msg.quoteRef.stageLabel, msg.quoteRef.eventDate]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                            )}

                            <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>

                            <MessageAttachmentList attachments={msg.attachments} isMine={isMine} />

                            <div
                              className={`flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums ${
                                isMine
                                  ? 'text-gray-300 dark:text-gray-800'
                                  : 'text-gray-400 dark:text-gray-500'
                              }`}
                            >
                              <span>{formatTime(msg.createdAt)}</span>
                              {isMine &&
                                (readByCounterparty ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-800" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                ))}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Typing Status Bar */}
              {activeTyping && (
                <div className="px-4 py-1.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {activeTyping.userName} est en train d’écrire…
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="p-3.5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2.5"
              >
                {attachedQuoteRef && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                        {attachedQuoteRef.quoteNumber || 'Dossier'}
                      </span>{' '}
                      <span className="text-gray-700 dark:text-gray-300 truncate">
                        — {attachedQuoteRef.eventTitle} ({formatFcfa(attachedQuoteRef.amountFcfa)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedQuoteRef(null)}
                      className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {showQuotePicker && contextRequests.length > 0 && (
                  <div className="p-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 max-h-36 overflow-y-auto space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-gray-500 px-1">
                      Joindre un dossier / devis existant
                    </div>
                    {contextRequests.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setAttachedQuoteRef({
                            requestId: r.id,
                            quoteNumber: r.quoteNumber || r.orderNumber || r.invoiceNumber,
                            offerTitle: r.offerTitle,
                            eventTitle: `${r.eventType} — ${r.clientCompany}`,
                            eventDate: r.eventDate,
                            amountFcfa: r.amountFcfa,
                            stageLabel: r.stage,
                          });
                          setShowQuotePicker(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-amber-400 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="truncate font-medium text-gray-800 dark:text-gray-200">
                          {r.eventType} — {r.clientCompany}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                          {formatFcfa(r.amountFcfa)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <PendingChatAttachments
                  attachments={pendingFiles}
                  onRemove={(id) => setPendingFiles((prev) => prev.filter((f) => f.id !== id))}
                />

                <div className="flex items-end gap-2">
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
                    className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {contextRequests.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowQuotePicker((v) => !v)}
                      title="Joindre une référence de devis ou prestation"
                      className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 shrink-0"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                  )}

                  <textarea
                    rows={2}
                    value={draftMessage}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder="Écrire un message en direct… (Entrée pour envoyer)"
                    className="flex-1 px-3.5 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg resize-none focus:outline-none focus:border-amber-400"
                  />

                  <button
                    type="submit"
                    disabled={
                      sending ||
                      (!draftMessage.trim() && !attachedQuoteRef && pendingFiles.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-gray-950 text-xs font-bold shrink-0 transition"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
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
