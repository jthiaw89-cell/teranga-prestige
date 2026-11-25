import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AuthSpace,
  InstructorChatContact,
  InstructorChatDossierRef,
  InstructorChatMessage,
  InstructorChatThread,
  InstructorChatWorkspacePayload,
} from '../src/types.js';
import { store } from './db.js';
import { registerModulePersistence } from './persistence.js';

export interface InstructorChatActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterInstructorChatDeps {
  getActiveActor: (req: Request) => InstructorChatActor | null;
  resolveActorFromIncoming: (req: IncomingMessage) => InstructorChatActor | null;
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

interface StoredInstructorThread {
  id: string;
  instructorId: string;
  managerId: string;
  managerSpace: AuthSpace;
  trainingRequestId?: string;
  courseId?: string;
  trainingTitle?: string;
  desiredStartDate?: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
}

const instructorChatThreads: StoredInstructorThread[] = [
  {
    id: 'ichat-1',
    instructorId: 'inst-1',
    managerId: 'int-u-2',
    managerSpace: 'intranet',
    trainingRequestId: 'tr-req-1',
    courseId: 'ic-1',
    trainingTitle: 'Formation intra-entreprise Cloud Souverain & PRA (14 participants)',
    desiredStartDate: '2026-12-10',
    lastMessagePreview:
      'Bonjour Fatou, je confirme la disponibilité des 14 environnements de TP dès le 9 décembre.',
    lastMessageAt: '2026-11-20T11:20:00Z',
    createdAt: '2026-11-18T10:30:00Z',
  },
  {
    id: 'ichat-2',
    instructorId: 'inst-1',
    managerId: 'int-u-1',
    managerSpace: 'intranet',
    trainingRequestId: 'tr-req-2',
    trainingTitle: 'Planification Q1 2027 — Parcours Gouvernance & Sécurité SI',
    desiredStartDate: '2026-12-18',
    lastMessagePreview:
      'Merci Cheikh, je prépare le syllabus détaillé et la proposition tarifaire intra-entreprise.',
    lastMessageAt: '2026-11-19T15:10:00Z',
    createdAt: '2026-11-18T15:00:00Z',
  },
  {
    id: 'ichat-3',
    instructorId: 'inst-2',
    managerId: 'int-u-2',
    managerSpace: 'intranet',
    courseId: 'ic-2',
    trainingTitle: 'Audit SYSCOHADA & Clôture Comptable Multi-Devises',
    desiredStartDate: '2026-12-03',
    lastMessagePreview:
      'Les supports PDF annotés et cas pratiques UEMOA sont prêts pour validation pédagogique.',
    lastMessageAt: '2026-11-20T08:45:00Z',
    createdAt: '2026-11-16T09:15:00Z',
  },
];

const instructorChatMessages: InstructorChatMessage[] = [
  {
    id: 'imsg-101',
    threadId: 'ichat-1',
    senderId: 'int-u-2',
    senderName: 'Fatou Binetou Sarr',
    senderSpace: 'intranet',
    senderRoleTitle: 'Responsable Événementiel & Formation',
    senderAvatarUrl: '/src/assets/images/avatar_fatou_1795100807466.jpg',
    content:
      'Bonjour Ibrahima, nous devons valider le programme Cloud Souverain & PRA avant vendredi pour les 14 ingénieurs. Les accès lab sont-ils inclus ?',
    dossierRef: {
      trainingRequestId: 'tr-req-1',
      courseId: 'ic-1',
      reference: 'DEM-FRM-2026-041',
      title: 'Formation intra-entreprise Cloud Souverain & PRA',
      desiredStartDate: '2026-12-10',
      modality: 'HYBRIDE',
      participantsCount: 14,
      amountFcfa: 1850000,
      stageLabel: 'Nouvelle demande',
    },
    readByUserIds: ['int-u-2', 'inst-1'],
    createdAt: '2026-11-20T10:50:00Z',
  },
  {
    id: 'imsg-102',
    threadId: 'ichat-1',
    senderId: 'inst-1',
    senderName: 'Ibrahima Diallo',
    senderSpace: 'instructor',
    senderRoleTitle: 'Formateur Principal Cloud, IA & Systèmes Souverains',
    senderAvatarUrl: '/src/assets/images/avatar_instructor_ibrahima_1795100808153.jpg',
    content:
      'Bonjour Fatou, je confirme la disponibilité des 14 environnements de TP dès le 9 décembre.',
    readByUserIds: ['inst-1'],
    createdAt: '2026-11-20T11:20:00Z',
  },
  {
    id: 'imsg-201',
    threadId: 'ichat-2',
    senderId: 'int-u-1',
    senderName: 'Cheikh Tidiane Fall',
    senderSpace: 'intranet',
    senderRoleTitle: 'Directeur Général · Pôle Formation',
    senderAvatarUrl: '/src/assets/images/avatar_cheikh_1795100807105.jpg',
    content:
      'Ibrahima, pouvez-vous revoir la maquette pédagogique pour inclure un atelier pratique sur la conformité CDP Sénégal ?',
    readByUserIds: ['int-u-1', 'inst-1'],
    createdAt: '2026-11-19T14:20:00Z',
  },
  {
    id: 'imsg-202',
    threadId: 'ichat-2',
    senderId: 'inst-1',
    senderName: 'Ibrahima Diallo',
    senderSpace: 'instructor',
    senderRoleTitle: 'Formateur Principal Cloud, IA & Systèmes Souverains',
    senderAvatarUrl: '/src/assets/images/avatar_instructor_ibrahima_1795100808153.jpg',
    content:
      'Merci Cheikh, je prépare le syllabus détaillé et la proposition tarifaire intra-entreprise.',
    readByUserIds: ['inst-1'],
    createdAt: '2026-11-19T15:10:00Z',
  },
  {
    id: 'imsg-301',
    threadId: 'ichat-3',
    senderId: 'inst-2',
    senderName: 'Ndeye Fatou Mbaye',
    senderSpace: 'instructor',
    senderRoleTitle: 'Experte Cybersécurité & Audit SYSCOHADA',
    senderAvatarUrl: '/src/assets/images/avatar_instructor_ndeye_1795100808407.jpg',
    content:
      'Les supports PDF annotés et cas pratiques UEMOA sont prêts pour validation pédagogique.',
    readByUserIds: ['inst-2'],
    createdAt: '2026-11-20T08:45:00Z',
  },
];

export function registerInstructorChatModule(app: Express, deps: RegisterInstructorChatDeps) {
  const { getActiveActor, resolveActorFromIncoming, addAuditLog } = deps;

  const socketsByUser = new Map<string, Set<WebSocket>>();
  const socketActors = new Map<WebSocket, InstructorChatActor>();
  const wss = new WebSocketServer({ noServer: true });

  function isUserOnline(userId: string): boolean {
    const set = socketsByUser.get(userId);
    return Boolean(set && set.size > 0);
  }

  function resolveContactById(userId: string): InstructorChatContact | null {
    const inst = store.instructorUsers.find((u) => u.id === userId);
    if (inst) {
      return {
        userId: inst.id,
        space: 'instructor',
        name: inst.name,
        email: inst.email,
        roleTitle: inst.specialty,
        organizationName: `Formateur · ${inst.city}`,
        specialty: inst.specialty,
        avatarUrl: inst.avatarUrl,
        presence: isUserOnline(inst.id) ? 'ONLINE' : 'OFFLINE',
      };
    }

    const intr = store.intranetUsers.find((u) => u.id === userId);
    if (intr) {
      return {
        userId: intr.id,
        space: 'intranet',
        name: intr.name,
        email: intr.email,
        roleTitle:
          intr.title ||
          (intr.role === 'OWNER'
            ? 'Directeur Général · Formation'
            : intr.role === 'MANAGER'
            ? 'Responsable Formation'
            : 'Coordinateur Formation'),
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
        roleTitle: 'Direction Financière · Conventions Formation',
        organizationName: acc.organizationName,
        avatarUrl: acc.avatarUrl,
        presence: isUserOnline(acc.id) ? 'ONLINE' : 'OFFLINE',
      };
    }

    return null;
  }

  function getDirectoryForActor(actor: InstructorChatActor): InstructorChatContact[] {
    if (actor.space === 'instructor') {
      // Trainers chat directly with training managers (intranet users)
      return store.intranetUsers
        .filter((u) => u.status !== 'SUSPENDED')
        .map((u) => ({
          userId: u.id,
          space: 'intranet' as const,
          name: u.name,
          email: u.email,
          roleTitle:
            u.title ||
            (u.role === 'OWNER'
              ? 'Direction · Pôle Formation'
              : u.role === 'MANAGER'
              ? 'Responsable Formations'
              : 'Coordinateur Formation'),
          organizationName: u.organizationName,
          avatarUrl: u.avatarUrl,
          presence: isUserOnline(u.id) ? 'ONLINE' : 'OFFLINE',
        }));
    }

    // Training managers (intranet / accounting) chat directly with active trainers
    return store.instructorUsers
      .filter((u) => u.status !== 'SUSPENDED')
      .map((u) => ({
        userId: u.id,
        space: 'instructor' as const,
        name: u.name,
        email: u.email,
        roleTitle: u.specialty,
        organizationName: `Formateur · ${u.city}`,
        specialty: u.specialty,
        avatarUrl: u.avatarUrl,
        presence: isUserOnline(u.id) ? 'ONLINE' : 'OFFLINE',
      }));
  }

  function canAccessThread(actor: InstructorChatActor, t: StoredInstructorThread): boolean {
    return t.instructorId === actor.id || t.managerId === actor.id;
  }

  function hydrateThread(t: StoredInstructorThread, viewerId: string): InstructorChatThread {
    const inst = resolveContactById(t.instructorId);
    const instRaw = store.instructorUsers.find((u) => u.id === t.instructorId);
    const mgr = resolveContactById(t.managerId);
    const unreadCount = instructorChatMessages.filter(
      (m) => m.threadId === t.id && m.senderId !== viewerId && !m.readByUserIds.includes(viewerId),
    ).length;

    return {
      id: t.id,
      instructorId: t.instructorId,
      instructorName: inst?.name || 'Formateur',
      instructorSpecialty: instRaw?.specialty || inst?.roleTitle || 'Formateur Certifié',
      instructorCity: instRaw?.city || 'Dakar',
      instructorAvatarUrl: inst?.avatarUrl,
      managerId: t.managerId,
      managerName: mgr?.name || 'Responsable Formation',
      managerOrg: mgr?.organizationName || 'Teranga Prestige',
      managerRoleTitle: mgr?.roleTitle || 'Responsable Formation',
      managerAvatarUrl: mgr?.avatarUrl,
      trainingRequestId: t.trainingRequestId,
      courseId: t.courseId,
      trainingTitle: t.trainingTitle,
      desiredStartDate: t.desiredStartDate,
      lastMessagePreview: t.lastMessagePreview,
      lastMessageAt: t.lastMessageAt,
      unreadCount,
      createdAt: t.createdAt,
    };
  }

  function buildWorkspace(actor: InstructorChatActor): InstructorChatWorkspacePayload {
    const currentUser = resolveContactById(actor.id) || {
      userId: actor.id,
      space: actor.space,
      name: actor.name,
      email: actor.email,
      roleTitle: actor.role,
      organizationName: actor.organizationName,
      presence: 'ONLINE',
    };

    const visibleStored = instructorChatThreads
      .filter((t) => canAccessThread(actor, t))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

    const threads = visibleStored.map((t) => hydrateThread(t, actor.id));
    const visibleIds = new Set(threads.map((t) => t.id));
    const messages = instructorChatMessages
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
      ws.close(4001, 'Authentification formateur ou responsable requise');
      return;
    }
    if (actor.space === 'superadmin' || !['instructor', 'intranet', 'accounting'].includes(actor.space)) {
      ws.close(4003, 'Accès messagerie formateurs interdit au Superadmin');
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
          const thread = instructorChatThreads.find((t) => t.id === threadId);
          if (!thread || !canAccessThread(actor, thread)) return;
          const targetId = actor.id === thread.instructorId ? thread.managerId : thread.instructorId;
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

  function requireChatActor(req: Request, res: Response): InstructorChatActor | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification formateur ou responsable formation requise.' });
      return null;
    }
    if (actor.space === 'superadmin' || !['instructor', 'intranet', 'accounting'].includes(actor.space)) {
      res.status(403).json({ error: 'Accès interdit au Superadmin : échanges formateurs isolés.' });
      return null;
    }
    return actor;
  }

