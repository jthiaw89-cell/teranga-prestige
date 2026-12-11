import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { setSupabaseAccessToken } from './authHeaders';
import { resolveApiUrl } from './apiBase';

let cachedBrowserSupabase: SupabaseClient | null | undefined;

export function isSupabaseFrontendConfigured(): boolean {
  if (cachedBrowserSupabase) return true;
  const url = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const key = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  return Boolean(url && key);
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (cachedBrowserSupabase !== undefined) {
    return cachedBrowserSupabase;
  }
  const url = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const anonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) {
    return null;
  }

  cachedBrowserSupabase = createClient(url, anonKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedBrowserSupabase;
}

export async function initSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  const existing = getSupabaseBrowserClient();
  if (existing) return existing;
  try {
    const res = await fetch(resolveApiUrl('/api/saas/status'));
    if (!res.ok) return null;
    const data = (await res.json()) as {
      publicSupabase?: { url?: string; anonKey?: string } | null;
    };
    const url = (data.publicSupabase?.url || '').trim();
    const anonKey = (data.publicSupabase?.anonKey || '').trim();
    if (!url || !anonKey) {
      cachedBrowserSupabase = null;
      return null;
    }
    cachedBrowserSupabase = createClient(url, anonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return cachedBrowserSupabase;
  } catch {
    return null;
  }
}

export async function restoreSupabaseSession(): Promise<Session | null> {
  const client = await initSupabaseBrowserClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  setSupabaseAccessToken(data.session?.access_token || null);
  return data.session;
}

export async function signOutSupabaseBrowser(): Promise<void> {
  setSupabaseAccessToken(null);
  const client = getSupabaseBrowserClient();
  if (!client) return;
  await client.auth.signOut();
}
