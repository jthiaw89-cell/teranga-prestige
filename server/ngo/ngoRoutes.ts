import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type {
  AuthSpace,
  GedDocumentRecord,
  NgoBeneficiary,
  NgoBoardMeeting,
  NgoBudgetLine,
  NgoComplaint,
  NgoCurrency,
  NgoDistribution,
  NgoDonation,
  NgoDonor,
  NgoDonorDeadline,
  NgoExpense,
  NgoFieldFormSubmission,
  NgoFxRate,
  NgoGeneratedDonorReport,
  NgoGrantOpportunity,
  NgoIndicator,
  NgoLessonLearned,
  NgoLogframeNode,
  NgoOverviewPayload,
  NgoPartner,
  NgoProject,
  NgoProjectAllocation,
  NgoProjectStatus,
  NgoPurchaseRequest,
  NgoRiskIncident,
  NgoRoleCode,
  NgoTimesheet,
  NgoVehicleLog,
  OrgThemeConfig,
  PlatformAuditLog,
  TenantRecord,
  WorkflowInstanceRecord,
} from '../../src/types.js';
import { getCahierCollections, pushPlatformNotification } from '../cahierModules.js';
import { store, type IntranetUser } from '../db.js';
import { registerModulePersistence } from '../persistence.js';
import {
  buildDemoNgoTenant,
  buildDemoNgoTheme,
  buildDemoNgoUsers,
  createInitialNgoState,
  NGO_DEMO_ORG_ID,
  NGO_DEMO_ORG_NAME,
  type NgoStateStore,
} from './ngoSeed.js';

export interface NgoBridgeHelpers {
  orgThemes: Map<string, OrgThemeConfig>;
  tenantsList: TenantRecord[];
  workflowInstances: WorkflowInstanceRecord[];
  gedDocuments: GedDocumentRecord[];
  getOrInitTheme: (orgId: string, orgName: string) => OrgThemeConfig;
}

export interface RegisterNgoDeps {
  getActiveActor: (req: Request) => {
    id: string;
    space: AuthSpace;
    role: string;
    name: string;
    email: string;
    organizationId: string;
    organizationName: string;
  } | null;
  addAuditLog: (entry: Omit<PlatformAuditLog, 'id' | 'timestamp'>) => void;
  getBridgeHelpers: () => NgoBridgeHelpers;
}

const ngoState: NgoStateStore = createInitialNgoState();
const emittedTriggerKeys = new Set<string>();

function resolveIntranetUser(userId: string): IntranetUser | undefined {
  return store.intranetUsers.find((u) => u.id === userId);
}

function getEffectiveNgoRole(actor: { id: string; space: AuthSpace; role: string }): NgoRoleCode | undefined {
  if (actor.space !== 'intranet') return undefined;
  const user = resolveIntranetUser(actor.id);
  if (user?.ngoRole) return user.ngoRole;
  if (actor.role === 'OWNER' || actor.role === 'DIRECTION') return 'NGO_COUNTRY_DIRECTOR';
  if (actor.role === 'MANAGER') return 'NGO_PROJECT_MANAGER';
  return undefined;
}

function isDirectorOrRaf(ngoRole?: NgoRoleCode, spaceRole?: string): boolean {
  if (ngoRole === 'NGO_COUNTRY_DIRECTOR' || ngoRole === 'NGO_FINANCE_ADMIN') return true;
  return !ngoRole && (spaceRole === 'OWNER' || spaceRole === 'DIRECTION');
}

function canMutateOrg(ngoRole?: NgoRoleCode, spaceRole?: string): boolean {
  if (ngoRole === 'NGO_DONOR' || ngoRole === 'NGO_AUDITOR') return false;
  if (ngoRole) return true;
  return spaceRole === 'OWNER' || spaceRole === 'DIRECTION' || spaceRole === 'MANAGER';
}

function getScopedProjectIds(
  orgId: string,
  actorId: string,
  ngoRole?: NgoRoleCode,
  spaceRole?: string,
): Set<string> | null {
  const user = resolveIntranetUser(actorId);
  if (
    ngoRole === 'NGO_COUNTRY_DIRECTOR' ||
    ngoRole === 'NGO_FINANCE_ADMIN' ||
    ngoRole === 'NGO_MEAL' ||
    ngoRole === 'NGO_AUDITOR' ||
    ngoRole === 'NGO_BOARD' ||
    (!ngoRole && (spaceRole === 'OWNER' || spaceRole === 'DIRECTION'))
  ) {
    return null; // Full org scope
  }
  const assigned = new Set<string>(user?.assignedProjectIds || []);
  if (ngoRole === 'NGO_DONOR' && user?.assignedDonorIds?.length) {
    for (const p of ngoState.projects) {
      if (
        p.organizationId === orgId &&
        p.donors.some((d) => user.assignedDonorIds!.includes(d.donorId))
      ) {
        assigned.add(p.id);
      }
    }
  }
  if (ngoRole === 'NGO_PARTNER' && user?.assignedPartnerIds?.length) {
    for (const prt of ngoState.partners) {
      if (prt.organizationId === orgId && user.assignedPartnerIds!.includes(prt.id)) {
        assigned.add(prt.projectId);
      }
    }
  }
  for (const p of ngoState.projects) {
    if (p.organizationId === orgId && p.managerUserId === actorId) {
      assigned.add(p.id);
    }
  }
  return assigned;
}

function latestRateToFcfa(orgId: string, currency: NgoCurrency, asOfDate?: string): number {
  if (currency === 'FCFA') return 1;
  const targetDate = asOfDate || new Date().toISOString().slice(0, 10);
  const matching = ngoState.fxRates
    .filter(
      (r) =>
        r.organizationId === orgId &&
        r.fromCurrency === currency &&
        r.toCurrency === 'FCFA' &&
        r.effectiveDate <= targetDate,
    )
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  if (matching.length > 0) return matching[0].rate;
  const anyOrg = ngoState.fxRates
    .filter((r) => r.organizationId === orgId && r.fromCurrency === currency && r.toCurrency === 'FCFA')
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  if (anyOrg.length > 0) return anyOrg[0].rate;
  return currency === 'EUR' ? 655.957 : 610;
}

function convertFcfaToCurrency(orgId: string, amountFcfa: number, targetCurrency: NgoCurrency, asOfDate?: string): number {
  if (targetCurrency === 'FCFA') return Math.round(amountFcfa);
  const rate = latestRateToFcfa(orgId, targetCurrency, asOfDate);
  return Math.round((amountFcfa / rate) * 100) / 100;
}

function emitOnceNotification(
  key: string,
  payload: Parameters<typeof pushPlatformNotification>[0],
): void {
  if (emittedTriggerKeys.has(key)) return;
  emittedTriggerKeys.add(key);
  pushPlatformNotification(payload);
}

export function getNgoProjectsForOrg(orgId: string): NgoProject[] {
  return ngoState.projects.filter((p) => p.organizationId === orgId);
}

export function ensureNgoCoreSeed(bridge?: NgoBridgeHelpers): void {
  const demoUsers = buildDemoNgoUsers();
  for (const du of demoUsers) {
    if (!store.intranetUsers.some((u) => u.id === du.id || u.email.toLowerCase() === du.email.toLowerCase())) {
      store.intranetUsers.push(du);
    }
  }

  // Ensure demo NGO Intranet channel exists
  if (!store.intranetChannels.some((c) => c.organizationId === NGO_DEMO_ORG_ID)) {
    const memberIds = store.intranetUsers
      .filter((u) => u.organizationId === NGO_DEMO_ORG_ID && u.ngoRole !== 'NGO_DONOR' && u.ngoRole !== 'NGO_PARTNER')
      .map((u) => u.id);
    store.intranetChannels.push({
      id: 'ch-ngo-general',
      organizationId: NGO_DEMO_ORG_ID,
      name: 'Coordination Pays Sénégal',
      slug: 'coordination-pays-senegal',
      description: 'Coordination opérations, terrain et bailleurs ONG Teranga Solidarité',
      isPrivate: false,
      memberIds,
    });
  }

  // Backfill NGO state if snapshot came from pre-NGO build
  if (ngoState.projects.length === 0 || ngoState.beneficiaries.length === 0) {
    const fresh = createInitialNgoState();
    (Object.keys(fresh) as Array<keyof NgoStateStore>).forEach((k) => {
      const currentArr = ngoState[k] as unknown[];
      if (currentArr.length === 0) {
        currentArr.push(...(fresh[k] as unknown[]));
      }
    });
  }

  if (bridge) {
    if (!bridge.tenantsList.some((t) => t.id === NGO_DEMO_ORG_ID)) {
      bridge.tenantsList.push(buildDemoNgoTenant());
    }
    if (!bridge.orgThemes.has(NGO_DEMO_ORG_ID)) {
      bridge.orgThemes.set(NGO_DEMO_ORG_ID, buildDemoNgoTheme());
    }
  }
}

