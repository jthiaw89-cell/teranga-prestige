import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type {
  EmployeeCareerEvent,
  EmployeeCareerEventKind,
  EmployeeChecklistItem,
  EmployeeChecklistOwner,
  EmployeeChecklistPhase,
  EmployeeDocumentCategory,
  EmployeeDocumentItem,
  EmployeeDocumentStatus,
  EmployeeHrProfile,
  EmployeePaymentMethod,
  EmployeePerformanceReview,
  EmployeeRecord,
  EmployeeStatus,
  EmployeesOverviewPayload,
  HrAlertItem,
} from '../src/types.js';
import { getCahierCollections, pushPlatformNotification, type ActiveActorContext } from './cahierModules.js';
import { simpleHash, store } from './db.js';
import { getNgoProjectsForOrg } from './ngo/ngoRoutes.js';
import { registerModulePersistence } from './persistence.js';

export interface RegisterEmployeesDeps {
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

function defaultOnboardingChecklist(hireDate: string, completedAll = false): EmployeeChecklistItem[] {
  const baseDate = hireDate || '2026-11-01';
  return [
    {
      id: `chk-onb-1-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Signature du contrat de travail & règlement intérieur',
      ownerTeam: 'RH',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'Direction RH' : undefined,
    },
    {
      id: `chk-onb-2-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Création adresse e-mail pro & accès Bureau Numérique',
      ownerTeam: 'IT',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'DSI Support' : undefined,
    },
    {
      id: `chk-onb-3-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Remise badge d’accès site & dotation poste de travail',
      ownerTeam: 'SECURITE',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'Services Généraux' : undefined,
    },
    {
      id: `chk-onb-4-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Affiliation IPRES, CSS & Mutuelle santé IPM',
      ownerTeam: 'FINANCE',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'Service Paie' : undefined,
    },
    {
      id: `chk-onb-5-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Visite médicale d’embauche & dossier d’aptitude',
      ownerTeam: 'RH',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'Médecine du travail' : undefined,
    },
    {
      id: `chk-onb-6-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'ONBOARDING',
      label: 'Entretien d’intégration N+1 & remise feuille de route 90 jours',
      ownerTeam: 'MANAGER',
      dueDate: baseDate,
      completed: completedAll,
      completedAt: completedAll ? baseDate : undefined,
      completedBy: completedAll ? 'Manager N+1' : undefined,
    },
  ];
}

function defaultOffboardingChecklist(departureDate: string): EmployeeChecklistItem[] {
  const target = departureDate || new Date().toISOString().slice(0, 10);
  return [
    {
      id: `chk-off-1-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'OFFBOARDING',
      label: 'Passation des dossiers en cours au Manager N+1',
      ownerTeam: 'MANAGER',
      dueDate: target,
      completed: false,
    },
    {
      id: `chk-off-2-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'OFFBOARDING',
      label: 'Restitution ordinateur, téléphone pro & badge d’accès',
      ownerTeam: 'IT',
      dueDate: target,
      completed: false,
    },
    {
      id: `chk-off-3-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'OFFBOARDING',
      label: 'Révocation comptes Intranet, messagerie & accès VPN',
      ownerTeam: 'SECURITE',
      dueDate: target,
      completed: false,
    },
    {
      id: `chk-off-4-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      phase: 'OFFBOARDING',
      label: 'Calcul solde de tout compte & délivrance certificat de travail QR',
      ownerTeam: 'FINANCE',
      dueDate: target,
      completed: false,
    },
  ];
}

function defaultDocumentsChecklist(allValid = false, idExpiryDate?: string): EmployeeDocumentItem[] {
  const st: EmployeeDocumentStatus = allValid ? 'VALIDE' : 'EN_ATTENTE';
  const uploaded = allValid ? '2026-01-15' : undefined;
  return [
    {
      id: `doc-emp-1-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Copie CNI / Passeport en cours de validité',
      category: 'IDENTITE',
      status: st,
      required: true,
      expiryDate: idExpiryDate || '2028-12-31',
      uploadedAt: uploaded,
    },
    {
      id: `doc-emp-2-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Contrat de travail signé & paraphé',
      category: 'CONTRAT',
      status: allValid ? 'VALIDE' : 'VALIDE',
      required: true,
      uploadedAt: uploaded || '2026-11-01',
    },
    {
      id: `doc-emp-3-${Math.random().toString(36).slice(2, 6)}`,
      title: 'RIB bancaire ou attestation Wallet Mobile Money',
      category: 'PAIE_FISCAL',
      status: st,
      required: true,
      uploadedAt: uploaded,
    },
    {
      id: `doc-emp-4-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Certificat d’aptitude médicale (Médecine du travail)',
      category: 'MEDICAL',
      status: st,
      required: true,
      uploadedAt: uploaded,
    },
    {
      id: `doc-emp-5-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Copies diplômes & certifications professionnelles',
      category: 'DIPLOME',
      status: allValid ? 'VALIDE' : 'MANQUANT',
      required: false,
      uploadedAt: uploaded,
    },
  ];
}

function calcSeniorityYears(hireDate: string): number {
  const parsed = Date.parse(hireDate);
  if (Number.isNaN(parsed)) return 0;
  const diffYears = (Date.now() - parsed) / (1000 * 60 * 60 * 24 * 365.25);
  return Math.max(0, Math.round(diffYears));
}

const employeesList: EmployeeRecord[] = [];

function sanitizeEmployeeAvatar(val: unknown): { valid: boolean; clear?: boolean; value?: string } {
  if (val === '' || val === null) {
    return { valid: true, clear: true, value: undefined };
  }
  if (typeof val !== 'string') {
    return { valid: false };
  }
  const trimmed = val.trim();
  if (!trimmed) return { valid: true, clear: true, value: undefined };
  if (
    (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
      trimmed.length <= 7_000_000) ||
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/assets/') ||
    (/^https:\/\/[a-z0-9.-]+/i.test(trimmed) && trimmed.length <= 1000)
  ) {
    return { valid: true, value: trimmed };
  }
  return { valid: false };
}

interface StoredEmployeeCvBinary {
  fileName: string;
  mimeType: string;
  sizeKb: number;
  buffer: Buffer;
}

const employeeCvBinaries = new Map<string, StoredEmployeeCvBinary>();

const ALLOWED_CV_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const ALLOWED_CV_MIME_TYPES = new Set(Object.values(ALLOWED_CV_MIME_BY_EXT));
const MAX_CV_BYTES = 8 * 1024 * 1024;

function sanitizeCvFileName(rawName: unknown): string {
  const cleaned = typeof rawName === 'string' ? rawName.trim().replace(/[\\/:*?"<>|\r\n]+/g, '_') : '';
  return cleaned ? cleaned.slice(0, 140) : 'cv_employe.pdf';
}

function parseCvDataUrl(
  fileDataUrl: unknown,
  rawFileName: unknown,
  rawMimeType?: unknown,
): { valid: true; value: StoredEmployeeCvBinary } | { valid: false; error: string } {
  if (typeof fileDataUrl !== 'string' || !fileDataUrl.startsWith('data:')) {
    return { valid: false, error: 'Fichier CV invalide (encodage Data URL requis).' };
  }
  const match = /^data:([^;,]+)?(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(fileDataUrl.trim());
  if (!match) {
    return { valid: false, error: 'Format du fichier CV invalide.' };
  }

  const fileName = sanitizeCvFileName(rawFileName);
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
  const dataUrlMime = (match[1] || '').trim().toLowerCase();
  const bodyMime = typeof rawMimeType === 'string' ? rawMimeType.trim().toLowerCase() : '';
  const resolvedMime =
    (ALLOWED_CV_MIME_TYPES.has(dataUrlMime) ? dataUrlMime : '') ||
    (ALLOWED_CV_MIME_TYPES.has(bodyMime) ? bodyMime : '') ||
    ALLOWED_CV_MIME_BY_EXT[ext] ||
    '';

  if (!resolvedMime || !ALLOWED_CV_MIME_TYPES.has(resolvedMime)) {
    return {
      valid: false,
      error: 'Format de CV non pris en charge. Formats acceptés : PDF, DOC, DOCX, ODT, PNG, JPG, WebP.',
    };
  }

  const base64Clean = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    return { valid: false, error: 'Le fichier CV sélectionné est vide.' };
  }
  if (buffer.length > MAX_CV_BYTES) {
    return { valid: false, error: 'Le fichier CV dépasse la limite autorisée de 8 Mo.' };
  }

  return {
    valid: true,
    value: {
      fileName,
      mimeType: resolvedMime,
      sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
      buffer,
    },
  };
}

function attachEmployeeCvBinary(
  emp: EmployeeRecord,
  parsed: StoredEmployeeCvBinary,
  actorName: string,
): void {
  const uploadedDate = new Date().toISOString().slice(0, 10);
  employeeCvBinaries.set(emp.userId, parsed);
  emp.cv = {
    fileName: parsed.fileName,
    mimeType: parsed.mimeType,
    sizeKb: parsed.sizeKb,
    uploadedAt: uploadedDate,
    uploadedByName: actorName,
  };

  const existingDocIdx = emp.documents.findIndex((d) => d.category === 'CV');
  const cvDocItem: EmployeeDocumentItem = {
    id: existingDocIdx >= 0 ? emp.documents[existingDocIdx].id : `doc-emp-cv-${Date.now()}`,
    title: 'Curriculum Vitae (CV)',
    category: 'CV',
    status: 'VALIDE',
    required: false,
    uploadedAt: uploadedDate,
    reference: `${parsed.sizeKb} Ko`,
    fileName: parsed.fileName,
    mimeType: parsed.mimeType,
    sizeKb: parsed.sizeKb,
    hasFileContent: true,
  };
  if (existingDocIdx >= 0) {
    emp.documents[existingDocIdx] = cvDocItem;
  } else {
    emp.documents.unshift(cvDocItem);
  }
  emp.updatedAt = new Date().toISOString();
  pushEmployeeToHrProfile(emp);
}

function removeEmployeeCvBinary(emp: EmployeeRecord): void {
  employeeCvBinaries.delete(emp.userId);
  emp.cv = undefined;
  emp.documents = emp.documents.filter((d) => !(d.category === 'CV' && d.hasFileContent));
  emp.updatedAt = new Date().toISOString();
  pushEmployeeToHrProfile(emp);
}

function resolveSeedOrAccountAvatar(userId: string, email?: string): string | undefined {
  const emp = employeesList.find(
    (e) => e.userId === userId || (email && e.email.toLowerCase() === email.toLowerCase()),
  );
  if (emp?.avatarUrl) return emp.avatarUrl;
  const intUser = store.intranetUsers.find(
    (u) => u.id === userId || (email && u.email.toLowerCase() === email.toLowerCase()),
  );
  if (intUser?.avatarUrl) return intUser.avatarUrl;
  const accUser = store.accountingUsers.find(
    (u) => u.id === userId || (email && u.email.toLowerCase() === email.toLowerCase()),
  );
  return accUser?.avatarUrl;
}

export function getEmployeeAvatar(userId: string, email?: string): string | undefined {
  return resolveSeedOrAccountAvatar(userId, email);
}

export function syncEmployeeAvatar(
  userId: string,
  email: string | undefined,
  avatarUrl: string | undefined,
): void {
  const cleanEmail = email?.trim().toLowerCase();
  const emp = employeesList.find(
    (e) => e.userId === userId || (cleanEmail && e.email.toLowerCase() === cleanEmail),
  );
  if (emp) {
    emp.avatarUrl = avatarUrl;
    emp.updatedAt = new Date().toISOString();
    pushEmployeeToHrProfile(emp);
  } else {
    const { hrProfiles } = getCahierCollections();
    const hp = hrProfiles.find(
      (p) => p.userId === userId || (cleanEmail && p.email.toLowerCase() === cleanEmail),
    );
    if (hp) {
      hp.avatarUrl = avatarUrl;
    }
  }

  const intMatch = store.intranetUsers.find(
    (u) => u.id === userId || (cleanEmail && u.email.toLowerCase() === cleanEmail),
  );
  if (intMatch) {
    intMatch.avatarUrl = avatarUrl;
  }
  const accMatch = store.accountingUsers.find(
    (u) => u.id === userId || (cleanEmail && u.email.toLowerCase() === cleanEmail),
  );
  if (accMatch) {
    accMatch.avatarUrl = avatarUrl;
  }
}

function canManageEmployees(actor: ActiveActorContext): boolean {
  return actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role);
}

function canViewCompensation(actor: ActiveActorContext): boolean {
  return (
    (actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role)) ||
    (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role))
  );
}

