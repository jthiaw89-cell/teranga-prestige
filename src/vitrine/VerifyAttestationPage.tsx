import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  Printer,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { VerifiableQrCode } from '../components/ui/VerifiableQrCode';

interface AttestationVerificationPayload {
  valid: boolean;
  kind?: 'FORMATION_SESSION' | 'PARCOURS_APPRENANT' | 'ATTESTATION_RH';
  code?: string;
  reference?: string;
  title?: string;
  category?: string;
  organizationName?: string;
  recipientName?: string;
  recipientDepartment?: string;
  instructorName?: string;
  durationHours?: number;
  modality?: string;
  mention?: string;
  signedAt?: string;
  issuedAt?: string;
  error?: string;
}

const MODALITY_LABELS: Record<string, string> = {
  EN_LIGNE: 'En ligne',
  HYBRIDE: 'Hybride',
  PRESENTIEL: 'Présentiel',
};

const KIND_LABELS: Record<string, string> = {
  FORMATION_SESSION: 'Attestation officielle de session de formation',
  PARCOURS_APPRENANT: 'Attestation de réussite & certification',
  ATTESTATION_RH: 'Attestation administrative officielle RH',
};

function formatDateDisplay(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const VerifyAttestationPage: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [inputCode, setInputCode] = useState(routeCode || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AttestationVerificationPayload | null>(null);

  const runVerification = useCallback(async (targetCode: string) => {
    const cleaned = targetCode.trim();
    if (!cleaned) {
      setResult(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/public/attestations/verify/${encodeURIComponent(cleaned)}`,
      );
      const data = (await res.json()) as AttestationVerificationPayload;
      setResult(data);
    } catch {
      setResult({
        valid: false,
        error: 'Impossible de joindre le registre de vérification pour le moment.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (routeCode) {
      setInputCode(routeCode);
      void runVerification(routeCode);
    } else {
      setResult(null);
    }
  }, [routeCode, runVerification]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = inputCode.trim();
    if (!cleaned) return;
    navigate(`/verifier-attestation/${encodeURIComponent(cleaned)}`);
  }

  return (
    <div className="bg-[#FAF7F2] min-h-[75vh] py-12 lg:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="no-print">
          <Link
            to="/formation"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#0B1F3A] hover:text-[#0F9D73] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour au catalogue Formation
          </Link>
        </div>

        {/* En-tête & formulaire de recherche */}
        <section className="rounded-3xl bg-[#0B1F3A] text-white p-6 sm:p-10 space-y-5 shadow-xl">
          <div className="flex items-center gap-2.5 text-xs font-mono font-semibold uppercase tracking-widest text-[#6ee7b7]">
            <QrCode className="w-4 h-4" />
            Registre public d’authenticité Teranex
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-balance">
            Vérifier une attestation officielle
          </h1>

          <p className="text-base text-slate-200 leading-[1.6] max-w-2xl">
            Scannez le QR code figurant sur le document ou saisissez sa référence (ex.{' '}
            <span className="font-mono text-[#F5C15C]">ATT-TRN-2026-0141</span>) pour contrôler son authenticité en direct.
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 pt-1 no-print">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="Ex : ATT-TRN-2026-0141 ou CERT-TPD-2026-8412"
                aria-label="Référence de l’attestation"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-white text-[#0B1F3A] font-mono text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F9D73]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !inputCode.trim()}
              className="px-6 py-3 rounded-xl bg-[#0F9D73] hover:bg-[#0c8561] disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition"
            >
              {loading ? 'Vérification...' : 'Vérifier la référence'}
            </button>
          </form>
        </section>

        {/* Résultat de vérification */}
        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Consultation du registre horodaté en cours...
          </div>
        )}

        {!loading && result && result.valid && result.code && (
          <section className="rounded-3xl border-2 border-[#0F9D73]/40 bg-white p-6 sm:p-10 space-y-6 shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#0F9D73]">
                  <ShieldCheck className="w-5 h-5" />
                  Document authentifié et enregistré
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
                  {result.recipientName}
                </h2>
                <p className="text-sm text-slate-600">
                  {KIND_LABELS[result.kind || 'FORMATION_SESSION']}
                  {result.recipientDepartment ? ` · ${result.recipientDepartment}` : ''}
                </p>
              </div>

              <VerifiableQrCode code={result.code} size={104} />
            </div>

            <div className="rounded-2xl bg-[#FAF7F2] border border-slate-200/80 p-5 space-y-2">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
                Intitulé validé
              </div>
              <div className="font-display text-lg sm:text-xl font-bold text-[#0B1F3A]">
                {result.title}
              </div>
              {result.mention && (
                <div className="text-sm font-semibold text-[#0F9D73] flex items-center gap-1.5 pt-0.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{result.mention}</span>
                </div>
              )}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-sm">
              <div className="space-y-1">
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-[#0F9D73]" />
                  Référence vérifiable
                </dt>
                <dd className="font-mono font-bold text-[#0B1F3A] tabular-nums">{result.code}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#D68910]" />
                  Organisme émetteur
                </dt>
                <dd className="font-semibold text-[#0B1F3A]">{result.organizationName}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#0B1F3A]" />
                  Formateur / Signataire
                </dt>
                <dd className="font-semibold text-[#0B1F3A]">{result.instructorName || '—'}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#0F9D73]" />
                  Date de délivrance
                </dt>
                <dd className="font-medium text-[#0B1F3A]">{formatDateDisplay(result.issuedAt)}</dd>
              </div>

              {result.signedAt && (
                <div className="space-y-1">
                  <dt className="text-xs font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0B1F3A]" />
                    Émargement horodaté
                  </dt>
                  <dd className="font-medium text-[#0B1F3A]">
                    {formatDateDisplay(result.signedAt)}
                  </dd>
                </div>
              )}

              {(result.durationHours || result.modality) && (
                <div className="space-y-1">
                  <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">
                    Volume &amp; Modalité
                  </dt>
                  <dd className="font-medium text-[#0B1F3A]">
                    {result.durationHours ? `${result.durationHours}h` : ''}
                    {result.durationHours && result.modality ? ' · ' : ''}
                    {result.modality ? MODALITY_LABELS[result.modality] || result.modality : ''}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="text-xs text-slate-500">
                Vérification en temps réel certifiée par le journal d’émargement Teranex.
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#14335e] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Printer className="w-4 h-4" />
                Imprimer ce justificatif
              </button>
            </div>
          </section>
        )}

        {!loading && result && !result.valid && (
          <section className="rounded-3xl border border-rose-200 bg-white p-6 sm:p-8 flex items-start gap-4 shadow-sm">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                Attestation non reconnue
              </h2>
              <p className="text-sm text-slate-600 leading-[1.6]">
                {result.error ||
                  'Aucune attestation authentifiée ne correspond à cette référence dans le registre actif.'}
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
