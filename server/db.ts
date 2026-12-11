import crypto from 'node:crypto';
import pg from 'pg';
import type {
  ChatFileAttachment,
  ConfirmationEmailDispatch,
  CourseOrganizationSession,
  ProviderBudgetEnvelope,
  ProviderBudgetExpense,
  TrainingRequestRecord,
} from '../src/types.js';

const { Pool } = pg;

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
  release: () => void;
}

export interface DbAdapter {
  isMock: boolean;
  query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<QueryResult<T>>;
  connect: () => Promise<DbClient>;
}

export interface AccountingAccount {
  id: string;
  organizationId: string;
  code: string;
  label: string;
  accountClass: string;
  normalBalance: 'DEBIT' | 'CREDIT';
}

export interface AccountingJournal {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: 'ACHATS' | 'VENTES' | 'BANQUE' | 'CAISSE' | 'OD';
}

export interface AccountingFiscalYear {
  id: string;
  organizationId: string;
  label: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
}

export interface AccountingEntryLine {
  accountCode: string;
  accountLabel: string;
  label: string;
  debit: number;
  credit: number;
}

export interface AccountingEntry {
  id: string;
  organizationId: string;
  fiscalYearId: string;
  journalCode: string;
  entryNumber: string;
  entryDate: string;
  reference: string;
  description: string;
  supportingAttachments?: ChatFileAttachment[];
  lines: AccountingEntryLine[];
  createdBy: string;
  createdAt: string;
}

export type UserAccountStatus = 'ACTIVE' | 'SUSPENDED';

