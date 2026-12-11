-- ============================================================================
-- Migration 003 : Fonctions de sécurité & Row Level Security (RLS) stricte
-- Isolation multi-tenant au niveau PostgreSQL
-- ============================================================================

-- ============================================================================
-- 1. FONCTIONS HELPERS SECURITY DEFINER (search_path verrouillé)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.id
  FROM public.profiles p
  WHERE p.auth_user_id = auth.uid() OR p.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_saas_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    (
      SELECT p.is_saas_admin = TRUE
        AND p.account_status = 'ACTIVE'
      FROM public.profiles p
      WHERE p.auth_user_id = auth.uid() OR p.id = auth.uid()
      LIMIT 1
    ),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.saas_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.saas_role
  FROM public.profiles p
  WHERE (p.auth_user_id = auth.uid() OR p.id = auth.uid())
    AND p.is_saas_admin = TRUE
    AND p.account_status = 'ACTIVE'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.profiles p ON p.id = om.user_id
    JOIN public.organizations o ON o.id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND (p.auth_user_id = auth.uid() OR p.id = auth.uid())
      AND p.account_status = 'ACTIVE'
      AND om.status = 'ACTIVE'
      AND o.status IN ('TRIAL', 'ACTIVE')
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id UUID, p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.profiles p ON p.id = om.user_id
    JOIN public.organizations o ON o.id = om.organization_id
    LEFT JOIN public.member_role_assignments mra ON mra.member_id = om.id
    LEFT JOIN public.roles r ON r.id = mra.role_id
    WHERE om.organization_id = p_org_id
      AND (p.auth_user_id = auth.uid() OR p.id = auth.uid())
      AND p.account_status = 'ACTIVE'
      AND om.status = 'ACTIVE'
      AND o.status IN ('TRIAL', 'ACTIVE')
      AND (
        om.legacy_role = ANY(p_roles)
        OR r.code = ANY(p_roles)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id UUID, p_permission_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    public.is_saas_admin()
    OR public.has_org_role(p_org_id, ARRAY['ORG_OWNER', 'OWNER'])
    OR EXISTS (
      SELECT 1
      FROM public.organization_members om
      JOIN public.profiles p ON p.id = om.user_id
      JOIN public.organizations o ON o.id = om.organization_id
      JOIN public.member_role_assignments mra ON mra.member_id = om.id
      JOIN public.role_permissions rp ON rp.role_id = mra.role_id
      JOIN public.permissions perm ON perm.id = rp.permission_id
      WHERE om.organization_id = p_org_id
        AND (p.auth_user_id = auth.uid() OR p.id = auth.uid())
        AND p.account_status = 'ACTIVE'
        AND om.status = 'ACTIVE'
        AND o.status IN ('TRIAL', 'ACTIVE')
        AND perm.code = p_permission_code
    );
$$;

CREATE OR REPLACE FUNCTION public.is_org_module_enabled(p_org_id UUID, p_module_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    (
      SELECT om.is_enabled
      FROM public.organization_modules om
      WHERE om.organization_id = p_org_id
        AND om.module_key = p_module_key
      LIMIT 1
    ),
    TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.current_profile_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_saas_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.saas_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_org_member(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_org_role(UUID, TEXT[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_org_permission(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_org_module_enabled(UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_saas_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.saas_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_member(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_org_role(UUID, TEXT[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_org_permission(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_module_enabled(UUID, TEXT) TO authenticated, service_role;

-- ============================================================================
-- 2. ACTIVATION RLS SUR TOUTES LES TABLES
-- ============================================================================

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saas_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saas_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. POLITIQUES RLS PAR TABLE
-- ============================================================================

-- PROFILES (anti-auto-élévation de privilège)
DROP POLICY IF EXISTS profiles_select_self_or_colleague_or_admin ON public.profiles;
CREATE POLICY profiles_select_self_or_colleague_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR id = auth.uid()
    OR public.is_saas_admin()
    OR EXISTS (
      SELECT 1
      FROM public.organization_members om1
      JOIN public.organization_members om2 ON om1.organization_id = om2.organization_id
      WHERE om1.user_id = public.current_profile_id()
        AND om2.user_id = profiles.id
        AND om1.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS profiles_update_self_safe ON public.profiles;
CREATE POLICY profiles_update_self_safe ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid() OR id = auth.uid())
  WITH CHECK (
    (auth_user_id = auth.uid() OR id = auth.uid())
    AND is_saas_admin = (SELECT p.is_saas_admin FROM public.profiles p WHERE p.id = profiles.id)
    AND saas_role IS NOT DISTINCT FROM (SELECT p.saas_role FROM public.profiles p WHERE p.id = profiles.id)
    AND account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = profiles.id)
  );

DROP POLICY IF EXISTS profiles_admin_all ON public.profiles;
CREATE POLICY profiles_admin_all ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

-- USER PREFERENCES & SESSIONS
DROP POLICY IF EXISTS user_prefs_owner ON public.user_preferences;
CREATE POLICY user_prefs_owner ON public.user_preferences
  FOR ALL TO authenticated
  USING (user_id = public.current_profile_id() OR public.is_saas_admin())
  WITH CHECK (user_id = public.current_profile_id() OR public.is_saas_admin());

DROP POLICY IF EXISTS user_sessions_owner ON public.user_sessions;
CREATE POLICY user_sessions_owner ON public.user_sessions
  FOR ALL TO authenticated
  USING (user_id = public.current_profile_id() OR public.is_saas_admin())
  WITH CHECK (user_id = public.current_profile_id() OR public.is_saas_admin());

-- ORGANIZATIONS
DROP POLICY IF EXISTS orgs_select_member_or_admin ON public.organizations;
CREATE POLICY orgs_select_member_or_admin ON public.organizations
  FOR SELECT TO authenticated
  USING (public.is_org_member(id) OR public.is_saas_admin());

DROP POLICY IF EXISTS orgs_update_owner_or_admin ON public.organizations;
CREATE POLICY orgs_update_owner_or_admin ON public.organizations
  FOR UPDATE TO authenticated
  USING (public.has_org_permission(id, 'settings.manage') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(id, 'settings.manage') OR public.is_saas_admin());

DROP POLICY IF EXISTS orgs_admin_manage ON public.organizations;
CREATE POLICY orgs_admin_manage ON public.organizations
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

-- ORGANIZATION SETTINGS & MODULES
DROP POLICY IF EXISTS org_settings_select ON public.organization_settings;
CREATE POLICY org_settings_select ON public.organization_settings
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_saas_admin());

DROP POLICY IF EXISTS org_settings_write ON public.organization_settings;
CREATE POLICY org_settings_write ON public.organization_settings
  FOR ALL TO authenticated
  USING (public.has_org_permission(organization_id, 'settings.manage') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'settings.manage') OR public.is_saas_admin());

DROP POLICY IF EXISTS org_modules_select ON public.organization_modules;
CREATE POLICY org_modules_select ON public.organization_modules
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_saas_admin());

DROP POLICY IF EXISTS org_modules_write ON public.organization_modules;
CREATE POLICY org_modules_write ON public.organization_modules
  FOR ALL TO authenticated
  USING (public.has_org_permission(organization_id, 'settings.manage') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'settings.manage') OR public.is_saas_admin());

-- ROLES & PERMISSIONS
DROP POLICY IF EXISTS permissions_read ON public.permissions;
CREATE POLICY permissions_read ON public.permissions
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS roles_select ON public.roles;
CREATE POLICY roles_select ON public.roles
  FOR SELECT TO authenticated
  USING (
    organization_id IS NULL
    OR public.is_org_member(organization_id)
    OR public.is_saas_admin()
  );

DROP POLICY IF EXISTS roles_manage ON public.roles;
CREATE POLICY roles_manage ON public.roles
  FOR ALL TO authenticated
  USING (
    (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'roles.manage'))
    OR public.is_saas_admin()
  )
  WITH CHECK (
    (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'roles.manage'))
    OR public.is_saas_admin()
  );

DROP POLICY IF EXISTS role_permissions_select ON public.role_permissions;
CREATE POLICY role_permissions_select ON public.role_permissions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND (r.organization_id IS NULL OR public.is_org_member(r.organization_id) OR public.is_saas_admin())
    )
  );

DROP POLICY IF EXISTS role_permissions_manage ON public.role_permissions;
CREATE POLICY role_permissions_manage ON public.role_permissions
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND ((r.organization_id IS NOT NULL AND public.has_org_permission(r.organization_id, 'roles.manage')) OR public.is_saas_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND ((r.organization_id IS NOT NULL AND public.has_org_permission(r.organization_id, 'roles.manage')) OR public.is_saas_admin())
    )
  );

-- MEMBERS, ROLE ASSIGNMENTS, INVITATIONS
DROP POLICY IF EXISTS org_members_select ON public.organization_members;
CREATE POLICY org_members_select ON public.organization_members
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR user_id = public.current_profile_id() OR public.is_saas_admin());

