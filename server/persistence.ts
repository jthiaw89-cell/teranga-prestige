import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express, NextFunction, Request, Response } from 'express';
import { store } from './db.js';
import {
  initializePostgresSync,
  persistRuntimePayloadToPostgres,
  syncExternalSupabaseRowsIntoState,
  waitForPendingPostgresSync,
} from './saas/db/postgresSync.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = fs.existsSync(path.resolve(process.cwd(), 'server'))
  ? path.resolve(process.cwd(), 'server', '.data')
  : path.resolve(__dirname, '.data');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'platform-snapshot.json');

export interface ModulePersistenceHooks {
  getState: () => Record<string, unknown>;
  restoreState: (data: Record<string, unknown>) => void;
}

const moduleRegistry = new Map<string, ModulePersistenceHooks>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let knownSnapshotMtimeMs = 0;
let snapshotDirty = false;

export function markSnapshotDirty(): void {
  snapshotDirty = true;
}

export function registerModulePersistence(name: string, hooks: ModulePersistenceHooks): void {
  moduleRegistry.set(name, hooks);
}

function replaceArrayInPlace<T>(target: T[], incoming: unknown): void {
  if (!Array.isArray(incoming)) return;
  target.splice(0, target.length, ...(incoming as T[]));
}

function getCoreStoreSnapshot(): Record<string, unknown> {
  return {
    accountingUsers: store.accountingUsers,
    accountingAccounts: store.accountingAccounts,
    accountingJournals: store.accountingJournals,
    accountingFiscalYears: store.accountingFiscalYears,
    accountingEntries: store.accountingEntries,
    intranetUsers: store.intranetUsers,
    intranetChannels: store.intranetChannels,
    intranetMessages: store.intranetMessages,
    intranetForumTopics: store.intranetForumTopics,
    learnerUsers: store.learnerUsers,
    learnerCourses: store.learnerCourses,
    learnerCourseQuestions: store.learnerCourseQuestions,
    learnerLessonNotes: store.learnerLessonNotes,
    instructorUsers: store.instructorUsers,
    instructorCourses: store.instructorCourses,
    instructorEnrollments: store.instructorEnrollments,
    instructorModuleReports: store.instructorModuleReports,
    trainingRequests: store.trainingRequests,
    courseOrganizationSessions: store.courseOrganizationSessions,
    providerUsers: store.providerUsers,
    providerOffers: store.providerOffers,
    providerRequests: store.providerRequests,
    providerBudgetEnvelopes: store.providerBudgetEnvelopes,
    providerBudgetExpenses: store.providerBudgetExpenses,
    clientUsers: store.clientUsers,
    superadminUsers: store.superadminUsers,
    auditLogs: store.auditLogs,
    commissionRules: store.commissionRules,
    commissions: store.commissions,
    crmContacts: store.crmContacts,
    crmDocuments: store.crmDocuments,
    crmCampaigns: store.crmCampaigns,
    crmFollowUps: store.crmFollowUps,
    crmActivities: store.crmActivities,
    platformEvents: store.platformEvents,
    tasks: store.tasks,
    planningEntries: store.planningEntries,
  };
}

const LEGACY_DEMO_ORG_IDS = new Set([
  'tpd-demo-intranet',
  'tpd-demo-accounting',
  'ong-teranga-solidarite',
  'sonatel-business',
  'hotel-terrou-bi',
  'ministere-modernisation',
]);

const LEGACY_DEMO_USER_IDS = new Set([
  'int-u-1',
  'int-u-2',
  'int-u-3',
  'acc-u-1',
  'sup-1',
  'inst-1',
  'inst-2',
  'lrn-1',
  'lrn-2',
  'prov-1',
  'prov-2',
  'cli-1',
]);

const LEGACY_DEMO_EMAIL_DOMAINS = [
  '@teranga-demo.sn',
  '@teranga-solidarite.sn',
  '@afd-demo.sn',
  '@eeas-demo.eu',
  '@cabinet-audit.sn',
  '@senelec-demo.sn',
];

function isLegacyDemoRecord(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id : '';
  const userId = typeof rec.userId === 'string' ? rec.userId : '';
  const ownerUserId = typeof rec.ownerUserId === 'string' ? rec.ownerUserId : '';
  const orgId = typeof rec.organizationId === 'string' ? rec.organizationId : '';
  const slug = typeof rec.slug === 'string' ? rec.slug : '';
  const email = typeof rec.email === 'string' ? rec.email.trim().toLowerCase() : '';

  if (LEGACY_DEMO_ORG_IDS.has(orgId) || LEGACY_DEMO_ORG_IDS.has(id) || LEGACY_DEMO_ORG_IDS.has(slug)) {
    return true;
  }
  if (
    LEGACY_DEMO_USER_IDS.has(id) ||
    LEGACY_DEMO_USER_IDS.has(userId) ||
    LEGACY_DEMO_USER_IDS.has(ownerUserId)
  ) {
    return true;
  }
  if (email && LEGACY_DEMO_EMAIL_DOMAINS.some((dom) => email.endsWith(dom))) {
    return true;
  }
  return false;
}