export interface AccountingUser {
  id: string;
  organizationId: string;
  organizationName: string;
  email: string;
  name: string;
  role: 'OWNER' | 'ACCOUNTANT' | 'READ_ONLY';
  passwordHash: string;
  avatarUrl?: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface IntranetUser {
  id: string;
  organizationId: string;
  organizationName: string;
  email: string;
  name: string;
  role: 'OWNER' | 'DIRECTION' | 'MANAGER' | 'EMPLOYEE';
  ngoRole?: import('../src/types.js').NgoRoleCode;
  assignedProjectIds?: string[];
  assignedDonorIds?: string[];
  assignedPartnerIds?: string[];
  title: string;
  passwordHash: string;
  avatarUrl?: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface IntranetChannel {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string;
  isPrivate: boolean;
  memberIds: string[];
}

export interface IntranetAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface IntranetMessage {
  id: string;
  organizationId: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  content: string;
  attachment?: IntranetAttachment;
  createdAt: string;
}

export interface IntranetForumReply {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface IntranetForumTopic {
  id: string;
  organizationId: string;
  channelId: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  replies: IntranetForumReply[];
}

export type TrainingModality = 'EN_LIGNE' | 'HYBRIDE' | 'PRESENTIEL';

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
  issuedBy?: string;
}

export interface LearnerCourse {
  id: string;
  learnerId: string;
  linkedCourseId?: string;
  title: string;
  category: string;
  modality: TrainingModality;
  instructor: string;
  companySponsor: string;
  startDate: string;
  scheduleInfo: string;
  durationHours: number;
  lessons: LearnerLesson[];
  certificate?: LearnerCourseCertificate;
  attendanceStatus?: 'INSCRIT' | 'PRESENT' | 'EN_LIGNE_ACTIF' | 'ABSENT' | 'CERTIFIE';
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

export interface LearnerUser {
  id: string;
  email: string;
  name: string;
  companyName: string;
  jobTitle: string;
  passwordHash: string;
  avatarUrl?: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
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
  targetAudience?: string;
  referenceUrl?: string;
  referenceLabel?: string;
  referenceSummary?: string;
  referencePhotoUrl?: string;
  ctaLabel?: string;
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

export interface InstructorUser {
  id: string;
  email: string;
  name: string;
  specialty: string;
  city: string;
  avatarUrl?: string;
  passwordHash: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface InstructorEnrollment {
  id: string;
  courseId: string;
  courseTitle: string;
  learnerId?: string;
  learnerName: string;
  companyName: string;
  modality: TrainingModality;
  progressPct: number;
  attendanceStatus: 'PRESENT' | 'EN_LIGNE_ACTIF' | 'ABSENT' | 'CERTIFIE';
  enrolledAt: string;
}

export type InstructorModuleReportStatus =
  | 'BROUILLON'
  | 'FINALISE'
  | 'SOUMIS_RESPONSABLE';

export interface InstructorModuleReportActionItem {
  id: string;
  label: string;
  owner: string;
  dueDate: string;
  done: boolean;
}

export interface InstructorModuleReport {
  id: string;
  reference: string;
  instructorId: string;
  instructorName: string;
  courseId: string;
  courseTitle: string;
  moduleId: string;
  moduleTitle: string;
  moduleOrder: number;
  sessionId?: string;
  sessionCohortName?: string;
  clientOrCohortLabel?: string;
  title: string;
  moduleEndDate: string;
  modality: TrainingModality;
  durationDeliveredHours: number;
  enrolledCount: number;
  presentCount: number;
  completionRatePct: number;
  averageEvaluationPct: number;
  pedagogicalSummary: string;
  acquiredSkillsAndStrengths: string;
  difficultiesAndBlockers: string;
  assessmentsAndExercises: string;
  recommendationsNextModule: string;
  actionItems: InstructorModuleReportActionItem[];
  status: InstructorModuleReportStatus;
  completenessPct: number;
  submittedToManagerAt?: string;
  managerFeedback?: string;
  createdAt: string;
  updatedAt: string;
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
  | 'EN_COURS'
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
  clientConfirmedAt?: string;
  clientConfirmationMessage?: string;
  clientConfirmedByName?: string;
  depositPaymentToken?: string;
  confirmationEmailsSent?: ConfirmationEmailDispatch[];
  clientConfirmationReply?: string;
  clientReplyAt?: string;
  clientReplyEmail?: string;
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
  taxRatePercent?: number;
  taxAmountFcfa?: number;
  extraFeesFcfa?: number;
  extraFeesLabel?: string;
  finalClientTotalFcfa?: number;
  finalQuoteNumber?: string;
  finalQuoteSentAt?: string;
  finalQuoteSentByName?: string;
  finalQuoteNotes?: string;
  depositRequiredFcfa?: number;
  depositPaidFcfa?: number;
  depositPaidAt?: string;
  depositPaymentRef?: string;
  clientAccessSentAt?: string;
  clientAccessSentByName?: string;
  clientPortalLogin?: string;
  triPartyChannelId?: string;
  closedAt?: string;
  closedByName?: string;
  closureNotes?: string;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByName?: string;
  quoteItems?: ProviderQuoteLineItem[];
  schedulePlan?: ProviderScheduleStep[];
  createdAt: string;
  updatedAt: string;
}

export interface ProviderUser {
  id: string;
  email: string;
  name: string;
  companyName: string;
  roleTitle: string;
  city: string;
  avatarUrl?: string;
  companyLogoUrl?: string;
  passwordHash: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface ClientUser {
  id: string;
  email: string;
  name: string;
  companyName: string;
  phone?: string;
  passwordHash: string;
  temporaryPasswordHash?: string;
  hasCustomPassword?: boolean;
  avatarUrl?: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface SuperadminUser {
  id: string;
  email: string;
  name: string;
  role: 'SUPERADMIN' | 'SECURITY_ADMIN';
  title: string;
  avatarUrl?: string;
  passwordHash: string;
  status?: UserAccountStatus;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface PlatformAuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorSpace: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'client' | 'superadmin';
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
  content: string;
  createdAt: string;
}

export type AuthSpace =
  | 'intranet'
  | 'accounting'
  | 'learner'
  | 'instructor'
  | 'provider'
  | 'client'
  | 'superadmin';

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

export type CrmContactType = 'CLIENT' | 'PROSPECT' | 'SUPPLIER';
export type CrmPipelineStage = 'NOUVEAU' | 'CONTACTE' | 'QUALIFIE' | 'PROPOSITION' | 'GAGNE';

export interface ServerCrmContact {
  id: string;
  ownerUserId: string;
  organizationId: string;
  type: CrmContactType;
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

export type ServerDocKind =
  | 'QUOTE'
  | 'CUSTOMER_ORDER'
  | 'DELIVERY_NOTE'
  | 'CUSTOMER_INVOICE'
  | 'PURCHASE_ORDER'
  | 'SUPPLIER_INVOICE';

export type ServerDocStatus = 'DRAFT' | 'VALIDATED' | 'PARTIAL' | 'DELIVERED' | 'PAID';

export interface ServerDocumentLine {
  id: string;
  label: string;
  quantity: number;
  deliveredQuantity: number;
  unitPrice: number;
  vatRate: number;
}

export interface ServerDocumentPayment {
  id: string;
  date: string;
  amount: number;
  method: 'VIREMENT' | 'CHEQUE' | 'ESPECES' | 'MOBILE_MONEY';
  reference: string;
}

export interface ServerCommercialDocument {
  id: string;
  ownerUserId: string;
  organizationId: string;
  kind: ServerDocKind;
  number: string;
  date: string;
  contactId: string;
  contactName: string;
  status: ServerDocStatus;
  lines: ServerDocumentLine[];
  payments: ServerDocumentPayment[];
  notes: string;
  syncedToAccounting?: boolean;
  linkedProviderRequestId?: string;
  linkedSourceKey?: string;
  clientAccessSentAt?: string;
  clientAccessSentByName?: string;
  clientPortalLogin?: string;
}

export interface ServerCrmCampaign {
  id: string;
  ownerUserId: string;
  organizationId: string;
  name: string;
  channel: 'WHATSAPP' | 'EMAIL' | 'MIXTE';
  audience: 'ALL_CLIENTS_PROSPECTS' | 'QUALIFIED_PROSPECTS' | 'WHATSAPP_OPTIN' | 'UNPAID_INVOICES';
  status: 'BROUILLON' | 'ACTIVE' | 'TERMINEE';
  messageTemplate: string;
  targetCount: number;
  sentConfirmedCount: number;
  repliesCount: number;
  createdAt: string;
}

export interface ServerWhatsappFollowUp {
  id: string;
  ownerUserId: string;
  organizationId: string;
  contactId: string;
  contactName: string;
  phone: string;
  campaignId?: string;
  campaignName?: string;
  documentNumber?: string;
  message: string;
  status: 'A_ENVOYER' | 'OUVERT_WHATSAPP' | 'ENVOI_CONFIRME' | 'REPONSE_RECUE' | 'REPORTE';
  preparedAt: string;
  confirmedSentAt?: string;
  replyNote?: string;
  repliedAt?: string;
}

export interface ServerCrmActivityLog {
  id: string;
  ownerUserId: string;
  organizationId: string;
  contactId: string;
  contactName: string;
  kind: 'APPEL' | 'WHATSAPP' | 'EMAIL' | 'REUNION' | 'DOCUMENT' | 'NOTE';
  summary: string;
  nextStep?: string;
  followUpDate?: string;
  createdAt: string;
  author: string;
}

export interface ServerEventRecord {
  id: string;
  ownerUserId: string;
  organizationId: string;
  assignedUserIds: string[];
  title: string;
  client: string;
  date: string;
  startHour?: number;
  venue: string;
  capacity: number;
  registered: number;
  budgetFcfa: number;
  status: 'PLANIFIE' | 'EN_COURS' | 'TERMINE' | 'CLOTURE' | 'ARCHIVE';
  closedAt?: string;
  closedByName?: string;
  closureNotes?: string;
  archivedAt?: string;
  archivedByName?: string;
}

export interface InMemoryStore {
  accountingUsers: AccountingUser[];
  accountingFiscalYears: AccountingFiscalYear[];
  accountingJournals: AccountingJournal[];
  accountingAccounts: AccountingAccount[];
  accountingEntries: AccountingEntry[];
  intranetUsers: IntranetUser[];
  intranetChannels: IntranetChannel[];
  intranetMessages: IntranetMessage[];
  intranetForumTopics: IntranetForumTopic[];
  learnerUsers: LearnerUser[];
  learnerCourses: LearnerCourse[];
  learnerCourseQuestions: LearnerCourseQuestion[];
  learnerLessonNotes: LearnerLessonNote[];
  instructorUsers: InstructorUser[];
  instructorCourses: InstructorCourse[];
  instructorEnrollments: InstructorEnrollment[];
  instructorModuleReports: InstructorModuleReport[];
  courseOrganizationSessions: CourseOrganizationSession[];
  trainingRequests: TrainingRequestRecord[];
  providerUsers: ProviderUser[];
  providerOffers: ProviderServiceOffer[];
  providerRequests: ProviderServiceRequest[];
  providerBudgetEnvelopes: ProviderBudgetEnvelope[];
  providerBudgetExpenses: ProviderBudgetExpense[];
  clientUsers: ClientUser[];
  crmContacts: ServerCrmContact[];
  crmDocuments: ServerCommercialDocument[];
  crmCampaigns: ServerCrmCampaign[];
  crmFollowUps: ServerWhatsappFollowUp[];
  crmActivities: ServerCrmActivityLog[];
  platformEvents: ServerEventRecord[];
  superadminUsers: SuperadminUser[];
  auditLogs: PlatformAuditLog[];
  commissionRules: CommissionRule[];
  commissions: CommissionRecord[];
  tasks: PlatformTask[];
  planningEntries: PlanningEntry[];
}

export function simpleHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16)}`;
}

export function hashPasswordSecure(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyStoredPassword(password: string, storedHash?: string): boolean {
  if (!password || !storedHash) return false;
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      const derivedBuf = crypto.scryptSync(password, salt, 64);
      if (expectedBuf.length !== derivedBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, derivedBuf);
    } catch {
      return false;
    }
  }
  return storedHash === simpleHash(password);
}

export const store: InMemoryStore = {
  accountingUsers: [],
  accountingFiscalYears: [],
  accountingJournals: [],
  accountingAccounts: [],
  accountingEntries: [],
  intranetUsers: [],
  intranetChannels: [],
  intranetMessages: [],
  intranetForumTopics: [],
  learnerUsers: [],
  learnerCourses: [],
  learnerCourseQuestions: [],
  learnerLessonNotes: [],
  instructorUsers: [],
  instructorCourses: [],
  instructorEnrollments: [],
  instructorModuleReports: [],
  courseOrganizationSessions: [],
  trainingRequests: [],
  providerUsers: [],
  providerOffers: [],
  providerRequests: [],
  providerBudgetEnvelopes: [],
  providerBudgetExpenses: [],
  clientUsers: [],
  crmContacts: [],
  crmDocuments: [],
  crmCampaigns: [],
  crmFollowUps: [],
  crmActivities: [],
  platformEvents: [],
  superadminUsers: [],
  auditLogs: [],
  commissionRules: [
    {
      id: 'rule-global-inst',
      name: 'Barème Standard Formateurs Pro',
      beneficiaryType: 'INSTRUCTOR',
      scope: 'GLOBAL',
      ratePercent: 15,
      fixedFeeFcfa: 0,
      isActive: true,
      updatedAt: '2026-10-01T09:00:00Z',
      updatedBy: 'Système',
    },
    {
      id: 'rule-global-prov',
      name: 'Barème Standard Prestataires Événementiels',
      beneficiaryType: 'PROVIDER',
      scope: 'GLOBAL',
      ratePercent: 12,
      fixedFeeFcfa: 0,
      isActive: true,
      updatedAt: '2026-10-01T09:00:00Z',
      updatedBy: 'Système',
    },
    {
      id: 'rule-cat-finance',
      name: 'Formations Certifiantes Finance & Conformité',
      beneficiaryType: 'INSTRUCTOR',
      scope: 'CATEGORY',
      category: 'Finance & Conformité',
      ratePercent: 18,
      fixedFeeFcfa: 0,
      isActive: true,
      updatedAt: '2026-10-15T10:30:00Z',
      updatedBy: 'Système',
    },
    {
      id: 'rule-cat-traiteur',
      name: 'Partenariat Traiteur & Gastronomie Corporate',
      beneficiaryType: 'PROVIDER',
      scope: 'CATEGORY',
      category: 'Traiteur & Gastronomie',
      ratePercent: 10,
      fixedFeeFcfa: 5000,
      isActive: true,
      updatedAt: '2026-10-20T14:00:00Z',
      updatedBy: 'Système',
    },
  ],
  commissions: [],
  tasks: [],
  planningEntries: [],
};

export function resolveActiveOrgAndManager(preferredOrgId?: string): {
  organizationId: string;
  organizationName: string;
  managerUserId: string;
  managerName: string;
} | null {
  const activeIntranet = store.intranetUsers.filter((u) => (u.status || 'ACTIVE') === 'ACTIVE');
  const activeAccounting = store.accountingUsers.filter((u) => (u.status || 'ACTIVE') === 'ACTIVE');

  const pickManagerInOrg = (orgId: string) =>
    activeIntranet.find((u) => u.organizationId === orgId && u.role === 'OWNER') ||
    activeIntranet.find((u) => u.organizationId === orgId && u.role === 'DIRECTION') ||
    activeIntranet.find((u) => u.organizationId === orgId && u.role === 'MANAGER') ||
    activeIntranet.find((u) => u.organizationId === orgId);

  if (preferredOrgId) {
    const matchIntranet = pickManagerInOrg(preferredOrgId);
    if (matchIntranet) {
      return {
        organizationId: matchIntranet.organizationId,
        organizationName: matchIntranet.organizationName,
        managerUserId: matchIntranet.id,
        managerName: matchIntranet.name,
      };
    }
    const matchAcc = activeAccounting.find((u) => u.organizationId === preferredOrgId);
    if (matchAcc) {
      return {
        organizationId: matchAcc.organizationId,
        organizationName: matchAcc.organizationName,
        managerUserId: matchAcc.id,
        managerName: matchAcc.name,
      };
    }
  }

  const fallbackIntranet =
    activeIntranet.find((u) => u.role === 'OWNER') ||
    activeIntranet.find((u) => u.role === 'DIRECTION') ||
    activeIntranet.find((u) => u.role === 'MANAGER') ||
    activeIntranet[0];
  if (fallbackIntranet) {
    return {
      organizationId: fallbackIntranet.organizationId,
      organizationName: fallbackIntranet.organizationName,
      managerUserId: fallbackIntranet.id,
      managerName: fallbackIntranet.name,
    };
  }

  const fallbackAcc = activeAccounting[0];
  if (fallbackAcc) {
    return {
      organizationId: fallbackAcc.organizationId,
      organizationName: fallbackAcc.organizationName,
      managerUserId: fallbackAcc.id,
      managerName: fallbackAcc.name,
    };
  }

  return null;
}

export function findOrgManagerUserId(organizationId?: string, excludeUserId?: string): string | null {
  const candidates = store.intranetUsers.filter(
    (u) =>
      (u.status || 'ACTIVE') === 'ACTIVE' &&
      (!organizationId || u.organizationId === organizationId) &&
      (!excludeUserId || u.id !== excludeUserId),
  );
  const picked =
    candidates.find((u) => u.role === 'OWNER') ||
    candidates.find((u) => u.role === 'DIRECTION') ||
    candidates.find((u) => u.role === 'MANAGER') ||
    candidates[0];
  if (picked) return picked.id;

  const acc = store.accountingUsers.find(
    (u) =>
      (u.status || 'ACTIVE') === 'ACTIVE' &&
      (!organizationId || u.organizationId === organizationId) &&
      (!excludeUserId || u.id !== excludeUserId),
  );
  return acc?.id || null;
}

export interface DbConnectionDiagnostics {
  configured: boolean;
  endpoint: string | null;
  selectedVarName?: string | null;
  useSsl: boolean;
  isDirectSupabaseHost: boolean;
  parseIssue: string | null;
}

let dbConnectionDiagnostics: DbConnectionDiagnostics = {
  configured: false,
  endpoint: null,
  selectedVarName: null,
  useSsl: false,
  isDirectSupabaseHost: false,
  parseIssue: null,
};

export function getDbConnectionDiagnostics(): DbConnectionDiagnostics {
  return { ...dbConnectionDiagnostics };
}

function cleanDatabaseUrlInput(raw: string, varName?: string): string {
  let val = raw.trim();
  if (varName) {
    const eqPrefix = new RegExp(`^${varName}\\s*=`, 'i');
    if (eqPrefix.test(val)) val = val.replace(eqPrefix, '').trim();
  }
  if (/^(DATABASE_URL|POSTGRES_URL|SUPABASE_DB_URL)\s*=/i.test(val)) {
    val = val.replace(/^(DATABASE_URL|POSTGRES_URL|SUPABASE_DB_URL)\s*=/i, '').trim();
  }
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function parsePostgresUrlSafely(connectionString: string): {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  sslModeFromQuery: string | null;
} | null {
  const withoutScheme = connectionString.replace(/^postgres(?:ql)?:\/\//i, '');
  const atIdx = withoutScheme.lastIndexOf('@');
  if (atIdx !== -1) {
    const userInfo = withoutScheme.slice(0, atIdx);
    const hostPathQuery = withoutScheme.slice(atIdx + 1);
    const queryIdx = hostPathQuery.indexOf('?');
    const hostAndPath = queryIdx >= 0 ? hostPathQuery.slice(0, queryIdx) : hostPathQuery;
    const queryPart = queryIdx >= 0 ? hostPathQuery.slice(queryIdx + 1) : '';
    const colonIdx = userInfo.indexOf(':');
    const rawUser = colonIdx >= 0 ? userInfo.slice(0, colonIdx) : userInfo;
    const rawPassword = colonIdx >= 0 ? userInfo.slice(colonIdx + 1) : '';

    const slashIdx = hostAndPath.indexOf('/');
    const hostPort = slashIdx >= 0 ? hostAndPath.slice(0, slashIdx) : hostAndPath;
    const database = (slashIdx >= 0 ? hostAndPath.slice(slashIdx + 1) : 'postgres') || 'postgres';

    let host = hostPort;
    let port = 5432;
    if (hostPort.startsWith('[')) {
      const endBracket = hostPort.indexOf(']');
      if (endBracket > 0) {
        host = hostPort.slice(1, endBracket);
        const portMatch = hostPort.slice(endBracket + 1).match(/^:(\d+)$/);
        if (portMatch) port = Number(portMatch[1]);
      }
    } else {
      const lastColon = hostPort.lastIndexOf(':');
      if (lastColon > 0 && /^\d+$/.test(hostPort.slice(lastColon + 1))) {
        host = hostPort.slice(0, lastColon);
        port = Number(hostPort.slice(lastColon + 1));
      }
    }

    if (host) {
      const safeDecode = (s: string) => {
        try {
          return decodeURIComponent(s);
        } catch {
          return s;
        }
      };
      const params = new URLSearchParams(queryPart);
      return {
        host,
        port,
        user: safeDecode(rawUser) || 'postgres',
        password: safeDecode(rawPassword),
        database,
        sslModeFromQuery: params.get('sslmode'),
      };
    }
  }

  try {
    const parsed = new URL(connectionString);
    if (parsed.hostname) {
      return {
        host: parsed.hostname,
        port: Number(parsed.port || 5432),
        user: decodeURIComponent(parsed.username || 'postgres'),
        password: decodeURIComponent(parsed.password || ''),
        database: (parsed.pathname || '/postgres').replace(/^\//, '') || 'postgres',
        sslModeFromQuery: parsed.searchParams.get('sslmode'),
      };
    }
  } catch {
    // ignore invalid URL
  }

  return null;
}

function resolveBestPostgresConnection(): {
  varName: string | null;
  connectionString: string;
  parsed: ReturnType<typeof parsePostgresUrlSafely>;
  rawNonEmptyFound: boolean;
} {
  const orderedVars = [
    'DATABASE_URL',
    'SUPABASE_DB_URL',
    'SUPABASE_DATABASE_URL',
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL',
    'POSTGRES_URL_NON_POOLING',
    'DIRECT_URL',
    'PG_CONNECTION_STRING',
  ];
  const dynamicVars = Object.keys(process.env).filter(
    (k) =>
      !orderedVars.includes(k) &&
      /(DATABASE|POSTGRES|SUPABASE).*URL/i.test(k),
  );

  let rawNonEmptyFound = false;
  const validCandidates: Array<{
    varName: string;
    connectionString: string;
    parsed: ReturnType<typeof parsePostgresUrlSafely>;
    score: number;
  }> = [];

  for (const name of [...orderedVars, ...dynamicVars]) {
    const raw = process.env[name];
    if (!raw || !raw.trim()) continue;
    rawNonEmptyFound = true;
    const cleaned = cleanDatabaseUrlInput(raw, name);
    if (!/^postgres(ql)?:\/\//i.test(cleaned)) continue;
    const parsed = parsePostgresUrlSafely(cleaned);
    const host = (parsed?.host || '').toLowerCase();
    const isLocal = !host || host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const isPooler = host.includes('pooler.supabase.com');
    const isDirectSupa = /^db\.[a-z0-9]+\.supabase\.co$/i.test(host);
    let score = isLocal ? 1 : 10;
    if (isPooler) score += 20;
    else if (!isLocal && !isDirectSupa) score += 10;
    else if (isDirectSupa) score += 5;
    validCandidates.push({ varName: name, connectionString: cleaned, parsed, score });
  }

  validCandidates.sort((a, b) => b.score - a.score);
  const best = validCandidates[0];
  if (best) {
    return {
      varName: best.varName,
      connectionString: best.connectionString,
      parsed: best.parsed,
      rawNonEmptyFound,
    };
  }
  return { varName: null, connectionString: '', parsed: null, rawNonEmptyFound };
}

function createDb(): DbAdapter {
  const resolved = resolveBestPostgresConnection();
  const connectionString = resolved.connectionString;
  if (!connectionString || !/^postgres(ql)?:\/\//i.test(connectionString)) {
    if (!resolved.rawNonEmptyFound) {
      console.warn('[Database] DATABASE_URL non défini — mode stockage local/mémoire actif pour PostgreSQL');
      dbConnectionDiagnostics = {
        configured: false,
        endpoint: null,
        selectedVarName: null,
        useSsl: false,
        isDirectSupabaseHost: false,
        parseIssue: 'DATABASE_URL non défini',
      };
    } else {
      console.warn('[Database] DATABASE_URL invalide (doit commencer par postgresql://) — mode stockage local/mémoire actif');
      dbConnectionDiagnostics = {
        configured: false,
        endpoint: null,
        selectedVarName: null,
        useSsl: false,
        isDirectSupabaseHost: false,
        parseIssue: 'DATABASE_URL invalide (doit commencer par postgresql:// ou postgres://)',
      };
    }
    return {
      isMock: true,
      query: async <T = Record<string, unknown>>() => ({ rows: [] as T[], rowCount: 0 }),
      connect: async () => ({
        query: async <T = Record<string, unknown>>() => ({ rows: [] as T[], rowCount: 0 }),
        release: () => {},
      }),
    };
  }

  try {
    const parsed = resolved.parsed || parsePostgresUrlSafely(connectionString);
    const sslHint =
      /supabase\.(co|com)|pooler\.supabase|sslmode=(require|verify-ca|verify-full)/i.test(connectionString) ||
      Boolean(parsed?.sslModeFromQuery && parsed.sslModeFromQuery !== 'disable');
    const useSsl =
      process.env.DATABASE_SSL === 'true' ||
      (process.env.DATABASE_SSL !== 'false' && sslHint);

    dbConnectionDiagnostics = {
      configured: true,
      endpoint: parsed ? `${parsed.host}:${parsed.port}/${parsed.database}` : 'custom-postgres',
      selectedVarName: resolved.varName,
      useSsl,
      isDirectSupabaseHost: Boolean(parsed?.host && /^db\.[a-z0-9]+\.supabase\.co$/i.test(parsed.host)),
      parseIssue: parsed ? null : 'Format URL PostgreSQL non standard',
    };

    const poolConfig = parsed
      ? {
          host: parsed.host,
          port: parsed.port,
          user: parsed.user,
          password: parsed.password,
          database: parsed.database,
          max: Number(process.env.DATABASE_POOL_SIZE || 10),
          connectionTimeoutMillis: 10000,
          idleTimeoutMillis: 30000,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
        }
      : {
          connectionString,
          max: Number(process.env.DATABASE_POOL_SIZE || 10),
          connectionTimeoutMillis: 10000,
          idleTimeoutMillis: 30000,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
        };

    const pool = new Pool(poolConfig);

    if (typeof (pool as unknown as { on?: (ev: string, fn: (err: Error) => void) => void }).on === 'function') {
      (pool as unknown as { on: (ev: string, fn: (err: Error) => void) => void }).on('error', (err: Error) => {
        console.warn('[Database] Erreur client PostgreSQL inactif (ignorée sans arrêt du serveur):', err.message);
      });
    }

    return {
      isMock: false,
      query: async <T = Record<string, unknown>>(text: string, params?: unknown[]) => {
        const result = await pool.query(text, params);
        return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
      },
      connect: async () => {
        const client = await pool.connect();
        return {
          query: async <T = Record<string, unknown>>(text: string, params?: unknown[]) => {
            const result = await client.query(text, params);
            return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
          },
          release: () => client.release(),
        };
      },
    };
  } catch (err) {
    console.warn('[Database] Connexion PostgreSQL impossible — mode stockage local/mémoire actif:', err);
    dbConnectionDiagnostics = {
      configured: false,
      endpoint: null,
      useSsl: false,
      isDirectSupabaseHost: false,
      parseIssue: err instanceof Error ? err.message : String(err),
    };
    return {
      isMock: true,
      query: async <T = Record<string, unknown>>() => ({ rows: [] as T[], rowCount: 0 }),
      connect: async () => ({
        query: async <T = Record<string, unknown>>() => ({ rows: [] as T[], rowCount: 0 }),
        release: () => {},
      }),
    };
  }
}

export const db = createDb();
