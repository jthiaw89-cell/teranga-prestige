import assert from 'node:assert/strict';
import type http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { hashPasswordSecure, simpleHash, store } from '../server/db.js';
import { createApiApp } from '../server/index.js';
import { toPgUuid } from '../server/saas/db/postgresSync.js';
import { ensureDefaultOrganizationAndMembership } from '../server/saas/store/saasState.js';

let server: http.Server;
let baseUrl = '';

const TEST_ORG_A = 'org-test-alpha';
const TEST_ORG_B = 'org-test-beta';
const TEST_ORG_C = 'org-test-gamma';
const TEST_PASS = 'SecTestPassword2026!';

const OWNER_A_EMAIL = 'owner.alpha@test-corp.local';
const MANAGER_A_EMAIL = 'manager.alpha@test-corp.local';
const EMPLOYEE_A_EMAIL = 'employee.alpha@test-corp.local';
const OWNER_B_EMAIL = 'owner.beta@test-corp.local';
const SUPERADMIN_EMAIL = 'superadmin@test-platform.local';

async function requestJson(
  path: string,
  options: RequestInit & { token?: string; space?: string; orgId?: string } = {},
): Promise<{ status: number; data: Record<string, any>; headers: Headers }> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.space) {
    headers.set('X-Active-Space', options.space);
  }
  if (options.orgId) {
    headers.set('X-Organization-Id', options.orgId);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  const text = await res.text();
  let data: Record<string, any> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { rawText: text };
  }
  return { status: res.status, data, headers: res.headers };
}

async function loginWithCredentials(
  space: 'intranet' | 'accounting' | 'superadmin',
  email: string,
  password: string,
  organizationId?: string,
): Promise<string> {
  const res = await requestJson(`/api/${space}/auth/login`, {
    method: 'POST',
    body: JSON.stringify(
      space === 'intranet' ? { email, password, organizationId } : { email, password },
    ),
  });
  assert.equal(res.status, 200, `Login failed for ${space}/${email}: ${JSON.stringify(res.data)}`);
  assert.ok(res.data.token, 'Expected bearer token on login');
  return String(res.data.token);
}

