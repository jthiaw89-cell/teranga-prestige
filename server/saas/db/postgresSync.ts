import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, getDbConnectionDiagnostics, store } from '../../db.js';
import { getSafeSupabaseEnvInventory, getServiceRoleSupabaseClient, getSupabaseKeyDiagnostic } from '../config/supabase.js';
import type { SaasPlatformState } from '../store/saasState.js';

let registeredSaasState: SaasPlatformState | null = null;

export function registerSaasPostgresState(state: SaasPlatformState): void {
  registeredSaasState = state;
}

function getSaasState(): SaasPlatformState | null {
  return registeredSaasState;
}

export interface DbRuntimeStatus {
  configured: boolean;
  connected: boolean;
  migrationsApplied: boolean;
  supabaseAdminAvailable: boolean;
  persistenceMode: 'postgresql' | 'supabase-rest' | 'local-snapshot';
  lastSyncAt: string | null;
  lastError: string | null;
  pgError?: string | null;
  restError?: string | null;
  pgEndpoint?: string | null;
  pgVarName?: string | null;
  isDirectSupabaseHost?: boolean;
  serviceKeyFormat?: string;
  serviceKeyVarName?: string | null;
  envInventory?: Record<string, string>;
  tablesDetected: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toPgUuid(rawId: string | undefined | null): string {
  const clean = (rawId || '').trim();
  if (UUID_REGEX.test(clean)) {
    return clean.toLowerCase();
  }
  const hex = crypto
    .createHash('sha256')
    .update(`teranga-prestige-uuid-ns:${clean || 'default'}`)
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

const initialConnDiag = getDbConnectionDiagnostics();
const initialKeyDiag = getSupabaseKeyDiagnostic();

const runtimeStatus: DbRuntimeStatus = {
  configured: !db.isMock,
  connected: false,
  migrationsApplied: false,
  supabaseAdminAvailable: Boolean(getServiceRoleSupabaseClient()),
  persistenceMode: !db.isMock ? 'postgresql' : 'local-snapshot',
  lastSyncAt: null,
  lastError: null,
  pgError: initialConnDiag.parseIssue,
  restError: null,
  pgEndpoint: initialConnDiag.endpoint,
  pgVarName: initialConnDiag.selectedVarName ?? null,
  isDirectSupabaseHost: initialConnDiag.isDirectSupabaseHost,
  serviceKeyFormat: initialKeyDiag.serviceKeyFormat,
  serviceKeyVarName: initialKeyDiag.serviceKeyVarName,
  tablesDetected: 0,
};

let syncQueue: Promise<void> = Promise.resolve();

export function getDbRuntimeStatus(): DbRuntimeStatus {
  const connDiag = getDbConnectionDiagnostics();
  const keyDiag = getSupabaseKeyDiagnostic();
  return {
    ...runtimeStatus,
    supabaseAdminAvailable: Boolean(getServiceRoleSupabaseClient()),
    pgEndpoint: connDiag.endpoint,
    pgVarName: connDiag.selectedVarName ?? null,
    isDirectSupabaseHost: connDiag.isDirectSupabaseHost,
    serviceKeyFormat: keyDiag.serviceKeyFormat,
    serviceKeyVarName: keyDiag.serviceKeyVarName,
    envInventory: getSafeSupabaseEnvInventory(),
  };
}

function enqueueDbWork(task: () => Promise<void>): Promise<void> {
  const next = syncQueue.then(task).catch((err) => {
    runtimeStatus.lastError = err instanceof Error ? err.message : String(err);
    console.warn('[PostgreSQL Sync] Erreur synchronisation:', runtimeStatus.lastError);
  });
  syncQueue = next;
  return next;
}

export async function waitForPendingPostgresSync(): Promise<void> {
  await syncQueue;
}

let migrationAttempted = false;

async function applyInitialMigrationsIfNeeded(): Promise<void> {
  if (migrationAttempted || db.isMock || !runtimeStatus.connected) return;
  migrationAttempted = true;

  const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  if (!fs.existsSync(migrationsDir)) return;

  const orderedFiles = [
    '001_saas_core_multi_tenant.sql',
    '002_saas_billing_audit_docs_notif.sql',
    '003_rls_and_security_functions.sql',
    '004_storage_and_seed.sql',
    '005_app_runtime_state.sql',
  ];

  for (const fileName of orderedFiles) {
    const filePath = path.join(migrationsDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    const sql = fs.readFileSync(filePath, 'utf8');
    try {
      await db.query(sql);
    } catch (err) {
      if (fileName === '004_storage_and_seed.sql') {
        // Storage schema policies require table ownership in some setups; still seed public.* permissions/plans/flags
        const publicSeedIdx = sql.indexOf('INSERT INTO public.permissions');
        if (publicSeedIdx !== -1) {
          try {
            await db.query(sql.slice(publicSeedIdx));
          } catch (seedErr) {
            console.warn(`[PostgreSQL Migration] Seed partiel (${fileName}):`, seedErr instanceof Error ? seedErr.message : seedErr);
          }
        }
      } else {
        console.warn(`[PostgreSQL Migration] ${fileName}:`, err instanceof Error ? err.message : err);
      }
    }
  }
}

async function querySchemaFlags(): Promise<number> {
  const check = await db.query<{
    has_orgs: string | null;
    has_profiles: string | null;
    has_plans: string | null;
    has_subs: string | null;
    has_roles: string | null;
    has_members: string | null;
    has_invitations: string | null;
    has_docs: string | null;
    has_audit: string | null;
    has_crm_contacts: string | null;
    has_crm_docs: string | null;
    has_acc_entries: string | null;
    has_tasks: string | null;
  }>(`
    SELECT
      to_regclass('public.organizations')::text AS has_orgs,
      to_regclass('public.profiles')::text AS has_profiles,
      to_regclass('public.plans')::text AS has_plans,
      to_regclass('public.subscriptions')::text AS has_subs,
      to_regclass('public.roles')::text AS has_roles,
      to_regclass('public.organization_members')::text AS has_members,
      to_regclass('public.organization_invitations')::text AS has_invitations,
      to_regclass('public.documents')::text AS has_docs,
      to_regclass('public.audit_logs')::text AS has_audit,
      to_regclass('public.crm_contacts')::text AS has_crm_contacts,
      to_regclass('public.crm_documents')::text AS has_crm_docs,
      to_regclass('public.accounting_entries')::text AS has_acc_entries,
      to_regclass('public.tasks')::text AS has_tasks
  `);

  const row = check.rows[0];
  const flags = row ? Object.values(row).filter(Boolean) : [];
  runtimeStatus.tablesDetected = flags.length;
  runtimeStatus.migrationsApplied = Boolean(
    row?.has_orgs && row?.has_profiles && row?.has_plans && row?.has_subs && row?.has_audit,
  );
  return flags.length;
}

async function detectSchemaReadiness(): Promise<void> {
  const connDiag = getDbConnectionDiagnostics();
  const keyDiag = getSupabaseKeyDiagnostic();
  runtimeStatus.pgEndpoint = connDiag.endpoint;
  runtimeStatus.isDirectSupabaseHost = connDiag.isDirectSupabaseHost;
  runtimeStatus.serviceKeyFormat = keyDiag.serviceKeyFormat;

  if (db.isMock) {
    runtimeStatus.connected = false;
    runtimeStatus.migrationsApplied = false;
    runtimeStatus.supabaseAdminAvailable = Boolean(getServiceRoleSupabaseClient());
    runtimeStatus.persistenceMode = runtimeStatus.supabaseAdminAvailable ? 'supabase-rest' : 'local-snapshot';
    runtimeStatus.pgError = connDiag.parseIssue || 'DATABASE_URL non configuré ou invalide.';
    if (!runtimeStatus.supabaseAdminAvailable && !runtimeStatus.lastError) {
      runtimeStatus.lastError = runtimeStatus.pgError;
    }
    return;
  }

  try {
    await db.query('SELECT 1');
    runtimeStatus.connected = true;
    runtimeStatus.pgError = null;
    runtimeStatus.lastError = null;
    runtimeStatus.persistenceMode = 'postgresql';

    await db.query(`
      CREATE TABLE IF NOT EXISTS public.app_runtime_state (
        state_key TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await querySchemaFlags();
    if (!runtimeStatus.migrationsApplied) {
      await applyInitialMigrationsIfNeeded();
      await querySchemaFlags();
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    runtimeStatus.connected = false;
    runtimeStatus.supabaseAdminAvailable = Boolean(getServiceRoleSupabaseClient());
    runtimeStatus.persistenceMode = runtimeStatus.supabaseAdminAvailable ? 'supabase-rest' : 'local-snapshot';
    runtimeStatus.pgError = rawMsg;
    runtimeStatus.lastError = rawMsg;
    console.warn('[PostgreSQL] Connexion impossible au démarrage:', runtimeStatus.pgError);
  }
}

export async function initializePostgresSync(): Promise<{
  restoredPayload: {
    core?: Record<string, unknown>;
    modules?: Record<string, Record<string, unknown>>;
  } | null;
}> {
  await detectSchemaReadiness();

  if (!db.isMock && runtimeStatus.persistenceMode === 'postgresql' && runtimeStatus.connected) {
    try {
      const existing = await db.query<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM public.app_runtime_state WHERE state_key = 'primary' LIMIT 1`,
      );
      if (existing.rows.length > 0 && existing.rows[0].payload) {
        const payload = existing.rows[0].payload as {
          core?: Record<string, unknown>;
          modules?: Record<string, Record<string, unknown>>;
        };
        return { restoredPayload: payload };
      }
    } catch (err) {
      runtimeStatus.lastError = err instanceof Error ? err.message : String(err);
      console.warn('[PostgreSQL] Lecture app_runtime_state échouée:', runtimeStatus.lastError);
    }
  } else if (runtimeStatus.supabaseAdminAvailable) {
    try {
      const supa = getServiceRoleSupabaseClient();
      if (supa) {
        const { data, error } = await supa
          .from('app_runtime_state')
          .select('payload')
          .eq('state_key', 'primary')
          .maybeSingle();
        if (!error && data?.payload) {
          runtimeStatus.connected = true;
          runtimeStatus.persistenceMode = 'supabase-rest';
          return {
            restoredPayload: data.payload as {
              core?: Record<string, unknown>;
              modules?: Record<string, Record<string, unknown>>;
            },
          };
        }
      }
    } catch (err) {
      console.warn('[Supabase REST] Lecture app_runtime_state ignorée:', err);
    }
  }

  return { restoredPayload: null };
}

export async function syncExternalSupabaseRowsIntoState(): Promise<void> {
  const saasState = getSaasState();
  if (!saasState) return;

  type OrgRow = {
    id: string;
    slug: string;
    subdomain: string | null;
    name: string;
    organization_type: string;
    sector: string | null;
    ninea: string | null;
    city: string | null;
    country: string | null;
    logo_url: string | null;
    status: string;
    trial_ends_at: string | null;
    suspended_reason: string | null;
    created_at: string;
    updated_at: string;
  };
  type ProfileRow = {
    id: string;
    email: string;
    full_name: string | null;
    job_title: string | null;
    avatar_url: string | null;
    account_status: string | null;
    is_saas_admin: boolean | null;
    saas_role: string | null;
    created_at: string | null;
  };
  type MemberRow = {
    id: string;
    organization_id: string;
    user_id: string;
    legacy_role: string | null;
    status: string | null;
    title: string | null;
    joined_at: string | null;
    updated_at: string | null;
  };

  let orgRows: OrgRow[] = [];
  let profileRows: ProfileRow[] = [];
  let memberRows: MemberRow[] = [];

  try {
    if (
      !db.isMock &&
      runtimeStatus.persistenceMode === 'postgresql' &&
      runtimeStatus.connected &&
      runtimeStatus.migrationsApplied
    ) {
      const orgRes = await db.query<OrgRow>(`SELECT * FROM public.organizations ORDER BY created_at ASC`);
      const profRes = await db.query<ProfileRow>(
        `SELECT id, email, full_name, job_title, avatar_url, account_status, is_saas_admin, saas_role, created_at FROM public.profiles ORDER BY created_at ASC`,
      );
      const memRes = await db.query<MemberRow>(
        `SELECT id, organization_id, user_id, legacy_role, status, title, joined_at, updated_at FROM public.organization_members ORDER BY joined_at ASC`,
      );
      orgRows = orgRes.rows;
      profileRows = profRes.rows;
      memberRows = memRes.rows;
    } else {
      const supa = getServiceRoleSupabaseClient();
      if (!supa) return;
      const [orgRes, profRes, memRes] = await Promise.all([
        supa.from('organizations').select('*').order('created_at', { ascending: true }),
        supa
          .from('profiles')
          .select('id, email, full_name, job_title, avatar_url, account_status, is_saas_admin, saas_role, created_at')
          .order('created_at', { ascending: true }),
        supa
          .from('organization_members')
          .select('id, organization_id, user_id, legacy_role, status, title, joined_at, updated_at')
          .order('joined_at', { ascending: true }),
      ]);
      orgRows = (orgRes.data as OrgRow[] | null) || [];
      profileRows = (profRes.data as ProfileRow[] | null) || [];
      memberRows = (memRes.data as MemberRow[] | null) || [];
    }

    const orgByUuid = new Map<string, OrgRow>();
    for (const row of orgRows) {
      orgByUuid.set(row.id, row);
      const exists = saasState.organizations.some(
        (o) => o.id === row.id || o.id === row.slug || toPgUuid(o.id) === row.id || o.slug === row.slug,
      );
      if (!exists) {
        saasState.organizations.push({
          id: row.slug || row.id,
          slug: row.slug,
          subdomain: row.subdomain || undefined,
          name: row.name,
          organizationType:
            (row.organization_type as (typeof saasState.organizations)[0]['organizationType']) || 'ENTREPRISE',
          sector: row.sector || 'Services & Conseil',
          ninea: row.ninea || '',
          city: row.city || 'Dakar',
          country: row.country || 'Sénégal',
          logoUrl: row.logo_url || undefined,
          status: (row.status as (typeof saasState.organizations)[0]['status']) || 'ACTIVE',
          trialEndsAt: row.trial_ends_at || undefined,
          suspendedReason: row.suspended_reason || undefined,
          enabledModules: [
            'hr',
            'employees',
            'doc_templates',
            'missions',
            'reports',
            'pv',
            'contracts',
            'workflows',
            'ged',
            'learning',
            'comms',
            'operations',
            'tasks',
            'planning',
            'crm',
            'marketing',
            'accounting',
            'notifications',
            'settings',
            'org_admin',
          ],
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        });
      }
    }

    const profileByUuid = new Map<string, ProfileRow>();
    for (const prof of profileRows) {
      profileByUuid.set(prof.id, prof);
      const cleanEmail = (prof.email || '').trim().toLowerCase();
      if (!cleanEmail) continue;
      const mappedStatus = prof.account_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';

      if (prof.is_saas_admin) {
        const existingSuper = store.superadminUsers.find((u) => u.email.toLowerCase() === cleanEmail);
        const supRole = prof.saas_role === 'SECURITY_ADMIN' ? 'SECURITY_ADMIN' : 'SUPERADMIN';
        if (existingSuper) {
          existingSuper.status = mappedStatus;
          if (prof.full_name) existingSuper.name = prof.full_name;
          if (prof.job_title) existingSuper.title = prof.job_title;
        } else {
          store.superadminUsers.push({
            id: prof.id,
            email: cleanEmail,
            name: prof.full_name || cleanEmail,
            role: supRole,
            title: prof.job_title || 'Super Administrateur Plateforme',
            avatarUrl: prof.avatar_url || undefined,
            passwordHash: '',
            status: mappedStatus,
            createdAt: prof.created_at || new Date().toISOString(),
          });
        }
      }
    }

    for (const mem of memberRows) {
      const prof = profileByUuid.get(mem.user_id);
      const org = orgByUuid.get(mem.organization_id);
      if (!prof?.email || !org) continue;

      const cleanEmail = prof.email.trim().toLowerCase();
      const orgId = org.slug || org.id;
      const orgName = org.name;
      const memberStatus =
        mem.status === 'SUSPENDED' || prof.account_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
      const legacyRole = (mem.legacy_role || 'EMPLOYEE').toUpperCase();
      const intranetRole: 'OWNER' | 'DIRECTION' | 'MANAGER' | 'EMPLOYEE' =
        legacyRole === 'OWNER'
          ? 'OWNER'
          : legacyRole === 'DIRECTION' || legacyRole === 'ADMIN'
            ? 'DIRECTION'
            : legacyRole === 'MANAGER'
              ? 'MANAGER'
              : 'EMPLOYEE';

      const existingMembership = saasState.memberships.find(
        (m) => m.organizationId === orgId && m.email.toLowerCase() === cleanEmail,
      );
      if (!existingMembership) {
        saasState.memberships.push({
          id: mem.id,
          organizationId: orgId,
          userId: prof.id,
          email: cleanEmail,
          name: prof.full_name || cleanEmail,
          legacyRole: intranetRole,
          roleIds: [],
          status: memberStatus,
          title: mem.title || prof.job_title || intranetRole,
          joinedAt: mem.joined_at || new Date().toISOString(),
          updatedAt: mem.updated_at || new Date().toISOString(),
        });
      } else {
        existingMembership.status = memberStatus;
      }

      const existingIntranet = store.intranetUsers.find((u) => u.email.toLowerCase() === cleanEmail);
      if (existingIntranet) {
        existingIntranet.status = memberStatus;
        if (!existingIntranet.organizationId) existingIntranet.organizationId = orgId;
        if (!existingIntranet.organizationName) existingIntranet.organizationName = orgName;
      } else {
        store.intranetUsers.push({
          id: prof.id,
          organizationId: orgId,
          organizationName: orgName,
          email: cleanEmail,
          name: prof.full_name || cleanEmail,
          role: intranetRole,
          title: mem.title || prof.job_title || intranetRole,
          avatarUrl: prof.avatar_url || undefined,
          passwordHash: '',
          status: memberStatus,
          createdAt: prof.created_at || mem.joined_at || new Date().toISOString(),
        });
      }

      if (legacyRole === 'ACCOUNTANT' || legacyRole === 'READ_ONLY' || legacyRole === 'OWNER') {
        const accRole: 'OWNER' | 'ACCOUNTANT' | 'READ_ONLY' =
          legacyRole === 'OWNER' ? 'OWNER' : legacyRole === 'READ_ONLY' ? 'READ_ONLY' : 'ACCOUNTANT';
        const existingAcc = store.accountingUsers.find((u) => u.email.toLowerCase() === cleanEmail);
        if (existingAcc) {
          existingAcc.status = memberStatus;
        } else {
          store.accountingUsers.push({
            id: prof.id,
            organizationId: orgId,
            organizationName: orgName,
            email: cleanEmail,
            name: prof.full_name || cleanEmail,
            role: accRole,
            avatarUrl: prof.avatar_url || undefined,
            passwordHash: '',
            status: memberStatus,
            createdAt: prof.created_at || mem.joined_at || new Date().toISOString(),
          });
        }
      }
    }
  } catch (err) {
    console.warn('[PostgreSQL] Hydratation incrémentielle ignorée:', err instanceof Error ? err.message : err);
  }
}

async function resolveOrUpsertProfileUuid(params: {
  rawUserId: string;
  email: string;
  fullName: string;
  jobTitle?: string;
  isSaasAdmin?: boolean;
  saasRole?: string;
  accountStatus?: string;
}): Promise<string> {
  const cleanEmail = params.email.trim().toLowerCase();
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM public.profiles WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanEmail],
  );
  if (existing.rows[0]?.id) {
    return existing.rows[0].id;
  }
  const pgId = toPgUuid(params.rawUserId);
  await db.query(
    `
      INSERT INTO public.profiles (id, email, full_name, job_title, account_status, is_saas_admin, saas_role)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        job_title = COALESCE(EXCLUDED.job_title, public.profiles.job_title),
        account_status = EXCLUDED.account_status,
        updated_at = NOW()
    `,
    [
      pgId,
      cleanEmail,
      params.fullName || cleanEmail,
      params.jobTitle || null,
      params.accountStatus || 'ACTIVE',
      Boolean(params.isSaasAdmin),
      params.saasRole || null,
    ],
  );
  return pgId;
}

