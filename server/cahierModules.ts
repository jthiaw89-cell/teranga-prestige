import type { Express, Request, Response } from 'express';
import crypto from 'node:crypto';
import type {
  AttendanceEntry,
  AttendanceQrCheckpoint,
  CommsOverviewPayload,
  DelegationRecord,
  DirectoryMemberRecord,
  DocumentCategoryColorScheme,
  DocumentClassification,
  DocumentLayoutTemplateId,
  DynamicFormTemplate,
  EmployeeHrProfile,
  EnterpriseDocumentBrandingConfig,
  GedDocumentRecord,
  GedFolder,
  GedOverviewPayload,
  HrAlertItem,
  HrAttestationRecord,
  HrOverviewPayload,
  InstitutionalMailDirection,
  InstitutionalMailRecord,
  InternalPollRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeCode,
  LeaveTypeRule,
  MissionAgentCategory,
  MissionCalculationBreakdown,
  MissionDestinationCity,
  MissionExpenseLine,
  MissionOrderRecord,
  MissionOverviewPayload,
  MissionPerDiemTariff,
  MissionStatus,
  MissionTransportMode,
  MissionZone,
  NotificationItem,
  NotificationPreferences,
  NotificationsOverviewPayload,
  OfficialMemoImportance,
  OfficialMemoRecord,
  OperationsOverviewPayload,
  OrgAdminOverviewPayload,
  OrgApiToken,
  OrgBackupSnapshot,
  OrgBorderRadiusPreset,
  OrgSite,
  OrgSurfacePreset,
  OrgThemeConfig,
  OrgUnitNode,
  OrgWebhook,
  SenegalHoliday,
  ServiceHealthMetric,
  SharedAvailabilityPayload,
  SharedAvailabilityPermissionScope,
  SharedColleagueProfile,
  SharedResourceBooking,
  SharedUnavailabilityBlock,
  SuperadminTenantsPayload,
  SupportTicketRecord,
  TenantInvoiceRecord,
  TenantPlanTier,
  TenantRecord,
  TenantStatus,
  VisitorLogRecord,
  WorkReportActionItem,
  WorkReportKpiItem,
  WorkReportMissionOption,
  WorkReportRecord,
  WorkReportStatus,
  WorkReportTaskOption,
  WorkReportTemplate,
  WorkReportType,
  WorkReportsOverviewPayload,
  WorkflowCategory,
  WorkflowInstanceRecord,
  WorkflowsOverviewPayload,
} from '../src/types.js';
import { findOrgManagerUserId, resolveActiveOrgAndManager, store } from './db.js';
import { getEmployeeAvatar } from './employeesModule.js';
import { registerModulePersistence, saveServerSnapshotNow, scheduleServerSave } from './persistence.js';
import { saasState } from './saas/store/saasState.js';

function resolveUserAvatarUrl(userId?: string, email?: string): string | undefined {
  if (!userId && !email) return undefined;
  const fromEmp = userId ? getEmployeeAvatar(userId, email) : undefined;
  if (fromEmp) return fromEmp;
  const cleanEmail = email?.trim().toLowerCase();
  const findMatch = <T extends { id: string; email: string; avatarUrl?: string }>(list: T[]) =>
    list.find((u) => (userId && u.id === userId) || (cleanEmail && u.email.toLowerCase() === cleanEmail));

  const m =
    findMatch(store.intranetUsers) ||
    findMatch(store.accountingUsers) ||
    findMatch(store.learnerUsers) ||
    findMatch(store.instructorUsers) ||
    findMatch(store.providerUsers) ||
    findMatch(store.superadminUsers);
  if (m?.avatarUrl) return m.avatarUrl;
  const hp = hrProfiles.find(
    (p) => (userId && p.userId === userId) || (cleanEmail && p.email.toLowerCase() === cleanEmail),
  );
  return hp?.avatarUrl;
}

export interface ActiveActorContext {
  id: string;
  space: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'client' | 'superadmin';
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterCahierDeps {
  getActiveActor: (req: Request) => ActiveActorContext | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: ActiveActorContext['space'];
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

// --- Seed Data ---

const senegalHolidays: SenegalHoliday[] = [
  { id: 'hol-1', date: '2026-01-01', label: 'Jour de l’An', category: 'NATIONAL', isMobile: false },
  { id: 'hol-2', date: '2026-03-20', label: 'Korité (Aïd el-Fitr — estimé)', category: 'RELIGIEUX', isMobile: true },
  { id: 'hol-3', date: '2026-04-04', label: 'Fête de l’Indépendance du Sénégal', category: 'NATIONAL', isMobile: false },
  { id: 'hol-4', date: '2026-05-01', label: 'Fête du Travail', category: 'NATIONAL', isMobile: false },
  { id: 'hol-5', date: '2026-05-27', label: 'Tabaski (Aïd el-Kébir — estimé)', category: 'RELIGIEUX', isMobile: true },
  { id: 'hol-6', date: '2026-06-26', label: 'Tamkharit (Achoura)', category: 'RELIGIEUX', isMobile: true },
  { id: 'hol-7', date: '2026-08-15', label: 'Assomption', category: 'RELIGIEUX', isMobile: false },
  { id: 'hol-8', date: '2026-08-25', label: 'Gamou (Maouloud — estimé)', category: 'RELIGIEUX', isMobile: true },
  { id: 'hol-9', date: '2026-09-02', label: 'Grand Magal de Touba', category: 'RELIGIEUX', isMobile: true },
  { id: 'hol-10', date: '2026-11-01', label: 'Toussaint', category: 'RELIGIEUX', isMobile: false },
  { id: 'hol-11', date: '2026-12-25', label: 'Noël', category: 'RELIGIEUX', isMobile: false },
];

const leaveRules: LeaveTypeRule[] = [
  { code: 'ANNUEL', label: 'Congé annuel payé (Code du Travail SN)', annualAllowanceDays: 24, monthlyAccrualDays: 2, carryoverMaxDays: 12, requiresJustification: false, noticeDays: 7, paid: true },
  { code: 'MALADIE', label: 'Congé maladie (avec certificat médical)', annualAllowanceDays: 15, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: true, noticeDays: 0, paid: true },
  { code: 'MATERNITE_PATERNITE', label: 'Congé maternité / paternité', annualAllowanceDays: 98, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: true, noticeDays: 14, paid: true },
  { code: 'MARIAGE', label: 'Permission exceptionnelle mariage', annualAllowanceDays: 3, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: true, noticeDays: 7, paid: true },
  { code: 'DECES', label: 'Permission exceptionnelle décès familial', annualAllowanceDays: 4, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: true, noticeDays: 0, paid: true },
  { code: 'RECUPERATION', label: 'Récupération heures supplémentaires', annualAllowanceDays: 10, monthlyAccrualDays: 0, carryoverMaxDays: 5, requiresJustification: false, noticeDays: 2, paid: true },
  { code: 'MISSION', label: 'Ordre de mission / Déplacement officiel', annualAllowanceDays: 30, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: false, noticeDays: 1, paid: true },
  { code: 'SANS_SOLDE', label: 'Congé sans solde', annualAllowanceDays: 30, monthlyAccrualDays: 0, carryoverMaxDays: 0, requiresJustification: false, noticeDays: 15, paid: false },
];

const hrProfiles: EmployeeHrProfile[] = [];

const leaveBalances: LeaveBalanceRecord[] = [];

const leaveRequests: LeaveRequestRecord[] = [];

const attendanceEntries: AttendanceEntry[] = [];

interface AttendanceQrCheckpointInternal {
  id: string;
  code: string;
  label: string;
  siteName: string;
  organizationId: string;
  organizationName: string;
  tokenVersion: number;
  active: boolean;
  checkpointSecret: string;
  createdByName: string;
  createdAt: string;
  rotatedAt?: string;
}

const attendanceQrCheckpoints: AttendanceQrCheckpointInternal[] = [];

function resolveCompanyOrgId(orgId: string): string {
  return orgId;
}

function extractQrTokenString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const qIdx = trimmed.indexOf('?');
      if (qIdx !== -1) {
        const params = new URLSearchParams(trimmed.slice(qIdx + 1));
        const t = params.get('token');
        if (t) return t.trim();
      }
    } catch {
      // ignore URL parse error and fall back to raw token
    }
  }
  return trimmed;
}

function signAttendanceQrToken(cp: AttendanceQrCheckpointInternal): string {
  const payloadObj = {
    v: 1,
    cid: cp.id,
    org: cp.organizationId,
    ver: cp.tokenVersion,
    site: cp.siteName,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', cp.checkpointSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyAttendanceQrToken(rawInput: string): {
  valid: boolean;
  checkpoint?: AttendanceQrCheckpointInternal;
  error?: string;
} {
  const token = extractQrTokenString(rawInput);
  if (!token || !token.includes('.')) {
    return { valid: false, error: 'QR Code de pointage invalide ou mal formé.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Signature QR Code manquante ou invalide.' };
  }
  const [payloadB64, sigB64] = parts;
  let parsed: { v?: number; cid?: string; org?: string; ver?: number } | null = null;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      v?: number;
      cid?: string;
      org?: string;
      ver?: number;
    };
  } catch {
    return { valid: false, error: 'Contenu du QR Code illisible.' };
  }

  if (!parsed || parsed.v !== 1 || !parsed.cid || !parsed.org || typeof parsed.ver !== 'number') {
    return { valid: false, error: 'Structure de jeton QR non reconnue.' };
  }

  const cp = attendanceQrCheckpoints.find((c) => c.id === parsed?.cid);
  if (!cp) {
    return { valid: false, error: 'Borne QR introuvable dans le registre de l’entreprise.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', cp.checkpointSecret)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { valid: false, error: 'Signature cryptographique invalide.' };
  }

  if (
    expectedSig.length !== providedSig.length ||
    !crypto.timingSafeEqual(expectedSig, providedSig)
  ) {
    return { valid: false, error: 'Signature du QR Code invalide ou falsifiée.' };
  }

  if (parsed.org !== cp.organizationId) {
    return { valid: false, error: 'Organisation du QR Code non concordante.' };
  }

  if (parsed.ver !== cp.tokenVersion) {
    return {
      valid: false,
      error: 'Ce QR Code a été révoqué et remplacé par une nouvelle version. Veuillez scanner le QR Code affiché sur site.',
    };
  }

  if (!cp.active) {
    return {
      valid: false,
      error: 'Ce QR Code de pointage est temporairement désactivé par les Ressources Humaines.',
    };
  }

  return { valid: true, checkpoint: cp };
}

function toPublicQrCheckpoint(cp: AttendanceQrCheckpointInternal, todayIso: string): AttendanceQrCheckpoint {
  return {
    id: cp.id,
    code: cp.code,
    label: cp.label,
    siteName: cp.siteName,
    organizationId: cp.organizationId,
    organizationName: cp.organizationName,
    tokenVersion: cp.tokenVersion,
    active: cp.active,
    signedToken: signAttendanceQrToken(cp),
    todayCheckInsCount: attendanceEntries.filter(
      (a) => a.qrCheckpointId === cp.id && a.date === todayIso,
    ).length,
    createdByName: cp.createdByName,
    createdAt: cp.createdAt,
    rotatedAt: cp.rotatedAt,
  };
}

const hrAttestations: HrAttestationRecord[] = [];

// 2. Workflows & Dynamic Forms
const formTemplates: DynamicFormTemplate[] = [
  {
    id: 'tpl-1',
    code: 'FRM-ATTESTATION',
    category: 'ATTESTATION',
    title: 'Demande d’attestation administrative',
    description: 'Attestation de travail, de salaire, de stage ou de congé avec QR code officiel.',
    version: 2,
    fields: [
      { key: 'typeAttestation', label: 'Type d’attestation', type: 'select', required: true, options: ['Attestation de travail', 'Attestation de salaire', 'Attestation de congé', 'Attestation de prise en charge'] },
      { key: 'destinataire', label: 'Organisme destinataire (banque, ambassade…)', type: 'text', required: true },
      { key: 'delaiSouhaite', label: 'Date souhaitée', type: 'date', required: true },
    ],
    approvalSteps: ['RH / Direction'],
    slaHours: 24,
    active: true,
  },
  {
    id: 'tpl-2',
    code: 'FRM-MISSION',
    category: 'ORDRE_MISSION',
    title: 'Ordre de mission & frais de déplacement',
    description: 'Déplacement professionnel hors site avec estimation per diem et véhicule.',
    version: 1,
    fields: [
      { key: 'destination', label: 'Ville / Site de mission', type: 'text', required: true },
      { key: 'dateDepart', label: 'Date de départ', type: 'date', required: true },
      { key: 'montantFcfa', label: 'Budget estimé (FCFA)', type: 'number', required: true },
      { key: 'objet', label: 'Objet de la mission', type: 'textarea', required: true },
    ],
    approvalSteps: ['Manager N+1', 'DAF / Comptabilité'],
    slaHours: 48,
    active: true,
  },
  {
    id: 'tpl-3',
    code: 'FRM-FRAIS',
    category: 'NOTE_FRAIS',
    title: 'Remboursement de note de frais',
    description: 'Remboursement transport, restauration client ou fournitures urgentes.',
    version: 3,
    fields: [
      { key: 'categorieFrais', label: 'Catégorie', type: 'select', required: true, options: ['Transport & Carburant', 'Hébergement', 'Restauration client', 'Fournitures terrain'] },
      { key: 'montantFcfa', label: 'Montant TTC (FCFA)', type: 'number', required: true },
      { key: 'dateDepense', label: 'Date de la dépense', type: 'date', required: true },
      { key: 'justificatif', label: 'Référence reçu / facture', type: 'text', required: true },
    ],
    approvalSteps: ['Manager N+1', 'DAF / Comptabilité'],
    slaHours: 72,
    active: true,
  },
  {
    id: 'tpl-4',
    code: 'FRM-MATERIEL',
    category: 'MATERIEL',
    title: 'Dotation matériel ou équipement informatique',
    description: 'Demande de poste, smartphone terrain, badges ou mobilier.',
    version: 1,
    fields: [
      { key: 'equipement', label: 'Équipement demandé', type: 'text', required: true },
      { key: 'urgence', label: 'Niveau d’urgence', type: 'select', required: true, options: ['Standard', 'Prioritaire', 'Critique'] },
      { key: 'justification', label: 'Justification opérationnelle', type: 'textarea', required: true },
    ],
    approvalSteps: ['Manager N+1', 'Direction / DSI'],
    slaHours: 48,
    active: true,
  },
  {
    id: 'tpl-5',
    code: 'FRM-FORMATION',
    category: 'FORMATION',
    title: 'Demande de formation professionnelle',
    description: 'Inscription au catalogue Teranga Formation ou organisme externe.',
    version: 1,
    fields: [
      { key: 'intitule', label: 'Intitulé de la formation', type: 'text', required: true },
      { key: 'montantFcfa', label: 'Coût pédagogique (FCFA)', type: 'number', required: false },
      { key: 'objectifs', label: 'Compétences visées', type: 'textarea', required: true },
    ],
    approvalSteps: ['Manager N+1', 'Direction'],
    slaHours: 72,
    active: true,
  },
];

const workflowInstances: WorkflowInstanceRecord[] = [];

const delegations: DelegationRecord[] = [];

// 3. GED & Documents
const gedFolders: GedFolder[] = [
  { id: 'fld-rh', name: 'Dossiers RH & Bulletins de paie', department: 'Ressources Humaines', organizationId: 'global', classification: 'CONFIDENTIEL', retentionYears: 10 },
  { id: 'fld-gov', name: 'Gouvernance, Procédures & Loi 2008-12 CDP', department: 'Direction Générale', organizationId: 'global', classification: 'INTERNE', retentionYears: 10 },
  { id: 'fld-ev', name: 'Dossiers Événements & Protocoles', department: 'Pôle Événementiel', organizationId: 'global', classification: 'INTERNE', retentionYears: 5 },
  { id: 'fld-fin', name: 'Pièces Comptables & Contrats SYSCOHADA', department: 'Finance & Audit', organizationId: 'global', classification: 'CONFIDENTIEL', retentionYears: 10 },
  { id: 'fld-acad', name: 'Supports Pédagogiques & Attestations', department: 'Formation Pro', organizationId: 'global', classification: 'PUBLIC', retentionYears: 5 },
];

const gedDocuments: GedDocumentRecord[] = [];

interface StoredGedBinary {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

const gedVersionBinaries = new Map<string, StoredGedBinary>();

const ALLOWED_GED_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  zip: 'application/zip',
};

