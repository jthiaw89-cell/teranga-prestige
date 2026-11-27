import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  OrganizerBudgetLine,
  OrganizerChecklistItem,
  OrganizerEventGuest,
  OrganizerEventWorkspaceItem,
  OrganizerGuestRole,
  OrganizerPortalOverviewPayload,
  OrganizerProgramSlot,
  OrganizerProgramSlotStatus,
} from '../src/types.js';
import { store, type ProviderServiceRequest, type ServerEventRecord } from './db.js';
import { registerModulePersistence } from './persistence.js';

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

const organizerEventDetails: StoredEventDetail[] = [
  {
    eventId: 'ev-1',
    category: 'Forum & Sommet Institutionnel',
    description:
      'Sommet international réunissant les décideurs publics, opérateurs télécoms et institutions financières de l’UEMOA au CICAD de Diamniadio.',
    guests: [
      {
        id: 'gst-101',
        name: 'Son Excellence M. Aminata Touré',
        company: 'Ministère de l’Économie Numérique',
        email: 'protocole@numerique.gouv.sn',
        roleTag: 'VIP',
        tableNumber: 'Tribune A1',
        checkedIn: true,
        invitedAt: '2026-11-05T09:00:00Z',
      },
      {
        id: 'gst-102',
        name: 'M. Abdoulaye Ndiaye',
        company: 'Sonatel Business SA',
        email: 'a.ndiaye@sonatel.sn',
        roleTag: 'INTERVENANT',
        tableNumber: 'Panel 1',
        checkedIn: true,
        invitedAt: '2026-11-06T10:30:00Z',
      },
      {
        id: 'gst-103',
        name: 'Mme Coumba Fall',
        company: 'Port Autonome de Dakar',
        email: 'c.fall@portdakar.sn',
        roleTag: 'VIP',
        tableNumber: 'Table VIP 2',
        checkedIn: false,
        invitedAt: '2026-11-08T14:15:00Z',
      },
      {
        id: 'gst-104',
        name: 'M. Mamadou Lamine Sy',
        company: 'APS / Presse Économique',
        email: 'ml.sy@aps.sn',
        roleTag: 'PRESSE',
        tableNumber: 'Zone Presse',
        checkedIn: false,
        invitedAt: '2026-11-12T11:00:00Z',
      },
    ],
    checklist: [
      {
        id: 'chk-101',
        label: 'Validation plan de salle & sécurité protocolaire CICAD',
        category: 'Lieu & Protocole',
        assignee: 'Fatou Binetou Sarr',
        dueDate: '2026-11-26',
        done: true,
      },
      {
        id: 'chk-102',
        label: 'Confirmation régie son & 4 micros HF avec Teranex Connect',
        category: 'Technique & AV',
        assignee: 'Moussa Ndiaye',
        dueDate: '2026-11-28',
        done: true,
      },
      {
        id: 'chk-103',
        label: 'Validation menu banquet VIP & régimes spéciaux',
        category: 'Traiteur',
        assignee: 'Fatou Binetou Sarr',
        dueDate: '2026-11-30',
        done: false,
      },
      {
        id: 'chk-104',
        label: 'Impression badges QR Code & pupitres intervenants',
        category: 'Signalétique',
        assignee: 'Moussa Ndiaye',
        dueDate: '2026-12-02',
        done: false,
      },
    ],
    budgetLines: [
      {
        id: 'bdg-101',
        label: 'Location Auditorium & Salons VIP CICAD',
        category: 'Lieu & Scénographie',
        vendorName: 'CICAD Diamniadio',
        estimatedFcfa: 11500000,
        committedFcfa: 11500000,
        paidFcfa: 7500000,
      },
      {
        id: 'bdg-102',
        label: 'Banquet Teranga & Pause VIP (220 délégations)',
        category: 'Traiteur & Gastronomie',
        vendorName: 'Saveurs de la Teranga Traiteur',
        estimatedFcfa: 9200000,
        committedFcfa: 8400000,
        paidFcfa: 4200000,
      },
      {
        id: 'bdg-103',
        label: 'Sonorisation, Mur LED & Régie Plateau',
        category: 'Audiovisuel',
        vendorName: 'Teranex Connect Événementiel',
        estimatedFcfa: 5800000,
        committedFcfa: 5350000,
        paidFcfa: 2500000,
      },
    ],
    runOfShow: [
      {
        id: 'ros-101',
        timeSlot: '08:00 - 09:00',
        title: 'Accueil café, émargement QR & installation délégations',
        owner: 'Moussa Ndiaye',
        locationZone: 'Hall Principal CICAD',
        status: 'TERMINE',
      },
      {
        id: 'ros-102',
        timeSlot: '09:00 - 10:30',
        title: 'Cérémonie d’ouverture & allocution ministérielle',
        owner: 'Fatou Binetou Sarr',
        locationZone: 'Grand Auditorium',
        status: 'EN_COURS',
      },
      {
        id: 'ros-103',
        timeSlot: '11:00 - 12:45',
        title: 'Table ronde : Souveraineté Cloud & Financement UEMOA',
        owner: 'Cheikh Tidiane Fall',
        locationZone: 'Grand Auditorium',
        status: 'A_VENIR',
      },
      {
        id: 'ros-104',
        timeSlot: '13:00 - 14:30',
        title: 'Déjeuner officiel & networking B2B VIP',
        owner: 'Khady Ndiaye (Traiteur)',
        locationZone: 'Salon Teranga',
        status: 'A_VENIR',
      },
    ],
    linkedProviderRequestIds: ['req-3', 'req-5'],
  },
  {
    eventId: 'ev-2',
    category: 'Gala & Réception Prestige',
    description:
      'Soirée de gala annuelle du Consortium Bancaire UEMOA avec remise des trophées et dîner assis gastronomique.',
    guests: [
      {
        id: 'gst-201',
        name: 'Mme Marième Sène',
        company: 'Consortium Bancaire UEMOA',
        email: 'm.sene@consortium-uemoa.sn',
        roleTag: 'VIP',
        tableNumber: 'Table Honneur 1',
        checkedIn: false,
        invitedAt: '2026-11-14T11:00:00Z',
      },
      {
        id: 'gst-202',
        name: 'M. Cheikh Diop',
        company: 'Senelec Digital',
        email: 'c.diop@senelec.sn',
        roleTag: 'PARTICIPANT',
        tableNumber: 'Table 4',
        checkedIn: false,
        invitedAt: '2026-11-16T09:15:00Z',
      },
    ],
    checklist: [
      {
        id: 'chk-201',
        label: 'Choix scénographie florale & éclairage d’ambiance',
        category: 'Décoration',
        assignee: 'Fatou Binetou Sarr',
        dueDate: '2026-12-05',
        done: true,
      },
      {
        id: 'chk-202',
        label: 'Valider devis traiteur 240 couverts King Fahd Palace',
        category: 'Traiteur',
        assignee: 'Fatou Binetou Sarr',
        dueDate: '2026-12-08',
        done: false,
      },
    ],
    budgetLines: [
      {
        id: 'bdg-201',
        label: 'Salon Prestige King Fahd Palace',
        category: 'Lieu',
        vendorName: 'King Fahd Palace',
        estimatedFcfa: 6500000,
        committedFcfa: 6500000,
        paidFcfa: 3250000,
      },
      {
        id: 'bdg-202',
        label: 'Cocktail Dînatoire & Dîner Gala (240 pers.)',
        category: 'Traiteur & Gastronomie',
        vendorName: 'Teranex Connect Événementiel',
        estimatedFcfa: 5500000,
        committedFcfa: 1150000,
        paidFcfa: 0,
      },
    ],
    runOfShow: [
      {
        id: 'ros-201',
        timeSlot: '19:30 - 20:30',
        title: 'Tapis rouge, photocall & cocktail d’accueil',
        owner: 'Fatou Binetou Sarr',
        locationZone: 'Terrasse Almadies',
        status: 'A_VENIR',
      },
      {
        id: 'ros-202',
        timeSlot: '20:30 - 22:30',
        title: 'Dîner de gala & cérémonie de remise des prix',
        owner: 'Serigne Ba (Régie)',
        locationZone: 'Grande Salle Royale',
        status: 'A_VENIR',
      },
    ],
    linkedProviderRequestIds: ['req-1'],
  },
  {
    eventId: 'ev-3',
    category: 'Séminaire & Comité Direction',
    description:
      'Comité exécutif sur la gouvernance cloud, la cybersécurité et la feuille de route digitale 2027.',
    guests: [
      {
        id: 'gst-301',
        name: 'Cheikh Tidiane Fall',
        company: 'Teranga Prestige Digital',
        email: 'direction@teranga-demo.sn',
        roleTag: 'VIP',
        tableNumber: 'Salle Conseil',
        checkedIn: true,
        invitedAt: '2026-11-10T08:00:00Z',
      },
    ],
    checklist: [
      {
        id: 'chk-301',
        label: 'Tester visioconférence hybride & micros table ronde',
        category: 'Technique',
        assignee: 'Cheikh Tidiane Fall',
        dueDate: '2026-12-08',
        done: false,
      },
    ],
    budgetLines: [
      {
        id: 'bdg-301',
        label: 'Sonorisation & DJ soirée collaborateurs',
        category: 'Audiovisuel',
        vendorName: 'Teranex Connect Événementiel',
        estimatedFcfa: 2950000,
        committedFcfa: 2950000,
        paidFcfa: 0,
      },
    ],
    runOfShow: [
      {
        id: 'ros-301',
        timeSlot: '09:00 - 12:00',
        title: 'Session plénière Comité Stratégique',
        owner: 'Cheikh Tidiane Fall',
        locationZone: 'Auditorium Senelec',
        status: 'A_VENIR',
      },
    ],
    linkedProviderRequestIds: ['req-2'],
  },
];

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
        activeEventsCount: enrichedEvents.filter((e) => e.status !== 'TERMINE').length,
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
          (r) => r.stage === 'COMMANDE_CONFIRMEE' || r.stage === 'FACTURE_EMISE' || r.stage === 'PAYEE',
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
      status?: 'PLANIFIE' | 'EN_COURS' | 'TERMINE';
      category?: string;
      description?: string;
    };

    if (body.title?.trim()) ev.title = body.title.trim().slice(0, 140);
    if (body.client?.trim()) ev.client = body.client.trim().slice(0, 120);
    if (body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) ev.date = body.date;
    if (typeof body.startHour === 'number' && body.startHour >= 6 && body.startHour <= 22) {
      ev.startHour = body.startHour;
    }
    if (body.venue?.trim()) ev.venue = body.venue.trim().slice(0, 140);
    if (typeof body.capacity === 'number' && body.capacity >= 10) ev.capacity = body.capacity;
    if (typeof body.budgetFcfa === 'number' && body.budgetFcfa >= 0) ev.budgetFcfa = body.budgetFcfa;
    if (body.status && ['PLANIFIE', 'EN_COURS', 'TERMINE'].includes(body.status)) {
      ev.status = body.status;
    }
    if (body.category?.trim()) detail.category = body.category.trim().slice(0, 80);
    if (body.description !== undefined) detail.description = body.description.trim().slice(0, 600);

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
      finalQuoteNotes?: string;
    };

    const rawRate = Number(body.commissionRatePercent ?? 10);
    if (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 100) {
      return res.status(400).json({
        error: 'Le taux de commission doit être compris entre 0% et 100%.',
      });
    }
    const commissionRatePercent = Math.round(rawRate * 100) / 100;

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
    const finalClientTotalFcfa = providerTotalFcfa + commissionAmountFcfa;
    const now = new Date().toISOString();
    const seq = store.providerRequests.length + 30;

    target.providerTotalFcfa = providerTotalFcfa;
    target.commissionRatePercent = commissionRatePercent;
    target.commissionAmountFcfa = commissionAmountFcfa;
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

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORGANIZER_FINAL_CLIENT_QUOTE_SENT',
      target: target.id,
      details: `Devis final ${target.finalQuoteNumber} envoyé à ${target.clientName} (${target.clientEmail}) : Prestataire ${providerTotalFcfa} FCFA + Commission ${commissionRatePercent}% (${commissionAmountFcfa} FCFA) = Total Client ${finalClientTotalFcfa} FCFA.`,
      severity: 'INFO',
    });

    return res.json({ request: target, ...buildOverview(actor) });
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
