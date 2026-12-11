import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvStatus {
  url: string;
  anonConfigured: boolean;
  serviceRoleConfigured: boolean;
  storageBucket: string;
}

function cleanEnvSecret(raw: string | undefined, varName?: string): string {
  let val = (raw || '').trim();
  if (varName) {
    const eqPrefix = `${varName.toUpperCase()}=`;
    const colonPrefix = `${varName.toUpperCase()}:`;
    if (val.toUpperCase().startsWith(eqPrefix)) {
      val = val.slice(eqPrefix.length).trim();
    } else if (val.toUpperCase().startsWith(colonPrefix)) {
      val = val.slice(colonPrefix.length).trim();
    }
  }
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function extractJwtOrSecretToken(raw: string): string {
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  const preferred =
    parts.find((p) => p.startsWith('sb_secret_')) ||
    parts.find((p) => p.startsWith('eyJ') && p.split('.').length === 3);
  return preferred || raw;
}

function classifyServiceKey(key: string): 'missing' | 'jwt' | 'sb_secret' | 'sb_publishable' | 'unknown' {
  if (!key) return 'missing';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  if (key.startsWith('sb_secret_')) return 'sb_secret';
  if (key.startsWith('eyJ') && key.split('.').length === 3) return 'jwt';
  return 'unknown';
}

function classifyAnonKey(key: string): 'missing' | 'jwt' | 'sb_publishable' | 'unknown' {
  if (!key) return 'missing';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  if (key.startsWith('eyJ') && key.split('.').length === 3) return 'jwt';
  return 'unknown';
}

function resolveSupabaseUrl(): string {
  const candidateNames = [
    'SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'VITE_SUPABASE_URL',
  ];
  for (const name of candidateNames) {
    const val = cleanEnvSecret(process.env[name], name);
    if (val && /^https?:\/\//i.test(val)) return val;
  }
  for (const [k, raw] of Object.entries(process.env)) {
    if (!raw || !/SUPABASE.*URL/i.test(k) || /DB_URL|DATABASE_URL|POSTGRES/i.test(k)) continue;
    const val = cleanEnvSecret(raw, k);
    if (val && /^https:\/\/[a-z0-9-]+\.supabase\.co/i.test(val)) return val;
  }
  return '';
}

function resolveSupabaseAnonKey(): string {
  const candidateNames = [
    'SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
  ];
  let fallback = '';
  for (const name of candidateNames) {
    const val = cleanEnvSecret(process.env[name], name);
    if (!val) continue;
    const kind = classifyAnonKey(val);
    if (kind === 'sb_publishable' || kind === 'jwt') return val;
    if (!fallback) fallback = val;
  }
  return fallback;
}

function resolveSupabaseServiceKeyEntry(): { value: string; varName: string | null } {
  const orderedNames = [
    'SUPABASE_SECRET_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SERVICE_KEY',
    'SERVICE_ROLE_KEY',
  ];
  const dynamicNames = Object.keys(process.env).filter(
    (k) =>
      !orderedNames.includes(k) &&
      /SUPABASE/i.test(k) &&
      /(SECRET|SERVICE)/i.test(k) &&
      !/URL|BUCKET/i.test(k),
  );

  const candidates: Array<{ varName: string; value: string; kind: ReturnType<typeof classifyServiceKey> }> = [];
  for (const name of [...orderedNames, ...dynamicNames]) {
    const cleaned = extractJwtOrSecretToken(cleanEnvSecret(process.env[name], name));
    if (!cleaned) continue;
    candidates.push({
      varName: name,
      value: cleaned,
      kind: classifyServiceKey(cleaned),
    });
  }

  const valid = candidates.find((c) => c.kind === 'sb_secret' || c.kind === 'jwt');
  if (valid) return { value: valid.value, varName: valid.varName };
  const first = candidates[0];
  return first ? { value: first.value, varName: first.varName } : { value: '', varName: null };
}

function resolveSupabaseServiceKey(): string {
  return resolveSupabaseServiceKeyEntry().value;
}

export function getSupabaseKeyDiagnostic(): {
  serviceKeyFormat: 'missing' | 'jwt' | 'sb_secret' | 'sb_publishable' | 'unknown';
  anonKeyFormat: 'missing' | 'jwt' | 'sb_publishable' | 'unknown';
  serviceKeyVarName: string | null;
} {
  const entry = resolveSupabaseServiceKeyEntry();
  const anonKey = resolveSupabaseAnonKey();

  return {
    serviceKeyFormat: classifyServiceKey(entry.value),
    anonKeyFormat: classifyAnonKey(anonKey),
    serviceKeyVarName: entry.varName,
  };
}

export function getSafeSupabaseEnvInventory(): Record<string, string> {
  const inventory: Record<string, string> = {};
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const [k, raw] of Object.entries(process.env)) {
    if (!/(SUPABASE|POSTGRES|DATABASE|^PG|DB_URL)/i.test(k)) continue;
    const val = (raw || '').trim();
    if (!val) {
      inventory[k] = 'empty';
    } else if (/^postgres(ql)?:\/\//i.test(val)) {
      const isLocal = /@(localhost|127\.0\.0\.1|::1)[:/]/i.test(val);
      const isPooler = /pooler\.supabase\.com/i.test(val);
      inventory[k] = isLocal ? 'pg-localhost' : isPooler ? 'pg-supabase-pooler' : 'pg-remote';
    } else if (/^https?:\/\//i.test(val)) {
      inventory[k] = 'http-url';
    } else if (val.includes('sb_secret_')) {
      inventory[k] = 'contains-sb_secret';
    } else if (val.includes('sb_publishable_')) {
      inventory[k] = 'contains-sb_publishable';
    } else if (val.startsWith('eyJ') && val.split('.').length === 3) {
      inventory[k] = 'jwt';
    } else if (uuidRe.test(val)) {
      inventory[k] = 'uuid-key-id';
    } else {
      inventory[k] = `other(len=${val.length})`;
    }
  }
  return inventory;
}

export function getSupabaseConfig(): SupabaseEnvStatus {
  const url = resolveSupabaseUrl();
  const anonKey = resolveSupabaseAnonKey();
  const serviceKey = resolveSupabaseServiceKey();
  const storageBucket =
    cleanEnvSecret(process.env.SUPABASE_STORAGE_BUCKET, 'SUPABASE_STORAGE_BUCKET') || 'org-files';

  return {
    url,
    anonConfigured: Boolean(url && anonKey),
    serviceRoleConfigured: Boolean(url && serviceKey),
    storageBucket,
  };
}

export function getSupabasePublicConfig(): { url: string; anonKey: string } | null {
  const url = resolveSupabaseUrl();
  const anonKey = resolveSupabaseAnonKey();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseAuthConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return cfg.anonConfigured;
}

export function isSupabaseAdminConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return cfg.serviceRoleConfigured;
}

