import type { Express, Request, Response } from 'express';
import type {
  ActiveSessionSummary,
  AuthSpace,
  NgoRoleCode,
  NotificationPreferences,
  PlatformAuditLog,
  SettingsAccessModuleItem,
  SettingsAccentPreset,
  SettingsBorderRadiusStyle,
  SettingsCardBorderStyle,
  SettingsCurrencyDisplay,
  SettingsDateFormat,
  SettingsFontScale,
  SettingsOverviewPayload,
  SettingsProfileSummary,
  SettingsThemePreference,
  SettingsUserAccountSummary,
  UserAccessOverride,
  UserAccountStatus,
  UserSettingsPreferences,
} from '../src/types.js';
import { getCahierCollections, getCahierNgoBridge } from './cahierModules.js';
import {
  hashPasswordSecure,
  store,
  verifyStoredPassword,
  type AccountingUser,
  type ClientUser,
  type InstructorUser,
  type IntranetUser,
  type LearnerUser,
  type ProviderUser,
  type SuperadminUser,
} from './db.js';
import { flushPersistenceToPostgres, registerModulePersistence, scheduleServerSave } from './persistence.js';
import { syncUserToSupabaseAuth } from './saas/db/postgresSync.js';
import { ensureDefaultOrganizationAndMembership } from './saas/store/saasState.js';

export interface SettingsActor {
  id: string;
  space: AuthSpace;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface SessionSnapshotEntry {
  token: string;
  userId: string;
  createdAt: number;
}

export interface RegisterSettingsDeps {
  getActiveActor: (req: Request) => SettingsActor | null;
  getCurrentRequestToken: (req: Request, space: AuthSpace) => string | null;
  listSessionsForUser: (space: AuthSpace, userId: string) => SessionSnapshotEntry[];
  revokeSessionByToken: (space: AuthSpace, token: string) => boolean;
  revokeUserSessions: (space: AuthSpace, userId: string) => number;
  syncEmployeeAvatar: (userId: string, email: string | undefined, avatarUrl?: string) => void;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: AuthSpace;
    action: string;
    targetType: PlatformAuditLog['targetType'];
    targetId?: string;
    targetLabel?: string;
    details: string;
    severity: PlatformAuditLog['severity'];
  }) => void;
}

const ACCESS_CATALOG: SettingsAccessModuleItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', group: 'Général', description: 'Vue d’ensemble, KPIs et raccourcis' },
  { id: 'settings', label: 'Paramètres & Accès', group: 'Général', description: 'Profil, sécurité, notifications et droits' },
  { id: 'intranet', label: 'Teams & Équipes', group: 'Quotidien & Équipes', description: 'Messagerie interne, canaux et appels' },
  { id: 'tasks', label: 'Tâches & Kanban', group: 'Quotidien & Équipes', description: 'Suivi opérationnel des tâches', isOrgModule: true },
  { id: 'planning', label: 'Planning unifié', group: 'Quotidien & Équipes', description: 'Agenda, réunions et disponibilités', isOrgModule: true },
  { id: 'missions', label: 'Ordres de Mission', group: 'Quotidien & Équipes', description: 'Déplacements et notes de frais', isOrgModule: true },
  { id: 'reports', label: 'Rapports Mission & Travail', group: 'Quotidien & Équipes', description: 'Comptes rendus et exports PDF', isOrgModule: true },
  { id: 'pv', label: 'Rédacteur de PV', group: 'Quotidien & Équipes', description: 'Procès-verbaux et signatures', isOrgModule: true },
  { id: 'contracts', label: 'Rédacteur de Contrat', group: 'Quotidien & Équipes', description: 'Contrats, conventions et SignatureAPI', isOrgModule: true },
  { id: 'notifications', label: 'Centre de Notifications', group: 'Quotidien & Équipes', description: 'Alertes in-app, e-mail et SMS' },
  { id: 'employees', label: 'Gestion des Employés', group: 'RH & Documents', description: 'Dossiers SIRH et contrats collaborateurs' },
  { id: 'hr', label: 'RH, Congés & Pointage', group: 'RH & Documents', description: 'Congés Sénégal, pointage QR et paie', isOrgModule: true },
  { id: 'workflows', label: 'Demandes & Validations', group: 'RH & Documents', description: 'Circuits d’approbation multi-niveaux', isOrgModule: true },
  { id: 'ged', label: 'GED & Documents', group: 'RH & Documents', description: 'Coffre-fort documentaire et partage', isOrgModule: true },
  { id: 'doc_templates', label: 'Modèles & Factures', group: 'RH & Documents', description: 'Personnalisation factures, devis, rapports, logo et infos entreprise', isOrgModule: true },
  { id: 'learning', label: 'Documentation & Apprentissage', group: 'RH & Documents', description: 'Base documentaire et guides', isOrgModule: true },
  { id: 'comms', label: 'Notes & Annuaire', group: 'RH & Documents', description: 'Notes de service, sondages et annuaire', isOrgModule: true },
  { id: 'operations', label: 'Courrier & Ressources', group: 'RH & Documents', description: 'Courrier entrant/sortant et salles', isOrgModule: true },
  { id: 'crm', label: 'CRM & Campagnes', group: 'Activités & Portails', description: 'Contacts, devis, factures et relances', isOrgModule: true },
  { id: 'marketing', label: 'Marketing & Retargeting', group: 'Activités & Portails', description: 'Campagnes et suivi conversion', isOrgModule: true },
  { id: 'accounting', label: 'Comptabilité SYSCOHADA', group: 'Activités & Portails', description: 'Journaux, grand livre et états financiers', isOrgModule: true },
  { id: 'events', label: 'Portail Organisateur', group: 'Activités & Portails', description: 'Événements et prestataires', isOrgModule: true },
  { id: 'training', label: 'Responsable Formation', group: 'Activités & Portails', description: 'Catalogue formations et cohortes', isOrgModule: true },
  { id: 'org_admin', label: 'Admin Org & Marque', group: 'Administration', description: 'Identité visuelle, unités et clés API' },
  { id: 'ngo_projects', label: 'ONG · Projets & Cadre logique', group: 'Pack ONG', description: 'Gestion projets et livrables', isOrgModule: true },
  { id: 'ngo_finance', label: 'ONG · Dépenses & Devises', group: 'Pack ONG', description: 'Budgets bailleurs et achats' },
  { id: 'ngo_reports', label: 'ONG · Rapports Bailleurs', group: 'Pack ONG', description: 'Échéancier et reporting' },
  { id: 'ngo_field', label: 'ONG · Terrain & Bénéficiaires', group: 'Pack ONG', description: 'Distributions QR et suivi terrain' },
  { id: 'ngo_partners', label: 'ONG · Partenaires', group: 'Pack ONG', description: 'Conventions et sous-bénéficiaires' },
  { id: 'ngo_fundraising', label: 'ONG · Collecte & Dons', group: 'Pack ONG', description: 'Bailleurs et campagnes de dons' },
  { id: 'ngo_governance', label: 'ONG · Gouvernance & Audit', group: 'Pack ONG', description: 'Chartes, plaintes et conformité' },
  { id: 'ngo_portal', label: 'ONG · Portail Bailleur', group: 'Pack ONG', description: 'Consultation bailleur/auditeur' },
];

