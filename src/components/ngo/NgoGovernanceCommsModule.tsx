import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FileSpreadsheet,
  Gavel,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AuthSessionSummary, NgoComplaint, NgoOverviewPayload, NgoRiskIncident } from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import { exportCsvRows, formatDateFr } from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
}

type GovTab = 'board_policies' | 'complaints' | 'risks' | 'lessons';

export const NgoGovernanceCommsModule: React.FC<Props> = ({ session }) => {
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<GovTab>('board_policies');

  // Meeting Form
  const [bmTitle, setBmTitle] = useState('');
  const [bmDate, setBmDate] = useState(new Date().toISOString().slice(0, 10));
  const [bmResTitle, setBmResTitle] = useState('');

  // Complaint Form
  const [cmpCategory, setCmpCategory] = useState<NgoComplaint['category']>('QUALITE_AIDE');
  const [cmpSeverity, setCmpSeverity] = useState<NgoComplaint['severity']>('MODERE');
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpDescription, setCmpDescription] = useState('');
  const [cmpAnonymous, setCmpAnonymous] = useState(true);

  // Risk Form
  const [rKind, setRKind] = useState<NgoRiskIncident['kind']>('RISQUE');
  const [rZone, setRZone] = useState('Matam');
  const [rTitle, setRTitle] = useState('');
  const [rMitigation, setRMitigation] = useState('');

  // Lesson Form
  const [lProjectId, setLProjectId] = useState('');
  const [lTitle, setLTitle] = useState('');
  const [lWorked, setLWorked] = useState('');
  const [lRec, setLRec] = useState('');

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
      const typed = payload as NgoOverviewPayload;
      setData(typed);
      if (typed.projects[0]) setLProjectId((p) => p || typed.projects[0].id);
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
      return false;
    }
    setData(payload as NgoOverviewPayload);
    setNotice(msg);
    return true;
  }

  async function handleExportAudit() {
    const res = await fetch('/v1/ngo/audit-dossier', {
      headers: buildAuthHeaders(session.space, false),
      credentials: 'include',
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      setError(err.error || 'Export audit refusé.');
      return;
    }
    const dossier = (await res.json()) as {
      expenses: Array<{
        reference: string;
        date: string;
        label: string;
        amountFcfa: number;
        status: string;
        missingSupportingDoc: boolean;
      }>;
    };
    exportCsvRows(
      'Dossier_Audit_Complet_ONG',
      ['Référence', 'Date', 'Libellé', 'Montant FCFA', 'Statut', 'Pièce manquante'],
      dossier.expenses.map((e) => [
        e.reference,
        formatDateFr(e.date),
        e.label,
        Math.round(e.amountFcfa),
        e.status,
        e.missingSupportingDoc ? 'OUI' : 'NON',
      ]),
    );
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement gouvernance &amp; conformité...
      </div>
    );
  }

  if (!data) return null;

  const canHandleComplaints =
    data.ngoRole === 'NGO_COUNTRY_DIRECTOR' || data.ngoRole === 'NGO_AUDITOR' || !data.ngoRole;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'board_policies', label: 'Conseil & Politiques' },
              { id: 'complaints', label: `Plaintes confidentielles (${data.complaints.length})` },
              { id: 'risks', label: `Risques & Sécurité (${data.riskIncidents.length})` },
              { id: 'lessons', label: `Leçons apprises (${data.lessonsLearned.length})` },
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
        <div className="flex items-center gap-2">
          {canHandleComplaints && (
            <button
              type="button"
              onClick={() => void handleExportAudit()}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Audit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            className="p-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300"
            aria-label="Actualiser"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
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

      {/* TAB 1: BOARD MEETINGS & POLICIES */}
      {tab === 'board_policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Gavel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Réunions CA / AG &amp; Votes ({data.boardMeetings.length})</span>
            </h3>
            {!data.isReadOnlyExternal && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postJson(
                    '/v1/ngo/board-meetings',
                    'POST',
                    { title: bmTitle.trim(), date: bmDate, resolutionTitle: bmResTitle.trim() },
                    'Réunion convoquée.',
                  );
                  if (ok) {
                    setBmTitle('');
                    setBmResTitle('');
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={bmTitle}
                  onChange={(e) => setBmTitle(e.target.value)}
                  placeholder="Titre réunion CA / AG"
                  className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <input
                  type="date"
                  required
                  value={bmDate}
                  onChange={(e) => setBmDate(e.target.value)}
                  className="sm:col-span-3 px-2 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                />
                <input
                  type="text"
                  value={bmResTitle}
                  onChange={(e) => setBmResTitle(e.target.value)}
                  placeholder="Résolution"
                  className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
                <button type="submit" className="sm:col-span-1 px-2.5 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                  +
                </button>
              </form>
            )}
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs space-y-3">
              {data.boardMeetings.map((bm) => (
                <div key={bm.id} className="pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-900 dark:text-gray-100">{bm.title}</span>
                    <span className="font-mono text-gray-500">
                      {formatDateFr(bm.date)} · {bm.status}
                    </span>
                  </div>
                  {bm.resolutions.map((res) => {
                    const voted = res.votedByUserIds.includes(session.userId);
                    return (
                      <div
                        key={res.id}
                        className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-950 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-medium text-gray-900 dark:text-gray-100">{res.title}</div>
                          <div className="font-mono text-[11px] text-gray-500">
                            Pour {res.votesFor} · Contre {res.votesAgainst} · Abst {res.votesAbstain} · {res.status}
                          </div>
                        </div>
                        {!voted && !data.isReadOnlyExternal && (
                          <div className="flex gap-1">
                            {(
                              [
                                { v: 'FOR', l: 'Pour' },
                                { v: 'AGAINST', l: 'Contre' },
                                { v: 'ABSTAIN', l: 'Abst' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.v}
                                type="button"
                                onClick={() =>
                                  void postJson(
                                    `/v1/ngo/board-meetings/${bm.id}/vote`,
                                    'POST',
                                    { resolutionId: res.id, vote: opt.v },
                                    'Vote enregistré.',
                                  )
                                }
                                className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold hover:bg-white dark:hover:bg-gray-900"
                              >
                                {opt.l}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Politiques &amp; Chartes à signer ({data.policies.length})</span>
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {data.policies.map((pol) => {
                const signed = pol.signedByUserIds.some((s) => s.userId === session.userId);
                return (
                  <div key={pol.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-gray-900 dark:text-gray-100">
                        {pol.code} · {pol.title}
                      </div>
                      <div className="text-gray-500 font-mono">
                        v{pol.version} · {formatDateFr(pol.effectiveDate)} · {pol.signedByUserIds.length} signature(s)
                      </div>
                    </div>
                    {signed ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Signée</span>
                    ) : (
                      !data.isReadOnlyExternal && (
                        <button
                          type="button"
                          onClick={() =>
                            void postJson(
                              `/v1/ngo/policies/${pol.id}/sign`,
                              'POST',
                              {},
                              'Politique signée électroniquement.',
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                        >
                          Signer
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CONFIDENTIAL COMPLAINTS */}
      {tab === 'complaints' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {!data.isReadOnlyExternal && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson(
                  '/v1/ngo/complaints',
                  'POST',
                  {
                    category: cmpCategory,
                    severity: cmpSeverity,
                    subject: cmpSubject.trim(),
                    description: cmpDescription.trim(),
                    isAnonymous: cmpAnonymous,
                  },
                  'Signalement enregistré.',
                );
                if (ok) {
                  setCmpSubject('');
                  setCmpDescription('');
                }
              }}
              className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3 text-xs h-fit"
            >
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Déposer un signalement confidentiel</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={cmpCategory}
                  onChange={(e) => setCmpCategory(e.target.value as NgoComplaint['category'])}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="QUALITE_AIDE">Qualité aide</option>
                  <option value="PSEA_EXPLOITATION">PSEA / Sauvegarde</option>
                  <option value="FRAUDE_CORRUPTION">Fraude / Corruption</option>
                  <option value="HARCELEMENT">Harcèlement</option>
                  <option value="SECURITE">Sécurité</option>
                </select>
                <select
                  value={cmpSeverity}
                  onChange={(e) => setCmpSeverity(e.target.value as NgoComplaint['severity'])}
                  className="px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="MODERE">Modéré</option>
                  <option value="ELEVEE">Élevée</option>
                  <option value="CRITIQUE">Critique</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={cmpSubject}
                onChange={(e) => setCmpSubject(e.target.value)}
                placeholder="Objet du signalement *"
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <textarea
                required
                rows={3}
                value={cmpDescription}
                onChange={(e) => setCmpDescription(e.target.value)}
                placeholder="Description factuelle..."
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={cmpAnonymous}
                  onChange={(e) => setCmpAnonymous(e.target.checked)}
                />
                <span>Signalement anonyme</span>
              </label>
              <button type="submit" className="w-full py-2 rounded-lg bg-blue-600 text-white font-semibold">
                Transmettre aux référents
              </button>
            </form>
          )}

          <div className="lg:col-span-7 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Dossiers confidentiels ({data.complaints.length})
            </h3>
            {data.complaints.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">Aucun dossier visible</div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {data.complaints.map((c) => (
                  <div key={c.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900 dark:text-gray-100">
                        {c.reference} · {c.subject}
                      </span>
                      <span className="font-mono text-rose-600 dark:text-rose-400 font-semibold">
                        {c.severity} · {c.status}
                      </span>
                    </div>
                    <div className="text-gray-600 dark:text-gray-400">{c.description}</div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-gray-500">
                      <span>
                        {c.reporterLabel} · {formatDateFr(c.createdAt)}
                      </span>
                      {canHandleComplaints && c.status !== 'CLOTUREE' && (
                        <button
                          type="button"
                          onClick={() =>
                            void postJson(
                              `/v1/ngo/complaints/${c.id}`,
                              'PATCH',
                              { status: 'TRAITEE', resolutionSummary: 'Enquête clôturée' },
                              'Plainte mise à jour.',
                            )
                          }
                          className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold text-gray-700 dark:text-gray-200"
                        >
                          Marquer traitée
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: RISKS & SECURITY INCIDENTS */}
      {tab === 'risks' && (
        <div className="space-y-4">
          {!data.isReadOnlyExternal && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson(
                  '/v1/ngo/risks',
                  'POST',
                  { kind: rKind, zone: rZone.trim(), title: rTitle.trim(), mitigationPlan: rMitigation.trim() },
                  'Risque / incident enregistré.',
                );
                if (ok) {
                  setRTitle('');
                  setRMitigation('');
                }
              }}
              className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
            >
              <select
                value={rKind}
                onChange={(e) => setRKind(e.target.value as NgoRiskIncident['kind'])}
                className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              >
                <option value="RISQUE">Risque</option>
                <option value="INCIDENT_SECURITE">Incident sécurité</option>
              </select>
              <input
                type="text"
                required
                value={rZone}
                onChange={(e) => setRZone(e.target.value)}
                placeholder="Zone"
                className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="text"
                required
                value={rTitle}
                onChange={(e) => setRTitle(e.target.value)}
                placeholder="Intitulé risque / incident"
                className="sm:col-span-4 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="text"
                value={rMitigation}
                onChange={(e) => setRMitigation(e.target.value)}
                placeholder="Plan de mitigation"
                className="sm:col-span-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <button type="submit" className="sm:col-span-1 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                +
              </button>
            </form>
          )}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 text-xs">
            {data.riskIncidents.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      {r.reference} · {r.title}
                    </span>
                  </div>
                  <div className="text-gray-500 font-mono">
                    {r.zone} · {formatDateFr(r.occurredOrIdentifiedAt)} · {r.mitigationPlan} · {r.status}
                  </div>
                </div>
                {!data.isReadOnlyExternal && r.status === 'OUVERT' && (
                  <button
                    type="button"
                    onClick={() =>
                      void postJson(`/v1/ngo/risks/${r.id}`, 'PATCH', { status: 'SOUS_CONTROLE' }, 'Mis sous contrôle.')
                    }
                    className="px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700 font-semibold"
                  >
                    Sous contrôle
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: LESSONS LEARNED */}
      {tab === 'lessons' && (
        <div className="space-y-4">
          {!data.isReadOnlyExternal && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson(
                  '/v1/ngo/lessons',
                  'POST',
                  {
                    projectId: lProjectId,
                    title: lTitle.trim(),
                    whatWorked: lWorked.trim(),
                    recommendation: lRec.trim(),
                  },
                  'Fiche capitalisation ajoutée.',
                );
                if (ok) {
                  setLTitle('');
                  setLWorked('');
                  setLRec('');
                }
              }}
              className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
            >
              <select
                value={lProjectId}
                onChange={(e) => setLProjectId(e.target.value)}
                className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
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
                value={lTitle}
                onChange={(e) => setLTitle(e.target.value)}
                placeholder="Titre leçon apprise"
                className="sm:col-span-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="text"
                required
                value={lWorked}
                onChange={(e) => setLWorked(e.target.value)}
                placeholder="Ce qui a fonctionné"
                className="sm:col-span-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="text"
                value={lRec}
                onChange={(e) => setLRec(e.target.value)}
                placeholder="Recommandation"
                className="sm:col-span-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <button type="submit" className="sm:col-span-1 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                +
              </button>
            </form>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.lessonsLearned.map((l) => (
              <div
                key={l.id}
                className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between font-mono text-blue-600 dark:text-blue-400">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <BookOpen className="w-3.5 h-3.5" /> {l.projectCode} · {l.sector}
                  </span>
                  <span className="text-gray-500">{formatDateFr(l.createdAt)}</span>
                </div>
                <div className="text-sm font-bold text-gray-900 dark:text-gray-100">{l.title}</div>
                <div className="text-gray-700 dark:text-gray-300">{l.whatWorked}</div>
                {l.recommendation && (
                  <div className="text-gray-500 dark:text-gray-400 font-medium">
                    Recommandation : {l.recommendation}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
