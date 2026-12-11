import type { Express, Request, Response } from 'express';
import type {
  PvActionFollowUp,
  PvAgendaDecisionItem,
  PvOverviewPayload,
  PvParticipant,
  PvPresenceStatus,
  PvRecord,
  PvStatus,
  PvTemplate,
  PvType,
} from '../src/types.js';
import { getCahierCollections, pushPlatformNotification, type RegisterCahierDeps } from './cahierModules.js';
import { findOrgManagerUserId, store } from './db.js';
import { registerModulePersistence } from './persistence.js';

const pvTemplates: PvTemplate[] = [
  {
    id: 'pv-tpl-reunion',
    code: 'PV-REU',
    type: 'PV_REUNION',
    title: 'PV de Réunion / Comité de Direction',
    description:
      'Compte rendu officiel des réunions de direction, comités de pilotage ou points hebdomadaires de service.',
    defaultOpening:
      'La séance est ouverte sous la présidence du responsable désigné après vérification des présences. L’ordre du jour est adopté à l’unanimité des membres présents.',
    defaultClosing:
      'L’ordre du jour étant épuisé et aucune question diverse n’appelant d’autre observation, la séance est levée. Fait pour servir et valoir ce que de droit.',
    suggestedAgenda: [
      { topic: 'Revue des décisions de la séance précédente', prompt: 'État d’exécution des actions antérieures.' },
      { topic: 'Point d’avancement opérationnel & financier', prompt: 'Indicateurs clés, budgets et délais.' },
      { topic: 'Arbitrages & Nouvelles décisions', prompt: 'Résolutions adoptées et responsables assignés.' },
    ],
  },
  {
    id: 'pv-tpl-assemblee',
    code: 'PV-AG',
    type: 'PV_ASSEMBLEE',
    title: 'PV d’Assemblée Générale / Conseil',
    description:
      'Acte officiel d’assemblée générale, conseil d’administration ou instance statutaire avec quorum et votes.',
    defaultOpening:
      'Le Président de séance constate que les membres présents ou représentés atteignent le quorum statutaire requis. L’assemblée peut valablement délibérer.',
    defaultClosing:
      'Plus rien n’étant à l’ordre du jour, le présent procès-verbal est dressé, relu et signé par le Président et le Secrétaire de séance.',
    suggestedAgenda: [
      { topic: 'Vérification du quorum & désignation du bureau de séance', prompt: 'Nombre de présents, représentés et voix.' },
      { topic: 'Présentation du rapport moral & financier', prompt: 'Synthèse de l’exercice et observations.' },
      { topic: 'Vote des résolutions statutaires', prompt: 'Résultat détaillé des suffrages (Pour / Contre / Abstention).' },
    ],
  },
  {
    id: 'pv-tpl-reception',
    code: 'PV-REC',
    type: 'PV_RECEPTION',
    title: 'PV de Réception (Matériel, Travaux ou Prestation)',
    description:
      'Procès-verbal contradictoire de réception provisoire ou définitive de livrables, équipements ou prestations.',
    defaultOpening:
      'Les représentants de l’entité bénéficiaire et du prestataire se sont réunis sur site pour procéder à la vérification qualitative et quantitative des livrables conformément au cahier des charges.',
    defaultClosing:
      'La réception est prononcée aux conditions consignées ci-dessus. Le présent procès-verbal est établi en autant d’exemplaires originaux que de parties.',
    suggestedAgenda: [
      { topic: 'Contrôle quantitatif & conformité documentaire', prompt: 'Références, bons de livraison et spécifications.' },
      { topic: 'Tests techniques & mise en service sur site', prompt: 'Résultats des essais fonctionnels et qualité.' },
      { topic: 'Réserves éventuelles & levée de garanties', prompt: 'Prononcé de la réception (avec ou sans réserves) et délais.' },
    ],
  },
  {
    id: 'pv-tpl-constat',
    code: 'PV-CST',
    type: 'PV_CONSTAT',
    title: 'PV de Constat / Audit & Incident',
    description:
      'Constat factuel sur le terrain, audit de conformité, inventaire contradictoire ou compte rendu d’incident.',
    defaultOpening:
      'À la date et l’heure indiquées, la commission désignée a procédé aux vérifications matérielles et documentaires sur site en présence des parties concernées.',
    defaultClosing:
      'Les constatations ont été consignées de manière fidèle et objective. Les mesures conservatoires et correctives prennent effet immédiatement.',
    suggestedAgenda: [
      { topic: 'Objet du constat & périmètre vérifié', prompt: 'Lieu exact, pièces consultées et personnes entendues.' },
      { topic: 'Faits constatés & écarts relevés', prompt: 'Description factuelle et chiffrée sans interprétation.' },
      { topic: 'Mesures correctives & délais d’exécution', prompt: 'Actions immédiates et suivi assigné.' },
    ],
  },
  {
    id: 'pv-tpl-passation',
    code: 'PV-PAS',
    type: 'PV_PASSATION',
    title: 'PV de Passation de Service / Inventaire',
    description:
      'Transfert officiel de responsabilités, dossiers en cours, clés, accès numériques et dotations matérielles.',
    defaultOpening:
      'Conformément à la note de service portant affectation, il est procédé ce jour à la passation officielle de service entre l’agent sortant et l’agent entrant en présence du superviseur.',
    defaultClosing:
      'Le preneur déclare avoir reçu l’ensemble des dossiers, accès et matériels mentionnés ci-dessus. Décharge est donnée au cédant à compter de ce jour.',
    suggestedAgenda: [
      { topic: 'État des dossiers en cours & échéances prioritaires', prompt: 'Transfert des dossiers actifs et urgences.' },
      { topic: 'Remise du matériel, clés & habilitations numériques', prompt: 'Inventaire physique et révocation/création d’accès.' },
      { topic: 'Observations des parties & prise d’effet', prompt: 'Signature conjointe du cédant, du preneur et du témoin.' },
    ],
  },
];

