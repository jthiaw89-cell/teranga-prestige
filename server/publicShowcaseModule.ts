import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  ProviderServiceRequest,
  PublicDemoOfferChoice,
  PublicDemoRequest,
  PublicDemoStatus,
  PublicShowcaseInstructorCard,
  PublicShowcaseOverviewPayload,
  PublicShowcaseProviderCard,
  TrainingModality,
  TrainingRequestRecord,
} from '../src/types.js';
import { pushPlatformNotification } from './cahierModules.js';
import { findOrgManagerUserId, resolveActiveOrgAndManager, store } from './db.js';
import { registerModulePersistence } from './persistence.js';

export interface PublicShowcaseActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterPublicShowcaseDeps {
  getActiveActor: (req: Request) => PublicShowcaseActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
  broadcastTrainingEvent?: (event: {
    eventType: 'training_request:created' | 'training_request:updated' | 'training_request:message';
    request: TrainingRequestRecord;
  }) => void;
}

const publicDemoRequests: PublicDemoRequest[] = [];

const OFFER_LABELS: Record<PublicDemoOfferChoice, string> = {
  SUITE_COMPLETE: 'Suite complète Teranex',
  BUREAU_NUMERIQUE: 'Bureau Numérique',
  EVENEMENTIEL: 'Événementiel',
  FORMATION: 'Formation en ligne',
};

