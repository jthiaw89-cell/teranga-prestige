import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import {
  downloadAttestationPdf,
  formatLongFrenchDate,
  type AttestationPdfPayload,
} from '../../lib/attestationPdf';
import { resolveActiveIssuerProfile } from '../../lib/commercialDocumentPdf';
import { buildAttestationVerifyUrl, VerifiableQrCode } from './VerifiableQrCode';

interface OfficialAttestationSheetProps {
  attestation: AttestationPdfPayload;
  onClose?: () => void;
  onNavigateVerify?: () => void;
}

export const OfficialAttestationSheet: React.FC<OfficialAttestationSheetProps> = ({
  attestation,
  onClose,
  onNavigateVerify,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const issuer = resolveActiveIssuerProfile();
  const verifyUrl = buildAttestationVerifyUrl(attestation.certificateNumber);
  const verifyPath = `/verifier-attestation/${encodeURIComponent(attestation.certificateNumber)}`;

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadAttestationPdf(attestation);
    } finally {
      setDownloading(false);
    }
  }

  function handleCopyLink() {
    navigator.clipboard?.writeText(verifyUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  }

  return (
    <div className="space-y-3">
      {/* Action bar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-lg">
            N° {attestation.certificateNumber}
          </span>
          <Link
            to={verifyPath}
            onClick={onNavigateVerify}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Vérifier en direct
          </Link>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Lien copié
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copier le lien QR
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D1E3D] hover:bg-[#152d59] text-white text-xs font-semibold disabled:opacity-60 transition"
          >
            <Download className="w-3.5 h-3.5 text-[#E2B963]" />
            {downloading ? 'Génération PDF…' : 'Télécharger l’attestation (PDF)'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimer
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l’aperçu de l’attestation"
              className="p-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 hover:text-gray-900 dark:hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Landscape Certificate Sheet faithful to TERANGA PRESTIGE official template */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white text-[#0B1E33] shadow-xl print:shadow-none print:border-0">
        <div className="grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
          {/* Left Panel + Accent Vertical Bar */}
          <div
            className="md:col-span-4 relative border-b-[6px] md:border-b-0 md:border-r-[8px] flex flex-col items-center justify-center p-6 sm:p-8 overflow-hidden"
            style={{ backgroundColor: issuer.headerColorHex, borderColor: issuer.accentColorHex }}
          >
            {/* Official Organization Logo */}
            <div className="relative z-10 flex flex-col items-center justify-center">
              {issuer.logoUrl && !logoError ? (
                <img
                  src={issuer.logoUrl}
                  alt={issuer.nomCommercial}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
                />
              ) : (
                <div className="text-center space-y-2 py-6">
                  <div
                    className="w-24 h-24 mx-auto rounded-full border-2 flex items-center justify-center font-editorial text-xl"
                    style={{ borderColor: issuer.accentColorHex, color: issuer.accentColorHex }}
                  >
                    {issuer.nomCommercial.slice(0, 2).toUpperCase()}
                  </div>
                  <div
                    className="font-editorial text-xl tracking-[0.15em] uppercase px-2"
                    style={{ color: issuer.accentColorHex }}
                  >
                    {issuer.nomCommercial}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom-left Golden Filigree Ornament */}
            <svg
              aria-hidden="true"
              viewBox="0 0 180 150"
              className="pointer-events-none absolute bottom-0 left-0 w-36 h-32 text-[#C89840]/85"
              fill="none"
            >
              <path
                d="M0 150 C35 145, 55 110, 42 86 C32 68, 12 78, 22 96 C30 110, 56 105, 68 82 C82 54, 62 32, 46 46 C36 55, 45 72, 58 66"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M12 150 C52 142, 92 126, 118 96 C132 80, 118 62, 102 72 C90 80, 98 98, 112 94"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <path
                d="M52 150 C88 148, 124 136, 146 118 C158 108, 146 94, 134 104 C126 111, 132 124, 142 121"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="84" cy="52" r="4" fill="currentColor" />
              <circle cx="132" cy="76" r="3.5" fill="currentColor" />
              <circle cx="158" cy="118" r="3" fill="currentColor" />
            </svg>
          </div>

          {/* Right White Certificate Panel */}
          <div className="md:col-span-8 relative bg-white px-6 sm:px-10 pt-6 pb-7 flex flex-col justify-between overflow-hidden">
            {/* Top-right Golden Filigree Ornament */}
            <svg
              aria-hidden="true"
              viewBox="0 0 180 150"
              className="pointer-events-none absolute top-0 right-0 w-36 h-32 text-[#C89840]/85"
              fill="none"
            >
              <path
                d="M180 0 C145 5, 125 40, 138 64 C148 82, 168 72, 158 54 C150 40, 124 45, 112 68 C98 96, 118 118, 134 104 C144 95, 135 78, 122 84"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M168 0 C128 8, 88 24, 62 54 C48 70, 62 88, 78 78 C90 70, 82 52, 68 56"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx="96" cy="96" r="3.8" fill="currentColor" />
              <circle cx="48" cy="70" r="3.2" fill="currentColor" />
            </svg>

            {/* Bottom-right Faint Baobab Watermark */}
            <svg
              aria-hidden="true"
              viewBox="0 0 220 220"
              className="pointer-events-none absolute bottom-0 right-4 w-52 h-52 text-[#D6C39A]/28"
              fill="currentColor"
            >
              <path d="M96 220 L102 125 L80 96 L94 94 L106 112 L114 88 L124 88 L122 114 L142 92 L152 96 L126 126 L132 220 Z" />
              <ellipse cx="112" cy="72" rx="48" ry="16" />
              <ellipse cx="76" cy="82" rx="30" ry="12" />
              <ellipse cx="150" cy="82" rx="30" ry="12" />
              <ellipse cx="112" cy="60" rx="34" ry="12" />
            </svg>

            {/* Centerpiece: Medal + ATTESTATION + Recipient + Narrative */}
            <div className="relative z-10 text-center space-y-3 pt-1">
              {/* Golden Rosette Medal */}
              <div className="flex justify-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 80 92"
                  className="w-16 h-[74px] drop-shadow-xs"
                >
                  <defs>
                    <linearGradient id="tpMedalGold" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#F5DE93" />
                      <stop offset="50%" stopColor="#D4A64A" />
                      <stop offset="100%" stopColor="#9E7324" />
                    </linearGradient>
                  </defs>
                  {/* Ribbons */}
                  <polygon points="27,54 39,54 22,88 30,78" fill="#E3BE66" />
                  <polygon points="39,54 45,54 33,82 27,76" fill="#B88832" />
                  <polygon points="41,54 53,54 58,88 50,78" fill="#D5AA4E" />
                  <polygon points="35,54 41,54 47,82 53,76" fill="#9D7122" />
                  {/* Outer scalloped starburst */}
                  <circle cx="40" cy="34" r="24" fill="#C6953D" />
                  <circle cx="40" cy="34" r="21" fill="url(#tpMedalGold)" />
                  <circle
                    cx="40"
                    cy="34"
                    r="16.5"
                    fill="none"
                    stroke="#8C621B"
                    strokeWidth="1.2"
                  />
                  <circle cx="40" cy="34" r="13.5" fill="#F2D784" opacity="0.65" />
                </svg>
              </div>

              <h2 className="font-editorial text-3xl sm:text-[38px] font-bold tracking-[0.08em] text-[#C89840] leading-none">
                ATTESTATION
              </h2>

              <div className="font-editorial text-base sm:text-lg font-bold text-slate-900 pt-1">
                Nous certifions que
              </div>

              <div className="font-editorial text-2xl sm:text-[28px] font-bold text-[#0B1E33] leading-tight">
                {attestation.recipientName}
              </div>

              {(attestation.recipientRoleOrDepartment || attestation.organizationName) && (
                <div className="text-xs italic text-slate-500">
                  {[attestation.recipientRoleOrDepartment, attestation.organizationName]
                    .filter(Boolean)
                    .join(' — ')}
                </div>
              )}

              <p className="font-editorial font-bold text-sm sm:text-[15.5px] leading-relaxed text-slate-900 max-w-lg mx-auto pt-1">
                a participé avec succès à la formation « {attestation.courseTitle} » de{' '}
                {issuer.nomCommercial}, en vue de renforcer ses capacités
                professionnelles ({attestation.durationHours} heures ·{' '}
                {attestation.modalityLabel}).
              </p>

              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Formateur référent : <span className="font-semibold">{attestation.instructorName}</span>
                {attestation.mention ? ` · ${attestation.mention}` : ''}
              </p>
            </div>

            {/* Footer: Location/Date/Ref | Signature | Verifiable QR */}
            <div className="relative z-10 mt-8 pt-4 flex flex-wrap items-end justify-between gap-4">
              <div className="text-left text-xs text-slate-800 space-y-0.5">
                <div className="font-semibold" style={{ color: issuer.headerColorHex }}>
                  {issuer.nomCommercial}
                </div>
                <div>Dakar, le {formatLongFrenchDate(attestation.issuedAt)}</div>
                <div className="font-mono text-[11px] text-slate-500 pt-0.5">
                  N° {attestation.certificateNumber}
                </div>
              </div>

              <div className="flex items-end gap-5 ml-auto">
                <div className="text-center min-w-[140px]">
                  <div
                    className="border-t pt-1.5 text-xs font-semibold"
                    style={{ borderColor: issuer.accentColorHex, color: issuer.headerColorHex }}
                  >
                    Signature
                  </div>
                  <div className="text-[10px] text-slate-500 truncate max-w-[170px]">
                    {attestation.issuedBy || `Direction Formation · ${issuer.nomCommercial}`}
                  </div>
                </div>

                <Link
                  to={verifyPath}
                  onClick={onNavigateVerify}
                  title="Scanner ou cliquer pour vérifier ce certificat"
                  className="shrink-0 p-1 rounded-lg border border-[#C89840]/60 bg-white hover:opacity-90 transition"
                >
                  <VerifiableQrCode code={attestation.certificateNumber} size={68} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
