import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, RefreshCw } from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';

export interface SuperadminDbStatus {
  configured: boolean;
  connected: boolean;
  migrationsApplied: boolean;
  persistenceMode: 'postgresql' | 'supabase-rest' | 'local-snapshot';
  tablesDetected: number;
  lastSyncAt: string | null;
  lastError: string | null;
  pgError?: string | null;
  restError?: string | null;
  pgEndpoint?: string | null;
  pgVarName?: string | null;
  isDirectSupabaseHost?: boolean;
  serviceKeyFormat?: string;
  serviceKeyVarName?: string | null;
  supabaseAuthConfigured?: boolean;
  supabaseAdminConfigured?: boolean;
}

function formatSyncDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export const SupabaseSyncBanner: React.FC = () => {
  const [dbStatus, setDbStatus] = useState<SuperadminDbStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/saas/superadmin/overview', {
        headers: buildAuthHeaders('superadmin', false),
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        database?: SuperadminDbStatus;
      } | null;
      if (data?.database) {
        setDbStatus(data.database);
      }
    } catch {
      // silent fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleSyncDatabase() {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/saas/superadmin/sync-database', {
        method: 'POST',
        headers: buildAuthHeaders('superadmin', true),
        credentials: 'include',
      });
      const payload = (await res.json().catch(() => ({}))) as {
        database?: SuperadminDbStatus;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          type: 'err',
          text:
            res.status === 401
              ? 'Session expirée suite au redémarrage du serveur. Cliquez sur « Déconnexion » puis reconnectez-vous.'
              : payload.error || 'Échec de la synchronisation avec Supabase.',
        });
        return;
      }
      if (payload.database) {
        setDbStatus(payload.database);
        if (payload.database.connected) {
          setFeedback({
            type: 'ok',
            text: `Synchronisation Supabase réussie (${payload.database.tablesDetected} table(s) détectée(s), mode ${payload.database.persistenceMode}).`,
          });
        } else {
          setFeedback({
            type: 'err',
            text: payload.database.lastError
              ? `Connexion Supabase impossible : ${payload.database.lastError}`
              : 'Connexion Supabase impossible : vérifiez DATABASE_URL et SUPABASE_SERVICE_ROLE_KEY.',
          });
        }
      }
    } catch {
      setFeedback({
        type: 'err',
        text: 'Erreur réseau lors de la synchronisation Supabase.',
      });
    } finally {
      setSyncing(false);
    }
  }

  if (loading && !dbStatus) {
    return null;
  }

  const connected = Boolean(dbStatus?.connected);

  return (
    <div
      className={`p-3.5 sm:p-4 rounded-xl border space-y-2 ${
        connected
          ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
          : 'border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs">
          {connected ? (
            <Database className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">
              {connected
                ? `Enregistrement en temps réel actif vers Supabase (${dbStatus?.persistenceMode === 'postgresql' ? 'PostgreSQL direct' : 'API Supabase REST'})`
                : 'Base de données Supabase non connectée (sauvegarde locale uniquement)'}
            </p>
            <p className="opacity-90 leading-relaxed">
              {connected ? (
                <>
                  Chaque création, modification ou suppression est enregistrée automatiquement en temps réel sans action manuelle · {dbStatus?.tablesDetected ?? 0} table(s) synchronisée(s)
                  {dbStatus?.lastSyncAt ? ` · Dernière écriture : ${formatSyncDate(dbStatus.lastSyncAt)}` : ''}
                </>
              ) : (
                <>
                  Les nouveaux comptes et organisations sont enregistrés localement sur le serveur, mais
                  n’apparaissent pas encore dans Supabase. Vérifiez{' '}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 font-mono text-[11px]">
                    DATABASE_URL
                  </code>{' '}
                  (URL Transaction Pooler <code className="font-mono text-[11px]">*.pooler.supabase.com:6543</code>) et{' '}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 font-mono text-[11px]">
                    SUPABASE_SERVICE_ROLE_KEY
                  </code>{' '}
                  (clé <code className="font-mono text-[11px]">service_role</code> /{' '}
                  <code className="font-mono text-[11px]">sb_secret_...</code>).
                  {dbStatus?.pgEndpoint ? (
                    <span className="block mt-1 font-mono text-[11px] opacity-85">
                      Hôte PostgreSQL actif ({dbStatus.pgVarName || 'DATABASE_URL'}) : {dbStatus.pgEndpoint}
                      {dbStatus.isDirectSupabaseHost
                        ? ' (hôte direct IPv6 — préférez le Pooler port 6543)'
                        : ''}
                    </span>
                  ) : null}
                  {dbStatus?.serviceKeyFormat &&
                  dbStatus.serviceKeyFormat !== 'jwt' &&
                  dbStatus.serviceKeyFormat !== 'sb_secret' ? (
                    <span className="block mt-0.5 font-mono text-[11px] opacity-85">
                      Clé {dbStatus.serviceKeyVarName || 'SUPABASE_SERVICE_ROLE_KEY'} détectée comme :{' '}
                      {dbStatus.serviceKeyFormat} (attendu : eyJ... ou sb_secret_...)
                    </span>
                  ) : null}
                  {dbStatus?.lastError ? (
                    <span className="block mt-0.5 font-mono text-[11px] opacity-80">
                      Diagnostic : {dbStatus.lastError}
                    </span>
                  ) : null}
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSyncDatabase()}
          disabled={syncing}
          className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition touch-manipulation disabled:opacity-50 ${
            connected
              ? 'bg-white dark:bg-gray-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/60'
              : 'bg-amber-600 hover:bg-amber-700 text-white'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing
            ? 'Synchronisation...'
            : connected
              ? 'Forcer une resynchronisation'
              : 'Synchroniser vers Supabase'}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-2.5 rounded-lg text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-100'
              : 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
};
