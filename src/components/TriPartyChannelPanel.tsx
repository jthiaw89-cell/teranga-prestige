import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Lock,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import type { AuthSpace, ChatFileAttachment, TriPartyChannelRecord } from '../types';
import { MessageAttachmentList, PendingChatAttachments } from './ui/ChatAttachments';
import { ProfileAvatar } from './ui/MediaAvatar';

interface TriPartyChannelPanelProps {
  authSpace: 'client' | 'intranet' | 'provider' | 'instructor';
  initialChannelId?: string;
  sourceKind?: 'EVENT' | 'TRAINING';
  sourceId?: string;
  defaultSourceKind?: 'EVENT' | 'TRAINING';
  canManage?: boolean;
  onChannelsChanged?: () => void;
  onCloseModal?: () => void;
  compact?: boolean;
}

interface EligibleDossierItem {
  sourceKind: 'EVENT' | 'TRAINING';
  sourceId: string;
  reference: string;
  title: string;
  stage: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  partnerId: string;
  partnerKind: 'PROVIDER' | 'INSTRUCTOR';
  partnerName: string;
  partnerCompany: string;
  depositRequiredFcfa: number;
  depositPaidFcfa: number;
  isDepositPaid: boolean;
  existingChannelId?: string;
  scheduledDate?: string;
}

interface CatalogProviderItem {
  id: string;
  name: string;
  companyName: string;
  email: string;
}

