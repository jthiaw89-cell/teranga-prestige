import type { Express, Request, Response } from 'express';
import { store, type ProviderServiceRequest, type ServerCommercialDocument } from './db.js';
import { getEmployeeAvatar } from './employeesModule.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';
import { formatAttachmentsPreview, sanitizeChatAttachments } from './chatAttachmentUtils.js';
import type {
  AuthSpace,
  ChatFileAttachment,
  TrainingRequestRecord,
  TriPartyChannelMessage,
  TriPartyChannelRecord,
} from '../src/types.js';

export interface TriPartyActor {
  id: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
  space: AuthSpace;
  role: string;
}

export interface DepositStatusSummary {
  totalClientTtc: number;
  depositRequiredFcfa: number;
  depositPaidFcfa: number;
  depositPaidAt?: string;
  isDepositPaid: boolean;
}

function normText(s?: string): string {
  return (s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function resolveUserAvatarUrl(userId?: string, email?: string, space?: AuthSpace): string | undefined {
  const cleanId = userId?.trim();
  const cleanEmail = email?.trim().toLowerCase();

  if (space === 'intranet' || !space) {
    const uInt = store.intranetUsers.find(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.trim().toLowerCase() === cleanEmail),
    );
    if (uInt?.avatarUrl) return uInt.avatarUrl;
    const emp = getEmployeeAvatar(cleanId || '', cleanEmail);
    if (emp) return emp;
  }
  if (space === 'client' || !space) {
    const uCli = store.clientUsers.find(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.trim().toLowerCase() === cleanEmail),
    );
    if (uCli?.avatarUrl) return uCli.avatarUrl;
  }
  if (space === 'provider' || !space) {
    const uProv = store.providerUsers.find(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.trim().toLowerCase() === cleanEmail),
    );
    if (uProv?.avatarUrl) return uProv.avatarUrl;
  }
  if (space === 'instructor' || !space) {
    const uInst = store.instructorUsers.find(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.trim().toLowerCase() === cleanEmail),
    );
    if (uInst?.avatarUrl) return uInst.avatarUrl;
  }
  const uSup = store.superadminUsers.find(
    (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.trim().toLowerCase() === cleanEmail),
  );
  if (uSup?.avatarUrl) return uSup.avatarUrl;
  return undefined;
}

function enrichChannelAvatars(channel: TriPartyChannelRecord): TriPartyChannelRecord {
  const clientAvatar =
    channel.clientParticipant.avatarUrl ||
    resolveUserAvatarUrl(channel.clientParticipant.id, channel.clientParticipant.email, 'client');
  const managerAvatar =
    channel.managerParticipant.avatarUrl ||
    resolveUserAvatarUrl(channel.managerParticipant.id, channel.managerParticipant.email, 'intranet');
  const partnerAvatar =
    channel.partnerParticipant.avatarUrl ||
    resolveUserAvatarUrl(
      channel.partnerParticipant.id,
      channel.partnerParticipant.email,
      channel.partnerParticipant.kind === 'PROVIDER' ? 'provider' : 'instructor',
    );

  return {
    ...channel,
    clientParticipant: {
      ...channel.clientParticipant,
      avatarUrl: clientAvatar,
    },
    managerParticipant: {
      ...channel.managerParticipant,
      avatarUrl: managerAvatar,
    },
    partnerParticipant: {
      ...channel.partnerParticipant,
      avatarUrl: partnerAvatar,
    },
    messages: channel.messages.map((msg) => {
      if (msg.senderAvatarUrl) return msg;
      const fallbackBySpace =
        msg.senderSpace === 'client'
          ? clientAvatar
          : msg.senderSpace === 'intranet'
          ? managerAvatar
          : partnerAvatar;
      return {
        ...msg,
        senderAvatarUrl:
          resolveUserAvatarUrl(msg.senderId, undefined, msg.senderSpace) || fallbackBySpace,
      };
    }),
  };
}

function calcInvoiceTtc(doc: ServerCommercialDocument): number {
  return doc.lines.reduce(
    (sum, l) => sum + Math.round(Number(l.quantity || 0) * Number(l.unitPrice || 0) * (1 + Number(l.vatRate || 0) / 100)),
    0,
  );
}

