import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  MapPin,
  Package,
  QrCode,
  RefreshCw,
  UploadCloud,
  Users,
  WifiOff,
} from 'lucide-react';
import type { AuthSessionSummary, NgoOverviewPayload, NgoProject } from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import {
  enqueueOfflineNgoItem,
  loadCachedNgoOverview,
  readOfflineQueue,
  removeOfflineNgoItems,
  saveCachedNgoOverview,
  type OfflineNgoQueueItem,
} from '../../lib/ngoOfflineSync';
import { useOnlineStatus } from '../ui/PwaControls';
import { formatDateFr, REGION_LABELS } from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
}

type FieldTab = 'collect' | 'beneficiaries' | 'distributions' | 'map';

const SENEGAL_MAP_COORDS: Record<NgoProject['regionCode'], { x: number; y: number }> = {
  DAKAR: { x: 42, y: 122 },
  THIES: { x: 86, y: 118 },
  SAINT_LOUIS: { x: 118, y: 58 },
  MATAM: { x: 266, y: 92 },
  KAOLACK: { x: 144, y: 158 },
  TAMBACOUNDA: { x: 268, y: 184 },
  KOLDA: { x: 204, y: 224 },
  ZIGUINCHOR: { x: 102, y: 232 },
};

export const NgoFieldBeneficiariesModule: React.FC<Props> = ({ session }) => {
  const isOnline = useOnlineStatus();
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<FieldTab>('collect');
  const [queue, setQueue] = useState<OfflineNgoQueueItem[]>(() =>
    readOfflineQueue(session.organizationId),
  );

  // Field Form
  const [fProjectId, setFProjectId] = useState('');
  const [fZone, setFZone] = useState('');
  const [fTitle, setFTitle] = useState('Suivi terrain forage & santé');
  const [fNotes, setFNotes] = useState('');
  const [fCount, setFCount] = useState('12');

  // New Beneficiary
  const [bProjectId, setBProjectId] = useState('');
  const [bFirstName, setBFirstName] = useState('');
  const [bLastName, setBLastName] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bNationalId, setBNationalId] = useState('');
  const [bRegion, setBRegion] = useState<NgoProject['regionCode']>('MATAM');
  const [bCommune, setBCommune] = useState('');
  const [bSearch, setBSearch] = useState('');
  const [revealedPii, setRevealedPii] = useState<
    Record<string, { phoneFull: string; nationalIdFull: string }>
  >({});

  // Distribution Check-in
  const [qrInputByDist, setQrInputByDist] = useState<Record<string, string>>({});

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch('/v1/ngo/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Chargement impossible.');
        return;
      }
      const typed = payload as NgoOverviewPayload;
      setData(typed);
      saveCachedNgoOverview(session.organizationId, typed);
      if (typed.projects[0]) {
        setFProjectId((p) => p || typed.projects[0].id);
        setBProjectId((p) => p || typed.projects[0].id);
        setFZone((z) => z || typed.projects[0].interventionZone);
      }
    } catch {
      const cached = loadCachedNgoOverview<NgoOverviewPayload>(session.organizationId);
      if (cached) setData(cached);
      else setError('Mode hors-ligne : aucun cache local.');
    } finally {
      setLoading(false);
    }
  }, [session.organizationId, session.space]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const effectiveOffline = !isOnline || simulateOffline;

  async function handleSyncQueue() {
    if (queue.length === 0) return;
    setError('');
    try {
      const res = await fetch('/v1/ngo/field-sync', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ items: queue }),
      });
      const payload = (await res.json()) as {
        error?: string;
        syncedClientLocalIds?: string[];
        conflictsResolved?: number;
      } & Partial<NgoOverviewPayload>;
      if (!res.ok) {
        setError(payload.error || 'Synchronisation refusée.');
        return;
      }
      const syncedIds = payload.syncedClientLocalIds || [];
      removeOfflineNgoItems(syncedIds);
      setQueue(readOfflineQueue(session.organizationId));
      if ('projects' in payload) {
        setData(payload as NgoOverviewPayload);
      }
      setNotice(
        `${syncedIds.length} élément(s) synchronisé(s)${
          payload.conflictsResolved ? ` · ${payload.conflictsResolved} conflit(s) résolu(s)` : ''
        }.`,
      );
    } catch {
      setError('Synchronisation impossible hors connexion.');
    }
  }

  async function handleSaveFieldSubmission(e: React.FormEvent) {
    e.preventDefault();
    const item: OfflineNgoQueueItem = {
      clientLocalId: `loc-${Date.now()}`,
      organizationId: session.organizationId,
      kind: 'FIELD_FORM',
      capturedAt: new Date().toISOString(),
      version: 1,
      payload: {
        templateId: 'tpl-field-custom',
        templateTitle: fTitle.trim(),
        projectId: fProjectId,
        zone: fZone.trim() || 'Terrain',
        values: { menagesEnquetes: Number(fCount || 0), observation: fNotes.trim() },
      },
    };

    if (effectiveOffline) {
      const nextQ = enqueueOfflineNgoItem(item);
      setQueue(nextQ);
      setNotice('Enregistré dans la file hors-ligne.');
      setFNotes('');
      return;
    }

    const res = await fetch('/v1/ngo/field-sync', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ items: [item] }),
    });
    if (res.ok) {
      const payload = (await res.json()) as NgoOverviewPayload;
      setData(payload);
      setNotice('Collecte transmise.');
      setFNotes('');
    }
  }

  async function handleAddBeneficiary(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch('/v1/ngo/beneficiaries', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({
        projectId: bProjectId,
        firstName: bFirstName.trim(),
        lastName: bLastName.trim(),
        phoneFull: bPhone.trim(),
        nationalIdFull: bNationalId.trim(),
        regionCode: bRegion,
        commune: bCommune.trim() || REGION_LABELS[bRegion],
      }),
    });
    const payload = (await res.json()) as {
      error?: string;
      duplicateDetected?: boolean;
    } & Partial<NgoOverviewPayload>;
    if (!res.ok) {
      setError(payload.error || 'Création refusée.');
      return;
    }
    if ('projects' in payload) setData(payload as NgoOverviewPayload);
    setNotice(
      payload.duplicateDetected
        ? 'Bénéficiaire créé · Doublon potentiel détecté.'
        : 'Bénéficiaire enregistré.',
    );
    setBFirstName('');
    setBLastName('');
    setBPhone('');
    setBNationalId('');
  }

  async function handleRevealPii(benId: string) {
    setError('');
    const res = await fetch(`/v1/ngo/beneficiaries/${benId}/reveal-pii`, {
      method: 'POST',
      headers: buildAuthHeaders(session.space, false),
      credentials: 'include',
    });
    const payload = (await res.json()) as {
      error?: string;
      phoneFull?: string;
      nationalIdFull?: string;
    };
    if (!res.ok) {
      setError(payload.error || 'Démasquage interdit.');
      return;
    }
    setRevealedPii((prev) => ({
      ...prev,
      [benId]: {
        phoneFull: payload.phoneFull || '',
        nationalIdFull: payload.nationalIdFull || '',
      },
    }));
  }

  async function handleDistributionCheckin(distId: string) {
    const code = (qrInputByDist[distId] || '').trim();
    if (!code) return;
    setError('');
    if (effectiveOffline) {
      const nextQ = enqueueOfflineNgoItem({
        clientLocalId: `chk-${Date.now()}`,
        organizationId: session.organizationId,
        kind: 'DISTRIBUTION_CHECKIN',
        capturedAt: new Date().toISOString(),
        version: 1,
        payload: { distributionId: distId, qrTokenOrUid: code },
      });
      setQueue(nextQ);
      setNotice('Émargement QR mis en file hors-ligne.');
      setQrInputByDist((p) => ({ ...p, [distId]: '' }));
      return;
    }

    const res = await fetch(`/v1/ngo/distributions/${distId}/checkin`, {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ qrTokenOrUid: code }),
    });
    const payload = (await res.json()) as { error?: string } & Partial<NgoOverviewPayload>;
    if (!res.ok) {
      setError(payload.error || 'Check-in QR refusé.');
      return;
    }
    setData(payload as NgoOverviewPayload);
    setQrInputByDist((p) => ({ ...p, [distId]: '' }));
    setNotice('Émargement QR validé et stock décrémenté.');
  }

  const filteredBeneficiaries = useMemo(() => {
    const q = bSearch.trim().toLowerCase();
    return (data?.beneficiaries || []).filter((b) => {
      if (!q) return true;
      return (
        b.uidCode.toLowerCase().includes(q) ||
        b.firstName.toLowerCase().includes(q) ||
        b.lastName.toLowerCase().includes(q) ||
        b.commune.toLowerCase().includes(q)
      );
    });
  }, [bSearch, data?.beneficiaries]);

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement terrain &amp; bénéficiaires...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      {/* Header + Offline Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'collect', label: 'Collecte & Hors-ligne' },
              { id: 'beneficiaries', label: `Bénéficiaires (${data.beneficiaries.length})` },
              { id: 'distributions', label: `Distributions & Stock (${data.distributions.length})` },
              { id: 'map', label: 'Zones d’intervention' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulateOffline((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              effectiveOffline
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span>{effectiveOffline ? 'Hors-ligne actif' : 'Mode hors-ligne'}</span>
          </button>
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSyncQueue()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Synchroniser ({queue.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData(false)}
            className="p-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300"
            aria-label="Actualiser"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* TAB 1: OFFLINE FIELD COLLECTION */}
      {tab === 'collect' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => void handleSaveFieldSubmission(e)}
            className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Saisie formulaire terrain
            </h3>
            <select
              value={fProjectId}
              onChange={(e) => setFProjectId(e.target.value)}
              className="w-full min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            >
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Formulaire"
              className="w-full min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={fZone}
                onChange={(e) => setFZone(e.target.value)}
                placeholder="Zone / Commune"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="number"
                required
                value={fCount}
                onChange={(e) => setFCount(e.target.value)}
                placeholder="Ménages"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
            </div>
            <textarea
              rows={3}
              value={fNotes}
              onChange={(e) => setFNotes(e.target.value)}
              placeholder="Observations terrain..."
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <button
              type="submit"
              className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              {effectiveOffline ? 'Stocker hors-ligne' : 'Envoyer collecte'}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Collectes récentes ({data.fieldSubmissions.length})
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.fieldSubmissions.map((sub) => (
                <div key={sub.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                      {sub.templateTitle} · {sub.zone}
                    </div>
                    <div className="text-gray-500 font-mono tabular-nums">
                      {sub.submittedByName} · {formatDateFr(sub.capturedAt)} · v{sub.version} · {sub.status}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-gray-500">
                    {Object.entries(sub.values)
                      .map(([k, v]) => `${k}: ${String(v)}`)
                      .join(' · ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BENEFICIARIES (MASKED PII + AUDIT-LOGGED REVEAL) */}
      {tab === 'beneficiaries' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleAddBeneficiary(e)}
            className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs"
          >
            <select
              value={bProjectId}
              onChange={(e) => setBProjectId(e.target.value)}
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            >
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={bFirstName}
              onChange={(e) => setBFirstName(e.target.value)}
              placeholder="Prénom *"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <input
              type="text"
              required
              value={bLastName}
              onChange={(e) => setBLastName(e.target.value)}
              placeholder="Nom *"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <input
              type="text"
              value={bPhone}
              onChange={(e) => setBPhone(e.target.value)}
              placeholder="Téléphone"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
            />
            <input
              type="text"
              value={bNationalId}
              onChange={(e) => setBNationalId(e.target.value)}
              placeholder="CNI"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
            />
            <button type="submit" className="sm:col-span-1 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold">
              +
            </button>
            <select
              value={bRegion}
              onChange={(e) => setBRegion(e.target.value as NgoProject['regionCode'])}
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            >
              {(Object.keys(REGION_LABELS) as NgoProject['regionCode'][]).map((r) => (
                <option key={r} value={r}>
                  {REGION_LABELS[r]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={bCommune}
              onChange={(e) => setBCommune(e.target.value)}
              placeholder="Commune / Village"
              className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <input
              type="text"
              value={bSearch}
              onChange={(e) => setBSearch(e.target.value)}
              placeholder="Rechercher UID, nom, commune..."
              className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
          </form>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            {filteredBeneficiaries.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Users className="w-7 h-7 text-gray-400 mx-auto" />
                <div className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                  Aucun bénéficiaire trouvé
                </div>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-[520px] overflow-y-auto">
                {filteredBeneficiaries.slice(0, 80).map((b) => {
                  const unmasked = revealedPii[b.id];
                  return (
                    <div key={b.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                          <span className="font-mono text-blue-600 dark:text-blue-400">{b.uidCode}</span>
                          <span>
                            {b.firstName} {b.lastName}
                          </span>
                          {b.potentialDuplicateOfId && (
                            <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> Doublon potentiel
                            </span>
                          )}
                        </div>
                        <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                          {REGION_LABELS[b.regionCode]} · {b.commune} · Ménage {b.householdSize} ·{' '}
                          {unmasked ? unmasked.phoneFull : b.phoneMasked} ·{' '}
                          {unmasked ? unmasked.nationalIdFull : b.nationalIdMasked}
                        </div>
                      </div>
                      {!unmasked && (
                        <button
                          type="button"
                          onClick={() => void handleRevealPii(b.id)}
                          className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Révéler PII</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DISTRIBUTIONS & STOCK */}
      {tab === 'distributions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            {data.distributions.map((dist) => (
              <div
                key={dist.id}
                className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-blue-600 dark:text-blue-400 font-semibold">
                      {dist.reference} · {formatDateFr(dist.distributionDate)}
                    </div>
                    <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      {dist.stockItemName} · {dist.zone}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold">
                    {dist.totalQuantityDistributed} distribués ({dist.beneficiaryAttendance.length} QR)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-gray-400 shrink-0" />
                  <input
                    type="text"
                    value={qrInputByDist[dist.id] || ''}
                    onChange={(e) => setQrInputByDist((p) => ({ ...p, [dist.id]: e.target.value }))}
                    placeholder="Scanner UID / QR bénéficiaire (ex. BEN-MAT-001)"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDistributionCheckin(dist.id)}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 text-white font-semibold whitespace-nowrap shrink-0"
                  >
                    Émarger QR
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Stocks projets ({data.stockItems.length})</span>
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.stockItems.map((st) => (
                <div key={st.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">{st.name}</div>
                    <div className="text-gray-500 font-mono">
                      {st.sku} · {st.warehouseLocation}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                    {st.quantityAvailable} {st.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SENEGAL INTERVENTION ZONES SVG MAP */}
      {tab === 'map' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Carte d’intervention Sénégal</span>
            </h3>
            <svg viewBox="0 0 360 280" className="w-full h-72 rounded-lg bg-slate-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
              <path
                d="M 35 120 Q 75 80 120 45 L 220 55 L 295 88 L 320 155 L 290 235 L 185 242 L 92 248 L 62 210 L 84 185 L 42 145 Z"
                fill="currentColor"
                className="text-blue-100/70 dark:text-blue-950/50 stroke-blue-400 dark:stroke-blue-700"
                strokeWidth="2"
              />
              {(Object.keys(SENEGAL_MAP_COORDS) as NgoProject['regionCode'][]).map((reg) => {
                const pt = SENEGAL_MAP_COORDS[reg];
                const prjCount = data.projects.filter((p) => p.regionCode === reg).length;
                const benCount = data.beneficiaries.filter((b) => b.regionCode === reg).length;
                const active = prjCount > 0 || benCount > 0;
                return (
                  <g key={reg}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={active ? Math.min(18, 7 + prjCount * 3) : 5}
                      className={active ? 'fill-blue-600/85' : 'fill-gray-400/60'}
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 12}
                      textAnchor="middle"
                      className="fill-gray-800 dark:fill-gray-200 text-[9px] font-semibold"
                    >
                      {REGION_LABELS[reg]}
                    </text>
                    {active && (
                      <text
                        x={pt.x}
                        y={pt.y + 3}
                        textAnchor="middle"
                        className="fill-white text-[8px] font-mono font-bold"
                      >
                        {benCount}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Couverture régionale
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {(Object.keys(REGION_LABELS) as NgoProject['regionCode'][]).map((reg) => {
                const prjs = data.projects.filter((p) => p.regionCode === reg);
                const bens = data.beneficiaries.filter((b) => b.regionCode === reg);
                return (
                  <div key={reg} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-gray-900 dark:text-gray-100">
                      {REGION_LABELS[reg]}
                    </span>
                    <span className="font-mono tabular-nums text-gray-600 dark:text-gray-400">
                      {prjs.length} projet(s) · {bens.length} bénéficiaire(s)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
