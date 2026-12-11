import 'dotenv/config';
import { hashPasswordSecure, store } from './db.js';
import {
  flushPersistenceToPostgres,
  initializePostgresPersistence,
  loadServerSnapshot,
} from './persistence.js';

const email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
const name = (process.env.SUPERADMIN_NAME || 'Super Administrateur').trim();
const password = process.env.SUPERADMIN_PASSWORD || '';

if (!email || password.length < 12) {
  console.error(
    'Variables requises : SUPERADMIN_EMAIL et SUPERADMIN_PASSWORD (>= 12 caractères).',
  );
  process.exit(1);
}

async function run(): Promise<void> {
  loadServerSnapshot();
  await initializePostgresPersistence();

  const existing = store.superadminUsers.find((u) => u.email.toLowerCase() === email);
  const passwordHash = hashPasswordSecure(password);
  const nowIso = new Date().toISOString();

  if (existing) {
    existing.email = email;
    existing.name = name;
    existing.role = 'SUPERADMIN';
    existing.title = 'Super Administrateur Plateforme';
    existing.passwordHash = passwordHash;
    existing.status = 'ACTIVE';
  } else {
    store.superadminUsers.push({
      id: `sup-${Date.now()}`,
      email,
      name,
      role: 'SUPERADMIN',
      title: 'Super Administrateur Plateforme',
      passwordHash,
      status: 'ACTIVE',
      createdAt: nowIso,
    });
  }

  await flushPersistenceToPostgres({ force: true });
  console.log(`Superadmin initialisé et persisté (${email}).`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Erreur initialisation Superadmin:', err);
    process.exit(1);
  });
