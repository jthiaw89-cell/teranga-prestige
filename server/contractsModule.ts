import type { Express, Request, Response } from 'express';
import type {
  ContractClause,
  ContractDirectoryContact,
  ContractOverviewPayload,
  ContractParty,
  ContractRecord,
  ContractRenewalMode,
  ContractStatus,
  ContractTemplate,
  ContractType,
} from '../src/types.js';
import {
  getCahierCollections,
  pushPlatformNotification,
  type RegisterCahierDeps,
} from './cahierModules.js';
import { findOrgManagerUserId, store } from './db.js';
import { registerModulePersistence } from './persistence.js';

const contractTemplates: ContractTemplate[] = [
  {
    id: 'ctr-tpl-prestation',
    code: 'CTR-PRES',
    type: 'PRESTATION_SERVICE',
    title: 'Contrat de Prestation de Services (B2B / Événementiel / Conseil)',
    description:
      'Contrat cadre ou ponctuel régissant les prestations intellectuelles, techniques, événementielles ou de formation pour un client entreprise.',
    legalBasis: 'Acte Uniforme OHADA (Droit Commercial Général) & Code des Obligations Civiles et Commerciales (COCC Sénégal)',
    defaultDurationLabel: '12 mois renouvelable',
    defaultTerminationNoticeDays: 30,
    defaultJurisdiction: 'Tribunal de Commerce Hors Classe de Dakar',
    defaultPreamble:
      'La Première Partie dispose de l’expertise opérationnelle et des ressources humaines et techniques requises. La Deuxième Partie souhaite lui confier l’exécution des prestations décrites au présent contrat selon les standards professionnels convenus.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Objet du contrat',
        mandatory: true,
        body: 'Le présent contrat a pour objet de définir les conditions techniques, financières et juridiques dans lesquelles le Prestataire réalise pour le Client les livrables et prestations convenus.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Durée & Prise d’effet',
        mandatory: true,
        body: 'Le contrat prend effet à sa date de signature pour la durée indiquée aux conditions particulières. Toute prolongation ou reconduction fait l’objet d’un accord écrit préalable.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Prix & Modalités de règlement',
        mandatory: true,
        body: 'Les honoraires convenus sont libellés en Francs CFA (FCFA) hors taxes et majorés de la TVA applicable au taux en vigueur. Le règlement s’effectue par virement bancaire, Wave ou Orange Money : 50 % à la signature et 50 % à la réception des livrables.',
      },
      {
        articleNumber: 'Article 4',
        title: 'Obligations des parties & Délais',
        body: 'Le Prestataire s’engage à une obligation de moyens renforcée conformément aux règles de l’art. Le Client s’engage à fournir dans les délais convenus les informations, validations et accès nécessaires à la bonne exécution.',
      },
      {
        articleNumber: 'Article 5',
        title: 'Confidentialité & Propriété intellectuelle',
        mandatory: true,
        body: 'Chaque partie s’engage à garder strictement confidentielles toutes les informations échangées. Sous réserve du paiement intégral du prix, les droits patrimoniaux sur les livrables spécifiques sont transférés au Client.',
      },
      {
        articleNumber: 'Article 6',
        title: 'Résiliation, Force majeure & Juridiction',
        mandatory: true,
        body: 'En cas de manquement grave non réparé dans un délai de quinze (15) jours suivant mise en demeure, chaque partie pourra résilier de plein droit le contrat. Tout litige relève de la compétence exclusive du Tribunal de Commerce de Dakar.',
      },
    ],
  },
  {
    id: 'ctr-tpl-cdi',
    code: 'CTR-CDI',
    type: 'TRAVAIL_CDI',
    title: 'Contrat de Travail à Durée Indéterminée (CDI — Sénégal)',
    description:
      'Contrat d’embauche permanent conforme au Code du Travail du Sénégal (Loi n° 97-17) et à la Convention Collective Interprofessionnelle.',
    legalBasis: 'Code du Travail du Sénégal (Loi n° 97-17) & Convention Collective Nationale Interprofessionnelle',
    defaultDurationLabel: 'Durée indéterminée (avec période d’essai de 3 mois)',
    defaultTerminationNoticeDays: 30,
    defaultJurisdiction: 'Tribunal du Travail Hors Classe de Dakar',
    defaultPreamble:
      'L’Employeur engage le Salarié, qui déclare être libre de tout engagement professionnel incompatible et posséder les qualifications requises pour le poste confié.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Engagement, Qualification & Lieu de travail',
        mandatory: true,
        body: 'Le Salarié est engagé à durée indéterminée au poste et à la classification professionnelle indiqués aux conditions particulières. Le lieu de travail principal est fixé au siège de l’entreprise à Dakar, avec mobilité ponctuelle sur le territoire national.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Période d’essai',
        mandatory: true,
        body: 'Conformément au Code du Travail, le contrat est soumis à une période d’essai renouvelable une fois, durant laquelle chacune des parties peut rompre le contrat sans indemnité ni préavis.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Rémunération & Cotisations sociales',
        mandatory: true,
        body: 'En contrepartie de ses services, le Salarié perçoit une rémunération mensuelle brute versée à terme échu, soumise aux retenues légales et sociales (IR, TRIMF, IPRES, IPM, CSS).',
      },
      {
        articleNumber: 'Article 4',
        title: 'Durée du travail & Congés payés',
        body: 'La durée hebdomadaire de travail est de 40 heures réparties selon les horaires en vigueur. Le Salarié bénéficie des congés payés annuels conformément aux dispositions légales sénégalaises.',
      },
      {
        articleNumber: 'Article 5',
        title: 'Loyauté, Secret professionnel & Clause de confidentialité',
        mandatory: true,
        body: 'Le Salarié s’engage à observer une discrétion absolue sur les procédés, données clients, budgets et documents internes de l’entreprise pendant toute la durée du contrat et après sa cessation.',
      },
      {
        articleNumber: 'Article 6',
        title: 'Rupture du contrat & Règlement des différends',
        mandatory: true,
        body: 'Toute rupture hors faute lourde est subordonnée au respect du préavis légal ou conventionnel. Tout différend relatif à l’exécution ou à la rupture relève du Tribunal du Travail de Dakar après tentative de conciliation devant l’Inspection du Travail.',
      },
    ],
  },
  {
    id: 'ctr-tpl-cdd',
    code: 'CTR-CDD',
    type: 'TRAVAIL_CDD',
    title: 'Contrat de Travail à Durée Déterminée (CDD)',
    description:
      'Contrat à terme précis pour mission temporaire, accroissement d’activité ou projet financé (ONG / Événementiel / Formation).',
    legalBasis: 'Articles L.41 à L.49 du Code du Travail du Sénégal',
    defaultDurationLabel: '6 mois (terme précis)',
    defaultTerminationNoticeDays: 15,
    defaultJurisdiction: 'Tribunal du Travail Hors Classe de Dakar',
    defaultPreamble:
      'L’Employeur recrute le Salarié pour répondre à un besoin temporaire lié à l’exécution d’un projet ou d’une mission définie dans le temps.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Nature, Motif & Durée déterminée',
        mandatory: true,
        body: 'Le présent contrat est conclu pour une durée déterminée prenant fin automatiquement à l’échéance convenue sans autre formalité, sous réserve des dispositions légales relatives à l’indemnité de fin de contrat.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Fonctions & Rattachement hiérarchique',
        mandatory: true,
        body: 'Le Salarié exerce les attributions attachées à sa fiche de poste sous l’autorité du responsable de pôle désigné et rend compte régulièrement de l’avancement des livrables.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Rémunération & Avantages',
        mandatory: true,
        body: 'La rémunération mensuelle brute et les éventuelles indemnités de transport ou de mission sont versées mensuellement avec remise d’un bulletin de paie conforme.',
      },
      {
        articleNumber: 'Article 4',
        title: 'Confidentialité & Restitution du matériel',
        mandatory: true,
        body: 'À l’issue du contrat, le Salarié restitue immédiatement l’ensemble des documents, badges, équipements et accès informatiques mis à sa disposition.',
      },
    ],
  },
  {
    id: 'ctr-tpl-partenariat',
    code: 'CTR-PART',
    type: 'PARTENARIAT',
    title: 'Convention de Partenariat / Co-traitance Stratégique',
    description:
      'Accord cadre structurant une collaboration institutionnelle, commerciale ou associative (ONG, bailleurs, entreprises partenaires).',
    legalBasis: 'Acte Uniforme OHADA & Droit sénégalais des conventions',
    defaultDurationLabel: '24 mois renouvelable',
    defaultTerminationNoticeDays: 60,
    defaultJurisdiction: 'Centre d’Arbitrage / Tribunal de Commerce de Dakar',
    defaultPreamble:
      'Les Parties souhaitent unir leurs compétences, réseaux et moyens complémentaires afin de concevoir et déployer des projets à fort impact économique, social ou institutionnel.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Objet de la convention & Périmètre',
        mandatory: true,
        body: 'La présente convention définit les axes de coopération, les engagements réciproques et la gouvernance conjointe des actions menées en partenariat.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Gouvernance & Comité de pilotage',
        body: 'Un comité paritaire composé d’un représentant désigné par chaque Partie se réunit trimestriellement pour évaluer l’avancement des réalisations et arrêter les plans d’action.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Répartition budgétaire & Redevabilité',
        mandatory: true,
        body: 'Chaque Partie assure la gestion transparente des fonds qui lui sont alloués et remet les justificatifs comptables et narratifs conformes aux exigences des partenaires et auditeurs.',
      },
      {
        articleNumber: 'Article 4',
        title: 'Visibilité, Communication & Propriété des résultats',
        body: 'Toute communication publique mentionnant le partenariat ou utilisant les logos des Parties fait l’objet d’une validation écrite préalable.',
      },
      {
        articleNumber: 'Article 5',
        title: 'Durée, Modification & Résiliation amiable',
        mandatory: true,
        body: 'La convention peut être amendée par voie d’avenant signé par les représentants habilités. Chaque Partie peut y mettre fin moyennant un préavis écrit de soixante (60) jours.',
      },
    ],
  },
  {
    id: 'ctr-tpl-nda',
    code: 'CTR-NDA',
    type: 'NDA_CONFIDENTIALITE',
    title: 'Accord de Confidentialité & Non-Divulgation (NDA)',
    description:
      'Protection bilatérale ou unilatérale des informations stratégiques, appels d’offres, données financières et savoir-faire.',
    legalBasis: 'COCC Sénégal & Règles OHADA sur le secret des affaires',
    defaultDurationLabel: '36 mois à compter de la signature',
    defaultTerminationNoticeDays: 30,
    defaultJurisdiction: 'Tribunal de Commerce Hors Classe de Dakar',
    defaultPreamble:
      'Dans le cadre de discussions précontractuelles et d’échanges techniques, les Parties sont amenées à se communiquer des informations confidentielles devant être strictement protégées.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Définition des Informations Confidentielles',
        mandatory: true,
        body: 'Sont réputées confidentielles toutes données techniques, commerciales, tarifaires, logicielles, listes de clients ou documents transmis par écrit, oral ou voie électronique.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Obligations de protection & Usage limité',
        mandatory: true,
        body: 'La Partie réceptrice s’engage à ne divulguer aucune Information Confidentielle à des tiers sans accord écrit préalable et à limiter l’accès aux seuls collaborateurs ayant besoin d’en connaître.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Exclusions légales & Restitution',
        body: 'Ne sont pas couvertes les informations déjà tombées dans le domaine public sans faute de la Partie réceptrice. Sur simple demande, tous supports confidentiels sont restitués ou détruits sous huitaine.',
      },
      {
        articleNumber: 'Article 4',
        title: 'Durée de l’engagement & Sanctions',
        mandatory: true,
        body: 'L’obligation de confidentialité demeure en vigueur pendant trois (3) ans après la fin des échanges. Tout manquement expose la Partie fautive à réparation intégrale du préjudice subi.',
      },
    ],
  },
  {
    id: 'ctr-tpl-st',
    code: 'CTR-ST',
    type: 'SOUS_TRAITANCE',
    title: 'Contrat de Sous-traitance & Régie Technique',
    description:
      'Encadrement des prestataires événementiels, formateurs externes ou sous-traitants intervenant pour le compte de l’agence.',
    legalBasis: 'Acte Uniforme OHADA & Code des Obligations (Sénégal)',
    defaultDurationLabel: 'Durée de la mission / opération',
    defaultTerminationNoticeDays: 15,
    defaultJurisdiction: 'Tribunal de Commerce Hors Classe de Dakar',
    defaultPreamble:
      'L’Entreprise Principale confie au Sous-traitant, qui accepte en toute indépendance juridique et fiscale, la réalisation de lots techniques ou pédagogiques définis ci-après.',
    defaultClauses: [
      {
        articleNumber: 'Article 1',
        title: 'Périmètre des lots sous-traités',
        mandatory: true,
        body: 'Le Sous-traitant exécute les prestations techniques conformément au cahier des charges, au planning d’installation et aux consignes de sécurité du site.',
      },
      {
        articleNumber: 'Article 2',
        title: 'Indépendance, Assurances & Conformité fiscale',
        mandatory: true,
        body: 'Le Sous-traitant déclare être régulièrement immatriculé (RCCM/NINEA), à jour de ses obligations fiscales et sociales, et couvert par une assurance responsabilité civile professionnelle.',
      },
      {
        articleNumber: 'Article 3',
        title: 'Réception des prestations & Facturation',
        mandatory: true,
        body: 'Le paiement intervient après établissement du Procès-Verbal de Réception sans réserve et remise d’une facture normalisée conforme aux exigences SYSCOHADA.',
      },
      {
        articleNumber: 'Article 4',
        title: 'Non-sollicitation directe',
        body: 'Pendant l’exécution du contrat et douze (12) mois suivant son terme, le Sous-traitant s’interdit de démarcher directement le client final présenté par l’Entreprise Principale.',
      },
    ],
  },
];

