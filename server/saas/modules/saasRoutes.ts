import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  createUserSupabaseClient,
  getServiceRoleSupabaseClient,
  getSupabaseConfig,
  getSupabasePublicConfig,
  isSupabaseAuthConfigured,
} from '../config/supabase.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import {
  createSaasAuthResolver,
  type SaasAuthenticatedRequest,
  type SaasMiddlewareDeps,
} from '../middleware/saasContextMiddleware.js';
import {
  DEFAULT_ALL_MODULES,
  PERMISSIONS_CATALOG,
  ensureDefaultOrganizationAndMembership,
  findMembership,
  findOrganization,
  hashInvitationToken,
  listMembershipsForActor,
  listRolesForOrganization,
  recordSecurityEvent,
  saasState,
  type OrganizationStatus,
  type SaasDocumentMetaRecord,
  type SaasPlanRecord,
} from '../store/saasState.js';
import {
  buildCurrentSnapshotPayload,
  flushPersistenceToPostgres,
  scheduleServerSave,
} from '../../persistence.js';
import {
  getDbRuntimeStatus,
  persistLoginEventToPostgres,
  syncDatabaseNow,
} from '../db/postgresSync.js';
import { hashPasswordSecure, store } from '../../db.js';
import { dispatchConfirmationEmail } from '../../emailDispatcher.js';

export interface RegisterSaasRoutesDeps extends SaasMiddlewareDeps {
  getAuditLogs: () => Array<{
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
  }>;
}

const VALID_DOC_KINDS = new Set([
  'DOCUMENT',
  'INVOICE',
  'QUOTE',
  'CONTRACT',
  'REPORT',
  'PV',
  'ATTACHMENT',
  'IMAGE',
]);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function sanitizeFileName(raw: string): string {
  const base = raw.split('/').pop()?.split('\\').pop() || 'document.bin';
  return base.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'document.bin';
}

function resolveDocKindFolder(docKind: string): string {
  switch (docKind) {
    case 'INVOICE':
    case 'QUOTE':
      return 'invoices';
    case 'CONTRACT':
      return 'contracts';
    case 'IMAGE':
      return 'images';
    case 'ATTACHMENT':
      return 'attachments';
    default:
      return 'documents';
  }
}

