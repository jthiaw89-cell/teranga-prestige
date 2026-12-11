import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  Eye,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderOpen,
  Gavel,
  GitBranch,
  GraduationCap,
  Handshake,
  HeartHandshake,
  Home,
  Inbox,
  Landmark,
  Library,
  MapPin,
  Megaphone,
  Plane,
  Presentation,
  ScrollText,
  Settings,
  Settings2,
  Shield,
  Stamp,
  Target,
  UserCog,
  Users,
  Video,
} from 'lucide-react';
import { AccountingModule } from './components/AccountingModule';
import { ClientPortalModule } from './components/ClientPortalModule';
import { CommsDirectoryModule } from './components/CommsDirectoryModule';
import { CrmDocumentsModule } from './components/CrmDocumentsModule';
import { Dashboard } from './components/Dashboard';
import { DocumentTemplatesModule } from './components/DocumentTemplatesModule';
import { EmployeesModule } from './components/EmployeesModule';
import { EventOrganizerPortalModule } from './components/EventOrganizerPortalModule';
import { GedModule } from './components/GedModule';
import { HrLeavesModule } from './components/HrLeavesModule';
import { QrAttendancePortalPage } from './components/QrAttendancePortalPage';
import { InstructorPortalModule } from './components/InstructorPortalModule';
import { IntranetModule, type PendingTeamsCallJoinRequest } from './components/IntranetModule';
import { TeamsIncomingCallBanner } from './components/TeamsIncomingCallBanner';
import { LearnerPortalModule } from './components/LearnerPortalModule';
import { LearningStudioModule } from './components/LearningStudioModule';
import { LoginScreen, type AuthSessionSummary } from './components/LoginScreen';
import { MarketingModule } from './components/MarketingModule';
import { MissionsModule } from './components/MissionsModule';
import { NotificationsCenterModule } from './components/NotificationsCenterModule';
import { OperationsModule } from './components/OperationsModule';
import { OrgAdminModule } from './components/OrgAdminModule';
import { PlanningModule } from './components/PlanningModule';
import { ProviderPortalModule } from './components/ProviderPortalModule';
import { PvModule } from './components/PvModule';
import { ContractsModule } from './components/ContractsModule';
import { ReportsModule } from './components/ReportsModule';
import { SettingsModule } from './components/SettingsModule';
import { SignatureCeremonyPage } from './components/SignatureCeremonyPage';
import { SuperadminPortalModule } from './components/SuperadminPortalModule';
import { SuperadminTenantsTab } from './components/SuperadminTenantsTab';
import { TasksKanbanModule } from './components/TasksKanbanModule';
import { TrainingManagerPortalModule } from './components/TrainingManagerPortalModule';
import { WorkflowsModule } from './components/WorkflowsModule';
import { NgoProjectsModule } from './components/ngo/NgoProjectsModule';
import { NgoFieldBeneficiariesModule } from './components/ngo/NgoFieldBeneficiariesModule';
import { NgoPartnersFundraisingModule } from './components/ngo/NgoPartnersFundraisingModule';
import { NgoGovernanceCommsModule } from './components/ngo/NgoGovernanceCommsModule';
import { NgoDonorAuditorPortal } from './components/ngo/NgoDonorAuditorPortal';
import { PublicDepositPaymentPage } from './vitrine/PublicDepositPaymentPage';
import { PublicDonationPage } from './vitrine/PublicDonationPage';
import {
  PlatformShell,
  type SidebarNavItem,
} from './components/ui/dashboard-with-collapsible-sidebar';
import {
  buildAuthHeaders,
  clearAllSpaceTokens,
  getActiveOrganizationId,
  setActiveOrganizationId,
} from './lib/authHeaders';
import {
  ACCENT_PRESET_COLORS,
  applyRuntimeBrandingAndPrefs,
  applyShellThemeMode,
  resetRuntimeBrandingDom,
} from './lib/brandingTheme';
import { signOutSupabaseBrowser } from './lib/supabaseClient';
import { VitrineLayout } from './vitrine/VitrineLayout';
import { CourseDetailPage } from './vitrine/CourseDetailPage';
import { ServiceDetailPage } from './vitrine/ServiceDetailPage';
import {
  AProposPage,
  BureauNumeriquePage,
  ContactDemoPage,
  EvenementielPage,
  FormationPage,
  HomePage,
  SecuritePage,
  TarifsPage,
} from './vitrine/VitrinePages';
import { VerifyAttestationPage } from './vitrine/VerifyAttestationPage';
import type {
  AuthSpace,
  NotificationItem,
  NotificationsOverviewPayload,
  OrganizationOption,
  OrgThemeConfig,
  PublicShowcaseOverviewPayload,
  SettingsOverviewPayload,
  UserSettingsPreferences,
} from './types';

const EMPTY_ORGANIZATION: OrganizationOption = {
  id: '',
  name: 'Mon Organisation',
  sector: '',
  ninea: '',
  city: '',
};

export type ActiveSection =
  | 'dashboard'
  | 'ngo_projects'
  | 'ngo_finance'
  | 'ngo_reports'
  | 'ngo_field'
  | 'ngo_partners'
  | 'ngo_fundraising'
  | 'ngo_governance'
  | 'ngo_portal'
  | 'employees'
  | 'hr'
  | 'workflows'
  | 'ged'
  | 'comms'
  | 'operations'
  | 'missions'
  | 'reports'
  | 'pv'
  | 'contracts'
  | 'doc_templates'
  | 'org_admin'
  | 'settings'
  | 'notifications'
  | 'crm'
  | 'marketing'
  | 'accounting'
  | 'intranet'
  | 'events'
  | 'training'
  | 'learner'
  | 'instructor'
  | 'provider'
  | 'client'
  | 'superadmin'
  | 'tenants'
  | 'tasks'
  | 'planning'
  | 'learning';