DROP POLICY IF EXISTS org_members_manage ON public.organization_members;
CREATE POLICY org_members_manage ON public.organization_members
  FOR ALL TO authenticated
  USING (public.has_org_permission(organization_id, 'users.manage') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'users.manage') OR public.is_saas_admin());

DROP POLICY IF EXISTS mra_select ON public.member_role_assignments;
CREATE POLICY mra_select ON public.member_role_assignments
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_saas_admin());

DROP POLICY IF EXISTS mra_manage ON public.member_role_assignments;
CREATE POLICY mra_manage ON public.member_role_assignments
  FOR ALL TO authenticated
  USING (public.has_org_permission(organization_id, 'roles.manage') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'roles.manage') OR public.is_saas_admin());

DROP POLICY IF EXISTS invitations_select ON public.organization_invitations;
CREATE POLICY invitations_select ON public.organization_invitations
  FOR SELECT TO authenticated
  USING (
    public.has_org_permission(organization_id, 'users.invite')
    OR LOWER(email) = LOWER(COALESCE((auth.jwt() ->> 'email'), ''))
    OR public.is_saas_admin()
  );

DROP POLICY IF EXISTS invitations_manage ON public.organization_invitations;
CREATE POLICY invitations_manage ON public.organization_invitations
  FOR ALL TO authenticated
  USING (public.has_org_permission(organization_id, 'users.invite') OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'users.invite') OR public.is_saas_admin());

