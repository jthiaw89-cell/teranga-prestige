import type { NextFunction, Request, Response } from 'express';
import { verifySupabaseJwt } from '../config/supabase.js';
import {
  computeEffectivePermissions,
  ensureDefaultOrganizationAndMembership,
  findMembership,
  findOrganization,
  listMembershipsForActor,
  recordSecurityEvent,
  saasState,
  type SaasAdminRole,
} from '../store/saasState.js';

export interface ActiveActorIdentity {
  id: string;
  space: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'client' | 'superadmin';
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface SaasRequestContext {
  userId: string;
  email: string;
  name: string;
  space: ActiveActorIdentity['space'];
  legacyRole: string;
  organizationId: string;
  organizationName: string;
  organizationStatus: string;
  memberStatus: string;
  isSaasAdmin: boolean;
  saasRole?: SaasAdminRole;
  permissions: string[];
  roleIds: string[];
  enabledModules: string[];
  authProvider: 'session' | 'supabase_jwt';
}

export type SaasAuthenticatedRequest = Request & {
  saasContext?: SaasRequestContext;
};

export interface SaasMiddlewareDeps {
  getActiveActor: (req: Request) => ActiveActorIdentity | null;
  findUserByEmail?: (email: string) => {
    id: string;
    email: string;
    name: string;
    role: string;
    space: ActiveActorIdentity['space'];
    organizationId: string;
    organizationName: string;
    status?: 'ACTIVE' | 'SUSPENDED';
  } | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: ActiveActorIdentity['space'];
    action: string;
    targetType: 'USER' | 'SESSION' | 'SYSTEM' | 'AUTH' | 'COMMISSION';
    targetId?: string;
    targetLabel?: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

function getRequestedOrgHeader(req: Request): string {
  const raw = req.headers['x-organization-id'];
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  return '';
}

function extractBearer(req: Request): string {
  const rawHeader = req.headers['x-supabase-auth'] || req.headers.authorization;
  if (typeof rawHeader !== 'string') return '';
  const trimmed = rawHeader.trim();
  if (trimmed.toLowerCase().startsWith('bearer ')) {
    return trimmed.slice(7).trim();
  }
  return trimmed;
}

export function createSaasAuthResolver(deps: SaasMiddlewareDeps) {
  async function resolveContext(req: Request): Promise<{
    context: SaasRequestContext | null;
    errorStatus?: number;
    errorMessage?: string;
    errorCode?: string;
  }> {
    let actor = deps.getActiveActor(req);
    let authProvider: 'session' | 'supabase_jwt' = 'session';

    if (!actor) {
      const jwtToken = extractBearer(req);
      if (jwtToken) {
        const verified = await verifySupabaseJwt(jwtToken);
        if (verified) {
          authProvider = 'supabase_jwt';
          const matchedUser = deps.findUserByEmail?.(verified.email);
          if (matchedUser?.status === 'SUSPENDED') {
            return {
              context: null,
              errorStatus: 403,
              errorMessage: 'Votre compte utilisateur est suspendu par l’administrateur.',
              errorCode: 'ACCOUNT_SUSPENDED',
            };
          }
          if (matchedUser) {
            actor = {
              id: matchedUser.id,
              space: matchedUser.space,
              role: matchedUser.role,
              name: matchedUser.name,
              email: matchedUser.email,
              organizationId: matchedUser.organizationId,
              organizationName: matchedUser.organizationName,
            };
          } else {
            const memberships = listMembershipsForActor(verified.id, verified.email);
            const firstOrg = memberships[0]
              ? findOrganization(memberships[0].organizationId)
              : undefined;
            if (!firstOrg || !memberships[0]) {
              return {
                context: null,
                errorStatus: 403,
                errorMessage: 'Aucune organisation active associée à ce compte.',
                errorCode: 'NO_ACTIVE_ORGANIZATION',
              };
            }
            actor = {
              id: verified.id,
              space: 'intranet',
              role: memberships[0].legacyRole,
              name: verified.fullName || memberships[0].name || verified.email,
              email: verified.email,
              organizationId: firstOrg.id,
              organizationName: firstOrg.name,
            };
          }
        }
      }
    }

    if (!actor) {
      return {
        context: null,
        errorStatus: 401,
        errorMessage: 'Authentification requise pour accéder à cette ressource.',
        errorCode: 'UNAUTHORIZED',
      };
    }

    const isSaasAdmin =
      actor.space === 'superadmin' && ['SUPERADMIN', 'SECURITY_ADMIN'].includes(actor.role);
    const saasRole: SaasAdminRole | undefined =
      actor.role === 'SUPERADMIN'
        ? 'SUPERADMIN'
        : actor.role === 'SECURITY_ADMIN'
        ? 'SAAS_ADMIN'
        : undefined;

    const requestedOrgId = getRequestedOrgHeader(req);
    const preferredOrgId =
      requestedOrgId || saasState.userActiveOrg[actor.id] || actor.organizationId;

    if (!preferredOrgId && !isSaasAdmin) {
      return {
        context: null,
        errorStatus: 403,
        errorMessage: 'Aucune organisation active associée à ce compte.',
        errorCode: 'NO_ACTIVE_ORGANIZATION',
      };
    }

    // Synchronise l'organisation et l'adhésion initiale lorsque l'organisation de l'acteur est définie
    if (actor.organizationId) {
      ensureDefaultOrganizationAndMembership({
        userId: actor.id,
        email: actor.email,
        name: actor.name,
        organizationId: actor.organizationId,
        organizationName: actor.organizationName || actor.organizationId,
        roleCode: actor.role,
      });
    }

    const resolvedOrgId = preferredOrgId || saasState.organizations[0]?.id || '';
    const targetOrg = resolvedOrgId ? findOrganization(resolvedOrgId) : undefined;
    if (!targetOrg) {
      return {
        context: null,
        errorStatus: 404,
        errorMessage: 'Organisation demandée introuvable.',
        errorCode: 'ORGANIZATION_NOT_FOUND',
      };
    }

    // Contrôle strict d'isolation multi-tenant
    const membership = findMembership(targetOrg.id, actor.id, actor.email);
    if (!isSaasAdmin && (!membership || membership.status !== 'ACTIVE')) {
      recordSecurityEvent({
        organizationId: targetOrg.id,
        userId: actor.id,
        email: actor.email,
        eventType: 'CROSS_TENANT_ACCESS_BLOCKED',
        severity: 'CRITICAL',
        ipAddress: req.ip,
        details: `Tentative d'accès refusée à l'organisation ${targetOrg.id} par ${actor.email}.`,
      });
      return {
        context: null,
        errorStatus: 403,
        errorMessage: 'Accès interdit : vous n’êtes pas membre actif de cette organisation.',
        errorCode: 'TENANT_ACCESS_DENIED',
      };
    }

    if (!isSaasAdmin && ['SUSPENDED', 'CANCELLED'].includes(targetOrg.status)) {
      return {
        context: null,
        errorStatus: 403,
        errorMessage: 'L’espace de cette entreprise est actuellement suspendu.',
        errorCode: 'ORGANIZATION_SUSPENDED',
      };
    }

    // Vérification statut d'abonnement bloquant (si suspendu/expiré)
    const sub = saasState.subscriptions.find((s) => s.organizationId === targetOrg.id);
    if (!isSaasAdmin && sub && ['SUSPENDED', 'CANCELLED', 'EXPIRED'].includes(sub.status)) {
      return {
        context: null,
        errorStatus: 403,
        errorMessage: 'L’abonnement SaaS de cette entreprise est suspendu ou expiré.',
        errorCode: 'SUBSCRIPTION_INACTIVE',
      };
    }

    const permissions = computeEffectivePermissions(targetOrg.id, membership, isSaasAdmin);
    return {
      context: {
        userId: actor.id,
        email: actor.email,
        name: actor.name,
        space: actor.space,
        legacyRole: membership?.legacyRole || actor.role,
        organizationId: targetOrg.id,
        organizationName: targetOrg.name,
        organizationStatus: targetOrg.status,
        memberStatus: membership?.status || 'ACTIVE',
        isSaasAdmin,
        saasRole,
        permissions,
        roleIds: membership?.roleIds || [],
        enabledModules: targetOrg.enabledModules,
        authProvider,
      },
    };
  }

  function requireSaasAuth() {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const result = await resolveContext(req);
      if (!result.context) {
        res.status(result.errorStatus || 401).json({
          ok: false,
          error: result.errorMessage || 'Authentification requise.',
          code: result.errorCode || 'UNAUTHORIZED',
        });
        return;
      }
      (req as SaasAuthenticatedRequest).saasContext = result.context;
      next();
    };
  }

