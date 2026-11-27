import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  MessageSquare,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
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
import { CalendarView, type CalendarItem } from './CalendarView';
import {
  ProviderChatPanel,
  type ProviderChatInitialTarget,
} from './ProviderChatPanel';
import { CompanyLogo, ProfileAvatar } from './ui/MediaAvatar';
import type {
  AuthSessionSummary,
  OrganizationOption,
  OrganizerEventWorkspaceItem,
  OrganizerGuestRole,
  OrganizerPortalOverviewPayload,
  OrganizerProgramSlotStatus,
  ProviderOfferStatus,
  ProviderRequestStage,
  ProviderServiceOffer,
  ProviderServiceRequest,
} from '../types';

interface Props {
  organization: OrganizationOption;
  session?: AuthSessionSummary;
}

type OrganizerTab =
  | 'overview'
  | 'events'
  | 'guests'
  | 'operations'
  | 'providers'
  | 'chat';

const EVENT_STATUS_LABELS: Record<'PLANIFIE' | 'EN_COURS' | 'TERMINE', string> = {
  PLANIFIE: 'Planifié',
  EN_COURS: 'En cours',
  TERMINE: 'Terminé',
};

const EVENT_STATUS_CLASSES: Record<'PLANIFIE' | 'EN_COURS' | 'TERMINE', string> = {
  PLANIFIE: 'text-blue-700 dark:text-blue-300',
  EN_COURS: 'text-amber-700 dark:text-amber-300',
  TERMINE: 'text-emerald-700 dark:text-emerald-300',
};

const OFFER_VALIDATION_META: Record<ProviderOfferStatus, { label: string; className: string }> = {
  PENDING_VALIDATION: {
    label: 'En attente de validation',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  },
  PUBLISHED: {
    label: 'Publiée sur le site vitrine',
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  },
  DRAFT: {
    label: 'Brouillon (non publiée)',
    className: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  },
  REJECTED: {
    label: 'Refusée / À ajuster',
    className: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  },
  ARCHIVED: {
    label: 'Archivée',
    className: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
  },
};

const REQUEST_STAGE_LABELS: Record<ProviderRequestStage, string> = {
  RECUE_ORGANISATEUR: 'Demande client reçue (à transmettre)',
  NOUVELLE_DEMANDE: 'Transmise au prestataire',
  EN_ETUDE: 'En étude prestataire',
  DEVIS_ENVOYE: 'Devis prestataire reçu',
  DEVIS_FINAL_CLIENT: 'Devis final envoyé au client',
  COMMANDE_CONFIRMEE: 'Commande confirmée',
  FACTURE_EMISE: 'Facture reçue',
  PAYEE: 'Payée',
  REFUSEE: 'Refusée',
};

const SLOT_STATUS_META: Record<
  OrganizerProgramSlotStatus,
  { label: string; textClass: string }
> = {
  A_VENIR: { label: 'À venir', textClass: 'text-gray-600 dark:text-gray-400' },
  EN_COURS: { label: 'En cours', textClass: 'text-amber-700 dark:text-amber-300 font-semibold' },
  TERMINE: { label: 'Terminé', textClass: 'text-emerald-700 dark:text-emerald-300 font-semibold' },
};

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
}