const ALL_NAV_ITEMS: SidebarNavItem[] = [
  { id: 'dashboard', title: 'Mon Tableau de bord', icon: Home },
  { id: 'ngo_projects', title: 'Projets & Cadre logique', icon: FolderKanban, group: 'Projets & Bailleurs' },
  { id: 'ngo_finance', title: 'Dépenses, Achats & Devises', icon: Landmark, group: 'Projets & Bailleurs' },
  { id: 'ngo_reports', title: 'Rapports & Échéances', icon: FileSpreadsheet, group: 'Projets & Bailleurs' },
  { id: 'ngo_field', title: 'Terrain, Bénéficiaires & QR', icon: MapPin, group: 'Projets & Bailleurs' },
  { id: 'ngo_partners', title: 'Partenaires & Conventions', icon: Handshake, group: 'Projets & Bailleurs' },
  { id: 'ngo_fundraising', title: 'Collecte de fonds & Dons', icon: HeartHandshake, group: 'Projets & Bailleurs' },
  { id: 'ngo_governance', title: 'Gouvernance, Plaintes & Audit', icon: Gavel, group: 'Projets & Bailleurs' },
  { id: 'ngo_portal', title: 'Portail Bailleur / Auditeur', icon: Eye, group: 'Projets & Bailleurs' },
  { id: 'intranet', title: 'Teams & Équipes', icon: Video, group: 'Quotidien & Équipes' },
  { id: 'tasks', title: 'Tâches & Kanban', icon: CheckSquare, group: 'Quotidien & Équipes' },
  { id: 'planning', title: 'Planning', icon: CalendarClock, group: 'Quotidien & Équipes' },
  { id: 'missions', title: 'Ordres de Mission', icon: Plane, group: 'Quotidien & Équipes' },
  { id: 'reports', title: 'Rapports Mission & Travail', icon: FileCheck2, group: 'Quotidien & Équipes' },
  { id: 'pv', title: 'Rédacteur de PV', icon: ScrollText, group: 'Quotidien & Équipes' },
  { id: 'contracts', title: 'Rédacteur de Contrat', icon: FileSignature, group: 'Quotidien & Équipes' },
  { id: 'notifications', title: 'Notifications', icon: Bell, group: 'Quotidien & Équipes' },
  { id: 'employees', title: 'Gestion des Employés', icon: UserCog, group: 'RH & Documents' },
  { id: 'hr', title: 'RH, Congés & Pointage', icon: Users, group: 'RH & Documents' },
  { id: 'workflows', title: 'Demandes & Validations', icon: GitBranch, group: 'RH & Documents' },
  { id: 'ged', title: 'GED & Documents', icon: FolderOpen, group: 'RH & Documents' },
  { id: 'doc_templates', title: 'Modèles & Factures', icon: Stamp, group: 'RH & Documents' },
  { id: 'learning', title: 'Documentation & Apprentissage', icon: Library, group: 'RH & Documents' },
  { id: 'comms', title: 'Notes & Annuaire', icon: Megaphone, group: 'RH & Documents' },
  { id: 'operations', title: 'Courrier & Ressources', icon: Inbox, group: 'RH & Documents' },
  { id: 'crm', title: 'CRM & campagnes', icon: FileText, group: 'Activités & Portails' },
  { id: 'marketing', title: 'Marketing & Retargeting', icon: Target, group: 'Activités & Portails' },
  { id: 'accounting', title: 'SYSCOHADA', icon: Calculator, group: 'Activités & Portails' },
  { id: 'events', title: 'Portail Organisateur', icon: CalendarDays, group: 'Activités & Portails' },
  { id: 'training', title: 'Portail Responsable Formation', icon: GraduationCap, group: 'Activités & Portails' },
  { id: 'learner', title: 'Espace Apprenant', icon: BookOpen, group: 'Activités & Portails' },
  { id: 'instructor', title: 'Espace Formateur', icon: Presentation, group: 'Activités & Portails' },
  { id: 'provider', title: 'Espace Prestataires', icon: Briefcase, group: 'Activités & Portails' },
  { id: 'client', title: 'Mon Portail Client', icon: FileCheck2, group: 'Activités & Portails' },
  { id: 'superadmin', title: 'Superadmin & Utilisateurs', icon: Shield, group: 'Administration' },
  { id: 'tenants', title: 'Tenants & Facturation', icon: Building2, group: 'Administration' },
  { id: 'org_admin', title: 'Admin Org & Marque', icon: Settings2, group: 'Administration' },
  { id: 'settings', title: 'Paramètres & Accès', icon: Settings, group: 'Administration' },
];

const SECTION_META: Record<ActiveSection, { title: string }> = {
  dashboard: { title: 'Mon Tableau de bord personnel' },
  ngo_projects: { title: 'Projets, Cadre logique & Équipe projet' },
  ngo_finance: { title: 'Dépenses, Achats, Devises & Budgets' },
  ngo_reports: { title: 'Rapports Bailleurs & Échéancier' },
  ngo_field: { title: 'Terrain, Bénéficiaires, Distributions QR & Carte' },
  ngo_partners: { title: 'Partenaires, Sous-bénéficiaires & Conventions' },
  ngo_fundraising: { title: 'Collecte de fonds, Bailleurs & Dons publics' },
  ngo_governance: { title: 'Gouvernance, Chartes, Plaintes, Risques & Audit' },
  ngo_portal: { title: 'Portail Lecture Seule — Bailleur & Auditeur' },
  employees: { title: 'Gestion Complète des Employés (SIRH)' },
  hr: { title: 'RH, Congés & Pointage Sénégal' },
  workflows: { title: 'Demandes & Circuits de Validation' },
  ged: { title: 'GED & Coffre-Fort Documentaire' },
  learning: { title: 'Documentation & Apprentissage (RAG)' },
  comms: { title: 'Notes de Service, Sondages & Annuaire' },
  operations: { title: 'Courrier Institutionnel, Visiteurs & Ressources' },
  missions: { title: 'Ordres de Mission & Frais de Déplacement' },
  reports: { title: 'Outil de Rapports de Mission & Rapports de Travail' },
  pv: { title: 'Rédacteur de Procès-Verbaux (PV)' },
  contracts: { title: 'Rédacteur de Contrats & Conventions' },
  doc_templates: { title: 'Personnalisation Documents (Factures, Devis, Rapports)' },
  org_admin: { title: 'Administration Organisation & Marque Blanche' },
  settings: { title: 'Paramètres du Compte, Sécurité & Gestion des Accès' },
  notifications: { title: 'Centre de Notifications Intelligentes' },
  superadmin: { title: 'Administration Superadmin' },
  tenants: { title: 'Console Multi-Tenants & Facturation FCFA' },
  crm: { title: 'CRM & campagnes' },
  marketing: { title: 'Marketing & Retargeting' },
  accounting: { title: 'Comptabilité SYSCOHADA' },
  intranet: { title: 'Teams — Communication & Collaboration' },
  events: { title: 'Portail Organisateur d’Événements' },
  training: { title: 'Portail Responsable Formation' },
  learner: { title: 'Espace Apprenant B2B' },
  instructor: { title: 'Espace Formateur Pro' },
  provider: { title: 'Espace Prestataires Événementiels' },
  client: { title: 'Portail Client — Devis, Commandes & Factures' },
  tasks: { title: 'Gestion des Tâches & Tableau Kanban' },
  planning: { title: 'Planning & Agenda Unifié' },
};

