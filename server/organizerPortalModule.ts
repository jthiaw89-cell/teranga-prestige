import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  ClientPortalAccessDispatch,
  OrganizerBudgetLine,
  OrganizerChecklistItem,
  OrganizerEventGuest,
  OrganizerEventWorkspaceItem,
  OrganizerGuestRole,
  OrganizerPortalOverviewPayload,
  OrganizerProgramSlot,
  OrganizerProgramSlotStatus,
} from '../src/types.js';
import type {
  ClientConfirmationMessageInput,
  ProvisionClientAccessInput,
  RecordDossierDepositInput,
} from './clientPortalModule.js';
import {
  store,
  type ProviderServiceRequest,
  type ServerDocumentPayment,
  type ServerEventRecord,
} from './db.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';
import {
  buildDepositPaymentLink,
  dispatchConfirmationEmail,
  ensureDepositPaymentToken,
  resolvePublicOrigin,
} from './emailDispatcher.js';
import {
  closeOrArchiveTriPartyChannelsForDossier,
  computeEventDepositState,
  findTriPartyChannelForDossier,
} from './triPartyChannelModule.js';

export interface OrganizerActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterOrganizerDeps {
  getActiveActor: (req: Request) => OrganizerActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
  pushNotification?: (params: {
    userId: string;
    organizationId: string;
    title: string;
    message: string;
    category: 'GED' | 'NOTE_SERVICE' | 'PLANNING' | 'RH' | 'SYSTEME' | 'WORKFLOW';
    priority: 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
    channelsSent?: ('IN_APP' | 'EMAIL' | 'PUSH_WEB')[];
    targetSection?: string;
  }) => unknown;
  syncProviderCommission?: (reqItem: ProviderServiceRequest) => unknown;
  onClientQuoteSent?: (
    input: Omit<ProvisionClientAccessInput, 'sourceType'>,
  ) => ClientPortalAccessDispatch | null;
  onRecordClientDeposit?: (
    input: Omit<RecordDossierDepositInput, 'sourceKind'>,
  ) => { payment?: ServerDocumentPayment; error?: string; statusCode?: number };
  onClientConfirmationSent?: (
    input: Omit<ClientConfirmationMessageInput, 'sourceType'>,
  ) => void;
  onClientOrderUpdated?: (clientEmail?: string, clientCompany?: string, eventType?: string) => void;
}

interface StoredEventDetail {
  eventId: string;
  category: string;
  description: string;
  guests: OrganizerEventGuest[];
  checklist: OrganizerChecklistItem[];
  budgetLines: OrganizerBudgetLine[];
  runOfShow: OrganizerProgramSlot[];
  linkedProviderRequestIds: string[];
}

const organizerEventDetails: StoredEventDetail[] = [];