function formatArrivalDateTime(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function getArrivalTimestamp(reqItem: ProviderServiceRequest): number {
  const updated = Date.parse(reqItem.updatedAt || '');
  const created = Date.parse(reqItem.createdAt || '');
  return Number.isFinite(updated) ? updated : Number.isFinite(created) ? created : 0;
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

export const EventOrganizerPortalModule: React.FC<Props> = ({ organization, session }) => {
  const activeSpace = session?.space || 'intranet';

  const [overview, setOverview] = useState<OrganizerPortalOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<OrganizerTab>('overview');
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [chatTarget, setChatTarget] = useState<ProviderChatInitialTarget | null>(null);

  // Sub-view filters
  const [eventsLayout, setEventsLayout] = useState<'list' | 'calendar'>('list');
  const [eventSearch, setEventSearch] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState<'ALL' | 'PLANIFIE' | 'EN_COURS' | 'TERMINE'>('ALL');
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  const [guestSearch, setGuestSearch] = useState('');
  const [guestRoleFilter, setGuestRoleFilter] = useState<'ALL' | OrganizerGuestRole>('ALL');
  const [guestCheckinFilter, setGuestCheckinFilter] = useState<'ALL' | 'CHECKED_IN' | 'PENDING'>('ALL');

  const [providerSearch, setProviderSearch] = useState('');
  const [providerCategoryFilter, setProviderCategoryFilter] = useState<string>('ALL');

  // Quotes (Devis) advanced filters & arrival-order sort
  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStageFilter, setQuoteStageFilter] = useState<'ALL' | ProviderRequestStage>('ALL');
  const [quoteSourceFilter, setQuoteSourceFilter] = useState<
    'ALL' | 'VITRINE_CLIENT' | 'ORGANIZER_INTERNAL'
  >('ALL');
  const [quoteCategoryFilter, setQuoteCategoryFilter] = useState<string>('ALL');
  const [quoteMinAmount, setQuoteMinAmount] = useState<string>('');
  const [quoteMaxAmount, setQuoteMaxAmount] = useState<string>('');
  const [quoteDateFrom, setQuoteDateFrom] = useState<string>('');
  const [quoteDateTo, setQuoteDateTo] = useState<string>('');
  const [quoteSortOrder, setQuoteSortOrder] = useState<
    'ARRIVAL_DESC' | 'ARRIVAL_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'EVENT_DATE_ASC'
  >('ARRIVAL_DESC');
  const [quoteAdvancedOpen, setQuoteAdvancedOpen] = useState<boolean>(true);

  // Create / Edit Event Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<OrganizerEventWorkspaceItem | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState('Forum & Sommet Institutionnel');
  const [evClient, setEvClient] = useState('');
  const [evDate, setEvDate] = useState('2026-12-22');
  const [evStartHour, setEvStartHour] = useState(9);
  const [evVenue, setEvVenue] = useState('');
  const [evCapacity, setEvCapacity] = useState(200);
  const [evBudget, setEvBudget] = useState(12000000);
  const [evDescription, setEvDescription] = useState('');

  // Add Guest Modal
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [gName, setGName] = useState('');
  const [gCompany, setGCompany] = useState('');
  const [gEmail, setGEmail] = useState('');
  const [gRole, setGRole] = useState<OrganizerGuestRole>('PARTICIPANT');
  const [gTable, setGTable] = useState('');

  // Operations inline forms
  const [newTaskLabel, setNewTaskLabel] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState('Logistique');
  const [newTaskAssignee, setNewTaskAssignee] = useState(session?.name || 'Équipe Événementiel');
  const [newTaskDueDate, setNewTaskDueDate] = useState('2026-12-15');

  const [newBudgetLabel, setNewBudgetLabel] = useState('');
  const [newBudgetCategory, setNewBudgetCategory] = useState('Audiovisuel');
  const [newBudgetVendor, setNewBudgetVendor] = useState('');
  const [newBudgetEstimated, setNewBudgetEstimated] = useState(1500000);
  const [newBudgetCommitted, setNewBudgetCommitted] = useState(1500000);
  const [newBudgetPaid, setNewBudgetPaid] = useState(0);

  const [newSlotTime, setNewSlotTime] = useState('14:30 - 16:00');
  const [newSlotTitle, setNewSlotTitle] = useState('');
  const [newSlotOwner, setNewSlotOwner] = useState(session?.name || 'Régie');
  const [newSlotZone, setNewSlotZone] = useState('Salle Plénière');

  // Solicit Provider Modal
  const [solicitOffer, setSolicitOffer] = useState<ProviderServiceOffer | null>(null);
  const [solEventId, setSolEventId] = useState('');
  const [solEventType, setSolEventType] = useState('');
  const [solDate, setSolDate] = useState('2026-12-20');
  const [solLocation, setSolLocation] = useState('Dakar');
  const [solGuests, setSolGuests] = useState(150);
  const [solNotes, setSolNotes] = useState('');

  // Offer Validation Rejection Modal
  const [rejectOfferTarget, setRejectOfferTarget] = useState<ProviderServiceOffer | null>(null);
  const [rejectOfferReason, setRejectOfferReason] = useState('');

  // Forward Client Request to Provider Modal
  const [forwardReqTarget, setForwardReqTarget] = useState<ProviderServiceRequest | null>(null);
  const [forwardInstruction, setForwardInstruction] = useState('');
  const [forwardEventId, setForwardEventId] = useState('');

  // Commission & Final Client Quote Modal
  const [finalizeReqTarget, setFinalizeReqTarget] = useState<ProviderServiceRequest | null>(null);
  const [commissionRatePercent, setCommissionRatePercent] = useState<number>(10);
  const [finalQuoteNotes, setFinalQuoteNotes] = useState('');

  // Final Client Quote Preview Modal
  const [finalQuotePreviewReq, setFinalQuotePreviewReq] = useState<ProviderServiceRequest | null>(
    null,
  );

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
        fetch('/api/organizer/overview', { headers: hdrs, credentials: 'include' }),
        fetch('/api/provider-chat/overview', { headers: hdrs, credentials: 'include' }),
      ]);
      if (ovRes.ok) {
        const data = (await ovRes.json()) as OrganizerPortalOverviewPayload;
        setOverview(data);
        setSelectedEventId((prev) => {
          if (prev && data.events.some((e) => e.id === prev)) return prev;
          return data.events[0]?.id || '';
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

  const events = useMemo(() => overview?.events || [], [overview?.events]);
  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId],
  );

  const mutateOverview = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    successMsg?: string,
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch(url, {
        method,
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as OrganizerPortalOverviewPayload & {
        error?: string;
        eventId?: string;
      };
      if (!res.ok) {
        notify('err', data.error || 'Action impossible.');
        return null;
      }
      setOverview(data);
      if (data.eventId) setSelectedEventId(data.eventId);
      if (successMsg) notify('ok', successMsg);
      return data;
    } catch {
      notify('err', 'Erreur réseau lors de la synchronisation.');
      return null;
    } finally {
      setBusyAction(false);
    }
  };

  // --- Modal helpers ---
  const openCreateEventModal = () => {
    setEditingEvent(null);
    setEvTitle('');
    setEvCategory('Forum & Sommet Institutionnel');
    setEvClient(organization.name);
    setEvDate('2026-12-22');
    setEvStartHour(9);
    setEvVenue('CICAD Diamniadio, Dakar');
    setEvCapacity(200);
    setEvBudget(12000000);
    setEvDescription('');
    setEventModalOpen(true);
  };

  const openEditEventModal = (ev: OrganizerEventWorkspaceItem) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvCategory(ev.category);
    setEvClient(ev.client);
    setEvDate(ev.date);
    setEvStartHour(ev.startHour ?? 9);
    setEvVenue(ev.venue);
    setEvCapacity(ev.capacity);
    setEvBudget(ev.budgetFcfa);
    setEvDescription(ev.description);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    if (editingEvent) {
      const ok = await mutateOverview(
        `/api/organizer/events/${editingEvent.id}`,
        'PATCH',
        {
          title: evTitle.trim(),
          category: evCategory,
          client: evClient.trim() || organization.name,
          date: evDate,
          startHour: Number(evStartHour) || 9,
          venue: evVenue.trim() || organization.city,
          capacity: Number(evCapacity) || 100,
          budgetFcfa: Number(evBudget) || 0,
          description: evDescription.trim(),
        },
        `Événement « ${evTitle.trim()} » mis à jour.`,
      );
      if (ok) setEventModalOpen(false);
    } else {
      const ok = await mutateOverview(
        '/api/organizer/events',
        'POST',
        {
          title: evTitle.trim(),
          category: evCategory,
          client: evClient.trim() || organization.name,
          date: evDate,
          startHour: Number(evStartHour) || 9,
          venue: evVenue.trim() || organization.city,
          capacity: Number(evCapacity) || 100,
          budgetFcfa: Number(evBudget) || 0,
          description: evDescription.trim(),
        },
        `Événement « ${evTitle.trim()} » créé dans votre portail.`,
      );
      if (ok) setEventModalOpen(false);
    }
  };

  const handleAdvanceEventStatus = async (ev: OrganizerEventWorkspaceItem) => {
    const next: Record<'PLANIFIE' | 'EN_COURS' | 'TERMINE', 'PLANIFIE' | 'EN_COURS' | 'TERMINE'> = {
      PLANIFIE: 'EN_COURS',
      EN_COURS: 'TERMINE',
      TERMINE: 'PLANIFIE',
    };
    const nextStatus = next[ev.status];
    await mutateOverview(
      `/api/organizer/events/${ev.id}`,
      'PATCH',
      { status: nextStatus },
      `Statut de « ${ev.title} » passé à : ${EVENT_STATUS_LABELS[nextStatus]}.`,
    );
  };

  const handleCalendarReschedule = async (
    item: CalendarItem,
    nextDate: string,
    nextStartHour?: number,
  ) => {
    if (item.kind !== 'event') return;
    await mutateOverview(
      `/api/organizer/events/${item.id}`,
      'PATCH',
      { date: nextDate, startHour: nextStartHour },
      `Événement « ${item.title} » replanifié au ${nextDate}.`,
    );
  };

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !gName.trim()) return;
    const ok = await mutateOverview(
      `/api/organizer/events/${selectedEvent.id}/guests`,
      'POST',
      {
        name: gName.trim(),
        company: gCompany.trim(),
        email: gEmail.trim(),
        roleTag: gRole,
        tableNumber: gTable.trim(),
      },
      `${gName.trim()} accrédité(e) sur « ${selectedEvent.title} ».`,
    );
    if (ok) {
      setGName('');
      setGCompany('');
      setGEmail('');
      setGTable('');
      setGuestModalOpen(false);
    }
  };

  const openSolicitModal = (offer: ProviderServiceOffer) => {
    setSolicitOffer(offer);
    setSolEventId(selectedEvent?.id || '');
    setSolEventType(selectedEvent ? `${selectedEvent.title}` : 'Événement Corporate Teranga');
    setSolDate(selectedEvent?.date || '2026-12-20');
    setSolLocation(selectedEvent?.venue || 'Dakar Plateau');
    setSolGuests(selectedEvent?.capacity || offer.capacityGuests);
    setSolNotes('');
  };

  const handleSubmitSolicitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!solicitOffer) return;
    const ok = await mutateOverview(
      '/api/organizer/solicit-provider',
      'POST',
      {
        offerId: solicitOffer.id,
        eventId: solEventId || undefined,
        eventType: solEventType,
        eventDate: solDate,
        eventLocation: solLocation,
        guestCount: Number(solGuests) || 100,
        notes: solNotes,
      },
      `Demande transmise en temps réel à ${solicitOffer.companyName}.`,
    );
    if (ok) setSolicitOffer(null);
  };

  const openForwardModal = (reqItem: ProviderServiceRequest) => {
    setForwardReqTarget(reqItem);
    setForwardInstruction('');
    setForwardEventId(selectedEvent?.id || '');
  };

  const handleSubmitForward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forwardReqTarget) return;
    const ok = await mutateOverview(
      `/api/organizer/provider-requests/${forwardReqTarget.id}/forward`,
      'POST',
      {
        organizerInstruction: forwardInstruction.trim() || undefined,
        eventId: forwardEventId || undefined,
      },
      `Demande ${forwardReqTarget.requestReference || ''} transmise au prestataire pour création du devis détaillé.`,
    );
    if (ok) setForwardReqTarget(null);
  };

  const openFinalizeModal = (reqItem: ProviderServiceRequest) => {
    setFinalizeReqTarget(reqItem);
    setCommissionRatePercent(
      typeof reqItem.commissionRatePercent === 'number' ? reqItem.commissionRatePercent : 10,
    );
    setFinalQuoteNotes(
      reqItem.finalQuoteNotes ||
        'Devis final valable 15 jours — Coordination complète assurée par le Responsable Événementiel Teranex.',
    );
  };

  const handleSubmitFinalizeQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalizeReqTarget) return;
    const rate = Math.max(0, Math.min(100, Number(commissionRatePercent) || 0));
    const ok = await mutateOverview(
      `/api/organizer/provider-requests/${finalizeReqTarget.id}/finalize-quote`,
      'POST',
      {
        commissionRatePercent: rate,
        finalQuoteNotes: finalQuoteNotes.trim(),
      },
      `Commission (${rate}%) appliquée et devis final envoyé à ${finalizeReqTarget.clientName}.`,
    );
    if (ok) setFinalizeReqTarget(null);
  };

  const handleSubmitRejectOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectOfferTarget) return;
    const ok = await mutateOverview(
      `/api/organizer/provider-offers/${rejectOfferTarget.id}/review`,
      'PATCH',
      {
        action: 'REJECT',
        rejectionReason: rejectOfferReason.trim(),
      },
      `Offre « ${rejectOfferTarget.title} » renvoyée au prestataire pour ajustement.`,
    );
    if (ok) {
      setRejectOfferTarget(null);
      setRejectOfferReason('');
    }
  };

  const openChatWithProvider = (
    providerId: string,
    opts?: { requestId?: string; offerId?: string; eventTitle?: string; eventDate?: string },
  ) => {
    setChatTarget({
      targetUserId: providerId,
      requestId: opts?.requestId,
      offerId: opts?.offerId,
      eventTitle: opts?.eventTitle,
      eventDate: opts?.eventDate,
    });
    setActiveTab('chat');
  };

  // --- Computed filtered views & charts ---
  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((ev) => {
      if (eventStatusFilter !== 'ALL' && ev.status !== eventStatusFilter) return false;
      if (!q) return true;
      return [ev.title, ev.client, ev.venue, ev.category].join(' ').toLowerCase().includes(q);
    });
  }, [events, eventSearch, eventStatusFilter]);

  const filteredGuests = useMemo(() => {
    if (!selectedEvent) return [];
    const q = guestSearch.trim().toLowerCase();
    return selectedEvent.guests.filter((g) => {
      if (guestRoleFilter !== 'ALL' && g.roleTag !== guestRoleFilter) return false;
      if (guestCheckinFilter === 'CHECKED_IN' && !g.checkedIn) return false;
      if (guestCheckinFilter === 'PENDING' && g.checkedIn) return false;
      if (!q) return true;
      return [g.name, g.company, g.email, g.tableNumber || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [selectedEvent, guestSearch, guestRoleFilter, guestCheckinFilter]);

  const offersForValidation = useMemo(
    () => (overview?.providerOffers || []).filter((o) => o.status !== 'ARCHIVED'),
    [overview?.providerOffers],
  );

  const publishedCatalogOffers = useMemo(
    () => (overview?.providerOffers || []).filter((o) => o.status === 'PUBLISHED'),
    [overview?.providerOffers],
  );

  const providerCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const o of publishedCatalogOffers) cats.add(o.category);
    return Array.from(cats);
  }, [publishedCatalogOffers]);

  const filteredOffers = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return publishedCatalogOffers.filter((o) => {
      if (providerCategoryFilter !== 'ALL' && o.category !== providerCategoryFilter) return false;
      if (!q) return true;
      return [o.title, o.companyName, o.providerName, o.locationZone, o.category]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [publishedCatalogOffers, providerSearch, providerCategoryFilter]);

  const budgetChartData = useMemo(
    () =>
      events.map((ev) => ({
        name: ev.title.length > 20 ? `${ev.title.slice(0, 18)}…` : ev.title,
        Alloue: Math.round(ev.budgetFcfa / 1000000),
        Engage: Math.round(ev.committedBudgetFcfa / 1000000),
        Paye: Math.round(ev.paidBudgetFcfa / 1000000),
      })),
    [events],
  );

  const requestsBreakdownData = useMemo(() => {
    const reqs = overview?.providerRequests || [];
    const toForward = reqs.filter((r) => r.stage === 'RECUE_ORGANISATEUR').length;
    const waiting = reqs.filter(
      (r) => r.stage === 'NOUVELLE_DEMANDE' || r.stage === 'EN_ETUDE',
    ).length;
    const quoted = reqs.filter((r) => r.stage === 'DEVIS_ENVOYE').length;
    const sentFinal = reqs.filter((r) => r.stage === 'DEVIS_FINAL_CLIENT').length;
    const confirmed = reqs.filter(
      (r) => r.stage === 'COMMANDE_CONFIRMEE' || r.stage === 'FACTURE_EMISE' || r.stage === 'PAYEE',
    ).length;
    return [
      { name: 'À transmettre', value: toForward, fill: '#ec4899' },
      { name: 'En étude prest.', value: waiting, fill: '#3b82f6' },
      { name: 'Devis à finaliser', value: quoted, fill: '#f59e0b' },
      { name: 'Devis client envoyé', value: sentFinal, fill: '#8b5cf6' },
      { name: 'Confirmés / Payés', value: confirmed, fill: '#10b981' },
    ].filter((d) => d.value > 0);
  }, [overview?.providerRequests]);

  const quoteCategories = useMemo(() => {
    const cats = new Set<string>();
    for (const r of overview?.providerRequests || []) {
      if (r.category) cats.add(r.category);
    }
    return Array.from(cats);
  }, [overview?.providerRequests]);

  const quoteStageCounts = useMemo(() => {
    const reqs = overview?.providerRequests || [];
    return {
      all: reqs.length,
      toForward: reqs.filter((r) => r.stage === 'RECUE_ORGANISATEUR').length,
      waitingProvider: reqs.filter(
        (r) => r.stage === 'NOUVELLE_DEMANDE' || r.stage === 'EN_ETUDE',
      ).length,
      receivedQuote: reqs.filter((r) => r.stage === 'DEVIS_ENVOYE').length,
      finalClientQuote: reqs.filter((r) => r.stage === 'DEVIS_FINAL_CLIENT').length,
      confirmedOrPaid: reqs.filter(
        (r) =>
          r.stage === 'COMMANDE_CONFIRMEE' || r.stage === 'FACTURE_EMISE' || r.stage === 'PAYEE',
      ).length,
    };
  }, [overview?.providerRequests]);

  const activeQuoteFilterCount = useMemo(() => {
    let count = 0;
    if (quoteSearch.trim()) count += 1;
    if (quoteStageFilter !== 'ALL') count += 1;
    if (quoteSourceFilter !== 'ALL') count += 1;
    if (quoteCategoryFilter !== 'ALL') count += 1;
    if (quoteMinAmount.trim()) count += 1;
    if (quoteMaxAmount.trim()) count += 1;
    if (quoteDateFrom.trim()) count += 1;
    if (quoteDateTo.trim()) count += 1;
    return count;
  }, [
    quoteSearch,
    quoteStageFilter,
    quoteSourceFilter,
    quoteCategoryFilter,
    quoteMinAmount,
    quoteMaxAmount,
    quoteDateFrom,
    quoteDateTo,
  ]);

  const resetQuoteFilters = () => {
    setQuoteSearch('');
    setQuoteStageFilter('ALL');
    setQuoteSourceFilter('ALL');
    setQuoteCategoryFilter('ALL');
    setQuoteMinAmount('');
    setQuoteMaxAmount('');
    setQuoteDateFrom('');
    setQuoteDateTo('');
    setQuoteSortOrder('ARRIVAL_DESC');
  };

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    const minVal = quoteMinAmount.trim() ? Number(quoteMinAmount) : null;
    const maxVal = quoteMaxAmount.trim() ? Number(quoteMaxAmount) : null;

    const list = (overview?.providerRequests || []).filter((r) => {
      if (quoteStageFilter !== 'ALL' && r.stage !== quoteStageFilter) return false;
      if (quoteSourceFilter === 'VITRINE_CLIENT' && r.source !== 'VITRINE_CLIENT') return false;
      if (quoteSourceFilter === 'ORGANIZER_INTERNAL' && r.source === 'VITRINE_CLIENT') return false;
      if (quoteCategoryFilter !== 'ALL' && r.category !== quoteCategoryFilter) return false;

      const effectiveAmount = r.finalClientTotalFcfa || r.amountFcfa;
      if (minVal !== null && Number.isFinite(minVal) && effectiveAmount < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && effectiveAmount > maxVal) return false;

      if (quoteDateFrom && r.eventDate < quoteDateFrom) return false;
      if (quoteDateTo && r.eventDate > quoteDateTo) return false;

      if (!q) return true;
      return [
        r.requestReference || '',
        r.quoteNumber || '',
        r.finalQuoteNumber || '',
        r.orderNumber || '',
        r.invoiceNumber || '',
        r.clientName,
        r.clientCompany,
        r.clientEmail,
        r.eventType,
        r.offerTitle,
        r.eventLocation,
        r.category,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    return list.slice().sort((a, b) => {
      if (quoteSortOrder === 'ARRIVAL_ASC') {
        const aC = Date.parse(a.createdAt || '') || 0;
        const bC = Date.parse(b.createdAt || '') || 0;
        if (aC !== bC) return aC - bC;
        return getArrivalTimestamp(a) - getArrivalTimestamp(b);
      }
      if (quoteSortOrder === 'AMOUNT_DESC') {
        return (b.finalClientTotalFcfa || b.amountFcfa) - (a.finalClientTotalFcfa || a.amountFcfa);
      }
      if (quoteSortOrder === 'AMOUNT_ASC') {
        return (a.finalClientTotalFcfa || a.amountFcfa) - (b.finalClientTotalFcfa || b.amountFcfa);
      }
      if (quoteSortOrder === 'EVENT_DATE_ASC') {
        return (a.eventDate || '').localeCompare(b.eventDate || '');
      }
      // Default: ARRIVAL_DESC — ordre d'arrivée (derniers arrivés en premier)
      const diff = getArrivalTimestamp(b) - getArrivalTimestamp(a);
      if (diff !== 0) return diff;
      return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
    });
  }, [
    overview?.providerRequests,
    quoteSearch,
    quoteStageFilter,
    quoteSourceFilter,
    quoteCategoryFilter,
    quoteMinAmount,
    quoteMaxAmount,
    quoteDateFrom,
    quoteDateTo,
    quoteSortOrder,
  ]);

  const pendingActionRequests = useMemo(
    () =>
      (overview?.providerRequests || [])
        .filter(
          (r) =>
            r.stage === 'RECUE_ORGANISATEUR' ||
            r.stage === 'DEVIS_ENVOYE' ||
            r.stage === 'DEVIS_FINAL_CLIENT' ||
            r.stage === 'FACTURE_EMISE' ||
            r.stage === 'NOUVELLE_DEMANDE' ||
            r.stage === 'EN_ETUDE',
        )
        .slice()
        .sort((a, b) => getArrivalTimestamp(b) - getArrivalTimestamp(a)),
    [overview?.providerRequests],
  );

  const exportPortfolioCsv = () => {
    if (activeTab === 'guests' && selectedEvent) {
      downloadCsv(
        `participants-${selectedEvent.id}.csv`,
        ['Nom', 'Organisation', 'E-mail', 'Profil', 'Table / Zone', 'Check-in'],
        selectedEvent.guests.map((g) => [
          g.name,
          g.company,
          g.email,
          g.roleTag,
          g.tableNumber || '',
          g.checkedIn ? 'Présent' : 'En attente',
        ]),
      );
      notify('ok', `Liste d’émargement exportée (${selectedEvent.guests.length} participants).`);
      return;
    }
    downloadCsv(
      'portefeuille-evenements-teranga.csv',
      [
        'Événement',
        'Catégorie',
        'Client',
        'Date',
        'Lieu',
        'Statut',
        'Inscrits',
        'Capacité',
        'Budget alloué (FCFA)',
        'Budget engagé (FCFA)',
      ],
      events.map((ev) => [
        ev.title,
        ev.category,
        ev.client,
        ev.date,
        ev.venue,
        EVENT_STATUS_LABELS[ev.status],
        ev.registered,
        ev.capacity,
        ev.budgetFcfa,
        ev.committedBudgetFcfa,
      ]),
    );
    notify('ok', `Portefeuille exporté en CSV (${events.length} événements).`);
  };

  if (loading) {
    return (
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-14 flex items-center justify-center gap-3 text-sm text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
        Chargement du Portail Organisateur d’Événements…
      </div>
    );
  }

  const kpis = overview?.kpis || {
    totalEvents: 0,
    activeEventsCount: 0,
    totalBudgetFcfa: 0,
    committedBudgetFcfa: 0,
    paidBudgetFcfa: 0,
    totalCapacity: 0,
    totalRegistered: 0,
    checkedInGuestsCount: 0,
    pendingQuotesCount: 0,
    confirmedOrdersCount: 0,
    checklistProgressPct: 0,
    pendingValidationOffersCount: 0,
    vitrineRequestsToDispatchCount: 0,
  };

  return (
    <div className="space-y-6">
      {/* Workspace Header Bar */}
      <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400 flex flex-wrap items-center gap-2">
            <span>Portail Organisateur d’Événements</span>
            <span aria-hidden="true">·</span>
            <span>{session?.name || organization.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{kpis.activeEventsCount} événement(s) actif(s)</span>
          </div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
            Pilotage Événementiel, Logistique & Prestataires
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {events.length > 0 && (
            <select
              aria-label="Sélectionner l’événement actif"
              value={selectedEvent?.id || ''}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-200 rounded-lg max-w-[260px] truncate"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.date})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={busyAction}
            title="Actualiser les données en temps réel"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap shrink-0 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
            Actualiser
          </button>

          <button
            type="button"
            onClick={exportPortfolioCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap shrink-0 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter CSV
          </button>

          <button
            type="button"
            onClick={openCreateEventModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold whitespace-nowrap shrink-0 transition"
          >
            <Plus className="w-4 h-4" />
            Nouvel événement
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 no-print ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="hover:underline shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Segmented Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 no-print">
        {(
          [
            { id: 'overview', label: 'Tableau de bord', icon: TrendingUp },
            { id: 'events', label: `Événements (${events.length})`, icon: Calendar },
            {
              id: 'guests',
              label: `Participants & Check-in (${selectedEvent?.guests.length || 0})`,
              icon: UserCheck,
            },
            {
              id: 'operations',
              label: 'Budget, Checklist & Conducteur',
              icon: ClipboardList,
            },
            {
              id: 'providers',
              label: 'Prestataires & Devis',
              icon: Briefcase,
              badge:
                (kpis.pendingQuotesCount || 0) +
                (kpis.pendingValidationOffersCount || 0) +
                (kpis.vitrineRequestsToDispatchCount || 0),
            },
            {
              id: 'chat',
              label: 'Messagerie directe',
              icon: MessageSquare,
              badge: chatUnreadCount,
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                active
                  ? 'bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
              {'badge' in tab && typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-bold ${
                    active
                      ? 'bg-amber-400 dark:bg-gray-950 text-gray-950 dark:text-amber-300'
                      : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TABLEAU DE BORD COMPLET */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Événements pilotés</span>
                <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                {kpis.totalEvents}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                {kpis.activeEventsCount} en cours ou planifiés · {kpis.checklistProgressPct}% checklist
              </div>
            </div>

            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Accréditations & Check-in</span>
                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                {kpis.totalRegistered} / {kpis.totalCapacity}
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                {kpis.totalCapacity > 0
                  ? `${Math.round((kpis.totalRegistered / kpis.totalCapacity) * 100)}% remplissage`
                  : '0%'}
                {' · '}
                {kpis.checkedInGuestsCount} check-in validés
              </div>
            </div>

            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Budget engagé / alloué</span>
                <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="font-display text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100 truncate">
                {formatFcfa(kpis.committedBudgetFcfa)}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                Alloué : {formatFcfa(kpis.totalBudgetFcfa)} · Payé : {formatFcfa(kpis.paidBudgetFcfa)}
              </div>
            </div>

            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Devis, Offres & Commandes</span>
                <FileCheck2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                {kpis.confirmedOrdersCount} confirmée(s)
              </div>
              <div className="text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                {kpis.pendingQuotesCount} dossier(s) actif(s)
                {(kpis.pendingValidationOffersCount || 0) > 0
                  ? ` · ${kpis.pendingValidationOffersCount} offre(s) à publier`
                  : ''}
              </div>
            </div>
          </div>

          {/* Actionable Alerts for Offer Validation & Vitrine Quote Dispatch */}
          {((kpis.pendingValidationOffersCount || 0) > 0 ||
            (kpis.vitrineRequestsToDispatchCount || 0) > 0) && (
            <div className="border border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3 text-xs text-amber-950 dark:text-amber-100">
                <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    Actions Responsable Événementiel requises
                  </div>
                  <div className="text-amber-900/90 dark:text-amber-200/90">
                    {(kpis.pendingValidationOffersCount || 0) > 0 && (
                      <span>
                        {kpis.pendingValidationOffersCount} offre(s) prestataire en attente de validation pour publication sur le site vitrine.{' '}
                      </span>
                    )}
                    {(kpis.vitrineRequestsToDispatchCount || 0) > 0 && (
                      <span>
                        {kpis.vitrineRequestsToDispatchCount} demande(s) de devis client reçue(s) à transmettre au prestataire concerné.
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('providers')}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-gray-950 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Traiter dans Prestataires & Devis →
              </button>
            </div>
          )}

          {/* Active Event Operational Cockpit + Quick Actions */}
          {selectedEvent ? (
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span className={`font-semibold ${EVENT_STATUS_CLASSES[selectedEvent.status]}`}>
                      {EVENT_STATUS_LABELS[selectedEvent.status]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedEvent.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {selectedEvent.date}
                      {selectedEvent.startHour !== undefined
                        ? ` à ${String(selectedEvent.startHour).padStart(2, '0')}h00`
                        : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedEvent.venue}</span>
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    {selectedEvent.title}
                  </h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                    {selectedEvent.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleAdvanceEventStatus(selectedEvent)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-500" />
                    Passer statut suivant
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditEventModal(selectedEvent)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Modifier événement
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Accréditer participant
                  </button>
                </div>
              </div>

              {/* 4 Operational Progress Bars + Quick Jump Buttons */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500 dark:text-gray-400">Checklist logistique</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedEvent.checklistDoneCount}/{selectedEvent.checklistTotalCount}
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{
                        width: `${
                          selectedEvent.checklistTotalCount > 0
                            ? Math.round(
                                (selectedEvent.checklistDoneCount /
                                  selectedEvent.checklistTotalCount) *
                                  100,
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('operations')}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Gérer la checklist →
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500 dark:text-gray-400">Check-in invités</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedEvent.checkedInCount}/{selectedEvent.guests.length}
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{
                        width: `${
                          selectedEvent.guests.length > 0
                            ? Math.round(
                                (selectedEvent.checkedInCount / selectedEvent.guests.length) * 100,
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('guests')}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Ouvrir l’émargement →
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500 dark:text-gray-400">Budget engagé</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedEvent.budgetFcfa > 0
                        ? `${Math.min(
                            100,
                            Math.round(
                              (selectedEvent.committedBudgetFcfa / selectedEvent.budgetFcfa) * 100,
                            ),
                          )}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{
                        width: `${
                          selectedEvent.budgetFcfa > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (selectedEvent.committedBudgetFcfa / selectedEvent.budgetFcfa) *
                                    100,
                                ),
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('operations')}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Détail des postes FCFA →
                  </button>
                </div>

                <div className="flex flex-col justify-between gap-2">
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Conducteur & Prestataires
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('operations')}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      Conducteur ({selectedEvent.runOfShow.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('providers')}
                      className="px-2.5 py-1.5 rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-semibold"
                    >
                      Solliciter prestataire
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Aucun événement actif dans votre portefeuille.
              </p>
              <button
                type="button"
                onClick={openCreateEventModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                Créer votre premier événement
              </button>
            </div>
          )}

          {/* Analytics Row (Recharts) + Live Quotes Awaiting Decision */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Budget alloué vs engagé & payé (Millions FCFA)
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Comparatif en temps réel de l’exécution financière par événement
                  </p>
                </div>
              </div>
              <div className="h-64 w-full">
                {budgetChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-gray-400">
                    Aucune donnée budgétaire disponible.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={budgetChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} unit="M" />
                      <Tooltip
                        formatter={(val) => [`${Number(val ?? 0)} M FCFA`, '']}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #e5e7eb',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="Alloue" name="Alloué" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Engage" name="Engagé" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Paye" name="Payé" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Devis & Factures prestataires à traiter
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Actions directes synchronisées avec l’Espace Prestataires
                  </p>
                </div>
                {requestsBreakdownData.length > 0 && (
                  <div className="w-16 h-16 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={requestsBreakdownData}
                          dataKey="value"
                          innerRadius={18}
                          outerRadius={28}
                          paddingAngle={2}
                        >
                          {requestsBreakdownData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {pendingActionRequests.length === 0 ? (
                <div className="py-8 text-center space-y-2 text-xs text-gray-500 dark:text-gray-400">
                  <p>Aucun devis en attente de validation.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('providers')}
                    className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                  >
                    Parcourir le catalogue prestataires →
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {pendingActionRequests.map((reqItem) => {
                    const providerBase = reqItem.providerTotalFcfa || reqItem.amountFcfa;
                    const displayAmount = reqItem.finalClientTotalFcfa || reqItem.amountFcfa;
                    return (
                      <div
                        key={reqItem.id}
                        className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">
                              {reqItem.eventType}
                              {reqItem.clientCompany ? ` · ${reqItem.clientCompany}` : ''}
                            </div>
                            <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                              {REQUEST_STAGE_LABELS[reqItem.stage]} · {reqItem.category} ·{' '}
                              <span className="font-mono tabular-nums font-semibold text-gray-800 dark:text-gray-200">
                                {formatFcfa(displayAmount)}
                              </span>
                              {reqItem.stage === 'DEVIS_FINAL_CLIENT' &&
                                typeof reqItem.commissionRatePercent === 'number' && (
                                  <span className="ml-1 text-purple-700 dark:text-purple-300">
                                    (dont +{reqItem.commissionRatePercent}% comm. sur {formatFcfa(providerBase)})
                                  </span>
                                )}
                            </div>
                          </div>
                          {(reqItem.finalQuoteNumber || reqItem.quoteNumber || reqItem.requestReference) && (
                            <span className="font-mono text-[10px] text-gray-500 shrink-0">
                              {reqItem.finalQuoteNumber || reqItem.quoteNumber || reqItem.requestReference}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {reqItem.stage === 'RECUE_ORGANISATEUR' && (
                            <button
                              type="button"
                              onClick={() => openForwardModal(reqItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                            >
                              <Send className="w-3 h-3" />
                              Transmettre au prestataire
                            </button>
                          )}
                          {reqItem.stage === 'DEVIS_ENVOYE' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openFinalizeModal(reqItem)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-gray-950 text-[11px] font-bold"
                              >
                                <Percent className="w-3 h-3" />
                                Commission &amp; Devis final
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void mutateOverview(
                                    `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                    'PATCH',
                                    { action: 'ACCEPT_QUOTE' },
                                    `Devis ${reqItem.quoteNumber || ''} accepté et converti en commande.`,
                                  )
                                }
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                Accepter direct
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void mutateOverview(
                                    `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                    'PATCH',
                                    { action: 'DECLINE' },
                                    'Devis décliné.',
                                  )
                                }
                                className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 text-[11px] font-semibold hover:bg-rose-50"
                              >
                                Refuser
                              </button>
                            </>
                          )}
                          {reqItem.stage === 'DEVIS_FINAL_CLIENT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setFinalQuotePreviewReq(reqItem)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 text-[11px] font-semibold hover:bg-purple-50 dark:hover:bg-purple-950/30"
                              >
                                <Eye className="w-3 h-3" />
                                Devis final
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void mutateOverview(
                                    `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                    'PATCH',
                                    { action: 'ACCEPT_QUOTE' },
                                    `Commande client confirmée (${reqItem.finalQuoteNumber || ''}).`,
                                  )
                                }
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                Confirmer commande
                              </button>
                            </>
                          )}
                        {reqItem.stage === 'FACTURE_EMISE' && (
                          <button
                            type="button"
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                'PATCH',
                                { action: 'MARK_PAID' },
                                'Facture prestataire marquée payée.',
                              )
                            }
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            Marquer payée
                          </button>
                        )}
                          <button
                            type="button"
                            onClick={() =>
                              openChatWithProvider(reqItem.providerId, {
                                requestId: reqItem.id,
                                offerId: reqItem.offerId,
                                eventTitle: reqItem.eventType,
                                eventDate: reqItem.eventDate,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-[11px] font-semibold text-gray-800 dark:text-gray-200"
                          >
                            <MessageSquare className="w-3 h-3 text-amber-500" />
                            Discuter
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ÉVÉNEMENTS & CALENDRIER */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Rechercher un événement, client, lieu…"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
                {(
                  [
                    { id: 'ALL', label: 'Tous' },
                    { id: 'PLANIFIE', label: 'Planifiés' },
                    { id: 'EN_COURS', label: 'En cours' },
                    { id: 'TERMINE', label: 'Terminés' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setEventStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold ${
                      eventStatusFilter === st.id
                        ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                        : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <button
                type="button"
                onClick={() => setEventsLayout('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold ${
                  eventsLayout === 'list'
                    ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300'
                    : 'text-gray-500'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Vue gestion
              </button>
              <button
                type="button"
                onClick={() => setEventsLayout('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold ${
                  eventsLayout === 'calendar'
                    ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300'
                    : 'text-gray-500'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Calendrier
              </button>
            </div>
          </div>

          {eventsLayout === 'calendar' ? (
            <CalendarView
              events={events}
              programs={[]}
              defaultFilter="events"
              canRescheduleEvent={true}
              canRescheduleTraining={false}
              onReschedule={handleCalendarReschedule}
            />
          ) : filteredEvents.length === 0 ? (
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                Aucun événement ne correspond à votre filtre.
              </p>
              <button
                type="button"
                onClick={openCreateEventModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                Créer un événement
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEvents.map((ev) => {
                const fillPct =
                  ev.capacity > 0 ? Math.min(100, Math.round((ev.registered / ev.capacity) * 100)) : 0;
                const isSelected = selectedEvent?.id === ev.id;
                return (
                  <div
                    key={ev.id}
                    className={`rounded-xl border bg-white dark:bg-gray-900 p-5 space-y-4 ${
                      isSelected
                        ? 'border-amber-400 dark:border-amber-500'
                        : 'border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                          <span className={`font-semibold ${EVENT_STATUS_CLASSES[ev.status]}`}>
                            {EVENT_STATUS_LABELS[ev.status]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ev.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{ev.date}</span>
                        </div>
                        <h4 className="text-base font-bold text-gray-900 dark:text-gray-100">
                          {ev.title}
                        </h4>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-gray-900 dark:text-gray-100 shrink-0">
                        {formatFcfa(ev.budgetFcfa)}
                      </span>
                    </div>

                    <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-gray-400" />
                        {ev.client}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-gray-400" />
                        {ev.venue}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-500 dark:text-gray-400">
                          Accréditations · Checklist {ev.checklistDoneCount}/{ev.checklistTotalCount}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          {ev.registered} / {ev.capacity} ({fillPct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${fillPct}%` }} />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEventId(ev.id);
                            setActiveTab('overview');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 text-xs font-semibold"
                        >
                          Piloter
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEventModal(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          <Edit3 className="w-3 h-3" />
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdvanceEventStatus(ev)}
                          className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                          Statut suivant
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEventId(ev.id);
                            setGuestModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                        >
                          <UserPlus className="w-3 h-3" />
                          + Participant
                        </button>
                      </div>

                      {confirmDeleteEventId === ev.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteEventId(null);
                              void mutateOverview(
                                `/api/organizer/events/${ev.id}`,
                                'DELETE',
                                undefined,
                                `Événement « ${ev.title} » supprimé.`,
                              );
                            }}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(null)}
                            className="px-2 py-1 rounded border border-gray-300 dark:border-gray-700 text-[11px]"
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEventId(ev.id)}
                          title="Supprimer l’événement"
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PARTICIPANTS & CHECK-IN JOUR-J */}
      {activeTab === 'guests' && (
        <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Liste nominative & Émargement — {selectedEvent?.title || 'Aucun événement'}
              </h3>
              {selectedEvent && (
                <p className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums mt-0.5">
                  {selectedEvent.checkedInCount} présent(s) sur {selectedEvent.guests.length} invité(s) enregistré(s) · Capacité totale {selectedEvent.capacity}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportPortfolioCsv}
                disabled={!selectedEvent}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter émargement CSV
              </button>
              <button
                type="button"
                onClick={() => setGuestModalOpen(true)}
                disabled={!selectedEvent}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Ajouter participant
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={guestSearch}
                onChange={(e) => setGuestSearch(e.target.value)}
                placeholder="Rechercher nom, entreprise, e-mail, table…"
                className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
            </div>

            <select
              value={guestRoleFilter}
              onChange={(e) => setGuestRoleFilter(e.target.value as 'ALL' | OrganizerGuestRole)}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
            >
              <option value="ALL">Tous profils</option>
              <option value="VIP">VIP</option>
              <option value="INTERVENANT">Intervenant</option>
              <option value="PRESSE">Presse</option>
              <option value="PARTICIPANT">Participant</option>
            </select>

            <select
              value={guestCheckinFilter}
              onChange={(e) =>
                setGuestCheckinFilter(e.target.value as 'ALL' | 'CHECKED_IN' | 'PENDING')
              }
              className="px-3 py-2 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
            >
              <option value="ALL">Tous statuts</option>
              <option value="CHECKED_IN">Check-in validé</option>
              <option value="PENDING">En attente d’arrivée</option>
            </select>
          </div>

          {!selectedEvent || filteredGuests.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-500 dark:text-gray-400 space-y-2">
              <p>Aucun participant enregistré pour ces critères.</p>
              {selectedEvent && (
                <button
                  type="button"
                  onClick={() => setGuestModalOpen(true)}
                  className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                >
                  + Accréditer le premier participant
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Participant</th>
                    <th className="py-2.5 px-4 font-semibold">Organisation</th>
                    <th className="py-2.5 px-4 font-semibold">Profil</th>
                    <th className="py-2.5 px-4 font-semibold">Placement / Zone</th>
                    <th className="py-2.5 px-4 font-semibold">Statut arrivée</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredGuests.map((guest) => (
                    <tr key={guest.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-950/60">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {guest.name}
                        </div>
                        {guest.email && (
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            {guest.email}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-gray-700 dark:text-gray-300">
                        {guest.company}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                        {guest.roleTag}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {guest.tableNumber || 'Placement libre'}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            guest.checkedIn
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {guest.checkedIn ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Présent
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              En attente
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/events/${selectedEvent.id}/guests/${guest.id}/checkin`,
                                'PATCH',
                                undefined,
                                guest.checkedIn
                                  ? `Check-in annulé pour ${guest.name}.`
                                  : `${guest.name} enregistré(e) présent(e).`,
                              )
                            }
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              guest.checkedIn
                                ? 'border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                          >
                            {guest.checkedIn ? 'Annuler check-in' : 'Valider check-in'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/events/${selectedEvent.id}/guests/${guest.id}`,
                                'DELETE',
                                undefined,
                                `${guest.name} retiré(e) de la liste.`,
                              )
                            }
                            title="Retirer le participant"
                            className="p-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BUDGET, CHECKLIST & CONDUCTEUR JOUR-J */}
      {activeTab === 'operations' && (
        <div className="space-y-6">
          {!selectedEvent ? (
            <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-10 text-center text-xs text-gray-500">
              Sélectionnez ou créez un événement pour gérer son budget, sa checklist et son conducteur.
            </div>
          ) : (
            <>
              {/* 1. Budget Panel */}
              <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      Suivi Budgétaire — {selectedEvent.title}
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums mt-0.5">
                      Enveloppe : {formatFcfa(selectedEvent.budgetFcfa)} · Engagé :{' '}
                      {formatFcfa(selectedEvent.committedBudgetFcfa)} · Payé :{' '}
                      {formatFcfa(selectedEvent.paidBudgetFcfa)}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newBudgetLabel.trim()) return;
                    void mutateOverview(
                      `/api/organizer/events/${selectedEvent.id}/budget`,
                      'POST',
                      {
                        label: newBudgetLabel.trim(),
                        category: newBudgetCategory,
                        vendorName: newBudgetVendor.trim(),
                        estimatedFcfa: Number(newBudgetEstimated) || 0,
                        committedFcfa: Number(newBudgetCommitted) || 0,
                        paidFcfa: Number(newBudgetPaid) || 0,
                      },
                      'Poste budgétaire ajouté.',
                    ).then((ok) => {
                      if (ok) {
                        setNewBudgetLabel('');
                        setNewBudgetVendor('');
                      }
                    });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60"
                >
                  <input
                    type="text"
                    required
                    value={newBudgetLabel}
                    onChange={(e) => setNewBudgetLabel(e.target.value)}
                    placeholder="Intitulé du poste (ex. Sonorisation)"
                    className="lg:col-span-2 px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                  />
                  <input
                    type="text"
                    value={newBudgetVendor}
                    onChange={(e) => setNewBudgetVendor(e.target.value)}
                    placeholder="Prestataire / Fournisseur"
                    className="px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newBudgetCommitted}
                    onChange={(e) => setNewBudgetCommitted(Number(e.target.value))}
                    placeholder="Engagé FCFA"
                    className="px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newBudgetPaid}
                    onChange={(e) => setNewBudgetPaid(Number(e.target.value))}
                    placeholder="Payé FCFA"
                    className="px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter poste
                  </button>
                </form>

                <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Poste de dépense</th>
                        <th className="py-2.5 px-4 font-semibold">Prestataire</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Prévu</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Engagé</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Payé</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {selectedEvent.budgetLines.map((line) => (
                        <tr key={line.id}>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-gray-900 dark:text-gray-100">
                              {line.label}
                            </div>
                            <div className="text-[11px] text-gray-500">{line.category}</div>
                          </td>
                          <td className="py-2.5 px-4 text-gray-600 dark:text-gray-400">
                            {line.vendorName || 'Interne'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {formatFcfa(line.estimatedFcfa)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatFcfa(line.committedFcfa)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                            {formatFcfa(line.paidFcfa)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {line.paidFcfa < line.committedFcfa && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void mutateOverview(
                                      `/api/organizer/events/${selectedEvent.id}/budget/${line.id}`,
                                      'PATCH',
                                      { paidFcfa: line.committedFcfa },
                                      `Poste « ${line.label} » soldé.`,
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                                >
                                  Solder 100%
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void mutateOverview(
                                    `/api/organizer/events/${selectedEvent.id}/budget/${line.id}`,
                                    'DELETE',
                                    undefined,
                                    'Ligne budgétaire supprimée.',
                                  )
                                }
                                className="p-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. Checklist + Run-of-Show Split */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Checklist */}
                <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      Checklist Logistique ({selectedEvent.checklistDoneCount}/
                      {selectedEvent.checklistTotalCount})
                    </h3>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newTaskLabel.trim()) return;
                      void mutateOverview(
                        `/api/organizer/events/${selectedEvent.id}/checklist`,
                        'POST',
                        {
                          label: newTaskLabel.trim(),
                          category: newTaskCategory,
                          assignee: newTaskAssignee,
                          dueDate: newTaskDueDate,
                        },
                        'Tâche logistique ajoutée.',
                      ).then((ok) => {
                        if (ok) setNewTaskLabel('');
                      });
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      type="text"
                      required
                      value={newTaskLabel}
                      onChange={(e) => setNewTaskLabel(e.target.value)}
                      placeholder="Nouvelle tâche préparatoire…"
                      className="flex-1 min-w-[180px] px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                    />
                    <input
                      type="text"
                      value={newTaskCategory}
                      onChange={(e) => setNewTaskCategory(e.target.value)}
                      placeholder="Pôle"
                      className="w-28 px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-lg bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter
                    </button>
                  </form>

                  <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl">
                    {selectedEvent.checklist.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 flex items-start justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-gray-950/60"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void mutateOverview(
                              `/api/organizer/events/${selectedEvent.id}/checklist/${item.id}`,
                              'PATCH',
                            )
                          }
                          className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                        >
                          {item.done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-medium ${
                                item.done
                                  ? 'line-through text-gray-400'
                                  : 'text-gray-900 dark:text-gray-100'
                              }`}
                            >
                              {item.label}
                            </div>
                            <div className="text-[11px] text-gray-500 dark:text-gray-400 font-mono mt-0.5">
                              {item.category} · {item.assignee} · {item.dueDate}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void mutateOverview(
                              `/api/organizer/events/${selectedEvent.id}/checklist/${item.id}`,
                              'DELETE',
                            )
                          }
                          className="p-1 text-gray-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Run of Show */}
                <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      Conducteur Jour-J ({selectedEvent.runOfShow.length} séquences)
                    </h3>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 no-print"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Imprimer
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newSlotTitle.trim()) return;
                      void mutateOverview(
                        `/api/organizer/events/${selectedEvent.id}/program`,
                        'POST',
                        {
                          timeSlot: newSlotTime.trim(),
                          title: newSlotTitle.trim(),
                          owner: newSlotOwner.trim(),
                          locationZone: newSlotZone.trim(),
                        },
                        'Séquence ajoutée au conducteur.',
                      ).then((ok) => {
                        if (ok) setNewSlotTitle('');
                      });
                    }}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2 no-print"
                  >
                    <input
                      type="text"
                      value={newSlotTime}
                      onChange={(e) => setNewSlotTime(e.target.value)}
                      placeholder="14:30 - 16:00"
                      className="px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={newSlotTitle}
                      onChange={(e) => setNewSlotTitle(e.target.value)}
                      placeholder="Titre de la séquence…"
                      className="sm:col-span-2 px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter
                    </button>
                  </form>

                  <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl">
                    {selectedEvent.runOfShow.map((slot) => {
                      const sm = SLOT_STATUS_META[slot.status];
                      return (
                        <div
                          key={slot.id}
                          className="p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                                {slot.timeSlot}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={sm.textClass}>{sm.label}</span>
                            </div>
                            <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mt-0.5">
                              {slot.title}
                            </div>
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {slot.owner} · {slot.locationZone}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 no-print">
                            <button
                              type="button"
                              onClick={() =>
                                void mutateOverview(
                                  `/api/organizer/events/${selectedEvent.id}/program/${slot.id}`,
                                  'PATCH',
                                )
                              }
                              className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 text-[11px] font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                            >
                              Avancer statut
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void mutateOverview(
                                  `/api/organizer/events/${selectedEvent.id}/program/${slot.id}`,
                                  'DELETE',
                                )
                              }
                              className="p-1 text-gray-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: PRESTATAIRES, DEVIS & VALIDATION VITRINE */}
      {activeTab === 'providers' && (
        <div className="space-y-6">
          {/* 1. PREMIÈRE POSITION : Demandes Clients, Devis Prestataires & Commission (triés par ordre d'arrivée) */}
          <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Devis, Demandes Clients &amp; Commission ({filteredQuotes.length}
                  {filteredQuotes.length !== (overview?.providerRequests.length || 0)
                    ? ` / ${overview?.providerRequests.length || 0}`
                    : ''}
                  )
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Affichés par ordre d’arrivée · Recevez les demandes clients, transmettez-les au prestataire, puis appliquez votre commission (%) avant envoi du devis final.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuoteAdvancedOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    quoteAdvancedOpen || activeQuoteFilterCount > 0
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                      : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Filtre avancé
                  {activeQuoteFilterCount > 0 && (
                    <span className="font-mono tabular-nums font-bold">
                      ({activeQuoteFilterCount})
                    </span>
                  )}
                </button>
                {activeQuoteFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetQuoteFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Réinitialiser
                  </button>
                )}
              </div>
            </div>

            {/* Raccourcis de filtrage par statut */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">
              {(
                [
                  { id: 'ALL', label: `Tous (${quoteStageCounts.all})` },
                  {
                    id: 'RECUE_ORGANISATEUR',
                    label: `À transmettre (${quoteStageCounts.toForward})`,
                  },
                  {
                    id: 'DEVIS_ENVOYE',
                    label: `Devis reçus (${quoteStageCounts.receivedQuote})`,
                  },
                  {
                    id: 'DEVIS_FINAL_CLIENT',
                    label: `Devis finals clients (${quoteStageCounts.finalClientQuote})`,
                  },
                  {
                    id: 'NOUVELLE_DEMANDE',
                    label: `Transmises (${quoteStageCounts.waitingProvider})`,
                  },
                  {
                    id: 'COMMANDE_CONFIRMEE',
                    label: `Confirmées (${quoteStageCounts.confirmedOrPaid})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuoteStageFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                    quoteStageFilter === tab.id
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-amber-300 shadow-2xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Panneau Filtre Avancé */}
            {quoteAdvancedOpen && (
              <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Recherche multi-critères
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={quoteSearch}
                        onChange={(e) => setQuoteSearch(e.target.value)}
                        placeholder="N° devis, référence DEM-EVT, client, entreprise, lieu…"
                        className="w-full pl-9 pr-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Étape du dossier
                    </label>
                    <select
                      value={quoteStageFilter}
                      onChange={(e) =>
                        setQuoteStageFilter(e.target.value as 'ALL' | ProviderRequestStage)
                      }
                      className="w-full px-3 py-2 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    >
                      <option value="ALL">Tous les statuts</option>
                      {(Object.keys(REQUEST_STAGE_LABELS) as ProviderRequestStage[]).map((st) => (
                        <option key={st} value={st}>
                          {REQUEST_STAGE_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Ordre d’affichage
                    </label>
                    <select
                      value={quoteSortOrder}
                      onChange={(e) =>
                        setQuoteSortOrder(
                          e.target.value as
                            | 'ARRIVAL_DESC'
                            | 'ARRIVAL_ASC'
                            | 'AMOUNT_DESC'
                            | 'AMOUNT_ASC'
                            | 'EVENT_DATE_ASC',
                        )
                      }
                      className="w-full px-3 py-2 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    >
                      <option value="ARRIVAL_DESC">Ordre d’arrivée (derniers arrivés en haut)</option>
                      <option value="ARRIVAL_ASC">Ordre d’arrivée chronologique (anciens → récents)</option>
                      <option value="AMOUNT_DESC">Montant décroissant (FCFA)</option>
                      <option value="AMOUNT_ASC">Montant croissant (FCFA)</option>
                      <option value="EVENT_DATE_ASC">Date d’événement (la plus proche)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Origine de la demande
                    </label>
                    <select
                      value={quoteSourceFilter}
                      onChange={(e) =>
                        setQuoteSourceFilter(
                          e.target.value as 'ALL' | 'VITRINE_CLIENT' | 'ORGANIZER_INTERNAL',
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    >
                      <option value="ALL">Toutes origines</option>
                      <option value="VITRINE_CLIENT">Site Vitrine (Clients)</option>
                      <option value="ORGANIZER_INTERNAL">Sollicitation interne</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Catégorie prestation
                    </label>
                    <select
                      value={quoteCategoryFilter}
                      onChange={(e) => setQuoteCategoryFilter(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    >
                      <option value="ALL">Toutes catégories</option>
                      {quoteCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Montant min (FCFA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={25000}
                      value={quoteMinAmount}
                      onChange={(e) => setQuoteMinAmount(e.target.value)}
                      placeholder="Ex. 200000"
                      className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Montant max (FCFA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={25000}
                      value={quoteMaxAmount}
                      onChange={(e) => setQuoteMaxAmount(e.target.value)}
                      placeholder="Ex. 1500000"
                      className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Événement à partir du
                    </label>
                    <input
                      type="date"
                      value={quoteDateFrom}
                      onChange={(e) => setQuoteDateFrom(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      Événement jusqu’au
                    </label>
                    <input
                      type="date"
                      value={quoteDateTo}
                      onChange={(e) => setQuoteDateTo(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}

            {!overview?.providerRequests.length ? (
              <p className="text-xs text-gray-500 py-4">
                Aucune demande ou devis enregistré. Utilisez le catalogue ci-dessous pour solliciter un prestataire.
              </p>
            ) : filteredQuotes.length === 0 ? (
              <div className="py-8 text-center space-y-2 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Aucun devis ou demande ne correspond aux critères du filtre avancé.
                </p>
                <button
                  type="button"
                  onClick={resetQuoteFilters}
                  className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredQuotes.map((reqItem) => {
                  const providerTotal = reqItem.providerTotalFcfa || reqItem.amountFcfa;
                  const hasCommission =
                    typeof reqItem.commissionRatePercent === 'number' &&
                    typeof reqItem.finalClientTotalFcfa === 'number';
                  return (
                    <div
                      key={reqItem.id}
                      className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                        reqItem.stage === 'RECUE_ORGANISATEUR'
                          ? 'border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20'
                          : reqItem.stage === 'DEVIS_ENVOYE'
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
                          : 'border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/60'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                          <span className="font-semibold text-gray-900 dark:text-gray-100">
                            {REQUEST_STAGE_LABELS[reqItem.stage]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
                            Arrivé le {formatArrivalDateTime(reqItem.updatedAt || reqItem.createdAt)}
                          </span>
                          {reqItem.requestReference && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                                {reqItem.requestReference}
                              </span>
                            </>
                          )}
                          {reqItem.source === 'VITRINE_CLIENT' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-blue-700 dark:text-blue-300">
                                Demande Site Vitrine
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{reqItem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Événement {reqItem.eventDate}</span>
                          {reqItem.quoteNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">Devis prest. {reqItem.quoteNumber}</span>
                            </>
                          )}
                          {reqItem.finalQuoteNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-purple-700 dark:text-purple-300">
                                Devis client {reqItem.finalQuoteNumber}
                              </span>
                            </>
                          )}
                          {reqItem.orderNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                                {reqItem.orderNumber}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                          {reqItem.eventType} — {reqItem.offerTitle}
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-400">
                          Client : <strong className="text-gray-800 dark:text-gray-200">{reqItem.clientName}</strong>
                          {reqItem.clientCompany ? ` (${reqItem.clientCompany})` : ''} · {reqItem.clientEmail}
                          {reqItem.clientPhone ? ` · ${reqItem.clientPhone}` : ''} · {reqItem.eventLocation} ·{' '}
                          <span className="font-mono tabular-nums">{reqItem.guestCount} invités</span>
                        </div>
                        {reqItem.quoteItems && reqItem.quoteItems.length > 0 && (
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                            {reqItem.quoteItems.length} poste(s) chiffré(s) par le prestataire · Total prestataire :{' '}
                            {formatFcfa(providerTotal)}
                            {hasCommission && (
                              <>
                                {' '}
                                · Commission {reqItem.commissionRatePercent}% (+
                                {formatFcfa(reqItem.commissionAmountFcfa || 0)}) · Total client :{' '}
                                <strong className="text-purple-700 dark:text-purple-300">
                                  {formatFcfa(reqItem.finalClientTotalFcfa || reqItem.amountFcfa)}
                                </strong>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="text-right mr-2">
                          <div className="font-mono tabular-nums text-sm font-bold text-gray-900 dark:text-gray-100">
                            {formatFcfa(reqItem.finalClientTotalFcfa || reqItem.amountFcfa)}
                          </div>
                          {hasCommission && (
                            <div className="text-[11px] font-mono tabular-nums text-purple-700 dark:text-purple-300">
                              +{reqItem.commissionRatePercent}% commission incl.
                            </div>
                          )}
                        </div>

                        {reqItem.stage === 'RECUE_ORGANISATEUR' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => openForwardModal(reqItem)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Envoyer au prestataire concerné
                          </button>
                        )}

                        {reqItem.stage === 'DEVIS_ENVOYE' && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => openFinalizeModal(reqItem)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
                            >
                              <Percent className="w-3.5 h-3.5" />
                              Appliquer commission (%) &amp; Devis final client
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'ACCEPT_QUOTE' },
                                  `Devis accepté — Commande générée.`,
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Accepter direct
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'DECLINE' },
                                  'Devis refusé.',
                                )
                              }
                              className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold hover:bg-rose-50"
                            >
                              Refuser
                            </button>
                          </>
                        )}

                        {reqItem.stage === 'DEVIS_FINAL_CLIENT' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setFinalQuotePreviewReq(reqItem)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 text-xs font-semibold hover:bg-purple-50 dark:hover:bg-purple-950/30"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Devis final client
                            </button>
                            <button
                              type="button"
                              onClick={() => openFinalizeModal(reqItem)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                            >
                              <Percent className="w-3.5 h-3.5" />
                              Ajuster %
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void mutateOverview(
                                  `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                  'PATCH',
                                  { action: 'ACCEPT_QUOTE' },
                                  `Commande confirmée pour ${reqItem.finalQuoteNumber || reqItem.offerTitle}.`,
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Confirmer commande
                            </button>
                          </>
                        )}

                        {reqItem.stage === 'FACTURE_EMISE' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/provider-requests/${reqItem.id}/decision`,
                                'PATCH',
                                { action: 'MARK_PAID' },
                                'Paiement confirmé.',
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Marquer payée
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            openChatWithProvider(reqItem.providerId, {
                              requestId: reqItem.id,
                              offerId: reqItem.offerId,
                              eventTitle: reqItem.eventType,
                              eventDate: reqItem.eventDate,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
                          Discuter en direct
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. DEUXIÈME POSITION : Validation & Publication des offres prestataires sur le site vitrine */}
          <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-500" />
                  Validation &amp; Publication des offres prestataires sur le site vitrine ({offersForValidation.length})
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Seules les offres validées et publiées par le Responsable Événementiel sont visibles sur la page publique Événementiel.
                </p>
              </div>
              {(kpis.pendingValidationOffersCount || 0) > 0 && (
                <span className="text-xs font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                  {kpis.pendingValidationOffersCount} offre(s) à valider
                </span>
              )}
            </div>

            {offersForValidation.length === 0 ? (
              <p className="text-xs text-gray-500 py-3">
                Aucune offre prestataire enregistrée pour le moment.
              </p>
            ) : (
              <div className="space-y-2.5">
                {offersForValidation.map((offer) => {
                  const statusMeta = OFFER_VALIDATION_META[offer.status];
                  return (
                    <div
                      key={offer.id}
                      className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                        offer.status === 'PENDING_VALIDATION'
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20'
                          : 'border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/60'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <CompanyLogo src={offer.companyLogoUrl} name={offer.companyName} size="sm" />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                            <span className="font-semibold text-gray-900 dark:text-gray-100">
                              {statusMeta.label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{offer.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{offer.locationZone}</span>
                          </div>
                          <div className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                            {offer.title}
                          </div>
                          <div className="text-xs text-gray-600 dark:text-gray-400">
                            {offer.companyName} ({offer.providerName}) · Tarif indicatif{' '}
                            <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-200">
                              {formatFcfa(offer.priceFcfa)}
                            </span>{' '}
                            · max {offer.capacityGuests} convives
                          </div>
                          {offer.rejectionReason && offer.status === 'REJECTED' && (
                            <div className="text-[11px] text-rose-700 dark:text-rose-300">
                              Motif du refus : {offer.rejectionReason}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {offer.status !== 'PUBLISHED' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/provider-offers/${offer.id}/review`,
                                'PATCH',
                                { action: 'APPROVE_PUBLISH' },
                                `Offre « ${offer.title} » validée et publiée sur le site vitrine.`,
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Valider &amp; Publier sur Vitrine
                          </button>
                        )}
                        {offer.status === 'PENDING_VALIDATION' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setRejectOfferTarget(offer);
                              setRejectOfferReason('');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            Rejeter
                          </button>
                        )}
                        {offer.status === 'PUBLISHED' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void mutateOverview(
                                `/api/organizer/provider-offers/${offer.id}/review`,
                                'PATCH',
                                { action: 'UNPUBLISH' },
                                `Offre « ${offer.title} » retirée du site vitrine.`,
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 text-xs font-semibold hover:bg-gray-100 dark:hover:bg-gray-800"
                          >
                            Retirer de la vitrine
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Provider Catalog */}
          <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Catalogue Prestataires Événementiels ({filteredOffers.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={providerSearch}
                    onChange={(e) => setProviderSearch(e.target.value)}
                    placeholder="Filtrer traiteur, DJ, scénographie…"
                    className="pl-9 pr-3 py-1.5 text-xs border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                  />
                </div>
                <select
                  value={providerCategoryFilter}
                  onChange={(e) => setProviderCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                >
                  <option value="ALL">Toutes catégories</option>
                  {providerCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredOffers.map((offer) => (
                <div
                  key={offer.id}
                  className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {offer.category}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                        À partir de {formatFcfa(offer.priceFcfa)}
                      </span>
                    </div>
                    <h4 className="font-bold text-sm text-gray-900 dark:text-gray-100">
                      {offer.title}
                    </h4>
                    <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2">
                      {offer.description}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <CompanyLogo src={offer.companyLogoUrl} name={offer.companyName} size="sm" />
                      <ProfileAvatar
                        src={offer.providerAvatarUrl}
                        name={offer.providerName}
                        size="xs"
                        tone="amber"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">
                          {offer.companyName}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate font-mono tabular-nums">
                          {offer.providerName} · {offer.locationZone} · max {offer.capacityGuests} pers.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-gray-200/70 dark:border-gray-800">
                    <button
                      type="button"
                      onClick={() => openSolicitModal(offer)}
                      className="flex-1 py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Demander devis
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openChatWithProvider(offer.providerId, {
                          offerId: offer.id,
                          eventTitle: selectedEvent?.title || offer.title,
                          eventDate: selectedEvent?.date,
                        })
                      }
                      className="py-2 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
                      Discuter
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: MESSAGERIE TEMPS RÉEL AVEC LES PRESTATAIRES */}
      {activeTab === 'chat' && (
        <ProviderChatPanel
          wsToken={getSpaceToken(activeSpace) || ''}
          wsSpace={activeSpace}
          authHeaders={buildAuthHeaders(activeSpace, true)}
          initialTarget={chatTarget}
          onTargetConsumed={() => setChatTarget(null)}
          onUnreadChange={setChatUnreadCount}
        />
      )}

      {/* MODAL: CRÉER / MODIFIER UN ÉVÉNEMENT */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEvent(e)}
            className="max-w-xl w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {editingEvent ? `Modifier : ${editingEvent.title}` : 'Planifier un nouvel événement'}
              </h3>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Intitulé de l’événement
                </label>
                <input
                  type="text"
                  required
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Ex. Sommet Innovation Financière UEMOA"
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Catégorie
                </label>
                <input
                  type="text"
                  value={evCategory}
                  onChange={(e) => setEvCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Commanditaire / Institution
                </label>
                <input
                  type="text"
                  value={evClient}
                  onChange={(e) => setEvClient(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Heure de début
                </label>
                <input
                  type="number"
                  min={6}
                  max={22}
                  value={evStartHour}
                  onChange={(e) => setEvStartHour(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Lieu / Site
                </label>
                <input
                  type="text"
                  required
                  value={evVenue}
                  onChange={(e) => setEvVenue(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Capacité d’accueil
                </label>
                <input
                  type="number"
                  min={10}
                  value={evCapacity}
                  onChange={(e) => setEvCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Budget alloué (FCFA)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={evBudget}
                  onChange={(e) => setEvBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Note de cadrage / Objectifs
                </label>
                <textarea
                  rows={3}
                  value={evDescription}
                  onChange={(e) => setEvDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
              >
                {editingEvent ? 'Enregistrer modifications' : 'Créer l’événement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ACCRÉDITER UN PARTICIPANT */}
      {guestModalOpen && selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleAddGuest(e)}
            className="max-w-md w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-amber-600">
                  {selectedEvent.title}
                </div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  Accréditer un participant
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                required
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                placeholder="Nom complet (ex. Mme Ndeye Awa Diop)"
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
              <input
                type="text"
                value={gCompany}
                onChange={(e) => setGCompany(e.target.value)}
                placeholder="Organisation / Entreprise"
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
              <input
                type="email"
                value={gEmail}
                onChange={(e) => setGEmail(e.target.value)}
                placeholder="E-mail professionnel"
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={gRole}
                  onChange={(e) => setGRole(e.target.value as OrganizerGuestRole)}
                  className="px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                >
                  <option value="PARTICIPANT">Participant</option>
                  <option value="VIP">VIP / Protocole</option>
                  <option value="INTERVENANT">Intervenant</option>
                  <option value="PRESSE">Presse / Média</option>
                </select>
                <input
                  type="text"
                  value={gTable}
                  onChange={(e) => setGTable(e.target.value)}
                  placeholder="Table / Tribune"
                  className="px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
              >
                Enregistrer l’accréditation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: SOLLICITER UN PRESTATAIRE */}
      {solicitOffer && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitSolicitation(e)}
            className="max-w-lg w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <CompanyLogo src={solicitOffer.companyLogoUrl} name={solicitOffer.companyName} size="md" />
              <ProfileAvatar
                src={solicitOffer.providerAvatarUrl}
                name={solicitOffer.providerName}
                size="sm"
                tone="amber"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-amber-600 truncate">
                  Demande de devis — {solicitOffer.companyName}
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 truncate">
                  {solicitOffer.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSolicitOffer(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {events.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    Rattacher à un événement
                  </label>
                  <select
                    value={solEventId}
                    onChange={(e) => {
                      const ev = events.find((x) => x.id === e.target.value);
                      setSolEventId(e.target.value);
                      if (ev) {
                        setSolEventType(ev.title);
                        setSolDate(ev.date);
                        setSolLocation(ev.venue);
                        setSolGuests(ev.capacity);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                  >
                    <option value="">Demande hors événement</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.date})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Intitulé événement
                </label>
                <input
                  type="text"
                  required
                  value={solEventType}
                  onChange={(e) => setSolEventType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={solDate}
                  onChange={(e) => setSolDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Lieu
                </label>
                <input
                  type="text"
                  required
                  value={solLocation}
                  onChange={(e) => setSolLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Nombre d’invités
                </label>
                <input
                  type="number"
                  min={10}
                  value={solGuests}
                  onChange={(e) => setSolGuests(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Cahier des charges / Précisions
                </label>
                <textarea
                  rows={3}
                  value={solNotes}
                  onChange={(e) => setSolNotes(e.target.value)}
                  placeholder="Précisez horaires d’installation, besoins VIP, contraintes techniques…"
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSolicitOffer(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
              >
                <Send className="w-3.5 h-3.5" />
                Envoyer la demande
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: REJETER UNE OFFRE PRESTATAIRE */}
      {rejectOfferTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitRejectOffer(e)}
            className="max-w-md w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-rose-600">
                  Rejet / Ajustement requis — {rejectOfferTarget.companyName}
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  {rejectOfferTarget.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectOfferTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                Motif communiqué au prestataire
              </label>
              <textarea
                rows={3}
                required
                value={rejectOfferReason}
                onChange={(e) => setRejectOfferReason(e.target.value)}
                placeholder="Ex. Merci de détailler les postes inclus et d’ajuster le tarif de base avant publication sur la vitrine."
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectOfferTarget(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Confirmer le refus
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: TRANSMETTRE LA DEMANDE CLIENT AU PRESTATAIRE CONCERNÉ */}
      {forwardReqTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitForward(e)}
            className="max-w-lg w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-blue-600">
                  Dispatch Responsable Événementiel · {forwardReqTarget.requestReference || forwardReqTarget.id}
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Transmettre au prestataire pour chiffrage détaillé
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setForwardReqTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
              <div className="font-bold text-gray-900 dark:text-gray-100">
                {forwardReqTarget.offerTitle} — {forwardReqTarget.eventType}
              </div>
              <div className="text-gray-600 dark:text-gray-400">
                Client : <strong>{forwardReqTarget.clientName}</strong> ({forwardReqTarget.clientCompany}) ·{' '}
                {forwardReqTarget.eventDate} · {forwardReqTarget.eventLocation} · {forwardReqTarget.guestCount} convives
              </div>
              {forwardReqTarget.notes && (
                <div className="text-gray-500 dark:text-gray-400 italic pt-1">
                  « {forwardReqTarget.notes} »
                </div>
              )}
            </div>

            {events.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Rattacher à un événement interne (optionnel)
                </label>
                <select
                  value={forwardEventId}
                  onChange={(e) => setForwardEventId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                >
                  <option value="">Demande client externe (hors portefeuille interne)</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.date})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                Consigne au prestataire (délai, attentes chiffrage détaillé)
              </label>
              <textarea
                rows={3}
                value={forwardInstruction}
                onChange={(e) => setForwardInstruction(e.target.value)}
                placeholder="Ex. Merci de détailler chaque poste (logistique, équipe, matériel) et de nous retourner votre devis chiffré sous 24h."
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setForwardReqTarget(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                <Send className="w-3.5 h-3.5" />
                Envoyer au prestataire concerné
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: APPLIQUER COMMISSION (%) & ENVOYER LE DEVIS FINAL AU CLIENT */}
      {finalizeReqTarget && (() => {
        const providerBase =
          typeof finalizeReqTarget.providerTotalFcfa === 'number' && finalizeReqTarget.providerTotalFcfa > 0
            ? finalizeReqTarget.providerTotalFcfa
            : finalizeReqTarget.quoteItems && finalizeReqTarget.quoteItems.length > 0
            ? finalizeReqTarget.quoteItems.reduce(
                (s, i) => s + Number(i.totalFcfa || i.quantity * i.unitPriceFcfa || 0),
                0,
              )
            : finalizeReqTarget.amountFcfa;
        const safeRate = Math.max(0, Math.min(100, Number(commissionRatePercent) || 0));
        const liveCommission = Math.round((providerBase * safeRate) / 100);
        const liveFinalTotal = providerBase + liveCommission;

        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => void handleSubmitFinalizeQuote(e)}
              className="max-w-2xl w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-amber-600">
                    Marge &amp; Devis Final Client · {finalizeReqTarget.requestReference || finalizeReqTarget.id}
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    Appliquer la commission et envoyer le devis final au client
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Client : <strong>{finalizeReqTarget.clientName}</strong> ({finalizeReqTarget.clientCompany}) ·{' '}
                    {finalizeReqTarget.clientEmail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFinalizeReqTarget(null)}
                  className="p-1 text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Détail des postes du devis prestataire */}
              <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs font-bold text-gray-700 dark:text-gray-300">
                  <span>
                    Devis détaillé prestataire ({finalizeReqTarget.quoteNumber || 'Chiffrage reçu'})
                  </span>
                  <span className="font-mono tabular-nums text-gray-900 dark:text-gray-100">
                    Total prestataire : {formatFcfa(providerBase)}
                  </span>
                </div>

                {finalizeReqTarget.quoteItems && finalizeReqTarget.quoteItems.length > 0 ? (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50/70 dark:bg-gray-950/60 text-gray-500 border-b border-gray-100 dark:border-gray-800">
                      <tr>
                        <th className="py-2 px-4">Désignation</th>
                        <th className="py-2 px-3 text-right">Qté</th>
                        <th className="py-2 px-3 text-right">P.U.</th>
                        <th className="py-2 px-4 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {finalizeReqTarget.quoteItems.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-4">
                            <div className="font-semibold text-gray-900 dark:text-gray-100">{it.label}</div>
                            {it.details && <div className="text-[11px] text-gray-500">{it.details}</div>}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{it.quantity}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatFcfa(it.unitPriceFcfa)}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatFcfa(it.totalFcfa)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="p-4 text-xs text-gray-600 dark:text-gray-400">
                    Forfait global prestataire : <strong className="font-mono">{formatFcfa(providerBase)}</strong>
                  </div>
                )}
              </div>

              {/* Calculateur de commission */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20">
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                    Taux de commission Teranex (%)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      required
                      value={commissionRatePercent}
                      onChange={(e) => setCommissionRatePercent(Number(e.target.value))}
                      className="w-28 px-3 py-2 text-sm font-mono font-bold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg"
                    />
                    <span className="text-sm font-bold text-gray-700 dark:text-gray-300">%</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[5, 10, 12, 15, 20].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCommissionRatePercent(preset)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold border transition ${
                          safeRate === preset
                            ? 'bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 border-transparent'
                            : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 text-xs bg-white dark:bg-gray-900 rounded-xl p-3.5 border border-gray-200 dark:border-gray-800">
                  <div className="flex justify-between text-gray-600 dark:text-gray-400">
                    <span>Prix total devis prestataire :</span>
                    <span className="font-mono tabular-nums font-semibold">{formatFcfa(providerBase)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 dark:text-amber-300">
                    <span>Commission ({safeRate}%) :</span>
                    <span className="font-mono tabular-nums font-semibold">
                      + {formatFcfa(liveCommission)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-gray-200 dark:border-gray-800 flex justify-between text-sm font-extrabold text-gray-900 dark:text-gray-100">
                    <span>Prix total Devis Final Client :</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatFcfa(liveFinalTotal)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Conditions &amp; note jointe au devis final client
                </label>
                <textarea
                  rows={2}
                  value={finalQuoteNotes}
                  onChange={(e) => setFinalQuoteNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFinalizeReqTarget(null)}
                  className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold"
                >
                  <Send className="w-3.5 h-3.5" />
                  Envoyer le devis final au client ({formatFcfa(liveFinalTotal)})
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* MODAL: APERÇU DU DEVIS FINAL CLIENT */}
      {finalQuotePreviewReq && (() => {
        const finalTotal =
          finalQuotePreviewReq.finalClientTotalFcfa || finalQuotePreviewReq.amountFcfa;
        const baseItems = finalQuotePreviewReq.quoteItems || [];
        const baseSum = baseItems.reduce((s, i) => s + Number(i.totalFcfa || 0), 0);
        const ratio = baseSum > 0 ? finalTotal / baseSum : 1;
        let running = 0;
        const clientLines = baseItems.map((it, idx) => {
          const isLast = idx === baseItems.length - 1;
          const totalFcfa = isLast
            ? Math.max(0, finalTotal - running)
            : Math.round(it.totalFcfa * ratio);
          running += totalFcfa;
          const qty = Math.max(1, it.quantity || 1);
          return {
            ...it,
            clientUnitFcfa: Math.round(totalFcfa / qty),
            clientTotalFcfa: totalFcfa,
          };
        });

        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="max-w-2xl w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
                <div>
                  <div className="text-xs font-bold text-purple-700 dark:text-purple-300 font-mono">
                    {finalQuotePreviewReq.finalQuoteNumber || finalQuotePreviewReq.quoteNumber}
                    {finalQuotePreviewReq.requestReference
                      ? ` · Dossier ${finalQuotePreviewReq.requestReference}`
                      : ''}
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mt-0.5">
                    Devis Final Client — {finalQuotePreviewReq.offerTitle}
                  </h3>
                  <div className="text-xs text-gray-500 mt-1">
                    Émis par {finalQuotePreviewReq.finalQuoteSentByName || 'Responsable Événementiel Teranex'} à destination de{' '}
                    <strong>{finalQuotePreviewReq.clientName}</strong> ({finalQuotePreviewReq.clientCompany})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFinalQuotePreviewReq(null)}
                  className="p-1 text-gray-400 hover:text-gray-700 no-print"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 dark:bg-gray-950 text-gray-500 border-b border-gray-200 dark:border-gray-800">
                    <tr>
                      <th className="py-2.5 px-4">Prestation</th>
                      <th className="py-2.5 px-3 text-right">Qté</th>
                      <th className="py-2.5 px-3 text-right">P.U. Client</th>
                      <th className="py-2.5 px-4 text-right">Total Client</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {clientLines.length > 0 ? (
                      clientLines.map((line) => (
                        <tr key={line.id}>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-gray-900 dark:text-gray-100">{line.label}</div>
                            {line.details && <div className="text-[11px] text-gray-500">{line.details}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{line.quantity}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatFcfa(line.clientUnitFcfa)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">
                            {formatFcfa(line.clientTotalFcfa)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td className="py-2.5 px-4 font-semibold">{finalQuotePreviewReq.offerTitle}</td>
                        <td className="py-2.5 px-3 text-right font-mono">1</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatFcfa(finalTotal)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold">
                          {formatFcfa(finalTotal)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <div className="text-xs text-gray-600 dark:text-gray-400">
                  {finalQuotePreviewReq.finalQuoteNotes ||
                    'Coordination & garantie qualité Teranex incluses.'}
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-gray-500">Montant Total Devis Final Client</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatFcfa(finalTotal)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimer
                </button>
                <button
                  type="button"
                  onClick={() => setFinalQuotePreviewReq(null)}
                  className="px-4 py-2 rounded-lg bg-gray-900 dark:bg-amber-400 text-white dark:text-gray-950 text-xs font-bold"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
