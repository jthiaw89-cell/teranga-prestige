import { EventEmitter } from 'node:events';
import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  ChatFileAttachment,
  ClientDeliveryDocument,
  ClientDossier,
  ClientDossierMessage,
  ClientInvoiceDocument,
  ClientOrderDocument,
  ClientOrderTimelineStep,
  ClientPortalAccessDispatch,
  ClientPortalNotification,
  ClientPortalOverviewPayload,
  ClientQuoteDocument,
  TrainingRequestRecord,
} from '../src/types.js';
import { formatAttachmentsPreview, sanitizeChatAttachments } from './chatAttachmentUtils.js';
import {
  findOrgManagerUserId,
  hashPasswordSecure,
  resolveActiveOrgAndManager,
  simpleHash,
  store,
  verifyStoredPassword,
  type ClientUser,
  type ProviderServiceRequest,
  type ServerCommercialDocument,
  type ServerDocumentPayment,
} from './db.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';
import {
  computeEventDepositState,
  computeTrainingDepositState,
  findTriPartyChannelForDossier,
  syncTriPartyChannelDeposit,
} from './triPartyChannelModule.js';

export interface ClientPortalActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface ProvisionClientAccessInput {
  email?: string;
  name?: string;
  companyName?: string;
  phone?: string;
  quoteNumber: string;
  requestRef: string;
  offerTitle: string;
  amountFcfa: number;
  sentByName: string;
  sourceType: 'EVENT' | 'TRAINING' | 'CRM_QUOTE';
  sourceId: string;
  baseOrigin?: string;
}

export interface ManualClientAccessInput extends ProvisionClientAccessInput {
  email: string;
  password: string;
}

export interface RecordDossierDepositInput {
  sourceKind: 'EVENT' | 'TRAINING';
  sourceId: string;
  actorName: string;
  actorId?: string;
  actorSpace?: AuthSpace;
  amount?: number;
  method?: ServerDocumentPayment['method'];
  providerTag?: string;
  reference?: string;
}

export interface ClientConfirmationMessageInput {
  email?: string;
  name?: string;
  companyName?: string;
  phone?: string;
  requestRef: string;
  offerTitle: string;
  message: string;
  confirmedByName: string;
  sourceType: 'EVENT' | 'TRAINING';
  sourceId: string;
}

export interface RegisterClientPortalDeps {
  getActiveActor: (req: Request) => ClientPortalActor | null;
  resolveSseActor: (req: Request) => ClientPortalActor | null;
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
  calcDocTotals: (doc: ServerCommercialDocument) => { ht: number; tva: number; ttc: number };
  syncDocumentToAccounting: (doc: ServerCommercialDocument, actorName: string) => void;
  syncPaymentToAccounting: (
    doc: ServerCommercialDocument,
    payment: ServerDocumentPayment,
    actorName: string,
  ) => void;
  syncProviderCommission?: (reqItem: ProviderServiceRequest) => unknown;
  syncTrainingCommission?: (reqItem: TrainingRequestRecord) => unknown;
  broadcastTrainingEvent?: (event: {
    eventType: 'training_request:updated' | 'training_request:message';
    request: TrainingRequestRecord;
  }) => void;
}

interface StoredDeliveryConfirmation {
  docId: string;
  status: 'CONFIRMED_BY_CLIENT' | 'ISSUE_REPORTED';
  feedback?: string;
  confirmedAt: string;
  confirmedByName: string;
}

interface StoredQuoteDecision {
  sourceKey: string;
  status: 'ACCEPTED' | 'DECLINED' | 'REVISION_REQUESTED';
  comment?: string;
  decidedAt: string;
  decidedByName: string;
}

interface StoredClientNotification extends ClientPortalNotification {
  clientEmail: string;
}

const accessDispatches: ClientPortalAccessDispatch[] = [];

const dossierMessages: Record<string, ClientDossierMessage[]> = {};

const deliveryConfirmations: Record<string, StoredDeliveryConfirmation> = {};
const quoteDecisions: Record<string, StoredQuoteDecision> = {};
const clientNotifications: StoredClientNotification[] = [];

const clientRealtimeBus = new EventEmitter();
clientRealtimeBus.setMaxListeners(100);

