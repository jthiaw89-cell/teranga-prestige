import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AuthSpace,
  ProviderChatContact,
  ProviderChatMessage,
  ProviderChatQuoteRef,
  ProviderChatThread,
  ProviderChatWorkspacePayload,
} from '../src/types.js';
import { store } from './db.js';
import { registerModulePersistence } from './persistence.js';

export interface ProviderChatActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterProviderChatDeps {
  getActiveActor: (req: Request) => ProviderChatActor | null;
  resolveActorFromIncoming: (req: IncomingMessage) => ProviderChatActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

interface StoredThread {
  id: string;
  providerId: string;
  organizerId: string;
  organizerSpace: AuthSpace;
  requestId?: string;
  eventTitle?: string;
  eventDate?: string;
  offerId?: string;
  offerTitle?: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
}

const providerChatThreads: StoredThread[] = [
  {
    id: 'pchat-1',
    providerId: 'prov-1',
    organizerId: 'int-u-2',
    organizerSpace: 'intranet',
    requestId: 'req-3',
    eventTitle: 'Forum Maritime International — Port Autonome de Dakar',
    eventDate: '2026-11-29',
    offerId: 'po-1',
    offerTitle: 'Sonorisation complète, Régie & Animation DJ pour Gala / Conférence',
    lastMessagePreview: 'Parfait, notre équipe régie sera sur place à 15h30 pour la balance son.',
    lastMessageAt: '2026-11-20T10:12:00Z',
    createdAt: '2026-11-12T11:30:00Z',
  },
  {
    id: 'pchat-2',
    providerId: 'prov-1',
    organizerId: 'int-u-1',
    organizerSpace: 'intranet',
    requestId: 'req-2',
    eventTitle: 'Séminaire Innovation & Soirée Collaborateurs',
    eventDate: '2026-12-05',
    offerId: 'po-1',
    offerTitle: 'Sonorisation complète, Régie & Animation DJ pour Gala / Conférence',
    lastMessagePreview: 'Nous avons bien reçu votre devis DEV-PRV-2026-019. Pouvez-vous confirmer les 4 micros HF ?',
    lastMessageAt: '2026-11-19T16:40:00Z',
    createdAt: '2026-11-15T16:50:00Z',
  },
  {
    id: 'pchat-3',
    providerId: 'prov-2',
    organizerId: 'int-u-2',
    organizerSpace: 'intranet',
    requestId: 'req-5',
    eventTitle: 'Forum Économique Souverain de Diamniadio',
    eventDate: '2026-12-04',
    offerId: 'po-4',
    offerTitle: 'Banquet Teranga & Service Traiteur Gastronomique VIP',
    lastMessagePreview: 'Bonjour Khady, pouvons-nous prévoir une option sans gluten pour 15 délégués VIP ?',
    lastMessageAt: '2026-11-20T09:05:00Z',
    createdAt: '2026-11-17T10:25:00Z',
  },
];

const providerChatMessages: ProviderChatMessage[] = [
  {
    id: 'pmsg-101',
    threadId: 'pchat-1',
    senderId: 'int-u-2',
    senderName: 'Fatou Binetou Sarr',
    senderSpace: 'intranet',
    senderRoleTitle: 'Responsable Opérations & Événementiel',
    senderAvatarUrl: '/src/assets/images/avatar_fatou_1795100807466.jpg',
    content:
      'Bonjour Serigne, la commande CMD-PRV-2026-008 pour le Forum Maritime au CICAD est validée. Confirmez-vous l’installation la veille à 16h00 ?',
    quoteRef: {
      requestId: 'req-3',
      quoteNumber: 'DEV-PRV-2026-014',
      eventTitle: 'Forum Maritime International',
      eventDate: '2026-11-29',
      amountFcfa: 350000,
      stageLabel: 'Commande confirmée',
    },
    readByUserIds: ['int-u-2', 'prov-1'],
    createdAt: '2026-11-20T09:45:00Z',
  },
  {
    id: 'pmsg-102',
    threadId: 'pchat-1',
    senderId: 'prov-1',
    senderName: 'Serigne Ba',
    senderSpace: 'provider',
    senderRoleTitle: 'Teranex Connect Événementiel',
    senderAvatarUrl: '/src/assets/images/avatar_provider_serigne_1795100808386.jpg',
    content: 'Parfait, notre équipe régie sera sur place à 15h30 pour la balance son.',
    readByUserIds: ['prov-1'],
    createdAt: '2026-11-20T10:12:00Z',
  },
  {
    id: 'pmsg-201',
    threadId: 'pchat-2',
    senderId: 'int-u-1',
    senderName: 'Cheikh Tidiane Fall',
    senderSpace: 'intranet',
    senderRoleTitle: 'Directeur Général · Organisateur',
    senderAvatarUrl: '/src/assets/images/avatar_cheikh_1795100807105.jpg',
    content:
      'Nous avons bien reçu votre devis DEV-PRV-2026-019. Pouvez-vous confirmer les 4 micros HF ?',
    quoteRef: {
      requestId: 'req-2',
      quoteNumber: 'DEV-PRV-2026-019',
      eventTitle: 'Séminaire Innovation & Soirée Collaborateurs',
      eventDate: '2026-12-05',
      amountFcfa: 295000,
      stageLabel: 'Devis envoyé',
    },
    readByUserIds: ['int-u-1'],
    createdAt: '2026-11-19T16:40:00Z',
  },
  {
    id: 'pmsg-301',
    threadId: 'pchat-3',
    senderId: 'int-u-2',
    senderName: 'Fatou Binetou Sarr',
    senderSpace: 'intranet',
    senderRoleTitle: 'Responsable Opérations & Événementiel',
    senderAvatarUrl: '/src/assets/images/avatar_fatou_1795100807466.jpg',
    content: 'Bonjour Khady, pouvons-nous prévoir une option sans gluten pour 15 délégués VIP ?',
    quoteRef: {
      requestId: 'req-5',
      eventTitle: 'Forum Économique Souverain de Diamniadio',
      eventDate: '2026-12-04',
      amountFcfa: 920000,
      stageLabel: 'Nouvelle demande',
    },
    readByUserIds: ['int-u-2'],
    createdAt: '2026-11-20T09:05:00Z',
  },
];

export function registerProviderChatModule(app: Express, deps: RegisterProviderChatDeps) {
  const { getActiveActor, resolveActorFromIncoming, addAuditLog } = deps;

  const socketsByUser = new Map<string, Set<WebSocket>>();
  const socketActors = new Map<WebSocket, ProviderChatActor>();
  const wss = new WebSocketServer({ noServer: true });

  function isUserOnline(userId: string): boolean {
    const set = socketsByUser.get(userId);
    return Boolean(set && set.size > 0);
  }

  function resolveContactById(userId: string): ProviderChatContact | null {
    const prov = store.providerUsers.find((u) => u.id === userId);
    if (prov) {
      return {
        userId: prov.id,
        space: 'provider',
        name: prov.name,
        email: prov.email,
        roleTitle: prov.roleTitle,
        organizationName: prov.companyName,
        avatarUrl: prov.avatarUrl,
        companyLogoUrl: prov.companyLogoUrl,
        presence: isUserOnline(prov.id) ? 'ONLINE' : 'OFFLINE',
      };
    }

    const intr = store.intranetUsers.find((u) => u.id === userId);
    if (intr) {
      return {
        userId: intr.id,
        space: 'intranet',
        name: intr.name,
        email: intr.email,
        roleTitle: intr.title || (intr.role === 'OWNER' ? 'Direction Générale' : intr.role === 'MANAGER' ? 'Organisateur / Manager' : 'Coordinateur Événementiel'),
        organizationName: intr.organizationName,
        avatarUrl: intr.avatarUrl,
        presence: isUserOnline(intr.id) ? 'ONLINE' : 'OFFLINE',
      };
    }

    const acc = store.accountingUsers.find((u) => u.id === userId);
    if (acc) {
      return {
        userId: acc.id,
        space: 'accounting',
        name: acc.name,
        email: acc.email,
        roleTitle: 'Direction Financière',
        organizationName: acc.organizationName,
        avatarUrl: acc.avatarUrl,
        presence: isUserOnline(acc.id) ? 'ONLINE' : 'OFFLINE',
      };
    }

    return null;
  }

  function getDirectoryForActor(actor: ProviderChatActor): ProviderChatContact[] {
    if (actor.space === 'provider') {
      // Providers chat directly with event organizers (intranet users)
      return store.intranetUsers
        .filter((u) => u.status !== 'SUSPENDED')
        .map((u) => ({
          userId: u.id,
          space: 'intranet' as const,
          name: u.name,
          email: u.email,
          roleTitle: u.title || (u.role === 'OWNER' ? 'Direction / Organisateur' : 'Coordinateur Événements'),
          organizationName: u.organizationName,
          avatarUrl: u.avatarUrl,
          presence: isUserOnline(u.id) ? 'ONLINE' : 'OFFLINE',
        }));
    }

    // Event organizers (intranet / accounting) chat directly with active providers
    return store.providerUsers
      .filter((u) => u.status !== 'SUSPENDED')
      .map((u) => ({
        userId: u.id,
        space: 'provider' as const,
        name: u.name,
        email: u.email,
        roleTitle: u.roleTitle,
        organizationName: u.companyName,
        avatarUrl: u.avatarUrl,
        companyLogoUrl: u.companyLogoUrl,
        presence: isUserOnline(u.id) ? 'ONLINE' : 'OFFLINE',
      }));
  }

  function canAccessThread(actor: ProviderChatActor, t: StoredThread): boolean {
    return t.providerId === actor.id || t.organizerId === actor.id;
  }

  function hydrateThread(t: StoredThread, viewerId: string): ProviderChatThread {
    const prov = resolveContactById(t.providerId);
    const org = resolveContactById(t.organizerId);
    const unreadCount = providerChatMessages.filter(
      (m) => m.threadId === t.id && m.senderId !== viewerId && !m.readByUserIds.includes(viewerId),
    ).length;

    return {
      id: t.id,
      providerId: t.providerId,
      providerName: prov?.name || 'Prestataire',
      providerCompany: prov?.organizationName || 'Entreprise Prestataire',
      providerAvatarUrl: prov?.avatarUrl,
      providerLogoUrl: prov?.companyLogoUrl,
      organizerId: t.organizerId,
      organizerName: org?.name || 'Organisateur',
      organizerOrg: org?.organizationName || 'Teranga Prestige',
      organizerRoleTitle: org?.roleTitle || 'Organisateur Événementiel',
      organizerAvatarUrl: org?.avatarUrl,
      requestId: t.requestId,
      eventTitle: t.eventTitle,
      eventDate: t.eventDate,
      offerId: t.offerId,
      offerTitle: t.offerTitle,
      lastMessagePreview: t.lastMessagePreview,
      lastMessageAt: t.lastMessageAt,
      unreadCount,
      createdAt: t.createdAt,
    };
  }

  function buildWorkspace(actor: ProviderChatActor): ProviderChatWorkspacePayload {
    const currentUser = resolveContactById(actor.id) || {
      userId: actor.id,
      space: actor.space,
      name: actor.name,
      email: actor.email,
      roleTitle: actor.role,
      organizationName: actor.organizationName,
      presence: 'ONLINE',
    };

    const visibleStored = providerChatThreads
      .filter((t) => canAccessThread(actor, t))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

    const threads = visibleStored.map((t) => hydrateThread(t, actor.id));
    const visibleIds = new Set(threads.map((t) => t.id));
    const messages = providerChatMessages
      .filter((m) => visibleIds.has(m.threadId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const contacts = getDirectoryForActor(actor);
    const unreadTotal = threads.reduce((acc, t) => acc + t.unreadCount, 0);

    return {
      currentUser,
      threads,
      messages,
      contacts,
      unreadTotal,
    };
  }

  function sendToUserIds(userIds: string[], type: string, payload: unknown): void {
    const frame = JSON.stringify({ type, payload });
    const unique = new Set(userIds);
    for (const uid of unique) {
      const set = socketsByUser.get(uid);
      if (!set) continue;
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(frame);
        }
      }
    }
  }

  function broadcastAllConnected(type: string, payload: unknown): void {
    const frame = JSON.stringify({ type, payload });
    for (const set of socketsByUser.values()) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(frame);
        }
      }
    }
  }

  // --- WebSocket Connection Lifecycle ---
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const actor = resolveActorFromIncoming(req);
    if (!actor) {
      ws.close(4001, 'Authentification requise');
      return;
    }
    if (actor.space === 'superadmin') {
      ws.close(4003, 'Accès messagerie prestataires interdit au Superadmin');
      return;
    }

    let userSet = socketsByUser.get(actor.id);
    const wasOffline = !userSet || userSet.size === 0;
    if (!userSet) {
      userSet = new Set();
      socketsByUser.set(actor.id, userSet);
    }
    userSet.add(ws);
    socketActors.set(ws, actor);

    ws.send(
      JSON.stringify({
        type: 'chat:connected',
        payload: { userId: actor.id, name: actor.name, space: actor.space },
      }),
    );

    if (wasOffline) {
      broadcastAllConnected('presence:update', { userId: actor.id, presence: 'ONLINE' });
    }

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          type?: string;
          payload?: Record<string, unknown>;
        };
        const p = parsed.payload || {};

        if (parsed.type === 'typing:update') {
          const threadId = String(p.threadId || '');
          const thread = providerChatThreads.find((t) => t.id === threadId);
          if (!thread || !canAccessThread(actor, thread)) return;
          const targetId = actor.id === thread.providerId ? thread.organizerId : thread.providerId;
          sendToUserIds([targetId], 'typing:update', {
            threadId,
            userId: actor.id,
            userName: actor.name,
            isTyping: Boolean(p.isTyping),
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      socketActors.delete(ws);
      const set = socketsByUser.get(actor.id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          socketsByUser.delete(actor.id);
          broadcastAllConnected('presence:update', { userId: actor.id, presence: 'OFFLINE' });
        }
      }
    });
  });

  // --- REST Endpoints ---

  function requireProviderChatActor(req: Request, res: Response): ProviderChatActor | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (actor.space === 'superadmin') {
      res.status(403).json({ error: 'Accès interdit au Superadmin : échanges prestataires isolés.' });
      return null;
    }
    return actor;
  }

  app.get('/api/provider-chat/overview', (req: Request, res: Response) => {
    const actor = requireProviderChatActor(req, res);
    if (!actor) return;
    return res.json(buildWorkspace(actor));
  });

  app.post('/api/provider-chat/threads', (req: Request, res: Response) => {
    const actor = requireProviderChatActor(req, res);
    if (!actor) return;

    const body = req.body as {
      targetUserId?: string;
      requestId?: string;
      offerId?: string;
      eventTitle?: string;
      eventDate?: string;
    };

    let providerId = '';
    let organizerId = '';
    let organizerSpace: AuthSpace = 'intranet';

    const linkedRequest = body.requestId
      ? store.providerRequests.find((r) => r.id === body.requestId)
      : undefined;

    if (actor.space === 'provider') {
      providerId = actor.id;
      organizerId =
        body.targetUserId?.trim() ||
        linkedRequest?.requesterUserId ||
        'int-u-2';
      const orgContact = resolveContactById(organizerId);
      if (!orgContact || orgContact.space === 'provider') {
        return res.status(400).json({ error: 'Organisateur destinataire introuvable.' });
      }
      organizerSpace = orgContact.space;
    } else {
      organizerId = actor.id;
      organizerSpace = actor.space;
      providerId = body.targetUserId?.trim() || linkedRequest?.providerId || '';
      const provContact = resolveContactById(providerId);
      if (!provContact || provContact.space !== 'provider') {
        return res.status(400).json({ error: 'Prestataire destinataire introuvable.' });
      }
    }

    // Match existing thread on same (providerId, organizerId, requestId) if requestId provided,
    // or fallback to existing thread between same pair without conflicting requestId
    let existing = body.requestId
      ? providerChatThreads.find(
          (t) =>
            t.providerId === providerId &&
            t.organizerId === organizerId &&
            t.requestId === body.requestId,
        )
      : undefined;

    if (!existing && !body.requestId) {
      existing = providerChatThreads.find(
        (t) => t.providerId === providerId && t.organizerId === organizerId,
      );
    }

    if (existing) {
      return res.status(200).json({
        thread: hydrateThread(existing, actor.id),
        ...buildWorkspace(actor),
      });
    }

    const offer = body.offerId
      ? store.providerOffers.find((o) => o.id === body.offerId)
      : linkedRequest
      ? store.providerOffers.find((o) => o.id === linkedRequest.offerId)
      : undefined;

    const now = new Date().toISOString();
    const created: StoredThread = {
      id: `pchat-${Date.now()}`,
      providerId,
      organizerId,
      organizerSpace,
      requestId: linkedRequest?.id || body.requestId,
      eventTitle:
        body.eventTitle?.trim() ||
        (linkedRequest ? `${linkedRequest.eventType} — ${linkedRequest.clientCompany}` : undefined),
      eventDate: body.eventDate || linkedRequest?.eventDate,
      offerId: offer?.id || linkedRequest?.offerId,
      offerTitle: offer?.title || linkedRequest?.offerTitle,
      lastMessagePreview: 'Nouvelle discussion ouverte',
      lastMessageAt: now,
      createdAt: now,
    };

    providerChatThreads.unshift(created);

    const hydratedForProvider = hydrateThread(created, providerId);
    const hydratedForOrganizer = hydrateThread(created, organizerId);
    sendToUserIds([providerId], 'thread:created', { thread: hydratedForProvider });
    sendToUserIds([organizerId], 'thread:created', { thread: hydratedForOrganizer });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PROVIDER_CHAT_THREAD_CREATED',
      target: created.id,
      details: `Conversation directe ouverte entre prestataire ${providerId} et organisateur ${organizerId}.`,
      severity: 'INFO',
    });

    return res.status(201).json({
      thread: hydrateThread(created, actor.id),
      ...buildWorkspace(actor),
    });
  });

  app.post('/api/provider-chat/threads/:threadId/messages', (req: Request, res: Response) => {
    const actor = requireProviderChatActor(req, res);
    if (!actor) return;

    const thread = providerChatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) return res.status(404).json({ error: 'Conversation introuvable.' });
    if (!canAccessThread(actor, thread)) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const body = req.body as {
      content?: string;
      quoteRef?: ProviderChatQuoteRef;
    };

    const rawText = typeof body.content === 'string' ? body.content.trim() : '';
    if (!rawText && !body.quoteRef) {
      return res.status(400).json({ error: 'Le message ne peut pas être vide.' });
    }
    if (rawText.length > 3000) {
      return res.status(400).json({ error: 'Message trop long (max 3 000 caractères).' });
    }

    const senderContact = resolveContactById(actor.id);
    const now = new Date().toISOString();

    const message: ProviderChatMessage = {
      id: `pmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      threadId: thread.id,
      senderId: actor.id,
      senderName: actor.name,
      senderSpace: actor.space,
      senderRoleTitle: senderContact?.roleTitle || actor.role,
      senderAvatarUrl: senderContact?.avatarUrl,
      content: rawText || `Référence dossier partagée : ${body.quoteRef?.quoteNumber || body.quoteRef?.eventTitle || 'Prestation'}`,
      quoteRef: body.quoteRef,
      readByUserIds: [actor.id],
      createdAt: now,
    };

    providerChatMessages.push(message);
    thread.lastMessagePreview = message.content.slice(0, 140);
    thread.lastMessageAt = now;

    const providerView = hydrateThread(thread, thread.providerId);
    const organizerView = hydrateThread(thread, thread.organizerId);

    sendToUserIds([thread.providerId], 'message:created', {
      message,
      thread: providerView,
    });
    sendToUserIds([thread.organizerId], 'message:created', {
      message,
      thread: organizerView,
    });

    return res.status(201).json({
      message,
      thread: hydrateThread(thread, actor.id),
      ...buildWorkspace(actor),
    });
  });

  app.patch('/api/provider-chat/threads/:threadId/read', (req: Request, res: Response) => {
    const actor = requireProviderChatActor(req, res);
    if (!actor) return;

    const thread = providerChatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) return res.status(404).json({ error: 'Conversation introuvable.' });
    if (!canAccessThread(actor, thread)) {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    let changed = false;
    for (const msg of providerChatMessages) {
      if (msg.threadId === thread.id && !msg.readByUserIds.includes(actor.id)) {
        msg.readByUserIds.push(actor.id);
        changed = true;
      }
    }

    if (changed) {
      sendToUserIds([thread.providerId, thread.organizerId], 'thread:read', {
        threadId: thread.id,
        readerId: actor.id,
      });
    }

    return res.json({
      thread: hydrateThread(thread, actor.id),
      ...buildWorkspace(actor),
    });
  });

  registerModulePersistence('providerChat', {
    getState: () => ({
      providerChatThreads,
      providerChatMessages,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.providerChatThreads)) {
        providerChatThreads.splice(0, providerChatThreads.length, ...(data.providerChatThreads as StoredThread[]));
      }
      if (Array.isArray(data.providerChatMessages)) {
        providerChatMessages.splice(
          0,
          providerChatMessages.length,
          ...(data.providerChatMessages as ProviderChatMessage[]),
        );
      }
    },
  });

  return { wss };
}
