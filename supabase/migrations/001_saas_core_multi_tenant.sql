-- ============================================================================
-- Migration 001 : Socle SaaS Multi-Tenant (Organisations, Profils, RBAC)
-- Compatible PostgreSQL 15+ & Supabase (Auth + RLS)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Fonction utilitaire updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. GESTION DES ENTREPRISES (TENANTS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  subdomain TEXT UNIQUE,
  name TEXT NOT NULL,
  organization_type TEXT NOT NULL DEFAULT 'ENTREPRISE'
    CHECK (organization_type IN ('ENTREPRISE', 'ONG_ASSOCIATION', 'CABINET', 'INSTITUTION', 'ADMINISTRATION')),
  legal_name TEXT,
  sector TEXT,
  ninea TEXT,
  rccm TEXT,
  city TEXT DEFAULT 'Dakar',
  country TEXT DEFAULT 'Sénégal',
  logo_url TEXT,
  brand_subtitle TEXT,
  primary_color TEXT DEFAULT '#0f766e',
  secondary_color TEXT DEFAULT '#0f172a',
  status TEXT NOT NULL DEFAULT 'TRIAL'
    CHECK (status IN ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED')),
  trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
  suspended_at TIMESTAMPTZ,
  suspended_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_status ON public.organizations(status);
CREATE INDEX IF NOT EXISTS idx_organizations_subdomain ON public.organizations(subdomain);

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.organization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  white_label_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_branding JSONB NOT NULL DEFAULT '{}'::jsonb,
  fiscal_settings JSONB NOT NULL DEFAULT '{"vatRate": 18, "currency": "XOF", "fiscalRegime": "SYSCOHADA"}'::jsonb,
  security_policy JSONB NOT NULL DEFAULT '{"sessionTimeoutMinutes": 480, "enforceEmailVerification": true}'::jsonb,
  default_timezone TEXT NOT NULL DEFAULT 'Africa/Dakar',
  default_currency TEXT NOT NULL DEFAULT 'XOF',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_organization_settings_updated_at ON public.organization_settings;
CREATE TRIGGER trg_organization_settings_updated_at
  BEFORE UPDATE ON public.organization_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.organization_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, module_key)
);

CREATE INDEX IF NOT EXISTS idx_org_modules_org_enabled
  ON public.organization_modules(organization_id, module_key, is_enabled);

DROP TRIGGER IF EXISTS trg_organization_modules_updated_at ON public.organization_modules;
CREATE TRIGGER trg_organization_modules_updated_at
  BEFORE UPDATE ON public.organization_modules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. GESTION DES UTILISATEURS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  job_title TEXT,
  department TEXT,
  site TEXT,
  avatar_url TEXT,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (account_status IN ('ACTIVE', 'SUSPENDED', 'INVITED', 'DEACTIVATED')),
  is_saas_admin BOOLEAN NOT NULL DEFAULT FALSE,
  saas_role TEXT CHECK (saas_role IN ('SUPERADMIN', 'SAAS_ADMIN', 'SUPPORT_LEAD', 'FINANCE_LEAD')),
  email_verified_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(account_status);
CREATE INDEX IF NOT EXISTS idx_profiles_saas_admin ON public.profiles(is_saas_admin) WHERE is_saas_admin = TRUE;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  active_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark', 'system')),
  accent_preset TEXT NOT NULL DEFAULT 'TEAL',
  font_scale TEXT NOT NULL DEFAULT 'NORMAL',
  currency_display TEXT NOT NULL DEFAULT 'FCFA',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  default_landing_section TEXT NOT NULL DEFAULT 'dashboard',
  sidebar_collapsed_default BOOLEAN NOT NULL DEFAULT FALSE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  space TEXT NOT NULL DEFAULT 'intranet',
  token_jti TEXT UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON public.user_sessions(user_id, revoked_at);

-- ============================================================================
-- 3. SYSTÈME RBAC (RÔLES, PERMISSIONS, MEMBRES & INVITATIONS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'ORGANIZATION'
    CHECK (scope IN ('SAAS_GLOBAL', 'ORGANIZATION')),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code),
  -- Contrainte composite pour garantir l'intégrité inter-organisation lors des affectations
  UNIQUE (id, organization_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_global_code
  ON public.roles(code) WHERE organization_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_roles_org ON public.roles(organization_id);

DROP TRIGGER IF EXISTS trg_roles_updated_at ON public.roles;
CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module_key TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT,
  is_saas_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_permissions_module ON public.permissions(module_key);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions(role_id);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  legacy_role TEXT NOT NULL DEFAULT 'COLLABORATOR',
  ngo_role TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INVITED')),
  title TEXT,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  suspended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id),
  UNIQUE (id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members(user_id, status);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.organization_members(organization_id, status);

DROP TRIGGER IF EXISTS trg_organization_members_updated_at ON public.organization_members;
CREATE TRIGGER trg_organization_members_updated_at
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.member_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  member_id UUID NOT NULL,
  role_id UUID NOT NULL,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (member_id, role_id),
  CONSTRAINT fk_mra_member_org
    FOREIGN KEY (member_id, organization_id)
    REFERENCES public.organization_members(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_mra_role_org
    FOREIGN KEY (role_id, organization_id)
    REFERENCES public.roles(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mra_org_member ON public.member_role_assignments(organization_id, member_id);

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role_id UUID,
  legacy_role TEXT NOT NULL DEFAULT 'COLLABORATOR',
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_inv_role_org
    FOREIGN KEY (role_id, organization_id)
    REFERENCES public.roles(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_org_invitations_org_status
  ON public.organization_invitations(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_org_invitations_email
  ON public.organization_invitations(LOWER(email));

DROP TRIGGER IF EXISTS trg_organization_invitations_updated_at ON public.organization_invitations;
CREATE TRIGGER trg_organization_invitations_updated_at
  BEFORE UPDATE ON public.organization_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