async function syncRelationalTablesToPostgres(): Promise<void> {
  const saasState = getSaasState();
  if (!saasState || db.isMock || !runtimeStatus.connected || !runtimeStatus.migrationsApplied) return;

  // Map email -> resolved profiles.id UUID
  const profileIdByEmail = new Map<string, string>();
  const profileIdByLegacyId = new Map<string, string>();

  // 1. Organizations, Settings & Modules
  const orgUuidMap = new Map<string, string>();
  for (const org of saasState.organizations) {
    const orgUuid = toPgUuid(org.id);
    orgUuidMap.set(org.id, orgUuid);

    await db.query(
      `
        INSERT INTO public.organizations (
          id, slug, subdomain, name, organization_type, sector, ninea, city, country,
          logo_url, status, trial_ends_at, suspended_reason
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (slug) DO UPDATE SET
          name = EXCLUDED.name,
          organization_type = EXCLUDED.organization_type,
          sector = EXCLUDED.sector,
          ninea = EXCLUDED.ninea,
          city = EXCLUDED.city,
          country = EXCLUDED.country,
          logo_url = COALESCE(EXCLUDED.logo_url, public.organizations.logo_url),
          status = EXCLUDED.status,
          suspended_reason = EXCLUDED.suspended_reason,
          updated_at = NOW()
      `,
      [
        orgUuid,
        org.slug || org.id,
        org.subdomain || null,
        org.name,
        org.organizationType || 'ENTREPRISE',
        org.sector || null,
        org.ninea || null,
        org.city || 'Dakar',
        org.country || 'Sénégal',
        org.logoUrl || null,
        org.status || 'ACTIVE',
        org.trialEndsAt || null,
        org.suspendedReason || null,
      ],
    );

    // Resolve actual organization UUID in case slug already existed with another UUID
    const actualOrgRow = await db.query<{ id: string }>(
      `SELECT id FROM public.organizations WHERE slug = $1 LIMIT 1`,
      [org.slug || org.id],
    );
    const resolvedOrgUuid = actualOrgRow.rows[0]?.id || orgUuid;
    orgUuidMap.set(org.id, resolvedOrgUuid);

    await db.query(
      `
        INSERT INTO public.organization_settings (organization_id)
        VALUES ($1)
        ON CONFLICT (organization_id) DO NOTHING
      `,
      [resolvedOrgUuid],
    );

    for (const modKey of org.enabledModules || []) {
      await db.query(
        `
          INSERT INTO public.organization_modules (organization_id, module_key, is_enabled)
          VALUES ($1, $2, TRUE)
          ON CONFLICT (organization_id, module_key) DO UPDATE SET
            is_enabled = TRUE,
            updated_at = NOW()
        `,
        [resolvedOrgUuid, modKey],
      );
    }
  }

  // 2. Plans
  const planUuidMap = new Map<string, string>();
  for (const plan of saasState.plans) {
    const planUuid = toPgUuid(plan.id);
    await db.query(
      `
        INSERT INTO public.plans (
          id, code, name, description, billing_period, price_fcfa, price_eur_cents,
          max_users, max_storage_mb, included_modules, is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          description = EXCLUDED.description,
          price_fcfa = EXCLUDED.price_fcfa,
          price_eur_cents = EXCLUDED.price_eur_cents,
          max_users = EXCLUDED.max_users,
          max_storage_mb = EXCLUDED.max_storage_mb,
          included_modules = EXCLUDED.included_modules,
          is_active = EXCLUDED.is_active,
          updated_at = NOW()
      `,
      [
        planUuid,
        plan.code,
        plan.name,
        plan.description,
        plan.billingPeriod,
        plan.priceFcfa,
        plan.priceEurCents,
        plan.maxUsers,
        plan.maxStorageMb,
        JSON.stringify(plan.includedModules || []),
        plan.isActive,
      ],
    );
    const actualPlanRow = await db.query<{ id: string }>(
      `SELECT id FROM public.plans WHERE code = $1 LIMIT 1`,
      [plan.code],
    );
    planUuidMap.set(plan.id, actualPlanRow.rows[0]?.id || planUuid);
    planUuidMap.set(plan.code, actualPlanRow.rows[0]?.id || planUuid);
  }

  // 3. Profiles across all 7 spaces
  const allUsers: Array<{
    id: string;
    email: string;
    name: string;
    title?: string;
    isSaasAdmin?: boolean;
    saasRole?: string;
    status?: string;
  }> = [
    ...store.intranetUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: u.title,
      status: u.status,
    })),
    ...store.accountingUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: `Comptabilité (${u.role})`,
      status: u.status,
    })),
    ...store.learnerUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: u.jobTitle || 'Apprenant B2B',
      status: u.status,
    })),
    ...store.instructorUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: u.specialty || 'Formateur Pro',
      status: u.status,
    })),
    ...store.providerUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: u.roleTitle || 'Prestataire',
      status: u.status,
    })),
    ...store.clientUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: `Client · ${u.companyName}`,
      status: u.status,
    })),
    ...store.superadminUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      title: u.title,
      isSaasAdmin: true,
      saasRole: u.role === 'SUPERADMIN' ? 'SUPERADMIN' : 'SAAS_ADMIN',
      status: u.status,
    })),
  ];

  for (const usr of allUsers) {
    if (!usr.email) continue;
    const cleanEmail = usr.email.trim().toLowerCase();
    let profUuid = profileIdByEmail.get(cleanEmail);
    if (!profUuid) {
      profUuid = await resolveOrUpsertProfileUuid({
        rawUserId: usr.id,
        email: cleanEmail,
        fullName: usr.name,
        jobTitle: usr.title,
        isSaasAdmin: usr.isSaasAdmin,
        saasRole: usr.saasRole,
        accountStatus: usr.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      });
      profileIdByEmail.set(cleanEmail, profUuid);
    }
    profileIdByLegacyId.set(usr.id, profUuid);
  }

  // 4. Roles & Role Permissions
  const roleUuidMap = new Map<string, string>();
  for (const role of saasState.roles) {
    const orgUuid = role.organizationId ? orgUuidMap.get(role.organizationId) || toPgUuid(role.organizationId) : null;
    const roleUuid = toPgUuid(role.id);
    roleUuidMap.set(role.id, roleUuid);

    if (orgUuid) {
      await db.query(
        `
          INSERT INTO public.roles (id, organization_id, scope, code, name, description, is_system)
          VALUES ($1, $2, 'ORGANIZATION', $3, $4, $5, $6)
          ON CONFLICT (organization_id, code) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            updated_at = NOW()
        `,
        [roleUuid, orgUuid, role.code, role.name, role.description || '', role.isSystem],
      );
      const actualRole = await db.query<{ id: string }>(
        `SELECT id FROM public.roles WHERE organization_id = $1 AND code = $2 LIMIT 1`,
        [orgUuid, role.code],
      );
      const resolvedRoleUuid = actualRole.rows[0]?.id || roleUuid;
      roleUuidMap.set(role.id, resolvedRoleUuid);

      if (role.permissionCodes?.length) {
        await db.query(
          `
            INSERT INTO public.role_permissions (role_id, permission_id)
            SELECT $1, p.id FROM public.permissions p WHERE p.code = ANY($2::text[])
            ON CONFLICT (role_id, permission_id) DO NOTHING
          `,
          [resolvedRoleUuid, role.permissionCodes],
        );
      }
    }
  }

  // 5. Memberships & Role Assignments
  for (const mem of saasState.memberships) {
    const orgUuid = orgUuidMap.get(mem.organizationId);
    if (!orgUuid) continue;
    const cleanEmail = mem.email.trim().toLowerCase();
    let profUuid = profileIdByEmail.get(cleanEmail) || profileIdByLegacyId.get(mem.userId);
    if (!profUuid) {
      profUuid = await resolveOrUpsertProfileUuid({
        rawUserId: mem.userId,
        email: cleanEmail,
        fullName: mem.name,
        jobTitle: mem.title,
      });
      profileIdByEmail.set(cleanEmail, profUuid);
      profileIdByLegacyId.set(mem.userId, profUuid);
    }

    const memUuid = toPgUuid(mem.id);
    await db.query(
      `
        INSERT INTO public.organization_members (id, organization_id, user_id, legacy_role, status, title)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (organization_id, user_id) DO UPDATE SET
          legacy_role = EXCLUDED.legacy_role,
          status = EXCLUDED.status,
          title = EXCLUDED.title,
          updated_at = NOW()
      `,
      [memUuid, orgUuid, profUuid, mem.legacyRole, mem.status, mem.title || null],
    );

    const actualMem = await db.query<{ id: string }>(
      `SELECT id FROM public.organization_members WHERE organization_id = $1 AND user_id = $2 LIMIT 1`,
      [orgUuid, profUuid],
    );
    const resolvedMemUuid = actualMem.rows[0]?.id || memUuid;

    for (const rId of mem.roleIds || []) {
      const resolvedRoleUuid = roleUuidMap.get(rId);
      if (!resolvedRoleUuid) continue;
      // Only link org-scoped roles due to fk_mra_role_org composite constraint
      const roleObj = saasState.roles.find((r) => r.id === rId);
      if (roleObj && roleObj.organizationId === mem.organizationId) {
        await db.query(
          `
            INSERT INTO public.member_role_assignments (organization_id, member_id, role_id)
            VALUES ($1, $2, $3)
            ON CONFLICT (member_id, role_id) DO NOTHING
          `,
          [orgUuid, resolvedMemUuid, resolvedRoleUuid],
        );
      }
    }
  }

  // 6. Subscriptions
  for (const sub of saasState.subscriptions) {
    const orgUuid = orgUuidMap.get(sub.organizationId);
    const planUuid = planUuidMap.get(sub.planId) || planUuidMap.get(sub.planCode);
    if (!orgUuid || !planUuid) continue;
    const subUuid = toPgUuid(sub.id);
    await db.query(
      `
        INSERT INTO public.subscriptions (
          id, organization_id, plan_id, status, billing_cycle,
          current_period_start, current_period_end, trial_ends_at,
          external_provider, seats_limit, storage_limit_mb
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (id) DO UPDATE SET
          plan_id = EXCLUDED.plan_id,
          status = EXCLUDED.status,
          billing_cycle = EXCLUDED.billing_cycle,
          current_period_end = EXCLUDED.current_period_end,
          seats_limit = EXCLUDED.seats_limit,
          storage_limit_mb = EXCLUDED.storage_limit_mb,
          updated_at = NOW()
      `,
      [
        subUuid,
        orgUuid,
        planUuid,
        sub.status,
        sub.billingCycle,
        sub.currentPeriodStart,
        sub.currentPeriodEnd,
        sub.trialEndsAt || null,
        sub.externalProvider || 'MANUAL',
        sub.seatsLimit,
        sub.storageLimitMb,
      ],
    );
  }

  // 7. Invitations
  for (const inv of saasState.invitations) {
    const orgUuid = orgUuidMap.get(inv.organizationId);
    if (!orgUuid) continue;
    const roleUuid = inv.roleId ? roleUuidMap.get(inv.roleId) || null : null;
    const roleObj = inv.roleId ? saasState.roles.find((r) => r.id === inv.roleId) : undefined;
    const validRoleUuid = roleObj && roleObj.organizationId === inv.organizationId ? roleUuid : null;

    await db.query(
      `
        INSERT INTO public.organization_invitations (
          id, organization_id, email, role_id, legacy_role, token_hash, status, expires_at, accepted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (token_hash) DO UPDATE SET
          status = EXCLUDED.status,
          accepted_at = EXCLUDED.accepted_at,
          updated_at = NOW()
      `,
      [
        toPgUuid(inv.id),
        orgUuid,
        inv.email.trim().toLowerCase(),
        validRoleUuid,
        inv.roleCode || 'COLLABORATOR',
        inv.tokenHash,
        inv.status,
        inv.expiresAt,
        inv.acceptedAt || null,
      ],
    );
  }

  // 8. Documents metadata
  for (const doc of saasState.documents) {
    const orgUuid = orgUuidMap.get(doc.organizationId);
    if (!orgUuid) continue;
    await db.query(
      `
        INSERT INTO public.documents (
          id, organization_id, owner_user_id, title, doc_kind, storage_bucket,
          storage_path, mime_type, size_bytes, confidentiality
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (storage_path) DO UPDATE SET
          title = EXCLUDED.title,
          confidentiality = EXCLUDED.confidentiality,
          updated_at = NOW()
      `,
      [
        toPgUuid(doc.id),
        orgUuid,
        profileIdByLegacyId.get(doc.ownerUserId) || null,
        doc.title,
        doc.docKind,
        doc.storageBucket || 'org-files',
        doc.storagePath,
        doc.mimeType || 'application/octet-stream',
        doc.sizeBytes || 0,
        doc.confidentiality || 'INTERNAL',
      ],
    );
  }

  // 9. Feature flags
  for (const flag of saasState.featureFlags) {
    const allowedUuids = (flag.allowedOrganizationIds || [])
      .map((id) => orgUuidMap.get(id) || toPgUuid(id));
    await db.query(
      `
        INSERT INTO public.feature_flags (key, description, is_global_enabled, allowed_organization_ids)
        VALUES ($1, $2, $3, $4::uuid[])
        ON CONFLICT (key) DO UPDATE SET
          is_global_enabled = EXCLUDED.is_global_enabled,
          allowed_organization_ids = EXCLUDED.allowed_organization_ids,
          updated_at = NOW()
      `,
      [flag.key, flag.description, flag.isGlobalEnabled, allowedUuids],
    );
  }

  // 10. CRM Contacts & Documents
  const contactUuidMap = new Map<string, string>();
  for (const contact of store.crmContacts) {
    const orgUuid = orgUuidMap.get(contact.organizationId);
    if (!orgUuid) continue;
    const contactUuid = toPgUuid(contact.id);
    contactUuidMap.set(contact.id, contactUuid);
    await db.query(
      `
        INSERT INTO public.crm_contacts (
          id, organization_id, owner_user_id, contact_type, name, email, phone,
          ninea, address, sector, whatsapp_opt_in, pipeline_stage, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          ninea = EXCLUDED.ninea,
          address = EXCLUDED.address,
          sector = EXCLUDED.sector,
          whatsapp_opt_in = EXCLUDED.whatsapp_opt_in,
          pipeline_stage = EXCLUDED.pipeline_stage,
          notes = EXCLUDED.notes,
          updated_at = NOW()
      `,
      [
        contactUuid,
        orgUuid,
        profileIdByLegacyId.get(contact.ownerUserId) || null,
        contact.type || 'CLIENT',
        contact.name,
        contact.email || null,
        contact.phone || null,
        contact.ninea || null,
        contact.address || null,
        contact.sector || null,
        Boolean(contact.whatsappOptIn),
        contact.pipelineStage || 'NOUVEAU',
        contact.notes || null,
      ],
    );
  }

  for (const cdoc of store.crmDocuments) {
    const orgUuid = orgUuidMap.get(cdoc.organizationId);
    if (!orgUuid) continue;
    const contactUuid = cdoc.contactId ? contactUuidMap.get(cdoc.contactId) || null : null;
    await db.query(
      `
        INSERT INTO public.crm_documents (
          id, organization_id, owner_user_id, contact_id, doc_kind, doc_number,
          doc_date, contact_name, status, lines, payments, notes, synced_to_accounting
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10::jsonb, $11::jsonb, $12, $13)
        ON CONFLICT (organization_id, doc_number) DO UPDATE SET
          status = EXCLUDED.status,
          lines = EXCLUDED.lines,
          payments = EXCLUDED.payments,
          notes = EXCLUDED.notes,
          synced_to_accounting = EXCLUDED.synced_to_accounting,
          updated_at = NOW()
      `,
      [
        toPgUuid(cdoc.id),
        orgUuid,
        profileIdByLegacyId.get(cdoc.ownerUserId) || null,
        contactUuid,
        cdoc.kind,
        cdoc.number,
        (cdoc.date || new Date().toISOString()).slice(0, 10),
        cdoc.contactName,
        cdoc.status,
        JSON.stringify(cdoc.lines || []),
        JSON.stringify(cdoc.payments || []),
        cdoc.notes || null,
        Boolean(cdoc.syncedToAccounting),
      ],
    );
  }

  // 11. Accounting Fiscal Years, Journals, Accounts & Entries
  const fyUuidMap = new Map<string, string>();
  for (const fy of store.accountingFiscalYears) {
    const orgUuid = orgUuidMap.get(fy.organizationId);
    if (!orgUuid) continue;
    const fyUuid = toPgUuid(fy.id);
    fyUuidMap.set(fy.id, fyUuid);
    await db.query(
      `
        INSERT INTO public.accounting_fiscal_years (id, organization_id, label, start_date, end_date, status)
        VALUES ($1, $2, $3, $4::date, $5::date, $6)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status
      `,
      [fyUuid, orgUuid, fy.label, fy.startDate, fy.endDate, fy.status],
    );
  }

  for (const j of store.accountingJournals) {
    const orgUuid = orgUuidMap.get(j.organizationId);
    if (!orgUuid) continue;
    await db.query(
      `
        INSERT INTO public.accounting_journals (id, organization_id, code, name, journal_type)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (organization_id, code) DO UPDATE SET name = EXCLUDED.name
      `,
      [toPgUuid(`${j.organizationId}:${j.code}`), orgUuid, j.code, j.name, j.type],
    );
  }

  for (const acc of store.accountingAccounts) {
    const orgUuid = orgUuidMap.get(acc.organizationId);
    if (!orgUuid) continue;
    await db.query(
      `
        INSERT INTO public.accounting_accounts (id, organization_id, code, label, account_class, normal_balance)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (organization_id, code) DO UPDATE SET label = EXCLUDED.label
      `,
      [toPgUuid(`${acc.organizationId}:${acc.code}`), orgUuid, acc.code, acc.label, acc.accountClass, acc.normalBalance],
    );
  }

  for (const ent of store.accountingEntries) {
    const orgUuid = orgUuidMap.get(ent.organizationId);
    const fyUuid = fyUuidMap.get(ent.fiscalYearId);
    if (!orgUuid || !fyUuid) continue;
    await db.query(
      `
        INSERT INTO public.accounting_entries (
          id, organization_id, fiscal_year_id, journal_code, entry_number,
          entry_date, reference, description, lines, created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9::jsonb, $10)
        ON CONFLICT (organization_id, entry_number) DO UPDATE SET
          description = EXCLUDED.description,
          lines = EXCLUDED.lines
      `,
      [
        toPgUuid(ent.id),
        orgUuid,
        fyUuid,
        ent.journalCode,
        ent.entryNumber,
        (ent.entryDate || new Date().toISOString()).slice(0, 10),
        ent.reference || null,
        ent.description,
        JSON.stringify(ent.lines || []),
        ent.createdBy || 'Système',
      ],
    );
  }

  // 12. Tasks
  for (const tsk of store.tasks) {
    const orgUuid = orgUuidMap.get(tsk.organizationId);
    if (!orgUuid) continue;
    await db.query(
      `
        INSERT INTO public.tasks (
          id, organization_id, owner_user_id, assignee_user_id, code, title,
          description, status, priority, category, due_date
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          status = EXCLUDED.status,
          priority = EXCLUDED.priority,
          due_date = EXCLUDED.due_date,
          updated_at = NOW()
      `,
      [
        toPgUuid(tsk.id),
        orgUuid,
        profileIdByLegacyId.get(tsk.ownerUserId) || null,
        profileIdByLegacyId.get(tsk.assigneeUserId) || null,
        tsk.code,
        tsk.title,
        tsk.description || null,
        tsk.status,
        tsk.priority,
        tsk.category,
        tsk.dueDate ? tsk.dueDate.slice(0, 10) : null,
      ],
    );
  }
}