export function evaluateNgoTriggers(orgId: string): void {
  const orgUsers = store.intranetUsers.filter((u) => u.organizationId === orgId);
  const directors = orgUsers.filter((u) => u.ngoRole === 'NGO_COUNTRY_DIRECTOR' || u.role === 'OWNER');
  const rafs = orgUsers.filter((u) => u.ngoRole === 'NGO_FINANCE_ADMIN');
  const meals = orgUsers.filter((u) => u.ngoRole === 'NGO_MEAL');
  const pms = orgUsers.filter((u) => u.ngoRole === 'NGO_PROJECT_MANAGER');
  const todayMs = Date.now();

  // 1 & 9. Donor deadlines (J-30 / J-7 / J-1 reports & upcoming tranches)
  for (const dl of ngoState.deadlines.filter((d) => d.organizationId === orgId && d.status === 'A_VENIR')) {
    const daysLeft = Math.ceil((Date.parse(dl.dueDate) - todayMs) / 86400000);
    if (dl.kind === 'TRANCHE_DECAISSEMENT' && daysLeft <= 20) {
      for (const u of [...rafs, ...directors]) {
        emitOnceNotification(`ngo-tranche-${dl.id}-${u.id}`, {
          userId: u.id,
          organizationId: orgId,
          title: `Tranche bailleur attendue : ${dl.donorName}`,
          message: `${dl.title} — échéance ${dl.dueDate}.`,
          category: 'SYSTEME',
          priority: 'HAUTE',
          targetSection: 'ngo_projects',
        });
      }
    } else if (daysLeft <= 30) {
      const bucket = daysLeft <= 1 ? 'J-1' : daysLeft <= 7 ? 'J-7' : 'J-30';
      for (const u of [...pms, ...directors]) {
        emitOnceNotification(`ngo-dl-${dl.id}-${bucket}-${u.id}`, {
          userId: u.id,
          organizationId: orgId,
          title: `Échéance bailleur (${bucket}) : ${dl.donorName}`,
          message: `${dl.title} à rendre le ${dl.dueDate}.`,
          category: 'WORKFLOW',
          priority: bucket === 'J-1' ? 'URGENTE' : 'HAUTE',
          targetSection: 'ngo_reports',
        });
      }
    }
  }

  // 2. Budget line > alertThresholdPct (80%)
  for (const bl of ngoState.budgetLines.filter((b) => b.organizationId === orgId && b.plannedFcfa > 0)) {
    const pct = Math.round(((bl.spentFcfa + bl.committedFcfa) / bl.plannedFcfa) * 100);
    if (pct >= bl.alertThresholdPct) {
      for (const u of [...rafs, ...directors]) {
        emitOnceNotification(`ngo-bl-over-${bl.id}-${u.id}`, {
          userId: u.id,
          organizationId: orgId,
          title: `Ligne budgétaire ${bl.code} à ${pct}%`,
          message: `${bl.label} dépasse le seuil d'alerte (${bl.alertThresholdPct}%).`,
          category: 'SYSTEME',
          priority: pct >= 95 ? 'URGENTE' : 'HAUTE',
          targetSection: 'ngo_finance',
        });
      }
    }
  }

  // 3. Expense missing supporting document
  const missingDocs = ngoState.expenses.filter((e) => e.organizationId === orgId && e.missingSupportingDoc && !e.isReversal);
  if (missingDocs.length > 0) {
    for (const u of rafs) {
      emitOnceNotification(`ngo-missing-docs-${orgId}-${u.id}`, {
        userId: u.id,
        organizationId: orgId,
        title: `${missingDocs.length} pièce(s) justificative(s) manquante(s)`,
        message: `Dépenses sans justificatif rattaché (${missingDocs.map((m) => m.reference).join(', ')}).`,
        category: 'GED',
        priority: 'HAUTE',
        targetSection: 'ngo_finance',
      });
    }
  }

  // 4. Contract linked to project approaching expiry
  const { hrProfiles } = getCahierCollections();
  for (const hp of hrProfiles.filter((h) => h.organizationId === orgId && h.contractEndDate)) {
    const days = Math.ceil((Date.parse(hp.contractEndDate!) - todayMs) / 86400000);
    if (days <= 45) {
      for (const u of directors) {
        emitOnceNotification(`ngo-hr-end-${hp.userId}-${u.id}`, {
          userId: u.id,
          organizationId: orgId,
          title: `Fin de contrat projet : ${hp.name}`,
          message: `Échéance contrat ${hp.contractType} le ${hp.contractEndDate}.`,
          category: 'RH',
          priority: 'HAUTE',
          targetSection: 'employees',
        });
      }
    }
  }

  // 5. Pending timesheets
  for (const ts of ngoState.timesheets.filter((t) => t.organizationId === orgId && t.status === 'SOUMIS')) {
    for (const u of [...pms, ...directors]) {
      emitOnceNotification(`ngo-ts-${ts.id}-${u.id}`, {
        userId: u.id,
        organizationId: orgId,
        title: `Feuille de temps à valider : ${ts.employeeName}`,
        message: `Mois ${ts.month} · ${ts.totalHours}h déclarées.`,
        category: 'RH',
        priority: 'NORMALE',
        targetSection: 'ngo_projects',
      });
    }
  }

  // 6. Lagging indicators
  for (const ind of ngoState.indicators.filter((i) => i.organizationId === orgId && i.status === 'EN_RETARD')) {
    for (const u of [...meals, ...pms]) {
      emitOnceNotification(`ngo-ind-late-${ind.id}-${u.id}`, {
        userId: u.id,
        organizationId: orgId,
        title: `Indicateur en retard : ${ind.code}`,
        message: `${ind.label} (${ind.actualValue}/${ind.targetValue} ${ind.unit}).`,
        category: 'SYSTEME',
        priority: 'HAUTE',
        targetSection: 'ngo_projects',
      });
    }
  }

  // 7. Unsigned mandatory policies
  for (const pol of ngoState.policies.filter((p) => p.organizationId === orgId && p.mandatoryForAll)) {
    const signedIds = new Set(pol.signedByUserIds.map((s) => s.userId));
    for (const u of orgUsers) {
      if (u.ngoRole === 'NGO_DONOR' || u.ngoRole === 'NGO_PARTNER' || u.ngoRole === 'NGO_AUDITOR') continue;
      if (!signedIds.has(u.id)) {
        emitOnceNotification(`ngo-pol-${pol.id}-${u.id}`, {
          userId: u.id,
          organizationId: orgId,
          title: `Politique à signer : ${pol.code}`,
          message: `${pol.title} (${pol.version}).`,
          category: 'NOTE_SERVICE',
          priority: 'HAUTE',
          targetSection: 'ngo_governance',
        });
      }
    }
  }

  // 8. Confidential complaints -> designated handlers only
  for (const cmp of ngoState.complaints.filter((c) => c.organizationId === orgId && c.status === 'NOUVELLE')) {
    for (const handlerId of cmp.designatedHandlerIds) {
      emitOnceNotification(`ngo-cmp-${cmp.id}-${handlerId}`, {
        userId: handlerId,
        organizationId: orgId,
        title: `Plainte confidentielle ${cmp.reference}`,
        message: `${cmp.category} · ${cmp.severity}.`,
        category: 'SYSTEME',
        priority: 'URGENTE',
        targetSection: 'ngo_governance',
      });
    }
  }
}

