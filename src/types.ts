export type OrganizationOption = {
  id: string;
  name: string;
  sector: string;
  ninea: string;
  city: string;
  logoUrl?: string;
};

export type ContactType = 'CLIENT' | 'PROSPECT' | 'SUPPLIER';
export type CrmPipelineStage = 'NOUVEAU' | 'CONTACTE' | 'QUALIFIE' | 'PROPOSITION' | 'GAGNE';

export interface CrmContact {
  id: string;
  ownerUserId?: string;
  organizationId?: string;
  type: ContactType;
  name: string;
  email: string;
  phone: string;
  ninea: string;
  address: string;
  sector?: string;
  whatsappOptIn?: boolean;
  pipelineStage?: CrmPipelineStage;
  lastContactAt?: string;
  nextFollowUpDate?: string;
  notes?: string;
}

export type CrmCampaignStatus = 'BROUILLON' | 'ACTIVE' | 'TERMINEE';
export type CrmCampaignAudience = 'ALL_CLIENTS_PROSPECTS' | 'QUALIFIED_PROSPECTS' | 'WHATSAPP_OPTIN' | 'UNPAID_INVOICES';

export interface CrmCampaign {
  id: string;
  name: string;
  channel: 'WHATSAPP' | 'EMAIL' | 'MIXTE';
  audience: CrmCampaignAudience;
  status: CrmCampaignStatus;
  messageTemplate: string;
  targetCount: number;
  sentConfirmedCount: number;
  repliesCount: number;
  createdAt: string;
}

export type WhatsappRelanceStatus =
  | 'A_ENVOYER'
  | 'OUVERT_WHATSAPP'
  | 'ENVOI_CONFIRME'
  | 'REPONSE_RECUE'
  | 'REPORTE';

export interface WhatsappFollowUp {
  id: string;
  contactId: string;
  contactName: string;
  phone: string;
  campaignId?: string;
  campaignName?: string;
  documentNumber?: string;
  message: string;
  status: WhatsappRelanceStatus;
  preparedAt: string;
  confirmedSentAt?: string;
  replyNote?: string;
  repliedAt?: string;
}

export type CrmActivityKind = 'APPEL' | 'WHATSAPP' | 'EMAIL' | 'REUNION' | 'DOCUMENT' | 'NOTE';

export interface CrmActivityLog {
  id: string;
  contactId: string;
  contactName: string;
  kind: CrmActivityKind;
  summary: string;
  nextStep?: string;
  followUpDate?: string;
  createdAt: string;
  author: string;
}

export type DocumentKind =
  | 'QUOTE'
  | 'CUSTOMER_ORDER'
  | 'DELIVERY_NOTE'
  | 'CUSTOMER_INVOICE'
  | 'PURCHASE_ORDER'
  | 'SUPPLIER_INVOICE';

export type DocumentStatus = 'DRAFT' | 'VALIDATED' | 'PARTIAL' | 'DELIVERED' | 'PAID';

export interface DocumentLine {
  id: string;
  label: string;
  quantity: number;
  deliveredQuantity: number;
  unitPrice: number;
  vatRate: number;
}

export interface DocumentPayment {
  id: string;
  date: string;
  amount: number;
  method: 'VIREMENT' | 'CHEQUE' | 'ESPECES' | 'MOBILE_MONEY';
  reference: string;
}

export interface CommercialDocument {
  id: string;
  kind: DocumentKind;
  number: string;
  date: string;
  contactId: string;
  contactName: string;
  status: DocumentStatus;
  lines: DocumentLine[];
  payments: DocumentPayment[];
  notes: string;
}

export interface EventRecord {
  id: string;
  title: string;
  client: string;
  date: string;
  startHour?: number;
  venue: string;
  capacity: number;
  registered: number;
  budgetFcfa: number;
  status: 'PLANIFIE' | 'EN_COURS' | 'TERMINE';
}

export type TrainingRegistrationStatus = 'OUVERTE' | 'DERNIERES_PLACES' | 'COMPLET';
export type TrainingModality = 'EN_LIGNE' | 'HYBRIDE' | 'PRESENTIEL';

export interface TrainingProgram {
  id: string;
  title: string;
  category: string;
  instructor: string;
  instructorAvatarUrl?: string;
  modality?: TrainingModality;
  durationHours: number;
  nextSession: string;
  startHour?: number;
  enrolled: number;
  maxSeats: number;
  feeFcfa: number;
  certified: boolean;
  registrationStatus?: TrainingRegistrationStatus;
}

export interface LearnerLesson {
  id: string;
  title: string;
  format: 'VIDEO' | 'SUPPORT_PDF' | 'ATELIER' | 'EVALUATION';
  durationMinutes: number;
  summary: string;
  completed: boolean;
}

export interface LearnerCourseCertificate {
  certificateNumber: string;
  issuedAt: string;
  mention: string;
}

export interface LearnerCourseSection {
  id: string;
  title: string;
  description?: string;
  lessonIds: string[];
}

export interface LearnerCourseQuestion {
  id: string;
  courseId: string;
  lessonId?: string;
  lessonTitle?: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: string;
  instructorReply?: string;
}

export interface LearnerLessonNote {
  id: string;
  courseId: string;
  lessonId: string;
  learnerId: string;
  content: string;
  updatedAt: string;
}

export interface LearnerCourse {
  id: string;
  learnerId: string;
  linkedCourseId?: string;
  title: string;
  category: string;
  modality: TrainingModality;
  instructor: string;
  instructorAvatarUrl?: string;
  companySponsor: string;
  startDate: string;
  scheduleInfo: string;
  durationHours: number;
  lessons: LearnerLesson[];
  certificate?: LearnerCourseCertificate;
  description?: string;
  coverImage?: string;
  rating?: number;
  reviewsCount?: number;
  level?: string;
  objectives?: string[];
  sections?: LearnerCourseSection[];
  questions?: LearnerCourseQuestion[];
  notes?: LearnerLessonNote[];
}

export interface LearnerProfile {
  id: string;
  email: string;
  name: string;
  companyName: string;
  jobTitle: string;
}

export type CourseLessonType = 'VIDEO' | 'PDF' | 'WORD' | 'AUDIO' | 'TEXTE' | 'ATELIER';
export type CoursePricingModel = 'ONE_TIME' | 'SUBSCRIPTION' | 'B2B_LICENSE' | 'FREE';
export type CourseStatus =
  | 'PUBLISHED'
  | 'PENDING_VALIDATION'
  | 'DRAFT'
  | 'REJECTED'
  | 'ARCHIVED';
export type CourseLevel = 'TOUS_NIVEAUX' | 'DEBUTANT' | 'INTERMEDIAIRE' | 'AVANCE';

export interface InstructorLesson {
  id: string;
  title: string;
  type: CourseLessonType;
  durationMinutes: number;
  resourceUrl?: string;
  fileName?: string;
  textContent?: string;
  isFreePreview?: boolean;
}

export interface InstructorChapter {
  id: string;
  title: string;
  description: string;
  lessons: InstructorLesson[];
}

export interface InstructorCourse {
  id: string;
  instructorId: string;
  instructorName: string;
  instructorAvatarUrl?: string;
  title: string;
  category: string;
  pricingModel: CoursePricingModel;
  priceFcfa: number;
  promoPriceFcfa?: number;
  description: string;
  level: CourseLevel;
  estimatedDuration: string;
  modality: TrainingModality;
  locationOrPlatform?: string;
  nextSessionDate?: string;
  startHour?: number;
  trailerYoutubeUrl?: string;
  chapters: InstructorChapter[];
  images: string[];
  promoBadge?: string;
  status: CourseStatus;
  submittedAt?: string;
  validatedAt?: string;
  validatedByName?: string;
  rejectionReason?: string;
  enrolledCount: number;
  completionRate: number;
  rating: number;
  createdAt: string;
  updatedAt: string;
}

export interface InstructorProfile {
  id: string;
  email: string;
  name: string;
  specialty: string;
  city: string;
  avatarUrl?: string;
}

export interface InstructorEnrollment {
  id: string;
  courseId: string;
  courseTitle: string;
  learnerName: string;
  companyName: string;
  modality: TrainingModality;
  progressPct: number;
  attendanceStatus: 'PRESENT' | 'EN_LIGNE_ACTIF' | 'ABSENT' | 'CERTIFIE';
  enrolledAt: string;
}

export type ProviderOfferStatus =
  | 'PUBLISHED'
  | 'PENDING_VALIDATION'
  | 'DRAFT'
  | 'REJECTED'
  | 'ARCHIVED';
export type ProviderRequestStage =
  | 'RECUE_ORGANISATEUR'
  | 'NOUVELLE_DEMANDE'
  | 'EN_ETUDE'
  | 'DEVIS_ENVOYE'
  | 'DEVIS_FINAL_CLIENT'
  | 'COMMANDE_CONFIRMEE'
  | 'FACTURE_EMISE'
  | 'PAYEE'
  | 'REFUSEE';

export interface ProviderIncludedService {
  id: string;
  name: string;
  details: string;
}

export interface ProviderServiceOffer {
  id: string;
  providerId: string;
  providerName: string;
  providerAvatarUrl?: string;
  companyName: string;
  companyLogoUrl?: string;
  title: string;
  category: string;
  priceFcfa: number;
  referencePriceFcfa?: number;
  description: string;
  locationZone: string;
  capacityGuests: number;
  includedServices: ProviderIncludedService[];
  images: string[];
  status: ProviderOfferStatus;
  submittedAt?: string;
  validatedAt?: string;
  validatedByName?: string;
  rejectionReason?: string;
  requestsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderQuoteLineItem {
  id: string;
  label: string;
  details?: string;
  quantity: number;
  unitPriceFcfa: number;
  totalFcfa: number;
}

export interface ProviderScheduleStep {
  id: string;
  timeSlot: string;
  phaseLabel: string;
  title: string;
  ownerRole: string;
  tasks: string;
  checkpoint: string;
}

export interface ProviderServiceRequest {
  id: string;
  requestReference?: string;
  source?: 'VITRINE_CLIENT' | 'ORGANIZER_INTERNAL' | 'PROVIDER_MANUAL';
  providerId: string;
  requesterUserId?: string;
  requesterOrgId?: string;
  offerId: string;
  offerTitle: string;
  category: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone?: string;
  eventType: string;
  eventDate: string;
  eventLocation: string;
  guestCount: number;
  notes: string;
  stage: ProviderRequestStage;
  forwardedToProviderAt?: string;
  forwardedByName?: string;
  organizerInstruction?: string;
  quoteNumber?: string;
  orderNumber?: string;
  invoiceNumber?: string;
  amountFcfa: number;
  providerTotalFcfa?: number;
  commissionRatePercent?: number;
  commissionAmountFcfa?: number;
  finalClientTotalFcfa?: number;
  finalQuoteNumber?: string;
  finalQuoteSentAt?: string;
  finalQuoteSentByName?: string;
  finalQuoteNotes?: string;
  quoteItems?: ProviderQuoteLineItem[];
  schedulePlan?: ProviderScheduleStep[];
  createdAt: string;
  updatedAt: string;
}

export interface ProviderProfile {
  id: string;
  email: string;
  name: string;
  companyName: string;
  roleTitle: string;
  city: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
}

export type AuthSpace =
  | 'intranet'
  | 'accounting'
  | 'learner'
  | 'instructor'
  | 'provider'
  | 'superadmin';

export type UserAccountStatus = 'ACTIVE' | 'SUSPENDED';

export type OrganizationType = 'ENTREPRISE' | 'ADMINISTRATION' | 'ONG_ASSOCIATION';

export type NgoRoleCode =
  | 'NGO_COUNTRY_DIRECTOR'
  | 'NGO_PROJECT_MANAGER'
  | 'NGO_FINANCE_ADMIN'
  | 'NGO_MEAL'
  | 'NGO_FIELD_AGENT'
  | 'NGO_DONOR'
  | 'NGO_PARTNER'
  | 'NGO_BOARD'
  | 'NGO_AUDITOR'
  | 'NGO_VOLUNTEER';

export interface NgoTerminologyConfig {
  projectLabel: string;
  donorLabel: string;
  conventionLabel: string;
  beneficiaryLabel: string;
  partnerLabel: string;
  countryOfficeLabel: string;
  interventionZoneLabel: string;
}

export interface AuthSessionSummary {
  userId: string;
  space: AuthSpace;
  name: string;
  email: string;
  role: string;
  ngoRole?: NgoRoleCode;
  organizationId: string;
  organizationName: string;
  organizationType?: OrganizationType;
  assignedProjectIds?: string[];
  assignedDonorIds?: string[];
  assignedPartnerIds?: string[];
  subtitle?: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
}

export interface AccountDirectoryEntry {
  userId: string;
  space: AuthSpace;
  name: string;
  email: string;
  role: string;
  ngoRole?: NgoRoleCode;
  subtitle: string;
  organizationId: string;
  organizationName: string;
  organizationType?: OrganizationType;
  assignedProjectIds?: string[];
  assignedDonorIds?: string[];
  assignedPartnerIds?: string[];
  status?: UserAccountStatus;
  avatarUrl?: string;
  companyLogoUrl?: string;
}

export interface ManagedUserRecord {
  userId: string;
  space: AuthSpace;
  name: string;
  email: string;
  role: string;
  ngoRole?: NgoRoleCode;
  organizationId: string;
  organizationName: string;
  assignedProjectIds?: string[];
  assignedDonorIds?: string[];
  assignedPartnerIds?: string[];
  subtitle: string;
  city?: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
  status: UserAccountStatus;
  createdAt: string;
  lastLoginAt?: string;
  activeSessionsCount: number;
}

export interface PlatformAuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorSpace: AuthSpace;
  action: string;
  targetType:
    | 'USER'
    | 'SESSION'
    | 'SYSTEM'
    | 'AUTH'
    | 'COMMISSION'
    | 'NGO_PROJECT'
    | 'NGO_EXPENSE'
    | 'NGO_BENEFICIARY_PII'
    | 'NGO_COMPLAINT'
    | 'NGO_POLICY'
    | 'NGO_FX';
  targetId?: string;
  targetLabel?: string;
  details: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
}