function sanitizeSnapshotSection(section: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(section)) {
    if (Array.isArray(val)) {
      cleaned[key] = val.filter((entry) => !isLegacyDemoRecord(entry));
    } else if (val && typeof val === 'object') {
      cleaned[key] = sanitizeSnapshotSection(val as Record<string, unknown>);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

function restoreCoreStoreSnapshot(rawData: Record<string, unknown>): void {
  const data = sanitizeSnapshotSection(rawData);
  replaceArrayInPlace(store.accountingUsers, data.accountingUsers);
  replaceArrayInPlace(store.accountingAccounts, data.accountingAccounts);
  replaceArrayInPlace(store.accountingJournals, data.accountingJournals);
  replaceArrayInPlace(store.accountingFiscalYears, data.accountingFiscalYears);
  replaceArrayInPlace(store.accountingEntries, data.accountingEntries);
  replaceArrayInPlace(store.intranetUsers, data.intranetUsers);
  replaceArrayInPlace(store.intranetChannels, data.intranetChannels);
  replaceArrayInPlace(store.intranetMessages, data.intranetMessages);
  replaceArrayInPlace(store.intranetForumTopics, data.intranetForumTopics);
  replaceArrayInPlace(store.learnerUsers, data.learnerUsers);
  replaceArrayInPlace(store.learnerCourses, data.learnerCourses);
  replaceArrayInPlace(store.learnerCourseQuestions, data.learnerCourseQuestions);
  replaceArrayInPlace(store.learnerLessonNotes, data.learnerLessonNotes);
  replaceArrayInPlace(store.instructorUsers, data.instructorUsers);
  replaceArrayInPlace(store.instructorCourses, data.instructorCourses);
  replaceArrayInPlace(store.instructorEnrollments, data.instructorEnrollments);
  replaceArrayInPlace(store.instructorModuleReports, data.instructorModuleReports);
  replaceArrayInPlace(store.trainingRequests, data.trainingRequests);
  replaceArrayInPlace(store.courseOrganizationSessions, data.courseOrganizationSessions);
  replaceArrayInPlace(store.providerUsers, data.providerUsers);
  replaceArrayInPlace(store.providerOffers, data.providerOffers);
  replaceArrayInPlace(store.providerRequests, data.providerRequests);
  replaceArrayInPlace(store.providerBudgetEnvelopes, data.providerBudgetEnvelopes);
  replaceArrayInPlace(store.providerBudgetExpenses, data.providerBudgetExpenses);
  replaceArrayInPlace(store.clientUsers, data.clientUsers);
  replaceArrayInPlace(store.superadminUsers, data.superadminUsers);
  replaceArrayInPlace(store.auditLogs, data.auditLogs);
  replaceArrayInPlace(store.commissionRules, data.commissionRules);
  replaceArrayInPlace(store.commissions, data.commissions);
  replaceArrayInPlace(store.crmContacts, data.crmContacts);
  replaceArrayInPlace(store.crmDocuments, data.crmDocuments);
  replaceArrayInPlace(store.crmCampaigns, data.crmCampaigns);
  replaceArrayInPlace(store.crmFollowUps, data.crmFollowUps);
  replaceArrayInPlace(store.crmActivities, data.crmActivities);
  replaceArrayInPlace(store.platformEvents, data.platformEvents);
  replaceArrayInPlace(store.tasks, data.tasks);
  replaceArrayInPlace(store.planningEntries, data.planningEntries);
}

const afterHydrationHooks: Array<() => void> = [];

export function registerAfterHydrationHook(fn: () => void): void {
  if (!afterHydrationHooks.includes(fn)) {
    afterHydrationHooks.push(fn);
  }
}

export function buildCurrentSnapshotPayload(): {
  savedAt: string;
  core: Record<string, unknown>;
  modules: Record<string, Record<string, unknown>>;
} {
  const payload: {
    savedAt: string;
    core: Record<string, unknown>;
    modules: Record<string, Record<string, unknown>>;
  } = {
    savedAt: new Date().toISOString(),
    core: getCoreStoreSnapshot(),
    modules: {},
  };
  for (const [name, hooks] of moduleRegistry.entries()) {
    payload.modules[name] = hooks.getState();
  }
  return payload;
}

function applySnapshotPayload(parsed: {
  core?: Record<string, unknown>;
  modules?: Record<string, Record<string, unknown>>;
}): void {
  if (parsed.core) {
    restoreCoreStoreSnapshot(parsed.core);
  }
  if (parsed.modules) {
    for (const [name, hooks] of moduleRegistry.entries()) {
      if (parsed.modules[name]) {
        hooks.restoreState(sanitizeSnapshotSection(parsed.modules[name]));
      }
    }
  }
}

function isTestSnapshotDisabled(): boolean {
  return process.env.NODE_ENV === 'test' || process.env.DISABLE_SNAPSHOT_PERSISTENCE === 'true';
}

function mergeExternalSuperadminsIfNewerOnDisk(): void {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return;
    const diskMtime = fs.statSync(SNAPSHOT_FILE).mtimeMs;
    if (diskMtime <= knownSnapshotMtimeMs) return;
    const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as { core?: { superadminUsers?: unknown } };
    const diskAdmins = parsed?.core?.superadminUsers;
    if (Array.isArray(diskAdmins)) {
      for (const candidate of diskAdmins) {
        if (!candidate || typeof candidate !== 'object') continue;
        const adminRec = candidate as (typeof store.superadminUsers)[number];
        if (!adminRec.email) continue;
        const already = store.superadminUsers.some(
          (u) => u.email.toLowerCase() === adminRec.email.toLowerCase(),
        );
        if (!already && !isLegacyDemoRecord(adminRec)) {
          store.superadminUsers.push(adminRec);
        }
      }
    }
  } catch {
    // ignore read errors while merging external snapshot changes
  }
}

function writeSnapshotFileAtomic(payload: ReturnType<typeof buildCurrentSnapshotPayload>): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${SNAPSHOT_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpFile, SNAPSHOT_FILE);
  try {
    knownSnapshotMtimeMs = fs.statSync(SNAPSHOT_FILE).mtimeMs;
  } catch {
    knownSnapshotMtimeMs = Date.now();
  }
  snapshotDirty = false;
}