export function computeEventDepositState(reqItem: ProviderServiceRequest): DepositStatusSummary {
  const rawTotal = Math.max(0, Math.round(reqItem.finalClientTotalFcfa || reqItem.amountFcfa || 0));
  const depositRequiredFcfa =
    typeof reqItem.depositRequiredFcfa === 'number' && reqItem.depositRequiredFcfa > 0
      ? Math.round(reqItem.depositRequiredFcfa)
      : rawTotal > 0
      ? Math.round(rawTotal * 0.5)
      : 0;
  const totalClientTtc = Math.max(rawTotal, depositRequiredFcfa);

  const sourceKey = `EVENT:${reqItem.id}`;
  const linkedInvoices = store.crmDocuments.filter(
    (d) =>
      d.kind === 'CUSTOMER_INVOICE' &&
      (d.linkedSourceKey === sourceKey ||
        d.linkedProviderRequestId === reqItem.id ||
        (reqItem.invoiceNumber && d.number === reqItem.invoiceNumber)),
  );

  let invoicePaid = 0;
  let latestPaymentDate: string | undefined;
  for (const inv of linkedInvoices) {
    if (inv.status === 'PAID' && (!inv.payments || inv.payments.length === 0)) {
      invoicePaid += calcInvoiceTtc(inv);
    } else {
      for (const p of inv.payments || []) {
        invoicePaid += Math.max(0, Math.round(Number(p.amount || 0)));
        if (p.date && (!latestPaymentDate || p.date > latestPaymentDate)) {
          latestPaymentDate = p.date;
        }
      }
    }
  }

  let depositPaidFcfa = Math.max(Math.round(reqItem.depositPaidFcfa || 0), invoicePaid);
  if (reqItem.stage === 'PAYEE' && totalClientTtc > 0) {
    depositPaidFcfa = Math.max(depositPaidFcfa, totalClientTtc);
  }

  const isDepositPaid = depositRequiredFcfa > 0 ? depositPaidFcfa >= depositRequiredFcfa : true;
  return {
    totalClientTtc,
    depositRequiredFcfa,
    depositPaidFcfa,
    depositPaidAt: reqItem.depositPaidAt || (isDepositPaid ? latestPaymentDate || reqItem.updatedAt : undefined),
    isDepositPaid,
  };
}

export function computeTrainingDepositState(tr: TrainingRequestRecord): DepositStatusSummary {
  const rawTotal = Math.max(
    0,
    Math.round(tr.finalClientTotalFcfa || tr.quotedAmountFcfa || tr.budgetEstimatedFcfa || 0),
  );
  const depositRequiredFcfa =
    typeof tr.depositRequiredFcfa === 'number' && tr.depositRequiredFcfa > 0
      ? Math.round(tr.depositRequiredFcfa)
      : rawTotal > 0
      ? Math.round(rawTotal * 0.5)
      : 0;
  const totalClientTtc = Math.max(rawTotal, depositRequiredFcfa);

  const sourceKey = `TRAINING:${tr.id}`;
  const linkedInvoices = store.crmDocuments.filter(
    (d) =>
      d.kind === 'CUSTOMER_INVOICE' &&
      (d.linkedSourceKey === sourceKey || (tr.conventionNumber && d.number === tr.conventionNumber)),
  );

  let invoicePaid = 0;
  let latestPaymentDate: string | undefined;
  for (const inv of linkedInvoices) {
    if (inv.status === 'PAID' && (!inv.payments || inv.payments.length === 0)) {
      invoicePaid += calcInvoiceTtc(inv);
    } else {
      for (const p of inv.payments || []) {
        invoicePaid += Math.max(0, Math.round(Number(p.amount || 0)));
        if (p.date && (!latestPaymentDate || p.date > latestPaymentDate)) {
          latestPaymentDate = p.date;
        }
      }
    }
  }

  let depositPaidFcfa = Math.max(Math.round(tr.depositPaidFcfa || 0), invoicePaid);
  if (tr.stage === 'TERMINEE' && totalClientTtc > 0) {
    depositPaidFcfa = Math.max(depositPaidFcfa, totalClientTtc);
  }

  const isDepositPaid = depositRequiredFcfa > 0 ? depositPaidFcfa >= depositRequiredFcfa : true;
  return {
    totalClientTtc,
    depositRequiredFcfa,
    depositPaidFcfa,
    depositPaidAt: tr.depositPaidAt || (isDepositPaid ? latestPaymentDate || tr.updatedAt : undefined),
    isDepositPaid,
  };
}

export interface RegisterTriPartyModuleDeps {
  getActiveActor: (req: Request) => TriPartyActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
  pushNotification?: (input: {
    userId: string;
    organizationId: string;
    title: string;
    message: string;
    category?: 'GED' | 'NOTE_SERVICE' | 'PLANNING' | 'RH' | 'SYSTEME' | 'WORKFLOW';
    priority?: 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
    channelsSent?: Array<'IN_APP' | 'EMAIL' | 'PUSH_WEB'>;
    targetSection?: string;
  }) => void;
  notifyClientEvent?: (input: {
    clientEmail?: string;
    clientCompany?: string;
    eventType: string;
    dossierId?: string;
    message?: string;
  }) => void;
  broadcastTrainingEvent?: (event: {
    eventType: 'training_request:updated' | 'training_request:message';
    request: TrainingRequestRecord;
  }) => void;
}

