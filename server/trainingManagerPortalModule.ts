import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  InstructorCourse,
  TrainingAnnualPlanItem,
  TrainingAttendeeCheckInStatus,
  TrainingBudgetLine,
  TrainingHabilitationRecord,
  TrainingHabilitationStatus,
  TrainingManagerOverviewPayload,
  TrainingManagerSessionItem,
  TrainingModality,
  TrainingPlanItemStatus,
  TrainingRegistrationStatus,
  TrainingRequestRecord,
  TrainingSessionAttendee,
} from '../src/types.js';
import type { pushPlatformNotification } from './cahierModules.js';
import { store } from './db.js';
import { registerModulePersistence } from './persistence.js';
import { getCahierCollections } from './cahierModules.js';

export interface TrainingManagerActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterTrainingManagerPortalDeps {
  getActiveActor: (req: Request) => TrainingManagerActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
  pushNotification?: typeof pushPlatformNotification;
  broadcastTrainingEvent?: (event: {
    eventType: 'training_request:created' | 'training_request:updated' | 'training_request:message';
    request: TrainingRequestRecord;
  }) => void;
  syncTrainingCommission?: (reqItem: TrainingRequestRecord) => void;
}

interface SessionDetailsRecord {
  courseId: string;
  organizationId: string;
  maxSeatsOverride?: number;
  attendees: TrainingSessionAttendee[];
}

const sessionDetailsList: SessionDetailsRecord[] = [
  {
    courseId: 'ic-1',
    organizationId: 'tpd-demo-intranet',
    maxSeatsOverride: 25,
    attendees: [
      {
        id: 'att-101',
        name: 'Awa Diagne',
        department: 'Transformation Digitale',
        email: 'apprenant@teranga-demo.sn',
        status: 'ATTESTE',
        signedAt: '2026-11-18T09:05:00Z',
        certificateCode: 'ATT-TRN-2026-0141',
        issuedAt: '2026-11-18T17:30:00Z',
      },
      {
        id: 'att-102',
        name: 'Khadim Ndiaye',
        department: 'Contrôle & Finance',
        email: 'k.ndiaye@senelec.sn',
        status: 'PRESENT',
        signedAt: '2026-11-18T09:12:00Z',
      },
      {
        id: 'att-103',
        name: 'Marième Fall',
        department: 'Systèmes d’Information',
        email: 'm.fall@teranga-demo.sn',
        status: 'INSCRIT',
      },
    ],
  },
  {
    courseId: 'ic-2',
    organizationId: 'tpd-demo-intranet',
    maxSeatsOverride: 30,
    attendees: [
      {
        id: 'att-201',
        name: 'Amadou Konté',
        department: 'Direction Financière',
        email: 'comptabilite@teranga-demo.sn',
        status: 'ATTESTE',
        signedAt: '2026-11-14T08:50:00Z',
        certificateCode: 'ATT-TRN-2026-0118',
        issuedAt: '2026-11-15T16:45:00Z',
      },
      {
        id: 'att-202',
        name: 'Seynabou Diop',
        department: 'Audit Interne',
        email: 's.diop@teranga-demo.sn',
        status: 'INSCRIT',
      },
    ],
  },
  {
    courseId: 'ic-3',
    organizationId: 'tpd-demo-intranet',
    maxSeatsOverride: 24,
    attendees: [
      {
        id: 'att-301',
        name: 'Moussa Ndiaye',
        department: 'Opérations & Protocole',
        email: 'employe@teranga-demo.sn',
        status: 'PRESENT',
        signedAt: '2026-11-19T09:15:00Z',
      },
    ],
  },
];

const annualPlanItems: TrainingAnnualPlanItem[] = [
  {
    id: 'plan-1',
    axis: 'Souveraineté Cloud & Cybersécurité',
    title: 'Certification Architecture Cloud Souveraine & PRA (2 cohortes)',
    department: 'DSI & Infrastructure',
    modality: 'HYBRIDE',
    targetQuarter: 'T4 2026',
    targetLearners: 20,
    estimatedFcfa: 2800000,
    status: 'EN_COURS',
  },
  {
    id: 'plan-2',
    axis: 'Conformité Financière UEMOA',
    title: 'Maîtrise SYSCOHADA Révisé & Clôture Multi-Devises',
    department: 'Direction Administrative & Financière',
    modality: 'PRESENTIEL',
    targetQuarter: 'T4 2026',
    targetLearners: 15,
    estimatedFcfa: 1950000,
    status: 'REALISE',
  },
  {
    id: 'plan-3',
    axis: 'Excellence Opérationnelle & Protocole',
    title: 'Gestion Événementielle Institutionnelle & Accueil Teranga VIP',
    department: 'Pôle Événementiel & Relations Publiques',
    modality: 'PRESENTIEL',
    targetQuarter: 'T1 2027',
    targetLearners: 18,
    estimatedFcfa: 1650000,
    status: 'PLANIFIE',
  },
  {
    id: 'plan-4',
    axis: 'Passation des Marchés & DAGE',
    title: 'Procédures dématérialisées de passation et contrôle interne',
    department: 'Achats & Juridique',
    modality: 'HYBRIDE',
    targetQuarter: 'T1 2027',
    targetLearners: 22,
    estimatedFcfa: 2400000,
    status: 'PLANIFIE',
  },
];

const habilitationsList: TrainingHabilitationRecord[] = [
  {
    id: 'hab-1',
    employeeName: 'Awa Diagne',
    department: 'Transformation Digitale',
    certificationName: 'Architecte Cloud Souverain & CDP',
    issuedDate: '2026-11-18',
    expiryDate: '2028-11-18',
    status: 'VALIDE',
  },
  {
    id: 'hab-2',
    employeeName: 'Amadou Konté',
    department: 'Direction Financière',
    certificationName: 'Audit & Clôture SYSCOHADA Révisé',
    issuedDate: '2025-12-05',
    expiryDate: '2026-12-05',
    status: 'A_RENOUVELER',
  },
  {
    id: 'hab-3',
    employeeName: 'Moussa Ndiaye',
    department: 'Opérations & Sécurité',
    certificationName: 'Habilitation Protocole & Gestion Foules VIP',
    issuedDate: '2024-11-01',
    expiryDate: '2026-11-01',
    status: 'EXPIRE',
  },
];