  function requirePermission(permissionCode: string) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const result = await resolveContext(req);
      if (!result.context) {
        res.status(result.errorStatus || 401).json({
          ok: false,
          error: result.errorMessage || 'Authentification requise.',
          code: result.errorCode || 'UNAUTHORIZED',
        });
        return;
      }
      const ctx = result.context;
      if (!ctx.isSaasAdmin && !ctx.permissions.includes(permissionCode)) {
        recordSecurityEvent({
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          email: ctx.email,
          eventType: 'RBAC_PERMISSION_DENIED',
          severity: 'WARNING',
          ipAddress: req.ip,
          details: `Permission requise manquante (${permissionCode}) pour ${ctx.email}.`,
        });
        res.status(403).json({
          ok: false,
          error: `Permission insuffisante (${permissionCode} requise).`,
          code: 'FORBIDDEN_PERMISSION',
        });
        return;
      }
      (req as SaasAuthenticatedRequest).saasContext = ctx;
      next();
    };
  }

  function requireSaasAdmin(allowedSaasRoles: SaasAdminRole[] = ['SUPERADMIN', 'SAAS_ADMIN', 'SUPPORT_LEAD', 'FINANCE_LEAD']) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const result = await resolveContext(req);
      if (!result.context) {
        res.status(result.errorStatus || 401).json({
          ok: false,
          error: result.errorMessage || 'Authentification requise.',
          code: result.errorCode || 'UNAUTHORIZED',
        });
        return;
      }
      const ctx = result.context;
      if (!ctx.isSaasAdmin || (ctx.saasRole && !allowedSaasRoles.includes(ctx.saasRole))) {
        recordSecurityEvent({
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          email: ctx.email,
          eventType: 'SUPERADMIN_ACCESS_DENIED',
          severity: 'CRITICAL',
          ipAddress: req.ip,
          details: `Accès Superadmin refusé à ${ctx.email} (rôle: ${ctx.legacyRole}).`,
        });
        res.status(403).json({
          ok: false,
          error: 'Accès réservé à l’administration globale du SaaS.',
          code: 'FORBIDDEN_SAAS_ADMIN',
        });
        return;
      }
      (req as SaasAuthenticatedRequest).saasContext = ctx;
      next();
    };
  }

  function requireModuleEnabled(moduleKey: string) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const result = await resolveContext(req);
      if (!result.context) {
        res.status(result.errorStatus || 401).json({
          ok: false,
          error: result.errorMessage || 'Authentification requise.',
          code: result.errorCode || 'UNAUTHORIZED',
        });
        return;
      }
      const ctx = result.context;
      if (!ctx.isSaasAdmin && !ctx.enabledModules.includes(moduleKey)) {
        res.status(403).json({
          ok: false,
          error: `Le module "${moduleKey}" n’est pas activé pour cette organisation.`,
          code: 'MODULE_DISABLED',
        });
        return;
      }
      (req as SaasAuthenticatedRequest).saasContext = ctx;
      next();
    };
  }

  return {
    resolveContext,
    requireSaasAuth,
    requirePermission,
    requireSaasAdmin,
    requireModuleEnabled,
  };
}