function normText(v?: string): string {
  return (v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function resolveDocTotals(
  doc: ServerCommercialDocument,
  calcDocTotals: (d: ServerCommercialDocument) => { ht: number; tva: number; ttc: number },
) {
  return calcDocTotals(doc);
}

function ensureCrmContactForClient(client: {
  name: string;
  companyName: string;
  email: string;
  phone?: string;
}): string {
  const cleanEmail = client.email.trim().toLowerCase();
  const cleanCompany = normText(client.companyName);
  const existing = store.crmContacts.find(
    (c) =>
      (c.email && c.email.trim().toLowerCase() === cleanEmail) ||
      (cleanCompany && normText(c.name) === cleanCompany),
  );
  if (existing) return existing.id;

  const newId = `c-cli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  const activeOrg = resolveActiveOrgAndManager();
  store.crmContacts.unshift({
    id: newId,
    ownerUserId: activeOrg?.managerUserId || '',
    organizationId: activeOrg?.organizationId || '',
    type: 'CLIENT',
    name: client.companyName || client.name,
    email: cleanEmail,
    phone: client.phone || '',
    ninea: '',
    address: 'Dakar, Sénégal',
    sector: 'Entreprise / Institution',
    whatsappOptIn: true,
    pipelineStage: 'GAGNE',
    lastContactAt: new Date().toISOString().slice(0, 10),
  });
  return newId;
}

export function registerClientPortalModule(app: Express, deps: RegisterClientPortalDeps) {
  registerModulePersistence('clientPortalModule', {
    getState: () => ({
      accessDispatches,
      dossierMessages,
      deliveryConfirmations,
      quoteDecisions,
      clientNotifications,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.accessDispatches)) {
        accessDispatches.splice(0, accessDispatches.length, ...(data.accessDispatches as ClientPortalAccessDispatch[]));
      }
      if (data.dossierMessages && typeof data.dossierMessages === 'object') {
        Object.keys(dossierMessages).forEach((k) => delete dossierMessages[k]);
        Object.assign(dossierMessages, data.dossierMessages as Record<string, ClientDossierMessage[]>);
      }
      if (data.deliveryConfirmations && typeof data.deliveryConfirmations === 'object') {
        Object.keys(deliveryConfirmations).forEach((k) => delete deliveryConfirmations[k]);
        Object.assign(deliveryConfirmations, data.deliveryConfirmations as Record<string, StoredDeliveryConfirmation>);
      }
      if (data.quoteDecisions && typeof data.quoteDecisions === 'object') {
        Object.keys(quoteDecisions).forEach((k) => delete quoteDecisions[k]);
        Object.assign(quoteDecisions, data.quoteDecisions as Record<string, StoredQuoteDecision>);
      }
      if (Array.isArray(data.clientNotifications)) {
        clientNotifications.splice(0, clientNotifications.length, ...(data.clientNotifications as StoredClientNotification[]));
      }
    },
  });

  function broadcastClientEvent(payload: {
    clientEmail?: string;
    clientCompany?: string;
    eventType: string;
    dossierId?: string;
    message?: string;
  }) {
    clientRealtimeBus.emit('client_event', {
      ...payload,
      timestamp: new Date().toISOString(),
    });
  }

  // Quote dispatch NEVER auto-creates client portal users or generates passwords.
  // If an existing client already has an active portal account, we simply notify them of the new quote.
  function notifyExistingClientQuoteSent(input: ProvisionClientAccessInput): null {
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const now = new Date().toISOString();
    const amountFcfa = Math.round(Number(input.amountFcfa || 0));
    const existingClient = cleanEmail
      ? store.clientUsers.find((u) => u.email.toLowerCase() === cleanEmail)
      : undefined;

    if (existingClient) {
      clientNotifications.unshift({
        id: `cnotif-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
        clientEmail: existingClient.email,
        title: `Nouveau devis ${input.quoteNumber} disponible`,
        message: `${input.sentByName} vous a transmis le devis ${input.quoteNumber} (${new Intl.NumberFormat('fr-FR').format(amountFcfa)} FCFA) pour « ${input.offerTitle} ».`,
        portalUrl: '/#/connexion?space=client',
        quoteNumber: input.quoteNumber,
        createdAt: now,
        read: false,
      });
    }

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: cleanEmail || undefined,
      clientCompany: input.companyName,
      eventType: 'quote:sent',
      dossierId: `${input.sourceType === 'CRM_QUOTE' ? 'CRM' : input.sourceType}:${input.sourceId}`,
      message: `Nouveau devis ${input.quoteNumber} émis`,
    });

    return null;
  }

  function createManualClientPortalAccess(input: ManualClientAccessInput): {
    dispatch?: ClientPortalAccessDispatch;
    error?: string;
    statusCode?: number;
  } {
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const manualPassword = (input.password || '').trim();
    if (!cleanEmail || cleanEmail.length < 3) {
      return { error: 'Veuillez renseigner un login (adresse e-mail) valide pour le client.', statusCode: 400 };
    }
    if (manualPassword.length < 6) {
      return {
        error: 'Le mot de passe créé manuellement doit contenir au moins 6 caractères.',
        statusCode: 400,
      };
    }

    let resolvedName = (input.name || '').trim();
    let resolvedCompany = (input.companyName || '').trim();
    let resolvedPhone = input.phone?.trim();
    let resolvedQuoteNumber = input.quoteNumber;
    let resolvedRequestRef = input.requestRef;
    let resolvedOfferTitle = input.offerTitle;
    let resolvedAmount = Math.round(Number(input.amountFcfa || 0));

    let eventReq: ProviderServiceRequest | undefined;
    let trainReq: TrainingRequestRecord | undefined;
    let crmDoc: ServerCommercialDocument | undefined;

    if (input.sourceType === 'EVENT') {
      eventReq = store.providerRequests.find((r) => r.id === input.sourceId);
      if (!eventReq) {
        return { error: 'Dossier événementiel introuvable.', statusCode: 404 };
      }
      const dep = computeEventDepositState(eventReq);
      if (!dep.isDepositPaid && eventReq.stage !== 'PAYEE') {
        return {
          error: `Création d’accès bloquée : le client doit d’abord payer l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) avant l’envoi des accès portail.`,
          statusCode: 400,
        };
      }
      resolvedName = resolvedName || eventReq.clientName;
      resolvedCompany = resolvedCompany || eventReq.clientCompany;
      resolvedPhone = resolvedPhone || eventReq.clientPhone;
      resolvedQuoteNumber = resolvedQuoteNumber || eventReq.finalQuoteNumber || eventReq.quoteNumber || eventReq.id;
      resolvedRequestRef = resolvedRequestRef || eventReq.requestReference || eventReq.id;
      resolvedOfferTitle = resolvedOfferTitle || eventReq.offerTitle;
      resolvedAmount = resolvedAmount || eventReq.finalClientTotalFcfa || eventReq.amountFcfa || 0;
    } else if (input.sourceType === 'TRAINING') {
      trainReq = store.trainingRequests.find((r) => r.id === input.sourceId);
      if (!trainReq) {
        return { error: 'Dossier de formation introuvable.', statusCode: 404 };
      }
      const dep = computeTrainingDepositState(trainReq);
      if (!dep.isDepositPaid) {
        return {
          error: `Création d’accès bloquée : le client doit d’abord payer l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) avant l’envoi des accès portail.`,
          statusCode: 400,
        };
      }
      resolvedName = resolvedName || trainReq.requesterName;
      resolvedCompany = resolvedCompany || trainReq.organizationName;
      resolvedPhone = resolvedPhone || trainReq.requesterPhone;
      resolvedQuoteNumber = resolvedQuoteNumber || trainReq.finalQuoteNumber || trainReq.quoteNumber || trainReq.reference;
      resolvedRequestRef = resolvedRequestRef || trainReq.reference;
      resolvedOfferTitle = resolvedOfferTitle || trainReq.title;
      resolvedAmount = resolvedAmount || trainReq.finalClientTotalFcfa || trainReq.quotedAmountFcfa || trainReq.budgetEstimatedFcfa || 0;
    } else {
      crmDoc = store.crmDocuments.find((d) => d.id === input.sourceId);
      if (!crmDoc) {
        return { error: 'Document commercial introuvable.', statusCode: 404 };
      }
      const relatedDocs = crmDoc.linkedSourceKey
        ? store.crmDocuments.filter((d) => d.linkedSourceKey === crmDoc!.linkedSourceKey)
        : [crmDoc];
      const totalPaid = relatedDocs.reduce(
        (sum, d) => sum + d.payments.reduce((ps, p) => ps + Number(p.amount || 0), 0),
        0,
      );
      const anyPaidStatus = relatedDocs.some((d) => d.status === 'PAID' || d.status === 'PARTIAL');
      if (totalPaid <= 0 && !anyPaidStatus) {
        return {
          error: 'Création d’accès bloquée : enregistrez d’abord le paiement de l’acompte client sur ce dossier avant de créer et d’envoyer les accès portail.',
          statusCode: 400,
        };
      }
      const totals = resolveDocTotals(crmDoc, deps.calcDocTotals);
      resolvedName = resolvedName || crmDoc.contactName;
      resolvedCompany = resolvedCompany || crmDoc.contactName;
      resolvedQuoteNumber = resolvedQuoteNumber || crmDoc.number;
      resolvedRequestRef = resolvedRequestRef || crmDoc.number;
      resolvedOfferTitle = resolvedOfferTitle || crmDoc.lines[0]?.label || crmDoc.number;
      resolvedAmount = resolvedAmount || totals.ttc;
    }

    const now = new Date().toISOString();
    const hashed = simpleHash(manualPassword);
    const displayName = resolvedName || cleanEmail.split('@')[0];
    const companyName = resolvedCompany || displayName;

    let client = store.clientUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!client) {
      client = {
        id: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        email: cleanEmail,
        name: displayName,
        companyName,
        phone: resolvedPhone,
        passwordHash: hashed,
        temporaryPasswordHash: undefined,
        hasCustomPassword: false,
        status: 'ACTIVE',
        createdAt: now,
      };
      store.clientUsers.push(client);
    } else {
      client.passwordHash = hashed;
      client.temporaryPasswordHash = undefined;
      client.hasCustomPassword = false;
      client.status = 'ACTIVE';
      if (displayName) client.name = displayName;
      if (companyName) client.companyName = companyName;
      if (resolvedPhone) client.phone = resolvedPhone;
    }

    if (eventReq) {
      eventReq.clientAccessSentAt = now;
      eventReq.clientAccessSentByName = input.sentByName;
      eventReq.clientPortalLogin = cleanEmail;
      eventReq.updatedAt = now;
      const ch = findTriPartyChannelForDossier('EVENT', eventReq.id);
      if (ch) {
        ch.clientParticipant.id = client.id;
        ch.clientParticipant.email = client.email;
      }
    }
    if (trainReq) {
      trainReq.clientAccessSentAt = now;
      trainReq.clientAccessSentByName = input.sentByName;
      trainReq.clientPortalLogin = cleanEmail;
      trainReq.updatedAt = now;
      const ch = findTriPartyChannelForDossier('TRAINING', trainReq.id);
      if (ch) {
        ch.clientParticipant.id = client.id;
        ch.clientParticipant.email = client.email;
      }
    }
    if (crmDoc) {
      crmDoc.clientAccessSentAt = now;
      crmDoc.clientAccessSentByName = input.sentByName;
      crmDoc.clientPortalLogin = cleanEmail;
    }

    const portalPath = '/#/connexion?space=client';
    const portalUrl = input.baseOrigin ? `${input.baseOrigin.replace(/\/$/, '')}${portalPath}` : portalPath;

    const dispatch: ClientPortalAccessDispatch = {
      id: `cdisp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      clientId: client.id,
      clientName: client.name,
      companyName: client.companyName,
      email: client.email,
      portalUrl,
      generatedPassword: manualPassword,
      manualPassword,
      createdManually: true,
      passwordWasGenerated: false,
      quoteNumber: resolvedQuoteNumber,
      requestRef: resolvedRequestRef,
      offerTitle: resolvedOfferTitle,
      amountFcfa: resolvedAmount,
      sentByName: input.sentByName,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      sentAt: now,
    };

    accessDispatches.unshift(dispatch);
    if (accessDispatches.length > 150) accessDispatches.length = 150;

    clientNotifications.unshift({
      id: `cnotif-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
      clientEmail: client.email,
      title: `Vos accès Portail Client (${resolvedQuoteNumber}) sont actifs`,
      message: `${input.sentByName} a créé et envoyé vos accès au Portail Client suite au règlement de votre acompte pour « ${resolvedOfferTitle} ».`,
      portalUrl,
      quoteNumber: resolvedQuoteNumber,
      createdAt: now,
      read: false,
    });

    deps.addAuditLog({
      actorId: client.id,
      actorName: input.sentByName,
      actorSpace: 'intranet',
      action: 'CLIENT_PORTAL_ACCESS_MANUALLY_CREATED',
      target: client.email,
      details: `Accès Portail Client créés manuellement et envoyés à ${client.name} (${client.email}) après paiement d’acompte (${resolvedRequestRef}).`,
      severity: 'INFO',
    });

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: client.email,
      clientCompany: client.companyName,
      eventType: 'access:created',
      dossierId: `${input.sourceType === 'CRM_QUOTE' ? 'CRM' : input.sourceType}:${input.sourceId}`,
      message: `Accès Portail Client créés par ${input.sentByName}`,
    });

    return { dispatch };
  }

  function recordClientConfirmationMessage(input: ClientConfirmationMessageInput) {
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const cleanMsg = (input.message || '').trim();
    if (!cleanMsg) return;

    const now = new Date().toISOString();
    const sourceKey = `${input.sourceType}:${input.sourceId}`;
    const roleLabel =
      input.sourceType === 'EVENT'
        ? 'Responsable Événementiel Teranex · Confirmation'
        : 'Responsable de Formation Teranex · Confirmation';

    if (!dossierMessages[sourceKey]) dossierMessages[sourceKey] = [];
    dossierMessages[sourceKey].push({
      id: `cmsg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      senderName: input.confirmedByName,
      senderRole: roleLabel,
      content: cleanMsg,
      createdAt: now,
    });

    if (cleanEmail) {
      clientNotifications.unshift({
        id: `cnotif-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
        clientEmail: cleanEmail,
        title: `Confirmation de prise en charge (${input.requestRef})`,
        message: cleanMsg,
        createdAt: now,
        read: false,
      });
    }

    deps.addAuditLog({
      actorId: 'system-confirmation',
      actorName: input.confirmedByName,
      actorSpace: 'client',
      action: 'CLIENT_REQUEST_CONFIRMATION_RECORDED',
      target: cleanEmail || input.requestRef,
      details: `Message de confirmation enregistré pour ${input.name || cleanEmail || input.requestRef} (${input.offerTitle}).`,
      severity: 'INFO',
    });

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: cleanEmail || undefined,
      clientCompany: input.companyName,
      eventType: 'dossier:confirmed',
      dossierId: sourceKey,
      message: `Demande ${input.requestRef} confirmée`,
    });
  }

  function matchesClient(
    client: ClientUser,
    emailCandidate?: string,
    companyCandidate?: string,
    loginCandidate?: string,
  ): boolean {
    const cEmail = client.email.trim().toLowerCase();
    const cCompany = normText(client.companyName);
    if (emailCandidate && emailCandidate.trim().toLowerCase() === cEmail) return true;
    if (loginCandidate && loginCandidate.trim().toLowerCase() === cEmail) return true;
    if (companyCandidate && cCompany && normText(companyCandidate) === cCompany) return true;
    return false;
  }

  function buildDossierInvoices(docs: ServerCommercialDocument[]): ClientInvoiceDocument[] {
    return docs
      .filter((d) => d.kind === 'CUSTOMER_INVOICE' && d.status !== 'DRAFT')
      .map((inv) => {
        const totals = resolveDocTotals(inv, deps.calcDocTotals);
        const totalPaid = inv.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
        const remaining = Math.max(0, totals.ttc - totalPaid);
        const status: ClientInvoiceDocument['status'] =
          inv.status === 'PAID' || remaining === 0 ? 'PAID' : totalPaid > 0 ? 'PARTIAL' : 'UNPAID';
        return {
          id: inv.id,
          number: inv.number,
          date: inv.date,
          dueDate: inv.date,
          status,
          lines: inv.lines.map((l) => ({
            id: l.id,
            label: l.label,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            vatRate: l.vatRate,
          })),
          payments: inv.payments.map((p) => ({ ...p })),
          totalHtFcfa: totals.ht,
          totalTvaFcfa: totals.tva,
          totalTtcFcfa: totals.ttc,
          totalPaidFcfa: totalPaid,
          remainingFcfa: remaining,
          notes: inv.notes,
        };
      });
  }

  function buildOrderDoc(doc?: ServerCommercialDocument): ClientOrderDocument | undefined {
    if (!doc) return undefined;
    const totals = resolveDocTotals(doc, deps.calcDocTotals);
    const allDelivered = doc.lines.length > 0 && doc.lines.every((l) => l.deliveredQuantity >= l.quantity);
    return {
      id: doc.id,
      number: doc.number,
      date: doc.date,
      status: allDelivered || doc.status === 'DELIVERED' || doc.status === 'PAID' ? 'DELIVERED' : 'CONFIRMED',
      lines: doc.lines.map((l) => ({
        id: l.id,
        label: l.label,
        quantity: l.quantity,
        deliveredQuantity: l.deliveredQuantity,
        unitPrice: l.unitPrice,
        vatRate: l.vatRate,
      })),
      totalTtcFcfa: totals.ttc,
      notes: doc.notes,
    };
  }

  function buildDeliveryDoc(doc?: ServerCommercialDocument): ClientDeliveryDocument | undefined {
    if (!doc) return undefined;
    const conf = deliveryConfirmations[doc.id];
    const allDelivered = doc.lines.length > 0 && doc.lines.every((l) => l.deliveredQuantity >= l.quantity);
    const status: ClientDeliveryDocument['status'] = conf
      ? conf.status
      : allDelivered || doc.status === 'DELIVERED'
      ? 'DELIVERED'
      : 'PARTIAL';
    return {
      id: doc.id,
      number: doc.number,
      date: doc.date,
      status,
      lines: doc.lines.map((l) => ({
        id: l.id,
        label: l.label,
        quantity: l.quantity,
        deliveredQuantity: l.deliveredQuantity,
      })),
      confirmedAt: conf?.confirmedAt,
      confirmedByName: conf?.confirmedByName,
      clientFeedback: conf?.feedback,
      notes: doc.notes,
    };
  }

  function buildEventTimeline(
    reqItem: ProviderServiceRequest,
    hasQuote: boolean,
    orderDoc?: ClientOrderDocument,
    deliveryDoc?: ClientDeliveryDocument,
    invoices: ClientInvoiceDocument[] = [],
  ): ClientOrderTimelineStep[] {
    const dep = computeEventDepositState(reqItem);
    const anyPaid = invoices.some((i) => i.status === 'PAID') || reqItem.stage === 'PAYEE';
    const anyInvoice = invoices.length > 0 || reqItem.stage === 'FACTURE_EMISE' || reqItem.stage === 'PAYEE';
    const hasOrder =
      Boolean(orderDoc) ||
      ['COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE', 'PAYEE'].includes(reqItem.stage);
    const isInProgressOrAfter = ['EN_COURS', 'FACTURE_EMISE', 'PAYEE'].includes(reqItem.stage);
    const isDeclined = reqItem.stage === 'REFUSEE';
    const deliveryConfirmed = deliveryDoc?.status === 'CONFIRMED_BY_CLIENT';

    return [
      {
        key: 'received',
        label: reqItem.clientConfirmedAt ? 'Demande confirmée au client' : 'Demande enregistrée',
        description: reqItem.clientConfirmedAt
          ? `Confirmation envoyée par ${reqItem.clientConfirmedByName || 'Teranex'} : « ${(reqItem.clientConfirmationMessage || '').slice(0, 110)} »`
          : `Dossier ${reqItem.requestReference || reqItem.id} ouvert pour ${reqItem.eventType}.`,
        status: 'DONE',
        timestamp: reqItem.clientConfirmedAt || reqItem.createdAt,
        actorName: reqItem.clientConfirmedByName || reqItem.clientName,
      },
      {
        key: 'quote',
        label: hasQuote ? `Devis ${reqItem.finalQuoteNumber || reqItem.quoteNumber} transmis` : 'Étude & Chiffrage en cours',
        description: hasQuote
          ? `Proposition détaillée prête pour validation client.`
          : 'Nos équipes qualifient votre besoin avec les partenaires.',
        status: hasQuote ? 'DONE' : 'CURRENT',
        timestamp: reqItem.finalQuoteSentAt || reqItem.updatedAt,
        actorName: reqItem.finalQuoteSentByName || reqItem.forwardedByName || 'Équipe Teranex',
      },
      {
        key: 'order',
        label: isDeclined
          ? 'Devis refusé'
          : hasOrder
          ? `Commande ${orderDoc?.number || reqItem.orderNumber || ''} · ${dep.isDepositPaid ? 'Acompte 50% réglé' : 'Acompte 50% requis'}`
          : 'Validation client & Acompte 50%',
        description: isDeclined
          ? 'Le client a décliné le devis.'
          : hasOrder
          ? dep.isDepositPaid
            ? `Acompte de ${new Intl.NumberFormat('fr-FR').format(dep.depositPaidFcfa)} FCFA réglé. Démarrage autorisé.`
            : `Réglez l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) pour autoriser le démarrage.`
          : 'Acceptez le devis et réglez l’acompte de 50% avant démarrage.',
        status: isDeclined || (hasOrder && dep.isDepositPaid) ? 'DONE' : hasQuote || hasOrder ? 'CURRENT' : 'UPCOMING',
        timestamp: dep.depositPaidAt || orderDoc?.date || (hasOrder ? reqItem.updatedAt : undefined),
      },
      {
        key: 'delivery',
        label: deliveryConfirmed
          ? `Réception confirmée (${deliveryDoc?.number})`
          : deliveryDoc
          ? `Bon de livraison ${deliveryDoc.number}`
          : isInProgressOrAfter
          ? 'Prestation en cours'
          : 'Exécution & Livraison',
        description: deliveryConfirmed
          ? `Réception validée par ${deliveryDoc?.confirmedByName}.`
          : deliveryDoc
          ? 'Prestation livrée — en attente de votre confirmation.'
          : isInProgressOrAfter
          ? 'Exécution démarrée après règlement de l’acompte.'
          : 'Démarrage déclenché après réception de l’acompte de 50%.',
        status: deliveryConfirmed ? 'DONE' : deliveryDoc || isInProgressOrAfter ? 'CURRENT' : 'UPCOMING',
        timestamp: deliveryDoc?.confirmedAt || deliveryDoc?.date,
      },
      {
        key: 'payment',
        label: anyPaid ? 'Facture soldée' : anyInvoice ? 'Facturation & Solde' : 'Facturation & Paiement',
        description: anyPaid
          ? 'Paiement intégral confirmé et intégré en comptabilité SYSCOHADA.'
          : anyInvoice
          ? 'Paiement en ligne disponible (Wave, Orange Money, Virement).'
          : 'Facturation et suivi des règlements synchronisés en comptabilité.',
        status: anyPaid ? 'DONE' : anyInvoice ? 'CURRENT' : 'UPCOMING',
        timestamp: invoices[0]?.payments[0]?.date || invoices[0]?.date,
      },
    ];
  }

  function buildOverview(client: ClientUser): ClientPortalOverviewPayload {
    const matchingContacts = store.crmContacts.filter((c) => matchesClient(client, c.email, c.name));
    const contactIds = new Set(matchingContacts.map((c) => c.id));

    const clientDocs = store.crmDocuments.filter(
      (d) =>
        ['QUOTE', 'CUSTOMER_ORDER', 'DELIVERY_NOTE', 'CUSTOMER_INVOICE'].includes(d.kind) &&
        (contactIds.has(d.contactId) || matchesClient(client, d.clientPortalLogin, d.contactName)),
    );

    const consumedDocIds = new Set<string>();
    const dossiers: ClientDossier[] = [];

    // 1. Event Requests (Provider Requests)
    const eventReqs = store.providerRequests.filter((r) =>
      matchesClient(client, r.clientEmail, r.clientCompany, r.clientPortalLogin),
    );

    for (const r of eventReqs) {
      const sourceKey = `EVENT:${r.id}`;
      const linkedDocs = clientDocs.filter(
        (d) =>
          d.linkedSourceKey === sourceKey ||
          d.linkedProviderRequestId === r.id ||
          (r.orderNumber && d.number === r.orderNumber) ||
          (r.invoiceNumber && d.number === r.invoiceNumber),
      );
      linkedDocs.forEach((d) => consumedDocIds.add(d.id));

      const hasClientQuote =
        ['DEVIS_FINAL_CLIENT', 'COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE', 'PAYEE', 'REFUSEE'].includes(r.stage) ||
        Boolean(r.finalClientTotalFcfa || r.finalQuoteNumber);

      const decision = quoteDecisions[sourceKey];
      const totalClientTtc = Math.round(r.finalClientTotalFcfa || r.amountFcfa || 0);
      const taxRatePct = Number(r.taxRatePercent || 0);
      const taxAmountFcfa = Math.max(0, Math.round(r.taxAmountFcfa || 0));
      const extraFeesFcfa = Math.max(0, Math.round(r.extraFeesFcfa || 0));
      const totalHtFcfa = Math.max(0, totalClientTtc - taxAmountFcfa);
      const servicesHtFcfa = Math.max(0, totalHtFcfa - extraFeesFcfa);

      let quoteItems =
        Array.isArray(r.quoteItems) && r.quoteItems.length > 0
          ? (() => {
              const rawSum = r.quoteItems!.reduce(
                (s, x) => s + Number(x.totalFcfa || x.quantity * x.unitPriceFcfa || 0),
                0,
              );
              const ratio = rawSum > 0 && servicesHtFcfa > 0 ? servicesHtFcfa / rawSum : 1;
              let running = 0;
              return r.quoteItems!.map((it, idx) => {
                const isLast = idx === r.quoteItems!.length - 1;
                const rawLine = Number(it.totalFcfa || it.quantity * it.unitPriceFcfa || 0);
                const lineT = isLast
                  ? Math.max(0, servicesHtFcfa - running)
                  : Math.round(rawLine * ratio);
                running += lineT;
                const qty = Math.max(1, Number(it.quantity || 1));
                return {
                  id: it.id,
                  label: it.label,
                  details: it.details,
                  quantity: qty,
                  unitPriceFcfa: Math.round(lineT / qty),
                  vatRate: taxRatePct,
                  totalFcfa: lineT,
                };
              });
            })()
          : [
              {
                id: `evt-line-${r.id}`,
                label: r.offerTitle,
                details: `${r.eventType} · ${r.guestCount} convives`,
                quantity: 1,
                unitPriceFcfa: servicesHtFcfa,
                vatRate: taxRatePct,
                totalFcfa: servicesHtFcfa,
              },
            ];

      if (extraFeesFcfa > 0) {
        quoteItems = [
          ...quoteItems,
          {
            id: `evt-extra-${r.id}`,
            label: r.extraFeesLabel?.trim() || 'Frais supplémentaires & coordination',
            details: 'Frais annexes optionnels',
            quantity: 1,
            unitPriceFcfa: extraFeesFcfa,
            vatRate: taxRatePct,
            totalFcfa: extraFeesFcfa,
          },
        ];
      }

      const quoteDoc: ClientQuoteDocument | undefined = hasClientQuote
        ? {
            quoteNumber: r.finalQuoteNumber || r.quoteNumber || `DEV-EVT-${r.id}`,
            sourceType: 'EVENT',
            status:
              r.stage === 'REFUSEE' || decision?.status === 'DECLINED'
                ? 'DECLINED'
                : ['COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE', 'PAYEE'].includes(r.stage)
                ? 'CONVERTED'
                : decision?.status === 'REVISION_REQUESTED'
                ? 'REVISION_REQUESTED'
                : 'SENT',
            issuedAt: (r.finalQuoteSentAt || r.updatedAt).slice(0, 10),
            notes: r.finalQuoteNotes || r.notes,
            items: quoteItems,
            totalHtFcfa,
            totalTvaFcfa: taxAmountFcfa,
            taxRatePercent: taxRatePct > 0 ? taxRatePct : undefined,
            extraFeesFcfa: extraFeesFcfa > 0 ? extraFeesFcfa : undefined,
            extraFeesLabel: extraFeesFcfa > 0 ? r.extraFeesLabel : undefined,
            totalTtcFcfa: totalClientTtc,
          }
        : undefined;

      const crmOrder = linkedDocs.find((d) => d.kind === 'CUSTOMER_ORDER');
      let orderDoc = buildOrderDoc(crmOrder);
      if (!orderDoc && (r.orderNumber || ['COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE', 'PAYEE'].includes(r.stage))) {
        orderDoc = {
          id: `synth-ord-${r.id}`,
          number: r.orderNumber || `CMD-EVT-${r.id}`,
          date: r.updatedAt.slice(0, 10),
          status: r.stage === 'PAYEE' || r.stage === 'FACTURE_EMISE' ? 'DELIVERED' : r.stage === 'EN_COURS' ? 'IN_PROGRESS' : 'CONFIRMED',
          lines: quoteItems.map((it) => ({
            id: it.id,
            label: it.label,
            quantity: it.quantity,
            deliveredQuantity: r.stage === 'PAYEE' || r.stage === 'FACTURE_EMISE' ? it.quantity : 0,
            unitPrice: it.unitPriceFcfa,
            vatRate: 0,
          })),
          totalTtcFcfa: totalClientTtc,
          notes: r.notes,
        };
      }

      const crmDelivery = linkedDocs.find((d) => d.kind === 'DELIVERY_NOTE');
      const deliveryDoc = buildDeliveryDoc(crmDelivery);

      const invoices = buildDossierInvoices(linkedDocs);
      if (invoices.length === 0 && (r.invoiceNumber || r.stage === 'FACTURE_EMISE' || r.stage === 'PAYEE')) {
        // Ensure every billed event request always has a real payable/paid CRM invoice
        const invNum = r.invoiceNumber || `FAC-EVT-${r.id.toUpperCase()}`;
        const contactId = ensureCrmContactForClient(client);
        const activeOrg = resolveActiveOrgAndManager();
        const resolvedOrgId = r.requesterOrgId || activeOrg?.organizationId || '';
        const createdInv: ServerCommercialDocument = {
          id: `doc-evt-inv-${r.id}`,
          ownerUserId: r.requesterUserId || findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
          organizationId: resolvedOrgId,
          kind: 'CUSTOMER_INVOICE',
          number: invNum,
          date: r.updatedAt.slice(0, 10),
          contactId,
          contactName: r.clientCompany || client.companyName,
          status: r.stage === 'PAYEE' ? 'PAID' : 'VALIDATED',
          lines: quoteItems.map((it) => ({
            id: `l-${it.id}`,
            label: it.label,
            quantity: it.quantity,
            deliveredQuantity: it.quantity,
            unitPrice: it.unitPriceFcfa,
            vatRate: 0,
          })),
          payments:
            r.stage === 'PAYEE'
              ? [
                  {
                    id: `pay-seed-${r.id}`,
                    date: r.updatedAt.slice(0, 10),
                    amount: totalClientTtc,
                    method: 'VIREMENT',
                    reference: `VIR-${invNum}`,
                  },
                ]
              : [],
          notes: `Facture prestation événementielle — ${r.eventType}`,
          linkedProviderRequestId: r.id,
          linkedSourceKey: sourceKey,
        };
        store.crmDocuments.unshift(createdInv);
        consumedDocIds.add(createdInv.id);
        invoices.push(...buildDossierInvoices([createdInv]));
      }

      const stageLabelMap: Record<string, string> = {
        RECUE_ORGANISATEUR: 'Demande reçue · En qualification',
        NOUVELLE_DEMANDE: 'Étude & chiffrage partenaires',
        DEVIS_ENVOYE: 'Proposition en validation interne',
        DEVIS_FINAL_CLIENT: 'Devis client à valider',
        COMMANDE_CONFIRMEE: 'Commande confirmée',
        EN_COURS: 'Prestation en cours',
        FACTURE_EMISE: 'Facturée · En attente de règlement',
        PAYEE: 'Soldée & Clôturée',
        REFUSEE: 'Devis refusé',
      };

      const depEvent = computeEventDepositState(r);
      const triChannelEvent = findTriPartyChannelForDossier('EVENT', r.id);

      dossiers.push({
        id: sourceKey,
        sourceKind: 'EVENT',
        sourceId: r.id,
        reference: r.requestReference || r.finalQuoteNumber || r.orderNumber || r.id.toUpperCase(),
        title: `${r.eventType} — ${r.offerTitle}`,
        category: r.category,
        clientName: r.clientName,
        clientCompany: r.clientCompany,
        clientEmail: r.clientEmail,
        clientPhone: r.clientPhone,
        stage: r.stage,
        stageLabel: stageLabelMap[r.stage] || r.stage,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        scheduledDate: r.eventDate,
        location: r.eventLocation,
        managerName: r.finalQuoteSentByName || r.forwardedByName || 'Coordinateur Événementiel Teranex',
        amountTtcFcfa: totalClientTtc,
        depositRequiredFcfa: depEvent.depositRequiredFcfa,
        depositPaidFcfa: depEvent.depositPaidFcfa,
        depositPaidAt: depEvent.depositPaidAt,
        isDepositPaid: depEvent.isDepositPaid,
        triPartyChannelId: triChannelEvent?.id || r.triPartyChannelId,
        quote: quoteDoc,
        purchaseOrder: orderDoc,
        deliveryNote: deliveryDoc,
        invoices,
        timeline: buildEventTimeline(r, hasClientQuote, orderDoc, deliveryDoc, invoices),
        messages: dossierMessages[sourceKey] || [],
      });
    }

    // 2. Training Requests
    const trainReqs = store.trainingRequests.filter((tr) =>
      matchesClient(client, tr.requesterEmail, tr.organizationName, tr.clientPortalLogin),
    );

    for (const tr of trainReqs) {
      const sourceKey = `TRAINING:${tr.id}`;
      const linkedDocs = clientDocs.filter(
        (d) =>
          d.linkedSourceKey === sourceKey ||
          (tr.conventionNumber && d.number === tr.conventionNumber),
      );
      linkedDocs.forEach((d) => consumedDocIds.add(d.id));

      const hasClientQuote =
        ['DEVIS_FINAL_CLIENT', 'VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE', 'REFUSEE'].includes(tr.stage) ||
        Boolean(tr.finalClientTotalFcfa || tr.finalQuoteNumber);

      const totalClientTtc = Math.round(
        tr.finalClientTotalFcfa || tr.quotedAmountFcfa || tr.budgetEstimatedFcfa || 0,
      );
      const taxRatePct = Number(tr.taxRatePercent || 0);
      const taxAmountFcfa = Math.max(0, Math.round(tr.taxAmountFcfa || 0));
      const extraFeesFcfa = Math.max(0, Math.round(tr.extraFeesFcfa || 0));
      const totalHtFcfa = Math.max(0, totalClientTtc - taxAmountFcfa);
      const servicesHtFcfa = Math.max(0, totalHtFcfa - extraFeesFcfa);

      let quoteItems =
        Array.isArray(tr.quoteItems) && tr.quoteItems.length > 0
          ? (() => {
              const rawSum = tr.quoteItems!.reduce(
                (s, x) => s + Number(x.totalFcfa || x.quantity * x.unitPriceFcfa || 0),
                0,
              );
              const ratio = rawSum > 0 && servicesHtFcfa > 0 ? servicesHtFcfa / rawSum : 1;
              let running = 0;
              return tr.quoteItems!.map((it, idx) => {
                const isLast = idx === tr.quoteItems!.length - 1;
                const rawLine = Number(it.totalFcfa || it.quantity * it.unitPriceFcfa || 0);
                const lineT = isLast
                  ? Math.max(0, servicesHtFcfa - running)
                  : Math.round(rawLine * ratio);
                running += lineT;
                const qty = Math.max(1, Number(it.quantity || 1));
                return {
                  id: it.id,
                  label: it.label,
                  details: it.details,
                  quantity: qty,
                  unitPriceFcfa: Math.round(lineT / qty),
                  vatRate: taxRatePct,
                  totalFcfa: lineT,
                };
              });
            })()
          : [
              {
                id: `trn-line-${tr.id}`,
                label: tr.title,
                details: `${tr.participantsCount} apprenants · ${tr.durationHours}h · ${tr.modality}`,
                quantity: 1,
                unitPriceFcfa: servicesHtFcfa,
                vatRate: taxRatePct,
                totalFcfa: servicesHtFcfa,
              },
            ];

      if (extraFeesFcfa > 0) {
        quoteItems = [
          ...quoteItems,
          {
            id: `trn-extra-${tr.id}`,
            label: tr.extraFeesLabel?.trim() || 'Frais supplémentaires & ingénierie',
            details: 'Frais annexes optionnels',
            quantity: 1,
            unitPriceFcfa: extraFeesFcfa,
            vatRate: taxRatePct,
            totalFcfa: extraFeesFcfa,
          },
        ];
      }

      const decision = quoteDecisions[sourceKey];
      const quoteDoc: ClientQuoteDocument | undefined = hasClientQuote
        ? {
            quoteNumber: tr.finalQuoteNumber || tr.quoteNumber || `DEV-FRM-${tr.id}`,
            sourceType: 'TRAINING',
            status:
              tr.stage === 'REFUSEE' || decision?.status === 'DECLINED'
                ? 'DECLINED'
                : ['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(tr.stage)
                ? 'CONVERTED'
                : decision?.status === 'REVISION_REQUESTED'
                ? 'REVISION_REQUESTED'
                : 'SENT',
            issuedAt: (tr.finalQuoteSentAt || tr.updatedAt).slice(0, 10),
            notes: tr.finalQuoteNotes || tr.objectives,
            items: quoteItems,
            totalHtFcfa,
            totalTvaFcfa: taxAmountFcfa,
            taxRatePercent: taxRatePct > 0 ? taxRatePct : undefined,
            extraFeesFcfa: extraFeesFcfa > 0 ? extraFeesFcfa : undefined,
            extraFeesLabel: extraFeesFcfa > 0 ? tr.extraFeesLabel : undefined,
            totalTtcFcfa: totalClientTtc,
          }
        : undefined;

      const crmOrder = linkedDocs.find((d) => d.kind === 'CUSTOMER_ORDER');
      let orderDoc = buildOrderDoc(crmOrder);
      if (!orderDoc && (tr.conventionNumber || ['VALIDEE_PLANIFIEE', 'EN_COURS', 'TERMINEE'].includes(tr.stage))) {
        orderDoc = {
          id: `synth-tord-${tr.id}`,
          number: tr.conventionNumber || `CMD-FRM-${tr.id}`,
          date: tr.updatedAt.slice(0, 10),
          status: tr.stage === 'TERMINEE' ? 'DELIVERED' : tr.stage === 'EN_COURS' ? 'IN_PROGRESS' : 'CONFIRMED',
          lines: quoteItems.map((it) => ({
            id: it.id,
            label: it.label,
            quantity: it.quantity,
            deliveredQuantity: tr.stage === 'TERMINEE' ? it.quantity : 0,
            unitPrice: it.unitPriceFcfa,
            vatRate: 0,
          })),
          totalTtcFcfa: totalClientTtc,
          notes: tr.objectives,
        };
      }

      const crmDelivery = linkedDocs.find((d) => d.kind === 'DELIVERY_NOTE');
      const deliveryDoc = buildDeliveryDoc(crmDelivery);
      const invoices = buildDossierInvoices(linkedDocs);
      const depTraining = computeTrainingDepositState(tr);
      const triChannelTraining = findTriPartyChannelForDossier('TRAINING', tr.id);
      const anyPaid = invoices.some((i) => i.status === 'PAID');
      const hasOrder = Boolean(orderDoc);
      const deliveryConfirmed = deliveryDoc?.status === 'CONFIRMED_BY_CLIENT';

      const timeline: ClientOrderTimelineStep[] = [
        {
          key: 'received',
          label: tr.clientConfirmedAt ? 'Demande confirmée au client' : 'Demande de formation reçue',
          description: tr.clientConfirmedAt
            ? `Confirmation envoyée par ${tr.clientConfirmedByName || 'Teranex'} : « ${(tr.clientConfirmationMessage || '').slice(0, 110)} »`
            : `${tr.reference} · ${tr.participantsCount} participants (${tr.modality}).`,
          status: 'DONE',
          timestamp: tr.clientConfirmedAt || tr.createdAt,
          actorName: tr.clientConfirmedByName || tr.requesterName,
        },
        {
          key: 'quote',
          label: hasClientQuote ? `Devis ${quoteDoc?.quoteNumber} transmis` : 'Ingénierie & chiffrage pédagogique',
          description: hasClientQuote
            ? 'Programme et devis détaillé disponibles pour accord.'
            : 'Affectation du formateur expert et chiffrage en cours.',
          status: hasClientQuote ? 'DONE' : 'CURRENT',
          timestamp: tr.finalQuoteSentAt || tr.updatedAt,
          actorName: tr.finalQuoteSentByName || tr.forwardedByName || 'Responsable Formation Teranex',
        },
        {
          key: 'order',
          label:
            tr.stage === 'REFUSEE'
              ? 'Devis décliné'
              : hasOrder
              ? `Convention ${orderDoc?.number} · ${depTraining.isDepositPaid ? 'Acompte 50% réglé' : 'Acompte 50% requis'}`
              : 'Accord client & Acompte 50%',
          description: hasOrder
            ? depTraining.isDepositPaid
              ? `Acompte de ${new Intl.NumberFormat('fr-FR').format(depTraining.depositPaidFcfa)} FCFA réglé. Démarrage autorisé.`
              : `Réglez l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(depTraining.depositRequiredFcfa)} FCFA) pour lancer la session.`
            : 'Validez le devis et réglez l’acompte de 50% avant démarrage.',
          status: tr.stage === 'REFUSEE' || (hasOrder && depTraining.isDepositPaid) ? 'DONE' : hasClientQuote || hasOrder ? 'CURRENT' : 'UPCOMING',
          timestamp: depTraining.depositPaidAt || orderDoc?.date,
        },
        {
          key: 'delivery',
          label: deliveryConfirmed ? `Attestation de réalisation confirmée (${deliveryDoc?.number})` : deliveryDoc ? `Bon de livraison / émargement ${deliveryDoc.number}` : 'Déroulement session & émargement',
          description: deliveryConfirmed
            ? `Réception pédagogique confirmée par ${deliveryDoc?.confirmedByName}.`
            : tr.stage === 'EN_COURS' || tr.stage === 'TERMINEE'
            ? 'Session en cours / livrée avec suivi des présences.'
            : 'Démarrage déclenché après réception de l’acompte de 50%.',
          status: deliveryConfirmed || tr.stage === 'TERMINEE' ? 'DONE' : tr.stage === 'EN_COURS' ? 'CURRENT' : 'UPCOMING',
          timestamp: tr.desiredStartDate,
        },
        {
          key: 'payment',
          label: anyPaid ? 'Facture soldée' : invoices.length > 0 ? 'Facturation & Solde' : 'Facturation',
          description: anyPaid
            ? 'Règlement validé et comptabilisé en SYSCOHADA.'
            : invoices.length > 0
            ? 'Paiement en ligne disponible (Wave, Orange Money, Virement).'
            : 'Facturation et suivi des règlements synchronisés en comptabilité.',
          status: anyPaid ? 'DONE' : invoices.length > 0 ? 'CURRENT' : 'UPCOMING',
        },
      ];

      const combinedMessages: ClientDossierMessage[] = [
        ...tr.messages.map((m) => ({
          id: m.id,
          senderName: m.senderName,
          senderRole: m.senderRole,
          content: m.content,
          createdAt: m.createdAt,
        })),
        ...(dossierMessages[sourceKey] || []),
      ];

      const stageLabelMap: Record<string, string> = {
        RECUE_RESPONSABLE_FORMATION: 'Reçue par le Pôle Formation',
        NOUVELLE_DEMANDE: 'En qualification pédagogique',
        ANALYSE_BESOIN: 'Analyse du besoin',
        DEVIS_ENVOYE: 'Chiffrage interne reçu',
        DEVIS_FINAL_CLIENT: 'Devis client à valider',
        VALIDEE_PLANIFIEE: 'Commande confirmée · Session planifiée',
        EN_COURS: 'Formation en cours',
        TERMINEE: 'Formation terminée',
        REFUSEE: 'Devis refusé',
      };

      dossiers.push({
        id: sourceKey,
        sourceKind: 'TRAINING',
        sourceId: tr.id,
        reference: tr.reference,
        title: tr.title,
        category: tr.category,
        clientName: tr.requesterName,
        clientCompany: tr.organizationName,
        clientEmail: tr.requesterEmail,
        clientPhone: tr.requesterPhone,
        stage: tr.stage,
        stageLabel: stageLabelMap[tr.stage] || tr.stage,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
        scheduledDate: tr.desiredStartDate,
        location: tr.locationOrCity,
        managerName: tr.finalQuoteSentByName || tr.instructorName || 'Responsable Formation Teranex',
        amountTtcFcfa: totalClientTtc,
        depositRequiredFcfa: depTraining.depositRequiredFcfa,
        depositPaidFcfa: depTraining.depositPaidFcfa,
        depositPaidAt: depTraining.depositPaidAt,
        isDepositPaid: depTraining.isDepositPaid,
        triPartyChannelId: triChannelTraining?.id || tr.triPartyChannelId,
        quote: quoteDoc,
        purchaseOrder: orderDoc,
        deliveryNote: deliveryDoc,
        invoices,
        timeline,
        messages: combinedMessages,
      });
    }

    // 3. Direct CRM Commercial Documents (grouped by linkedSourceKey or doc.id)
    const remainingDocs = clientDocs.filter(
      (d) => !consumedDocIds.has(d.id) && !(d.kind === 'QUOTE' && d.status === 'DRAFT'),
    );
    const crmGroups = new Map<string, ServerCommercialDocument[]>();
    for (const d of remainingDocs) {
      const groupKey = d.linkedSourceKey || `CRM:${d.id}`;
      const list = crmGroups.get(groupKey) || [];
      list.push(d);
      crmGroups.set(groupKey, list);
    }

    for (const [groupKey, groupDocs] of crmGroups.entries()) {
      const quote = groupDocs.find((d) => d.kind === 'QUOTE');
      const order = groupDocs.find((d) => d.kind === 'CUSTOMER_ORDER');
      const delivery = groupDocs.find((d) => d.kind === 'DELIVERY_NOTE');
      const groupInvoices = buildDossierInvoices(groupDocs);
      const primary = groupDocs[0];
      const primaryTotals = resolveDocTotals(primary, deps.calcDocTotals);

      const decision = quoteDecisions[groupKey];
      const quoteObj: ClientQuoteDocument | undefined = quote
        ? (() => {
            const qt = resolveDocTotals(quote, deps.calcDocTotals);
            return {
              quoteNumber: quote.number,
              sourceType: 'CRM',
              status:
                decision?.status === 'DECLINED'
                  ? 'DECLINED'
                  : order || groupInvoices.length > 0
                  ? 'CONVERTED'
                  : decision?.status === 'REVISION_REQUESTED'
                  ? 'REVISION_REQUESTED'
                  : 'SENT',
              issuedAt: quote.date,
              notes: quote.notes,
              items: quote.lines.map((l) => ({
                id: l.id,
                label: l.label,
                quantity: l.quantity,
                unitPriceFcfa: l.unitPrice,
                vatRate: l.vatRate,
                totalFcfa: Math.round(l.quantity * l.unitPrice * (1 + l.vatRate / 100)),
              })),
              totalHtFcfa: qt.ht,
              totalTvaFcfa: qt.tva,
              totalTtcFcfa: qt.ttc,
            };
          })()
        : undefined;

      const orderObj = buildOrderDoc(order);
      const deliveryObj = buildDeliveryDoc(delivery);
      const allPaid = groupInvoices.length > 0 && groupInvoices.every((i) => i.status === 'PAID');
      const hasPartialOrUnpaid = groupInvoices.some((i) => i.status !== 'PAID');
      const deliveryConfirmed = deliveryObj?.status === 'CONFIRMED_BY_CLIENT';

      let stage = 'DEVIS_ENVOYE';
      let stageLabel = 'Devis à valider';
      if (decision?.status === 'DECLINED') {
        stage = 'REFUSEE';
        stageLabel = 'Devis refusé';
      } else if (allPaid) {
        stage = 'PAYEE';
        stageLabel = 'Facture soldée';
      } else if (hasPartialOrUnpaid) {
        stage = groupInvoices.some((i) => i.status === 'PARTIAL') ? 'PAIEMENT_PARTIEL' : 'FACTURE_EMISE';
        stageLabel = groupInvoices.some((i) => i.status === 'PARTIAL')
          ? 'Facture partiellement réglée'
          : 'Facture impayée · À régler';
      } else if (deliveryObj) {
        stage = deliveryConfirmed ? 'LIVRAISON_CONFIRMEE' : 'LIVREE';
        stageLabel = deliveryConfirmed ? 'Livraison confirmée' : 'Livré · En attente confirmation';
      } else if (orderObj) {
        stage = 'COMMANDE_CONFIRMEE';
        stageLabel = 'Bon de commande confirmé';
      }

      const timeline: ClientOrderTimelineStep[] = [
        {
          key: 'quote',
          label: quoteObj ? `Devis ${quoteObj.quoteNumber}` : 'Dossier commercial',
          description: quoteObj ? 'Proposition commerciale transmise.' : `Ouvert sur ${primary.number}.`,
          status: 'DONE',
          timestamp: (quote?.date || primary.date),
        },
        {
          key: 'order',
          label: orderObj ? `Bon de commande ${orderObj.number}` : 'Confirmation de commande',
          description: orderObj ? 'Bon de commande émis et validé.' : 'En attente de validation du devis.',
          status: orderObj ? 'DONE' : quoteObj && decision?.status !== 'DECLINED' ? 'CURRENT' : 'UPCOMING',
          timestamp: orderObj?.date,
        },
        {
          key: 'delivery',
          label: deliveryConfirmed
            ? `Réception confirmée (${deliveryObj?.number})`
            : deliveryObj
            ? `Bon de livraison ${deliveryObj.number}`
            : 'Livraison / Exécution',
          description: deliveryConfirmed
            ? `Réception validée par ${deliveryObj?.confirmedByName}.`
            : deliveryObj
            ? 'Bon de livraison émis — confirmez la réception.'
            : 'En préparation logistique.',
          status: deliveryConfirmed || allPaid ? 'DONE' : deliveryObj || orderObj ? 'CURRENT' : 'UPCOMING',
          timestamp: deliveryObj?.confirmedAt || deliveryObj?.date,
        },
        {
          key: 'invoice',
          label: allPaid
            ? `Facture soldée (${groupInvoices[0]?.number})`
            : hasPartialOrUnpaid
            ? `Facture à régler (${groupInvoices[0]?.number})`
            : 'Facturation & Paiement',
          description: allPaid
            ? 'Règlement complet confirmé et comptabilisé.'
            : hasPartialOrUnpaid
            ? `Solde restant dû : ${new Intl.NumberFormat('fr-FR').format(groupInvoices.reduce((s, i) => s + i.remainingFcfa, 0))} FCFA.`
            : 'Facture générée à l’issue de la livraison.',
          status: allPaid ? 'DONE' : hasPartialOrUnpaid ? 'CURRENT' : 'UPCOMING',
          timestamp: groupInvoices[0]?.payments[0]?.date || groupInvoices[0]?.date,
        },
      ];

      dossiers.push({
        id: groupKey,
        sourceKind: 'CRM',
        sourceId: primary.id,
        reference: quoteObj?.quoteNumber || orderObj?.number || primary.number,
        title: primary.lines[0]?.label || `Dossier ${primary.number}`,
        category: 'Prestation & Conseil Teranex',
        clientName: client.name,
        clientCompany: primary.contactName,
        clientEmail: client.email,
        clientPhone: client.phone,
        stage,
        stageLabel,
        createdAt: primary.date,
        updatedAt: primary.date,
        managerName: 'Direction Commerciale Teranex',
        amountTtcFcfa: groupInvoices[0]?.totalTtcFcfa || orderObj?.totalTtcFcfa || quoteObj?.totalTtcFcfa || primaryTotals.ttc,
        quote: quoteObj,
        purchaseOrder: orderObj,
        deliveryNote: deliveryObj,
        invoices: groupInvoices,
        timeline,
        messages: dossierMessages[groupKey] || [],
      });
    }

    dossiers.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const allInvoices = dossiers.flatMap((d) =>
      d.invoices.map((inv) => ({
        ...inv,
        dossierId: d.id,
        dossierTitle: d.title,
        dossierRef: d.reference,
      })),
    );

    const unpaidInvoices = allInvoices.filter((i) => i.status !== 'PAID');
    const paidInvoices = allInvoices.filter((i) => i.status === 'PAID');

    const myNotifications = clientNotifications
      .filter((n) => n.clientEmail.toLowerCase() === client.email.toLowerCase())
      .map(({ clientEmail: _ignored, ...rest }) => rest);

    const myDispatches = accessDispatches.filter(
      (d) => d.email.toLowerCase() === client.email.toLowerCase(),
    );

    return {
      client: {
        id: client.id,
        name: client.name,
        email: client.email,
        companyName: client.companyName,
        phone: client.phone,
        createdAt: client.createdAt || '2026-10-01T09:00:00Z',
        lastLoginAt: client.lastLoginAt,
        hasCustomPassword: client.hasCustomPassword !== false,
      },
      kpis: {
        totalDossiers: dossiers.length,
        pendingQuotesCount: dossiers.filter((d) => d.quote && d.quote.status === 'SENT').length,
        activeOrdersCount: dossiers.filter((d) => d.purchaseOrder && d.purchaseOrder.status !== 'DELIVERED').length,
        deliveriesToConfirmCount: dossiers.filter(
          (d) => d.deliveryNote && d.deliveryNote.status !== 'CONFIRMED_BY_CLIENT',
        ).length,
        unpaidInvoicesCount: unpaidInvoices.length,
        paidInvoicesCount: paidInvoices.length,
        unpaidTotalFcfa: unpaidInvoices.reduce((s, i) => s + i.remainingFcfa, 0),
        paidTotalFcfa: paidInvoices.reduce((s, i) => s + i.totalTtcFcfa, 0) +
          unpaidInvoices.reduce((s, i) => s + i.totalPaidFcfa, 0),
      },
      dossiers,
      invoices: allInvoices,
      notifications: myNotifications,
      accessDispatches: myDispatches,
    };
  }

  function requireClientActor(req: Request, res: Response): ClientUser | null {
    const actor = deps.getActiveActor(req);
    if (!actor || actor.space !== 'client') {
      res.status(401).json({ error: 'Authentification Portail Client requise.' });
      return null;
    }
    const client = store.clientUsers.find((u) => u.id === actor.id);
    if (!client || client.status === 'SUSPENDED') {
      res.status(403).json({ error: 'Compte client introuvable ou suspendu.' });
      return null;
    }
    return client;
  }

  // --- SSE Real-Time Order Tracking Stream ---
  app.get('/api/client/stream', (req: Request, res: Response) => {
    const actor = deps.resolveSseActor(req);
    if (!actor || actor.space !== 'client') {
      return res.status(401).json({ error: 'Authentification client requise.' });
    }
    const client = store.clientUsers.find((u) => u.id === actor.id);
    if (!client) return res.status(401).json({ error: 'Compte client introuvable.' });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('connected', { clientId: client.id, email: client.email, timestamp: new Date().toISOString() });

    const listener = (evt: {
      clientEmail?: string;
      clientCompany?: string;
      eventType: string;
      dossierId?: string;
      message?: string;
      timestamp: string;
    }) => {
      if (matchesClient(client, evt.clientEmail, evt.clientCompany)) {
        sendEvent('client_update', evt);
      }
    };

    clientRealtimeBus.on('client_event', listener);
    const keepAlive = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      clientRealtimeBus.off('client_event', listener);
    });
  });

  // --- Client Dashboard Overview ---
  app.get('/api/client/overview', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;
    return res.json(buildOverview(client));
  });

  // --- Client Quote Response: ACCEPT (-> Bon de commande), DECLINE, REQUEST_REVISION ---
  app.post('/api/client/dossiers/:sourceKind/:sourceId/quote-response', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const { sourceKind, sourceId } = req.params;
    const { action, comment } = req.body as {
      action?: 'ACCEPT' | 'DECLINE' | 'REQUEST_REVISION';
      comment?: string;
    };

    if (!action || !['ACCEPT', 'DECLINE', 'REQUEST_REVISION'].includes(action)) {
      return res.status(400).json({ error: 'Action invalide (ACCEPT, DECLINE ou REQUEST_REVISION).' });
    }

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const sourceKey = `${sourceKind}:${sourceId}`;

    if (sourceKind === 'EVENT') {
      const reqItem = store.providerRequests.find(
        (r) => r.id === sourceId && matchesClient(client, r.clientEmail, r.clientCompany),
      );
      if (!reqItem) return res.status(404).json({ error: 'Dossier événementiel introuvable.' });

      if (action === 'ACCEPT') {
        reqItem.stage = 'COMMANDE_CONFIRMEE';
        if (!reqItem.orderNumber) {
          reqItem.orderNumber = `CMD-PRV-${new Date().getFullYear()}-${String(
            store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_ORDER').length + 25,
          ).padStart(3, '0')}`;
        }
        reqItem.updatedAt = now;

        const contactId = ensureCrmContactForClient(client);
        const totalClientTtc = Math.round(reqItem.finalClientTotalFcfa || reqItem.amountFcfa);
        if (totalClientTtc > 0) {
          reqItem.depositRequiredFcfa = Math.round(totalClientTtc * 0.5);
        }
        const existingOrder = store.crmDocuments.find(
          (d) => d.kind === 'CUSTOMER_ORDER' && (d.linkedSourceKey === sourceKey || d.number === reqItem.orderNumber),
        );
        if (!existingOrder) {
          const activeOrg = resolveActiveOrgAndManager();
          const resolvedOrgId = reqItem.requesterOrgId || activeOrg?.organizationId || '';
          store.crmDocuments.unshift({
            id: `doc-ord-cli-${Date.now()}`,
            ownerUserId: reqItem.requesterUserId || findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
            organizationId: resolvedOrgId,
            kind: 'CUSTOMER_ORDER',
            number: reqItem.orderNumber,
            date: today,
            contactId,
            contactName: reqItem.clientCompany || client.companyName,
            status: 'VALIDATED',
            lines: [
              {
                id: `l-ord-${Date.now()}`,
                label: `${reqItem.eventType} — ${reqItem.offerTitle}`,
                quantity: 1,
                deliveredQuantity: 0,
                unitPrice: totalClientTtc,
                vatRate: 0,
              },
            ],
            payments: [],
            notes: `Bon de commande validé par ${client.name} depuis le Portail Client.${comment ? ` Note : ${comment.trim()}` : ''}`,
            linkedProviderRequestId: reqItem.id,
            linkedSourceKey: sourceKey,
          });
        }
        const existingInvoice = store.crmDocuments.find(
          (d) => d.kind === 'CUSTOMER_INVOICE' && (d.linkedSourceKey === sourceKey || (reqItem.invoiceNumber && d.number === reqItem.invoiceNumber)),
        );
        if (!existingInvoice && totalClientTtc > 0) {
          const activeOrg = resolveActiveOrgAndManager();
          const resolvedOrgId = reqItem.requesterOrgId || activeOrg?.organizationId || '';
          const invSeq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_INVOICE').length + 25;
          const invNum = `FAC-EVT-${new Date().getFullYear()}-${String(invSeq).padStart(3, '0')}`;
          const newInv: ServerCommercialDocument = {
            id: `doc-evt-inv-${Date.now()}`,
            ownerUserId: reqItem.requesterUserId || findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
            organizationId: resolvedOrgId,
            kind: 'CUSTOMER_INVOICE',
            number: invNum,
            date: today,
            contactId,
            contactName: reqItem.clientCompany || client.companyName,
            status: 'VALIDATED',
            lines: [
              {
                id: `l-einv-${Date.now()}`,
                label: `${reqItem.eventType} — ${reqItem.offerTitle} (Acompte 50% requis avant démarrage)`,
                quantity: 1,
                deliveredQuantity: 0,
                unitPrice: totalClientTtc,
                vatRate: 0,
              },
            ],
            payments: [],
            notes: `Facture générée suite à l’acceptation du devis ${reqItem.finalQuoteNumber || reqItem.quoteNumber || ''} — Acompte de 50% (${new Intl.NumberFormat('fr-FR').format(Math.round(totalClientTtc * 0.5))} FCFA) requis avant démarrage.`,
            linkedSourceKey: sourceKey,
          };
          store.crmDocuments.unshift(newInv);
          reqItem.invoiceNumber = invNum;
          deps.syncDocumentToAccounting(newInv, client.name);
        }
        deps.syncProviderCommission?.(reqItem);
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'ACCEPTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
        const notifOrg = resolveActiveOrgAndManager(reqItem.requesterOrgId);
        const notifUserId = reqItem.requesterUserId || (notifOrg ? findOrgManagerUserId(notifOrg.organizationId) || notifOrg.managerUserId : '');
        if (notifUserId && notifOrg?.organizationId) {
          deps.pushNotification?.({
            userId: notifUserId,
            organizationId: notifOrg.organizationId,
            title: `Devis accepté par ${client.name} (${reqItem.orderNumber})`,
            message: `Le client ${reqItem.clientCompany} a validé son devis et généré le bon de commande ${reqItem.orderNumber}.`,
            category: 'WORKFLOW',
            priority: 'HAUTE',
            channelsSent: ['IN_APP'],
            targetSection: 'events',
          });
        }
      } else if (action === 'DECLINE') {
        reqItem.stage = 'REFUSEE';
        reqItem.updatedAt = now;
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'DECLINED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
      } else {
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'REVISION_REQUESTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
      }

      if (comment?.trim()) {
        const list = dossierMessages[sourceKey] || [];
        list.push({
          id: `cdm-${Date.now()}`,
          senderName: client.name,
          senderRole: `Client · ${client.companyName}`,
          content: `[${action === 'ACCEPT' ? 'Bon pour accord' : action === 'DECLINE' ? 'Refus devis' : 'Demande de révision'}] ${comment.trim()}`,
          createdAt: now,
        });
        dossierMessages[sourceKey] = list;
      }
    } else if (sourceKind === 'TRAINING') {
      const tr = store.trainingRequests.find(
        (r) => r.id === sourceId && matchesClient(client, r.requesterEmail, r.organizationName),
      );
      if (!tr) return res.status(404).json({ error: 'Dossier de formation introuvable.' });

      if (action === 'ACCEPT') {
        tr.stage = 'VALIDEE_PLANIFIEE';
        if (!tr.conventionNumber) {
          tr.conventionNumber = `CMD-FRM-${new Date().getFullYear()}-${String(
            store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_ORDER').length + 35,
          ).padStart(3, '0')}`;
        }
        tr.updatedAt = now;
        tr.history.unshift({
          id: `trh-${Date.now()}`,
          actorName: client.name,
          action: `Devis accepté par le client · Bon de commande ${tr.conventionNumber} généré`,
          stage: 'VALIDEE_PLANIFIEE',
          timestamp: now,
        });

        const contactId = ensureCrmContactForClient(client);
        const totalClientTtc = Math.round(tr.finalClientTotalFcfa || tr.quotedAmountFcfa || tr.budgetEstimatedFcfa || 0);
        if (totalClientTtc > 0) {
          tr.depositRequiredFcfa = Math.round(totalClientTtc * 0.5);
        }
        const existingOrder = store.crmDocuments.find(
          (d) => d.kind === 'CUSTOMER_ORDER' && (d.linkedSourceKey === sourceKey || d.number === tr.conventionNumber),
        );
        if (!existingOrder) {
          const activeOrg = resolveActiveOrgAndManager();
          const resolvedOrgId = activeOrg?.organizationId || '';
          store.crmDocuments.unshift({
            id: `doc-tord-cli-${Date.now()}`,
            ownerUserId: findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
            organizationId: resolvedOrgId,
            kind: 'CUSTOMER_ORDER',
            number: tr.conventionNumber,
            date: today,
            contactId,
            contactName: tr.organizationName || client.companyName,
            status: 'VALIDATED',
            lines: [
              {
                id: `l-tord-${Date.now()}`,
                label: tr.title,
                quantity: 1,
                deliveredQuantity: 0,
                unitPrice: totalClientTtc,
                vatRate: 0,
              },
            ],
            payments: [],
            notes: `Bon de commande formation validé par ${client.name} depuis le Portail Client.`,
            linkedSourceKey: sourceKey,
          });
        }
        const existingInvoice = store.crmDocuments.find(
          (d) => d.kind === 'CUSTOMER_INVOICE' && d.linkedSourceKey === sourceKey,
        );
        if (!existingInvoice && totalClientTtc > 0) {
          const activeOrg = resolveActiveOrgAndManager();
          const resolvedOrgId = activeOrg?.organizationId || '';
          const invSeq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_INVOICE').length + 35;
          const invNum = `FAC-FRM-${new Date().getFullYear()}-${String(invSeq).padStart(3, '0')}`;
          const newInv: ServerCommercialDocument = {
            id: `doc-tinv-cli-${Date.now()}`,
            ownerUserId: findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
            organizationId: resolvedOrgId,
            kind: 'CUSTOMER_INVOICE',
            number: invNum,
            date: today,
            contactId,
            contactName: tr.organizationName || client.companyName,
            status: 'VALIDATED',
            lines: [
              {
                id: `l-tinv-${Date.now()}`,
                label: `${tr.title} (Acompte 50% requis avant démarrage)`,
                quantity: 1,
                deliveredQuantity: 0,
                unitPrice: totalClientTtc,
                vatRate: 0,
              },
            ],
            payments: [],
            notes: `Facture générée suite à la validation du devis ${tr.finalQuoteNumber || tr.quoteNumber || ''} — Acompte de 50% (${new Intl.NumberFormat('fr-FR').format(Math.round(totalClientTtc * 0.5))} FCFA) requis avant démarrage.`,
            linkedSourceKey: sourceKey,
          };
          store.crmDocuments.unshift(newInv);
          deps.syncDocumentToAccounting(newInv, client.name);
        }
        deps.syncTrainingCommission?.(tr);
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'ACCEPTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
        const trNotifOrg = resolveActiveOrgAndManager();
        const trNotifUser = trNotifOrg ? findOrgManagerUserId(trNotifOrg.organizationId) || trNotifOrg.managerUserId : '';
        if (trNotifUser && trNotifOrg?.organizationId) {
          deps.pushNotification?.({
            userId: trNotifUser,
            organizationId: trNotifOrg.organizationId,
            title: `Devis formation accepté (${tr.conventionNumber})`,
            message: `${client.name} (${client.companyName}) a validé le devis pour « ${tr.title} ».`,
            category: 'WORKFLOW',
            priority: 'HAUTE',
            channelsSent: ['IN_APP'],
            targetSection: 'training',
          });
        }
      } else if (action === 'DECLINE') {
        tr.stage = 'REFUSEE';
        tr.updatedAt = now;
        tr.history.unshift({
          id: `trh-${Date.now()}`,
          actorName: client.name,
          action: `Devis décliné par le client${comment ? ` : ${comment.trim()}` : ''}`,
          stage: 'REFUSEE',
          timestamp: now,
        });
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'DECLINED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
      } else {
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'REVISION_REQUESTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
      }

      if (comment?.trim()) {
        tr.messages.push({
          id: `trm-${Date.now()}`,
          senderId: client.id,
          senderName: client.name,
          senderRole: `Client · ${client.companyName}`,
          content: `[${action === 'ACCEPT' ? 'Validation devis' : action === 'DECLINE' ? 'Refus devis' : 'Demande de révision'}] ${comment.trim()}`,
          createdAt: now,
        });
      }
      deps.broadcastTrainingEvent?.({ eventType: 'training_request:updated', request: tr });
    } else if (sourceKind === 'CRM') {
      const quoteDoc = store.crmDocuments.find((d) => d.id === sourceId && d.kind === 'QUOTE');
      if (!quoteDoc) return res.status(404).json({ error: 'Devis commercial introuvable.' });
      const groupKey = quoteDoc.linkedSourceKey || `CRM:${quoteDoc.id}`;
      quoteDoc.linkedSourceKey = groupKey;

      if (action === 'ACCEPT') {
        quoteDoc.status = 'VALIDATED';
        const seq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_ORDER').length + 20;
        const orderNum = `CMD-2026-${String(seq).padStart(3, '0')}`;
        const existingOrder = store.crmDocuments.find(
          (d) => d.kind === 'CUSTOMER_ORDER' && d.linkedSourceKey === groupKey,
        );
        if (!existingOrder) {
          store.crmDocuments.unshift({
            id: `doc-crm-ord-${Date.now()}`,
            ownerUserId: quoteDoc.ownerUserId,
            organizationId: quoteDoc.organizationId,
            kind: 'CUSTOMER_ORDER',
            number: orderNum,
            date: today,
            contactId: quoteDoc.contactId,
            contactName: quoteDoc.contactName,
            status: 'VALIDATED',
            lines: quoteDoc.lines.map((l) => ({ ...l, id: `l-o-${Date.now()}-${Math.random().toString(36).slice(2, 4)}` })),
            payments: [],
            notes: `Bon de commande généré automatiquement suite à l’acceptation du devis ${quoteDoc.number} par ${client.name}.`,
            linkedSourceKey: groupKey,
          });
        }
        const contact = store.crmContacts.find((c) => c.id === quoteDoc.contactId);
        if (contact) {
          contact.pipelineStage = 'GAGNE';
          contact.type = 'CLIENT';
        }
        store.crmActivities.unshift({
          id: `act-cli-${Date.now()}`,
          ownerUserId: quoteDoc.ownerUserId,
          organizationId: quoteDoc.organizationId,
          contactId: quoteDoc.contactId,
          contactName: quoteDoc.contactName,
          kind: 'DOCUMENT',
          summary: `Devis ${quoteDoc.number} accepté par le client (${client.name}) — Bon de commande ${orderNum} généré.`,
          createdAt: now.slice(0, 16).replace('T', ' '),
          author: client.name,
        });
        quoteDecisions[groupKey] = {
          sourceKey: groupKey,
          status: 'ACCEPTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
        deps.pushNotification?.({
          userId: quoteDoc.ownerUserId,
          organizationId: quoteDoc.organizationId,
          title: `Devis ${quoteDoc.number} accepté par ${client.name}`,
          message: `Bon de commande ${orderNum} créé automatiquement via le Portail Client.`,
          category: 'WORKFLOW',
          priority: 'HAUTE',
          channelsSent: ['IN_APP'],
          targetSection: 'crm',
        });
      } else {
        quoteDecisions[groupKey] = {
          sourceKey: groupKey,
          status: action === 'DECLINE' ? 'DECLINED' : 'REVISION_REQUESTED',
          comment: comment?.trim(),
          decidedAt: now,
          decidedByName: client.name,
        };
      }

      if (comment?.trim()) {
        const list = dossierMessages[groupKey] || [];
        list.push({
          id: `cdm-${Date.now()}`,
          senderName: client.name,
          senderRole: `Client · ${client.companyName}`,
          content: `[${action === 'ACCEPT' ? 'Bon pour accord' : action === 'DECLINE' ? 'Refus devis' : 'Demande de révision'}] ${comment.trim()}`,
          createdAt: now,
        });
        dossierMessages[groupKey] = list;
      }
    } else {
      return res.status(400).json({ error: 'Type de dossier inconnu.' });
    }

    deps.addAuditLog({
      actorId: client.id,
      actorName: client.name,
      actorSpace: 'client',
      action: `CLIENT_QUOTE_${action}`,
      target: sourceKey,
      details: `${client.name} (${client.companyName}) : ${action} sur devis ${sourceKey}.`,
      severity: 'INFO',
    });

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: client.email,
      clientCompany: client.companyName,
      eventType: `quote:${action.toLowerCase()}`,
      dossierId: sourceKey,
    });

    return res.json(buildOverview(client));
  });

  // --- Confirm Delivery Note Receipt (or Report Issue) ---
  app.post('/api/client/deliveries/:docId/confirm', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const blDoc = store.crmDocuments.find(
      (d) => d.id === req.params.docId && d.kind === 'DELIVERY_NOTE',
    );
    if (!blDoc) return res.status(404).json({ error: 'Bon de livraison introuvable.' });

    const { status, feedback } = req.body as {
      status?: 'CONFIRMED_BY_CLIENT' | 'ISSUE_REPORTED';
      feedback?: string;
    };
    const nextStatus = status === 'ISSUE_REPORTED' ? 'ISSUE_REPORTED' : 'CONFIRMED_BY_CLIENT';
    const now = new Date().toISOString();

    if (nextStatus === 'CONFIRMED_BY_CLIENT') {
      blDoc.status = 'DELIVERED';
      blDoc.lines = blDoc.lines.map((l) => ({ ...l, deliveredQuantity: l.quantity }));
    }

    deliveryConfirmations[blDoc.id] = {
      docId: blDoc.id,
      status: nextStatus,
      feedback: feedback?.trim() || undefined,
      confirmedAt: now,
      confirmedByName: client.name,
    };

    const groupKey = blDoc.linkedSourceKey || `CRM:${blDoc.id}`;
    if (nextStatus === 'CONFIRMED_BY_CLIENT') {
      const hasInvoice = store.crmDocuments.some(
        (d) => d.kind === 'CUSTOMER_INVOICE' && d.linkedSourceKey === groupKey,
      );
      if (!hasInvoice) {
        const seq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_INVOICE').length + 10;
        const invDoc: ServerCommercialDocument = {
          id: `doc-inv-cli-${Date.now()}`,
          ownerUserId: blDoc.ownerUserId,
          organizationId: blDoc.organizationId,
          kind: 'CUSTOMER_INVOICE',
          number: `FAC-2026-${String(seq).padStart(3, '0')}`,
          date: now.slice(0, 10),
          contactId: blDoc.contactId,
          contactName: blDoc.contactName,
          status: 'VALIDATED',
          lines: blDoc.lines.map((l) => ({ ...l, id: `l-i-${Date.now()}-${Math.random().toString(36).slice(2, 4)}` })),
          payments: [],
          notes: `Facture générée automatiquement après confirmation du bon de livraison ${blDoc.number}.`,
          linkedSourceKey: groupKey,
        };
        store.crmDocuments.unshift(invDoc);
        deps.syncDocumentToAccounting(invDoc, client.name);
      }
    }

    store.crmActivities.unshift({
      id: `act-bl-${Date.now()}`,
      ownerUserId: blDoc.ownerUserId,
      organizationId: blDoc.organizationId,
      contactId: blDoc.contactId,
      contactName: blDoc.contactName,
      kind: 'DOCUMENT',
      summary:
        nextStatus === 'CONFIRMED_BY_CLIENT'
          ? `Bon de livraison ${blDoc.number} confirmé conforme par ${client.name}.`
          : `Réserve signalée sur le bon de livraison ${blDoc.number} par ${client.name} : ${feedback || 'Vérification requise'}.`,
      createdAt: now.slice(0, 16).replace('T', ' '),
      author: client.name,
    });

    deps.pushNotification?.({
      userId: blDoc.ownerUserId,
      organizationId: blDoc.organizationId,
      title:
        nextStatus === 'CONFIRMED_BY_CLIENT'
          ? `Réception confirmée (${blDoc.number})`
          : `Réserve client sur livraison (${blDoc.number})`,
      message:
        nextStatus === 'CONFIRMED_BY_CLIENT'
          ? `${client.name} a confirmé la livraison ${blDoc.number}.`
          : `${client.name} signale : ${feedback || 'Contrôle demandé'}`,
      category: 'WORKFLOW',
      priority: nextStatus === 'ISSUE_REPORTED' ? 'URGENTE' : 'NORMALE',
      channelsSent: ['IN_APP'],
      targetSection: 'crm',
    });

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: client.email,
      clientCompany: client.companyName,
      eventType: 'delivery:updated',
      dossierId: groupKey,
    });

    return res.json(buildOverview(client));
  });

  function applyDossierDepositPayment(
    input: RecordDossierDepositInput & {
      clientProfile?: ClientUser;
      skipClientMatchCheck?: boolean;
    },
  ): { payment?: ServerDocumentPayment; error?: string; statusCode?: number } {
    const { sourceKind, sourceId } = input;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const sourceKey = `${sourceKind}:${sourceId}`;
    const cleanRef =
      input.reference?.trim() ||
      `ACOMPTE50-${input.providerTag ? `${input.providerTag}-` : ''}${Date.now().toString().slice(-6)}`;

    if (sourceKind === 'EVENT') {
      const reqItem = store.providerRequests.find(
        (r) =>
          r.id === sourceId &&
          (input.skipClientMatchCheck ||
            !input.clientProfile ||
            matchesClient(input.clientProfile, r.clientEmail, r.clientCompany, r.clientPortalLogin)),
      );
      if (!reqItem) return { error: 'Dossier événementiel introuvable.', statusCode: 404 };
      if (reqItem.stage === 'REFUSEE') {
        return { error: 'Ce dossier a été refusé.', statusCode: 400 };
      }

      const contactId = input.clientProfile
        ? ensureCrmContactForClient(input.clientProfile)
        : ensureCrmContactForClient({
            name: reqItem.clientName,
            companyName: reqItem.clientCompany,
            email: reqItem.clientEmail,
            phone: reqItem.clientPhone,
          });

      if (reqItem.stage === 'DEVIS_FINAL_CLIENT') {
        reqItem.stage = 'COMMANDE_CONFIRMEE';
        if (!reqItem.orderNumber) {
          reqItem.orderNumber = `CMD-PRV-${new Date().getFullYear()}-${String(
            store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_ORDER').length + 25,
          ).padStart(3, '0')}`;
        }
        quoteDecisions[sourceKey] = {
          sourceKey,
          status: 'ACCEPTED',
          comment: 'Validation automatique lors du paiement de l’acompte de 50%.',
          decidedAt: now,
          decidedByName: input.actorName,
        };
      }

      const dep = computeEventDepositState(reqItem);
      if (dep.totalClientTtc <= 0) {
        return { error: 'Aucun montant chiffré n’est encore validé sur ce dossier.', statusCode: 400 };
      }
      if (dep.isDepositPaid) {
        return { error: 'L’acompte de 50% est déjà réglé pour ce dossier.', statusCode: 400 };
      }

      const minRequiredNow = Math.max(1, dep.depositRequiredFcfa - dep.depositPaidFcfa);
      const remainingTotal = Math.max(minRequiredNow, dep.totalClientTtc - dep.depositPaidFcfa);
      const requestedAmount = input.amount !== undefined ? Math.round(Number(input.amount)) : minRequiredNow;
      if (!Number.isFinite(requestedAmount) || requestedAmount < minRequiredNow || requestedAmount > remainingTotal) {
        return {
          error: `Le paiement doit couvrir au moins l’acompte de 50% restant (${new Intl.NumberFormat('fr-FR').format(minRequiredNow)} FCFA) et ne pas dépasser ${new Intl.NumberFormat('fr-FR').format(remainingTotal)} FCFA.`,
          statusCode: 400,
        };
      }

      let invDoc = store.crmDocuments.find(
        (d) =>
          d.kind === 'CUSTOMER_INVOICE' &&
          (d.linkedSourceKey === sourceKey || (reqItem.invoiceNumber && d.number === reqItem.invoiceNumber)),
      );
      if (!invDoc) {
        const activeOrg = resolveActiveOrgAndManager(reqItem.requesterOrgId);
        const resolvedOrgId = reqItem.requesterOrgId || activeOrg?.organizationId || '';
        const invSeq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_INVOICE').length + 25;
        const invNum = reqItem.invoiceNumber || `FAC-EVT-${new Date().getFullYear()}-${String(invSeq).padStart(3, '0')}`;
        invDoc = {
          id: `doc-evt-inv-${Date.now()}`,
          ownerUserId: reqItem.requesterUserId || findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
          organizationId: resolvedOrgId,
          kind: 'CUSTOMER_INVOICE',
          number: invNum,
          date: today,
          contactId,
          contactName: reqItem.clientCompany || reqItem.clientName,
          status: 'VALIDATED',
          lines: [
            {
              id: `l-einv-${Date.now()}`,
              label: `${reqItem.eventType} — ${reqItem.offerTitle}`,
              quantity: 1,
              deliveredQuantity: 0,
              unitPrice: dep.totalClientTtc,
              vatRate: 0,
            },
          ],
          payments: [],
          notes: `Facture prestation événementielle — Acompte 50% requis avant démarrage.`,
          linkedSourceKey: sourceKey,
        };
        store.crmDocuments.unshift(invDoc);
        reqItem.invoiceNumber = invNum;
      }

      const payment: ServerDocumentPayment = {
        id: `pay-dep-${Date.now()}`,
        date: today,
        amount: requestedAmount,
        method: input.method || 'MOBILE_MONEY',
        reference: cleanRef,
      };
      invDoc.payments.push(payment);
      const totals = resolveDocTotals(invDoc, deps.calcDocTotals);
      const nextTotalPaid = invDoc.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      invDoc.status = nextTotalPaid >= totals.ttc ? 'PAID' : 'PARTIAL';

      deps.syncDocumentToAccounting(invDoc, input.actorName);
      deps.syncPaymentToAccounting(invDoc, payment, input.actorName);

      reqItem.depositRequiredFcfa = dep.depositRequiredFcfa;
      reqItem.depositPaidFcfa = nextTotalPaid;
      reqItem.depositPaidAt = now;
      reqItem.depositPaymentRef = cleanRef;
      if (
        invDoc.status === 'PAID' &&
        ['DEVIS_FINAL_CLIENT', 'COMMANDE_CONFIRMEE', 'EN_COURS', 'FACTURE_EMISE'].includes(
          reqItem.stage,
        )
      ) {
        reqItem.stage = 'PAYEE';
      }
      reqItem.updatedAt = now;
      deps.syncProviderCommission?.(reqItem);
      syncTriPartyChannelDeposit('EVENT', reqItem.id, computeEventDepositState(reqItem));

      const msgList = dossierMessages[sourceKey] || [];
      msgList.push({
        id: `cdm-${Date.now()}`,
        senderName: input.actorName,
        senderRole:
          input.actorSpace === 'client'
            ? `Client · ${reqItem.clientCompany}`
            : `Responsable · Validation acompte`,
        content: `Acompte de 50% réglé (${new Intl.NumberFormat('fr-FR').format(requestedAmount)} FCFA · Réf. ${cleanRef}). Le démarrage et l’envoi des accès portail client sont désormais débloqués.`,
        createdAt: now,
      });
      dossierMessages[sourceKey] = msgList;

      const depNotifOrg = resolveActiveOrgAndManager(reqItem.requesterOrgId);
      const depNotifUser = reqItem.requesterUserId || (depNotifOrg ? findOrgManagerUserId(depNotifOrg.organizationId) || depNotifOrg.managerUserId : '');
      if (depNotifUser && depNotifOrg?.organizationId) {
        deps.pushNotification?.({
          userId: depNotifUser,
          organizationId: depNotifOrg.organizationId,
          title: `Acompte 50% réglé (${reqItem.requestReference || reqItem.id})`,
          message: `${reqItem.clientName} (${reqItem.clientCompany}) : acompte de ${new Intl.NumberFormat('fr-FR').format(requestedAmount)} FCFA confirmé (${cleanRef}). Vous pouvez maintenant créer/envoyer les accès Portail Client, ouvrir le canal tripartite et démarrer la prestation.`,
          category: 'WORKFLOW',
          priority: 'HAUTE',
          channelsSent: ['IN_APP', 'EMAIL'],
          targetSection: 'events',
        });
      }

      deps.addAuditLog({
        actorId: input.actorId || 'system-deposit',
        actorName: input.actorName,
        actorSpace: input.actorSpace || 'intranet',
        action: 'CLIENT_DEPOSIT_50_PAID',
        target: sourceKey,
        details: `Acompte 50% (${requestedAmount} FCFA · ${cleanRef}) enregistré pour ${reqItem.offerTitle}.`,
        severity: 'INFO',
      });

      scheduleServerSave();
      broadcastClientEvent({
        clientEmail: reqItem.clientPortalLogin || reqItem.clientEmail,
        clientCompany: reqItem.clientCompany,
        eventType: 'deposit:paid',
        dossierId: sourceKey,
        message: `Acompte de 50% réglé (${cleanRef})`,
      });
      return { payment };
    }

    // TRAINING
    const tr = store.trainingRequests.find(
      (r) =>
        r.id === sourceId &&
        (input.skipClientMatchCheck ||
          !input.clientProfile ||
          matchesClient(input.clientProfile, r.requesterEmail, r.organizationName, r.clientPortalLogin)),
    );
    if (!tr) return { error: 'Dossier de formation introuvable.', statusCode: 404 };
    if (tr.stage === 'REFUSEE') {
      return { error: 'Ce dossier a été refusé.', statusCode: 400 };
    }

    const contactId = input.clientProfile
      ? ensureCrmContactForClient(input.clientProfile)
      : ensureCrmContactForClient({
          name: tr.requesterName,
          companyName: tr.organizationName,
          email: tr.requesterEmail,
          phone: tr.requesterPhone,
        });

    if (tr.stage === 'DEVIS_FINAL_CLIENT') {
      tr.stage = 'VALIDEE_PLANIFIEE';
      if (!tr.conventionNumber) {
        tr.conventionNumber = `CMD-FRM-${new Date().getFullYear()}-${String(
          store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_ORDER').length + 35,
        ).padStart(3, '0')}`;
      }
      quoteDecisions[sourceKey] = {
        sourceKey,
        status: 'ACCEPTED',
        comment: 'Validation automatique lors du paiement de l’acompte de 50%.',
        decidedAt: now,
        decidedByName: input.actorName,
      };
    }

    const dep = computeTrainingDepositState(tr);
    if (dep.totalClientTtc <= 0) {
      return { error: 'Aucun montant chiffré n’est encore validé sur cette formation.', statusCode: 400 };
    }
    if (dep.isDepositPaid) {
      return { error: 'L’acompte de 50% est déjà réglé pour cette formation.', statusCode: 400 };
    }

    const minRequiredNow = Math.max(1, dep.depositRequiredFcfa - dep.depositPaidFcfa);
    const remainingTotal = Math.max(minRequiredNow, dep.totalClientTtc - dep.depositPaidFcfa);
    const requestedAmount = input.amount !== undefined ? Math.round(Number(input.amount)) : minRequiredNow;
    if (!Number.isFinite(requestedAmount) || requestedAmount < minRequiredNow || requestedAmount > remainingTotal) {
      return {
        error: `Le paiement doit couvrir au moins l’acompte de 50% restant (${new Intl.NumberFormat('fr-FR').format(minRequiredNow)} FCFA) et ne pas dépasser ${new Intl.NumberFormat('fr-FR').format(remainingTotal)} FCFA.`,
        statusCode: 400,
      };
    }

    let invDoc = store.crmDocuments.find(
      (d) => d.kind === 'CUSTOMER_INVOICE' && d.linkedSourceKey === sourceKey,
    );
    if (!invDoc) {
      const activeOrg = resolveActiveOrgAndManager();
      const resolvedOrgId = activeOrg?.organizationId || '';
      const invSeq = store.crmDocuments.filter((d) => d.kind === 'CUSTOMER_INVOICE').length + 35;
      const invNum = `FAC-FRM-${new Date().getFullYear()}-${String(invSeq).padStart(3, '0')}`;
      invDoc = {
        id: `doc-tinv-cli-${Date.now()}`,
        ownerUserId: findOrgManagerUserId(resolvedOrgId) || activeOrg?.managerUserId || '',
        organizationId: resolvedOrgId,
        kind: 'CUSTOMER_INVOICE',
        number: invNum,
        date: today,
        contactId,
        contactName: tr.organizationName || tr.requesterName,
        status: 'VALIDATED',
        lines: [
          {
            id: `l-tinv-${Date.now()}`,
            label: `${tr.title} — Formation`,
            quantity: 1,
            deliveredQuantity: 0,
            unitPrice: dep.totalClientTtc,
            vatRate: 0,
          },
        ],
        payments: [],
        notes: `Facture formation — Acompte 50% requis avant démarrage.`,
        linkedSourceKey: sourceKey,
      };
      store.crmDocuments.unshift(invDoc);
    }

    const payment: ServerDocumentPayment = {
      id: `pay-tdep-${Date.now()}`,
      date: today,
      amount: requestedAmount,
      method: input.method || 'MOBILE_MONEY',
      reference: cleanRef,
    };
    invDoc.payments.push(payment);
    const totals = resolveDocTotals(invDoc, deps.calcDocTotals);
    const nextTotalPaid = invDoc.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    invDoc.status = nextTotalPaid >= totals.ttc ? 'PAID' : 'PARTIAL';

    deps.syncDocumentToAccounting(invDoc, input.actorName);
    deps.syncPaymentToAccounting(invDoc, payment, input.actorName);

    tr.depositRequiredFcfa = dep.depositRequiredFcfa;
    tr.depositPaidFcfa = nextTotalPaid;
    tr.depositPaidAt = now;
    tr.depositPaymentRef = cleanRef;
    tr.updatedAt = now;
    tr.history.unshift({
      id: `trh-${Date.now()}`,
      actorName: input.actorName,
      action: `Acompte 50% réglé (${new Intl.NumberFormat('fr-FR').format(requestedAmount)} FCFA · ${cleanRef})`,
      stage: tr.stage,
      timestamp: now,
    });
    tr.messages.push({
      id: `trm-${Date.now()}`,
      senderId: input.actorId || 'system-deposit',
      senderName: input.actorName,
      senderRole:
        input.actorSpace === 'client'
          ? `Client · ${tr.organizationName}`
          : `Responsable · Validation acompte`,
      content: `Acompte de 50% réglé (${new Intl.NumberFormat('fr-FR').format(requestedAmount)} FCFA · Réf. ${cleanRef}). Les accès portail client, le canal tripartite et la formation sont désormais débloqués.`,
      createdAt: now,
    });
    deps.syncTrainingCommission?.(tr);
    syncTriPartyChannelDeposit('TRAINING', tr.id, computeTrainingDepositState(tr));

    const trDepOrg = resolveActiveOrgAndManager();
    const trDepUser = trDepOrg ? findOrgManagerUserId(trDepOrg.organizationId) || trDepOrg.managerUserId : '';
    if (trDepUser && trDepOrg?.organizationId) {
      deps.pushNotification?.({
        userId: trDepUser,
        organizationId: trDepOrg.organizationId,
        title: `Acompte 50% formation réglé (${tr.reference})`,
        message: `${tr.requesterName} (${tr.organizationName}) : acompte de ${new Intl.NumberFormat('fr-FR').format(requestedAmount)} FCFA confirmé (${cleanRef}). Vous pouvez maintenant créer/envoyer les accès Portail Client, créer le canal tripartite et démarrer la formation.`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL'],
        targetSection: 'training',
      });
    }

    deps.addAuditLog({
      actorId: input.actorId || 'system-deposit',
      actorName: input.actorName,
      actorSpace: input.actorSpace || 'intranet',
      action: 'CLIENT_DEPOSIT_50_PAID',
      target: sourceKey,
      details: `Acompte 50% (${requestedAmount} FCFA · ${cleanRef}) enregistré pour « ${tr.title} ».`,
      severity: 'INFO',
    });

    scheduleServerSave();
    deps.broadcastTrainingEvent?.({ eventType: 'training_request:updated', request: tr });
    broadcastClientEvent({
      clientEmail: tr.clientPortalLogin || tr.requesterEmail,
      clientCompany: tr.organizationName,
      eventType: 'deposit:paid',
      dossierId: sourceKey,
      message: `Acompte de 50% réglé (${cleanRef})`,
    });

    return { payment };
  }

  // --- Pay 50% Deposit Before Launch (Client Portal Self-Payment) ---
  app.post('/api/client/dossiers/:sourceKind/:sourceId/pay-deposit', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const { sourceKind, sourceId } = req.params;
    if (sourceKind !== 'EVENT' && sourceKind !== 'TRAINING') {
      return res.status(400).json({ error: 'Le règlement d’acompte de 50% concerne uniquement une prestation ou une formation.' });
    }

    const { amount, method, providerTag, reference } = req.body as {
      amount?: number;
      method?: ServerDocumentPayment['method'];
      providerTag?: string;
      reference?: string;
    };

    const result = applyDossierDepositPayment({
      sourceKind,
      sourceId,
      actorId: client.id,
      actorName: client.name,
      actorSpace: 'client',
      amount,
      method,
      providerTag,
      reference,
      clientProfile: client,
    });
    if (result.error) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    return res.json({ payment: result.payment, ...buildOverview(client) });
  });

  // --- Manual Client Portal Access Creation & Dispatch (Manager / Direction only, AFTER deposit paid) ---
  app.post('/api/client-portal/manual-access', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    const isAuthorizedManager =
      actor &&
      ((actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) ||
        actor.space === 'superadmin');
    if (!isAuthorizedManager || !actor) {
      return res.status(403).json({
        error: 'Création et envoi des accès réservés au Responsable ou à la Direction.',
      });
    }

    const body = req.body as {
      sourceType?: 'EVENT' | 'TRAINING' | 'CRM_QUOTE';
      sourceId?: string;
      email?: string;
      password?: string;
      name?: string;
      companyName?: string;
      phone?: string;
      quoteNumber?: string;
      requestRef?: string;
      offerTitle?: string;
      amountFcfa?: number;
    };

    if (!body.sourceType || !['EVENT', 'TRAINING', 'CRM_QUOTE'].includes(body.sourceType) || !body.sourceId) {
      return res.status(400).json({ error: 'Dossier cible requis (sourceType / sourceId).' });
    }

    const baseOrigin =
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      (typeof req.headers.host === 'string' && req.headers.host
        ? `${req.protocol || 'https'}://${req.headers.host}`
        : undefined);

    const result = createManualClientPortalAccess({
      sourceType: body.sourceType,
      sourceId: body.sourceId,
      email: body.email || '',
      password: body.password || '',
      name: body.name,
      companyName: body.companyName,
      phone: body.phone,
      quoteNumber: body.quoteNumber || '',
      requestRef: body.requestRef || '',
      offerTitle: body.offerTitle || '',
      amountFcfa: Number(body.amountFcfa || 0),
      sentByName: actor.name,
      baseOrigin,
    });

    if (result.error || !result.dispatch) {
      return res.status(result.statusCode || 400).json({ error: result.error || 'Création impossible.' });
    }

    return res.status(201).json({ clientPortalAccess: result.dispatch });
  });

  // --- Pay Client Invoice (Wave / Orange Money / Virement / Carte -> SYSCOHADA Sync) ---
  app.post('/api/client/invoices/:docId/pay', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const matchingContactIds = new Set(
      store.crmContacts
        .filter((c) => matchesClient(client, c.email, c.name))
        .map((c) => c.id),
    );
    const invDoc = store.crmDocuments.find(
      (d) =>
        d.id === req.params.docId &&
        d.kind === 'CUSTOMER_INVOICE' &&
        (matchingContactIds.has(d.contactId) || matchesClient(client, undefined, d.contactName)),
    );
    if (!invDoc) return res.status(404).json({ error: 'Facture introuvable.' });

    const totals = resolveDocTotals(invDoc, deps.calcDocTotals);
    const alreadyPaid = invDoc.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const remaining = Math.max(0, totals.ttc - alreadyPaid);
    if (remaining <= 0) {
      return res.status(400).json({ error: 'Cette facture est déjà entièrement réglée.' });
    }

    const { amount, method, providerTag, reference } = req.body as {
      amount?: number;
      method?: ServerDocumentPayment['method'];
      providerTag?: string;
      reference?: string;
    };

    const payAmount = Math.min(remaining, Math.max(0, Math.round(Number(amount || remaining))));
    if (payAmount <= 0) {
      return res.status(400).json({ error: 'Montant de paiement invalide.' });
    }

    const now = new Date().toISOString();
    const cleanRef =
      reference?.trim() ||
      `${providerTag ? `${providerTag}-` : ''}${Date.now().toString().slice(-6)}`;

    const payment: ServerDocumentPayment = {
      id: `pay-cli-${Date.now()}`,
      date: now.slice(0, 10),
      amount: payAmount,
      method: method || 'MOBILE_MONEY',
      reference: cleanRef,
    };

    invDoc.payments.push(payment);
    const nextTotalPaid = invDoc.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    invDoc.status = nextTotalPaid >= totals.ttc ? 'PAID' : 'PARTIAL';

    deps.syncDocumentToAccounting(invDoc, client.name);
    deps.syncPaymentToAccounting(invDoc, payment, client.name);

    // Sync linked Provider Request or Training Request deposit status
    const sourceKey = invDoc.linkedSourceKey || '';
    if (sourceKey.startsWith('EVENT:') || invDoc.linkedProviderRequestId) {
      const evtId = sourceKey.startsWith('EVENT:')
        ? sourceKey.slice('EVENT:'.length)
        : invDoc.linkedProviderRequestId!;
      const linkedReq = store.providerRequests.find((r) => r.id === evtId);
      if (linkedReq) {
        const dep = computeEventDepositState(linkedReq);
        linkedReq.depositRequiredFcfa = dep.depositRequiredFcfa;
        linkedReq.depositPaidFcfa = dep.depositPaidFcfa;
        if (dep.isDepositPaid && !linkedReq.depositPaidAt) {
          linkedReq.depositPaidAt = now;
          linkedReq.depositPaymentRef = cleanRef;
        }
        if (invDoc.status === 'PAID') {
          linkedReq.stage = 'PAYEE';
        }
        linkedReq.updatedAt = now;
        deps.syncProviderCommission?.(linkedReq);
        syncTriPartyChannelDeposit('EVENT', linkedReq.id, dep);
      }
    } else if (sourceKey.startsWith('TRAINING:')) {
      const trId = sourceKey.slice('TRAINING:'.length);
      const linkedTr = store.trainingRequests.find((r) => r.id === trId);
      if (linkedTr) {
        const dep = computeTrainingDepositState(linkedTr);
        linkedTr.depositRequiredFcfa = dep.depositRequiredFcfa;
        linkedTr.depositPaidFcfa = dep.depositPaidFcfa;
        if (dep.isDepositPaid && !linkedTr.depositPaidAt) {
          linkedTr.depositPaidAt = now;
          linkedTr.depositPaymentRef = cleanRef;
        }
        linkedTr.updatedAt = now;
        deps.syncTrainingCommission?.(linkedTr);
        syncTriPartyChannelDeposit('TRAINING', linkedTr.id, dep);
        deps.broadcastTrainingEvent?.({ eventType: 'training_request:updated', request: linkedTr });
      }
    }

    store.crmActivities.unshift({
      id: `act-pay-${Date.now()}`,
      ownerUserId: invDoc.ownerUserId,
      organizationId: invDoc.organizationId,
      contactId: invDoc.contactId,
      contactName: invDoc.contactName,
      kind: 'DOCUMENT',
      summary: `Paiement client en ligne de ${new Intl.NumberFormat('fr-FR').format(payAmount)} FCFA sur ${invDoc.number} (${cleanRef}) — synchronisé SYSCOHADA.`,
      createdAt: now.slice(0, 16).replace('T', ' '),
      author: client.name,
    });

    deps.pushNotification?.({
      userId: invDoc.ownerUserId,
      organizationId: invDoc.organizationId,
      title: `Paiement reçu sur ${invDoc.number}`,
      message: `${client.name} (${client.companyName}) a réglé ${new Intl.NumberFormat('fr-FR').format(payAmount)} FCFA (${cleanRef}).`,
      category: 'WORKFLOW',
      priority: 'HAUTE',
      channelsSent: ['IN_APP'],
      targetSection: 'accounting',
    });

    deps.addAuditLog({
      actorId: client.id,
      actorName: client.name,
      actorSpace: 'client',
      action: 'CLIENT_INVOICE_PAID',
      target: invDoc.number,
      details: `Règlement de ${payAmount} FCFA (${payment.method} · ${cleanRef}) enregistré sur ${invDoc.number}.`,
      severity: 'INFO',
    });

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: client.email,
      clientCompany: client.companyName,
      eventType: 'invoice:paid',
      dossierId: invDoc.linkedSourceKey || `CRM:${invDoc.id}`,
    });

    return res.json({ payment, ...buildOverview(client) });
  });

  // --- Send Live Message on Dossier ---
  app.post('/api/client/dossiers/:sourceKind/:sourceId/messages', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const { sourceKind, sourceId } = req.params;
    const { content, attachments } = req.body as {
      content?: string;
      attachments?: ChatFileAttachment[];
    };
    const rawText = typeof content === 'string' ? content.trim() : '';
    const cleanAttachments = sanitizeChatAttachments(attachments);
    if (!rawText && cleanAttachments.length === 0) {
      return res.status(400).json({ error: 'Le message ou une pièce jointe ne peut pas être vide.' });
    }

    const messageText = rawText || formatAttachmentsPreview(cleanAttachments);
    const now = new Date().toISOString();
    const sourceKey = `${sourceKind}:${sourceId}`;
    const list = dossierMessages[sourceKey] || [];
    list.push({
      id: `cdm-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
      senderName: client.name,
      senderRole: `Client · ${client.companyName}`,
      content: messageText,
      attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
      createdAt: now,
    });
    dossierMessages[sourceKey] = list;

    if (sourceKind === 'TRAINING') {
      const tr = store.trainingRequests.find((r) => r.id === sourceId);
      if (tr) {
        tr.messages.push({
          id: `trm-${Date.now()}`,
          senderId: client.id,
          senderName: client.name,
          senderRole: `Client · ${client.companyName}`,
          content: messageText,
          attachments: cleanAttachments.length > 0 ? cleanAttachments : undefined,
          createdAt: now,
        });
        tr.updatedAt = now;
        deps.broadcastTrainingEvent?.({ eventType: 'training_request:message', request: tr });
      }
    }

    const msgOrg = resolveActiveOrgAndManager();
    const msgUser = msgOrg ? findOrgManagerUserId(msgOrg.organizationId) || msgOrg.managerUserId : '';
    if (msgUser && msgOrg?.organizationId) {
      deps.pushNotification?.({
        userId: msgUser,
        organizationId: msgOrg.organizationId,
        title: `Message client de ${client.name}`,
        message: `${client.companyName} (${sourceId}) : « ${messageText.slice(0, 120)} »`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        channelsSent: ['IN_APP'],
        targetSection: sourceKind === 'TRAINING' ? 'training' : sourceKind === 'EVENT' ? 'events' : 'crm',
      });
    }

    scheduleServerSave();
    broadcastClientEvent({
      clientEmail: client.email,
      clientCompany: client.companyName,
      eventType: 'dossier:message',
      dossierId: sourceKey,
    });

    return res.status(201).json(buildOverview(client));
  });

  // --- Mark Client Notifications as Read ---
  app.post('/api/client/notifications/read', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;
    clientNotifications.forEach((n) => {
      if (n.clientEmail.toLowerCase() === client.email.toLowerCase()) {
        n.read = true;
      }
    });
    scheduleServerSave();
    return res.json(buildOverview(client));
  });

  // --- Update Client Password ---
  app.post('/api/client/account/password', (req: Request, res: Response) => {
    const client = requireClientActor(req, res);
    if (!client) return;

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Mot de passe actuel et nouveau mot de passe (min. 6 caractères) requis.' });
    }
    if (
      !verifyStoredPassword(currentPassword, client.passwordHash) &&
      !verifyStoredPassword(currentPassword, client.temporaryPasswordHash)
    ) {
      return res.status(403).json({ error: 'Mot de passe actuel incorrect.' });
    }

    client.passwordHash = hashPasswordSecure(newPassword);
    client.temporaryPasswordHash = undefined;
    client.hasCustomPassword = true;
    scheduleServerSave();

    return res.json({ ok: true, message: 'Votre mot de passe Portail Client a été mis à jour.' });
  });

  function resolveTokenTarget(token: string):
    | { kind: 'EVENT'; reqItem: ProviderServiceRequest }
    | { kind: 'TRAINING'; reqItem: TrainingRequestRecord }
    | null {
    const clean = token.trim();
    if (!clean) return null;
    const evt = store.providerRequests.find((r) => r.depositPaymentToken === clean);
    if (evt) return { kind: 'EVENT', reqItem: evt };
    const tr = store.trainingRequests.find((r) => r.depositPaymentToken === clean);
    if (tr) return { kind: 'TRAINING', reqItem: tr };
    return null;
  }

  function buildPublicDepositCheckoutPayload(token: string) {
    const found = resolveTokenTarget(token);
    if (!found) return null;

    if (found.kind === 'EVENT') {
      const r = found.reqItem;
      const dep = computeEventDepositState(r);
      const lastEmail = r.confirmationEmailsSent?.[0] || null;
      return {
        kind: 'EVENT' as const,
        requestId: r.id,
        reference: r.finalQuoteNumber || r.requestReference || r.id,
        title: `${r.eventType} — ${r.offerTitle}`,
        category: r.category,
        clientName: r.clientName,
        companyName: r.clientCompany || r.clientName,
        clientEmail: r.clientEmail,
        eventDate: r.eventDate,
        eventLocation: r.eventLocation,
        detailsLabel: `${r.guestCount} convives`,
        stage: r.stage,
        totalAmountFcfa: dep.totalClientTtc,
        depositRequiredFcfa: dep.depositRequiredFcfa,
        depositPaidFcfa: dep.depositPaidFcfa,
        remainingDepositFcfa: Math.max(0, dep.depositRequiredFcfa - dep.depositPaidFcfa),
        isDepositPaid: dep.isDepositPaid,
        depositPaidAt: dep.depositPaidAt,
        depositPaymentRef: r.depositPaymentRef,
        lastEmailSent: lastEmail
          ? {
              subject: lastEmail.subject,
              body: lastEmail.body,
              sentAt: lastEmail.sentAt,
              sentByName: lastEmail.sentByName,
            }
          : r.clientConfirmationMessage
            ? {
                subject: `Confirmation demande de devis (${r.requestReference || r.id})`,
                body: r.clientConfirmationMessage,
                sentAt: r.clientConfirmedAt || r.updatedAt,
                sentByName: r.clientConfirmedByName || 'Responsable Événementiel',
              }
            : null,
        clientConfirmationReply: r.clientConfirmationReply,
        clientReplyAt: r.clientReplyAt,
        clientReplyEmail: r.clientReplyEmail,
        clientAccessSentAt: r.clientAccessSentAt,
      };
    }

    const tr = found.reqItem;
    const dep = computeTrainingDepositState(tr);
    const lastEmail = tr.confirmationEmailsSent?.[0] || null;
    return {
      kind: 'TRAINING' as const,
      requestId: tr.id,
      reference: tr.finalQuoteNumber || tr.reference || tr.id,
      title: tr.title,
      category: tr.category,
      clientName: tr.requesterName,
      companyName: tr.organizationName || tr.requesterName,
      clientEmail: tr.requesterEmail,
      eventDate: tr.desiredStartDate,
      eventLocation: tr.locationOrCity,
      detailsLabel: `${tr.participantsCount} participant(s) · ${tr.durationHours}h`,
      stage: tr.stage,
      totalAmountFcfa: dep.totalClientTtc,
      depositRequiredFcfa: dep.depositRequiredFcfa,
      depositPaidFcfa: dep.depositPaidFcfa,
      remainingDepositFcfa: Math.max(0, dep.depositRequiredFcfa - dep.depositPaidFcfa),
      isDepositPaid: dep.isDepositPaid,
      depositPaidAt: dep.depositPaidAt,
      depositPaymentRef: tr.depositPaymentRef,
      lastEmailSent: lastEmail
        ? {
            subject: lastEmail.subject,
            body: lastEmail.body,
            sentAt: lastEmail.sentAt,
            sentByName: lastEmail.sentByName,
          }
        : tr.clientConfirmationMessage
          ? {
              subject: `Confirmation demande de devis (${tr.reference})`,
              body: tr.clientConfirmationMessage,
              sentAt: tr.clientConfirmedAt || tr.updatedAt,
              sentByName: tr.clientConfirmedByName || 'Responsable de Formation',
            }
          : null,
      clientConfirmationReply: tr.clientConfirmationReply,
      clientReplyAt: tr.clientReplyAt,
      clientReplyEmail: tr.clientReplyEmail,
      clientAccessSentAt: tr.clientAccessSentAt,
    };
  }

  // --- Public Deposit Checkout & Email Confirmation Reply (via token link sent by email) ---
  app.get('/api/public/deposit-checkout/:token', (req: Request, res: Response) => {
    const payload = buildPublicDepositCheckoutPayload(req.params.token || '');
    if (!payload) {
      return res.status(404).json({ error: 'Lien de paiement d’acompte invalide ou expiré.' });
    }
    return res.json({ checkout: payload });
  });

  app.post('/api/public/deposit-checkout/:token', (req: Request, res: Response) => {
    const token = req.params.token || '';
    const found = resolveTokenTarget(token);
    if (!found) {
      return res.status(404).json({ error: 'Lien de paiement d’acompte invalide ou expiré.' });
    }

    const body = req.body as {
      replyMessage?: string;
      senderEmail?: string;
      amountFcfa?: number;
      paymentMethod?: 'WAVE' | 'ORANGE_MONEY' | 'CARTE' | 'VIREMENT' | 'CHEQUE' | 'ESPECES';
      paymentReference?: string;
    };

    const replyMessage = (body.replyMessage || '').trim().slice(0, 1500);
    if (replyMessage.length < 2) {
      return res.status(400).json({
        error: 'Veuillez saisir votre réponse au mail de confirmation de devis.',
      });
    }

    const now = new Date().toISOString();
    const isEvent = found.kind === 'EVENT';
    const clientName = isEvent ? found.reqItem.clientName : found.reqItem.requesterName;
    const companyName = isEvent
      ? found.reqItem.clientCompany || found.reqItem.clientName
      : found.reqItem.organizationName || found.reqItem.requesterName;
    const clientEmail =
      (body.senderEmail || (isEvent ? found.reqItem.clientEmail : found.reqItem.requesterEmail) || '').trim();
    const sourceKey = `${found.kind}:${found.reqItem.id}`;

    // Save client's reply to the confirmation email
    found.reqItem.clientConfirmationReply = replyMessage;
    found.reqItem.clientReplyAt = now;
    found.reqItem.clientReplyEmail = clientEmail || undefined;
    found.reqItem.updatedAt = now;

    if (!dossierMessages[sourceKey]) dossierMessages[sourceKey] = [];
    dossierMessages[sourceKey].push({
      id: `cdm-reply-${Date.now()}`,
      senderName: clientName,
      senderRole: `Client · Réponse au mail de confirmation`,
      content: replyMessage,
      createdAt: now,
    });

    if (!isEvent) {
      const tr = found.reqItem;
      tr.messages.push({
        id: `trm-reply-${Date.now()}`,
        senderId: 'public-deposit-client',
        senderName: clientName,
        senderRole: `Client · Réponse mail confirmation`,
        content: replyMessage,
        createdAt: now,
      });
      tr.history.unshift({
        id: `trh-reply-${Date.now()}`,
        actorName: clientName,
        action: `Réponse client reçue au mail de confirmation de devis`,
        stage: tr.stage,
        timestamp: now,
      });
    }

    // Apply deposit payment if not already paid
    const depState = isEvent
      ? computeEventDepositState(found.reqItem)
      : computeTrainingDepositState(found.reqItem);

    let recordedPayment: ServerDocumentPayment | undefined;
    if (!depState.isDepositPaid && depState.depositRequiredFcfa > 0) {
      const uiMethod = body.paymentMethod || 'WAVE';
      const mappedMethod: ServerDocumentPayment['method'] =
        uiMethod === 'VIREMENT' || uiMethod === 'CARTE'
          ? 'VIREMENT'
          : uiMethod === 'CHEQUE'
            ? 'CHEQUE'
            : uiMethod === 'ESPECES'
              ? 'ESPECES'
              : 'MOBILE_MONEY';
      const providerTag =
        uiMethod === 'WAVE'
          ? 'WAVE'
          : uiMethod === 'ORANGE_MONEY'
            ? 'OM'
            : uiMethod === 'CARTE'
              ? 'CARTE'
              : uiMethod;

      const payResult = applyDossierDepositPayment({
        sourceKind: found.kind,
        sourceId: found.reqItem.id,
        amount: body.amountFcfa !== undefined ? Number(body.amountFcfa) : undefined,
        method: mappedMethod,
        providerTag,
        reference: body.paymentReference,
        actorId: 'public-deposit-client',
        actorName: clientName,
        actorSpace: 'client',
        skipClientMatchCheck: true,
      });

      if (payResult.error || !payResult.payment) {
        return res.status(payResult.statusCode || 400).json({ error: payResult.error });
      }
      recordedPayment = payResult.payment;
    } else {
      const replyOrg = resolveActiveOrgAndManager(isEvent ? found.reqItem.requesterOrgId : undefined);
      const replyUser = (isEvent ? found.reqItem.requesterUserId : '') || (replyOrg ? findOrgManagerUserId(replyOrg.organizationId) || replyOrg.managerUserId : '');
      if (replyUser && replyOrg?.organizationId) {
        deps.pushNotification?.({
          userId: replyUser,
          organizationId: replyOrg.organizationId,
          title: `Réponse client au mail de confirmation (${isEvent ? found.reqItem.requestReference || found.reqItem.id : found.reqItem.reference})`,
          message: `${clientName} (${companyName}) a répondu : « ${replyMessage.slice(0, 140)} »`,
          category: 'WORKFLOW',
          priority: 'HAUTE',
          channelsSent: ['IN_APP', 'EMAIL'],
          targetSection: isEvent ? 'events' : 'training',
        });
      }
      if (!isEvent) {
        deps.broadcastTrainingEvent?.({ eventType: 'training_request:updated', request: found.reqItem });
      }
      scheduleServerSave();
    }

    deps.addAuditLog({
      actorId: 'public-deposit-client',
      actorName: clientName,
      actorSpace: 'client',
      action: 'CLIENT_CONFIRMATION_REPLY_AND_DEPOSIT',
      target: sourceKey,
      details: `Réponse client au mail de confirmation (${replyMessage.slice(0, 100)})${recordedPayment ? ` · Acompte réglé : ${recordedPayment.amount} FCFA (${recordedPayment.reference})` : ''}.`,
      severity: 'INFO',
    });

    return res.status(200).json({
      ok: true,
      payment: recordedPayment,
      checkout: buildPublicDepositCheckoutPayload(token),
    });
  });

  return {
    notifyExistingClientQuoteSent,
    createManualClientPortalAccess,
    recordDepositPaymentForDossier: (input: RecordDossierDepositInput) =>
      applyDossierDepositPayment({ ...input, skipClientMatchCheck: true }),
    recordClientConfirmationMessage,
    broadcastClientEvent,
  };
}

export function getClientPortalCollections() {
  return {
    accessDispatches,
    clientNotifications,
    dossierMessages,
  };
}

