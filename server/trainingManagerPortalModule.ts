import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  ClientPortalAccessDispatch,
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
import type {
  ClientConfirmationMessageInput,
  ProvisionClientAccessInput,
  RecordDossierDepositInput,
} from './clientPortalModule.js';
import { store, type ServerDocumentPayment } from './db.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';
import { getCahierCollections } from './cahierModules.js';
import {
  buildDepositPaymentLink,
  dispatchConfirmationEmail,
  ensureDepositPaymentToken,
  resolvePublicOrigin,
} from './emailDispatcher.js';
import {
  closeOrArchiveTriPartyChannelsForDossier,
  computeTrainingDepositState,
  findTriPartyChannelForDossier,
} from './triPartyChannelModule.js';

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

interface SessionDetailsRecord {
  courseId: string;
  organizationId: string;
  maxSeatsOverride?: number;
  lifecycleStatus?: 'PLANIFIEE' | 'EN_COURS' | 'CLOTUREE' | 'ARCHIVEE';
  closedAt?: string;
  closedByName?: string;
  closureNotes?: string;
  archivedAt?: string;
  archivedByName?: string;
  attendees: TrainingSessionAttendee[];
}

const sessionDetailsList: SessionDetailsRecord[] = [];

const annualPlanItems: TrainingAnnualPlanItem[] = [];

const habilitationsList: TrainingHabilitationRecord[] = [];

const trainingBudgetLines: TrainingBudgetLine[] = [];

export function findSessionAttendeeForLearner(
  courseId: string | undefined,
  email: string,
  name?: string,
): TrainingSessionAttendee | undefined {
  if (!courseId) return undefined;
  const details = sessionDetailsList.find((d) => d.courseId === courseId);
  if (!details) return undefined;
  const normEmail = email.trim().toLowerCase();
  const normName = (name || '').trim().toLowerCase();
  return details.attendees.find(
    (a) =>
      (normEmail && a.email.trim().toLowerCase() === normEmail) ||
      (normName && a.name.trim().toLowerCase() === normName),
  );
}

export function registerSessionAttendeeFromLearner(
  course: InstructorCourse,
  learner: { name: string; email: string; companyName?: string; jobTitle?: string },
) {
  let details = sessionDetailsList.find((d) => d.courseId === course.id);
  if (!details) {
    details = {
      courseId: course.id,
      organizationId: store.intranetUsers.find((u) => u.status === 'ACTIVE')?.organizationId || '',
      maxSeatsOverride: Math.max(25, course.enrolledCount + 6),
      attendees: [],
    };
    sessionDetailsList.push(details);
  }
  const existing = findSessionAttendeeForLearner(course.id, learner.email, learner.name);
  if (!existing) {
    details.attendees.unshift({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: learner.name,
      department: learner.companyName || learner.jobTitle || 'Apprenant B2B',
      email: learner.email,
      status: 'INSCRIT',
    });
  }
}

export function syncSessionAttendeeAttendanceFromInstructor(
  courseId: string,
  learnerInfo: { email?: string; name: string },
  status: 'PRESENT' | 'EN_LIGNE_ACTIF' | 'ABSENT',
) {
  const details = sessionDetailsList.find((d) => d.courseId === courseId);
  const normEmail = (learnerInfo.email || '').trim().toLowerCase();
  const normName = learnerInfo.name.trim().toLowerCase();

  if (details) {
    const attendee = details.attendees.find(
      (a) =>
        (normEmail && a.email.trim().toLowerCase() === normEmail) ||
        a.name.trim().toLowerCase() === normName,
    );
    if (attendee) {
      if (status === 'ABSENT') {
        attendee.status = 'ABSENT';
        attendee.signedAt = undefined;
        attendee.certificateCode = undefined;
        attendee.issuedAt = undefined;
        attendee.issuedByName = undefined;
      } else if (attendee.status === 'INSCRIT' || attendee.status === 'ABSENT') {
        attendee.status = 'PRESENT';
        attendee.signedAt = attendee.signedAt || new Date().toISOString();
      }
    }
  }

  if (status === 'ABSENT') {
    const matchedLearner = store.learnerUsers.find(
      (u) =>
        (normEmail && u.email.trim().toLowerCase() === normEmail) ||
        u.name.trim().toLowerCase() === normName,
    );
    const learnerCourses = store.learnerCourses.filter(
      (lc) =>
        lc.linkedCourseId === courseId &&
        (matchedLearner ? lc.learnerId === matchedLearner.id : false),
    );
    for (const lc of learnerCourses) {
      delete lc.certificate;
      lc.attendanceStatus = 'ABSENT';
    }
  }
}