const VALID_ACCESS_IDS = new Set<string>([
  ...ACCESS_CATALOG.map((item) => item.id),
  'learner',
  'instructor',
  'provider',
  'client',
  'superadmin',
  'tenants',
]);

const userPrefsByKey = new Map<string, UserSettingsPreferences>();
const userAccessOverridesByKey = new Map<string, UserAccessOverride>();

function prefKey(space: AuthSpace, userId: string): string {
  return `${space}:${userId}`;
}

export function getUserAccessOverride(space: AuthSpace, userId: string): {
  accessMode: 'ROLE_DEFAULT' | 'CUSTOM';
  customAllowedSections?: string[];
} {
  const existing = userAccessOverridesByKey.get(prefKey(space, userId));
  if (!existing || existing.mode !== 'CUSTOM') {
    return { accessMode: 'ROLE_DEFAULT' };
  }
  const targetIntranetUser =
    space === 'intranet' ? store.intranetUsers.find((u) => u.id === userId) : undefined;
  const isIntranetOwner = targetIntranetUser?.role === 'OWNER';
  const merged = Array.from(new Set([...existing.customSections, 'settings'])).filter(
    (s) => !(isIntranetOwner && (s === 'events' || s === 'training')),
  );
  return {
    accessMode: 'CUSTOM',
    customAllowedSections: merged,
  };
}

function createDefaultUserPrefs(space: AuthSpace, userId: string): UserSettingsPreferences {
  return {
    userId,
    locale: 'fr-SN',
    timezone: 'Africa/Dakar',
    themeMode: 'light',
    compactDensity: false,
    defaultLandingSection: space === 'client' ? 'client' : 'dashboard',
    twoFactorEnabled: false,
    loginAlertsEnabled: true,
    sessionTimeoutMinutes: 480,
    hidePersonalPhone: false,
    accentPreset: 'org_default',
    customAccentHex: '#ec7d43',
    fontScale: 'normal',
    borderRadiusStyle: 'balanced',
    cardBorderStyle: 'copper',
    sidebarCollapsedDefault: false,
    showWelcomeBanner: true,
    reducedMotion: false,
    highContrastText: false,
    dateFormat: 'DD/MM/YYYY',
    currencyDisplay: 'FCFA',
    weekStartsOn: 'monday',
    keyboardShortcutsEnabled: true,
    soundAlertsEnabled: true,
    emailSignature: '',
    handwrittenSignatureUrl: undefined,
    defaultExportFormat: 'PDF',
    autoSaveDraftsSeconds: 30,
    updatedAt: new Date().toISOString(),
  };
}

function getOrInitUserPrefs(space: AuthSpace, userId: string): UserSettingsPreferences {
  const key = prefKey(space, userId);
  const existing = userPrefsByKey.get(key);
  if (existing) {
    return {
      ...createDefaultUserPrefs(space, userId),
      ...existing,
    };
  }
  const created = createDefaultUserPrefs(space, userId);
  userPrefsByKey.set(key, created);
  return created;
}

function sanitizeImageOrAvatar(input: unknown): { valid: boolean; value?: string; clear?: boolean } {
  if (input === null || input === '') return { valid: true, clear: true };
  if (typeof input !== 'string') return { valid: false };
  const trimmed = input.trim();
  if (!trimmed) return { valid: true, clear: true };
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) {
    return { valid: true, value: trimmed };
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) && trimmed.length <= 7_000_000) {
    return { valid: true, value: trimmed };
  }
  if (/^https:\/\/[^\s]+$/i.test(trimmed) && trimmed.length <= 512) {
    return { valid: true, value: trimmed };
  }
  return { valid: false };
}