function getAllowedSections(
  session: AuthSessionSummary,
  enabledModules?: string[],
): ActiveSection[] {
  if (session.accessMode === 'CUSTOM' && Array.isArray(session.customAllowedSections)) {
    const validKeys = new Set<string>(Object.keys(SECTION_META));
    const isIntranetOwner = session.space === 'intranet' && session.role === 'OWNER';
    const filtered = session.customAllowedSections.filter(
      (s) => validKeys.has(s) && !(isIntranetOwner && (s === 'events' || s === 'training')),
    ) as ActiveSection[];
    return Array.from(new Set([...filtered, 'settings'])) as ActiveSection[];
  }

  const isNgoActive =
    session.organizationType === 'ONG_ASSOCIATION' ||
    Boolean(session.ngoRole) ||
    Boolean(enabledModules?.includes('pack_ngo'));
  const packNgoExplicitlyDisabled =
    enabledModules !== undefined && !enabledModules.includes('pack_ngo');

  if (session.ngoRole) {
    if (packNgoExplicitlyDisabled && session.ngoRole !== 'NGO_COUNTRY_DIRECTOR') {
      return ['dashboard', 'notifications', 'settings'];
    }
    switch (session.ngoRole) {
      case 'NGO_COUNTRY_DIRECTOR':
        return [
          'dashboard',
          'ngo_projects',
          'ngo_finance',
          'ngo_reports',
          'ngo_field',
          'ngo_partners',
          'ngo_fundraising',
          'ngo_governance',
          'employees',
          'hr',
          'missions',
          'reports',
          'pv',
          'contracts',
          'workflows',
          'ged',
          'doc_templates',
          'comms',
          'operations',
          'tasks',
          'planning',
          'org_admin',
          'notifications',
          'settings',
        ];
      case 'NGO_PROJECT_MANAGER':
        return [
          'dashboard',
          'ngo_projects',
          'ngo_finance',
          'ngo_reports',
          'ngo_field',
          'ngo_partners',
          'missions',
          'reports',
          'pv',
          'contracts',
          'workflows',
          'ged',
          'doc_templates',
          'comms',
          'tasks',
          'planning',
          'notifications',
          'settings',
        ];
      case 'NGO_FINANCE_ADMIN':
        return [
          'dashboard',
          'ngo_finance',
          'ngo_projects',
          'ngo_reports',
          'accounting',
          'missions',
          'workflows',
          'ged',
          'doc_templates',
          'employees',
          'hr',
          'operations',
          'comms',
          'notifications',
          'settings',
        ];
      case 'NGO_MEAL':
        return [
          'dashboard',
          'ngo_projects',
          'ngo_field',
          'ngo_reports',
          'ngo_governance',
          'ged',
          'reports',
          'pv',
          'contracts',
          'tasks',
          'planning',
          'notifications',
          'settings',
        ];
      case 'NGO_FIELD_AGENT':
        return ['dashboard', 'ngo_field', 'missions', 'ged', 'comms', 'tasks', 'planning', 'notifications', 'settings'];
      case 'NGO_DONOR':
        return ['dashboard', 'ngo_portal', 'notifications', 'settings'];
      case 'NGO_PARTNER':
        return ['dashboard', 'ngo_partners', 'comms', 'notifications', 'settings'];
      case 'NGO_BOARD':
        return ['dashboard', 'ngo_governance', 'pv', 'comms', 'notifications', 'settings'];
      case 'NGO_AUDITOR':
        return ['dashboard', 'ngo_portal', 'ngo_governance', 'notifications', 'settings'];
      case 'NGO_VOLUNTEER':
        return [
          'dashboard',
          'ngo_projects',
          'ngo_governance',
          'missions',
          'comms',
          'tasks',
          'planning',
          'notifications',
          'settings',
        ];
    }
  }

  if (session.space === 'superadmin') {
    return ['dashboard', 'superadmin', 'tenants', 'settings'];
  }
  if (session.space === 'learner') {
    return ['dashboard', 'learner', 'learning', 'intranet', 'planning', 'notifications', 'settings'];
  }
  if (session.space === 'instructor') {
    return ['dashboard', 'instructor', 'learning', 'marketing', 'intranet', 'planning', 'notifications', 'settings'];
  }
  if (session.space === 'provider') {
    return ['dashboard', 'provider', 'learning', 'intranet', 'planning', 'notifications', 'settings'];
  }
  if (session.space === 'client') {
    return ['client', 'settings'];
  }
  if (session.space === 'accounting') {
    if (session.role === 'READ_ONLY') {
      return ['dashboard', 'accounting', 'crm', 'notifications', 'settings'];
    }
    return [
      'dashboard',
      'accounting',
      'crm',
      'missions',
      'reports',
      'pv',
      'contracts',
      'workflows',
      'ged',
      'doc_templates',
      'learning',
      'employees',
      'hr',
      'comms',
      'intranet',
      'tasks',
      'planning',
      'notifications',
      'settings',
    ];
  }
  const ngoOwnerExtras: ActiveSection[] = isNgoActive
    ? [
        'ngo_projects',
        'ngo_finance',
        'ngo_reports',
        'ngo_field',
        'ngo_partners',
        'ngo_fundraising',
        'ngo_governance',
      ]
    : [];
  if (session.role === 'OWNER') {
    return [
      'dashboard',
      ...ngoOwnerExtras,
      'employees',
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
      'org_admin',
      'tasks',
      'planning',
      'crm',
      'marketing',
      'accounting',
      'intranet',
      'notifications',
      'settings',
    ];
  }
  if (session.role === 'DIRECTION') {
    return [
      'dashboard',
      ...ngoOwnerExtras,
      'employees',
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
      'org_admin',
      'tasks',
      'planning',
      'crm',
      'marketing',
      'intranet',
      'events',
      'training',
      'notifications',
      'settings',
    ];
  }
  if (session.role === 'MANAGER') {
    return [
      'dashboard',
      ...ngoOwnerExtras,
      'employees',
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
      'intranet',
      'events',
      'training',
      'notifications',
      'settings',
    ];
  }
  return [
    'dashboard',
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
    'tasks',
    'planning',
    'intranet',
    'notifications',
    'settings',
  ];
}