const triPartyChannels: TriPartyChannelRecord[] = [];

export function findTriPartyChannelForDossier(
  sourceKind: 'EVENT' | 'TRAINING',
  sourceId: string,
): TriPartyChannelRecord | undefined {
  return triPartyChannels.find((c) => c.sourceKind === sourceKind && c.sourceId === sourceId);
}

export function syncTriPartyChannelDeposit(
  sourceKind: 'EVENT' | 'TRAINING',
  sourceId: string,
  deposit: DepositStatusSummary,
): void {
  const ch = findTriPartyChannelForDossier(sourceKind, sourceId);
  if (ch) {
    ch.depositRequiredFcfa = deposit.depositRequiredFcfa;
    ch.depositPaidFcfa = deposit.depositPaidFcfa;
    if (deposit.depositPaidAt) ch.depositPaidAt = deposit.depositPaidAt;
  }
}

export function closeOrArchiveTriPartyChannelsForDossier(
  sourceKind: 'EVENT' | 'TRAINING',
  sourceId: string,
  nextStatus: 'ACTIF' | 'CLOTURE' | 'ARCHIVE',
  actorName: string,
): void {
  const now = new Date().toISOString();
  for (const ch of triPartyChannels) {
    if (ch.sourceKind === sourceKind && ch.sourceId === sourceId) {
      ch.status = nextStatus;
      if (nextStatus === 'CLOTURE' || nextStatus === 'ARCHIVE') {
        ch.closedAt = ch.closedAt || now;
        ch.closedByName = ch.closedByName || actorName;
      } else {
        ch.closedAt = undefined;
        ch.closedByName = undefined;
      }
      ch.updatedAt = now;
    }
  }
}