-- PLANS, SUBSCRIPTIONS, SAAS BILLING
DROP POLICY IF EXISTS plans_read_active ON public.plans;
CREATE POLICY plans_read_active ON public.plans
  FOR SELECT TO authenticated
  USING (is_active = TRUE OR public.is_saas_admin());

DROP POLICY IF EXISTS plans_admin_write ON public.plans;
CREATE POLICY plans_admin_write ON public.plans
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select ON public.subscriptions
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_saas_admin());

DROP POLICY IF EXISTS subscriptions_admin_write ON public.subscriptions;
CREATE POLICY subscriptions_admin_write ON public.subscriptions
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

DROP POLICY IF EXISTS subscription_events_select ON public.subscription_events;
CREATE POLICY subscription_events_select ON public.subscription_events
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'billing.view') OR public.is_saas_admin());

DROP POLICY IF EXISTS saas_invoices_select ON public.saas_invoices;
CREATE POLICY saas_invoices_select ON public.saas_invoices
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'billing.view') OR public.is_saas_admin());

DROP POLICY IF EXISTS saas_payments_select ON public.saas_payments;
CREATE POLICY saas_payments_select ON public.saas_payments
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'billing.view') OR public.is_saas_admin());

-- AUDIT & SECURITY LOGS (lecture contrôlée, écriture backend privilégié)
DROP POLICY IF EXISTS audit_logs_select ON public.audit_logs;
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    public.is_saas_admin()
    OR (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'audit.view'))
  );

DROP POLICY IF EXISTS security_events_select ON public.security_events;
CREATE POLICY security_events_select ON public.security_events
  FOR SELECT TO authenticated
  USING (
    public.is_saas_admin()
    OR (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'audit.view'))
  );

DROP POLICY IF EXISTS login_events_select ON public.login_events;
CREATE POLICY login_events_select ON public.login_events
  FOR SELECT TO authenticated
  USING (user_id = public.current_profile_id() OR public.is_saas_admin());

-- DOCUMENTS & CATEGORIES
DROP POLICY IF EXISTS doc_cats_all ON public.document_categories;
CREATE POLICY doc_cats_all ON public.document_categories
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'documents.manage') OR public.is_saas_admin());