  app.get('/api/instructor-chat/overview', (req: Request, res: Response) => {
    const actor = requireChatActor(req, res);
    if (!actor) return;
    return res.json(buildWorkspace(actor));
  });

  app.post('/api/instructor-chat/threads', (req: Request, res: Response) => {
    const actor = requireChatActor(req, res);
    if (!actor) return;

    const body = req.body as {
      targetUserId?: string;
      trainingRequestId?: string;
      courseId?: string;
      trainingTitle?: string;
      desiredStartDate?: string;
    };

    let instructorId = '';
    let managerId = '';
    let managerSpace: AuthSpace = 'intranet';

    const linkedReq = body.trainingRequestId
      ? store.trainingRequests.find((r) => r.id === body.trainingRequestId)
      : undefined;

    if (actor.space === 'instructor') {
      instructorId = actor.id;
      managerId = body.targetUserId?.trim() || linkedReq?.requesterUserId || 'int-u-2';
      const mgrContact = resolveContactById(managerId);
      if (!mgrContact || mgrContact.space === 'instructor') {
        return res.status(400).json({ error: 'Responsable formation destinataire introuvable.' });
      }
      managerSpace = mgrContact.space;
    } else {
      managerId = actor.id;
      managerSpace = actor.space;
      instructorId = body.targetUserId?.trim() || linkedReq?.instructorId || '';
      const instContact = resolveContactById(instructorId);
      if (!instContact || instContact.space !== 'instructor') {
        return res.status(400).json({ error: 'Formateur destinataire introuvable.' });
      }
    }

    let existing = body.trainingRequestId
      ? instructorChatThreads.find(
          (t) =>
            t.instructorId === instructorId &&
            t.managerId === managerId &&
            t.trainingRequestId === body.trainingRequestId,
        )
      : undefined;

    if (!existing && !body.trainingRequestId) {
      existing = instructorChatThreads.find(
        (t) => t.instructorId === instructorId && t.managerId === managerId,
      );
    }

    if (existing) {
      return res.status(200).json({
        thread: hydrateThread(existing, actor.id),
        ...buildWorkspace(actor),
      });
    }

    const course = body.courseId
      ? store.instructorCourses.find((c) => c.id === body.courseId)
      : linkedReq?.courseId
      ? store.instructorCourses.find((c) => c.id === linkedReq.courseId)
      : undefined;

    const now = new Date().toISOString();
    const created: StoredInstructorThread = {
      id: `ichat-${Date.now()}`,
      instructorId,
      managerId,
      managerSpace,
      trainingRequestId: linkedReq?.id || body.trainingRequestId,
      courseId: course?.id || linkedReq?.courseId,
      trainingTitle:
        body.trainingTitle?.trim().slice(0, 140) ||
        linkedReq?.title ||
        course?.title ||
        'Coordination Pédagogique & Formation',
      desiredStartDate: body.desiredStartDate || linkedReq?.desiredStartDate || course?.nextSessionDate,
      lastMessagePreview: 'Nouvelle discussion ouverte',
      lastMessageAt: now,
      createdAt: now,
    };

    instructorChatThreads.unshift(created);

    sendToUserIds([instructorId], 'thread:created', {
      thread: hydrateThread(created, instructorId),
    });
    sendToUserIds([managerId], 'thread:created', {
      thread: hydrateThread(created, managerId),
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'INSTRUCTOR_CHAT_THREAD_CREATED',
      target: created.id,
      details: `Conversation directe ouverte entre formateur ${instructorId} et responsable ${managerId}.`,
      severity: 'INFO',
    });

    return res.status(201).json({
      thread: hydrateThread(created, actor.id),
      ...buildWorkspace(actor),
    });
  });

