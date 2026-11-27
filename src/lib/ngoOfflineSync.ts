export interface OfflineNgoQueueItem {
  clientLocalId: string;
  organizationId: string;
  kind: 'FIELD_FORM' | 'DISTRIBUTION_CHECKIN';
  payload: Record<string, unknown>;
  capturedAt: string;
  version: number;
}

const QUEUE_KEY = 'teranex_ngo_offline_queue_v1';
const CACHE_OVERVIEW_KEY = 'teranex_ngo_overview_cache_v1';

export function readOfflineQueue(orgId: string): OfflineNgoQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const all = JSON.parse(raw) as OfflineNgoQueueItem[];
    return Array.isArray(all) ? all.filter((i) => i.organizationId === orgId) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineNgoItem(item: OfflineNgoQueueItem): OfflineNgoQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const all: OfflineNgoQueueItem[] = raw ? (JSON.parse(raw) as OfflineNgoQueueItem[]) : [];
    const filtered = all.filter((x) => x.clientLocalId !== item.clientLocalId);
    const next = [item, ...filtered];
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    return next.filter((i) => i.organizationId === item.organizationId);
  } catch {
    return [item];
  }
}

export function removeOfflineNgoItems(clientLocalIds: string[]): void {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return;
    const all = JSON.parse(raw) as OfflineNgoQueueItem[];
    const set = new Set(clientLocalIds);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(all.filter((x) => !set.has(x.clientLocalId))));
  } catch {
    // ignore
  }
}

export function saveCachedNgoOverview(orgId: string, payload: unknown): void {
  try {
    localStorage.setItem(`${CACHE_OVERVIEW_KEY}_${orgId}`, JSON.stringify(payload));
  } catch {
    // quota fallback
  }
}

export function loadCachedNgoOverview<T>(orgId: string): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_OVERVIEW_KEY}_${orgId}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