DROP POLICY IF EXISTS documents_select ON public.documents;
CREATE POLICY documents_select ON public.documents
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'documents.view') OR public.is_saas_admin());

DROP POLICY IF EXISTS documents_insert ON public.documents;
CREATE POLICY documents_insert ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'documents.upload') OR public.is_saas_admin());

DROP POLICY IF EXISTS documents_update_delete ON public.documents;
CREATE POLICY documents_update_delete ON public.documents
  FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id, 'documents.manage') OR owner_user_id = public.current_profile_id() OR public.is_saas_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'documents.manage') OR owner_user_id = public.current_profile_id() OR public.is_saas_admin());

DROP POLICY IF EXISTS documents_delete ON public.documents;
CREATE POLICY documents_delete ON public.documents
  FOR DELETE TO authenticated
  USING (public.has_org_permission(organization_id, 'documents.delete') OR public.is_saas_admin());

-- NOTIFICATIONS
DROP POLICY IF EXISTS notifications_select_update ON public.notifications;
CREATE POLICY notifications_select_update ON public.notifications
  FOR ALL TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND (recipient_user_id IS NULL OR recipient_user_id = public.current_profile_id())
  )
  WITH CHECK (
    public.is_org_member(organization_id)
    AND (recipient_user_id IS NULL OR recipient_user_id = public.current_profile_id())
  );

DROP POLICY IF EXISTS notif_prefs_owner ON public.notification_preferences;
CREATE POLICY notif_prefs_owner ON public.notification_preferences
  FOR ALL TO authenticated
  USING (user_id = public.current_profile_id() OR public.is_saas_admin())
  WITH CHECK (user_id = public.current_profile_id() OR public.is_saas_admin());

-- SYSTEM SETTINGS & FEATURE FLAGS
DROP POLICY IF EXISTS system_settings_admin ON public.system_settings;
CREATE POLICY system_settings_admin ON public.system_settings
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

DROP POLICY IF EXISTS feature_flags_read ON public.feature_flags;
CREATE POLICY feature_flags_read ON public.feature_flags
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS feature_flags_admin ON public.feature_flags;
CREATE POLICY feature_flags_admin ON public.feature_flags
  FOR ALL TO authenticated
  USING (public.is_saas_admin())
  WITH CHECK (public.is_saas_admin());

-- TABLES MÉTIERS MULTI-TENANTS (Isolation organisation + module + permission)
DROP POLICY IF EXISTS crm_contacts_tenant_policy ON public.crm_contacts;
CREATE POLICY crm_contacts_tenant_policy ON public.crm_contacts
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'clients.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'clients.manage'));

DROP POLICY IF EXISTS crm_documents_tenant_policy ON public.crm_documents;
CREATE POLICY crm_documents_tenant_policy ON public.crm_documents
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'invoices.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'invoices.create'));

DROP POLICY IF EXISTS acc_fy_tenant_policy ON public.accounting_fiscal_years;
CREATE POLICY acc_fy_tenant_policy ON public.accounting_fiscal_years
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.manage'));

DROP POLICY IF EXISTS acc_journals_tenant_policy ON public.accounting_journals;
CREATE POLICY acc_journals_tenant_policy ON public.accounting_journals
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.manage'));

DROP POLICY IF EXISTS acc_accounts_tenant_policy ON public.accounting_accounts;
CREATE POLICY acc_accounts_tenant_policy ON public.accounting_accounts
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.manage'));

DROP POLICY IF EXISTS acc_entries_tenant_policy ON public.accounting_entries;
CREATE POLICY acc_entries_tenant_policy ON public.accounting_entries
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'accounting.manage'));

DROP POLICY IF EXISTS hr_employees_tenant_policy ON public.hr_employees;
CREATE POLICY hr_employees_tenant_policy ON public.hr_employees
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'hr.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'hr.manage'));

DROP POLICY IF EXISTS contracts_tenant_policy ON public.contracts;
CREATE POLICY contracts_tenant_policy ON public.contracts
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'contracts.view'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_org_permission(organization_id, 'contracts.manage'));

DROP POLICY IF EXISTS tasks_tenant_policy ON public.tasks;
CREATE POLICY tasks_tenant_policy ON public.tasks
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));
