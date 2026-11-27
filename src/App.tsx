import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Settings2,
  Shield,
  Target,
  UserCog,
  Users,
  Video,
} from 'lucide-react';
import { AccountingModule } from './components/AccountingModule';
import { CommsDirectoryModule } from './components/CommsDirectoryModule';
import { CrmDocumentsModule } from './components/CrmDocumentsModule';
import { Dashboard } from './components/Dashboard';
import { EmployeesModule } from './components/EmployeesModule';
import { EventOrganizerPortalModule } from './components/EventOrganizerPortalModule';
import { GedModule } from './components/GedModule';
import { HrLeavesModule } from './components/HrLeavesModule';
import { QrAttendancePortalPage } from './components/QrAttendancePortalPage';
import { InstructorPortalModule } from './components/InstructorPortalModule';
import { IntranetModule } from './components/IntranetModule';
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
import { ReportsModule } from './components/ReportsModule';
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
import { PublicDonationPage } from './vitrine/PublicDonationPage';
import {
  PlatformShell,
  type SidebarNavItem,
} from './components/ui/dashboard-with-collapsible-sidebar';
import { buildAuthHeaders, clearAllSpaceTokens } from './lib/authHeaders';
import { useFirebase } from './lib/FirebaseProvider';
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
  OrgAdminOverviewPayload,
  OrganizationOption,
  PublicShowcaseOverviewPayload,
} from './types';

const ORGANIZATIONS: OrganizationOption[] = [
  {
    id: 'tpd-demo-intranet',
    name: 'Teranga Prestige Digital',
    sector: 'Direction & Services Corporate',
    ninea: '000148720 2G1',
    city: 'Dakar, Sénégal',
    logoUrl: '/src/assets/images/logo_org_teranga_1795100810532.jpg',
  },
  {
    id: 'teranga-events',
    name: 'Teranga Prestige Événementiel',
    sector: 'Sommets, Protocoles & Scénographie',
    ninea: '005892104 1C4',
    city: 'Diamniadio, Sénégal',
    logoUrl: '/src/assets/images/logo_company_teranex_1795100810852.jpg',
  },
  {
    id: 'teranga-academy',
    name: 'Institut Teranga Formation',
    sector: 'Formation Professionnelle & Certifications',
    ninea: '006741920 3B2',
    city: 'Dakar Plateau, Sénégal',
    logoUrl: '/src/assets/images/logo_org_academy_1795100810596.jpg',
  },
  {
    id: 'ong-teranga-solidarite',
    name: 'ONG Teranga Solidarité',
    sector: 'Action Humanitaire, Eau, Éducation & Santé',
    ninea: 'ONG-SN-2026-014',
    city: 'Dakar · Matam · Kolda · Ziguinchor',
    logoUrl: '/src/assets/images/logo_org_teranga_1795100810532.jpg',
  },
];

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
  | 'org_admin'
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
  { id: 'employees', title: 'Gestion des Employés', icon: UserCog },
  { id: 'hr', title: 'RH, Congés & Pointage', icon: Users },
  { id: 'missions', title: 'Ordres de Mission', icon: Plane },
  { id: 'reports', title: 'Rapports Mission & Travail', icon: FileCheck2 },
  { id: 'workflows', title: 'Demandes & Validations', icon: GitBranch },
  { id: 'ged', title: 'GED & Documents', icon: FolderOpen },
  { id: 'learning', title: 'Documentation & Apprentissage', icon: Library },
  { id: 'comms', title: 'Notes & Annuaire', icon: Megaphone },
  { id: 'operations', title: 'Courrier & Ressources', icon: Inbox },
  { id: 'tasks', title: 'Tâches & Kanban', icon: CheckSquare },
  { id: 'planning', title: 'Planning', icon: CalendarClock },
  { id: 'superadmin', title: 'Superadmin & Utilisateurs', icon: Shield },
  { id: 'tenants', title: 'Tenants & Facturation', icon: Building2 },
  { id: 'org_admin', title: 'Admin Org & Marque', icon: Settings2 },
  { id: 'crm', title: 'CRM & campagnes', icon: FileText },
  { id: 'marketing', title: 'Marketing & Retargeting', icon: Target },
  { id: 'accounting', title: 'SYSCOHADA', icon: Calculator },
  { id: 'intranet', title: 'Teams & Équipes', icon: Video },
  { id: 'events', title: 'Portail Organisateur', icon: CalendarDays },
  { id: 'training', title: 'Portail Responsable Formation', icon: GraduationCap },
  { id: 'learner', title: 'Espace Apprenant', icon: BookOpen },
  { id: 'instructor', title: 'Espace Formateur', icon: Presentation },
  { id: 'provider', title: 'Espace Prestataires', icon: Briefcase },
  { id: 'notifications', title: 'Notifications', icon: Bell },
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
  org_admin: { title: 'Administration Organisation & Marque Blanche' },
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
  tasks: { title: 'Gestion des Tâches & Tableau Kanban' },
  planning: { title: 'Planning & Agenda Unifié' },
};