export type CommissionBeneficiaryType = 'INSTRUCTOR' | 'PROVIDER';
export type CommissionRuleScope = 'GLOBAL' | 'CATEGORY' | 'USER';
export type CommissionStatus =
  | 'EN_ATTENTE'
  | 'VALIDEE'
  | 'PRELEVEE'
  | 'REVERSE_PARTENAIRE'
  | 'ANNULEE';
export type CommissionPayoutMethod =
  | 'VIREMENT'
  | 'MOBILE_MONEY'
  | 'RETENUE_FACTURE'
  | 'CHEQUE';

export interface CommissionRule {
  id: string;
  name: string;
  beneficiaryType: CommissionBeneficiaryType;
  scope: CommissionRuleScope;
  targetUserId?: string;
  targetUserName?: string;
  category?: string;
  ratePercent: number;
  fixedFeeFcfa: number;
  isActive: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface CommissionRecord {
  id: string;
  reference: string;
  beneficiaryType: CommissionBeneficiaryType;
  beneficiaryId: string;
  beneficiaryName: string;
  beneficiaryOrg: string;
  beneficiaryAvatarUrl?: string;
  beneficiaryLogoUrl?: string;
  sourceType: 'COURSE_ENROLLMENT' | 'PROVIDER_REQUEST' | 'MANUAL';
  sourceId: string;
  sourceTitle: string;
  clientOrLearnerName: string;
  category: string;
  grossAmountFcfa: number;
  appliedRatePercent: number;
  fixedFeeFcfa: number;
  commissionAmountFcfa: number;
  netPartnerAmountFcfa: number;
  ruleId?: string;
  ruleName?: string;
  status: CommissionStatus;
  payoutMethod?: CommissionPayoutMethod;
  payoutReference?: string;
  notes?: string;
  transactionDate: string;
  validatedAt?: string;
  collectedAt?: string;
  settledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommissionPartnerSummary {
  beneficiaryType: CommissionBeneficiaryType;
  beneficiaryId: string;
  beneficiaryName: string;
  beneficiaryOrg: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
  transactionsCount: number;
  grossTotalFcfa: number;
  commissionTotalFcfa: number;
  netPartnerTotalFcfa: number;
  pendingCommissionFcfa: number;
  collectedCommissionFcfa: number;
  effectiveRatePercent: number;
}

export interface CommissionOverviewPayload {
  kpis: {
    totalRecords: number;
    grossVolumeFcfa: number;
    totalCommissionFcfa: number;
    instructorCommissionFcfa: number;
    providerCommissionFcfa: number;
    pendingValidationFcfa: number;
    collectedOrSettledFcfa: number;
    netPartnerTotalFcfa: number;
    pendingCount: number;
    activeRulesCount: number;
  };
  chartByType: Array<{
    type: CommissionBeneficiaryType;
    label: string;
    grossFcfa: number;
    commissionFcfa: number;
    netPartnerFcfa: number;
    count: number;
  }>;
  partnerSummaries: CommissionPartnerSummary[];
  rules: CommissionRule[];
  records: CommissionRecord[];
  partners: {
    instructors: Array<{ id: string; name: string; subtitle: string; email: string; avatarUrl?: string }>;
    providers: Array<{ id: string; name: string; companyName: string; email: string; avatarUrl?: string; companyLogoUrl?: string }>;
  };
  categories: string[];
}

export interface SuperadminOverviewPayload {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    activeSessionsTotal: number;
    organizationsCount: number;
  };
  usersBySpace: Array<{
    space: AuthSpace;
    label: string;
    total: number;
    active: number;
    suspended: number;
    sessions: number;
  }>;
  users: ManagedUserRecord[];
  auditLogs: PlatformAuditLog[];
}

export type TaskStatus = 'A_FAIRE' | 'EN_COURS' | 'EN_REVISION' | 'TERMINE';
export type TaskPriority = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
export type TaskCategory =
  | 'CRM'
  | 'EVENEMENT'
  | 'FORMATION'
  | 'COMPTABILITE'
  | 'PRESTATION'
  | 'ADMINISTRATION'
  | 'PERSONNEL';

export interface TaskChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface TaskComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  content: string;
  createdAt: string;
}

