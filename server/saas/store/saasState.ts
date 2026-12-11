import crypto from 'node:crypto';
import { registerModulePersistence, scheduleServerSave } from '../../persistence.js';
import { registerSaasPostgresState } from '../db/postgresSync.js';

export type OrganizationStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';
export type SubscriptionStatus = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED';
export type MemberStatus = 'ACTIVE' | 'SUSPENDED' | 'INVITED';
export type SaasAdminRole = 'SUPERADMIN' | 'SAAS_ADMIN' | 'SUPPORT_LEAD' | 'FINANCE_LEAD';

export interface SaasOrganizationRecord {
  id: string;
  slug: string;
  subdomain?: string;
  name: string;
  organizationType: 'ENTREPRISE' | 'ONG_ASSOCIATION' | 'CABINET' | 'INSTITUTION' | 'ADMINISTRATION';
  sector: string;
  ninea: string;
  city: string;
  country: string;
  logoUrl?: string;
  status: OrganizationStatus;
  trialEndsAt?: string;
  suspendedReason?: string;
  enabledModules: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SaasPermissionDef {
  code: string;
  moduleKey: string;
  action: string;
  description: string;
  isSaasOnly?: boolean;
}

export interface SaasRoleDef {
  id: string;
  organizationId: string | null; // null = global template
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissionCodes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SaasMembershipRecord {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  name: string;
  legacyRole: string;
  roleIds: string[];
  status: MemberStatus;
  title?: string;
  joinedAt: string;
  updatedAt: string;
}

export interface SaasInvitationRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  email: string;
  roleId?: string;
  roleCode: string;
  tokenHash: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  invitedByUserId: string;
  invitedByName: string;
  expiresAt: string;
  acceptedAt?: string;
  createdAt: string;
}

export interface SaasPlanRecord {
  id: string;
  code: 'STARTER' | 'BUSINESS' | 'ENTERPRISE' | 'ONG_IMPACT';
  name: string;
  description: string;
  billingPeriod: 'MONTHLY' | 'YEARLY';
  priceFcfa: number;
  priceEurCents: number;
  maxUsers: number;
  maxStorageMb: number;
  includedModules: string[];
  isActive: boolean;
}

export interface SaasSubscriptionRecord {
  id: string;
  organizationId: string;
  planId: string;
  planCode: SaasPlanRecord['code'];
  planName: string;
  status: SubscriptionStatus;
  billingCycle: 'MONTHLY' | 'YEARLY';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  seatsLimit: number;
  storageLimitMb: number;
  externalProvider?: 'STRIPE' | 'FLUTTERWAVE' | 'PAYDUNYA' | 'WAVE' | 'ORANGE_MONEY' | 'MANUAL';
  updatedAt: string;
}

export interface SaasBillingInvoiceRecord {
  id: string;
  organizationId: string;
  subscriptionId: string;
  invoiceNumber: string;
  status: 'DRAFT' | 'OPEN' | 'PAID' | 'VOID' | 'OVERDUE';
  amountFcfa: number;
  taxFcfa: number;
  totalFcfa: number;
  currency: 'XOF' | 'EUR';
  dueDate: string;
  paidAt?: string;
  provider?: string;
  createdAt: string;
}

export interface SaasDocumentMetaRecord {
  id: string;
  organizationId: string;
  ownerUserId: string;
  ownerName: string;
  title: string;
  docKind: 'DOCUMENT' | 'INVOICE' | 'QUOTE' | 'CONTRACT' | 'REPORT' | 'PV' | 'ATTACHMENT' | 'IMAGE';
  storageBucket: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  confidentiality: 'INTERNAL' | 'CONFIDENTIAL' | 'PUBLIC_LINK';
  createdAt: string;
}

export interface SaasSecurityEventRecord {
  id: string;
  organizationId?: string;
  userId?: string;
  email?: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  ipAddress?: string;
  details: string;
  createdAt: string;
}

export interface SaasFeatureFlagRecord {
  key: string;
  description: string;
  isGlobalEnabled: boolean;
  allowedOrganizationIds: string[];
  updatedAt: string;
}

export const DEFAULT_ALL_MODULES = [
  'hr',
  'employees',
  'doc_templates',
  'missions',
  'reports',
  'pv',
  'contracts',
  'workflows',
  'ged',
  'learning',
  'comms',
  'operations',
  'tasks',
  'planning',
  'crm',
  'marketing',
  'accounting',
  'events',
  'training',
  'notifications',
  'settings',
  'org_admin',
];

export const PERMISSIONS_CATALOG: SaasPermissionDef[] = [
  { code: 'clients.view', moduleKey: 'crm', action: 'view', description: 'Consulter les clients, prospects et fournisseurs' },
  { code: 'clients.manage', moduleKey: 'crm', action: 'manage', description: 'Créer et modifier les fiches clients CRM' },
  { code: 'users.view', moduleKey: 'employees', action: 'view', description: 'Consulter les membres de l’organisation' },
  { code: 'users.invite', moduleKey: 'employees', action: 'invite', description: 'Inviter de nouveaux collaborateurs par e-mail' },
  { code: 'users.manage', moduleKey: 'employees', action: 'manage', description: 'Gérer les membres et statuts de comptes' },
  { code: 'roles.manage', moduleKey: 'org_admin', action: 'manage', description: 'Créer et modifier les rôles et permissions' },
  { code: 'invoices.view', moduleKey: 'crm', action: 'view', description: 'Consulter devis, commandes et factures' },
  { code: 'invoices.create', moduleKey: 'crm', action: 'create', description: 'Créer et modifier devis et factures' },
  { code: 'invoices.validate', moduleKey: 'crm', action: 'validate', description: 'Valider et comptabiliser les factures' },
  { code: 'accounting.view', moduleKey: 'accounting', action: 'view', description: 'Consulter journaux, grand livre et états SYSCOHADA' },
  { code: 'accounting.manage', moduleKey: 'accounting', action: 'manage', description: 'Saisir écritures comptables et déclarations fiscales' },
  { code: 'hr.view', moduleKey: 'hr', action: 'view', description: 'Consulter dossiers RH, congés et pointages' },
  { code: 'hr.manage', moduleKey: 'hr', action: 'manage', description: 'Valider congés, paie et dossiers employés' },
  { code: 'documents.view', moduleKey: 'ged', action: 'view', description: 'Consulter les documents de l’organisation' },
  { code: 'documents.upload', moduleKey: 'ged', action: 'upload', description: 'Téléverser des documents dans le coffre privé' },
  { code: 'documents.manage', moduleKey: 'ged', action: 'manage', description: 'Classer et modifier les documents' },
  { code: 'documents.delete', moduleKey: 'ged', action: 'delete', description: 'Supprimer des documents archivés' },
  { code: 'contracts.view', moduleKey: 'contracts', action: 'view', description: 'Consulter contrats et PV' },
  { code: 'contracts.manage', moduleKey: 'contracts', action: 'manage', description: 'Rédiger et signer contrats et PV' },
  { code: 'reports.view', moduleKey: 'reports', action: 'view', description: 'Consulter les rapports et tableaux de bord' },
  { code: 'reports.export', moduleKey: 'reports', action: 'export', description: 'Exporter rapports et données' },
  { code: 'settings.manage', moduleKey: 'settings', action: 'manage', description: 'Gérer paramètres, marque blanche et modules' },
  { code: 'billing.view', moduleKey: 'org_admin', action: 'view', description: 'Consulter abonnement et factures SaaS' },
  { code: 'billing.manage', moduleKey: 'org_admin', action: 'manage', description: 'Modifier le plan et moyens de paiement' },
  { code: 'audit.view', moduleKey: 'org_admin', action: 'view', description: 'Consulter le journal d’audit de l’organisation' },
  { code: 'saas.tenants.manage', moduleKey: 'superadmin', action: 'manage', description: 'Administration globale des organisations SaaS', isSaasOnly: true },
  { code: 'saas.billing.manage', moduleKey: 'superadmin', action: 'manage', description: 'Gestion financière globale des abonnements SaaS', isSaasOnly: true },
  { code: 'saas.support.manage', moduleKey: 'superadmin', action: 'manage', description: 'Support technique plateforme SaaS', isSaasOnly: true },
];

const ALL_ORG_PERM_CODES = PERMISSIONS_CATALOG.filter((p) => !p.isSaasOnly).map((p) => p.code);

export interface SaasPlatformState {
  organizations: SaasOrganizationRecord[];
  roles: SaasRoleDef[];
  memberships: SaasMembershipRecord[];
  invitations: SaasInvitationRecord[];
  plans: SaasPlanRecord[];
  subscriptions: SaasSubscriptionRecord[];
  invoices: SaasBillingInvoiceRecord[];
  documents: SaasDocumentMetaRecord[];
  securityEvents: SaasSecurityEventRecord[];
  processedWebhookEvents: string[];
  featureFlags: SaasFeatureFlagRecord[];
  // Map profile userId/email -> activeOrganizationId
  userActiveOrg: Record<string, string>;
}

const nowIso = () => new Date().toISOString();

function createInitialRoles(): SaasRoleDef[] {
  const ts = '2026-01-10T09:00:00.000Z';
  return [
    {
      id: 'role-tpl-owner',
      organizationId: null,
      code: 'OWNER',
      name: 'Propriétaire d’entreprise',
      description: 'Accès complet à l’organisation, facturation SaaS, rôles et paramètres.',
      isSystem: true,
      permissionCodes: [...ALL_ORG_PERM_CODES],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-tpl-admin',
      organizationId: null,
      code: 'DIRECTION',
      name: 'Administrateur / Direction',
      description: 'Administration opérationnelle, gestion des utilisateurs, modules et validations.',
      isSystem: true,
      permissionCodes: ALL_ORG_PERM_CODES.filter((c) => c !== 'billing.manage'),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-tpl-manager',
      organizationId: null,
      code: 'MANAGER',
      name: 'Manager',
      description: 'Pilotage CRM, facturation, missions, contrats, tâches et équipes.',
      isSystem: true,
      permissionCodes: [
        'clients.view',
        'clients.manage',
        'users.view',
        'invoices.view',
        'invoices.create',
        'invoices.validate',
        'hr.view',
        'documents.view',
        'documents.upload',
        'documents.manage',
        'contracts.view',
        'contracts.manage',
        'reports.view',
        'reports.export',
      ],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-tpl-accountant',
      organizationId: null,
      code: 'ACCOUNTANT',
      name: 'Comptable SYSCOHADA',
      description: 'Comptabilité, TVA/déclarations fiscales, facturation et exports financiers.',
      isSystem: true,
      permissionCodes: [
        'clients.view',
        'invoices.view',
        'invoices.create',
        'invoices.validate',
        'accounting.view',
        'accounting.manage',
        'documents.view',
        'documents.upload',
        'reports.view',
        'reports.export',
        'billing.view',
      ],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-tpl-employee',
      organizationId: null,
      code: 'EMPLOYEE',
      name: 'Collaborateur',
      description: 'Collaboration quotidienne : tâches, planning, GED, demandes RH.',
      isSystem: true,
      permissionCodes: [
        'clients.view',
        'invoices.view',
        'documents.view',
        'documents.upload',
        'contracts.view',
        'reports.view',
      ],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-tpl-readonly',
      organizationId: null,
      code: 'READ_ONLY',
      name: 'Lecteur / Auditeur',
      description: 'Consultation en lecture seule des états, documents et journaux autorisés.',
      isSystem: true,
      permissionCodes: [
        'clients.view',
        'invoices.view',
        'accounting.view',
        'documents.view',
        'contracts.view',
        'reports.view',
        'audit.view',
      ],
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export const saasState: SaasPlatformState = {
  organizations: [],
  roles: createInitialRoles(),
  memberships: [],
  invitations: [],
  plans: [
    {
      id: 'plan-starter',
      code: 'STARTER',
      name: 'Starter PME',
      description: 'Bureau Numérique, CRM, Modèles & Factures personnalisées, GED.',
      billingPeriod: 'MONTHLY',
      priceFcfa: 49000,
      priceEurCents: 7500,
      maxUsers: 10,
      maxStorageMb: 5120,
      includedModules: ['crm', 'doc_templates', 'ged', 'tasks', 'planning', 'comms', 'notifications', 'settings'],
      isActive: true,
    },
    {
      id: 'plan-business',
      code: 'BUSINESS',
      name: 'Business Pro',
      description: 'Suite complète ERP, Comptabilité SYSCOHADA, RH/Paie, Contrats & Signatures.',
      billingPeriod: 'MONTHLY',
      priceFcfa: 149000,
      priceEurCents: 22900,
      maxUsers: 50,
      maxStorageMb: 25600,
      includedModules: [...DEFAULT_ALL_MODULES],
      isActive: true,
    },
    {
      id: 'plan-enterprise',
      code: 'ENTERPRISE',
      name: 'Enterprise Multi-Sites',
      description: 'Multi-filiales, Événementiel, Formation B2B, Webhooks & Support dédié.',
      billingPeriod: 'MONTHLY',
      priceFcfa: 299000,
      priceEurCents: 45900,
      maxUsers: 250,
      maxStorageMb: 102400,
      includedModules: [...DEFAULT_ALL_MODULES],
      isActive: true,
    },
    {
      id: 'plan-ong',
      code: 'ONG_IMPACT',
      name: 'ONG & Bailleurs Impact',
      description: 'Projets humanitaires, Bailleurs, Terrain, Conformité & Redevabilité.',
      billingPeriod: 'MONTHLY',
      priceFcfa: 125000,
      priceEurCents: 19000,
      maxUsers: 100,
      maxStorageMb: 51200,
      includedModules: [...DEFAULT_ALL_MODULES, 'pack_ngo'],
      isActive: true,
    },
  ],
  subscriptions: [],
  invoices: [],
  documents: [],
  securityEvents: [],
  processedWebhookEvents: [],
  featureFlags: [
    {
      key: 'supabase_storage_documents',
      description: 'Stockage privé multi-tenant sur Supabase Storage',
      isGlobalEnabled: true,
      allowedOrganizationIds: [],
      updatedAt: '2026-01-10T09:00:00.000Z',
    },
    {
      key: 'dynamic_rbac_matrix',
      description: 'Matrice dynamique des rôles et permissions par entreprise',
      isGlobalEnabled: true,
      allowedOrganizationIds: [],
      updatedAt: '2026-01-10T09:00:00.000Z',
    },
    {
      key: 'billing_webhooks',
      description: 'Webhooks paiement idempotents Stripe / Flutterwave / PayDunya',
      isGlobalEnabled: true,
      allowedOrganizationIds: [],
      updatedAt: '2026-01-10T09:00:00.000Z',
    },
  ],
  userActiveOrg: {},
};

registerSaasPostgresState(saasState);

registerModulePersistence('saasPlatform', {
  getState: () => saasState as unknown as Record<string, unknown>,
  restoreState: (raw: Record<string, unknown>) => {
    if (!raw || typeof raw !== 'object') return;
    const data = raw as Partial<SaasPlatformState>;
    if (Array.isArray(data.organizations) && data.organizations.length > 0) {
      saasState.organizations.splice(0, saasState.organizations.length, ...data.organizations);
    }
    if (Array.isArray(data.roles) && data.roles.length > 0) {
      saasState.roles.splice(0, saasState.roles.length, ...data.roles);
    }
    if (Array.isArray(data.memberships) && data.memberships.length > 0) {
      saasState.memberships.splice(0, saasState.memberships.length, ...data.memberships);
    }
    if (Array.isArray(data.invitations)) {
      saasState.invitations.splice(0, saasState.invitations.length, ...data.invitations);
    }
    if (Array.isArray(data.plans) && data.plans.length > 0) {
      saasState.plans.splice(0, saasState.plans.length, ...data.plans);
    }
    if (Array.isArray(data.subscriptions) && data.subscriptions.length > 0) {
      saasState.subscriptions.splice(0, saasState.subscriptions.length, ...data.subscriptions);
    }
    if (Array.isArray(data.invoices)) {
      saasState.invoices.splice(0, saasState.invoices.length, ...data.invoices);
    }
    if (Array.isArray(data.documents)) {
      saasState.documents.splice(0, saasState.documents.length, ...data.documents);
    }
    if (Array.isArray(data.securityEvents)) {
      saasState.securityEvents.splice(0, saasState.securityEvents.length, ...data.securityEvents);
    }
    if (Array.isArray(data.processedWebhookEvents)) {
      saasState.processedWebhookEvents.splice(
        0,
        saasState.processedWebhookEvents.length,
        ...data.processedWebhookEvents,
      );
    }
    if (Array.isArray(data.featureFlags) && data.featureFlags.length > 0) {
      saasState.featureFlags.splice(0, saasState.featureFlags.length, ...data.featureFlags);
    }
    if (data.userActiveOrg && typeof data.userActiveOrg === 'object') {
      Object.assign(saasState.userActiveOrg, data.userActiveOrg);
    }
  },
});

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function findOrganization(orgIdOrSlug: string): SaasOrganizationRecord | undefined {
  const clean = orgIdOrSlug.trim().toLowerCase();
  return saasState.organizations.find(
    (o) => o.id.toLowerCase() === clean || o.slug.toLowerCase() === clean,
  );
}

export function listRolesForOrganization(organizationId: string): SaasRoleDef[] {
  return saasState.roles.filter(
    (r) => r.organizationId === null || r.organizationId === organizationId,
  );
}

export function findMembership(
  organizationId: string,
  userId?: string,
  email?: string,
): SaasMembershipRecord | undefined {
  const cleanEmail = email?.trim().toLowerCase();
  return saasState.memberships.find(
    (m) =>
      m.organizationId === organizationId &&
      ((userId && m.userId === userId) || (cleanEmail && m.email.toLowerCase() === cleanEmail)),
  );
}

export function listMembershipsForActor(userId?: string, email?: string): SaasMembershipRecord[] {
  const cleanEmail = email?.trim().toLowerCase();
  return saasState.memberships.filter(
    (m) =>
      m.status === 'ACTIVE' &&
      ((userId && m.userId === userId) || (cleanEmail && m.email.toLowerCase() === cleanEmail)),
  );
}

export function ensureDefaultOrganizationAndMembership(params: {
  userId: string;
  email: string;
  name: string;
  organizationId: string;
  organizationName: string;
  roleCode: string;
  title?: string;
}): { organization: SaasOrganizationRecord; membership: SaasMembershipRecord } {
  let org = findOrganization(params.organizationId);
  const ts = nowIso();
  if (!org) {
    const cleanSlug =
      params.organizationId
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `org-${Date.now()}`;
    org = {
      id: params.organizationId,
      slug: cleanSlug,
      name: params.organizationName || params.organizationId,
      organizationType: 'ENTREPRISE',
      sector: 'Entreprise',
      ninea: 'EN COURS',
      city: 'Dakar',
      country: 'Sénégal',
      status: 'ACTIVE',
      enabledModules: [...DEFAULT_ALL_MODULES],
      createdAt: ts,
      updatedAt: ts,
    };
    saasState.organizations.push(org);
    const starterPlan = saasState.plans.find((p) => p.code === 'BUSINESS') || saasState.plans[0];
    if (starterPlan) {
      saasState.subscriptions.push({
        id: `sub-${crypto.randomUUID()}`,
        organizationId: org.id,
        planId: starterPlan.id,
        planCode: starterPlan.code,
        planName: starterPlan.name,
        status: 'TRIALING',
        billingCycle: 'MONTHLY',
        currentPeriodStart: ts,
        currentPeriodEnd: new Date(Date.now() + 30 * 86400_000).toISOString(),
        trialEndsAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
        seatsLimit: starterPlan.maxUsers,
        storageLimitMb: starterPlan.maxStorageMb,
        updatedAt: ts,
      });
    }
  }

  let membership = findMembership(org.id, params.userId, params.email);
  if (!membership) {
    const normalizedRole = mapLegacyRoleToRoleCode(params.roleCode);
    const roleMatch = listRolesForOrganization(org.id).find((r) => r.code === normalizedRole);
    membership = {
      id: `mem-${crypto.randomUUID()}`,
      organizationId: org.id,
      userId: params.userId,
      email: params.email.toLowerCase(),
      name: params.name,
      legacyRole: params.roleCode,
      roleIds: roleMatch ? [roleMatch.id] : ['role-tpl-employee'],
      status: 'ACTIVE',
      title: params.title,
      joinedAt: ts,
      updatedAt: ts,
    };
    saasState.memberships.push(membership);
  }
  scheduleServerSave();
  return { organization: org, membership };
}

export function mapLegacyRoleToRoleCode(role: string): string {
  const upper = (role || '').toUpperCase();
  if (upper === 'OWNER' || upper === 'ORG_OWNER') return 'OWNER';
  if (upper === 'DIRECTION' || upper === 'ADMIN' || upper === 'ORG_ADMIN') return 'DIRECTION';
  if (upper === 'MANAGER') return 'MANAGER';
  if (upper === 'ACCOUNTANT') return 'ACCOUNTANT';
  if (upper === 'READ_ONLY' || upper === 'READER') return 'READ_ONLY';
  return 'EMPLOYEE';
}

export function computeEffectivePermissions(
  organizationId: string,
  membership: SaasMembershipRecord | undefined,
  isSaasAdmin: boolean,
): string[] {
  if (isSaasAdmin) {
    return PERMISSIONS_CATALOG.map((p) => p.code);
  }
  if (!membership || membership.status !== 'ACTIVE') {
    return [];
  }
  const perms = new Set<string>();
  const availableRoles = listRolesForOrganization(organizationId);
  for (const rId of membership.roleIds) {
    const role = availableRoles.find((r) => r.id === rId);
    if (role) {
      role.permissionCodes.forEach((p) => perms.add(p));
    }
  }
  if (perms.size === 0) {
    const mappedCode = mapLegacyRoleToRoleCode(membership.legacyRole);
    const fallbackRole = availableRoles.find((r) => r.code === mappedCode);
    if (fallbackRole) {
      fallbackRole.permissionCodes.forEach((p) => perms.add(p));
    }
  }
  return Array.from(perms);
}

export function recordSecurityEvent(event: Omit<SaasSecurityEventRecord, 'id' | 'createdAt'>): void {
  saasState.securityEvents.unshift({
    id: `sec-${crypto.randomUUID()}`,
    createdAt: nowIso(),
    ...event,
  });
  if (saasState.securityEvents.length > 500) {
    saasState.securityEvents.length = 500;
  }
  scheduleServerSave();
}