function syncSessionAttendeeToLearnerAndInstructor(
  course: InstructorCourse,
  attendee: TrainingSessionAttendee,
  actorName?: string,
) {
  const normEmail = attendee.email.trim().toLowerCase();
  const normName = attendee.name.trim().toLowerCase();
  const matchedLearner = store.learnerUsers.find(
    (u) =>
      (normEmail && u.email.trim().toLowerCase() === normEmail) ||
      u.name.trim().toLowerCase() === normName,
  );

  const matchingEnrollments = store.instructorEnrollments.filter(
    (e) =>
      e.courseId === course.id &&
      ((matchedLearner && e.learnerId === matchedLearner.id) ||
        e.learnerName.trim().toLowerCase() === normName),
  );

  for (const enrollment of matchingEnrollments) {
    if (attendee.status === 'ATTESTE' && attendee.certificateCode) {
      enrollment.attendanceStatus = 'CERTIFIE';
      enrollment.progressPct = 100;
    } else if (attendee.status === 'ABSENT') {
      enrollment.attendanceStatus = 'ABSENT';
    } else {
      enrollment.attendanceStatus =
        enrollment.modality === 'EN_LIGNE' ? 'EN_LIGNE_ACTIF' : 'PRESENT';
    }
  }

  if (!matchedLearner) return;

  let learnerCourse = store.learnerCourses.find(
    (lc) => lc.learnerId === matchedLearner.id && lc.linkedCourseId === course.id,
  );

  if (attendee.status === 'ATTESTE' && attendee.certificateCode) {
    if (!learnerCourse) {
      const lessons = course.chapters.flatMap((ch) =>
        ch.lessons.map((l) => ({
          id: `les-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: `${ch.title} — ${l.title}`,
          format: (l.type === 'VIDEO'
            ? 'VIDEO'
            : l.type === 'ATELIER'
              ? 'ATELIER'
              : 'SUPPORT_PDF') as 'VIDEO' | 'SUPPORT_PDF' | 'ATELIER' | 'EVALUATION',
          durationMinutes: l.durationMinutes || 30,
          summary: l.textContent || l.fileName || ch.description || 'Module pédagogique B2B.',
          completed: true,
        })),
      );
      if (lessons.length === 0) {
        lessons.push({
          id: `les-${Date.now()}`,
          title: 'Module 1 : Validation Session B2B',
          format: 'EVALUATION',
          durationMinutes: 60,
          summary: course.description || 'Session validée par le Responsable Formation.',
          completed: true,
        });
      }
      learnerCourse = {
        id: `lc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        learnerId: matchedLearner.id,
        linkedCourseId: course.id,
        title: course.title,
        category: course.category,
        modality: course.modality,
        instructor: course.instructorName,
        companySponsor: matchedLearner.companyName,
        startDate: course.nextSessionDate || new Date().toISOString().slice(0, 10),
        scheduleInfo: course.locationOrPlatform || 'Session validée — Teranga Prestige',
        durationHours: Number.parseInt(course.estimatedDuration, 10) || 14,
        lessons,
      };
      store.learnerCourses.unshift(learnerCourse);
    }

    learnerCourse.attendanceStatus = 'CERTIFIE';
    learnerCourse.certificate = {
      certificateNumber: attendee.certificateCode,
      issuedAt: (attendee.issuedAt || new Date().toISOString()).slice(0, 10),
      mention: 'Attestation officielle délivrée par le Responsable de Formation',
      issuedBy: actorName || attendee.issuedByName || 'Responsable de Formation · Teranga Prestige',
    };
  } else if (learnerCourse) {
    delete learnerCourse.certificate;
    learnerCourse.attendanceStatus =
      attendee.status === 'ABSENT'
        ? 'ABSENT'
        : attendee.status === 'PRESENT'
          ? 'PRESENT'
          : 'INSCRIT';
  }
}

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

    // 2. Check Learner Portal certificates only if delivered by Responsable Formation & learner not absent
    const learnerCourse = store.learnerCourses.find(
      (c) => c.certificate?.certificateNumber?.toUpperCase() === normalized,
    );
    if (learnerCourse?.certificate && learnerCourse.attendanceStatus !== 'ABSENT') {
      const learner = store.learnerUsers.find((u) => u.id === learnerCourse.learnerId);
      const linkedAttendee = learner
        ? findSessionAttendeeForLearner(learnerCourse.linkedCourseId, learner.email, learner.name)
        : undefined;
      if (!linkedAttendee || linkedAttendee.status !== 'ABSENT') {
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
      (c) => c.status === 'PUBLISHED' || c.status === 'DRAFT' || c.status === 'ARCHIVED',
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
      const lifecycleStatus: 'PLANIFIEE' | 'EN_COURS' | 'CLOTUREE' | 'ARCHIVEE' =
        details.lifecycleStatus ||
        (c.status === 'ARCHIVED'
          ? 'ARCHIVEE'
          : signedCount > 0 || certificatesIssuedCount > 0
            ? 'EN_COURS'
            : 'PLANIFIEE');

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
        courseStatus: c.status,
        lifecycleStatus,
        closedAt: details.closedAt,
        closedByName: details.closedByName,
        closureNotes: details.closureNotes,
        archivedAt: details.archivedAt,
        archivedByName: details.archivedByName,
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
        const dep = computeTrainingDepositState(r);
        const triChannel = findTriPartyChannelForDossier('TRAINING', r.id);
        return {
          ...r,
          instructorAvatarUrl: inst?.avatarUrl || r.instructorAvatarUrl,
          depositRequiredFcfa: dep.depositRequiredFcfa,
          depositPaidFcfa: dep.depositPaidFcfa,
          depositPaidAt: dep.depositPaidAt,
          triPartyChannelId: triChannel?.id || r.triPartyChannelId,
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

    const totalSessions = sessions.filter((s) => s.lifecycleStatus !== 'ARCHIVEE').length;
    const openSessionsCount = sessions.filter(
      (s) =>
        s.lifecycleStatus !== 'ARCHIVEE' &&
        s.lifecycleStatus !== 'CLOTUREE' &&
        s.registrationStatus !== 'COMPLET',
    ).length;
    const closedSessionsCount = sessions.filter((s) => s.lifecycleStatus === 'CLOTUREE').length;
    const archivedSessionsCount = sessions.filter((s) => s.lifecycleStatus === 'ARCHIVEE').length;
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
        closedSessionsCount,
        archivedSessionsCount,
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
      instructorId: chosenInst?.id || actor.id,
      instructorName:
        body.instructorName?.trim().slice(0, 100) || chosenInst?.name || actor.name,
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

    scheduleServerSave();
    return res.json(buildOverview(actor));
  });

  // --- Close / Archive Training Session ---
  app.post(
    '/api/training-manager/sessions/:sessionId/close-archive',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const course = store.instructorCourses.find((c) => c.id === req.params.sessionId);
      if (!course) return res.status(404).json({ error: 'Session de formation introuvable.' });
      const details = ensureSessionDetails(course, actor.organizationId);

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
        details.lifecycleStatus = 'CLOTUREE';
        details.closedAt = details.closedAt || now;
        details.closedByName = actor.name;
        if (notes !== undefined) details.closureNotes = notes || undefined;
      } else if (body.action === 'ARCHIVE' || body.action === 'CLOSE_AND_ARCHIVE') {
        details.lifecycleStatus = 'ARCHIVEE';
        details.closedAt = details.closedAt || now;
        details.closedByName = details.closedByName || actor.name;
        details.archivedAt = now;
        details.archivedByName = actor.name;
        if (notes !== undefined) details.closureNotes = notes || undefined;
        course.status = 'ARCHIVED';
      } else if (body.action === 'UNARCHIVE') {
        details.lifecycleStatus = details.closedAt ? 'CLOTUREE' : 'PLANIFIEE';
        details.archivedAt = undefined;
        details.archivedByName = undefined;
        if (course.status === 'ARCHIVED') course.status = 'PUBLISHED';
      }
      course.updatedAt = now;

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: `TRAINING_SESSION_${body.action}`,
        target: course.id,
        details: `Session « ${course.title} » (${body.action})${details.closureNotes ? ` — ${details.closureNotes}` : ''}.`,
        severity: 'INFO',
      });

      scheduleServerSave();
      return res.json(buildOverview(actor));
    },
  );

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
        if (attendee.status === 'ABSENT') {
          return res.status(400).json({
            error:
              'Action impossible : un apprenant marqué absent ne peut jamais obtenir d’attestation.',
          });
        }
        attendee.status = 'ATTESTE';
        attendee.signedAt = attendee.signedAt || now;
        attendee.certificateCode =
          attendee.certificateCode ||
          `ATT-TRN-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
        attendee.issuedAt = now;
        attendee.issuedByName = `${actor.name} · Responsable Formation`;
        syncSessionAttendeeToLearnerAndInstructor(course, attendee, attendee.issuedByName);

        addAuditLog({
          actorId: actor.id,
          actorName: actor.name,
          actorSpace: actor.space,
          action: 'TRAINING_ATTESTATION_ISSUED',
          target: attendee.certificateCode,
          details: `Attestation QR ${attendee.certificateCode} délivrée à ${attendee.name} pour « ${course.title} ».`,
          severity: 'INFO',
        });
      } else if (body.action === 'MARK_ABSENT') {
        attendee.status = 'ABSENT';
        attendee.signedAt = undefined;
        attendee.certificateCode = undefined;
        attendee.issuedAt = undefined;
        attendee.issuedByName = undefined;
        syncSessionAttendeeToLearnerAndInstructor(course, attendee);
      } else {
        if (attendee.status === 'PRESENT' || attendee.status === 'ATTESTE') {
          attendee.status = 'INSCRIT';
          attendee.signedAt = undefined;
          attendee.certificateCode = undefined;
          attendee.issuedAt = undefined;
          attendee.issuedByName = undefined;
        } else {
          attendee.status = 'PRESENT';
          attendee.signedAt = now;
        }
        syncSessionAttendeeToLearnerAndInstructor(course, attendee);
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
      organizationId: actor.organizationId,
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

  // --- Send Quote Confirmation Email + Deposit Payment Link to Client ---
  app.post(
    '/api/training-manager/training-requests/:reqId/confirm-client',
    async (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
      if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

      const body = req.body as {
        toEmail?: string;
        subject?: string;
        message?: string;
        depositAmountFcfa?: number;
        originUrl?: string;
      };
      const toEmail = (body.toEmail || reqItem.requesterEmail || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        return res.status(400).json({ error: 'Veuillez indiquer une adresse e-mail client valide.' });
      }
      const cleanMessage = (body.message || '').trim().slice(0, 3000);
      if (!cleanMessage) {
        return res.status(400).json({
          error: 'Veuillez saisir le message de confirmation à envoyer par mail au client.',
        });
      }

      const requestedDepRaw = Number(body.depositAmountFcfa);
      if (Number.isFinite(requestedDepRaw) && requestedDepRaw > 0) {
        reqItem.depositRequiredFcfa = Math.round(requestedDepRaw);
      } else if (!reqItem.depositRequiredFcfa || reqItem.depositRequiredFcfa <= 0) {
        const baseTotal = Math.round(
          reqItem.finalClientTotalFcfa || reqItem.quotedAmountFcfa || reqItem.budgetEstimatedFcfa || 0,
        );
        reqItem.depositRequiredFcfa = baseTotal > 0 ? Math.round(baseTotal * 0.5) : 0;
      }

      const token = ensureDepositPaymentToken(reqItem.depositPaymentToken);
      reqItem.depositPaymentToken = token;
      const origin = resolvePublicOrigin(req, body.originUrl);
      const depositLink = buildDepositPaymentLink(origin, token);
      const subject =
        (body.subject || '').trim().slice(0, 220) ||
        `Confirmation demande de devis formation (${reqItem.reference}) & Lien paiement acompte — TERANGA PRESTIGE`;
      const finalEmailBody = cleanMessage.includes(depositLink)
        ? cleanMessage
        : `${cleanMessage}\n\nLien sécurisé pour répondre et payer votre acompte :\n${depositLink}`;

      const deliveryStatus = await dispatchConfirmationEmail({
        toEmail,
        toName: reqItem.requesterName,
        subject,
        body: finalEmailBody,
        depositLink,
      });

      const now = new Date().toISOString();
      const sentEmail = {
        id: `mail-trn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        toEmail,
        subject,
        body: finalEmailBody,
        depositLink,
        depositAmountFcfa: reqItem.depositRequiredFcfa || 0,
        sentAt: now,
        sentByName: actor.name,
        deliveryStatus,
      };

      reqItem.requesterEmail = toEmail;
      reqItem.clientConfirmedAt = now;
      reqItem.clientConfirmationMessage = finalEmailBody;
      reqItem.clientConfirmedByName = actor.name;
      reqItem.confirmationEmailsSent = [sentEmail, ...(reqItem.confirmationEmailsSent || [])].slice(0, 20);
      reqItem.updatedAt = now;

      reqItem.messages.push({
        id: `trm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        senderId: actor.id,
        senderName: actor.name,
        senderRole: 'Responsable de Formation · Mail Confirmation & Acompte',
        content: finalEmailBody,
        createdAt: now,
      });

      reqItem.history.unshift({
        id: `trh-${Date.now()}`,
        actorName: actor.name,
        action: `Mail de confirmation + lien acompte envoyé à ${reqItem.requesterName} (${toEmail})`,
        stage: reqItem.stage,
        timestamp: now,
      });

      deps.onClientConfirmationSent?.({
        email: toEmail,
        name: reqItem.requesterName,
        companyName: reqItem.organizationName,
        phone: reqItem.requesterPhone,
        requestRef: reqItem.reference,
        offerTitle: reqItem.title,
        message: finalEmailBody,
        confirmedByName: actor.name,
        sourceId: reqItem.id,
      });

      broadcastTrainingEvent?.({
        eventType: 'training_request:updated',
        request: reqItem,
      });

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'TRAINING_CLIENT_CONFIRMATION_EMAIL_SENT',
        target: reqItem.reference,
        details: `Mail de confirmation + lien acompte (${reqItem.depositRequiredFcfa || 0} FCFA) envoyé à ${reqItem.requesterName} (${toEmail}) : ${depositLink}`,
        severity: 'INFO',
      });

      scheduleServerSave();
      return res.json({ request: reqItem, sentEmail, ...buildOverview(actor) });
    },
  );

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
        organizationId: actor.organizationId,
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
        taxRatePercent?: number;
        extraFeesFcfa?: number;
        extraFeesLabel?: string;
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

      const rawTaxRate = Number(
        body.taxRatePercent !== undefined ? body.taxRatePercent : reqItem.taxRatePercent ?? 0,
      );
      if (!Number.isFinite(rawTaxRate) || rawTaxRate < 0 || rawTaxRate > 100) {
        return res.status(400).json({
          error: 'Le taux de taxes (TVA) doit être compris entre 0% et 100%.',
        });
      }

      const rawExtraFees = Number(
        body.extraFeesFcfa !== undefined ? body.extraFeesFcfa : reqItem.extraFeesFcfa ?? 0,
      );
      if (!Number.isFinite(rawExtraFees) || rawExtraFees < 0) {
        return res.status(400).json({
          error: 'Les frais supplémentaires doivent être supérieurs ou égaux à 0 FCFA.',
        });
      }

      const ratePercent = Math.round(rawRate * 100) / 100;
      const taxRatePercent = Math.round(rawTaxRate * 100) / 100;
      const extraFeesFcfa = Math.round(rawExtraFees);
      const extraFeesLabel =
        body.extraFeesLabel !== undefined
          ? body.extraFeesLabel.trim().slice(0, 120)
          : reqItem.extraFeesLabel;

      const commissionAmountFcfa = Math.round((trainerTotal * ratePercent) / 100);
      const subTotalHtFcfa = trainerTotal + commissionAmountFcfa + extraFeesFcfa;
      const taxAmountFcfa = Math.round((subTotalHtFcfa * taxRatePercent) / 100);
      const finalClientTotalFcfa = subTotalHtFcfa + taxAmountFcfa;
      const now = new Date().toISOString();

      reqItem.trainerTotalFcfa = trainerTotal;
      reqItem.commissionRatePercent = ratePercent;
      reqItem.commissionAmountFcfa = commissionAmountFcfa;
      reqItem.taxRatePercent = taxRatePercent;
      reqItem.taxAmountFcfa = taxAmountFcfa;
      reqItem.extraFeesFcfa = extraFeesFcfa;
      reqItem.extraFeesLabel =
        extraFeesFcfa > 0 ? extraFeesLabel || 'Frais supplémentaires' : undefined;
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
        action: `Devis final client ${reqItem.finalQuoteNumber} envoyé (${finalClientTotalFcfa.toLocaleString('fr-FR')} FCFA · commission ${ratePercent}%${extraFeesFcfa > 0 ? ` · frais ${extraFeesFcfa.toLocaleString('fr-FR')} FCFA` : ''}${taxRatePercent > 0 ? ` · taxes ${taxRatePercent}%` : ''})`,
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
          organizationId: actor.organizationId,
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

      const baseOrigin =
        (typeof req.headers.origin === 'string' && req.headers.origin) ||
        (typeof req.headers.host === 'string' && req.headers.host
          ? `${req.protocol || 'https'}://${req.headers.host}`
          : undefined);

      deps.onClientQuoteSent?.({
        email: reqItem.requesterEmail,
        name: reqItem.requesterName,
        companyName: reqItem.organizationName,
        phone: reqItem.requesterPhone,
        quoteNumber: reqItem.finalQuoteNumber,
        requestRef: reqItem.reference,
        offerTitle: reqItem.title,
        amountFcfa: finalClientTotalFcfa,
        sentByName: actor.name,
        sourceId: reqItem.id,
        baseOrigin,
      });

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'TRAINING_FINAL_QUOTE_SENT_TO_CLIENT',
        target: reqItem.reference,
        details: `${reqItem.finalQuoteNumber} · Formateur: ${trainerTotal} FCFA + Commission ${ratePercent}% (${commissionAmountFcfa} FCFA)${extraFeesFcfa > 0 ? ` + Frais ${extraFeesFcfa} FCFA` : ''}${taxRatePercent > 0 ? ` + Taxes ${taxRatePercent}% (${taxAmountFcfa} FCFA)` : ''} = Client: ${finalClientTotalFcfa} FCFA`,
        severity: 'INFO',
      });

      return res.json({ ...buildOverview(actor), clientPortalAccess: null });
    },
  );

  // --- Record 50% Client Deposit Payment by Manager (unlocks manual portal access, tri-party channel & training start) ---
  app.post(
    '/api/training-manager/training-requests/:reqId/record-deposit',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
      if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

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
        sourceId: reqItem.id,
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

      return res.json({ payment: result.payment, ...buildOverview(actor) });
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
    deps.onClientOrderUpdated?.(reqItem.requesterEmail, reqItem.organizationName, 'training:updated');
    scheduleServerSave();

    return res.json(buildOverview(actor));
  });

  // --- Start Training Request Execution (Blocked until 50% Client Deposit Paid) ---
  app.patch('/api/training-manager/training-requests/:reqId/start', (req: Request, res: Response) => {
    const actor = requireTrainingManager(req, res);
    if (!actor) return;

    const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
    if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

    const dep = computeTrainingDepositState(reqItem);
    if (!dep.isDepositPaid) {
      return res.status(400).json({
        error: `Démarrage bloqué : le client doit d’abord régler l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositRequiredFcfa)} FCFA) avant le lancement de la formation.`,
      });
    }

    const now = new Date().toISOString();
    reqItem.stage = 'EN_COURS';
    reqItem.depositRequiredFcfa = dep.depositRequiredFcfa;
    reqItem.depositPaidFcfa = dep.depositPaidFcfa;
    reqItem.depositPaidAt = dep.depositPaidAt;
    reqItem.updatedAt = now;
    reqItem.history.unshift({
      id: `trh-${Date.now()}`,
      actorName: actor.name,
      action: `Formation démarrée après règlement de l’acompte de 50% (${new Intl.NumberFormat('fr-FR').format(dep.depositPaidFcfa)} FCFA)`,
      stage: 'EN_COURS',
      timestamp: now,
    });

    if (reqItem.instructorId) {
      pushNotification?.({
        userId: reqItem.instructorId,
        organizationId: actor.organizationId,
        title: `Démarrage formation autorisé (${reqItem.reference})`,
        message: `${actor.name} a lancé la formation « ${reqItem.title} » suite au paiement de l’acompte client de 50%.`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        channelsSent: ['IN_APP'],
        targetSection: 'instructor',
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TRAINING_STARTED_AFTER_DEPOSIT',
      target: reqItem.reference,
      details: `Formation « ${reqItem.title} » démarrée après paiement de l’acompte 50% (${dep.depositPaidFcfa} FCFA).`,
      severity: 'INFO',
    });

    broadcastTrainingEvent?.({
      eventType: 'training_request:updated',
      request: reqItem,
    });
    deps.onClientOrderUpdated?.(reqItem.requesterEmail, reqItem.organizationName, 'training:updated');
    scheduleServerSave();

    return res.json(buildOverview(actor));
  });

  // --- Close / Archive Training Request Dossier ---
  app.post(
    '/api/training-manager/training-requests/:reqId/close-archive',
    (req: Request, res: Response) => {
      const actor = requireTrainingManager(req, res);
      if (!actor) return;

      const reqItem = store.trainingRequests.find((r) => r.id === req.params.reqId);
      if (!reqItem) return res.status(404).json({ error: 'Demande de formation introuvable.' });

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
        reqItem.stage = 'TERMINEE';
        reqItem.closedAt = reqItem.closedAt || now;
        reqItem.closedByName = actor.name;
        if (notes !== undefined) reqItem.closureNotes = notes || undefined;
        closeOrArchiveTriPartyChannelsForDossier('TRAINING', reqItem.id, 'CLOTURE', actor.name);
        reqItem.history.unshift({
          id: `trh-${Date.now()}`,
          actorName: actor.name,
          action: `Formation clôturée par ${actor.name}${reqItem.closureNotes ? ` (${reqItem.closureNotes})` : ''}`,
          stage: 'TERMINEE',
          timestamp: now,
        });
      } else if (body.action === 'ARCHIVE' || body.action === 'CLOSE_AND_ARCHIVE') {
        reqItem.stage = 'TERMINEE';
        reqItem.closedAt = reqItem.closedAt || now;
        reqItem.closedByName = reqItem.closedByName || actor.name;
        reqItem.isArchived = true;
        reqItem.archivedAt = now;
        reqItem.archivedByName = actor.name;
        if (notes !== undefined) reqItem.closureNotes = notes || undefined;
        closeOrArchiveTriPartyChannelsForDossier('TRAINING', reqItem.id, 'ARCHIVE', actor.name);
        reqItem.history.unshift({
          id: `trh-${Date.now()}`,
          actorName: actor.name,
          action: `Formation clôturée et archivée par ${actor.name}${reqItem.closureNotes ? ` (${reqItem.closureNotes})` : ''}`,
          stage: 'TERMINEE',
          timestamp: now,
        });
      } else if (body.action === 'UNARCHIVE') {
        reqItem.isArchived = false;
        reqItem.archivedAt = undefined;
        reqItem.archivedByName = undefined;
        closeOrArchiveTriPartyChannelsForDossier(
          'TRAINING',
          reqItem.id,
          reqItem.closedAt ? 'CLOTURE' : 'ACTIF',
          actor.name,
        );
        reqItem.history.unshift({
          id: `trh-${Date.now()}`,
          actorName: actor.name,
          action: `Dossier de formation désarchivé par ${actor.name}`,
          stage: reqItem.stage,
          timestamp: now,
        });
      }

      reqItem.updatedAt = now;

      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: `TRAINING_REQUEST_${body.action}`,
        target: reqItem.reference,
        details: `Formation « ${reqItem.title} » (${body.action})${reqItem.closureNotes ? ` — ${reqItem.closureNotes}` : ''}.`,
        severity: 'INFO',
      });

      broadcastTrainingEvent?.({
        eventType: 'training_request:updated',
        request: reqItem,
      });
      deps.onClientOrderUpdated?.(reqItem.requesterEmail, reqItem.organizationName, 'training:updated');
      scheduleServerSave();

      return res.json(buildOverview(actor));
    },
  );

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

      // Migration snapshot : supprimer d'éventuels anciens certificats auto-générés
      // sans délivrance par le Responsable Formation, et synchroniser les inscrits.
      for (const lc of store.learnerCourses) {
        if (lc.certificate && !lc.certificate.issuedBy) {
          delete lc.certificate;
        }
        if (lc.linkedCourseId) {
          const ic = store.instructorCourses.find((c) => c.id === lc.linkedCourseId);
          const lu = store.learnerUsers.find((u) => u.id === lc.learnerId);
          if (ic && lu) {
            registerSessionAttendeeFromLearner(ic, lu);
          }
        }
      }
      for (const enr of store.instructorEnrollments) {
        if (enr.attendanceStatus === 'CERTIFIE') {
          const lu = enr.learnerId
            ? store.learnerUsers.find((u) => u.id === enr.learnerId)
            : undefined;
          const att = findSessionAttendeeForLearner(
            enr.courseId,
            lu?.email || '',
            enr.learnerName,
          );
          if (!att || att.status !== 'ATTESTE') {
            enr.attendanceStatus = enr.modality === 'EN_LIGNE' ? 'EN_LIGNE_ACTIF' : 'PRESENT';
          }
        }
      }
    },
  });
}