export function registerSaasRoutes(app: Express, deps: RegisterSaasRoutesDeps): void {
  const { requireSaasAuth, requirePermission, requireSaasAdmin } = createSaasAuthResolver(deps);
  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: Number(process.env.AUTH_RATE_LIMIT_MAX || 40),
    keyPrefix: 'saas-auth',
    message: 'Trop de tentatives d’authentification. Réessayez dans quelques minutes.',
  });

  // =========================================================================
  // 1. CONTEXTE ACTIF, STATUT SUPABASE & CHANGEMENT D'ENTREPRISE
  // =========================================================================

  app.get('/api/saas/status', (_req: Request, res: Response) => {
    const cfg = getSupabaseConfig();
    const dbStatus = getDbRuntimeStatus();
    res.json({
      ok: true,
      supabaseAuthConfigured: cfg.anonConfigured,
      supabaseAdminConfigured: cfg.serviceRoleConfigured,
      publicSupabase: getSupabasePublicConfig(),
      storageBucket: cfg.storageBucket,
      emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim() || process.env.EMAIL_WEBHOOK_URL?.trim()),
      database: {
        configured: dbStatus.configured,
        connected: dbStatus.connected,
        migrationsApplied: dbStatus.migrationsApplied,
        persistenceMode: dbStatus.persistenceMode,
        tablesDetected: dbStatus.tablesDetected,
        lastSyncAt: dbStatus.lastSyncAt,
      },
      plansCount: saasState.plans.length,
    });
  });

  app.get('/api/saas/context', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const org = findOrganization(ctx.organizationId);
    const memberships = ctx.isSaasAdmin
      ? saasState.organizations.map((o) => ({
          organizationId: o.id,
          organizationName: o.name,
          organizationType: o.organizationType,
          logoUrl: o.logoUrl,
          status: o.status,
          roleCode: ctx.saasRole || 'SUPERADMIN',
          memberStatus: 'ACTIVE',
        }))
      : listMembershipsForActor(ctx.userId, ctx.email).map((m) => {
          const mOrg = findOrganization(m.organizationId);
          return {
            organizationId: m.organizationId,
            organizationName: mOrg?.name || m.organizationId,
            organizationType: mOrg?.organizationType || 'ENTREPRISE',
            logoUrl: mOrg?.logoUrl,
            status: mOrg?.status || 'ACTIVE',
            roleCode: m.legacyRole,
            memberStatus: m.status,
          };
        });

    const subscription = saasState.subscriptions.find(
      (s) => s.organizationId === ctx.organizationId,
    );

    res.json({
      ok: true,
      context: ctx,
      organization: org || null,
      organizations: memberships,
      subscription: subscription || null,
      permissionsCatalog: PERMISSIONS_CATALOG,
    });
  });

  app.post('/api/saas/auth/switch-organization', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const { organizationId } = (req.body || {}) as { organizationId?: string };
    if (!organizationId?.trim()) {
      return res.status(400).json({ ok: false, error: 'Identifiant organisation requis.' });
    }
    const target = findOrganization(organizationId);
    if (!target) {
      return res.status(404).json({ ok: false, error: 'Organisation introuvable.' });
    }
    if (!ctx.isSaasAdmin) {
      const mem = findMembership(target.id, ctx.userId, ctx.email);
      if (!mem || mem.status !== 'ACTIVE') {
        recordSecurityEvent({
          organizationId: target.id,
          userId: ctx.userId,
          email: ctx.email,
          eventType: 'ORG_SWITCH_DENIED',
          severity: 'WARNING',
          ipAddress: req.ip,
          details: `Refus de bascule vers ${target.name} pour ${ctx.email}.`,
        });
        return res.status(403).json({
          ok: false,
          error: 'Vous n’êtes pas membre actif de cette entreprise.',
        });
      }
      if (['SUSPENDED', 'CANCELLED'].includes(target.status)) {
        return res.status(403).json({
          ok: false,
          error: 'Cette organisation est actuellement suspendue.',
        });
      }
    }

    saasState.userActiveOrg[ctx.userId] = target.id;
    scheduleServerSave();

    deps.addAuditLog({
      actorId: ctx.userId,
      actorName: ctx.name,
      actorSpace: ctx.space,
      action: 'ORG_CONTEXT_SWITCHED',
      targetType: 'SESSION',
      targetId: target.id,
      targetLabel: target.name,
      details: `Bascule de l'entreprise active vers ${target.name}.`,
      severity: 'INFO',
    });

    const subscription = saasState.subscriptions.find((s) => s.organizationId === target.id) || null;
    res.json({
      ok: true,
      activeOrganizationId: target.id,
      organization: target,
      subscription,
    });
  });

  // =========================================================================
  // 2. AUTHENTIFICATION SUPABASE (SIGNUP / LOGIN / RESET PASSWORD / REFRESH)
  // =========================================================================

  app.post('/api/saas/auth/register', authRateLimiter, async (req: Request, res: Response) => {
    const caller = deps.getActiveActor(req);
    const isCallerSaasAdmin =
      caller?.space === 'superadmin' && ['SUPERADMIN', 'SECURITY_ADMIN'].includes(caller.role);
    if (process.env.ALLOW_PUBLIC_SIGNUP !== 'true' && !isCallerSaasAdmin) {
      return res.status(403).json({
        ok: false,
        error:
          'L’inscription publique est désactivée. Veuillez utiliser une invitation ou contacter un administrateur.',
      });
    }

    const { email, password, fullName, organizationName, sector, city, planCode } = (req.body ||
      {}) as {
      email?: string;
      password?: string;
      fullName?: string;
      organizationName?: string;
      sector?: string;
      city?: string;
      planCode?: SaasPlanRecord['code'];
    };

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ ok: false, error: 'Adresse e-mail professionnelle invalide.' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Le mot de passe doit contenir au moins 8 caractères.',
      });
    }
    if (!fullName?.trim() || !organizationName?.trim()) {
      return res.status(400).json({
        ok: false,
        error: 'Le nom complet et le nom de l’entreprise sont obligatoires.',
      });
    }

    const existingUser = store.intranetUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existingUser) {
      return res.status(409).json({
        ok: false,
        error: 'Un compte existe déjà avec cette adresse e-mail.',
      });
    }

    let authUserId: string = crypto.randomUUID();
    let emailConfirmationRequired = false;

    if (isSupabaseAuthConfigured()) {
      const supa = createUserSupabaseClient();
      if (supa) {
        const redirectTo = `${(process.env.FRONTEND_URL || process.env.APP_ORIGIN || 'http://localhost:3000').split(',')[0].trim()}/#/connexion`;
        const { data, error } = await supa.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              full_name: fullName.trim(),
            },
          },
        });
        if (error) {
          return res.status(400).json({ ok: false, error: error.message });
        }
        if (data.user?.id) {
          authUserId = data.user.id;
          emailConfirmationRequired = !data.user.email_confirmed_at;
        }
      }
    }

    const orgId = `org-${crypto.randomUUID()}`;
    const slugBase = sanitizeSlug(organizationName.trim()) || 'entreprise';
    const slug = saasState.organizations.some((o) => o.slug === slugBase)
      ? `${slugBase}-${crypto.randomUUID().slice(0, 6)}`
      : slugBase;
    const ts = new Date().toISOString();

    const selectedPlan =
      saasState.plans.find((p) => p.code === (planCode || 'BUSINESS')) || saasState.plans[0];

    const newOrg = {
      id: orgId,
      slug,
      subdomain: slug,
      name: organizationName.trim(),
      organizationType: 'ENTREPRISE' as const,
      sector: sector?.trim() || 'Services & Entreprise',
      ninea: 'EN COURS',
      city: city?.trim() || 'Dakar',
      country: 'Sénégal',
      status: 'TRIAL' as OrganizationStatus,
      trialEndsAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
      enabledModules: selectedPlan ? [...selectedPlan.includedModules] : [...DEFAULT_ALL_MODULES],
      createdAt: ts,
      updatedAt: ts,
    };
    saasState.organizations.push(newOrg);

    if (selectedPlan) {
      saasState.subscriptions.push({
        id: `sub-${crypto.randomUUID()}`,
        organizationId: newOrg.id,
        planId: selectedPlan.id,
        planCode: selectedPlan.code,
        planName: selectedPlan.name,
        status: 'TRIALING',
        billingCycle: 'MONTHLY',
        currentPeriodStart: ts,
        currentPeriodEnd: newOrg.trialEndsAt!,
        trialEndsAt: newOrg.trialEndsAt,
        seatsLimit: selectedPlan.maxUsers,
        storageLimitMb: selectedPlan.maxStorageMb,
        updatedAt: ts,
      });
    }

    store.intranetUsers.push({
      id: authUserId,
      organizationId: newOrg.id,
      organizationName: newOrg.name,
      email: cleanEmail,
      name: fullName.trim(),
      role: 'OWNER',
      title: 'Fondateur / Direction',
      passwordHash: hashPasswordSecure(password),
      status: 'ACTIVE',
      createdAt: ts,
    });

    ensureDefaultOrganizationAndMembership({
      userId: authUserId,
      email: cleanEmail,
      name: fullName.trim(),
      organizationId: newOrg.id,
      organizationName: newOrg.name,
      roleCode: 'OWNER',
      title: 'Fondateur / Direction',
    });

    deps.addAuditLog({
      actorId: authUserId,
      actorName: fullName.trim(),
      actorSpace: 'intranet',
      action: 'TENANT_REGISTERED',
      targetType: 'USER',
      targetId: newOrg.id,
      targetLabel: newOrg.name,
      details: `Création du compte et de l'espace entreprise ${newOrg.name} (${cleanEmail}).`,
      severity: 'INFO',
    });

    await flushPersistenceToPostgres({ force: true });
    persistLoginEventToPostgres({
      userId: authUserId,
      organizationId: newOrg.id,
      email: cleanEmail,
      space: 'intranet',
      success: true,
      ipAddress: req.ip,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
    });

    res.status(201).json({
      ok: true,
      userId: authUserId,
      email: cleanEmail,
      organization: newOrg,
      emailConfirmationRequired,
      message: emailConfirmationRequired
        ? 'Compte créé. Vérifiez votre boîte e-mail pour confirmer votre adresse avant de vous connecter.'
        : 'Compte et espace entreprise créés avec succès.',
    });
  });

  app.post('/api/saas/auth/forgot-password', authRateLimiter, async (req: Request, res: Response) => {
    const { email } = (req.body || {}) as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ ok: false, error: 'Adresse e-mail invalide.' });
    }

    const frontendBase = (process.env.FRONTEND_URL || process.env.APP_ORIGIN || 'http://localhost:3000')
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
    const redirectTo = `${frontendBase}/#/connexion?mode=reset-password`;

    if (isSupabaseAuthConfigured()) {
      const supa = createUserSupabaseClient();
      if (supa) {
        await supa.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
      }
    }

    recordSecurityEvent({
      email: cleanEmail,
      eventType: 'PASSWORD_RESET_REQUESTED',
      severity: 'INFO',
      ipAddress: req.ip,
      details: `Demande de réinitialisation de mot de passe enregistrée.`,
    });

    // Réponse générique anti-énumération de comptes
    res.json({
      ok: true,
      message:
        'Si un compte correspond à cette adresse e-mail, un lien de réinitialisation vient d’être envoyé.',
    });
  });

  app.post('/api/saas/auth/reset-password', authRateLimiter, async (req: Request, res: Response) => {
    const { accessToken, newPassword } = (req.body || {}) as {
      accessToken?: string;
      newPassword?: string;
    };
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
      });
    }

    if (isSupabaseAuthConfigured() && accessToken) {
      const supa = createUserSupabaseClient(accessToken);
      if (supa) {
        const { data, error } = await supa.auth.updateUser({ password: newPassword });
        if (error) {
          return res.status(400).json({ ok: false, error: error.message });
        }
        if (data.user?.email) {
          const emailLower = data.user.email.toLowerCase();
          const u = store.intranetUsers.find((item) => item.email.toLowerCase() === emailLower);
          if (u) {
            u.passwordHash = hashPasswordSecure(newPassword);
            scheduleServerSave();
          }
        }
        return res.json({ ok: true, message: 'Mot de passe mis à jour avec succès.' });
      }
    }

    return res.status(400).json({
      ok: false,
      error: 'Lien ou jeton de réinitialisation invalide ou expiré.',
    });
  });

  app.post('/api/saas/auth/refresh', authRateLimiter, async (req: Request, res: Response) => {
    const { refreshToken } = (req.body || {}) as { refreshToken?: string };
    if (!refreshToken) {
      return res.status(400).json({ ok: false, error: 'Refresh token manquant.' });
    }
    const supa = createUserSupabaseClient();
    if (!supa) {
      return res.status(400).json({ ok: false, error: 'Supabase Auth non configuré sur ce serveur.' });
    }
    const { data, error } = await supa.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) {
      return res.status(401).json({ ok: false, error: error?.message || 'Session expirée.' });
    }
    res.json({
      ok: true,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
    });
  });

  // =========================================================================
  // 3. ORGANISATIONS, MEMBRES & INVITATIONS MULTI-TENANT
  // =========================================================================

  app.get('/api/saas/organizations', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    if (ctx.isSaasAdmin) {
      return res.json({ ok: true, organizations: saasState.organizations });
    }
    const memberOrgIds = new Set(
      listMembershipsForActor(ctx.userId, ctx.email).map((m) => m.organizationId),
    );
    const orgs = saasState.organizations.filter((o) => memberOrgIds.has(o.id));
    res.json({ ok: true, organizations: orgs });
  });

  app.post('/api/saas/organizations', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const { name, organizationType, sector, city, ninea } = (req.body || {}) as {
      name?: string;
      organizationType?: SaasOrganizationRecordType;
      sector?: string;
      city?: string;
      ninea?: string;
    };
    if (!name?.trim()) {
      return res.status(400).json({ ok: false, error: 'Nom de l’entreprise requis.' });
    }
    const orgId = `org-${crypto.randomUUID()}`;
    const slugBase = sanitizeSlug(name.trim()) || 'entreprise';
    const slug = saasState.organizations.some((o) => o.slug === slugBase)
      ? `${slugBase}-${crypto.randomUUID().slice(0, 6)}`
      : slugBase;
    const ts = new Date().toISOString();
    const created = {
      id: orgId,
      slug,
      subdomain: slug,
      name: name.trim(),
      organizationType: (organizationType || 'ENTREPRISE') as 'ENTREPRISE' | 'ONG_ASSOCIATION',
      sector: sector?.trim() || 'Services',
      ninea: ninea?.trim() || 'EN COURS',
      city: city?.trim() || 'Dakar',
      country: 'Sénégal',
      status: 'TRIAL' as const,
      trialEndsAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
      enabledModules: [...DEFAULT_ALL_MODULES],
      createdAt: ts,
      updatedAt: ts,
    };
    saasState.organizations.push(created);

    const membership = {
      id: `mem-${crypto.randomUUID()}`,
      organizationId: created.id,
      userId: ctx.userId,
      email: ctx.email.toLowerCase(),
      name: ctx.name,
      legacyRole: 'OWNER',
      roleIds: ['role-tpl-owner'],
      status: 'ACTIVE' as const,
      title: 'Propriétaire',
      joinedAt: ts,
      updatedAt: ts,
    };
    saasState.memberships.push(membership);
    saasState.userActiveOrg[ctx.userId] = created.id;

    const starterPlan = saasState.plans.find((p) => p.code === 'BUSINESS') || saasState.plans[0];
    if (starterPlan) {
      saasState.subscriptions.push({
        id: `sub-${crypto.randomUUID()}`,
        organizationId: created.id,
        planId: starterPlan.id,
        planCode: starterPlan.code,
        planName: starterPlan.name,
        status: 'TRIALING',
        billingCycle: 'MONTHLY',
        currentPeriodStart: ts,
        currentPeriodEnd: created.trialEndsAt!,
        trialEndsAt: created.trialEndsAt,
        seatsLimit: starterPlan.maxUsers,
        storageLimitMb: starterPlan.maxStorageMb,
        updatedAt: ts,
      });
    }

    deps.addAuditLog({
      actorId: ctx.userId,
      actorName: ctx.name,
      actorSpace: ctx.space,
      action: 'ORGANIZATION_CREATED',
      targetType: 'SYSTEM',
      targetId: created.id,
      targetLabel: created.name,
      details: `Nouvelle organisation créée : ${created.name}.`,
      severity: 'INFO',
    });

    scheduleServerSave();
    res.status(201).json({ ok: true, organization: created });
  });

  app.get('/api/saas/members', requirePermission('users.view'), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const members = saasState.memberships.filter((m) => m.organizationId === ctx.organizationId);
    const roles = listRolesForOrganization(ctx.organizationId);
    res.json({ ok: true, organizationId: ctx.organizationId, members, roles });
  });

  app.patch(
    '/api/saas/members/:memberId/status',
    requirePermission('users.manage'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const { status } = (req.body || {}) as { status?: 'ACTIVE' | 'SUSPENDED' };
      if (!status || !['ACTIVE', 'SUSPENDED'].includes(status)) {
        return res.status(400).json({ ok: false, error: 'Statut membre invalide.' });
      }
      const member = saasState.memberships.find(
        (m) => m.id === req.params.memberId && m.organizationId === ctx.organizationId,
      );
      if (!member) {
        return res.status(404).json({ ok: false, error: 'Membre introuvable dans cette organisation.' });
      }
      if (member.userId === ctx.userId && status === 'SUSPENDED') {
        return res.status(400).json({ ok: false, error: 'Impossible de suspendre votre propre accès.' });
      }
      member.status = status;
      member.updatedAt = new Date().toISOString();
      scheduleServerSave();

      deps.addAuditLog({
        actorId: ctx.userId,
        actorName: ctx.name,
        actorSpace: ctx.space,
        action: status === 'SUSPENDED' ? 'MEMBER_SUSPENDED' : 'MEMBER_REACTIVATED',
        targetType: 'USER',
        targetId: member.userId,
        targetLabel: member.email,
        details: `Statut du membre ${member.email} passé à ${status}.`,
        severity: status === 'SUSPENDED' ? 'WARNING' : 'INFO',
      });

      res.json({ ok: true, member });
    },
  );

  app.get('/api/saas/invitations', requirePermission('users.invite'), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const invitations = saasState.invitations.filter(
      (inv) => inv.organizationId === ctx.organizationId,
    );
    res.json({ ok: true, invitations });
  });

  app.post('/api/saas/invitations', requirePermission('users.invite'), async (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const { email, roleId, roleCode } = (req.body || {}) as {
      email?: string;
      roleId?: string;
      roleCode?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ ok: false, error: 'Adresse e-mail de l’invité invalide.' });
    }

    const sub = saasState.subscriptions.find((s) => s.organizationId === ctx.organizationId);
    const activeMembersCount = saasState.memberships.filter(
      (m) => m.organizationId === ctx.organizationId && m.status === 'ACTIVE',
    ).length;
    if (sub && activeMembersCount >= sub.seatsLimit) {
      return res.status(403).json({
        ok: false,
        error: `Limite d'utilisateurs atteinte (${sub.seatsLimit} sièges). Mettez à niveau votre abonnement.`,
        code: 'PLAN_SEAT_LIMIT_REACHED',
      });
    }

    const availableRoles = listRolesForOrganization(ctx.organizationId);
    const matchedRole =
      (roleId && availableRoles.find((r) => r.id === roleId)) ||
      (roleCode && availableRoles.find((r) => r.code === roleCode)) ||
      availableRoles.find((r) => r.code === 'EMPLOYEE');

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashInvitationToken(rawToken);
    const ts = new Date().toISOString();

    const invitation = {
      id: `inv-${crypto.randomUUID()}`,
      organizationId: ctx.organizationId,
      organizationName: ctx.organizationName,
      email: cleanEmail,
      roleId: matchedRole?.id,
      roleCode: matchedRole?.code || 'EMPLOYEE',
      tokenHash,
      status: 'PENDING' as const,
      invitedByUserId: ctx.userId,
      invitedByName: ctx.name,
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      createdAt: ts,
    };
    saasState.invitations.unshift(invitation);
    scheduleServerSave();

    const frontendBase = (process.env.FRONTEND_URL || process.env.APP_ORIGIN || 'http://localhost:3000')
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
    const inviteUrl = `${frontendBase}/#/connexion?invite=${rawToken}`;

    if (process.env.RESEND_API_KEY?.trim() || process.env.EMAIL_WEBHOOK_URL?.trim()) {
      void dispatchConfirmationEmail({
        toEmail: cleanEmail,
        toName: cleanEmail.split('@')[0],
        subject: `Invitation à rejoindre ${ctx.organizationName} sur Teranga Prestige Digital`,
        body: `Bonjour,\n\n${ctx.name} vous invite à rejoindre l'espace entreprise "${ctx.organizationName}" avec le rôle ${invitation.roleCode}.\n\nAcceptez l'invitation ici : ${inviteUrl}\n\nCe lien expire dans 7 jours.`,
        depositLink: inviteUrl,
      });
    }

    deps.addAuditLog({
      actorId: ctx.userId,
      actorName: ctx.name,
      actorSpace: ctx.space,
      action: 'MEMBER_INVITED',
      targetType: 'USER',
      targetId: invitation.id,
      targetLabel: cleanEmail,
      details: `Invitation envoyée à ${cleanEmail} (rôle ${invitation.roleCode}).`,
      severity: 'INFO',
    });

    res.status(201).json({
      ok: true,
      invitation,
      inviteUrl,
    });
  });

  app.post('/api/saas/invitations/accept', authRateLimiter, async (req: Request, res: Response) => {
    const { token, fullName, password } = (req.body || {}) as {
      token?: string;
      fullName?: string;
      password?: string;
    };
    if (!token?.trim()) {
      return res.status(400).json({ ok: false, error: 'Jeton d’invitation requis.' });
    }
    const tokenHash = hashInvitationToken(token.trim());
    const invitation = saasState.invitations.find((inv) => inv.tokenHash === tokenHash);
    if (!invitation || invitation.status !== 'PENDING') {
      return res.status(404).json({ ok: false, error: 'Invitation introuvable ou déjà utilisée.' });
    }
    if (new Date(invitation.expiresAt).getTime() < Date.now()) {
      invitation.status = 'EXPIRED';
      await flushPersistenceToPostgres({ force: true });
      return res.status(410).json({ ok: false, error: 'Cette invitation a expiré.' });
    }

    const isAccountingInvite = ['ACCOUNTANT', 'READ_ONLY'].includes(invitation.roleCode);
    const existing = isAccountingInvite
      ? store.accountingUsers.find((u) => u.email.toLowerCase() === invitation.email.toLowerCase())
      : store.intranetUsers.find((u) => u.email.toLowerCase() === invitation.email.toLowerCase());
    const userId = existing?.id || `${isAccountingInvite ? 'acc' : 'usr'}-${crypto.randomUUID()}`;
    const displayName = existing?.name || fullName?.trim() || invitation.email.split('@')[0];

    if (!existing) {
      if (!password || password.length < 8) {
        return res.status(400).json({
          ok: false,
          error: 'Veuillez choisir un mot de passe d’au moins 8 caractères pour activer votre compte.',
        });
      }
      if (isAccountingInvite) {
        store.accountingUsers.push({
          id: userId,
          organizationId: invitation.organizationId,
          organizationName: invitation.organizationName,
          email: invitation.email,
          name: displayName,
          role: invitation.roleCode as 'ACCOUNTANT' | 'READ_ONLY',
          passwordHash: hashPasswordSecure(password),
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
        });
      } else {
        store.intranetUsers.push({
          id: userId,
          organizationId: invitation.organizationId,
          organizationName: invitation.organizationName,
          email: invitation.email,
          name: displayName,
          role: (['OWNER', 'DIRECTION', 'MANAGER', 'EMPLOYEE'].includes(invitation.roleCode)
            ? invitation.roleCode
            : 'EMPLOYEE') as 'OWNER' | 'DIRECTION' | 'MANAGER' | 'EMPLOYEE',
          title: 'Collaborateur invité',
          passwordHash: hashPasswordSecure(password),
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
        });
      }
    }

    const ts = new Date().toISOString();
    const existingMem = findMembership(invitation.organizationId, userId, invitation.email);
    if (existingMem) {
      existingMem.status = 'ACTIVE';
      if (invitation.roleId && !existingMem.roleIds.includes(invitation.roleId)) {
        existingMem.roleIds.push(invitation.roleId);
      }
      existingMem.updatedAt = ts;
    } else {
      saasState.memberships.push({
        id: `mem-${crypto.randomUUID()}`,
        organizationId: invitation.organizationId,
        userId,
        email: invitation.email,
        name: displayName,
        legacyRole: invitation.roleCode,
        roleIds: invitation.roleId ? [invitation.roleId] : ['role-tpl-employee'],
        status: 'ACTIVE',
        joinedAt: ts,
        updatedAt: ts,
      });
    }

    invitation.status = 'ACCEPTED';
    invitation.acceptedAt = ts;
    await flushPersistenceToPostgres({ force: true });

    res.json({
      ok: true,
      organizationId: invitation.organizationId,
      organizationName: invitation.organizationName,
      email: invitation.email,
      message: 'Invitation acceptée. Votre accès à l’organisation est maintenant actif.',
    });
  });

  app.delete(
    '/api/saas/invitations/:id',
    requirePermission('users.invite'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const inv = saasState.invitations.find(
        (i) => i.id === req.params.id && i.organizationId === ctx.organizationId,
      );
      if (!inv) {
        return res.status(404).json({ ok: false, error: 'Invitation introuvable.' });
      }
      inv.status = 'REVOKED';
      scheduleServerSave();
      res.json({ ok: true, invitation: inv });
    },
  );

  // =========================================================================
  // 4. RBAC DYNAMIQUE : RÔLES, PERMISSIONS & AFFECTATIONS
  // =========================================================================

  app.get('/api/saas/permissions', requireSaasAuth(), (_req: Request, res: Response) => {
    res.json({ ok: true, permissions: PERMISSIONS_CATALOG });
  });

  app.get('/api/saas/roles', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    res.json({
      ok: true,
      roles: listRolesForOrganization(ctx.organizationId),
      permissions: PERMISSIONS_CATALOG.filter((p) => !p.isSaasOnly),
    });
  });

  app.post('/api/saas/roles', requirePermission('roles.manage'), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const { name, code, description, permissionCodes } = (req.body || {}) as {
      name?: string;
      code?: string;
      description?: string;
      permissionCodes?: string[];
    };
    if (!name?.trim()) {
      return res.status(400).json({ ok: false, error: 'Le nom du rôle est obligatoire.' });
    }
    const allowedCodes = new Set(PERMISSIONS_CATALOG.filter((p) => !p.isSaasOnly).map((p) => p.code));
    const filteredPerms = Array.isArray(permissionCodes)
      ? permissionCodes.filter((c) => allowedCodes.has(c))
      : [];

    const roleCode = (code?.trim() || sanitizeSlug(name).toUpperCase().replace(/-/g, '_')).slice(
      0,
      36,
    );
    const duplicate = listRolesForOrganization(ctx.organizationId).some(
      (r) => r.organizationId === ctx.organizationId && r.code === roleCode,
    );
    if (duplicate) {
      return res.status(409).json({ ok: false, error: 'Un rôle avec ce code existe déjà.' });
    }

    const ts = new Date().toISOString();
    const newRole = {
      id: `role-${crypto.randomUUID()}`,
      organizationId: ctx.organizationId,
      code: roleCode,
      name: name.trim(),
      description: description?.trim() || 'Rôle personnalisé entreprise',
      isSystem: false,
      permissionCodes: filteredPerms,
      createdAt: ts,
      updatedAt: ts,
    };
    saasState.roles.push(newRole);
    scheduleServerSave();

    deps.addAuditLog({
      actorId: ctx.userId,
      actorName: ctx.name,
      actorSpace: ctx.space,
      action: 'RBAC_ROLE_CREATED',
      targetType: 'USER',
      targetId: newRole.id,
      targetLabel: newRole.name,
      details: `Rôle personnalisé créé (${newRole.code}) avec ${filteredPerms.length} permissions.`,
      severity: 'INFO',
    });

    res.status(201).json({ ok: true, role: newRole });
  });

  app.put(
    '/api/saas/roles/:roleId',
    requirePermission('roles.manage'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const role = saasState.roles.find(
        (r) => r.id === req.params.roleId && r.organizationId === ctx.organizationId,
      );
      if (!role) {
        return res.status(404).json({
          ok: false,
          error: 'Rôle personnalisé introuvable dans cette organisation.',
        });
      }
      const { name, description, permissionCodes } = (req.body || {}) as {
        name?: string;
        description?: string;
        permissionCodes?: string[];
      };
      const allowedCodes = new Set(PERMISSIONS_CATALOG.filter((p) => !p.isSaasOnly).map((p) => p.code));
      if (name?.trim()) role.name = name.trim();
      if (typeof description === 'string') role.description = description.trim();
      if (Array.isArray(permissionCodes)) {
        role.permissionCodes = permissionCodes.filter((c) => allowedCodes.has(c));
      }
      role.updatedAt = new Date().toISOString();
      scheduleServerSave();

      deps.addAuditLog({
        actorId: ctx.userId,
        actorName: ctx.name,
        actorSpace: ctx.space,
        action: 'RBAC_ROLE_UPDATED',
        targetType: 'USER',
        targetId: role.id,
        targetLabel: role.name,
        details: `Permissions du rôle ${role.name} mises à jour.`,
        severity: 'INFO',
      });

      res.json({ ok: true, role });
    },
  );

  app.post(
    '/api/saas/roles/assign',
    requirePermission('roles.manage'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const { memberId, roleIds } = (req.body || {}) as { memberId?: string; roleIds?: string[] };
      const member = saasState.memberships.find(
        (m) => m.id === memberId && m.organizationId === ctx.organizationId,
      );
      if (!member) {
        return res.status(404).json({
          ok: false,
          error: 'Membre introuvable dans cette organisation.',
        });
      }
      const validRoles = listRolesForOrganization(ctx.organizationId);
      const validIds = new Set(validRoles.map((r) => r.id));
      const nextRoleIds = Array.isArray(roleIds) ? roleIds.filter((id) => validIds.has(id)) : [];
      if (nextRoleIds.length === 0) {
        return res.status(400).json({ ok: false, error: 'Sélectionnez au moins un rôle valide.' });
      }
      member.roleIds = nextRoleIds;
      const primaryRole = validRoles.find((r) => r.id === nextRoleIds[0]);
      if (primaryRole) {
        member.legacyRole = primaryRole.code;
      }
      member.updatedAt = new Date().toISOString();
      scheduleServerSave();

      deps.addAuditLog({
        actorId: ctx.userId,
        actorName: ctx.name,
        actorSpace: ctx.space,
        action: 'MEMBER_ROLE_ASSIGNED',
        targetType: 'USER',
        targetId: member.userId,
        targetLabel: member.email,
        details: `Rôles mis à jour pour ${member.email} (${member.legacyRole}).`,
        severity: 'WARNING',
      });

      res.json({ ok: true, member });
    },
  );

  // =========================================================================
  // 5. ABONNEMENTS, PLANS, FACTURATION SAAS & WEBHOOKS IDEMPOTENTS
  // =========================================================================

  app.get('/api/saas/plans', (_req: Request, res: Response) => {
    res.json({ ok: true, plans: saasState.plans.filter((p) => p.isActive) });
  });

  app.get('/api/saas/subscription', requireSaasAuth(), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const subscription = saasState.subscriptions.find(
      (s) => s.organizationId === ctx.organizationId,
    );
    const invoices = saasState.invoices.filter((inv) => inv.organizationId === ctx.organizationId);
    const activeMembers = saasState.memberships.filter(
      (m) => m.organizationId === ctx.organizationId && m.status === 'ACTIVE',
    ).length;
    const usedStorageBytes = saasState.documents
      .filter((d) => d.organizationId === ctx.organizationId)
      .reduce((acc, d) => acc + d.sizeBytes, 0);

    res.json({
      ok: true,
      subscription: subscription || null,
      invoices,
      usage: {
        activeMembers,
        seatsLimit: subscription?.seatsLimit || 15,
        usedStorageMb: Math.round((usedStorageBytes / (1024 * 1024)) * 100) / 100,
        storageLimitMb: subscription?.storageLimitMb || 5120,
      },
    });
  });

  app.post(
    '/api/saas/subscription/change-plan',
    requirePermission('billing.manage'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const { planCode, billingCycle } = (req.body || {}) as {
        planCode?: SaasPlanRecord['code'];
        billingCycle?: 'MONTHLY' | 'YEARLY';
      };
      const plan = saasState.plans.find((p) => p.code === planCode && p.isActive);
      if (!plan) {
        return res.status(404).json({ ok: false, error: 'Plan SaaS demandé introuvable.' });
      }
      const org = findOrganization(ctx.organizationId);
      const ts = new Date().toISOString();
      let sub = saasState.subscriptions.find((s) => s.organizationId === ctx.organizationId);
      if (!sub) {
        sub = {
          id: `sub-${crypto.randomUUID()}`,
          organizationId: ctx.organizationId,
          planId: plan.id,
          planCode: plan.code,
          planName: plan.name,
          status: 'ACTIVE',
          billingCycle: billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
          currentPeriodStart: ts,
          currentPeriodEnd: new Date(Date.now() + 30 * 86400_000).toISOString(),
          seatsLimit: plan.maxUsers,
          storageLimitMb: plan.maxStorageMb,
          updatedAt: ts,
        };
        saasState.subscriptions.push(sub);
      } else {
        sub.planId = plan.id;
        sub.planCode = plan.code;
        sub.planName = plan.name;
        sub.billingCycle = billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
        sub.seatsLimit = plan.maxUsers;
        sub.storageLimitMb = plan.maxStorageMb;
        sub.updatedAt = ts;
      }

      if (org) {
        const merged = new Set([...org.enabledModules, ...plan.includedModules]);
        org.enabledModules = Array.from(merged);
        org.updatedAt = ts;
      }

      scheduleServerSave();
      deps.addAuditLog({
        actorId: ctx.userId,
        actorName: ctx.name,
        actorSpace: ctx.space,
        action: 'SAAS_PLAN_CHANGED',
        targetType: 'SYSTEM',
        targetId: ctx.organizationId,
        targetLabel: plan.name,
        details: `Changement vers le plan ${plan.name} (${sub.billingCycle}).`,
        severity: 'INFO',
      });

      res.json({ ok: true, subscription: sub });
    },
  );

  // Webhook paiement prêt pour Stripe / Flutterwave / PayDunya avec vérification signature & idempotence
  app.post('/api/saas/webhooks/billing/:provider', (req: Request, res: Response) => {
    const provider = req.params.provider.toUpperCase();
    if (!['STRIPE', 'FLUTTERWAVE', 'PAYDUNYA'].includes(provider)) {
      return res.status(400).json({ ok: false, error: 'Fournisseur de paiement non supporté.' });
    }

    const secretEnvKey = `${provider}_WEBHOOK_SECRET`;
    const secret = (process.env[secretEnvKey] || '').trim();
    if (!secret && process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        ok: false,
        error: `Configuration manquante (${secretEnvKey}) pour vérifier l’authenticité du webhook.`,
      });
    }

    if (secret) {
      const rawSig =
        (req.headers['x-webhook-signature'] as string | undefined) ||
        (req.headers['stripe-signature'] as string | undefined) ||
        (req.headers['verif-hash'] as string | undefined) ||
        '';
      const expected = crypto
        .createHmac('sha256', secret)
        .update(JSON.stringify(req.body || {}))
        .digest('hex');
      if (!rawSig || (rawSig !== expected && rawSig !== secret)) {
        recordSecurityEvent({
          eventType: 'WEBHOOK_SIGNATURE_INVALID',
          severity: 'CRITICAL',
          ipAddress: req.ip,
          details: `Signature webhook invalide reçue pour ${provider}.`,
        });
        return res.status(401).json({ ok: false, error: 'Signature webhook invalide.' });
      }
    }

    const { eventId, organizationId, status, invoiceNumber, amountFcfa } = (req.body || {}) as {
      eventId?: string;
      organizationId?: string;
      status?: string;
      invoiceNumber?: string;
      amountFcfa?: number;
    };
    if (!eventId) {
      return res.status(400).json({ ok: false, error: 'eventId obligatoire pour idempotence.' });
    }
    const dedupKey = `${provider}:${eventId}`;
    if (saasState.processedWebhookEvents.includes(dedupKey)) {
      return res.json({ ok: true, idempotentDuplicate: true });
    }

    saasState.processedWebhookEvents.push(dedupKey);
    if (saasState.processedWebhookEvents.length > 1000) {
      saasState.processedWebhookEvents.shift();
    }

    if (organizationId && status === 'SUCCEEDED') {
      const sub = saasState.subscriptions.find((s) => s.organizationId === organizationId);
      if (sub) {
        sub.status = 'ACTIVE';
        sub.externalProvider = provider as 'STRIPE' | 'FLUTTERWAVE' | 'PAYDUNYA';
        sub.updatedAt = new Date().toISOString();
      }
      const org = findOrganization(organizationId);
      if (org && org.status !== 'ACTIVE') {
        org.status = 'ACTIVE';
        org.updatedAt = new Date().toISOString();
      }
      if (invoiceNumber) {
        const inv = saasState.invoices.find(
          (i) => i.invoiceNumber === invoiceNumber && i.organizationId === organizationId,
        );
        if (inv) {
          inv.status = 'PAID';
          inv.paidAt = new Date().toISOString();
        } else if (typeof amountFcfa === 'number') {
          saasState.invoices.unshift({
            id: `sinv-${crypto.randomUUID()}`,
            organizationId,
            subscriptionId: sub?.id || '',
            invoiceNumber,
            status: 'PAID',
            amountFcfa,
            taxFcfa: 0,
            totalFcfa: amountFcfa,
            currency: 'XOF',
            dueDate: new Date().toISOString().slice(0, 10),
            paidAt: new Date().toISOString(),
            provider,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    scheduleServerSave();
    res.json({ ok: true, processed: true, provider, eventId });
  });

  // =========================================================================
  // 6. STOCKAGE PRIVÉ MULTI-TENANT (SUPABASE STORAGE & ISOLATION CHEMINS)
  // =========================================================================

  app.get(
    '/api/saas/storage/documents',
    requirePermission('documents.view'),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const docs = saasState.documents.filter((d) => d.organizationId === ctx.organizationId);
      res.json({ ok: true, documents: docs, organizationId: ctx.organizationId });
    },
  );

  app.post(
    '/api/saas/storage/upload-url',
    requirePermission('documents.upload'),
    async (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const { fileName, mimeType, sizeBytes, docKind, title, confidentiality } = (req.body ||
        {}) as {
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        docKind?: string;
        title?: string;
        confidentiality?: 'INTERNAL' | 'CONFIDENTIAL' | 'PUBLIC_LINK';
      };

      if (!fileName?.trim()) {
        return res.status(400).json({ ok: false, error: 'Nom de fichier requis.' });
      }
      if (typeof sizeBytes === 'number' && sizeBytes > 25 * 1024 * 1024) {
        return res.status(400).json({ ok: false, error: 'Taille maximale autorisée : 25 Mo.' });
      }

      const kind = docKind && VALID_DOC_KINDS.has(docKind) ? docKind : 'DOCUMENT';
      const safeName = sanitizeFileName(fileName);
      const folder = resolveDocKindFolder(kind);
      const storagePath = `organizations/${ctx.organizationId}/${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
      const bucket = getSupabaseConfig().storageBucket;

      let signedUploadUrl: string | null = null;
      let token: string | null = null;
      const serviceClient = getServiceRoleSupabaseClient();
      if (serviceClient) {
        const { data, error } = await serviceClient.storage
          .from(bucket)
          .createSignedUploadUrl(storagePath);
        if (!error && data) {
          signedUploadUrl = data.signedUrl;
          token = data.token;
        }
      }

      const docRecord: SaasDocumentMetaRecord = {
        id: `sdoc-${crypto.randomUUID()}`,
        organizationId: ctx.organizationId,
        ownerUserId: ctx.userId,
        ownerName: ctx.name,
        title: title?.trim() || safeName,
        docKind: kind as SaasDocumentMetaRecord['docKind'],
        storageBucket: bucket,
        storagePath,
        mimeType: mimeType || 'application/octet-stream',
        sizeBytes: Math.max(0, Number(sizeBytes || 0)),
        confidentiality:
          confidentiality && ['INTERNAL', 'CONFIDENTIAL', 'PUBLIC_LINK'].includes(confidentiality)
            ? confidentiality
            : 'INTERNAL',
        createdAt: new Date().toISOString(),
      };
      saasState.documents.unshift(docRecord);
      scheduleServerSave();

      res.status(201).json({
        ok: true,
        document: docRecord,
        storageBucket: bucket,
        storagePath,
        signedUploadUrl,
        uploadToken: token,
        supabaseStorageReady: Boolean(signedUploadUrl),
      });
    },
  );

  app.post(
    '/api/saas/storage/signed-url',
    requirePermission('documents.view'),
    async (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const { storagePath, expiresInSec } = (req.body || {}) as {
        storagePath?: string;
        expiresInSec?: number;
      };
      if (!storagePath?.trim()) {
        return res.status(400).json({ ok: false, error: 'Chemin de stockage requis.' });
      }
      const cleanPath = storagePath.trim();
      const expectedPrefix = `organizations/${ctx.organizationId}/`;
      if (cleanPath.includes('..') || (!ctx.isSaasAdmin && !cleanPath.startsWith(expectedPrefix))) {
        recordSecurityEvent({
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          email: ctx.email,
          eventType: 'STORAGE_CROSS_TENANT_BLOCKED',
          severity: 'CRITICAL',
          ipAddress: req.ip,
          details: `Accès fichier inter-organisation bloqué (${cleanPath}).`,
        });
        return res.status(403).json({
          ok: false,
          error: 'Accès interdit à ce chemin de stockage.',
        });
      }

      const bucket = getSupabaseConfig().storageBucket;
      const serviceClient = getServiceRoleSupabaseClient();
      if (!serviceClient) {
        return res.json({
          ok: true,
          storagePath: cleanPath,
          signedUrl: null,
          mode: 'local-metadata-only',
        });
      }
      const ttl = Math.max(60, Math.min(3600, Number(expiresInSec || 300)));
      const { data, error } = await serviceClient.storage
        .from(bucket)
        .createSignedUrl(cleanPath, ttl);
      if (error || !data) {
        return res.status(404).json({ ok: false, error: 'Fichier introuvable dans Supabase Storage.' });
      }
      res.json({ ok: true, signedUrl: data.signedUrl, expiresInSec: ttl });
    },
  );

  app.delete(
    '/api/saas/storage/documents/:id',
    requirePermission('documents.delete'),
    async (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const idx = saasState.documents.findIndex(
        (d) => d.id === req.params.id && d.organizationId === ctx.organizationId,
      );
      if (idx === -1) {
        return res.status(404).json({
          ok: false,
          error: 'Document introuvable dans cette organisation.',
        });
      }
      const [removed] = saasState.documents.splice(idx, 1);
      const serviceClient = getServiceRoleSupabaseClient();
      if (serviceClient && removed.storagePath) {
        await serviceClient.storage.from(removed.storageBucket).remove([removed.storagePath]);
      }
      scheduleServerSave();
      res.json({ ok: true, removedId: removed.id });
    },
  );

  // =========================================================================
  // 7. JOURNAUX D'AUDIT & SÉCURITÉ + SUPERADMIN SAAS GLOBAL
  // =========================================================================

  app.get('/api/saas/audit-logs', requirePermission('audit.view'), (req: Request, res: Response) => {
    const ctx = (req as SaasAuthenticatedRequest).saasContext!;
    const logs = deps.getAuditLogs();
    const scopedLogs = ctx.isSaasAdmin
      ? logs.slice(0, 200)
      : logs
          .filter(
            (l) =>
              l.targetId === ctx.organizationId ||
              l.details.includes(ctx.organizationName) ||
              l.actorId === ctx.userId,
          )
          .slice(0, 150);
    const securityEvents = ctx.isSaasAdmin
      ? saasState.securityEvents.slice(0, 150)
      : saasState.securityEvents.filter((s) => s.organizationId === ctx.organizationId).slice(0, 100);

    res.json({ ok: true, auditLogs: scopedLogs, securityEvents });
  });

  app.get('/api/saas/superadmin/overview', requireSaasAdmin(), (_req: Request, res: Response) => {
    const totalMrrFcfa = saasState.subscriptions
      .filter((s) => ['ACTIVE', 'TRIALING'].includes(s.status))
      .reduce((sum, s) => {
        const plan = saasState.plans.find((p) => p.id === s.planId);
        return sum + (plan?.priceFcfa || 0);
      }, 0);

    const dbStatus = getDbRuntimeStatus();
    const cfg = getSupabaseConfig();

    res.json({
      ok: true,
      organizations: saasState.organizations,
      subscriptions: saasState.subscriptions,
      plans: saasState.plans,
      invoices: saasState.invoices,
      securityEvents: saasState.securityEvents.slice(0, 100),
      featureFlags: saasState.featureFlags,
      database: {
        ...dbStatus,
        supabaseAuthConfigured: cfg.anonConfigured,
        supabaseAdminConfigured: cfg.serviceRoleConfigured,
      },
      metrics: {
        organizationsCount: saasState.organizations.length,
        activeSubscriptionsCount: saasState.subscriptions.filter((s) => s.status === 'ACTIVE').length,
        trialSubscriptionsCount: saasState.subscriptions.filter((s) => s.status === 'TRIALING').length,
        totalMemberships: saasState.memberships.length,
        mrrFcfa: totalMrrFcfa,
      },
    });
  });

  app.post('/api/saas/superadmin/sync-database', requireSaasAdmin(), async (_req: Request, res: Response) => {
    const payload = buildCurrentSnapshotPayload();
    const dbStatus = await syncDatabaseNow(payload);
    await flushPersistenceToPostgres({ force: true });
    const cfg = getSupabaseConfig();
    res.json({
      ok: true,
      database: {
        ...dbStatus,
        supabaseAuthConfigured: cfg.anonConfigured,
        supabaseAdminConfigured: cfg.serviceRoleConfigured,
      },
    });
  });

  app.patch(
    '/api/saas/superadmin/tenants/:orgId/status',
    requireSaasAdmin(['SUPERADMIN', 'SAAS_ADMIN']),
    (req: Request, res: Response) => {
      const ctx = (req as SaasAuthenticatedRequest).saasContext!;
      const org = findOrganization(req.params.orgId);
      if (!org) {
        return res.status(404).json({ ok: false, error: 'Organisation introuvable.' });
      }
      const { status, reason } = (req.body || {}) as { status?: OrganizationStatus; reason?: string };
      if (!status || !['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(status)) {
        return res.status(400).json({ ok: false, error: 'Statut organisation invalide.' });
      }
      org.status = status;
      org.suspendedReason = status === 'SUSPENDED' ? reason?.trim() || 'Suspension administrative' : undefined;
      org.updatedAt = new Date().toISOString();
      scheduleServerSave();

      deps.addAuditLog({
        actorId: ctx.userId,
        actorName: ctx.name,
        actorSpace: ctx.space,
        action: `SUPERADMIN_ORG_${status}`,
        targetType: 'SYSTEM',
        targetId: org.id,
        targetLabel: org.name,
        details: `Statut de ${org.name} modifié vers ${status}${org.suspendedReason ? ` (${org.suspendedReason})` : ''}.`,
        severity: status === 'SUSPENDED' ? 'CRITICAL' : 'INFO',
      });

      res.json({ ok: true, organization: org });
    },
  );

  app.patch(
    '/api/saas/superadmin/feature-flags/:key',
    requireSaasAdmin(['SUPERADMIN', 'SAAS_ADMIN']),
    (req: Request, res: Response) => {
      const flag = saasState.featureFlags.find((f) => f.key === req.params.key);
      if (!flag) {
        return res.status(404).json({ ok: false, error: 'Feature flag introuvable.' });
      }
      const { isGlobalEnabled, allowedOrganizationIds } = (req.body || {}) as {
        isGlobalEnabled?: boolean;
        allowedOrganizationIds?: string[];
      };
      if (typeof isGlobalEnabled === 'boolean') flag.isGlobalEnabled = isGlobalEnabled;
      if (Array.isArray(allowedOrganizationIds)) flag.allowedOrganizationIds = allowedOrganizationIds;
      flag.updatedAt = new Date().toISOString();
      scheduleServerSave();
      res.json({ ok: true, flag });
    },
  );
}

type SaasOrganizationRecordType = 'ENTREPRISE' | 'ONG_ASSOCIATION' | 'CABINET' | 'INSTITUTION' | 'ADMINISTRATION';