function maskTokenPrefix(token: string): string {
  if (token.length <= 12) return 'tok_••••••••';
  return `tok_${token.slice(0, 6)}••••${token.slice(-4)}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

type MutableSpaceRecord =
  | { space: 'intranet'; user: IntranetUser }
  | { space: 'accounting'; user: AccountingUser }
  | { space: 'learner'; user: LearnerUser }
  | { space: 'instructor'; user: InstructorUser }
  | { space: 'provider'; user: ProviderUser }
  | { space: 'client'; user: ClientUser }
  | { space: 'superadmin'; user: SuperadminUser };

function findUserInSpace(space: AuthSpace, userId: string): MutableSpaceRecord | null {
  switch (space) {
    case 'intranet': {
      const user = store.intranetUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'accounting': {
      const user = store.accountingUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'learner': {
      const user = store.learnerUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'instructor': {
      const user = store.instructorUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'provider': {
      const user = store.providerUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'client': {
      const user = store.clientUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
    case 'superadmin': {
      const user = store.superadminUsers.find((u) => u.id === userId);
      return user ? { space, user } : null;
    }
  }
}

function findUserByIdAcrossSpaces(userId: string, preferredSpace?: AuthSpace): MutableSpaceRecord | null {
  if (preferredSpace) {
    const exact = findUserInSpace(preferredSpace, userId);
    if (exact) return exact;
  }
  const spaces: AuthSpace[] = ['intranet', 'accounting', 'learner', 'instructor', 'provider', 'client', 'superadmin'];
  for (const sp of spaces) {
    const match = findUserInSpace(sp, userId);
    if (match) return match;
  }
  return null;
}

function getActorNgoRole(actor: SettingsActor): NgoRoleCode | undefined {
  if (actor.space !== 'intranet') return undefined;
  return store.intranetUsers.find((u) => u.id === actor.id)?.ngoRole;
}

function canActorManageAccess(actor: SettingsActor): boolean {
  if (actor.space === 'superadmin') return actor.role === 'SUPERADMIN' || actor.role === 'SECURITY_ADMIN';
  if (actor.space === 'intranet') {
    if (actor.role === 'OWNER' || actor.role === 'DIRECTION') return true;
    const ngoRole = getActorNgoRole(actor);
    return ngoRole === 'NGO_COUNTRY_DIRECTOR';
  }
  return false;
}

function canActorManageOrgModules(actor: SettingsActor): boolean {
  if (actor.space === 'superadmin') return actor.role === 'SUPERADMIN';
  if (actor.space === 'intranet') {
    return actor.role === 'OWNER' || actor.role === 'DIRECTION' || getActorNgoRole(actor) === 'NGO_COUNTRY_DIRECTOR';
  }
  return false;
}

function isTargetInAdminScope(actor: SettingsActor, rec: MutableSpaceRecord): boolean {
  if (actor.space === 'superadmin') return true;
  if (actor.space !== 'intranet' || !canActorManageAccess(actor)) return false;
  if (rec.space === 'superadmin') return false;
  if (rec.space === 'intranet') {
    return rec.user.organizationId === actor.organizationId;
  }
  if (rec.space === 'accounting' && actor.role === 'OWNER') {
    return rec.user.organizationId === actor.organizationId;
  }
  return false;
}

function formatUserOrgAndRole(rec: MutableSpaceRecord): {
  organizationId: string;
  organizationName: string;
  role: string;
  ngoRole?: NgoRoleCode;
  jobTitle: string;
  phone: string;
  department: string;
  site: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
} {
  const { hrProfiles } = getCahierCollections();
  const hr = hrProfiles.find(
    (p) => p.userId === rec.user.id || p.email.toLowerCase() === rec.user.email.toLowerCase(),
  );

  switch (rec.space) {
    case 'intranet':
      return {
        organizationId: rec.user.organizationId,
        organizationName: rec.user.organizationName,
        role: rec.user.role,
        ngoRole: rec.user.ngoRole,
        jobTitle: hr?.jobTitle || rec.user.title || rec.user.role,
        phone: hr?.phone || '+221 77 000 00 00',
        department: hr?.department || 'Général',
        site: hr?.site || 'Dakar Plateau',
        avatarUrl: rec.user.avatarUrl || hr?.avatarUrl,
      };
    case 'accounting':
      return {
        organizationId: rec.user.organizationId,
        organizationName: rec.user.organizationName,
        role: rec.user.role,
        jobTitle:
          hr?.jobTitle ||
          (rec.user.role === 'ACCOUNTANT'
            ? 'Chef Comptable / DAF'
            : rec.user.role === 'OWNER'
            ? 'Propriétaire SYSCOHADA'
            : 'Audit Externe (Lecture seule)'),
        phone: hr?.phone || '+221 77 000 00 00',
        department: hr?.department || 'Finance & Comptabilité',
        site: hr?.site || 'Dakar Plateau',
        avatarUrl: rec.user.avatarUrl || hr?.avatarUrl,
      };
    case 'learner':
      return {
        organizationId: rec.user.companyName,
        organizationName: rec.user.companyName,
        role: 'LEARNER',
        jobTitle: rec.user.jobTitle || 'Apprenant B2B',
        phone: hr?.phone || '',
        department: 'Formation continue',
        site: 'En ligne / Dakar',
        avatarUrl: rec.user.avatarUrl || hr?.avatarUrl,
      };
    case 'instructor':
      return {
        organizationId: rec.user.city,
        organizationName: `Formateur · ${rec.user.city}`,
        role: 'INSTRUCTOR',
        jobTitle: rec.user.specialty || 'Formateur Certifié',
        phone: hr?.phone || '',
        department: 'Pédagogie & Interventions',
        site: rec.user.city,
        avatarUrl: rec.user.avatarUrl,
      };
    case 'provider':
      return {
        organizationId: rec.user.companyName,
        organizationName: rec.user.companyName,
        role: 'PROVIDER',
        jobTitle: rec.user.roleTitle || 'Prestataire Événementiel',
        phone: hr?.phone || '',
        department: 'Prestations externes',
        site: rec.user.city,
        avatarUrl: rec.user.avatarUrl,
        companyLogoUrl: rec.user.companyLogoUrl,
      };
    case 'client':
      return {
        organizationId: rec.user.companyName,
        organizationName: rec.user.companyName,
        role: 'CLIENT',
        jobTitle: 'Contact Client',
        phone: rec.user.phone || '',
        department: 'Portail Client',
        site: 'Sénégal',
        avatarUrl: rec.user.avatarUrl,
      };
    case 'superadmin':
      return {
        organizationId: 'tpd-superadmin',
        organizationName: 'Administration Plateforme',
        role: rec.user.role,
        jobTitle: rec.user.title || rec.user.role,
        phone: '+221 33 800 00 00',
        department: 'Gouvernance Plateforme',
        site: 'Diamniadio',
        avatarUrl: rec.user.avatarUrl,
      };
  }
}

export function registerSettingsModule(app: Express, deps: RegisterSettingsDeps): void {
  function buildOverview(req: Request, actor: SettingsActor): SettingsOverviewPayload {
    const selfRec = findUserInSpace(actor.space, actor.id);
    const meta = selfRec
      ? formatUserOrgAndRole(selfRec)
      : {
          organizationId: actor.organizationId,
          organizationName: actor.organizationName,
          role: actor.role,
          ngoRole: undefined,
          jobTitle: actor.role,
          phone: '',
          department: 'Général',
          site: 'Dakar',
          avatarUrl: undefined,
          companyLogoUrl: undefined,
        };

    const { tenantsList, getOrInitTheme, getOrInitNotificationPrefs } = getCahierNgoBridge();
    const { orgTokens, orgWebhooks } = getCahierCollections();

    const orgTheme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const tenant = tenantsList.find((t) => t.id === actor.organizationId);
    const orgType = tenant?.organizationType || orgTheme.organizationType;

    const currentToken = deps.getCurrentRequestToken(req, actor.space);
    const activeSessions: ActiveSessionSummary[] = deps
      .listSessionsForUser(actor.space, actor.id)
      .map((s) => ({
        sessionIdPrefix: maskTokenPrefix(s.token),
        space: actor.space,
        createdAt: new Date(s.createdAt).toISOString(),
        isCurrent: Boolean(currentToken && s.token === currentToken),
        label:
          currentToken && s.token === currentToken
            ? 'Session active sur cet appareil'
            : 'Session navigateur connectée',
      }))
      .sort((a, b) => (a.isCurrent === b.isCurrent ? b.createdAt.localeCompare(a.createdAt) : a.isCurrent ? -1 : 1));

    const prefs = getOrInitUserPrefs(actor.space, actor.id);
    const notifPrefs: NotificationPreferences = getOrInitNotificationPrefs(actor.id);
    const override = getUserAccessOverride(actor.space, actor.id);

    const canManageAccess = canActorManageAccess(actor);
    const canManageOrgModules = canActorManageOrgModules(actor);

    const managedRecords: MutableSpaceRecord[] = [];
    if (canManageAccess) {
      if (actor.space === 'superadmin') {
        store.intranetUsers.forEach((u) => managedRecords.push({ space: 'intranet', user: u }));
        store.accountingUsers.forEach((u) => managedRecords.push({ space: 'accounting', user: u }));
        store.learnerUsers.forEach((u) => managedRecords.push({ space: 'learner', user: u }));
        store.instructorUsers.forEach((u) => managedRecords.push({ space: 'instructor', user: u }));
        store.providerUsers.forEach((u) => managedRecords.push({ space: 'provider', user: u }));
        store.clientUsers.forEach((u) => managedRecords.push({ space: 'client', user: u }));
        store.superadminUsers.forEach((u) => managedRecords.push({ space: 'superadmin', user: u }));
      } else {
        store.intranetUsers
          .filter((u) => u.organizationId === actor.organizationId)
          .forEach((u) => managedRecords.push({ space: 'intranet', user: u }));
        if (actor.role === 'OWNER') {
          store.accountingUsers
            .filter((u) => u.organizationId === actor.organizationId)
            .forEach((u) => managedRecords.push({ space: 'accounting', user: u }));
        }
      }
    }

    const orgUsers: SettingsUserAccountSummary[] = managedRecords.map((rec) => {
      const m = formatUserOrgAndRole(rec);
      const ov = getUserAccessOverride(rec.space, rec.user.id);
      return {
        userId: rec.user.id,
        space: rec.space,
        name: rec.user.name,
        email: rec.user.email,
        phone: m.phone || undefined,
        role: m.role,
        ngoRole: m.ngoRole,
        jobTitle: m.jobTitle,
        department: m.department,
        site: m.site,
        organizationId: m.organizationId,
        organizationName: m.organizationName,
        status: rec.user.status ?? 'ACTIVE',
        avatarUrl: m.avatarUrl,
        lastLoginAt: rec.user.lastLoginAt,
        activeSessionsCount: deps.listSessionsForUser(rec.space, rec.user.id).length,
        accessMode: ov.accessMode,
        customSections: ov.customAllowedSections ?? [],
      };
    });

    const recentSecurityEvents = store.auditLogs
      .filter((log) => {
        if (canManageAccess) {
          if (actor.space === 'superadmin') return true;
          const orgEmails = new Set(orgUsers.map((u) => u.email.toLowerCase()));
          const orgIds = new Set(orgUsers.map((u) => u.userId));
          return (
            orgIds.has(log.actorId) ||
            (log.targetId ? orgIds.has(log.targetId) : false) ||
            (log.targetLabel ? Array.from(orgEmails).some((em) => log.targetLabel?.toLowerCase().includes(em)) : false)
          );
        }
        return log.actorId === actor.id || log.targetId === actor.id;
      })
      .slice(0, 15);

    const profile: SettingsProfileSummary = {
      userId: actor.id,
      space: actor.space,
      name: selfRec?.user.name || actor.name,
      email: selfRec?.user.email || actor.email,
      phone: meta.phone,
      jobTitle: meta.jobTitle,
      department: meta.department,
      site: meta.site,
      role: meta.role,
      ngoRole: meta.ngoRole,
      organizationId: meta.organizationId,
      organizationName: meta.organizationName,
      organizationType: orgType,
      avatarUrl: meta.avatarUrl,
      companyLogoUrl: meta.companyLogoUrl || tenant?.logoUrl || orgTheme.logoUrl,
      status: selfRec?.user.status ?? 'ACTIVE',
      lastLoginAt: selfRec?.user.lastLoginAt,
      createdAt: selfRec?.user.createdAt,
      hasGoogleSsoLinked: Boolean(selfRec?.user.email),
    };

    const externalSignatureConfigured = Boolean(
      process.env.SIGNATUREAPI_API_KEY?.trim() ||
        process.env.SIGNATUREAPI_KEY?.trim() ||
        process.env.SIGNATURE_API_KEY?.trim(),
    );
    const signatureConfigured = true;
    const normalizedNotifPrefs: NotificationPreferences = {
      notifyHrLeaves: true,
      notifyWorkflows: true,
      notifyContracts: true,
      notifyMissions: true,
      notifyChatMentions: true,
      ...notifPrefs,
    };

    return {
      profile,
      preferences: prefs,
      notificationPreferences: normalizedNotifPrefs,
      activeSessions,
      effectiveAccessMode: override.accessMode,
      effectiveCustomSections: override.customAllowedSections ?? [],
      accessCatalog: ACCESS_CATALOG,
      canManageAccess,
      canManageOrgModules,
      canManageWhiteLabel: canManageOrgModules,
      whiteLabel: orgTheme,
      orgEnabledModules: [...orgTheme.enabledModules],
      orgUsers,
      recentSecurityEvents,
      integrations: {
        signatureApiConfigured: signatureConfigured,
        signatureApiMode: externalSignatureConfigured
          ? 'SignatureAPI configuré'
          : 'Parapheur interne actif',
        activeApiTokensCount: orgTokens.filter((t) => !t.revoked).length,
        activeWebhooksCount: orgWebhooks.filter((w) => w.active).length,
      },
    };
  }

  // 1. Overview
  app.get('/api/settings/overview', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    return res.json(buildOverview(req, actor));
  });

  // 2. Self Profile Update
  app.patch('/api/settings/profile', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const rec = findUserInSpace(actor.space, actor.id);
    if (!rec) return res.status(404).json({ error: 'Compte utilisateur introuvable.' });

    const body = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      jobTitle?: string;
      department?: string;
      site?: string;
      avatarUrl?: string | null;
    };

    if (body.name !== undefined) {
      const cleanName = body.name.trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ error: 'Le nom complet doit contenir au moins 2 caractères.' });
      }
      rec.user.name = cleanName;
    }

    if (body.email !== undefined) {
      const cleanEmail = body.email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        return res.status(400).json({ error: 'Adresse e-mail invalide.' });
      }
      const conflict = (() => {
        switch (rec.space) {
          case 'intranet':
            return store.intranetUsers.some(
              (u) => u.id !== rec.user.id && u.organizationId === rec.user.organizationId && u.email.toLowerCase() === cleanEmail,
            );
          case 'accounting':
            return store.accountingUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
          case 'learner':
            return store.learnerUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
          case 'instructor':
            return store.instructorUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
          case 'provider':
            return store.providerUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
          case 'client':
            return store.clientUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
          case 'superadmin':
            return store.superadminUsers.some((u) => u.id !== rec.user.id && u.email.toLowerCase() === cleanEmail);
        }
      })();
      if (conflict) {
        return res.status(409).json({ error: 'Cette adresse e-mail est déjà utilisée par un autre compte.' });
      }
      rec.user.email = cleanEmail;
    }

    if (body.avatarUrl !== undefined) {
      const imgCheck = sanitizeImageOrAvatar(body.avatarUrl);
      if (!imgCheck.valid) {
        return res.status(400).json({ error: 'Format d’avatar invalide (PNG, JPG ou WebP requis).' });
      }
      rec.user.avatarUrl = imgCheck.clear ? undefined : imgCheck.value;
      deps.syncEmployeeAvatar(rec.user.id, rec.user.email, rec.user.avatarUrl);
    }

    if (body.jobTitle !== undefined) {
      const cleanTitle = body.jobTitle.trim();
      if (cleanTitle) {
        if (rec.space === 'intranet') rec.user.title = cleanTitle;
        else if (rec.space === 'learner') rec.user.jobTitle = cleanTitle;
        else if (rec.space === 'instructor') rec.user.specialty = cleanTitle;
        else if (rec.space === 'provider') rec.user.roleTitle = cleanTitle;
        else if (rec.space === 'superadmin') rec.user.title = cleanTitle;
      }
    }

    if (rec.space === 'client' && body.phone !== undefined) {
      rec.user.phone = body.phone.trim();
    }

    if (rec.space === 'instructor') {
      if (body.site?.trim()) rec.user.city = body.site.trim();
      store.instructorCourses.forEach((c) => {
        if (c.instructorId === rec.user.id) {
          c.instructorName = rec.user.name;
          c.instructorAvatarUrl = rec.user.avatarUrl;
        }
      });
    }
    if (rec.space === 'provider') {
      if (body.site?.trim()) rec.user.city = body.site.trim();
      store.providerOffers.forEach((o) => {
        if (o.providerId === rec.user.id) {
          o.providerName = rec.user.name;
          o.providerAvatarUrl = rec.user.avatarUrl;
        }
      });
    }

    // Sync HR profile & active sessions metadata
    const { hrProfiles } = getCahierCollections();
    const hrMatch = hrProfiles.find((p) => p.userId === rec.user.id);
    if (hrMatch) {
      hrMatch.name = rec.user.name;
      hrMatch.email = rec.user.email;
      if (body.phone !== undefined) hrMatch.phone = body.phone.trim();
      if (body.jobTitle?.trim()) hrMatch.jobTitle = body.jobTitle.trim();
      if (body.department?.trim()) hrMatch.department = body.department.trim();
      if (body.site?.trim()) hrMatch.site = body.site.trim();
      if (body.avatarUrl !== undefined) hrMatch.avatarUrl = rec.user.avatarUrl;
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: rec.user.name,
      actorSpace: actor.space,
      action: 'SETTINGS_PROFILE_UPDATED',
      targetType: 'USER',
      targetId: actor.id,
      targetLabel: `${rec.user.name} (${rec.user.email})`,
      details: 'Informations du profil personnel mises à jour depuis Paramètres.',
      severity: 'INFO',
    });
    scheduleServerSave();

    return res.json(
      buildOverview(req, {
        ...actor,
        name: rec.user.name,
        email: rec.user.email,
      }),
    );
  });

  // 3. Self Preferences & Notification Preferences
  const ACCENT_PRESETS: Set<SettingsAccentPreset> = new Set([
    'org_default',
    'terracotta',
    'cobalt',
    'emerald',
    'indigo',
    'gold',
    'custom',
  ]);
  const FONT_SCALES: Set<SettingsFontScale> = new Set(['small', 'normal', 'large']);
  const RADIUS_STYLES: Set<SettingsBorderRadiusStyle> = new Set(['sharp', 'balanced', 'rounded']);
  const CARD_BORDER_STYLES: Set<SettingsCardBorderStyle> = new Set(['copper', 'accent', 'neutral', 'subtle']);
  const DATE_FORMATS: Set<SettingsDateFormat> = new Set(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY']);
  const CURRENCY_DISPLAYS: Set<SettingsCurrencyDisplay> = new Set(['FCFA', 'XOF', 'EUR', 'USD']);

  app.patch('/api/settings/preferences', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const body = req.body as Partial<UserSettingsPreferences> & {
      notificationPreferences?: Partial<NotificationPreferences>;
    };

    const prefs = getOrInitUserPrefs(actor.space, actor.id);
    if (body.locale === 'fr-SN' || body.locale === 'en-US') prefs.locale = body.locale;
    if (typeof body.timezone === 'string' && body.timezone.trim()) prefs.timezone = body.timezone.trim().slice(0, 64);
    if (body.themeMode === 'light' || body.themeMode === 'dark' || body.themeMode === 'system') {
      prefs.themeMode = body.themeMode as SettingsThemePreference;
    }
    if (typeof body.compactDensity === 'boolean') prefs.compactDensity = body.compactDensity;
    if (typeof body.defaultLandingSection === 'string' && VALID_ACCESS_IDS.has(body.defaultLandingSection)) {
      prefs.defaultLandingSection = body.defaultLandingSection;
    }
    if (typeof body.twoFactorEnabled === 'boolean') prefs.twoFactorEnabled = body.twoFactorEnabled;
    if (typeof body.loginAlertsEnabled === 'boolean') prefs.loginAlertsEnabled = body.loginAlertsEnabled;
    if (typeof body.hidePersonalPhone === 'boolean') prefs.hidePersonalPhone = body.hidePersonalPhone;
    if (typeof body.sessionTimeoutMinutes === 'number' && Number.isFinite(body.sessionTimeoutMinutes)) {
      prefs.sessionTimeoutMinutes = Math.min(1440, Math.max(15, Math.round(body.sessionTimeoutMinutes)));
    }
    if (body.accentPreset && ACCENT_PRESETS.has(body.accentPreset)) {
      prefs.accentPreset = body.accentPreset;
    }
    if (typeof body.customAccentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.customAccentHex.trim())) {
      prefs.customAccentHex = body.customAccentHex.trim();
    }
    if (body.fontScale && FONT_SCALES.has(body.fontScale)) prefs.fontScale = body.fontScale;
    if (body.borderRadiusStyle && RADIUS_STYLES.has(body.borderRadiusStyle)) {
      prefs.borderRadiusStyle = body.borderRadiusStyle;
    }
    if (body.cardBorderStyle && CARD_BORDER_STYLES.has(body.cardBorderStyle)) {
      prefs.cardBorderStyle = body.cardBorderStyle;
    }
    if (typeof body.sidebarCollapsedDefault === 'boolean') {
      prefs.sidebarCollapsedDefault = body.sidebarCollapsedDefault;
    }
    if (typeof body.showWelcomeBanner === 'boolean') {
      prefs.showWelcomeBanner = body.showWelcomeBanner;
    }
    if (typeof body.reducedMotion === 'boolean') {
      prefs.reducedMotion = body.reducedMotion;
    }
    if (typeof body.highContrastText === 'boolean') {
      prefs.highContrastText = body.highContrastText;
    }
    if (body.dateFormat && DATE_FORMATS.has(body.dateFormat)) {
      prefs.dateFormat = body.dateFormat;
    }
    if (body.currencyDisplay && CURRENCY_DISPLAYS.has(body.currencyDisplay)) {
      prefs.currencyDisplay = body.currencyDisplay;
    }
    if (body.weekStartsOn === 'monday' || body.weekStartsOn === 'sunday') {
      prefs.weekStartsOn = body.weekStartsOn;
    }
    if (typeof body.keyboardShortcutsEnabled === 'boolean') {
      prefs.keyboardShortcutsEnabled = body.keyboardShortcutsEnabled;
    }
    if (typeof body.soundAlertsEnabled === 'boolean') {
      prefs.soundAlertsEnabled = body.soundAlertsEnabled;
    }
    if (typeof body.emailSignature === 'string') {
      prefs.emailSignature = body.emailSignature.slice(0, 600);
    }
    if (body.handwrittenSignatureUrl !== undefined) {
      const sigCheck = sanitizeImageOrAvatar(body.handwrittenSignatureUrl);
      if (!sigCheck.valid) {
        return res.status(400).json({ error: 'Format de signature manuscrite invalide.' });
      }
      prefs.handwrittenSignatureUrl = sigCheck.clear ? undefined : sigCheck.value;
    }
    if (body.defaultExportFormat === 'PDF' || body.defaultExportFormat === 'XLSX' || body.defaultExportFormat === 'CSV') {
      prefs.defaultExportFormat = body.defaultExportFormat;
    }
    if (
      body.autoSaveDraftsSeconds === 0 ||
      body.autoSaveDraftsSeconds === 15 ||
      body.autoSaveDraftsSeconds === 30 ||
      body.autoSaveDraftsSeconds === 60
    ) {
      prefs.autoSaveDraftsSeconds = body.autoSaveDraftsSeconds;
    }

    prefs.updatedAt = new Date().toISOString();
    userPrefsByKey.set(prefKey(actor.space, actor.id), prefs);

    if (body.notificationPreferences) {
      const { getOrInitNotificationPrefs } = getCahierNgoBridge();
      const np = getOrInitNotificationPrefs(actor.id);
      const upd = body.notificationPreferences;
      if (typeof upd.inAppEnabled === 'boolean') np.inAppEnabled = upd.inAppEnabled;
      if (typeof upd.emailEnabled === 'boolean') np.emailEnabled = upd.emailEnabled;
      if (typeof upd.smsEnabled === 'boolean') np.smsEnabled = upd.smsEnabled;
      if (typeof upd.pushWebEnabled === 'boolean') np.pushWebEnabled = upd.pushWebEnabled;
      if (typeof upd.dailyDigest === 'boolean') np.dailyDigest = upd.dailyDigest;
      if (typeof upd.quietHoursEnabled === 'boolean') np.quietHoursEnabled = upd.quietHoursEnabled;
      if (typeof upd.quietStart === 'string' && /^\d{2}:\d{2}$/.test(upd.quietStart)) np.quietStart = upd.quietStart;
      if (typeof upd.quietEnd === 'string' && /^\d{2}:\d{2}$/.test(upd.quietEnd)) np.quietEnd = upd.quietEnd;
      if (typeof upd.notifyHrLeaves === 'boolean') np.notifyHrLeaves = upd.notifyHrLeaves;
      if (typeof upd.notifyWorkflows === 'boolean') np.notifyWorkflows = upd.notifyWorkflows;
      if (typeof upd.notifyContracts === 'boolean') np.notifyContracts = upd.notifyContracts;
      if (typeof upd.notifyMissions === 'boolean') np.notifyMissions = upd.notifyMissions;
      if (typeof upd.notifyChatMentions === 'boolean') np.notifyChatMentions = upd.notifyChatMentions;
    }

    scheduleServerSave();
    return res.json(buildOverview(req, actor));
  });

  app.post('/api/settings/preferences/reset', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    const reset = createDefaultUserPrefs(actor.space, actor.id);
    userPrefsByKey.set(prefKey(actor.space, actor.id), reset);
    scheduleServerSave();
    return res.json(buildOverview(req, actor));
  });

  app.get('/api/settings/export-personal-data', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    const overview = buildOverview(req, actor);
    return res.json({
      exportedAt: new Date().toISOString(),
      standard: 'RGPD / Loi SN 2008-12 sur les données personnelles',
      profile: overview.profile,
      preferences: overview.preferences,
      notificationPreferences: overview.notificationPreferences,
      activeSessions: overview.activeSessions,
      recentSecurityEvents: overview.recentSecurityEvents,
    });
  });

  // 4. Self Password Change
  app.post('/api/settings/password', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const rec = findUserInSpace(actor.space, actor.id);
    if (!rec) return res.status(404).json({ error: 'Compte utilisateur introuvable.' });

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Mot de passe actuel et nouveau mot de passe requis.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit être différent de l’ancien.' });
    }

    const matchesPrimary = verifyStoredPassword(currentPassword, rec.user.passwordHash);
    const matchesClientTemp =
      rec.space === 'client' && verifyStoredPassword(currentPassword, rec.user.temporaryPasswordHash);

    if (!matchesPrimary && !matchesClientTemp) {
      return res.status(400).json({ error: 'Le mot de passe actuel saisi est incorrect.' });
    }

    rec.user.passwordHash = hashPasswordSecure(newPassword);
    if (rec.space === 'client') {
      rec.user.temporaryPasswordHash = undefined;
      rec.user.hasCustomPassword = true;
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: rec.user.name,
      actorSpace: actor.space,
      action: 'PASSWORD_CHANGED',
      targetType: 'AUTH',
      targetId: actor.id,
      targetLabel: `${rec.user.name} (${rec.user.email})`,
      details: 'Mot de passe modifié par l’utilisateur depuis le module Paramètres.',
      severity: 'INFO',
    });
    scheduleServerSave();

    return res.json({
      ok: true,
      message: 'Mot de passe mis à jour avec succès.',
      overview: buildOverview(req, actor),
    });
  });

  // 5. Revoke Own Active Sessions
  app.post('/api/settings/sessions/revoke', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const { mode, sessionIdPrefix } = req.body as {
      mode?: 'ONE' | 'ALL_OTHERS';
      sessionIdPrefix?: string;
    };
    const currentToken = deps.getCurrentRequestToken(req, actor.space);
    const sessions = deps.listSessionsForUser(actor.space, actor.id);

    let revokedCount = 0;
    if (mode === 'ALL_OTHERS') {
      for (const s of sessions) {
        if (!currentToken || s.token !== currentToken) {
          if (deps.revokeSessionByToken(actor.space, s.token)) revokedCount += 1;
        }
      }
    } else if (mode === 'ONE' && sessionIdPrefix) {
      const target = sessions.find((s) => maskTokenPrefix(s.token) === sessionIdPrefix);
      if (!target) {
        return res.status(404).json({ error: 'Session introuvable.' });
      }
      if (currentToken && target.token === currentToken) {
        return res.status(400).json({ error: 'Utilisez Déconnexion pour fermer votre session courante.' });
      }
      if (deps.revokeSessionByToken(actor.space, target.token)) revokedCount += 1;
    } else {
      return res.status(400).json({ error: 'Mode de révocation invalide.' });
    }

    if (revokedCount > 0) {
      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'SELF_SESSIONS_REVOKED',
        targetType: 'SESSION',
        targetId: actor.id,
        targetLabel: `${actor.name} (${actor.email})`,
        details: `${revokedCount} autre(s) session(s) révoquée(s) par l’utilisateur.`,
        severity: 'INFO',
      });
    }

    return res.json({
      ok: true,
      revokedCount,
      overview: buildOverview(req, actor),
    });
  });

  // 6. Admin: Create User Account & Initial Access
  app.post('/api/settings/access/users', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canActorManageAccess(actor)) {
      return res.status(403).json({ error: 'Droits administrateur requis pour créer un accès utilisateur.' });
    }

    const body = req.body as {
      space?: AuthSpace;
      name?: string;
      email?: string;
      password?: string;
      role?: string;
      ngoRole?: NgoRoleCode;
      jobTitle?: string;
      department?: string;
      site?: string;
      phone?: string;
      accessMode?: 'ROLE_DEFAULT' | 'CUSTOM';
      customSections?: string[];
    };

    const cleanName = body.name?.trim() || '';
    const cleanEmail = body.email?.trim().toLowerCase() || '';
    const initialPassword = body.password || '';

    if (cleanName.length < 2 || !isValidEmail(cleanEmail) || initialPassword.length < 8) {
      return res.status(400).json({
        error: 'Nom complet (min. 2 car.), e-mail valide et mot de passe initial (min. 8 car.) requis.',
      });
    }

    if (actor.space !== 'superadmin' && body.space === 'accounting' && actor.role !== 'OWNER') {
      return res.status(403).json({
        error: 'Seul le propriétaire (OWNER — Direction / Propriétaire) peut créer un compte SYSCOHADA.',
      });
    }

    const targetSpace: AuthSpace =
      actor.space === 'superadmin' && body.space
        ? body.space
        : body.space === 'accounting' && actor.role === 'OWNER'
        ? 'accounting'
        : 'intranet';

    const nowIso = new Date().toISOString();
    let createdId = '';
    let resolvedRoleLabel = body.role || 'EMPLOYEE';

    if (targetSpace === 'intranet') {
      const targetOrgId =
        actor.space === 'superadmin'
          ? store.intranetUsers.find((u) => u.status === 'ACTIVE')?.organizationId || actor.organizationId
          : actor.organizationId;
      const targetOrgName =
        actor.space === 'superadmin'
          ? store.intranetUsers.find((u) => u.organizationId === targetOrgId)?.organizationName ||
            actor.organizationName
          : actor.organizationName;
      if (store.intranetUsers.some((u) => u.organizationId === targetOrgId && u.email.toLowerCase() === cleanEmail)) {
        return res.status(409).json({ error: 'Un compte existe déjà avec cet e-mail dans cette organisation.' });
      }
      const allowedRole: IntranetUser['role'] =
        body.role === 'OWNER' || body.role === 'DIRECTION' || body.role === 'MANAGER' || body.role === 'EMPLOYEE'
          ? body.role
          : 'EMPLOYEE';
      if (allowedRole === 'OWNER' && actor.role !== 'OWNER' && actor.space !== 'superadmin') {
        return res.status(403).json({ error: 'Seul le propriétaire (OWNER) peut attribuer le rôle OWNER.' });
      }
      resolvedRoleLabel = allowedRole;
      const defaultTitle =
        allowedRole === 'OWNER'
          ? 'Direction / Propriétaire'
          : allowedRole === 'DIRECTION'
          ? 'Membre Direction'
          : allowedRole === 'MANAGER'
          ? 'Manager Pôle & CRM'
          : 'Collaborateur';
      createdId = `int-${Date.now()}`;
      const newUser: IntranetUser = {
        id: createdId,
        organizationId: targetOrgId,
        organizationName: targetOrgName,
        email: cleanEmail,
        name: cleanName,
        role: allowedRole,
        ngoRole: body.ngoRole,
        title: body.jobTitle?.trim() || defaultTitle,
        passwordHash: hashPasswordSecure(initialPassword),
        status: 'ACTIVE',
        createdAt: nowIso,
      };
      store.intranetUsers.push(newUser);
      ensureDefaultOrganizationAndMembership({
        userId: newUser.id,
        email: newUser.email,
        name: newUser.name,
        organizationId: newUser.organizationId,
        organizationName: newUser.organizationName,
        roleCode: allowedRole,
        title: newUser.title,
      });
      store.intranetChannels.forEach((ch) => {
        if (ch.organizationId === newUser.organizationId && !ch.isPrivate) {
          ch.memberIds.push(newUser.id);
        }
      });

      const { hrProfiles } = getCahierCollections();
      if (!hrProfiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
        hrProfiles.push({
          userId: createdId,
          matricule: `TPD-${String(hrProfiles.length + 1).padStart(3, '0')}`,
          name: cleanName,
          email: cleanEmail,
          phone: body.phone?.trim() || '+221 77 000 00 00',
          organizationId: newUser.organizationId,
          department: body.department?.trim() || 'Opérations',
          service: body.department?.trim() || 'Service général',
          site: body.site?.trim() || 'Dakar Plateau',
          jobTitle: body.jobTitle?.trim() || defaultTitle,
          managerName: actor.name,
          contractType: 'CDI',
          hireDate: nowIso.slice(0, 10),
          workCycle: 'FIXE_08_17',
          seniorityYears: 0,
        });
      }
    } else if (targetSpace === 'accounting') {
      if (store.accountingUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return res.status(409).json({ error: 'Cet e-mail existe déjà dans l’espace Comptabilité SYSCOHADA.' });
      }
      const allowedRole: AccountingUser['role'] =
        body.role === 'OWNER' || body.role === 'ACCOUNTANT' || body.role === 'READ_ONLY' ? body.role : 'ACCOUNTANT';
      resolvedRoleLabel = allowedRole;
      const defaultAccTitle =
        allowedRole === 'OWNER'
          ? 'Propriétaire SYSCOHADA'
          : allowedRole === 'ACCOUNTANT'
          ? 'Chef Comptable / DAF'
          : 'Audit Externe (Lecture seule)';
      createdId = `acc-${Date.now()}`;
      const newAccUser: AccountingUser = {
        id: createdId,
        organizationId: actor.organizationId,
        organizationName: actor.organizationName,
        email: cleanEmail,
        name: cleanName,
        role: allowedRole,
        passwordHash: hashPasswordSecure(initialPassword),
        status: 'ACTIVE',
        createdAt: nowIso,
      };
      store.accountingUsers.push(newAccUser);
      ensureDefaultOrganizationAndMembership({
        userId: newAccUser.id,
        email: newAccUser.email,
        name: newAccUser.name,
        organizationId: newAccUser.organizationId,
        organizationName: newAccUser.organizationName,
        roleCode: allowedRole,
        title: body.jobTitle?.trim() || defaultAccTitle,
      });
    } else {
      return res.status(400).json({ error: 'Utilisez le portail Superadmin pour créer un compte dans cet espace externe.' });
    }

    if (body.accessMode === 'CUSTOM' && Array.isArray(body.customSections)) {
      const isIntranetOwner = targetSpace === 'intranet' && resolvedRoleLabel === 'OWNER';
      const sanitized = Array.from(
        new Set([
          'dashboard',
          'settings',
          ...body.customSections.filter(
            (id) => VALID_ACCESS_IDS.has(id) && !(isIntranetOwner && (id === 'events' || id === 'training')),
          ),
        ]),
      );
      userAccessOverridesByKey.set(prefKey(targetSpace, createdId), {
        userId: createdId,
        space: targetSpace,
        mode: 'CUSTOM',
        customSections: sanitized,
        updatedAt: nowIso,
        updatedByName: actor.name,
      });
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'USER_CREATED_SETTINGS',
      targetType: 'USER',
      targetId: createdId,
      targetLabel: `${cleanName} (${cleanEmail})`,
      details: `Compte créé (${targetSpace}, rôle ${resolvedRoleLabel}) via Paramètres.`,
      severity: 'INFO',
    });
    await flushPersistenceToPostgres({ force: true });
    void syncUserToSupabaseAuth({
      email: cleanEmail,
      password: initialPassword,
      fullName: cleanName,
    });

    return res.status(201).json(buildOverview(req, actor));
  });

  // 7. Admin: Update User Role, Status & Custom Module Access
  app.patch('/api/settings/access/users/:userId', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canActorManageAccess(actor)) {
      return res.status(403).json({ error: 'Droits administrateur requis pour modifier les accès.' });
    }

    const body = req.body as {
      space?: AuthSpace;
      role?: string;
      ngoRole?: NgoRoleCode | null;
      status?: UserAccountStatus;
      jobTitle?: string;
      department?: string;
      accessMode?: 'ROLE_DEFAULT' | 'CUSTOM';
      customSections?: string[];
    };

    const rec = findUserByIdAcrossSpaces(req.params.userId, body.space);
    if (!rec) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (!isTargetInAdminScope(actor, rec)) {
      return res.status(403).json({ error: 'Vous ne pouvez modifier que les utilisateurs de votre organisation.' });
    }

    if (rec.user.id === actor.id && body.status === 'SUSPENDED') {
      return res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte actif.' });
    }

    if (rec.space === 'intranet' && rec.user.role === 'OWNER') {
      const otherActiveOwners = store.intranetUsers.filter(
        (u) =>
          u.organizationId === rec.user.organizationId &&
          u.id !== rec.user.id &&
          u.role === 'OWNER' &&
          (u.status ?? 'ACTIVE') === 'ACTIVE',
      );
      const isDemoting = body.role && body.role !== 'OWNER';
      const isSuspending = body.status === 'SUSPENDED';
      if ((isDemoting || isSuspending) && otherActiveOwners.length === 0) {
        return res.status(400).json({
          error: 'Impossible de rétrograder ou suspendre le dernier propriétaire (OWNER) actif de l’organisation.',
        });
      }
    }

    if (body.role !== undefined) {
      if (rec.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER', 'EMPLOYEE'].includes(body.role)) {
        if (body.role === 'OWNER' && actor.role !== 'OWNER' && actor.space !== 'superadmin') {
          return res.status(403).json({ error: 'Seul le propriétaire (OWNER) peut attribuer le rôle OWNER.' });
        }
        rec.user.role = body.role as IntranetUser['role'];
      } else if (rec.space === 'accounting' && ['OWNER', 'ACCOUNTANT', 'READ_ONLY'].includes(body.role)) {
        rec.user.role = body.role as AccountingUser['role'];
      } else if (rec.space === 'superadmin' && ['SUPERADMIN', 'SECURITY_ADMIN'].includes(body.role)) {
        rec.user.role = body.role as SuperadminUser['role'];
      }
    }

    if (rec.space === 'intranet' && body.ngoRole !== undefined) {
      rec.user.ngoRole = body.ngoRole || undefined;
    }

    if (body.jobTitle !== undefined && body.jobTitle.trim()) {
      if (rec.space === 'intranet') rec.user.title = body.jobTitle.trim();
      else if (rec.space === 'learner') rec.user.jobTitle = body.jobTitle.trim();
      else if (rec.space === 'instructor') rec.user.specialty = body.jobTitle.trim();
      else if (rec.space === 'provider') rec.user.roleTitle = body.jobTitle.trim();
      else if (rec.space === 'superadmin') rec.user.title = body.jobTitle.trim();
    }

    const { hrProfiles } = getCahierCollections();
    const hrMatch = hrProfiles.find((p) => p.userId === rec.user.id);
    if (hrMatch) {
      if (body.jobTitle?.trim()) hrMatch.jobTitle = body.jobTitle.trim();
      if (body.department?.trim()) hrMatch.department = body.department.trim();
    }

    if (body.status && body.status !== (rec.user.status ?? 'ACTIVE')) {
      rec.user.status = body.status;
      if (body.status === 'SUSPENDED') {
        deps.revokeUserSessions(rec.space, rec.user.id);
      }
    }

    const key = prefKey(rec.space, rec.user.id);
    if (body.accessMode === 'ROLE_DEFAULT') {
      userAccessOverridesByKey.delete(key);
    } else if (body.accessMode === 'CUSTOM') {
      const rawSections = Array.isArray(body.customSections) ? body.customSections : [];
      const isIntranetOwner = rec.space === 'intranet' && rec.user.role === 'OWNER';
      const sanitized = Array.from(
        new Set([
          rec.space === 'client' ? 'client' : 'dashboard',
          'settings',
          ...rawSections.filter(
            (s) => VALID_ACCESS_IDS.has(s) && !(isIntranetOwner && (s === 'events' || s === 'training')),
          ),
        ]),
      );
      userAccessOverridesByKey.set(key, {
        userId: rec.user.id,
        space: rec.space,
        mode: 'CUSTOM',
        customSections: sanitized,
        updatedAt: new Date().toISOString(),
        updatedByName: actor.name,
      });
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ACCESS_RIGHTS_UPDATED',
      targetType: 'USER',
      targetId: rec.user.id,
      targetLabel: `${rec.user.name} (${rec.user.email})`,
      details: `Droits d’accès mis à jour (${rec.space}, statut ${rec.user.status ?? 'ACTIVE'}, mode ${
        body.accessMode || getUserAccessOverride(rec.space, rec.user.id).accessMode
      }).`,
      severity: body.status === 'SUSPENDED' ? 'WARNING' : 'INFO',
    });
    await flushPersistenceToPostgres({ force: true });

    return res.json(buildOverview(req, actor));
  });

  // 8. Admin: Reset User Password
  app.post('/api/settings/access/users/:userId/reset-password', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canActorManageAccess(actor)) {
      return res.status(403).json({ error: 'Droits administrateur requis pour réinitialiser un mot de passe.' });
    }

    const { space, newPassword, revokeActiveSessions } = req.body as {
      space?: AuthSpace;
      newPassword?: string;
      revokeActiveSessions?: boolean;
    };

    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Le nouveau mot de passe temporaire doit contenir au moins 8 caractères.' });
    }

    const rec = findUserByIdAcrossSpaces(req.params.userId, space);
    if (!rec) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (!isTargetInAdminScope(actor, rec)) {
      return res.status(403).json({ error: 'Action non autorisée hors de votre organisation.' });
    }

    rec.user.passwordHash = hashPasswordSecure(newPassword);
    if (rec.space === 'client') {
      rec.user.temporaryPasswordHash = undefined;
      rec.user.hasCustomPassword = true;
    }

    if (revokeActiveSessions && rec.user.id !== actor.id) {
      deps.revokeUserSessions(rec.space, rec.user.id);
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PASSWORD_RESET_BY_ADMIN',
      targetType: 'USER',
      targetId: rec.user.id,
      targetLabel: `${rec.user.name} (${rec.user.email})`,
      details: `Mot de passe réinitialisé par un administrateur (${rec.space}).`,
      severity: 'WARNING',
    });
    await flushPersistenceToPostgres({ force: true });

    return res.json({
      ok: true,
      message: `Mot de passe mis à jour pour ${rec.user.name}.`,
      overview: buildOverview(req, actor),
    });
  });

  // 9. Admin: Update Organization Enabled Modules
  app.put('/api/settings/access/org-modules', async (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canActorManageOrgModules(actor)) {
      return res.status(403).json({ error: 'Droits Direction requis pour modifier les modules de l’organisation.' });
    }

    const { enabledModules } = req.body as { enabledModules?: string[] };
    if (!Array.isArray(enabledModules)) {
      return res.status(400).json({ error: 'Liste des modules invalide.' });
    }

    const cleanModules = Array.from(new Set(enabledModules.filter((m) => typeof m === 'string' && m.trim())));
    const { tenantsList, getOrInitTheme } = getCahierNgoBridge();
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    theme.enabledModules = cleanModules;
    const tenant = tenantsList.find((t) => t.id === actor.organizationId);
    if (tenant) {
      tenant.enabledModules = [...cleanModules];
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'ORG_MODULES_UPDATED',
      targetType: 'SYSTEM',
      targetId: actor.organizationId,
      targetLabel: actor.organizationName,
      details: `Modules actifs mis à jour (${cleanModules.length} module(s)).`,
      severity: 'INFO',
    });
    await flushPersistenceToPostgres({ force: true });

    return res.json(buildOverview(req, actor));
  });

  registerModulePersistence('settings', {
    getState() {
      return {
        userPrefs: Array.from(userPrefsByKey.entries()),
        userAccessOverrides: Array.from(userAccessOverridesByKey.entries()),
      };
    },
    restoreState(raw) {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as {
        userPrefs?: Array<[string, UserSettingsPreferences]>;
        userAccessOverrides?: Array<[string, UserAccessOverride]>;
      };
      if (Array.isArray(data.userPrefs)) {
        userPrefsByKey.clear();
        for (const [k, v] of data.userPrefs) {
          userPrefsByKey.set(k, v);
        }
      }
      if (Array.isArray(data.userAccessOverrides)) {
        userAccessOverridesByKey.clear();
        for (const [k, v] of data.userAccessOverrides) {
          userAccessOverridesByKey.set(k, v);
        }
      }
    },
  });
}