export interface PlatformTask {
  id: string;
  code: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  ownerUserId: string;
  ownerName: string;
  assigneeUserId: string;
  assigneeName: string;
  assigneeAvatarUrl?: string;
  organizationId: string;
  space: AuthSpace;
  startDate?: string;
  dueDate?: string;
  startHour?: number;
  estimatedHours?: number;
  tags: string[];
  checklist: TaskChecklistItem[];
  comments: TaskComment[];
  linkedRecordLabel?: string;
  syncToPlanning: boolean;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface TaskAssigneeOption {
  userId: string;
  name: string;
  role: string;
  space: AuthSpace;
  organizationId: string;
  avatarUrl?: string;
}

export interface TasksOverviewPayload {
  tasks: PlatformTask[];
  assignableUsers: TaskAssigneeOption[];
  stats: {
    total: number;
    todo: number;
    inProgress: number;
    inReview: number;
    done: number;
    overdue: number;
    urgent: number;
    completionRate: number;
  };
}

export type PlanningEntryType =
  | 'REUNION'
  | 'RENDEZ_VOUS'
  | 'EVENEMENT'
  | 'FORMATION'
  | 'PRESTATION'
  | 'BLOC_TEMPS'
  | 'ECHEANCE';

export type PlanningEntryStatus =
  | 'PLANIFIE'
  | 'CONFIRME'
  | 'EN_COURS'
  | 'TERMINE'
  | 'ANNULE';

export interface PlanningEntry {
  id: string;
  ownerUserId: string;
  ownerName: string;
  participantUserIds: string[];
  participantNames: string[];
  organizationId: string;
  space: AuthSpace;
  title: string;
  description: string;
  type: PlanningEntryType;
  status: PlanningEntryStatus;
  date: string;
  startHour: number;
  durationHours: number;
  location: string;
  linkedTaskId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanningOverviewPayload {
  entries: PlanningEntry[];
  syncedTasks: PlatformTask[];
  syncedEvents: EventRecord[];
  syncedTrainings: TrainingProgram[];
  syncedProviderRequests: ProviderServiceRequest[];
  teamMembers: TaskAssigneeOption[];
}

export type SharedAvailabilityPermissionScope =
  | 'FULL_ORG'
  | 'TEAM_MANAGER'
  | 'COLLEAGUE_MASKED'
  | 'SELF_ONLY';

export interface SharedColleagueProfile {
  userId: string;
  name: string;
  jobTitle: string;
  department: string;
  site: string;
  avatarUrl?: string;
  isSelf: boolean;
}

export interface SharedUnavailabilityBlock {
  id: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  department: string;
  site: string;
  startDate: string;
  endDate: string;
  halfDay: 'FULL' | 'MORNING' | 'AFTERNOON';
  status: LeaveRequestStatus;
  statusLabel: string;
  displayLabel: string;
  leaveType?: LeaveTypeCode;
  reason?: string;
  masked: boolean;
  isSelf: boolean;
}

export interface SharedAvailabilityPayload {
  permissionScope: SharedAvailabilityPermissionScope;
  permissionTitle: string;
  permissionDescription: string;
  canViewLeaveReasons: boolean;
  canViewPendingLeaves: boolean;
  colleagues: SharedColleagueProfile[];
  unavailabilities: SharedUnavailabilityBlock[];
  holidays: SenegalHoliday[];
}

// --- Cahier des Charges Modules ---

// 1. RH, Congés, Pointage & Dossier Personnel (EF-030 à EF-044)
export type LeaveTypeCode =
  | 'ANNUEL'
  | 'MALADIE'
  | 'MATERNITE_PATERNITE'
  | 'MARIAGE'
  | 'DECES'
  | 'SANS_SOLDE'
  | 'RECUPERATION'
  | 'MISSION';

export type LeaveRequestStatus = 'EN_ATTENTE' | 'APPROUVE_N1' | 'APPROUVE' | 'REJETE' | 'ANNULE';

export interface SenegalHoliday {
  id: string;
  date: string;
  label: string;
  category: 'NATIONAL' | 'RELIGIEUX' | 'FERMETURE';
  isMobile: boolean;
}

export interface LeaveTypeRule {
  code: LeaveTypeCode;
  label: string;
  annualAllowanceDays: number;
  monthlyAccrualDays: number;
  carryoverMaxDays: number;
  requiresJustification: boolean;
  noticeDays: number;
  paid: boolean;
}

export interface LeaveBalanceRecord {
  userId: string;
  leaveType: LeaveTypeCode;
  acquiredDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

export interface LeaveRequestRecord {
  id: string;
  reference: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  organizationId: string;
  department: string;
  site: string;
  leaveType: LeaveTypeCode;
  startDate: string;
  endDate: string;
  halfDay: 'FULL' | 'MORNING' | 'AFTERNOON';
  workingDays: number;
  reason: string;
  attachmentLabel?: string;
  status: LeaveRequestStatus;
  currentApproverName: string;
  decisionNote?: string;
  decidedByName?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface AttendanceEntry {
  id: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  organizationId: string;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  site: string;
  mode: 'DECLARATIF' | 'QR_SITE' | 'BADGEUSE';
  overtimeHours: number;
  status: 'PRESENT' | 'RETARD' | 'ABSENCE_JUSTIFIEE' | 'TELETRAVAIL';
  note?: string;
  qrCheckpointId?: string;
  qrCheckpointCode?: string;
  verifiedViaQr?: boolean;
}

export interface AttendanceQrCheckpoint {
  id: string;
  code: string;
  label: string;
  siteName: string;
  organizationId: string;
  organizationName: string;
  tokenVersion: number;
  active: boolean;
  signedToken: string;
  todayCheckInsCount: number;
  createdByName: string;
  createdAt: string;
  rotatedAt?: string;
}

export interface AttendanceQrPortalResolvePayload {
  valid: boolean;
  error?: string;
  checkpoint?: {
    id: string;
    code: string;
    label: string;
    siteName: string;
    organizationId: string;
    organizationName: string;
    tokenVersion: number;
    active: boolean;
  };
  employee?: {
    userId: string;
    name: string;
    email: string;
    role: string;
    space: AuthSpace;
    organizationId: string;
    organizationName: string;
    matricule?: string;
    jobTitle?: string;
    department?: string;
    avatarUrl?: string;
  };
  sameOrganization?: boolean;
  activeShift?: AttendanceEntry | null;
  recentEntries?: AttendanceEntry[];
}

export interface EmployeeHrProfile {
  userId: string;
  matricule: string;
  name: string;
  email: string;
  phone: string;
  organizationId: string;
  department: string;
  service: string;
  site: string;
  jobTitle: string;
  managerName: string;
  contractType: 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE' | 'BENEVOLE' | 'CONSULTANT';
  hireDate: string;
  contractEndDate?: string;
  probationEndDate?: string;
  medicalVisitDate?: string;
  idExpiryDate?: string;
  workCycle: 'FIXE_08_17' | 'ROTATION_EQUIPE' | 'HYBRIDE';
  seniorityYears: number;
  avatarUrl?: string;
  cv?: EmployeeCvInfo;
}

export interface HrAttestationRecord {
  id: string;
  reference: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  type: 'TRAVAIL' | 'CONGE' | 'SALAIRE' | 'STAGE';
  issuedAt: string;
  verificationCode: string;
  signedBy: string;
}

export interface HrAlertItem {
  id: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string;
  category: 'FIN_ESSAI' | 'FIN_CDD' | 'VISITE_MEDICALE' | 'EXPIRATION_CNI';
  dueDate: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  message: string;
}

export interface HrOverviewPayload {
  profiles: EmployeeHrProfile[];
  ownProfile: EmployeeHrProfile | null;
  leaveRules: LeaveTypeRule[];
  holidays: SenegalHoliday[];
  balances: LeaveBalanceRecord[];
  leaveRequests: LeaveRequestRecord[];
  attendance: AttendanceEntry[];
  attestations: HrAttestationRecord[];
  alerts: HrAlertItem[];
  qrCheckpoints: AttendanceQrCheckpoint[];
  canManageTeam: boolean;
  stats: {
    headcount: number;
    pendingLeaves: number;
    approvedDaysThisMonth: number;
    presentToday: number;
    alertsCount: number;
  };
}

// 2. Demandes & Circuits de Validation (EF-090 à EF-099, EF-011)
export type WorkflowCategory =
  | 'CONGE'
  | 'ATTESTATION'
  | 'AVANCE_SALAIRE'
  | 'MATERIEL'
  | 'ORDRE_MISSION'
  | 'NOTE_FRAIS'
  | 'FORMATION'
  | 'DEMANDE_LIBRE';

export type WorkflowStatus =
  | 'EN_ATTENTE'
  | 'COMPLEMENT_REQUIS'
  | 'APPROUVEE'
  | 'REJETEE'
  | 'ANNULEE';

export interface DynamicFormField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'textarea';
  required: boolean;
  options?: string[];
}

export interface DynamicFormTemplate {
  id: string;
  code: string;
  category: WorkflowCategory;
  title: string;
  description: string;
  version: number;
  fields: DynamicFormField[];
  approvalSteps: string[];
  slaHours: number;
  active: boolean;
}

export interface WorkflowHistoryStep {
  id: string;
  stepLabel: string;
  actorId: string;
  actorName: string;
  action: 'SOUMIS' | 'APPROUVE' | 'REJETE' | 'COMPLEMENT' | 'DELEGUE' | 'RELANCE';
  comment: string;
  timestamp: string;
}

export interface WorkflowComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  visibility: 'PUBLIC' | 'INTERNE_VALIDEURS';
  content: string;
  createdAt: string;
}

export interface WorkflowInstanceRecord {
  id: string;
  reference: string;
  templateId: string;
  templateVersion: number;
  category: WorkflowCategory;
  title: string;
  requesterId: string;
  requesterName: string;
  requesterAvatarUrl?: string;
  organizationId: string;
  space: AuthSpace;
  department: string;
  amountFcfa?: number;
  formValues: Record<string, string>;
  steps: string[];
  currentStepIndex: number;
  currentApproverRole: string;
  status: WorkflowStatus;
  slaDeadlineAt: string;
  verificationQrCode?: string;
  history: WorkflowHistoryStep[];
  comments: WorkflowComment[];
  createdAt: string;
  updatedAt: string;
}

export interface DelegationRecord {
  id: string;
  delegatorUserId: string;
  delegatorName: string;
  delegateUserId: string;
  delegateName: string;
  organizationId: string;
  startDate: string;
  endDate: string;
  scope: string;
  active: boolean;
}

export interface WorkflowsOverviewPayload {
  templates: DynamicFormTemplate[];
  requests: WorkflowInstanceRecord[];
  inboxRequests: WorkflowInstanceRecord[];
  delegations: DelegationRecord[];
  canConfigure: boolean;
  canApprove: boolean;
  stats: {
    myPending: number;
    toApproveCount: number;
    approvedCount: number;
    avgTurnaroundHours: number;
  };
}

// 3. GED & Documents (EF-110 à EF-119, EF-024)
export type DocumentClassification = 'PUBLIC' | 'INTERNE' | 'CONFIDENTIEL' | 'SECRET';

export interface GedFolder {
  id: string;
  name: string;
  department: string;
  organizationId: string;
  classification: DocumentClassification;
  retentionYears: number;
}

export interface GedDocumentVersion {
  version: number;
  uploadedBy: string;
  uploadedAt: string;
  changeNote: string;
  sizeKb: number;
  fileName?: string;
  mimeType?: string;
  hasFileContent?: boolean;
}

export interface GedShareLink {
  id: string;
  token: string;
  expiresAt: string;
  hasPassword: boolean;
  accessCount: number;
}

export interface GedDocumentRecord {
  id: string;
  reference: string;
  folderId: string;
  title: string;
  category: 'BULLETIN_PAIE' | 'CONTRAT' | 'ATTESTATION' | 'PROCEDURE' | 'SUPPORT_COURS' | 'FACTURE_PIECE' | 'GOUVERNANCE';
  fileName?: string;
  fileExtension?: string;
  mimeType: string;
  sizeKb: number;
  hasFileContent?: boolean;
  organizationId: string;
  ownerUserId: string;
  ownerName: string;
  targetUserId?: string;
  classification: DocumentClassification;
  currentVersion: number;
  versions: GedDocumentVersion[];
  tags: string[];
  checkedOutBy?: string;
  signedByName?: string;
  signedAt?: string;
  requiresAcknowledgement: boolean;
  acknowledgedByIds: string[];
  shareLinks: GedShareLink[];
  retentionUntil: string;
  updatedAt: string;
  projectId?: string;
  expenseId?: string;
  donorShared?: boolean;
  isSupportingDoc?: boolean;
}

export interface GedOverviewPayload {
  folders: GedFolder[];
  documents: GedDocumentRecord[];
  canManageGed: boolean;
  stats: {
    totalDocs: number;
    pendingAcknowledgements: number;
    signedDocs: number;
    totalSizeMb: number;
  };
}

// 4. Notes de service, Sondages & Annuaire (EF-050 à EF-061, EF-026)
export type OfficialMemoImportance = 'INFORMATION' | 'IMPORTANT' | 'URGENT';
export type OfficialMemoStatus = 'BROUILLON' | 'RELECTURE' | 'PUBLIEE' | 'ARCHIVEE';

export interface OfficialMemoRecord {
  id: string;
  reference: string;
  title: string;
  summary: string;
  body: string;
  importance: OfficialMemoImportance;
  status: OfficialMemoStatus;
  pinned: boolean;
  requiresAck: boolean;
  audienceLabel: string;
  organizationId: string;
  targetProjectId?: string;
  targetCountryOffice?: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  authorRole: string;
  publishedAt: string;
  expiresAt?: string;
  readByUserIds: string[];
  targetAudienceCount: number;
  lastReminderAt?: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface InternalPollRecord {
  id: string;
  question: string;
  description: string;
  anonymous: boolean;
  organizationId: string;
  createdByName: string;
  closesAt: string;
  options: PollOption[];
  votedUserIds: string[];
  status: 'OUVERT' | 'CLOTURE';
}

export interface DirectoryMemberRecord {
  userId: string;
  name: string;
  email: string;
  phone: string;
  space: AuthSpace;
  role: string;
  jobTitle: string;
  department: string;
  site: string;
  skills: string[];
  organizationId: string;
  organizationName: string;
  hidePersonalPhone: boolean;
  avatarUrl?: string;
  companyLogoUrl?: string;
}

export interface CommsOverviewPayload {
  memos: OfficialMemoRecord[];
  polls: InternalPollRecord[];
  directory: DirectoryMemberRecord[];
  canPublishMemo: boolean;
  stats: {
    publishedMemos: number;
    unreadRequiredMemos: number;
    openPolls: number;
    directoryCount: number;
  };
}

// 5. Notifications Intelligentes & Préférences (EF-130 à EF-137)
export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH_WEB';
export type NotificationPriority = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';

export interface NotificationItem {
  id: string;
  userId: string;
  organizationId: string;
  title: string;
  message: string;
  category: 'RH' | 'WORKFLOW' | 'NOTE_SERVICE' | 'PLANNING' | 'GED' | 'SYSTEME';
  priority: NotificationPriority;
  channelsSent: NotificationChannel[];
  targetSection?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushWebEnabled: boolean;
  dailyDigest: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
}

export interface NotificationsOverviewPayload {
  notifications: NotificationItem[];
  unreadCount: number;
  preferences: NotificationPreferences;
  deliveryStats: {
    sent24h: number;
    deliveryRatePct: number;
    smsQuotaUsed: number;
    smsQuotaLimit: number;
  };
}

// 6. Administration Organisation, Structure & Marque Blanche (EF-009 à EF-013, EF-170 à EF-177)
export interface OrgUnitNode {
  id: string;
  name: string;
  type: 'DIRECTION' | 'DEPARTEMENT' | 'SERVICE' | 'EQUIPE';
  parentId?: string;
  leadName: string;
  site: string;
  headcount: number;
}

export interface OrgSite {
  id: string;
  name: string;
  city: string;
  address: string;
  agentCount: number;
}

export interface OrgThemeConfig {
  organizationId: string;
  organizationType?: OrganizationType;
  displayName: string;
  logoUrl?: string;
  primaryColor: string;
  accentColor: string;
  memberLabel: 'Collaborateur' | 'Agent';
  unitLabel: 'Direction' | 'Département';
  ngoTerminology?: NgoTerminologyConfig;
  locale: 'fr-SN' | 'en-US';
  timezone: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  enabledModules: string[];
}

export interface OrgApiToken {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string;
  revoked: boolean;
}

export interface OrgWebhook {
  id: string;
  url: string;
  events: string[];
  hmacSecretMasked: string;
  active: boolean;
  lastDeliveryStatus: 'OK' | 'PENDING';
}

export interface OrgBackupSnapshot {
  id: string;
  createdAt: string;
  sizeMb: number;
  type: 'QUOTIDIENNE_AUTO' | 'MANUELLE';
  status: 'VERIFIEE' | 'EN_COURS';
}

export interface OrgAdminOverviewPayload {
  theme: OrgThemeConfig;
  units: OrgUnitNode[];
  sites: OrgSite[];
  tokens: OrgApiToken[];
  webhooks: OrgWebhook[];
  backups: OrgBackupSnapshot[];
  canEditAdmin: boolean;
}

// 7. Courrier Institutionnel, Visiteurs & Ressources Partagées (EF-077, §4.15)
export type InstitutionalMailDirection = 'ARRIVEE' | 'DEPART';

export interface InstitutionalMailRecord {
  id: string;
  reference: string;
  direction: InstitutionalMailDirection;
  subject: string;
  correspondent: string;
  confidentiality: DocumentClassification;
  imputedToName: string;
  department: string;
  dueDate: string;
  status: 'ENREGISTRE' | 'IMPUTE' | 'EN_TRAITEMENT' | 'TRAITE' | 'ARCHIVE';
  createdAt: string;
}

export interface VisitorLogRecord {
  id: string;
  visitorName: string;
  organization: string;
  idDocumentNumber: string;
  hostName: string;
  site: string;
  purpose: string;
  badgeCode: string;
  checkInAt: string;
  checkOutAt?: string;
  status: 'SUR_SITE' | 'SORTI';
}

export interface SharedResourceBooking {
  id: string;
  resourceName: string;
  resourceType: 'SALLE' | 'VEHICULE' | 'MATERIEL_AV';
  site: string;
  date: string;
  startHour: number;
  endHour: number;
  bookedByUserId: string;
  bookedByName: string;
  purpose: string;
  status: 'CONFIRME' | 'EN_ATTENTE';
}

export interface OperationsOverviewPayload {
  mail: InstitutionalMailRecord[];
  visitors: VisitorLogRecord[];
  bookings: SharedResourceBooking[];
  resourcesCatalog: Array<{ name: string; type: 'SALLE' | 'VEHICULE' | 'MATERIEL_AV'; site: string; capacity: string }>;
  stats: {
    openMailCount: number;
    visitorsOnSite: number;
    bookingsToday: number;
  };
}

// 8. Back-Office Superadmin : Multi-Tenants, Facturation FCFA & Support (EF-190 à EF-197)
export type TenantPlanTier = 'STANDARD' | 'PREMIUM' | 'SOUVERAIN';
export type TenantStatus = 'ACTIF' | 'ESSAI_30J' | 'SUSPENDU_IMPAYE';

export interface TenantRecord {
  id: string;
  name: string;
  organizationType?: OrganizationType;
  logoUrl?: string;
  subdomain: string;
  customDomain?: string;
  plan: TenantPlanTier;
  status: TenantStatus;
  adminEmail: string;
  userCount: number;
  userQuota: number;
  storageUsedGb: number;
  storageQuotaGb: number;
  monthlyFeeFcfa: number;
  enabledModules: string[];
  featureFlags: string[];
  createdAt: string;
}

export interface TenantInvoiceRecord {
  id: string;
  invoiceNumber: string;
  tenantId: string;
  tenantName: string;
  periodLabel: string;
  amountFcfa: number;
  paymentMethod: 'WAVE' | 'ORANGE_MONEY' | 'CARTE' | 'VIREMENT';
  status: 'PAYEE' | 'EN_ATTENTE' | 'EN_RETARD';
  issuedAt: string;
  paidAt?: string;
}

export interface SupportTicketRecord {
  id: string;
  reference: string;
  tenantId: string;
  tenantName: string;
  requesterName: string;
  subject: string;
  severity: 'P1_CRITIQUE' | 'P2_MAJEUR' | 'P3_STANDARD';
  status: 'OUVERT' | 'EN_COURS' | 'RESOLU';
  slaTarget: string;
  createdAt: string;
}

export interface ServiceHealthMetric {
  service: string;
  status: 'OPERATIONNEL' | 'DEGRADE';
  uptimePct: number;
  latencyMs: number;
}

export interface SuperadminTenantsPayload {
  tenants: TenantRecord[];
  invoices: TenantInvoiceRecord[];
  tickets: SupportTicketRecord[];
  servicesHealth: ServiceHealthMetric[];
  kpis: {
    totalTenants: number;
    activeTenants: number;
    trialTenants: number;
    mrrFcfa: number;
    arrFcfa: number;
    churnPct: number;
    openTickets: number;
  };
}

// 9. Chaîne des Ordres de Mission & Frais de Déplacement (Secteur Public / Sénégal)
export type MissionZone =
  | 'DAKAR_PERIPHERIE'
  | 'SENEGAL_INTERIEUR'
  | 'UEMOA_AFRIQUE'
  | 'HORS_AFRIQUE';

export type MissionAgentCategory =
  | 'CAT_A_HAUTE_DIRECTION'
  | 'CAT_B_CADRE'
  | 'CAT_C_EXECUTION';

export type MissionTransportMode =
  | 'VEHICULE_ADMIN'
  | 'TRANSPORT_PUBLIC'
  | 'AVION'
  | 'VEHICULE_PERSONNEL';

export type MissionStatus =
  | 'BROUILLON'
  | 'SOUMIS_N1'
  | 'VISA_DAGE'
  | 'APPROUVE_SG'
  | 'EN_MISSION'
  | 'RAPPORT_DEPOSE'
  | 'CLOTURE'
  | 'REJETE';

export interface MissionPerDiemTariff {
  zone: MissionZone;
  zoneLabel: string;
  category: MissionAgentCategory;
  categoryLabel: string;
  dailyRateFcfa: number;
  lodgingCeilingFcfa: number;
}

export interface MissionExpenseLine {
  id: string;
  category: 'PER_DIEM' | 'HEBERGEMENT' | 'CARBURANT_PEAGE' | 'BILLET_TRANSPORT' | 'DIVERS';
  label: string;
  estimatedFcfa: number;
  actualFcfa?: number;
  receiptRef?: string;
}

export interface MissionApprovalStep {
  id: string;
  stepLabel: string;
  actorName: string;
  action: 'CREATION' | 'SOUMIS' | 'VISA_N1' | 'VISA_DAGE' | 'SIGNATURE_SG' | 'RAPPORT' | 'CLOTURE' | 'REJET';
  note?: string;
  timestamp: string;
}

export interface MissionOrderRecord {
  id: string;
  reference: string;
  agentUserId: string;
  agentName: string;
  agentAvatarUrl?: string;
  agentJobTitle: string;
  agentCategory: MissionAgentCategory;
  department: string;
  organizationId: string;
  title: string;
  destination: string;
  zone: MissionZone;
  departureDate: string;
  returnDate: string;
  daysCount: number;
  transportMode: MissionTransportMode;
  vehicleName?: string;
  bookingId?: string;
  perDiemDailyFcfa: number;
  perDiemTotalFcfa: number;
  lodgingEstimateFcfa: number;
  transportEstimateFcfa: number;
  totalEstimatedFcfa: number;
  advanceRequestedPct: 0 | 50 | 80 | 100;
  advancePaidFcfa: number;
  actualSpentFcfa?: number;
  balanceToSettleFcfa?: number;
  expenseLines: MissionExpenseLine[];
  status: MissionStatus;
  currentApproverRole: string;
  approvalTrail: MissionApprovalStep[];
  missionReportSummary?: string;
  missionReportSubmittedAt?: string;
  verificationQrCode: string;
  createdAt: string;
  projectId?: string;
  donorId?: string;
  budgetLineId?: string;
}

export interface MissionDestinationCity {
  id: string;
  city: string;
  regionOrCountry: string;
  zone: MissionZone;
  distanceFromDakarKm: number;
  tollRoundTripFcfa: number;
  flightEstimateFcfa?: number;
  publicTransitRoundTripFcfa?: number;
}

export interface MissionCalculationBreakdown {
  cityId?: string;
  cityName: string;
  regionOrCountry: string;
  zone: MissionZone;
  zoneLabel: string;
  category: MissionAgentCategory;
  categoryLabel: string;
  daysCount: number;
  nightsCount: number;
  distanceRoundTripKm: number;
  dailyPerDiemRateFcfa: number;
  effectiveDailyPerDiemFcfa: number;
  perDiemTotalFcfa: number;
  lodgingCeilingPerNightFcfa: number;
  lodgingTotalFcfa: number;
  transportAllowanceFcfa: number;
  tollFcfa: number;
  totalTransportFcfa: number;
  totalEstimatedFcfa: number;
  advanceRequestedPct: 0 | 50 | 80 | 100;
  advanceAmountFcfa: number;
  balanceAfterMissionFcfa: number;
  lodgingCoveredByHost: boolean;
  mealsCoveredByHost: boolean;
  legalReference: string;
}

export interface MissionOverviewPayload {
  missions: MissionOrderRecord[];
  tariffs: MissionPerDiemTariff[];
  destinationCities: MissionDestinationCity[];
  vehiclesCatalog: Array<{ name: string; site: string; capacity: string }>;
  canValidateN1: boolean;
  canValidateDage: boolean;
  canApproveSg: boolean;
  hasPendingReportBlock: boolean;
  blockingMissionRef?: string;
  stats: {
    total: number;
    inApproval: number;
    activeMissions: number;
    awaitingReport: number;
    totalCommittedFcfa: number;
    totalAdvancePaidFcfa: number;
  };
}

// 10. Organisation des Cours Formateurs & Demandes de Formation Temps Réel
export type CourseSessionStatus =
  | 'PLANIFIEE'
  | 'CONFIRMEE'
  | 'EN_COURS'
  | 'TERMINEE'
  | 'REPORTEE'
  | 'ANNULEE';

export interface CourseSessionChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface CourseOrganizationSession {
  id: string;
  courseId: string;
  courseTitle: string;
  instructorId: string;
  instructorName: string;
  cohortName: string;
  chapterId?: string;
  chapterTitle?: string;
  modality: TrainingModality;
  sessionDate: string;
  startTime: string;
  endTime: string;
  locationOrLink: string;
  maxSeats: number;
  enrolledCount: number;
  status: CourseSessionStatus;
  linkedRequestId?: string;
  notes?: string;
  checklist: CourseSessionChecklistItem[];
  createdAt: string;
  updatedAt: string;
}

export type TrainingRequestStage =
  | 'RECUE_RESPONSABLE_FORMATION'
  | 'NOUVELLE_DEMANDE'
  | 'ANALYSE_BESOIN'
  | 'DEVIS_ENVOYE'
  | 'DEVIS_FINAL_CLIENT'
  | 'VALIDEE_PLANIFIEE'
  | 'EN_COURS'
  | 'TERMINEE'
  | 'REFUSEE';

export interface TrainingQuoteLineItem {
  id: string;
  label: string;
  details?: string;
  quantity: number;
  unitPriceFcfa: number;
  totalFcfa: number;
}

export interface TrainingRequestMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  content: string;
  createdAt: string;
}

export interface TrainingRequestHistoryEvent {
  id: string;
  actorName: string;
  action: string;
  stage: TrainingRequestStage;
  timestamp: string;
}

export interface TrainingRequestRecord {
  id: string;
  reference: string;
  source?: 'VITRINE_CLIENT' | 'INTERNAL';
  title: string;
  category: string;
  courseId?: string;
  courseTitle?: string;
  instructorId?: string;
  instructorName?: string;
  instructorAvatarUrl?: string;
  requesterUserId: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone?: string;
  requesterSpace: AuthSpace;
  organizationName: string;
  modality: TrainingModality;
  participantsCount: number;
  desiredStartDate: string;
  durationHours: number;
  locationOrCity: string;
  objectives: string;
  budgetEstimatedFcfa: number;
  quotedAmountFcfa?: number;
  quoteNumber?: string;
  quoteItems?: TrainingQuoteLineItem[];
  trainerTotalFcfa?: number;
  commissionRatePercent?: number;
  commissionAmountFcfa?: number;
  finalClientTotalFcfa?: number;
  finalQuoteNumber?: string;
  finalQuoteSentAt?: string;
  finalQuoteSentByName?: string;
  finalQuoteNotes?: string;
  forwardedToInstructorAt?: string;
  forwardedByName?: string;
  managerInstruction?: string;
  conventionNumber?: string;
  priority: 'NORMALE' | 'HAUTE' | 'URGENTE';
  stage: TrainingRequestStage;
  scheduledSessionId?: string;
  canManage?: boolean;
  messages: TrainingRequestMessage[];
  history: TrainingRequestHistoryEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface TrainingRequestsOverviewPayload {
  requests: TrainingRequestRecord[];
  instructorsCatalog: Array<{ id: string; name: string; specialty: string; city: string; avatarUrl?: string }>;
  kpis: {
    total: number;
    newCount: number;
    inProgressCount: number;
    validatedOrRunningCount: number;
    completedCount: number;
    totalVolumeFcfa: number;
    conversionRatePct: number;
  };
}

// 11. Outil de Rédaction de Rapports de Mission & Rapports de Travail
export type WorkReportType =
  | 'RAPPORT_MISSION'
  | 'RAPPORT_TRAVAIL_HEBDO'
  | 'RAPPORT_TRAVAIL_MENSUEL'
  | 'RAPPORT_PROJET'
  | 'RAPPORT_DIRECTION';

export type WorkReportStatus =
  | 'BROUILLON'
  | 'SOUMIS'
  | 'REVISION_DEMANDEE'
  | 'VALIDE'
  | 'ARCHIVE';

export type WorkReportAudienceRole = 'EMPLOYEE' | 'MANAGER' | 'DIRECTION' | 'ALL';

export interface WorkReportKpiItem {
  id: string;
  label: string;
  targetValue: string;
  actualValue: string;
  unit?: string;
  status: 'ATTEINT' | 'EN_COURS' | 'ECART';
}

export interface WorkReportActionItem {
  id: string;
  action: string;
  owner: string;
  deadline: string;
  priority: 'NORMALE' | 'HAUTE' | 'URGENTE';
  status: 'A_LANCER' | 'EN_COURS' | 'FAIT';
}

export interface WorkReportReviewStep {
  id: string;
  stepLabel: string;
  actorName: string;
  actorRole: string;
  action: 'CREATION' | 'MISE_A_JOUR' | 'SOUMIS' | 'REVISION' | 'VALIDATION' | 'ARCHIVE';
  note?: string;
  timestamp: string;
}

export interface WorkReportTemplate {
  id: string;
  code: string;
  type: WorkReportType;
  title: string;
  targetRoles: WorkReportAudienceRole[];
  defaultObjective: string;
  contextPrompts: string[];
  achievementPrompts: string[];
  riskPrompts: string[];
  recommendationPrompts: string[];
  suggestedKpis: Array<{ label: string; targetValue: string; unit?: string }>;
}

export interface WorkReportRecord {
  id: string;
  reference: string;
  type: WorkReportType;
  status: WorkReportStatus;
  title: string;
  authorUserId: string;
  authorName: string;
  authorAvatarUrl?: string;
  authorJobTitle: string;
  authorRole: string;
  department: string;
  organizationId: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  location?: string;
  linkedMissionId?: string;
  linkedMissionRef?: string;
  linkedTaskCodes: string[];
  executiveSummary: string;
  contextAndObjectives: string;
  activitiesAndDeliverables: string;
  difficultiesAndRisks: string;
  recommendationsAndNextSteps: string;
  kpis: WorkReportKpiItem[];
  actionPlan: WorkReportActionItem[];
  attachmentsNote?: string;
  reviewerName?: string;
  reviewNote?: string;
  completenessPct: number;
  wordCount: number;
  reviewTrail: WorkReportReviewStep[];
  submittedAt?: string;
  validatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkReportMissionOption {
  id: string;
  reference: string;
  title: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  daysCount: number;
  agentName: string;
  department: string;
  totalEstimatedFcfa: number;
  actualSpentFcfa?: number;
  status: MissionStatus;
}

export interface WorkReportTaskOption {
  id: string;
  code: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  dueDate?: string;
  assigneeName: string;
  linkedRecordLabel?: string;
}

export interface WorkReportsOverviewPayload {
  reports: WorkReportRecord[];
  templates: WorkReportTemplate[];
  missionsCatalog: WorkReportMissionOption[];
  tasksCatalog: WorkReportTaskOption[];
  canReviewReports: boolean;
  canFinalValidate: boolean;
  actorRoleGroup: 'DIRECTION' | 'MANAGER' | 'EMPLOYEE';
  stats: {
    total: number;
    drafts: number;
    submitted: number;
    revisionRequested: number;
    validated: number;
    missionReportsCount: number;
    workReportsCount: number;
  };
}

// 12. Module Communication & Collaboration Teams (Messagerie, Visio, Partage & Coédition)
export type TeamsConversationKind =
  | 'CHANNEL'
  | 'PROJECT'
  | 'FORMATION'
  | 'ONBOARDING'
  | 'GROUP'
  | 'DM';

export type TeamsPresenceStatus = 'ONLINE' | 'IN_MEETING' | 'BUSY' | 'OFFLINE';

export interface TeamsParticipantSummary {
  userId: string;
  name: string;
  email: string;
  role: string;
  space: AuthSpace;
  title: string;
  organizationName: string;
  avatarUrl?: string;
  presence: TeamsPresenceStatus;
}

export interface TeamsConversationRecord {
  id: string;
  kind: TeamsConversationKind;
  name: string;
  slug: string;
  topic?: string;
  organizationId: string;
  isPrivate: boolean;
  memberIds: string[];
  createdByUserId: string;
  createdByName: string;
  linkedCourseTitle?: string;
  linkedProjectCode?: string;
  unreadCount?: number;
  lastMessageAt?: string;
}

export interface TeamsMessageAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface TeamsMessageReaction {
  emoji: string;
  userIds: string[];
}

export interface TeamsMessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderAvatarUrl?: string;
  content: string;
  replyToId?: string;
  replyToPreview?: string;
  attachment?: TeamsMessageAttachment;
  linkedDocId?: string;
  linkedDocTitle?: string;
  reactions: TeamsMessageReaction[];
  createdAt: string;
}

export type TeamsMeetingMode = 'AUDIO' | 'VIDEO' | 'COURS_DISTANT' | 'REUNION_PROJET';
export type TeamsMeetingStatus = 'PLANIFIEE' | 'EN_COURS' | 'TERMINEE';

export interface TeamsMeetingRecording {
  id: string;
  meetingId: string;
  conversationId: string;
  title: string;
  durationSeconds: number;
  recordedByName: string;
  sizeBytes: number;
  mimeType: string;
  dataUrl?: string;
  createdAt: string;
}

export interface TeamsMeetingRecord {
  id: string;
  conversationId: string;
  conversationName: string;
  title: string;
  mode: TeamsMeetingMode;
  status: TeamsMeetingStatus;
  hostUserId: string;
  hostName: string;
  scheduledAt: string;
  startedAt?: string;
  endedAt?: string;
  activeParticipantIds: string[];
  activeParticipantNames: string[];
  screenSharingUserId?: string;
  screenSharingUserName?: string;
  isRecording: boolean;
  recordingStartedBy?: string;
  recordings: TeamsMeetingRecording[];
  notesSummary?: string;
}

export type TeamsDocCategory = 'COMPTE_RENDU' | 'PROJET' | 'COURS_SUPPORT' | 'DEVOIR_GROUPE' | 'ONBOARDING';
export type TeamsHomeworkStatus = 'BROUILLON' | 'RENDU' | 'CORRIGE';

export interface TeamsCollabDocVersion {
  id: string;
  editorName: string;
  summary: string;
  contentSnapshot: string;
  savedAt: string;
}

export interface TeamsCollabDoc {
  id: string;
  conversationId: string;
  title: string;
  category: TeamsDocCategory;
  content: string;
  sourceFileName?: string;
  sourceMimeType?: string;
  sourceSizeBytes?: number;
  sourceDataUrl?: string;
  createdByUserId: string;
  createdByName: string;
  lastEditedByUserId: string;
  lastEditedByName: string;
  activeEditorNames: string[];
  homeworkStatus?: TeamsHomeworkStatus;
  homeworkGrade?: string;
  homeworkFeedback?: string;
  versions: TeamsCollabDocVersion[];
  createdAt: string;
  updatedAt: string;
}

export type TeamsFileCategory = 'DOCUMENT' | 'SUPPORT_COURS' | 'DEVOIR' | 'ENREGISTREMENT' | 'IMAGE';

export interface TeamsSharedFile {
  id: string;
  conversationId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  category: TeamsFileCategory;
  uploadedByUserId: string;
  uploadedByName: string;
  homeworkStatus?: TeamsHomeworkStatus;
  createdAt: string;
}

export interface TeamsWorkspacePayload {
  currentUser: TeamsParticipantSummary;
  conversations: TeamsConversationRecord[];
  messages: TeamsMessageRecord[];
  meetings: TeamsMeetingRecord[];
  collabDocs: TeamsCollabDoc[];
  sharedFiles: TeamsSharedFile[];
  directory: TeamsParticipantSummary[];
  stats: {
    conversationsCount: number;
    unreadTotal: number;
    liveMeetingsCount: number;
    collabDocsCount: number;
    sharedFilesCount: number;
    onlineUsersCount: number;
  };
}

// =========================================================================
// Marketing & Retargeting (Smart Audiences, Multi-channel, Automations)
// =========================================================================

export type MarketingChannel = 'WHATSAPP' | 'SMS' | 'EMAIL' | 'PUSH';

export type MarketingAudienceSource =
  | 'CRM_CONTACTS'
  | 'OPEN_QUOTES'
  | 'UNPAID_INVOICES'
  | 'TRAINING_REQUESTS'
  | 'EVENT_GUESTS'
  | 'MULTI_SOURCE';

export type MarketingRuleField =
  | 'CONTACT_TYPE'
  | 'PIPELINE_STAGE'
  | 'WHATSAPP_OPTIN'
  | 'SECTOR'
  | 'MIN_AMOUNT_FCFA'
  | 'INACTIVE_DAYS'
  | 'HAS_EMAIL'
  | 'HAS_PHONE';

export type MarketingRuleOperator = 'EQUALS' | 'NOT_EQUALS' | 'CONTAINS' | 'GTE' | 'IS_TRUE';

export interface MarketingAudienceRule {
  id: string;
  field: MarketingRuleField;
  operator: MarketingRuleOperator;
  value: string;
}

export interface MarketingAudienceMember {
  id: string;
  name: string;
  organizationName: string;
  email: string;
  phone: string;
  sourceLabel: string;
  pipelineStage?: string;
  sector?: string;
  pendingAmountFcfa: number;
  lastActivityDate: string;
  channelsAvailable: MarketingChannel[];
}

export interface MarketingSmartAudience {
  id: string;
  ownerUserId: string;
  organizationId: string;
  name: string;
  sourceScope: MarketingAudienceSource;
  matchMode: 'ALL' | 'ANY';
  rules: MarketingAudienceRule[];
  preferredChannels: MarketingChannel[];
  autoRefresh: boolean;
  matchedCount: number;
  reachableWhatsapp: number;
  reachableSms: number;
  reachableEmail: number;
  reachablePush: number;
  potentialValueFcfa: number;
  matchedTargets: MarketingAudienceMember[];
  createdAt: string;
  updatedAt: string;
}

export type MarketingCampaignObjective =
  | 'RETARGETING_DEVIS'
  | 'RECOUVREMENT_FACTURE'
  | 'ABANDON_INSCRIPTION'
  | 'REACTIVATION_CLIENT'
  | 'EVENEMENT_VIP'
  | 'PROMOTION_FORMATION';

export type MarketingCampaignStatus = 'BROUILLON' | 'PLANIFIEE' | 'ACTIVE' | 'EN_PAUSE' | 'TERMINEE';

export interface MarketingChannelContent {
  subject?: string;
  title?: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export interface MarketingCampaignRecord {
  id: string;
  ownerUserId: string;
  organizationId: string;
  name: string;
  objective: MarketingCampaignObjective;
  audienceId: string;
  audienceName: string;
  channels: MarketingChannel[];
  channelMessages: Partial<Record<MarketingChannel, MarketingChannelContent>>;
  status: MarketingCampaignStatus;
  scheduledAt?: string;
  targetCount: number;
  dispatchedCount: number;
  deliveredCount: number;
  openedOrClickedCount: number;
  convertedCount: number;
  revenueRecoveredFcfa: number;
  createdAt: string;
  lastDispatchedAt?: string;
}

export type MarketingTriggerEvent =
  | 'DEVIS_SANS_REPONSE'
  | 'FACTURE_IMPAYEE'
  | 'INSCRIPTION_FORMATION_INCOMPLETE'
  | 'CONTACT_INACTIF'
  | 'POST_EVENEMENT';

export type MarketingStepCondition = 'ALWAYS' | 'IF_NO_REPLY' | 'IF_NO_PAYMENT';

export interface MarketingAutomationStep {
  id: string;
  stepOrder: number;
  delayDays: number;
  channel: MarketingChannel;
  condition: MarketingStepCondition;
  subject?: string;
  messageTemplate: string;
  sentCount: number;
}

export interface MarketingAutomationWorkflow {
  id: string;
  ownerUserId: string;
  organizationId: string;
  name: string;
  triggerEvent: MarketingTriggerEvent;
  triggerDelayDays: number;
  audienceId?: string;
  audienceName?: string;
  status: 'ACTIVE' | 'EN_PAUSE' | 'BROUILLON';
  steps: MarketingAutomationStep[];
  enrolledCount: number;
  completedCount: number;
  conversionsCount: number;
  recoveredFcfa: number;
  lastTriggeredAt?: string;
  createdAt: string;
}

export type MarketingDispatchStatus =
  | 'EN_ATTENTE'
  | 'ENVOYE'
  | 'DELIVRE'
  | 'OUVERT'
  | 'CLIQUE'
  | 'CONVERTI'
  | 'ECHOUE';

export interface MarketingDispatchLog {
  id: string;
  ownerUserId: string;
  organizationId: string;
  campaignId?: string;
  campaignName?: string;
  automationId?: string;
  automationName?: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  channel: MarketingChannel;
  subject?: string;
  messageBody: string;
  status: MarketingDispatchStatus;
  amountRelatedFcfa: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingChannelMetric {
  channel: MarketingChannel;
  dispatched: number;
  delivered: number;
  engaged: number;
  converted: number;
  deliveryRate: number;
  conversionRate: number;
}

export interface MarketingOverviewPayload {
  audiences: MarketingSmartAudience[];
  campaigns: MarketingCampaignRecord[];
  automations: MarketingAutomationWorkflow[];
  dispatches: MarketingDispatchLog[];
  channelMetrics: MarketingChannelMetric[];
  summary: {
    totalReachableContacts: number;
    smartAudiencesCount: number;
    activeCampaignsCount: number;
    activeAutomationsCount: number;
    totalDispatched: number;
    conversionRate: number;
    recoverablePipelineFcfa: number;
    recoveredRevenueFcfa: number;
  };
}

// --- Provider <-> Event Organizer Real-Time Chat Types ---

export type ProviderChatPresence = 'ONLINE' | 'OFFLINE';

export interface ProviderChatContact {
  userId: string;
  space: AuthSpace;
  name: string;
  email: string;
  roleTitle: string;
  organizationName: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
  presence: ProviderChatPresence;
}

export interface ProviderChatQuoteRef {
  requestId?: string;
  quoteNumber?: string;
  offerTitle?: string;
  eventTitle?: string;
  eventDate?: string;
  amountFcfa?: number;
  stageLabel?: string;
}

export interface ProviderChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderSpace: AuthSpace;
  senderRoleTitle: string;
  senderAvatarUrl?: string;
  content: string;
  quoteRef?: ProviderChatQuoteRef;
  readByUserIds: string[];
  createdAt: string;
}

export interface ProviderChatThread {
  id: string;
  providerId: string;
  providerName: string;
  providerCompany: string;
  providerAvatarUrl?: string;
  providerLogoUrl?: string;
  organizerId: string;
  organizerName: string;
  organizerOrg: string;
  organizerRoleTitle: string;
  organizerAvatarUrl?: string;
  requestId?: string;
  eventTitle?: string;
  eventDate?: string;
  offerId?: string;
  offerTitle?: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  createdAt: string;
}

export interface ProviderChatWorkspacePayload {
  currentUser: ProviderChatContact;
  threads: ProviderChatThread[];
  messages: ProviderChatMessage[];
  contacts: ProviderChatContact[];
  unreadTotal: number;
}

// --- Event Organizer Portal Types ---

export type OrganizerGuestRole = 'VIP' | 'INTERVENANT' | 'PRESSE' | 'PARTICIPANT';
export type OrganizerProgramSlotStatus = 'A_VENIR' | 'EN_COURS' | 'TERMINE';

export interface OrganizerEventGuest {
  id: string;
  name: string;
  company: string;
  email: string;
  roleTag: OrganizerGuestRole;
  tableNumber?: string;
  checkedIn: boolean;
  invitedAt: string;
}

export interface OrganizerChecklistItem {
  id: string;
  label: string;
  category: string;
  assignee: string;
  dueDate: string;
  done: boolean;
}

export interface OrganizerBudgetLine {
  id: string;
  label: string;
  category: string;
  vendorName?: string;
  estimatedFcfa: number;
  committedFcfa: number;
  paidFcfa: number;
}

export interface OrganizerProgramSlot {
  id: string;
  timeSlot: string;
  title: string;
  owner: string;
  locationZone: string;
  status: OrganizerProgramSlotStatus;
}

export interface OrganizerEventWorkspaceItem extends EventRecord {
  category: string;
  description: string;
  guests: OrganizerEventGuest[];
  checklist: OrganizerChecklistItem[];
  budgetLines: OrganizerBudgetLine[];
  runOfShow: OrganizerProgramSlot[];
  linkedProviderRequestIds: string[];
  checklistDoneCount: number;
  checklistTotalCount: number;
  checkedInCount: number;
  committedBudgetFcfa: number;
  paidBudgetFcfa: number;
}

export interface OrganizerPortalOverviewPayload {
  events: OrganizerEventWorkspaceItem[];
  providerOffers: ProviderServiceOffer[];
  providerRequests: ProviderServiceRequest[];
  kpis: {
    totalEvents: number;
    activeEventsCount: number;
    totalBudgetFcfa: number;
    committedBudgetFcfa: number;
    paidBudgetFcfa: number;
    totalCapacity: number;
    totalRegistered: number;
    checkedInGuestsCount: number;
    pendingQuotesCount: number;
    pendingValidationOffersCount?: number;
    vitrineRequestsToDispatchCount?: number;
    confirmedOrdersCount: number;
    checklistProgressPct: number;
  };
}

// --- Instructor <-> Training Manager Real-Time Chat Types ---

export type InstructorChatPresence = 'ONLINE' | 'OFFLINE';

export interface InstructorChatContact {
  userId: string;
  space: AuthSpace;
  name: string;
  email: string;
  roleTitle: string;
  organizationName: string;
  specialty?: string;
  avatarUrl?: string;
  presence: InstructorChatPresence;
}

export interface InstructorChatDossierRef {
  trainingRequestId?: string;
  courseId?: string;
  reference?: string;
  title?: string;
  desiredStartDate?: string;
  modality?: TrainingModality;
  participantsCount?: number;
  amountFcfa?: number;
  stageLabel?: string;
}

export interface InstructorChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderSpace: AuthSpace;
  senderRoleTitle: string;
  senderAvatarUrl?: string;
  content: string;
  dossierRef?: InstructorChatDossierRef;
  readByUserIds: string[];
  createdAt: string;
}

export interface InstructorChatThread {
  id: string;
  instructorId: string;
  instructorName: string;
  instructorSpecialty: string;
  instructorCity: string;
  instructorAvatarUrl?: string;
  managerId: string;
  managerName: string;
  managerOrg: string;
  managerRoleTitle: string;
  managerAvatarUrl?: string;
  trainingRequestId?: string;
  courseId?: string;
  trainingTitle?: string;
  desiredStartDate?: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  createdAt: string;
}

export interface InstructorChatWorkspacePayload {
  currentUser: InstructorChatContact;
  threads: InstructorChatThread[];
  messages: InstructorChatMessage[];
  contacts: InstructorChatContact[];
  unreadTotal: number;
}

// --- Training Manager Portal (Portail Responsable Formation) Types ---

export type TrainingAttendeeCheckInStatus = 'INSCRIT' | 'PRESENT' | 'ABSENT' | 'ATTESTE';
export type TrainingPlanItemStatus = 'PLANIFIE' | 'EN_COURS' | 'REALISE';
export type TrainingHabilitationStatus = 'VALIDE' | 'A_RENOUVELER' | 'EXPIRE';

export interface TrainingSessionAttendee {
  id: string;
  name: string;
  department: string;
  email: string;
  status: TrainingAttendeeCheckInStatus;
  signedAt?: string;
  certificateCode?: string;
  issuedAt?: string;
}

export interface TrainingAnnualPlanItem {
  id: string;
  axis: string;
  title: string;
  department: string;
  modality: TrainingModality;
  targetQuarter: string;
  targetLearners: number;
  estimatedFcfa: number;
  status: TrainingPlanItemStatus;
}

export interface TrainingHabilitationRecord {
  id: string;
  employeeName: string;
  department: string;
  certificationName: string;
  issuedDate: string;
  expiryDate: string;
  status: TrainingHabilitationStatus;
}

export interface TrainingBudgetLine {
  id: string;
  label: string;
  category: string;
  providerOrTrainer?: string;
  estimatedFcfa: number;
  committedFcfa: number;
  paidFcfa: number;
}

export interface TrainingManagerSessionItem extends TrainingProgram {
  instructorId?: string;
  description?: string;
  locationOrPlatform: string;
  registrationStatus: TrainingRegistrationStatus;
  attendees: TrainingSessionAttendee[];
  signedCount: number;
  certificatesIssuedCount: number;
}

export interface TrainingManagerOverviewPayload {
  sessions: TrainingManagerSessionItem[];
  planItems: TrainingAnnualPlanItem[];
  habilitations: TrainingHabilitationRecord[];
  budgetLines: TrainingBudgetLine[];
  trainingRequests: TrainingRequestRecord[];
  instructorsCatalog: Array<{
    id: string;
    name: string;
    email: string;
    specialty: string;
    city: string;
    avatarUrl?: string;
    publishedCoursesCount: number;
  }>;
  coursesCatalog: InstructorCourse[];
  coursesForValidation: InstructorCourse[];
  kpis: {
    totalSessions: number;
    openSessionsCount: number;
    totalEnrolled: number;
    totalSeats: number;
    signedCount: number;
    certificatesCount: number;
    planCompletionPct: number;
    budgetEstimatedFcfa: number;
    budgetCommittedFcfa: number;
    budgetPaidFcfa: number;
    pendingRequestsCount: number;
    expiringHabilitationsCount: number;
    pendingValidationCoursesCount: number;
    vitrineRequestsToDispatchCount: number;
  };
}

// --- Public Vitrine Showcase & Demo Requests Types ---

export type PublicDemoOfferChoice =
  | 'SUITE_COMPLETE'
  | 'BUREAU_NUMERIQUE'
  | 'EVENEMENTIEL'
  | 'FORMATION';

export type PublicDemoStatus = 'NOUVELLE' | 'CONTACTEE' | 'DEMO_PLANIFIEE' | 'CONVERTIE';

export interface PublicDemoRequest {
  id: string;
  reference: string;
  fullName: string;
  organization: string;
  roleTitle: string;
  email: string;
  phone: string;
  offer: PublicDemoOfferChoice;
  organizationSize: string;
  message: string;
  status: PublicDemoStatus;
  createdAt: string;
}

export interface PublicShowcaseProviderCard {
  id: string;
  name: string;
  companyName: string;
  roleTitle: string;
  city: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
  servicesCount: number;
  categories: string[];
}

export interface PublicShowcaseInstructorCard {
  id: string;
  name: string;
  specialty: string;
  city: string;
  avatarUrl?: string;
  coursesCount: number;
  totalEnrolled: number;
  categories: string[];
  modalities: TrainingModality[];
}

export interface PublicShowcaseOverviewPayload {
  stats: {
    activeOrganizationsCount: number;
    publishedCoursesCount: number;
    activeEventsCount: number;
    publishedOffersCount: number;
    certifiedInstructorsCount: number;
    totalEventSeats: number;
  };
  featuredCourses: Array<{
    id: string;
    title: string;
    category: string;
    modality: TrainingModality;
    estimatedDuration: string;
    priceFcfa: number;
    instructorName: string;
    level: string;
    enrolledCount: number;
    rating: number;
  }>;
  trainingCourses: InstructorCourse[];
  featuredInstructors: PublicShowcaseInstructorCard[];
  courseCategories: string[];
  featuredEvents: Array<{
    id: string;
    title: string;
    date: string;
    venue: string;
    capacity: number;
    registered: number;
    status: 'PLANIFIE' | 'EN_COURS' | 'TERMINE';
  }>;
  providerServices: ProviderServiceOffer[];
  featuredProviders: PublicShowcaseProviderCard[];
  serviceCategories: string[];
}

// ============================================================================
// GESTION COMPLÈTE DES EMPLOYÉS (SIRH)
// ============================================================================

export type EmployeeStatus = 'ACTIF' | 'PERIODE_ESSAI' | 'EN_CONGE' | 'PREAVIS' | 'SORTI';
export type EmployeePaymentMethod = 'VIREMENT' | 'WAVE' | 'ORANGE_MONEY' | 'CHEQUE';
export type EmployeeCareerEventKind =
  | 'EMBAUCHE'
  | 'TITULARISATION'
  | 'PROMOTION'
  | 'MUTATION'
  | 'AVENANT'
  | 'RENOUVELLEMENT_CDD'
  | 'DEPART';

export type EmployeeChecklistPhase = 'ONBOARDING' | 'OFFBOARDING';
export type EmployeeChecklistOwner = 'RH' | 'IT' | 'MANAGER' | 'SECURITE' | 'FINANCE';
export type EmployeeDocumentStatus = 'MANQUANT' | 'EN_ATTENTE' | 'VALIDE' | 'EXPIRE';
export type EmployeeDocumentCategory =
  | 'IDENTITE'
  | 'CONTRAT'
  | 'PAIE_FISCAL'
  | 'MEDICAL'
  | 'DIPLOME'
  | 'CV'
  | 'AUTRE';

export interface EmployeeCareerEvent {
  id: string;
  date: string;
  kind: EmployeeCareerEventKind;
  title: string;
  details: string;
  previousRoleOrDept?: string;
  newRoleOrDept?: string;
  salaryDeltaFcfa?: number;
  recordedBy: string;
}

export interface EmployeeChecklistItem {
  id: string;
  phase: EmployeeChecklistPhase;
  label: string;
  ownerTeam: EmployeeChecklistOwner;
  dueDate: string;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
}

export interface EmployeeDocumentItem {
  id: string;
  title: string;
  category: EmployeeDocumentCategory;
  status: EmployeeDocumentStatus;
  required: boolean;
  expiryDate?: string;
  uploadedAt?: string;
  reference?: string;
  fileName?: string;
  mimeType?: string;
  sizeKb?: number;
  hasFileContent?: boolean;
}

export interface EmployeeCvInfo {
  fileName: string;
  mimeType: string;
  sizeKb: number;
  uploadedAt: string;
  uploadedByName: string;
}

export interface EmployeePerformanceReview {
  id: string;
  periodLabel: string;
  reviewDate: string;
  reviewerName: string;
  overallScore: number;
  strengths: string;
  improvements: string;
  objectivesNext: string;
  recommendedTraining?: string;
}

export interface EmployeeRecord {
  userId: string;
  matricule: string;
  name: string;
  email: string;
  phone: string;
  organizationId: string;
  organizationName: string;
  department: string;
  service: string;
  site: string;
  jobTitle: string;
  managerUserId?: string;
  managerName: string;
  contractType: 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE' | 'BENEVOLE' | 'CONSULTANT';
  status: EmployeeStatus;
  hireDate: string;
  contractEndDate?: string;
  linkedProjectId?: string;
  linkedProjectCode?: string;
  fundingAmendmentRef?: string;
  probationEndDate?: string;
  departureDate?: string;
  departureReason?: string;
  medicalVisitDate?: string;
  idExpiryDate?: string;
  workCycle: 'FIXE_08_17' | 'ROTATION_EQUIPE' | 'HYBRIDE';
  seniorityYears: number;
  avatarUrl?: string;
  cv?: EmployeeCvInfo;
  birthDate?: string;
  gender?: 'M' | 'F';
  nationality: string;
  cniNumber?: string;
  address?: string;
  city: string;
  maritalStatus?: 'CELIBATAIRE' | 'MARIE' | 'DIVORCE' | 'VEUF';
  dependentsCount: number;
  fiscalParts: number;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  conventionCategory?: string;
  baseSalaryFcfa: number;
  extraSalaryFcfa: number;
  transportAllowanceFcfa: number;
  responsibilityAllowanceFcfa: number;
  paymentMethod: EmployeePaymentMethod;
  bankOrWalletRef?: string;
  ipresNumber?: string;
  cssNumber?: string;
  ipmScheme?: string;
  skills: string[];
  careerHistory: EmployeeCareerEvent[];
  checklist: EmployeeChecklistItem[];
  documents: EmployeeDocumentItem[];
  reviews: EmployeePerformanceReview[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeesOverviewPayload {
  employees: EmployeeRecord[];
  canManage: boolean;
  canViewCompensation: boolean;
  departments: string[];
  sites: string[];
  alerts: HrAlertItem[];
  departmentSummary: Array<{
    department: string;
    headcount: number;
    cdiCount: number;
    cddCount: number;
    stageCount: number;
    grossPayrollFcfa: number;
  }>;
  stats: {
    totalActive: number;
    totalCount: number;
    cdiCount: number;
    cddCount: number;
    stageOrProviderCount: number;
    probationCount: number;
    totalGrossPayrollFcfa: number;
    avgOnboardingPct: number;
    alertsCount: number;
  };
}

// ============================================================================
// DOCUMENTATION & APPRENTISSAGE (IA / RAG & TUTEUR PERSONNEL)
// ============================================================================

export type LearningSourceType =
  | 'LIVRE'
  | 'ARTICLE_RECHERCHE'
  | 'PDF'
  | 'SITE_WEB'
  | 'YOUTUBE'
  | 'NOTES_COURS'
  | 'RAPPORT'
  | 'DOC_TECHNIQUE';

export type LearningWorkflowStage =
  | 'COLLECTER'
  | 'ORGANISER'
  | 'QUESTIONS_GLOBALES'
  | 'THEMES_CLES'
  | 'COMPARER'
  | 'QUESTIONNER'
  | 'NOTES'
  | 'REVISER';

export type LearningChatMode =
  | 'RAG_STRICT'
  | 'TUTEUR_PAS_A_PAS'
  | 'COMPARER_SOURCES'
  | 'TRANSVERSAL'
  | 'ESPRIT_CRITIQUE';

export type LearningArtifactKind =
  | 'GUIDE_ETUDE'
  | 'FAQ'
  | 'FLASHCARDS'
  | 'QUIZ'
  | 'SYNTHESE'
  | 'NOTES_STRUCTUREES';

export interface LearningSourceChunk {
  id: string;
  sourceId: string;
  index: number;
  sectionLabel: string;
  content: string;
  charCount: number;
}

export interface LearningSourceRecord {
  id: string;
  notebookId: string;
  title: string;
  type: LearningSourceType;
  authorOrOrigin: string;
  url?: string;
  gedDocId?: string;
  fileName?: string;
  summary: string;
  rawText: string;
  wordCount: number;
  chunksCount: number;
  chunks: LearningSourceChunk[];
  qualityScore: number;
  addedByUserId: string;
  addedByName: string;
  createdAt: string;
}

export interface LearningCitation {
  sourceId: string;
  sourceTitle: string;
  sourceType: LearningSourceType;
  chunkId?: string;
  sectionLabel?: string;
  excerpt: string;
}

export interface LearningChatMessage {
  id: string;
  role: 'user' | 'assistant';
  mode: LearningChatMode;
  content: string;
  sourceIdsUsed: string[];
  citations: LearningCitation[];
  verifiedMultiSourceClaims?: Array<{
    claim: string;
    sourceTitles: string[];
  }>;
  criticalQuestions?: string[];
  tutorCheckQuestion?: string;
  tutorStepIndex?: number;
  followUpPrompts?: string[];
  createdAt: string;
}

export interface LearningFlashcard {
  id: string;
  front: string;
  back: string;
  hint?: string;
  sourceTitle: string;
  status: 'A_REVOIR' | 'EN_COURS' | 'MAITRISE';
}

export interface LearningQuizQuestion {
  id: string;
  difficulty: 'DEBUTANT' | 'INTERMEDIAIRE' | 'AVANCE';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceTitle: string;
}

export interface LearningStudyArtifact {
  id: string;
  kind: LearningArtifactKind;
  title: string;
  contentMarkdown: string;
  flashcards?: LearningFlashcard[];
  quizQuestions?: LearningQuizQuestion[];
  sourceTitles: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LearningResearchNote {
  id: string;
  title: string;
  content: string;
  category: 'NOTE' | 'INSIGHT' | 'CONTRE_ARGUMENT' | 'SYNTHESE';
  pinned: boolean;
  sourceTitles: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LearningAudioSegment {
  speaker: string;
  text: string;
}

export interface LearningAudioBriefing {
  id: string;
  title: string;
  format: 'DUO_DISCUSSION' | 'SOLO_EXPLICATION';
  durationLabel: string;
  focusPrompt: string;
  sourceTitles: string[];
  scriptSegments: LearningAudioSegment[];
  hasAudio: boolean;
  mimeType: string;
  listenStepsDone: {
    lire: boolean;
    comprendre: boolean;
    discuter: boolean;
    memoriser: boolean;
  };
  createdAt: string;
}

export interface LearningCompetencyTracker {
  masteredConcepts: string[];
  missingConcepts: string[];
  overlappingConcepts: string[];
  nextTopics: string[];
  practicePrompts: string[];
  readinessPct: number;
  updatedAt: string;
}

export interface LearningNotebookRecord {
  id: string;
  organizationId: string;
  ownerUserId: string;
  ownerName: string;
  isSharedWithOrg: boolean;
  title: string;
  domain: string;
  objective: string;
  targetOutcome: string;
  currentWorkflowStage: LearningWorkflowStage;
  completedStages: LearningWorkflowStage[];
  sources: LearningSourceRecord[];
  messages: LearningChatMessage[];
  artifacts: LearningStudyArtifact[];
  notes: LearningResearchNote[];
  audioBriefings: LearningAudioBriefing[];
  competency: LearningCompetencyTracker;
  createdAt: string;
  updatedAt: string;
}

export interface LearningOverviewPayload {
  notebooks: LearningNotebookRecord[];
  gedCatalog: Array<{
    id: string;
    reference: string;
    title: string;
    category: string;
    fileName: string;
    classification: string;
  }>;
  stats: {
    totalNotebooks: number;
    totalSources: number;
    totalArtifacts: number;
    totalAudioBriefings: number;
    avgReadinessPct: number;
  };
}

// ============================================================================
// PACK ONG — PROJETS, BAILLEURS, FINANCEMENTS, TERRAIN, PARTENAIRES & GOUVERNANCE
// ============================================================================

export type NgoCurrency = 'FCFA' | 'EUR' | 'USD';
export type NgoProjectStatus = 'MONTAGE' | 'ACTIF' | 'CLOTURE' | 'TERMINE';

export interface NgoFxRate {
  id: string;
  organizationId: string;
  fromCurrency: NgoCurrency;
  toCurrency: NgoCurrency;
  rate: number;
  effectiveDate: string;
  source: string;
  updatedBy: string;
  updatedAt: string;
}

export interface NgoDonor {
  id: string;
  organizationId: string;
  name: string;
  shortCode: string;
  donorType: 'BILATERAL' | 'MULTILATERAL' | 'FONDATION' | 'PRIVE' | 'PUBLIC';
  country: string;
  defaultCurrency: NgoCurrency;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  totalCommittedFcfa: number;
  activeConventionsCount: number;
  reportTemplateId?: string;
  notes?: string;
}

export interface NgoProjectDonorAllocation {
  donorId: string;
  donorName: string;
  conventionRef: string;
  committedAmount: number;
  currency: NgoCurrency;
  committedFcfa: number;
  disbursedFcfa: number;
}

export interface NgoProject {
  id: string;
  organizationId: string;
  code: string;
  title: string;
  sector: 'SANTE' | 'EDUCATION' | 'EAU_ASSAINISSEMENT' | 'AGRICULTURE' | 'PROTECTION' | 'GOUVERNANCE';
  conventionNumber: string;
  startDate: string;
  endDate: string;
  totalBudgetAmount: number;
  currency: NgoCurrency;
  totalBudgetFcfa: number;
  interventionZone: string;
  regionCode: 'DAKAR' | 'THIES' | 'SAINT_LOUIS' | 'MATAM' | 'TAMBACOUNDA' | 'KOLDA' | 'ZIGUINCHOR' | 'KAOLACK';
  countryOffice: string;
  managerUserId: string;
  managerName: string;
  status: NgoProjectStatus;
  budgetAlertThresholdPct: number;
  donors: NgoProjectDonorAllocation[];
  progressPct: number;
  beneficiariesTarget: number;
  beneficiariesReached: number;
  updatedAt: string;
}

export interface NgoLogframeNode {
  id: string;
  organizationId: string;
  projectId: string;
  level: 'OBJECTIF_GENERAL' | 'OBJECTIF_SPECIFIQUE' | 'RESULTAT' | 'ACTIVITE';
  code: string;
  title: string;
  parentId?: string;
  assumptions?: string;
}

export interface NgoIndicator {
  id: string;
  organizationId: string;
  projectId: string;
  logframeNodeId?: string;
  code: string;
  label: string;
  unit: string;
  baselineValue: number;
  targetValue: number;
  actualValue: number;
  verificationSource: string;
  responsibleName: string;
  dueDate: string;
  status: 'EN_BONNE_VOIE' | 'A_SURVEILLER' | 'EN_RETARD' | 'ATTEINT';
  lastValidatedAt?: string;
  validatedBy?: string;
}

export interface NgoBudgetLine {
  id: string;
  organizationId: string;
  projectId: string;
  donorId: string;
  code: string;
  label: string;
  category: 'PERSONNEL' | 'EQUIPEMENT' | 'ACTIVITES_TERRAIN' | 'MISSIONS' | 'PARTENAIRES' | 'FONCTIONNEMENT';
  currency: NgoCurrency;
  plannedAmount: number;
  plannedFcfa: number;
  committedFcfa: number;
  spentFcfa: number;
  alertThresholdPct: number;
}

export interface NgoDonorDeadline {
  id: string;
  organizationId: string;
  projectId: string;
  donorId: string;
  donorName: string;
  kind: 'RAPPORT_NARRATIF' | 'RAPPORT_FINANCIER' | 'TRANCHE_DECAISSEMENT' | 'AVENANT';
  title: string;
  dueDate: string;
  amountFcfa?: number;
  currency?: NgoCurrency;
  status: 'A_VENIR' | 'EN_RETARD' | 'SOUMIS' | 'VALIDE' | 'ENCAISSE';
  reminderSentDays: number[];
  submittedAt?: string;
}

export interface NgoDonorReportTemplate {
  id: string;
  organizationId: string;
  donorId?: string;
  donorName: string;
  name: string;
  sections: string[];
  includeLogframe: boolean;
  includeFxTable: boolean;
  includeReceiptsList: boolean;
  currencyDisplay: NgoCurrency;
}

export interface NgoGeneratedDonorReport {
  id: string;
  organizationId: string;
  projectId: string;
  donorId: string;
  templateId: string;
  reportType: 'NARRATIF' | 'FINANCIER' | 'COMBINE';
  periodLabel: string;
  currency: NgoCurrency;
  fxRateApplied: number;
  totalBudgetConverted: number;
  totalSpentConverted: number;
  narrativeSummary: string;
  sharedWithDonor: boolean;
  generatedBy: string;
  generatedAt: string;
}

export interface NgoExpense {
  id: string;
  organizationId: string;
  reference: string;
  projectId: string;
  donorId: string;
  budgetLineId: string;
  date: string;
  supplierOrBeneficiary: string;
  label: string;
  category: 'ACHAT' | 'MISSION' | 'SALAIRE_IMPUTE' | 'SUBVENTION_PARTENAIRE' | 'CARBURANT' | 'AUTRE';
  amountOriginal: number;
  currency: NgoCurrency;
  fxRateToFcfa: number;
  amountFcfa: number;
  supportingDocId?: string;
  supportingDocName?: string;
  missingSupportingDoc: boolean;
  status: 'BROUILLON' | 'EN_VALIDATION' | 'VALIDE' | 'EXTOURNE';
  isReversal?: boolean;
  reversalOfExpenseId?: string;
  derogationWorkflowId?: string;
  derogationApproved?: boolean;
  createdByUserId: string;
  createdByName: string;
  validatedBy?: string;
  validatedAt?: string;
}

export interface NgoPurchaseQuote {
  id: string;
  supplierName: string;
  amountFcfa: number;
  deliveryDays: number;
  selected: boolean;
  notes?: string;
}

export interface NgoPurchaseRequest {
  id: string;
  organizationId: string;
  reference: string;
  projectId: string;
  donorId: string;
  budgetLineId: string;
  title: string;
  estimatedFcfa: number;
  requesterUserId: string;
  requesterName: string;
  approvalThresholdLevel: 'NIVEAU_1_CHEF_PROJET' | 'NIVEAU_2_RAF' | 'NIVEAU_3_DIRECTION';
  status: 'DEMANDE' | 'VALIDATION' | 'MISE_EN_CONCURRENCE' | 'BON_COMMANDE' | 'RECEPTIONNE' | 'REFUSE';
  quotes: NgoPurchaseQuote[];
  poNumber?: string;
  receivedAt?: string;
  workflowInstanceId?: string;
  createdAt: string;
}

export interface NgoVehicleLog {
  id: string;
  organizationId: string;
  vehicleName: string;
  plateNumber: string;
  projectId: string;
  driverName: string;
  date: string;
  odometerStartKm: number;
  odometerEndKm: number;
  fuelLiters: number;
  fuelCostFcfa: number;
  purpose: string;
}

export interface NgoProjectAllocation {
  id: string;
  organizationId: string;
  employeeUserId: string;
  employeeName: string;
  projectId: string;
  projectCode: string;
  donorId: string;
  allocationPct: number;
  startDate: string;
  endDate: string;
}

export interface NgoTimesheet {
  id: string;
  organizationId: string;
  employeeUserId: string;
  employeeName: string;
  month: string;
  entries: Array<{
    projectId: string;
    projectCode: string;
    donorId: string;
    hours: number;
    pct: number;
  }>;
  totalHours: number;
  status: 'BROUILLON' | 'SOUMIS' | 'VALIDE' | 'REFUSE';
  submittedAt?: string;
  validatedBy?: string;
  validatedAt?: string;
}

export interface NgoFieldFormSubmission {
  id: string;
  organizationId: string;
  clientLocalId: string;
  templateId: string;
  templateTitle: string;
  projectId: string;
  indicatorId?: string;
  zone: string;
  submittedByUserId: string;
  submittedByName: string;
  values: Record<string, string | number | boolean>;
  capturedAt: string;
  syncedAt?: string;
  version: number;
  status: 'BROUILLON_HORS_LIGNE' | 'SYNCHRONISE' | 'CONFLIT_RESOLU' | 'VALIDE_SE';
  conflictResolutionNote?: string;
}

export interface NgoBeneficiary {
  id: string;
  organizationId: string;
  uidCode: string;
  projectId: string;
  firstName: string;
  lastName: string;
  gender: 'F' | 'M';
  ageGroup: '0-5' | '6-17' | '18-35' | '36-59' | '60+';
  householdSize: number;
  phoneMasked: string;
  phoneFull: string;
  nationalIdMasked: string;
  nationalIdFull: string;
  vulnerabilityCategory: 'FEMME_CHEF_MENAGE' | 'ENFANT' | 'PERSONNE_AGEE' | 'HANDICAP' | 'RURAL' | 'STANDARD';
  regionCode: NgoProject['regionCode'];
  commune: string;
  potentialDuplicateOfId?: string;
  registeredAt: string;
}

export interface NgoStockItem {
  id: string;
  organizationId: string;
  projectId: string;
  sku: string;
  name: string;
  unit: string;
  quantityAvailable: number;
  unitValueFcfa: number;
  warehouseLocation: string;
}

export interface NgoDistribution {
  id: string;
  organizationId: string;
  reference: string;
  projectId: string;
  stockItemId: string;
  stockItemName: string;
  quantityPerBeneficiary: number;
  totalQuantityDistributed: number;
  zone: string;
  distributionDate: string;
  agentUserId: string;
  agentName: string;
  beneficiaryAttendance: Array<{
    beneficiaryId: string;
    uidCode: string;
    qrToken: string;
    quantity: number;
    checkedInAt: string;
    syncedOffline?: boolean;
  }>;
  status: 'PLANIFIEE' | 'EN_COURS' | 'CLOTUREE';
}

export interface NgoPartner {
  id: string;
  organizationId: string;
  name: string;
  acronym: string;
  partnerType: 'ONG_LOCALE' | 'ASSOCIATION' | 'COLLECTIVITE' | 'CENTRE_SANTE' | 'COOPERATIVE';
  region: string;
  conventionRef: string;
  projectId: string;
  budgetAllocatedFcfa: number;
  disbursedFcfa: number;
  reportsSubmitted: number;
  reportsExpected: number;
  nextDeadlineDate: string;
  contactName: string;
  contactEmail: string;
  capacityScores: {
    gouvernance: number;
    finance: number;
    suiviEvaluation: number;
    sauvegardePsea: number;
    logistique: number;
  };
  overallCapacityScore: number;
  status: 'ACTIF' | 'SOUS_SURVEILLANCE' | 'CLOTURE';
}

export interface NgoGrantOpportunity {
  id: string;
  organizationId: string;
  title: string;
  donorName: string;
  sector: string;
  amountEstimated: number;
  currency: NgoCurrency;
  amountFcfa: number;
  deadlineDate: string;
  probabilityPct: number;
  stage: 'IDENTIFIE' | 'MONTAGE' | 'DEPOSE' | 'ATTRIBUE' | 'REFUSE';
  leadName: string;
}

export interface NgoDonationCampaign {
  id: string;
  organizationId: string;
  slug: string;
  title: string;
  projectId?: string;
  goalFcfa: number;
  raisedFcfa: number;
  donorsCount: number;
  endDate: string;
  status: 'ACTIVE' | 'TERMINEE';
  coverRegion: string;
  shortPitch: string;
}

export interface NgoDonation {
  id: string;
  organizationId: string;
  receiptNumber: string;
  campaignId: string;
  campaignTitle: string;
  donorName: string;
  donorEmail?: string;
  donorPhone?: string;
  amountFcfa: number;
  paymentMethod: 'WAVE' | 'ORANGE_MONEY' | 'CARTE' | 'VIREMENT';
  donatedAt: string;
  anonymous: boolean;
}

export interface NgoBoardMeeting {
  id: string;
  organizationId: string;
  title: string;
  meetingType: 'CONSEIL_ADMINISTRATION' | 'ASSEMBLEE_GENERALE' | 'COMITE_AUDIT';
  date: string;
  location: string;
  agendaItems: string[];
  minutesSummary?: string;
  status: 'CONVOQUEE' | 'TENUE' | 'PV_ARCHIVE';
  resolutions: Array<{
    id: string;
    title: string;
    votesFor: number;
    votesAgainst: number;
    votesAbstain: number;
    votedByUserIds: string[];
    status: 'EN_COURS' | 'ADOPTEE' | 'REJETEE';
  }>;
}

export interface NgoPolicy {
  id: string;
  organizationId: string;
  code: string;
  title: string;
  category: 'PSEA' | 'ANTI_CORRUPTION' | 'CONFLIT_INTERETS' | 'PROTECTION_DONNEES' | 'ETHIQUE';
  version: string;
  effectiveDate: string;
  summary: string;
  mandatoryForAll: boolean;
  signedByUserIds: Array<{ userId: string; name: string; signedAt: string }>;
}

export interface NgoComplaint {
  id: string;
  organizationId: string;
  reference: string;
  category: 'PSEA_EXPLOITATION' | 'FRAUDE_CORRUPTION' | 'HARCELEMENT' | 'QUALITE_AIDE' | 'SECURITE';
  severity: 'CRITIQUE' | 'ELEVEE' | 'MODERE';
  isAnonymous: boolean;
  reporterLabel: string;
  projectId?: string;
  subject: string;
  description: string;
  designatedHandlerIds: string[];
  status: 'NOUVELLE' | 'ENQUETE' | 'TRAITEE' | 'CLOTUREE';
  resolutionSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NgoRiskIncident {
  id: string;
  organizationId: string;
  reference: string;
  kind: 'RISQUE' | 'INCIDENT_SECURITE';
  projectId?: string;
  zone: string;
  title: string;
  probability: 'FAIBLE' | 'MOYENNE' | 'ELEVEE';
  impact: 'FAIBLE' | 'MODERE' | 'ELEVEE' | 'CRITIQUE';
  mitigationPlan: string;
  ownerName: string;
  status: 'OUVERT' | 'SOUS_CONTROLE' | 'CLOTURE';
  occurredOrIdentifiedAt: string;
}

export interface NgoLessonLearned {
  id: string;
  organizationId: string;
  projectId: string;
  projectCode: string;
  sector: string;
  title: string;
  whatWorked: string;
  challenge: string;
  recommendation: string;
  authorName: string;
  createdAt: string;
}

export interface NgoOverviewPayload {
  organizationId: string;
  role: string;
  ngoRole?: NgoRoleCode;
  fxRates: NgoFxRate[];
  donors: NgoDonor[];
  projects: NgoProject[];
  logframeNodes: NgoLogframeNode[];
  indicators: NgoIndicator[];
  budgetLines: NgoBudgetLine[];
  deadlines: NgoDonorDeadline[];
  reportTemplates: NgoDonorReportTemplate[];
  generatedReports: NgoGeneratedDonorReport[];
  expenses: NgoExpense[];
  purchaseRequests: NgoPurchaseRequest[];
  vehicleLogs: NgoVehicleLog[];
  allocations: NgoProjectAllocation[];
  timesheets: NgoTimesheet[];
  fieldSubmissions: NgoFieldFormSubmission[];
  beneficiaries: NgoBeneficiary[];
  stockItems: NgoStockItem[];
  distributions: NgoDistribution[];
  partners: NgoPartner[];
  grantPipeline: NgoGrantOpportunity[];
  donationCampaigns: NgoDonationCampaign[];
  donations: NgoDonation[];
  boardMeetings: NgoBoardMeeting[];
  policies: NgoPolicy[];
  complaints: NgoComplaint[];
  riskIncidents: NgoRiskIncident[];
  lessonsLearned: NgoLessonLearned[];
  auditTrail: PlatformAuditLog[];
  piiMasked: boolean;
  isReadOnlyExternal: boolean;
  stats: {
    activeProjectsCount: number;
    totalBudgetFcfa: number;
    totalSpentFcfa: number;
    budgetExecutionPct: number;
    upcomingDeadlinesCount: number;
    missingSupportingDocsCount: number;
    overBudgetLinesCount: number;
    laggingIndicatorsCount: number;
    totalBeneficiaries: number;
    pendingValidationsCount: number;
  };
}