export function registerNgoModule(app: Express, deps: RegisterNgoDeps): void {
  const { getActiveActor, addAuditLog, getBridgeHelpers } = deps;

  function requireNgoActor(
    req: Request,
    res: Response,
    options?: { allowReadOnlyExternal?: boolean; mutateRequired?: boolean },
  ) {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (actor.space !== 'intranet' && actor.space !== 'accounting') {
      res.status(403).json({ error: 'Accès réservé au bureau numérique.' });
      return null;
    }
    const ngoRole = getEffectiveNgoRole(actor);
    if (!options?.allowReadOnlyExternal && (ngoRole === 'NGO_DONOR' || ngoRole === 'NGO_AUDITOR')) {
      if (options?.mutateRequired) {
        res.status(403).json({ error: 'Portail en lecture seule : modification interdite.' });
        return null;
      }
    }
    if (options?.mutateRequired && !canMutateOrg(ngoRole, actor.role)) {
      res.status(403).json({ error: 'Droits insuffisants pour modifier cette ressource ONG.' });
      return null;
    }
    return { actor, ngoRole };
  }

  function resolveOrgIdForActor(actor: { organizationId: string; space: AuthSpace }): string {
    if (ngoState.projects.some((p) => p.organizationId === actor.organizationId)) {
      return actor.organizationId;
    }
    return actor.organizationId;
  }

  function buildScopedOverview(
    actor: { id: string; space: AuthSpace; role: string; organizationId: string },
    ngoRole?: NgoRoleCode,
  ): NgoOverviewPayload {
    const orgId = resolveOrgIdForActor(actor);
    const user = resolveIntranetUser(actor.id);
    const allowedProjects = getScopedProjectIds(orgId, actor.id, ngoRole, actor.role);
    const isDonor = ngoRole === 'NGO_DONOR';
    const isPartner = ngoRole === 'NGO_PARTNER';
    const isReadOnlyExternal = isDonor || ngoRole === 'NGO_AUDITOR';

    const orgProjects = ngoState.projects.filter(
      (p) => p.organizationId === orgId && (!allowedProjects || allowedProjects.has(p.id)),
    );
    const visibleProjectIds = new Set(orgProjects.map((p) => p.id));

    // Donor NEVER sees other donors; Partner doesn't see donor directory
    const assignedDonorSet = new Set(user?.assignedDonorIds || []);
    const donors = isDonor
      ? ngoState.donors.filter((d) => d.organizationId === orgId && assignedDonorSet.has(d.id))
      : isPartner
        ? []
        : ngoState.donors.filter((d) => d.organizationId === orgId);

    const projectsForView = isDonor
      ? orgProjects.map((p) => ({
          ...p,
          donors: p.donors.filter((d) => assignedDonorSet.has(d.donorId)),
        }))
      : orgProjects;

    const logframeNodes = ngoState.logframeNodes.filter(
      (l) => l.organizationId === orgId && visibleProjectIds.has(l.projectId),
    );
    const indicators = ngoState.indicators.filter(
      (i) => i.organizationId === orgId && visibleProjectIds.has(i.projectId),
    );
    const budgetLines = ngoState.budgetLines.filter(
      (b) =>
        b.organizationId === orgId &&
        visibleProjectIds.has(b.projectId) &&
        (!isDonor || assignedDonorSet.has(b.donorId)),
    );
    const deadlines = ngoState.deadlines.filter(
      (d) =>
        d.organizationId === orgId &&
        visibleProjectIds.has(d.projectId) &&
        (!isDonor || assignedDonorSet.has(d.donorId)),
    );
    const reportTemplates = isDonor || isPartner
      ? ngoState.reportTemplates.filter((t) => t.organizationId === orgId && (!t.donorId || assignedDonorSet.has(t.donorId)))
      : ngoState.reportTemplates.filter((t) => t.organizationId === orgId);

    const generatedReports = ngoState.generatedReports.filter(
      (r) =>
        r.organizationId === orgId &&
        visibleProjectIds.has(r.projectId) &&
        (!isDonor || (assignedDonorSet.has(r.donorId) && r.sharedWithDonor)),
    );

    const expenses = isPartner
      ? []
      : ngoState.expenses.filter(
          (e) =>
            e.organizationId === orgId &&
            visibleProjectIds.has(e.projectId) &&
            (!isDonor || assignedDonorSet.has(e.donorId)),
        );

    const purchaseRequests = isDonor || isPartner
      ? []
      : ngoState.purchaseRequests.filter((pr) => pr.organizationId === orgId && visibleProjectIds.has(pr.projectId));

    const vehicleLogs = isDonor || isPartner
      ? []
      : ngoState.vehicleLogs.filter((v) => v.organizationId === orgId && visibleProjectIds.has(v.projectId));

    const allocations = isDonor || isPartner
      ? []
      : ngoState.allocations.filter((a) => a.organizationId === orgId && visibleProjectIds.has(a.projectId));

    const timesheets = isDonor || isPartner
      ? []
      : ngoState.timesheets.filter(
          (t) =>
            t.organizationId === orgId &&
            (isDirectorOrRaf(ngoRole, actor.role) ||
              ngoRole === 'NGO_PROJECT_MANAGER' ||
              ngoRole === 'NGO_AUDITOR' ||
              t.employeeUserId === actor.id),
        );

    const fieldSubmissions = isDonor || isPartner
      ? []
      : ngoState.fieldSubmissions.filter((f) => f.organizationId === orgId && visibleProjectIds.has(f.projectId));

    // STRICT: Donors & Partners NEVER see beneficiary PII or registry
    const beneficiaries =
      isDonor || isPartner
        ? []
        : ngoState.beneficiaries
            .filter((b) => b.organizationId === orgId && visibleProjectIds.has(b.projectId))
            .map((b) => ({
              ...b,
              phoneFull: '',
              nationalIdFull: '',
            }));

    const stockItems = isDonor || isPartner
      ? []
      : ngoState.stockItems.filter((s) => s.organizationId === orgId && visibleProjectIds.has(s.projectId));

    const distributions = isDonor || isPartner
      ? []
      : ngoState.distributions.filter((d) => d.organizationId === orgId && visibleProjectIds.has(d.projectId));

    const assignedPartnerSet = new Set(user?.assignedPartnerIds || []);
    const partners = isDonor
      ? []
      : isPartner
        ? ngoState.partners.filter((p) => p.organizationId === orgId && assignedPartnerSet.has(p.id))
        : ngoState.partners.filter((p) => p.organizationId === orgId);

    const grantPipeline = isDonor || isPartner
      ? []
      : ngoState.grantPipeline.filter((g) => g.organizationId === orgId);

    const donationCampaigns = isPartner
      ? []
      : ngoState.donationCampaigns.filter((c) => c.organizationId === orgId);

    const donations = isDonor || isPartner
      ? []
      : ngoState.donations.filter((d) => d.organizationId === orgId);

    const boardMeetings =
      isDonor || isPartner || ngoRole === 'NGO_FIELD_AGENT' || ngoRole === 'NGO_VOLUNTEER'
        ? []
        : ngoState.boardMeetings.filter((m) => m.organizationId === orgId);

    const policies =
      isDonor || isPartner
        ? []
        : ngoState.policies.filter((p) => p.organizationId === orgId);

    // Confidential complaints: ONLY designated handlers, Country Director, or Auditor
    const complaints =
      isDonor || isPartner
        ? []
        : ngoState.complaints.filter(
            (c) =>
              c.organizationId === orgId &&
              (ngoRole === 'NGO_COUNTRY_DIRECTOR' ||
                ngoRole === 'NGO_AUDITOR' ||
                (!ngoRole && actor.role === 'OWNER') ||
                c.designatedHandlerIds.includes(actor.id)),
          );

    const riskIncidents = isDonor || isPartner
      ? []
      : ngoState.riskIncidents.filter(
          (r) => r.organizationId === orgId && (!r.projectId || visibleProjectIds.has(r.projectId)),
        );

    const lessonsLearned = isPartner
      ? []
      : ngoState.lessonsLearned.filter((l) => l.organizationId === orgId && visibleProjectIds.has(l.projectId));

    const totalBudgetFcfa = budgetLines.reduce((s, b) => s + b.plannedFcfa, 0);
    const totalSpentFcfa = budgetLines.reduce((s, b) => s + b.spentFcfa, 0);
    const budgetExecutionPct = totalBudgetFcfa > 0 ? Math.round((totalSpentFcfa / totalBudgetFcfa) * 100) : 0;

    const auditTrail = isDonor || isPartner
      ? []
      : store.auditLogs.filter(
          (l) =>
            l.targetType.startsWith('NGO_') ||
            l.actorId === actor.id ||
            ngoState.projects.some((p) => p.organizationId === orgId && l.targetId === p.id),
        );

    const pendingValidationsCount =
      expenses.filter((e) => e.status === 'EN_VALIDATION').length +
      purchaseRequests.filter((p) => p.status === 'DEMANDE' || p.status === 'VALIDATION').length +
      timesheets.filter((t) => t.status === 'SOUMIS').length;

    return {
      organizationId: orgId,
      role: actor.role,
      ngoRole,
      fxRates: ngoState.fxRates.filter((f) => f.organizationId === orgId),
      donors,
      projects: projectsForView,
      logframeNodes,
      indicators,
      budgetLines,
      deadlines,
      reportTemplates,
      generatedReports,
      expenses,
      purchaseRequests,
      vehicleLogs,
      allocations,
      timesheets,
      fieldSubmissions,
      beneficiaries,
      stockItems,
      distributions,
      partners,
      grantPipeline,
      donationCampaigns,
      donations,
      boardMeetings,
      policies,
      complaints,
      riskIncidents,
      lessonsLearned,
      auditTrail: auditTrail.slice(0, 60),
      piiMasked: true,
      isReadOnlyExternal,
      stats: {
        activeProjectsCount: projectsForView.filter((p) => p.status === 'ACTIF').length,
        totalBudgetFcfa,
        totalSpentFcfa,
        budgetExecutionPct,
        upcomingDeadlinesCount: deadlines.filter((d) => d.status === 'A_VENIR').length,
        missingSupportingDocsCount: expenses.filter((e) => e.missingSupportingDoc && !e.isReversal).length,
        overBudgetLinesCount: budgetLines.filter(
          (b) => b.plannedFcfa > 0 && ((b.spentFcfa + b.committedFcfa) / b.plannedFcfa) * 100 >= b.alertThresholdPct,
        ).length,
        laggingIndicatorsCount: indicators.filter((i) => i.status === 'EN_RETARD').length,
        totalBeneficiaries: beneficiaries.length || projectsForView.reduce((s, p) => s + p.beneficiariesReached, 0),
        pendingValidationsCount,
      },
    };
  }

  // Overview
  app.get('/v1/ngo/overview', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { allowReadOnlyExternal: true });
    if (!ctx) return;
    evaluateNgoTriggers(ctx.actor.organizationId);
    return res.json(buildScopedOverview(ctx.actor, ctx.ngoRole));
  });

  // Projects CRUD
  app.post('/v1/ngo/projects', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (!isDirectorOrRaf(ngoRole, actor.role) && ngoRole !== 'NGO_PROJECT_MANAGER') {
      return res.status(403).json({ error: 'Droits insuffisants pour créer un projet.' });
    }
    const body = req.body as Partial<NgoProject> & { primaryDonorId?: string };
    if (!body.title?.trim() || !body.startDate || !body.endDate) {
      return res.status(400).json({ error: 'Titre, date de début et date de fin requis.' });
    }
    const currency: NgoCurrency = body.currency || 'FCFA';
    const budgetAmount = Math.max(0, Number(body.totalBudgetAmount || 0));
    const rate = latestRateToFcfa(actor.organizationId, currency, body.startDate);
    const totalBudgetFcfa = Math.round(budgetAmount * rate);
    const primaryDonor = ngoState.donors.find((d) => d.id === body.primaryDonorId) || ngoState.donors[0];
    const id = `ngo-prj-${Date.now()}`;
    const code = body.code?.trim() || `PRJ-SN-${new Date().getFullYear()}-${String(ngoState.projects.length + 1).padStart(2, '0')}`;

    const project: NgoProject = {
      id,
      organizationId: actor.organizationId,
      code,
      title: body.title.trim(),
      sector: body.sector || 'SANTE',
      conventionNumber: body.conventionNumber?.trim() || `CONV-${code}`,
      startDate: body.startDate,
      endDate: body.endDate,
      totalBudgetAmount: budgetAmount,
      currency,
      totalBudgetFcfa,
      interventionZone: body.interventionZone?.trim() || 'Dakar',
      regionCode: body.regionCode || 'DAKAR',
      countryOffice: body.countryOffice?.trim() || 'Bureau Pays Sénégal (Dakar)',
      managerUserId: body.managerUserId || actor.id,
      managerName: body.managerName?.trim() || actor.name,
      status: body.status || 'MONTAGE',
      budgetAlertThresholdPct: Number(body.budgetAlertThresholdPct) || 80,
      donors: primaryDonor
        ? [
            {
              donorId: primaryDonor.id,
              donorName: primaryDonor.shortCode,
              conventionRef: body.conventionNumber?.trim() || `CONV-${code}`,
              committedAmount: budgetAmount,
              currency,
              committedFcfa: totalBudgetFcfa,
              disbursedFcfa: 0,
            },
          ]
        : [],
      progressPct: 0,
      beneficiariesTarget: Number(body.beneficiariesTarget) || 500,
      beneficiariesReached: 0,
      updatedAt: new Date().toISOString(),
    };
    ngoState.projects.unshift(project);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'NGO_PROJECT_CREATED',
      targetType: 'NGO_PROJECT',
      targetId: project.id,
      targetLabel: project.code,
      details: `${project.title} (${project.totalBudgetAmount} ${project.currency})`,
      severity: 'INFO',
    });

    return res.status(201).json({ project, ...buildScopedOverview(actor, ngoRole) });
  });

  app.patch('/v1/ngo/projects/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const project = ngoState.projects.find((p) => p.id === req.params.id && p.organizationId === actor.organizationId);
    if (!project) return res.status(404).json({ error: 'Projet introuvable.' });
    const body = req.body as Partial<{ status: NgoProjectStatus; progressPct: number; beneficiariesReached: number }>;
    if (body.status) project.status = body.status;
    if (body.progressPct !== undefined) project.progressPct = Math.min(100, Math.max(0, Number(body.progressPct)));
    if (body.beneficiariesReached !== undefined) project.beneficiariesReached = Math.max(0, Number(body.beneficiariesReached));
    project.updatedAt = new Date().toISOString();
    return res.json({ project, ...buildScopedOverview(actor, ngoRole) });
  });

  // Logframe & Indicators
  app.post('/v1/ngo/logframe', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoLogframeNode>;
    if (!body.projectId || !body.title?.trim() || !body.level) {
      return res.status(400).json({ error: 'Projet, niveau et intitulé requis.' });
    }
    const node: NgoLogframeNode = {
      id: `lf-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: body.projectId,
      level: body.level,
      code: body.code?.trim() || `LF-${ngoState.logframeNodes.length + 1}`,
      title: body.title.trim(),
      parentId: body.parentId,
      assumptions: body.assumptions,
    };
    ngoState.logframeNodes.push(node);
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/indicators', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoIndicator>;
    if (!body.projectId || !body.label?.trim()) {
      return res.status(400).json({ error: 'Projet et libellé indicateur requis.' });
    }
    const targetVal = Math.max(1, Number(body.targetValue || 100));
    const actualVal = Math.max(0, Number(body.actualValue || 0));
    const ind: NgoIndicator = {
      id: `ind-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: body.projectId,
      logframeNodeId: body.logframeNodeId,
      code: body.code?.trim() || `IND-${ngoState.indicators.length + 1}`,
      label: body.label.trim(),
      unit: body.unit?.trim() || 'unités',
      baselineValue: Number(body.baselineValue || 0),
      targetValue: targetVal,
      actualValue: actualVal,
      verificationSource: body.verificationSource?.trim() || 'Rapport terrain',
      responsibleName: body.responsibleName?.trim() || actor.name,
      dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
      status: actualVal >= targetVal ? 'ATTEINT' : body.status || 'EN_BONNE_VOIE',
    };
    ngoState.indicators.push(ind);
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/indicators/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const ind = ngoState.indicators.find((i) => i.id === req.params.id && i.organizationId === actor.organizationId);
    if (!ind) return res.status(404).json({ error: 'Indicateur introuvable.' });
    const body = req.body as { actualValue?: number; status?: NgoIndicator['status']; validate?: boolean };
    if (body.actualValue !== undefined) ind.actualValue = Math.max(0, Number(body.actualValue));
    if (body.status) ind.status = body.status;
    else if (ind.actualValue >= ind.targetValue) ind.status = 'ATTEINT';
    if (body.validate) {
      ind.lastValidatedAt = new Date().toISOString().slice(0, 10);
      ind.validatedBy = actor.name;
    }
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // FX Rates & Budget Lines
  app.post('/v1/ngo/fx-rates', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (!isDirectorOrRaf(ngoRole, actor.role)) {
      return res.status(403).json({ error: 'Gestion des taux de change réservée au RAF ou Direction.' });
    }
    const body = req.body as Partial<NgoFxRate>;
    const rate = Number(body.rate);
    if (!body.fromCurrency || !Number.isFinite(rate) || rate <= 0 || !body.effectiveDate) {
      return res.status(400).json({ error: 'Devise, taux positif et date d’effet requis.' });
    }
    const fx: NgoFxRate = {
      id: `fx-${Date.now()}`,
      organizationId: actor.organizationId,
      fromCurrency: body.fromCurrency,
      toCurrency: 'FCFA',
      rate,
      effectiveDate: body.effectiveDate,
      source: body.source?.trim() || 'Taux officiel interne',
      updatedBy: actor.name,
      updatedAt: new Date().toISOString(),
    };
    ngoState.fxRates.unshift(fx);
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'NGO_FX_RATE_ADDED',
      targetType: 'NGO_FX',
      targetId: fx.id,
      targetLabel: `1 ${fx.fromCurrency} = ${fx.rate} FCFA`,
      details: `Effet au ${fx.effectiveDate} (${fx.source})`,
      severity: 'INFO',
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/budget-lines', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoBudgetLine>;
    if (!body.projectId || !body.donorId || !body.code?.trim() || !body.label?.trim()) {
      return res.status(400).json({ error: 'Projet, bailleur, code et libellé requis.' });
    }
    const currency: NgoCurrency = body.currency || 'FCFA';
    const plannedAmount = Math.max(0, Number(body.plannedAmount || 0));
    const plannedFcfa = Math.round(plannedAmount * latestRateToFcfa(actor.organizationId, currency));
    ngoState.budgetLines.push({
      id: `bl-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: body.projectId,
      donorId: body.donorId,
      code: body.code.trim(),
      label: body.label.trim(),
      category: body.category || 'ACTIVITES_TERRAIN',
      currency,
      plannedAmount,
      plannedFcfa,
      committedFcfa: 0,
      spentFcfa: 0,
      alertThresholdPct: Number(body.alertThresholdPct) || 80,
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  // Donor Deadlines
  app.post('/v1/ngo/deadlines', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoDonorDeadline>;
    if (!body.projectId || !body.donorId || !body.title?.trim() || !body.dueDate) {
      return res.status(400).json({ error: 'Projet, bailleur, titre et date requis.' });
    }
    const donor = ngoState.donors.find((d) => d.id === body.donorId);
    ngoState.deadlines.unshift({
      id: `ngo-dl-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: body.projectId,
      donorId: body.donorId,
      donorName: donor?.shortCode || body.donorName || 'Bailleur',
      kind: body.kind || 'RAPPORT_NARRATIF',
      title: body.title.trim(),
      dueDate: body.dueDate,
      amountFcfa: body.amountFcfa ? Number(body.amountFcfa) : undefined,
      currency: body.currency,
      status: 'A_VENIR',
      reminderSentDays: [],
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/deadlines/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const dl = ngoState.deadlines.find((d) => d.id === req.params.id && d.organizationId === actor.organizationId);
    if (!dl) return res.status(404).json({ error: 'Échéance introuvable.' });
    const body = req.body as { status?: NgoDonorDeadline['status'] };
    if (body.status) {
      dl.status = body.status;
      if (body.status === 'SOUMIS') dl.submittedAt = new Date().toISOString().slice(0, 10);
    }
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Donor Report Generation & Sharing
  app.post('/v1/ngo/reports/generate', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as {
      projectId?: string;
      donorId?: string;
      templateId?: string;
      reportType?: NgoGeneratedDonorReport['reportType'];
      periodLabel?: string;
      currency?: NgoCurrency;
      narrativeSummary?: string;
      sharedWithDonor?: boolean;
    };
    const project = ngoState.projects.find((p) => p.id === body.projectId && p.organizationId === actor.organizationId);
    if (!project || !body.donorId) {
      return res.status(400).json({ error: 'Projet et bailleur requis.' });
    }
    const targetCurrency: NgoCurrency = body.currency || project.currency || 'EUR';
    const fxRateApplied = latestRateToFcfa(actor.organizationId, targetCurrency);
    const donorLines = ngoState.budgetLines.filter(
      (b) => b.projectId === project.id && b.donorId === body.donorId,
    );
    const totalPlannedFcfa = donorLines.reduce((s, b) => s + b.plannedFcfa, 0);
    const totalSpentFcfa = donorLines.reduce((s, b) => s + b.spentFcfa, 0);

    const report: NgoGeneratedDonorReport = {
      id: `grpt-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: project.id,
      donorId: body.donorId,
      templateId: body.templateId || 'tpl-don-afd',
      reportType: body.reportType || 'COMBINE',
      periodLabel: body.periodLabel?.trim() || 'T4 2026',
      currency: targetCurrency,
      fxRateApplied,
      totalBudgetConverted: convertFcfaToCurrency(actor.organizationId, totalPlannedFcfa, targetCurrency),
      totalSpentConverted: convertFcfaToCurrency(actor.organizationId, totalSpentFcfa, targetCurrency),
      narrativeSummary:
        body.narrativeSummary?.trim() ||
        `Avancement physique ${project.progressPct}% · ${project.beneficiariesReached} bénéficiaires atteints.`,
      sharedWithDonor: Boolean(body.sharedWithDonor),
      generatedBy: actor.name,
      generatedAt: new Date().toISOString(),
    };
    ngoState.generatedReports.unshift(report);
    return res.status(201).json({ report, ...buildScopedOverview(actor, ngoRole) });
  });

  app.patch('/v1/ngo/reports/:id/share', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const rpt = ngoState.generatedReports.find((r) => r.id === req.params.id && r.organizationId === actor.organizationId);
    if (!rpt) return res.status(404).json({ error: 'Rapport introuvable.' });
    rpt.sharedWithDonor = !rpt.sharedWithDonor;
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Expenses with mandatory analytical imputation, >80% derogation workflow, immutable validation, and reversal (extourne)
  app.post('/v1/ngo/expenses', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoExpense> & { derogationJustification?: string };

    if (!body.projectId || !body.donorId || !body.budgetLineId || !body.label?.trim() || !body.supplierOrBeneficiary?.trim()) {
      return res.status(400).json({
        error: 'Imputation analytique obligatoire : projet, bailleur, ligne budgétaire, fournisseur et libellé requis.',
      });
    }
    const line = ngoState.budgetLines.find(
      (b) =>
        b.id === body.budgetLineId &&
        b.projectId === body.projectId &&
        b.organizationId === actor.organizationId,
    );
    if (!line) {
      return res.status(400).json({ error: 'Ligne budgétaire introuvable pour ce projet.' });
    }
    const currency: NgoCurrency = body.currency || 'FCFA';
    const amountOriginal = Number(body.amountOriginal);
    if (!Number.isFinite(amountOriginal) || amountOriginal <= 0) {
      return res.status(400).json({ error: 'Montant positif requis.' });
    }
    const date = body.date || new Date().toISOString().slice(0, 10);
    const fxRateToFcfa = latestRateToFcfa(actor.organizationId, currency, date);
    const amountFcfa = Math.round(amountOriginal * fxRateToFcfa);

    // Budget threshold (>80%) check -> require or trigger derogation workflow
    const projectedPct = line.plannedFcfa > 0 ? ((line.spentFcfa + line.committedFcfa + amountFcfa) / line.plannedFcfa) * 100 : 0;
    let derogationWorkflowId: string | undefined;
    if (projectedPct > line.alertThresholdPct) {
      if (!body.derogationJustification?.trim()) {
        return res.status(409).json({
          error: `Ligne ${line.code} à ${Math.round(projectedPct)}% (> ${line.alertThresholdPct}%). Justification de dérogation requise.`,
        });
      }
      const bridge = getBridgeHelpers();
      const wfId = `wf-derog-${Date.now()}`;
      const nowIso = new Date().toISOString();
      bridge.workflowInstances.unshift({
        id: wfId,
        reference: `DER-ONG-${String(bridge.workflowInstances.length + 1)}`,
        templateId: 'tpl-derogation-ong',
        templateVersion: 1,
        category: 'NOTE_FRAIS',
        title: `Dérogation budgétaire ${line.code} (${Math.round(projectedPct)}%)`,
        requesterId: actor.id,
        requesterName: actor.name,
        organizationId: actor.organizationId,
        space: actor.space,
        department: 'Finance ONG',
        amountFcfa,
        formValues: {
          ligne: line.code,
          justification: body.derogationJustification.trim(),
        },
        steps: ['RAF', 'Direction Pays'],
        currentStepIndex: 0,
        currentApproverRole: 'RAF / Direction Pays',
        status: 'EN_ATTENTE',
        slaDeadlineAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        history: [
          {
            id: `wh-${Date.now()}`,
            stepLabel: 'Demande dérogation seuil >80%',
            actorId: actor.id,
            actorName: actor.name,
            action: 'SOUMIS',
            comment: body.derogationJustification.trim(),
            timestamp: nowIso,
          },
        ],
        comments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      derogationWorkflowId = wfId;
    }

    const missingSupportingDoc = !body.supportingDocId && !body.supportingDocName?.trim() && amountFcfa >= 100000;
    const expense: NgoExpense = {
      id: `exp-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `DEP-${new Date().getFullYear()}-${String(ngoState.expenses.length + 1).padStart(3, '0')}`,
      projectId: body.projectId,
      donorId: body.donorId,
      budgetLineId: body.budgetLineId,
      date,
      supplierOrBeneficiary: body.supplierOrBeneficiary.trim(),
      label: body.label.trim(),
      category: body.category || 'ACHAT',
      amountOriginal,
      currency,
      fxRateToFcfa,
      amountFcfa,
      supportingDocId: body.supportingDocId,
      supportingDocName: body.supportingDocName?.trim() || undefined,
      missingSupportingDoc,
      status: 'EN_VALIDATION',
      derogationWorkflowId,
      createdByUserId: actor.id,
      createdByName: actor.name,
    };
    ngoState.expenses.unshift(expense);
    line.committedFcfa += amountFcfa;

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'NGO_EXPENSE_CREATED',
      targetType: 'NGO_EXPENSE',
      targetId: expense.id,
      targetLabel: expense.reference,
      details: `${expense.label} · ${amountFcfa} FCFA (${line.code})`,
      severity: missingSupportingDoc ? 'WARNING' : 'INFO',
    });

    evaluateNgoTriggers(actor.organizationId);
    return res.status(201).json({ expense, ...buildScopedOverview(actor, ngoRole) });
  });

  app.patch('/v1/ngo/expenses/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const exp = ngoState.expenses.find((e) => e.id === req.params.id && e.organizationId === ctx.actor.organizationId);
    if (!exp) return res.status(404).json({ error: 'Dépense introuvable.' });
    if (exp.status === 'VALIDE' || exp.status === 'EXTOURNE') {
      return res.status(400).json({ error: 'Dépense validée immuable : utilisez une écriture d’extourne.' });
    }
    const body = req.body as Partial<NgoExpense>;
    if (body.supportingDocName?.trim()) {
      exp.supportingDocName = body.supportingDocName.trim();
      exp.supportingDocId = body.supportingDocId || `ged-att-${Date.now()}`;
      exp.missingSupportingDoc = false;
    }
    return res.json(buildScopedOverview(ctx.actor, ctx.ngoRole));
  });

  app.delete('/v1/ngo/expenses/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const exp = ngoState.expenses.find((e) => e.id === req.params.id && e.organizationId === ctx.actor.organizationId);
    if (!exp) return res.status(404).json({ error: 'Dépense introuvable.' });
    if (exp.status === 'VALIDE' || exp.status === 'EXTOURNE') {
      return res.status(400).json({ error: 'Suppression interdite sur dépense validée : effectuez une extourne.' });
    }
    const line = ngoState.budgetLines.find((b) => b.id === exp.budgetLineId);
    if (line) line.committedFcfa = Math.max(0, line.committedFcfa - exp.amountFcfa);
    ngoState.expenses = ngoState.expenses.filter((e) => e.id !== exp.id);
    return res.json(buildScopedOverview(ctx.actor, ctx.ngoRole));
  });

  app.patch('/v1/ngo/expenses/:id/validate', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (!isDirectorOrRaf(ngoRole, actor.role)) {
      return res.status(403).json({ error: 'Validation financière réservée au RAF ou Directeur Pays.' });
    }
    const exp = ngoState.expenses.find((e) => e.id === req.params.id && e.organizationId === actor.organizationId);
    if (!exp) return res.status(404).json({ error: 'Dépense introuvable.' });
    if (exp.status === 'VALIDE') return res.status(400).json({ error: 'Dépense déjà validée.' });
    const line = ngoState.budgetLines.find((b) => b.id === exp.budgetLineId);
    if (line) {
      line.committedFcfa = Math.max(0, line.committedFcfa - exp.amountFcfa);
      line.spentFcfa += exp.amountFcfa;
    }
    exp.status = 'VALIDE';
    exp.validatedBy = actor.name;
    exp.validatedAt = new Date().toISOString();
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'NGO_EXPENSE_VALIDATED',
      targetType: 'NGO_EXPENSE',
      targetId: exp.id,
      targetLabel: exp.reference,
      details: `Validation immuable · ${exp.amountFcfa} FCFA`,
      severity: 'INFO',
    });
    evaluateNgoTriggers(actor.organizationId);
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/expenses/:id/reverse', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (!isDirectorOrRaf(ngoRole, actor.role)) {
      return res.status(403).json({ error: 'Extourne réservée au RAF ou Directeur Pays.' });
    }
    const orig = ngoState.expenses.find((e) => e.id === req.params.id && e.organizationId === actor.organizationId);
    if (!orig) return res.status(404).json({ error: 'Dépense introuvable.' });
    if (orig.status !== 'VALIDE') return res.status(400).json({ error: 'Seule une dépense validée peut être extournée.' });
    const body = req.body as { reason?: string };

    orig.status = 'EXTOURNE';
    const line = ngoState.budgetLines.find((b) => b.id === orig.budgetLineId);
    if (line) {
      line.spentFcfa = Math.max(0, line.spentFcfa - orig.amountFcfa);
    }
    const reversal: NgoExpense = {
      id: `exp-ext-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `EXT-${orig.reference}`,
      projectId: orig.projectId,
      donorId: orig.donorId,
      budgetLineId: orig.budgetLineId,
      date: new Date().toISOString().slice(0, 10),
      supplierOrBeneficiary: orig.supplierOrBeneficiary,
      label: `Extourne ${orig.reference}${body.reason ? ` · ${body.reason.trim()}` : ''}`,
      category: orig.category,
      amountOriginal: -orig.amountOriginal,
      currency: orig.currency,
      fxRateToFcfa: orig.fxRateToFcfa,
      amountFcfa: -orig.amountFcfa,
      missingSupportingDoc: false,
      status: 'VALIDE',
      isReversal: true,
      reversalOfExpenseId: orig.id,
      createdByUserId: actor.id,
      createdByName: actor.name,
      validatedBy: actor.name,
      validatedAt: new Date().toISOString(),
    };
    ngoState.expenses.unshift(reversal);
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'NGO_EXPENSE_REVERSED',
      targetType: 'NGO_EXPENSE',
      targetId: orig.id,
      targetLabel: orig.reference,
      details: `Écriture d’extourne ${reversal.reference} (-${orig.amountFcfa} FCFA)`,
      severity: 'WARNING',
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  // Purchase Requests & Quote Comparison
  app.post('/v1/ngo/purchases', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoPurchaseRequest>;
    if (!body.projectId || !body.donorId || !body.budgetLineId || !body.title?.trim()) {
      return res.status(400).json({ error: 'Imputation analytique et objet d’achat requis.' });
    }
    const estimatedFcfa = Math.max(0, Number(body.estimatedFcfa || 0));
    const level: NgoPurchaseRequest['approvalThresholdLevel'] =
      estimatedFcfa >= 5000000
        ? 'NIVEAU_3_DIRECTION'
        : estimatedFcfa >= 1000000
          ? 'NIVEAU_2_RAF'
          : 'NIVEAU_1_CHEF_PROJET';

    ngoState.purchaseRequests.unshift({
      id: `pr-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `DA-ONG-${new Date().getFullYear()}-${String(ngoState.purchaseRequests.length + 1).padStart(3, '0')}`,
      projectId: body.projectId,
      donorId: body.donorId,
      budgetLineId: body.budgetLineId,
      title: body.title.trim(),
      estimatedFcfa,
      requesterUserId: actor.id,
      requesterName: actor.name,
      approvalThresholdLevel: level,
      status: 'MISE_EN_CONCURRENCE',
      quotes: Array.isArray(body.quotes) ? body.quotes : [],
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/purchases/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const pr = ngoState.purchaseRequests.find((p) => p.id === req.params.id && p.organizationId === actor.organizationId);
    if (!pr) return res.status(404).json({ error: 'Demande d’achat introuvable.' });
    const body = req.body as {
      addQuote?: { supplierName: string; amountFcfa: number; deliveryDays: number; notes?: string };
      selectQuoteId?: string;
      action?: 'ISSUE_PO' | 'MARK_RECEIVED' | 'REJECT';
    };
    if (body.addQuote && body.addQuote.supplierName?.trim()) {
      pr.quotes.push({
        id: `q-${Date.now()}`,
        supplierName: body.addQuote.supplierName.trim(),
        amountFcfa: Math.max(0, Number(body.addQuote.amountFcfa || 0)),
        deliveryDays: Math.max(1, Number(body.addQuote.deliveryDays || 7)),
        selected: pr.quotes.length === 0,
        notes: body.addQuote.notes,
      });
    }
    if (body.selectQuoteId) {
      pr.quotes = pr.quotes.map((q) => ({ ...q, selected: q.id === body.selectQuoteId }));
    }
    if (body.action === 'ISSUE_PO') {
      pr.status = 'BON_COMMANDE';
      pr.poNumber = pr.poNumber || `BC-ONG-${new Date().getFullYear()}-${String(ngoState.purchaseRequests.length + 40)}`;
    } else if (body.action === 'MARK_RECEIVED') {
      pr.status = 'RECEPTIONNE';
      pr.receivedAt = new Date().toISOString().slice(0, 10);
    } else if (body.action === 'REJECT') {
      pr.status = 'REFUSE';
    }
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Vehicle & Fuel Logs
  app.post('/v1/ngo/vehicle-logs', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoVehicleLog>;
    if (!body.projectId || !body.vehicleName?.trim()) {
      return res.status(400).json({ error: 'Projet et véhicule requis.' });
    }
    ngoState.vehicleLogs.unshift({
      id: `vlog-${Date.now()}`,
      organizationId: actor.organizationId,
      vehicleName: body.vehicleName.trim(),
      plateNumber: body.plateNumber?.trim() || 'DK-ONG-01',
      projectId: body.projectId,
      driverName: body.driverName?.trim() || actor.name,
      date: body.date || new Date().toISOString().slice(0, 10),
      odometerStartKm: Number(body.odometerStartKm || 0),
      odometerEndKm: Number(body.odometerEndKm || 0),
      fuelLiters: Number(body.fuelLiters || 0),
      fuelCostFcfa: Number(body.fuelCostFcfa || 0),
      purpose: body.purpose?.trim() || 'Mission terrain',
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  // HR Multi-project Allocations (<= 100% guard) & Timesheets
  app.post('/v1/ngo/allocations', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoProjectAllocation>;
    if (!body.employeeUserId || !body.projectId || !body.allocationPct) {
      return res.status(400).json({ error: 'Collaborateur, projet et taux (%) requis.' });
    }
    const pct = Number(body.allocationPct);
    const existingTotal = ngoState.allocations
      .filter((a) => a.organizationId === actor.organizationId && a.employeeUserId === body.employeeUserId)
      .reduce((s, a) => s + a.allocationPct, 0);
    if (existingTotal + pct > 100) {
      return res.status(400).json({
        error: `Répartition impossible : total cumulé ${existingTotal + pct}% > 100% (${existingTotal}% déjà affecté).`,
      });
    }
    const emp = store.intranetUsers.find((u) => u.id === body.employeeUserId);
    const prj = ngoState.projects.find((p) => p.id === body.projectId);
    if (!prj) return res.status(404).json({ error: 'Projet introuvable.' });
    ngoState.allocations.push({
      id: `alloc-${Date.now()}`,
      organizationId: actor.organizationId,
      employeeUserId: body.employeeUserId,
      employeeName: emp?.name || body.employeeName || 'Collaborateur',
      projectId: prj.id,
      projectCode: prj.code,
      donorId: body.donorId || prj.donors[0]?.donorId || '',
      allocationPct: pct,
      startDate: body.startDate || prj.startDate,
      endDate: body.endDate || prj.endDate,
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/timesheets', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoTimesheet>;
    if (!body.month || !Array.isArray(body.entries) || body.entries.length === 0) {
      return res.status(400).json({ error: 'Mois et imputations projet requis.' });
    }
    const totalPct = body.entries.reduce((s, e) => s + Number(e.pct || 0), 0);
    if (totalPct > 100) {
      return res.status(400).json({ error: `La somme des répartitions (${totalPct}%) ne doit pas dépasser 100%.` });
    }
    const totalHours = body.entries.reduce((s, e) => s + Number(e.hours || 0), 0);
    ngoState.timesheets.unshift({
      id: `ts-${Date.now()}`,
      organizationId: actor.organizationId,
      employeeUserId: actor.id,
      employeeName: actor.name,
      month: body.month,
      entries: body.entries,
      totalHours,
      status: 'SOUMIS',
      submittedAt: new Date().toISOString(),
    });
    evaluateNgoTriggers(actor.organizationId);
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/timesheets/:id/validate', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (!isDirectorOrRaf(ngoRole, actor.role) && ngoRole !== 'NGO_PROJECT_MANAGER') {
      return res.status(403).json({ error: 'Validation réservée au responsable de projet ou Direction.' });
    }
    const ts = ngoState.timesheets.find((t) => t.id === req.params.id && t.organizationId === actor.organizationId);
    if (!ts) return res.status(404).json({ error: 'Feuille de temps introuvable.' });
    const body = req.body as { action?: 'APPROVE' | 'REJECT' };
    ts.status = body.action === 'REJECT' ? 'REFUSE' : 'VALIDE';
    ts.validatedBy = actor.name;
    ts.validatedAt = new Date().toISOString();
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Field Offline Sync (conflict-resolution + stock check-in)
  app.post('/v1/ngo/field-sync', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as {
      items?: Array<{
        clientLocalId: string;
        kind: 'FIELD_FORM' | 'DISTRIBUTION_CHECKIN';
        payload: Record<string, unknown>;
        capturedAt: string;
        version: number;
      }>;
    };
    const items = Array.isArray(body.items) ? body.items : [];
    const syncedClientLocalIds: string[] = [];
    let conflictsResolved = 0;

    for (const item of items) {
      if (item.kind === 'FIELD_FORM') {
        const p = item.payload;
        const existing = ngoState.fieldSubmissions.find((f) => f.clientLocalId === item.clientLocalId);
        if (existing) {
          // Deterministic last-write-wins / version merge
          existing.version = Math.max(existing.version, item.version) + 1;
          existing.values = { ...existing.values, ...((p.values as Record<string, string | number | boolean>) || {}) };
          existing.syncedAt = new Date().toISOString();
          existing.status = 'CONFLIT_RESOLU';
          existing.conflictResolutionNote = 'Fusion terrain hors-ligne';
          conflictsResolved += 1;
        } else {
          const sub: NgoFieldFormSubmission = {
            id: `fsub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            organizationId: actor.organizationId,
            clientLocalId: item.clientLocalId,
            templateId: String(p.templateId || 'tpl-field-custom'),
            templateTitle: String(p.templateTitle || 'Collecte terrain'),
            projectId: String(p.projectId || ngoState.projects[0]?.id || ''),
            indicatorId: p.indicatorId ? String(p.indicatorId) : undefined,
            zone: String(p.zone || 'Zone terrain'),
            submittedByUserId: actor.id,
            submittedByName: actor.name,
            values: (p.values as Record<string, string | number | boolean>) || {},
            capturedAt: item.capturedAt || new Date().toISOString(),
            syncedAt: new Date().toISOString(),
            version: item.version || 1,
            status: 'SYNCHRONISE',
          };
          ngoState.fieldSubmissions.unshift(sub);
        }
        syncedClientLocalIds.push(item.clientLocalId);
      } else if (item.kind === 'DISTRIBUTION_CHECKIN') {
        const distId = String(item.payload.distributionId || '');
        const tokenOrUid = String(item.payload.qrTokenOrUid || '');
        const dist = ngoState.distributions.find((d) => d.id === distId && d.organizationId === actor.organizationId);
        const ben = ngoState.beneficiaries.find(
          (b) => b.uidCode === tokenOrUid || `QR-${b.uidCode}` === tokenOrUid || b.id === tokenOrUid,
        );
        if (dist && ben && !dist.beneficiaryAttendance.some((a) => a.beneficiaryId === ben.id)) {
          const stock = ngoState.stockItems.find((s) => s.id === dist.stockItemId);
          if (stock && stock.quantityAvailable >= dist.quantityPerBeneficiary) {
            stock.quantityAvailable -= dist.quantityPerBeneficiary;
            dist.totalQuantityDistributed += dist.quantityPerBeneficiary;
            dist.beneficiaryAttendance.push({
              beneficiaryId: ben.id,
              uidCode: ben.uidCode,
              qrToken: `QR-${ben.uidCode}`,
              quantity: dist.quantityPerBeneficiary,
              checkedInAt: item.capturedAt || new Date().toISOString(),
              syncedOffline: true,
            });
          }
        }
        syncedClientLocalIds.push(item.clientLocalId);
      }
    }

    if (syncedClientLocalIds.length > 0) {
      pushPlatformNotification({
        userId: actor.id,
        organizationId: actor.organizationId,
        title: `Synchronisation terrain (${syncedClientLocalIds.length})`,
        message: conflictsResolved > 0 ? `${conflictsResolved} conflit(s) résolu(s).` : 'Données terrain synchronisées.',
        category: 'SYSTEME',
        priority: 'NORMALE',
        targetSection: 'ngo_field',
      });
    }

    return res.json({
      syncedClientLocalIds,
      conflictsResolved,
      ...buildScopedOverview(actor, ngoRole),
    });
  });

  // Beneficiaries (masked PII by default, duplicate detector, audit-logged reveal)
  app.post('/v1/ngo/beneficiaries', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoBeneficiary> & { phone?: string; nationalId?: string };
    if (!body.projectId || !body.firstName?.trim() || !body.lastName?.trim()) {
      return res.status(400).json({ error: 'Projet, prénom et nom requis.' });
    }
    const first = body.firstName.trim();
    const last = body.lastName.trim();
    const phoneFull = (body.phoneFull || body.phone || '+221 77 000 00 00').trim();
    const nationalIdFull = (body.nationalIdFull || body.nationalId || String(Date.now())).trim();

    const duplicate = ngoState.beneficiaries.find(
      (b) =>
        b.organizationId === actor.organizationId &&
        ((b.firstName.toLowerCase() === first.toLowerCase() && b.lastName.toLowerCase() === last.toLowerCase()) ||
          (phoneFull.length > 6 && b.phoneFull === phoneFull)),
    );

    const token = crypto.randomBytes(3).toString('hex').toUpperCase();
    const project = ngoState.projects.find((p) => p.id === body.projectId);
    const created: NgoBeneficiary = {
      id: `ngo-ben-${Date.now()}`,
      organizationId: actor.organizationId,
      uidCode: `BEN-${(project?.regionCode || 'SN').slice(0, 3)}-${token}`,
      projectId: body.projectId,
      firstName: first,
      lastName: last,
      gender: body.gender || 'F',
      ageGroup: body.ageGroup || '18-35',
      householdSize: Math.max(1, Number(body.householdSize || 4)),
      phoneFull,
      phoneMasked: `+221 ${phoneFull.slice(5, 7) || '77'} ••• •• ${phoneFull.slice(-2)}`,
      nationalIdFull,
      nationalIdMasked: `•••••••••${nationalIdFull.slice(-4)}`,
      vulnerabilityCategory: body.vulnerabilityCategory || 'STANDARD',
      regionCode: body.regionCode || project?.regionCode || 'DAKAR',
      commune: body.commune?.trim() || project?.interventionZone || 'Dakar',
      potentialDuplicateOfId: duplicate?.id,
      registeredAt: new Date().toISOString().slice(0, 10),
    };
    ngoState.beneficiaries.unshift(created);
    if (project) project.beneficiariesReached += 1;

    return res.status(201).json({
      beneficiary: { ...created, phoneFull: '', nationalIdFull: '' },
      duplicateDetected: Boolean(duplicate),
      ...buildScopedOverview(actor, ngoRole),
    });
  });

  app.post('/v1/ngo/beneficiaries/:id/reveal-pii', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { allowReadOnlyExternal: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (ngoRole === 'NGO_DONOR' || ngoRole === 'NGO_PARTNER' || ngoRole === 'NGO_VOLUNTEER') {
      return res.status(403).json({ error: 'Accès aux données personnelles bénéficiaires interdit pour ce rôle.' });
    }
    const ben = ngoState.beneficiaries.find((b) => b.id === req.params.id && b.organizationId === actor.organizationId);
    if (!ben) return res.status(404).json({ error: 'Bénéficiaire introuvable.' });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'UNMASK_BENEFICIARY_PII',
      targetType: 'NGO_BENEFICIARY_PII',
      targetId: ben.id,
      targetLabel: ben.uidCode,
      details: `Démasquage PII bénéficiaire ${ben.uidCode} (${ben.firstName} ${ben.lastName})`,
      severity: 'WARNING',
    });

    return res.json({
      id: ben.id,
      uidCode: ben.uidCode,
      phoneFull: ben.phoneFull,
      nationalIdFull: ben.nationalIdFull,
    });
  });

  // Distributions & QR Check-in (stock decrement)
  app.post('/v1/ngo/distributions', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoDistribution>;
    const stock = ngoState.stockItems.find((s) => s.id === body.stockItemId && s.organizationId === actor.organizationId);
    if (!stock || !body.projectId || !body.zone?.trim()) {
      return res.status(400).json({ error: 'Projet, article de stock et zone requis.' });
    }
    ngoState.distributions.unshift({
      id: `dist-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `DIST-${new Date().getFullYear()}-${String(ngoState.distributions.length + 1).padStart(2, '0')}`,
      projectId: body.projectId,
      stockItemId: stock.id,
      stockItemName: stock.name,
      quantityPerBeneficiary: Math.max(1, Number(body.quantityPerBeneficiary || 1)),
      totalQuantityDistributed: 0,
      zone: body.zone.trim(),
      distributionDate: body.distributionDate || new Date().toISOString().slice(0, 10),
      agentUserId: actor.id,
      agentName: actor.name,
      beneficiaryAttendance: [],
      status: 'EN_COURS',
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/distributions/:id/checkin', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const dist = ngoState.distributions.find((d) => d.id === req.params.id && d.organizationId === actor.organizationId);
    if (!dist) return res.status(404).json({ error: 'Distribution introuvable.' });
    const body = req.body as { qrTokenOrUid?: string };
    const code = body.qrTokenOrUid?.trim();
    if (!code) return res.status(400).json({ error: 'Code QR ou identifiant bénéficiaire requis.' });

    const ben = ngoState.beneficiaries.find(
      (b) =>
        b.organizationId === actor.organizationId &&
        (b.uidCode.toUpperCase() === code.toUpperCase() ||
          `QR-${b.uidCode}`.toUpperCase() === code.toUpperCase() ||
          b.id === code),
    );
    if (!ben) return res.status(404).json({ error: 'Bénéficiaire non reconnu.' });
    if (dist.beneficiaryAttendance.some((a) => a.beneficiaryId === ben.id)) {
      return res.status(409).json({ error: `Doublon : ${ben.uidCode} a déjà émargé pour cette distribution.` });
    }
    const stock = ngoState.stockItems.find((s) => s.id === dist.stockItemId);
    if (!stock || stock.quantityAvailable < dist.quantityPerBeneficiary) {
      return res.status(400).json({ error: 'Stock insuffisant pour cette distribution.' });
    }
    stock.quantityAvailable -= dist.quantityPerBeneficiary;
    dist.totalQuantityDistributed += dist.quantityPerBeneficiary;
    dist.status = 'EN_COURS';
    dist.beneficiaryAttendance.unshift({
      beneficiaryId: ben.id,
      uidCode: ben.uidCode,
      qrToken: `QR-${ben.uidCode}`,
      quantity: dist.quantityPerBeneficiary,
      checkedInAt: new Date().toISOString(),
    });
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Partners & 5-axis Capacity Assessment
  app.post('/v1/ngo/partners', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoPartner>;
    if (!body.name?.trim() || !body.projectId) {
      return res.status(400).json({ error: 'Nom partenaire et projet requis.' });
    }
    const scores = body.capacityScores || {
      gouvernance: 3,
      finance: 3,
      suiviEvaluation: 3,
      sauvegardePsea: 4,
      logistique: 3,
    };
    const avgPct = Math.round(
      ((scores.gouvernance + scores.finance + scores.suiviEvaluation + scores.sauvegardePsea + scores.logistique) / 25) * 100,
    );
    ngoState.partners.unshift({
      id: `ngo-prt-${Date.now()}`,
      organizationId: actor.organizationId,
      name: body.name.trim(),
      acronym: body.acronym?.trim() || body.name.trim().slice(0, 6).toUpperCase(),
      partnerType: body.partnerType || 'ONG_LOCALE',
      region: body.region?.trim() || 'Dakar',
      conventionRef: body.conventionRef?.trim() || `SUB-${Date.now().toString().slice(-4)}`,
      projectId: body.projectId,
      budgetAllocatedFcfa: Number(body.budgetAllocatedFcfa || 0),
      disbursedFcfa: Number(body.disbursedFcfa || 0),
      reportsSubmitted: 0,
      reportsExpected: Number(body.reportsExpected || 2),
      nextDeadlineDate: body.nextDeadlineDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      contactName: body.contactName?.trim() || actor.name,
      contactEmail: body.contactEmail?.trim() || actor.email,
      capacityScores: scores,
      overallCapacityScore: avgPct,
      status: avgPct < 70 ? 'SOUS_SURVEILLANCE' : 'ACTIF',
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/partners/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const prt = ngoState.partners.find((p) => p.id === req.params.id && p.organizationId === actor.organizationId);
    if (!prt) return res.status(404).json({ error: 'Partenaire introuvable.' });
    const body = req.body as { capacityScores?: NgoPartner['capacityScores']; status?: NgoPartner['status'] };
    if (body.capacityScores) {
      prt.capacityScores = body.capacityScores;
      const sum =
        body.capacityScores.gouvernance +
        body.capacityScores.finance +
        body.capacityScores.suiviEvaluation +
        body.capacityScores.sauvegardePsea +
        body.capacityScores.logistique;
      prt.overallCapacityScore = Math.round((sum / 25) * 100);
      prt.status = prt.overallCapacityScore < 70 ? 'SOUS_SURVEILLANCE' : 'ACTIF';
    }
    if (body.status) prt.status = body.status;
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/partners/:id/report', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const prt = ngoState.partners.find((p) => p.id === req.params.id && p.organizationId === actor.organizationId);
    if (!prt) return res.status(404).json({ error: 'Partenaire introuvable.' });
    prt.reportsSubmitted = Math.min(prt.reportsExpected, prt.reportsSubmitted + 1);
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Grant Pipeline
  app.post('/v1/ngo/grants', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoGrantOpportunity>;
    if (!body.title?.trim() || !body.donorName?.trim()) {
      return res.status(400).json({ error: 'Titre et bailleur pressenti requis.' });
    }
    const cur: NgoCurrency = body.currency || 'EUR';
    const amt = Math.max(0, Number(body.amountEstimated || 0));
    ngoState.grantPipeline.unshift({
      id: `grp-${Date.now()}`,
      organizationId: actor.organizationId,
      title: body.title.trim(),
      donorName: body.donorName.trim(),
      sector: body.sector?.trim() || 'Développement',
      amountEstimated: amt,
      currency: cur,
      amountFcfa: Math.round(amt * latestRateToFcfa(actor.organizationId, cur)),
      deadlineDate: body.deadlineDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      probabilityPct: Number(body.probabilityPct || 50),
      stage: body.stage || 'IDENTIFIE',
      leadName: body.leadName?.trim() || actor.name,
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/grants/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const g = ngoState.grantPipeline.find((x) => x.id === req.params.id && x.organizationId === actor.organizationId);
    if (!g) return res.status(404).json({ error: 'Opportunité introuvable.' });
    const body = req.body as { stage?: NgoGrantOpportunity['stage'] };
    if (body.stage) g.stage = body.stage;
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  // Public Donation Campaigns & Wave/OM/Card Checkout (unauthenticated public Vitrine routes)
  app.get('/v1/ngo/public/campaigns', (_req: Request, res: Response) => {
    return res.json({
      organizationName: NGO_DEMO_ORG_NAME,
      campaigns: ngoState.donationCampaigns.filter((c) => c.status === 'ACTIVE'),
      recentDonations: ngoState.donations.slice(0, 8).map((d) => ({
        id: d.id,
        receiptNumber: d.receiptNumber,
        campaignTitle: d.campaignTitle,
        donorName: d.anonymous ? 'Donateur Anonyme' : d.donorName,
        amountFcfa: d.amountFcfa,
        paymentMethod: d.paymentMethod,
        donatedAt: d.donatedAt,
      })),
    });
  });

  app.post('/v1/ngo/public/donate', (req: Request, res: Response) => {
    const body = req.body as {
      campaignId?: string;
      donorName?: string;
      donorEmail?: string;
      donorPhone?: string;
      amountFcfa?: number;
      paymentMethod?: NgoDonation['paymentMethod'];
      anonymous?: boolean;
    };
    const camp =
      ngoState.donationCampaigns.find((c) => c.id === body.campaignId || c.slug === body.campaignId) ||
      ngoState.donationCampaigns[0];
    const amountFcfa = Math.round(Number(body.amountFcfa || 0));
    if (!camp || !Number.isFinite(amountFcfa) || amountFcfa < 500) {
      return res.status(400).json({ error: 'Campagne et montant minimum 500 FCFA requis.' });
    }
    const receiptNumber = `REC-ONG-${new Date().getFullYear()}-${String(ngoState.donations.length + 141).padStart(4, '0')}`;
    const donation: NgoDonation = {
      id: `don-pub-${Date.now()}`,
      organizationId: camp.organizationId,
      receiptNumber,
      campaignId: camp.id,
      campaignTitle: camp.title,
      donorName: body.anonymous ? 'Donateur Anonyme' : body.donorName?.trim() || 'Donateur Solidaire',
      donorEmail: body.donorEmail?.trim() || undefined,
      donorPhone: body.donorPhone?.trim() || undefined,
      amountFcfa,
      paymentMethod: body.paymentMethod || 'WAVE',
      donatedAt: new Date().toISOString(),
      anonymous: Boolean(body.anonymous),
    };
    ngoState.donations.unshift(donation);
    camp.raisedFcfa += amountFcfa;
    camp.donorsCount += 1;

    // Trigger #10: Online donation received
    const directors = store.intranetUsers.filter(
      (u) => u.organizationId === camp.organizationId && (u.ngoRole === 'NGO_COUNTRY_DIRECTOR' || u.ngoRole === 'NGO_FINANCE_ADMIN'),
    );
    for (const u of directors) {
      pushPlatformNotification({
        userId: u.id,
        organizationId: camp.organizationId,
        title: `Don reçu : ${amountFcfa.toLocaleString('fr-FR')} FCFA (${donation.paymentMethod})`,
        message: `${camp.title} · Reçu ${receiptNumber}.`,
        category: 'SYSTEME',
        priority: 'NORMALE',
        targetSection: 'ngo_fundraising',
      });
    }

    return res.status(201).json({ donation, campaign: camp });
  });

  // Governance: Board Meetings, Policies, Complaints, Risks, Lessons Learned
  app.post('/v1/ngo/board-meetings', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoBoardMeeting> & { resolutionTitle?: string };
    if (!body.title?.trim() || !body.date) {
      return res.status(400).json({ error: 'Titre et date de réunion requis.' });
    }
    const created: NgoBoardMeeting = {
      id: `bm-${Date.now()}`,
      organizationId: actor.organizationId,
      title: body.title.trim(),
      meetingType: body.meetingType || 'CONSEIL_ADMINISTRATION',
      date: body.date,
      location: body.location?.trim() || 'Siège / Visioconférence',
      agendaItems: Array.isArray(body.agendaItems) ? body.agendaItems : ['Points statutaires'],
      status: 'CONVOQUEE',
      resolutions: body.resolutionTitle?.trim()
        ? [
            {
              id: `res-${Date.now()}`,
              title: body.resolutionTitle.trim(),
              votesFor: 0,
              votesAgainst: 0,
              votesAbstain: 0,
              votedByUserIds: [],
              status: 'EN_COURS',
            },
          ]
        : [],
    };
    ngoState.boardMeetings.unshift(created);
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/board-meetings/:id/vote', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const meeting = ngoState.boardMeetings.find((m) => m.id === req.params.id && m.organizationId === actor.organizationId);
    if (!meeting) return res.status(404).json({ error: 'Réunion introuvable.' });
    const body = req.body as { resolutionId?: string; vote?: 'FOR' | 'AGAINST' | 'ABSTAIN' };
    const resolution = meeting.resolutions.find((r) => r.id === body.resolutionId);
    if (!resolution) return res.status(404).json({ error: 'Résolution introuvable.' });
    if (resolution.votedByUserIds.includes(actor.id)) {
      return res.status(409).json({ error: 'Vous avez déjà voté sur cette résolution.' });
    }
    if (body.vote === 'FOR') resolution.votesFor += 1;
    else if (body.vote === 'AGAINST') resolution.votesAgainst += 1;
    else resolution.votesAbstain += 1;
    resolution.votedByUserIds.push(actor.id);
    if (resolution.votesFor >= 5) resolution.status = 'ADOPTEE';
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/policies/:id/sign', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const pol = ngoState.policies.find((p) => p.id === req.params.id && p.organizationId === actor.organizationId);
    if (!pol) return res.status(404).json({ error: 'Politique introuvable.' });
    if (!pol.signedByUserIds.some((s) => s.userId === actor.id)) {
      pol.signedByUserIds.push({
        userId: actor.id,
        name: actor.name,
        signedAt: new Date().toISOString().slice(0, 10),
      });
      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'NGO_POLICY_SIGNED',
        targetType: 'NGO_POLICY',
        targetId: pol.id,
        targetLabel: pol.code,
        details: `Signature électronique apposée sur ${pol.title} (${pol.version})`,
        severity: 'INFO',
      });
    }
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/complaints', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoComplaint>;
    if (!body.subject?.trim() || !body.description?.trim()) {
      return res.status(400).json({ error: 'Objet et description requis.' });
    }
    const designatedHandlerIds = store.intranetUsers
      .filter(
        (u) =>
          u.organizationId === actor.organizationId &&
          (u.ngoRole === 'NGO_COUNTRY_DIRECTOR' || u.ngoRole === 'NGO_AUDITOR'),
      )
      .map((u) => u.id);

    const isAnonymous = body.isAnonymous !== false;
    const created: NgoComplaint = {
      id: `cmp-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `PLT-${new Date().getFullYear()}-${String(ngoState.complaints.length + 1).padStart(3, '0')}`,
      category: body.category || 'QUALITE_AIDE',
      severity: body.severity || 'MODERE',
      isAnonymous,
      // Strict privacy: never store reporter name when anonymous
      reporterLabel: isAnonymous ? 'Signalement anonyme' : actor.name,
      projectId: body.projectId,
      subject: body.subject.trim(),
      description: body.description.trim(),
      designatedHandlerIds,
      status: 'NOUVELLE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    ngoState.complaints.unshift(created);
    addAuditLog({
      actorId: isAnonymous ? 'ANONYMOUS' : actor.id,
      actorName: isAnonymous ? 'Signalement confidentiel' : actor.name,
      actorSpace: actor.space,
      action: 'NGO_COMPLAINT_FILED',
      targetType: 'NGO_COMPLAINT',
      targetId: created.id,
      targetLabel: created.reference,
      details: `${created.category} (${created.severity})`,
      severity: created.severity === 'CRITIQUE' ? 'CRITICAL' : 'WARNING',
    });
    evaluateNgoTriggers(actor.organizationId);
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/complaints/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const cmp = ngoState.complaints.find((c) => c.id === req.params.id && c.organizationId === actor.organizationId);
    if (!cmp) return res.status(404).json({ error: 'Plainte introuvable.' });
    if (!cmp.designatedHandlerIds.includes(actor.id) && ngoRole !== 'NGO_COUNTRY_DIRECTOR') {
      return res.status(403).json({ error: 'Traitement réservé aux référents désignés.' });
    }
    const body = req.body as { status?: NgoComplaint['status']; resolutionSummary?: string };
    if (body.status) cmp.status = body.status;
    if (body.resolutionSummary !== undefined) cmp.resolutionSummary = body.resolutionSummary.trim();
    cmp.updatedAt = new Date().toISOString();
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/risks', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoRiskIncident>;
    if (!body.title?.trim() || !body.zone?.trim()) {
      return res.status(400).json({ error: 'Titre et zone requis.' });
    }
    ngoState.riskIncidents.unshift({
      id: `rsk-${Date.now()}`,
      organizationId: actor.organizationId,
      reference: `${body.kind === 'INCIDENT_SECURITE' ? 'INC-SEC' : 'RSK'}-${new Date().getFullYear()}-${String(ngoState.riskIncidents.length + 1).padStart(2, '0')}`,
      kind: body.kind || 'RISQUE',
      projectId: body.projectId,
      zone: body.zone.trim(),
      title: body.title.trim(),
      probability: body.probability || 'MOYENNE',
      impact: body.impact || 'MODERE',
      mitigationPlan: body.mitigationPlan?.trim() || 'Suivi terrain en cours',
      ownerName: body.ownerName?.trim() || actor.name,
      status: 'OUVERT',
      occurredOrIdentifiedAt: new Date().toISOString().slice(0, 10),
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  app.patch('/v1/ngo/risks/:id', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const r = ngoState.riskIncidents.find((x) => x.id === req.params.id && x.organizationId === actor.organizationId);
    if (!r) return res.status(404).json({ error: 'Risque introuvable.' });
    const body = req.body as { status?: NgoRiskIncident['status'] };
    if (body.status) r.status = body.status;
    return res.json(buildScopedOverview(actor, ngoRole));
  });

  app.post('/v1/ngo/lessons', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { mutateRequired: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    const body = req.body as Partial<NgoLessonLearned>;
    if (!body.projectId || !body.title?.trim() || !body.whatWorked?.trim()) {
      return res.status(400).json({ error: 'Projet, titre et retour d’expérience requis.' });
    }
    const prj = ngoState.projects.find((p) => p.id === body.projectId);
    ngoState.lessonsLearned.unshift({
      id: `les-${Date.now()}`,
      organizationId: actor.organizationId,
      projectId: body.projectId,
      projectCode: prj?.code || 'PRJ',
      sector: body.sector?.trim() || prj?.sector || 'Programme',
      title: body.title.trim(),
      whatWorked: body.whatWorked.trim(),
      challenge: body.challenge?.trim() || '',
      recommendation: body.recommendation?.trim() || '',
      authorName: actor.name,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    return res.status(201).json(buildScopedOverview(actor, ngoRole));
  });

  // Exportable Audit Dossier (Director, RAF, Auditor)
  app.get('/v1/ngo/audit-dossier', (req: Request, res: Response) => {
    const ctx = requireNgoActor(req, res, { allowReadOnlyExternal: true });
    if (!ctx) return;
    const { actor, ngoRole } = ctx;
    if (ngoRole === 'NGO_DONOR' || ngoRole === 'NGO_PARTNER') {
      return res.status(403).json({ error: 'Dossier d’audit complet réservé à l’auditeur, RAF et Direction.' });
    }
    const orgId = actor.organizationId;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const projects = ngoState.projects.filter((p) => p.organizationId === orgId && (!projectId || p.id === projectId));
    const projectIds = new Set(projects.map((p) => p.id));
    const expenses = ngoState.expenses.filter((e) => e.organizationId === orgId && projectIds.has(e.projectId));
    const { gedDocuments } = getBridgeHelpers();

    return res.json({
      generatedAt: new Date().toISOString(),
      generatedBy: actor.name,
      organizationId: orgId,
      projects,
      budgetLines: ngoState.budgetLines.filter((b) => b.organizationId === orgId && projectIds.has(b.projectId)),
      expenses,
      missingSupportingDocs: expenses.filter((e) => e.missingSupportingDoc && !e.isReversal),
      purchases: ngoState.purchaseRequests.filter((pr) => pr.organizationId === orgId && projectIds.has(pr.projectId)),
      timesheets: ngoState.timesheets.filter((t) => t.organizationId === orgId),
      supportingGedDocs: gedDocuments.filter(
        (d) => d.organizationId === orgId && (!projectId || d.projectId === projectId),
      ),
      auditTrail: store.auditLogs.filter((l) => l.targetType.startsWith('NGO_')).slice(0, 120),
    });
  });

  registerModulePersistence('ngo', {
    getState: () => ({ ...ngoState }),
    restoreState: (data) => {
      const replaceArr = <T,>(arr: T[], incoming: unknown) => {
        if (Array.isArray(incoming)) arr.splice(0, arr.length, ...(incoming as T[]));
      };
      replaceArr(ngoState.fxRates, data.fxRates);
      replaceArr(ngoState.donors, data.donors);
      replaceArr(ngoState.projects, data.projects);
      replaceArr(ngoState.logframeNodes, data.logframeNodes);
      replaceArr(ngoState.indicators, data.indicators);
      replaceArr(ngoState.budgetLines, data.budgetLines);
      replaceArr(ngoState.deadlines, data.deadlines);
      replaceArr(ngoState.reportTemplates, data.reportTemplates);
      replaceArr(ngoState.generatedReports, data.generatedReports);
      replaceArr(ngoState.expenses, data.expenses);
      replaceArr(ngoState.purchaseRequests, data.purchaseRequests);
      replaceArr(ngoState.vehicleLogs, data.vehicleLogs);
      replaceArr(ngoState.allocations, data.allocations);
      replaceArr(ngoState.timesheets, data.timesheets);
      replaceArr(ngoState.fieldSubmissions, data.fieldSubmissions);
      replaceArr(ngoState.beneficiaries, data.beneficiaries);
      replaceArr(ngoState.stockItems, data.stockItems);
      replaceArr(ngoState.distributions, data.distributions);
      replaceArr(ngoState.partners, data.partners);
      replaceArr(ngoState.grantPipeline, data.grantPipeline);
      replaceArr(ngoState.donationCampaigns, data.donationCampaigns);
      replaceArr(ngoState.donations, data.donations);
      replaceArr(ngoState.boardMeetings, data.boardMeetings);
      replaceArr(ngoState.policies, data.policies);
      replaceArr(ngoState.complaints, data.complaints);
      replaceArr(ngoState.riskIncidents, data.riskIncidents);
      replaceArr(ngoState.lessonsLearned, data.lessonsLearned);
    },
  });
}
