import { store } from './db.js';
import { getCahierCollections } from './cahierModules.js';
import { getClientPortalCollections } from './clientPortalModule.js';
import { getEmployeesList } from './employeesModule.js';
import { getLearningStudioCollections } from './learningStudioModule.js';
import { getMarketingCollections } from './marketingModule.js';
import { getNgoState } from './ngo/ngoRoutes.js';
import { getPublicShowcaseCollections } from './publicShowcaseModule.js';
import { getPvCollections } from './pvModule.js';
import { getTeamsCollections } from './teamsModule.js';
import { getTriPartyCollections } from './triPartyChannelModule.js';

export interface DemoSeedSummary {
  addedTotal: number;
  addedByModule: Record<string, number>;
  countsByModule: Record<string, number>;
}

export function getDemoPlatformStats(): Record<string, number> {
  const cahier = getCahierCollections();
  const learning = getLearningStudioCollections();
  const triParty = getTriPartyCollections();
  const pv = getPvCollections();
  const teams = getTeamsCollections();
  const marketing = getMarketingCollections();
  const showcase = getPublicShowcaseCollections();
  const clientPortal = getClientPortalCollections();
  const ngo = getNgoState();
  const employees = getEmployeesList();

  return {
    learningNotebooks: learning.notebooksStore.length,
    triPartyChannels: triParty.triPartyChannels.length,
    accountingAccounts: store.accountingAccounts.length,
    accountingEntries: store.accountingEntries.length,
    crmContacts: store.crmContacts.length,
    crmDocuments: store.crmDocuments.length,
    crmCampaigns: store.crmCampaigns.length,
    crmFollowUps: store.crmFollowUps.length,
    crmActivities: store.crmActivities.length,
    platformEvents: store.platformEvents.length,
    tasks: store.tasks.length,
    planningEntries: store.planningEntries.length,
    auditLogs: store.auditLogs.length,
    intranetMessages: store.intranetMessages.length,
    intranetForumTopics: store.intranetForumTopics.length,
    learnerCourses: store.learnerCourses.length,
    learnerCourseQuestions: store.learnerCourseQuestions.length,
    learnerLessonNotes: store.learnerLessonNotes.length,
    instructorCourses: store.instructorCourses.length,
    instructorModuleReports: store.instructorModuleReports.length,
    trainingRequests: store.trainingRequests.length,
    providerOffers: store.providerOffers.length,
    providerRequests: store.providerRequests.length,
    providerBudgetEnvelopes: store.providerBudgetEnvelopes.length,
    providerBudgetExpenses: store.providerBudgetExpenses.length,
    employees: employees.length,
    hrProfiles: cahier.hrProfiles.length,
    leaveRequests: cahier.leaveRequests.length,
    hrAttestations: cahier.hrAttestations.length,
    workflowInstances: cahier.workflowInstances.length,
    gedDocuments: cahier.gedDocuments.length,
    officialMemos: cahier.officialMemos.length,
    internalPolls: cahier.internalPolls.length,
    institutionalMail: cahier.institutionalMail.length,
    visitorLogs: cahier.visitorLogs.length,
    sharedBookings: cahier.sharedBookings.length,
    missionOrders: cahier.missionOrders.length,
    workReports: cahier.workReports.length,
    procesVerbaux: pv.procesVerbaux.length,
    notificationsList: cahier.notificationsList.length,
    tenantsList: cahier.tenantsList.length,
    tenantInvoices: cahier.tenantInvoices.length,
    supportTickets: cahier.supportTickets.length,
    teamsConversations: teams.teamsConversations.length,
    teamsMessages: teams.teamsMessages.length,
    teamsMeetings: teams.teamsMeetings.length,
    teamsCollabDocs: teams.teamsCollabDocs.length,
    teamsSharedFiles: teams.teamsSharedFiles.length,
    marketingCampaigns: marketing.marketingCampaigns.length,
    marketingAutomations: marketing.marketingAutomations.length,
    marketingDispatches: marketing.marketingDispatches.length,
    publicDemoRequests: showcase.publicDemoRequests.length,
    clientAccessDispatches: clientPortal.accessDispatches.length,
    clientNotifications: clientPortal.clientNotifications.length,
    ngoProjects: ngo.projects.length,
    ngoDonations: ngo.donations.length,
    ngoBoardMeetings: ngo.boardMeetings.length,
    ngoComplaints: ngo.complaints.length,
    ngoRiskIncidents: ngo.riskIncidents.length,
    ngoLessonsLearned: ngo.lessonsLearned.length,
    ngoGeneratedReports: ngo.generatedReports.length,
  };
}

export function ensureComprehensiveDemoData(): DemoSeedSummary {
  return {
    addedTotal: 0,
    addedByModule: {},
    countsByModule: getDemoPlatformStats(),
  };
}