describe('Teranga Prestige SaaS — API, Multi-Tenant Isolation & RBAC Security Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_RATE_LIMIT = 'true';
    process.env.ALLOW_PUBLIC_SIGNUP = 'false';

    const { httpServer } = createApiApp();
    server = httpServer;

    // Seed isolated test accounts in-memory ONLY for this security test suite
    const passHash = simpleHash(TEST_PASS);
    const now = new Date().toISOString();

    store.intranetUsers.push(
      {
        id: 'test-owner-a',
        organizationId: TEST_ORG_A,
        organizationName: 'Alpha Corp',
        email: OWNER_A_EMAIL,
        name: 'Owner Alpha',
        role: 'OWNER',
        title: 'Directeur Général',
        passwordHash: passHash,
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'test-manager-a',
        organizationId: TEST_ORG_A,
        organizationName: 'Alpha Corp',
        email: MANAGER_A_EMAIL,
        name: 'Manager Alpha',
        role: 'MANAGER',
        title: 'Manager Opérations',
        passwordHash: passHash,
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'test-employee-a',
        organizationId: TEST_ORG_A,
        organizationName: 'Alpha Corp',
        email: EMPLOYEE_A_EMAIL,
        name: 'Employee Alpha',
        role: 'EMPLOYEE',
        title: 'Chargé de Mission',
        passwordHash: passHash,
        status: 'ACTIVE',
        createdAt: now,
      },
    );

    store.accountingUsers.push({
      id: 'test-owner-b',
      organizationId: TEST_ORG_B,
      organizationName: 'Beta Finance',
      email: OWNER_B_EMAIL,
      name: 'Owner Beta',
      role: 'OWNER',
      passwordHash: passHash,
      status: 'ACTIVE',
      createdAt: now,
    });

    store.superadminUsers.push({
      id: 'test-superadmin-1',
      email: SUPERADMIN_EMAIL,
      name: 'Superadmin Test',
      role: 'SUPERADMIN',
      title: 'Super Administrateur',
      passwordHash: hashPasswordSecure(TEST_PASS),
      status: 'ACTIVE',
      createdAt: now,
    });

    ensureDefaultOrganizationAndMembership({
      userId: 'test-owner-a',
      email: OWNER_A_EMAIL,
      name: 'Owner Alpha',
      organizationId: TEST_ORG_A,
      organizationName: 'Alpha Corp',
      roleCode: 'OWNER',
      title: 'Directeur Général',
    });
    ensureDefaultOrganizationAndMembership({
      userId: 'test-manager-a',
      email: MANAGER_A_EMAIL,
      name: 'Manager Alpha',
      organizationId: TEST_ORG_A,
      organizationName: 'Alpha Corp',
      roleCode: 'MANAGER',
      title: 'Manager Opérations',
    });
    ensureDefaultOrganizationAndMembership({
      userId: 'test-employee-a',
      email: EMPLOYEE_A_EMAIL,
      name: 'Employee Alpha',
      organizationId: TEST_ORG_A,
      organizationName: 'Alpha Corp',
      roleCode: 'EMPLOYEE',
      title: 'Chargé de Mission',
    });
    ensureDefaultOrganizationAndMembership({
      userId: 'test-owner-b',
      email: OWNER_B_EMAIL,
      name: 'Owner Beta',
      organizationId: TEST_ORG_B,
      organizationName: 'Beta Finance',
      roleCode: 'OWNER',
      title: 'DAF',
    });
    // Also grant test-owner-a membership on TEST_ORG_C for tenant suspension test
    ensureDefaultOrganizationAndMembership({
      userId: 'test-owner-a',
      email: OWNER_A_EMAIL,
      name: 'Owner Alpha',
      organizationId: TEST_ORG_C,
      organizationName: 'Gamma Events',
      roleCode: 'OWNER',
      title: 'Directeur',
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind test HTTP server');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('exposes healthy JSON responses on /health and /api/health', async () => {
    const h1 = await requestJson('/health');
    assert.equal(h1.status, 200);
    assert.equal(h1.data.ok, true);
    assert.equal(h1.data.status, 'healthy');

    const h2 = await requestJson('/api/health');
    assert.equal(h2.status, 200);
    assert.equal(h2.data.ok, true);
    assert.equal(h2.data.service, 'teranga-prestige-api');
  });

  it('rejects unauthenticated requests with 401 and malformed JSON with 400', async () => {
    const unauth = await requestJson('/api/saas/context');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.data.ok, false);

    const badJson = await fetch(`${baseUrl}/api/saas/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": invalid-json',
    });
    assert.equal(badJson.status, 400);
    const parsedBad = (await badJson.json()) as { code?: string };
    assert.equal(parsedBad.code, 'INVALID_JSON');
  });

  it('blocks demo logins, unauthenticated directory, open registration, and unauthorized Google sign-in', async () => {
    // Demo bypasses rejected on login routes
    const demoIntranet = await requestJson('/api/intranet/auth/login', {
      method: 'POST',
      body: JSON.stringify({ demoUserId: 'test-owner-a' }),
    });
    assert.equal(demoIntranet.status, 401);

    const demoAccounting = await requestJson('/api/accounting/auth/login', {
      method: 'POST',
      body: JSON.stringify({ demoQuickAccess: true }),
    });
    assert.equal(demoAccounting.status, 401);

    const demoSuperadmin = await requestJson('/api/superadmin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ demoRole: 'SUPERADMIN' }),
    });
    assert.equal(demoSuperadmin.status, 401);

    const demoUnified = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ demoUserId: 'test-owner-a' }),
    });
    assert.equal(demoUnified.status, 401);

    // Unauthenticated directory blocked
    const unauthDirectory = await requestJson('/api/auth/directory');
    assert.equal(unauthDirectory.status, 401);

    // Public self-registration blocked when ALLOW_PUBLIC_SIGNUP=false
    const unauthReg = await requestJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        space: 'learner',
        name: 'Intrus',
        email: 'intrus@unknown.local',
        password: TEST_PASS,
      }),
    });
    assert.equal(unauthReg.status, 403);

    const unauthSaasReg = await requestJson('/api/saas/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'intrus-org@unknown.local',
        password: TEST_PASS,
        fullName: 'Intrus Org',
        organizationName: 'Fake Org',
      }),
    });
    assert.equal(unauthSaasReg.status, 403);

    // Unknown / unverified Google account cannot log in or auto-provision (with or without space)
    const unknownGoogle = await requestJson('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({
        space: 'intranet',
        email: 'nobody-registered@gmail.com',
        displayName: 'Nobody',
      }),
    });
    assert.equal(unknownGoogle.status, 403);

    const unknownGoogleUnified = await requestJson('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({
        email: 'nobody-registered@gmail.com',
        displayName: 'Nobody',
      }),
    });
    assert.equal(unknownGoogleUnified.status, 403);

    // Demo seeding endpoint disabled
    const demoSeed = await requestJson('/api/demo/seed', { method: 'POST' });
    assert.equal(demoSeed.status, 403);
  });

  it('resolves user spaces automatically on unified POST /api/auth/login without exposing space tabs', async () => {
    const resIntranet = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: OWNER_A_EMAIL, password: TEST_PASS }),
    });
    assert.equal(resIntranet.status, 200);
    assert.equal(resIntranet.data.space, 'intranet');
    assert.ok(resIntranet.data.token);
    assert.equal(resIntranet.data.user.organizationId, TEST_ORG_A);

    const resAccounting = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: OWNER_B_EMAIL, password: TEST_PASS }),
    });
    assert.equal(resAccounting.status, 200);
    assert.equal(resAccounting.data.space, 'accounting');
    assert.ok(resAccounting.data.token);
    assert.equal(resAccounting.data.user.organizationId, TEST_ORG_B);

    const resSuperadmin = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: SUPERADMIN_EMAIL, password: TEST_PASS }),
    });
    assert.equal(resSuperadmin.status, 200);
    assert.equal(resSuperadmin.data.space, 'superadmin');
    assert.ok(resSuperadmin.data.token);

    const invalidSpace = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: OWNER_A_EMAIL, password: TEST_PASS, space: 'invalid-space' }),
    });
    assert.equal(invalidSpace.status, 400);
  });

  it('enforces strict multi-tenant isolation between Organization A and Organization B', async () => {
    const ownerOrgAToken = await loginWithCredentials('intranet', OWNER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const managerOrgAToken = await loginWithCredentials('intranet', MANAGER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const ownerOrgBToken = await loginWithCredentials('accounting', OWNER_B_EMAIL, TEST_PASS);

    // Manager A cannot access Organization B
    const crossTenantCtx = await requestJson('/api/saas/context', {
      token: managerOrgAToken,
      space: 'intranet',
      orgId: TEST_ORG_B,
    });
    assert.equal(crossTenantCtx.status, 403);
    assert.equal(crossTenantCtx.data.code, 'TENANT_ACCESS_DENIED');

    // Owner A cannot switch active organization into Organization B
    const crossSwitch = await requestJson('/api/saas/auth/switch-organization', {
      method: 'POST',
      token: ownerOrgAToken,
      space: 'intranet',
      body: JSON.stringify({ organizationId: TEST_ORG_B }),
    });
    assert.equal(crossSwitch.status, 403);

    // Owner B cannot request signed URLs for Organization A
    const crossStorage = await requestJson('/api/saas/storage/signed-url', {
      method: 'POST',
      token: ownerOrgBToken,
      space: 'accounting',
      body: JSON.stringify({
        storagePath: `organizations/${TEST_ORG_A}/documents/secret-board-report.pdf`,
      }),
    });
    assert.equal(crossStorage.status, 403);

    // Path traversal blocked
    const traversal = await requestJson('/api/saas/storage/signed-url', {
      method: 'POST',
      token: ownerOrgAToken,
      space: 'intranet',
      body: JSON.stringify({
        storagePath: `organizations/${TEST_ORG_A}/../${TEST_ORG_B}/documents/x.pdf`,
      }),
    });
    assert.equal(traversal.status, 403);
  });

  it('enforces dynamic RBAC permissions (EMPLOYEE denied admin actions; OWNER allowed)', async () => {
    const ownerToken = await loginWithCredentials('intranet', OWNER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const employeeToken = await loginWithCredentials('intranet', EMPLOYEE_A_EMAIL, TEST_PASS, TEST_ORG_A);

    const empRoleAttempt = await requestJson('/api/saas/roles', {
      method: 'POST',
      token: employeeToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
      body: JSON.stringify({ name: 'Pirate Admin', permissionCodes: ['roles.manage'] }),
    });
    assert.equal(empRoleAttempt.status, 403);
    assert.equal(empRoleAttempt.data.code, 'FORBIDDEN_PERMISSION');

    const empInviteAttempt = await requestJson('/api/saas/invitations', {
      method: 'POST',
      token: employeeToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
      body: JSON.stringify({ email: 'extern@test-corp.local', roleCode: 'EMPLOYEE' }),
    });
    assert.equal(empInviteAttempt.status, 403);

    const ownerRoleRes = await requestJson('/api/saas/roles', {
      method: 'POST',
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
      body: JSON.stringify({
        name: `Auditeur Facturation ${Date.now()}`,
        description: 'Lecture factures et rapports uniquement',
        permissionCodes: ['invoices.view', 'reports.view'],
      }),
    });
    assert.equal(ownerRoleRes.status, 201);
    assert.equal(ownerRoleRes.data.role.organizationId, TEST_ORG_A);

    const uploadRes = await requestJson('/api/saas/storage/upload-url', {
      method: 'POST',
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
      body: JSON.stringify({
        fileName: 'rapport-annuel-2026.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 204800,
        docKind: 'REPORT',
      }),
    });
    assert.equal(uploadRes.status, 201);
    assert.ok(String(uploadRes.data.storagePath).startsWith(`organizations/${TEST_ORG_A}/documents/`));
  });

  it('prevents privilege escalation to Super Admin and enforces suspended org/member blocking', async () => {
    const ownerToken = await loginWithCredentials('intranet', OWNER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const superadminToken = await loginWithCredentials('superadmin', SUPERADMIN_EMAIL, TEST_PASS);

    const escalateRead = await requestJson('/api/saas/superadmin/overview', {
      token: ownerToken,
      space: 'intranet',
    });
    assert.equal(escalateRead.status, 403);
    assert.equal(escalateRead.data.code, 'FORBIDDEN_SAAS_ADMIN');

    const escalateSuspend = await requestJson(`/api/saas/superadmin/tenants/${TEST_ORG_C}/status`, {
      method: 'PATCH',
      token: ownerToken,
      space: 'intranet',
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.equal(escalateSuspend.status, 403);

    const suspendRes = await requestJson(`/api/saas/superadmin/tenants/${TEST_ORG_C}/status`, {
      method: 'PATCH',
      token: superadminToken,
      space: 'superadmin',
      body: JSON.stringify({ status: 'SUSPENDED', reason: 'Test suspension' }),
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.data.organization.status, 'SUSPENDED');

    const blockedMemberAccess = await requestJson('/api/saas/context', {
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_C,
    });
    assert.equal(blockedMemberAccess.status, 403);
    assert.equal(blockedMemberAccess.data.code, 'ORGANIZATION_SUSPENDED');

    const reactivateRes = await requestJson(`/api/saas/superadmin/tenants/${TEST_ORG_C}/status`, {
      method: 'PATCH',
      token: superadminToken,
      space: 'superadmin',
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(reactivateRes.status, 200);

    const restoredAccess = await requestJson('/api/saas/context', {
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_C,
    });
    assert.equal(restoredAccess.status, 200);
  });

  it('supports invitation lifecycle and records audit logs without leaking secrets', async () => {
    const ownerToken = await loginWithCredentials('intranet', OWNER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const inviteEmail = `invite-${Date.now()}@entreprise-test.local`;

    const inviteRes = await requestJson('/api/saas/invitations', {
      method: 'POST',
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
      body: JSON.stringify({ email: inviteEmail, roleCode: 'MANAGER' }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteUrl = String(inviteRes.data.inviteUrl || '');
    const rawToken = inviteUrl.split('invite=')[1] || '';
    assert.ok(rawToken.length > 16, 'Expected secure invitation token');

    const acceptRes = await requestJson('/api/saas/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: rawToken,
        fullName: 'Collaborateur Test',
        password: 'TestPassword2026!',
      }),
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.ok, true);
    assert.equal(acceptRes.data.organizationId, TEST_ORG_A);

    const invitedLogin = await loginWithCredentials('intranet', inviteEmail, 'TestPassword2026!', TEST_ORG_A);
    assert.ok(invitedLogin);

    const auditRes = await requestJson('/api/saas/audit-logs', {
      token: ownerToken,
      space: 'intranet',
      orgId: TEST_ORG_A,
    });
    assert.equal(auditRes.status, 200);
    const serializedAudit = JSON.stringify(auditRes.data);
    assert.equal(serializedAudit.includes('TestPassword2026!'), false);
    assert.equal(serializedAudit.includes(rawToken), false);
  });

  it('allows authenticated Superadmin organization provisioning and exposes valid PostgreSQL UUIDs and DB status', async () => {
    const uuid1 = toPgUuid(TEST_ORG_A);
    const uuid2 = toPgUuid(TEST_ORG_A);
    assert.equal(uuid1, uuid2);
    assert.match(uuid1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);

    const existingUuid = '550e8400-e29b-41d4-a716-446655440000';
    assert.equal(toPgUuid(existingUuid), existingUuid);

    const statusRes = await requestJson('/api/saas/status');
    assert.equal(statusRes.status, 200);
    assert.ok(statusRes.data.database && typeof statusRes.data.database.persistenceMode === 'string');

    const superadminToken = await loginWithCredentials('superadmin', SUPERADMIN_EMAIL, TEST_PASS);
    const regEmail = `ceo-${Date.now()}@nouvelle-pme.local`;
    const regPassword = 'StrongSaasPassword2026!';
    const regRes = await requestJson('/api/saas/auth/register', {
      method: 'POST',
      token: superadminToken,
      space: 'superadmin',
      body: JSON.stringify({
        email: regEmail,
        password: regPassword,
        fullName: 'Aminata Diallo',
        organizationName: 'Nouvelle PME Dakar',
        sector: 'Ingénierie',
        city: 'Dakar',
      }),
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.ok, true);
    assert.ok(regRes.data.organization?.id);

    const loginRes = await requestJson('/api/intranet/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: regEmail,
        password: regPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.token);
    assert.equal(loginRes.data.user.organizationId, regRes.data.organization.id);
  });

  it('allows one-time first-run superadmin claim when uninitialized and permanently locks afterward', async () => {
    const originalAdmins = store.superadminUsers.splice(0, store.superadminUsers.length);
    const prevEnvEmail = process.env.SUPERADMIN_EMAIL;
    const prevEnvPass = process.env.SUPERADMIN_PASSWORD;
    delete process.env.SUPERADMIN_EMAIL;
    delete process.env.SUPERADMIN_PASSWORD;

    try {
      const beforeStatus = await requestJson('/api/auth/bootstrap-status');
      assert.equal(beforeStatus.status, 200);
      assert.equal(beforeStatus.data.needsSuperadminSetup, true);

      const weakClaim = await requestJson('/api/auth/superadmin/claim', {
        method: 'POST',
        body: JSON.stringify({
          email: 'root@claim-test.local',
          name: 'Weak Pass',
          password: 'short',
        }),
      });
      assert.equal(weakClaim.status, 400);

      const claimEmail = 'root@claim-test.local';
      const claimPassword = 'ClaimStrongPassword2026!';
      const validClaim = await requestJson('/api/auth/superadmin/claim', {
        method: 'POST',
        body: JSON.stringify({
          email: claimEmail,
          name: 'Claimed Superadmin',
          password: claimPassword,
        }),
      });
      assert.equal(validClaim.status, 201);
      assert.equal(validClaim.data.ok, true);
      assert.equal(validClaim.data.space, 'superadmin');
      assert.ok(validClaim.data.token);

      const meRes = await requestJson('/api/superadmin/auth/me', {
        token: String(validClaim.data.token),
      });
      assert.equal(meRes.status, 200);
      assert.equal(meRes.data.user.email, claimEmail);

      const afterStatus = await requestJson('/api/auth/bootstrap-status');
      assert.equal(afterStatus.status, 200);
      assert.equal(afterStatus.data.needsSuperadminSetup, false);

      const secondClaim = await requestJson('/api/auth/superadmin/claim', {
        method: 'POST',
        body: JSON.stringify({
          email: 'attacker@evil.local',
          password: 'AttackerStrongPassword2026!',
        }),
      });
      assert.equal(secondClaim.status, 403);
      assert.equal(secondClaim.data.code, 'SUPERADMIN_ALREADY_INITIALIZED');

      const loginClaimed = await requestJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: claimEmail, password: claimPassword }),
      });
      assert.equal(loginClaimed.status, 200);
      assert.equal(loginClaimed.data.space, 'superadmin');
    } finally {
      store.superadminUsers.splice(0, store.superadminUsers.length, ...originalAdmins);
      if (prevEnvEmail !== undefined) process.env.SUPERADMIN_EMAIL = prevEnvEmail;
      if (prevEnvPass !== undefined) process.env.SUPERADMIN_PASSWORD = prevEnvPass;
    }
  });

  it('protects POST /api/saas/superadmin/sync-database and synchronizes memberships when Superadmin creates users', async () => {
    const ownerToken = await loginWithCredentials('intranet', OWNER_A_EMAIL, TEST_PASS, TEST_ORG_A);
    const superadminToken = await loginWithCredentials('superadmin', SUPERADMIN_EMAIL, TEST_PASS);

    const deniedSync = await requestJson('/api/saas/superadmin/sync-database', {
      method: 'POST',
      token: ownerToken,
      space: 'intranet',
    });
    assert.equal(deniedSync.status, 403);

    const allowedSync = await requestJson('/api/saas/superadmin/sync-database', {
      method: 'POST',
      token: superadminToken,
      space: 'superadmin',
    });
    assert.equal(allowedSync.status, 200);
    assert.equal(allowedSync.data.ok, true);
    assert.ok(typeof allowedSync.data.database?.persistenceMode === 'string');

    const createdEmail = `managed-${Date.now()}@alpha-corp.local`;
    const createdPass = 'ManagedUserPass2026!';
    const createUserRes = await requestJson('/api/superadmin/users', {
      method: 'POST',
      token: superadminToken,
      space: 'superadmin',
      body: JSON.stringify({
        space: 'intranet',
        name: 'Collaborateur Synchronisé',
        email: createdEmail,
        password: createdPass,
        role: 'MANAGER',
        organizationId: TEST_ORG_A,
        organizationName: 'Alpha Corp',
      }),
    });
    assert.equal(createUserRes.status, 201);

    const createdUser = store.intranetUsers.find((u) => u.email === createdEmail);
    assert.ok(createdUser);
    assert.ok(createdUser.passwordHash.startsWith('scrypt$'), 'Expected scrypt hash on newly created user');

    const loginNew = await requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: createdEmail, password: createdPass }),
    });
    assert.equal(loginNew.status, 200);
    assert.ok(loginNew.data.token);

    const ctxNew = await requestJson('/api/saas/context', {
      token: String(loginNew.data.token),
      space: 'intranet',
      orgId: TEST_ORG_A,
    });
    assert.equal(ctxNew.status, 200);
    assert.equal(ctxNew.data.context?.organizationId, TEST_ORG_A);
    assert.equal(ctxNew.data.organization?.id, TEST_ORG_A);
  });
});

