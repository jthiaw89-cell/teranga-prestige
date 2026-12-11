import type {
  NgoBeneficiary,
  NgoBoardMeeting,
  NgoBudgetLine,
  NgoComplaint,
  NgoDistribution,
  NgoDonation,
  NgoDonationCampaign,
  NgoDonor,
  NgoDonorDeadline,
  NgoDonorReportTemplate,
  NgoExpense,
  NgoFieldFormSubmission,
  NgoFxRate,
  NgoGeneratedDonorReport,
  NgoGrantOpportunity,
  NgoIndicator,
  NgoLessonLearned,
  NgoLogframeNode,
  NgoPartner,
  NgoPolicy,
  NgoProject,
  NgoProjectAllocation,
  NgoPurchaseRequest,
  NgoRiskIncident,
  NgoStockItem,
  NgoTerminologyConfig,
  NgoTimesheet,
  NgoVehicleLog,
} from '../../src/types.js';
import type { IntranetUser } from '../db.js';

export const DEFAULT_NGO_TERMINOLOGY: NgoTerminologyConfig = {
  projectLabel: 'Projet',
  donorLabel: 'Bailleur',
  conventionLabel: 'Convention',
  beneficiaryLabel: 'Bénéficiaire',
  partnerLabel: 'Partenaire',
  countryOfficeLabel: 'Bureau pays',
  interventionZoneLabel: "Zone d'intervention",
};

export interface NgoStateStore {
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
}

export function buildDemoNgoUsers(): IntranetUser[] {
  return [];
}

export function createInitialNgoState(): NgoStateStore {
  return {
    fxRates: [],
    donors: [],
    projects: [],
    logframeNodes: [],
    indicators: [],
    budgetLines: [],
    deadlines: [],
    reportTemplates: [],
    generatedReports: [],
    expenses: [],
    purchaseRequests: [],
    vehicleLogs: [],
    allocations: [],
    timesheets: [],
    fieldSubmissions: [],
    beneficiaries: [],
    stockItems: [],
    distributions: [],
    partners: [],
    grantPipeline: [],
    donationCampaigns: [],
    donations: [],
    boardMeetings: [],
    policies: [],
    complaints: [],
    riskIncidents: [],
    lessonsLearned: [],
  };
}