function getExtensionFromName(name: string): string {
  const parts = name.trim().toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function parseGedDataUrl(
  fileDataUrl: string,
  fileName: string,
  declaredMime?: string,
): { ok: true; buffer: Buffer; mimeType: string; ext: string; sizeKb: number } | { ok: false; error: string } {
  const ext = getExtensionFromName(fileName);
  if (!ext || !ALLOWED_GED_MIME_BY_EXT[ext]) {
    return {
      ok: false,
      error: 'Format non autorisé. Formats acceptés : PDF, Word, Excel, PowerPoint, TXT, CSV, OpenDocument, Images, ZIP.',
    };
  }
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(fileDataUrl);
  if (!match) {
    return { ok: false, error: 'Contenu fichier invalide.' };
  }
  const isBase64 = Boolean(match[2]);
  const rawPayload = match[3] || '';
  const buffer = isBase64
    ? Buffer.from(rawPayload, 'base64')
    : Buffer.from(decodeURIComponent(rawPayload), 'utf-8');
  if (buffer.length === 0) {
    return { ok: false, error: 'Le fichier sélectionné est vide.' };
  }
  if (buffer.length > 18 * 1024 * 1024) {
    return { ok: false, error: 'Taille maximale autorisée : 18 Mo par fichier.' };
  }
  const mimeType = ALLOWED_GED_MIME_BY_EXT[ext] || declaredMime || 'application/octet-stream';
  return {
    ok: true,
    buffer,
    mimeType,
    ext: ext.toUpperCase(),
    sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
  };
}

// 4. Official Memos, Polls & Directory
const officialMemos: OfficialMemoRecord[] = [];

const internalPolls: InternalPollRecord[] = [];

// 5. Smart Notifications & Preferences
const notificationsList: NotificationItem[] = [];

const notificationPrefsByUser = new Map<string, NotificationPreferences>();

// 6. Org Admin: Structure, Sites, Theme, Tokens, Webhooks, Backups
const orgUnits: OrgUnitNode[] = [];

const orgSites: OrgSite[] = [];

const DEFAULT_ORG_LOGOS: Record<string, string> = {};

function sanitizeMediaString(val: unknown): { valid: boolean; clear?: boolean; value?: string } {
  if (val === '' || val === null) {
    return { valid: true, clear: true, value: undefined };
  }
  if (typeof val !== 'string') return { valid: false };
  const trimmed = val.trim();
  if (!trimmed) return { valid: true, clear: true, value: undefined };
  if (
    (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(trimmed) &&
      trimmed.length <= 7_000_000) ||
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/assets/')
  ) {
    return { valid: true, value: trimmed };
  }
  return { valid: false };
}

function buildDefaultTheme(orgId: string, orgName: string): OrgThemeConfig {
  const tenantMatch = tenantsList.find((t) => t.id === orgId);
  const isNgo = tenantMatch?.organizationType === 'ONG_ASSOCIATION';
  return {
    organizationId: orgId,
    organizationType: tenantMatch?.organizationType || (isNgo ? 'ONG_ASSOCIATION' : 'ENTREPRISE'),
    displayName: orgName || tenantMatch?.name || 'Teranga Prestige Digital',
    brandSubtitle: isNgo ? 'Portail ONG & Programmes' : 'Plateforme Intranet & Gestion',
    logoUrl: DEFAULT_ORG_LOGOS[orgId] || '',
    faviconUrl: undefined,
    primaryColor: isNgo ? '#0F9D73' : '#ec7d43',
    accentColor: '#0B1F3A',
    secondaryColor: '#0B1F3A',
    cardBorderColor: '',
    surfacePreset: 'ivory',
    borderRadiusPreset: 'balanced',
    defaultThemeMode: 'light',
    useWhiteLabelColors: isNgo,
    customDomain: tenantMatch?.customDomain || tenantMatch?.subdomain || '',
    domainVerified: Boolean(tenantMatch?.customDomain),
    supportEmail: tenantMatch?.adminEmail || '',
    supportPhone: '',
    legalEntityName: tenantMatch?.name || orgName || '',
    rccmNinea: '',
    headquartersAddress: '',
    pdfFooterText: '',
    hidePlatformWatermark: false,
    loginHeadline: 'Accédez à votre espace sécurisé',
    loginSubtitle: 'Connectez-vous à votre portail métier unifié.',
    emailSenderName: orgName || 'Teranga Prestige Digital',
    emailReplyTo: tenantMatch?.adminEmail || '',
    memberLabel: 'Collaborateur',
    unitLabel: 'Direction',
    ngoTerminology: isNgo
      ? {
          projectLabel: 'Projet',
          donorLabel: 'Bailleur',
          conventionLabel: 'Convention',
          beneficiaryLabel: 'Bénéficiaire',
          partnerLabel: 'Partenaire',
          countryOfficeLabel: 'Bureau pays',
          interventionZoneLabel: "Zone d'intervention",
        }
      : undefined,
    locale: 'fr-SN',
    timezone: 'Africa/Dakar',
    onboardingCompleted: true,
    onboardingStep: 6,
    enabledModules: tenantMatch?.enabledModules?.length
      ? [...tenantMatch.enabledModules]
      : [
          'hr',
          'missions',
          'reports',
          'pv',
          'contracts',
          'workflows',
          'ged',
          'doc_templates',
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
          ...(isNgo ? ['pack_ngo'] : []),
        ],
    updatedAt: new Date().toISOString(),
  };
}

const orgThemes = new Map<string, OrgThemeConfig>();
function getOrInitTheme(orgId: string, orgName: string): OrgThemeConfig {
  const existing = orgThemes.get(orgId);
  if (existing) return existing;
  const created = buildDefaultTheme(orgId, orgName);
  orgThemes.set(orgId, created);
  return created;
}

const orgTokens: OrgApiToken[] = [];

const orgWebhooks: OrgWebhook[] = [];

const orgBackups: OrgBackupSnapshot[] = [];

// 7. Operations: Institutional Mail, Visitors, Shared Resources
const institutionalMail: InstitutionalMailRecord[] = [];

const visitorLogs: VisitorLogRecord[] = [];

const sharedBookings: SharedResourceBooking[] = [];

const resourcesCatalog = [
  { name: 'Salle Conseil Plateau (16 places)', type: 'SALLE' as const, site: 'Dakar Plateau', capacity: '16 personnes · Visio 4K' },
  { name: 'Salle Formation Almadies (24 places)', type: 'SALLE' as const, site: 'Dakar Plateau', capacity: '24 personnes · Vidéoprojecteur' },
  { name: 'Véhicule SUV 4x4 DK-4821-AM', type: 'VEHICULE' as const, site: 'Diamniadio', capacity: '5 places + coffre matériel' },
  { name: 'Berline Direction DK-1092-AA', type: 'VEHICULE' as const, site: 'Dakar Plateau', capacity: '4 places · Chauffeur affecté' },
  { name: 'Kit Régie Audio & Streaming Mobile', type: 'MATERIEL_AV' as const, site: 'Dakar Plateau', capacity: '4 micros HF + table mixage' },
];

// 9. Chaîne des Ordres de Mission & Frais de Déplacement (Secteur Public / Sénégal)
const missionTariffs: MissionPerDiemTariff[] = [
  { zone: 'DAKAR_PERIPHERIE', zoneLabel: 'Dakar / Diamniadio / Thiès (Périphérie)', category: 'CAT_A_HAUTE_DIRECTION', categoryLabel: 'Cat. A (Directeurs, SG, Inspecteurs)', dailyRateFcfa: 25000, lodgingCeilingFcfa: 45000 },
  { zone: 'DAKAR_PERIPHERIE', zoneLabel: 'Dakar / Diamniadio / Thiès (Périphérie)', category: 'CAT_B_CADRE', categoryLabel: 'Cat. B (Chefs de Service, Cadres)', dailyRateFcfa: 18000, lodgingCeilingFcfa: 35000 },
  { zone: 'DAKAR_PERIPHERIE', zoneLabel: 'Dakar / Diamniadio / Thiès (Périphérie)', category: 'CAT_C_EXECUTION', categoryLabel: 'Cat. C (Agents, Chauffeurs, Logistique)', dailyRateFcfa: 12000, lodgingCeilingFcfa: 25000 },

  { zone: 'SENEGAL_INTERIEUR', zoneLabel: 'Intérieur du Sénégal (Régions)', category: 'CAT_A_HAUTE_DIRECTION', categoryLabel: 'Cat. A (Directeurs, SG, Inspecteurs)', dailyRateFcfa: 55000, lodgingCeilingFcfa: 65000 },
  { zone: 'SENEGAL_INTERIEUR', zoneLabel: 'Intérieur du Sénégal (Régions)', category: 'CAT_B_CADRE', categoryLabel: 'Cat. B (Chefs de Service, Cadres)', dailyRateFcfa: 40000, lodgingCeilingFcfa: 45000 },
  { zone: 'SENEGAL_INTERIEUR', zoneLabel: 'Intérieur du Sénégal (Régions)', category: 'CAT_C_EXECUTION', categoryLabel: 'Cat. C (Agents, Chauffeurs, Logistique)', dailyRateFcfa: 28000, lodgingCeilingFcfa: 30000 },

  { zone: 'UEMOA_AFRIQUE', zoneLabel: 'Zone UEMOA / Afrique', category: 'CAT_A_HAUTE_DIRECTION', categoryLabel: 'Cat. A (Directeurs, SG, Inspecteurs)', dailyRateFcfa: 145000, lodgingCeilingFcfa: 130000 },
  { zone: 'UEMOA_AFRIQUE', zoneLabel: 'Zone UEMOA / Afrique', category: 'CAT_B_CADRE', categoryLabel: 'Cat. B (Chefs de Service, Cadres)', dailyRateFcfa: 115000, lodgingCeilingFcfa: 95000 },
  { zone: 'UEMOA_AFRIQUE', zoneLabel: 'Zone UEMOA / Afrique', category: 'CAT_C_EXECUTION', categoryLabel: 'Cat. C (Agents, Chauffeurs, Logistique)', dailyRateFcfa: 85000, lodgingCeilingFcfa: 70000 },

  { zone: 'HORS_AFRIQUE', zoneLabel: 'Hors Afrique (Europe / International)', category: 'CAT_A_HAUTE_DIRECTION', categoryLabel: 'Cat. A (Directeurs, SG, Inspecteurs)', dailyRateFcfa: 210000, lodgingCeilingFcfa: 185000 },
  { zone: 'HORS_AFRIQUE', zoneLabel: 'Hors Afrique (Europe / International)', category: 'CAT_B_CADRE', categoryLabel: 'Cat. B (Chefs de Service, Cadres)', dailyRateFcfa: 170000, lodgingCeilingFcfa: 145000 },
  { zone: 'HORS_AFRIQUE', zoneLabel: 'Hors Afrique (Europe / International)', category: 'CAT_C_EXECUTION', categoryLabel: 'Cat. C (Agents, Chauffeurs, Logistique)', dailyRateFcfa: 130000, lodgingCeilingFcfa: 110000 },
];

const missionDestinationCities: MissionDestinationCity[] = [
  // Dakar & Périphérie
  { id: 'city-dkr', city: 'Dakar Plateau / Almadies', regionOrCountry: 'Dakar', zone: 'DAKAR_PERIPHERIE', distanceFromDakarKm: 12, tollRoundTripFcfa: 0, publicTransitRoundTripFcfa: 3000 },
  { id: 'city-diamniadio', city: 'Diamniadio (CICAD / Sphères)', regionOrCountry: 'Dakar', zone: 'DAKAR_PERIPHERIE', distanceFromDakarKm: 36, tollRoundTripFcfa: 3200, publicTransitRoundTripFcfa: 4000 },
  { id: 'city-rufisque', city: 'Rufisque / Bargny', regionOrCountry: 'Dakar', zone: 'DAKAR_PERIPHERIE', distanceFromDakarKm: 28, tollRoundTripFcfa: 2000, publicTransitRoundTripFcfa: 3000 },
  { id: 'city-thies', city: 'Thiès', regionOrCountry: 'Thiès', zone: 'DAKAR_PERIPHERIE', distanceFromDakarKm: 70, tollRoundTripFcfa: 4400, publicTransitRoundTripFcfa: 6000 },
  { id: 'city-mbour', city: 'Mbour / Saly', regionOrCountry: 'Thiès', zone: 'DAKAR_PERIPHERIE', distanceFromDakarKm: 84, tollRoundTripFcfa: 5400, publicTransitRoundTripFcfa: 7000 },

  // Intérieur du Sénégal (12 autres régions + pôles)
  { id: 'city-diourbel', city: 'Diourbel', regionOrCountry: 'Diourbel', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 146, tollRoundTripFcfa: 8000, publicTransitRoundTripFcfa: 10000 },
  { id: 'city-touba', city: 'Touba / Mbacké', regionOrCountry: 'Diourbel', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 194, tollRoundTripFcfa: 10400, publicTransitRoundTripFcfa: 12000 },
  { id: 'city-fatick', city: 'Fatick', regionOrCountry: 'Fatick', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 155, tollRoundTripFcfa: 6000, publicTransitRoundTripFcfa: 10000 },
  { id: 'city-kaolack', city: 'Kaolack', regionOrCountry: 'Kaolack', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 192, tollRoundTripFcfa: 6000, publicTransitRoundTripFcfa: 12000 },
  { id: 'city-kaffrine', city: 'Kaffrine', regionOrCountry: 'Kaffrine', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 256, tollRoundTripFcfa: 6000, publicTransitRoundTripFcfa: 15000 },
  { id: 'city-louga', city: 'Louga', regionOrCountry: 'Louga', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 203, tollRoundTripFcfa: 4400, publicTransitRoundTripFcfa: 12000 },
  { id: 'city-saint-louis', city: 'Saint-Louis', regionOrCountry: 'Saint-Louis', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 264, tollRoundTripFcfa: 4400, flightEstimateFcfa: 115000, publicTransitRoundTripFcfa: 16000 },
  { id: 'city-matam', city: 'Matam / Ourossogui', regionOrCountry: 'Matam', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 530, tollRoundTripFcfa: 10400, flightEstimateFcfa: 135000, publicTransitRoundTripFcfa: 28000 },
  { id: 'city-tamba', city: 'Tambacounda', regionOrCountry: 'Tambacounda', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 465, tollRoundTripFcfa: 6000, flightEstimateFcfa: 135000, publicTransitRoundTripFcfa: 24000 },
  { id: 'city-kedougou', city: 'Kédougou', regionOrCountry: 'Kédougou', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 702, tollRoundTripFcfa: 6000, flightEstimateFcfa: 165000, publicTransitRoundTripFcfa: 38000 },
  { id: 'city-kolda', city: 'Kolda', regionOrCountry: 'Kolda', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 670, tollRoundTripFcfa: 6000, flightEstimateFcfa: 145000, publicTransitRoundTripFcfa: 32000 },
  { id: 'city-sedhiou', city: 'Sédhiou', regionOrCountry: 'Sédhiou', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 560, tollRoundTripFcfa: 6000, publicTransitRoundTripFcfa: 28000 },
  { id: 'city-ziguinchor', city: 'Ziguinchor / Cap Skirring', regionOrCountry: 'Ziguinchor', zone: 'SENEGAL_INTERIEUR', distanceFromDakarKm: 454, tollRoundTripFcfa: 6000, flightEstimateFcfa: 145000, publicTransitRoundTripFcfa: 26000 },

  // Zone UEMOA / Afrique
  { id: 'city-nouakchott', city: 'Nouakchott', regionOrCountry: 'Mauritanie', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 550, tollRoundTripFcfa: 4400, flightEstimateFcfa: 260000, publicTransitRoundTripFcfa: 45000 },
  { id: 'city-bamako', city: 'Bamako', regionOrCountry: 'Mali (UEMOA)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 1280, tollRoundTripFcfa: 6000, flightEstimateFcfa: 340000, publicTransitRoundTripFcfa: 75000 },
  { id: 'city-abidjan', city: 'Abidjan', regionOrCountry: 'Côte d’Ivoire (UEMOA)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 2200, tollRoundTripFcfa: 0, flightEstimateFcfa: 390000 },
  { id: 'city-ouaga', city: 'Ouagadougou', regionOrCountry: 'Burkina Faso (UEMOA)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 2100, tollRoundTripFcfa: 0, flightEstimateFcfa: 410000 },
  { id: 'city-lome', city: 'Lomé', regionOrCountry: 'Togo (UEMOA)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 2650, tollRoundTripFcfa: 0, flightEstimateFcfa: 420000 },
  { id: 'city-cotonou', city: 'Cotonou', regionOrCountry: 'Bénin (UEMOA)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 2800, tollRoundTripFcfa: 0, flightEstimateFcfa: 430000 },
  { id: 'city-casablanca', city: 'Casablanca / Rabat', regionOrCountry: 'Maroc (Afrique)', zone: 'UEMOA_AFRIQUE', distanceFromDakarKm: 2300, tollRoundTripFcfa: 0, flightEstimateFcfa: 460000 },

  // Hors Afrique
  { id: 'city-paris', city: 'Paris', regionOrCountry: 'France', zone: 'HORS_AFRIQUE', distanceFromDakarKm: 4200, tollRoundTripFcfa: 0, flightEstimateFcfa: 680000 },
  { id: 'city-bruxelles', city: 'Bruxelles', regionOrCountry: 'Belgique (UE)', zone: 'HORS_AFRIQUE', distanceFromDakarKm: 4450, tollRoundTripFcfa: 0, flightEstimateFcfa: 720000 },
  { id: 'city-geneve', city: 'Genève', regionOrCountry: 'Suisse (ONU)', zone: 'HORS_AFRIQUE', distanceFromDakarKm: 4300, tollRoundTripFcfa: 0, flightEstimateFcfa: 760000 },
  { id: 'city-washington', city: 'Washington / New York', regionOrCountry: 'États-Unis', zone: 'HORS_AFRIQUE', distanceFromDakarKm: 6150, tollRoundTripFcfa: 0, flightEstimateFcfa: 1050000 },
];

const missionOrders: MissionOrderRecord[] = [];

// 9. Outil de Rédaction de Rapports de Mission & Rapports de Travail
const workReportTemplates: WorkReportTemplate[] = [
  {
    id: 'tpl-rpt-mission',
    code: 'TRM-MIS-01',
    type: 'RAPPORT_MISSION',
    title: 'Rapport de Mission Terrain & Déplacement Officiel',
    targetRoles: ['ALL'],
    defaultObjective: 'Compte rendu d’exécution, livrables terrain, écarts budgétaires et recommandations suite à l’ordre de mission.',
    contextPrompts: [
      'Conformément à l’ordre de mission référencé, la mission s’est déroulée sur le site cible en présence des équipes locales et partenaires institutionnels.',
      'Objectif principal : réaliser le contrôle opérationnel, collecter les pièces justificatives et coordonner les actions prioritaires avec le point focal régional.',
    ],
    achievementPrompts: [
      '• Tenue des réunions de cadrage et d’alignement avec les responsables de l’antenne / du site.',
      '• Vérification technique sur site, établissement du procès-verbal contradictoire et collecte des justificatifs comptables.',
      '• Remise du kit opérationnel / déploiement des livrables attendus dans le respect du calendrier imparti.',
    ],
    riskPrompts: [
      '• Contrainte logistique ou délai d’acheminement constaté sur place nécessitant une réorganisation du planning.',
      '• Besoin de mise à niveau d’équipements / connectivité relevé lors de l’inspection terrain.',
    ],
    recommendationPrompts: [
      '• Valider la liquidation financière des frais engagés et archiver les justificatifs au coffre-fort GED.',
      '• Programmer un point de suivi à J+15 avec le responsable local pour vérifier la levée des réserves.',
    ],
    suggestedKpis: [
      { label: 'Objectifs de mission réalisés', targetValue: '100', unit: '%' },
      { label: 'Justificatifs conformes transmis', targetValue: '100', unit: '%' },
      { label: 'Écart budget prévu / réel', targetValue: '<= 5', unit: '%' },
    ],
  },
  {
    id: 'tpl-rpt-hebdo',
    code: 'TRM-TRV-H01',
    type: 'RAPPORT_TRAVAIL_HEBDO',
    title: 'Rapport de Travail Hebdomadaire (Employé / Chargé de mission)',
    targetRoles: ['EMPLOYEE', 'MANAGER'],
    defaultObjective: 'Synthèse hebdomadaire des tâches exécutées, avancement des dossiers en cours, points de blocage et priorités S+1.',
    contextPrompts: [
      'Période couverte : semaine ouvrée complète selon le plan de charge validé par la hiérarchie.',
      'Périmètre : exécution des tâches assignées sur le tableau Kanban et traitement des dossiers opérationnels du service.',
    ],
    achievementPrompts: [
      '• Clôture des dossiers prioritaires assignés dans les délais convenus avec transmission des livrables.',
      '• Suivi quotidien des demandes entrantes, coordination logistique et mise à jour des fiches de suivi.',
      '• Participation aux points d’équipe et remontée des informations terrain.',
    ],
    riskPrompts: [
      '• Attente de retour ou de validation externe retardant la finalisation d’un dossier.',
      '• Charge ponctuelle élevée nécessitant un arbitrage sur les priorités de la semaine suivante.',
    ],
    recommendationPrompts: [
      '• Prioriser les tâches en statut « En révision » dès le début de la semaine prochaine.',
      '• Solliciter le visa N+1 sur les dossiers prêts afin de libérer les étapes aval.',
    ],
    suggestedKpis: [
      { label: 'Tâches clôturées sur la semaine', targetValue: '5', unit: 'tâches' },
      { label: 'Respect des échéances', targetValue: '95', unit: '%' },
    ],
  },
  {
    id: 'tpl-rpt-mensuel',
    code: 'TRM-TRV-M02',
    type: 'RAPPORT_TRAVAIL_MENSUEL',
    title: 'Rapport d’Activité Mensuel de Service (Manager / Chef de Pôle)',
    targetRoles: ['MANAGER', 'DIRECTION'],
    defaultObjective: 'Bilan mensuel consolidé du pôle : performance opérationnelle, charge d’équipe, KPIs et arbitrage Direction.',
    contextPrompts: [
      'Bilan mensuel des activités du pôle couvrant les opérations courantes, les missions terrain et les engagements clients/institutionnels.',
      'Analyse comparative entre les objectifs fixés en début de mois et les réalisations constatées par les équipes.',
    ],
    achievementPrompts: [
      '• Pilotage et validation des livrables majeurs de l’équipe dans le respect des standards qualité.',
      '• Coordination inter-services (RH, Finance SYSCOHADA, Logistique) et suivi des ordres de mission du pôle.',
      '• Amélioration continue des processus internes et accompagnement des collaborateurs.',
    ],
    riskPrompts: [
      '• Chevauchement de congés / missions nécessitant une réallocation temporaire des ressources.',
      '• Dérive potentielle de délai sur un chantier dépendant d’un prestataire externe.',
    ],
    recommendationPrompts: [
      '• Valider le plan de charge M+1 et sécuriser les disponibilités clés sur le planning partagé.',
      '• Arbitrer les demandes budgétaires et ressources additionnelles en comité de direction.',
    ],
    suggestedKpis: [
      { label: 'Taux d’exécution du plan mensuel', targetValue: '90', unit: '%' },
      { label: 'Délai moyen de traitement des validations', targetValue: '24', unit: 'h' },
      { label: 'Taux de conformité livrables', targetValue: '98', unit: '%' },
    ],
  },
  {
    id: 'tpl-rpt-projet',
    code: 'TRM-PRJ-03',
    type: 'RAPPORT_PROJET',
    title: 'Rapport d’Avancement Projet & Livrables',
    targetRoles: ['MANAGER', 'EMPLOYEE', 'DIRECTION'],
    defaultObjective: 'Point d’étape structuré sur les jalons du projet, le budget consommé, les risques critiques et les décisions attendues.',
    contextPrompts: [
      'Revue d’avancement du projet portant sur les jalons contractuels, les livrables techniques et la mobilisation des parties prenantes.',
    ],
    achievementPrompts: [
      '• Validation du jalon intermédiaire et recette des livrables avec les parties prenantes.',
      '• Avancement conforme des chantiers logistiques, techniques et documentaires.',
    ],
    riskPrompts: [
      '• Dépendance critique sur la livraison d’un sous-traitant ou la disponibilité d’un site.',
    ],
    recommendationPrompts: [
      '• Acter le passage au jalon suivant et confirmer le planning de déploiement final.',
    ],
    suggestedKpis: [
      { label: 'Avancement global projet', targetValue: '75', unit: '%' },
      { label: 'Jalons respectés dans les délais', targetValue: '100', unit: '%' },
    ],
  },
  {
    id: 'tpl-rpt-direction',
    code: 'TRM-DIR-04',
    type: 'RAPPORT_DIRECTION',
    title: 'Rapport Consolidé de Direction & Gouvernance',
    targetRoles: ['DIRECTION'],
    defaultObjective: 'Note de synthèse stratégique pour la Direction Générale / Conseil : résultats consolidés, arbitrages et feuille de route.',
    contextPrompts: [
      'Synthèse exécutive à destination de la Direction Générale et des instances de gouvernance regroupant les indicateurs clés des pôles.',
      'Évaluation transversale des engagements financiers, de la performance des équipes et de l’avancement des missions stratégiques.',
    ],
    achievementPrompts: [
      '• Consolidation des résultats opérationnels et financiers sur la période de référence.',
      '• Signature des conventions stratégiques, supervision des missions extérieures et suivi des pôles.',
    ],
    riskPrompts: [
      '• Exposition budgétaire ou tension de trésorerie à anticiper sur le prochain trimestre.',
      '• Risque de calendrier sur les projets structurants nécessitant un arbitrage exécutif.',
    ],
    recommendationPrompts: [
      '• Adopter les mesures d’optimisation des coûts de mission et renforcer le contrôle budgétaire DAGE.',
      '• Diffuser les orientations stratégiques aux managers de pôles via note de service.',
    ],
    suggestedKpis: [
      { label: 'Taux de réalisation stratégique', targetValue: '88', unit: '%' },
      { label: 'Maîtrise enveloppe missions', targetValue: '95', unit: '%' },
      { label: 'Indice de satisfaction interne', targetValue: '90', unit: '%' },
    ],
  },
];

const workReports: WorkReportRecord[] = [];

// 8. Superadmin Multi-Tenant Back-office (EF-190 à EF-197)
const tenantsList: TenantRecord[] = [];

const tenantInvoices: TenantInvoiceRecord[] = [];

const supportTickets: SupportTicketRecord[] = [];

const servicesHealth: ServiceHealthMetric[] = [
  { service: 'API & Passerelle Multi-Tenant', status: 'OPERATIONNEL', uptimePct: 99.98, latencyMs: 42 },
  { service: 'PostgreSQL RLS & Sauvegardes WAL', status: 'OPERATIONNEL', uptimePct: 99.99, latencyMs: 14 },
  { service: 'Moteur Workflow & Files BullMQ', status: 'OPERATIONNEL', uptimePct: 99.95, latencyMs: 28 },
  { service: 'Notifications SMTP / SMS Sénégal / Push', status: 'OPERATIONNEL', uptimePct: 99.82, latencyMs: 118 },
  { service: 'Stockage Objets GED & Antivirus', status: 'OPERATIONNEL', uptimePct: 99.97, latencyMs: 65 },
];

// --- Helpers ---

function calculateSenegalWorkingDays(startDate: string, endDate: string, halfDay: 'FULL' | 'MORNING' | 'AFTERNOON'): number {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;

  const holidayDates = new Set(senegalHolidays.map((h) => h.date));
  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const dow = cursor.getDay();
    const iso = cursor.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !holidayDates.has(iso)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  if (halfDay !== 'FULL' && count === 1) return 0.5;
  return count;
}

function pushNotification(params: {
  userId: string;
  organizationId: string;
  title: string;
  message: string;
  category: NotificationItem['category'];
  priority?: NotificationItem['priority'];
  targetSection?: string;
}): void {
  notificationsList.unshift({
    id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    userId: params.userId,
    organizationId: params.organizationId,
    title: params.title,
    message: params.message,
    category: params.category,
    priority: params.priority || 'NORMALE',
    channelsSent: ['IN_APP', 'EMAIL'],
    targetSection: params.targetSection,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

function canManageHr(actor: ActiveActorContext): boolean {
  return actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role);
}

function canApproveWorkflows(actor: ActiveActorContext): boolean {
  return (
    (actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) ||
    (actor.space === 'accounting' && actor.role === 'ACCOUNTANT')
  );
}

function buildDirectoryMembers(actor: ActiveActorContext): DirectoryMemberRecord[] {
  const all: DirectoryMemberRecord[] = [
    ...store.intranetUsers.map((u) => {
      const hr = hrProfiles.find((p) => p.userId === u.id);
      return {
        userId: u.id,
        name: u.name,
        email: u.email,
        phone: hr?.phone || '+221 77 000 00 00',
        space: 'intranet' as const,
        role: u.role,
        jobTitle: u.title,
        department: hr?.department || 'Organisation',
        site: hr?.site || 'Dakar Plateau',
        skills: u.role === 'OWNER' ? ['Stratégie', 'Gouvernance', 'SYSCOHADA'] : u.role === 'MANAGER' ? ['Événementiel', 'CRM', 'Pilotage'] : ['Logistique', 'Terrain', 'Protocole'],
        organizationId: u.organizationId,
        organizationName: u.organizationName,
        hidePersonalPhone: false,
        avatarUrl: resolveUserAvatarUrl(u.id, u.email) || u.avatarUrl,
      };
    }),
    ...store.accountingUsers.map((u) => ({
      userId: u.id,
      name: u.name,
      email: u.email,
      phone: '+221 77 312 45 80',
      space: 'accounting' as const,
      role: u.role,
      jobTitle: u.role === 'ACCOUNTANT' ? 'Directeur Financier' : 'Auditeur Externe',
      department: 'Finance & SYSCOHADA',
      site: 'Dakar Plateau',
      skills: ['SYSCOHADA', 'Fiscalité UEMOA', 'Audit'],
      organizationId: u.organizationId,
      organizationName: u.organizationName,
      hidePersonalPhone: u.role === 'READ_ONLY',
      avatarUrl: resolveUserAvatarUrl(u.id, u.email) || u.avatarUrl,
    })),
    ...store.instructorUsers.map((u) => ({
      userId: u.id,
      name: u.name,
      email: u.email,
      phone: '+221 77 510 30 20',
      space: 'instructor' as const,
      role: 'INSTRUCTOR',
      jobTitle: u.specialty,
      department: 'Formateurs Certifiés',
      site: u.city,
      skills: [u.specialty, 'Pédagogie', 'Certification'],
      organizationId: u.city,
      organizationName: `Formateur · ${u.city}`,
      hidePersonalPhone: false,
      avatarUrl: u.avatarUrl,
    })),
    ...store.providerUsers.map((u) => ({
      userId: u.id,
      name: u.name,
      email: u.email,
      phone: '+221 77 880 12 12',
      space: 'provider' as const,
      role: 'PROVIDER',
      jobTitle: u.roleTitle,
      department: 'Prestataires Partenaires',
      site: u.city,
      skills: [u.roleTitle, 'Événementiel'],
      organizationId: u.companyName,
      organizationName: u.companyName,
      hidePersonalPhone: false,
      avatarUrl: u.avatarUrl,
      companyLogoUrl: u.companyLogoUrl,
    })),
  ];

  if (actor.space === 'intranet') {
    return all.filter((m) => m.space === 'intranet' || m.space === 'accounting' || m.space === 'instructor' || m.space === 'provider');
  }
  if (actor.space === 'accounting' && actor.role !== 'READ_ONLY') {
    return all.filter((m) => m.userId === actor.id || m.space === 'intranet' || m.space === 'accounting');
  }
  return all.filter((m) => m.userId === actor.id);
}

// --- Registration ---

export function registerCahierModules(app: Express, deps: RegisterCahierDeps): void {
  const { getActiveActor, addAuditLog } = deps;

  function requireBusinessActor(req: Request, res: Response): ActiveActorContext | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    if (actor.space === 'superadmin') {
      res.status(403).json({
        error: 'Accès interdit au Superadmin : les données des entreprises, formateurs et prestataires sont isolées.',
      });
      return null;
    }
    return actor;
  }

  function requireInternalStaff(req: Request, res: Response): ActiveActorContext | null {
    const actor = requireBusinessActor(req, res);
    if (!actor) return null;
    const allowed =
      actor.space === 'intranet' ||
      (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role));
    if (!allowed) {
      res.status(403).json({
        error: 'Accès réservé aux collaborateurs internes et à la direction comptable.',
      });
      return null;
    }
    return actor;
  }

  function requireOperationsActor(req: Request, res: Response): ActiveActorContext | null {
    const actor = requireInternalStaff(req, res);
    if (!actor) return null;
    if (actor.space !== 'intranet' || !['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) {
      res.status(403).json({
        error: 'Module Courrier, Visiteurs & Ressources réservé au management et à la direction intranet.',
      });
      return null;
    }
    return actor;
  }

  // =========================================================================
  // 1. MODULE RH, CONGÉS, POINTAGE & ATTESTATIONS (EF-030 à EF-044)
  // =========================================================================
  function buildHrOverview(actor: ActiveActorContext): HrOverviewPayload {
    const canManage = canManageHr(actor);
    const actorCompanyOrgId = resolveCompanyOrgId(actor.organizationId);
    let visibleProfiles = canManage
      ? hrProfiles.filter(
          (p) => resolveCompanyOrgId(p.organizationId) === actorCompanyOrgId || p.userId === actor.id,
        )
      : hrProfiles.filter((p) => p.userId === actor.id);

    // Ensure non-seeded users still get a dynamic profile & leave balance
    let ownProfile = hrProfiles.find((p) => p.userId === actor.id) || null;
    if (!ownProfile) {
      ownProfile = {
        userId: actor.id,
        matricule: `TPD-${actor.id.slice(-3).toUpperCase()}`,
        name: actor.name,
        email: actor.email,
        phone: '+221 77 000 00 00',
        organizationId: actor.organizationId,
        department: actor.space === 'accounting' ? 'Finance & SYSCOHADA' : 'Direction Opérationnelle',
        service: actor.role,
        site: 'Dakar Plateau',
        jobTitle: actor.role,
        managerName: 'Direction Générale',
        contractType: 'CDI',
        hireDate: '2024-01-15',
        workCycle: 'FIXE_08_17',
        seniorityYears: 2,
      };
      hrProfiles.push(ownProfile);
      leaveBalances.push({
        userId: actor.id,
        leaveType: 'ANNUEL',
        acquiredDays: 24,
        usedDays: 2,
        pendingDays: 0,
        remainingDays: 22,
      });
      if (!canManage) visibleProfiles = [ownProfile];
    }

    const visibleProfilesWithAvatars = visibleProfiles.map((p) => ({
      ...p,
      avatarUrl: resolveUserAvatarUrl(p.userId, p.email) || p.avatarUrl,
    }));
    const ownProfileWithAvatar = ownProfile
      ? { ...ownProfile, avatarUrl: resolveUserAvatarUrl(ownProfile.userId, ownProfile.email) || ownProfile.avatarUrl }
      : null;

    const visibleUserIds = new Set(visibleProfiles.map((p) => p.userId));
    const balances = leaveBalances.filter((b) => visibleUserIds.has(b.userId));
    const visibleLeaves = leaveRequests
      .filter((r) => visibleUserIds.has(r.userId))
      .map((r) => ({ ...r, userAvatarUrl: resolveUserAvatarUrl(r.userId) }));
    const visibleAttendance = attendanceEntries
      .filter((a) => visibleUserIds.has(a.userId))
      .map((a) => ({ ...a, userAvatarUrl: resolveUserAvatarUrl(a.userId) }));
    const visibleAttestations = hrAttestations
      .filter((a) => visibleUserIds.has(a.userId))
      .map((a) => ({ ...a, userAvatarUrl: resolveUserAvatarUrl(a.userId) }));

    const alerts: HrAlertItem[] = [];
    for (const p of visibleProfilesWithAvatars) {
      if (p.contractEndDate) {
        alerts.push({
          id: `al-cdd-${p.userId}`,
          userId: p.userId,
          userName: p.name,
          userAvatarUrl: p.avatarUrl,
          category: 'FIN_CDD',
          dueDate: p.contractEndDate,
          severity: 'WARNING',
          message: `Échéance CDD prévue le ${p.contractEndDate} — renouvellement ou CDI à anticiper.`,
        });
      }
      if (p.medicalVisitDate) {
        alerts.push({
          id: `al-med-${p.userId}`,
          userId: p.userId,
          userName: p.name,
          userAvatarUrl: p.avatarUrl,
          category: 'VISITE_MEDICALE',
          dueDate: p.medicalVisitDate,
          severity: 'INFO',
          message: `Visite médicale annuelle programmée pour le ${p.medicalVisitDate}.`,
        });
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const companyOrgId = resolveCompanyOrgId(actor.organizationId);
    const visibleCheckpoints = canManage
      ? attendanceQrCheckpoints
          .filter((cp) => resolveCompanyOrgId(cp.organizationId) === companyOrgId)
          .map((cp) => toPublicQrCheckpoint(cp, todayIso))
      : [];

    return {
      profiles: visibleProfilesWithAvatars,
      ownProfile: ownProfileWithAvatar,
      leaveRules,
      holidays: senegalHolidays,
      balances,
      leaveRequests: visibleLeaves,
      attendance: visibleAttendance,
      attestations: visibleAttestations,
      alerts,
      qrCheckpoints: visibleCheckpoints,
      canManageTeam: canManage,
      stats: {
        headcount: visibleProfiles.length,
        pendingLeaves: visibleLeaves.filter((l) => l.status === 'EN_ATTENTE').length,
        approvedDaysThisMonth: visibleLeaves
          .filter((l) => l.status === 'APPROUVE')
          .reduce((s, l) => s + l.workingDays, 0),
        presentToday: visibleAttendance.filter((a) => a.date === todayIso).length,
        alertsCount: alerts.length,
      },
    };
  }

  app.get('/api/hr/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildHrOverview(actor));
  });

  function buildSharedAvailability(actor: ActiveActorContext): SharedAvailabilityPayload {
    const leaveShortLabels: Record<LeaveTypeCode, string> = {
      ANNUEL: 'Congé annuel',
      MALADIE: 'Congé maladie',
      MATERNITE_PATERNITE: 'Congé maternité / paternité',
      MARIAGE: 'Permission mariage',
      DECES: 'Permission familiale',
      RECUPERATION: 'Récupération',
      MISSION: 'Ordre de mission',
      SANS_SOLDE: 'Congé sans solde',
    };

    const statusLabels: Record<LeaveRequestRecord['status'], string> = {
      EN_ATTENTE: 'En attente de validation',
      APPROUVE_N1: 'Validé N+1',
      APPROUVE: 'Validé RH',
      REJETE: 'Refusé',
      ANNULE: 'Annulé',
    };

    let permissionScope: SharedAvailabilityPermissionScope = 'SELF_ONLY';
    let permissionTitle = 'Vue personnelle uniquement';
    let permissionDescription =
      'Votre rôle externe ne donne pas accès au calendrier interne des absences du personnel. Seules vos propres absences et les jours fériés officiels du Sénégal sont affichés.';
    let canViewLeaveReasons = false;
    let canViewPendingLeaves = false;

    if (actor.space === 'intranet' && (actor.role === 'OWNER' || actor.role === 'DIRECTION')) {
      permissionScope = 'FULL_ORG';
      permissionTitle = 'Direction & Administration RH — Visibilité intégrale';
      permissionDescription =
        'Accès complet multi-départements aux absences validées et demandes en attente avec motifs et natures de congés.';
      canViewLeaveReasons = true;
      canViewPendingLeaves = true;
    } else if (
      (actor.space === 'intranet' && actor.role === 'MANAGER') ||
      (actor.space === 'accounting' && actor.role === 'ACCOUNTANT')
    ) {
      permissionScope = 'TEAM_MANAGER';
      permissionTitle = 'Manager d’équipe — Visibilité organisationnelle (données médicales protégées)';
      permissionDescription =
        'Vous visualisez les absences validées et demandes en attente de votre organisation. Les motifs médicaux des collaborateurs restent strictement confidentiels.';
      canViewLeaveReasons = true;
      canViewPendingLeaves = true;
    } else if (
      (actor.space === 'intranet' && actor.role === 'EMPLOYEE') ||
      (actor.space === 'accounting' && actor.role === 'READ_ONLY')
    ) {
      permissionScope = 'COLLEAGUE_MASKED';
      permissionTitle = 'Collaborateur — Disponibilités anonymisées (RGPD / CDP)';
      permissionDescription =
        'Vous visualisez uniquement les créneaux d’indisponibilité validés de vos collègues sans exposition des motifs ni des demandes en attente.';
      canViewLeaveReasons = false;
      canViewPendingLeaves = false;
    }

    // Build colleague list strictly scoped by HR permissions
    const rawColleagues: SharedColleagueProfile[] = [];
    const seenUserIds = new Set<string>();

    const addProfile = (p: {
      userId: string;
      name: string;
      jobTitle: string;
      department: string;
      site: string;
      organizationId: string;
    }) => {
      if (seenUserIds.has(p.userId)) return;
      seenUserIds.add(p.userId);
      rawColleagues.push({
        userId: p.userId,
        name: p.name,
        jobTitle: p.jobTitle,
        department: p.department,
        site: p.site,
        avatarUrl: resolveUserAvatarUrl(p.userId),
        isSelf: p.userId === actor.id,
      });
    };

    if (permissionScope === 'FULL_ORG') {
      hrProfiles.forEach(addProfile);
      store.intranetUsers.forEach((u) =>
        addProfile({
          userId: u.id,
          name: u.name,
          jobTitle: u.title,
          department: 'Intranet & Projets',
          site: 'Dakar Plateau',
          organizationId: u.organizationId,
        }),
      );
      store.accountingUsers.forEach((u) =>
        addProfile({
          userId: u.id,
          name: u.name,
          jobTitle: u.role === 'ACCOUNTANT' ? 'Directeur Financier' : 'Auditeur SYSCOHADA',
          department: 'Finance & SYSCOHADA',
          site: 'Dakar Plateau',
          organizationId: u.organizationId,
        }),
      );
    } else if (permissionScope === 'TEAM_MANAGER' || permissionScope === 'COLLEAGUE_MASKED') {
      hrProfiles
        .filter((p) => p.organizationId === actor.organizationId || p.userId === actor.id)
        .forEach(addProfile);
      if (actor.space === 'intranet') {
        store.intranetUsers
          .filter((u) => u.organizationId === actor.organizationId)
          .forEach((u) =>
            addProfile({
              userId: u.id,
              name: u.name,
              jobTitle: u.title,
              department: 'Équipe Intranet',
              site: 'Dakar Plateau',
              organizationId: u.organizationId,
            }),
          );
      } else if (actor.space === 'accounting') {
        store.accountingUsers
          .filter((u) => u.organizationId === actor.organizationId)
          .forEach((u) =>
            addProfile({
              userId: u.id,
              name: u.name,
              jobTitle: u.role === 'ACCOUNTANT' ? 'Directeur Financier' : 'Auditeur SYSCOHADA',
              department: 'Finance & SYSCOHADA',
              site: 'Dakar Plateau',
              organizationId: u.organizationId,
            }),
          );
      }
    }

    // Always ensure the active user appears in the matrix (at first position)
    if (!seenUserIds.has(actor.id)) {
      const existingHr = hrProfiles.find((p) => p.userId === actor.id);
      addProfile({
        userId: actor.id,
        name: actor.name,
        jobTitle: existingHr?.jobTitle || actor.role,
        department: existingHr?.department || actor.organizationName,
        site: existingHr?.site || 'Dakar Plateau',
        organizationId: actor.organizationId,
      });
    }

    const colleagues = [...rawColleagues].sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      return a.name.localeCompare(b.name, 'fr');
    });

    const visibleUserIds = new Set(colleagues.map((c) => c.userId));

    const unavailabilities: SharedUnavailabilityBlock[] = [];
    for (const leave of leaveRequests) {
      if (leave.status === 'REJETE' || leave.status === 'ANNULE') continue;
      if (!visibleUserIds.has(leave.userId)) continue;

      const isSelf = leave.userId === actor.id;

      // Employees & Read-Only cannot view colleague pending requests
      if (!isSelf && !canViewPendingLeaves && leave.status === 'EN_ATTENTE') {
        continue;
      }

      if (isSelf || permissionScope === 'FULL_ORG') {
        unavailabilities.push({
          id: leave.id,
          userId: leave.userId,
          userName: leave.userName,
          userAvatarUrl: resolveUserAvatarUrl(leave.userId),
          department: leave.department,
          site: leave.site,
          startDate: leave.startDate,
          endDate: leave.endDate,
          halfDay: leave.halfDay,
          status: leave.status,
          statusLabel: statusLabels[leave.status],
          displayLabel: leaveShortLabels[leave.leaveType] || leave.leaveType,
          leaveType: leave.leaveType,
          reason: leave.reason,
          masked: false,
          isSelf,
        });
        continue;
      }

      if (permissionScope === 'TEAM_MANAGER') {
        const isMedicalPrivate = leave.leaveType === 'MALADIE';
        unavailabilities.push({
          id: leave.id,
          userId: leave.userId,
          userName: leave.userName,
          userAvatarUrl: resolveUserAvatarUrl(leave.userId),
          department: leave.department,
          site: leave.site,
          startDate: leave.startDate,
          endDate: leave.endDate,
          halfDay: leave.halfDay,
          status: leave.status,
          statusLabel: statusLabels[leave.status],
          displayLabel: isMedicalPrivate
            ? 'Absence santé (confidentiel RH)'
            : leaveShortLabels[leave.leaveType] || 'Absence',
          leaveType: isMedicalPrivate ? undefined : leave.leaveType,
          reason: isMedicalPrivate ? undefined : leave.reason,
          masked: isMedicalPrivate,
          isSelf: false,
        });
        continue;
      }

      // COLLEAGUE_MASKED: approved / N1 validated absences only, strict privacy masking
      unavailabilities.push({
        id: leave.id,
        userId: leave.userId,
        userName: leave.userName,
        userAvatarUrl: resolveUserAvatarUrl(leave.userId),
        department: leave.department,
        site: leave.site,
        startDate: leave.startDate,
        endDate: leave.endDate,
        halfDay: leave.halfDay,
        status: leave.status,
        statusLabel: 'Indisponible',
        displayLabel: 'Indisponible (Absence validée)',
        masked: true,
        isSelf: false,
      });
    }

    return {
      permissionScope,
      permissionTitle,
      permissionDescription,
      canViewLeaveReasons,
      canViewPendingLeaves,
      colleagues,
      unavailabilities,
      holidays: senegalHolidays,
    };
  }

  app.get('/api/planning/shared-availability', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildSharedAvailability(actor));
  });

  app.post('/api/hr/leaves', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as {
      leaveType?: LeaveTypeCode;
      startDate?: string;
      endDate?: string;
      halfDay?: 'FULL' | 'MORNING' | 'AFTERNOON';
      reason?: string;
      attachmentLabel?: string;
    };
    if (!body.leaveType || !body.startDate || !body.endDate || !body.reason?.trim()) {
      return res.status(400).json({ error: 'Type, dates et motif requis.' });
    }
    const halfDay = body.halfDay || 'FULL';
    const workingDays = calculateSenegalWorkingDays(body.startDate, body.endDate, halfDay);
    if (workingDays <= 0) {
      return res.status(400).json({ error: 'Aucun jour ouvré dans la plage sélectionnée (week-ends et jours fériés exclus).' });
    }

    // Overlap detection (EF-033)
    const overlap = leaveRequests.find(
      (r) =>
        r.userId === actor.id &&
        r.status !== 'REJETE' &&
        r.status !== 'ANNULE' &&
        !(body.endDate! < r.startDate || body.startDate! > r.endDate),
    );
    if (overlap) {
      return res.status(409).json({ error: `Chevauchement détecté avec la demande ${overlap.reference}.` });
    }

    // Balance check for annual leave
    if (body.leaveType === 'ANNUEL') {
      const bal = leaveBalances.find((b) => b.userId === actor.id && b.leaveType === 'ANNUEL');
      if (bal && bal.remainingDays < workingDays) {
        return res.status(400).json({
          error: `Solde insuffisant (${bal.remainingDays} j disponibles pour ${workingDays} j demandés).`,
        });
      }
      if (bal) {
        bal.pendingDays += workingDays;
        bal.remainingDays = Math.max(0, bal.acquiredDays - bal.usedDays - bal.pendingDays);
      }
    }

    const profile = hrProfiles.find((p) => p.userId === actor.id);
    const reqRecord: LeaveRequestRecord = {
      id: `lvr-${Date.now()}`,
      reference: `CNG-2026-${String(leaveRequests.length + 42).padStart(3, '0')}`,
      userId: actor.id,
      userName: actor.name,
      organizationId: actor.organizationId,
      department: profile?.department || 'Équipe',
      site: profile?.site || 'Dakar Plateau',
      leaveType: body.leaveType,
      startDate: body.startDate,
      endDate: body.endDate,
      halfDay,
      workingDays,
      reason: body.reason.trim(),
      attachmentLabel: body.attachmentLabel?.trim() || undefined,
      status: 'EN_ATTENTE',
      currentApproverName: profile?.managerName || 'Direction Générale',
      createdAt: new Date().toISOString(),
    };
    leaveRequests.unshift(reqRecord);

    const targetMgrId = findOrgManagerUserId(actor.organizationId, actor.id);
    if (targetMgrId) {
      pushNotification({
        userId: targetMgrId,
        organizationId: actor.organizationId,
        title: `Nouvelle demande de congé ${reqRecord.reference}`,
        message: `${actor.name} demande ${workingDays} jour(s) (${body.startDate} → ${body.endDate}).`,
        category: 'RH',
        priority: 'HAUTE',
        targetSection: 'hr',
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'HR_LEAVE_REQUESTED',
      target: reqRecord.reference,
      details: `${workingDays} jour(s) (${body.leaveType}) du ${body.startDate} au ${body.endDate}`,
      severity: 'INFO',
    });

    return res.status(201).json({ request: reqRecord, ...buildHrOverview(actor) });
  });

  app.patch('/api/hr/leaves/:id/decision', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const leave = leaveRequests.find((l) => l.id === req.params.id);
    if (!leave) return res.status(404).json({ error: 'Demande de congé introuvable.' });

    const body = req.body as { decision: 'APPROUVE' | 'REJETE' | 'ANNULE'; note?: string };
    if (body.decision === 'ANNULE') {
      if (leave.userId !== actor.id && !canManageHr(actor)) {
        return res.status(403).json({ error: 'Annulation non autorisée.' });
      }
    } else if (!canManageHr(actor)) {
      return res.status(403).json({ error: 'Seul un manager ou la direction peut approuver/rejeter.' });
    }

    const bal = leaveBalances.find((b) => b.userId === leave.userId && b.leaveType === leave.leaveType);
    if (bal && leave.status === 'EN_ATTENTE') {
      bal.pendingDays = Math.max(0, bal.pendingDays - leave.workingDays);
      if (body.decision === 'APPROUVE') {
        bal.usedDays += leave.workingDays;
      }
      bal.remainingDays = Math.max(0, bal.acquiredDays - bal.usedDays - bal.pendingDays);
    }

    leave.status = body.decision;
    leave.decidedByName = actor.name;
    leave.decidedAt = new Date().toISOString();
    leave.decisionNote = body.note?.trim() || undefined;

    pushNotification({
      userId: leave.userId,
      organizationId: leave.organizationId,
      title: `Congé ${leave.reference} : ${body.decision === 'APPROUVE' ? 'Approuvé' : body.decision === 'REJETE' ? 'Refusé' : 'Annulé'}`,
      message: body.note?.trim() || `Décision enregistrée par ${actor.name}.`,
      category: 'RH',
      priority: body.decision === 'APPROUVE' ? 'NORMALE' : 'HAUTE',
      targetSection: 'hr',
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `HR_LEAVE_${body.decision}`,
      target: leave.reference,
      details: `${leave.userName} (${leave.workingDays}j)`,
      severity: 'INFO',
    });

    return res.json(buildHrOverview(actor));
  });

  app.post('/api/hr/attendance/clock', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as {
      action: 'IN' | 'OUT';
      site?: string;
      mode?: 'DECLARATIF' | 'QR_SITE' | 'BADGEUSE';
      status?: 'PRESENT' | 'RETARD' | 'TELETRAVAIL';
      note?: string;
    };
    const todayIso = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toTimeString().slice(0, 5);

    if (body.action === 'OUT') {
      const existing = attendanceEntries.find((a) => a.userId === actor.id && !a.checkOutTime);
      if (existing) {
        existing.checkOutTime = nowTime;
      }
      return res.json(buildHrOverview(actor));
    }

    const entry: AttendanceEntry = {
      id: `att-${Date.now()}`,
      userId: actor.id,
      userName: actor.name,
      organizationId: actor.organizationId,
      date: todayIso,
      checkInTime: nowTime,
      site: body.site || 'Dakar Plateau',
      mode: body.mode || 'DECLARATIF',
      overtimeHours: 0,
      status: body.status || 'PRESENT',
      note: body.note?.trim() || undefined,
    };
    attendanceEntries.unshift(entry);
    return res.status(201).json(buildHrOverview(actor));
  });

  app.get('/api/public/attendance/qr-resolve', (req: Request, res: Response) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
    const check = verifyAttendanceQrToken(rawToken);
    if (!check.valid || !check.checkpoint) {
      return res.status(400).json({
        valid: false,
        error: check.error || 'QR Code de pointage invalide.',
      });
    }

    const cp = check.checkpoint;
    const actor = getActiveActor(req);
    const isInternalEmployee =
      Boolean(actor) &&
      (actor!.space === 'intranet' ||
        (actor!.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor!.role)));

    let employeePayload:
      | {
          userId: string;
          name: string;
          email: string;
          role: string;
          space: ActiveActorContext['space'];
          organizationId: string;
          organizationName: string;
          matricule?: string;
          jobTitle?: string;
          department?: string;
          avatarUrl?: string;
        }
      | undefined;
    let sameOrganization = false;
    let activeShift: AttendanceEntry | null = null;
    let recentEntries: AttendanceEntry[] = [];

    if (actor) {
      const hrProf = hrProfiles.find((p) => p.userId === actor.id);
      const avatarUrl = resolveUserAvatarUrl(actor.id, actor.email);
      sameOrganization =
        isInternalEmployee &&
        resolveCompanyOrgId(actor.organizationId) === resolveCompanyOrgId(cp.organizationId);
      employeePayload = {
        userId: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        space: actor.space,
        organizationId: actor.organizationId,
        organizationName: actor.organizationName,
        matricule: hrProf?.matricule,
        jobTitle: hrProf?.jobTitle,
        department: hrProf?.department,
        avatarUrl,
      };
      if (sameOrganization) {
        const myEntries = attendanceEntries
          .filter((a) => a.userId === actor.id)
          .map((a) => ({ ...a, userAvatarUrl: avatarUrl }));
        activeShift = myEntries.find((a) => !a.checkOutTime) || null;
        recentEntries = myEntries.slice(0, 6);
      }
    }

    return res.json({
      valid: true,
      checkpoint: {
        id: cp.id,
        code: cp.code,
        label: cp.label,
        siteName: cp.siteName,
        organizationId: cp.organizationId,
        organizationName: cp.organizationName,
        tokenVersion: cp.tokenVersion,
        active: cp.active,
      },
      employee: employeePayload,
      sameOrganization,
      activeShift,
      recentEntries,
    });
  });

  app.post('/api/hr/attendance/qr-clock', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const body = req.body as {
      token?: string;
      action?: 'IN' | 'OUT';
      status?: 'PRESENT' | 'RETARD' | 'TELETRAVAIL';
      note?: string;
    };

    const check = verifyAttendanceQrToken(String(body.token || ''));
    if (!check.valid || !check.checkpoint) {
      return res.status(400).json({
        error: check.error || 'QR Code invalide ou expiré. Veuillez scanner le QR Code officiel.',
      });
    }

    const cp = check.checkpoint;
    if (resolveCompanyOrgId(actor.organizationId) !== resolveCompanyOrgId(cp.organizationId)) {
      return res.status(403).json({
        error: `Accès refusé : ce QR Code appartient à ${cp.organizationName}. Veuillez vous connecter avec un compte employé de cette entreprise.`,
      });
    }

    const action = body.action === 'OUT' ? 'OUT' : 'IN';
    const todayIso = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toTimeString().slice(0, 5);
    const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';

    if (action === 'OUT') {
      const existing = attendanceEntries.find((a) => a.userId === actor.id && !a.checkOutTime);
      if (!existing) {
        return res.status(400).json({
          error: 'Aucun pointage d’arrivée ouvert à clôturer pour le moment.',
        });
      }
      existing.checkOutTime = nowTime;
      if (cleanNote) {
        existing.note = existing.note ? `${existing.note} · Sortie: ${cleanNote}` : `Sortie: ${cleanNote}`;
      }
      addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'HR_QR_ATTENDANCE_OUT',
        target: cp.code,
        details: `Sortie pointée via QR (${cp.siteName}) à ${nowTime}`,
        severity: 'INFO',
      });
      const myEntries = attendanceEntries.filter((a) => a.userId === actor.id);
      return res.json({
        entry: existing,
        activeShift: null,
        recentEntries: myEntries.slice(0, 6),
        checkpoint: {
          id: cp.id,
          code: cp.code,
          label: cp.label,
          siteName: cp.siteName,
          organizationName: cp.organizationName,
        },
      });
    }

    const alreadyOpen = attendanceEntries.find((a) => a.userId === actor.id && !a.checkOutTime);
    if (alreadyOpen) {
      return res.status(400).json({
        error: `Vous êtes déjà en poste depuis ${alreadyOpen.checkInTime} (${alreadyOpen.site}). Pointez votre sortie avant un nouveau pointage d’arrivée.`,
      });
    }

    const allowedStatuses = new Set(['PRESENT', 'RETARD', 'TELETRAVAIL']);
    const resolvedStatus = allowedStatuses.has(String(body.status))
      ? (body.status as 'PRESENT' | 'RETARD' | 'TELETRAVAIL')
      : 'PRESENT';

    const entry: AttendanceEntry = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      userId: actor.id,
      userName: actor.name,
      organizationId: actor.organizationId,
      date: todayIso,
      checkInTime: nowTime,
      site: cp.siteName,
      mode: 'QR_SITE',
      overtimeHours: 0,
      status: resolvedStatus,
      note: cleanNote || `Pointage QR · ${cp.label}`,
      qrCheckpointId: cp.id,
      qrCheckpointCode: cp.code,
      verifiedViaQr: true,
    };
    attendanceEntries.unshift(entry);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'HR_QR_ATTENDANCE_IN',
      target: cp.code,
      details: `Arrivée pointée via QR (${cp.siteName}) à ${nowTime}`,
      severity: 'INFO',
    });

    const myEntries = attendanceEntries.filter((a) => a.userId === actor.id);
    return res.status(201).json({
      entry,
      activeShift: entry,
      recentEntries: myEntries.slice(0, 6),
      checkpoint: {
        id: cp.id,
        code: cp.code,
        label: cp.label,
        siteName: cp.siteName,
        organizationName: cp.organizationName,
      },
    });
  });

  app.post('/api/hr/attendance/qr-checkpoints', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) {
      return res.status(403).json({ error: 'Gestion des QR Codes réservée à la Direction / RH.' });
    }

    const body = req.body as { siteName?: string; label?: string };
    const siteName = typeof body.siteName === 'string' ? body.siteName.trim().slice(0, 100) : '';
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 140) : '';
    if (!siteName || !label) {
      return res.status(400).json({ error: 'Nom du site et libellé de la borne QR requis.' });
    }

    const companyOrgId = resolveCompanyOrgId(actor.organizationId);
    const shortSite =
      siteName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 4) || 'SITE';
    const seq = String(attendanceQrCheckpoints.length + 1).padStart(2, '0');
    const cp: AttendanceQrCheckpointInternal = {
      id: `qrpt-${Date.now()}`,
      code: `TPD-${shortSite}-${seq}`,
      label,
      siteName,
      organizationId: companyOrgId,
      organizationName: actor.organizationName || 'Teranga Prestige Digital',
      tokenVersion: 1,
      active: true,
      checkpointSecret: crypto.randomBytes(32).toString('hex'),
      createdByName: actor.name,
      createdAt: new Date().toISOString(),
    };
    attendanceQrCheckpoints.unshift(cp);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'HR_QR_CHECKPOINT_CREATED',
      target: cp.code,
      details: `${cp.label} (${cp.siteName})`,
      severity: 'INFO',
    });

    return res.status(201).json(buildHrOverview(actor));
  });

  app.post('/api/hr/attendance/qr-checkpoints/:id/rotate', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) {
      return res.status(403).json({ error: 'Action réservée à la Direction / RH.' });
    }

    const cp = attendanceQrCheckpoints.find((c) => c.id === req.params.id);
    if (!cp || resolveCompanyOrgId(cp.organizationId) !== resolveCompanyOrgId(actor.organizationId)) {
      return res.status(404).json({ error: 'Borne QR introuvable.' });
    }

    cp.tokenVersion += 1;
    cp.checkpointSecret = crypto.randomBytes(32).toString('hex');
    cp.rotatedAt = new Date().toISOString();

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'HR_QR_CHECKPOINT_ROTATED',
      target: cp.code,
      details: `Nouvelle version v${cp.tokenVersion} — anciens QR révoqués.`,
      severity: 'WARNING',
    });

    return res.json(buildHrOverview(actor));
  });

  app.patch('/api/hr/attendance/qr-checkpoints/:id/toggle', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) {
      return res.status(403).json({ error: 'Action réservée à la Direction / RH.' });
    }

    const cp = attendanceQrCheckpoints.find((c) => c.id === req.params.id);
    if (!cp || resolveCompanyOrgId(cp.organizationId) !== resolveCompanyOrgId(actor.organizationId)) {
      return res.status(404).json({ error: 'Borne QR introuvable.' });
    }

    cp.active = !cp.active;
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: cp.active ? 'HR_QR_CHECKPOINT_ENABLED' : 'HR_QR_CHECKPOINT_DISABLED',
      target: cp.code,
      details: `${cp.label} (${cp.active ? 'actif' : 'suspendu'})`,
      severity: 'INFO',
    });

    return res.json(buildHrOverview(actor));
  });

  app.post('/api/hr/attestations', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as { type?: 'TRAVAIL' | 'CONGE' | 'SALAIRE' | 'STAGE' };
    const attestation: HrAttestationRecord = {
      id: `ats-${Date.now()}`,
      reference: `ATT-2026-${String(hrAttestations.length + 20).padStart(3, '0')}`,
      userId: actor.id,
      userName: actor.name,
      type: body.type || 'TRAVAIL',
      issuedAt: new Date().toISOString().slice(0, 10),
      verificationCode: `QR-TPD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      signedBy: 'Direction Générale · Cachet Électronique',
    };
    hrAttestations.unshift(attestation);
    return res.status(201).json({ attestation, ...buildHrOverview(actor) });
  });

  // =========================================================================
  // 2. MODULE DEMANDES & CIRCUITS DE VALIDATION (EF-090 à EF-099)
  // =========================================================================
  function buildWorkflowsOverview(actor: ActiveActorContext): WorkflowsOverviewPayload {
    const canApprove = canApproveWorkflows(actor);
    const canConfigure = actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role);

    const requests = workflowInstances
      .filter((r) => {
        if (canApprove) {
          return r.organizationId === actor.organizationId || r.requesterId === actor.id || r.space === 'intranet';
        }
        return r.requesterId === actor.id;
      })
      .map((r) => ({
        ...r,
        requesterAvatarUrl: resolveUserAvatarUrl(r.requesterId),
        comments: r.comments.map((c) => ({
          ...c,
          authorAvatarUrl: resolveUserAvatarUrl(c.authorId),
        })),
      }));

    const inboxRequests = canApprove
      ? requests.filter((r) => r.status === 'EN_ATTENTE' || r.status === 'COMPLEMENT_REQUIS')
      : [];

    const orgDelegations = delegations.filter(
      (d) => d.organizationId === actor.organizationId || d.delegatorUserId === actor.id || d.delegateUserId === actor.id,
    );

    return {
      templates: formTemplates,
      requests,
      inboxRequests,
      delegations: orgDelegations,
      canConfigure,
      canApprove,
      stats: {
        myPending: requests.filter((r) => r.requesterId === actor.id && r.status === 'EN_ATTENTE').length,
        toApproveCount: inboxRequests.length,
        approvedCount: requests.filter((r) => r.status === 'APPROUVEE').length,
        avgTurnaroundHours: 14,
      },
    };
  }

  app.get('/api/workflows/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildWorkflowsOverview(actor));
  });

  app.post('/api/workflows/requests', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as {
      templateId?: string;
      title?: string;
      category?: WorkflowCategory;
      amountFcfa?: number;
      formValues?: Record<string, string>;
    };
    const template = formTemplates.find((t) => t.id === body.templateId) || formTemplates[0];
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'L’objet de la demande est requis.' });
    }
    const now = new Date().toISOString();
    const deadline = new Date(Date.now() + template.slaHours * 3600 * 1000).toISOString();
    const record: WorkflowInstanceRecord = {
      id: `wf-${Date.now()}`,
      reference: `DEM-2026-${String(workflowInstances.length + 105).padStart(3, '0')}`,
      templateId: template.id,
      templateVersion: template.version,
      category: body.category || template.category,
      title: body.title.trim(),
      requesterId: actor.id,
      requesterName: actor.name,
      organizationId: actor.organizationId,
      space: actor.space,
      department: actor.organizationName,
      amountFcfa: body.amountFcfa ? Number(body.amountFcfa) : undefined,
      formValues: body.formValues || {},
      steps: template.approvalSteps,
      currentStepIndex: 0,
      currentApproverRole: template.approvalSteps[0] || 'Direction',
      status: 'EN_ATTENTE',
      slaDeadlineAt: deadline,
      history: [
        {
          id: `wfh-${Date.now()}`,
          stepLabel: 'Dépôt initial',
          actorId: actor.id,
          actorName: actor.name,
          action: 'SOUMIS',
          comment: 'Demande soumise dans le circuit de validation.',
          timestamp: now,
        },
      ],
      comments: [],
      createdAt: now,
      updatedAt: now,
    };
    workflowInstances.unshift(record);

    const targetMgrId = findOrgManagerUserId(actor.organizationId, actor.id);
    if (targetMgrId) {
      pushNotification({
        userId: targetMgrId,
        organizationId: actor.organizationId,
        title: `Nouvelle demande à valider (${record.reference})`,
        message: `${actor.name} : ${record.title}`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        targetSection: 'workflows',
      });
    }

    return res.status(201).json({ instance: record, ...buildWorkflowsOverview(actor) });
  });

  app.patch('/api/workflows/requests/:id/action', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const wf = workflowInstances.find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Demande introuvable.' });

    const body = req.body as {
      action: 'APPROUVE' | 'REJETE' | 'COMPLEMENT' | 'ANNULE';
      comment?: string;
    };
    if (body.action !== 'ANNULE' && !canApproveWorkflows(actor)) {
      return res.status(403).json({ error: 'Droit de validation requis.' });
    }
    if (body.action === 'ANNULE' && wf.requesterId !== actor.id && !canApproveWorkflows(actor)) {
      return res.status(403).json({ error: 'Annulation non autorisée.' });
    }

    const now = new Date().toISOString();
    wf.history.push({
      id: `wfh-${Date.now()}`,
      stepLabel: wf.currentApproverRole,
      actorId: actor.id,
      actorName: actor.name,
      action: body.action === 'ANNULE' ? 'REJETE' : body.action,
      comment: body.comment?.trim() || `Action ${body.action} effectuée.`,
      timestamp: now,
    });

    if (body.action === 'APPROUVE') {
      if (wf.currentStepIndex + 1 < wf.steps.length) {
        wf.currentStepIndex += 1;
        wf.currentApproverRole = wf.steps[wf.currentStepIndex];
        wf.status = 'EN_ATTENTE';
      } else {
        wf.status = 'APPROUVEE';
        wf.verificationQrCode = `QR-WF-${wf.reference}`;
      }
    } else if (body.action === 'REJETE') {
      wf.status = 'REJETEE';
    } else if (body.action === 'COMPLEMENT') {
      wf.status = 'COMPLEMENT_REQUIS';
    } else if (body.action === 'ANNULE') {
      wf.status = 'ANNULEE';
    }
    wf.updatedAt = now;

    pushNotification({
      userId: wf.requesterId,
      organizationId: wf.organizationId,
      title: `Demande ${wf.reference} mise à jour (${wf.status})`,
      message: `${actor.name} : ${body.comment?.trim() || 'Traitement enregistré.'}`,
      category: 'WORKFLOW',
      priority: 'NORMALE',
      targetSection: 'workflows',
    });

    return res.json(buildWorkflowsOverview(actor));
  });

  app.post('/api/workflows/requests/batch-approve', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canApproveWorkflows(actor)) return res.status(403).json({ error: 'Validation par lot réservée aux valideurs.' });

    const body = req.body as { ids?: string[]; comment?: string };
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const now = new Date().toISOString();

    for (const id of ids) {
      const wf = workflowInstances.find((w) => w.id === id);
      if (!wf || wf.status !== 'EN_ATTENTE') continue;
      wf.history.push({
        id: `wfh-${Date.now()}-${id}`,
        stepLabel: wf.currentApproverRole,
        actorId: actor.id,
        actorName: actor.name,
        action: 'APPROUVE',
        comment: body.comment?.trim() || 'Validation par lots.',
        timestamp: now,
      });
      if (wf.currentStepIndex + 1 < wf.steps.length) {
        wf.currentStepIndex += 1;
        wf.currentApproverRole = wf.steps[wf.currentStepIndex];
      } else {
        wf.status = 'APPROUVEE';
        wf.verificationQrCode = `QR-WF-${wf.reference}`;
      }
      wf.updatedAt = now;
    }

    return res.json(buildWorkflowsOverview(actor));
  });

  app.post('/api/workflows/requests/:id/comments', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const wf = workflowInstances.find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Demande introuvable.' });
    const body = req.body as { content?: string; visibility?: 'PUBLIC' | 'INTERNE_VALIDEURS' };
    if (!body.content?.trim()) return res.status(400).json({ error: 'Commentaire vide.' });
    wf.comments.push({
      id: `wfc-${Date.now()}`,
      authorId: actor.id,
      authorName: actor.name,
      visibility: body.visibility || 'PUBLIC',
      content: body.content.trim(),
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json(buildWorkflowsOverview(actor));
  });

  app.post('/api/workflows/templates', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (actor.space !== 'intranet' || !['OWNER', 'DIRECTION'].includes(actor.role)) {
      return res.status(403).json({ error: 'Création de modèles réservée à la Direction Intranet.' });
    }
    const body = req.body as Partial<DynamicFormTemplate>;
    if (!body.title?.trim()) return res.status(400).json({ error: 'Titre du modèle requis.' });
    const tpl: DynamicFormTemplate = {
      id: `tpl-${Date.now()}`,
      code: `FRM-${String(formTemplates.length + 10)}`,
      category: body.category || 'DEMANDE_LIBRE',
      title: body.title.trim(),
      description: body.description?.trim() || 'Formulaire personnalisé sans code',
      version: 1,
      fields: Array.isArray(body.fields) && body.fields.length > 0
        ? body.fields
        : [{ key: 'precision', label: 'Détails de la demande', type: 'textarea', required: true }],
      approvalSteps: Array.isArray(body.approvalSteps) && body.approvalSteps.length > 0
        ? body.approvalSteps
        : ['Manager N+1', 'Direction'],
      slaHours: Number(body.slaHours) || 48,
      active: true,
    };
    formTemplates.unshift(tpl);
    return res.status(201).json(buildWorkflowsOverview(actor));
  });

  app.post('/api/workflows/delegations', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as { delegateName?: string; startDate?: string; endDate?: string; scope?: string };
    if (!body.delegateName?.trim() || !body.startDate || !body.endDate) {
      return res.status(400).json({ error: 'Suppléant et période requis.' });
    }
    delegations.unshift({
      id: `del-${Date.now()}`,
      delegatorUserId: actor.id,
      delegatorName: actor.name,
      delegateUserId: `ext-${Date.now()}`,
      delegateName: body.delegateName.trim(),
      organizationId: actor.organizationId,
      startDate: body.startDate,
      endDate: body.endDate,
      scope: body.scope?.trim() || 'Validations courantes',
      active: true,
    });
    return res.status(201).json(buildWorkflowsOverview(actor));
  });

  // =========================================================================
  // 3. MODULE GED & DOCUMENTS (EF-110 à EF-119)
  // =========================================================================
  function canAccessGedDoc(actor: ActiveActorContext, d: GedDocumentRecord): boolean {
    const intUser = store.intranetUsers.find((u) => u.id === actor.id);
    if (intUser?.ngoRole === 'NGO_DONOR') {
      if (d.organizationId !== actor.organizationId) return false;
      if (d.classification === 'PUBLIC' || d.donorShared) {
        if (!d.projectId || !intUser.assignedProjectIds?.length) return true;
        return intUser.assignedProjectIds.includes(d.projectId);
      }
      return false;
    }
    if (intUser?.ngoRole === 'NGO_PARTNER') {
      if (d.organizationId !== actor.organizationId) return false;
      return d.classification === 'PUBLIC' || Boolean(d.donorShared) || d.ownerUserId === actor.id;
    }
    if (d.targetUserId === actor.id || d.ownerUserId === actor.id) return true;
    if (d.classification === 'PUBLIC') return true;
    if (d.classification === 'SECRET') {
      return actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role);
    }
    if (actor.space === 'intranet') return d.organizationId === actor.organizationId || d.organizationId === 'global';
    if (actor.space === 'accounting') {
      return d.organizationId === actor.organizationId || d.organizationId === 'global';
    }
    return d.organizationId === actor.organizationId || d.organizationId === 'global';
  }

  function buildGedOverview(actor: ActiveActorContext): GedOverviewPayload {
    const canManage = canManageHr(actor) || (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role));
    const docs = gedDocuments.filter((d) => canAccessGedDoc(actor, d));

    const pendingAck = docs.filter(
      (d) => d.requiresAcknowledgement && !d.acknowledgedByIds.includes(actor.id),
    ).length;

    return {
      folders: gedFolders,
      documents: docs,
      canManageGed: canManage,
      stats: {
        totalDocs: docs.length,
        pendingAcknowledgements: pendingAck,
        signedDocs: docs.filter((d) => Boolean(d.signedAt)).length,
        totalSizeMb: Number((docs.reduce((s, d) => s + d.sizeKb, 0) / 1024).toFixed(2)),
      },
    };
  }

  app.get('/api/ged/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildGedOverview(actor));
  });

  app.post('/api/ged/documents', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const body = req.body as {
      title?: string;
      folderId?: string;
      category?: GedDocumentRecord['category'];
      classification?: DocumentClassification;
      tags?: string[];
      requiresAcknowledgement?: boolean;
      sizeKb?: number;
      fileName?: string;
      mimeType?: string;
      fileDataUrl?: string;
      projectId?: string;
      expenseId?: string;
      donorShared?: boolean;
      isSupportingDoc?: boolean;
    };
    const effectiveTitle = body.title?.trim() || body.fileName?.trim() || '';
    if (!effectiveTitle) return res.status(400).json({ error: 'Nom du document ou fichier requis.' });

    let resolvedMime = body.mimeType || 'application/pdf';
    let resolvedSizeKb = Number(body.sizeKb) || 480;
    let resolvedExt = getExtensionFromName(body.fileName || effectiveTitle).toUpperCase() || 'PDF';
    let parsedBinary: StoredGedBinary | null = null;

    if (body.fileDataUrl && body.fileName) {
      const parsed = parseGedDataUrl(body.fileDataUrl, body.fileName, body.mimeType);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });
      resolvedMime = parsed.mimeType;
      resolvedSizeKb = parsed.sizeKb;
      resolvedExt = parsed.ext;
      parsedBinary = {
        fileName: body.fileName.trim(),
        mimeType: parsed.mimeType,
        buffer: parsed.buffer,
      };
    }

    const now = new Date().toISOString();
    const docId = `doc-${Date.now()}`;
    if (parsedBinary) {
      gedVersionBinaries.set(`${docId}:v1`, parsedBinary);
    }

    const doc: GedDocumentRecord = {
      id: docId,
      reference: `GED-2026-${String(gedDocuments.length + 30).padStart(3, '0')}`,
      folderId: body.folderId || gedFolders[0]?.id || 'fld-gov',
      title: effectiveTitle,
      category: body.category || 'PROCEDURE',
      fileName: body.fileName?.trim() || effectiveTitle,
      fileExtension: resolvedExt,
      mimeType: resolvedMime,
      sizeKb: resolvedSizeKb,
      hasFileContent: Boolean(parsedBinary),
      organizationId: actor.organizationId,
      ownerUserId: actor.id,
      ownerName: actor.name,
      classification: body.classification || 'INTERNE',
      currentVersion: 1,
      versions: [
        {
          version: 1,
          uploadedBy: actor.name,
          uploadedAt: now,
          changeNote: parsedBinary
            ? `Fichier ${body.fileName} téléversé (${resolvedExt})`
            : 'Téléversement initial (index GED)',
          sizeKb: resolvedSizeKb,
          fileName: body.fileName?.trim() || effectiveTitle,
          mimeType: resolvedMime,
          hasFileContent: Boolean(parsedBinary),
        },
      ],
      tags: Array.isArray(body.tags) && body.tags.length > 0 ? body.tags : [resolvedExt, 'GED'],
      requiresAcknowledgement: Boolean(body.requiresAcknowledgement),
      acknowledgedByIds: [],
      shareLinks: [],
      retentionUntil: '2036-11-18',
      updatedAt: now,
      projectId: body.projectId?.trim() || undefined,
      expenseId: body.expenseId?.trim() || undefined,
      donorShared: Boolean(body.donorShared),
      isSupportingDoc: Boolean(body.isSupportingDoc),
    };
    gedDocuments.unshift(doc);
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'GED_DOCUMENT_UPLOADED',
      target: doc.reference,
      details: `Dépôt GED ${doc.title} (${resolvedExt}, ${resolvedSizeKb} Ko)`,
      severity: 'INFO',
    });
    return res.status(201).json(buildGedOverview(actor));
  });

  app.post('/api/ged/documents/:id/version', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });
    const body = req.body as {
      changeNote?: string;
      fileName?: string;
      mimeType?: string;
      fileDataUrl?: string;
    };
    const nextVer = doc.currentVersion + 1;
    const now = new Date().toISOString();
    let nextSizeKb = doc.sizeKb + 45;
    let nextMime = doc.mimeType;
    let nextFileName = doc.fileName || doc.title;
    let hasBinary = false;

    if (body.fileDataUrl && body.fileName) {
      const parsed = parseGedDataUrl(body.fileDataUrl, body.fileName, body.mimeType);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });
      nextSizeKb = parsed.sizeKb;
      nextMime = parsed.mimeType;
      nextFileName = body.fileName.trim();
      doc.fileName = nextFileName;
      doc.fileExtension = parsed.ext;
      doc.mimeType = nextMime;
      doc.hasFileContent = true;
      hasBinary = true;
      gedVersionBinaries.set(`${doc.id}:v${nextVer}`, {
        fileName: nextFileName,
        mimeType: nextMime,
        buffer: parsed.buffer,
      });
    }

    doc.currentVersion = nextVer;
    doc.sizeKb = nextSizeKb;
    doc.versions.unshift({
      version: nextVer,
      uploadedBy: actor.name,
      uploadedAt: now,
      changeNote: body.changeNote?.trim() || (hasBinary ? `Nouveau fichier ${nextFileName}` : `Révision v${nextVer}`),
      sizeKb: nextSizeKb,
      fileName: nextFileName,
      mimeType: nextMime,
      hasFileContent: hasBinary,
    });
    doc.updatedAt = now;
    return res.json(buildGedOverview(actor));
  });

  app.get('/api/ged/documents/:id/download', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });

    const requestedVersion = Number(req.query.version || doc.currentVersion);
    const isInline = req.query.inline === '1';
    const stored =
      gedVersionBinaries.get(`${doc.id}:v${requestedVersion}`) ||
      gedVersionBinaries.get(`${doc.id}:v${doc.currentVersion}`);

    if (stored) {
      res.setHeader('Content-Type', stored.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${isInline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(stored.fileName)}"`,
      );
      return res.send(stored.buffer);
    }

    // Clean summary export for pre-seeded metadata documents without uploaded binary yet
    const safeName = `${doc.reference}-v${requestedVersion}.txt`;
    const summaryText = [
      `Référence : ${doc.reference}`,
      `Titre : ${doc.title}`,
      `Version : v${requestedVersion}`,
      `Classification : ${doc.classification}`,
      `Propriétaire : ${doc.ownerName}`,
      `Rétention : ${doc.retentionUntil}`,
      `Tags : ${doc.tags.join(', ')}`,
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(safeName)}"`,
    );
    return res.send(Buffer.from(summaryText, 'utf-8'));
  });

  app.post('/api/ged/documents/:id/sign', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });
    doc.signedByName = actor.name;
    doc.signedAt = new Date().toISOString();
    doc.updatedAt = doc.signedAt;
    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'GED_DOCUMENT_SIGNED',
      target: doc.reference,
      details: `Signature horodatée apposée sur ${doc.title}`,
      severity: 'INFO',
    });
    return res.json(buildGedOverview(actor));
  });

  app.post('/api/ged/documents/:id/acknowledge', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });
    if (!doc.acknowledgedByIds.includes(actor.id)) {
      doc.acknowledgedByIds.push(actor.id);
    }
    return res.json(buildGedOverview(actor));
  });

  app.post('/api/ged/documents/:id/checkout', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });
    doc.checkedOutBy = doc.checkedOutBy ? undefined : actor.name;
    return res.json(buildGedOverview(actor));
  });

  app.post('/api/ged/documents/:id/share', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const doc = gedDocuments.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    if (!canAccessGedDoc(actor, doc)) return res.status(403).json({ error: 'Accès refusé à ce document.' });
    const exp = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);
    doc.shareLinks.unshift({
      id: `sh-${Date.now()}`,
      token: `tpd-${crypto.randomBytes(3).toString('hex')}`,
      expiresAt: exp,
      hasPassword: true,
      accessCount: 0,
    });
    return res.json(buildGedOverview(actor));
  });

  // =========================================================================
  // 4. NOTES DE SERVICE, SONDAGES & ANNUAIRE (EF-050 à EF-061, EF-026)
  // =========================================================================
  function buildCommsOverview(actor: ActiveActorContext): CommsOverviewPayload {
    const canPublish = canManageHr(actor);
    const directory = buildDirectoryMembers(actor);
    const memos = officialMemos
      .filter((m) => m.organizationId === 'global' || m.organizationId === actor.organizationId)
      .map((m) => ({ ...m, authorAvatarUrl: resolveUserAvatarUrl(m.authorId) }));
    const unreadRequired = memos.filter(
      (m) => m.status === 'PUBLIEE' && m.requiresAck && !m.readByUserIds.includes(actor.id),
    ).length;

    return {
      memos,
      polls: internalPolls,
      directory,
      canPublishMemo: canPublish,
      stats: {
        publishedMemos: memos.filter((m) => m.status === 'PUBLIEE').length,
        unreadRequiredMemos: unreadRequired,
        openPolls: internalPolls.filter((p) => p.status === 'OUVERT').length,
        directoryCount: directory.length,
      },
    };
  }

  app.get('/api/comms/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildCommsOverview(actor));
  });

  app.post('/api/comms/memos', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) return res.status(403).json({ error: 'Publication réservée à la direction / management.' });
    const body = req.body as {
      title?: string;
      summary?: string;
      body?: string;
      importance?: OfficialMemoImportance;
      requiresAck?: boolean;
      pinned?: boolean;
      audienceLabel?: string;
      targetProjectId?: string;
      targetCountryOffice?: string;
    };
    if (!body.title?.trim() || !body.body?.trim()) {
      return res.status(400).json({ error: 'Titre et contenu requis.' });
    }
    const memo: OfficialMemoRecord = {
      id: `mem-${Date.now()}`,
      reference: `NS-2026-${String(officialMemos.length + 20).padStart(3, '0')}`,
      title: body.title.trim(),
      summary: body.summary?.trim() || body.body.trim().slice(0, 120),
      body: body.body.trim(),
      importance: body.importance || 'INFORMATION',
      status: 'PUBLIEE',
      pinned: Boolean(body.pinned),
      requiresAck: Boolean(body.requiresAck),
      audienceLabel: body.audienceLabel?.trim() || 'Toute l’organisation',
      organizationId: actor.organizationId || 'global',
      targetProjectId: body.targetProjectId?.trim() || undefined,
      targetCountryOffice: body.targetCountryOffice?.trim() || undefined,
      authorId: actor.id,
      authorName: actor.name,
      authorRole: actor.role,
      publishedAt: new Date().toISOString(),
      readByUserIds: [actor.id],
      targetAudienceCount: Math.max(
        1,
        store.intranetUsers.filter(
          (u) => u.organizationId === actor.organizationId && (u.status === undefined || u.status === 'ACTIVE'),
        ).length,
      ),
    };
    officialMemos.unshift(memo);

    if (memo.importance === 'URGENT' || memo.requiresAck) {
      const recipients = store.intranetUsers.filter(
        (u) => u.id !== actor.id && u.organizationId === actor.organizationId && (u.status === undefined || u.status === 'ACTIVE'),
      );
      for (const recipient of recipients) {
        pushNotification({
          userId: recipient.id,
          organizationId: actor.organizationId,
          title: `Note officielle ${memo.reference} : ${memo.title}`,
          message: memo.requiresAck ? 'Accusé de lecture obligatoire requis.' : memo.summary,
          category: 'NOTE_SERVICE',
          priority: memo.importance === 'URGENT' ? 'URGENTE' : 'HAUTE',
          targetSection: 'comms',
        });
      }
    }

    return res.status(201).json(buildCommsOverview(actor));
  });

  app.post('/api/comms/memos/:id/read', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const memo = officialMemos.find((m) => m.id === req.params.id);
    if (!memo) return res.status(404).json({ error: 'Note introuvable.' });
    if (!memo.readByUserIds.includes(actor.id)) {
      memo.readByUserIds.push(actor.id);
    }
    return res.json(buildCommsOverview(actor));
  });

  app.post('/api/comms/memos/:id/remind', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) return res.status(403).json({ error: 'Relance réservée au management / direction.' });
    const memo = officialMemos.find((m) => m.id === req.params.id);
    if (!memo) return res.status(404).json({ error: 'Note introuvable.' });
    memo.lastReminderAt = new Date().toISOString();
    return res.json(buildCommsOverview(actor));
  });

  app.post('/api/comms/polls', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canManageHr(actor)) return res.status(403).json({ error: 'Création de sondage réservée au management / direction.' });
    const body = req.body as { question?: string; description?: string; options?: string[]; anonymous?: boolean };
    if (!body.question?.trim() || !Array.isArray(body.options) || body.options.length < 2) {
      return res.status(400).json({ error: 'Question et au moins 2 choix requis.' });
    }
    internalPolls.unshift({
      id: `pol-${Date.now()}`,
      question: body.question.trim(),
      description: body.description?.trim() || 'Consultation interne',
      anonymous: body.anonymous ?? true,
      organizationId: 'global',
      createdByName: actor.name,
      closesAt: '2026-12-15',
      options: body.options.filter(Boolean).map((lbl, i) => ({ id: `opt-${Date.now()}-${i}`, label: lbl.trim(), votes: 0 })),
      votedUserIds: [],
      status: 'OUVERT',
    });
    return res.status(201).json(buildCommsOverview(actor));
  });

  app.post('/api/comms/polls/:id/vote', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    const poll = internalPolls.find((p) => p.id === req.params.id);
    if (!poll) return res.status(404).json({ error: 'Sondage introuvable.' });
    if (poll.votedUserIds.includes(actor.id)) {
      return res.status(400).json({ error: 'Vous avez déjà participé à ce sondage.' });
    }
    const body = req.body as { optionId?: string };
    const option = poll.options.find((o) => o.id === body.optionId);
    if (!option) return res.status(400).json({ error: 'Option invalide.' });
    option.votes += 1;
    poll.votedUserIds.push(actor.id);
    return res.json(buildCommsOverview(actor));
  });

  // =========================================================================
  // 5. MODULE NOTIFICATIONS INTELLIGENTES & PRÉFÉRENCES (EF-130 à EF-137)
  // =========================================================================
  function getPrefsForUser(userId: string): NotificationPreferences {
    const existing = notificationPrefsByUser.get(userId);
    if (existing) return existing;
    const created: NotificationPreferences = {
      userId,
      inAppEnabled: true,
      emailEnabled: true,
      smsEnabled: false,
      pushWebEnabled: true,
      dailyDigest: true,
      quietHoursEnabled: true,
      quietStart: '20:00',
      quietEnd: '07:30',
    };
    notificationPrefsByUser.set(userId, created);
    return created;
  }

  function buildNotificationsOverview(actor: ActiveActorContext): NotificationsOverviewPayload {
    const mine = notificationsList.filter((n) => n.userId === actor.id);
    return {
      notifications: mine,
      unreadCount: mine.filter((n) => !n.read).length,
      preferences: getPrefsForUser(actor.id),
      deliveryStats: {
        sent24h: 142,
        deliveryRatePct: 99.4,
        smsQuotaUsed: 38,
        smsQuotaLimit: 500,
      },
    };
  }

  app.get('/api/notifications/overview', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    return res.json(buildNotificationsOverview(actor));
  });

  app.patch('/api/notifications/:id/read', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    const ntf = notificationsList.find((n) => n.id === req.params.id);
    if (ntf && ntf.userId === actor.id) {
      ntf.read = true;
    }
    return res.json(buildNotificationsOverview(actor));
  });

  app.post('/api/notifications/read-all', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    for (const n of notificationsList) {
      if (n.userId === actor.id) {
        n.read = true;
      }
    }
    return res.json(buildNotificationsOverview(actor));
  });

  app.put('/api/notifications/preferences', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    const body = req.body as Partial<NotificationPreferences>;
    const current = getPrefsForUser(actor.id);
    Object.assign(current, {
      inAppEnabled: body.inAppEnabled ?? current.inAppEnabled,
      emailEnabled: body.emailEnabled ?? current.emailEnabled,
      smsEnabled: body.smsEnabled ?? current.smsEnabled,
      pushWebEnabled: body.pushWebEnabled ?? current.pushWebEnabled,
      dailyDigest: body.dailyDigest ?? current.dailyDigest,
      quietHoursEnabled: body.quietHoursEnabled ?? current.quietHoursEnabled,
      quietStart: body.quietStart ?? current.quietStart,
      quietEnd: body.quietEnd ?? current.quietEnd,
    });
    return res.json(buildNotificationsOverview(actor));
  });

  // =========================================================================
  // 6. ADMINISTRATION ORGANISATION, MARQUE BLANCHE & API (EF-170 à EF-177)
  // =========================================================================
  function canEditOrgAdmin(actor: ActiveActorContext): boolean {
    if (actor.space === 'superadmin' && actor.role === 'SUPERADMIN') return true;
    if (actor.space !== 'intranet') return false;
    if (['OWNER', 'DIRECTION'].includes(actor.role)) return true;
    const matchedUser = store.intranetUsers.find((u) => u.id === actor.id);
    return matchedUser?.ngoRole === 'NGO_COUNTRY_DIRECTOR';
  }

  function buildOrgAdminOverview(actor: ActiveActorContext): OrgAdminOverviewPayload {
    return {
      theme: getOrInitTheme(actor.organizationId, actor.organizationName),
      units: orgUnits,
      sites: orgSites,
      tokens: orgTokens,
      webhooks: orgWebhooks,
      backups: orgBackups,
      canEditAdmin: canEditOrgAdmin(actor),
    };
  }

  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const SURFACE_PRESETS: Set<OrgSurfacePreset> = new Set(['ivory', 'slate', 'pure', 'sand']);
  const RADIUS_PRESETS: Set<OrgBorderRadiusPreset> = new Set(['sharp', 'balanced', 'rounded']);
  const DOC_TEMPLATES: Set<DocumentLayoutTemplateId> = new Set([
    'prestige_geometric',
    'modern_clean',
    'executive_classic',
    'minimal_stripe',
  ]);

  function buildDefaultDocumentTemplates(theme: OrgThemeConfig): EnterpriseDocumentBrandingConfig {
    return {
      templateId: 'prestige_geometric',
      useCompanyIdentityOnly: true,
      showLogoOnDocuments: true,
      showDecorativeShapes: true,
      showStampBlock: false,
      logoDataUrl: theme.logoUrl || '',
      stampImageUrl: '',
      companyDisplayName: theme.displayName || '',
      legalEntityName: theme.legalEntityName || theme.displayName || '',
      legalForm: theme.brandSubtitle || 'Société',
      capitalSocial: '',
      rccm: theme.rccmNinea || '',
      ninea: '',
      headquartersAddress: theme.headquartersAddress || '',
      cityCountry: 'Dakar, Sénégal',
      phone: theme.supportPhone || '',
      email: theme.supportEmail || '',
      website: theme.customDomain || '',
      headerColor: theme.secondaryColor || '#0B1E33',
      accentColor: theme.useWhiteLabelColors ? theme.primaryColor : '#D4AF37',
      tableHeaderColor: theme.secondaryColor || '#0B1E33',
      textColor: '#0F172A',
      surfaceTintColor: '#F8FAFC',
      usePerDocumentColors: false,
      perDocumentColors: {
        invoice: {},
        quote: {},
        order: {},
        report: {},
      },
      bankName: '',
      bankIban: '',
      mobileMoneyInfo: '',
      invoicePrefix: 'FAC',
      quotePrefix: 'DEV',
      invoicePaymentTerms:
        'Règlement à réception par virement bancaire, chèque ou Mobile Money.',
      quotePaymentTerms:
        'Acompte de 50 % à la commande avant démarrage · Solde à réception.',
      quoteValidityLabel: '30 jours',
      invoiceHeaderNote: '',
      quoteHeaderNote: '',
      reportHeaderLabel: theme.displayName || 'RAPPORT OFFICIEL D’ENTREPRISE',
      reportFooterText: theme.pdfFooterText || '',
      documentFooterText: theme.pdfFooterText || '',
      thankYouText: 'Merci pour votre confiance.',
      signatureCaption: 'La Direction Générale',
      updatedAt: theme.updatedAt || new Date().toISOString(),
    };
  }

  function sanitizeDocStr(val: unknown, fallback: string | undefined, maxLen: number): string | undefined {
    if (val === undefined) return fallback;
    if (typeof val !== 'string') return fallback;
    return val.trim().slice(0, maxLen);
  }

  function sanitizeHexField(val: unknown, fallback: string | undefined): string | undefined {
    if (val === undefined) return fallback;
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    if (trimmed === '') return '';
    return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
  }

  function sanitizeCategoryColors(
    raw: unknown,
    fallback?: DocumentCategoryColorScheme,
  ): DocumentCategoryColorScheme {
    const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      headerColor: sanitizeHexField(src.headerColor, fallback?.headerColor),
      accentColor: sanitizeHexField(src.accentColor, fallback?.accentColor),
      tableHeaderColor: sanitizeHexField(src.tableHeaderColor, fallback?.tableHeaderColor),
      textColor: sanitizeHexField(src.textColor, fallback?.textColor),
      surfaceTintColor: sanitizeHexField(src.surfaceTintColor, fallback?.surfaceTintColor),
    };
  }

  function sanitizeDocumentTemplates(
    raw: Partial<EnterpriseDocumentBrandingConfig> | undefined,
    theme: OrgThemeConfig,
  ): { ok: true; value: EnterpriseDocumentBrandingConfig } | { ok: false; error: string } {
    const base = theme.documentTemplates || buildDefaultDocumentTemplates(theme);
    if (!raw || typeof raw !== 'object') {
      return { ok: true, value: base };
    }

    let nextLogo = base.logoDataUrl;
    if (raw.logoDataUrl !== undefined) {
      const check = sanitizeMediaString(raw.logoDataUrl);
      if (!check.valid) return { ok: false, error: 'Format du logo document invalide.' };
      nextLogo = check.clear ? '' : check.value;
    }

    let nextStamp = base.stampImageUrl;
    if (raw.stampImageUrl !== undefined) {
      const check = sanitizeMediaString(raw.stampImageUrl);
      if (!check.valid) return { ok: false, error: 'Format du cachet / signature invalide.' };
      nextStamp = check.clear ? '' : check.value;
    }

    const nextTemplateId =
      raw.templateId && DOC_TEMPLATES.has(raw.templateId) ? raw.templateId : base.templateId;
    const nextHeaderColor =
      typeof raw.headerColor === 'string' && HEX_COLOR_RE.test(raw.headerColor.trim())
        ? raw.headerColor.trim()
        : base.headerColor;
    const nextAccentColor =
      typeof raw.accentColor === 'string' && HEX_COLOR_RE.test(raw.accentColor.trim())
        ? raw.accentColor.trim()
        : base.accentColor;
    const nextTableHeaderColor =
      typeof raw.tableHeaderColor === 'string' && HEX_COLOR_RE.test(raw.tableHeaderColor.trim())
        ? raw.tableHeaderColor.trim()
        : base.tableHeaderColor || nextHeaderColor;
    const nextTextColor =
      typeof raw.textColor === 'string' && HEX_COLOR_RE.test(raw.textColor.trim())
        ? raw.textColor.trim()
        : base.textColor || '#0F172A';
    const nextSurfaceTintColor =
      typeof raw.surfaceTintColor === 'string' && HEX_COLOR_RE.test(raw.surfaceTintColor.trim())
        ? raw.surfaceTintColor.trim()
        : base.surfaceTintColor || '#F8FAFC';

    const rawPerDoc =
      raw.perDocumentColors && typeof raw.perDocumentColors === 'object'
        ? raw.perDocumentColors
        : undefined;

    return {
      ok: true,
      value: {
        templateId: nextTemplateId,
        useCompanyIdentityOnly:
          typeof raw.useCompanyIdentityOnly === 'boolean'
            ? raw.useCompanyIdentityOnly
            : base.useCompanyIdentityOnly,
        showLogoOnDocuments:
          typeof raw.showLogoOnDocuments === 'boolean'
            ? raw.showLogoOnDocuments
            : base.showLogoOnDocuments,
        showDecorativeShapes:
          typeof raw.showDecorativeShapes === 'boolean'
            ? raw.showDecorativeShapes
            : base.showDecorativeShapes,
        showStampBlock:
          typeof raw.showStampBlock === 'boolean' ? raw.showStampBlock : base.showStampBlock,
        logoDataUrl: nextLogo,
        stampImageUrl: nextStamp,
        companyDisplayName: sanitizeDocStr(raw.companyDisplayName, base.companyDisplayName, 120),
        legalEntityName: sanitizeDocStr(raw.legalEntityName, base.legalEntityName, 140),
        legalForm: sanitizeDocStr(raw.legalForm, base.legalForm, 120),
        capitalSocial: sanitizeDocStr(raw.capitalSocial, base.capitalSocial, 60),
        rccm: sanitizeDocStr(raw.rccm, base.rccm, 100),
        ninea: sanitizeDocStr(raw.ninea, base.ninea, 80),
        headquartersAddress: sanitizeDocStr(raw.headquartersAddress, base.headquartersAddress, 180),
        cityCountry: sanitizeDocStr(raw.cityCountry, base.cityCountry, 100),
        phone: sanitizeDocStr(raw.phone, base.phone, 50),
        email: sanitizeDocStr(raw.email, base.email, 120),
        website: sanitizeDocStr(raw.website, base.website, 120),
        headerColor: nextHeaderColor,
        accentColor: nextAccentColor,
        tableHeaderColor: nextTableHeaderColor,
        textColor: nextTextColor,
        surfaceTintColor: nextSurfaceTintColor,
        usePerDocumentColors:
          typeof raw.usePerDocumentColors === 'boolean'
            ? raw.usePerDocumentColors
            : Boolean(base.usePerDocumentColors),
        perDocumentColors: rawPerDoc
          ? {
              invoice: sanitizeCategoryColors(rawPerDoc.invoice, base.perDocumentColors?.invoice),
              quote: sanitizeCategoryColors(rawPerDoc.quote, base.perDocumentColors?.quote),
              order: sanitizeCategoryColors(rawPerDoc.order, base.perDocumentColors?.order),
              report: sanitizeCategoryColors(rawPerDoc.report, base.perDocumentColors?.report),
            }
          : base.perDocumentColors || {
              invoice: {},
              quote: {},
              order: {},
              report: {},
            },
        bankName: sanitizeDocStr(raw.bankName, base.bankName, 120),
        bankIban: sanitizeDocStr(raw.bankIban, base.bankIban, 100),
        mobileMoneyInfo: sanitizeDocStr(raw.mobileMoneyInfo, base.mobileMoneyInfo, 140),
        invoicePrefix: sanitizeDocStr(raw.invoicePrefix, base.invoicePrefix, 24),
        quotePrefix: sanitizeDocStr(raw.quotePrefix, base.quotePrefix, 24),
        invoicePaymentTerms: sanitizeDocStr(raw.invoicePaymentTerms, base.invoicePaymentTerms, 320),
        quotePaymentTerms: sanitizeDocStr(raw.quotePaymentTerms, base.quotePaymentTerms, 320),
        quoteValidityLabel: sanitizeDocStr(raw.quoteValidityLabel, base.quoteValidityLabel, 60),
        invoiceHeaderNote: sanitizeDocStr(raw.invoiceHeaderNote, base.invoiceHeaderNote, 240),
        quoteHeaderNote: sanitizeDocStr(raw.quoteHeaderNote, base.quoteHeaderNote, 240),
        reportHeaderLabel: sanitizeDocStr(raw.reportHeaderLabel, base.reportHeaderLabel, 140),
        reportFooterText: sanitizeDocStr(raw.reportFooterText, base.reportFooterText, 240),
        documentFooterText: sanitizeDocStr(raw.documentFooterText, base.documentFooterText, 260),
        thankYouText: sanitizeDocStr(raw.thankYouText, base.thankYouText, 160),
        signatureCaption: sanitizeDocStr(raw.signatureCaption, base.signatureCaption, 100),
        updatedAt: new Date().toISOString(),
      },
    };
  }

  function canEditDocumentTemplates(actor: ActiveActorContext): boolean {
    if (canEditOrgAdmin(actor)) return true;
    if (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role)) return true;
    if (actor.space === 'intranet') {
      if (actor.role === 'MANAGER') return true;
      const matchedUser = store.intranetUsers.find((u) => u.id === actor.id);
      if (matchedUser?.ngoRole === 'NGO_FINANCE_ADMIN') return true;
    }
    return false;
  }

  app.get('/api/branding/public', (req: Request, res: Response) => {
    const fallbackOrg = resolveActiveOrgAndManager();
    const requestedOrgId =
      typeof req.query.orgId === 'string' && req.query.orgId.trim()
        ? req.query.orgId.trim()
        : tenantsList[0]?.id || fallbackOrg?.organizationId || 'default';
    const tenant = tenantsList.find((t) => t.id === requestedOrgId);
    const theme = getOrInitTheme(requestedOrgId, tenant?.name || 'Teranga Prestige Digital');
    return res.json({
      organizationId: theme.organizationId,
      displayName: theme.displayName,
      brandSubtitle: theme.brandSubtitle,
      logoUrl: theme.logoUrl,
      faviconUrl: theme.faviconUrl,
      primaryColor: theme.primaryColor,
      secondaryColor: theme.secondaryColor,
      cardBorderColor: theme.cardBorderColor,
      surfacePreset: theme.surfacePreset,
      borderRadiusPreset: theme.borderRadiusPreset,
      defaultThemeMode: theme.defaultThemeMode,
      useWhiteLabelColors: theme.useWhiteLabelColors,
      customDomain: theme.customDomain,
      domainVerified: theme.domainVerified,
      supportEmail: theme.supportEmail,
      supportPhone: theme.supportPhone,
      hidePlatformWatermark: theme.hidePlatformWatermark,
      loginHeadline: theme.loginHeadline,
      loginSubtitle: theme.loginSubtitle,
    });
  });

  app.get('/api/branding/active', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    return res.json({ theme, canEditWhiteLabel: canEditOrgAdmin(actor) });
  });

  app.get('/api/org-admin/overview', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Administration organisation réservée à la Direction Intranet.' });
    }
    return res.json(buildOrgAdminOverview(actor));
  });

  app.put('/api/org-admin/theme', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const body = req.body as Partial<OrgThemeConfig>;

    let nextLogoUrl = theme.logoUrl;
    if (body.logoUrl !== undefined) {
      const check = sanitizeMediaString(body.logoUrl);
      if (!check.valid) {
        return res.status(400).json({ error: 'Format de logo invalide.' });
      }
      nextLogoUrl = check.clear ? undefined : check.value;
      const tenant = tenantsList.find((t) => t.id === actor.organizationId);
      if (tenant) tenant.logoUrl = nextLogoUrl;
    }

    let nextFaviconUrl = theme.faviconUrl;
    if (body.faviconUrl !== undefined) {
      const check = sanitizeMediaString(body.faviconUrl);
      if (!check.valid) {
        return res.status(400).json({ error: 'Format de favicon invalide.' });
      }
      nextFaviconUrl = check.clear ? undefined : check.value;
    }

    const cleanPrimary =
      typeof body.primaryColor === 'string' && HEX_COLOR_RE.test(body.primaryColor.trim())
        ? body.primaryColor.trim()
        : theme.primaryColor;
    const cleanAccent =
      typeof body.accentColor === 'string' && HEX_COLOR_RE.test(body.accentColor.trim())
        ? body.accentColor.trim()
        : theme.accentColor;
    const cleanSecondary =
      typeof body.secondaryColor === 'string' && HEX_COLOR_RE.test(body.secondaryColor.trim())
        ? body.secondaryColor.trim()
        : theme.secondaryColor;
    const cleanCardBorder =
      body.cardBorderColor === ''
        ? ''
        : typeof body.cardBorderColor === 'string' && HEX_COLOR_RE.test(body.cardBorderColor.trim())
        ? body.cardBorderColor.trim()
        : theme.cardBorderColor;

    const cleanDomain =
      body.customDomain !== undefined
        ? body.customDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').slice(0, 120)
        : theme.customDomain;

    Object.assign(theme, {
      displayName: body.displayName?.trim() || theme.displayName,
      brandSubtitle:
        body.brandSubtitle !== undefined ? body.brandSubtitle.trim().slice(0, 90) : theme.brandSubtitle,
      organizationType: body.organizationType || theme.organizationType || 'ENTREPRISE',
      logoUrl: nextLogoUrl,
      faviconUrl: nextFaviconUrl,
      primaryColor: cleanPrimary,
      accentColor: cleanAccent,
      secondaryColor: cleanSecondary,
      cardBorderColor: cleanCardBorder,
      surfacePreset:
        body.surfacePreset && SURFACE_PRESETS.has(body.surfacePreset)
          ? body.surfacePreset
          : theme.surfacePreset,
      borderRadiusPreset:
        body.borderRadiusPreset && RADIUS_PRESETS.has(body.borderRadiusPreset)
          ? body.borderRadiusPreset
          : theme.borderRadiusPreset,
      defaultThemeMode:
        body.defaultThemeMode === 'light' ||
        body.defaultThemeMode === 'dark' ||
        body.defaultThemeMode === 'system'
          ? body.defaultThemeMode
          : theme.defaultThemeMode,
      useWhiteLabelColors:
        typeof body.useWhiteLabelColors === 'boolean'
          ? body.useWhiteLabelColors
          : theme.useWhiteLabelColors,
      customDomain: cleanDomain,
      domainVerified:
        body.customDomain !== undefined
          ? Boolean(cleanDomain && cleanDomain.includes('.'))
          : typeof body.domainVerified === 'boolean'
          ? body.domainVerified
          : theme.domainVerified,
      supportEmail:
        body.supportEmail !== undefined ? body.supportEmail.trim().slice(0, 120) : theme.supportEmail,
      supportPhone:
        body.supportPhone !== undefined ? body.supportPhone.trim().slice(0, 40) : theme.supportPhone,
      legalEntityName:
        body.legalEntityName !== undefined
          ? body.legalEntityName.trim().slice(0, 140)
          : theme.legalEntityName,
      rccmNinea: body.rccmNinea !== undefined ? body.rccmNinea.trim().slice(0, 140) : theme.rccmNinea,
      headquartersAddress:
        body.headquartersAddress !== undefined
          ? body.headquartersAddress.trim().slice(0, 160)
          : theme.headquartersAddress,
      pdfFooterText:
        body.pdfFooterText !== undefined ? body.pdfFooterText.trim().slice(0, 220) : theme.pdfFooterText,
      hidePlatformWatermark:
        typeof body.hidePlatformWatermark === 'boolean'
          ? body.hidePlatformWatermark
          : theme.hidePlatformWatermark,
      loginHeadline:
        body.loginHeadline !== undefined ? body.loginHeadline.trim().slice(0, 120) : theme.loginHeadline,
      loginSubtitle:
        body.loginSubtitle !== undefined ? body.loginSubtitle.trim().slice(0, 220) : theme.loginSubtitle,
      emailSenderName:
        body.emailSenderName !== undefined ? body.emailSenderName.trim().slice(0, 100) : theme.emailSenderName,
      emailReplyTo:
        body.emailReplyTo !== undefined ? body.emailReplyTo.trim().slice(0, 120) : theme.emailReplyTo,
      memberLabel: body.memberLabel || theme.memberLabel,
      unitLabel: body.unitLabel || theme.unitLabel,
      ngoTerminology: body.ngoTerminology
        ? { ...(theme.ngoTerminology || {}), ...body.ngoTerminology }
        : theme.ngoTerminology,
      locale: body.locale || theme.locale,
      timezone: body.timezone || theme.timezone,
      onboardingStep: body.onboardingStep ?? theme.onboardingStep,
      onboardingCompleted: body.onboardingCompleted ?? theme.onboardingCompleted,
      updatedAt: new Date().toISOString(),
    });

    if (body.documentTemplates !== undefined) {
      const docCheck = sanitizeDocumentTemplates(body.documentTemplates, theme);
      if (!docCheck.ok) {
        return res.status(400).json({ error: docCheck.error });
      }
      theme.documentTemplates = docCheck.value;
    }

    if (body.organizationType === 'ONG_ASSOCIATION') {
      if (!theme.enabledModules.includes('pack_ngo')) {
        theme.enabledModules.push('pack_ngo');
      }
      if (!theme.ngoTerminology) {
        theme.ngoTerminology = {
          projectLabel: 'Projet',
          donorLabel: 'Bailleur',
          conventionLabel: 'Convention',
          beneficiaryLabel: 'Bénéficiaire',
          partnerLabel: 'Partenaire',
          countryOfficeLabel: 'Bureau pays',
          interventionZoneLabel: "Zone d'intervention",
        };
      }
    }

    const tenantMatch = tenantsList.find((t) => t.id === actor.organizationId);
    if (tenantMatch) {
      if (body.displayName?.trim()) tenantMatch.name = body.displayName.trim();
      if (cleanDomain !== undefined) tenantMatch.customDomain = cleanDomain || undefined;
      if (body.organizationType) {
        tenantMatch.organizationType = body.organizationType;
        tenantMatch.enabledModules = [...theme.enabledModules];
      }
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'WHITE_LABEL_THEME_UPDATED',
      target: theme.displayName,
      details: `Configuration marque blanche mise à jour (palette ${theme.primaryColor}, domaine ${theme.customDomain || 'défaut'}).`,
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json(buildOrgAdminOverview(actor));
  });

  app.post('/api/org-admin/theme/reset', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const current = getOrInitTheme(actor.organizationId, actor.organizationName);
    const fresh = buildDefaultTheme(actor.organizationId, actor.organizationName);
    fresh.enabledModules = [...current.enabledModules];
    orgThemes.set(actor.organizationId, fresh);
    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'WHITE_LABEL_THEME_RESET',
      target: fresh.displayName,
      details: 'Identité visuelle marque blanche réinitialisée aux valeurs par défaut.',
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json(buildOrgAdminOverview(actor));
  });

  app.get('/api/document-templates', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const documentTemplates = theme.documentTemplates || buildDefaultDocumentTemplates(theme);
    return res.json({
      theme,
      documentTemplates,
      canEdit: canEditDocumentTemplates(actor),
    });
  });

  app.put('/api/document-templates', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canEditDocumentTemplates(actor)) {
      return res.status(403).json({
        error: 'Droits Direction, Manager ou Comptabilité requis pour personnaliser les modèles de documents.',
      });
    }
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const body = req.body as Partial<EnterpriseDocumentBrandingConfig> & { syncOrgBrand?: boolean };
    const docCheck = sanitizeDocumentTemplates(body, theme);
    if (!docCheck.ok) {
      return res.status(400).json({ error: docCheck.error });
    }
    theme.documentTemplates = docCheck.value;

    if (body.syncOrgBrand !== false) {
      if (docCheck.value.companyDisplayName) theme.displayName = docCheck.value.companyDisplayName;
      if (docCheck.value.legalEntityName) theme.legalEntityName = docCheck.value.legalEntityName;
      if (docCheck.value.headquartersAddress) theme.headquartersAddress = docCheck.value.headquartersAddress;
      if (docCheck.value.phone) theme.supportPhone = docCheck.value.phone;
      if (docCheck.value.email) theme.supportEmail = docCheck.value.email;
      if (docCheck.value.rccm || docCheck.value.ninea) {
        theme.rccmNinea = [docCheck.value.rccm, docCheck.value.ninea ? `NINEA ${docCheck.value.ninea}` : '']
          .filter(Boolean)
          .join(' · ');
      }
      if (docCheck.value.documentFooterText !== undefined) {
        theme.pdfFooterText = docCheck.value.documentFooterText;
      }
      if (docCheck.value.logoDataUrl) {
        theme.logoUrl = docCheck.value.logoDataUrl;
      }
      theme.hidePlatformWatermark = Boolean(docCheck.value.useCompanyIdentityOnly);
      theme.updatedAt = new Date().toISOString();
    }

    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'DOCUMENT_TEMPLATES_UPDATED',
      target: docCheck.value.companyDisplayName || theme.displayName,
      details: `Modèles documentaires (Factures, Devis, Rapports) mis à jour — modèle ${docCheck.value.templateId}, identité exclusive=${docCheck.value.useCompanyIdentityOnly ? 'oui' : 'non'}.`,
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json({
      ok: true,
      theme,
      documentTemplates: theme.documentTemplates,
      canEdit: canEditDocumentTemplates(actor),
    });
  });

  app.post('/api/document-templates/reset', (req: Request, res: Response) => {
    const actor = deps.getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });
    if (!canEditDocumentTemplates(actor)) {
      return res.status(403).json({
        error: 'Droits insuffisants pour réinitialiser les modèles de documents.',
      });
    }
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const freshDocTemplates = buildDefaultDocumentTemplates(theme);
    theme.documentTemplates = freshDocTemplates;
    theme.updatedAt = new Date().toISOString();
    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'DOCUMENT_TEMPLATES_RESET',
      target: theme.displayName,
      details: 'Modèles documentaires réinitialisés aux réglages de l’organisation.',
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json({
      ok: true,
      theme,
      documentTemplates: theme.documentTemplates,
      canEdit: canEditDocumentTemplates(actor),
    });
  });

  app.put('/api/org-admin/modules', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const theme = getOrInitTheme(actor.organizationId, actor.organizationName);
    const body = req.body as { enabledModules?: string[] };
    if (Array.isArray(body.enabledModules)) {
      theme.enabledModules = body.enabledModules;
      const tenantMatch = tenantsList.find((t) => t.id === actor.organizationId);
      if (tenantMatch) {
        tenantMatch.enabledModules = [...body.enabledModules];
      }
    }
    return res.json(buildOrgAdminOverview(actor));
  });

  app.post('/api/org-admin/units', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const body = req.body as { name?: string; type?: OrgUnitNode['type']; leadName?: string; site?: string; headcount?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'Nom de l’entité requis.' });
    orgUnits.push({
      id: `unit-${Date.now()}`,
      name: body.name.trim(),
      type: body.type || 'SERVICE',
      parentId: 'unit-1',
      leadName: body.leadName?.trim() || actor.name,
      site: body.site?.trim() || 'Dakar Plateau',
      headcount: Number(body.headcount) || 1,
    });
    return res.status(201).json(buildOrgAdminOverview(actor));
  });

  app.post('/api/org-admin/tokens', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const body = req.body as { label?: string; scopes?: string[] };
    if (!body.label?.trim()) return res.status(400).json({ error: 'Libellé du jeton requis.' });
    const rawHex = crypto.randomBytes(4).toString('hex');
    orgTokens.unshift({
      id: `tok-${Date.now()}`,
      label: body.label.trim(),
      prefix: `tpd_live_${rawHex}...`,
      scopes: Array.isArray(body.scopes) && body.scopes.length > 0 ? body.scopes : ['hr:read', 'workflows:read'],
      createdAt: new Date().toISOString(),
      revoked: false,
    });
    return res.status(201).json(buildOrgAdminOverview(actor));
  });

  app.patch('/api/org-admin/tokens/:id/revoke', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const tok = orgTokens.find((t) => t.id === req.params.id);
    if (tok) tok.revoked = true;
    return res.json(buildOrgAdminOverview(actor));
  });

  app.post('/api/org-admin/webhooks', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    const body = req.body as { url?: string; events?: string[] };
    if (!body.url?.trim()) return res.status(400).json({ error: 'URL webhook requise.' });
    orgWebhooks.unshift({
      id: `wh-${Date.now()}`,
      url: body.url.trim(),
      events: Array.isArray(body.events) && body.events.length > 0 ? body.events : ['leave.approved', 'request.completed'],
      hmacSecretMasked: `whsec_••••••••${crypto.randomBytes(2).toString('hex')}`,
      active: true,
      lastDeliveryStatus: 'OK',
    });
    return res.status(201).json(buildOrgAdminOverview(actor));
  });

  app.post('/api/org-admin/backups', (req: Request, res: Response) => {
    const actor = requireBusinessActor(req, res);
    if (!actor) return;
    if (!canEditOrgAdmin(actor)) {
      return res.status(403).json({ error: 'Droits Direction entreprise requis.' });
    }
    orgBackups.unshift({
      id: `bkp-${Date.now()}`,
      createdAt: new Date().toISOString(),
      sizeMb: 416,
      type: 'MANUELLE',
      status: 'VERIFIEE',
    });
    return res.status(201).json(buildOrgAdminOverview(actor));
  });

  // =========================================================================
  // 7. COURRIER INSTITUTIONNEL, VISITEURS & RESSOURCES (§4.15, EF-077)
  // =========================================================================
  function buildOperationsOverview(): OperationsOverviewPayload {
    const todayIso = new Date().toISOString().slice(0, 10);
    return {
      mail: institutionalMail,
      visitors: visitorLogs,
      bookings: sharedBookings,
      resourcesCatalog,
      stats: {
        openMailCount: institutionalMail.filter((m) => m.status !== 'ARCHIVE' && m.status !== 'TRAITE').length,
        visitorsOnSite: visitorLogs.filter((v) => v.status === 'SUR_SITE').length,
        bookingsToday: sharedBookings.filter((b) => b.date === todayIso || b.date === '2026-11-18').length,
      },
    };
  }

  app.get('/api/operations/overview', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    return res.json(buildOperationsOverview());
  });

  app.post('/api/operations/mail', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    const body = req.body as {
      direction?: InstitutionalMailDirection;
      subject?: string;
      correspondent?: string;
      imputedToName?: string;
      department?: string;
      confidentiality?: DocumentClassification;
      dueDate?: string;
    };
    if (!body.subject?.trim() || !body.correspondent?.trim()) {
      return res.status(400).json({ error: 'Objet et correspondant requis.' });
    }
    const dir = body.direction || 'ARRIVEE';
    const prefix = dir === 'ARRIVEE' ? 'ARR' : 'DEP';
    institutionalMail.unshift({
      id: `mail-${Date.now()}`,
      reference: `${prefix}-2026-${String(institutionalMail.length + 215)}`,
      direction: dir,
      subject: body.subject.trim(),
      correspondent: body.correspondent.trim(),
      confidentiality: body.confidentiality || 'INTERNE',
      imputedToName: body.imputedToName?.trim() || actor.name,
      department: body.department?.trim() || 'Direction Générale',
      dueDate: body.dueDate || '2026-11-25',
      status: 'ENREGISTRE',
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json(buildOperationsOverview());
  });

  app.patch('/api/operations/mail/:id/status', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    const mail = institutionalMail.find((m) => m.id === req.params.id);
    if (!mail) return res.status(404).json({ error: 'Courrier introuvable.' });
    const body = req.body as { status: InstitutionalMailRecord['status'] };
    mail.status = body.status;
    return res.json(buildOperationsOverview());
  });

  app.post('/api/operations/visitors', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    const body = req.body as {
      visitorName?: string;
      organization?: string;
      idDocumentNumber?: string;
      hostName?: string;
      site?: string;
      purpose?: string;
    };
    if (!body.visitorName?.trim()) return res.status(400).json({ error: 'Nom du visiteur requis.' });
    visitorLogs.unshift({
      id: `vis-${Date.now()}`,
      visitorName: body.visitorName.trim(),
      organization: body.organization?.trim() || 'Visiteur externe',
      idDocumentNumber: body.idDocumentNumber?.trim() || 'CNI vérifiée',
      hostName: body.hostName?.trim() || actor.name,
      site: body.site || 'Dakar Plateau',
      purpose: body.purpose?.trim() || 'Rendez-vous professionnel',
      badgeCode: `VIS-${String(visitorLogs.length + 43).padStart(3, '0')}`,
      checkInAt: new Date().toISOString(),
      status: 'SUR_SITE',
    });
    return res.status(201).json(buildOperationsOverview());
  });

  app.patch('/api/operations/visitors/:id/checkout', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    const vis = visitorLogs.find((v) => v.id === req.params.id);
    if (!vis) return res.status(404).json({ error: 'Visiteur introuvable.' });
    vis.status = 'SORTI';
    vis.checkOutAt = new Date().toISOString();
    return res.json(buildOperationsOverview());
  });

  app.post('/api/operations/bookings', (req: Request, res: Response) => {
    const actor = requireOperationsActor(req, res);
    if (!actor) return;
    const body = req.body as {
      resourceName?: string;
      date?: string;
      startHour?: number;
      endHour?: number;
      purpose?: string;
    };
    if (!body.resourceName || !body.date || !body.purpose?.trim()) {
      return res.status(400).json({ error: 'Ressource, date et motif requis.' });
    }
    const startH = Number(body.startHour) || 9;
    const endH = Number(body.endHour) || startH + 2;
    const conflict = sharedBookings.find(
      (b) =>
        b.resourceName === body.resourceName &&
        b.date === body.date &&
        !(endH <= b.startHour || startH >= b.endHour),
    );
    if (conflict) {
      return res.status(409).json({
        error: `Conflit de réservation avec ${conflict.bookedByName} (${conflict.startHour}h–${conflict.endHour}h).`,
      });
    }
    const catalogMatch = resourcesCatalog.find((r) => r.name === body.resourceName);
    sharedBookings.unshift({
      id: `res-${Date.now()}`,
      resourceName: body.resourceName,
      resourceType: catalogMatch?.type || 'SALLE',
      site: catalogMatch?.site || 'Dakar Plateau',
      date: body.date,
      startHour: startH,
      endHour: endH,
      bookedByUserId: actor.id,
      bookedByName: actor.name,
      purpose: body.purpose.trim(),
      status: 'CONFIRME',
    });
    return res.status(201).json(buildOperationsOverview());
  });

  // =========================================================================
  // 8. BACK-OFFICE SUPERADMIN : MULTI-TENANTS, FACTURATION FCFA & SUPPORT
  // =========================================================================
  function buildSuperadminTenantsPayload(): SuperadminTenantsPayload {
    const active = tenantsList.filter((t) => t.status === 'ACTIF').length;
    const trial = tenantsList.filter((t) => t.status === 'ESSAI_30J').length;
    const mrr = tenantsList
      .filter((t) => t.status !== 'SUSPENDU_IMPAYE')
      .reduce((s, t) => s + t.monthlyFeeFcfa, 0);
    return {
      tenants: tenantsList,
      invoices: tenantInvoices,
      tickets: supportTickets,
      servicesHealth,
      kpis: {
        totalTenants: tenantsList.length,
        activeTenants: active,
        trialTenants: trial,
        mrrFcfa: mrr,
        arrFcfa: mrr * 12,
        churnPct: 2.1,
        openTickets: supportTickets.filter((t) => t.status !== 'RESOLU').length,
      },
    };
  }

  app.get('/api/superadmin/tenants/overview', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor || actor.space !== 'superadmin') {
      return res.status(403).json({ error: 'Accès réservé au Superadmin Teranga.' });
    }
    return res.json(buildSuperadminTenantsPayload());
  });

  app.post('/api/superadmin/tenants', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor || actor.space !== 'superadmin' || actor.role !== 'SUPERADMIN') {
      return res.status(403).json({ error: 'Création de tenant réservée au rôle SUPERADMIN.' });
    }
    const body = req.body as {
      name?: string;
      subdomain?: string;
      plan?: TenantPlanTier;
      organizationType?: TenantRecord['organizationType'];
      adminEmail?: string;
      userQuota?: number;
      monthlyFeeFcfa?: number;
      logoUrl?: string;
    };
    if (!body.name?.trim() || !body.subdomain?.trim() || !body.adminEmail?.trim()) {
      return res.status(400).json({ error: 'Nom, sous-domaine et e-mail administrateur requis.' });
    }
    const logoCheck = body.logoUrl !== undefined ? sanitizeMediaString(body.logoUrl) : { valid: true, value: undefined };
    if (!logoCheck.valid) {
      return res.status(400).json({ error: 'Format de logo invalide.' });
    }
    const plan = body.plan || 'STANDARD';
    const orgType = body.organizationType || 'ENTREPRISE';
    const isNgo = orgType === 'ONG_ASSOCIATION';
    const tenant: TenantRecord = {
      id: `ten-${Date.now()}`,
      name: body.name.trim(),
      organizationType: orgType,
      logoUrl: logoCheck.value,
      subdomain: `${body.subdomain.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')}.terangaprestige.digital`,
      plan,
      status: 'ESSAI_30J',
      adminEmail: body.adminEmail.trim(),
      userCount: 1,
      userQuota: Number(body.userQuota) || (plan === 'SOUVERAIN' ? 500 : plan === 'PREMIUM' ? 150 : 50),
      storageUsedGb: 0.2,
      storageQuotaGb: plan === 'SOUVERAIN' ? 1000 : plan === 'PREMIUM' ? 200 : 25,
      monthlyFeeFcfa: Number(body.monthlyFeeFcfa) || (plan === 'SOUVERAIN' ? 1250000 : plan === 'PREMIUM' ? 350000 : 120000),
      enabledModules: isNgo
        ? ['pack_ngo', 'hr', 'missions', 'workflows', 'ged', 'comms', 'operations', 'tasks', 'planning', 'accounting']
        : ['hr', 'workflows', 'ged', 'comms', 'planning'],
      featureFlags: isNgo
        ? ['pack_ngo', 'offline_pwa', 'donor_portal', 'beneficiary_pii_mask']
        : plan === 'SOUVERAIN'
          ? ['sovereign_dedicated']
          : ['v1_core'],
      createdAt: new Date().toISOString().slice(0, 10),
    };
    tenantsList.unshift(tenant);

    // Sync tenant into SaaS core state so PostgreSQL / Supabase tables stay aligned
    const cleanSlug = tenant.subdomain.split('.')[0] || tenant.id;
    const nowFull = new Date().toISOString();
    const trialEndIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    if (!saasState.organizations.some((o) => o.id === tenant.id || o.slug === cleanSlug)) {
      saasState.organizations.push({
        id: tenant.id,
        slug: cleanSlug,
        subdomain: cleanSlug,
        name: tenant.name,
        organizationType: tenant.organizationType || 'ENTREPRISE',
        sector: tenant.organizationType === 'ONG_ASSOCIATION' ? 'ONG / Humanitaire' : 'Services & Entreprise',
        ninea: '',
        city: 'Dakar',
        country: 'Sénégal',
        logoUrl: tenant.logoUrl,
        status: 'TRIAL',
        trialEndsAt: trialEndIso,
        enabledModules: tenant.enabledModules,
        createdAt: nowFull,
        updatedAt: nowFull,
      });
      const matchedPlan =
        saasState.plans.find((p) => p.code === (isNgo ? 'ONG_IMPACT' : plan === 'SOUVERAIN' ? 'ENTERPRISE' : plan === 'PREMIUM' ? 'BUSINESS' : 'STARTER')) ||
        saasState.plans[0];
      if (matchedPlan) {
        saasState.subscriptions.push({
          id: `sub-${tenant.id}`,
          organizationId: tenant.id,
          planId: matchedPlan.id,
          planCode: matchedPlan.code,
          planName: matchedPlan.name,
          status: 'TRIALING',
          billingCycle: 'MONTHLY',
          currentPeriodStart: nowFull,
          currentPeriodEnd: trialEndIso,
          trialEndsAt: trialEndIso,
          seatsLimit: tenant.userQuota,
          storageLimitMb: tenant.storageQuotaGb * 1024,
          updatedAt: nowFull,
        });
      }
    }

    tenantInvoices.unshift({
      id: `tinv-${Date.now()}`,
      invoiceNumber: `FAC-SAAS-2026-${String(tenantInvoices.length + 1101)}`,
      tenantId: tenant.id,
      tenantName: tenant.name,
      periodLabel: 'Activation Essai / Premier mois',
      amountFcfa: tenant.monthlyFeeFcfa,
      paymentMethod: 'WAVE',
      status: 'EN_ATTENTE',
      issuedAt: new Date().toISOString().slice(0, 10),
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'TENANT_CREATED',
      target: tenant.name,
      details: `Plan ${plan} · ${tenant.subdomain}`,
      severity: 'INFO',
    });

    saveServerSnapshotNow();
    return res.status(201).json(buildSuperadminTenantsPayload());
  });

  app.patch('/api/superadmin/tenants/:id', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor || actor.space !== 'superadmin' || actor.role !== 'SUPERADMIN') {
      return res.status(403).json({ error: 'Modification de tenant réservée au rôle SUPERADMIN.' });
    }
    const tenant = tenantsList.find((t) => t.id === req.params.id);
    if (!tenant) return res.status(404).json({ error: 'Organisation introuvable.' });
    const body = req.body as {
      status?: TenantStatus;
      plan?: TenantPlanTier;
      toggleFlag?: string;
      logoUrl?: string | null;
    };
    if (body.status) tenant.status = body.status;
    if (body.plan) tenant.plan = body.plan;
    if (body.logoUrl !== undefined) {
      const check = sanitizeMediaString(body.logoUrl);
      if (!check.valid) {
        return res.status(400).json({ error: 'Format de logo invalide.' });
      }
      tenant.logoUrl = check.clear ? undefined : check.value;
      const existingTheme = orgThemes.get(tenant.id);
      if (existingTheme) {
        existingTheme.logoUrl = tenant.logoUrl;
      }
    }
    if (body.toggleFlag) {
      if (tenant.featureFlags.includes(body.toggleFlag)) {
        tenant.featureFlags = tenant.featureFlags.filter((f) => f !== body.toggleFlag);
      } else {
        tenant.featureFlags.push(body.toggleFlag);
      }
    }
    return res.json(buildSuperadminTenantsPayload());
  });

  app.post('/api/superadmin/invoices/:id/pay', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor || actor.space !== 'superadmin' || actor.role !== 'SUPERADMIN') {
      return res.status(403).json({ error: 'Encaissement SaaS réservé au rôle SUPERADMIN.' });
    }
    const inv = tenantInvoices.find((i) => i.id === req.params.id);
    if (!inv) return res.status(404).json({ error: 'Facture introuvable.' });
    const body = req.body as { paymentMethod?: TenantInvoiceRecord['paymentMethod'] };
    if (body.paymentMethod) inv.paymentMethod = body.paymentMethod;
    inv.status = 'PAYEE';
    inv.paidAt = new Date().toISOString().slice(0, 10);
    const tenant = tenantsList.find((t) => t.id === inv.tenantId);
    if (tenant && tenant.status === 'ESSAI_30J') {
      tenant.status = 'ACTIF';
    }
    return res.json(buildSuperadminTenantsPayload());
  });

  app.patch('/api/superadmin/tickets/:id/status', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor || actor.space !== 'superadmin') {
      return res.status(403).json({ error: 'Accès réservé au Superadmin Teranga.' });
    }
    const tkt = supportTickets.find((t) => t.id === req.params.id);
    if (!tkt) return res.status(404).json({ error: 'Ticket introuvable.' });
    const body = req.body as { status: SupportTicketRecord['status'] };
    tkt.status = body.status;
    return res.json(buildSuperadminTenantsPayload());
  });

  // =========================================================================
  // 9. CHAÎNE DES ORDRES DE MISSION & FRAIS DE DÉPLACEMENT (SECTEUR PUBLIC SN)
  // =========================================================================
  function computeMissionDays(departureDate: string, returnDate: string): number {
    const start = new Date(`${departureDate}T00:00:00`);
    const end = new Date(`${returnDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
    return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  }

  function resolveAgentCategory(actor: ActiveActorContext, requested?: MissionAgentCategory): MissionAgentCategory {
    if (requested) return requested;
    if (
      (actor.space === 'intranet' && (actor.role === 'OWNER' || actor.role === 'DIRECTION')) ||
      actor.space === 'accounting'
    ) {
      return 'CAT_A_HAUTE_DIRECTION';
    }
    if (actor.space === 'intranet' && actor.role === 'MANAGER') return 'CAT_B_CADRE';
    return 'CAT_C_EXECUTION';
  }

  function getBlockingMissionForUser(userId: string): MissionOrderRecord | undefined {
    const todayIso = new Date().toISOString().slice(0, 10);
    return missionOrders.find(
      (m) =>
        m.agentUserId === userId &&
        m.advancePaidFcfa > 0 &&
        (m.status === 'APPROUVE_SG' || m.status === 'EN_MISSION') &&
        m.returnDate < todayIso,
    );
  }

  function canMissionN1(actor: ActiveActorContext): boolean {
    return actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role);
  }

  function canMissionDage(actor: ActiveActorContext): boolean {
    return (
      (actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role)) ||
      (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role))
    );
  }

  function canMissionSg(actor: ActiveActorContext): boolean {
    return actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role);
  }

  function resolveDestinationCity(cityId?: string, destination?: string): MissionDestinationCity | undefined {
    if (cityId) {
      const byId = missionDestinationCities.find((c) => c.id === cityId);
      if (byId) return byId;
    }
    if (destination?.trim()) {
      const needle = destination.trim().toLowerCase();
      return missionDestinationCities.find(
        (c) =>
          needle.includes(c.city.toLowerCase()) ||
          c.city.toLowerCase().includes(needle) ||
          needle.includes(c.city.split(' ')[0].toLowerCase()),
      );
    }
    return undefined;
  }

  function calculateMissionBreakdown(params: {
    cityId?: string;
    destination?: string;
    zone?: MissionZone;
    agentCategory: MissionAgentCategory;
    departureDate?: string;
    returnDate?: string;
    daysCountOverride?: number;
    transportMode: MissionTransportMode;
    lodgingCoveredByHost?: boolean;
    mealsCoveredByHost?: boolean;
    customLodgingFcfa?: number;
    customTransportFcfa?: number;
    advanceRequestedPct?: 0 | 50 | 80 | 100;
  }): MissionCalculationBreakdown {
    const matchedCity = resolveDestinationCity(params.cityId, params.destination);
    const zone: MissionZone = params.zone || matchedCity?.zone || 'SENEGAL_INTERIEUR';
    const tariff =
      missionTariffs.find((t) => t.zone === zone && t.category === params.agentCategory) ||
      missionTariffs[4];

    let daysCount = 0;
    if (params.daysCountOverride !== undefined && Number(params.daysCountOverride) > 0) {
      daysCount = Math.max(1, Math.min(90, Math.round(Number(params.daysCountOverride))));
    } else if (params.departureDate && params.returnDate) {
      daysCount = computeMissionDays(params.departureDate, params.returnDate);
    }
    if (daysCount <= 0) daysCount = 1;

    const nightsCount = Math.max(0, daysCount - 1);
    const mealsCoveredByHost = Boolean(params.mealsCoveredByHost);
    const lodgingCoveredByHost = Boolean(params.lodgingCoveredByHost);

    // Règle fonction publique SN : abattement de 50% sur l'indemnité de subsistance si restauration assurée par l'hôte
    const dailyPerDiemRateFcfa = tariff.dailyRateFcfa;
    const effectiveDailyPerDiemFcfa = mealsCoveredByHost
      ? Math.round(dailyPerDiemRateFcfa * 0.5)
      : dailyPerDiemRateFcfa;
    const perDiemTotalFcfa = effectiveDailyPerDiemFcfa * daysCount;

    const lodgingCeilingPerNightFcfa = tariff.lodgingCeilingFcfa;
    const lodgingTotalFcfa = lodgingCoveredByHost
      ? 0
      : params.customLodgingFcfa !== undefined
        ? Math.max(0, Math.round(params.customLodgingFcfa))
        : nightsCount * lodgingCeilingPerNightFcfa;

    const distanceOneWay = matchedCity ? matchedCity.distanceFromDakarKm : zone === 'DAKAR_PERIPHERIE' ? 35 : zone === 'SENEGAL_INTERIEUR' ? 240 : zone === 'UEMOA_AFRIQUE' ? 1800 : 4200;
    const distanceRoundTripKm = distanceOneWay * 2;
    const tollFcfa = matchedCity ? matchedCity.tollRoundTripFcfa : 0;

    let autoTransportBase = 0;
    if (params.transportMode === 'VEHICULE_ADMIN') {
      // Dotation gasoil fonction publique (~95 FCFA/km A/R, forfait mini 10 000 FCFA intra-Dakar)
      autoTransportBase = Math.max(10000, Math.round(distanceRoundTripKm * 95));
    } else if (params.transportMode === 'VEHICULE_PERSONNEL') {
      // Indemnité kilométrique barème administratif (~150 FCFA/km A/R)
      autoTransportBase = Math.max(12000, Math.round(distanceRoundTripKm * 150));
    } else if (params.transportMode === 'TRANSPORT_PUBLIC') {
      autoTransportBase =
        matchedCity?.publicTransitRoundTripFcfa ??
        Math.max(4000, Math.round(distanceRoundTripKm * 45));
    } else {
      // AVION
      autoTransportBase =
        matchedCity?.flightEstimateFcfa ??
        (zone === 'SENEGAL_INTERIEUR' ? 140000 : zone === 'UEMOA_AFRIQUE' ? 390000 : 750000);
    }

    const autoToll =
      params.transportMode === 'VEHICULE_ADMIN' || params.transportMode === 'VEHICULE_PERSONNEL'
        ? tollFcfa
        : 0;
    const transportAllowanceFcfa =
      params.customTransportFcfa !== undefined
        ? Math.max(0, Math.round(params.customTransportFcfa))
        : autoTransportBase;
    const totalTransportFcfa =
      params.customTransportFcfa !== undefined
        ? transportAllowanceFcfa
        : transportAllowanceFcfa + autoToll;

    const totalEstimatedFcfa = perDiemTotalFcfa + lodgingTotalFcfa + totalTransportFcfa;
    const advanceRequestedPct: 0 | 50 | 80 | 100 =
      params.advanceRequestedPct === 0 ||
      params.advanceRequestedPct === 50 ||
      params.advanceRequestedPct === 80 ||
      params.advanceRequestedPct === 100
        ? params.advanceRequestedPct
        : 80;
    const advanceAmountFcfa = Math.round((totalEstimatedFcfa * advanceRequestedPct) / 100);
    const balanceAfterMissionFcfa = totalEstimatedFcfa - advanceAmountFcfa;

    return {
      cityId: matchedCity?.id,
      cityName: matchedCity?.city || params.destination?.trim() || tariff.zoneLabel,
      regionOrCountry: matchedCity?.regionOrCountry || tariff.zoneLabel,
      zone,
      zoneLabel: tariff.zoneLabel,
      category: params.agentCategory,
      categoryLabel: tariff.categoryLabel,
      daysCount,
      nightsCount,
      distanceRoundTripKm,
      dailyPerDiemRateFcfa,
      effectiveDailyPerDiemFcfa,
      perDiemTotalFcfa,
      lodgingCeilingPerNightFcfa,
      lodgingTotalFcfa,
      transportAllowanceFcfa,
      tollFcfa: params.customTransportFcfa !== undefined ? 0 : autoToll,
      totalTransportFcfa,
      totalEstimatedFcfa,
      advanceRequestedPct,
      advanceAmountFcfa,
      balanceAfterMissionFcfa,
      lodgingCoveredByHost,
      mealsCoveredByHost,
      legalReference:
        'Décret n° 2012-1284 / Barème indemnités de mission Fonction Publique (Sénégal & UEMOA)',
    };
  }

  function buildMissionsOverview(actor: ActiveActorContext): MissionOverviewPayload {
    const isFullScope =
      (actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role)) ||
      (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role));

    const isTeamManager = actor.space === 'intranet' && actor.role === 'MANAGER';

    const visibleMissions = missionOrders
      .filter((m) => {
        if (isFullScope) return true;
        if (isTeamManager) return m.organizationId === actor.organizationId || m.agentUserId === actor.id;
        return m.agentUserId === actor.id;
      })
      .map((m) => ({
        ...m,
        agentAvatarUrl: resolveUserAvatarUrl(m.agentUserId),
      }));

    const blocking = getBlockingMissionForUser(actor.id);
    const vehiclesCatalog = resourcesCatalog
      .filter((r) => r.type === 'VEHICULE')
      .map((r) => ({ name: r.name, site: r.site, capacity: r.capacity }));

    return {
      missions: visibleMissions,
      tariffs: missionTariffs,
      destinationCities: missionDestinationCities,
      vehiclesCatalog,
      canValidateN1: canMissionN1(actor),
      canValidateDage: canMissionDage(actor),
      canApproveSg: canMissionSg(actor),
      hasPendingReportBlock: Boolean(blocking),
      blockingMissionRef: blocking?.reference,
      stats: {
        total: visibleMissions.length,
        inApproval: visibleMissions.filter((m) => ['SOUMIS_N1', 'VISA_DAGE'].includes(m.status)).length,
        activeMissions: visibleMissions.filter((m) => ['APPROUVE_SG', 'EN_MISSION'].includes(m.status)).length,
        awaitingReport: visibleMissions.filter((m) => ['APPROUVE_SG', 'EN_MISSION', 'RAPPORT_DEPOSE'].includes(m.status)).length,
        totalCommittedFcfa: visibleMissions
          .filter((m) => m.status !== 'REJETE')
          .reduce((s, m) => s + m.totalEstimatedFcfa, 0),
        totalAdvancePaidFcfa: visibleMissions
          .filter((m) => m.status !== 'REJETE')
          .reduce((s, m) => s + m.advancePaidFcfa, 0),
      },
    };
  }

  app.get('/api/missions/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildMissionsOverview(actor));
  });

  app.post('/api/missions/calculate', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const body = req.body as {
      cityId?: string;
      destination?: string;
      zone?: MissionZone;
      agentCategory?: MissionAgentCategory;
      departureDate?: string;
      returnDate?: string;
      daysCount?: number;
      transportMode?: MissionTransportMode;
      lodgingCoveredByHost?: boolean;
      mealsCoveredByHost?: boolean;
      customLodgingFcfa?: number;
      customTransportFcfa?: number;
      advanceRequestedPct?: 0 | 50 | 80 | 100;
    };

    const agentCategory = resolveAgentCategory(actor, body.agentCategory);
    const breakdown = calculateMissionBreakdown({
      cityId: body.cityId,
      destination: body.destination,
      zone: body.zone,
      agentCategory,
      departureDate: body.departureDate,
      returnDate: body.returnDate,
      daysCountOverride: body.daysCount,
      transportMode: body.transportMode || 'VEHICULE_ADMIN',
      lodgingCoveredByHost: body.lodgingCoveredByHost,
      mealsCoveredByHost: body.mealsCoveredByHost,
      customLodgingFcfa: body.customLodgingFcfa,
      customTransportFcfa: body.customTransportFcfa,
      advanceRequestedPct: body.advanceRequestedPct,
    });

    return res.json(breakdown);
  });

  app.post('/api/missions', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const body = req.body as {
      title?: string;
      cityId?: string;
      destination?: string;
      zone?: MissionZone;
      departureDate?: string;
      returnDate?: string;
      agentCategory?: MissionAgentCategory;
      transportMode?: MissionTransportMode;
      vehicleName?: string;
      lodgingCoveredByHost?: boolean;
      mealsCoveredByHost?: boolean;
      lodgingEstimateFcfa?: number;
      transportEstimateFcfa?: number;
      advanceRequestedPct?: 0 | 50 | 80 | 100;
      submitNow?: boolean;
      projectId?: string;
      donorId?: string;
      budgetLineId?: string;
    };

    if (!body.title?.trim() || (!body.destination?.trim() && !body.cityId) || !body.departureDate || !body.returnDate) {
      return res.status(400).json({ error: 'Objet, destination et dates de mission requis.' });
    }

    const daysCount = computeMissionDays(body.departureDate, body.returnDate);
    if (daysCount <= 0) {
      return res.status(400).json({ error: 'La date de retour doit être postérieure ou égale au départ.' });
    }

    const advancePct: 0 | 50 | 80 | 100 =
      body.advanceRequestedPct === 0 ||
      body.advanceRequestedPct === 50 ||
      body.advanceRequestedPct === 80 ||
      body.advanceRequestedPct === 100
        ? body.advanceRequestedPct
        : 80;

    // Enforce mandatory report closure before requesting a new advance
    const blocking = getBlockingMissionForUser(actor.id);
    if (blocking && advancePct > 0) {
      return res.status(409).json({
        error: `Avance bloquée : vous devez d’abord déposer le rapport de mission et les justificatifs pour ${blocking.reference} (${blocking.destination}).`,
      });
    }

    const agentCategory = resolveAgentCategory(actor, body.agentCategory);
    const transportMode: MissionTransportMode = body.transportMode || 'VEHICULE_ADMIN';
    const breakdown = calculateMissionBreakdown({
      cityId: body.cityId,
      destination: body.destination,
      zone: body.zone,
      agentCategory,
      departureDate: body.departureDate,
      returnDate: body.returnDate,
      transportMode,
      lodgingCoveredByHost: body.lodgingCoveredByHost,
      mealsCoveredByHost: body.mealsCoveredByHost,
      customLodgingFcfa: body.lodgingEstimateFcfa,
      customTransportFcfa: body.transportEstimateFcfa,
      advanceRequestedPct: advancePct,
    });

    const zone = breakdown.zone;
    const perDiemDailyFcfa = breakdown.effectiveDailyPerDiemFcfa;
    const perDiemTotalFcfa = breakdown.perDiemTotalFcfa;
    const nights = breakdown.nightsCount;
    const lodgingEstimateFcfa = breakdown.lodgingTotalFcfa;
    const transportEstimateFcfa = breakdown.totalTransportFcfa;
    const totalEstimatedFcfa = breakdown.totalEstimatedFcfa;
    const resolvedDestination = body.destination?.trim() || breakdown.cityName;

    let bookingId: string | undefined;
    let chosenVehicle: string | undefined;

    if (transportMode === 'VEHICULE_ADMIN' && body.vehicleName?.trim()) {
      chosenVehicle = body.vehicleName.trim();
      const conflict = sharedBookings.find(
        (b) =>
          b.resourceName === chosenVehicle &&
          b.date >= body.departureDate! &&
          b.date <= body.returnDate!,
      );
      if (conflict) {
        return res.status(409).json({
          error: `Véhicule indisponible : ${chosenVehicle} est déjà réservé le ${conflict.date} par ${conflict.bookedByName}.`,
        });
      }
      bookingId = `res-${Date.now()}`;
      sharedBookings.unshift({
        id: bookingId,
        resourceName: chosenVehicle,
        resourceType: 'VEHICULE',
        site: 'Mission Extérieure',
        date: body.departureDate,
        startHour: 8,
        endHour: 18,
        bookedByUserId: actor.id,
        bookedByName: actor.name,
        purpose: `Ordre de mission : ${body.title.trim()} (${resolvedDestination})`,
        status: body.submitNow === false ? 'EN_ATTENTE' : 'CONFIRME',
      });
    }

    const hrProf = hrProfiles.find((p) => p.userId === actor.id);
    const refNumber = `OM-2026-${String(missionOrders.length + 82).padStart(3, '0')}`;
    const submitNow = body.submitNow !== false;

    const expenseLines: MissionExpenseLine[] = [
      {
        id: `ml-${Date.now()}-1`,
        category: 'PER_DIEM',
        label: `Per diem officiel (${daysCount} j × ${perDiemDailyFcfa.toLocaleString('fr-FR')} FCFA${body.mealsCoveredByHost ? ' · abattement repas 50%' : ''})`,
        estimatedFcfa: perDiemTotalFcfa,
      },
      ...(lodgingEstimateFcfa > 0
        ? [
            {
              id: `ml-${Date.now()}-2`,
              category: 'HEBERGEMENT' as const,
              label: `Hébergement (${nights} nuitée${nights > 1 ? 's' : ''})`,
              estimatedFcfa: lodgingEstimateFcfa,
            },
          ]
        : []),
      ...(transportEstimateFcfa > 0
        ? [
            {
              id: `ml-${Date.now()}-3`,
              category:
                transportMode === 'VEHICULE_ADMIN' || transportMode === 'VEHICULE_PERSONNEL'
                  ? ('CARBURANT_PEAGE' as const)
                  : ('BILLET_TRANSPORT' as const),
              label:
                transportMode === 'AVION'
                  ? 'Billet d’avion A/R'
                  : transportMode === 'VEHICULE_ADMIN'
                    ? `Dotation carburant & péage (${breakdown.distanceRoundTripKm} km A/R)`
                    : transportMode === 'VEHICULE_PERSONNEL'
                      ? `Indemnité kilométrique & péage (${breakdown.distanceRoundTripKm} km A/R)`
                      : 'Titre de transport public A/R',
              estimatedFcfa: transportEstimateFcfa,
            },
          ]
        : []),
    ];

    const newMission: MissionOrderRecord = {
      id: `om-${Date.now()}`,
      reference: refNumber,
      agentUserId: actor.id,
      agentName: actor.name,
      agentJobTitle: hrProf?.jobTitle || actor.role,
      agentCategory,
      department: hrProf?.department || actor.organizationName,
      organizationId: actor.organizationId,
      title: body.title.trim(),
      destination: resolvedDestination,
      zone,
      departureDate: body.departureDate,
      returnDate: body.returnDate,
      daysCount,
      transportMode,
      vehicleName: chosenVehicle,
      bookingId,
      perDiemDailyFcfa,
      perDiemTotalFcfa,
      lodgingEstimateFcfa,
      transportEstimateFcfa,
      totalEstimatedFcfa,
      advanceRequestedPct: advancePct,
      advancePaidFcfa: 0,
      expenseLines,
      status: submitNow ? 'SOUMIS_N1' : 'BROUILLON',
      currentApproverRole: submitNow ? 'Supérieur Hiérarchique (N+1)' : 'Brouillon agent',
      approvalTrail: [
        {
          id: `ma-${Date.now()}`,
          stepLabel: submitNow ? 'Création & Soumission' : 'Enregistrement brouillon',
          actorName: actor.name,
          action: submitNow ? 'SOUMIS' : 'CREATION',
          timestamp: new Date().toISOString(),
        },
      ],
      verificationQrCode: `QR-${refNumber}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      createdAt: new Date().toISOString(),
      projectId: body.projectId?.trim() || undefined,
      donorId: body.donorId?.trim() || undefined,
      budgetLineId: body.budgetLineId?.trim() || undefined,
    };

    missionOrders.unshift(newMission);

    if (submitNow) {
      const targetMgrId = findOrgManagerUserId(actor.organizationId, actor.id);
      if (targetMgrId) {
        pushNotification({
          userId: targetMgrId,
          organizationId: actor.organizationId,
          title: `Nouvel ordre de mission ${newMission.reference}`,
          message: `${actor.name} soumet une mission vers ${newMission.destination} (${totalEstimatedFcfa.toLocaleString('fr-FR')} FCFA).`,
          category: 'WORKFLOW',
          priority: 'HAUTE',
          targetSection: 'missions',
        });
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'MISSION_ORDER_CREATED',
      target: newMission.reference,
      details: `${newMission.destination} (${daysCount}j · ${totalEstimatedFcfa} FCFA)`,
      severity: 'INFO',
    });

    return res.status(201).json(buildMissionsOverview(actor));
  });

  app.patch('/api/missions/:id/workflow', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const mission = missionOrders.find((m) => m.id === req.params.id);
    if (!mission) return res.status(404).json({ error: 'Ordre de mission introuvable.' });

    const body = req.body as {
      action: 'SUBMIT' | 'VISA_N1' | 'VISA_DAGE' | 'APPROVE_SG' | 'START_MISSION' | 'REJECT';
      note?: string;
    };

    const nowIso = new Date().toISOString();

    if (body.action === 'SUBMIT') {
      if (mission.agentUserId !== actor.id && !canMissionSg(actor)) {
        return res.status(403).json({ error: 'Action réservée au porteur de la mission.' });
      }
      mission.status = 'SOUMIS_N1';
      mission.currentApproverRole = 'Supérieur Hiérarchique (N+1)';
      mission.approvalTrail.push({
        id: `ma-${Date.now()}`,
        stepLabel: 'Soumission au visa N+1',
        actorName: actor.name,
        action: 'SOUMIS',
        note: body.note?.trim(),
        timestamp: nowIso,
      });
    } else if (body.action === 'VISA_N1') {
      if (!canMissionN1(actor)) {
        return res.status(403).json({ error: 'Visa réservé au supérieur hiérarchique (N+1) ou Direction.' });
      }
      if (mission.status !== 'SOUMIS_N1') {
        return res.status(400).json({ error: 'Cet ordre de mission n’est pas à l’étape N+1.' });
      }
      mission.status = 'VISA_DAGE';
      mission.currentApproverRole = 'DAGE / Contrôle Budgétaire';
      mission.approvalTrail.push({
        id: `ma-${Date.now()}`,
        stepLabel: 'Visa Hiérarchique N+1',
        actorName: actor.name,
        action: 'VISA_N1',
        note: body.note?.trim(),
        timestamp: nowIso,
      });
    } else if (body.action === 'VISA_DAGE') {
      if (!canMissionDage(actor)) {
        return res.status(403).json({ error: 'Visa budgétaire réservé à la DAGE / Comptabilité / Direction.' });
      }
      if (mission.status !== 'VISA_DAGE') {
        return res.status(400).json({ error: 'Cet ordre de mission doit d’abord recevoir le visa N+1.' });
      }
      if (mission.approvalTrail.some((a) => a.action === 'VISA_DAGE')) {
        return res.status(400).json({ error: 'Le visa DAGE a déjà été apposé sur cet ordre de mission.' });
      }
      mission.status = 'VISA_DAGE';
      mission.currentApproverRole = 'Secrétariat Général / Direction — Signature finale';
      mission.advancePaidFcfa = Math.round(
        (mission.totalEstimatedFcfa * mission.advanceRequestedPct) / 100,
      );
      mission.approvalTrail.push({
        id: `ma-${Date.now()}`,
        stepLabel: 'Visa DAGE & Mandatement avance',
        actorName: actor.name,
        action: 'VISA_DAGE',
        note:
          body.note?.trim() ||
          `Crédits vérifiés · Avance ${mission.advanceRequestedPct}% (${mission.advancePaidFcfa.toLocaleString('fr-FR')} FCFA) mandatée.`,
        timestamp: nowIso,
      });
    } else if (body.action === 'APPROVE_SG') {
      if (!canMissionSg(actor)) {
        return res.status(403).json({ error: 'Signature finale réservée au Secrétariat Général / Direction.' });
      }
      if (mission.status !== 'VISA_DAGE') {
        return res.status(400).json({ error: 'Validation hiérarchique préalable requise.' });
      }
      if (mission.advancePaidFcfa === 0 && mission.advanceRequestedPct > 0) {
        mission.advancePaidFcfa = Math.round(
          (mission.totalEstimatedFcfa * mission.advanceRequestedPct) / 100,
        );
      }
      mission.status = 'APPROUVE_SG';
      mission.currentApproverRole = 'Ordre de mission signé — Départ autorisé';
      mission.approvalTrail.push({
        id: `ma-${Date.now()}`,
        stepLabel: 'Signature Secrétariat Général',
        actorName: actor.name,
        action: 'SIGNATURE_SG',
        note: body.note?.trim() || 'Ordre de mission officiel signé et enregistré au planning RH.',
        timestamp: nowIso,
      });

      // Sync approved mission automatically into HR leaves / Shared Planning Calendar!
      const alreadySynced = leaveRequests.some((l) => l.id === `lvr-${mission.id}`);
      if (!alreadySynced) {
        leaveRequests.unshift({
          id: `lvr-${mission.id}`,
          reference: mission.reference,
          userId: mission.agentUserId,
          userName: mission.agentName,
          organizationId: mission.organizationId,
          department: mission.department,
          site: mission.destination,
          leaveType: 'MISSION',
          startDate: mission.departureDate,
          endDate: mission.returnDate,
          halfDay: 'FULL',
          workingDays: mission.daysCount,
          reason: `Ordre de mission ${mission.reference} : ${mission.title} (${mission.destination})`,
          status: 'APPROUVE',
          currentApproverName: actor.name,
          decidedByName: actor.name,
          decidedAt: nowIso,
          createdAt: mission.createdAt,
        });
      }

      if (mission.bookingId) {
        const booking = sharedBookings.find((b) => b.id === mission.bookingId);
        if (booking) booking.status = 'CONFIRME';
      }

      pushNotification({
        userId: mission.agentUserId,
        organizationId: mission.organizationId,
        title: `Ordre de mission ${mission.reference} signé`,
        message: `Votre ordre de mission vers ${mission.destination} est approuvé et publié dans le calendrier partagé.`,
        category: 'PLANNING',
        priority: 'HAUTE',
        targetSection: 'missions',
      });
    } else if (body.action === 'START_MISSION') {
      mission.status = 'EN_MISSION';
      mission.currentApproverRole = 'Agent actuellement en déplacement';
    } else if (body.action === 'REJECT') {
      if (!canMissionN1(actor) && !canMissionDage(actor)) {
        return res.status(403).json({ error: 'Droits de validation requis pour rejeter.' });
      }
      if (!body.note?.trim()) {
        return res.status(400).json({ error: 'Un motif de rejet est obligatoire.' });
      }
      mission.status = 'REJETE';
      mission.currentApproverRole = 'Rejeté';
      mission.approvalTrail.push({
        id: `ma-${Date.now()}`,
        stepLabel: 'Rejet du dossier',
        actorName: actor.name,
        action: 'REJET',
        note: body.note.trim(),
        timestamp: nowIso,
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `MISSION_${body.action}`,
      target: mission.reference,
      details: `${mission.agentName} · ${mission.destination}`,
      severity: body.action === 'REJECT' ? 'WARNING' : 'INFO',
    });

    return res.json(buildMissionsOverview(actor));
  });

  app.post('/api/missions/:id/report', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const mission = missionOrders.find((m) => m.id === req.params.id);
    if (!mission) return res.status(404).json({ error: 'Ordre de mission introuvable.' });

    if (mission.agentUserId !== actor.id && !canMissionSg(actor) && !canMissionDage(actor)) {
      return res.status(403).json({ error: 'Seul le porteur de mission ou la DAGE peut déposer le rapport.' });
    }

    const body = req.body as {
      missionReportSummary?: string;
      actualLines?: Array<{ id: string; actualFcfa: number; receiptRef?: string }>;
    };

    if (!body.missionReportSummary?.trim()) {
      return res.status(400).json({ error: 'Le résumé du rapport de mission est obligatoire.' });
    }

    if (Array.isArray(body.actualLines)) {
      for (const upd of body.actualLines) {
        const line = mission.expenseLines.find((l) => l.id === upd.id);
        if (line) {
          line.actualFcfa = Math.max(0, Number(upd.actualFcfa) || 0);
          line.receiptRef = upd.receiptRef?.trim() || undefined;
        }
      }
    }

    const actualSpentFcfa = mission.expenseLines.reduce(
      (s, l) => s + (l.actualFcfa !== undefined ? l.actualFcfa : l.estimatedFcfa),
      0,
    );
    const balanceToSettleFcfa = actualSpentFcfa - mission.advancePaidFcfa;

    mission.actualSpentFcfa = actualSpentFcfa;
    mission.balanceToSettleFcfa = balanceToSettleFcfa;
    mission.missionReportSummary = body.missionReportSummary.trim();
    mission.missionReportSubmittedAt = new Date().toISOString();
    mission.status = 'RAPPORT_DEPOSE';
    mission.currentApproverRole = 'DAGE — Liquidation & Clôture';
    mission.approvalTrail.push({
      id: `ma-${Date.now()}`,
      stepLabel: 'Dépôt Rapport & Justificatifs',
      actorName: actor.name,
      action: 'RAPPORT',
      note: `Dépenses réelles : ${actualSpentFcfa.toLocaleString('fr-FR')} FCFA (Solde : ${balanceToSettleFcfa >= 0 ? '+' : ''}${balanceToSettleFcfa.toLocaleString('fr-FR')} FCFA).`,
      timestamp: new Date().toISOString(),
    });

    const targetAccountantId =
      store.accountingUsers.find(
        (u) => u.organizationId === mission.organizationId && (u.status === undefined || u.status === 'ACTIVE'),
      )?.id || findOrgManagerUserId(mission.organizationId, actor.id);
    if (targetAccountantId) {
      pushNotification({
        userId: targetAccountantId,
        organizationId: mission.organizationId,
        title: `Rapport déposé — ${mission.reference}`,
        message: `${mission.agentName} a transmis le compte rendu et les pièces comptables pour liquidation.`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        targetSection: 'missions',
      });
    }

    return res.json(buildMissionsOverview(actor));
  });

  app.patch('/api/missions/:id/settle', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    if (!canMissionDage(actor)) {
      return res.status(403).json({ error: 'La liquidation finale est réservée à la DAGE / Direction.' });
    }
    const mission = missionOrders.find((m) => m.id === req.params.id);
    if (!mission) return res.status(404).json({ error: 'Ordre de mission introuvable.' });

    const body = req.body as { note?: string };
    mission.status = 'CLOTURE';
    mission.currentApproverRole = 'Dossier soldé & archivé';
    mission.approvalTrail.push({
      id: `ma-${Date.now()}`,
      stepLabel: 'Liquidation & Clôture financière',
      actorName: actor.name,
      action: 'CLOTURE',
      note: body.note?.trim() || 'Frais de mission liquidés et apurés en comptabilité.',
      timestamp: new Date().toISOString(),
    });

    return res.json(buildMissionsOverview(actor));
  });

  // =========================================================================
  // 10. OUTIL DE RAPPORT DE MISSION & RAPPORT DE TRAVAIL (DIRECTEUR, MANAGER, EMPLOYE)
  // =========================================================================

  function getReportActorRoleGroup(actor: ActiveActorContext): 'DIRECTION' | 'MANAGER' | 'EMPLOYEE' {
    if (
      (actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role)) ||
      (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role))
    ) {
      return 'DIRECTION';
    }
    if (actor.space === 'intranet' && actor.role === 'MANAGER') {
      return 'MANAGER';
    }
    return 'EMPLOYEE';
  }

  function computeReportMetrics(data: {
    title?: string;
    periodLabel?: string;
    executiveSummary?: string;
    contextAndObjectives?: string;
    activitiesAndDeliverables?: string;
    difficultiesAndRisks?: string;
    recommendationsAndNextSteps?: string;
    kpis?: WorkReportKpiItem[];
    actionPlan?: WorkReportActionItem[];
  }): { completenessPct: number; wordCount: number } {
    const checks = [
      Boolean(data.title?.trim()),
      Boolean(data.periodLabel?.trim()),
      Boolean(data.executiveSummary?.trim() && data.executiveSummary.trim().length >= 20),
      Boolean(data.contextAndObjectives?.trim() && data.contextAndObjectives.trim().length >= 20),
      Boolean(data.activitiesAndDeliverables?.trim() && data.activitiesAndDeliverables.trim().length >= 20),
      Boolean(data.difficultiesAndRisks?.trim()),
      Boolean(data.recommendationsAndNextSteps?.trim()),
      Boolean((data.kpis && data.kpis.length > 0) || (data.actionPlan && data.actionPlan.length > 0)),
    ];
    const completenessPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    const fullText = [
      data.title,
      data.executiveSummary,
      data.contextAndObjectives,
      data.activitiesAndDeliverables,
      data.difficultiesAndRisks,
      data.recommendationsAndNextSteps,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
    return { completenessPct, wordCount };
  }

  function sanitizeReportKpis(raw: unknown): WorkReportKpiItem[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): WorkReportKpiItem => {
        const status: WorkReportKpiItem['status'] =
          item.status === 'ATTEINT' || item.status === 'EN_COURS' || item.status === 'ECART'
            ? item.status
            : 'EN_COURS';
        return {
          id: String(item.id || `kpi-${Date.now()}-${idx}`),
          label: String(item.label || '').trim(),
          targetValue: String(item.targetValue || '').trim(),
          actualValue: String(item.actualValue || '').trim(),
          unit: item.unit ? String(item.unit).trim() : undefined,
          status,
        };
      })
      .filter((k) => k.label.length > 0);
  }

  function sanitizeReportActions(raw: unknown): WorkReportActionItem[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): WorkReportActionItem => {
        const priority: WorkReportActionItem['priority'] =
          item.priority === 'URGENTE' || item.priority === 'HAUTE' || item.priority === 'NORMALE'
            ? item.priority
            : 'NORMALE';
        const status: WorkReportActionItem['status'] =
          item.status === 'FAIT' || item.status === 'EN_COURS' || item.status === 'A_LANCER'
            ? item.status
            : 'A_LANCER';
        return {
          id: String(item.id || `act-${Date.now()}-${idx}`),
          action: String(item.action || '').trim(),
          owner: String(item.owner || '').trim(),
          deadline: String(item.deadline || '').trim(),
          priority,
          status,
        };
      })
      .filter((a) => a.action.length > 0);
  }

  function buildWorkReportsOverview(actor: ActiveActorContext): WorkReportsOverviewPayload {
    const roleGroup = getReportActorRoleGroup(actor);
    const canReviewReports = roleGroup === 'DIRECTION' || roleGroup === 'MANAGER';
    const canFinalValidate = roleGroup === 'DIRECTION';

    const visibleReports = workReports
      .filter((r) => {
        if (r.authorUserId === actor.id) return true;
        const sameOrg = r.organizationId === actor.organizationId;
        if (!sameOrg) return false;
        if (roleGroup === 'DIRECTION') return r.status !== 'BROUILLON';
        if (roleGroup === 'MANAGER') return r.status !== 'BROUILLON';
        return r.status === 'VALIDE';
      })
      .map((r) => ({
        ...r,
        authorAvatarUrl: resolveUserAvatarUrl(r.authorUserId),
      }));

    const visibleMissions: WorkReportMissionOption[] = missionOrders
      .filter((m) => {
        if (roleGroup === 'DIRECTION') return true;
        if (roleGroup === 'MANAGER') return m.organizationId === actor.organizationId || m.agentUserId === actor.id;
        return m.agentUserId === actor.id;
      })
      .map((m) => ({
        id: m.id,
        reference: m.reference,
        title: m.title,
        destination: m.destination,
        departureDate: m.departureDate,
        returnDate: m.returnDate,
        daysCount: m.daysCount,
        agentName: m.agentName,
        department: m.department,
        totalEstimatedFcfa: m.totalEstimatedFcfa,
        actualSpentFcfa: m.actualSpentFcfa,
        status: m.status,
      }));

    const visibleTasks: WorkReportTaskOption[] = store.tasks
      .filter((t) => {
        if (roleGroup === 'DIRECTION') return true;
        if (roleGroup === 'MANAGER') return t.organizationId === actor.organizationId || t.assigneeUserId === actor.id || t.ownerUserId === actor.id;
        return t.assigneeUserId === actor.id || t.ownerUserId === actor.id;
      })
      .slice(0, 40)
      .map((t) => ({
        id: t.id,
        code: t.code,
        title: t.title,
        status: t.status,
        priority: t.priority,
        category: t.category,
        dueDate: t.dueDate,
        assigneeName: t.assigneeName,
        linkedRecordLabel: t.linkedRecordLabel,
      }));

    return {
      reports: visibleReports,
      templates: workReportTemplates,
      missionsCatalog: visibleMissions,
      tasksCatalog: visibleTasks,
      canReviewReports,
      canFinalValidate,
      actorRoleGroup: roleGroup,
      stats: {
        total: visibleReports.length,
        drafts: visibleReports.filter((r) => r.status === 'BROUILLON').length,
        submitted: visibleReports.filter((r) => r.status === 'SOUMIS').length,
        revisionRequested: visibleReports.filter((r) => r.status === 'REVISION_DEMANDEE').length,
        validated: visibleReports.filter((r) => r.status === 'VALIDE').length,
        missionReportsCount: visibleReports.filter((r) => r.type === 'RAPPORT_MISSION').length,
        workReportsCount: visibleReports.filter((r) => r.type !== 'RAPPORT_MISSION').length,
      },
    };
  }

  app.get('/api/reports/overview', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;
    return res.json(buildWorkReportsOverview(actor));
  });

  app.post('/api/reports', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const body = req.body as {
      type?: WorkReportType;
      title?: string;
      periodLabel?: string;
      startDate?: string;
      endDate?: string;
      location?: string;
      linkedMissionId?: string;
      linkedTaskCodes?: string[];
      executiveSummary?: string;
      contextAndObjectives?: string;
      activitiesAndDeliverables?: string;
      difficultiesAndRisks?: string;
      recommendationsAndNextSteps?: string;
      kpis?: WorkReportKpiItem[];
      actionPlan?: WorkReportActionItem[];
      attachmentsNote?: string;
      submitNow?: boolean;
    };

    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'Le titre du rapport est obligatoire.' });
    }

    const validTypes: WorkReportType[] = [
      'RAPPORT_MISSION',
      'RAPPORT_TRAVAIL_HEBDO',
      'RAPPORT_TRAVAIL_MENSUEL',
      'RAPPORT_PROJET',
      'RAPPORT_DIRECTION',
    ];
    const resolvedType: WorkReportType = validTypes.includes(body.type as WorkReportType)
      ? (body.type as WorkReportType)
      : 'RAPPORT_TRAVAIL_HEBDO';

    const linkedMission = body.linkedMissionId
      ? missionOrders.find((m) => m.id === body.linkedMissionId)
      : undefined;

    const hrProf = hrProfiles.find((p) => p.userId === actor.id);
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const submitNow = Boolean(body.submitNow);
    const kpis = sanitizeReportKpis(body.kpis);
    const actionPlan = sanitizeReportActions(body.actionPlan);
    const metrics = computeReportMetrics({
      title: body.title,
      periodLabel: body.periodLabel || `${body.startDate || todayIso} → ${body.endDate || todayIso}`,
      executiveSummary: body.executiveSummary,
      contextAndObjectives: body.contextAndObjectives,
      activitiesAndDeliverables: body.activitiesAndDeliverables,
      difficultiesAndRisks: body.difficultiesAndRisks,
      recommendationsAndNextSteps: body.recommendationsAndNextSteps,
      kpis,
      actionPlan,
    });

    const reference = `RPT-2026-${String(workReports.length + 38).padStart(3, '0')}`;
    const newReport: WorkReportRecord = {
      id: `rpt-${Date.now()}`,
      reference,
      type: resolvedType,
      status: submitNow ? 'SOUMIS' : 'BROUILLON',
      title: body.title.trim(),
      authorUserId: actor.id,
      authorName: actor.name,
      authorJobTitle: hrProf?.jobTitle || actor.role,
      authorRole: actor.role,
      department: hrProf?.department || actor.organizationName,
      organizationId: actor.organizationId,
      periodLabel: body.periodLabel?.trim() || `${body.startDate || todayIso} — ${body.endDate || todayIso}`,
      startDate: body.startDate || todayIso,
      endDate: body.endDate || todayIso,
      location: body.location?.trim() || linkedMission?.destination || hrProf?.site || 'Dakar',
      linkedMissionId: linkedMission?.id,
      linkedMissionRef: linkedMission?.reference,
      linkedTaskCodes: Array.isArray(body.linkedTaskCodes)
        ? body.linkedTaskCodes.map((c) => String(c).trim()).filter(Boolean)
        : [],
      executiveSummary: (body.executiveSummary || '').trim(),
      contextAndObjectives: (body.contextAndObjectives || '').trim(),
      activitiesAndDeliverables: (body.activitiesAndDeliverables || '').trim(),
      difficultiesAndRisks: (body.difficultiesAndRisks || '').trim(),
      recommendationsAndNextSteps: (body.recommendationsAndNextSteps || '').trim(),
      kpis,
      actionPlan,
      attachmentsNote: body.attachmentsNote?.trim() || undefined,
      completenessPct: metrics.completenessPct,
      wordCount: metrics.wordCount,
      reviewTrail: [
        {
          id: `rt-${Date.now()}`,
          stepLabel: submitNow ? 'Création & Soumission pour visa' : 'Enregistrement brouillon',
          actorName: actor.name,
          actorRole: actor.role,
          action: submitNow ? 'SOUMIS' : 'CREATION',
          timestamp: nowIso,
        },
      ],
      submittedAt: submitNow ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    workReports.unshift(newReport);

    if (submitNow) {
      if (linkedMission && !linkedMission.missionReportSummary) {
        linkedMission.missionReportSummary =
          newReport.executiveSummary || newReport.activitiesAndDeliverables.slice(0, 320);
        linkedMission.missionReportSubmittedAt = nowIso;
      }
      const reviewerId = findOrgManagerUserId(newReport.organizationId, actor.id);
      if (reviewerId) {
        pushNotification({
          userId: reviewerId,
          organizationId: newReport.organizationId,
          title: `Nouveau rapport soumis — ${newReport.reference}`,
          message: `${actor.name} a transmis « ${newReport.title} » pour validation.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'reports',
        });
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: submitNow ? 'REPORT_CREATED_AND_SUBMITTED' : 'REPORT_DRAFT_CREATED',
      target: newReport.reference,
      details: `${newReport.type} · ${newReport.title}`,
      severity: 'INFO',
    });

    return res.status(201).json({ report: newReport, ...buildWorkReportsOverview(actor) });
  });

  app.patch('/api/reports/:id', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const report = workReports.find((r) => r.id === req.params.id);
    if (!report) return res.status(404).json({ error: 'Rapport introuvable.' });

    const roleGroup = getReportActorRoleGroup(actor);
    if (report.authorUserId !== actor.id && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Modification réservée à l’auteur ou à la Direction.' });
    }
    if (report.status === 'VALIDE' || report.status === 'ARCHIVE') {
      return res.status(400).json({ error: 'Un rapport validé ou archivé ne peut plus être modifié.' });
    }

    const body = req.body as Partial<WorkReportRecord> & { submitNow?: boolean };
    if (body.type) report.type = body.type;
    if (body.title !== undefined && body.title.trim()) report.title = body.title.trim();
    if (body.periodLabel !== undefined) report.periodLabel = body.periodLabel.trim();
    if (body.startDate !== undefined) report.startDate = body.startDate;
    if (body.endDate !== undefined) report.endDate = body.endDate;
    if (body.location !== undefined) report.location = body.location.trim() || undefined;
    if (body.linkedMissionId !== undefined) {
      const m = body.linkedMissionId
        ? missionOrders.find((x) => x.id === body.linkedMissionId)
        : undefined;
      report.linkedMissionId = m?.id;
      report.linkedMissionRef = m?.reference;
    }
    if (Array.isArray(body.linkedTaskCodes)) {
      report.linkedTaskCodes = body.linkedTaskCodes.map((c) => String(c).trim()).filter(Boolean);
    }
    if (body.executiveSummary !== undefined) report.executiveSummary = body.executiveSummary.trim();
    if (body.contextAndObjectives !== undefined) report.contextAndObjectives = body.contextAndObjectives.trim();
    if (body.activitiesAndDeliverables !== undefined) report.activitiesAndDeliverables = body.activitiesAndDeliverables.trim();
    if (body.difficultiesAndRisks !== undefined) report.difficultiesAndRisks = body.difficultiesAndRisks.trim();
    if (body.recommendationsAndNextSteps !== undefined) report.recommendationsAndNextSteps = body.recommendationsAndNextSteps.trim();
    if (body.kpis !== undefined) report.kpis = sanitizeReportKpis(body.kpis);
    if (body.actionPlan !== undefined) report.actionPlan = sanitizeReportActions(body.actionPlan);
    if (body.attachmentsNote !== undefined) report.attachmentsNote = body.attachmentsNote.trim() || undefined;

    const metrics = computeReportMetrics(report);
    report.completenessPct = metrics.completenessPct;
    report.wordCount = metrics.wordCount;
    const nowIso = new Date().toISOString();
    report.updatedAt = nowIso;

    if (body.submitNow) {
      report.status = 'SOUMIS';
      report.submittedAt = nowIso;
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: 'Mise à jour & Soumission pour visa',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'SOUMIS',
        timestamp: nowIso,
      });
      const reviewerId = findOrgManagerUserId(report.organizationId, actor.id);
      if (reviewerId) {
        pushNotification({
          userId: reviewerId,
          organizationId: report.organizationId,
          title: `Rapport soumis — ${report.reference}`,
          message: `${actor.name} a transmis « ${report.title} » pour validation.`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'reports',
        });
      }
    } else {
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: 'Enregistrement révision brouillon',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'MISE_A_JOUR',
        timestamp: nowIso,
      });
    }

    return res.json({ report, ...buildWorkReportsOverview(actor) });
  });

  app.patch('/api/reports/:id/review', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const report = workReports.find((r) => r.id === req.params.id);
    if (!report) return res.status(404).json({ error: 'Rapport introuvable.' });

    const body = req.body as {
      action: 'SUBMIT' | 'APPROVE' | 'REQUEST_REVISION' | 'ARCHIVE';
      note?: string;
    };

    const roleGroup = getReportActorRoleGroup(actor);
    const nowIso = new Date().toISOString();

    if (body.action === 'SUBMIT') {
      if (report.authorUserId !== actor.id && roleGroup !== 'DIRECTION') {
        return res.status(403).json({ error: 'Action réservée à l’auteur du rapport.' });
      }
      report.status = 'SOUMIS';
      report.submittedAt = nowIso;
      report.updatedAt = nowIso;
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: 'Soumission pour validation',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'SOUMIS',
        note: body.note?.trim() || undefined,
        timestamp: nowIso,
      });
      const reviewerId = findOrgManagerUserId(report.organizationId, actor.id);
      if (reviewerId) {
        pushNotification({
          userId: reviewerId,
          organizationId: report.organizationId,
          title: `Rapport à viser — ${report.reference}`,
          message: `${actor.name} soumet « ${report.title} ».`,
          category: 'WORKFLOW',
          priority: 'NORMALE',
          targetSection: 'reports',
        });
      }
    } else if (body.action === 'APPROVE') {
      if (roleGroup === 'EMPLOYEE') {
        return res.status(403).json({ error: 'La validation hiérarchique est réservée aux Managers et à la Direction.' });
      }
      if (report.authorUserId === actor.id && roleGroup !== 'DIRECTION') {
        return res.status(403).json({ error: 'Un manager ne peut pas auto-valider son propre rapport.' });
      }
      report.status = 'VALIDE';
      report.reviewerName = actor.name;
      report.reviewNote = body.note?.trim() || 'Rapport validé et approuvé.';
      report.validatedAt = nowIso;
      report.updatedAt = nowIso;
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: roleGroup === 'DIRECTION' ? 'Validation Direction Générale' : 'Visa & Validation Manager N+1',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'VALIDATION',
        note: report.reviewNote,
        timestamp: nowIso,
      });
      if (report.linkedMissionId) {
        const linkedMission = missionOrders.find((m) => m.id === report.linkedMissionId);
        if (linkedMission && !linkedMission.missionReportSummary) {
          linkedMission.missionReportSummary =
            report.executiveSummary || report.activitiesAndDeliverables.slice(0, 320);
          linkedMission.missionReportSubmittedAt = nowIso;
        }
      }
      pushNotification({
        userId: report.authorUserId,
        organizationId: report.organizationId,
        title: `Rapport validé — ${report.reference}`,
        message: `${actor.name} a validé votre rapport « ${report.title} ».`,
        category: 'WORKFLOW',
        priority: 'NORMALE',
        targetSection: 'reports',
      });
    } else if (body.action === 'REQUEST_REVISION') {
      if (roleGroup === 'EMPLOYEE') {
        return res.status(403).json({ error: 'Réservé aux Managers et à la Direction.' });
      }
      if (!body.note?.trim()) {
        return res.status(400).json({ error: 'Précisez les éléments à compléter.' });
      }
      report.status = 'REVISION_DEMANDEE';
      report.reviewerName = actor.name;
      report.reviewNote = body.note.trim();
      report.updatedAt = nowIso;
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: 'Demande de complément / révision',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'REVISION',
        note: body.note.trim(),
        timestamp: nowIso,
      });
      pushNotification({
        userId: report.authorUserId,
        organizationId: report.organizationId,
        title: `Révision demandée — ${report.reference}`,
        message: `${actor.name} demande un complément sur « ${report.title} » : ${body.note.trim()}`,
        category: 'WORKFLOW',
        priority: 'HAUTE',
        targetSection: 'reports',
      });
    } else if (body.action === 'ARCHIVE') {
      if (roleGroup !== 'DIRECTION' && report.authorUserId !== actor.id) {
        return res.status(403).json({ error: 'Action réservée à la Direction ou à l’auteur.' });
      }
      report.status = 'ARCHIVE';
      report.updatedAt = nowIso;
      report.reviewTrail.push({
        id: `rt-${Date.now()}`,
        stepLabel: 'Archivage dossier',
        actorName: actor.name,
        actorRole: actor.role,
        action: 'ARCHIVE',
        note: body.note?.trim() || undefined,
        timestamp: nowIso,
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `REPORT_${body.action}`,
      target: report.reference,
      details: `${report.authorName} · ${report.title}`,
      severity: body.action === 'REQUEST_REVISION' ? 'WARNING' : 'INFO',
    });

    return res.json({ report, ...buildWorkReportsOverview(actor) });
  });

  app.delete('/api/reports/:id', (req: Request, res: Response) => {
    const actor = requireInternalStaff(req, res);
    if (!actor) return;

    const idx = workReports.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Rapport introuvable.' });

    const report = workReports[idx];
    const roleGroup = getReportActorRoleGroup(actor);
    if (report.authorUserId !== actor.id && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Suppression réservée à l’auteur ou à la Direction.' });
    }
    if (report.status === 'VALIDE' && roleGroup !== 'DIRECTION') {
      return res.status(403).json({ error: 'Un rapport validé ne peut être supprimé que par la Direction.' });
    }

    workReports.splice(idx, 1);
    return res.json(buildWorkReportsOverview(actor));
  });

  registerModulePersistence('cahier', {
    getState: () => ({
      hrProfiles,
      leaveBalances,
      leaveRequests,
      attendanceEntries,
      attendanceQrCheckpoints,
      hrAttestations,
      formTemplates,
      workflowInstances,
      delegations,
      gedFolders,
      gedDocuments,
      gedVersionBinaries: Array.from(gedVersionBinaries.entries()).map(([k, v]) => [
        k,
        { fileName: v.fileName, mimeType: v.mimeType, base64: v.buffer.toString('base64') },
      ]),
      officialMemos,
      internalPolls,
      notificationsList,
      notificationPrefsByUser: Array.from(notificationPrefsByUser.entries()),
      orgUnits,
      orgSites,
      orgThemes: Array.from(orgThemes.entries()),
      orgTokens,
      orgWebhooks,
      orgBackups,
      institutionalMail,
      visitorLogs,
      sharedBookings,
      missionOrders,
      workReports,
      tenantsList,
      tenantInvoices,
      supportTickets,
      servicesHealth,
    }),
    restoreState: (data) => {
      const replaceArr = <T,>(arr: T[], incoming: unknown) => {
        if (Array.isArray(incoming)) arr.splice(0, arr.length, ...(incoming as T[]));
      };
      replaceArr(hrProfiles, data.hrProfiles);
      replaceArr(leaveBalances, data.leaveBalances);
      replaceArr(leaveRequests, data.leaveRequests);
      replaceArr(attendanceEntries, data.attendanceEntries);
      replaceArr(attendanceQrCheckpoints, data.attendanceQrCheckpoints);
      replaceArr(hrAttestations, data.hrAttestations);
      replaceArr(formTemplates, data.formTemplates);
      replaceArr(workflowInstances, data.workflowInstances);
      replaceArr(delegations, data.delegations);
      replaceArr(gedFolders, data.gedFolders);
      replaceArr(gedDocuments, data.gedDocuments);
      if (Array.isArray(data.gedVersionBinaries)) {
        gedVersionBinaries.clear();
        for (const [k, v] of data.gedVersionBinaries as [
          string,
          { fileName: string; mimeType: string; base64?: string; buffer?: { data?: number[] } },
        ][]) {
          const buf = v.base64
            ? Buffer.from(v.base64, 'base64')
            : v.buffer?.data
            ? Buffer.from(v.buffer.data)
            : Buffer.alloc(0);
          gedVersionBinaries.set(k, { fileName: v.fileName, mimeType: v.mimeType, buffer: buf });
        }
      }
      replaceArr(officialMemos, data.officialMemos);
      replaceArr(internalPolls, data.internalPolls);
      replaceArr(notificationsList, data.notificationsList);
      if (Array.isArray(data.notificationPrefsByUser)) {
        notificationPrefsByUser.clear();
        for (const [k, v] of data.notificationPrefsByUser as [string, NotificationPreferences][]) {
          notificationPrefsByUser.set(k, v);
        }
      }
      replaceArr(orgUnits, data.orgUnits);
      replaceArr(orgSites, data.orgSites);
      if (Array.isArray(data.orgThemes)) {
        orgThemes.clear();
        for (const [k, v] of data.orgThemes as [string, OrgThemeConfig][]) {
          orgThemes.set(k, v);
        }
      }
      replaceArr(orgTokens, data.orgTokens);
      replaceArr(orgWebhooks, data.orgWebhooks);
      replaceArr(orgBackups, data.orgBackups);
      replaceArr(institutionalMail, data.institutionalMail);
      replaceArr(visitorLogs, data.visitorLogs);
      replaceArr(sharedBookings, data.sharedBookings);
      replaceArr(missionOrders, data.missionOrders);
      replaceArr(workReports, data.workReports);
      replaceArr(tenantsList, data.tenantsList);
      replaceArr(tenantInvoices, data.tenantInvoices);
      replaceArr(supportTickets, data.supportTickets);
      replaceArr(servicesHealth, data.servicesHealth);
    },
  });
}

export function getCahierCollections() {
  return {
    hrProfiles,
    leaveBalances,
    leaveRules,
    senegalHolidays,
    attendanceEntries,
    missionOrders,
    workReports,
    gedFolders,
    gedDocuments,
    gedVersionBinaries,
    leaveRequests,
    hrAttestations,
    officialMemos,
    internalPolls,
    institutionalMail,
    visitorLogs,
    sharedBookings,
    delegations,
    workflowInstances,
    notificationsList,
    orgUnits,
    orgSites,
    orgTokens,
    orgWebhooks,
    orgBackups,
    tenantsList,
    tenantInvoices,
    supportTickets,
  };
}

export function getCahierNgoBridge() {
  return {
    orgThemes,
    tenantsList,
    workflowInstances,
    gedDocuments,
    officialMemos,
    resourcesCatalog,
    sharedBookings,
    getOrInitTheme,
    getOrInitNotificationPrefs(userId: string): NotificationPreferences {
      const existing = notificationPrefsByUser.get(userId);
      if (existing) return existing;
      const created: NotificationPreferences = {
        userId,
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: false,
        pushWebEnabled: true,
        dailyDigest: true,
        quietHoursEnabled: true,
        quietStart: '20:00',
        quietEnd: '07:30',
      };
      notificationPrefsByUser.set(userId, created);
      return created;
    },
  };
}

export function pushPlatformNotification(input: {
  userId: string;
  organizationId: string;
  title: string;
  message: string;
  category?: NotificationItem['category'];
  priority?: NotificationItem['priority'];
  channelsSent?: NotificationItem['channelsSent'];
  targetSection?: string;
}): NotificationItem {
  const created: NotificationItem = {
    id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    userId: input.userId,
    organizationId: input.organizationId,
    title: input.title,
    message: input.message,
    category: input.category || 'SYSTEME',
    priority: input.priority || 'NORMALE',
    channelsSent: input.channelsSent || ['IN_APP', 'PUSH_WEB'],
    targetSection: input.targetSection || 'marketing',
    read: false,
    createdAt: new Date().toISOString(),
  };
  notificationsList.unshift(created);
  return created;
}