export function saveServerSnapshotNow(): void {
  if (isTestSnapshotDisabled()) return;
  mergeExternalSuperadminsIfNewerOnDisk();
  const payload = buildCurrentSnapshotPayload();
  try {
    writeSnapshotFileAtomic(payload);
  } catch (err) {
    console.warn('[Persistence] Échec sauvegarde locale:', err);
  }
  void persistRuntimePayloadToPostgres(payload);
}

export async function flushPersistenceToPostgres(options?: { force?: boolean }): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (isTestSnapshotDisabled()) return;

  const force = options?.force ?? true;
  if (!force && fs.existsSync(SNAPSHOT_FILE)) {
    try {
      const diskMtime = fs.statSync(SNAPSHOT_FILE).mtimeMs;
      if (!snapshotDirty && diskMtime >= knownSnapshotMtimeMs) {
        if (diskMtime > knownSnapshotMtimeMs) {
          loadServerSnapshot();
        }
        await persistRuntimePayloadToPostgres(buildCurrentSnapshotPayload());
        await waitForPendingPostgresSync();
        return;
      }
    } catch {
      // fall through to normal save
    }
  }

  mergeExternalSuperadminsIfNewerOnDisk();
  const payload = buildCurrentSnapshotPayload();
  try {
    writeSnapshotFileAtomic(payload);
  } catch {
    // Ignore disk permission issues in read-only runtimes
  }
  await persistRuntimePayloadToPostgres(payload);
  await waitForPendingPostgresSync();
}

export function scheduleServerSave(): void {
  if (isTestSnapshotDisabled()) return;
  snapshotDirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveServerSnapshotNow();
  }, 50);
}

export function loadServerSnapshot(): void {
  if (isTestSnapshotDisabled()) return;
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return;
    const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as {
      core?: Record<string, unknown>;
      modules?: Record<string, Record<string, unknown>>;
    };
    applySnapshotPayload(parsed);
    try {
      knownSnapshotMtimeMs = fs.statSync(SNAPSHOT_FILE).mtimeMs;
    } catch {
      knownSnapshotMtimeMs = Date.now();
    }
    snapshotDirty = false;
    console.log('[Persistence] État applicatif restauré depuis le stockage persistant local.');
  } catch (err) {
    console.warn('[Persistence] Impossible de restaurer le snapshot local:', err);
  }
}

let initialDbHydrationPromise: Promise<void> | null = null;

export async function initializePostgresPersistence(): Promise<void> {
  const { restoredPayload } = await initializePostgresSync();
  if (restoredPayload) {
    applySnapshotPayload(restoredPayload);
    console.log('[PostgreSQL] État applicatif complet restauré depuis PostgreSQL / Supabase.');
  } else {
    const initialPayload = buildCurrentSnapshotPayload();
    await persistRuntimePayloadToPostgres(initialPayload);
  }
  await syncExternalSupabaseRowsIntoState();
  for (const fn of afterHydrationHooks) {
    try {
      fn();
    } catch (err) {
      console.warn('[PostgreSQL] Hook post-hydratation ignoré:', err);
    }
  }
}

export function startPostgresHydrationInBackground(): Promise<void> {
  if (!initialDbHydrationPromise) {
    initialDbHydrationPromise = Promise.race([
      initializePostgresPersistence().catch((err) => {
        console.warn('[PostgreSQL] Hydratation différée:', err instanceof Error ? err.message : err);
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
  return initialDbHydrationPromise;
}

export function attachPersistenceMiddleware(app: Express): void {
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const proceed = () => {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        res.on('finish', () => {
          if (res.statusCode < 400) {
            markSnapshotDirty();
            saveServerSnapshotNow();
          }
        });
      }
      next();
    };

    if (initialDbHydrationPromise && req.path !== '/health') {
      void initialDbHydrationPromise.then(proceed, proceed);
      return;
    }

    proceed();
  });
}