async function syncRelationalTablesViaSupabaseRest(): Promise<boolean> {
  const supa = getServiceRoleSupabaseClient();
  const saasState = getSaasState();
  if (!supa || !saasState) return false;

  try {
    let syncedTableCount = 0;

    // 1. Organizations, Settings & Modules
    const orgUuidMap = new Map<string, string>();
    const orgRows = saasState.organizations.map((org) => ({
      id: toPgUuid(org.id),
      slug: org.slug || org.id,
      subdomain: org.subdomain || null,
      name: org.name,
      organization_type: org.organizationType || 'ENTREPRISE',
      sector: org.sector || null,
      ninea: org.ninea || null,
      city: org.city || 'Dakar',
      country: org.country || 'Sénégal',
      logo_url: org.logoUrl || null,
      status: org.status || 'ACTIVE',
      trial_ends_at: org.trialEndsAt || null,
      suspended_reason: org.suspendedReason || null,
    }));
    if (orgRows.length > 0) {
      const { error } = await supa.from('organizations').upsert(orgRows, { onConflict: 'slug' });
      if (error) {
        runtimeStatus.lastError = `Supabase REST (organizations): ${error.message}`;
        return false;
      }
    }
    const { data: actualOrgs } = await supa.from('organizations').select('id, slug');
    const orgSlugToUuid = new Map<string, string>();
    for (const row of (actualOrgs as Array<{ id: string; slug: string }> | null) || []) {
      orgSlugToUuid.set(row.slug, row.id);
    }
    for (const org of saasState.organizations) {
      const resolvedId = orgSlugToUuid.get(org.slug || org.id) || toPgUuid(org.id);
      orgUuidMap.set(org.id, resolvedId);
    }
    syncedTableCount++;

    if (saasState.organizations.length > 0) {
      const settingsRows = saasState.organizations.map((org) => ({
        organization_id: orgUuidMap.get(org.id) || toPgUuid(org.id),
      }));
      await supa.from('organization_settings').upsert(settingsRows, { onConflict: 'organization_id' });

      const moduleRows: Array<{ organization_id: string; module_key: string; is_enabled: boolean }> = [];
      for (const org of saasState.organizations) {
        const orgUuid = orgUuidMap.get(org.id) || toPgUuid(org.id);
        for (const modKey of org.enabledModules || []) {
          moduleRows.push({ organization_id: orgUuid, module_key: modKey, is_enabled: true });
        }
      }
      if (moduleRows.length > 0) {
        await supa.from('organization_modules').upsert(moduleRows, { onConflict: 'organization_id,module_key' });
      }
    }

    // 2. Plans
    const planUuidMap = new Map<string, string>();
    if (saasState.plans.length > 0) {
      const planRows = saasState.plans.map((p) => ({
        id: toPgUuid(p.id),
        code: p.code,
        name: p.name,
        description: p.description,
        billing_period: p.billingPeriod,
        price_fcfa: p.priceFcfa,
        price_eur_cents: p.priceEurCents,
        max_users: p.maxUsers,
        max_storage_mb: p.maxStorageMb,
        included_modules: p.includedModules || [],
        is_active: p.isActive,
      }));
      const { error: planErr } = await supa.from('plans').upsert(planRows, { onConflict: 'code' });
      if (!planErr) syncedTableCount++;
      const { data: actualPlans } = await supa.from('plans').select('id, code');
      const codeToPlanUuid = new Map<string, string>();
      for (const row of (actualPlans as Array<{ id: string; code: string }> | null) || []) {
        codeToPlanUuid.set(row.code, row.id);
      }
      for (const p of saasState.plans) {
        const resolved = codeToPlanUuid.get(p.code) || toPgUuid(p.id);
        planUuidMap.set(p.id, resolved);
        planUuidMap.set(p.code, resolved);
      }
    }

    // 3. Profiles (resolve existing email UUIDs first to avoid email unique conflicts)
    const { data: existingProfiles } = await supa.from('profiles').select('id, email');
    const profileIdByEmail = new Map<string, string>();
    for (const row of (existingProfiles as Array<{ id: string; email: string }> | null) || []) {
      if (row.email) profileIdByEmail.set(row.email.trim().toLowerCase(), row.id);
    }

    const profileIdByLegacyId = new Map<string, string>();
    const profileRowsById = new Map<string, Record<string, unknown>>();
    const collectProfile = (u: {
      id: string;
      email: string;
      name: string;
      title?: string;
      status?: string;
      isSaasAdmin?: boolean;
      saasRole?: string;
    }) => {
      const cleanEmail = (u.email || '').trim().toLowerCase();
      if (!cleanEmail) return;
      const resolvedId = profileIdByEmail.get(cleanEmail) || toPgUuid(u.id);
      profileIdByEmail.set(cleanEmail, resolvedId);
      profileIdByLegacyId.set(u.id, resolvedId);
      const existing = profileRowsById.get(resolvedId);
      profileRowsById.set(resolvedId, {
        id: resolvedId,
        email: cleanEmail,
        full_name: u.name || (existing?.full_name as string | undefined) || cleanEmail,
        job_title: u.title || (existing?.job_title as string | null) || null,
        account_status: u.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        is_saas_admin: Boolean(u.isSaasAdmin || existing?.is_saas_admin),
        saas_role: u.saasRole || (existing?.saas_role as string | null) || null,
      });
    };

    store.superadminUsers.forEach((u) =>
      collectProfile({
        id: u.id,
        email: u.email,
        name: u.name,
        title: u.title,
        status: u.status,
        isSaasAdmin: true,
        saasRole: u.role === 'SUPERADMIN' ? 'SUPERADMIN' : 'SAAS_ADMIN',
      }),
    );
    store.intranetUsers.forEach((u) =>
      collectProfile({ id: u.id, email: u.email, name: u.name, title: u.title, status: u.status }),
    );
    store.accountingUsers.forEach((u) =>
      collectProfile({
        id: u.id,
        email: u.email,
        name: u.name,
        title: `Comptabilité (${u.role})`,
        status: u.status,
      }),
    );
    store.learnerUsers.forEach((u) =>
      collectProfile({ id: u.id, email: u.email, name: u.name, title: u.jobTitle, status: u.status }),
    );
    store.instructorUsers.forEach((u) =>
      collectProfile({ id: u.id, email: u.email, name: u.name, title: u.specialty, status: u.status }),
    );
    store.providerUsers.forEach((u) =>
      collectProfile({ id: u.id, email: u.email, name: u.name, title: u.roleTitle, status: u.status }),
    );
    store.clientUsers.forEach((u) =>
      collectProfile({ id: u.id, email: u.email, name: u.name, title: u.companyName, status: u.status }),
    );

    const profileRows = Array.from(profileRowsById.values());
    if (profileRows.length > 0) {
      const { error } = await supa.from('profiles').upsert(profileRows, { onConflict: 'id' });
      if (error) {
        runtimeStatus.lastError = `Supabase REST (profiles): ${error.message}`;
        return false;
      }
      syncedTableCount++;
    }

    // 4. Roles
    const roleRows = saasState.roles
      .map((role) => {
        if (!role.organizationId) return null;
        const orgUuid = orgUuidMap.get(role.organizationId);
        if (!orgUuid) return null;
        return {
          id: toPgUuid(role.id),
          organization_id: orgUuid,
          code: role.code,
          name: role.name,
          description: role.description || null,
          is_system: Boolean(role.isSystem),
          permission_codes: role.permissionCodes || [],
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (roleRows.length > 0) {
      const { error } = await supa.from('roles').upsert(roleRows, { onConflict: 'organization_id,code' });
      if (!error) syncedTableCount++;
    }

    // 5. Subscriptions
    const subRows = saasState.subscriptions
      .map((sub) => {
        const orgUuid = orgUuidMap.get(sub.organizationId);
        const planUuid = planUuidMap.get(sub.planId) || planUuidMap.get(sub.planCode);
        if (!orgUuid || !planUuid) return null;
        return {
          id: toPgUuid(sub.id),
          organization_id: orgUuid,
          plan_id: planUuid,
          status: sub.status,
          billing_cycle: sub.billingCycle || 'MONTHLY',
          current_period_start: sub.currentPeriodStart,
          current_period_end: sub.currentPeriodEnd,
          trial_ends_at: sub.trialEndsAt || null,
          cancel_at_period_end: false,
          seats_limit: sub.seatsLimit,
          storage_limit_mb: sub.storageLimitMb,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (subRows.length > 0) {
      const { error } = await supa.from('subscriptions').upsert(subRows, { onConflict: 'id' });
      if (!error) syncedTableCount++;
    }

    // 6. Organization Members
    const memMap = new Map<string, Record<string, unknown>>();
    for (const m of saasState.memberships) {
      const orgUuid = orgUuidMap.get(m.organizationId);
      const userUuid =
        profileIdByEmail.get(m.email.trim().toLowerCase()) ||
        profileIdByLegacyId.get(m.userId);
      if (!orgUuid || !userUuid) continue;
      memMap.set(`${orgUuid}:${userUuid}`, {
        id: toPgUuid(m.id),
        organization_id: orgUuid,
        user_id: userUuid,
        legacy_role: m.legacyRole,
        status: m.status,
        title: m.title || null,
      });
    }
    const memRows = Array.from(memMap.values());
    if (memRows.length > 0) {
      const { error } = await supa
        .from('organization_members')
        .upsert(memRows, { onConflict: 'organization_id,user_id' });
      if (!error) syncedTableCount++;
    }

    // 7. Invitations
    const invRows = saasState.invitations
      .map((inv) => {
        const orgUuid = orgUuidMap.get(inv.organizationId);
        if (!orgUuid) return null;
        const roleObj = inv.roleId ? saasState.roles.find((r) => r.id === inv.roleId) : undefined;
        const validRoleUuid = roleObj && roleObj.organizationId === inv.organizationId ? toPgUuid(roleObj.id) : null;
        return {
          id: toPgUuid(inv.id),
          organization_id: orgUuid,
          email: inv.email.trim().toLowerCase(),
          role_id: validRoleUuid,
          legacy_role: inv.roleCode || 'COLLABORATOR',
          token_hash: inv.tokenHash,
          status: inv.status,
          expires_at: inv.expiresAt,
          accepted_at: inv.acceptedAt || null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (invRows.length > 0) {
      const { error } = await supa
        .from('organization_invitations')
        .upsert(invRows, { onConflict: 'token_hash' });
      if (!error) syncedTableCount++;
    }

    // 8. Documents metadata
    const docRows = saasState.documents
      .map((doc) => {
        const orgUuid = orgUuidMap.get(doc.organizationId);
        if (!orgUuid) return null;
        return {
          id: toPgUuid(doc.id),
          organization_id: orgUuid,
          owner_user_id: profileIdByLegacyId.get(doc.ownerUserId) || null,
          title: doc.title,
          doc_kind: doc.docKind,
          storage_bucket: doc.storageBucket || 'org-files',
          storage_path: doc.storagePath,
          mime_type: doc.mimeType || 'application/octet-stream',
          size_bytes: doc.sizeBytes || 0,
          confidentiality: doc.confidentiality || 'INTERNAL',
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (docRows.length > 0) {
      const { error } = await supa.from('documents').upsert(docRows, { onConflict: 'storage_path' });
      if (!error) syncedTableCount++;
    }

    // 9. Feature flags
    if (saasState.featureFlags.length > 0) {
      const flagRows = saasState.featureFlags.map((flag) => ({
        key: flag.key,
        description: flag.description,
        is_global_enabled: flag.isGlobalEnabled,
        allowed_organization_ids: (flag.allowedOrganizationIds || []).map(
          (id) => orgUuidMap.get(id) || toPgUuid(id),
        ),
      }));
      const { error } = await supa.from('feature_flags').upsert(flagRows, { onConflict: 'key' });
      if (!error) syncedTableCount++;
    }

    // 10. CRM Contacts & Documents
    const contactUuidMap = new Map<string, string>();
    const contactRows = store.crmContacts
      .map((contact) => {
        const orgUuid = orgUuidMap.get(contact.organizationId);
        if (!orgUuid) return null;
        const contactUuid = toPgUuid(contact.id);
        contactUuidMap.set(contact.id, contactUuid);
        return {
          id: contactUuid,
          organization_id: orgUuid,
          owner_user_id: profileIdByLegacyId.get(contact.ownerUserId) || null,
          contact_type: contact.type || 'CLIENT',
          name: contact.name,
          email: contact.email || null,
          phone: contact.phone || null,
          ninea: contact.ninea || null,
          address: contact.address || null,
          sector: contact.sector || null,
          whatsapp_opt_in: Boolean(contact.whatsappOptIn),
          pipeline_stage: contact.pipelineStage || 'NOUVEAU',
          notes: contact.notes || null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (contactRows.length > 0) {
      const { error } = await supa.from('crm_contacts').upsert(contactRows, { onConflict: 'id' });
      if (!error) syncedTableCount++;
    }

    const crmDocRows = store.crmDocuments
      .map((cdoc) => {
        const orgUuid = orgUuidMap.get(cdoc.organizationId);
        if (!orgUuid) return null;
        const contactUuid = cdoc.contactId ? contactUuidMap.get(cdoc.contactId) || null : null;
        return {
          id: toPgUuid(cdoc.id),
          organization_id: orgUuid,
          owner_user_id: profileIdByLegacyId.get(cdoc.ownerUserId) || null,
          contact_id: contactUuid,
          doc_kind: cdoc.kind,
          doc_number: cdoc.number,
          doc_date: (cdoc.date || new Date().toISOString()).slice(0, 10),
          contact_name: cdoc.contactName,
          status: cdoc.status,
          lines: cdoc.lines || [],
          payments: cdoc.payments || [],
          notes: cdoc.notes || null,
          synced_to_accounting: Boolean(cdoc.syncedToAccounting),
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (crmDocRows.length > 0) {
      const { error } = await supa
        .from('crm_documents')
        .upsert(crmDocRows, { onConflict: 'organization_id,doc_number' });
      if (!error) syncedTableCount++;
    }

    // 11. Accounting Fiscal Years, Journals, Accounts & Entries
    const fyUuidMap = new Map<string, string>();
    const fyRows = store.accountingFiscalYears
      .map((fy) => {
        const orgUuid = orgUuidMap.get(fy.organizationId);
        if (!orgUuid) return null;
        const fyUuid = toPgUuid(fy.id);
        fyUuidMap.set(fy.id, fyUuid);
        return {
          id: fyUuid,
          organization_id: orgUuid,
          label: fy.label,
          start_date: fy.startDate,
          end_date: fy.endDate,
          status: fy.status,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (fyRows.length > 0) {
      const { error } = await supa.from('accounting_fiscal_years').upsert(fyRows, { onConflict: 'id' });
      if (!error) syncedTableCount++;
    }

    const journalRows = store.accountingJournals
      .map((j) => {
        const orgUuid = orgUuidMap.get(j.organizationId);
        if (!orgUuid) return null;
        return {
          id: toPgUuid(`${j.organizationId}:${j.code}`),
          organization_id: orgUuid,
          code: j.code,
          name: j.name,
          journal_type: j.type,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (journalRows.length > 0) {
      const { error } = await supa
        .from('accounting_journals')
        .upsert(journalRows, { onConflict: 'organization_id,code' });
      if (!error) syncedTableCount++;
    }

    const accRows = store.accountingAccounts
      .map((acc) => {
        const orgUuid = orgUuidMap.get(acc.organizationId);
        if (!orgUuid) return null;
        return {
          id: toPgUuid(`${acc.organizationId}:${acc.code}`),
          organization_id: orgUuid,
          code: acc.code,
          label: acc.label,
          account_class: acc.accountClass,
          normal_balance: acc.normalBalance,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (accRows.length > 0) {
      const { error } = await supa
        .from('accounting_accounts')
        .upsert(accRows, { onConflict: 'organization_id,code' });
      if (!error) syncedTableCount++;
    }

    const entryRows = store.accountingEntries
      .map((ent) => {
        const orgUuid = orgUuidMap.get(ent.organizationId);
        const fyUuid = fyUuidMap.get(ent.fiscalYearId);
        if (!orgUuid || !fyUuid) return null;
        return {
          id: toPgUuid(ent.id),
          organization_id: orgUuid,
          fiscal_year_id: fyUuid,
          journal_code: ent.journalCode,
          entry_number: ent.entryNumber,
          entry_date: (ent.entryDate || new Date().toISOString()).slice(0, 10),
          reference: ent.reference || null,
          description: ent.description,
          lines: ent.lines || [],
          created_by: ent.createdBy || 'Système',
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (entryRows.length > 0) {
      const { error } = await supa
        .from('accounting_entries')
        .upsert(entryRows, { onConflict: 'organization_id,entry_number' });
      if (!error) syncedTableCount++;
    }

    // 12. Tasks
    const taskRows = store.tasks
      .map((tsk) => {
        const orgUuid = orgUuidMap.get(tsk.organizationId);
        if (!orgUuid) return null;
        return {
          id: toPgUuid(tsk.id),
          organization_id: orgUuid,
          owner_user_id: profileIdByLegacyId.get(tsk.ownerUserId) || null,
          assignee_user_id: profileIdByLegacyId.get(tsk.assigneeUserId) || null,
          code: tsk.code,
          title: tsk.title,
          description: tsk.description || null,
          status: tsk.status,
          priority: tsk.priority,
          category: tsk.category,
          due_date: tsk.dueDate ? tsk.dueDate.slice(0, 10) : null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (taskRows.length > 0) {
      const { error } = await supa.from('tasks').upsert(taskRows, { onConflict: 'id' });
      if (!error) syncedTableCount++;
    }

    // 13. Recent Audit Logs
    if (store.auditLogs.length > 0) {
      const recentAuditRows = store.auditLogs.slice(0, 100).map((entry) => {
        const orgId = (entry as { organizationId?: string }).organizationId;
        return {
          id: toPgUuid(entry.id),
          organization_id: orgId ? orgUuidMap.get(orgId) || toPgUuid(orgId) : null,
        actor_name: entry.actorName,
        actor_space: entry.actorSpace,
        action: entry.action,
        target_type: entry.targetType,
        target_id: entry.targetId || null,
        target_label: entry.targetLabel || null,
        details: entry.details,
        severity: entry.severity,
        created_at: entry.timestamp,
        };
      });
      const { error } = await supa.from('audit_logs').upsert(recentAuditRows, { onConflict: 'id' });
      if (!error) syncedTableCount++;
    }

    runtimeStatus.migrationsApplied = true;
    runtimeStatus.tablesDetected = Math.max(runtimeStatus.tablesDetected, syncedTableCount, 4);
    return true;
  } catch (err) {
    runtimeStatus.lastError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export async function syncUserToSupabaseAuth(params: {
  email: string;
  password?: string;
  fullName?: string;
}): Promise<void> {
  const supa = getServiceRoleSupabaseClient();
  if (!supa || !params.email?.trim() || !params.password || params.password.length < 6) return;
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    await supa.auth.admin.createUser({
      email: cleanEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: params.fullName ? { full_name: params.fullName } : undefined,
    });
  } catch {
    // Non-blocking mirror (user may already exist in auth.users)
  }
}

export async function syncDatabaseNow(payload: Record<string, unknown>): Promise<DbRuntimeStatus> {
  migrationAttempted = false;
  await detectSchemaReadiness();
  await persistRuntimePayloadToPostgres(payload);
  await waitForPendingPostgresSync();
  return getDbRuntimeStatus();
}

export function persistRuntimePayloadToPostgres(payload: Record<string, unknown>): Promise<void> {
  if (db.isMock && !getServiceRoleSupabaseClient()) {
    return Promise.resolve();
  }

  return enqueueDbWork(async () => {
    if (!db.isMock && runtimeStatus.persistenceMode === 'postgresql' && runtimeStatus.connected) {
      await db.query(
        `
          INSERT INTO public.app_runtime_state (state_key, payload, updated_at)
          VALUES ('primary', $1::jsonb, NOW())
          ON CONFLICT (state_key) DO UPDATE SET
            payload = EXCLUDED.payload,
            updated_at = NOW()
        `,
        [JSON.stringify(payload)],
      );
      await syncRelationalTablesToPostgres();
      runtimeStatus.lastSyncAt = new Date().toISOString();
      runtimeStatus.lastError = null;
      return;
    }

    const supa = getServiceRoleSupabaseClient();
    if (supa) {
      const restOk = await syncRelationalTablesViaSupabaseRest();
      const { error } = await supa.from('app_runtime_state').upsert({
        state_key: 'primary',
        payload,
        updated_at: new Date().toISOString(),
      });
      if (!error || restOk) {
        runtimeStatus.connected = true;
        runtimeStatus.persistenceMode = 'supabase-rest';
        runtimeStatus.lastSyncAt = new Date().toISOString();
        runtimeStatus.restError = error ? error.message : null;
        runtimeStatus.lastError = null;
      } else {
        const restMsg = error?.message || runtimeStatus.lastError || 'Supabase REST inaccessible';
        runtimeStatus.restError = restMsg;
        runtimeStatus.lastError = runtimeStatus.pgError
          ? `PostgreSQL: ${runtimeStatus.pgError} | Supabase REST: ${restMsg}`
          : `Supabase REST: ${restMsg}`;
      }
    }
  });
}

export function persistAuditLogEntry(entry: {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorSpace: string;
  action: string;
  targetType: string;
  targetId?: string;
  targetLabel?: string;
  details: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  organizationId?: string;
}): void {
  const orgUuid = entry.organizationId ? toPgUuid(entry.organizationId) : null;
  if (!db.isMock && runtimeStatus.persistenceMode === 'postgresql' && runtimeStatus.connected && runtimeStatus.migrationsApplied) {
    void enqueueDbWork(async () => {
      await db.query(
        `
          INSERT INTO public.audit_logs (
            id, organization_id, actor_name, actor_space, action, target_type,
            target_id, target_label, details, severity, created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          toPgUuid(entry.id),
          orgUuid,
          entry.actorName,
          entry.actorSpace,
          entry.action,
          entry.targetType,
          entry.targetId || null,
          entry.targetLabel || null,
          entry.details,
          entry.severity,
          entry.timestamp,
        ],
      );
    });
    return;
  }

  const supa = getServiceRoleSupabaseClient();
  if (supa) {
    void enqueueDbWork(async () => {
      await supa.from('audit_logs').upsert(
        {
          id: toPgUuid(entry.id),
          organization_id: orgUuid,
          actor_name: entry.actorName,
          actor_space: entry.actorSpace,
          action: entry.action,
          target_type: entry.targetType,
          target_id: entry.targetId || null,
          target_label: entry.targetLabel || null,
          details: entry.details,
          severity: entry.severity,
          created_at: entry.timestamp,
        },
        { onConflict: 'id' },
      );
    });
  }
}

export function persistLoginEventToPostgres(event: {
  userId?: string;
  organizationId?: string;
  email: string;
  space: string;
  success: boolean;
  failureReason?: string;
  ipAddress?: string;
  userAgent?: string;
}): void {
  const orgUuid = event.organizationId ? toPgUuid(event.organizationId) : null;
  const cleanEmail = event.email.trim().toLowerCase();
  if (!db.isMock && runtimeStatus.persistenceMode === 'postgresql' && runtimeStatus.connected && runtimeStatus.migrationsApplied) {
    void enqueueDbWork(async () => {
      await db.query(
        `
          INSERT INTO public.login_events (
            organization_id, email, space, success, failure_reason, ip_address, user_agent
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          orgUuid,
          cleanEmail,
          event.space,
          event.success,
          event.failureReason || null,
          event.ipAddress || null,
          event.userAgent || null,
        ],
      );
    });
    return;
  }

  const supa = getServiceRoleSupabaseClient();
  if (supa) {
    void enqueueDbWork(async () => {
      await supa.from('login_events').insert({
        organization_id: orgUuid,
        email: cleanEmail,
        space: event.space,
        success: event.success,
        failure_reason: event.failureReason || null,
        ip_address: event.ipAddress || null,
        user_agent: event.userAgent || null,
      });
    });
  }
}

export function persistSecurityEventToPostgres(event: {
  id: string;
  organizationId?: string;
  email?: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  ipAddress?: string;
  details: string;
  createdAt: string;
}): void {
  const orgUuid = event.organizationId ? toPgUuid(event.organizationId) : null;
  if (!db.isMock && runtimeStatus.persistenceMode === 'postgresql' && runtimeStatus.connected && runtimeStatus.migrationsApplied) {
    void enqueueDbWork(async () => {
      await db.query(
        `
          INSERT INTO public.security_events (
            id, organization_id, event_type, severity, ip_address, details, created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          toPgUuid(event.id),
          orgUuid,
          event.eventType,
          event.severity,
          event.ipAddress || null,
          JSON.stringify({ email: event.email, message: event.details }),
          event.createdAt,
        ],
      );
    });
    return;
  }

  const supa = getServiceRoleSupabaseClient();
  if (supa) {
    void enqueueDbWork(async () => {
      await supa.from('security_events').upsert(
        {
          id: toPgUuid(event.id),
          organization_id: orgUuid,
          event_type: event.eventType,
          severity: event.severity,
          ip_address: event.ipAddress || null,
          details: { email: event.email, message: event.details },
          created_at: event.createdAt,
        },
        { onConflict: 'id' },
      );
    });
  }
}