function getAllowedSections(
  session: AuthSessionSummary,
  enabledModules?: string[],
): ActiveSection[] {
  const isNgoActive =
    session.organizationType === 'ONG_ASSOCIATION' ||
    Boolean(session.ngoRole) ||
    Boolean(enabledModules?.includes('pack_ngo'));
  const packNgoExplicitlyDisabled =
    enabledModules !== undefined && !enabledModules.includes('pack_ngo');

  if (session.ngoRole) {
    if (packNgoExplicitlyDisabled && session.ngoRole !== 'NGO_COUNTRY_DIRECTOR') {
      return ['dashboard', 'notifications'];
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
          'workflows',
          'ged',
          'comms',
          'operations',
          'tasks',
          'planning',
          'org_admin',
          'notifications',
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
          'workflows',
          'ged',
          'comms',
          'tasks',
          'planning',
          'notifications',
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
          'employees',
          'hr',
          'operations',
          'comms',
          'notifications',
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
          'tasks',
          'planning',
          'notifications',
        ];
      case 'NGO_FIELD_AGENT':
        return ['dashboard', 'ngo_field', 'missions', 'ged', 'comms', 'tasks', 'planning', 'notifications'];
      case 'NGO_DONOR':
        return ['dashboard', 'ngo_portal', 'notifications'];
      case 'NGO_PARTNER':
        return ['dashboard', 'ngo_partners', 'comms', 'notifications'];
      case 'NGO_BOARD':
        return ['dashboard', 'ngo_governance', 'comms', 'notifications'];
      case 'NGO_AUDITOR':
        return ['dashboard', 'ngo_portal', 'ngo_governance', 'notifications'];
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
        ];
    }
  }

  if (session.space === 'superadmin') {
    return ['dashboard', 'superadmin', 'tenants'];
  }
  if (session.space === 'learner') {
    return ['dashboard', 'learner', 'learning', 'intranet', 'planning', 'notifications'];
  }
  if (session.space === 'instructor') {
    return ['dashboard', 'instructor', 'learning', 'marketing', 'intranet', 'planning', 'notifications'];
  }
  if (session.space === 'provider') {
    return ['dashboard', 'provider', 'learning', 'intranet', 'planning', 'notifications'];
  }
  if (session.space === 'accounting') {
    if (session.role === 'READ_ONLY') {
      return ['dashboard', 'accounting', 'crm', 'notifications'];
    }
    return [
      'dashboard',
      'accounting',
      'crm',
      'missions',
      'reports',
      'workflows',
      'ged',
      'learning',
      'employees',
      'hr',
      'comms',
      'intranet',
      'tasks',
      'planning',
      'notifications',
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
      'workflows',
      'ged',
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
      'events',
      'training',
      'notifications',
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
      'workflows',
      'ged',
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
      'workflows',
      'ged',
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
    ];
  }
  return [
    'dashboard',
    'hr',
    'missions',
    'reports',
    'workflows',
    'ged',
    'learning',
    'comms',
    'tasks',
    'planning',
    'intranet',
    'notifications',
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
  const [selectedOrgId, setSelectedOrgId] = useState<string>(ORGANIZATIONS[0].id);
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [recentNotifications, setRecentNotifications] = useState<NotificationItem[]>([]);
  const [brandAccentColor, setBrandAccentColor] = useState<string | undefined>(undefined);
  const [brandCustomName, setBrandCustomName] = useState<string | undefined>(undefined);
  const [brandLogoUrl, setBrandLogoUrl] = useState<string | undefined>(undefined);
  const [orgEnabledModules, setOrgEnabledModules] = useState<string[] | undefined>(undefined);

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
    if (session.space === 'superadmin') {
      setUnreadNotificationsCount(0);
      setRecentNotifications([]);
      try {
        const meRes = await fetch('/api/superadmin/auth/me', { headers, credentials: 'include' });
        if (meRes.ok) {
          const meData = (await meRes.json()) as { user?: { avatarUrl?: string } };
          if (meData.user && meData.user.avatarUrl !== session.avatarUrl) {
            setSession((prev) => {
              if (!prev) return prev;
              const updated = { ...prev, avatarUrl: meData.user?.avatarUrl };
              sessionStorage.setItem('tpd_portal_session', JSON.stringify(updated));
              return updated;
            });
          }
        }
      } catch {
        // silent sync
      }
      return;
    }
    const allowed = getAllowedSections(session);
    try {
      const [notifRes, adminRes, meRes] = await Promise.allSettled([
        allowed.includes('notifications')
          ? fetch('/api/notifications/overview', { headers, credentials: 'include' })
          : Promise.resolve(null),
        allowed.includes('org_admin')
          ? fetch('/api/org-admin/overview', { headers, credentials: 'include' })
          : Promise.resolve(null),
        fetch(`/api/${session.space}/auth/me`, { headers, credentials: 'include' }),
      ]);
      if (notifRes.status === 'fulfilled' && notifRes.value && notifRes.value.ok) {
        const notifData = (await notifRes.value.json()) as NotificationsOverviewPayload;
        setUnreadNotificationsCount(notifData.unreadCount);
        setRecentNotifications(notifData.notifications.slice(0, 6));
      } else if (!allowed.includes('notifications')) {
        setUnreadNotificationsCount(0);
        setRecentNotifications([]);
      }
      if (adminRes.status === 'fulfilled' && adminRes.value && adminRes.value.ok) {
        const orgData = (await adminRes.value.json()) as OrgAdminOverviewPayload;
        if (orgData.theme?.primaryColor) {
          setBrandAccentColor(orgData.theme.primaryColor);
        }
        if (orgData.theme?.displayName && session.space === 'intranet') {
          setBrandCustomName(orgData.theme.displayName);
        }
        if (Array.isArray(orgData.theme?.enabledModules)) {
          setOrgEnabledModules(orgData.theme.enabledModules);
        }
        setBrandLogoUrl(orgData.theme?.logoUrl);
      }
      if (meRes.status === 'fulfilled' && meRes.value && meRes.value.ok) {
        const meData = (await meRes.value.json()) as {
          user?: { avatarUrl?: string; companyLogoUrl?: string };
        };
        if (meData.user && meData.user.avatarUrl !== session.avatarUrl) {
          setSession((prev) => {
            if (!prev) return prev;
            const updated = {
              ...prev,
              avatarUrl: meData.user?.avatarUrl,
              companyLogoUrl: meData.user?.companyLogoUrl ?? prev.companyLogoUrl,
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

  const { authReady, firebaseUser, syncWorkspaceNow, signOutFirebase } = useFirebase();

  useEffect(() => {
    void fetchShellSync();
  }, [fetchShellSync, activeSection]);

  useEffect(() => {
    if (!session || !authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    void syncWorkspaceNow(session).then(() => {
      void fetchShellSync();
    });
  }, [session, authReady, firebaseUser, syncWorkspaceNow, fetchShellSync]);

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
    if (!session) return ORGANIZATIONS;
    if (session.space === 'intranet' && session.role === 'OWNER') {
      return ORGANIZATIONS;
    }
    return [
      {
        id: session.organizationId,
        name: session.organizationName,
        subtitle: session.subtitle || session.role,
        logoUrl:
          session.companyLogoUrl ||
          brandLogoUrl ||
          ORGANIZATIONS.find((o) => o.id === session.organizationId)?.logoUrl,
      },
    ];
  }, [session, brandLogoUrl]);

  const currentOrg: OrganizationOption = useMemo(() => {
    if (!session) return ORGANIZATIONS[0];
    const match = ORGANIZATIONS.find((o) => o.id === selectedOrgId);
    if (session.space === 'intranet' && session.role === 'OWNER' && match) {
      return match.id === session.organizationId && brandLogoUrl !== undefined
        ? { ...match, logoUrl: brandLogoUrl }
        : match;
    }
    return {
      id: session.organizationId,
      name: session.organizationName,
      sector: session.subtitle || session.role,
      ninea: 'COMPTE PERSONNEL',
      city: 'Dakar, Sénégal',
      logoUrl: session.companyLogoUrl || brandLogoUrl,
    };
  }, [selectedOrgId, session, brandLogoUrl]);

  function handleAuthenticated(nextSession: AuthSessionSummary, targetSection?: ActiveSection) {
    sessionStorage.setItem('tpd_portal_session', JSON.stringify(nextSession));
    setSession(nextSession);
    setSelectedOrgId(nextSession.organizationId || ORGANIZATIONS[0].id);
    const allowed = getAllowedSections(nextSession);
    setActiveSection(targetSection && allowed.includes(targetSection) ? targetSection : 'dashboard');
    setBrandAccentColor(undefined);
    setBrandCustomName(undefined);
    setBrandLogoUrl(nextSession.companyLogoUrl);
  }

  async function handleSignOut() {
    clearAllSpaceTokens();
    await Promise.allSettled([
      signOutFirebase(),
      fetch('/api/intranet/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/accounting/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/learner/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/instructor/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/provider/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/superadmin/auth/logout', { method: 'POST', credentials: 'include' }),
    ]);
    setSession(null);
    setActiveSection('dashboard');
    setUnreadNotificationsCount(0);
    setRecentNotifications([]);
    setBrandAccentColor(undefined);
    setBrandCustomName(undefined);
    setBrandLogoUrl(undefined);
    setOrgEnabledModules(undefined);
    navigate('/connexion');
  }

  const renderPlatformApp = () => {
    if (!session) {
      return <Navigate to="/connexion" replace />;
    }

    const safeSection: ActiveSection = allowedSections.includes(activeSection)
      ? activeSection
      : 'dashboard';
    const meta = SECTION_META[safeSection];

    return (
      <PlatformShell
        key={session.userId}
        brandTitle={brandCustomName || session.organizationName}
        brandSubtitle={session.subtitle || session.role}
        brandLogoUrl={currentOrg.logoUrl || brandLogoUrl}
        organizations={personalOrgs.map((o) => ({
          id: o.id,
          name: o.name,
          subtitle: 'subtitle' in o ? o.subtitle : o.sector,
          logoUrl:
            o.id === session.organizationId && brandLogoUrl !== undefined
              ? brandLogoUrl
              : o.logoUrl,
        }))}
        selectedOrganizationId={currentOrg.id}
        onSelectOrganization={setSelectedOrgId}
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
        accentColor={brandAccentColor}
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
          <ReportsModule key={`rpt-${session.userId}`} session={session} organization={currentOrg} />
        )}
        {safeSection === 'org_admin' && (
          <OrgAdminModule
            key={`org-${session.userId}`}
            session={session}
            onThemeUpdated={(color, displayName, logoUrl) => {
              setBrandAccentColor(color);
              setBrandCustomName(displayName);
              setBrandLogoUrl(logoUrl);
            }}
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
          <CrmDocumentsModule key={`crm-${session.userId}`} organization={currentOrg} session={session} />
        )}
        {safeSection === 'marketing' && (
          <MarketingModule key={`mkt-${session.userId}`} session={session} organization={currentOrg} />
        )}
        {safeSection === 'accounting' && <AccountingModule key={`acc-${session.userId}`} />}
        {safeSection === 'intranet' && (
          <IntranetModule key={`int-${session.userId}`} session={session} organization={currentOrg} />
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
      <Route
        path="/dons"
        element={
          <VitrineLayout session={session}>
            <PublicDonationPage />
          </VitrineLayout>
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