  app.post('/api/instructor-chat/threads/:threadId/messages', (req: Request, res: Response) => {
    const actor = requireChatActor(req, res);
    if (!actor) return;

    const thread = instructorChatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) return res.status(404).json({ error: 'Conversation introuvable.' });
    if (!canAccessThread(actor, thread)) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const body = req.body as {
      content?: string;
      dossierRef?: InstructorChatDossierRef;
    };

    const rawText = typeof body.content === 'string' ? body.content.trim() : '';
    if (!rawText && !body.dossierRef) {
      return res.status(400).json({ error: 'Le message ne peut pas être vide.' });
    }
    if (rawText.length > 3000) {
      return res.status(400).json({ error: 'Message trop long (max 3 000 caractères).' });
    }

    const senderContact = resolveContactById(actor.id);
    const now = new Date().toISOString();

    const sanitizedRef: InstructorChatDossierRef | undefined = body.dossierRef
      ? {
          trainingRequestId: body.dossierRef.trainingRequestId?.slice(0, 64),
          courseId: body.dossierRef.courseId?.slice(0, 64),
          reference: body.dossierRef.reference?.slice(0, 64),
          title: body.dossierRef.title?.slice(0, 140),
          desiredStartDate: body.dossierRef.desiredStartDate?.slice(0, 32),
          modality: body.dossierRef.modality,
          participantsCount:
            typeof body.dossierRef.participantsCount === 'number'
              ? body.dossierRef.participantsCount
              : undefined,
          amountFcfa:
            typeof body.dossierRef.amountFcfa === 'number'
              ? body.dossierRef.amountFcfa
              : undefined,
          stageLabel: body.dossierRef.stageLabel?.slice(0, 64),
        }
      : undefined;

    const message: InstructorChatMessage = {
      id: `imsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      threadId: thread.id,
      senderId: actor.id,
      senderName: actor.name,
      senderSpace: actor.space,
      senderRoleTitle: senderContact?.roleTitle || actor.role,
      senderAvatarUrl: senderContact?.avatarUrl,
      content:
        rawText ||
        `Dossier partagé : ${sanitizedRef?.reference || sanitizedRef?.title || 'Formation'}`,
      dossierRef: sanitizedRef,
      readByUserIds: [actor.id],
      createdAt: now,
    };

    instructorChatMessages.push(message);
    thread.lastMessagePreview = message.content.slice(0, 140);
    thread.lastMessageAt = now;

    sendToUserIds([thread.instructorId], 'message:created', {
      message,
      thread: hydrateThread(thread, thread.instructorId),
    });
    sendToUserIds([thread.managerId], 'message:created', {
      message,
      thread: hydrateThread(thread, thread.managerId),
    });

    return res.status(201).json({
      message,
      thread: hydrateThread(thread, actor.id),
      ...buildWorkspace(actor),
    });
  });

  app.patch('/api/instructor-chat/threads/:threadId/read', (req: Request, res: Response) => {
    const actor = requireChatActor(req, res);
    if (!actor) return;

    const thread = instructorChatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) return res.status(404).json({ error: 'Conversation introuvable.' });
    if (!canAccessThread(actor, thread)) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    let changed = false;
    for (const msg of instructorChatMessages) {
      if (msg.threadId === thread.id && !msg.readByUserIds.includes(actor.id)) {
        msg.readByUserIds.push(actor.id);
        changed = true;
      }
    }

    if (changed) {
      sendToUserIds([thread.instructorId, thread.managerId], 'thread:read', {
        threadId: thread.id,
        readerId: actor.id,
      });
    }

    return res.json({
      thread: hydrateThread(thread, actor.id),
      ...buildWorkspace(actor),
    });
  });

  registerModulePersistence('instructorChat', {
    getState: () => ({
      instructorChatThreads,
      instructorChatMessages,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.instructorChatThreads)) {
        instructorChatThreads.splice(
          0,
          instructorChatThreads.length,
          ...(data.instructorChatThreads as StoredInstructorThread[]),
        );
      }
      if (Array.isArray(data.instructorChatMessages)) {
        instructorChatMessages.splice(
          0,
          instructorChatMessages.length,
          ...(data.instructorChatMessages as InstructorChatMessage[]),
        );
      }
    },
  });

  return { wss };
}