function syncWithCahierHrProfiles(): void {
  const { hrProfiles } = getCahierCollections();

  // Keep employee avatars synced with user accounts / HR profiles
  for (const emp of employeesList) {
    if (!emp.avatarUrl) {
      const accountAvatar = resolveSeedOrAccountAvatar(emp.userId, emp.email);
      if (accountAvatar) emp.avatarUrl = accountAvatar;
    }
  }

  // Pull any dynamic HR profiles created elsewhere (e.g. Google login user)
  for (const hp of hrProfiles) {
    if (!employeesList.some((e) => e.userId === hp.userId)) {
      const nowIso = new Date().toISOString();
      employeesList.push({
        userId: hp.userId,
        matricule: hp.matricule,
        name: hp.name,
        email: hp.email,
        phone: hp.phone || '+221 77 000 00 00',
        organizationId: hp.organizationId,
        organizationName: 'Teranga Prestige Digital',
        department: hp.department || 'Opérations',
        service: hp.service || 'Général',
        site: hp.site || 'Dakar Plateau',
        jobTitle: hp.jobTitle,
        managerName: hp.managerName || 'Direction Générale',
        contractType: hp.contractType,
        status: 'ACTIF',
        hireDate: hp.hireDate,
        contractEndDate: hp.contractEndDate,
        probationEndDate: hp.probationEndDate,
        medicalVisitDate: hp.medicalVisitDate,
        idExpiryDate: hp.idExpiryDate,
        workCycle: hp.workCycle,
        seniorityYears: hp.seniorityYears,
        avatarUrl: hp.avatarUrl || resolveSeedOrAccountAvatar(hp.userId, hp.email),
        nationality: 'Sénégalaise',
        city: hp.site || 'Dakar',
        dependentsCount: 0,
        fiscalParts: 1,
        baseSalaryFcfa: 550000,
        extraSalaryFcfa: 0,
        transportAllowanceFcfa: 40000,
        responsibilityAllowanceFcfa: 0,
        paymentMethod: 'VIREMENT',
        skills: [hp.department || 'Bureau Numérique'],
        careerHistory: [
          {
            id: `cev-sync-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            date: hp.hireDate || nowIso.slice(0, 10),
            kind: 'EMBAUCHE',
            title: `Création fiche collaborateur — ${hp.jobTitle}`,
            details: `Synchronisé depuis le profil organisationnel (${hp.contractType}).`,
            recordedBy: 'Système SIRH',
          },
        ],
        checklist: defaultOnboardingChecklist(hp.hireDate || nowIso.slice(0, 10), true),
        documents: defaultDocumentsChecklist(false, hp.idExpiryDate),
        reviews: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
}

function pushEmployeeToHrProfile(emp: EmployeeRecord): void {
  const { hrProfiles } = getCahierCollections();
  const profileData: EmployeeHrProfile = {
    userId: emp.userId,
    matricule: emp.matricule,
    name: emp.name,
    email: emp.email,
    phone: emp.phone,
    organizationId: emp.organizationId,
    department: emp.department,
    service: emp.service,
    site: emp.site,
    jobTitle: emp.jobTitle,
    managerName: emp.managerName,
    contractType: emp.contractType,
    hireDate: emp.hireDate,
    contractEndDate: emp.contractEndDate,
    probationEndDate: emp.probationEndDate,
    medicalVisitDate: emp.medicalVisitDate,
    idExpiryDate: emp.idExpiryDate,
    workCycle: emp.workCycle,
    seniorityYears: emp.seniorityYears,
    avatarUrl: emp.avatarUrl,
    cv: emp.cv,
  };
  const existingIdx = hrProfiles.findIndex((p) => p.userId === emp.userId);
  if (existingIdx >= 0) {
    hrProfiles[existingIdx] = profileData;
  } else {
    hrProfiles.push(profileData);
  }
}

function grossSalary(emp: EmployeeRecord): number {
  return (
    (emp.baseSalaryFcfa || 0) +
    (emp.extraSalaryFcfa || 0) +
    (emp.transportAllowanceFcfa || 0) +
    (emp.responsibilityAllowanceFcfa || 0)
  );
}

function redactForNonPrivileged(emp: EmployeeRecord, actorId: string, allowComp: boolean): EmployeeRecord {
  if (allowComp || emp.userId === actorId) {
    return emp;
  }
  return {
    ...emp,
    cniNumber: undefined,
    address: undefined,
    emergencyContactName: undefined,
    emergencyContactPhone: undefined,
    baseSalaryFcfa: 0,
    extraSalaryFcfa: 0,
    transportAllowanceFcfa: 0,
    responsibilityAllowanceFcfa: 0,
    bankOrWalletRef: 'Confidentiel Paie',
    ipresNumber: 'Confidentiel RH',
    cssNumber: 'Confidentiel RH',
    reviews: [],
    documents: [],
  };
}

function buildEmployeesOverview(actor: ActiveActorContext): EmployeesOverviewPayload {
  syncWithCahierHrProfiles();
  const manage = canManageEmployees(actor);
  const viewComp = canViewCompensation(actor);

  const scopedRaw =
    actor.space === 'accounting'
      ? employeesList
      : employeesList.filter(
          (e) =>
            e.organizationId === actor.organizationId ||
            e.userId === actor.id,
        );

  const alerts: HrAlertItem[] = [];
  for (const emp of scopedRaw) {
    if (emp.status === 'SORTI') continue;
    if (emp.contractEndDate) {
      alerts.push({
        id: `emp-al-cdd-${emp.userId}`,
        userId: emp.userId,
        userName: emp.name,
        category: 'FIN_CDD',
        dueDate: emp.contractEndDate,
        severity: 'WARNING',
        message: `Fin de contrat ${emp.contractType} le ${emp.contractEndDate} — renouvellement ou passage CDI à préparer.`,
      });
    }
    if (emp.status === 'PERIODE_ESSAI' && emp.probationEndDate) {
      alerts.push({
        id: `emp-al-essai-${emp.userId}`,
        userId: emp.userId,
        userName: emp.name,
        category: 'FIN_ESSAI',
        dueDate: emp.probationEndDate,
        severity: 'WARNING',
        message: `Fin de période d’essai prévue le ${emp.probationEndDate} — bilan de titularisation requis.`,
      });
    }
    if (emp.medicalVisitDate) {
      alerts.push({
        id: `emp-al-med-${emp.userId}`,
        userId: emp.userId,
        userName: emp.name,
        category: 'VISITE_MEDICALE',
        dueDate: emp.medicalVisitDate,
        severity: 'INFO',
        message: `Visite médicale programmée le ${emp.medicalVisitDate}.`,
      });
    }
    if (emp.idExpiryDate && emp.idExpiryDate <= '2027-06-30') {
      alerts.push({
        id: `emp-al-cni-${emp.userId}`,
        userId: emp.userId,
        userName: emp.name,
        category: 'EXPIRATION_CNI',
        dueDate: emp.idExpiryDate,
        severity: 'CRITICAL',
        message: `Pièce d’identité arrivant à échéance le ${emp.idExpiryDate} — renouvellement à collecter.`,
      });
    }
  }

  const activeEmployees = scopedRaw.filter((e) => e.status !== 'SORTI');
  const onboardingPcts = activeEmployees.map((e) => {
    const items = e.checklist.filter((c) => c.phase === 'ONBOARDING');
    if (items.length === 0) return 100;
    const done = items.filter((c) => c.completed).length;
    return Math.round((done / items.length) * 100);
  });
  const avgOnboardingPct =
    onboardingPcts.length > 0
      ? Math.round(onboardingPcts.reduce((s, p) => s + p, 0) / onboardingPcts.length)
      : 100;

  const deptMap = new Map<
    string,
    { headcount: number; cdiCount: number; cddCount: number; stageCount: number; grossPayrollFcfa: number }
  >();
  for (const e of activeEmployees) {
    const cur = deptMap.get(e.department) || {
      headcount: 0,
      cdiCount: 0,
      cddCount: 0,
      stageCount: 0,
      grossPayrollFcfa: 0,
    };
    cur.headcount += 1;
    if (e.contractType === 'CDI') cur.cdiCount += 1;
    else if (e.contractType === 'CDD') cur.cddCount += 1;
    else cur.stageCount += 1;
    if (viewComp || e.userId === actor.id) {
      cur.grossPayrollFcfa += grossSalary(e);
    }
    deptMap.set(e.department, cur);
  }

  const totalGrossPayrollFcfa = viewComp
    ? activeEmployees.reduce((s, e) => s + grossSalary(e), 0)
    : activeEmployees
        .filter((e) => e.userId === actor.id)
        .reduce((s, e) => s + grossSalary(e), 0);

  const employees = scopedRaw
    .map((e) => redactForNonPrivileged(e, actor.id, viewComp))
    .sort((a, b) => a.matricule.localeCompare(b.matricule, 'fr'));

  return {
    employees,
    canManage: manage,
    canViewCompensation: viewComp,
    departments: Array.from(new Set(scopedRaw.map((e) => e.department))).sort(),
    sites: Array.from(new Set(scopedRaw.map((e) => e.site))).sort(),
    alerts,
    departmentSummary: Array.from(deptMap.entries()).map(([department, summary]) => ({
      department,
      ...summary,
    })),
    stats: {
      totalActive: activeEmployees.length,
      totalCount: scopedRaw.length,
      cdiCount: activeEmployees.filter((e) => e.contractType === 'CDI').length,
      cddCount: activeEmployees.filter((e) => e.contractType === 'CDD').length,
      stageOrProviderCount: activeEmployees.filter(
        (e) => e.contractType === 'STAGE' || e.contractType === 'PRESTATAIRE',
      ).length,
      probationCount: activeEmployees.filter((e) => e.status === 'PERIODE_ESSAI').length,
      totalGrossPayrollFcfa,
      avgOnboardingPct,
      alertsCount: alerts.length,
    },
  };
}

export function registerEmployeesModule(app: Express, deps: RegisterEmployeesDeps): void {
  const { getActiveActor, addAuditLog } = deps;

  // Ensure initial HR profile alignment at startup
  for (const emp of employeesList) {
    pushEmployeeToHrProfile(emp);
  }

  function requireEmployeeBusinessActor(req: Request, res: Response): ActiveActorContext | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    const allowedIntranet =
      actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role);
    const allowedAccounting =
      actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role);
    if (!allowedIntranet && !allowedAccounting) {
      res.status(403).json({
        error: 'Accès interdit : l’annuaire SIRH & Dossiers Employés est réservé à la Direction, aux Managers et à la Comptabilité.',
      });
      return null;
    }
    return actor;
  }

  app.get('/api/employees/overview', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    return res.json(buildEmployeesOverview(actor));
  });

  app.post('/api/employees', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!canManageEmployees(actor)) {
      return res.status(403).json({ error: 'Droits Direction, RH ou Manager requis pour recruter un employé.' });
    }

    const body = req.body as Partial<EmployeeRecord> & {
      createIntranetAccount?: boolean;
      intranetRole?: 'DIRECTION' | 'MANAGER' | 'EMPLOYEE';
      initialPassword?: string;
      cvFile?: { fileName?: string; mimeType?: string; fileDataUrl?: string } | null;
    };

    if (!body.name?.trim() || !body.email?.trim() || !body.jobTitle?.trim()) {
      return res.status(400).json({ error: 'Nom complet, e-mail professionnel et intitulé de poste requis.' });
    }

    const cleanEmail = body.email.trim().toLowerCase();
    if (employeesList.some((e) => e.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'Un dossier employé existe déjà avec cet e-mail.' });
    }

    const avatarCheck =
      body.avatarUrl !== undefined ? sanitizeEmployeeAvatar(body.avatarUrl) : { valid: true, value: undefined };
    if (!avatarCheck.valid) {
      return res.status(400).json({ error: 'Format de photo de profil invalide (PNG, JPG ou WebP requis).' });
    }

    let parsedCv: StoredEmployeeCvBinary | null = null;
    if (body.cvFile && body.cvFile.fileDataUrl) {
      const cvCheck = parseCvDataUrl(body.cvFile.fileDataUrl, body.cvFile.fileName, body.cvFile.mimeType);
      if (!cvCheck.valid) {
        return res.status(400).json({ error: cvCheck.error });
      }
      parsedCv = cvCheck.value;
    }

    const nowIso = new Date().toISOString();
    const hireDate = body.hireDate || nowIso.slice(0, 10);
    const seqNum = employeesList.length + 45;
    const matricule = body.matricule?.trim() || `TPD-${String(seqNum).padStart(3, '0')}`;
    const newUserId = `emp-${Date.now()}`;
    const orgId = actor.organizationId || store.intranetUsers[0]?.organizationId || '';
    const orgName = actor.organizationName || 'Organisation active';
    if (!orgId) {
      return res.status(400).json({ error: 'Aucune organisation active associée à ce compte.' });
    }

    const contractType = body.contractType || 'CDI';
    const status: EmployeeStatus = body.status || (body.probationEndDate ? 'PERIODE_ESSAI' : 'ACTIF');

    let linkedProjectCode = body.linkedProjectCode;
    if (body.linkedProjectId) {
      const prj = getNgoProjectsForOrg(orgId).find((p) => p.id === body.linkedProjectId);
      if (prj) {
        linkedProjectCode = prj.code;
        if (body.contractEndDate && body.contractEndDate > prj.endDate && !body.fundingAmendmentRef?.trim()) {
          return res.status(400).json({
            error: `La fin de contrat (${body.contractEndDate}) dépasse la fin du projet ${prj.code} (${prj.endDate}) sans référence d’avenant de financement.`,
          });
        }
      }
    }

    const created: EmployeeRecord = {
      userId: newUserId,
      matricule,
      name: body.name.trim(),
      email: cleanEmail,
      phone: body.phone?.trim() || '+221 77 000 00 00',
      organizationId: orgId,
      organizationName: orgName,
      department: body.department?.trim() || 'Opérations & Projets',
      service: body.service?.trim() || 'Équipe Générale',
      site: body.site?.trim() || 'Dakar Plateau',
      jobTitle: body.jobTitle.trim(),
      managerUserId: body.managerUserId,
      managerName: body.managerName?.trim() || actor.name,
      contractType,
      status,
      hireDate,
      contractEndDate: body.contractEndDate || undefined,
      linkedProjectId: body.linkedProjectId || undefined,
      linkedProjectCode: linkedProjectCode || undefined,
      fundingAmendmentRef: body.fundingAmendmentRef?.trim() || undefined,
      probationEndDate: body.probationEndDate || undefined,
      medicalVisitDate: body.medicalVisitDate || undefined,
      idExpiryDate: body.idExpiryDate || undefined,
      workCycle: body.workCycle || 'FIXE_08_17',
      seniorityYears: calcSeniorityYears(hireDate),
      avatarUrl: avatarCheck.clear ? undefined : avatarCheck.value,
      birthDate: body.birthDate || undefined,
      gender: body.gender,
      nationality: body.nationality?.trim() || 'Sénégalaise',
      cniNumber: body.cniNumber?.trim() || undefined,
      address: body.address?.trim() || undefined,
      city: body.city?.trim() || body.site?.trim() || 'Dakar',
      maritalStatus: body.maritalStatus || 'CELIBATAIRE',
      dependentsCount: Math.max(0, Number(body.dependentsCount || 0)),
      fiscalParts: Math.max(1, Number(body.fiscalParts || 1)),
      emergencyContactName: body.emergencyContactName?.trim() || undefined,
      emergencyContactPhone: body.emergencyContactPhone?.trim() || undefined,
      conventionCategory: body.conventionCategory?.trim() || 'Catégorie 8A',
      baseSalaryFcfa: Math.max(0, Number(body.baseSalaryFcfa || 450000)),
      extraSalaryFcfa: Math.max(0, Number(body.extraSalaryFcfa || 0)),
      transportAllowanceFcfa: Math.max(0, Number(body.transportAllowanceFcfa ?? 40000)),
      responsibilityAllowanceFcfa: Math.max(0, Number(body.responsibilityAllowanceFcfa || 0)),
      paymentMethod: body.paymentMethod || 'VIREMENT',
      bankOrWalletRef: body.bankOrWalletRef?.trim() || undefined,
      ipresNumber: body.ipresNumber?.trim() || 'En cours d’immatriculation',
      cssNumber: body.cssNumber?.trim() || 'En cours d’immatriculation',
      ipmScheme: body.ipmScheme?.trim() || 'IPM Teranga Standard (70%)',
      skills: Array.isArray(body.skills) && body.skills.length > 0 ? body.skills : [body.jobTitle.trim()],
      careerHistory: [
        {
          id: `cev-${Date.now()}`,
          date: hireDate,
          kind: 'EMBAUCHE',
          title: `Recrutement ${contractType} — ${body.jobTitle.trim()}`,
          details: `Intégration sur le site ${body.site?.trim() || 'Dakar Plateau'} (${body.department?.trim() || 'Opérations & Projets'}).`,
          newRoleOrDept: `${body.jobTitle.trim()} · ${body.department?.trim() || 'Opérations & Projets'}`,
          recordedBy: actor.name,
        },
      ],
      checklist: defaultOnboardingChecklist(hireDate, false),
      documents: defaultDocumentsChecklist(false, body.idExpiryDate),
      reviews: [],
      notes: body.notes?.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (parsedCv) {
      attachEmployeeCvBinary(created, parsedCv, actor.name);
    }
    employeesList.unshift(created);
    pushEmployeeToHrProfile(created);

    // Initialize leave balance in Cahier HR module
    const { leaveBalances } = getCahierCollections();
    if (!leaveBalances.some((b) => b.userId === newUserId)) {
      leaveBalances.push({
        userId: newUserId,
        leaveType: 'ANNUEL',
        acquiredDays: contractType === 'STAGE' ? 12 : 24,
        usedDays: 0,
        pendingDays: 0,
        remainingDays: contractType === 'STAGE' ? 12 : 24,
      });
    }

    // Optionally provision Intranet user account (Direction/Owner only)
    if (
      body.createIntranetAccount &&
      ['OWNER', 'DIRECTION'].includes(actor.role) &&
      !store.intranetUsers.some((u) => u.email.toLowerCase() === cleanEmail)
    ) {
      store.intranetUsers.push({
        id: newUserId,
        organizationId: orgId,
        organizationName: orgName,
        email: cleanEmail,
        name: created.name,
        role: body.intranetRole || 'EMPLOYEE',
        title: created.jobTitle,
        avatarUrl: created.avatarUrl,
        passwordHash: simpleHash(
          body.initialPassword && body.initialPassword.length >= 6
            ? body.initialPassword
            : crypto.randomBytes(12).toString('base64url'),
        ),
        status: 'ACTIVE',
        createdAt: nowIso,
      });
    }

    pushPlatformNotification({
      userId: actor.id,
      organizationId: orgId,
      title: `Nouveau dossier employé créé : ${created.name}`,
      message: `${created.matricule} · ${created.jobTitle} (${created.contractType}) intégré dans l’annuaire SIRH.`,
      category: 'RH',
      priority: 'NORMALE',
      targetSection: 'employees',
    });

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_CREATED',
      target: `${created.matricule} (${created.name})`,
      details: `${created.jobTitle} · ${created.contractType} · ${created.site}`,
      severity: 'INFO',
    });

    return res.status(201).json({ employee: created, ...buildEmployeesOverview(actor) });
  });

  app.patch('/api/employees/:userId', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const manage = canManageEmployees(actor);
    const viewComp = canViewCompensation(actor);
    const isSelf = actor.id === emp.userId;

    if (!manage && !viewComp && !isSelf) {
      return res.status(403).json({ error: 'Accès refusé pour modifier ce dossier employé.' });
    }

    const body = req.body as Partial<EmployeeRecord> & { avatarUrl?: string | null };

    if (body.avatarUrl !== undefined) {
      const avatarCheck = sanitizeEmployeeAvatar(body.avatarUrl);
      if (!avatarCheck.valid) {
        return res.status(400).json({ error: 'Format de photo de profil invalide (PNG, JPG ou WebP requis).' });
      }
      emp.avatarUrl = avatarCheck.clear ? undefined : avatarCheck.value;
    }

    // Self-service allowed fields (phone, address, emergency contact, city, skills)
    if (body.phone !== undefined) emp.phone = String(body.phone).trim();
    if (body.address !== undefined) emp.address = String(body.address).trim();
    if (body.city !== undefined) emp.city = String(body.city).trim();
    if (body.emergencyContactName !== undefined) emp.emergencyContactName = String(body.emergencyContactName).trim();
    if (body.emergencyContactPhone !== undefined) emp.emergencyContactPhone = String(body.emergencyContactPhone).trim();
    if (Array.isArray(body.skills)) emp.skills = body.skills.map((s) => String(s).trim()).filter(Boolean);

    if (manage || viewComp) {
      if (body.name?.trim()) emp.name = body.name.trim();
      if (body.email?.trim()) emp.email = body.email.trim().toLowerCase();
      if (body.department?.trim()) emp.department = body.department.trim();
      if (body.service?.trim()) emp.service = body.service.trim();
      if (body.site?.trim()) emp.site = body.site.trim();
      if (body.jobTitle?.trim()) emp.jobTitle = body.jobTitle.trim();
      if (body.managerName?.trim()) emp.managerName = body.managerName.trim();
      if (body.managerUserId !== undefined) emp.managerUserId = body.managerUserId || undefined;
      if (body.contractType) emp.contractType = body.contractType;
      if (body.status) emp.status = body.status;
      if (body.hireDate) {
        emp.hireDate = body.hireDate;
        emp.seniorityYears = calcSeniorityYears(body.hireDate);
      }
      const nextLinkedProjectId = body.linkedProjectId !== undefined ? body.linkedProjectId || undefined : emp.linkedProjectId;
      const nextEndDate = body.contractEndDate !== undefined ? body.contractEndDate || undefined : emp.contractEndDate;
      const nextAmendment = body.fundingAmendmentRef !== undefined ? body.fundingAmendmentRef?.trim() || undefined : emp.fundingAmendmentRef;
      if (nextLinkedProjectId && nextEndDate) {
        const prj = getNgoProjectsForOrg(emp.organizationId).find((p) => p.id === nextLinkedProjectId);
        if (prj && nextEndDate > prj.endDate && !nextAmendment) {
          return res.status(400).json({
            error: `La fin de contrat (${nextEndDate}) dépasse la fin du projet ${prj.code} (${prj.endDate}) sans avenant de financement.`,
          });
        }
        if (prj) emp.linkedProjectCode = prj.code;
      }
      if (body.linkedProjectId !== undefined) emp.linkedProjectId = nextLinkedProjectId;
      if (body.fundingAmendmentRef !== undefined) emp.fundingAmendmentRef = nextAmendment;
      if (body.contractEndDate !== undefined) emp.contractEndDate = body.contractEndDate || undefined;
      if (body.probationEndDate !== undefined) emp.probationEndDate = body.probationEndDate || undefined;
      if (body.medicalVisitDate !== undefined) emp.medicalVisitDate = body.medicalVisitDate || undefined;
      if (body.idExpiryDate !== undefined) emp.idExpiryDate = body.idExpiryDate || undefined;
      if (body.workCycle) emp.workCycle = body.workCycle;
      if (body.birthDate !== undefined) emp.birthDate = body.birthDate || undefined;
      if (body.gender !== undefined) emp.gender = body.gender;
      if (body.nationality?.trim()) emp.nationality = body.nationality.trim();
      if (body.cniNumber !== undefined) emp.cniNumber = body.cniNumber || undefined;
      if (body.maritalStatus !== undefined) emp.maritalStatus = body.maritalStatus;
      if (body.dependentsCount !== undefined) emp.dependentsCount = Math.max(0, Number(body.dependentsCount));
      if (body.fiscalParts !== undefined) emp.fiscalParts = Math.max(1, Number(body.fiscalParts));
      if (body.conventionCategory !== undefined) emp.conventionCategory = body.conventionCategory || undefined;
      if (body.notes !== undefined) emp.notes = body.notes || undefined;
    }

    if (viewComp) {
      if (body.baseSalaryFcfa !== undefined) emp.baseSalaryFcfa = Math.max(0, Number(body.baseSalaryFcfa));
      if (body.extraSalaryFcfa !== undefined) emp.extraSalaryFcfa = Math.max(0, Number(body.extraSalaryFcfa));
      if (body.transportAllowanceFcfa !== undefined) emp.transportAllowanceFcfa = Math.max(0, Number(body.transportAllowanceFcfa));
      if (body.responsibilityAllowanceFcfa !== undefined) emp.responsibilityAllowanceFcfa = Math.max(0, Number(body.responsibilityAllowanceFcfa));
      if (body.paymentMethod) emp.paymentMethod = body.paymentMethod as EmployeePaymentMethod;
      if (body.bankOrWalletRef !== undefined) emp.bankOrWalletRef = body.bankOrWalletRef || undefined;
      if (body.ipresNumber !== undefined) emp.ipresNumber = body.ipresNumber || undefined;
      if (body.cssNumber !== undefined) emp.cssNumber = body.cssNumber || undefined;
      if (body.ipmScheme !== undefined) emp.ipmScheme = body.ipmScheme || undefined;
    }

    emp.updatedAt = new Date().toISOString();
    pushEmployeeToHrProfile(emp);

    const intranetMatch = store.intranetUsers.find((u) => u.id === emp.userId);
    if (intranetMatch) {
      intranetMatch.name = emp.name;
      intranetMatch.title = emp.jobTitle;
      if (body.avatarUrl !== undefined) intranetMatch.avatarUrl = emp.avatarUrl;
      if (emp.status === 'SORTI') {
        intranetMatch.status = 'SUSPENDED';
      }
    }
    const accountingMatch = store.accountingUsers.find((u) => u.id === emp.userId);
    if (accountingMatch && body.avatarUrl !== undefined) {
      accountingMatch.avatarUrl = emp.avatarUrl;
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_UPDATED',
      target: `${emp.matricule} (${emp.name})`,
      details: `Mise à jour du dossier collaborateur (${emp.jobTitle} · ${emp.status}).`,
      severity: 'INFO',
    });

    return res.json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.patch('/api/employees/:userId/avatar', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const isSelf = actor.id === emp.userId;
    const isAdminOrHr = canManageEmployees(actor) || canViewCompensation(actor);
    const sameOrg =
      actor.space === 'accounting' ||
      emp.organizationId === actor.organizationId;
    if (!isSelf && (!isAdminOrHr || !sameOrg)) {
      return res.status(403).json({ error: 'Accès refusé pour modifier la photo de cet employé.' });
    }

    const { avatarUrl } = req.body as { avatarUrl?: string | null };
    const check = sanitizeEmployeeAvatar(avatarUrl);
    if (!check.valid) {
      return res.status(400).json({ error: 'Format de photo de profil invalide (PNG, JPG ou WebP requis).' });
    }

    const nextAvatar = check.clear ? undefined : check.value;
    syncEmployeeAvatar(emp.userId, emp.email, nextAvatar);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: nextAvatar ? 'EMPLOYEE_AVATAR_UPDATED' : 'EMPLOYEE_AVATAR_REMOVED',
      target: `${emp.matricule} (${emp.name})`,
      details: nextAvatar
        ? 'Photo de profil employé mise à jour.'
        : 'Photo de profil employé retirée.',
      severity: 'INFO',
    });

    const canAccessEmployees = isAdminOrHr;
    return res.json({
      avatarUrl: nextAvatar,
      employee: emp,
      ...(canAccessEmployees ? buildEmployeesOverview(actor) : {}),
    });
  });

  app.put('/api/employees/:userId/cv', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    syncWithCahierHrProfiles();
    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const isSelf = actor.id === emp.userId;
    const isAdminOrHr = canManageEmployees(actor) || canViewCompensation(actor);
    const sameOrg =
      actor.space === 'accounting' ||
      emp.organizationId === actor.organizationId;
    if (!isSelf && (!isAdminOrHr || !sameOrg)) {
      return res.status(403).json({ error: 'Accès refusé pour téléverser le CV de cet employé.' });
    }

    const { fileName, mimeType, fileDataUrl } = req.body as {
      fileName?: string;
      mimeType?: string;
      fileDataUrl?: string;
    };
    const parsed = parseCvDataUrl(fileDataUrl, fileName, mimeType);
    if (!parsed.valid) {
      return res.status(400).json({ error: parsed.error });
    }

    attachEmployeeCvBinary(emp, parsed.value, actor.name);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_CV_UPLOADED',
      target: `${emp.matricule} (${emp.name})`,
      details: `CV déposé : ${parsed.value.fileName} (${parsed.value.sizeKb} Ko).`,
      severity: 'INFO',
    });

    return res.json({
      cv: emp.cv,
      employee: emp,
      ...(isAdminOrHr ? buildEmployeesOverview(actor) : {}),
    });
  });

  app.get('/api/employees/:userId/cv/file', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const isSelf = actor.id === emp.userId;
    const isAdminOrHr = canManageEmployees(actor) || canViewCompensation(actor);
    const sameOrg =
      actor.space === 'accounting' ||
      emp.organizationId === actor.organizationId;
    if (!isSelf && (!isAdminOrHr || !sameOrg)) {
      return res.status(403).json({ error: 'Accès refusé pour consulter le CV de cet employé.' });
    }

    const stored = employeeCvBinaries.get(emp.userId);
    if (!stored) {
      return res.status(404).json({ error: 'Aucun fichier CV enregistré pour cet employé.' });
    }

    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(stored.fileName)}`,
    );
    res.setHeader('Cache-Control', 'private, max-age=60');
    return res.send(stored.buffer);
  });

  app.delete('/api/employees/:userId/cv', (req: Request, res: Response) => {
    const actor = getActiveActor(req);
    if (!actor) return res.status(401).json({ error: 'Authentification requise.' });

    syncWithCahierHrProfiles();
    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const isSelf = actor.id === emp.userId;
    const isAdminOrHr = canManageEmployees(actor) || canViewCompensation(actor);
    const sameOrg =
      actor.space === 'accounting' ||
      emp.organizationId === actor.organizationId;
    if (!isSelf && (!isAdminOrHr || !sameOrg)) {
      return res.status(403).json({ error: 'Accès refusé pour supprimer le CV de cet employé.' });
    }

    const oldFileName = emp.cv?.fileName || 'CV';
    removeEmployeeCvBinary(emp);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_CV_REMOVED',
      target: `${emp.matricule} (${emp.name})`,
      details: `CV supprimé : ${oldFileName}.`,
      severity: 'INFO',
    });

    return res.json({
      cv: undefined,
      employee: emp,
      ...(isAdminOrHr ? buildEmployeesOverview(actor) : {}),
    });
  });

  app.post('/api/employees/:userId/career-events', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!canManageEmployees(actor)) {
      return res.status(403).json({ error: 'Droits Direction ou RH requis pour enregistrer un mouvement.' });
    }

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const body = req.body as {
      kind?: EmployeeCareerEventKind;
      date?: string;
      title?: string;
      details?: string;
      newJobTitle?: string;
      newDepartment?: string;
      newContractType?: 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE' | 'BENEVOLE' | 'CONSULTANT';
      newContractEndDate?: string;
      salaryDeltaFcfa?: number;
      departureStatus?: 'PREAVIS' | 'SORTI';
    };

    if (!body.kind || !body.title?.trim()) {
      return res.status(400).json({ error: 'Nature du mouvement et libellé requis.' });
    }

    const eventDate = body.date || new Date().toISOString().slice(0, 10);
    const prevSummary = `${emp.jobTitle} · ${emp.department}`;

    if (body.kind === 'TITULARISATION') {
      emp.status = 'ACTIF';
      emp.probationEndDate = undefined;
      if (body.newContractType) emp.contractType = body.newContractType;
    } else if (body.kind === 'RENOUVELLEMENT_CDD') {
      emp.contractType = 'CDD';
      if (body.newContractEndDate) emp.contractEndDate = body.newContractEndDate;
    } else if (body.kind === 'DEPART') {
      emp.status = body.departureStatus || 'PREAVIS';
      emp.departureDate = eventDate;
      emp.departureReason = body.details?.trim() || body.title.trim();
      if (!emp.checklist.some((c) => c.phase === 'OFFBOARDING')) {
        emp.checklist.push(...defaultOffboardingChecklist(eventDate));
      }
      if (emp.status === 'SORTI') {
        const intranetUser = store.intranetUsers.find((u) => u.id === emp.userId);
        if (intranetUser) intranetUser.status = 'SUSPENDED';
      }
    }

    if (body.newJobTitle?.trim()) emp.jobTitle = body.newJobTitle.trim();
    if (body.newDepartment?.trim()) emp.department = body.newDepartment.trim();
    if (body.newContractType && body.kind !== 'RENOUVELLEMENT_CDD') {
      emp.contractType = body.newContractType;
      if (body.newContractType === 'CDI') emp.contractEndDate = undefined;
    }
    if (body.salaryDeltaFcfa && Number.isFinite(Number(body.salaryDeltaFcfa))) {
      if (!canViewCompensation(actor)) {
        return res.status(403).json({
          error: 'Droits Direction ou Finance requis pour modifier la rémunération.',
        });
      }
      emp.baseSalaryFcfa = Math.max(0, emp.baseSalaryFcfa + Number(body.salaryDeltaFcfa));
    }

    const eventRecord: EmployeeCareerEvent = {
      id: `cev-${Date.now()}`,
      date: eventDate,
      kind: body.kind,
      title: body.title.trim(),
      details: body.details?.trim() || 'Mouvement administratif validé.',
      previousRoleOrDept: prevSummary,
      newRoleOrDept: `${emp.jobTitle} · ${emp.department}`,
      salaryDeltaFcfa:
        canViewCompensation(actor) && body.salaryDeltaFcfa ? Number(body.salaryDeltaFcfa) : undefined,
      recordedBy: actor.name,
    };

    emp.careerHistory.unshift(eventRecord);
    emp.updatedAt = new Date().toISOString();
    pushEmployeeToHrProfile(emp);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `EMPLOYEE_CAREER_${body.kind}`,
      target: `${emp.matricule} (${emp.name})`,
      details: eventRecord.title,
      severity: body.kind === 'DEPART' ? 'WARNING' : 'INFO',
    });

    return res.status(201).json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.post('/api/employees/:userId/checklist', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!canManageEmployees(actor)) {
      return res.status(403).json({ error: 'Droits RH ou Manager requis.' });
    }

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const body = req.body as {
      phase?: EmployeeChecklistPhase;
      label?: string;
      ownerTeam?: EmployeeChecklistOwner;
      dueDate?: string;
    };
    if (!body.label?.trim()) {
      return res.status(400).json({ error: 'Intitulé de la tâche requis.' });
    }

    emp.checklist.push({
      id: `chk-${Date.now()}`,
      phase: body.phase || 'ONBOARDING',
      label: body.label.trim(),
      ownerTeam: body.ownerTeam || 'RH',
      dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
      completed: false,
    });
    emp.updatedAt = new Date().toISOString();

    return res.status(201).json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.patch('/api/employees/:userId/checklist/:itemId', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });
    if (!canManageEmployees(actor) && actor.id !== emp.userId) {
      return res.status(403).json({ error: 'Action non autorisée.' });
    }

    const item = emp.checklist.find((c) => c.id === req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Tâche introuvable.' });

    const body = req.body as { completed?: boolean };
    item.completed = body.completed !== undefined ? Boolean(body.completed) : !item.completed;
    item.completedAt = item.completed ? new Date().toISOString().slice(0, 10) : undefined;
    item.completedBy = item.completed ? actor.name : undefined;
    emp.updatedAt = new Date().toISOString();

    return res.json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.post('/api/employees/:userId/documents', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });
    if (!canManageEmployees(actor) && actor.id !== emp.userId) {
      return res.status(403).json({ error: 'Action non autorisée.' });
    }

    const body = req.body as {
      title?: string;
      category?: EmployeeDocumentCategory;
      status?: EmployeeDocumentStatus;
      required?: boolean;
      expiryDate?: string;
      reference?: string;
    };
    if (!body.title?.trim()) {
      return res.status(400).json({ error: 'Intitulé de la pièce requis.' });
    }

    emp.documents.unshift({
      id: `doc-emp-${Date.now()}`,
      title: body.title.trim(),
      category: body.category || 'AUTRE',
      status: body.status || 'VALIDE',
      required: Boolean(body.required),
      expiryDate: body.expiryDate || undefined,
      reference: body.reference?.trim() || undefined,
      uploadedAt: new Date().toISOString().slice(0, 10),
    });
    emp.updatedAt = new Date().toISOString();

    return res.status(201).json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.patch('/api/employees/:userId/documents/:docId', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!canManageEmployees(actor)) {
      return res.status(403).json({ error: 'Droits RH requis pour valider les pièces.' });
    }

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });
    const doc = emp.documents.find((d) => d.id === req.params.docId);
    if (!doc) return res.status(404).json({ error: 'Pièce administrative introuvable.' });

    const body = req.body as { status?: EmployeeDocumentStatus; reference?: string; expiryDate?: string };
    if (body.status) {
      doc.status = body.status;
      if (body.status === 'VALIDE' && !doc.uploadedAt) {
        doc.uploadedAt = new Date().toISOString().slice(0, 10);
      }
    }
    if (body.reference !== undefined) doc.reference = body.reference || undefined;
    if (body.expiryDate !== undefined) doc.expiryDate = body.expiryDate || undefined;
    emp.updatedAt = new Date().toISOString();

    return res.json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.post('/api/employees/:userId/reviews', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!canManageEmployees(actor)) {
      return res.status(403).json({ error: 'Droits Manager ou RH requis pour enregistrer une évaluation.' });
    }

    const emp = employeesList.find((e) => e.userId === req.params.userId);
    if (!emp) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const body = req.body as Partial<EmployeePerformanceReview>;
    if (!body.periodLabel?.trim() || !body.strengths?.trim()) {
      return res.status(400).json({ error: 'Période évaluée et points forts requis.' });
    }

    const review: EmployeePerformanceReview = {
      id: `rev-${Date.now()}`,
      periodLabel: body.periodLabel.trim(),
      reviewDate: body.reviewDate || new Date().toISOString().slice(0, 10),
      reviewerName: actor.name,
      overallScore: Math.min(5, Math.max(1, Number(body.overallScore || 4))),
      strengths: body.strengths.trim(),
      improvements: body.improvements?.trim() || 'Poursuivre le plan de montée en compétence.',
      objectivesNext: body.objectivesNext?.trim() || 'Consolidation des objectifs annuels.',
      recommendedTraining: body.recommendedTraining?.trim() || undefined,
    };

    emp.reviews.unshift(review);
    emp.updatedAt = new Date().toISOString();

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_REVIEW_ADDED',
      target: `${emp.matricule} (${emp.name})`,
      details: `${review.periodLabel} · Note ${review.overallScore}/5`,
      severity: 'INFO',
    });

    return res.status(201).json({ employee: emp, ...buildEmployeesOverview(actor) });
  });

  app.delete('/api/employees/:userId', (req: Request, res: Response) => {
    const actor = requireEmployeeBusinessActor(req, res);
    if (!actor) return;
    if (!(actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role))) {
      return res.status(403).json({ error: 'Seule la Direction peut archiver ou supprimer un dossier.' });
    }
    if (req.params.userId === actor.id) {
      return res.status(400).json({ error: 'Impossible de supprimer votre propre compte actif.' });
    }

    const idx = employeesList.findIndex((e) => e.userId === req.params.userId);
    if (idx === -1) return res.status(404).json({ error: 'Dossier employé introuvable.' });

    const removed = employeesList[idx];
    employeesList.splice(idx, 1);
    employeeCvBinaries.delete(req.params.userId);

    const { hrProfiles } = getCahierCollections();
    const hrIdx = hrProfiles.findIndex((p) => p.userId === req.params.userId);
    if (hrIdx >= 0) hrProfiles.splice(hrIdx, 1);

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'EMPLOYEE_DELETED',
      target: `${removed.matricule} (${removed.name})`,
      details: `Suppression du dossier employé (${removed.jobTitle}).`,
      severity: 'WARNING',
    });

    return res.json(buildEmployeesOverview(actor));
  });

  registerModulePersistence('employees', {
    getState: () => ({
      employeesList,
      cvFiles: Array.from(employeeCvBinaries.entries()).map(([userId, item]) => ({
        userId,
        fileName: item.fileName,
        mimeType: item.mimeType,
        sizeKb: item.sizeKb,
        base64: item.buffer.toString('base64'),
      })),
    }),
    restoreState: (data) => {
      if (Array.isArray(data.employeesList)) {
        employeesList.splice(0, employeesList.length, ...(data.employeesList as EmployeeRecord[]));
        for (const emp of employeesList) {
          pushEmployeeToHrProfile(emp);
        }
      }
      employeeCvBinaries.clear();
      if (Array.isArray(data.cvFiles)) {
        for (const entry of data.cvFiles as Array<{
          userId?: string;
          fileName?: string;
          mimeType?: string;
          sizeKb?: number;
          base64?: string;
        }>) {
          if (entry.userId && entry.fileName && entry.mimeType && entry.base64) {
            const buffer = Buffer.from(entry.base64, 'base64');
            employeeCvBinaries.set(entry.userId, {
              fileName: entry.fileName,
              mimeType: entry.mimeType,
              sizeKb: entry.sizeKb || Math.max(1, Math.round(buffer.length / 1024)),
              buffer,
            });
          }
        }
      }
    },
  });
}

export function getEmployeesList() {
  return employeesList;
}