export function registerTriPartyChannelModule(
  app: Express,
  deps: RegisterTriPartyModuleDeps,
): void {
  function isAuthorizedManager(actor: TriPartyActor | null): actor is TriPartyActor {
    return Boolean(
      actor &&
        actor.space === 'intranet' &&
        ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role),
    );
  }

  function isParticipant(actor: TriPartyActor, channel: TriPartyChannelRecord): boolean {
    if (actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) {
      return true;
    }
    if (actor.space === 'client') {
      const aEmail = actor.email.trim().toLowerCase();
      const cEmail = channel.clientParticipant.email.trim().toLowerCase();
      if (aEmail && cEmail && aEmail === cEmail) return true;
      const aOrg = normText(actor.organizationName);
      const cOrg = normText(channel.clientParticipant.company);
      return Boolean(aOrg && cOrg && aOrg === cOrg);
    }
    if (actor.space === 'provider') {
      return channel.partnerParticipant.kind === 'PROVIDER' && channel.partnerParticipant.id === actor.id;
    }
    if (actor.space === 'instructor') {
      return channel.partnerParticipant.kind === 'INSTRUCTOR' && channel.partnerParticipant.id === actor.id;
    }
    return false;
  }

  // --- List Tri-Party Channels Scoped to Authenticated Actor ---
  app.get('/api/tri-party-channels', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    if (!['intranet', 'client', 'provider', 'instructor'].includes(actor.space)) {
      return res.status(403).json({ error: 'Accès aux canaux tripartites non autorisé pour ce profil.' });
    }
    if (actor.space === 'intranet' && !['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) {
      return res.status(403).json({ error: 'Réservé aux Responsables Événementiel / Formation et Direction.' });
    }

    const channels = triPartyChannels
      .filter((ch) => isParticipant(actor, ch))
      .slice()
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
      .map(enrichChannelAvatars);

    return res.json({ channels });
  });

  // --- Eligible Dossiers & Partner Catalogs for Creating New Tri-Party Channels ---
  app.get('/api/tri-party-channels/eligible-dossiers', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedManager(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel ou le Responsable Formation peut consulter les dossiers éligibles.',
      });
    }

    const eventDossiers = store.providerRequests
      .filter((r) => r.stage !== 'REFUSEE')
      .map((r) => {
        const dep = computeEventDepositState(r);
        const provider = store.providerUsers.find((u) => u.id === r.providerId);
        const existingChannel = findTriPartyChannelForDossier('EVENT', r.id);
        return {
          sourceKind: 'EVENT' as const,
          sourceId: r.id,
          reference: r.requestReference || r.orderNumber || r.id,
          title: `${r.eventType} — ${r.offerTitle}`,
          stage: r.stage,
          clientName: r.clientName,
          clientCompany: r.clientCompany,
          clientEmail: r.clientEmail,
          partnerId: provider?.id || r.providerId || '',
          partnerKind: 'PROVIDER' as const,
          partnerName: provider?.name || 'Prestataire',
          partnerCompany: provider?.companyName || '',
          depositRequiredFcfa: dep.depositRequiredFcfa,
          depositPaidFcfa: dep.depositPaidFcfa,
          isDepositPaid: dep.isDepositPaid,
          existingChannelId: existingChannel?.id || r.triPartyChannelId || undefined,
          scheduledDate: r.eventDate,
        };
      });

    const trainingDossiers = store.trainingRequests
      .filter((tr) => tr.stage !== 'REFUSEE')
      .map((tr) => {
        const dep = computeTrainingDepositState(tr);
        const inst = tr.instructorId
          ? store.instructorUsers.find((u) => u.id === tr.instructorId)
          : undefined;
        const existingChannel = findTriPartyChannelForDossier('TRAINING', tr.id);
        return {
          sourceKind: 'TRAINING' as const,
          sourceId: tr.id,
          reference: tr.reference,
          title: tr.title,
          stage: tr.stage,
          clientName: tr.requesterName,
          clientCompany: tr.organizationName,
          clientEmail: tr.requesterEmail,
          partnerId: inst?.id || tr.instructorId || '',
          partnerKind: 'INSTRUCTOR' as const,
          partnerName: inst?.name || tr.instructorName || '',
          partnerCompany: inst?.specialty || '',
          depositRequiredFcfa: dep.depositRequiredFcfa,
          depositPaidFcfa: dep.depositPaidFcfa,
          isDepositPaid: dep.isDepositPaid,
          existingChannelId: existingChannel?.id || tr.triPartyChannelId || undefined,
          scheduledDate: tr.desiredStartDate,
        };
      });

    return res.json({
      dossiers: [...eventDossiers, ...trainingDossiers],
      providersCatalog: store.providerUsers.map((p) => ({
        id: p.id,
        name: p.name,
        companyName: p.companyName,
        email: p.email,
      })),
      instructorsCatalog: store.instructorUsers.map((i) => ({
        id: i.id,
        name: i.name,
        specialty: i.specialty,
        email: i.email,
      })),
    });
  });

  // --- Get Single Tri-Party Channel ---
  app.get('/api/tri-party-channels/:channelId', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const channel = triPartyChannels.find((c) => c.id === req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'Canal de discussion introuvable.' });
    if (!isParticipant(actor, channel)) {
      return res.status(403).json({ error: 'Vous ne faites pas partie de ce canal de discussion tripartite.' });
    }

    return res.json({ channel: enrichChannelAvatars(channel) });
  });

  // --- Create Tri-Party Channel (Responsable Événementiel / Formation ONLY, AFTER 50% Deposit Paid) ---
  app.post('/api/tri-party-channels', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedManager(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel ou le Responsable Formation peut créer ce canal tripartite.',
      });
    }

    const body = req.body as {
      sourceKind?: 'EVENT' | 'TRAINING';
      sourceId?: string;
      title?: string;
      reference?: string;
      partnerId?: string;
      notes?: string;
      initialMessage?: string;
    };

    if (!body.sourceKind || !['EVENT', 'TRAINING'].includes(body.sourceKind) || !body.sourceId?.trim()) {
      return res.status(400).json({ error: 'Identifiant du dossier (EVENT ou TRAINING) requis.' });
    }

    const existing = findTriPartyChannelForDossier(body.sourceKind, body.sourceId.trim());
    if (existing) {
      return res.json({ channel: existing, alreadyExists: true });
    }

    const now = new Date().toISOString();

    if (body.sourceKind === 'EVENT') {
      const reqItem = store.providerRequests.find((r) => r.id === body.sourceId!.trim());
      if (!reqItem) return res.status(404).json({ error: 'Dossier prestation événementielle introuvable.' });

      const dep = computeEventDepositState(reqItem);
      if (!dep.isDepositPaid) {
        return res.status(400).json({
          error: `Création bloquée : l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) doit d’abord être payé par le client avant l’ouverture du canal Client · Responsable · Prestataire.`,
        });
      }

      const targetProviderId = body.partnerId?.trim() || reqItem.providerId;
      const provider = store.providerUsers.find((u) => u.id === targetProviderId);
      if (!provider) {
        return res.status(400).json({ error: 'Aucun prestataire rattaché à cette prestation.' });
      }
      if (body.partnerId?.trim() && provider.id !== reqItem.providerId) {
        reqItem.providerId = provider.id;
      }
      const clientLoginEmail = (reqItem.clientPortalLogin || reqItem.clientEmail).trim();
      const clientUser = store.clientUsers.find(
        (c) => c.email.trim().toLowerCase() === clientLoginEmail.toLowerCase(),
      );

      const channelId = `tpc-evt-${Date.now()}`;
      const channelTitle =
        body.title?.trim().slice(0, 140) || `${reqItem.eventType} — ${reqItem.offerTitle}`;
      const channelRef =
        body.reference?.trim().slice(0, 60) ||
        reqItem.requestReference ||
        reqItem.orderNumber ||
        reqItem.id;
      const welcomeContent =
        body.initialMessage?.trim().slice(0, 1200) ||
        `Canal tripartite ouvert suite au règlement de l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositPaidFcfa)} FCFA). Bienvenue à ${reqItem.clientName} (${reqItem.clientCompany}) et ${provider.companyName} (${provider.name}) pour la coordination de « ${channelTitle} ».`;

      const channel: TriPartyChannelRecord = {
        id: channelId,
        sourceKind: 'EVENT',
        sourceId: reqItem.id,
        reference: channelRef,
        title: channelTitle,
        status: 'ACTIF',
        notes: body.notes?.trim().slice(0, 500) || undefined,
        depositRequiredFcfa: dep.depositRequiredFcfa,
        depositPaidFcfa: dep.depositPaidFcfa,
        depositPaidAt: dep.depositPaidAt,
        clientParticipant: {
          id: clientUser?.id,
          name: reqItem.clientName,
          email: clientLoginEmail,
          company: reqItem.clientCompany,
          avatarUrl: resolveUserAvatarUrl(clientUser?.id, clientLoginEmail, 'client'),
        },
        managerParticipant: {
          id: actor.id,
          name: actor.name,
          email: actor.email,
          roleTitle: 'Responsable Événementiel Teranex',
          avatarUrl: resolveUserAvatarUrl(actor.id, actor.email, 'intranet'),
        },
        partnerParticipant: {
          kind: 'PROVIDER',
          id: provider.id,
          name: provider.name,
          email: provider.email,
          company: provider.companyName,
          avatarUrl: provider.avatarUrl || resolveUserAvatarUrl(provider.id, provider.email, 'provider'),
        },
        messages: [
          {
            id: `tpmsg-${Date.now()}`,
            senderId: actor.id,
            senderName: actor.name,
            senderSpace: 'intranet',
            senderRoleLabel: 'Responsable Événementiel',
            senderAvatarUrl: resolveUserAvatarUrl(actor.id, actor.email, 'intranet'),
            content: welcomeContent,
            createdAt: now,
          },
        ],
        createdByUserId: actor.id,
        createdByName: actor.name,
        createdAt: now,
        updatedAt: now,
      };

      triPartyChannels.unshift(channel);
      reqItem.triPartyChannelId = channel.id;
      reqItem.depositRequiredFcfa = dep.depositRequiredFcfa;
      reqItem.depositPaidFcfa = dep.depositPaidFcfa;
      reqItem.depositPaidAt = dep.depositPaidAt;
      reqItem.updatedAt = now;

      deps.pushNotification?.({
        userId: provider.id,
        organizationId: provider.companyName,
        title: `Canal tripartite ouvert (${channel.reference})`,
        message: `${actor.name} a ouvert un canal de discussion avec le client ${reqItem.clientCompany} suite au paiement de l’acompte de 50%.`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL'],
        targetSection: 'provider',
      });

      deps.notifyClientEvent?.({
        clientEmail: reqItem.clientEmail,
        clientCompany: reqItem.clientCompany,
        eventType: 'triparty:created',
        dossierId: `EVENT:${reqItem.id}`,
        message: `Canal Client · Responsable · Prestataire ouvert pour ${channel.title}`,
      });

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'TRI_PARTY_CHANNEL_CREATED',
        target: channel.id,
        details: `Canal tripartite Événement créé (${channel.reference}) entre ${reqItem.clientCompany}, ${actor.name} et ${provider.companyName}.`,
        severity: 'INFO',
      });

      scheduleServerSave();
      return res.status(201).json({ channel: enrichChannelAvatars(channel) });
    }

    // TRAINING
    const tr = store.trainingRequests.find((r) => r.id === body.sourceId!.trim());
    if (!tr) return res.status(404).json({ error: 'Dossier de formation introuvable.' });

    const dep = computeTrainingDepositState(tr);
    if (!dep.isDepositPaid) {
      return res.status(400).json({
        error: `Création bloquée : l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) doit d’abord être payé par le client avant l’ouverture du canal Client · Responsable · Formateur.`,
      });
    }

    const targetInstId = body.partnerId?.trim() || tr.instructorId;
    const instructor = targetInstId
      ? store.instructorUsers.find((u) => u.id === targetInstId)
      : undefined;
    if (!instructor) {
      return res.status(400).json({
        error: 'Veuillez d’abord assigner un formateur à cette formation avant de créer le canal tripartite.',
      });
    }
    if (body.partnerId?.trim() && instructor.id !== tr.instructorId) {
      tr.instructorId = instructor.id;
      tr.instructorName = instructor.name;
      tr.instructorAvatarUrl = instructor.avatarUrl;
    }

    const clientLoginEmail = (tr.clientPortalLogin || tr.requesterEmail).trim();
    const clientUser = store.clientUsers.find(
      (c) => c.email.trim().toLowerCase() === clientLoginEmail.toLowerCase(),
    );

    const channelId = `tpc-trn-${Date.now()}`;
    const channelTitle = body.title?.trim().slice(0, 140) || tr.title;
    const channelRef = body.reference?.trim().slice(0, 60) || tr.reference;
    const welcomeContent =
      body.initialMessage?.trim().slice(0, 1200) ||
      `Canal tripartite ouvert suite au règlement de l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositPaidFcfa)} FCFA). Bienvenue à ${tr.requesterName} (${tr.organizationName}) et au formateur ${instructor.name} pour piloter la formation « ${channelTitle} ».`;

    const channel: TriPartyChannelRecord = {
      id: channelId,
      sourceKind: 'TRAINING',
      sourceId: tr.id,
      reference: channelRef,
      title: channelTitle,
      status: 'ACTIF',
      notes: body.notes?.trim().slice(0, 500) || undefined,
      depositRequiredFcfa: dep.depositRequiredFcfa,
      depositPaidFcfa: dep.depositPaidFcfa,
      depositPaidAt: dep.depositPaidAt,
      clientParticipant: {
        id: clientUser?.id,
        name: tr.requesterName,
        email: clientLoginEmail,
        company: tr.organizationName,
        avatarUrl: resolveUserAvatarUrl(clientUser?.id, clientLoginEmail, 'client'),
      },
      managerParticipant: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        roleTitle: 'Responsable Formation Teranex',
        avatarUrl: resolveUserAvatarUrl(actor.id, actor.email, 'intranet'),
      },
      partnerParticipant: {
        kind: 'INSTRUCTOR',
        id: instructor.id,
        name: instructor.name,
        email: instructor.email,
        company: instructor.specialty,
        avatarUrl: instructor.avatarUrl || resolveUserAvatarUrl(instructor.id, instructor.email, 'instructor'),
      },
      messages: [
        {
          id: `tpmsg-${Date.now()}`,
          senderId: actor.id,
          senderName: actor.name,
          senderSpace: 'intranet',
          senderRoleLabel: 'Responsable Formation',
          senderAvatarUrl: resolveUserAvatarUrl(actor.id, actor.email, 'intranet'),
          content: welcomeContent,
          createdAt: now,
        },
      ],
      createdByUserId: actor.id,
      createdByName: actor.name,
      createdAt: now,
      updatedAt: now,
    };

    triPartyChannels.unshift(channel);
    tr.triPartyChannelId = channel.id;
    tr.depositRequiredFcfa = dep.depositRequiredFcfa;
    tr.depositPaidFcfa = dep.depositPaidFcfa;
    tr.depositPaidAt = dep.depositPaidAt;
    tr.updatedAt = now;

    deps.pushNotification?.({
      userId: instructor.id,
      organizationId: 'teranga-academy',
      title: `Canal tripartite ouvert (${tr.reference})`,
      message: `${actor.name} a ouvert un canal de discussion avec le client ${tr.organizationName} pour « ${tr.title} ».`,
      category: 'WORKFLOW',
      priority: 'HAUTE',
      channelsSent: ['IN_APP', 'EMAIL'],
      targetSection: 'instructor',
    });

    deps.notifyClientEvent?.({
      clientEmail: tr.requesterEmail,
      clientCompany: tr.organizationName,
      eventType: 'triparty:created',
      dossierId: `TRAINING:${tr.id}`,
      message: `Canal Client · Responsable · Formateur ouvert pour ${tr.title}`,
    });

    deps.broadcastTrainingEvent?.({
      eventType: 'training_request:updated',
      request: tr,
    });

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRI_PARTY_CHANNEL_CREATED',
      target: channel.id,
      details: `Canal tripartite Formation créé (${channel.reference}) entre ${tr.organizationName}, ${actor.name} et ${instructor.name}.`,
      severity: 'INFO',
    });

    scheduleServerSave();
    return res.status(201).json({ channel: enrichChannelAvatars(channel) });
  });

  // --- Update Tri-Party Channel (Title, Reference, Partner, Client, Status, Notes) ---
  app.patch('/api/tri-party-channels/:channelId', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedManager(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel, Formation ou la Direction peut modifier ce canal.',
      });
    }

    const channel = triPartyChannels.find((c) => c.id === req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'Canal tripartite introuvable.' });

    const body = req.body as {
      title?: string;
      reference?: string;
      notes?: string;
      status?: 'ACTIF' | 'CLOTURE' | 'ARCHIVE';
      partnerId?: string;
      clientName?: string;
      clientEmail?: string;
      clientCompany?: string;
    };

    const now = new Date().toISOString();
    if (body.title !== undefined && body.title.trim()) {
      channel.title = body.title.trim().slice(0, 140);
    }
    if (body.reference !== undefined && body.reference.trim()) {
      channel.reference = body.reference.trim().slice(0, 60);
    }
    if (body.notes !== undefined) {
      channel.notes = body.notes.trim().slice(0, 500) || undefined;
    }
    if (body.clientName?.trim()) {
      channel.clientParticipant.name = body.clientName.trim().slice(0, 120);
    }
    if (body.clientEmail?.trim()) {
      channel.clientParticipant.email = body.clientEmail.trim().slice(0, 160);
    }
    if (body.clientCompany?.trim()) {
      channel.clientParticipant.company = body.clientCompany.trim().slice(0, 140);
    }

    if (body.partnerId?.trim() && body.partnerId.trim() !== channel.partnerParticipant.id) {
      if (channel.partnerParticipant.kind === 'PROVIDER') {
        const prov = store.providerUsers.find((u) => u.id === body.partnerId!.trim());
        if (!prov) return res.status(404).json({ error: 'Prestataire sélectionné introuvable.' });
        channel.partnerParticipant = {
          kind: 'PROVIDER',
          id: prov.id,
          name: prov.name,
          email: prov.email,
          company: prov.companyName,
          avatarUrl: prov.avatarUrl || resolveUserAvatarUrl(prov.id, prov.email, 'provider'),
        };
        const linkedReq = store.providerRequests.find((r) => r.id === channel.sourceId);
        if (linkedReq) linkedReq.providerId = prov.id;
      } else {
        const inst = store.instructorUsers.find((u) => u.id === body.partnerId!.trim());
        if (!inst) return res.status(404).json({ error: 'Formateur sélectionné introuvable.' });
        channel.partnerParticipant = {
          kind: 'INSTRUCTOR',
          id: inst.id,
          name: inst.name,
          email: inst.email,
          company: inst.specialty,
          avatarUrl: inst.avatarUrl || resolveUserAvatarUrl(inst.id, inst.email, 'instructor'),
        };
        const linkedTr = store.trainingRequests.find((r) => r.id === channel.sourceId);
        if (linkedTr) {
          linkedTr.instructorId = inst.id;
          linkedTr.instructorName = inst.name;
          linkedTr.instructorAvatarUrl = inst.avatarUrl;
        }
      }
    }

    if (body.status && ['ACTIF', 'CLOTURE', 'ARCHIVE'].includes(body.status)) {
      channel.status = body.status;
      if (body.status === 'CLOTURE' || body.status === 'ARCHIVE') {
        channel.closedAt = channel.closedAt || now;
        channel.closedByName = actor.name;
      } else {
        channel.closedAt = undefined;
        channel.closedByName = undefined;
      }
    }

    channel.updatedAt = now;

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRI_PARTY_CHANNEL_UPDATED',
      target: channel.id,
      details: `Canal tripartite « ${channel.title} » (${channel.reference}) mis à jour (${channel.status || 'ACTIF'}).`,
      severity: 'INFO',
    });

    scheduleServerSave();
    return res.json({ channel: enrichChannelAvatars(channel) });
  });

  // --- Delete Tri-Party Channel ---
  app.delete('/api/tri-party-channels/:channelId', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!isAuthorizedManager(actor)) {
      return res.status(403).json({
        error: 'Seul le Responsable Événementiel, Formation ou la Direction peut supprimer ce canal.',
      });
    }

    const idx = triPartyChannels.findIndex((c) => c.id === req.params.channelId);
    if (idx === -1) return res.status(404).json({ error: 'Canal tripartite introuvable.' });

    const [removed] = triPartyChannels.splice(idx, 1);

    if (removed.sourceKind === 'EVENT') {
      const reqItem = store.providerRequests.find((r) => r.id === removed.sourceId);
      if (reqItem && reqItem.triPartyChannelId === removed.id) {
        reqItem.triPartyChannelId = undefined;
      }
    } else {
      const tr = store.trainingRequests.find((r) => r.id === removed.sourceId);
      if (tr && tr.triPartyChannelId === removed.id) {
        tr.triPartyChannelId = undefined;
      }
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRI_PARTY_CHANNEL_DELETED',
      target: removed.id,
      details: `Canal tripartite supprimé : « ${removed.title} » (${removed.reference}).`,
      severity: 'WARNING',
    });

    scheduleServerSave();
    return res.json({ deletedId: removed.id });
  });

  // --- Post Message in Tri-Party Channel ---
  app.post('/api/tri-party-channels/:channelId/messages', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const channel = triPartyChannels.find((c) => c.id === req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'Canal de discussion introuvable.' });
    if (!isParticipant(actor, channel)) {
      return res.status(403).json({
        error: 'Accès refusé : vous n’êtes pas participant à ce canal de discussion.',
      });
    }
    if (channel.status === 'CLOTURE' || channel.status === 'ARCHIVE') {
      return res.status(400).json({
        error: 'Ce canal tripartite est clôturé ou archivé. Réactivez-le depuis les options du canal pour envoyer un message.',
      });
    }

    const body = req.body as {
      content?: string;
      attachments?: ChatFileAttachment[];
    };
    const rawText = typeof body.content === 'string' ? body.content.trim().slice(0, 2000) : '';
    const cleanAttachments = sanitizeChatAttachments(body.attachments);
    if (!rawText && cleanAttachments.length === 0) {
      return res.status(400).json({ error: 'Veuillez saisir un message ou joindre un fichier.' });
    }

    const senderRoleLabel =
      actor.space === 'client'
        ? `Client · ${channel.clientParticipant.company}`
        : actor.space === 'provider'
        ? `Prestataire · ${channel.partnerParticipant.company || actor.name}`
        : actor.space === 'instructor'
        ? 'Formateur'
        : channel.sourceKind === 'EVENT'
        ? 'Responsable Événementiel'
        : 'Responsable Formation';

    const now = new Date().toISOString();
    const message: TriPartyChannelMessage = {
      id: `tpmsg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderId: actor.id,
      senderName: actor.name,
      senderSpace: actor.space,
      senderRoleLabel,
      senderAvatarUrl: resolveUserAvatarUrl(actor.id, actor.email, actor.space),
      content: rawText || formatAttachmentsPreview(cleanAttachments),
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      createdAt: now,
    };

    channel.messages.push(message);
    channel.updatedAt = now;

    // Notify other participants
    if (actor.space !== 'intranet') {
      const mgrOrgId =
        store.intranetUsers.find((u) => u.id === channel.managerParticipant.id)?.organizationId ||
        actor.organizationId ||
        '';
      deps.pushNotification?.({
        userId: channel.managerParticipant.id,
        organizationId: mgrOrgId,
        title: `Message canal tripartite (${channel.reference})`,
        message: `${actor.name} (${senderRoleLabel}) : ${message.content.slice(0, 120)}`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        channelsSent: ['IN_APP'],
        targetSection: channel.sourceKind === 'EVENT' ? 'events' : 'training',
      });
    }
    if (actor.space !== 'provider' && actor.space !== 'instructor') {
      deps.pushNotification?.({
        userId: channel.partnerParticipant.id,
        organizationId: channel.partnerParticipant.company || 'Teranex',
        title: `Message canal tripartite (${channel.reference})`,
        message: `${actor.name} (${senderRoleLabel}) : ${message.content.slice(0, 120)}`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        channelsSent: ['IN_APP'],
        targetSection: channel.partnerParticipant.kind === 'PROVIDER' ? 'provider' : 'instructor',
      });
    }
    if (actor.space !== 'client') {
      deps.notifyClientEvent?.({
        clientEmail: channel.clientParticipant.email,
        clientCompany: channel.clientParticipant.company,
        eventType: 'triparty:message',
        dossierId: `${channel.sourceKind}:${channel.sourceId}`,
        message: `${actor.name} : ${message.content.slice(0, 90)}`,
      });
    }

    scheduleServerSave();
    return res.status(201).json({ channel: enrichChannelAvatars(channel), message });
  });

  registerModulePersistence('triPartyChannels', {
    getState: () => ({
      triPartyChannels,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.triPartyChannels)) {
        triPartyChannels.splice(
          0,
          triPartyChannels.length,
          ...(data.triPartyChannels as TriPartyChannelRecord[]),
        );
      }
    },
  });
}

export function getTriPartyCollections() {
  return {
    triPartyChannels,
  };
}

