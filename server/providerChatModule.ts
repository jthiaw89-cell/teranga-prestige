import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AuthSpace,
  ChatFileAttachment,
  ProviderChatContact,
  ProviderChatMessage,
  ProviderChatQuoteRef,
  ProviderChatThread,
  ProviderChatWorkspacePayload,
} from '../src/types.js';
import { formatAttachmentsPreview, sanitizeChatAttachments } from './chatAttachmentUtils.js';
import { findOrgManagerUserId, resolveActiveOrgAndManager, store } from './db.js';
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

const providerChatThreads: StoredThread[] = [];

const providerChatMessages: ProviderChatMessage[] = [];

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
      const fallbackOrg = resolveActiveOrgAndManager(linkedRequest?.requesterOrgId);
      organizerId =
        body.targetUserId?.trim() ||
        linkedRequest?.requesterUserId ||
        (fallbackOrg ? findOrgManagerUserId(fallbackOrg.organizationId) || fallbackOrg.managerUserId : '');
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
      attachments?: ChatFileAttachment[];
    };

    const rawText = typeof body.content === 'string' ? body.content.trim() : '';
    const cleanAttachments = sanitizeChatAttachments(body.attachments);
    if (!rawText && !body.quoteRef && cleanAttachments.length === 0) {
      return res.status(400).json({ error: 'Le message ou une pièce jointe est requis.' });
    }
    if (rawText.length > 3000) {
      return res.status(400).json({ error: 'Message trop long (max 3 000 caractères).' });
    }

    const senderContact = resolveContactById(actor.id);
    const now = new Date().toISOString();

    const fallbackContent = body.quoteRef
      ? `Référence dossier partagée : ${body.quoteRef?.quoteNumber || body.quoteRef?.eventTitle || 'Prestation'}`
      : formatAttachmentsPreview(cleanAttachments);

    const message: ProviderChatMessage = {
      id: `pmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      threadId: thread.id,
      senderId: actor.id,
      senderName: actor.name,
      senderSpace: actor.space,
      senderRoleTitle: senderContact?.roleTitle || actor.role,
      senderAvatarUrl: senderContact?.avatarUrl,
      content: rawText || fallbackContent,
      quoteRef: body.quoteRef,
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      readByUserIds: [actor.id],
      createdAt: now,
    };

    providerChatMessages.push(message);
    thread.lastMessagePreview = (
      rawText ||
      (cleanAttachments.length > 0 ? `📎 ${cleanAttachments[0].filename}` : message.content)
    ).slice(0, 140);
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