const trainingBudgetLines: TrainingBudgetLine[] = [
  {
    id: 'tbdg-1',
    label: 'Parcours Cloud Souverain & PRA (Cohorte DSI)',
    category: 'Pédagogie & Formateurs',
    providerOrTrainer: 'Ibrahima Diallo',
    estimatedFcfa: 2400000,
    committedFcfa: 1850000,
    paidFcfa: 925000,
  },
  {
    id: 'tbdg-2',
    label: 'Séminaire SYSCOHADA & Audit Interne',
    category: 'Finance & Conformité',
    providerOrTrainer: 'Ndeye Fatou Mbaye',
    estimatedFcfa: 1950000,
    committedFcfa: 1950000,
    paidFcfa: 1950000,
  },
  {
    id: 'tbdg-3',
    label: 'Plateforme E-learning, Labs & Émargement QR',
    category: 'Outils & Licences',
    providerOrTrainer: 'Teranex Academy Infra',
    estimatedFcfa: 1200000,
    committedFcfa: 900000,
    paidFcfa: 900000,
  },
];

export function registerTrainingManagerPortalModule(
  app: Express,
  deps: RegisterTrainingManagerPortalDeps,
) {
  const { getActiveActor, addAuditLog, pushNotification, broadcastTrainingEvent, syncTrainingCommission } = deps;

  function canManageTraining(actor: TrainingManagerActor | null): actor is TrainingManagerActor {
    if (!actor) return false;
    return actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role);
  }

  // --- Public QR Code Verification Endpoint ---
  app.get('/api/public/attestations/verify/:code', (req: Request, res: Response) => {
    const rawCode = String(req.params.code || '').trim();
    const normalized = rawCode.toUpperCase();
    if (!normalized) {
      return res.status(400).json({
        valid: false,
        error: 'Code de vérification manquant.',
      });
    }

    // 1. Check Training Manager Portal session attestations (ATT-TRN-...)
    for (const details of sessionDetailsList) {
      const attendee = details.attendees.find(
        (a) => a.status === 'ATTESTE' && a.certificateCode?.toUpperCase() === normalized,
      );
      if (attendee && attendee.certificateCode) {
        const course = store.instructorCourses.find((c) => c.id === details.courseId);
        const orgUser = store.intranetUsers.find((u) => u.organizationId === details.organizationId);
        return res.json({
          valid: true,
          kind: 'FORMATION_SESSION',
          code: attendee.certificateCode,
          title: course?.title || 'Session de formation professionnelle',
          category: course?.category || 'Formation B2B',
          organizationName: orgUser?.organizationName || 'Teranga Prestige — Intranet',
          recipientName: attendee.name,
          recipientDepartment: attendee.department,
          instructorName: course?.instructorName || 'Formateur certifié Teranex',
          durationHours: course ? Number.parseInt(course.estimatedDuration, 10) || 14 : 0,
          modality: course?.modality || 'HYBRIDE',
          signedAt: attendee.signedAt,
          issuedAt: attendee.issuedAt,
        });
      }
    }

    // 2. Check Learner Portal certificates (CERT-TPD-...)
    const learnerCourse = store.learnerCourses.find(
      (c) => c.certificate?.certificateNumber?.toUpperCase() === normalized,
    );
    if (learnerCourse?.certificate) {
      const learner = store.learnerUsers.find((u) => u.id === learnerCourse.learnerId);
      return res.json({
        valid: true,
        kind: 'PARCOURS_APPRENANT',
        code: learnerCourse.certificate.certificateNumber,
        title: learnerCourse.title,
        category: learnerCourse.category,
        organizationName: learnerCourse.companySponsor || learner?.companyName || 'Teranga Prestige Digital',
        recipientName: learner?.name || 'Apprenant certifié',
        recipientDepartment: learner?.jobTitle || 'Parcours certifiant',
        instructorName: learnerCourse.instructor,
        durationHours: learnerCourse.durationHours,
        modality: learnerCourse.modality,
        mention: learnerCourse.certificate.mention,
        issuedAt: learnerCourse.certificate.issuedAt,
      });
    }

    // 3. Check HR / Intranet official attestations (QR-TPD-... or ATT-2026-...)
    const { hrAttestations } = getCahierCollections();
    const hrAtt = hrAttestations.find(
      (a) =>
        a.verificationCode.toUpperCase() === normalized ||
        a.reference.toUpperCase() === normalized,
    );
    if (hrAtt) {
      return res.json({
        valid: true,
        kind: 'ATTESTATION_RH',
        code: hrAtt.verificationCode,
        reference: hrAtt.reference,
        title: `Attestation administrative de ${hrAtt.type.toLowerCase()}`,
        organizationName: 'Teranga Prestige — Intranet',
        recipientName: hrAtt.userName,
        instructorName: hrAtt.signedBy,
        issuedAt: hrAtt.issuedAt,
      });
    }

    return res.status(404).json({
      valid: false,
      error: `Aucune attestation authentifiée trouvée pour la référence « ${rawCode} ».`,
    });
  });

  function requireTrainingManager(req: Request, res: Response): TrainingManagerActor | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (!canManageTraining(actor)) {
      res.status(403).json({
        error: 'Accès réservé aux Responsables Formation, Managers ou Direction (interdit au Superadmin).',
      });
      return null;
    }
    return actor;
  }

  function ensureSessionDetails(course: InstructorCourse, orgId: string): SessionDetailsRecord {
    let rec = sessionDetailsList.find((d) => d.courseId === course.id);
    if (!rec) {
      rec = {
        courseId: course.id,
        organizationId: orgId,
        maxSeatsOverride: Math.max(25, course.enrolledCount + 6),
        attendees: [],
      };
      sessionDetailsList.push(rec);
    }
    return rec;
  }

  function computeRegistrationStatus(enrolled: number, maxSeats: number): TrainingRegistrationStatus {
    if (enrolled >= maxSeats) return 'COMPLET';
    if (maxSeats - enrolled <= 3) return 'DERNIERES_PLACES';
    return 'OUVERTE';
  }

  function buildOverview(actor: TrainingManagerActor): TrainingManagerOverviewPayload {
    const visibleCourses = store.instructorCourses.filter(
      (c) => c.status === 'PUBLISHED' || c.status === 'DRAFT',
    );

    const sessions: TrainingManagerSessionItem[] = visibleCourses.map((c) => {
      const details = ensureSessionDetails(c, actor.organizationId);
      const maxSeats = Math.max(details.maxSeatsOverride || 25, c.enrolledCount, details.attendees.length);
      const inst = store.instructorUsers.find((u) => u.id === c.instructorId);
      const enrolled = Math.max(c.enrolledCount, details.attendees.length);
      const signedCount = details.attendees.filter(
        (a) => a.status === 'PRESENT' || a.status === 'ATTESTE',
      ).length;
      const certificatesIssuedCount = details.attendees.filter(
        (a) => a.status === 'ATTESTE' && Boolean(a.certificateCode),
      ).length;

      return {
        id: c.id,
        title: c.title,
        category: c.category,
        instructor: c.instructorName,
        instructorId: c.instructorId,
        instructorAvatarUrl: inst?.avatarUrl || c.instructorAvatarUrl,
        modality: c.modality,
        durationHours: Number.parseInt(c.estimatedDuration, 10) || 14,
        nextSession: c.nextSessionDate || '2026-12-15',
        startHour: c.startHour ?? 9,
        enrolled,
        maxSeats,
        feeFcfa: c.priceFcfa,
        certified: true,
        registrationStatus: computeRegistrationStatus(enrolled, maxSeats),
        description: c.description,
        locationOrPlatform: c.locationOrPlatform || 'Campus Teranga Dakar Plateau',
        attendees: details.attendees,
        signedCount,
        certificatesIssuedCount,
      };
    });

    const visibleRequests = store.trainingRequests
      .filter((r) => {
        return (
          r.requesterUserId === actor.id ||
          r.requesterSpace === 'intranet' ||
          r.requesterUserId === 'vitrine-training-client' ||
          r.source === 'VITRINE_CLIENT'
        );
      })
      .map((r) => {
        const inst = r.instructorId
          ? store.instructorUsers.find((u) => u.id === r.instructorId)
          : undefined;
        return {
          ...r,
          instructorAvatarUrl: inst?.avatarUrl || r.instructorAvatarUrl,
        };
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));

    const courseStatusPriority: Record<string, number> = {
      PENDING_VALIDATION: 0,
      REJECTED: 1,
      DRAFT: 2,
      PUBLISHED: 3,
      ARCHIVED: 4,
    };

    const coursesForValidation = store.instructorCourses
      .map((c) => {
        const inst = store.instructorUsers.find((u) => u.id === c.instructorId);
        return {
          ...c,
          instructorName: inst?.name || c.instructorName,
          instructorAvatarUrl: inst?.avatarUrl || c.instructorAvatarUrl,
        };
      })
      .sort((a, b) => {
        const pa = courseStatusPriority[a.status] ?? 9;
        const pb = courseStatusPriority[b.status] ?? 9;
        if (pa !== pb) return pa - pb;
        return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
      });

    const instructorsCatalog = store.instructorUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      specialty: u.specialty,
      city: u.city,
      avatarUrl: u.avatarUrl,
      publishedCoursesCount: store.instructorCourses.filter(
        (c) => c.instructorId === u.id && c.status === 'PUBLISHED',
      ).length,
    }));

    const totalSessions = sessions.length;
    const openSessionsCount = sessions.filter((s) => s.registrationStatus !== 'COMPLET').length;
    const totalEnrolled = sessions.reduce((s, item) => s + item.enrolled, 0);
    const totalSeats = sessions.reduce((s, item) => s + item.maxSeats, 0);
    const signedCount = sessions.reduce((s, item) => s + item.signedCount, 0);
    const certificatesCount = sessions.reduce((s, item) => s + item.certificatesIssuedCount, 0);

    const planRealised = annualPlanItems.filter((p) => p.status === 'REALISE').length;
    const planInProgress = annualPlanItems.filter((p) => p.status === 'EN_COURS').length;
    const planCompletionPct =
      annualPlanItems.length > 0
        ? Math.round(((planRealised + planInProgress * 0.5) / annualPlanItems.length) * 100)
        : 0;

    const budgetEstimatedFcfa = trainingBudgetLines.reduce((s, b) => s + b.estimatedFcfa, 0);
    const budgetCommittedFcfa = trainingBudgetLines.reduce((s, b) => s + b.committedFcfa, 0);
    const budgetPaidFcfa = trainingBudgetLines.reduce((s, b) => s + b.paidFcfa, 0);
    const pendingRequestsCount = visibleRequests.filter((r) =>
      [
        'RECUE_RESPONSABLE_FORMATION',
        'NOUVELLE_DEMANDE',
        'ANALYSE_BESOIN',
        'DEVIS_ENVOYE',
        'DEVIS_FINAL_CLIENT',
      ].includes(r.stage),
    ).length;
    const expiringHabilitationsCount = habilitationsList.filter(
      (h) => h.status === 'A_RENOUVELER' || h.status === 'EXPIRE',
    ).length;
    const pendingValidationCoursesCount = coursesForValidation.filter(
      (c) => c.status === 'PENDING_VALIDATION',
    ).length;
    const vitrineRequestsToDispatchCount = visibleRequests.filter(
      (r) => r.stage === 'RECUE_RESPONSABLE_FORMATION',
    ).length;

    return {
      sessions,
      planItems: annualPlanItems,
      habilitations: habilitationsList,
      budgetLines: trainingBudgetLines,
      trainingRequests: visibleRequests,
      instructorsCatalog,
      coursesCatalog: coursesForValidation.filter((c) => c.status === 'PUBLISHED'),
      coursesForValidation,
      kpis: {
        totalSessions,
        openSessionsCount,
        totalEnrolled,
        totalSeats,
        signedCount,
        certificatesCount,
        planCompletionPct,
        budgetEstimatedFcfa,
        budgetCommittedFcfa,
        budgetPaidFcfa,
        pendingRequestsCount,
        expiringHabilitationsCount,
        pendingValidationCoursesCount,
        vitrineRequestsToDispatchCount,
      },
    };
  }

  // --- Overview ---
  app.get('/api/training-manager/overview', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;
    return res.json(buildOverview(actor));
  });

  // --- Sessions CRUD ---
  app.post('/api/training-manager/sessions', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const body = req.body as {
      title?: string;
      category?: string;
      instructorId?: string;
      instructorName?: string;
      modality?: TrainingModality;
      nextSession?: string;
      startHour?: number;
      durationHours?: number;
      maxSeats?: number;
      feeFcfa?: number;
      locationOrPlatform?: string;
      description?: string;
    };

    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'L’intitulé de la formation est obligatoire.' });
    }

    const chosenInst = body.instructorId
      ? store.instructorUsers.find((u) => u.id === body.instructorId)
      : store.instructorUsers[0];
    const modality: TrainingModality =
      body.modality && ['EN_LIGNE', 'HYBRIDE', 'PRESENTIEL'].includes(body.modality)
        ? body.modality
        : 'HYBRIDE';
    const nextDate =
      body.nextSession && /^\d{4}-\d{2}-\d{2}$/.test(body.nextSession)
        ? body.nextSession
        : '2027-01-19';
    const now = new Date().toISOString();

    const created: InstructorCourse = {
      id: `ic-${Date.now()}`,
      instructorId: chosenInst?.id || 'inst-1',
      instructorName:
        body.instructorName?.trim().slice(0, 100) || chosenInst?.name || 'Ibrahima Diallo',
      instructorAvatarUrl: chosenInst?.avatarUrl,
      title: body.title.trim().slice(0, 140),
      category: body.category?.trim().slice(0, 80) || 'Management & Gouvernance',
      pricingModel: 'ONE_TIME',
      priceFcfa: Math.max(0, Number(body.feeFcfa) || 350000),
      description:
        body.description?.trim().slice(0, 600) ||
        'Session planifiée depuis le Portail Responsable Formation.',
      level: 'TOUS_NIVEAUX',
      estimatedDuration: `${Math.max(2, Number(body.durationHours) || 14)}h 00min`,
      modality,
      locationOrPlatform:
        body.locationOrPlatform?.trim().slice(0, 120) ||
        (modality === 'EN_LIGNE'
          ? 'Classe Virtuelle Teranex'
          : 'Campus Teranga Dakar Plateau'),
      nextSessionDate: nextDate,
      startHour: typeof body.startHour === 'number' ? body.startHour : 9,
      chapters: [
        {
          id: `ch-${Date.now()}`,
          title: 'Module 1 : Fondamentaux & Cas Pratiques',
          description: 'Programme structuré et supports numériques.',
          lessons: [
            {
              id: `il-${Date.now()}`,
              title: 'Support de session & Atelier',
              type: 'PDF',
              durationMinutes: 60,
              fileName: 'Support_Session_Teranex.pdf',
            },
          ],
        },
      ],
      images: ['/src/assets/images/course_cloud_cyber_1794940322970.jpg'],
      status: 'PUBLISHED',
      enrolledCount: 0,
      completionRate: 0,
      rating: 5.0,
      createdAt: now,
      updatedAt: now,
    };

    store.instructorCourses.unshift(created);
    sessionDetailsList.push({
      courseId: created.id,
      organizationId: actor.organizationId,
      maxSeatsOverride: Math.max(5, Number(body.maxSeats) || 25),
      attendees: [],
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRAINING_SESSION_CREATED',
      target: created.id,
      details: `Session créée : ${created.title} (${created.nextSessionDate}).`,
      severity: 'INFO',
    });

    return res.status(201).json({ sessionId: created.id, ...buildOverview(actor) });
  });

  app.patch('/api/training-manager/sessions/:sessionId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const course = store.instructorCourses.find((c) => c.id === req.params.sessionId);
    if (!course) return res.status(404).json({ error: 'Session de formation introuvable.' });
    const details = ensureSessionDetails(course, actor.organizationId);

    const body = req.body as {
      title?: string;
      category?: string;
      instructorId?: string;
      modality?: TrainingModality;
      nextSession?: string;
      startHour?: number;
      durationHours?: number;
      maxSeats?: number;
      feeFcfa?: number;
      locationOrPlatform?: string;
      description?: string;
    };

    if (body.title?.trim()) course.title = body.title.trim().slice(0, 140);
    if (body.category?.trim()) course.category = body.category.trim().slice(0, 80);
    if (body.instructorId) {
      const inst = store.instructorUsers.find((u) => u.id === body.instructorId);
      if (inst) {
        course.instructorId = inst.id;
        course.instructorName = inst.name;
        course.instructorAvatarUrl = inst.avatarUrl;
      }
    }
    if (body.modality && ['EN_LIGNE', 'HYBRIDE', 'PRESENTIEL'].includes(body.modality)) {
      course.modality = body.modality;
    }
    if (body.nextSession && /^\d{4}-\d{2}-\d{2}$/.test(body.nextSession)) {
      course.nextSessionDate = body.nextSession;
    }
    if (typeof body.startHour === 'number' && body.startHour >= 6 && body.startHour <= 22) {
      course.startHour = body.startHour;
    }
    if (typeof body.durationHours === 'number' && body.durationHours >= 1) {
      course.estimatedDuration = `${body.durationHours}h 00min`;
    }
    if (typeof body.maxSeats === 'number' && body.maxSeats >= 5) {
      details.maxSeatsOverride = body.maxSeats;
    }
    if (typeof body.feeFcfa === 'number' && body.feeFcfa >= 0) {
      course.priceFcfa = body.feeFcfa;
    }
    if (body.locationOrPlatform?.trim()) {
      course.locationOrPlatform = body.locationOrPlatform.trim().slice(0, 120);
    }
    if (body.description !== undefined) {
      course.description = body.description.trim().slice(0, 600);
    }
    course.updatedAt = new Date().toISOString();

    return res.json(buildOverview(actor));
  });

  app.delete('/api/training-manager/sessions/:sessionId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const idx = store.instructorCourses.findIndex((c) => c.id === req.params.sessionId);
    if (idx === -1) return res.status(404).json({ error: 'Session de formation introuvable.' });

    const [removed] = store.instructorCourses.splice(idx, 1);
    const dIdx = sessionDetailsList.findIndex((d) => d.courseId === removed.id);
    if (dIdx !== -1) sessionDetailsList.splice(dIdx, 1);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRAINING_SESSION_DELETED',
      target: removed.id,
      details: `Session supprimée : ${removed.title}.`,
      severity: 'WARNING',
    });

    return res.json(buildOverview(actor));
  });

  // --- Attendees, Digital Émargement & QR Attestations ---
  app.post('/api/training-manager/sessions/:sessionId/attendees', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const course = store.instructorCourses.find((c) => c.id === req.params.sessionId);
    if (!course) return res.status(404).json({ error: 'Session de formation introuvable.' });
    const details = ensureSessionDetails(course, actor.organizationId);

    const body = req.body as { name?: string; department?: string; email?: string };
    if (!body.name?.trim()) {
      return res.status(400).json({ error: 'Nom du participant requis.' });
    }

    const attendee: TrainingSessionAttendee = {
      id: `att-${Date.now()}`,
      name: body.name.trim().slice(0, 100),
      department: body.department?.trim().slice(0, 80) || 'Collaborateur Interne',
      email: body.email?.trim().slice(0, 140) || '',
      status: 'INSCRIT',
    };

    details.attendees.unshift(attendee);
    course.enrolledCount += 1;

    return res.status(201).json(buildOverview(actor));
  });

  app.patch(
    '/api/training-manager/sessions/:sessionId/attendees/:attendeeId/checkin',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const course = store.instructorCourses.find((c) => c.id === req.params.sessionId);
      if (!course) return res.status(404).json({ error: 'Session de formation introuvable.' });
      const details = ensureSessionDetails(course, actor.organizationId);

      const attendee = details.attendees.find((a) => a.id === req.params.attendeeId);
      if (!attendee) return res.status(404).json({ error: 'Participant introuvable.' });

      const body = req.body as { action?: 'SIGN' | 'ISSUE_CERTIFICATE' | 'MARK_ABSENT' };
      const now = new Date().toISOString();

      if (body.action === 'ISSUE_CERTIFICATE') {
        attendee.status = 'ATTESTE';
        attendee.signedAt = attendee.signedAt || now;
        attendee.certificateCode =
          attendee.certificateCode ||
          `ATT-TRN-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
        attendee.issuedAt = now;
      } else if (body.action === 'MARK_ABSENT') {
        attendee.status = 'ABSENT';
      } else {
        if (attendee.status === 'PRESENT' || attendee.status === 'ATTESTE') {
          attendee.status = 'INSCRIT';
          attendee.signedAt = undefined;
        } else {
          attendee.status = 'PRESENT';
          attendee.signedAt = now;
        }
      }

      return res.json(buildOverview(actor));
    },
  );

  app.delete(
    '/api/training-manager/sessions/:sessionId/attendees/:attendeeId',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const course = store.instructorCourses.find((c) => c.id === req.params.sessionId);
      if (!course) return res.status(404).json({ error: 'Session introuvable.' });
      const details = ensureSessionDetails(course, actor.organizationId);

      const idx = details.attendees.findIndex((a) => a.id === req.params.attendeeId);
      if (idx === -1) return res.status(404).json({ error: 'Participant introuvable.' });
      details.attendees.splice(idx, 1);
      course.enrolledCount = Math.max(0, course.enrolledCount - 1);

      return res.json(buildOverview(actor));
    },
  );

  // --- Annual Training Plan ---
  app.post('/api/training-manager/plan', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const body = req.body as {
      axis?: string;
      title?: string;
      department?: string;
      modality?: TrainingModality;
      targetQuarter?: string;
      targetLearners?: number;
      estimatedFcfa?: number;
    };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'Intitulé de l’action de formation requis.' });
    }

    annualPlanItems.unshift({
      id: `plan-${Date.now()}`,
      axis: body.axis?.trim().slice(0, 80) || 'Développement des Compétences',
      title: body.title.trim().slice(0, 140),
      department: body.department?.trim().slice(0, 80) || 'Toutes directions',
      modality:
        body.modality && ['EN_LIGNE', 'HYBRIDE', 'PRESENTIEL'].includes(body.modality)
          ? body.modality
          : 'HYBRIDE',
      targetQuarter: body.targetQuarter?.trim().slice(0, 20) || 'T1 2027',
      targetLearners: Math.max(1, Number(body.targetLearners) || 12),
      estimatedFcfa: Math.max(0, Number(body.estimatedFcfa) || 1200000),
      status: 'PLANIFIE',
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/training-manager/plan/:itemId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const item = annualPlanItems.find((p) => p.id === req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Action du plan introuvable.' });

    const nextCycle: Record<TrainingPlanItemStatus, TrainingPlanItemStatus> = {
      PLANIFIE: 'EN_COURS',
      EN_COURS: 'REALISE',
      REALISE: 'PLANIFIE',
    };
    const body = req.body as { status?: TrainingPlanItemStatus };
    item.status =
      body.status && ['PLANIFIE', 'EN_COURS', 'REALISE'].includes(body.status)
        ? body.status
        : nextCycle[item.status];

    return res.json(buildOverview(actor));
  });

  app.delete('/api/training-manager/plan/:itemId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const idx = annualPlanItems.findIndex((p) => p.id === req.params.itemId);
    if (idx === -1) return res.status(404).json({ error: 'Action introuvable.' });
    annualPlanItems.splice(idx, 1);

    return res.json(buildOverview(actor));
  });

  // --- Regulatory Habilitations ---
  app.post('/api/training-manager/habilitations', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const body = req.body as {
      employeeName?: string;
      department?: string;
      certificationName?: string;
      issuedDate?: string;
      expiryDate?: string;
      status?: TrainingHabilitationStatus;
    };
    if (!body.employeeName?.trim() || !body.certificationName?.trim()) {
      return res.status(400).json({ error: 'Collaborateur et intitulé d’habilitation requis.' });
    }

    habilitationsList.unshift({
      id: `hab-${Date.now()}`,
      employeeName: body.employeeName.trim().slice(0, 100),
      department: body.department?.trim().slice(0, 80) || 'Opérations',
      certificationName: body.certificationName.trim().slice(0, 140),
      issuedDate:
        body.issuedDate && /^\d{4}-\d{2}-\d{2}$/.test(body.issuedDate)
          ? body.issuedDate
          : '2026-11-22',
      expiryDate:
        body.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(body.expiryDate)
          ? body.expiryDate
          : '2028-11-22',
      status:
        body.status && ['VALIDE', 'A_RENOUVELER', 'EXPIRE'].includes(body.status)
          ? body.status
          : 'VALIDE',
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/training-manager/habilitations/:habId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const hab = habilitationsList.find((h) => h.id === req.params.habId);
    if (!hab) return res.status(404).json({ error: 'Habilitation introuvable.' });

    const body = req.body as { action?: 'RENEW' | 'FLAG' };
    if (body.action === 'RENEW') {
      const today = new Date();
      const nextYear = new Date(today);
      nextYear.setFullYear(today.getFullYear() + 2);
      hab.issuedDate = today.toISOString().slice(0, 10);
      hab.expiryDate = nextYear.toISOString().slice(0, 10);
      hab.status = 'VALIDE';
    } else {
      hab.status = hab.status === 'VALIDE' ? 'A_RENOUVELER' : 'VALIDE';
    }

    return res.json(buildOverview(actor));
  });

  app.delete('/api/training-manager/habilitations/:habId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const idx = habilitationsList.findIndex((h) => h.id === req.params.habId);
    if (idx === -1) return res.status(404).json({ error: 'Habilitation introuvable.' });
    habilitationsList.splice(idx, 1);

    return res.json(buildOverview(actor));
  });

  // --- Budget Lines ---
  app.post('/api/training-manager/budget', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const body = req.body as {
      label?: string;
      category?: string;
      providerOrTrainer?: string;
      estimatedFcfa?: number;
      committedFcfa?: number;
      paidFcfa?: number;
    };
    if (!body.label?.trim()) {
      return res.status(400).json({ error: 'Libellé du poste budgétaire requis.' });
    }

    trainingBudgetLines.unshift({
      id: `tbdg-${Date.now()}`,
      label: body.label.trim().slice(0, 140),
      category: body.category?.trim().slice(0, 60) || 'Pédagogie & Formateurs',
      providerOrTrainer: body.providerOrTrainer?.trim().slice(0, 100) || undefined,
      estimatedFcfa: Math.max(0, Number(body.estimatedFcfa) || 0),
      committedFcfa: Math.max(0, Number(body.committedFcfa) || 0),
      paidFcfa: Math.max(0, Number(body.paidFcfa) || 0),
    });

    return res.status(201).json(buildOverview(actor));
  });

  app.patch('/api/training-manager/budget/:lineId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const line = trainingBudgetLines.find((b) => b.id === req.params.lineId);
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

  app.delete('/api/training-manager/budget/:lineId', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const idx = trainingBudgetLines.findIndex((b) => b.id === req.params.lineId);
    if (idx === -1) return res.status(404).json({ error: 'Ligne budgétaire introuvable.' });
    trainingBudgetLines.splice(idx, 1);

    return res.json(buildOverview(actor));
  });

  // --- Training Course Validation & Vitrine Publication ---
  app.patch('/api/training-manager/courses/:courseId/review', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const course = store.instructorCourses.find((c) => c.id === req.params.courseId);
    if (!course) return res.status(404).json({ error: 'Offre de formation introuvable.' });

    const { decision, rejectionReason } = req.body as {
      decision?: 'APPROVE_PUBLISH' | 'REJECT' | 'UNPUBLISH';
      rejectionReason?: string;
    };

    if (!decision || !['APPROVE_PUBLISH', 'REJECT', 'UNPUBLISH'].includes(decision)) {
      return res.status(400).json({ error: 'Décision de validation invalide.' });
    }

    const now = new Date().toISOString();
    if (decision === 'APPROVE_PUBLISH') {
      course.status = 'PUBLISHED';
      course.validatedAt = now;
      course.validatedByName = actor.name;
      course.rejectionReason = undefined;
    } else if (decision === 'REJECT') {
      if (!rejectionReason?.trim() || rejectionReason.trim().length < 3) {
        return res.status(400).json({
          error: 'Veuillez indiquer un motif de refus ou de correction pour le formateur.',
        });
      }
      course.status = 'REJECTED';
      course.validatedAt = now;
      course.validatedByName = actor.name;
      course.rejectionReason = rejectionReason.trim().slice(0, 500);
    } else {
      course.status = 'DRAFT';
    }
    course.updatedAt = now;

    pushNotification?.({
      userId: course.instructorId,
      organizationId: 'teranga-academy',
      title:
        decision === 'APPROVE_PUBLISH'
          ? `Formation publiée sur le site vitrine : ${course.title}`
          : decision === 'REJECT'
            ? `Formation à ajuster : ${course.title}`
            : `Formation retirée du site vitrine : ${course.title}`,
      message:
        decision === 'APPROVE_PUBLISH'
          ? `Le Responsable de Formation (${actor.name}) a validé et publié votre programme sur le site vitrine Teranex.`
          : decision === 'REJECT'
            ? `Motif du Responsable de Formation (${actor.name}) : ${course.rejectionReason}`
            : `Le programme « ${course.title} » a été repassé en brouillon par ${actor.name}.`,
      category: 'WORKFLOW',
      priority: decision === 'REJECT' ? 'HAUTE' : 'NORMALE',
      channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
      targetSection: 'instructor',
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action:
        decision === 'APPROVE_PUBLISH'
          ? 'TRAINING_COURSE_PUBLISHED'
          : decision === 'REJECT'
            ? 'TRAINING_COURSE_REJECTED'
            : 'TRAINING_COURSE_UNPUBLISHED',
      target: course.id,
      details: `${course.title} (${course.instructorName})${course.rejectionReason ? ` · Motif : ${course.rejectionReason}` : ''}`,
      severity: decision === 'REJECT' ? 'WARNING' : 'INFO',
    });

    return res.json(buildOverview(actor));
  });

  // --- Forward Client Training Quote Request to Concerned Trainer ---
  app.post(
    '/api/training-manager/training-requests/:reqId/forward',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
      if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

      if (reqItem.stage !== 'RECUE_RESPONSABLE_FORMATION') {
        return res.status(400).json({ error: 'Cette demande a déjà été transmise au formateur.' });
      }

      const body = req.body as {
        instructorId?: string;
        managerInstruction?: string;
      };
      const targetInstId = body.instructorId?.trim() || reqItem.instructorId;
      const targetInst =
        store.instructorUsers.find((u) => u.id === targetInstId) || store.instructorUsers[0];
      if (!targetInst) {
        return res.status(404).json({ error: 'Aucun formateur disponible pour l’affectation.' });
      }

      const now = new Date().toISOString();
      const instruction = body.managerInstruction?.trim().slice(0, 600);

      reqItem.instructorId = targetInst.id;
      reqItem.instructorName = targetInst.name;
      reqItem.instructorAvatarUrl = targetInst.avatarUrl;
      reqItem.stage = 'NOUVELLE_DEMANDE';
      reqItem.forwardedToInstructorAt = now;
      reqItem.forwardedByName = actor.name;
      reqItem.managerInstruction = instruction || undefined;
      reqItem.updatedAt = now;

      reqItem.messages.push({
        id: `trm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: actor.id,
        senderName: actor.name,
        senderRole: 'Responsable de Formation',
        content: instruction
          ? `Demande transmise pour chiffrage détaillé. Consigne : ${instruction}`
          : 'Demande client vérifiée et transmise au formateur pour établissement du devis détaillé.',
        createdAt: now,
      });

      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: `Demande transmise au formateur ${targetInst.name} pour devis détaillé`,
        stage: 'NOUVELLE_DEMANDE',
        timestamp: now,
      });

      pushNotification?.({
        userId: targetInst.id,
        organizationId: 'teranga-academy',
        title: `Demande de devis transmise (${reqItem.reference})`,
        message: `${actor.name} vous transmet le besoin de ${reqItem.requesterName} (${reqItem.organizationName}) pour « ${reqItem.title} ». Établissez votre devis détaillé depuis votre Espace Formateur.`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        channelsSent: ['IN_APP', 'EMAIL', 'PUSH_WEB'],
        targetSection: 'instructor',
      });

      broadcastTrainingEvent?.({
        eventType: 'training_request:updated',
        request: reqItem,
      });

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'TRAINING_REQUEST_FORWARDED_TO_INSTRUCTOR',
        target: reqItem.reference,
        details: `Demande ${reqItem.reference} transmise à ${targetInst.name}${instruction ? ` · ${instruction}` : ''}`,
        severity: 'INFO',
      });

      return res.json(buildOverview(actor));
    },
  );

  // --- Apply Commission (%) & Send Final Client Training Quote ---
  app.post(
    '/api/training-manager/training-requests/:reqId/finalize-quote',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
      if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

      if (reqItem.stage !== 'DEVIS_ENVOYE' && reqItem.stage !== 'DEVIS_FINAL_CLIENT') {
        return res.status(400).json({
          error:
            'Le devis détaillé du formateur doit d’abord être reçu avant d’appliquer la commission et d’émettre le devis final.',
        });
      }

      const body = req.body as {
        commissionRatePercent?: number;
        finalQuoteNotes?: string;
      };

      const itemsSum = Array.isArray(reqItem.quoteItems)
        ? reqItem.quoteItems.reduce((sum, item) => sum + Number(item.totalFcfa || 0), 0)
        : 0;
      const trainerTotal =
        reqItem.trainerTotalFcfa && reqItem.trainerTotalFcfa > 0
          ? reqItem.trainerTotalFcfa
          : itemsSum > 0
            ? itemsSum
            : reqItem.quotedAmountFcfa || reqItem.budgetEstimatedFcfa || 0;

      if (trainerTotal <= 0) {
        return res.status(400).json({
          error: 'Le montant total du devis formateur doit être supérieur à 0 FCFA.',
        });
      }

      const rawRate = Number(
        body.commissionRatePercent !== undefined
          ? body.commissionRatePercent
          : reqItem.commissionRatePercent ?? 10,
      );
      if (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 100) {
        return res.status(400).json({
          error: 'Le pourcentage de commission doit être compris entre 0% et 100%.',
        });
      }

      const ratePercent = Math.round(rawRate * 100) / 100;
      const commissionAmountFcfa = Math.round((trainerTotal * ratePercent) / 100);
      const finalClientTotalFcfa = trainerTotal + commissionAmountFcfa;
      const now = new Date().toISOString();

      reqItem.trainerTotalFcfa = trainerTotal;
      reqItem.commissionRatePercent = ratePercent;
      reqItem.commissionAmountFcfa = commissionAmountFcfa;
      reqItem.finalClientTotalFcfa = finalClientTotalFcfa;
      reqItem.quotedAmountFcfa = finalClientTotalFcfa;
      reqItem.finalQuoteNumber =
        reqItem.finalQuoteNumber ||
        `DEV-FRM-CLI-2026-${String(Math.floor(100 + Math.random() * 899))}`;
      reqItem.finalQuoteSentAt = now;
      reqItem.finalQuoteSentByName = actor.name;
      if (body.finalQuoteNotes?.trim()) {
        reqItem.finalQuoteNotes = body.finalQuoteNotes.trim().slice(0, 800);
      }
      reqItem.stage = 'DEVIS_FINAL_CLIENT';
      reqItem.updatedAt = now;

      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: `Devis final client ${reqItem.finalQuoteNumber} envoyé (${finalClientTotalFcfa.toLocaleString('fr-FR')} FCFA · commission ${ratePercent}% incluse)`,
        stage: 'DEVIS_FINAL_CLIENT',
        timestamp: now,
      });

      reqItem.messages.push({
        id: `trm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: actor.id,
        senderName: actor.name,
        senderRole: 'Responsable de Formation',
        content: `Devis final client ${reqItem.finalQuoteNumber} émis (${finalClientTotalFcfa.toLocaleString('fr-FR')} FCFA) et mis à disposition du client ${reqItem.requesterName}.`,
        createdAt: now,
      });

      syncTrainingCommission?.(reqItem);

      if (reqItem.instructorId) {
        pushNotification?.({
          userId: reqItem.instructorId,
          organizationId: 'teranga-academy',
          title: `Devis final client envoyé (${reqItem.finalQuoteNumber})`,
          message: `${actor.name} a validé votre chiffrage (${trainerTotal.toLocaleString('fr-FR')} FCFA), appliqué la commission (${ratePercent}%) et transmis le devis final (${finalClientTotalFcfa.toLocaleString('fr-FR')} FCFA) à ${reqItem.requesterName}.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          channelsSent: ['IN_APP', 'EMAIL'],
          targetSection: 'instructor',
        });
      }

      broadcastTrainingEvent?.({
        eventType: 'training_request:updated',
        request: reqItem,
      });

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'TRAINING_FINAL_QUOTE_SENT_TO_CLIENT',
        target: reqItem.reference,
        details: `${reqItem.finalQuoteNumber} · Formateur: ${trainerTotal} FCFA + Commission ${ratePercent}% (${commissionAmountFcfa} FCFA) = Client: ${finalClientTotalFcfa} FCFA`,
        severity: 'INFO',
      });

      return res.json(buildOverview(actor));
    },
  );

  // --- Decisions on Training Requests (Sync with Instructor Portal & Budget) ---
  app.patch('/api/training-manager/requests/:reqId/decision', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
    if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

    const body = req.body as {
      action?: 'ACCEPT_AND_SCHEDULE' | 'DECLINE' | 'ASSIGN_TRAINER';
      instructorId?: string;
    };
    const now = new Date().toISOString();

    if (body.action === 'ASSIGN_TRAINER' && body.instructorId) {
      const inst = store.instructorUsers.find((u) => u.id === body.instructorId);
      if (!inst) return res.status(404).json({ error: 'Formateur introuvable.' });
      reqItem.instructorId = inst.id;
      reqItem.instructorName = inst.name;
      reqItem.instructorAvatarUrl = inst.avatarUrl;
      if (
        reqItem.stage === 'RECUE_RESPONSABLE_FORMATION' ||
        reqItem.stage === 'NOUVELLE_DEMANDE'
      ) {
        reqItem.stage =
          reqItem.stage === 'RECUE_RESPONSABLE_FORMATION' ? 'NOUVELLE_DEMANDE' : 'ANALYSE_BESOIN';
        if (!reqItem.forwardedToInstructorAt) {
          reqItem.forwardedToInstructorAt = now;
          reqItem.forwardedByName = actor.name;
        }
      }
      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: `Formateur assigné : ${inst.name}`,
        stage: reqItem.stage,
        timestamp: now,
      });
    } else if (body.action === 'ACCEPT_AND_SCHEDULE') {
      reqItem.stage = 'VALIDEE_PLANIFIEE';
      reqItem.conventionNumber =
        reqItem.conventionNumber || `CONV-FRM-2026-${String(Math.floor(100 + Math.random() * 899))}`;
      const amount =
        reqItem.finalClientTotalFcfa ?? reqItem.quotedAmountFcfa ?? reqItem.budgetEstimatedFcfa;
      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: `Proposition validée et budget engagé (${reqItem.conventionNumber})`,
        stage: 'VALIDEE_PLANIFIEE',
        timestamp: now,
      });

      const existingBudget = trainingBudgetLines.find((b) =>
        b.label.includes(reqItem.reference),
      );
      if (!existingBudget) {
        trainingBudgetLines.unshift({
          id: `tbdg-${Date.now()}`,
          label: `${reqItem.reference} · ${reqItem.title}`,
          category: 'Sessions Intra-Entreprise',
          providerOrTrainer: reqItem.instructorName || 'Formateur Teranex',
          estimatedFcfa: amount,
          committedFcfa: amount,
          paidFcfa: 0,
        });
      }
      syncTrainingCommission?.(reqItem);
    } else if (body.action === 'DECLINE') {
      reqItem.stage = 'REFUSEE';
      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: 'Demande déclinée par le Responsable Formation',
        stage: 'REFUSEE',
        timestamp: now,
      });
      syncTrainingCommission?.(reqItem);
    }

    reqItem.updatedAt = now;
    broadcastTrainingEvent?.({
      eventType: 'training_request:updated',
      request: reqItem,
    });

    return res.json(buildOverview(actor));
  });

  registerModulePersistence('trainingManagerPortal', {
    getState: () => ({
      sessionDetailsList,
      annualPlanItems,
      habilitationsList,
      trainingBudgetLines,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.sessionDetailsList)) {
        sessionDetailsList.splice(
          0,
          sessionDetailsList.length,
          ...(data.sessionDetailsList as SessionDetailsRecord[]),
        );
      }
      if (Array.isArray(data.annualPlanItems)) {
        annualPlanItems.splice(
          0,
          annualPlanItems.length,
          ...(data.annualPlanItems as TrainingAnnualPlanItem[]),
        );
      }
      if (Array.isArray(data.habilitationsList)) {
        habilitationsList.splice(
          0,
          habilitationsList.length,
          ...(data.habilitationsList as TrainingHabilitationRecord[]),
        );
      }
      if (Array.isArray(data.trainingBudgetLines)) {
        trainingBudgetLines.splice(
          0,
          trainingBudgetLines.length,
          ...(data.trainingBudgetLines as TrainingBudgetLine[]),
        );
      }
    },
  });
}