const procesVerbaux: PvRecord[] = [];

export function registerPvModule(app: Express, deps: RegisterCahierDeps): void {
  const { getActiveActor, addAuditLog } = deps;

  function requireBureauStaff(req: Request, res: Response) {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (
      actor.space !== 'intranet' &&
      actor.space !== 'accounting' &&
      actor.space !== 'superadmin'
    ) {
      res.status(403).json({ error: 'Module réservé aux utilisateurs du Bureau Numérique.' });
      return null;
    }
    return actor;
  }

  function getActorRoleGroup(role: string): 'DIRECTION' | 'MANAGER' | 'EMPLOYEE' {
    if (role === 'OWNER' || role === 'DIRECTION' || role === 'NGO_COUNTRY_DIRECTOR') {
      return 'DIRECTION';
    }
    if (
      role === 'MANAGER' ||
      role === 'ACCOUNTANT' ||
      role === 'NGO_PROJECT_MANAGER' ||
      role === 'NGO_FINANCE_ADMIN' ||
      role === 'NGO_MEAL'
    ) {
      return 'MANAGER';
    }
    return 'EMPLOYEE';
  }

  function sanitizeParticipants(raw: unknown): PvParticipant[] {
    if (!Array.isArray(raw)) return [];
    const validPresence: PvPresenceStatus[] = ['PRESENT', 'VISIO', 'EXCUSE', 'ABSENT'];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((item, idx) => {
        const presence = validPresence.includes(item.presence as PvPresenceStatus)
          ? (item.presence as PvPresenceStatus)
          : 'PRESENT';
        return {
          id: String(item.id || `pvp-${Date.now()}-${idx}`),
          name: String(item.name || '').trim(),
          roleOrTitle: String(item.roleOrTitle || 'Participant').trim(),
          organization: item.organization ? String(item.organization).trim() : undefined,
          presence,
          signed: Boolean(item.signed),
        };
      })
      .filter((p) => p.name.length > 0);
  }

  function sanitizeAgendaItems(raw: unknown): PvAgendaDecisionItem[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((item, idx) => ({
        id: String(item.id || `pva-${Date.now()}-${idx}`),
        topic: String(item.topic || '').trim(),
        discussionSummary: String(item.discussionSummary || '').trim(),
        decisionAdopted: String(item.decisionAdopted || '').trim(),
        voteResult: item.voteResult ? String(item.voteResult).trim() : undefined,
      }))
      .filter((a) => a.topic.length > 0 || a.discussionSummary.length > 0 || a.decisionAdopted.length > 0);
  }

  function sanitizeActionItems(raw: unknown, fallbackOwner: string, fallbackDate: string): PvActionFollowUp[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((item, idx) => {
        const priority: PvActionFollowUp['priority'] =
          item.priority === 'URGENTE' || item.priority === 'HAUTE' || item.priority === 'NORMALE'
            ? item.priority
            : 'NORMALE';
        return {
          id: String(item.id || `pvact-${Date.now()}-${idx}`),
          action: String(item.action || '').trim(),
          ownerName: String(item.ownerName || fallbackOwner).trim() || fallbackOwner,
          dueDate: String(item.dueDate || fallbackDate).trim() || fallbackDate,
          priority,
          done: Boolean(item.done),
        };
      })
      .filter((a) => a.action.length > 0);
  }

  function computePvMetrics(d: {
    title: string;
    chairpersonName: string;
    participants: PvParticipant[];
    openingStatement: string;
    agendaItems: PvAgendaDecisionItem[];
    resolutionsSummary: string;
    actionItems: PvActionFollowUp[];
  }): { completenessPct: number; wordCount: number } {
    const checks = [
      Boolean(d.title.trim()),
      Boolean(d.chairpersonName.trim()),
      d.participants.length >= 1,
      Boolean(d.openingStatement.trim().length >= 15),
      d.agendaItems.some((a) => a.topic.trim().length > 0),
      d.agendaItems.some((a) => a.decisionAdopted.trim().length >= 10),
      Boolean(d.resolutionsSummary.trim().length >= 15),
      d.actionItems.some((a) => a.action.trim().length > 0),
    ];
    const completenessPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    const full = [
      d.title,
      d.openingStatement,
      ...d.agendaItems.flatMap((a) => [a.topic, a.discussionSummary, a.decisionAdopted]),
      d.resolutionsSummary,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const wordCount = full ? full.split(/\s+/).filter(Boolean).length : 0;
    return { completenessPct, wordCount };
  }

  function nextPvReference(): string {
    const year = new Date().getFullYear();
    let seq = procesVerbaux.length + 1;
    let candidate = `PV-${year}-${String(seq).padStart(3, '0')}`;
    while (procesVerbaux.some((p) => p.reference === candidate)) {
      seq += 1;
      candidate = `PV-${year}-${String(seq).padStart(3, '0')}`;
    }
    return candidate;
  }

  function buildPvOverview(actor: NonNullable<ReturnType<typeof getActiveActor>>): PvOverviewPayload {
    const roleGroup = getActorRoleGroup(actor.role);
    const { hrProfiles } = getCahierCollections();

    const visibleRecords = procesVerbaux
      .filter((r) => {
        if (r.authorUserId === actor.id) return true;
        const orgMatch =
          r.organizationId === actor.organizationId ||
          actor.space === 'superadmin';
        if (!orgMatch) return false;
        if (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER') {
          return r.status !== 'BROUILLON' || r.authorUserId === actor.id;
        }
        return r.status === 'VALIDE_SIGNE' || r.participants.some((p) => p.name.toLowerCase() === actor.name.toLowerCase());
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));

    const directoryUsers = [
      ...hrProfiles.map((p) => ({
        userId: p.userId,
        name: p.name,
        jobTitle: p.jobTitle,
        department: p.department,
      })),
      ...store.intranetUsers
        .filter((u) => !hrProfiles.some((h) => h.userId === u.id))
        .map((u) => ({
          userId: u.id,
          name: u.name,
          jobTitle: u.role,
          department: u.organizationName,
        })),
    ];

    return {
      records: visibleRecords,
      templates: pvTemplates,
      directoryUsers,
      canValidate: roleGroup === 'DIRECTION' || roleGroup === 'MANAGER',
      actorRoleGroup: roleGroup,
      stats: {
        total: visibleRecords.length,
        drafts: visibleRecords.filter((r) => r.status === 'BROUILLON').length,
        inReview: visibleRecords.filter((r) => r.status === 'EN_LECTURE').length,
        validated: visibleRecords.filter((r) => r.status === 'VALIDE_SIGNE').length,
        openActions: visibleRecords.reduce(
          (sum, r) => sum + r.actionItems.filter((a) => !a.done).length,
          0,
        ),
      },
    };
  }

  app.get('/api/pv/overview', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;
    return res.json(buildPvOverview(actor));
  });

  app.post('/api/pv', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const body = req.body as Partial<PvRecord> & { targetStatus?: PvStatus };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'L’intitulé du procès-verbal est obligatoire.' });
    }

    const validTypes: PvType[] = [
      'PV_REUNION',
      'PV_ASSEMBLEE',
      'PV_RECEPTION',
      'PV_CONSTAT',
      'PV_PASSATION',
    ];
    const resolvedType: PvType = validTypes.includes(body.type as PvType)
      ? (body.type as PvType)
      : 'PV_REUNION';

    const roleGroup = getActorRoleGroup(actor.role);
    const requestedStatus: PvStatus =
      body.targetStatus === 'VALIDE_SIGNE' && (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER')
        ? 'VALIDE_SIGNE'
        : body.targetStatus === 'EN_LECTURE'
        ? 'EN_LECTURE'
        : 'BROUILLON';

    const { hrProfiles } = getCahierCollections();
    const hrProf = hrProfiles.find((p) => p.userId === actor.id);
    const nowIso = new Date().toISOString();
    const sessionDate = (body.sessionDate || nowIso.slice(0, 10)).trim();
    const participants = sanitizeParticipants(body.participants);
    const agendaItems = sanitizeAgendaItems(body.agendaItems);
    const actionItems = sanitizeActionItems(body.actionItems, actor.name, sessionDate);
    const chairpersonName = (body.chairpersonName || actor.name).trim();
    const secretaryName = (body.secretaryName || actor.name).trim();
    const openingStatement = (body.openingStatement || '').trim();
    const resolutionsSummary = (body.resolutionsSummary || '').trim();

    const metrics = computePvMetrics({
      title: body.title,
      chairpersonName,
      participants,
      openingStatement,
      agendaItems,
      resolutionsSummary,
      actionItems,
    });

    const reference = nextPvReference();
    const created: PvRecord = {
      id: `pv-${Date.now()}`,
      reference,
      type: resolvedType,
      status: requestedStatus,
      title: body.title.trim(),
      organizationId: actor.organizationId,
      department: body.department?.trim() || hrProf?.department || actor.organizationName,
      authorUserId: actor.id,
      authorName: actor.name,
      authorJobTitle: hrProf?.jobTitle || actor.role,
      chairpersonName,
      secretaryName,
      sessionDate,
      startTime: (body.startTime || '09:00').trim(),
      endTime: (body.endTime || '11:00').trim(),
      location: (body.location || hrProf?.site || 'Salle de réunion · Dakar').trim(),
      quorumReached: body.quorumReached !== false,
      participants,
      openingStatement,
      agendaItems,
      resolutionsSummary,
      actionItems,
      attachmentsNote: body.attachmentsNote?.trim() || undefined,
      completenessPct: metrics.completenessPct,
      wordCount: metrics.wordCount,
      validatedByName: requestedStatus === 'VALIDE_SIGNE' ? actor.name : undefined,
      validatedAt: requestedStatus === 'VALIDE_SIGNE' ? nowIso : undefined,
      history: [
        {
          id: `pvh-${Date.now()}`,
          label:
            requestedStatus === 'VALIDE_SIGNE'
              ? 'Rédaction & Validation officielle'
              : requestedStatus === 'EN_LECTURE'
              ? 'Rédaction & Soumission pour relecture'
              : 'Enregistrement brouillon',
          actorName: actor.name,
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    procesVerbaux.unshift(created);

    if (requestedStatus === 'EN_LECTURE') {
      const targetUserId = findOrgManagerUserId(created.organizationId, actor.id);
      if (targetUserId) {
        pushPlatformNotification({
          userId: targetUserId,
          organizationId: created.organizationId,
          title: `Nouveau Procès-Verbal à relire : ${created.reference}`,
          message: `${actor.name} a soumis le PV « ${created.title} » pour validation.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'pv',
        });
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `PV_CREATED_${requestedStatus}`,
      target: created.reference,
      details: `${created.type} · ${created.title}`,
      severity: 'INFO',
    });

    return res.status(201).json({ record: created, ...buildPvOverview(actor) });
  });

  app.patch('/api/pv/:id', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const record = procesVerbaux.find((p) => p.id === req.params.id);
    if (!record) return res.status(404).json({ error: 'Procès-verbal introuvable.' });

    const roleGroup = getActorRoleGroup(actor.role);
    if (record.authorUserId !== actor.id && roleGroup === 'EMPLOYEE') {
      return res.status(403).json({ error: 'Modification réservée au rédacteur ou à la Direction/Manager.' });
    }
    if (record.status === 'ARCHIVE') {
      return res.status(400).json({ error: 'Un procès-verbal archivé ne peut plus être modifié.' });
    }

    const body = req.body as Partial<PvRecord> & { targetStatus?: PvStatus };
    if (body.type) record.type = body.type;
    if (body.title !== undefined && body.title.trim()) record.title = body.title.trim();
    if (body.department !== undefined) record.department = body.department.trim() || record.department;
    if (body.chairpersonName !== undefined) record.chairpersonName = body.chairpersonName.trim();
    if (body.secretaryName !== undefined) record.secretaryName = body.secretaryName.trim();
    if (body.sessionDate !== undefined) record.sessionDate = body.sessionDate;
    if (body.startTime !== undefined) record.startTime = body.startTime;
    if (body.endTime !== undefined) record.endTime = body.endTime;
    if (body.location !== undefined) record.location = body.location.trim();
    if (typeof body.quorumReached === 'boolean') record.quorumReached = body.quorumReached;
    if (body.participants !== undefined) record.participants = sanitizeParticipants(body.participants);
    if (body.openingStatement !== undefined) record.openingStatement = body.openingStatement.trim();
    if (body.agendaItems !== undefined) record.agendaItems = sanitizeAgendaItems(body.agendaItems);
    if (body.resolutionsSummary !== undefined) record.resolutionsSummary = body.resolutionsSummary.trim();
    if (body.actionItems !== undefined) {
      record.actionItems = sanitizeActionItems(body.actionItems, actor.name, record.sessionDate);
    }
    if (body.attachmentsNote !== undefined) {
      record.attachmentsNote = body.attachmentsNote.trim() || undefined;
    }

    const metrics = computePvMetrics(record);
    record.completenessPct = metrics.completenessPct;
    record.wordCount = metrics.wordCount;

    const nowIso = new Date().toISOString();
    record.updatedAt = nowIso;

    if (body.targetStatus === 'EN_LECTURE' && record.status !== 'EN_LECTURE') {
      record.status = 'EN_LECTURE';
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Soumission pour relecture & visa',
        actorName: actor.name,
        timestamp: nowIso,
      });
      const targetUserId = findOrgManagerUserId(record.organizationId, actor.id);
      if (targetUserId) {
        pushPlatformNotification({
          userId: targetUserId,
          organizationId: record.organizationId,
          title: `Procès-Verbal soumis : ${record.reference}`,
          message: `${actor.name} soumet « ${record.title} » pour validation.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'pv',
        });
      }
    } else if (
      body.targetStatus === 'VALIDE_SIGNE' &&
      (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER')
    ) {
      record.status = 'VALIDE_SIGNE';
      record.validatedByName = actor.name;
      record.validatedAt = nowIso;
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Validation & Signature officielle',
        actorName: actor.name,
        timestamp: nowIso,
      });
    } else {
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Mise à jour du PV',
        actorName: actor.name,
        timestamp: nowIso,
      });
    }

    return res.json({ record, ...buildPvOverview(actor) });
  });

  app.patch('/api/pv/:id/status', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const record = procesVerbaux.find((p) => p.id === req.params.id);
    if (!record) return res.status(404).json({ error: 'Procès-verbal introuvable.' });

    const roleGroup = getActorRoleGroup(actor.role);
    const { action, note } = req.body as {
      action: 'SUBMIT' | 'VALIDATE' | 'RETURN_DRAFT' | 'ARCHIVE';
      note?: string;
    };
    const nowIso = new Date().toISOString();

    if (action === 'SUBMIT') {
      record.status = 'EN_LECTURE';
      record.updatedAt = nowIso;
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Soumission pour relecture',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || undefined,
      });
      const targetUserId = findOrgManagerUserId(record.organizationId, actor.id);
      if (targetUserId) {
        pushPlatformNotification({
          userId: targetUserId,
          organizationId: record.organizationId,
          title: `PV à valider — ${record.reference}`,
          message: `${actor.name} a transmis le PV « ${record.title} ».`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'pv',
        });
      }
    } else if (action === 'VALIDATE') {
      if (roleGroup === 'EMPLOYEE') {
        return res.status(403).json({
          error: 'La validation officielle d’un PV est réservée aux Managers et à la Direction.',
        });
      }
      record.status = 'VALIDE_SIGNE';
      record.validatedByName = actor.name;
      record.validatedAt = nowIso;
      record.updatedAt = nowIso;
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Validation & Signature officielle',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || 'Procès-verbal approuvé.',
      });
      pushPlatformNotification({
        userId: record.authorUserId,
        organizationId: record.organizationId,
        title: `PV validé & signé — ${record.reference}`,
        message: `${actor.name} a validé le PV « ${record.title} ».`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        targetSection: 'pv',
      });
    } else if (action === 'RETURN_DRAFT') {
      if (roleGroup === 'EMPLOYEE' && record.authorUserId !== actor.id) {
        return res.status(403).json({ error: 'Action non autorisée.' });
      }
      record.status = 'BROUILLON';
      record.updatedAt = nowIso;
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Retour en brouillon pour ajustements',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || undefined,
      });
    } else if (action === 'ARCHIVE') {
      if (roleGroup !== 'DIRECTION' && record.authorUserId !== actor.id) {
        return res.status(403).json({ error: 'Archivage réservé à la Direction ou au rédacteur.' });
      }
      record.status = 'ARCHIVE';
      record.updatedAt = nowIso;
      record.history.push({
        id: `pvh-${Date.now()}`,
        label: 'Archivage au registre officiel',
        actorName: actor.name,
        timestamp: nowIso,
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `PV_${action}`,
      target: record.reference,
      details: record.title,
      severity: 'INFO',
    });

    return res.json({ record, ...buildPvOverview(actor) });
  });

  app.post('/api/pv/:id/duplicate', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const source = procesVerbaux.find((p) => p.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'Procès-verbal introuvable.' });

    const nowIso = new Date().toISOString();
    const copy: PvRecord = {
      ...structuredClone(source),
      id: `pv-${Date.now()}`,
      reference: nextPvReference(),
      title: `${source.title} (Copie)`,
      status: 'BROUILLON',
      authorUserId: actor.id,
      authorName: actor.name,
      validatedByName: undefined,
      validatedAt: undefined,
      history: [
        {
          id: `pvh-${Date.now()}`,
          label: `Dupliqué depuis ${source.reference}`,
          actorName: actor.name,
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    procesVerbaux.unshift(copy);
    return res.status(201).json({ record: copy, ...buildPvOverview(actor) });
  });

  app.delete('/api/pv/:id', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const idx = procesVerbaux.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Procès-verbal introuvable.' });

    const record = procesVerbaux[idx];
    const roleGroup = getActorRoleGroup(actor.role);
    if (record.authorUserId !== actor.id && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Suppression réservée au rédacteur ou à la Direction.' });
    }
    if (record.status === 'VALIDE_SIGNE' && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Un PV validé et signé ne peut être supprimé que par la Direction.' });
    }

    procesVerbaux.splice(idx, 1);
    return res.json(buildPvOverview(actor));
  });

  registerModulePersistence('pv', {
    getState: () => ({ procesVerbaux }),
    restoreState: (data) => {
      if (Array.isArray(data.procesVerbaux)) {
        procesVerbaux.splice(0, procesVerbaux.length, ...(data.procesVerbaux as PvRecord[]));
      }
    },
  });
}

export function getPvCollections() {
  return {
    procesVerbaux,
  };
}