function ConnexionRouteWrapper({
  session,
  onAuthenticated,
}: {
  session: AuthSessionSummary | null;
  onAuthenticated: (nextSession: AuthSessionSummary, targetSection?: ActiveSection) => void;
}) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const spaceParam = searchParams.get('space');
  const targetParam = searchParams.get('target') as ActiveSection | null;
  const initialSpace: AuthSpace | undefined =
    spaceParam === 'intranet' ||
    spaceParam === 'accounting' ||
    spaceParam === 'learner' ||
    spaceParam === 'instructor' ||
    spaceParam === 'provider' ||
    spaceParam === 'client' ||
    spaceParam === 'superadmin'
      ? spaceParam
      : undefined;

  if (session && !spaceParam) {
    return <Navigate to="/app" replace />;
  }

  return (
    <LoginScreen
      initialSpace={initialSpace}
      onBackToVitrine={() => navigate('/')}
      onAuthenticated={(nextSession, btnTarget) => {
        const chosenTarget = btnTarget && btnTarget !== 'dashboard' ? btnTarget : targetParam || btnTarget;
        onAuthenticated(nextSession, chosenTarget);
        navigate('/app');
      }}
    />
  );
}

function AppRouterContent() {
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState<AuthSessionSummary | null>(() => {
    try {
      const saved = sessionStorage.getItem('tpd_portal_session');
      if (!saved) return null;
      const parsed = JSON.parse(saved) as Partial<AuthSessionSummary>;
      if (!parsed.userId || !parsed.space) return null;
      return parsed as AuthSessionSummary;
    } catch {
      return null;
    }
  });
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    () => getActiveOrganizationId() || '',
  );
  const [saasOrganizations, setSaasOrganizations] = useState<OrganizationOption[] | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [recentNotifications, setRecentNotifications] = useState<NotificationItem[]>([]);
  const [activeBrandTheme, setActiveBrandTheme] = useState<OrgThemeConfig | null>(null);
  const [activeUserPrefs, setActiveUserPrefs] = useState<UserSettingsPreferences | null>(null);
  const [orgEnabledModules, setOrgEnabledModules] = useState<string[] | undefined>(undefined);
  const [pendingTeamsCall, setPendingTeamsCall] = useState<PendingTeamsCallJoinRequest | null>(null);
  const hydratedUserThemeRef = useRef<string | null>(null);
  const pendingDefaultLandingRef = useRef<boolean>(false);

  const brandCustomName = activeBrandTheme?.displayName || undefined;
  const brandLogoUrl = activeBrandTheme?.logoUrl;
  const brandAccentColor = useMemo(() => {
    if (activeUserPrefs?.accentPreset === 'custom' && activeUserPrefs.customAccentHex) {
      return activeUserPrefs.customAccentHex;
    }
    if (
      activeUserPrefs?.accentPreset &&
      activeUserPrefs.accentPreset !== 'org_default' &&
      activeUserPrefs.accentPreset !== 'custom'
    ) {
      return ACCENT_PRESET_COLORS[activeUserPrefs.accentPreset]?.hex;
    }
    if (activeBrandTheme?.useWhiteLabelColors !== false && activeBrandTheme?.primaryColor) {
      return activeBrandTheme.primaryColor;
    }
    return undefined;
  }, [activeBrandTheme, activeUserPrefs]);

  const [showcaseOverview, setShowcaseOverview] = useState<PublicShowcaseOverviewPayload | null>(
    null,
  );

  const fetchShowcaseOverview = useCallback(() => {
    fetch('/api/public/showcase-overview')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PublicShowcaseOverviewPayload | null) => {
        if (d) setShowcaseOverview(d);
      })
      .catch(() => {
        // graceful fallback inside Vitrine widgets
      });
  }, []);

  useEffect(() => {
    fetchShowcaseOverview();
  }, [fetchShowcaseOverview, location.pathname]);

  const fetchShellSync = useCallback(async () => {
    if (!session) {
      setUnreadNotificationsCount(0);
      setRecentNotifications([]);
      return;
    }
    const headers = buildAuthHeaders(session.space, false);
    const allowed = getAllowedSections(session);
    try {
      const [notifRes, brandRes, settingsRes, meRes, saasCtxRes] = await Promise.allSettled([
        session.space !== 'superadmin' && allowed.includes('notifications')
          ? fetch('/api/notifications/overview', { headers, credentials: 'include' })
          : Promise.resolve(null),
        fetch('/api/branding/active', { headers, credentials: 'include' }),
        fetch('/api/settings/overview', { headers, credentials: 'include' }),
        fetch(`/api/${session.space}/auth/me`, { headers, credentials: 'include' }),
        fetch('/api/saas/context', { headers, credentials: 'include' }),
      ]);

      if (saasCtxRes.status === 'fulfilled' && saasCtxRes.value && saasCtxRes.value.ok) {
        const ctxData = (await saasCtxRes.value.json()) as {
          organizations?: Array<{
            organizationId: string;
            organizationName: string;
            organizationType?: string;
            logoUrl?: string;
            roleCode?: string;
          }>;
          context?: { enabledModules?: string[]; organizationId?: string };
        };
        if (Array.isArray(ctxData.organizations) && ctxData.organizations.length > 0) {
          setSaasOrganizations(
            ctxData.organizations.map((o) => ({
              id: o.organizationId,
              name: o.organizationName,
              sector: o.roleCode || o.organizationType || 'Organisation',
              ninea: 'MULTI-TENANT',
              city: 'Sénégal',
              logoUrl: o.logoUrl,
            })),
          );
        }
      }

      if (notifRes.status === 'fulfilled' && notifRes.value && notifRes.value.ok) {
        const notifData = (await notifRes.value.json()) as NotificationsOverviewPayload;
        setUnreadNotificationsCount(notifData.unreadCount);
        setRecentNotifications(notifData.notifications.slice(0, 6));
      } else if (session.space === 'superadmin' || !allowed.includes('notifications')) {
        setUnreadNotificationsCount(0);
        setRecentNotifications([]);
      }

      let resolvedOrgTheme: OrgThemeConfig | null = null;
      if (brandRes.status === 'fulfilled' && brandRes.value && brandRes.value.ok) {
        const brandData = (await brandRes.value.json()) as { theme?: OrgThemeConfig };
        if (brandData.theme) {
          resolvedOrgTheme = brandData.theme;
          setActiveBrandTheme(brandData.theme);
          if (Array.isArray(brandData.theme.enabledModules)) {
            setOrgEnabledModules(brandData.theme.enabledModules);
          }
        }
      }

      if (settingsRes.status === 'fulfilled' && settingsRes.value && settingsRes.value.ok) {
        const settingsData = (await settingsRes.value.json()) as SettingsOverviewPayload;
        if (settingsData.whiteLabel && !resolvedOrgTheme) {
          resolvedOrgTheme = settingsData.whiteLabel;
          setActiveBrandTheme(settingsData.whiteLabel);
        }
        if (settingsData.preferences) {
          setActiveUserPrefs(settingsData.preferences);
          if (hydratedUserThemeRef.current !== session.userId) {
            hydratedUserThemeRef.current = session.userId;
            const initialMode =
              settingsData.preferences.themeMode ||
              resolvedOrgTheme?.defaultThemeMode ||
              'light';
            applyShellThemeMode(initialMode);
          }
          if (pendingDefaultLandingRef.current) {
            pendingDefaultLandingRef.current = false;
            const candidate = settingsData.preferences.defaultLandingSection as ActiveSection | undefined;
            const updatedAllowed = getAllowedSections(session, resolvedOrgTheme?.enabledModules);
            if (candidate && updatedAllowed.includes(candidate)) {
              setActiveSection(candidate);
            }
          }
        }
      }

      if (meRes.status === 'fulfilled' && meRes.value && (meRes.value.status === 401 || meRes.value.status === 403)) {
        clearAllSpaceTokens();
        sessionStorage.removeItem('tpd_portal_session');
        setActiveOrganizationId(null);
        setSession(null);
        return;
      }

      if (meRes.status === 'fulfilled' && meRes.value && meRes.value.ok) {
        const meData = (await meRes.value.json()) as {
          user?: {
            name?: string;
            email?: string;
            role?: string;
            ngoRole?: AuthSessionSummary['ngoRole'];
            title?: string;
            jobTitle?: string;
            specialty?: string;
            roleTitle?: string;
            avatarUrl?: string;
            companyLogoUrl?: string;
            accessMode?: 'ROLE_DEFAULT' | 'CUSTOM';
            customAllowedSections?: string[];
          };
        };
        if (meData.user) {
          const u = meData.user;
          const nextSubtitle = u.title || u.jobTitle || u.specialty || u.roleTitle;
          setSession((prev) => {
            if (!prev) return prev;
            const changed =
              u.avatarUrl !== prev.avatarUrl ||
              (u.companyLogoUrl !== undefined && u.companyLogoUrl !== prev.companyLogoUrl) ||
              (u.name && u.name !== prev.name) ||
              (u.email && u.email !== prev.email) ||
              (u.role && u.role !== prev.role) ||
              u.ngoRole !== prev.ngoRole ||
              (nextSubtitle !== undefined && nextSubtitle !== prev.subtitle) ||
              u.accessMode !== prev.accessMode ||
              JSON.stringify(u.customAllowedSections || []) !== JSON.stringify(prev.customAllowedSections || []);
            if (!changed) return prev;
            const updated: AuthSessionSummary = {
              ...prev,
              name: u.name || prev.name,
              email: u.email || prev.email,
              role: u.role || prev.role,
              ngoRole: u.ngoRole,
              subtitle: nextSubtitle ?? prev.subtitle,
              avatarUrl: u.avatarUrl,
              companyLogoUrl: u.companyLogoUrl ?? prev.companyLogoUrl,
              accessMode: u.accessMode,
              customAllowedSections: u.customAllowedSections,
            };
            sessionStorage.setItem('tpd_portal_session', JSON.stringify(updated));
            return updated;
          });
        }
      }
    } catch {
      // silent sync
    }
  }, [session]);

  useEffect(() => {
    void fetchShellSync();
  }, [fetchShellSync, activeSection]);

  useEffect(() => {
    if (session || typeof window === 'undefined') return;
    const hasOAuthHash = window.location.hash.includes('access_token=');
    const hasOAuthQuery =
      window.location.search.includes('code=') ||
      window.location.search.includes('error_description=');
    const hasPendingSpace = (() => {
      try {
        return sessionStorage.getItem('tpd_supabase_google_oauth_space') !== null;
      } catch {
        return false;
      }
    })();
    if ((hasOAuthHash || hasOAuthQuery || hasPendingSpace) && location.pathname !== '/connexion') {
      navigate('/connexion', { replace: true });
    }
  }, [session, location.pathname, navigate]);

  useEffect(() => {
    if (!session) {
      resetRuntimeBrandingDom();
      return;
    }
    const allowed = getAllowedSections(session, orgEnabledModules);
    const safeSec: ActiveSection = allowed.includes(activeSection)
      ? activeSection
      : allowed[0] || 'dashboard';
    applyRuntimeBrandingAndPrefs({
      orgTheme: activeBrandTheme,
      userPrefs: activeUserPrefs,
      pageTitle: SECTION_META[safeSec]?.title,
      isAuthenticated: true,
    });
  }, [session, activeSection, activeBrandTheme, activeUserPrefs, orgEnabledModules]);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    if (!session) return;
    await fetch('/api/notifications/read-all', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
    });
    void fetchShellSync();
  }, [fetchShellSync, session]);

  const handleAvatarUpdated = useCallback((targetUserId: string, avatarUrl?: string) => {
    setSession((prev) => {
      if (!prev || prev.userId !== targetUserId) return prev;
      const updated = { ...prev, avatarUrl };
      sessionStorage.setItem('tpd_portal_session', JSON.stringify(updated));
      return updated;
    });
  }, []);

  const handleUpdateUserAvatar = useCallback(
    async (dataUrl: string | null) => {
      if (!session) return;
      const res = await fetch('/api/profile/avatar', {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      const payload = (await res.json()) as { error?: string; avatarUrl?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Échec de mise à jour de la photo.');
      }
      handleAvatarUpdated(session.userId, payload.avatarUrl);
    },
    [handleAvatarUpdated, session],
  );

  const allowedSections = useMemo(
    () => (session ? getAllowedSections(session, orgEnabledModules) : []),
    [session, orgEnabledModules],
  );

  const visibleNavItems = useMemo(
    () =>
      ALL_NAV_ITEMS.filter((item) => allowedSections.includes(item.id as ActiveSection)).map(
        (item) =>
          item.id === 'notifications' && unreadNotificationsCount > 0
            ? { ...item, notifs: unreadNotificationsCount }
            : item,
      ),
    [allowedSections, unreadNotificationsCount],
  );

  const personalOrgs = useMemo(() => {
    if (saasOrganizations && saasOrganizations.length > 0) {
      return saasOrganizations;
    }
    if (!session) return [];
    return [
      {
        id: session.organizationId,
        name: session.organizationName,
        subtitle: session.subtitle || session.role,
        logoUrl: session.companyLogoUrl || brandLogoUrl,
      },
    ];
  }, [session, brandLogoUrl, saasOrganizations]);

  const currentOrg: OrganizationOption = useMemo(() => {
    if (!session) return EMPTY_ORGANIZATION;
    const match = (saasOrganizations || []).find((o) => o.id === selectedOrgId);
    if (match) {
      return match.id === session.organizationId && brandLogoUrl !== undefined
        ? { ...match, logoUrl: brandLogoUrl }
        : match;
    }
    return {
      id: session.organizationId,
      name: session.organizationName,
      sector: session.subtitle || session.role,
      ninea: 'COMPTE',
      city: 'Sénégal',
      logoUrl: session.companyLogoUrl || brandLogoUrl,
    };
  }, [selectedOrgId, session, brandLogoUrl, saasOrganizations]);

  const handleSelectOrganization = useCallback(
    async (orgId: string) => {
      setSelectedOrgId(orgId);
      setActiveOrganizationId(orgId);
      if (!session) return;
      try {
        const res = await fetch('/api/saas/auth/switch-organization', {
          method: 'POST',
          headers: buildAuthHeaders(session.space, true),
          credentials: 'include',
          body: JSON.stringify({ organizationId: orgId }),
        });
        if (res.ok) {
          const payload = (await res.json()) as {
            organization?: { id: string; name: string; enabledModules?: string[] };
          };
          if (payload.organization) {
            setSession((prev) => {
              if (!prev) return prev;
              const updated: AuthSessionSummary = {
                ...prev,
                organizationId: payload.organization!.id,
                organizationName: payload.organization!.name,
              };
              sessionStorage.setItem('tpd_portal_session', JSON.stringify(updated));
              return updated;
            });
            if (Array.isArray(payload.organization.enabledModules)) {
              setOrgEnabledModules(payload.organization.enabledModules);
            }
          }
          void fetchShellSync();
        }
      } catch {
        // silent switch fallback
      }
    },
    [session, fetchShellSync],
  );

  function handleAuthenticated(nextSession: AuthSessionSummary, targetSection?: ActiveSection) {
    sessionStorage.setItem('tpd_portal_session', JSON.stringify(nextSession));
    const activeOrg = nextSession.organizationId || '';
    setActiveOrganizationId(activeOrg || null);
    hydratedUserThemeRef.current = null;
    pendingDefaultLandingRef.current = !targetSection || targetSection === 'dashboard';
    setSession(nextSession);
    setSelectedOrgId(activeOrg);
    const allowed = getAllowedSections(nextSession);
    const fallbackSection: ActiveSection = allowed.includes('dashboard')
      ? 'dashboard'
      : allowed[0] || 'dashboard';
    setActiveSection(
      targetSection && allowed.includes(targetSection) ? targetSection : fallbackSection,
    );
    setActiveBrandTheme(null);
    setActiveUserPrefs(null);
    setSaasOrganizations(null);
  }

  async function handleSignOut() {
    clearAllSpaceTokens();
    setActiveOrganizationId(null);
    resetRuntimeBrandingDom();
    await Promise.allSettled([
      signOutSupabaseBrowser(),
      fetch('/api/intranet/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/accounting/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/learner/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/instructor/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/provider/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/client/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/superadmin/auth/logout', { method: 'POST', credentials: 'include' }),
    ]);
    hydratedUserThemeRef.current = null;
    pendingDefaultLandingRef.current = false;
    setSession(null);
    setSaasOrganizations(null);
    setActiveSection('dashboard');
    setUnreadNotificationsCount(0);
    setRecentNotifications([]);
    setActiveBrandTheme(null);
    setActiveUserPrefs(null);
    setOrgEnabledModules(undefined);
    navigate('/connexion');
  }

  const renderPlatformApp = () => {
    if (!session) {
      return <Navigate to="/connexion" replace />;
    }

    const safeSection: ActiveSection = allowedSections.includes(activeSection)
      ? activeSection
      : allowedSections[0] || 'dashboard';
    const meta = SECTION_META[safeSection];

    return (
      <PlatformShell
        key={session.userId}
        brandTitle={brandCustomName || session.organizationName}
        brandSubtitle={activeBrandTheme?.brandSubtitle?.trim() || session.subtitle || session.role}
        brandLogoUrl={brandLogoUrl ?? currentOrg.logoUrl}
        organizations={personalOrgs.map((o) => ({
          id: o.id,
          name: o.id === session.organizationId && brandCustomName ? brandCustomName : o.name,
          subtitle:
            o.id === session.organizationId && activeBrandTheme?.brandSubtitle?.trim()
              ? activeBrandTheme.brandSubtitle.trim()
              : 'subtitle' in o
              ? o.subtitle
              : o.sector,
          logoUrl:
            o.id === session.organizationId && brandLogoUrl !== undefined
              ? brandLogoUrl
              : o.logoUrl,
        }))}
        selectedOrganizationId={currentOrg.id}
        onSelectOrganization={(orgId) => void handleSelectOrganization(orgId)}
        navItems={visibleNavItems}
        activeId={safeSection}
        onSelectNav={(id) => {
          if (allowedSections.includes(id as ActiveSection)) {
            setActiveSection(id as ActiveSection);
          }
        }}
        pageTitle={meta.title}
        userName={session.name}
        userRole={session.role}
        userAvatarUrl={session.avatarUrl}
        onUpdateUserAvatar={handleUpdateUserAvatar}
        onSignOut={() => void handleSignOut()}
        unreadNotificationsCount={unreadNotificationsCount}
        recentNotifications={recentNotifications}
        onOpenNotifications={
          allowedSections.includes('notifications')
            ? () => setActiveSection('notifications')
            : undefined
        }
        onMarkAllNotificationsRead={
          allowedSections.includes('notifications')
            ? () => void handleMarkAllNotificationsRead()
            : undefined
        }
        onOpenVitrine={() => navigate('/')}
        onOpenSettings={() => setActiveSection('settings')}
        accentColor={brandAccentColor}
        defaultSidebarCollapsed={activeUserPrefs?.sidebarCollapsedDefault}
        hidePlatformWatermark={activeBrandTheme?.hidePlatformWatermark}
        legalEntityName={activeBrandTheme?.legalEntityName}
        supportEmail={activeBrandTheme?.supportEmail}
        supportPhone={activeBrandTheme?.supportPhone}
      >
        {safeSection === 'dashboard' && (
          <Dashboard
            key={`dash-${session.userId}`}
            session={session}
            organization={currentOrg}
            allowedSections={allowedSections}
            onNavigate={(section) => {
              if (allowedSections.includes(section as ActiveSection)) {
                setActiveSection(section as ActiveSection);
              }
            }}
          />
        )}
        {safeSection === 'ngo_projects' && (
          <NgoProjectsModule key={`ngo-prj-${session.userId}`} session={session} initialTab="projects" />
        )}
        {safeSection === 'ngo_finance' && (
          <NgoProjectsModule key={`ngo-fin-${session.userId}`} session={session} initialTab="finance" />
        )}
        {safeSection === 'ngo_reports' && (
          <NgoProjectsModule key={`ngo-rpt-${session.userId}`} session={session} initialTab="reports" />
        )}
        {safeSection === 'ngo_field' && (
          <NgoFieldBeneficiariesModule key={`ngo-fld-${session.userId}`} session={session} />
        )}
        {safeSection === 'ngo_partners' && (
          <NgoPartnersFundraisingModule
            key={`ngo-prt-${session.userId}`}
            session={session}
            initialTab="partners"
          />
        )}
        {safeSection === 'ngo_fundraising' && (
          <NgoPartnersFundraisingModule
            key={`ngo-fnd-${session.userId}`}
            session={session}
            initialTab="fundraising"
          />
        )}
        {safeSection === 'ngo_governance' && (
          <NgoGovernanceCommsModule key={`ngo-gov-${session.userId}`} session={session} />
        )}
        {safeSection === 'ngo_portal' && (
          <NgoDonorAuditorPortal key={`ngo-ptl-${session.userId}`} session={session} />
        )}
        {safeSection === 'employees' && (
          <EmployeesModule
            key={`emp-${session.userId}`}
            session={session}
            onNavigateHr={() => setActiveSection('hr')}
            onAvatarUpdated={handleAvatarUpdated}
          />
        )}
        {safeSection === 'hr' && (
          <HrLeavesModule
            key={`hr-${session.userId}`}
            session={session}
            onAvatarUpdated={handleAvatarUpdated}
          />
        )}
        {safeSection === 'workflows' && (
          <WorkflowsModule key={`wf-${session.userId}`} session={session} />
        )}
        {safeSection === 'ged' && <GedModule key={`ged-${session.userId}`} session={session} />}
        {safeSection === 'learning' && (
          <LearningStudioModule key={`lrn-studio-${session.userId}`} session={session} />
        )}
        {safeSection === 'comms' && (
          <CommsDirectoryModule key={`comms-${session.userId}`} session={session} />
        )}
        {safeSection === 'operations' && (
          <OperationsModule key={`ops-${session.userId}`} session={session} />
        )}
        {safeSection === 'missions' && (
          <MissionsModule key={`mis-${session.userId}`} session={session} />
        )}
        {safeSection === 'reports' && (
          <ReportsModule
            key={`rpt-${session.userId}`}
            session={session}
            organization={currentOrg}
            onCustomizeTemplates={
              allowedSections.includes('doc_templates')
                ? () => setActiveSection('doc_templates')
                : undefined
            }
          />
        )}
        {safeSection === 'pv' && (
          <PvModule key={`pv-${session.userId}`} session={session} organization={currentOrg} />
        )}
        {safeSection === 'contracts' && (
          <ContractsModule key={`ctr-${session.userId}`} session={session} organization={currentOrg} />
        )}
        {safeSection === 'doc_templates' && (
          <DocumentTemplatesModule
            key={`doctpl-${session.userId}`}
            session={session}
            onThemeUpdated={(theme) => {
              setActiveBrandTheme(theme);
              if (Array.isArray(theme.enabledModules)) {
                setOrgEnabledModules(theme.enabledModules);
              }
            }}
          />
        )}
        {safeSection === 'org_admin' && (
          <OrgAdminModule
            key={`org-${session.userId}`}
            session={session}
            onThemeUpdated={(theme) => {
              setActiveBrandTheme(theme);
              if (Array.isArray(theme.enabledModules)) {
                setOrgEnabledModules(theme.enabledModules);
              }
            }}
          />
        )}
        {safeSection === 'settings' && (
          <SettingsModule
            key={`set-${session.userId}`}
            session={session}
            allowedSections={allowedSections}
            onSessionUpdated={(patch) => {
              setSession((prev) => {
                if (!prev) return prev;
                const updated = { ...prev, ...patch };
                sessionStorage.setItem('tpd_portal_session', JSON.stringify(updated));
                return updated;
              });
            }}
            onOrgModulesUpdated={(modules) => setOrgEnabledModules(modules)}
            onWhiteLabelUpdated={(theme) => {
              setActiveBrandTheme(theme);
              if (Array.isArray(theme.enabledModules)) {
                setOrgEnabledModules(theme.enabledModules);
              }
            }}
            onPreferencesUpdated={(prefs) => setActiveUserPrefs(prefs)}
            onOpenOrgAdmin={
              allowedSections.includes('org_admin') ? () => setActiveSection('org_admin') : undefined
            }
          />
        )}
        {safeSection === 'notifications' && (
          <NotificationsCenterModule
            key={`notif-${session.userId}`}
            session={session}
            onUnreadCountChange={(count) => setUnreadNotificationsCount(count)}
            onNavigateSection={(sec) => {
              if (allowedSections.includes(sec as ActiveSection)) {
                setActiveSection(sec as ActiveSection);
              }
            }}
          />
        )}
        {safeSection === 'crm' && (
          <CrmDocumentsModule
            key={`crm-${session.userId}`}
            organization={currentOrg}
            session={session}
            onCustomizeTemplates={
              allowedSections.includes('doc_templates')
                ? () => setActiveSection('doc_templates')
                : undefined
            }
          />
        )}
        {safeSection === 'marketing' && (
          <MarketingModule key={`mkt-${session.userId}`} session={session} organization={currentOrg} />
        )}
        {safeSection === 'accounting' && <AccountingModule key={`acc-${session.userId}`} />}
        {safeSection === 'intranet' && (
          <IntranetModule
            key={`int-${session.userId}`}
            session={session}
            organization={currentOrg}
            pendingCallToJoin={pendingTeamsCall}
            onPendingCallHandled={() => setPendingTeamsCall(null)}
          />
        )}
        {safeSection === 'events' && (
          <EventOrganizerPortalModule key={`ev-${session.userId}`} organization={currentOrg} session={session} />
        )}
        {safeSection === 'training' && (
          <TrainingManagerPortalModule key={`tr-${session.userId}`} organization={currentOrg} session={session} />
        )}
        {safeSection === 'learner' && <LearnerPortalModule key={`lrn-${session.userId}`} />}
        {safeSection === 'instructor' && <InstructorPortalModule key={`inst-${session.userId}`} />}
        {safeSection === 'provider' && <ProviderPortalModule key={`prov-${session.userId}`} />}
        {safeSection === 'client' && (
          <ClientPortalModule key={`cli-${session.userId}`} session={session} />
        )}
        {safeSection === 'superadmin' && (
          <SuperadminPortalModule
            key={`sup-${session.userId}`}
            session={session}
            initialTab="users"
          />
        )}
        {safeSection === 'tenants' && (
          <SuperadminTenantsTab key={`ten-${session.userId}`} session={session} />
        )}
        {safeSection === 'tasks' && (
          <TasksKanbanModule
            key={`tsk-${session.userId}`}
            session={session}
            onNavigatePlanning={() => setActiveSection('planning')}
          />
        )}
        {safeSection === 'planning' && (
          <PlanningModule
            key={`pln-${session.userId}`}
            session={session}
            onNavigateTasks={() => setActiveSection('tasks')}
          />
        )}
        <TeamsIncomingCallBanner
          session={session}
          enabled={allowedSections.includes('intranet') && safeSection !== 'intranet'}
          onAcceptCall={(req) => {
            setPendingTeamsCall(req);
            setActiveSection('intranet');
          }}
        />
      </PlatformShell>
    );
  };

  return (
    <Routes>
      <Route
        path="/"
        element={
          <VitrineLayout session={session}>
            <HomePage liveData={showcaseOverview} />
          </VitrineLayout>
        }
      />
      <Route
        path="/bureau-numerique"
        element={
          <VitrineLayout session={session}>
            <BureauNumeriquePage />
          </VitrineLayout>
        }
      />
      <Route
        path="/evenementiel"
        element={
          <VitrineLayout session={session}>
            <EvenementielPage
              liveData={showcaseOverview}
              onRefreshLiveData={fetchShowcaseOverview}
            />
          </VitrineLayout>
        }
      />
      <Route
        path="/evenementiel/prestation/:serviceId"
        element={
          <VitrineLayout session={session}>
            <ServiceDetailPage
              liveData={showcaseOverview}
              onRefreshLiveData={fetchShowcaseOverview}
            />
          </VitrineLayout>
        }
      />
      <Route
        path="/formation"
        element={
          <VitrineLayout session={session}>
            <FormationPage
              liveData={showcaseOverview}
              onRefreshLiveData={fetchShowcaseOverview}
            />
          </VitrineLayout>
        }
      />
      <Route
        path="/formation/cours/:courseId"
        element={
          <VitrineLayout session={session}>
            <CourseDetailPage
              liveData={showcaseOverview}
              onRefreshLiveData={fetchShowcaseOverview}
            />
          </VitrineLayout>
        }
      />
      <Route
        path="/securite"
        element={
          <VitrineLayout session={session}>
            <SecuritePage />
          </VitrineLayout>
        }
      />
      <Route
        path="/tarifs"
        element={
          <VitrineLayout session={session}>
            <TarifsPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/a-propos"
        element={
          <VitrineLayout session={session}>
            <AProposPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/demander-une-demo"
        element={
          <VitrineLayout session={session}>
            <ContactDemoPage defaultMode="demo" />
          </VitrineLayout>
        }
      />
      <Route
        path="/contact"
        element={
          <VitrineLayout session={session}>
            <ContactDemoPage defaultMode="contact" />
          </VitrineLayout>
        }
      />
      <Route
        path="/verifier-attestation"
        element={
          <VitrineLayout session={session}>
            <VerifyAttestationPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/verifier-attestation/:code"
        element={
          <VitrineLayout session={session}>
            <VerifyAttestationPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/pointage-qr"
        element={
          <QrAttendancePortalPage
            session={session}
            onAuthenticated={handleAuthenticated}
            onSignOut={handleSignOut}
          />
        }
      />
      <Route path="/signer/:token" element={<SignatureCeremonyPage />} />
      <Route
        path="/dons"
        element={
          <VitrineLayout session={session}>
            <PublicDonationPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/paiement-acompte"
        element={
          <VitrineLayout session={session}>
            <PublicDepositPaymentPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/paiement-acompte/:token"
        element={
          <VitrineLayout session={session}>
            <PublicDepositPaymentPage />
          </VitrineLayout>
        }
      />
      <Route
        path="/portail-client"
        element={
          session?.space === 'client' ? (
            <Navigate to="/app" replace />
          ) : (
            <LoginScreen
              initialSpace="client"
              onBackToVitrine={() => navigate('/')}
              onAuthenticated={(nextSession, btnTarget) => {
                handleAuthenticated(nextSession, btnTarget);
                navigate('/app');
              }}
            />
          )
        }
      />
      <Route
        path="/connexion"
        element={
          <ConnexionRouteWrapper session={session} onAuthenticated={handleAuthenticated} />
        }
      />
      <Route path="/app" element={renderPlatformApp()} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppRouterContent />
    </HashRouter>
  );
}
