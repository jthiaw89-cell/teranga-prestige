import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AuthSessionSummary, NgoOverviewPayload } from '../../types';
import { buildAuthHeaders } from '../../lib/authHeaders';
import {
  exportCsvRows,
  exportDonorReportPdf,
  formatDateFr,
  formatMoney,
  PROJECT_STATUS_META,
} from './ngoUtils';

interface Props {
  session: AuthSessionSummary;
}

export const NgoDonorAuditorPortal: React.FC<Props> = ({ session }) => {
  const [data, setData] = useState<NgoOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [auditProjectFilter, setAuditProjectFilter] = useState<string>('ALL');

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
        setError(payload.error || 'Chargement portail impossible.');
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

  async function handleExportAuditDossier() {
    if (!data) return;
    const qs = auditProjectFilter !== 'ALL' ? `?projectId=${encodeURIComponent(auditProjectFilter)}` : '';
    const res = await fetch(`/v1/ngo/audit-dossier${qs}`, {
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
        supportingDocName?: string;
      }>;
    };
    exportCsvRows(
      `Dossier_Audit_ONG_${auditProjectFilter}`,
      ['Référence', 'Date', 'Libellé', 'Montant FCFA', 'Statut', 'Pièce manquante', 'Justificatif'],
      dossier.expenses.map((e) => [
        e.reference,
        formatDateFr(e.date),
        e.label,
        Math.round(e.amountFcfa),
        e.status,
        e.missingSupportingDoc ? 'OUI' : 'NON',
        e.supportingDocName || '',
      ]),
    );
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Chargement du portail...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center space-y-3">
        <FolderKanban className="w-8 h-8 text-gray-400 mx-auto" />
        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {error || 'Portail indisponible'}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const isAuditor = data.ngoRole === 'NGO_AUDITOR';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isAuditor ? (
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          ) : (
            <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          )}
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
              {isAuditor ? 'Dossier d’Audit & Conformité (Lecture Seule)' : 'Portail Bailleur (Lecture Seule)'}
            </h2>
            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
              {data.donors.map((d) => d.name).join(' · ') || session.organizationName} · {data.projects.length} projet(s)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isAuditor && (
            <button
              type="button"
              onClick={() => void handleExportAuditDossier()}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exporter dossier d’audit</span>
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
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
          <div className="text-xs text-gray-500 dark:text-gray-400">Projets autorisés</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
            {data.projects.length}
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
          <div className="text-xs text-gray-500 dark:text-gray-400">Budget total engagé</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
            {formatMoney(data.stats.totalBudgetFcfa)}
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
          <div className="text-xs text-gray-500 dark:text-gray-400">Consommation budgétaire</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {data.stats.budgetExecutionPct}%
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {isAuditor ? 'Pièces manquantes' : 'Rapports partagés'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-gray-900 dark:text-gray-100">
            {isAuditor ? data.stats.missingSupportingDocsCount : data.generatedReports.length}
          </div>
        </div>
      </div>

      {/* Assigned Projects */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Projets & Avancement
          </h3>
          {isAuditor && (
            <select
              value={auditProjectFilter}
              onChange={(e) => setAuditProjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs"
            >
              <option value="ALL">Tous les projets</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {data.projects.map((p) => {
            const st = PROJECT_STATUS_META[p.status];
            return (
              <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                    <span className="font-mono text-xs text-blue-600 dark:text-blue-400">{p.code}</span>
                    <span className="truncate">{p.title}</span>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                    {p.conventionNumber} · {formatDateFr(p.startDate)} → {formatDateFr(p.endDate)} · {p.interventionZone}
                  </div>
                </div>
                <div className="flex items-center gap-5 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                      {formatMoney(p.totalBudgetAmount, p.currency)}
                    </div>
                    <div className={`text-[11px] font-semibold ${st.textClass}`}>
                      {st.label} · {p.progressPct}%
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Shared Donor Reports */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Rapports Bailleurs ({data.generatedReports.length})
          </h3>
        </div>
        {data.generatedReports.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <FileText className="w-7 h-7 text-gray-400 mx-auto" />
            <div className="text-xs font-semibold text-gray-600 dark:text-gray-400">
              Aucun rapport partagé
            </div>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {data.generatedReports.map((rep) => {
              const prj = data.projects.find((p) => p.id === rep.projectId);
              const dnr = data.donors.find((d) => d.id === rep.donorId);
              return (
                <div key={rep.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {prj?.code || rep.projectId} · {rep.reportType} · {rep.periodLabel}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                      {dnr?.name || rep.donorId} · Budget {formatMoney(rep.totalBudgetConverted, rep.currency)} · Dépensé {formatMoney(rep.totalSpentConverted, rep.currency)} · {formatDateFr(rep.generatedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      exportDonorReportPdf({
                        report: rep,
                        project: prj,
                        donorName: dnr?.name || 'Bailleur',
                        budgetLines: data.budgetLines.filter((b) => b.projectId === rep.projectId),
                        indicators: data.indicators.filter((i) => i.projectId === rep.projectId),
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Auditor-only: Supporting docs & audit trail */}
      {isAuditor && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Pièces justificatives & Dépenses
              </h3>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-80 overflow-y-auto">
              {data.expenses
                .filter((e) => auditProjectFilter === 'ALL' || e.projectId === auditProjectFilter)
                .map((e) => (
                  <div key={e.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {e.reference} · {e.label}
                      </div>
                      <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                        {formatDateFr(e.date)} · {e.status} ·{' '}
                        {e.missingSupportingDoc ? 'Pièce manquante' : e.supportingDocName || 'Justifié'}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-gray-900 dark:text-gray-100 shrink-0">
                      {formatMoney(e.amountFcfa)}
                    </span>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Journal d’audit immuable ({data.auditTrail.length})
              </h3>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-80 overflow-y-auto">
              {data.auditTrail.map((log) => (
                <div key={log.id} className="p-3.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-gray-900 dark:text-gray-100">
                    <span>{log.action}</span>
                    <span className="font-mono text-[11px] text-gray-500">{formatDateFr(log.timestamp)}</span>
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">
                    {log.actorName} · {log.details}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
