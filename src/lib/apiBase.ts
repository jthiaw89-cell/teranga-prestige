const API_BASE_STORAGE_KEY = 'teranex_api_base_url';
const INTERCEPTOR_FLAG = '__teranexFetchPatched';

export function normalizeApiBaseUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function readQueryOverride(): string {
  if (typeof window === 'undefined') return '';
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = normalizeApiBaseUrl(searchParams.get('api'));
    if (fromSearch) return fromSearch;
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = normalizeApiBaseUrl(hashParams.get('api'));
      if (fromHash) return fromHash;
    }
  } catch {
    // ignore URL parsing errors
  }
  return '';
}

export function getApiBaseUrl(): string {
  const fromQuery = readQueryOverride();
  if (fromQuery) {
    try {
      window.localStorage.setItem(API_BASE_STORAGE_KEY, fromQuery);
    } catch {
      // ignore storage failure
    }
    return fromQuery;
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = normalizeApiBaseUrl(window.localStorage.getItem(API_BASE_STORAGE_KEY));
      if (saved) return saved;
    } catch {
      // ignore storage failure
    }
  }
  const envUrl = normalizeApiBaseUrl(import.meta.env?.VITE_API_BASE_URL);
  return envUrl;
}

export function setApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeApiBaseUrl(rawUrl);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
    } catch {
      // ignore storage failure
    }
  }
  return normalized;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  const base = getApiBaseUrl();
  if (!base) return pathOrUrl;
  if (pathOrUrl.startsWith('/api/') || pathOrUrl.startsWith('/v1/') || pathOrUrl === '/api' || pathOrUrl === '/v1') {
    return `${base}${pathOrUrl}`;
  }
  if (typeof window !== 'undefined') {
    const sameOriginPrefix = `${window.location.origin}/`;
    if (pathOrUrl.startsWith(sameOriginPrefix)) {
      const rel = pathOrUrl.slice(window.location.origin.length);
      if (rel.startsWith('/api/') || rel.startsWith('/v1/')) {
        return `${base}${rel}`;
      }
    }
  }
  return pathOrUrl;
}

export function resolveWsUrl(wsPath: string): string {
  const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const base = getApiBaseUrl();
  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = parsed.pathname.replace(/\/+$/, '');
      return `${wsProto}//${parsed.host}${basePath}${normalizedPath}`;
    } catch {
      // fallback to window location
    }
  }
  if (typeof window === 'undefined') return normalizedPath;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${normalizedPath}`;
}

export function installApiFetchInterceptor(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const win = window as Window & { [INTERCEPTOR_FLAG]?: boolean };
  if (win[INTERCEPTOR_FLAG]) return;
  win[INTERCEPTOR_FLAG] = true;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string') {
      return nativeFetch(resolveApiUrl(input), init);
    }
    if (input instanceof URL) {
      return nativeFetch(resolveApiUrl(input.toString()), init);
    }
    const resolved = resolveApiUrl(input.url);
    if (resolved !== input.url) {
      return nativeFetch(new Request(resolved, input), init);
    }
    return nativeFetch(input, init);
  };
}

export interface BackendHealthResult {
  ok: boolean;
  status?: number;
  mode?: string;
  reason?: 'network' | 'http' | 'not_json';
}

export async function checkBackendHealth(timeoutMs = 5000): Promise<BackendHealthResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      credentials: 'include',
      signal: controller.signal,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text();
    const trimmed = rawText.trim();
    if (!contentType.includes('application/json') || trimmed.startsWith('<')) {
      return { ok: false, status: res.status, reason: 'not_json' };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, reason: 'http' };
    }
    const parsed = JSON.parse(trimmed) as { ok?: boolean; mode?: string };
    if (!parsed?.ok) {
      return { ok: false, status: res.status, reason: 'http' };
    }
    return { ok: true, status: res.status, mode: parsed.mode };
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export async function readApiJson<T = Record<string, unknown>>(
  res: Response,
): Promise<{ data: T | null; isHtmlOrInvalid: boolean; rawStatus: number }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { data: null, isHtmlOrInvalid: !contentType.includes('application/json'), rawStatus: res.status };
  }
  if (trimmed.startsWith('<') || (contentType.includes('text/html') && !contentType.includes('application/json'))) {
    return { data: null, isHtmlOrInvalid: true, rawStatus: res.status };
  }
  try {
    return {
      data: JSON.parse(trimmed) as T,
      isHtmlOrInvalid: false,
      rawStatus: res.status,
    };
  } catch {
    return { data: null, isHtmlOrInvalid: true, rawStatus: res.status };
  }
}