interface CatalogInstructorItem {
  id: string;
  name: string;
  specialty: string;
  email: string;
}

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`;
}

function formatDiscordDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function getMessageDateKey(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDayDividerLabel(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.getDate();
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(d);
  const capitalizedMonth = month.charAt(0).toUpperCase() + month.slice(1);
  return `${day} ${capitalizedMonth} ${d.getFullYear()}`;
}

function getMessageRoleVisual(
  senderSpace: AuthSpace,
  partnerKind: 'PROVIDER' | 'INSTRUCTOR',
) {
  if (senderSpace === 'intranet') {
    return {
      shortTag: 'Responsable',
      nameClass: 'text-amber-600 dark:text-[#E59838]',
      avatarTone: 'amber' as const,
      Icon: ShieldCheck,
      iconClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  if (senderSpace === 'client') {
    return {
      shortTag: 'Client',
      nameClass: 'text-sky-700 dark:text-sky-400',
      avatarTone: 'blue' as const,
      Icon: Building2,
      iconClass: 'text-sky-600 dark:text-sky-400',
    };
  }
  if (senderSpace === 'instructor' || partnerKind === 'INSTRUCTOR') {
    return {
      shortTag: 'Formateur',
      nameClass: 'text-purple-700 dark:text-purple-400',
      avatarTone: 'purple' as const,
      Icon: GraduationCap,
      iconClass: 'text-purple-600 dark:text-purple-400',
    };
  }
  return {
    shortTag: 'Prestataire',
    nameClass: 'text-emerald-700 dark:text-emerald-400',
    avatarTone: 'emerald' as const,
    Icon: Briefcase,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
  };
}

function getChannelStatusMeta(status?: 'ACTIF' | 'CLOTURE' | 'ARCHIVE') {
  if (status === 'CLOTURE') {
    return {
      label: 'Clôturé',
      badgeClass:
        'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-800',
    };
  }
  if (status === 'ARCHIVE') {
    return {
      label: 'Archivé',
      badgeClass:
        'bg-gray-100 text-gray-700 border-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700',
    };
  }
  return {
    label: 'Actif',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-800',
  };
}

export const TriPartyChannelPanel: React.FC<TriPartyChannelPanelProps> = ({
  authSpace,
  initialChannelId,
  sourceKind,
  sourceId,
  defaultSourceKind,
  canManage,
  onChannelsChanged,
  onCloseModal,
  compact = false,
}) => {
  const effectiveCanManage = canManage ?? authSpace === 'intranet';

  const [channels, setChannels] = useState<TriPartyChannelRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialChannelId || '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIF' | 'CLOSED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [attachments, setAttachments] = useState<ChatFileAttachment[]>([]);
  const [sending, setSending] = useState(false);

  // Delete inline confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Eligible dossiers & catalogs (for Create & Edit partner selection)
  const [eligibleDossiers, setEligibleDossiers] = useState<EligibleDossierItem[]>([]);
  const [providersCatalog, setProvidersCatalog] = useState<CatalogProviderItem[]>([]);
  const [instructorsCatalog, setInstructorsCatalog] = useState<CatalogInstructorItem[]>([]);
  const [dossiersLoading, setDossiersLoading] = useState(false);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createSourceFilter, setCreateSourceFilter] = useState<'ALL' | 'EVENT' | 'TRAINING'>(
    defaultSourceKind || 'ALL',
  );
  const [selectedDossierKey, setSelectedDossierKey] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createReference, setCreateReference] = useState('');
  const [createPartnerId, setCreatePartnerId] = useState('');
  const [createNotes, setCreateNotes] = useState('');
  const [createInitialMessage, setCreateInitialMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Edit modal state
  const [editingChannel, setEditingChannel] = useState<TriPartyChannelRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editReference, setEditReference] = useState('');
  const [editStatus, setEditStatus] = useState<'ACTIF' | 'CLOTURE' | 'ARCHIVE'>('ACTIF');
  const [editPartnerId, setEditPartnerId] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editClientEmail, setEditClientEmail] = useState('');
  const [editClientCompany, setEditClientCompany] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadChannels = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch('/api/tri-party-channels', {
          headers: buildAuthHeaders(authSpace, false),
          credentials: 'include',
        });
        const parsed = await readApiJson<{ channels?: TriPartyChannelRecord[]; error?: string }>(
          res,
        );
        if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data) {
          if (!silent) {
            setError(parsed.data?.error || 'Impossible de charger les canaux tripartites.');
          }
          return;
        }
        const list = parsed.data.channels || [];
        setChannels(list);
        if (!silent) setError('');
        setSelectedId((prev) => {
          if (initialChannelId && list.some((c) => c.id === initialChannelId)) {
            return initialChannelId;
          }
          if (sourceKind && sourceId) {
            const match = list.find((c) => c.sourceKind === sourceKind && c.sourceId === sourceId);
            if (match) return match.id;
          }
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id || '';
        });
      } catch {
        if (!silent) setError('Connexion au canal tripartite interrompue.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [authSpace, initialChannelId, sourceKind, sourceId],
  );

  const loadEligibleDossiers = useCallback(async () => {
    if (!effectiveCanManage) return;
    setDossiersLoading(true);
    try {
      const res = await fetch('/api/tri-party-channels/eligible-dossiers', {
        headers: buildAuthHeaders(authSpace, false),
        credentials: 'include',
      });
      const parsed = await readApiJson<{
        dossiers?: EligibleDossierItem[];
        providersCatalog?: CatalogProviderItem[];
        instructorsCatalog?: CatalogInstructorItem[];
        error?: string;
      }>(res);
      if (res.ok && parsed.data && !parsed.isHtmlOrInvalid) {
        const list = parsed.data.dossiers || [];
        setEligibleDossiers(list);
        setProvidersCatalog(parsed.data.providersCatalog || []);
        setInstructorsCatalog(parsed.data.instructorsCatalog || []);
        return list;
      }
    } catch {
      // ignore background fetch error
    } finally {
      setDossiersLoading(false);
    }
    return [] as EligibleDossierItem[];
  }, [authSpace, effectiveCanManage]);

  useEffect(() => {
    if (initialChannelId) {
      setSelectedId(initialChannelId);
    }
  }, [initialChannelId]);

  useEffect(() => {
    void loadChannels(false);
    const timer = window.setInterval(() => {
      void loadChannels(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadChannels]);

  const filteredChannels = useMemo(() => {
    if (initialChannelId || (sourceKind && sourceId)) return channels;
    return channels.filter((c) => {
      const st = c.status || 'ACTIF';
      if (statusFilter === 'ACTIF') return st === 'ACTIF';
      if (statusFilter === 'CLOSED') return st === 'CLOTURE' || st === 'ARCHIVE';
      return true;
    });
  }, [channels, initialChannelId, sourceKind, sourceId, statusFilter]);

  const activeChannel = useMemo(() => {
    if (channels.length === 0) return null;
    if (initialChannelId) {
      const exact = channels.find((c) => c.id === initialChannelId);
      if (exact) return exact;
    }
    if (sourceKind && sourceId) {
      const match = channels.find((c) => c.sourceKind === sourceKind && c.sourceId === sourceId);
      if (match) return match;
    }
    return (
      filteredChannels.find((c) => c.id === selectedId) ||
      filteredChannels[0] ||
      channels.find((c) => c.id === selectedId) ||
      channels[0]
    );
  }, [channels, filteredChannels, initialChannelId, selectedId, sourceKind, sourceId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeChannel?.messages.length]);

  function openCreateModal() {
    setCreateError('');
    setCreateNotes('');
    setCreateInitialMessage('');
    setCreateSourceFilter(defaultSourceKind || 'ALL');
    setShowCreateModal(true);
    void loadEligibleDossiers().then((list) => {
      if (!list || list.length === 0) {
        setSelectedDossierKey('');
        return;
      }
      const preferredFilter = defaultSourceKind || 'ALL';
      const candidates = list.filter((d) =>
        preferredFilter === 'ALL' ? true : d.sourceKind === preferredFilter,
      );
      const firstOpen =
        candidates.find((d) => d.isDepositPaid && !d.existingChannelId) ||
        candidates.find((d) => !d.existingChannelId) ||
        candidates[0] ||
        list[0];
      if (firstOpen) {
        setSelectedDossierKey(`${firstOpen.sourceKind}:${firstOpen.sourceId}`);
        setCreateTitle(firstOpen.title);
        setCreateReference(firstOpen.reference);
        setCreatePartnerId(firstOpen.partnerId);
      }
    });
  }

  function handleSelectDossier(key: string) {
    setSelectedDossierKey(key);
    const found = eligibleDossiers.find((d) => `${d.sourceKind}:${d.sourceId}` === key);
    if (found) {
      setCreateTitle(found.title);
      setCreateReference(found.reference);
      setCreatePartnerId(found.partnerId);
    }
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    const chosen = eligibleDossiers.find(
      (d) => `${d.sourceKind}:${d.sourceId}` === selectedDossierKey,
    );
    if (!chosen) {
      setCreateError('Veuillez sélectionner un dossier événement ou formation.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const res = await fetch('/api/tri-party-channels', {
        method: 'POST',
        headers: buildAuthHeaders(authSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          sourceKind: chosen.sourceKind,
          sourceId: chosen.sourceId,
          title: createTitle.trim() || undefined,
          reference: createReference.trim() || undefined,
          partnerId: createPartnerId || undefined,
          notes: createNotes.trim() || undefined,
          initialMessage: createInitialMessage.trim() || undefined,
        }),
      });
      const parsed = await readApiJson<{
        channel?: TriPartyChannelRecord;
        alreadyExists?: boolean;
        error?: string;
      }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data?.channel) {
        setCreateError(parsed.data?.error || 'Impossible de créer le canal tripartite.');
        return;
      }
      const ch = parsed.data.channel;
      setShowCreateModal(false);
      setSelectedId(ch.id);
      setStatusFilter('ALL');
      setFeedbackMsg(
        parsed.data.alreadyExists
          ? `Le canal tripartite « ${ch.title} » existait déjà et a été sélectionné.`
          : `Canal tripartite « ${ch.title} » créé avec succès.`,
      );
      await loadChannels(false);
      onChannelsChanged?.();
    } catch {
      setCreateError('Erreur réseau lors de la création du canal.');
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(ch: TriPartyChannelRecord) {
    setEditingChannel(ch);
    setEditTitle(ch.title);
    setEditReference(ch.reference);
    setEditStatus(ch.status || 'ACTIF');
    setEditPartnerId(ch.partnerParticipant.id);
    setEditClientName(ch.clientParticipant.name);
    setEditClientEmail(ch.clientParticipant.email);
    setEditClientCompany(ch.clientParticipant.company);
    setEditNotes(ch.notes || '');
    setEditError('');
    if (providersCatalog.length === 0 && instructorsCatalog.length === 0) {
      void loadEligibleDossiers();
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingChannel) return;
    if (!editTitle.trim()) {
      setEditError('L’intitulé du canal est obligatoire.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      const res = await fetch(
        `/api/tri-party-channels/${encodeURIComponent(editingChannel.id)}`,
        {
          method: 'PATCH',
          headers: buildAuthHeaders(authSpace, true),
          credentials: 'include',
          body: JSON.stringify({
            title: editTitle.trim(),
            reference: editReference.trim(),
            status: editStatus,
            partnerId: editPartnerId || undefined,
            clientName: editClientName.trim() || undefined,
            clientEmail: editClientEmail.trim() || undefined,
            clientCompany: editClientCompany.trim() || undefined,
            notes: editNotes.trim(),
          }),
        },
      );
      const parsed = await readApiJson<{ channel?: TriPartyChannelRecord; error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data?.channel) {
        setEditError(parsed.data?.error || 'Impossible de modifier ce canal.');
        return;
      }
      const updated = parsed.data.channel;
      setChannels((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingChannel(null);
      setFeedbackMsg(`Canal « ${updated.title} » mis à jour.`);
      onChannelsChanged?.();
    } catch {
      setEditError('Erreur réseau lors de la modification.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete(channelId: string) {
    setDeleting(true);
    setError('');
    try {
      const res = await fetch(`/api/tri-party-channels/${encodeURIComponent(channelId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(authSpace, false),
        credentials: 'include',
      });
      const parsed = await readApiJson<{ deletedId?: string; error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid) {
        setError(parsed.data?.error || 'Impossible de supprimer ce canal tripartite.');
        return;
      }
      setConfirmDeleteId(null);
      setChannels((prev) => {
        const next = prev.filter((c) => c.id !== channelId);
        if (selectedId === channelId) {
          setSelectedId(next[0]?.id || '');
        }
        return next;
      });
      setFeedbackMsg('Canal tripartite supprimé.');
      onChannelsChanged?.();
    } catch {
      setError('Erreur réseau lors de la suppression du canal.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files;
    e.target.value = '';
    const { files, error: fileErr } = await readChatFilesFromInput(picked, attachments.length);
    if (fileErr) setError(fileErr);
    if (files.length > 0) {
      setAttachments((prev) => [...prev, ...files]);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChannel || (!messageInput.trim() && attachments.length === 0)) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch(
        `/api/tri-party-channels/${encodeURIComponent(activeChannel.id)}/messages`,
        {
          method: 'POST',
          headers: buildAuthHeaders(authSpace, true),
          credentials: 'include',
          body: JSON.stringify({
            content: messageInput.trim(),
            attachments: attachments.length > 0 ? attachments : undefined,
          }),
        },
      );
      const parsed = await readApiJson<{ channel?: TriPartyChannelRecord; error?: string }>(res);
      if (!res.ok || parsed.isHtmlOrInvalid || !parsed.data?.channel) {
        setError(parsed.data?.error || 'Impossible d’envoyer le message.');
        return;
      }
      const updated = parsed.data.channel;
      setChannels((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setMessageInput('');
      setAttachments([]);
    } catch {
      setError('Erreur réseau lors de l’envoi du message.');
    } finally {
      setSending(false);
    }
  }

  const isStandaloneManagerView = !initialChannelId && !(sourceKind && sourceId);
  const showChannelList = isStandaloneManagerView && filteredChannels.length >= 1;

  const filteredModalDossiers = useMemo(() => {
    return eligibleDossiers.filter((d) =>
      createSourceFilter === 'ALL' ? true : d.sourceKind === createSourceFilter,
    );
  }, [eligibleDossiers, createSourceFilter]);

  const selectedModalDossier = useMemo(() => {
    return eligibleDossiers.find((d) => `${d.sourceKind}:${d.sourceId}` === selectedDossierKey);
  }, [eligibleDossiers, selectedDossierKey]);

  if (loading && channels.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 text-center text-xs text-gray-500">
        Chargement du canal de discussion tripartite…
      </div>
    );
  }

  const activeStatusMeta = activeChannel ? getChannelStatusMeta(activeChannel.status) : null;
  const isChannelReadOnly =
    activeChannel?.status === 'CLOTURE' || activeChannel?.status === 'ARCHIVE';

  return (
    <div className="space-y-3">
      {/* Top Management Bar (always visible in standalone manager view, even when empty) */}
      {isStandaloneManagerView && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-gray-900 dark:text-gray-100">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>Canaux tripartites Client · Responsable · Partenaire</span>
              <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                {channels.length}
              </span>
            </div>

            <div className="inline-flex items-center rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 p-0.5 text-[11px]">
              {(
                [
                  { id: 'ALL', label: 'Tous' },
                  { id: 'ACTIF', label: 'Actifs' },
                  { id: 'CLOSED', label: 'Clôturés / Archivés' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-xs'
                      : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadChannels(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualiser
            </button>
            {effectiveCanManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau canal
              </button>
            )}
          </div>
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg('')}
            className="font-semibold text-emerald-700 dark:text-emerald-300 ml-3"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Empty state */}
      {!activeChannel ? (
        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>Canaux tripartites Client · Responsable · Partenaire</span>
            </div>
            {onCloseModal && (
              <button
                type="button"
                onClick={onCloseModal}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {error ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Aucun canal tripartite ouvert pour le moment. Le canal entre le client, le responsable et le prestataire ou formateur est créé après le paiement de l’acompte de 50%.
            </p>
          )}
          {effectiveCanManage && (
            <div className="pt-1">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter un nouveau canal tripartite
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          className={`rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-gray-900 overflow-hidden shadow-sm ${
            compact ? '' : 'space-y-0'
          }`}
        >
          {/* Active Channel Header */}
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <Users className="w-4 h-4" />
                  Canal Tripartite · Client · Responsable ·{' '}
                  {activeChannel.partnerParticipant.kind === 'PROVIDER'
                    ? 'Prestataire'
                    : 'Formateur'}
                </span>
                {activeStatusMeta && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${activeStatusMeta.badgeClass}`}
                  >
                    {activeChannel.status === 'ARCHIVE' && <Archive className="w-3 h-3" />}
                    {activeChannel.status === 'CLOTURE' && <Lock className="w-3 h-3" />}
                    {activeStatusMeta.label}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Acompte 50% réglé ({formatFcfa(activeChannel.depositPaidFcfa)})
                </span>
                <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                  Réf. {activeChannel.reference}
                </span>
              </div>
              <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                {activeChannel.title}
              </h4>
              {activeChannel.notes && (
                <p className="text-[11px] text-gray-600 dark:text-gray-400">
                  {activeChannel.notes}
                </p>
              )}

              {/* 3 Participants Row */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-gray-950 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200">
                  <ProfileAvatar
                    src={activeChannel.clientParticipant.avatarUrl}
                    name={activeChannel.clientParticipant.name}
                    size="xs"
                    tone="blue"
                  />
                  <span>
                    <strong>Client :</strong> {activeChannel.clientParticipant.name} (
                    {activeChannel.clientParticipant.company})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-gray-950 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200">
                  <ProfileAvatar
                    src={activeChannel.managerParticipant.avatarUrl}
                    name={activeChannel.managerParticipant.name}
                    size="xs"
                    tone="amber"
                  />
                  <span>
                    <strong>{activeChannel.managerParticipant.roleTitle} :</strong>{' '}
                    {activeChannel.managerParticipant.name}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-gray-950 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200">
                  <ProfileAvatar
                    src={activeChannel.partnerParticipant.avatarUrl}
                    name={activeChannel.partnerParticipant.name}
                    size="xs"
                    tone={activeChannel.partnerParticipant.kind === 'INSTRUCTOR' ? 'purple' : 'emerald'}
                  />
                  <span>
                    <strong>
                      {activeChannel.partnerParticipant.kind === 'PROVIDER'
                        ? 'Prestataire'
                        : 'Formateur'}{' '}
                      :
                    </strong>{' '}
                    {activeChannel.partnerParticipant.name}
                    {activeChannel.partnerParticipant.company
                      ? ` (${activeChannel.partnerParticipant.company})`
                      : ''}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {effectiveCanManage && !isStandaloneManagerView && !sourceId && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nouveau
                </button>
              )}
              {effectiveCanManage && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditModal(activeChannel)}
                    title="Modifier ce canal tripartite"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeChannel.id)}
                    title="Supprimer ce canal tripartite"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void loadChannels(true)}
                title="Actualiser les messages"
                className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              {onCloseModal && (
                <button
                  type="button"
                  onClick={onCloseModal}
                  aria-label="Fermer le canal tripartite"
                  className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 hover:text-gray-800"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Inline Delete Confirmation Banner (never window.confirm) */}
          {confirmDeleteId === activeChannel.id && effectiveCanManage && (
            <div className="px-5 py-3 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  Confirmer la suppression définitive du canal « {activeChannel.title} » (
                  {activeChannel.reference}) ?
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  disabled={deleting}
                  className="px-3 py-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete(activeChannel.id)}
                  disabled={deleting}
                  className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  {deleting ? 'Suppression…' : 'Confirmer la suppression'}
                </button>
              </div>
            </div>
          )}

          {/* Body: channel switcher + message stream */}
          <div className={`grid ${showChannelList ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>
            {showChannelList && (
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-gray-100 dark:border-gray-800 max-h-96 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                {filteredChannels.map((ch) => {
                  const stMeta = getChannelStatusMeta(ch.status);
                  return (
                    <div
                      key={ch.id}
                      className={`p-3.5 transition space-y-1.5 ${
                        ch.id === activeChannel.id
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-l-4 border-l-emerald-600'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(ch.id);
                            setConfirmDeleteId(null);
                          }}
                          className="flex-1 text-left min-w-0 space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-gray-500">
                            <span>{ch.reference}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded border font-sans font-semibold ${stMeta.badgeClass}`}
                            >
                              {stMeta.label}
                            </span>
                            <span className="ml-auto font-sans">{ch.messages.length} msg</span>
                          </div>
                          <div className="text-xs font-bold text-gray-900 dark:text-gray-100 line-clamp-1">
                            {ch.title}
                          </div>
                          <div className="text-[11px] text-gray-500 truncate">
                            {ch.clientParticipant.company} · {ch.partnerParticipant.name}
                          </div>
                        </button>

                        {effectiveCanManage && (
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(ch.id);
                                openEditModal(ch);
                              }}
                              title="Modifier ce canal"
                              className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(ch.id);
                                setConfirmDeleteId(ch.id);
                              }}
                              title="Supprimer ce canal"
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-gray-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className={`${showChannelList ? 'lg:col-span-8' : ''} p-4 sm:p-5 space-y-3`}>
              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
                  <span>{error}</span>
                  <button type="button" onClick={() => setError('')} className="font-semibold ml-3">
                    Fermer
                  </button>
                </div>
              )}

              <div
                className={`rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/40 dark:bg-[#2b2d31] px-2 py-3 space-y-1 overflow-y-auto ${
                  compact ? 'max-h-72' : 'max-h-[420px]'
                }`}
              >
                {activeChannel.messages.map((msg, idx) => {
                  const prevMsg = idx > 0 ? activeChannel.messages[idx - 1] : undefined;
                  const currentDayKey = getMessageDateKey(msg.createdAt);
                  const prevDayKey = prevMsg ? getMessageDateKey(prevMsg.createdAt) : '';
                  const showDayDivider = Boolean(currentDayKey && currentDayKey !== prevDayKey);

                  const roleVisual = getMessageRoleVisual(
                    msg.senderSpace,
                    activeChannel.partnerParticipant.kind,
                  );
                  const RoleIcon = roleVisual.Icon;
                  const resolvedAvatar =
                    msg.senderAvatarUrl ||
                    (msg.senderSpace === 'client'
                      ? activeChannel.clientParticipant.avatarUrl
                      : msg.senderSpace === 'intranet'
                      ? activeChannel.managerParticipant.avatarUrl
                      : activeChannel.partnerParticipant.avatarUrl);
                  const isMine = msg.senderSpace === authSpace;

                  return (
                    <React.Fragment key={msg.id}>
                      {showDayDivider && (
                        <div className="flex items-center gap-3 px-2 py-2 select-none">
                          <div className="flex-1 h-px bg-gray-200 dark:bg-white/10" />
                          <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                            {formatDayDividerLabel(msg.createdAt)}
                          </span>
                          <div className="flex-1 h-px bg-gray-200 dark:bg-white/10" />
                        </div>
                      )}

                      <div className="group flex items-start gap-3.5 px-3 py-2 rounded-lg hover:bg-white dark:hover:bg-white/[0.04] transition-colors">
                        <ProfileAvatar
                          src={resolvedAvatar}
                          name={msg.senderName}
                          size="md"
                          shape="circle"
                          tone={roleVisual.avatarTone}
                          className="mt-0.5 ring-1 ring-black/5 dark:ring-white/10"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 leading-snug">
                            <span
                              className={`text-[13.5px] font-semibold tracking-tight ${roleVisual.nameClass}`}
                            >
                              {msg.senderName}
                            </span>

                            <span
                              title={msg.senderRoleLabel}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-200/80 dark:bg-[#1e1f22] border border-gray-300/70 dark:border-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-200"
                            >
                              <RoleIcon className={`w-3 h-3 shrink-0 ${roleVisual.iconClass}`} />
                              <span>{roleVisual.shortTag}</span>
                            </span>

                            {isMine && (
                              <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500">
                                (Vous)
                              </span>
                            )}

                            <span className="text-[11.5px] tabular-nums text-gray-500 dark:text-gray-400 ml-0.5">
                              {formatDiscordDateTime(msg.createdAt)}
                            </span>
                          </div>

                          {msg.content && (
                            <p className="mt-1 text-[13px] leading-relaxed text-gray-800 dark:text-[#dbdee1] whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          )}

                          <MessageAttachmentList attachments={msg.attachments} />
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {isChannelReadOnly ? (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      Ce canal est {activeChannel.status === 'ARCHIVE' ? 'archivé' : 'clôturé'}{' '}
                      (lecture seule).
                      {activeChannel.closedByName ? ` Clôturé par ${activeChannel.closedByName}.` : ''}
                    </span>
                  </div>
                  {effectiveCanManage && (
                    <button
                      type="button"
                      onClick={() => openEditModal(activeChannel)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 font-semibold"
                    >
                      Modifier / Réactiver
                    </button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSend(e)}
                  className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800"
                >
                  <PendingChatAttachments
                    attachments={attachments}
                    onRemove={(id) => setAttachments((prev) => prev.filter((f) => f.id !== id))}
                  />
                  <div className="flex items-center gap-2">
                    <label
                      title="Joindre un fichier (PDF, Excel, PowerPoint, Word, PNG, JPG, TXT…)"
                      className="cursor-pointer p-2 rounded-xl border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 shrink-0"
                    >
                      <Paperclip className="w-4 h-4" />
                      <input
                        type="file"
                        multiple
                        accept={DIRECT_CHAT_FILE_ACCEPT}
                        onChange={(e) => void handleFilePick(e)}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder="Écrire au client, au responsable et au partenaire…"
                      className="flex-1 px-3.5 py-2 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!messageInput.trim() && attachments.length === 0)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Envoyer
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
                    <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>
                      Canal réservé aux 3 parties prenantes du dossier ({activeChannel.reference}).
                    </span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Nouveau canal tripartite */}
      {showCreateModal && effectiveCanManage && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  Nouveau canal tripartite (Client · Responsable · Partenaire)
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Sélectionnez un dossier événement ou formation dont l’acompte de 50% est réglé.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateChannel(e)} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {createError}
                </div>
              )}

              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-gray-600 dark:text-gray-300">Domaine :</span>
                {(
                  [
                    { id: 'ALL', label: 'Tous les dossiers' },
                    { id: 'EVENT', label: 'Événements' },
                    { id: 'TRAINING', label: 'Formations' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCreateSourceFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold border ${
                      createSourceFilter === tab.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-gray-50 dark:bg-gray-950 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Dossier concerné *
                </label>
                {dossiersLoading ? (
                  <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 text-xs text-gray-500">
                    Chargement des dossiers…
                  </div>
                ) : filteredModalDossiers.length === 0 ? (
                  <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 text-xs text-gray-500">
                    Aucun dossier disponible dans cette catégorie.
                  </div>
                ) : (
                  <select
                    value={selectedDossierKey}
                    onChange={(e) => handleSelectDossier(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    {filteredModalDossiers.map((d) => (
                      <option key={`${d.sourceKind}:${d.sourceId}`} value={`${d.sourceKind}:${d.sourceId}`}>
                        [{d.sourceKind === 'EVENT' ? 'ÉVÉNEMENT' : 'FORMATION'}] {d.reference} — {d.title} ({d.clientCompany})
                        {d.existingChannelId
                          ? ' · Canal déjà ouvert'
                          : d.isDepositPaid
                          ? ' · Acompte 50% payé'
                          : ' · Acompte 50% en attente'}
                      </option>
                    ))}
                  </select>
                )}

                {selectedModalDossier && (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                      selectedModalDossier.isDepositPaid
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <span>
                      Client : <strong>{selectedModalDossier.clientName}</strong> ({selectedModalDossier.clientCompany})
                    </span>
                    <span className="font-semibold">
                      {selectedModalDossier.isDepositPaid
                        ? `Acompte 50% réglé (${formatFcfa(selectedModalDossier.depositPaidFcfa)})`
                        : `Acompte 50% requis : ${formatFcfa(selectedModalDossier.depositRequiredFcfa)}`}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Intitulé du canal *
                  </label>
                  <input
                    type="text"
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Référence dossier
                  </label>
                  <input
                    type="text"
                    value={createReference}
                    onChange={(e) => setCreateReference(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 font-mono"
                  />
                </div>
              </div>

              {selectedModalDossier && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    {selectedModalDossier.sourceKind === 'EVENT'
                      ? 'Prestataire associé *'
                      : 'Formateur associé *'}
                  </label>
                  <select
                    value={createPartnerId}
                    onChange={(e) => setCreatePartnerId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  >
                    <option value="">-- Sélectionner --</option>
                    {selectedModalDossier.sourceKind === 'EVENT'
                      ? providersCatalog.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.companyName} — {p.name}
                          </option>
                        ))
                      : instructorsCatalog.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.specialty})
                          </option>
                        ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Notes de cadrage (optionnel)
                </label>
                <input
                  type="text"
                  value={createNotes}
                  onChange={(e) => setCreateNotes(e.target.value)}
                  placeholder="Ex. Coordination logistique J-7, point d’accueil VIP…"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Premier message d’ouverture (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={createInitialMessage}
                  onChange={(e) => setCreateInitialMessage(e.target.value)}
                  placeholder="Laisser vide pour générer automatiquement le message de bienvenue aux 3 parties."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creating || !selectedModalDossier}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {creating ? 'Création…' : 'Créer le canal tripartite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Modifier canal tripartite */}
      {editingChannel && effectiveCanManage && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-600" />
                Modifier le canal tripartite
              </h3>
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveEdit(e)} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {editError}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Intitulé du canal *
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Référence
                  </label>
                  <input
                    type="text"
                    value={editReference}
                    onChange={(e) => setEditReference(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Statut du canal
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as 'ACTIF' | 'CLOTURE' | 'ARCHIVE')
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  >
                    <option value="ACTIF">Actif (discussion ouverte)</option>
                    <option value="CLOTURE">Clôturé (lecture seule)</option>
                    <option value="ARCHIVE">Archivé</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {editingChannel.partnerParticipant.kind === 'PROVIDER'
                    ? 'Prestataire assigné'
                    : 'Formateur assigné'}
                </label>
                <select
                  value={editPartnerId}
                  onChange={(e) => setEditPartnerId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                >
                  {editingChannel.partnerParticipant.kind === 'PROVIDER'
                    ? (providersCatalog.length > 0
                        ? providersCatalog
                        : [
                            {
                              id: editingChannel.partnerParticipant.id,
                              name: editingChannel.partnerParticipant.name,
                              companyName: editingChannel.partnerParticipant.company || '',
                              email: editingChannel.partnerParticipant.email || '',
                            },
                          ]
                      ).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.companyName ? `${p.companyName} — ` : ''}
                          {p.name}
                        </option>
                      ))
                    : (instructorsCatalog.length > 0
                        ? instructorsCatalog
                        : [
                            {
                              id: editingChannel.partnerParticipant.id,
                              name: editingChannel.partnerParticipant.name,
                              specialty: editingChannel.partnerParticipant.company || '',
                              email: editingChannel.partnerParticipant.email || '',
                            },
                          ]
                      ).map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                          {i.specialty ? ` (${i.specialty})` : ''}
                        </option>
                      ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                    Nom du client
                  </label>
                  <input
                    type="text"
                    value={editClientName}
                    onChange={(e) => setEditClientName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                    Entreprise client
                  </label>
                  <input
                    type="text"
                    value={editClientCompany}
                    onChange={(e) => setEditClientCompany(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                    Email client
                  </label>
                  <input
                    type="email"
                    value={editClientEmail}
                    onChange={(e) => setEditClientEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Notes de suivi
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Observations, remarques de clôture ou d'archivage…"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setEditingChannel(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingEdit ? 'Enregistrement…' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