let cachedServiceClient: SupabaseClient | null = null;
let cachedServiceSignature = '';

/**
 * Client Supabase privilégié (service_role) réservé uniquement au backend
 * pour les opérations système, vérifications JWT, webhooks et administration SaaS.
 * Ne jamais exposer côté frontend.
 */
export function getServiceRoleSupabaseClient(): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const serviceKey = resolveSupabaseServiceKey();
  if (!url || !serviceKey) return null;

  const sig = `${url}|${serviceKey.slice(0, 8)}`;
  if (cachedServiceClient && cachedServiceSignature === sig) {
    return cachedServiceClient;
  }

  cachedServiceClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedServiceSignature = sig;
  return cachedServiceClient;
}

/**
 * Client Supabase scopé avec le JWT utilisateur afin d'exécuter les requêtes
 * sous le contrôle strict du Row Level Security (RLS) PostgreSQL.
 */
export function createUserSupabaseClient(accessToken?: string): SupabaseClient | null {
  const url = resolveSupabaseUrl();
  const anonKey = resolveSupabaseAnonKey();
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: accessToken
      ? {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      : undefined,
  });
}

export async function verifySupabaseJwt(
  token: string,
): Promise<{
  id: string;
  email: string;
  emailVerified: boolean;
  fullName?: string;
  avatarUrl?: string;
} | null> {
  if (!token || token.split('.').length !== 3) return null;
  const client = getServiceRoleSupabaseClient() || createUserSupabaseClient(token);
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user || !data.user.email) return null;
    const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
    const rawAvatar =
      typeof meta.avatar_url === 'string'
        ? meta.avatar_url
        : typeof meta.picture === 'string'
          ? meta.picture
          : undefined;
    return {
      id: data.user.id,
      email: data.user.email.toLowerCase(),
      emailVerified: Boolean(data.user.email_confirmed_at),
      fullName:
        typeof meta.full_name === 'string'
          ? meta.full_name
          : typeof meta.name === 'string'
            ? meta.name
            : undefined,
      avatarUrl: rawAvatar,
    };
  } catch {
    return null;
  }
}