export function registerPublicShowcaseModule(app: Express, deps: RegisterPublicShowcaseDeps) {
  const { getActiveActor, addAuditLog, broadcastTrainingEvent } = deps;

  // --- Public Live Platform Snapshot (Zero PII) ---
  app.get('/api/public/showcase-overview', (_req: Request, res: Response) => {
    const activeCourses = store.instructorCourses
      .filter((c) => c.status === 'PUBLISHED')
      .map((c) => {
        const inst = store.instructorUsers.find((u) => u.id === c.instructorId);
        return {
          ...c,
          instructorName: inst?.name || c.instructorName,
          instructorAvatarUrl: inst?.avatarUrl || c.instructorAvatarUrl,
        };
      });
    const courseCategories = Array.from(new Set(activeCourses.map((c) => c.category)));

    const featuredInstructors: PublicShowcaseInstructorCard[] = store.instructorUsers.map((u) => {
      const myCourses = activeCourses.filter((c) => c.instructorId === u.id);
      return {
        id: u.id,
        name: u.name,
        specialty: u.specialty,
        city: u.city,
        avatarUrl: u.avatarUrl,
        coursesCount: myCourses.length,
        totalEnrolled: myCourses.reduce((sum, item) => sum + (item.enrolledCount || 0), 0),
        categories: Array.from(new Set(myCourses.map((c) => c.category))),
        modalities: Array.from(new Set(myCourses.map((c) => c.modality))),
      };
    });

    const activeProviderOffers = store.providerOffers
      .filter((o) => o.status === 'PUBLISHED')
      .map((o) => {
        const prov = store.providerUsers.find((u) => u.id === o.providerId);
        return {
          ...o,
          providerName: prov?.name || o.providerName,
          companyName: prov?.companyName || o.companyName,
          providerAvatarUrl: prov?.avatarUrl || o.providerAvatarUrl,
          companyLogoUrl: prov?.companyLogoUrl || o.companyLogoUrl,
        };
      });

    const activePlatformEvents = store.platformEvents.filter((e) => e.status !== 'ARCHIVE');
    const totalEventSeats = activePlatformEvents.reduce((sum, ev) => sum + (ev.capacity || 0), 0);
    const orgIds = new Set<string>([
      ...store.intranetUsers.filter((u) => u.status === 'ACTIVE').map((u) => u.organizationId),
      ...store.platformEvents.map((e) => e.organizationId),
    ]);

    const serviceCategories = Array.from(new Set(activeProviderOffers.map((o) => o.category)));

    const featuredProviders: PublicShowcaseProviderCard[] = store.providerUsers.map((u) => {
      const myOffers = activeProviderOffers.filter((o) => o.providerId === u.id);
      return {
        id: u.id,
        name: u.name,
        companyName: u.companyName,
        roleTitle: u.roleTitle,
        city: u.city,
        avatarUrl: u.avatarUrl,
        companyLogoUrl: u.companyLogoUrl,
        servicesCount: myOffers.length,
        categories: Array.from(new Set(myOffers.map((o) => o.category))),
      };
    });

    const payload: PublicShowcaseOverviewPayload = {
      stats: {
        activeOrganizationsCount: orgIds.size,
        publishedCoursesCount: activeCourses.length,
        activeEventsCount: activePlatformEvents.length,
        publishedOffersCount: activeProviderOffers.length,
        certifiedInstructorsCount: store.instructorUsers.length,
        totalEventSeats,
      },
      featuredCourses: activeCourses.slice(0, 6).map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        modality: c.modality,
        estimatedDuration: c.estimatedDuration,
        priceFcfa: c.priceFcfa,
        instructorName: c.instructorName,
        level: c.level,
        enrolledCount: c.enrolledCount,
        rating: c.rating,
      })),
      trainingCourses: activeCourses,
      featuredInstructors,
      courseCategories,
      featuredEvents: activePlatformEvents.slice(0, 4).map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        venue: e.venue,
        capacity: e.capacity,
        registered: e.registered,
        status: e.status,
      })),
      providerServices: activeProviderOffers,
      featuredProviders,
      serviceCategories,
    };

    return res.json(payload);
  });

  // --- Public Client -> Provider Service Matchmaking Request (Vitrine Événementiel -> Espace Prestataires) ---
  app.post('/api/public/provider-service-requests', (req: Request, res: Response) => {
    const body = req.body as {
      offerId?: string;
      clientName?: string;
      clientCompany?: string;
      clientEmail?: string;
      clientPhone?: string;
      eventType?: string;
      eventDate?: string;
      eventLocation?: string;
      guestCount?: number;
      notes?: string;
    };

    const clientName = body.clientName?.trim().slice(0, 120) || '';
    const clientCompany = body.clientCompany?.trim().slice(0, 140) || 'Particulier / Client Direct';
    const clientEmail = body.clientEmail?.trim().slice(0, 160) || '';
    const clientPhone = body.clientPhone?.trim().slice(0, 40) || '';
    const eventType = body.eventType?.trim().slice(0, 140) || 'Événement sur mesure';
    const eventDate =
      body.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate) ? body.eventDate : '2026-12-20';
    const eventLocation = body.eventLocation?.trim().slice(0, 140) || 'Dakar, Sénégal';
    const guestCount = Math.max(10, Math.min(5000, Number(body.guestCount) || 120));
    const notesText = body.notes?.trim().slice(0, 1200) || '';

    if (clientName.length < 2) {
      return res.status(400).json({ error: 'Veuillez renseigner votre nom complet.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      return res.status(400).json({ error: 'Veuillez indiquer une adresse e-mail valide.' });
    }
    if (clientPhone.length < 7) {
      return res.status(400).json({
        error: 'Un numéro de téléphone ou WhatsApp valide est requis pour la mise en relation.',
      });
    }

    const offer = body.offerId
      ? store.providerOffers.find((o) => o.id === body.offerId && o.status === 'PUBLISHED')
      : store.providerOffers.find((o) => o.status === 'PUBLISHED');

    if (!offer) {
      return res.status(404).json({
        error: 'Prestation événementielle introuvable ou non encore publiée sur le site vitrine.',
      });
    }

    const resolvedOrg = resolveActiveOrgAndManager();
    const targetOrgId = resolvedOrg?.organizationId || '';
    const targetManagerId = resolvedOrg?.managerUserId || '';
    const now = new Date().toISOString();
    const requestId = `req-${Date.now()}`;
    const seq = store.providerRequests.length + 22;
    const requestReference = `DEM-EVT-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const created: ProviderServiceRequest = {
      id: requestId,
      requestReference,
      source: 'VITRINE_CLIENT',
      providerId: offer.providerId,
      requesterUserId: targetManagerId,
      requesterOrgId: targetOrgId,
      offerId: offer.id,
      offerTitle: offer.title,
      category: offer.category,
      clientName,
      clientCompany,
      clientEmail,
      clientPhone,
      eventType,
      eventDate,
      eventLocation,
      guestCount,
      notes: `${notesText ? `${notesText} — ` : ''}Contact client Vitrine : ${clientPhone}`,
      stage: 'RECUE_ORGANISATEUR',
      amountFcfa: offer.priceFcfa,
      createdAt: now,
      updatedAt: now,
    };

    offer.requestsCount += 1;
    store.providerRequests.unshift(created);

    // Notify ONLY the Event Organizer Manager (Responsable Événementiel) first;
    // the provider will be notified once the organizer forwards the request.
    if (targetManagerId && targetOrgId) {
      pushPlatformNotification({
        userId: targetManagerId,
        organizationId: targetOrgId,
        title: `Nouvelle demande de devis client (${requestReference})`,
        message: `${clientName} (${clientCompany}) demande un devis pour « ${offer.title} » (${eventDate} · ${guestCount} convives à ${eventLocation}). Transmettez cette demande au prestataire ${offer.companyName} depuis le Portail Événementiel.`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
        targetSection: 'events',
      });
    }

    addAuditLog({
      actorId: 'vitrine-event-client',
      actorName: clientName,
      actorSpace: 'intranet',
      action: 'VITRINE_QUOTE_RECEIVED_BY_ORGANIZER',
      target: created.id,
      details: `Demande client ${requestReference} reçue par le Responsable Événementiel pour « ${offer.title} » (${offer.companyName}, ${guestCount} convives).`,
      severity: 'INFO',
    });

    return res.status(201).json({
      request: created,
      requestReference,
      organizerName: 'Responsable Événementiel Teranex',
      providerName: offer.providerName,
      companyName: offer.companyName,
      message: `Votre demande (${requestReference}) a bien été reçue par le Responsable Événementiel Teranex, qui la transmet au prestataire ${offer.companyName} pour chiffrage.`,
    });
  });

  // --- Public Client Quote Tracking (by Reference + Client Email, never exposing internal margins) ---
  app.get('/api/public/provider-service-requests/track', (req: Request, res: Response) => {
    const refParam = String(req.query.ref || '').trim().toUpperCase();
    const emailParam = String(req.query.email || '').trim().toLowerCase();

    if (!refParam || !emailParam) {
      return res.status(400).json({
        error: 'Veuillez indiquer la référence du dossier et l’adresse e-mail utilisée lors de la demande.',
      });
    }

    const match = store.providerRequests.find((r) => {
      const emailOk = r.clientEmail.trim().toLowerCase() === emailParam;
      if (!emailOk) return false;
      const refs = [r.requestReference, r.finalQuoteNumber, r.id]
        .filter(Boolean)
        .map((s) => String(s).trim().toUpperCase());
      return refs.includes(refParam);
    });

    if (!match) {
      return res.status(404).json({
        error: 'Aucun dossier ne correspond à cette référence et cette adresse e-mail.',
      });
    }

    const offer = store.providerOffers.find((o) => o.id === match.offerId);
    const stageLabels: Record<string, string> = {
      RECUE_ORGANISATEUR: 'Reçue par le Responsable Événementiel (en cours d’affectation)',
      NOUVELLE_DEMANDE: 'Transmise au prestataire pour étude',
      EN_ETUDE: 'Chiffrage en cours chez le prestataire',
      DEVIS_ENVOYE: 'Devis prestataire reçu — finalisation par le Responsable Événementiel',
      DEVIS_FINAL_CLIENT: 'Devis final disponible et envoyé',
      COMMANDE_CONFIRMEE: 'Commande confirmée',
      FACTURE_EMISE: 'Facture émise',
      PAYEE: 'Prestation réglée',
      REFUSEE: 'Demande clôturée',
    };

    const isFinalQuoteReady = [
      'DEVIS_FINAL_CLIENT',
      'COMMANDE_CONFIRMEE',
      'FACTURE_EMISE',
      'PAYEE',
    ].includes(match.stage);

    let clientQuoteItems: Array<{
      id: string;
      label: string;
      details?: string;
      quantity: number;
      unitPriceFcfa: number;
      totalFcfa: number;
    }> = [];
    let finalClientTotalFcfa: number | null = null;

    if (isFinalQuoteReady) {
      finalClientTotalFcfa = match.finalClientTotalFcfa || match.amountFcfa;
      const baseItems = Array.isArray(match.quoteItems) ? match.quoteItems : [];
      const baseSum = baseItems.reduce((s, i) => s + Number(i.totalFcfa || 0), 0);
      if (baseItems.length > 0 && baseSum > 0) {
        const ratio = finalClientTotalFcfa / baseSum;
        let running = 0;
        clientQuoteItems = baseItems.map((item, idx) => {
          const isLast = idx === baseItems.length - 1;
          const totalFcfa = isLast
            ? Math.max(0, finalClientTotalFcfa! - running)
            : Math.round(item.totalFcfa * ratio);
          running += totalFcfa;
          const qty = Math.max(1, item.quantity || 1);
          return {
            id: item.id,
            label: item.label,
            details: item.details,
            quantity: qty,
            unitPriceFcfa: Math.round(totalFcfa / qty),
            totalFcfa,
          };
        });
      }
    }

    const depositRequiredFcfa =
      match.depositRequiredFcfa ?? (finalClientTotalFcfa ? Math.round(finalClientTotalFcfa * 0.5) : 0);
    const depositPaidFcfa = match.depositPaidFcfa || 0;
    const isDepositPaid = depositRequiredFcfa > 0 ? depositPaidFcfa >= depositRequiredFcfa : false;

    return res.json({
      tracking: {
        requestReference: match.requestReference || match.id,
        stage: match.stage,
        stageLabel: stageLabels[match.stage] || match.stage,
        offerTitle: match.offerTitle,
        category: match.category,
        companyName: offer?.companyName || 'Partenaire Teranex',
        clientName: match.clientName,
        clientCompany: match.clientCompany,
        eventType: match.eventType,
        eventDate: match.eventDate,
        eventLocation: match.eventLocation,
        guestCount: match.guestCount,
        isFinalQuoteReady,
        finalQuoteNumber: isFinalQuoteReady ? match.finalQuoteNumber || match.quoteNumber : null,
        finalQuoteSentAt: isFinalQuoteReady ? match.finalQuoteSentAt || match.updatedAt : null,
        finalQuoteNotes: isFinalQuoteReady ? match.finalQuoteNotes || null : null,
        finalClientTotalFcfa,
        depositRequiredFcfa,
        depositPaidFcfa,
        isDepositPaid,
        clientQuoteItems,
      },
    });
  });

  // --- Public Learner/Enterprise -> Trainer Matchmaking Request (Vitrine Formation -> Espace Formateur & Portail Formation) ---
  app.post('/api/public/training-requests', (req: Request, res: Response) => {
    const body = req.body as {
      audienceType?: 'PARTICULIER' | 'ENTREPRISE';
      courseId?: string;
      instructorId?: string;
      requesterName?: string;
      organizationName?: string;
      requesterEmail?: string;
      requesterPhone?: string;
      supportType?: string;
      functionRole?: string;
      modality?: TrainingModality;
      participantsCount?: number;
      desiredStartDate?: string;
      locationOrCity?: string;
      objectives?: string;
    };

    const audienceType = body.audienceType === 'PARTICULIER' ? 'PARTICULIER' : 'ENTREPRISE';
    const requesterName = body.requesterName?.trim().slice(0, 120) || '';
    const supportType = body.supportType?.trim().slice(0, 140) || undefined;
    const functionRole = body.functionRole?.trim().slice(0, 80) || undefined;
    const organizationName =
      body.organizationName?.trim().slice(0, 140) ||
      (functionRole
        ? `${functionRole}${supportType ? ` — ${supportType}` : ''}`
        : audienceType === 'PARTICULIER'
          ? 'Particulier — Inscription individuelle'
          : 'Entreprise / Organisation');
    const requesterEmail = body.requesterEmail?.trim().slice(0, 160) || '';
    const requesterPhone = body.requesterPhone?.trim().slice(0, 40) || '';
    const desiredStartDate =
      body.desiredStartDate && /^\d{4}-\d{2}-\d{2}$/.test(body.desiredStartDate)
        ? body.desiredStartDate
        : '2026-12-15';
    const locationOrCity = body.locationOrCity?.trim().slice(0, 140) || 'Dakar / En ligne';
    const objectives =
      body.objectives?.trim().slice(0, 1200) ||
      'Inscription et accompagnement pédagogique sur le parcours sélectionné.';

    if (requesterName.length < 2) {
      return res.status(400).json({ error: 'Veuillez renseigner votre nom complet.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail)) {
      return res.status(400).json({ error: 'Veuillez indiquer une adresse e-mail valide.' });
    }
    if (requesterPhone.length < 7) {
      return res.status(400).json({
        error: 'Un numéro de téléphone ou WhatsApp valide est requis pour la mise en relation.',
      });
    }

    const course =
      body.courseId && body.courseId !== 'CUSTOM'
        ? store.instructorCourses.find((c) => c.id === body.courseId && c.status === 'PUBLISHED')
        : undefined;
    const instructor =
      store.instructorUsers.find((u) => u.id === (body.instructorId || course?.instructorId)) ||
      store.instructorUsers[0];

    const modality: TrainingModality =
      body.modality && ['EN_LIGNE', 'PRESENTIEL', 'HYBRIDE'].includes(body.modality)
        ? body.modality
        : course?.modality || 'HYBRIDE';

    const participantsCount =
      audienceType === 'PARTICULIER'
        ? Math.max(1, Math.min(5, Number(body.participantsCount) || 1))
        : Math.max(1, Math.min(500, Number(body.participantsCount) || 10));

    const unitPrice = course?.priceFcfa || 150000;
    const estimatedBudget =
      course?.pricingModel === 'B2B_LICENSE' && audienceType === 'ENTREPRISE'
        ? unitPrice * Math.max(1, Math.ceil(participantsCount / 5))
        : unitPrice * participantsCount;

    const seq = 50 + store.trainingRequests.length;
    const reference = `DEM-FRM-2026-${String(seq).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const requestTitle = course
      ? `${audienceType === 'PARTICULIER' ? 'Inscription' : 'Cohorte'} · ${course.title}`
      : `Parcours sur mesure (${audienceType === 'PARTICULIER' ? 'Particulier' : organizationName})`;

    const diplomateDetails = [
      functionRole ? `Fonction : ${functionRole}` : '',
      supportType ? `Type d’accompagnement : ${supportType}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const created: TrainingRequestRecord = {
      id: `tr-req-${Date.now()}`,
      reference,
      source: 'VITRINE_CLIENT',
      title: requestTitle,
      category: course?.category || 'Formations & Masterclasses',
      courseId: course?.id,
      courseTitle: course?.title,
      instructorId: instructor?.id,
      instructorName: instructor?.name,
      instructorAvatarUrl: instructor?.avatarUrl,
      requesterUserId: 'vitrine-training-client',
      requesterName,
      requesterEmail,
      requesterPhone,
      supportType,
      functionRole,
      requesterSpace: 'intranet',
      organizationName,
      modality,
      participantsCount,
      desiredStartDate,
      durationHours: 14,
      locationOrCity,
      objectives: `${diplomateDetails ? `${diplomateDetails} — ` : ''}${objectives} (Contact : ${requesterPhone})`,
      budgetEstimatedFcfa: estimatedBudget,
      priority: audienceType === 'ENTREPRISE' ? 'HAUTE' : 'NORMALE',
      stage: 'RECUE_RESPONSABLE_FORMATION',
      messages: [
        {
          id: `trm-${Date.now()}`,
          senderId: 'vitrine-training-client',
          senderName: requesterName,
          senderRole:
            audienceType === 'PARTICULIER'
              ? `${functionRole || 'Particulier'} · Site Vitrine`
              : `${organizationName} · Site Vitrine`,
          content: `${diplomateDetails ? `[${diplomateDetails}] ` : ''}${objectives} — Tél/WhatsApp : ${requesterPhone} · ${participantsCount} participant(s) en ${modality} souhaité le ${desiredStartDate} (${locationOrCity}).`,
          createdAt: now,
        },
      ],
      history: [
        {
          id: `trh-${Date.now()}`,
          actorName: requesterName,
          action: `Demande vitrine (${audienceType === 'PARTICULIER' ? 'Particulier' : 'Entreprise'}) reçue par le Responsable Formation pour transmission au formateur`,
          stage: 'RECUE_RESPONSABLE_FORMATION',
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    store.trainingRequests.unshift(created);

    // Le Responsable de Formation reçoit la demande en premier avant transmission au formateur
    const trainingOrg = resolveActiveOrgAndManager();
    const trainingManagerId = trainingOrg
      ? findOrgManagerUserId(trainingOrg.organizationId) || trainingOrg.managerUserId
      : null;
    if (trainingOrg && trainingManagerId) {
      pushPlatformNotification({
        userId: trainingManagerId,
        organizationId: trainingOrg.organizationId,
        title: `Nouvelle demande de devis Formation (${created.reference})`,
        message: `${requesterName} (${organizationName}) demande un devis pour « ${course?.title || requestTitle} » (${participantsCount} participant(s) · ${modality}). Transmettez cette demande au formateur ${instructor?.name || 'concerné'} depuis le Portail Formation.`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
        targetSection: 'training',
      });
    }

    broadcastTrainingEvent?.({
      eventType: 'training_request:created',
      request: created,
    });

    addAuditLog({
      actorId: 'vitrine-training-client',
      actorName: requesterName,
      actorSpace: 'intranet',
      action: 'VITRINE_TRAINING_QUOTE_RECEIVED_BY_MANAGER',
      target: created.reference,
      details: `Demande client ${created.reference} reçue par le Responsable Formation pour « ${course?.title || requestTitle} » (${organizationName}, ${participantsCount} participant(s), ${modality}).`,
      severity: 'INFO',
    });

    return res.status(201).json({
      request: created,
      reference,
      managerName: 'Responsable de Formation Teranex',
      instructorName: instructor?.name || 'Formateur Teranex',
      courseTitle: course?.title || requestTitle,
      message: `Votre demande (${created.reference}) a bien été reçue par le Responsable de Formation Teranex, qui la transmet au formateur ${instructor?.name || 'concerné'} pour l'établissement de votre devis détaillé.`,
    });
  });

  // --- Public Training Quote Tracking (by Reference + Client Email, never exposing internal commission margins) ---
  app.get('/api/public/training-requests/track', (req: Request, res: Response) => {
    const refParam = String(req.query.ref || '').trim().toUpperCase();
    const emailParam = String(req.query.email || '').trim().toLowerCase();

    if (!refParam || !emailParam) {
      return res.status(400).json({
        error: 'Veuillez indiquer la référence du dossier et l’adresse e-mail utilisée lors de la demande.',
      });
    }

    const match = store.trainingRequests.find((r) => {
      const emailOk = r.requesterEmail.trim().toLowerCase() === emailParam;
      if (!emailOk) return false;
      const refs = [r.reference, r.finalQuoteNumber, r.id]
        .filter(Boolean)
        .map((s) => String(s).trim().toUpperCase());
      return refs.includes(refParam);
    });

    if (!match) {
      return res.status(404).json({
        error: 'Aucun dossier de formation ne correspond à cette référence et cette adresse e-mail.',
      });
    }

    const stageLabels: Record<string, string> = {
      RECUE_RESPONSABLE_FORMATION: 'Reçue par le Responsable de Formation (en cours d’affectation)',
      NOUVELLE_DEMANDE: 'Transmise au formateur pour étude',
      ANALYSE_BESOIN: 'Chiffrage pédagogique en cours chez le formateur',
      DEVIS_ENVOYE: 'Devis formateur reçu — finalisation par le Responsable de Formation',
      DEVIS_FINAL_CLIENT: 'Devis final officiel disponible et envoyé',
      VALIDEE_PLANIFIEE: 'Formation validée & planifiée',
      EN_COURS: 'Session en cours',
      TERMINEE: 'Formation terminée',
      REFUSEE: 'Demande clôturée',
    };

    const isFinalQuoteReady = [
      'DEVIS_FINAL_CLIENT',
      'VALIDEE_PLANIFIEE',
      'EN_COURS',
      'TERMINEE',
    ].includes(match.stage);

    let clientQuoteItems: Array<{
      id: string;
      label: string;
      details?: string;
      quantity: number;
      unitPriceFcfa: number;
      totalFcfa: number;
    }> = [];
    let finalClientTotalFcfa: number | null = null;

    if (isFinalQuoteReady) {
      finalClientTotalFcfa = match.finalClientTotalFcfa || match.quotedAmountFcfa || null;
      if (finalClientTotalFcfa && finalClientTotalFcfa > 0) {
        const baseItems = Array.isArray(match.quoteItems) ? match.quoteItems : [];
        const baseSum = baseItems.reduce((s, i) => s + Number(i.totalFcfa || 0), 0);
        if (baseItems.length > 0 && baseSum > 0) {
          const ratio = finalClientTotalFcfa / baseSum;
          let running = 0;
          clientQuoteItems = baseItems.map((item, idx) => {
            const isLast = idx === baseItems.length - 1;
            const totalFcfa = isLast
              ? Math.max(0, finalClientTotalFcfa! - running)
              : Math.round(item.totalFcfa * ratio);
            running += totalFcfa;
            const qty = Math.max(1, item.quantity || 1);
            return {
              id: item.id,
              label: item.label,
              details: item.details,
              quantity: qty,
              unitPriceFcfa: Math.round(totalFcfa / qty),
              totalFcfa,
            };
          });
        }
      }
    }

    const depositRequiredFcfa =
      match.depositRequiredFcfa ?? (finalClientTotalFcfa ? Math.round(finalClientTotalFcfa * 0.5) : 0);
    const depositPaidFcfa = match.depositPaidFcfa || 0;
    const isDepositPaid = depositRequiredFcfa > 0 ? depositPaidFcfa >= depositRequiredFcfa : false;

    return res.json({
      tracking: {
        reference: match.reference,
        stage: match.stage,
        stageLabel: stageLabels[match.stage] || match.stage,
        courseTitle: match.courseTitle || match.title,
        category: match.category,
        instructorName: match.instructorName || 'Formateur certifié Teranex',
        requesterName: match.requesterName,
        organizationName: match.organizationName,
        modality: match.modality,
        desiredStartDate: match.desiredStartDate,
        locationOrCity: match.locationOrCity,
        participantsCount: match.participantsCount,
        isFinalQuoteReady,
        finalQuoteNumber: isFinalQuoteReady ? match.finalQuoteNumber || match.quoteNumber : null,
        finalQuoteSentAt: isFinalQuoteReady ? match.finalQuoteSentAt || match.updatedAt : null,
        finalQuoteNotes: isFinalQuoteReady ? match.finalQuoteNotes || null : null,
        finalClientTotalFcfa,
        depositRequiredFcfa,
        depositPaidFcfa,
        isDepositPaid,
        clientQuoteItems,
      },
    });
  });

  // --- Public Demo Request Capture (Vitrine -> Plateforme Notifications & Suivi) ---
  app.post('/api/public/demo-requests', (req: Request, res: Response) => {
    const body = req.body as {
      fullName?: string;
      organization?: string;
      roleTitle?: string;
      email?: string;
      phone?: string;
      offer?: PublicDemoOfferChoice;
      organizationSize?: string;
      message?: string;
    };

    const fullName = body.fullName?.trim().slice(0, 120) || '';
    const organization = body.organization?.trim().slice(0, 140) || '';
    const roleTitle = body.roleTitle?.trim().slice(0, 120) || 'Direction';
    const email = body.email?.trim().slice(0, 160) || '';
    const phone = body.phone?.trim().slice(0, 40) || '';
    const organizationSize = body.organizationSize?.trim().slice(0, 60) || '51 - 200 collaborateurs';
    const message = body.message?.trim().slice(0, 1200) || '';
    const offer: PublicDemoOfferChoice =
      body.offer &&
      ['SUITE_COMPLETE', 'BUREAU_NUMERIQUE', 'EVENEMENTIEL', 'FORMATION'].includes(body.offer)
        ? body.offer
        : 'SUITE_COMPLETE';

    if (fullName.length < 2 || organization.length < 2) {
      return res.status(400).json({
        error: 'Veuillez renseigner votre nom complet et votre organisation.',
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Adresse e-mail professionnelle invalide.' });
    }
    if (phone.length < 7) {
      return res.status(400).json({ error: 'Numéro de téléphone requis pour planifier la démo.' });
    }

    const seq = 16 + publicDemoRequests.length;
    const reference = `DEMO-TRX-2026-${String(seq).padStart(3, '0')}`;
    const created: PublicDemoRequest = {
      id: `demo-${Date.now()}`,
      reference,
      fullName,
      organization,
      roleTitle,
      email,
      phone,
      offer,
      organizationSize,
      message,
      status: 'NOUVELLE',
      createdAt: new Date().toISOString(),
    };

    publicDemoRequests.unshift(created);

    // Notify Direction & Managers inside the live platform
    const activeManagers = store.intranetUsers.filter(
      (u) => u.status === 'ACTIVE' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(u.role),
    );
    for (const recipient of activeManagers) {
      pushPlatformNotification({
        userId: recipient.id,
        organizationId: recipient.organizationId,
        title: `Nouvelle demande de démo (${created.reference})`,
        message: `${created.fullName} (${created.roleTitle}, ${created.organization}) souhaite découvrir « ${OFFER_LABELS[created.offer]} ».`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
        targetSection: 'crm',
      });
    }

    addAuditLog({
      actorId: 'vitrine-public',
      actorName: created.fullName,
      actorSpace: 'intranet',
      action: 'VITRINE_DEMO_REQUEST_CREATED',
      target: created.reference,
      details: `Demande vitrine : ${created.organization} — ${OFFER_LABELS[created.offer]} (${created.email}).`,
      severity: 'INFO',
    });

    return res.status(201).json({
      request: created,
      message: `Votre demande ${created.reference} a bien été transmise à l’équipe Teranex à Dakar.`,
    });
  });

  // --- Authenticated Platform Endpoint: Consult & Update Vitrine Demo Leads ---
  app.get('/api/public/demo-requests', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (
      !actor ||
      !(actor.space === 'intranet' && (actor.role === 'OWNER' || actor.role === 'MANAGER' || actor.role === 'DIRECTION'))
    ) {
      return res.status(403).json({ error: 'Accès réservé à la Direction ou aux Managers entreprise.' });
    }
    return res.json({ requests: publicDemoRequests });
  });

  app.patch('/api/public/demo-requests/:reqId', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (
      !actor ||
      !(actor.space === 'intranet' && (actor.role === 'OWNER' || actor.role === 'MANAGER' || actor.role === 'DIRECTION'))
    ) {
      return res.status(403).json({ error: 'Accès réservé à la Direction ou aux Managers entreprise.' });
    }

    const item = publicDemoRequests.find((r) => r.id === req.params.reqId);
    if (!item) return res.status(404).json({ error: 'Demande de démo introuvable.' });

    const body = req.body as { status?: PublicDemoStatus };
    if (
      body.status &&
      ['NOUVELLE', 'CONTACTEE', 'DEMO_PLANIFIEE', 'CONVERTIE'].includes(body.status)
    ) {
      item.status = body.status;
    }

    return res.json({ request: item, requests: publicDemoRequests });
  });

  registerModulePersistence('publicShowcase', {
    getState: () => ({ publicDemoRequests }),
    restoreState: (data) => {
      if (Array.isArray(data.publicDemoRequests)) {
        publicDemoRequests.splice(
          0,
          publicDemoRequests.length,
          ...(data.publicDemoRequests as PublicDemoRequest[]),
        );
      }
    },
  });
}

export function getPublicShowcaseCollections() {
  return {
    publicDemoRequests,
  };
}

