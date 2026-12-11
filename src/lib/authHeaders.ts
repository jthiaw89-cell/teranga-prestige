import type { AuthSpace } from '../types';

const TOKEN_KEYS: Record<AuthSpace, string> = {
  intranet: 'tpd_intranet_token',
  accounting: 'tpd_acc_token',
  learner: 'tpd_learner_token',
  instructor: 'tpd_instructor_token',
  provider: 'tpd_provider_token',
  client: 'tpd_client_token',
  superadmin: 'tpd_superadmin_token',
};

const ACTIVE_ORG_STORAGE_KEY = 'tpd_active_org_id';
const SUPABASE_TOKEN_STORAGE_KEY = 'tpd_supabase_access_token';

export function getActiveOrganizationId(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_ORG_STORAGE_KEY) || localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveOrganizationId(organizationId: string | null): void {
  try {
    if (organizationId) {
      sessionStorage.setItem(ACTIVE_ORG_STORAGE_KEY, organizationId);
      localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, organizationId);
    } else {
      sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSupabaseAccessToken(): string | null {
  try {
    return sessionStorage.getItem(SUPABASE_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSupabaseAccessToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(SUPABASE_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(SUPABASE_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSpaceToken(space?: AuthSpace): string | null {
  try {
    if (space) {
      const specific = sessionStorage.getItem(TOKEN_KEYS[space]);
      if (specific) return specific;
    }
    return sessionStorage.getItem('tpd_active_token') || sessionStorage.getItem(SUPABASE_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearAllSpaceTokens(): void {
  try {
    sessionStorage.removeItem('tpd_portal_session');
    sessionStorage.removeItem('tpd_active_token');
    sessionStorage.removeItem('tpd_active_space');
    sessionStorage.removeItem(SUPABASE_TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    Object.values(TOKEN_KEYS).forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export function setSpaceToken(space: AuthSpace, token: string): void {
  clearAllSpaceTokens();
  try {
    sessionStorage.setItem(TOKEN_KEYS[space], token);
    sessionStorage.setItem('tpd_active_token', token);
    sessionStorage.setItem('tpd_active_space', space);
  } catch {
    // ignore storage errors
  }
}

export function buildAuthHeaders(space?: AuthSpace, includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const resolvedSpace =
    space ||
    ((() => {
      try {
        return (sessionStorage.getItem('tpd_active_space') as AuthSpace | null) || undefined;
      } catch {
        return undefined;
      }
    })());
  if (resolvedSpace) {
    headers['X-Active-Space'] = resolvedSpace;
  }
  const activeOrgId = getActiveOrganizationId();
  if (activeOrgId) {
    headers['X-Organization-Id'] = activeOrgId;
  }
  const token = getSpaceToken(resolvedSpace);
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const supaToken = getSupabaseAccessToken();
  if (supaToken && supaToken !== token) {
    headers['X-Supabase-Auth'] = supaToken;
  }
  return headers;
}