const contractsStore: ContractRecord[] = [];

export function registerContractsModule(app: Express, deps: RegisterCahierDeps): void {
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

  function resolveActorOrgId(actor: NonNullable<ReturnType<typeof getActiveActor>>): string {
    return actor.organizationId;
  }

  function canAccessContract(
    record: ContractRecord,
    actor: NonNullable<ReturnType<typeof getActiveActor>>,
  ): boolean {
    if (actor.space === 'superadmin') {
      return true;
    }
    return record.organizationId === actor.organizationId || record.authorUserId === actor.id;
  }

  function sanitizeParties(raw: unknown): ContractParty[] {
    if (!Array.isArray(raw)) return [];
    const validRoles: ContractParty['role'][] = ['PREMIERE_PARTIE', 'DEUXIEME_PARTIE', 'TEMOIN'];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .slice(0, 8)
      .map((item, idx) => {
        const role = validRoles.includes(item.role as ContractParty['role'])
          ? (item.role as ContractParty['role'])
          : idx === 0
          ? 'PREMIERE_PARTIE'
          : 'DEUXIEME_PARTIE';
        return {
          id: String(item.id || `ctrp-${Date.now()}-${idx}`).slice(0, 64),
          role,
          entityName: String(item.entityName || '').trim().slice(0, 180),
          legalForm: item.legalForm ? String(item.legalForm).trim().slice(0, 80) : undefined,
          rccmNinea: item.rccmNinea ? String(item.rccmNinea).trim().slice(0, 120) : undefined,
          representativeName: String(item.representativeName || '').trim().slice(0, 140),
          representativeTitle: item.representativeTitle
            ? String(item.representativeTitle).trim().slice(0, 120)
            : undefined,
          address: item.address ? String(item.address).trim().slice(0, 220) : undefined,
          email: item.email ? String(item.email).trim().slice(0, 180) : undefined,
          phone: item.phone ? String(item.phone).trim().slice(0, 60) : undefined,
        };
      })
      .filter((p) => p.entityName.length > 0 || p.representativeName.length > 0);
  }

  function sanitizeClauses(raw: unknown): ContractClause[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .slice(0, 40)
      .map((item, idx) => ({
        id: String(item.id || `ctrc-${Date.now()}-${idx}`).slice(0, 64),
        articleNumber:
          String(item.articleNumber || `Article ${idx + 1}`).trim().slice(0, 40) ||
          `Article ${idx + 1}`,
        title: String(item.title || '').trim().slice(0, 180),
        body: String(item.body || '').trim().slice(0, 4000),
        mandatory: Boolean(item.mandatory),
      }))
      .filter((c) => c.title.length > 0 || c.body.length > 0);
  }

  function computeContractMetrics(d: {
    title: string;
    objectSummary: string;
    parties: ContractParty[];
    effectiveDate: string;
    paymentTerms: string;
    preamble: string;
    clauses: ContractClause[];
    jurisdictionCity: string;
  }): { completenessPct: number; wordCount: number } {
    const checks = [
      Boolean(d.title.trim()),
      Boolean(d.objectSummary.trim().length >= 10),
      d.parties.length >= 2,
      Boolean(d.effectiveDate.trim()),
      Boolean(d.paymentTerms.trim().length >= 5),
      Boolean(d.preamble.trim().length >= 15),
      d.clauses.length >= 2 && d.clauses.every((c) => c.title.trim() && c.body.trim()),
      Boolean(d.jurisdictionCity.trim()),
    ];
    const completenessPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    const full = [
      d.title,
      d.objectSummary,
      d.preamble,
      d.paymentTerms,
      ...d.clauses.flatMap((c) => [c.articleNumber, c.title, c.body]),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const wordCount = full ? full.split(/\s+/).filter(Boolean).length : 0;
    return { completenessPct, wordCount };
  }

  function nextContractReference(): string {
    const year = new Date().getFullYear();
    let seq = contractsStore.length + 1;
    let candidate = `CTR-${year}-${String(seq).padStart(3, '0')}`;
    while (contractsStore.some((c) => c.reference === candidate)) {
      seq += 1;
      candidate = `CTR-${year}-${String(seq).padStart(3, '0')}`;
    }
    return candidate;
  }

  function buildContractsOverview(
    actor: NonNullable<ReturnType<typeof getActiveActor>>,
  ): ContractOverviewPayload {
    const roleGroup = getActorRoleGroup(actor.role);
    const { hrProfiles } = getCahierCollections();

    const visibleRecords = contractsStore
      .filter((r) => {
        if (!canAccessContract(r, actor)) return false;
        if (r.authorUserId === actor.id) return true;
        if (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER') {
          return r.status !== 'BROUILLON' || r.authorUserId === actor.id;
        }
        return r.status === 'SIGNE' || r.status === 'ACTIF';
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));

    const directoryContacts: ContractDirectoryContact[] = [
      ...store.crmContacts.slice(0, 60).map((c) => ({
        id: `crm-${c.id}`,
        source: 'CRM' as const,
        name: c.name,
        organizationName: c.name,
        roleOrType:
          c.type === 'SUPPLIER' ? 'Fournisseur / Prestataire' : c.type === 'CLIENT' ? 'Client' : 'Prospect',
        email: c.email,
        phone: c.phone,
        address: c.address,
      })),
      ...hrProfiles.map((p) => ({
        id: `hr-${p.userId}`,
        source: 'ANNUAIRE' as const,
        name: p.name,
        organizationName: p.name,
        roleOrType: `${p.jobTitle} · ${p.department}`,
        email: store.intranetUsers.find((u) => u.id === p.userId)?.email,
        phone: p.phone,
        address: p.site,
      })),
    ];

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const expiringSoon = visibleRecords.filter((r) => {
      if (!r.endDate || (r.status !== 'ACTIF' && r.status !== 'SIGNE')) return false;
      const endMs = new Date(r.endDate).getTime();
      return !Number.isNaN(endMs) && endMs >= nowMs && endMs - nowMs <= thirtyDaysMs;
    }).length;

    const totalValueFcfa = visibleRecords
      .filter((r) => r.status === 'ACTIF' || r.status === 'SIGNE' || r.status === 'EN_VALIDATION')
      .reduce((sum, r) => sum + Number(r.amountFcfa || 0), 0);

    return {
      records: visibleRecords,
      templates: contractTemplates,
      directoryContacts,
      canValidate: roleGroup === 'DIRECTION' || roleGroup === 'MANAGER',
      actorRoleGroup: roleGroup,
      stats: {
        total: visibleRecords.length,
        drafts: visibleRecords.filter((r) => r.status === 'BROUILLON').length,
        inReview: visibleRecords.filter((r) => r.status === 'EN_VALIDATION').length,
        activeOrSigned: visibleRecords.filter(
          (r) => r.status === 'ACTIF' || r.status === 'SIGNE',
        ).length,
        expiringSoon,
        totalValueFcfa,
      },
    };
  }

  app.get('/api/contracts/overview', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;
    return res.json(buildContractsOverview(actor));
  });

  app.post('/api/contracts', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const body = req.body as Partial<ContractRecord> & { targetStatus?: ContractStatus };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'L’intitulé du contrat est obligatoire.' });
    }

    const validTypes: ContractType[] = [
      'PRESTATION_SERVICE',
      'TRAVAIL_CDI',
      'TRAVAIL_CDD',
      'PARTENARIAT',
      'NDA_CONFIDENTIALITE',
      'SOUS_TRAITANCE',
    ];
    const resolvedType: ContractType = validTypes.includes(body.type as ContractType)
      ? (body.type as ContractType)
      : 'PRESTATION_SERVICE';

    const validRenewals: ContractRenewalMode[] = ['TACITE', 'EXPRES', 'NON_RENOUVELABLE'];
    const renewalMode: ContractRenewalMode = validRenewals.includes(
      body.renewalMode as ContractRenewalMode,
    )
      ? (body.renewalMode as ContractRenewalMode)
      : 'EXPRES';

    const roleGroup = getActorRoleGroup(actor.role);
    const requestedStatus: ContractStatus =
      (body.targetStatus === 'SIGNE' || body.targetStatus === 'ACTIF') &&
      (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER')
        ? body.targetStatus
        : body.targetStatus === 'EN_VALIDATION'
        ? 'EN_VALIDATION'
        : 'BROUILLON';

    const { hrProfiles } = getCahierCollections();
    const hrProf = hrProfiles.find((p) => p.userId === actor.id);
    const nowIso = new Date().toISOString();
    const effectiveDate = (body.effectiveDate || nowIso.slice(0, 10)).trim();
    const parties = sanitizeParties(body.parties);
    const clauses = sanitizeClauses(body.clauses);
    const objectSummary = String(body.objectSummary || '').trim().slice(0, 1200);
    const preamble = String(body.preamble || '').trim().slice(0, 3000);
    const paymentTerms = String(body.paymentTerms || 'Selon échéancier convenu entre les parties.')
      .trim()
      .slice(0, 800);
    const jurisdictionCity = String(
      body.jurisdictionCity || 'Tribunal de Commerce Hors Classe de Dakar',
    )
      .trim()
      .slice(0, 180);

    const rawAmount = Number(body.amountFcfa);
    const amountFcfa =
      Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount) : undefined;
    const rawNotice = Number(body.terminationNoticeDays);
    const terminationNoticeDays =
      Number.isFinite(rawNotice) && rawNotice >= 0 && rawNotice <= 365 ? Math.round(rawNotice) : 30;

    const metrics = computeContractMetrics({
      title: body.title,
      objectSummary,
      parties,
      effectiveDate,
      paymentTerms,
      preamble,
      clauses,
      jurisdictionCity,
    });

    const reference = nextContractReference();
    const created: ContractRecord = {
      id: `ctr-${Date.now()}`,
      reference,
      type: resolvedType,
      status: requestedStatus,
      title: body.title.trim().slice(0, 200),
      objectSummary,
      organizationId: resolveActorOrgId(actor),
      department: body.department?.trim() || hrProf?.department || actor.organizationName,
      authorUserId: actor.id,
      authorName: actor.name,
      parties,
      effectiveDate,
      endDate: body.endDate?.trim() || undefined,
      durationLabel: String(body.durationLabel || '12 mois').trim().slice(0, 120),
      renewalMode,
      amountFcfa,
      currency: body.currency === 'EUR' || body.currency === 'USD' ? body.currency : 'FCFA',
      paymentTerms,
      governingLaw: String(body.governingLaw || 'Droit sénégalais & Actes Uniformes OHADA')
        .trim()
        .slice(0, 180),
      jurisdictionCity,
      terminationNoticeDays,
      preamble,
      clauses,
      specialConditions: body.specialConditions?.trim().slice(0, 1500) || undefined,
      completenessPct: metrics.completenessPct,
      wordCount: metrics.wordCount,
      validatedByName:
        requestedStatus === 'SIGNE' || requestedStatus === 'ACTIF' ? actor.name : undefined,
      validatedAt:
        requestedStatus === 'SIGNE' || requestedStatus === 'ACTIF' ? nowIso : undefined,
      history: [
        {
          id: `ctrh-${Date.now()}`,
          label:
            requestedStatus === 'ACTIF' || requestedStatus === 'SIGNE'
              ? 'Rédaction & Validation Direction'
              : requestedStatus === 'EN_VALIDATION'
              ? 'Rédaction & Soumission pour validation'
              : 'Création brouillon de contrat',
          actorName: actor.name,
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    contractsStore.unshift(created);

    if (requestedStatus === 'EN_VALIDATION') {
      const targetUserId = findOrgManagerUserId(created.organizationId, actor.id);
      if (targetUserId) {
        pushPlatformNotification({
          userId: targetUserId,
          organizationId: created.organizationId,
          title: `Contrat à valider : ${created.reference}`,
          message: `${actor.name} a soumis « ${created.title} » pour revue juridique.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'contracts',
        });
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `CONTRACT_CREATED_${requestedStatus}`,
      target: created.reference,
      details: `${created.type} · ${created.title}`,
      severity: 'INFO',
    });

    return res.status(201).json({ record: created, ...buildContractsOverview(actor) });
  });

  app.patch('/api/contracts/:id', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const record = contractsStore.find((c) => c.id === req.params.id);
    if (!record) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (!canAccessContract(record, actor)) {
      return res.status(403).json({ error: 'Accès refusé à ce contrat.' });
    }

    const roleGroup = getActorRoleGroup(actor.role);
    if (record.authorUserId !== actor.id && roleGroup === 'EMPLOYEE') {
      return res.status(403).json({
        error: 'Modification réservée au rédacteur ou à la Direction/Manager.',
      });
    }
    if (record.status === 'RESILIE' || record.status === 'EXPIRE') {
      return res.status(400).json({ error: 'Un contrat résilié ou expiré ne peut plus être modifié.' });
    }

    const body = req.body as Partial<ContractRecord> & { targetStatus?: ContractStatus };
    if (body.type) record.type = body.type;
    if (body.title !== undefined && body.title.trim()) {
      record.title = body.title.trim().slice(0, 200);
    }
    if (body.objectSummary !== undefined) {
      record.objectSummary = body.objectSummary.trim().slice(0, 1200);
    }
    if (body.department !== undefined) {
      record.department = body.department.trim() || record.department;
    }
    if (body.parties !== undefined) record.parties = sanitizeParties(body.parties);
    if (body.effectiveDate !== undefined) record.effectiveDate = body.effectiveDate.trim();
    if (body.endDate !== undefined) record.endDate = body.endDate.trim() || undefined;
    if (body.durationLabel !== undefined) {
      record.durationLabel = body.durationLabel.trim().slice(0, 120) || record.durationLabel;
    }
    if (body.renewalMode) record.renewalMode = body.renewalMode;
    if (body.amountFcfa !== undefined) {
      const n = Number(body.amountFcfa);
      record.amountFcfa = Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
    }
    if (body.currency === 'FCFA' || body.currency === 'EUR' || body.currency === 'USD') {
      record.currency = body.currency;
    }
    if (body.paymentTerms !== undefined) {
      record.paymentTerms = body.paymentTerms.trim().slice(0, 800);
    }
    if (body.governingLaw !== undefined) {
      record.governingLaw = body.governingLaw.trim().slice(0, 180);
    }
    if (body.jurisdictionCity !== undefined) {
      record.jurisdictionCity = body.jurisdictionCity.trim().slice(0, 180);
    }
    if (body.terminationNoticeDays !== undefined) {
      const n = Number(body.terminationNoticeDays);
      if (Number.isFinite(n) && n >= 0 && n <= 365) {
        record.terminationNoticeDays = Math.round(n);
      }
    }
    if (body.preamble !== undefined) record.preamble = body.preamble.trim().slice(0, 3000);
    if (body.clauses !== undefined) record.clauses = sanitizeClauses(body.clauses);
    if (body.specialConditions !== undefined) {
      record.specialConditions = body.specialConditions.trim().slice(0, 1500) || undefined;
    }

    const metrics = computeContractMetrics(record);
    record.completenessPct = metrics.completenessPct;
    record.wordCount = metrics.wordCount;

    const nowIso = new Date().toISOString();
    record.updatedAt = nowIso;

    if (body.targetStatus === 'EN_VALIDATION' && record.status !== 'EN_VALIDATION') {
      record.status = 'EN_VALIDATION';
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label: 'Soumission pour validation juridique',
        actorName: actor.name,
        timestamp: nowIso,
      });
    } else if (
      (body.targetStatus === 'SIGNE' || body.targetStatus === 'ACTIF') &&
      (roleGroup === 'DIRECTION' || roleGroup === 'MANAGER')
    ) {
      record.status = body.targetStatus;
      record.validatedByName = actor.name;
      record.validatedAt = nowIso;
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label:
          body.targetStatus === 'ACTIF'
            ? 'Validation & Activation du contrat'
            : 'Validation & Signature interne',
        actorName: actor.name,
        timestamp: nowIso,
      });
    } else {
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label: 'Mise à jour des clauses',
        actorName: actor.name,
        timestamp: nowIso,
      });
    }

    return res.json({ record, ...buildContractsOverview(actor) });
  });

  app.patch('/api/contracts/:id/status', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const record = contractsStore.find((c) => c.id === req.params.id);
    if (!record) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (!canAccessContract(record, actor)) {
      return res.status(403).json({ error: 'Accès refusé à ce contrat.' });
    }

    const roleGroup = getActorRoleGroup(actor.role);
    const { action, note } = req.body as {
      action: 'SUBMIT' | 'VALIDATE' | 'ACTIVATE' | 'RETURN_DRAFT' | 'TERMINATE';
      note?: string;
    };
    const nowIso = new Date().toISOString();

    if (action === 'SUBMIT') {
      record.status = 'EN_VALIDATION';
      record.updatedAt = nowIso;
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label: 'Soumis pour validation',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || undefined,
      });
      const targetUserId = findOrgManagerUserId(record.organizationId, actor.id);
      if (targetUserId) {
        pushPlatformNotification({
          userId: targetUserId,
          organizationId: record.organizationId,
          title: `Contrat à valider — ${record.reference}`,
          message: `${actor.name} a transmis « ${record.title} ».`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'contracts',
        });
      }
    } else if (action === 'VALIDATE' || action === 'ACTIVATE') {
      if (roleGroup === 'EMPLOYEE') {
        return res.status(403).json({
          error: 'La validation ou activation d’un contrat est réservée aux Managers et à la Direction.',
        });
      }
      record.status = action === 'ACTIVATE' ? 'ACTIF' : 'SIGNE';
      record.validatedByName = actor.name;
      record.validatedAt = nowIso;
      record.updatedAt = nowIso;
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label:
          action === 'ACTIVATE'
            ? 'Contrat activé & mis en exécution'
            : 'Contrat validé & signé',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || undefined,
      });
      pushPlatformNotification({
        userId: record.authorUserId,
        organizationId: record.organizationId,
        title: `Contrat ${action === 'ACTIVATE' ? 'activé' : 'validé'} — ${record.reference}`,
        message: `${actor.name} a confirmé « ${record.title} ».`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        targetSection: 'contracts',
      });
    } else if (action === 'RETURN_DRAFT') {
      if (roleGroup === 'EMPLOYEE' && record.authorUserId !== actor.id) {
        return res.status(403).json({ error: 'Action non autorisée.' });
      }
      record.status = 'BROUILLON';
      record.updatedAt = nowIso;
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label: 'Retour en brouillon',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || undefined,
      });
    } else if (action === 'TERMINATE') {
      if (roleGroup !== 'DIRECTION') {
        return res.status(403).json({
          error: 'La résiliation officielle est réservée à la Direction.',
        });
      }
      record.status = 'RESILIE';
      record.updatedAt = nowIso;
      record.history.push({
        id: `ctrh-${Date.now()}`,
        label: 'Contrat résilié',
        actorName: actor.name,
        timestamp: nowIso,
        note: note?.trim() || 'Résiliation enregistrée par la Direction.',
      });
    } else {
      return res.status(400).json({ error: 'Action de statut invalide.' });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `CONTRACT_${action}`,
      target: record.reference,
      details: record.title,
      severity: 'INFO',
    });

    return res.json({ record, ...buildContractsOverview(actor) });
  });

  app.post('/api/contracts/:id/duplicate', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const source = contractsStore.find((c) => c.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (!canAccessContract(source, actor)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const nowIso = new Date().toISOString();
    const copy: ContractRecord = {
      ...structuredClone(source),
      id: `ctr-${Date.now()}`,
      reference: nextContractReference(),
      title: `${source.title} (Copie)`,
      status: 'BROUILLON',
      authorUserId: actor.id,
      authorName: actor.name,
      validatedByName: undefined,
      validatedAt: undefined,
      signatureEnvelopeId: undefined,
      history: [
        {
          id: `ctrh-${Date.now()}`,
          label: `Dupliqué depuis ${source.reference}`,
          actorName: actor.name,
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    contractsStore.unshift(copy);
    return res.status(201).json({ record: copy, ...buildContractsOverview(actor) });
  });

  app.delete('/api/contracts/:id', (req: Request, res: Response) => {
    const actor = requireBureauStaff(req, res);
    if (!actor) return;

    const idx = contractsStore.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Contrat introuvable.' });

    const record = contractsStore[idx];
    if (!canAccessContract(record, actor)) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }
    const roleGroup = getActorRoleGroup(actor.role);
    if (record.authorUserId !== actor.id && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Suppression réservée au rédacteur ou à la Direction.' });
    }
    if ((record.status === 'ACTIF' || record.status === 'SIGNE') && roleGroup !== 'DIRECTION') {
      return res.status(403).json({
        error: 'Un contrat signé ou actif ne peut être supprimé que par la Direction.',
      });
    }

    contractsStore.splice(idx, 1);
    return res.json(buildContractsOverview(actor));
  });

  registerModulePersistence('contracts', {
    getState: () => ({ contractsStore }),
    restoreState: (data) => {
      if (Array.isArray(data.contractsStore)) {
        contractsStore.splice(
          0,
          contractsStore.length,
          ...(data.contractsStore as ContractRecord[]),
        );
      }
    },
  });
}
