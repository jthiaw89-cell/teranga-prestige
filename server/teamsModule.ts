import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AuthSpace,
  ChatFileAttachment,
  TeamsCollabDoc,
  TeamsConversationKind,
  TeamsConversationRecord,
  TeamsDocCategory,
  TeamsFileCategory,
  TeamsHomeworkStatus,
  TeamsMeetingMode,
  TeamsMeetingRecord,
  TeamsMessageAttachment,
  TeamsMessageRecord,
  TeamsParticipantCallMediaState,
  TeamsParticipantSummary,
  TeamsPresenceStatus,
  TeamsSharedFile,
  TeamsWorkspacePayload,
} from '../src/types.js';
import { formatAttachmentsPreview, sanitizeChatAttachments } from './chatAttachmentUtils.js';
import { resolveActiveOrgAndManager, store } from './db.js';
import { registerModulePersistence } from './persistence.js';

export interface TeamsActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterTeamsDeps {
  server?: http.Server;
  getActiveActor: (req: Request) => TeamsActor | null;
  resolveActorFromIncoming: (req: IncomingMessage) => TeamsActor | null;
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

// --- Authoritative Server State ---

const teamsConversations: TeamsConversationRecord[] = [];

const teamsMessages: TeamsMessageRecord[] = [];

const teamsMeetings: TeamsMeetingRecord[] = [];

const teamsCollabDocs: TeamsCollabDoc[] = [];

const teamsSharedFiles: TeamsSharedFile[] = [];

export function registerTeamsModule(app: Express, deps: RegisterTeamsDeps): { wss: WebSocketServer } {
  const { server, getActiveActor, resolveActorFromIncoming, addAuditLog } = deps;

  // WebSocket client registry & presence tracking
  const socketsByUser = new Map<string, Set<WebSocket>>();
  const socketMeta = new WeakMap<WebSocket, { actor: TeamsActor; openDocId?: string; activeMeetingId?: string }>();
  const customPresence = new Map<string, TeamsPresenceStatus>();

  function getDirectoryParticipants(actor?: TeamsActor): TeamsParticipantSummary[] {
    const getLivePresence = (userId: string): TeamsPresenceStatus => {
      const manual = customPresence.get(userId);
      if (manual) return manual;
      const inMeeting = teamsMeetings.some(
        (m) => m.status === 'EN_COURS' && m.activeParticipantIds.includes(userId),
      );
      if (inMeeting) return 'IN_MEETING';
      if ((socketsByUser.get(userId)?.size || 0) > 0) return 'ONLINE';
      return 'OFFLINE';
    };

    const all: TeamsParticipantSummary[] = [
      ...store.intranetUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        space: 'intranet' as const,
        title: u.title,
        organizationName: u.organizationName,
        avatarUrl: u.avatarUrl,
        presence: getLivePresence(u.id),
      })),
      ...store.accountingUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        space: 'accounting' as const,
        title: u.role === 'ACCOUNTANT' ? 'Directeur Financier' : 'Direction / Audit',
        organizationName: u.organizationName,
        avatarUrl: u.avatarUrl,
        presence: getLivePresence(u.id),
      })),
      ...store.instructorUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        role: 'INSTRUCTOR',
        space: 'instructor' as const,
        title: u.specialty,
        organizationName: `Formateur · ${u.city}`,
        avatarUrl: u.avatarUrl,
        presence: getLivePresence(u.id),
      })),
      ...store.learnerUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        role: 'LEARNER',
        space: 'learner' as const,
        title: u.jobTitle,
        organizationName: u.companyName,
        avatarUrl: u.avatarUrl,
        presence: getLivePresence(u.id),
      })),
      ...store.providerUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        role: 'PROVIDER',
        space: 'provider' as const,
        title: u.roleTitle,
        organizationName: u.companyName,
        avatarUrl: u.avatarUrl,
        presence: getLivePresence(u.id),
      })),
    ];

    if (!actor) return all;

    return all.filter((p) => {
      if (p.userId === actor.id) return true;
      if (actor.space === 'learner' || actor.space === 'instructor') {
        return (
          p.space === 'instructor' ||
          p.space === 'learner' ||
          (p.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(p.role))
        );
      }
      if (actor.space === 'provider') {
        return (
          p.space === 'provider' ||
          (p.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(p.role))
        );
      }
      if (actor.space === 'accounting') {
        if (actor.role === 'READ_ONLY') {
          return (
            p.space === 'accounting' ||
            (p.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(p.role))
          );
        }
        return (
          p.space === 'intranet' ||
          p.space === 'accounting' ||
          p.space === 'instructor' ||
          p.space === 'provider'
        );
      }
      if (actor.space === 'intranet') {
        if (['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) {
          return true;
        }
        // EMPLOYEE: internal staff + partners only (not external learners)
        return p.space === 'intranet' || p.space === 'accounting';
      }
      return false;
    });
  }

  function syncChannelsFromIntranetStore(): void {
    for (const ch of store.intranetChannels) {
      if (!teamsConversations.some((c) => c.id === ch.id)) {
        teamsConversations.push({
          id: ch.id,
          kind: 'CHANNEL',
          name: ch.name,
          slug: ch.slug,
          topic: ch.description,
          organizationId: ch.organizationId,
          isPrivate: ch.isPrivate,
          memberIds: [...ch.memberIds],
          createdByUserId: ch.memberIds[0] || resolveActiveOrgAndManager(ch.organizationId)?.managerUserId || '',
          createdByName: 'Organisation',
        });
      }
    }
    for (const m of store.intranetMessages) {
      if (!teamsMessages.some((tm) => tm.id === m.id)) {
        teamsMessages.push({
          id: m.id,
          conversationId: m.channelId,
          senderId: m.senderId,
          senderName: m.senderName,
          senderRole: m.senderRole,
          content: m.content,
          attachment: m.attachment,
          reactions: [],
          createdAt: m.createdAt,
        });
      }
    }
  }

  function canAccessConversation(actor: TeamsActor, conv: TeamsConversationRecord): boolean {
    if (actor.space === 'superadmin') return false;
    if (actor.space === 'accounting' && actor.role === 'READ_ONLY') return false;
    if (conv.memberIds.includes(actor.id)) return true;
    if (conv.kind === 'DM' || conv.kind === 'GROUP') return false;
    if (!conv.isPrivate) {
      if (conv.kind === 'FORMATION') {
        return (
          actor.space === 'learner' ||
          actor.space === 'instructor' ||
          (actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role))
        );
      }
      if (actor.space === 'intranet' && conv.organizationId === actor.organizationId) return true;
      if (
        actor.space === 'accounting' &&
        ['OWNER', 'ACCOUNTANT'].includes(actor.role) &&
        conv.organizationId === actor.organizationId
      ) {
        return true;
      }
    }
    return false;
  }

  function broadcastToUsers(userIds: string[] | 'ALL', eventType: string, payload: unknown, excludeUserId?: string): void {
    const serialized = JSON.stringify({ type: eventType, payload, timestamp: new Date().toISOString() });
    const targetIds = userIds === 'ALL' ? Array.from(socketsByUser.keys()) : userIds;
    for (const uid of targetIds) {
      if (excludeUserId && uid === excludeUserId) continue;
      const set = socketsByUser.get(uid);
      if (!set) continue;
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(serialized);
        }
      }
    }
  }

  function broadcastToConversation(conv: TeamsConversationRecord, eventType: string, payload: unknown, excludeUserId?: string): void {
    if (!conv.isPrivate && (conv.kind === 'FORMATION' || conv.kind === 'CHANNEL' || conv.kind === 'PROJECT' || conv.kind === 'ONBOARDING')) {
      const allConnectedUsers = Array.from(socketsByUser.keys());
      const authorized = allConnectedUsers.filter((uid) => {
        const set = socketsByUser.get(uid);
        if (!set || set.size === 0) return false;
        const firstWs = set.values().next().value as WebSocket | undefined;
        const meta = firstWs ? socketMeta.get(firstWs) : undefined;
        return meta ? canAccessConversation(meta.actor, conv) : conv.memberIds.includes(uid);
      });
      broadcastToUsers(authorized, eventType, payload, excludeUserId);
      return;
    }
    broadcastToUsers(conv.memberIds, eventType, payload, excludeUserId);
  }

  // --- WebSocket Server on /ws/teams (routed via central httpServer upgrade dispatcher) ---
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const actor = resolveActorFromIncoming(req);
    if (!actor) {
      ws.close(4001, 'Authentification requise');
      return;
    }
    if (actor.space === 'superadmin') {
      ws.close(4003, 'Accès Teams interdit au Superadmin');
      return;
    }
    if (actor.space === 'accounting' && actor.role === 'READ_ONLY') {
      ws.close(4003, 'Accès Teams interdit au profil Lecture seule');
      return;
    }

    let userSet = socketsByUser.get(actor.id);
    if (!userSet) {
      userSet = new Set();
      socketsByUser.set(actor.id, userSet);
    }
    userSet.add(ws);
    socketMeta.set(ws, { actor });

    ws.send(
      JSON.stringify({
        type: 'teams:connected',
        payload: { userId: actor.id, name: actor.name },
      }),
    );

    broadcastToUsers('ALL', 'presence:update', {
      userId: actor.id,
      presence: customPresence.get(actor.id) || 'ONLINE',
    });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as { type?: string; payload?: Record<string, unknown> };
        const p = parsed.payload || {};

        if (parsed.type === 'typing:update') {
          const conversationId = String(p.conversationId || '');
          const conv = teamsConversations.find((c) => c.id === conversationId);
          if (conv && canAccessConversation(actor, conv)) {
            broadcastToConversation(
              conv,
              'typing:update',
              {
                conversationId,
                userId: actor.id,
                userName: actor.name,
                isTyping: Boolean(p.isTyping),
              },
              actor.id,
            );
          }
        } else if (parsed.type === 'presence:set') {
          const next = p.presence as TeamsPresenceStatus;
          if (['ONLINE', 'IN_MEETING', 'BUSY', 'OFFLINE'].includes(next)) {
            customPresence.set(actor.id, next);
            broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: next });
          }
        } else if (parsed.type === 'doc:update') {
          const docId = String(p.docId || '');
          const doc = teamsCollabDocs.find((d) => d.id === docId);
          if (!doc) return;
          const conv = teamsConversations.find((c) => c.id === doc.conversationId);
          if (!conv || !canAccessConversation(actor, conv)) return;

          if (typeof p.content === 'string') {
            doc.content = p.content;
            doc.lastEditedByUserId = actor.id;
            doc.lastEditedByName = actor.name;
            doc.updatedAt = new Date().toISOString();
          }
          if (!doc.activeEditorNames.includes(actor.name)) {
            doc.activeEditorNames.push(actor.name);
          }
          const meta = socketMeta.get(ws);
          if (meta) meta.openDocId = docId;

          broadcastToConversation(
            conv,
            'doc:updated',
            { doc, editorUserId: actor.id },
            actor.id,
          );
        } else if (parsed.type === 'doc:leave') {
          const docId = String(p.docId || '');
          const doc = teamsCollabDocs.find((d) => d.id === docId);
          if (doc) {
            doc.activeEditorNames = doc.activeEditorNames.filter((n) => n !== actor.name);
            const conv = teamsConversations.find((c) => c.id === doc.conversationId);
            if (conv) {
              broadcastToConversation(conv, 'doc:updated', { doc, editorUserId: actor.id });
            }
          }
        } else if (parsed.type === 'rtc:signal') {
          const meetingId = String(p.meetingId || '');
          const targetUserId = p.targetUserId ? String(p.targetUserId) : undefined;
          const signalType = String(p.signalType || '');
          const meeting = teamsMeetings.find((m) => m.id === meetingId);
          if (!meeting) return;
          const conv = teamsConversations.find((c) => c.id === meeting.conversationId);
          if (!conv || !canAccessConversation(actor, conv)) return;

          const meta = socketMeta.get(ws);
          const nowIso = new Date().toISOString();

          if (signalType === 'join-call') {
            if (meta) meta.activeMeetingId = meetingId;
            if (meeting.status === 'PLANIFIEE') {
              meeting.status = 'EN_COURS';
              if (!meeting.startedAt) meeting.startedAt = nowIso;
            }
            if (!meeting.activeParticipantIds.includes(actor.id)) {
              meeting.activeParticipantIds.push(actor.id);
              meeting.activeParticipantNames.push(actor.name);
            }
            if (!meeting.participantStates) meeting.participantStates = {};
            const incomingState = (p.data as Partial<TeamsParticipantCallMediaState> | undefined) || {};
            meeting.participantStates[actor.id] = {
              micEnabled: incomingState.micEnabled ?? true,
              camEnabled: incomingState.camEnabled ?? meeting.mode !== 'AUDIO',
              screenEnabled: Boolean(incomingState.screenEnabled),
              audioOnly: Boolean(incomingState.audioOnly),
              joinedAt: meeting.participantStates[actor.id]?.joinedAt || nowIso,
            };
            customPresence.set(actor.id, 'IN_MEETING');
            broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'IN_MEETING' });

            // Send authoritative active peer list back to the joining socket
            ws.send(
              JSON.stringify({
                type: 'rtc:peers',
                payload: {
                  meetingId,
                  peerIds: meeting.activeParticipantIds.filter((id) => id !== actor.id),
                  participantStates: meeting.participantStates,
                },
              }),
            );
            broadcastToConversation(conv, 'meeting:updated', { meeting });
          } else if (signalType === 'leave-call') {
            if (meta && meta.activeMeetingId === meetingId) {
              meta.activeMeetingId = undefined;
            }
          } else if (signalType === 'media-state' && p.data && typeof p.data === 'object') {
            if (!meeting.participantStates) meeting.participantStates = {};
            const prev = meeting.participantStates[actor.id] || {
              micEnabled: true,
              camEnabled: meeting.mode !== 'AUDIO',
              screenEnabled: false,
              joinedAt: nowIso,
            };
            const st = p.data as Partial<TeamsParticipantCallMediaState>;
            meeting.participantStates[actor.id] = {
              micEnabled: typeof st.micEnabled === 'boolean' ? st.micEnabled : prev.micEnabled,
              camEnabled: typeof st.camEnabled === 'boolean' ? st.camEnabled : prev.camEnabled,
              screenEnabled: typeof st.screenEnabled === 'boolean' ? st.screenEnabled : prev.screenEnabled,
              audioOnly: typeof st.audioOnly === 'boolean' ? st.audioOnly : prev.audioOnly,
              joinedAt: prev.joinedAt,
            };
          }

          const signalPayload = {
            meetingId,
            conversationId: meeting.conversationId,
            fromUserId: actor.id,
            fromUserName: actor.name,
            signalType,
            data: p.data,
          };

          if (targetUserId) {
            broadcastToUsers([targetUserId], 'rtc:signal', signalPayload);
          } else {
            broadcastToConversation(conv, 'rtc:signal', signalPayload, actor.id);
          }
        } else if (parsed.type === 'call:decline') {
          const meetingId = String(p.meetingId || '');
          const meeting = teamsMeetings.find((m) => m.id === meetingId);
          if (!meeting) return;
          const conv = teamsConversations.find((c) => c.id === meeting.conversationId);
          if (!conv || !canAccessConversation(actor, conv)) return;

          if (!meeting.declinedUserIds) meeting.declinedUserIds = [];
          if (!meeting.declinedUserIds.includes(actor.id)) {
            meeting.declinedUserIds.push(actor.id);
          }
          broadcastToConversation(
            conv,
            'call:declined',
            {
              meetingId,
              conversationId: conv.id,
              userId: actor.id,
              userName: actor.name,
            },
            actor.id,
          );
          broadcastToConversation(conv, 'meeting:updated', { meeting });
        }
      } catch {
        // ignore malformed frame
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (meta?.openDocId) {
        const doc = teamsCollabDocs.find((d) => d.id === meta.openDocId);
        if (doc) {
          doc.activeEditorNames = doc.activeEditorNames.filter((n) => n !== actor.name);
          const conv = teamsConversations.find((c) => c.id === doc.conversationId);
          if (conv) broadcastToConversation(conv, 'doc:updated', { doc });
        }
      }
      const set = socketsByUser.get(actor.id);
      if (set) {
        set.delete(ws);
        // Check if another socket of the same user still holds activeMeetingId
        const otherSocketInSameMeeting =
          meta?.activeMeetingId &&
          Array.from(set).some((otherWs) => socketMeta.get(otherWs)?.activeMeetingId === meta.activeMeetingId);

        if (meta?.activeMeetingId && !otherSocketInSameMeeting) {
          const mtg = teamsMeetings.find((m) => m.id === meta.activeMeetingId);
          if (mtg && mtg.activeParticipantIds.includes(actor.id)) {
            mtg.activeParticipantIds = mtg.activeParticipantIds.filter((id) => id !== actor.id);
            mtg.activeParticipantNames = mtg.activeParticipantNames.filter((n) => n !== actor.name);
            if (mtg.participantStates) delete mtg.participantStates[actor.id];
            if (mtg.screenSharingUserId === actor.id) {
              mtg.screenSharingUserId = undefined;
              mtg.screenSharingUserName = undefined;
            }
            const conv = teamsConversations.find((c) => c.id === mtg.conversationId);
            if (conv) {
              broadcastToConversation(
                conv,
                'rtc:signal',
                {
                  meetingId: mtg.id,
                  conversationId: mtg.conversationId,
                  fromUserId: actor.id,
                  fromUserName: actor.name,
                  signalType: 'leave-call',
                },
                actor.id,
              );
              broadcastToConversation(conv, 'meeting:updated', { meeting: mtg });
            }
            if (customPresence.get(actor.id) === 'IN_MEETING') {
              customPresence.set(actor.id, 'ONLINE');
              broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'ONLINE' });
            }
          }
        }

        if (set.size === 0) {
          socketsByUser.delete(actor.id);
          // Clean up any stale meeting memberships for fully disconnected user
          for (const mtg of teamsMeetings) {
            if (mtg.status === 'EN_COURS' && mtg.activeParticipantIds.includes(actor.id)) {
              mtg.activeParticipantIds = mtg.activeParticipantIds.filter((id) => id !== actor.id);
              mtg.activeParticipantNames = mtg.activeParticipantNames.filter((n) => n !== actor.name);
              if (mtg.participantStates) delete mtg.participantStates[actor.id];
              if (mtg.screenSharingUserId === actor.id) {
                mtg.screenSharingUserId = undefined;
                mtg.screenSharingUserName = undefined;
              }
              const conv = teamsConversations.find((c) => c.id === mtg.conversationId);
              if (conv) {
                broadcastToConversation(
                  conv,
                  'rtc:signal',
                  {
                    meetingId: mtg.id,
                    conversationId: mtg.conversationId,
                    fromUserId: actor.id,
                    fromUserName: actor.name,
                    signalType: 'leave-call',
                  },
                  actor.id,
                );
                broadcastToConversation(conv, 'meeting:updated', { meeting: mtg });
              }
            }
          }
          broadcastToUsers('ALL', 'presence:update', {
            userId: actor.id,
            presence: customPresence.get(actor.id) === 'IN_MEETING' ? 'OFFLINE' : customPresence.get(actor.id) || 'OFFLINE',
          });
        }
      }
    });
  });

  function buildTeamsWorkspace(actor: TeamsActor): TeamsWorkspacePayload {
    syncChannelsFromIntranetStore();

    const directory = getDirectoryParticipants(actor);
    const currentUser: TeamsParticipantSummary = directory.find((d) => d.userId === actor.id) || {
      userId: actor.id,
      name: actor.name,
      email: actor.email,
      role: actor.role,
      space: actor.space,
      title: actor.role,
      organizationName: actor.organizationName,
      presence: 'ONLINE',
    };

    const visibleConversations = teamsConversations.filter((c) => canAccessConversation(actor, c));
    const visibleConvIds = new Set(visibleConversations.map((c) => c.id));

    const visibleMessages = teamsMessages.filter((m) => visibleConvIds.has(m.conversationId));
    const visibleMeetings = teamsMeetings.filter((m) => visibleConvIds.has(m.conversationId));
    const visibleDocs = teamsCollabDocs.filter((d) => visibleConvIds.has(d.conversationId));
    const visibleFiles = teamsSharedFiles.filter((f) => visibleConvIds.has(f.conversationId));

    return {
      currentUser,
      conversations: visibleConversations,
      messages: visibleMessages,
      meetings: visibleMeetings,
      collabDocs: visibleDocs,
      sharedFiles: visibleFiles,
      directory,
      stats: {
        conversationsCount: visibleConversations.length,
        unreadTotal: visibleConversations.reduce((s, c) => s + (c.unreadCount || 0), 0),
        liveMeetingsCount: visibleMeetings.filter((m) => m.status === 'EN_COURS').length,
        collabDocsCount: visibleDocs.length,
        sharedFilesCount: visibleFiles.length,
        onlineUsersCount: directory.filter((d) => d.presence === 'ONLINE' || d.presence === 'IN_MEETING').length,
      },
    };
  }

  // --- REST API Routes ---

  function requireTeamsActor(req: Request, res: Response): TeamsActor | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (actor.space === 'superadmin') {
      res.status(403).json({ error: 'Accès interdit au Superadmin : espace Teams & Réunions isolé.' });
      return null;
    }
    if (actor.space === 'accounting' && actor.role === 'READ_ONLY') {
      res.status(403).json({ error: 'Accès Teams non autorisé pour le profil Audit / Lecture seule.' });
      return null;
    }
    return actor;
  }

  app.get('/api/teams/workspace', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;
    return res.json(buildTeamsWorkspace(actor));
  });

  app.post('/api/teams/conversations', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as {
      kind?: TeamsConversationKind;
      name?: string;
      topic?: string;
      isPrivate?: boolean;
      memberIds?: string[];
      linkedCourseTitle?: string;
      linkedProjectCode?: string;
    };

    const kind: TeamsConversationKind = body.kind || 'CHANNEL';
    const rawMembers = Array.isArray(body.memberIds) ? body.memberIds.filter(Boolean) : [];
    const uniqueMembers = Array.from(new Set([actor.id, ...rawMembers]));

    // Enforce conversation kind permissions by space & role
    const allowedKindsByActor = (): TeamsConversationKind[] => {
      if (actor.space === 'learner' || actor.space === 'provider') return ['DM', 'GROUP'];
      if (actor.space === 'instructor') return ['DM', 'GROUP', 'FORMATION'];
      if (actor.space === 'intranet' && actor.role === 'EMPLOYEE') return ['DM', 'GROUP', 'PROJECT'];
      return ['DM', 'GROUP', 'CHANNEL', 'PROJECT', 'ONBOARDING', 'FORMATION'];
    };
    if (!allowedKindsByActor().includes(kind)) {
      return res.status(403).json({
        error: `Création de canal de type « ${kind} » non autorisée pour votre rôle.`,
      });
    }

    const dir = getDirectoryParticipants(actor);
    const allowedIds = new Set(dir.map((d) => d.userId));
    const unauthorizedMember = uniqueMembers.find((uid) => !allowedIds.has(uid));
    if (unauthorizedMember) {
      return res.status(403).json({
        error: 'Un ou plusieurs destinataires ne font pas partie de votre annuaire autorisé.',
      });
    }

    // Reuse existing 1-to-1 DM if already created
    if (kind === 'DM' && uniqueMembers.length === 2) {
      const existingDm = teamsConversations.find(
        (c) =>
          c.kind === 'DM' &&
          c.memberIds.length === 2 &&
          uniqueMembers.every((uid) => c.memberIds.includes(uid)),
      );
      if (existingDm) {
        return res.status(200).json({ conversation: existingDm, ...buildTeamsWorkspace(actor) });
      }
    }

    let resolvedName = body.name?.trim() || '';
    if (kind === 'DM' && !resolvedName) {
      const otherId = uniqueMembers.find((uid) => uid !== actor.id);
      const other = dir.find((d) => d.userId === otherId);
      resolvedName = other ? `${actor.name} ↔ ${other.name}` : 'Discussion privée';
    } else if (kind === 'GROUP' && !resolvedName) {
      const names = uniqueMembers
        .map((uid) => dir.find((d) => d.userId === uid)?.name.split(' ')[0])
        .filter(Boolean);
      resolvedName = `Groupe (${names.slice(0, 3).join(', ')})`;
    }

    if (!resolvedName) {
      return res.status(400).json({ error: 'Nom du canal ou destinataire requis.' });
    }

    const slug = resolvedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `conv-${Date.now()}`;

    const isPrivate = kind === 'DM' || kind === 'GROUP' ? true : Boolean(body.isPrivate);
    const created: TeamsConversationRecord = {
      id: `${kind.toLowerCase()}-${Date.now()}`,
      kind,
      name: resolvedName,
      slug,
      topic: body.topic?.trim() || undefined,
      organizationId: kind === 'FORMATION' ? 'global-training' : actor.organizationId,
      isPrivate,
      memberIds: uniqueMembers,
      createdByUserId: actor.id,
      createdByName: actor.name,
      linkedCourseTitle: body.linkedCourseTitle?.trim() || undefined,
      linkedProjectCode: body.linkedProjectCode?.trim() || undefined,
      lastMessageAt: new Date().toISOString(),
    };

    teamsConversations.push(created);

    // Sync non-DM/non-GROUP intranet channels for backward compatibility
    if (actor.space === 'intranet' && (kind === 'CHANNEL' || kind === 'PROJECT' || kind === 'ONBOARDING')) {
      store.intranetChannels.push({
        id: created.id,
        organizationId: created.organizationId,
        name: created.name,
        slug: created.slug,
        description: created.topic || created.name,
        isPrivate: created.isPrivate,
        memberIds: [...created.memberIds],
      });
    }

    broadcastToConversation(created, 'conversation:created', { conversation: created });

    return res.status(201).json({ conversation: created, ...buildTeamsWorkspace(actor) });
  });

  app.post('/api/teams/messages', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as {
      conversationId?: string;
      content?: string;
      replyToId?: string;
      attachment?: TeamsMessageAttachment;
      attachments?: ChatFileAttachment[];
      linkedDocId?: string;
      linkedDocTitle?: string;
    };

    const incomingRaw = body.attachments
      ? body.attachments
      : body.attachment
      ? [body.attachment]
      : [];
    const cleanAttachments = sanitizeChatAttachments(incomingRaw);
    const primaryAttachment = cleanAttachments[0] || body.attachment;

    if (
      !body.conversationId ||
      (!body.content?.trim() && cleanAttachments.length === 0 && !body.attachment && !body.linkedDocId)
    ) {
      return res.status(400).json({ error: 'Canal et message requis.' });
    }

    const conv = teamsConversations.find((c) => c.id === body.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé à cette conversation.' });
    }

    if (body.attachment && body.attachment.sizeBytes > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Fichier trop volumineux (max 5 Mo).' });
    }

    const dir = getDirectoryParticipants();
    const selfProfile = dir.find((d) => d.userId === actor.id);
    const replyTarget = body.replyToId ? teamsMessages.find((m) => m.id === body.replyToId) : undefined;
    const nowIso = new Date().toISOString();

    const msg: TeamsMessageRecord = {
      id: `tmsg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      conversationId: conv.id,
      senderId: actor.id,
      senderName: actor.name,
      senderRole: actor.role,
      senderAvatarUrl: selfProfile?.avatarUrl,
      content: (body.content || '').trim() || formatAttachmentsPreview(cleanAttachments),
      replyToId: replyTarget?.id,
      replyToPreview: replyTarget ? (replyTarget.content || replyTarget.attachment?.filename || '').slice(0, 80) : undefined,
      attachment: cleanAttachments.length <= 1 ? primaryAttachment : undefined,
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      linkedDocId: body.linkedDocId,
      linkedDocTitle: body.linkedDocTitle,
      reactions: [],
      createdAt: nowIso,
    };

    teamsMessages.push(msg);
    conv.lastMessageAt = nowIso;

    // Also store attachments in TeamsSharedFile library
    const filesToIndex = cleanAttachments.length > 0 ? cleanAttachments : body.attachment ? [body.attachment] : [];
    for (const att of filesToIndex) {
      const fileRec: TeamsSharedFile = {
        id: att.id || `tfile-${Date.now()}`,
        conversationId: conv.id,
        filename: att.filename,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        dataUrl: att.dataUrl,
        category: att.mimeType.startsWith('image/')
          ? 'IMAGE'
          : conv.kind === 'FORMATION'
            ? 'DEVOIR'
            : 'DOCUMENT',
        uploadedByUserId: actor.id,
        uploadedByName: actor.name,
        homeworkStatus: conv.kind === 'FORMATION' && actor.space === 'learner' ? 'RENDU' : undefined,
        createdAt: nowIso,
      };
      teamsSharedFiles.unshift(fileRec);
      broadcastToConversation(conv, 'file:uploaded', { file: fileRec });
    }

    // Mirror into legacy store.intranetMessages if channel exists there
    if (store.intranetChannels.some((ch) => ch.id === conv.id)) {
      store.intranetMessages.push({
        id: msg.id,
        organizationId: conv.organizationId,
        channelId: conv.id,
        senderId: actor.id,
        senderName: actor.name,
        senderRole: actor.role,
        content: msg.content,
        attachment: msg.attachment,
        createdAt: msg.createdAt,
      });
    }

    broadcastToConversation(conv, 'message:created', { message: msg });

    return res.status(201).json({ message: msg, ...buildTeamsWorkspace(actor) });
  });

  app.post('/api/teams/messages/:id/react', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const msg = teamsMessages.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ error: 'Message introuvable.' });

    const conv = teamsConversations.find((c) => c.id === msg.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const emoji = String((req.body as { emoji?: string }).emoji || '').trim();
    if (!emoji) return res.status(400).json({ error: 'Emoji requis.' });

    let reaction = msg.reactions.find((r) => r.emoji === emoji);
    if (!reaction) {
      reaction = { emoji, userIds: [actor.id] };
      msg.reactions.push(reaction);
    } else if (reaction.userIds.includes(actor.id)) {
      reaction.userIds = reaction.userIds.filter((uid) => uid !== actor.id);
      if (reaction.userIds.length === 0) {
        msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
      }
    } else {
      reaction.userIds.push(actor.id);
    }

    broadcastToConversation(conv, 'message:reacted', { message: msg });
    return res.json({ message: msg });
  });

  app.post('/api/teams/meetings', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as {
      conversationId?: string;
      title?: string;
      mode?: TeamsMeetingMode;
      scheduledAt?: string;
      startImmediately?: boolean;
      notesSummary?: string;
    };

    if (!body.conversationId) {
      return res.status(400).json({ error: 'Conversation requise.' });
    }

    const conv = teamsConversations.find((c) => c.id === body.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const nowIso = new Date().toISOString();
    const startImmediately = body.startImmediately !== false;
    const mode: TeamsMeetingMode = body.mode || 'VIDEO';
    const title =
      body.title?.trim() ||
      (mode === 'AUDIO'
        ? `Appel audio · ${conv.name}`
        : mode === 'COURS_DISTANT'
          ? `Cours en direct · ${conv.name}`
          : `Visioconférence · ${conv.name}`);

    const meeting: TeamsMeetingRecord = {
      id: `tmtg-${Date.now()}`,
      conversationId: conv.id,
      conversationName: conv.name,
      title,
      mode,
      status: startImmediately ? 'EN_COURS' : 'PLANIFIEE',
      hostUserId: actor.id,
      hostName: actor.name,
      scheduledAt: body.scheduledAt || nowIso,
      startedAt: startImmediately ? nowIso : undefined,
      activeParticipantIds: startImmediately ? [actor.id] : [],
      activeParticipantNames: startImmediately ? [actor.name] : [],
      participantStates: startImmediately
        ? {
            [actor.id]: {
              micEnabled: true,
              camEnabled: mode !== 'AUDIO',
              screenEnabled: false,
              joinedAt: nowIso,
            },
          }
        : {},
      declinedUserIds: [],
      isRecording: false,
      recordings: [],
      notesSummary: body.notesSummary?.trim() || undefined,
    };

    teamsMeetings.unshift(meeting);

    // Post system-style meeting card into chat
    const sysMsg: TeamsMessageRecord = {
      id: `tmsg-mtg-${Date.now()}`,
      conversationId: conv.id,
      senderId: actor.id,
      senderName: actor.name,
      senderRole: actor.role,
      content: `${startImmediately ? (mode === 'AUDIO' ? '📞 Appel audio démarré' : '📹 Appel vidéo démarré') : '📅 Réunion planifiée'} : ${meeting.title}`,
      reactions: [],
      createdAt: nowIso,
    };
    teamsMessages.push(sysMsg);
    conv.lastMessageAt = nowIso;

    broadcastToConversation(conv, 'meeting:updated', { meeting });
    broadcastToConversation(conv, 'message:created', { message: sysMsg });

    if (startImmediately) {
      customPresence.set(actor.id, 'IN_MEETING');
      broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'IN_MEETING' });
      const callerProfile = getDirectoryParticipants(actor).find((d) => d.userId === actor.id);
      broadcastToConversation(
        conv,
        'call:incoming',
        {
          meetingId: meeting.id,
          conversationId: conv.id,
          conversationName: conv.name,
          title: meeting.title,
          mode: meeting.mode,
          callerUserId: actor.id,
          callerName: actor.name,
          callerAvatarUrl: callerProfile?.avatarUrl,
          startedAt: nowIso,
        },
        actor.id,
      );
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TEAMS_MEETING_CREATED',
      target: meeting.id,
      details: `${meeting.mode} · ${meeting.title}`,
      severity: 'INFO',
    });

    return res.status(201).json({ meeting, ...buildTeamsWorkspace(actor) });
  });

  // Direct 1-to-1 Audio or Video Call to any authorized colleague
  app.post('/api/teams/calls/direct', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as { targetUserId?: string; mode?: TeamsMeetingMode };
    const targetUserId = String(body.targetUserId || '').trim();
    const mode: TeamsMeetingMode = body.mode === 'AUDIO' ? 'AUDIO' : 'VIDEO';
    if (!targetUserId || targetUserId === actor.id) {
      return res.status(400).json({ error: 'Destinataire invalide pour cet appel.' });
    }

    const dir = getDirectoryParticipants(actor);
    const targetPerson = dir.find((d) => d.userId === targetUserId);
    if (!targetPerson) {
      return res.status(403).json({ error: 'Destinataire introuvable ou non autorisé dans votre annuaire.' });
    }

    const nowIso = new Date().toISOString();
    let dmConv = teamsConversations.find(
      (c) =>
        c.kind === 'DM' &&
        c.memberIds.length === 2 &&
        c.memberIds.includes(actor.id) &&
        c.memberIds.includes(targetUserId),
    );

    if (!dmConv) {
      const slug = `dm-${actor.id}-${targetUserId}`
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-');
      dmConv = {
        id: `dm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: 'DM',
        name: `${actor.name} ↔ ${targetPerson.name}`,
        slug,
        topic: 'Échange privé direct',
        organizationId: actor.organizationId,
        isPrivate: true,
        memberIds: [actor.id, targetUserId],
        createdByUserId: actor.id,
        createdByName: actor.name,
        lastMessageAt: nowIso,
      };
      teamsConversations.push(dmConv);
      broadcastToConversation(dmConv, 'conversation:created', { conversation: dmConv });
    }

    // Reuse active call in this DM if running, otherwise create a new live call
    let meeting = teamsMeetings.find(
      (m) => m.conversationId === dmConv!.id && m.status === 'EN_COURS',
    );

    if (!meeting) {
      meeting = {
        id: `tmtg-${Date.now()}`,
        conversationId: dmConv.id,
        conversationName: dmConv.name,
        title: mode === 'AUDIO' ? `Appel audio · ${actor.name} ↔ ${targetPerson.name}` : `Appel vidéo · ${actor.name} ↔ ${targetPerson.name}`,
        mode,
        status: 'EN_COURS',
        hostUserId: actor.id,
        hostName: actor.name,
        scheduledAt: nowIso,
        startedAt: nowIso,
        activeParticipantIds: [actor.id],
        activeParticipantNames: [actor.name],
        participantStates: {
          [actor.id]: {
            micEnabled: true,
            camEnabled: mode !== 'AUDIO',
            screenEnabled: false,
            joinedAt: nowIso,
          },
        },
        declinedUserIds: [],
        isRecording: false,
        recordings: [],
      };
      teamsMeetings.unshift(meeting);

      const sysMsg: TeamsMessageRecord = {
        id: `tmsg-mtg-${Date.now()}`,
        conversationId: dmConv.id,
        senderId: actor.id,
        senderName: actor.name,
        senderRole: actor.role,
        content: `${mode === 'AUDIO' ? '📞 Appel audio direct lancé' : '📹 Appel vidéo direct lancé'} avec ${targetPerson.name}`,
        reactions: [],
        createdAt: nowIso,
      };
      teamsMessages.push(sysMsg);
      dmConv.lastMessageAt = nowIso;
      broadcastToConversation(dmConv, 'message:created', { message: sysMsg });
    }

    customPresence.set(actor.id, 'IN_MEETING');
    broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'IN_MEETING' });
    broadcastToConversation(dmConv, 'meeting:updated', { meeting });

    const callerProfile = dir.find((d) => d.userId === actor.id);
    broadcastToUsers([targetUserId], 'call:incoming', {
      meetingId: meeting.id,
      conversationId: dmConv.id,
      conversationName: dmConv.name,
      title: meeting.title,
      mode: meeting.mode,
      callerUserId: actor.id,
      callerName: actor.name,
      callerAvatarUrl: callerProfile?.avatarUrl,
      startedAt: nowIso,
    });

    return res.status(201).json({ conversation: dmConv, meeting, ...buildTeamsWorkspace(actor) });
  });

  app.patch('/api/teams/meetings/:id/state', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const meeting = teamsMeetings.find((m) => m.id === req.params.id);
    if (!meeting) return res.status(404).json({ error: 'Réunion introuvable.' });

    const conv = teamsConversations.find((c) => c.id === meeting.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const body = req.body as {
      action:
        | 'JOIN'
        | 'LEAVE'
        | 'DECLINE'
        | 'UPDATE_MEDIA'
        | 'START_SCREEN'
        | 'STOP_SCREEN'
        | 'START_RECORDING'
        | 'STOP_RECORDING'
        | 'END';
      mediaState?: Partial<TeamsParticipantCallMediaState>;
      recordingDurationSeconds?: number;
      recordingSizeBytes?: number;
      recordingMimeType?: string;
      recordingDataUrl?: string;
      notesSummary?: string;
    };

    const nowIso = new Date().toISOString();

    if (body.action === 'JOIN') {
      meeting.status = 'EN_COURS';
      if (!meeting.startedAt) meeting.startedAt = nowIso;
      if (!meeting.activeParticipantIds.includes(actor.id)) {
        meeting.activeParticipantIds.push(actor.id);
        meeting.activeParticipantNames.push(actor.name);
      }
      if (meeting.declinedUserIds) {
        meeting.declinedUserIds = meeting.declinedUserIds.filter((id) => id !== actor.id);
      }
      if (!meeting.participantStates) meeting.participantStates = {};
      meeting.participantStates[actor.id] = {
        micEnabled: body.mediaState?.micEnabled ?? true,
        camEnabled: body.mediaState?.camEnabled ?? meeting.mode !== 'AUDIO',
        screenEnabled: Boolean(body.mediaState?.screenEnabled),
        audioOnly: Boolean(body.mediaState?.audioOnly),
        joinedAt: meeting.participantStates[actor.id]?.joinedAt || nowIso,
      };
      customPresence.set(actor.id, 'IN_MEETING');
      broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'IN_MEETING' });
    } else if (body.action === 'LEAVE') {
      meeting.activeParticipantIds = meeting.activeParticipantIds.filter((id) => id !== actor.id);
      meeting.activeParticipantNames = meeting.activeParticipantNames.filter((n) => n !== actor.name);
      if (meeting.participantStates) delete meeting.participantStates[actor.id];
      if (meeting.screenSharingUserId === actor.id) {
        meeting.screenSharingUserId = undefined;
        meeting.screenSharingUserName = undefined;
      }
      customPresence.set(actor.id, 'ONLINE');
      broadcastToUsers('ALL', 'presence:update', { userId: actor.id, presence: 'ONLINE' });
    } else if (body.action === 'DECLINE') {
      if (!meeting.declinedUserIds) meeting.declinedUserIds = [];
      if (!meeting.declinedUserIds.includes(actor.id)) {
        meeting.declinedUserIds.push(actor.id);
      }
      broadcastToConversation(
        conv,
        'call:declined',
        {
          meetingId: meeting.id,
          conversationId: conv.id,
          userId: actor.id,
          userName: actor.name,
        },
        actor.id,
      );
    } else if (body.action === 'UPDATE_MEDIA' && body.mediaState) {
      if (!meeting.participantStates) meeting.participantStates = {};
      const prev = meeting.participantStates[actor.id] || {
        micEnabled: true,
        camEnabled: meeting.mode !== 'AUDIO',
        screenEnabled: false,
        joinedAt: nowIso,
      };
      meeting.participantStates[actor.id] = {
        micEnabled:
          typeof body.mediaState.micEnabled === 'boolean' ? body.mediaState.micEnabled : prev.micEnabled,
        camEnabled:
          typeof body.mediaState.camEnabled === 'boolean' ? body.mediaState.camEnabled : prev.camEnabled,
        screenEnabled:
          typeof body.mediaState.screenEnabled === 'boolean'
            ? body.mediaState.screenEnabled
            : prev.screenEnabled,
        audioOnly:
          typeof body.mediaState.audioOnly === 'boolean' ? body.mediaState.audioOnly : prev.audioOnly,
        joinedAt: prev.joinedAt,
      };
    } else if (body.action === 'START_SCREEN') {
      meeting.screenSharingUserId = actor.id;
      meeting.screenSharingUserName = actor.name;
      if (!meeting.participantStates) meeting.participantStates = {};
      if (meeting.participantStates[actor.id]) {
        meeting.participantStates[actor.id].screenEnabled = true;
      }
    } else if (body.action === 'STOP_SCREEN') {
      if (!meeting.screenSharingUserId || meeting.screenSharingUserId === actor.id || meeting.hostUserId === actor.id) {
        meeting.screenSharingUserId = undefined;
        meeting.screenSharingUserName = undefined;
      }
      if (meeting.participantStates?.[actor.id]) {
        meeting.participantStates[actor.id].screenEnabled = false;
      }
    } else if (body.action === 'START_RECORDING') {
      meeting.isRecording = true;
      meeting.recordingStartedBy = actor.name;
    } else if (body.action === 'STOP_RECORDING') {
      meeting.isRecording = false;
      meeting.recordingStartedBy = undefined;
      const mimeType =
        typeof body.recordingMimeType === 'string' && /^(audio|video)\/[a-z0-9.+-]+/i.test(body.recordingMimeType.trim())
          ? body.recordingMimeType.trim().slice(0, 64)
          : meeting.mode === 'AUDIO'
            ? 'audio/webm'
            : 'video/webm';

      let safeDataUrl: string | undefined;
      if (typeof body.recordingDataUrl === 'string' && body.recordingDataUrl.trim().length > 0) {
        const trimmedUrl = body.recordingDataUrl.trim();
        if (
          !/^data:(audio|video)\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(trimmedUrl) ||
          trimmedUrl.length > 18_500_000
        ) {
          return res.status(400).json({ error: 'Format ou taille d’enregistrement invalide (max 12 Mo).' });
        }
        safeDataUrl = trimmedUrl;
      }

      const rec = {
        id: `trec-${Date.now()}`,
        meetingId: meeting.id,
        conversationId: meeting.conversationId,
        title: `${meeting.title} — Enregistrement`,
        durationSeconds: Math.max(1, Math.round(Number(body.recordingDurationSeconds) || 1)),
        recordedByName: actor.name,
        sizeBytes: Math.max(256, Math.round(Number(body.recordingSizeBytes) || 1024)),
        mimeType,
        dataUrl: safeDataUrl,
        createdAt: nowIso,
      };
      meeting.recordings.unshift(rec);

      if (safeDataUrl) {
        const lowerMime = mimeType.toLowerCase();
        const ext = lowerMime.includes('mp4') ? 'mp4' : lowerMime.includes('ogg') ? 'ogg' : 'webm';
        const recFile: TeamsSharedFile = {
          id: `tfile-rec-${Date.now()}`,
          conversationId: meeting.conversationId,
          filename: `${meeting.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${ext}`,
          mimeType,
          sizeBytes: rec.sizeBytes,
          dataUrl: safeDataUrl,
          category: 'ENREGISTREMENT',
          uploadedByUserId: actor.id,
          uploadedByName: actor.name,
          createdAt: nowIso,
        };
        teamsSharedFiles.unshift(recFile);
        broadcastToConversation(conv, 'file:uploaded', { file: recFile });
      }
    } else if (body.action === 'END') {
      meeting.status = 'TERMINEE';
      meeting.endedAt = nowIso;
      meeting.isRecording = false;
      meeting.screenSharingUserId = undefined;
      meeting.screenSharingUserName = undefined;
      for (const uid of meeting.activeParticipantIds) {
        customPresence.set(uid, 'ONLINE');
        broadcastToUsers('ALL', 'presence:update', { userId: uid, presence: 'ONLINE' });
      }
      meeting.activeParticipantIds = [];
      meeting.activeParticipantNames = [];
      meeting.participantStates = {};
      if (body.notesSummary?.trim()) {
        meeting.notesSummary = body.notesSummary.trim();
      }
    }

    broadcastToConversation(conv, 'meeting:updated', { meeting });
    return res.json({ meeting, ...buildTeamsWorkspace(actor) });
  });

  app.post('/api/teams/docs', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as {
      conversationId?: string;
      title?: string;
      category?: TeamsDocCategory;
      content?: string;
      sourceFileName?: string;
      sourceMimeType?: string;
      sourceSizeBytes?: number;
      sourceDataUrl?: string;
    };

    const rawFileName = typeof body.sourceFileName === 'string' ? body.sourceFileName.trim() : '';
    const safeFileName = rawFileName
      .replace(/[/\\]/g, '_')
      .replace(/\.\.+/g, '.')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .slice(0, 180);

    const resolvedTitle =
      body.title?.trim() || (safeFileName ? safeFileName.replace(/\.[^/.]+$/, '').trim() || safeFileName : '');

    if (!body.conversationId || !resolvedTitle) {
      return res.status(400).json({ error: 'Canal et titre du document requis.' });
    }

    const conv = teamsConversations.find((c) => c.id === body.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const allowedCategories: TeamsDocCategory[] = [
      'COMPTE_RENDU',
      'PROJET',
      'COURS_SUPPORT',
      'DEVOIR_GROUPE',
      'ONBOARDING',
    ];
    if (body.category && !allowedCategories.includes(body.category)) {
      return res.status(400).json({ error: 'Catégorie de document invalide.' });
    }

    if (typeof body.content === 'string' && body.content.length > 500_000) {
      return res.status(400).json({ error: 'Contenu texte trop volumineux (max 500 000 caractères).' });
    }

    let sourceDataUrl: string | undefined;
    let sourceMimeType: string | undefined;
    let sourceSizeBytes: number | undefined;
    if (safeFileName || body.sourceDataUrl) {
      if (
        !safeFileName ||
        typeof body.sourceDataUrl !== 'string' ||
        !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(body.sourceDataUrl)
      ) {
        return res.status(400).json({ error: 'Fichier importé invalide.' });
      }
      if ((body.sourceSizeBytes || 0) > 5 * 1024 * 1024 || body.sourceDataUrl.length > 7_500_000) {
        return res.status(400).json({ error: 'Limite de fichier 5 Mo dépassée.' });
      }
      sourceDataUrl = body.sourceDataUrl;
      sourceMimeType =
        typeof body.sourceMimeType === 'string' && body.sourceMimeType.trim()
          ? body.sourceMimeType.trim().slice(0, 120)
          : 'application/octet-stream';
      sourceSizeBytes = Number(body.sourceSizeBytes) || body.sourceDataUrl.length;
    }

    const nowIso = new Date().toISOString();
    const category: TeamsDocCategory = body.category || (conv.kind === 'FORMATION' ? 'DEVOIR_GROUPE' : 'PROJET');
    const sizeKb = sourceSizeBytes ? Math.max(1, Math.round(sourceSizeBytes / 1024)) : 0;
    const resolvedContent =
      typeof body.content === 'string' && body.content.trim().length > 0
        ? body.content
        : safeFileName
          ? `# ${resolvedTitle}\n\nFichier importé : **${safeFileName}** (${sizeKb} Ko)\n\n## Notes & annotations collaboratives\n\n`
          : `# ${resolvedTitle}\n\n`;

    const doc: TeamsCollabDoc = {
      id: `tdoc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      conversationId: conv.id,
      title: resolvedTitle.slice(0, 180),
      category,
      content: resolvedContent,
      sourceFileName: safeFileName || undefined,
      sourceMimeType,
      sourceSizeBytes,
      sourceDataUrl,
      createdByUserId: actor.id,
      createdByName: actor.name,
      lastEditedByUserId: actor.id,
      lastEditedByName: actor.name,
      activeEditorNames: [actor.name],
      homeworkStatus: category === 'DEVOIR_GROUPE' ? 'BROUILLON' : undefined,
      versions: [
        {
          id: `ver-${Date.now()}`,
          editorName: actor.name,
          summary: safeFileName ? `Import de ${safeFileName}` : 'Création du document',
          contentSnapshot: resolvedContent,
          savedAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    teamsCollabDocs.unshift(doc);
    broadcastToConversation(conv, 'doc:updated', { doc, editorUserId: actor.id });

    return res.status(201).json({ doc, ...buildTeamsWorkspace(actor) });
  });

  app.patch('/api/teams/docs/:id', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const doc = teamsCollabDocs.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

    const conv = teamsConversations.find((c) => c.id === doc.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const body = req.body as {
      title?: string;
      content?: string;
      saveSnapshot?: boolean;
      snapshotSummary?: string;
      homeworkStatus?: TeamsHomeworkStatus;
      homeworkGrade?: string;
      homeworkFeedback?: string;
      sourceFileName?: string;
      sourceMimeType?: string;
      sourceSizeBytes?: number;
      sourceDataUrl?: string;
    };

    if (typeof body.content === 'string' && body.content.length > 500_000) {
      return res.status(400).json({ error: 'Contenu texte trop volumineux (max 500 000 caractères).' });
    }

    if (body.sourceFileName !== undefined || body.sourceDataUrl !== undefined) {
      const safeFileName = String(body.sourceFileName || '')
        .trim()
        .replace(/[/\\]/g, '_')
        .replace(/\.\.+/g, '.')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .slice(0, 180);
      if (
        !safeFileName ||
        typeof body.sourceDataUrl !== 'string' ||
        !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(body.sourceDataUrl)
      ) {
        return res.status(400).json({ error: 'Fichier importé invalide.' });
      }
      if ((body.sourceSizeBytes || 0) > 5 * 1024 * 1024 || body.sourceDataUrl.length > 7_500_000) {
        return res.status(400).json({ error: 'Limite de fichier 5 Mo dépassée.' });
      }
      doc.sourceFileName = safeFileName;
      doc.sourceMimeType =
        typeof body.sourceMimeType === 'string' && body.sourceMimeType.trim()
          ? body.sourceMimeType.trim().slice(0, 120)
          : 'application/octet-stream';
      doc.sourceSizeBytes = Number(body.sourceSizeBytes) || body.sourceDataUrl.length;
      doc.sourceDataUrl = body.sourceDataUrl;
    }

    const nowIso = new Date().toISOString();
    if (body.title !== undefined && body.title.trim()) doc.title = body.title.trim().slice(0, 180);
    if (body.content !== undefined) doc.content = body.content;
    if (body.homeworkStatus !== undefined) doc.homeworkStatus = body.homeworkStatus;
    if (body.homeworkGrade !== undefined) doc.homeworkGrade = body.homeworkGrade.trim() || undefined;
    if (body.homeworkFeedback !== undefined) doc.homeworkFeedback = body.homeworkFeedback.trim() || undefined;

    doc.lastEditedByUserId = actor.id;
    doc.lastEditedByName = actor.name;
    doc.updatedAt = nowIso;

    if (body.saveSnapshot) {
      doc.versions.unshift({
        id: `ver-${Date.now()}`,
        editorName: actor.name,
        summary: body.snapshotSummary?.trim() || 'Sauvegarde manuelle',
        contentSnapshot: doc.content,
        savedAt: nowIso,
      });
    }

    broadcastToConversation(conv, 'doc:updated', { doc, editorUserId: actor.id });
    return res.json({ doc, ...buildTeamsWorkspace(actor) });
  });

  app.post('/api/teams/files', (req: Request, res: Response) => {
    const actor = requireTeamsActor(req, res);
    if (!actor) return;

    const body = req.body as {
      conversationId?: string;
      filename?: string;
      mimeType?: string;
      sizeBytes?: number;
      dataUrl?: string;
      category?: TeamsFileCategory;
      homeworkStatus?: TeamsHomeworkStatus;
    };

    if (!body.conversationId || !body.filename?.trim() || !body.dataUrl) {
      return res.status(400).json({ error: 'Canal, nom de fichier et contenu requis.' });
    }

    const conv = teamsConversations.find((c) => c.id === body.conversationId);
    if (!conv || !canAccessConversation(actor, conv)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    if ((body.sizeBytes || 0) > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Limite de fichier 5 Mo dépassée.' });
    }

    const nowIso = new Date().toISOString();
    const fileRec: TeamsSharedFile = {
      id: `tfile-${Date.now()}`,
      conversationId: conv.id,
      filename: body.filename.trim(),
      mimeType: body.mimeType || 'application/octet-stream',
      sizeBytes: Number(body.sizeBytes) || body.dataUrl.length,
      dataUrl: body.dataUrl,
      category: body.category || 'DOCUMENT',
      uploadedByUserId: actor.id,
      uploadedByName: actor.name,
      homeworkStatus: body.homeworkStatus,
      createdAt: nowIso,
    };

    teamsSharedFiles.unshift(fileRec);
    broadcastToConversation(conv, 'file:uploaded', { file: fileRec });

    return res.status(201).json({ file: fileRec, ...buildTeamsWorkspace(actor) });
  });

  registerModulePersistence('teams', {
    getState: () => ({
      teamsConversations,
      teamsMessages,
      teamsMeetings,
      teamsCollabDocs,
      teamsSharedFiles,
    }),
    restoreState: (data) => {
      const replaceArr = <T,>(arr: T[], incoming: unknown) => {
        if (Array.isArray(incoming)) arr.splice(0, arr.length, ...(incoming as T[]));
      };
      replaceArr(teamsConversations, data.teamsConversations);
      replaceArr(teamsMessages, data.teamsMessages);
      replaceArr(teamsMeetings, data.teamsMeetings);
      replaceArr(teamsCollabDocs, data.teamsCollabDocs);
      replaceArr(teamsSharedFiles, data.teamsSharedFiles);
    },
  });

  return { wss };
}

export function getTeamsCollections() {
  return {
    teamsConversations,
    teamsMessages,
    teamsMeetings,
    teamsCollabDocs,
    teamsSharedFiles,
  };
}


