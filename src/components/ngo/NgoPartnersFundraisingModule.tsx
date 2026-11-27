import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Copy,
  ExternalLink,
  Handshake,
  HeartHandshake,
  LayoutGrid,
  List,
  RefreshCw,
} from 'lucide-react';
import type {
  AuthSessionSummary,
  NgoCurrency,
  NgoGrantOpportunity,
  NgoOverviewPayload,
} from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import { formatDateFr, formatMoney } from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
  initialTab?: 'partners' | 'fundraising';
}

const GRANT_STAGES: Array<{ id: NgoGrantOpportunity['stage']; label: string }> = [
  { id: 'IDENTIFIE', label: 'Identifié' },
  { id: 'MONTAGE', label: 'Montage' },
  { id: 'DEPOSE', label: 'Déposé' },
  { id: 'ATTRIBUE', label: 'Attribué' },
];

export const NgoPartnersFundraisingModule: React.FC<Props> = ({
  session,
  initialTab = 'partners',
}) => {
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'partners' | 'grants' | 'donors_campaigns'>(
    initialTab === 'fundraising' ? 'grants' : 'partners',
  );
  const [grantView, setGrantView] = useState<'kanban' | 'list'>('kanban');

  // New Grant Form
  const [gTitle, setGTitle] = useState('');
  const [gDonor, setGDonor] = useState('');
  const [gAmount, setGAmount] = useState('100000');
  const [gCurrency, setGCurrency] = useState<NgoCurrency>('EUR');

  useEffect(() => {
    setTab(initialTab === 'fundraising' ? 'grants' : 'partners');
  }, [initialTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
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
      setData(payload as NgoOverviewPayload);
    } catch {
      setError('Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [session.space]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function postJson(url: string, method: 'POST' | 'PATCH', body: unknown, msg: string) {
    setError('');
    const res = await fetch(url, {
      method,
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify(body),
    });
    const payload = await res.json();
    if (!res.ok) {
      setError(payload.error || 'Opération refusée.');
      return;
    }
    setData(payload as NgoOverviewPayload);
    setNotice(msg);
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement partenaires &amp; financements...
      </div>
    );
  }

  if (!data) return null;

  const isPartnerPortal = data.ngoRole === 'NGO_PARTNER';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab('partners')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'partners'
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300'
            }`}
          >
            Partenaires ({data.partners.length})
          </button>
          {!isPartnerPortal && (
            <>
              <button
                type="button"
                onClick={() => setTab('grants')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'grants'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300'
                }`}
              >
                Pipeline Subventions ({data.grantPipeline.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('donors_campaigns')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'donors_campaigns'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300'
                }`}
              >
                Bailleurs &amp; Campagnes Dons
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="p-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300"
          aria-label="Actualiser"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* TAB 1: PARTNERS & 5-AXIS CAPACITY */}
      {tab === 'partners' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.partners.length === 0 ? (
            <div className="col-span-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center space-y-2">
              <Handshake className="w-8 h-8 text-gray-400 mx-auto" />
              <div className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                Aucun partenaire enregistré
              </div>
            </div>
          ) : (
            data.partners.map((prt) => (
              <div
                key={prt.id}
                className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-blue-600 dark:text-blue-400 font-semibold">
                      {prt.acronym} · {prt.conventionRef}
                    </div>
                    <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">{prt.name}</h3>
                    <div className="text-gray-500 font-mono">
                      {prt.region} · {prt.contactName}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono tabular-nums font-bold text-base text-gray-900 dark:text-gray-100">
                      {prt.overallCapacityScore}%
                    </div>
                    <div
                      className={
                        prt.status === 'SOUS_SURVEILLANCE'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      }
                    >
                      {prt.status.replace(/_/g, ' ')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-gray-950 font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] text-gray-500">Alloué</div>
                    <div className="font-semibold">{formatMoney(prt.budgetAllocatedFcfa)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-gray-500">Décaissé</div>
                    <div className="font-semibold">{formatMoney(prt.disbursedFcfa)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-gray-500">Rapports</div>
                    <div className="font-semibold">
                      {prt.reportsSubmitted}/{prt.reportsExpected} · {formatDateFr(prt.nextDeadlineDate)}
                    </div>
                  </div>
                </div>

                {/* 5-axis capacity */}
                <div className="grid grid-cols-5 gap-1.5 text-center font-mono">
                  {[
                    { k: 'Gouv', v: prt.capacityScores.gouvernance },
                    { k: 'Fin', v: prt.capacityScores.finance },
                    { k: 'S&E', v: prt.capacityScores.suiviEvaluation },
                    { k: 'PSEA', v: prt.capacityScores.sauvegardePsea },
                    { k: 'Log', v: prt.capacityScores.logistique },
                  ].map((ax) => (
                    <div
                      key={ax.k}
                      className="rounded border border-gray-200 dark:border-gray-800 py-1.5 bg-white dark:bg-gray-950"
                    >
                      <div className="text-[10px] text-gray-500">{ax.k}</div>
                      <div className="font-bold text-gray-900 dark:text-gray-100">{ax.v}/5</div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      void postJson(
                        `/v1/ngo/partners/${prt.id}/report`,
                        'POST',
                        {},
                        'Rapport partenaire déposé.',
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                  >
                    Déposer rapport convention
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: GRANT PIPELINE (KANBAN + LIST) */}
      {tab === 'grants' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void postJson(
                  '/v1/ngo/grants',
                  'POST',
                  {
                    title: gTitle.trim(),
                    donorName: gDonor.trim(),
                    amountEstimated: Number(gAmount),
                    currency: gCurrency,
                  },
                  'Opportunité ajoutée.',
                );
                setGTitle('');
                setGDonor('');
              }}
              className="flex flex-wrap gap-2 text-xs flex-1"
            >
              <input
                type="text"
                required
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
                placeholder="Appel à projets..."
                className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
              <input
                type="text"
                required
                value={gDonor}
                onChange={(e) => setGDonor(e.target.value)}
                placeholder="Bailleur pressenti"
                className="w-40 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
              <input
                type="number"
                required
                value={gAmount}
                onChange={(e) => setGAmount(e.target.value)}
                className="w-28 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
              />
              <select
                value={gCurrency}
                onChange={(e) => setGCurrency(e.target.value as NgoCurrency)}
                className="px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
              >
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="FCFA">FCFA</option>
              </select>
              <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                + Opportunité
              </button>
            </form>

            <div className="flex rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setGrantView('kanban')}
                className={`px-3 py-1.5 flex items-center gap-1 font-semibold ${
                  grantView === 'kanban'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Kanban
              </button>
              <button
                type="button"
                onClick={() => setGrantView('list')}
                className={`px-3 py-1.5 flex items-center gap-1 font-semibold ${
                  grantView === 'list'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300'
                }`}
              >
                <List className="w-3.5 h-3.5" /> Liste
              </button>
            </div>
          </div>

          {grantView === 'kanban' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {GRANT_STAGES.map((st) => {
                const items = data.grantPipeline.filter((g) => g.stage === st.id);
                return (
                  <div
                    key={st.id}
                    className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-gray-900 dark:text-gray-100">
                      <span>{st.label}</span>
                      <span className="font-mono text-gray-500">{items.length}</span>
                    </div>
                    <div className="space-y-2.5">
                      {items.map((g) => (
                        <div
                          key={g.id}
                          className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-2 text-xs"
                        >
                          <div className="font-semibold text-gray-900 dark:text-gray-100">{g.title}</div>
                          <div className="text-gray-500 font-mono">
                            {g.donorName} · {formatMoney(g.amountEstimated, g.currency)} · {g.probabilityPct}%
                          </div>
                          <select
                            value={g.stage}
                            onChange={(e) =>
                              void postJson(
                                `/v1/ngo/grants/${g.id}`,
                                'PATCH',
                                { stage: e.target.value },
                                'Étape mise à jour.',
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-[11px]"
                          >
                            {GRANT_STAGES.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                            <option value="REFUSE">Refusé</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.grantPipeline.map((g) => (
                <div key={g.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">{g.title}</div>
                    <div className="text-gray-500 font-mono">
                      {g.donorName} · {formatDateFr(g.deadlineDate)} · {g.stage} · {g.probabilityPct}%
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold">
                    {formatMoney(g.amountEstimated, g.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DONORS & PUBLIC CAMPAIGNS */}
      {tab === 'donors_campaigns' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Répertoire des bailleurs ({data.donors.length})</span>
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.donors.map((d) => (
                <div key={d.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                      {d.shortCode} · {d.name}
                    </div>
                    <div className="text-gray-500 font-mono">
                      {d.donorType} · {d.country} · {d.contactName}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold">
                    {formatMoney(d.totalCommittedFcfa)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Campagnes publiques Wave / OM ({data.donationCampaigns.length})</span>
              </h3>
              <a
                href="/#/dons"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1"
              >
                <span>Page dons</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.donationCampaigns.map((c) => {
                const pct = Math.min(100, Math.round((c.raisedFcfa / Math.max(1, c.goalFcfa)) * 100));
                return (
                  <div key={c.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900 dark:text-gray-100">{c.title}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(`${window.location.origin}/#/dons`);
                          setNotice('Lien /#/dons copié.');
                        }}
                        className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" /> Lien
                      </button>
                    </div>
                    <div className="text-gray-500 font-mono tabular-nums">
                      {formatMoney(c.raisedFcfa)} / {formatMoney(c.goalFcfa)} ({pct}%) · {c.donorsCount} donateurs
                    </div>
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
