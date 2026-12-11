import 'dotenv/config';
import { simpleHash, store } from './db.js';
import {
  flushPersistenceToPostgres,
  initializePostgresPersistence,
  loadServerSnapshot,
} from './persistence.js';
import { ensureDefaultOrganizationAndMembership } from './saas/store/saasState.js';

const orgId = (process.env.ACCOUNTING_ORGANIZATION_ID || '').trim();
const orgName = (process.env.ACCOUNTING_ORGANIZATION_NAME || 'Mon Organisation').trim();
const email = (process.env.ACCOUNTING_ADMIN_EMAIL || '').trim().toLowerCase();
const name = (process.env.ACCOUNTING_ADMIN_NAME || 'Administrateur comptable').trim();
const password = process.env.ACCOUNTING_ADMIN_PASSWORD || '';

if (!orgId || !email || password.length < 14) {
  console.error(
    'Variables requises : ACCOUNTING_ORGANIZATION_ID, ACCOUNTING_ADMIN_EMAIL et ACCOUNTING_ADMIN_PASSWORD (>= 14 caractères).',
  );
  process.exit(1);
}

async function run(): Promise<void> {
  loadServerSnapshot();
  await initializePostgresPersistence();

  const existing = store.accountingUsers.find((u) => u.email.toLowerCase() === email);
  const userId = existing?.id || `acc-${Date.now()}`;
  if (existing) {
    existing.organizationId = orgId;
    existing.organizationName = orgName;
    existing.name = name;
    existing.role = 'OWNER';
    existing.passwordHash = simpleHash(password);
    existing.status = 'ACTIVE';
  } else {
    store.accountingUsers.push({
      id: userId,
      organizationId: orgId,
      organizationName: orgName,
      email,
      name,
      role: 'OWNER',
      passwordHash: simpleHash(password),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    });
  }

  ensureDefaultOrganizationAndMembership({
    userId,
    email,
    name,
    organizationId: orgId,
    organizationName: orgName,
    roleCode: 'OWNER',
    title: 'Administrateur Comptable',
  });

  await flushPersistenceToPostgres();
  console.log(`Administrateur comptable initialisé et persisté pour ${orgName} (${email}).`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Erreur initialisation comptabilité:', err);
    process.exit(1);
  });