export function registerOrganizerPortalModule(app: Express, deps: RegisterOrganizerDeps) {
  const { getActiveActor, addAuditLog } = deps;

  function canAccessEvent(actor: OrganizerActor, ev: ServerEventRecord): boolean {
    if (actor.role === 'OWNER' || actor.role === 'MANAGER' || actor.role === 'DIRECTION') {
      return ev.organizationId === actor.organizationId || ev.ownerUserId === actor.id || ev.assignedUserIds.includes(actor.id);
    }
    return ev.ownerUserId === actor.id || ev.assignedUserIds.includes(actor.id);
  }

  function ensureDetail(ev: ServerEventRecord): StoredEventDetail {
    let detail = organizerEventDetails.find((d) => d.eventId === ev.id);
    if (!detail) {
      detail = {
        eventId: ev.id,
        category: 'Événement Corporate',
        description: `Coordination événementielle pour ${ev.client} à ${ev.venue}.`,
        guests: [],
        checklist: [
          {
            id: `chk-${Date.now()}-1`,
            label: 'Confirmer disponibilité salle & repérage technique',
            category: 'Lieu',
            assignee: 'Équipe Événementiel',
            dueDate: ev.date,
            done: false,
          },
          {
            id: `chk-${Date.now()}-2`,
            label: 'Solliciter prestataires traiteur & audiovisuel',
            category: 'Prestataires',
            assignee: 'Équipe Événementiel',
            dueDate: ev.date,
            done: false,
          },
        ],
        budgetLines: [
          {
            id: `bdg-${Date.now()}-1`,
            label: 'Enveloppe globale logistique & lieu',
            category: 'Lieu & Scénographie',
            estimatedFcfa: ev.budgetFcfa,
            committedFcfa: 0,
            paidFcfa: 0,
          },
        ],
        runOfShow: [
          {
            id: `ros-${Date.now()}-1`,
            timeSlot: '08:30 - 09:30',
            title: 'Accueil des invités & émargement',
            owner: 'Accueil',
            locationZone: ev.venue,
            status: 'A_VENIR',
          },
        ],
        linkedProviderRequestIds: [],
      };
      organizerEventDetails.push(detail);
    }
    return detail;
  }

  function buildOverview(actor: OrganizerActor): OrganizerPortalOverviewPayload {
    const visibleEvents = store.platformEvents.filter((e) => canAccessEvent(actor, e));

    const enrichedEvents: OrganizerEventWorkspaceItem[] = visibleEvents.map((ev) => {
      const detail = ensureDetail(ev);
      const checklistDoneCount = detail.checklist.filter((c) => c.done).length;
      const checkedInCount = detail.guests.filter((g) => g.checkedIn).length;
      const committedBudgetFcfa = detail.budgetLines.reduce((s, b) => s + b.committedFcfa, 0);
      const paidBudgetFcfa = detail.budgetLines.reduce((s, b) => s + b.paidFcfa, 0);
      return {
        ...ev,
        category: detail.category,
        description: detail.description,
        guests: detail.guests,
        checklist: detail.checklist,
        budgetLines: detail.budgetLines,
        runOfShow: detail.runOfShow,
        linkedProviderRequestIds: detail.linkedProviderRequestIds,
        checklistDoneCount,
        checklistTotalCount: detail.checklist.length,
        checkedInCount,
        committedBudgetFcfa,
        paidBudgetFcfa,
      };
    });

    const statusOrder: Record<string, number> = {
      PENDING_VALIDATION: 0,
      PUBLISHED: 1,
      DRAFT: 2,
      REJECTED: 3,
      ARCHIVED: 4,
    };

    const providerOffers = store.providerOffers
      .filter((o) => o.status !== 'ARCHIVED')
      .map((o) => {
        const prov = store.providerUsers.find((u) => u.id === o.providerId);
        return {
          ...o,
          providerAvatarUrl: prov?.avatarUrl || o.providerAvatarUrl,
          companyLogoUrl: prov?.companyLogoUrl || o.companyLogoUrl,
        };
      })
      .sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));

    const providerRequests = store.providerRequests
      .filter(
        (r) =>
          r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT',
      )
      .slice()
      .map((r) => {
        const dep = computeEventDepositState(r);
        const triChannel = findTriPartyChannelForDossier('EVENT', r.id);
        return {
          ...r,
          depositRequiredFcfa: dep.depositRequiredFcfa,
          depositPaidFcfa: dep.depositPaidFcfa,
          depositPaidAt: dep.depositPaidAt,
          triPartyChannelId: triChannel?.id || r.triPartyChannelId,
        };
      })
      .sort((a, b) => {
        const aTime = new Date(a.updatedAt || a.createdAt).getTime();
        const bTime = new Date(b.updatedAt || b.createdAt).getTime();
        if (bTime !== aTime) return bTime - aTime;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    const totalChecklistItems = enrichedEvents.reduce((s, e) => s + e.checklistTotalCount, 0);
    const totalChecklistDone = enrichedEvents.reduce((s, e) => s + e.checklistDoneCount, 0);

    return {
      events: enrichedEvents,
      providerOffers,
      providerRequests,
      kpis: {
        totalEvents: enrichedEvents.length,
        activeEventsCount: enrichedEvents.filter(
          (e) => !['TERMINE', 'CLOTURE', 'ARCHIVE'].includes(e.status),
        ).length,
        closedEventsCount: enrichedEvents.filter((e) => e.status === 'CLOTURE').length,
        archivedEventsCount: enrichedEvents.filter((e) => e.status === 'ARCHIVE').length,
        totalBudgetFcfa: enrichedEvents.reduce((s, e) => s + e.budgetFcfa, 0),
        committedBudgetFcfa: enrichedEvents.reduce((s, e) => s + e.committedBudgetFcfa, 0),
        paidBudgetFcfa: enrichedEvents.reduce((s, e) => s + e.paidBudgetFcfa, 0),
        totalCapacity: enrichedEvents.reduce((s, e) => s + e.capacity, 0),
        totalRegistered: enrichedEvents.reduce((s, e) => s + e.registered, 0),
        checkedInGuestsCount: enrichedEvents.reduce((s, e) => s + e.checkedInCount, 0),
        pendingQuotesCount: providerRequests.filter(
          (r) =>
            r.stage === 'RECUE_ORGANISATEUR' ||
            r.stage === 'NOUVELLE_DEMANDE' ||
            r.stage === 'EN_ETUDE' ||
            r.stage === 'DEVIS_ENVOYE',
        ).length,
        pendingValidationOffersCount: providerOffers.filter(
          (o) => o.status === 'PENDING_VALIDATION',
        ).length,
        vitrineRequestsToDispatchCount: providerRequests.filter(
          (r) => r.stage === 'RECUE_ORGANISATEUR',
        ).length,
        confirmedOrdersCount: providerRequests.filter(
          (r) =>
            r.stage === 'COMMANDE_CONFIRMEE' ||
            r.stage === 'EN_COURS' ||
            r.stage === 'FACTURE_EMISE' ||
            r.stage === 'PAYEE',
        ).length,
        checklistProgressPct:
          totalChecklistItems > 0 ? Math.round((totalChecklistDone / totalChecklistItems) * 100) : 0,
      },
    };
  }

  function isAuthorizedOrganizer(actor: OrganizerActor | null): actor is OrganizerActor {
    return Boolean(
      actor &&
        actor.space === 'intranet' &&
        ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role),
    );
  }

  function findAuthorizedEvent(req: Request, res: Response): { actor: OrganizerActor; ev: ServerEventRecord } | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (!isAuthorizedOrganizer(actor)) {
      res.status(403).json({ error: 'Accès Portail Organisateur réservé à la Direction et aux Managers.' });
      return null;
    }
    const ev = store.platformEvents.find((e) => e.id === req.params.eventId);
    if (!ev || !canAccessEvent(actor, ev)) {
      res.status(404).json({ error: 'Événement introuvable ou accès refusé.' });
      return null;
    }
    return { actor, ev };
  }

  // --- Overview ---
  app.get('/api/organizer/overview', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Accès Portail Organisateur réservé à la Direction et aux Managers.' });
    }
    return res.json(buildOverview(actor));
  });

  // --- Create Event ---
  app.post('/api/organizer/events', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Accès organisateur (Direction / Manager) requis.' });
    }
    const body = req.body as {
      title?: string;
      category?: string;
      client?: string;
      date?: string;
      startHour?: number;
      venue?: string;
      capacity?: number;
      budgetFcfa?: number;
      description?: string;
    };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'L’intitulé de l’événement est obligatoire.' });
    }

    const created: ServerEventRecord = {
      id: `ev-${Date.now()}`,
      ownerUserId: actor.id,
      organizationId: actor.organizationId,
      assignedUserIds: [actor.id],
      title: body.title.trim().slice(0, 140),
      client: body.client?.trim().slice(0, 120) || actor.organizationName,
      date: body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : '2026-12-22',
      startHour: typeof body.startHour === 'number' ? body.startHour : 9,
      venue: body.venue?.trim().slice(0, 140) || 'Dakar Plateau',
      capacity: Math.max(10, Number(body.capacity) || 150),
      registered: 0,
      budgetFcfa: Math.max(0, Number(body.budgetFcfa) || 5000000),
      status: 'PLANIFIE',
    };

    store.platformEvents.unshift(created);
    const detail = ensureDetail(created);
    if (body.category?.trim()) detail.category = body.category.trim().slice(0, 80);
    if (body.description?.trim()) detail.description = body.description.trim().slice(0, 600);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_EVENT_CREATED',
      target: created.id,
      details: `Événement créé : ${created.title} (${created.date}).`,
      severity: 'INFO',
    });

    scheduleServerSave();
    return res.status(201).json({ eventId: created.id, ...buildOverview(actor) });
  });

  // --- Update Event / Status / Reschedule ---
  app.patch('/api/organizer/events/:eventId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      title?: string;
      client?: string;
      date?: string;
      startHour?: number;
      venue?: string;
      capacity?: number;
      budgetFcfa?: number;
      status?: 'PLANIFIE' | 'EN_COURS' | 'TERMINE' | 'CLOTURE' | 'ARCHIVE';
      closureNotes?: string;
      category?: string;
      description?: string;
    };

    const now = new Date().toISOString();
    if (body.title?.trim()) ev.title = body.title.trim().slice(0, 140);
    if (body.client?.trim()) ev.client = body.client.trim().slice(0, 120);
    if (body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) ev.date = body.date;
    if (typeof body.startHour === 'number' && body.startHour >= 6 && body.startHour <= 22) {
      ev.startHour = body.startHour;
    }
    if (body.venue?.trim()) ev.venue = body.venue.trim().slice(0, 140);
    if (typeof body.capacity === 'number' && body.capacity >= 10) ev.capacity = body.capacity;
    if (typeof body.budgetFcfa === 'number' && body.budgetFcfa >= 0) ev.budgetFcfa = body.budgetFcfa;
    if (
      body.status &&
      ['PLANIFIE', 'EN_COURS', 'TERMINE', 'CLOTURE', 'ARCHIVE'].includes(body.status)
    ) {
      if (body.status === 'EN_COURS' && detail.linkedProviderRequestIds.length > 0) {
        for (const reqId of detail.linkedProviderRequestIds) {
          const linkedReq = store.providerRequests.find((r) => r.id === reqId);
          if (linkedReq && linkedReq.stage !== 'REFUSEE') {
            const dep = computeEventDepositState(linkedReq);
            if (!dep.isDepositPaid) {
              return res.status(400).json({
                error: `Démarrage bloqué : le client doit d’abord régler l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) sur la prestation « ${linkedReq.offerTitle} ».`,
              });
            }
          }
        }
      }
      ev.status = body.status;
      if (body.status === 'CLOTURE') {
        ev.closedAt = ev.closedAt || now;
        ev.closedByName = actor.name;
        if (body.closureNotes !== undefined) {
          ev.closureNotes = body.closureNotes.trim().slice(0, 600) || undefined;
        }
        for (const reqId of detail.linkedProviderRequestIds) {
          closeOrArchiveTriPartyChannelsForDossier('EVENT', reqId, 'CLOTURE', actor.name);
        }
      } else if (body.status === 'ARCHIVE') {
        ev.closedAt = ev.closedAt || now;
        ev.closedByName = ev.closedByName || actor.name;
        ev.archivedAt = now;
        ev.archivedByName = actor.name;
        if (body.closureNotes !== undefined) {
          ev.closureNotes = body.closureNotes.trim().slice(0, 600) || undefined;
        }
        for (const reqId of detail.linkedProviderRequestIds) {
          closeOrArchiveTriPartyChannelsForDossier('EVENT', reqId, 'ARCHIVE', actor.name);
        }
      } else {
        ev.archivedAt = undefined;
        ev.archivedByName = undefined;
      }
    }
    if (body.category?.trim()) detail.category = body.category.trim().slice(0, 80);
    if (body.description !== undefined) detail.description = body.description.trim().slice(0, 600);

    scheduleServerSave();
    return res.json(buildOverview(actor));
  });

  // --- Close / Archive Event ---
  app.post('/api/organizer/events/:eventId/close-archive', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      action?: 'CLOSE' | 'ARCHIVE' | 'CLOSE_AND_ARCHIVE' | 'UNARCHIVE';
      closureNotes?: string;
    };
    if (!body.action || !['CLOSE', 'ARCHIVE', 'CLOSE_AND_ARCHIVE', 'UNARCHIVE'].includes(body.action)) {
      return res.status(400).json({ error: 'Action de clôture/archivage invalide.' });
    }

    const now = new Date().toISOString();
    const notes = body.closureNotes !== undefined ? body.closureNotes.trim().slice(0, 600) : undefined;

    if (body.action === 'CLOSE') {
      ev.status = 'CLOTURE';
      ev.closedAt = ev.closedAt || now;
      ev.closedByName = actor.name;
      if (notes !== undefined) ev.closureNotes = notes || undefined;
      for (const reqId of detail.linkedProviderRequestIds) {
        closeOrArchiveTriPartyChannelsForDossier('EVENT', reqId, 'CLOTURE', actor.name);
      }
    } else if (body.action === 'ARCHIVE' || body.action === 'CLOSE_AND_ARCHIVE') {
      ev.status = 'ARCHIVE';
      ev.closedAt = ev.closedAt || now;
      ev.closedByName = ev.closedByName || actor.name;
      ev.archivedAt = now;
      ev.archivedByName = actor.name;
      if (notes !== undefined) ev.closureNotes = notes || undefined;
      for (const reqId of detail.linkedProviderRequestIds) {
        closeOrArchiveTriPartyChannelsForDossier('EVENT', reqId, 'ARCHIVE', actor.name);
      }
    } else if (body.action === 'UNARCHIVE') {
      ev.status = ev.closedAt ? 'CLOTURE' : 'TERMINE';
      ev.archivedAt = undefined;
      ev.archivedByName = undefined;
      for (const reqId of detail.linkedProviderRequestIds) {
        closeOrArchiveTriPartyChannelsForDossier(
          'EVENT',
          reqId,
          ev.closedAt ? 'CLOTURE' : 'ACTIF',
          actor.name,
        );
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `ORGANIZER_EVENT_${body.action}`,
      target: ev.id,
      details: `Événement « ${ev.title} » (${body.action})${ev.closureNotes ? ` — ${ev.closureNotes}` : ''}.`,
      severity: 'INFO',
    });

    scheduleServerSave();
    return res.json(buildOverview(actor));
  });

  // --- Delete Event ---
  app.delete('/api/organizer/events/:eventId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;

    const idx = store.platformEvents.findIndex((e) => e.id === ev.id);
    if (idx !== -1) store.platformEvents.splice(idx, 1);
    const dIdx = organizerEventDetails.findIndex((d) => d.eventId === ev.id);
    if (dIdx !== -1) organizerEventDetails.splice(dIdx, 1);

    scheduleServerSave();
    return res.json(buildOverview(actor));
  });

  // --- Guests & Check-In ---
  app.post('/api/organizer/events/:eventId/guests', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      name?: string;
      company?: string;
      email?: string;
      roleTag?: OrganizerGuestRole;
      tableNumber?: string;
    };
    if (!body.name?.trim()) {
      return res.status(400).json({ error: 'Nom du participant requis.' });
    }

    const guest: OrganizerEventGuest = {
      id: `gst-${Date.now()}`,
      name: body.name.trim().slice(0, 100),
      company: body.company?.trim().slice(0, 100) || 'Invité externe',
      email: body.email?.trim().slice(0, 140) || '',
      roleTag: body.roleTag && ['VIP', 'INTERVENANT', 'PRESSE', 'PARTICIPANT'].includes(body.roleTag)
        ? body.roleTag
        : 'PARTICIPANT',
      tableNumber: body.tableNumber?.trim().slice(0, 40) || undefined,
      checkedIn: false,
      invitedAt: new Date().toISOString(),
    };
    detail.guests.unshift(guest);
    if (ev.registered < ev.capacity) ev.registered += 1;

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/organizer/events/:eventId/guests/:guestId/checkin', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const guest = detail.guests.find((g) => g.id === req.params.guestId);
    if (!guest) return res.status(404).json({ error: 'Participant introuvable.' });
    guest.checkedIn = !guest.checkedIn;
    return res.json(buildOverview(actor));
  });

  app.delete('/api/organizer/events/:eventId/guests/:guestId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const idx = detail.guests.findIndex((g) => g.id === req.params.guestId);
    if (idx === -1) return res.status(404).json({ error: 'Participant introuvable.' });
    detail.guests.splice(idx, 1);
    ev.registered = Math.max(0, ev.registered - 1);
    return res.json(buildOverview(actor));
  });

  // --- Checklist ---
  app.post('/api/organizer/events/:eventId/checklist', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      label?: string;
      category?: string;
      assignee?: string;
      dueDate?: string;
    };
    if (!body.label?.trim()) {
      return res.status(400).json({ error: 'Libellé de tâche requis.' });
    }

    detail.checklist.unshift({
      id: `chk-${Date.now()}`,
      label: body.label.trim().slice(0, 160),
      category: body.category?.trim().slice(0, 60) || 'Logistique',
      assignee: body.assignee?.trim().slice(0, 80) || actor.name,
      dueDate: body.dueDate || ev.date,
      done: false,
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/organizer/events/:eventId/checklist/:itemId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const item = detail.checklist.find((c) => c.id === req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Tâche introuvable.' });
    item.done = !item.done;
    return res.json(buildOverview(actor));
  });

  app.delete('/api/organizer/events/:eventId/checklist/:itemId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const idx = detail.checklist.findIndex((c) => c.id === req.params.itemId);
    if (idx === -1) return res.status(404).json({ error: 'Tâche introuvable.' });
    detail.checklist.splice(idx, 1);
    return res.json(buildOverview(actor));
  });

  // --- Budget ---
  app.post('/api/organizer/events/:eventId/budget', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      label?: string;
      category?: string;
      vendorName?: string;
      estimatedFcfa?: number;
      committedFcfa?: number;
      paidFcfa?: number;
    };
    if (!body.label?.trim()) {
      return res.status(400).json({ error: 'Libellé du poste budgétaire requis.' });
    }

    detail.budgetLines.push({
      id: `bdg-${Date.now()}`,
      label: body.label.trim().slice(0, 140),
      category: body.category?.trim().slice(0, 60) || 'Prestation',
      vendorName: body.vendorName?.trim().slice(0, 100) || undefined,
      estimatedFcfa: Math.max(0, Number(body.estimatedFcfa) || 0),
      committedFcfa: Math.max(0, Number(body.committedFcfa) || 0),
      paidFcfa: Math.max(0, Number(body.paidFcfa) || 0),
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/organizer/events/:eventId/budget/:lineId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const line = detail.budgetLines.find((b) => b.id === req.params.lineId);
    if (!line) return res.status(404).json({ error: 'Ligne budgétaire introuvable.' });

    const body = req.body as { committedFcfa?: number; paidFcfa?: number };
    if (typeof body.committedFcfa === 'number' && body.committedFcfa >= 0) {
      line.committedFcfa = body.committedFcfa;
    }
    if (typeof body.paidFcfa === 'number' && body.paidFcfa >= 0) {
      line.paidFcfa = body.paidFcfa;
    }
    return res.json(buildOverview(actor));
  });

  app.delete('/api/organizer/events/:eventId/budget/:lineId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const idx = detail.budgetLines.findIndex((b) => b.id === req.params.lineId);
    if (idx === -1) return res.status(404).json({ error: 'Ligne budgétaire introuvable.' });
    detail.budgetLines.splice(idx, 1);
    return res.json(buildOverview(actor));
  });

  // --- Run of Show (Programme Jour-J) ---
  app.post('/api/organizer/events/:eventId/program', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const body = req.body as {
      timeSlot?: string;
      title?: string;
      owner?: string;
      locationZone?: string;
    };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'Intitulé de la séquence requis.' });
    }

    detail.runOfShow.push({
      id: `ros-${Date.now()}`,
      timeSlot: body.timeSlot?.trim().slice(0, 40) || '10:00 - 11:00',
      title: body.title.trim().slice(0, 140),
      owner: body.owner?.trim().slice(0, 80) || actor.name,
      locationZone: body.locationZone?.trim().slice(0, 80) || ev.venue,
      status: 'A_VENIR',
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/organizer/events/:eventId/program/:slotId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const slot = detail.runOfShow.find((s) => s.id === req.params.slotId);
    if (!slot) return res.status(404).json({ error: 'Séquence introuvable.' });

    const body = req.body as { status?: OrganizerProgramSlotStatus };
    const nextOrder: Record<OrganizerProgramSlotStatus, OrganizerProgramSlotStatus> = {
      A_VENIR: 'EN_COURS',
      EN_COURS: 'TERMINE',
      TERMINE: 'A_VENIR',
    };
    slot.status =
      body.status && ['A_VENIR', 'EN_COURS', 'TERMINE'].includes(body.status)
        ? body.status
        : nextOrder[slot.status];

    return res.json(buildOverview(actor));
  });

  app.delete('/api/organizer/events/:eventId/program/:slotId', (req: Request, res: Response) => {
    const found = findAuthorizedEvent(req, res);
    if (!found) return;
    const { actor, ev } = found;
    const detail = ensureDetail(ev);

    const idx = detail.runOfShow.findIndex((s) => s.id === req.params.slotId);
    if (idx === -1) return res.status(404).json({ error: 'Séquence introuvable.' });
    detail.runOfShow.splice(idx, 1);
    return res.json(buildOverview(actor));
  });

  // --- Provider Solicitations & Organizer Quote Decisions ---
  app.post('/api/organizer/solicit-provider', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Sollicitation prestataire réservée à la Direction et aux Managers.' });
    }

    const body = req.body as {
      offerId?: string;
      eventId?: string;
      eventType?: string;
      eventDate?: string;
      eventLocation?: string;
      guestCount?: number;
      notes?: string;
    };

    const offer = store.providerOffers.find(
      (o) => o.id === body.offerId && o.status === 'PUBLISHED',
    );
    if (!offer) return res.status(404).json({ error: 'Prestation publiée introuvable.' });

    const linkedEv = body.eventId
      ? store.platformEvents.find((e) => e.id === body.eventId && canAccessEvent(actor, e))
      : undefined;

    const now = new Date().toISOString();
    const created: ProviderServiceRequest = {
      id: `req-${Date.now()}`,
      providerId: offer.providerId,
      requesterUserId: actor.id,
      requesterOrgId: actor.organizationId,
      offerId: offer.id,
      offerTitle: offer.title,
      category: offer.category,
      clientName: actor.name,
      clientCompany: linkedEv?.client || actor.organizationName,
      clientEmail: actor.email,
      eventType: body.eventType?.trim() || linkedEv?.title || 'Événement Corporate',
      eventDate: body.eventDate || linkedEv?.date || '2026-12-20',
      eventLocation: body.eventLocation?.trim() || linkedEv?.venue || 'Dakar',
      guestCount: Number(body.guestCount || linkedEv?.capacity || offer.capacityGuests || 120),
      notes:
        body.notes?.trim() ||
        `Sollicitation directe depuis le Portail Organisateur (${actor.name}).`,
      stage: 'NOUVELLE_DEMANDE',
      amountFcfa: offer.priceFcfa,
      createdAt: now,
      updatedAt: now,
    };

    offer.requestsCount += 1;
    store.providerRequests.unshift(created);

    if (linkedEv) {
      const detail = ensureDetail(linkedEv);
      detail.linkedProviderRequestIds.push(created.id);
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_PROVIDER_SOLICITED',
      target: created.id,
      details: `Demande de devis envoyée à ${offer.companyName} (${offer.title}).`,
      severity: 'INFO',
    });

    return res.status(201).json({ request: created, ...buildOverview(actor) });
  });

  app.patch('/api/organizer/provider-offers/:offerId/review', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({
        error: 'La validation et la publication des offres prestataires sont réservées au Responsable Événementiel.',
      });
    }

    const offer = store.providerOffers.find((o) => o.id === req.params.offerId);
    if (!offer) return res.status(404).json({ error: 'Offre prestataire introuvable.' });

    const body = req.body as {
      action?: 'APPROVE_PUBLISH' | 'REJECT' | 'UNPUBLISH';
      rejectionReason?: string;
    };

    const now = new Date().toISOString();
    if (body.action === 'APPROVE_PUBLISH') {
      offer.status = 'PUBLISHED';
      offer.validatedAt = now;
      offer.validatedByName = actor.name;
      offer.rejectionReason = undefined;
      offer.updatedAt = now;

      deps.pushNotification?.({
        userId: offer.providerId,
        organizationId: offer.companyName,
        title: `Offre validée & publiée sur le site vitrine`,
        message: `${actor.name} a validé et publié votre prestation « ${offer.title} » sur la vitrine publique Teranex.`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL'],
        targetSection: 'provider',
      });
    } else if (body.action === 'REJECT') {
      offer.status = 'REJECTED';
      offer.rejectionReason =
        body.rejectionReason?.trim().slice(0, 300) ||
        'Merci de compléter le descriptif ou le tarif avant publication sur le site vitrine.';
      offer.updatedAt = now;

      deps.pushNotification?.({
        userId: offer.providerId,
        organizationId: offer.companyName,
        title: `Offre à ajuster avant publication`,
        message: `${actor.name} demande des précisions sur « ${offer.title} » : ${offer.rejectionReason}`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL'],
        targetSection: 'provider',
      });
    } else if (body.action === 'UNPUBLISH') {
      offer.status = 'DRAFT';
      offer.updatedAt = now;
    } else {
      return res.status(400).json({ error: 'Action de validation invalide.' });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `ORGANIZER_OFFER_${body.action}`,
      target: offer.id,
      details: `Validation offre prestataire (${body.action}) : « ${offer.title} » (${offer.companyName}).`,
      severity: 'INFO',
    });

    return res.json({ offer, ...buildOverview(actor) });
  });

  app.post('/api/organizer/provider-requests/:reqId/confirm-client', async (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel peut envoyer le mail de confirmation au client.',
      });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Demande client introuvable.' });

    const body = req.body as {
      toEmail?: string;
      subject?: string;
      message?: string;
      depositAmountFcfa?: number;
      originUrl?: string;
    };
    const toEmail = (body.toEmail || target.clientEmail || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return res.status(400).json({ error: 'Veuillez indiquer une adresse e-mail client valide.' });
    }
    const cleanMessage = (body.message || '').trim().slice(0, 3000);
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Veuillez saisir le message de confirmation à envoyer par mail au client.' });
    }

    const refLabel = target.requestReference || target.id;
    const requestedDepRaw = Number(body.depositAmountFcfa);
    if (Number.isFinite(requestedDepRaw) && requestedDepRaw > 0) {
      target.depositRequiredFcfa = Math.round(requestedDepRaw);
    } else if (!target.depositRequiredFcfa || target.depositRequiredFcfa <= 0) {
      const baseTotal = Math.round(target.finalClientTotalFcfa || target.amountFcfa || 0);
      target.depositRequiredFcfa = baseTotal > 0 ? Math.round(baseTotal * 0.5) : 0;
    }

    const token = ensureDepositPaymentToken(target.depositPaymentToken);
    target.depositPaymentToken = token;
    const origin = resolvePublicOrigin(req, body.originUrl);
    const depositLink = buildDepositPaymentLink(origin, token);
    const subject =
      (body.subject || '').trim().slice(0, 220) ||
      `Confirmation demande de devis (${refLabel}) & Lien paiement acompte — TERANGA PRESTIGE`;
    const finalEmailBody = cleanMessage.includes(depositLink)
      ? cleanMessage
      : `${cleanMessage}\n\nLien sécurisé pour répondre et payer votre acompte :\n${depositLink}`;

    const deliveryStatus = await dispatchConfirmationEmail({
      toEmail,
      toName: target.clientName,
      subject,
      body: finalEmailBody,
      depositLink,
    });

    const now = new Date().toISOString();
    const sentEmail = {
      id: `mail-evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      toEmail,
      subject,
      body: finalEmailBody,
      depositLink,
      depositAmountFcfa: target.depositRequiredFcfa || 0,
      sentAt: now,
      sentByName: actor.name,
      deliveryStatus,
    };

    target.clientEmail = toEmail;
    target.clientConfirmedAt = now;
    target.clientConfirmationMessage = finalEmailBody;
    target.clientConfirmedByName = actor.name;
    target.confirmationEmailsSent = [sentEmail, ...(target.confirmationEmailsSent || [])].slice(0, 20);
    target.updatedAt = now;

    deps.onClientConfirmationSent?.({
      email: toEmail,
      name: target.clientName,
      companyName: target.clientCompany,
      phone: target.clientPhone,
      requestRef: refLabel,
      offerTitle: target.offerTitle,
      message: finalEmailBody,
      confirmedByName: actor.name,
      sourceId: target.id,
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_CLIENT_CONFIRMATION_EMAIL_SENT',
      target: target.id,
      details: `Mail de confirmation + lien acompte (${target.depositRequiredFcfa || 0} FCFA) envoyé à ${target.clientName} (${toEmail}) : ${depositLink}`,
      severity: 'INFO',
    });

    scheduleServerSave();
    return res.json({ request: target, sentEmail, ...buildOverview(actor) });
  });

  app.post('/api/organizer/provider-requests/:reqId/forward', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel peut transmettre une demande client au prestataire.',
      });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Demande de devis introuvable.' });

    if (target.stage !== 'RECUE_ORGANISATEUR') {
      return res.status(400).json({
        error: 'Cette demande a déjà été transmise au prestataire concerné.',
      });
    }

    const body = req.body as {
      organizerInstruction?: string;
      eventId?: string;
    };

    const now = new Date().toISOString();
    target.stage = 'NOUVELLE_DEMANDE';
    target.forwardedToProviderAt = now;
    target.forwardedByName = actor.name;
    if (body.organizerInstruction?.trim()) {
      target.organizerInstruction = body.organizerInstruction.trim().slice(0, 600);
    }
    target.updatedAt = now;

    if (body.eventId) {
      const linkedEv = store.platformEvents.find(
        (e) => e.id === body.eventId && canAccessEvent(actor, e),
      );
      if (linkedEv) {
        const detail = ensureDetail(linkedEv);
        if (!detail.linkedProviderRequestIds.includes(target.id)) {
          detail.linkedProviderRequestIds.push(target.id);
        }
      }
    }

    deps.pushNotification?.({
      userId: target.providerId,
      organizationId: target.offerTitle,
      title: `Demande de devis transmise par le Responsable Événementiel`,
      message: `${actor.name} vous transmet la demande de ${target.clientName} (${target.clientCompany}) pour « ${target.offerTitle} » (${target.eventDate} · ${target.guestCount} convives). Créez votre devis détaillé chiffré depuis votre portail.`,
      category: 'SYSTEME',
      priority: 'HAUTE',
      channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
      targetSection: 'provider',
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_REQUEST_FORWARDED_TO_PROVIDER',
      target: target.id,
      details: `Demande ${target.requestReference || target.id} transmise au prestataire (${target.offerTitle}).`,
      severity: 'INFO',
    });

    return res.json({ request: target, ...buildOverview(actor) });
  });

  app.post('/api/organizer/provider-requests/:reqId/finalize-quote', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel peut appliquer la commission et envoyer le devis final au client.',
      });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Dossier de devis introuvable.' });

    if (target.stage !== 'DEVIS_ENVOYE' && target.stage !== 'DEVIS_FINAL_CLIENT') {
      return res.status(400).json({
        error: 'Le prestataire doit d’abord envoyer son devis détaillé avant l’application de la commission.',
      });
    }

    const body = req.body as {
      commissionRatePercent?: number;
      taxRatePercent?: number;
      extraFeesFcfa?: number;
      extraFeesLabel?: string;
      finalQuoteNotes?: string;
    };

    const rawRate = Number(body.commissionRatePercent ?? 10);
    if (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 100) {
      return res.status(400).json({
        error: 'Le taux de commission doit être compris entre 0% et 100%.',
      });
    }
    const commissionRatePercent = Math.round(rawRate * 100) / 100;

    const rawTaxRate = Number(body.taxRatePercent ?? target.taxRatePercent ?? 0);
    if (!Number.isFinite(rawTaxRate) || rawTaxRate < 0 || rawTaxRate > 100) {
      return res.status(400).json({
        error: 'Le taux de taxes (TVA) doit être compris entre 0% et 100%.',
      });
    }
    const taxRatePercent = Math.round(rawTaxRate * 100) / 100;

    const rawExtraFees = Number(body.extraFeesFcfa ?? target.extraFeesFcfa ?? 0);
    if (!Number.isFinite(rawExtraFees) || rawExtraFees < 0) {
      return res.status(400).json({
        error: 'Les frais supplémentaires doivent être supérieurs ou égaux à 0 FCFA.',
      });
    }
    const extraFeesFcfa = Math.round(rawExtraFees);
    const extraFeesLabel =
      body.extraFeesLabel !== undefined
        ? body.extraFeesLabel.trim().slice(0, 120)
        : target.extraFeesLabel;

    const itemsSum =
      Array.isArray(target.quoteItems) && target.quoteItems.length > 0
        ? target.quoteItems.reduce(
            (sum, item) =>
              sum + Math.max(0, Number(item.totalFcfa || item.quantity * item.unitPriceFcfa || 0)),
            0,
          )
        : 0;
    const providerTotalFcfa =
      typeof target.providerTotalFcfa === 'number' && target.providerTotalFcfa > 0
        ? Math.round(target.providerTotalFcfa)
        : itemsSum > 0
        ? Math.round(itemsSum)
        : Math.max(0, Math.round(target.amountFcfa));

    if (providerTotalFcfa <= 0) {
      return res.status(400).json({
        error: 'Le montant total du devis prestataire doit être supérieur à 0 FCFA.',
      });
    }

    const commissionAmountFcfa = Math.round((providerTotalFcfa * commissionRatePercent) / 100);
    const subTotalHtFcfa = providerTotalFcfa + commissionAmountFcfa + extraFeesFcfa;
    const taxAmountFcfa = Math.round((subTotalHtFcfa * taxRatePercent) / 100);
    const finalClientTotalFcfa = subTotalHtFcfa + taxAmountFcfa;
    const now = new Date().toISOString();
    const seq = store.providerRequests.length + 30;

    target.providerTotalFcfa = providerTotalFcfa;
    target.commissionRatePercent = commissionRatePercent;
    target.commissionAmountFcfa = commissionAmountFcfa;
    target.taxRatePercent = taxRatePercent;
    target.taxAmountFcfa = taxAmountFcfa;
    target.extraFeesFcfa = extraFeesFcfa;
    target.extraFeesLabel = extraFeesFcfa > 0 ? extraFeesLabel || 'Frais supplémentaires' : undefined;
    target.finalClientTotalFcfa = finalClientTotalFcfa;
    target.amountFcfa = finalClientTotalFcfa;
    target.stage = 'DEVIS_FINAL_CLIENT';
    target.finalQuoteNumber =
      target.finalQuoteNumber ||
      `DEV-CLI-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    target.finalQuoteSentAt = now;
    target.finalQuoteSentByName = actor.name;
    if (body.finalQuoteNotes !== undefined) {
      target.finalQuoteNotes = body.finalQuoteNotes.trim().slice(0, 1000);
    }
    target.updatedAt = now;

    deps.syncProviderCommission?.(target);

    deps.pushNotification?.({
      userId: target.providerId,
      organizationId: target.offerTitle,
      title: `Devis final envoyé au client (${target.finalQuoteNumber})`,
      message: `${actor.name} a finalisé le devis pour ${target.clientCompany} (${target.requestReference || target.id}) sur la base de votre chiffrage de ${new Intl.NumberFormat('fr-FR').format(providerTotalFcfa)} FCFA.`,
      category: 'WORKFLOW',
      priority: 'NORMALE',
      channelsSent: ['IN_APP'],
      targetSection: 'provider',
    });

    const baseOrigin =
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      (typeof req.headers.host === 'string' && req.headers.host
        ? `${req.protocol || 'https'}://${req.headers.host}`
        : undefined);

    deps.onClientQuoteSent?.({
      email: target.clientEmail,
      name: target.clientName,
      companyName: target.clientCompany,
      phone: target.clientPhone,
      quoteNumber: target.finalQuoteNumber,
      requestRef: target.requestReference || target.id,
      offerTitle: target.offerTitle,
      amountFcfa: finalClientTotalFcfa,
      sentByName: actor.name,
      sourceId: target.id,
      baseOrigin,
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_FINAL_CLIENT_QUOTE_SENT',
      target: target.id,
      details: `Devis final ${target.finalQuoteNumber} envoyé à ${target.clientName} (${target.clientEmail}) : Prestataire ${providerTotalFcfa} FCFA + Commission ${commissionRatePercent}% (${commissionAmountFcfa} FCFA)${extraFeesFcfa > 0 ? ` + Frais ${extraFeesFcfa} FCFA` : ''}${taxRatePercent > 0 ? ` + Taxes ${taxRatePercent}% (${taxAmountFcfa} FCFA)` : ''} = Total Client ${finalClientTotalFcfa} FCFA.`,
      severity: 'INFO',
    });

    return res.json({ request: target, clientPortalAccess: null, ...buildOverview(actor) });
  });

  // --- Record 50% Client Deposit Payment by Manager (unlocks manual portal access, tri-party channel & execution) ---
  app.post('/api/organizer/provider-requests/:reqId/record-deposit', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Réservé au Responsable Événementiel et à la Direction.' });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Dossier prestation introuvable.' });

    if (!deps.onRecordClientDeposit) {
      return res.status(500).json({ error: 'Module de règlement acompte indisponible.' });
    }

    const { amount, method, providerTag, reference } = req.body as {
      amount?: number;
      method?: ServerDocumentPayment['method'];
      providerTag?: string;
      reference?: string;
    };

    const result = deps.onRecordClientDeposit({
      sourceId: target.id,
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      amount,
      method,
      providerTag,
      reference,
    });

    if (result.error) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }

    return res.json({ request: target, payment: result.payment, ...buildOverview(actor) });
  });

  app.patch('/api/organizer/provider-requests/:reqId/decision', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Décisions prestataires réservées à la Direction et aux Managers.' });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Demande prestataire introuvable.' });

    const body = req.body as {
      action?: 'ACCEPT_QUOTE' | 'MARK_PAID' | 'DECLINE';
    };

    const now = new Date().toISOString();
    if (body.action === 'ACCEPT_QUOTE') {
      target.stage = 'COMMANDE_CONFIRMEE';
      if (!target.orderNumber) {
        target.orderNumber = `CMD-PRV-${new Date().getFullYear()}-${String(
          store.providerRequests.length + 20,
        ).padStart(3, '0')}`;
      }
      target.updatedAt = now;

      // Also reflect committed spend in linked event budget if an event links this request
      const linkedDetail = organizerEventDetails.find((d) =>
        d.linkedProviderRequestIds.includes(target.id),
      );
      if (linkedDetail) {
        const committed = target.finalClientTotalFcfa || target.amountFcfa;
        const existingBdg = linkedDetail.budgetLines.find((b) =>
          b.label.includes(target.offerTitle.slice(0, 20)),
        );
        if (existingBdg) {
          existingBdg.committedFcfa = committed;
        } else {
          linkedDetail.budgetLines.push({
            id: `bdg-${Date.now()}`,
            label: `${target.category} — ${target.offerTitle.slice(0, 48)}`,
            category: target.category,
            vendorName: target.orderNumber,
            estimatedFcfa: committed,
            committedFcfa: committed,
            paidFcfa: 0,
          });
        }
      }
      deps.syncProviderCommission?.(target);
    } else if (body.action === 'MARK_PAID') {
      target.stage = 'PAYEE';
      target.updatedAt = now;
      deps.syncProviderCommission?.(target);
    } else if (body.action === 'DECLINE') {
      target.stage = 'REFUSEE';
      target.updatedAt = now;
      deps.syncProviderCommission?.(target);
    } else {
      return res.status(400).json({ error: 'Action invalide.' });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `ORGANIZER_QUOTE_${body.action}`,
      target: target.id,
      details: `Décision organisateur (${body.action}) sur ${target.offerTitle} — ${target.finalClientTotalFcfa || target.amountFcfa} FCFA.`,
      severity: 'INFO',
    });

    deps.onClientOrderUpdated?.(target.clientEmail, target.clientCompany, 'request:decision');

    scheduleServerSave();
    return res.json({ request: target, ...buildOverview(actor) });
  });

  // --- Start Provider Prestation (Blocked until 50% Client Deposit Paid) ---
  app.patch('/api/organizer/provider-requests/:reqId/start', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Réservé au Responsable Événementiel et à la Direction.' });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Prestation introuvable.' });

    const dep = computeEventDepositState(target);
    if (!dep.isDepositPaid) {
      return res.status(400).json({
        error: `Démarrage bloqué : le client doit d’abord payer l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) avant le lancement de la prestation.`,
      });
    }

    const now = new Date().toISOString();
    target.stage = 'EN_COURS';
    target.depositRequiredFcfa = dep.depositRequiredFcfa;
    target.depositPaidFcfa = dep.depositPaidFcfa;
    target.depositPaidAt = dep.depositPaidAt;
    target.updatedAt = now;

    deps.pushNotification?.({
      userId: target.providerId,
      organizationId: target.offerTitle,
      title: `Démarrage prestation autorisé (${target.requestReference || target.id})`,
      message: `${actor.name} a lancé l’exécution de « ${target.offerTitle} » après réception de l’acompte client de 50%.`,
      category: 'WORKFLOW',
      priority: 'HAUTE',
      channelsSent: ['IN_APP'],
      targetSection: 'provider',
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_PRESTATION_STARTED',
      target: target.id,
      details: `Prestation ${target.offerTitle} démarrée après règlement de l’acompte 50% (${dep.depositPaidFcfa} FCFA).`,
      severity: 'INFO',
    });

    deps.onClientOrderUpdated?.(target.clientEmail, target.clientCompany, 'provider_stage:updated');
    scheduleServerSave();
    return res.json({ request: target, ...buildOverview(actor) });
  });

  // --- Close / Archive Provider Service Request ---
  app.post('/api/organizer/provider-requests/:reqId/close-archive', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedOrganizer(actor)) {
      return res.status(403).json({ error: 'Réservé au Responsable Événementiel et à la Direction.' });
    }

    const target = store.providerRequests.find(
      (r) =>
        r.id === req.params.reqId &&
        (r.requesterUserId === actor.id ||
          r.requesterOrgId === actor.organizationId ||
          r.source === 'VITRINE_CLIENT'),
    );
    if (!target) return res.status(404).json({ error: 'Prestation introuvable.' });

    const body = req.body as {
      action?: 'CLOSE' | 'ARCHIVE' | 'CLOSE_AND_ARCHIVE' | 'UNARCHIVE';
      closureNotes?: string;
    };
    if (!body.action || !['CLOSE', 'ARCHIVE', 'CLOSE_AND_ARCHIVE', 'UNARCHIVE'].includes(body.action)) {
      return res.status(400).json({ error: 'Action de clôture/archivage invalide.' });
    }

    const now = new Date().toISOString();
    const notes = body.closureNotes !== undefined ? body.closureNotes.trim().slice(0, 600) : undefined;

    if (body.action === 'CLOSE') {
      target.closedAt = target.closedAt || now;
      target.closedByName = actor.name;
      if (notes !== undefined) target.closureNotes = notes || undefined;
      closeOrArchiveTriPartyChannelsForDossier('EVENT', target.id, 'CLOTURE', actor.name);
    } else if (body.action === 'ARCHIVE' || body.action === 'CLOSE_AND_ARCHIVE') {
      target.closedAt = target.closedAt || now;
      target.closedByName = target.closedByName || actor.name;
      target.isArchived = true;
      target.archivedAt = now;
      target.archivedByName = actor.name;
      if (notes !== undefined) target.closureNotes = notes || undefined;
      closeOrArchiveTriPartyChannelsForDossier('EVENT', target.id, 'ARCHIVE', actor.name);
    } else if (body.action === 'UNARCHIVE') {
      target.isArchived = false;
      target.archivedAt = undefined;
      target.archivedByName = undefined;
      closeOrArchiveTriPartyChannelsForDossier(
        'EVENT',
        target.id,
        target.closedAt ? 'CLOTURE' : 'ACTIF',
        actor.name,
      );
    }

    target.updatedAt = now;

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `ORGANIZER_REQUEST_${body.action}`,
      target: target.id,
      details: `Dossier prestation « ${target.offerTitle} » (${body.action})${target.closureNotes ? ` — ${target.closureNotes}` : ''}.`,
      severity: 'INFO',
    });

    deps.onClientOrderUpdated?.(target.clientEmail, target.clientCompany, 'provider_stage:updated');
    scheduleServerSave();
    return res.json({ request: target, ...buildOverview(actor) });
  });

  registerModulePersistence('organizerPortal', {
    getState: () => ({
      organizerEventDetails,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.organizerEventDetails)) {
        organizerEventDetails.splice(
          0,
          organizerEventDetails.length,
          ...(data.organizerEventDetails as StoredEventDetail[]),
        );
      }
    },
  });
}
