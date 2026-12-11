import React, { useEffect, useState } from 'react';
import { Download, Palette, Printer } from 'lucide-react';
import {
  downloadCommercialDocumentPdf,
  formatCommercialDate,
  formatCommercialFcfa,
  inferCommercialDocCategory,
  resolveActiveIssuerProfile,
  type CommercialDocumentPdfInput,
} from '../../lib/commercialDocumentPdf';
import { hexWithAlpha } from '../../lib/brandingTheme';
import type { EnterpriseDocumentBrandingConfig } from '../../types';

interface CommercialDocumentSheetProps {
  document: CommercialDocumentPdfInput;
  showActionsBar?: boolean;
  extraActions?: React.ReactNode;
  overrideBranding?: EnterpriseDocumentBrandingConfig | null;
  onCustomizeTemplate?: () => void;
}

function getInitials(name: string): string {
  const parts = (name || 'EN')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return (name || 'EN').slice(0, 2).toUpperCase();
}

export const CommercialDocumentSheet: React.FC<CommercialDocumentSheetProps> = ({
  document,
  showActionsBar = true,
  extraActions,
  overrideBranding,
  onCustomizeTemplate,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [stampError, setStampError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [brandingVersion, setBrandingVersion] = useState(0);

  useEffect(() => {
    const onUpdate = () => setBrandingVersion((v) => v + 1);
    window.addEventListener('tpd-branding-updated', onUpdate);
    return () => window.removeEventListener('tpd-branding-updated', onUpdate);
  }, []);

  const issuer = resolveActiveIssuerProfile(
    overrideBranding,
    undefined,
    inferCommercialDocCategory(document.docType),
  );
  void brandingVersion;

  useEffect(() => {
    setLogoError(false);
  }, [issuer.logoUrl]);

  useEffect(() => {
    setStampError(false);
  }, [issuer.stampImageUrl]);

  const vatRateDisplay =
    typeof document.totals.vatRatePercent === 'number'
      ? document.totals.vatRatePercent
      : document.totals.ht > 0 && document.totals.tva > 0
      ? Math.round((document.totals.tva / document.totals.ht) * 100)
      : 18;

  const isQuote = document.docType.includes('DEVIS');
  const dueLbl = document.dueLabel || (isQuote ? 'Validité :' : 'Échéance :');

  const clientDisplayName =
    document.client.company && document.client.company !== document.client.name
      ? `${document.client.company} (${document.client.name})`
      : document.client.company || document.client.name || 'Client';

  const paddedEmptyRowsCount = Math.max(0, 4 - document.lines.length);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadCommercialDocumentPdf(document, overrideBranding);
    } finally {
      setDownloading(false);
    }
  };

  const resolvedPaymentTerms =
    document.paymentTerms ||
    (isQuote ? issuer.quotePaymentTerms : issuer.invoicePaymentTerms);
  const resolvedHeaderNote = isQuote ? issuer.quoteHeaderNote : issuer.invoiceHeaderNote;

  const isModern = issuer.templateId === 'modern_clean';
  const isClassic = issuer.templateId === 'executive_classic';
  const isMinimal = issuer.templateId === 'minimal_stripe';
  const isPrestige = issuer.templateId === 'prestige_geometric';

  const headerPrimary = issuer.headerColorHex || '#0B1E33';
  const accentHex = issuer.accentColorHex || '#D4AF37';
  const tableHeaderHex = issuer.tableHeaderColorHex || headerPrimary;
  const textHex = issuer.textColorHex || '#0F172A';
  const surfaceTintHex = issuer.surfaceTintColorHex || '#F8FAFC';

  return (
    <div className="space-y-3">
      {showActionsBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Modèle {issuer.nomCommercial}
            {issuer.raisonSociale && issuer.raisonSociale !== issuer.nomCommercial
              ? ` · ${issuer.raisonSociale}`
              : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {onCustomizeTemplate && (
              <button
                type="button"
                onClick={onCustomizeTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <Palette className="w-3.5 h-3.5" />
                Personnaliser le modèle
              </button>
            )}
            {extraActions}
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-60 transition"
              style={{ backgroundColor: headerPrimary }}
            >
              <Download className="w-3.5 h-3.5" style={{ color: accentHex }} />
              {downloading ? 'Génération PDF…' : 'Télécharger PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer
            </button>
          </div>
        </div>
      )}

      {/* Feuille A4 dynamique selon le modèle d'entreprise sélectionné */}
      <div
        className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm print:shadow-none print:border-0"
        style={{ color: textHex }}
      >
        {/* Décorations Prestige Géométrique */}
        {isPrestige && issuer.showDecorativeShapes && (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 180 80"
              className="pointer-events-none absolute top-0 left-0 w-36 sm:w-44 h-auto"
            >
              <polygon points="0,0 165,0 0,70" fill={headerPrimary} />
              <line x1="0" y1="71" x2="168" y2="0" stroke={accentHex} strokeWidth="3" />
            </svg>
            <svg
              aria-hidden="true"
              viewBox="0 0 260 220"
              className="pointer-events-none absolute top-0 right-0 w-44 sm:w-56 h-auto"
            >
              <polygon points="35,0 260,0 260,195" fill={headerPrimary} />
              <polygon points="82,0 108,0 260,132 260,156" fill={accentHex} />
              <polygon points="108,0 124,0 260,118 260,132" fill="#FFFFFF" />
              <polygon points="124,0 260,0 260,118" fill={headerPrimary} />
            </svg>
            <svg
              aria-hidden="true"
              viewBox="0 0 240 200"
              className="pointer-events-none absolute bottom-0 right-0 w-40 sm:w-52 h-auto"
            >
              <polygon points="40,200 240,22 240,200" fill={headerPrimary} />
              <polygon points="78,200 104,200 240,78 240,54" fill={accentHex} />
              <polygon points="104,200 118,200 240,92 240,78" fill="#FFFFFF" />
            </svg>
          </>
        )}

        {isPrestige && !issuer.showDecorativeShapes && (
          <div className="h-1.5 w-full" style={{ backgroundColor: accentHex }} />
        )}

        {/* Décoration Minimaliste Ligne */}
        {isMinimal && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 flex"
          >
            <div className="w-2.5 h-full" style={{ backgroundColor: headerPrimary }} />
            <div className="w-1 h-full" style={{ backgroundColor: accentHex }} />
          </div>
        )}

        {/* Décoration Classique Direction (cadre double) */}
        {isClassic && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2.5 rounded-lg border-2"
            style={{ borderColor: headerPrimary }}
          >
            <div
              className="absolute inset-1 rounded border"
              style={{ borderColor: hexWithAlpha(accentHex, 0.75) }}
            />
          </div>
        )}

        {/* En-tête Moderne Épuré (bandeau plein largeur) */}
        {isModern && (
          <div
            className="relative z-10 px-6 sm:px-10 py-6 text-white border-b-4"
            style={{ backgroundColor: headerPrimary, borderBottomColor: accentHex }}
          >
            <div className="flex flex-wrap items-center gap-4">
              {issuer.showLogoOnDocuments && (
                <div
                  className="w-16 h-16 rounded-lg overflow-hidden border bg-white shrink-0 flex items-center justify-center"
                  style={{ borderColor: accentHex }}
                >
                  {issuer.logoUrl && !logoError ? (
                    <img
                      src={issuer.logoUrl}
                      alt={issuer.nomCommercial}
                      referrerPolicy="no-referrer"
                      onError={() => setLogoError(true)}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span
                      className="text-lg font-bold tracking-wider"
                      style={{ color: headerPrimary }}
                    >
                      {getInitials(issuer.nomCommercial)}
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-0.5 text-xs min-w-0 flex-1">
                <div className="text-lg font-bold tracking-wide text-white">
                  {issuer.nomCommercial}
                </div>
                {(issuer.raisonSociale !== issuer.nomCommercial || issuer.formeJuridique) && (
                  <div className="font-semibold text-slate-200">
                    {[
                      issuer.raisonSociale !== issuer.nomCommercial ? issuer.raisonSociale : '',
                      issuer.formeJuridique,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {(issuer.siegeSocial || issuer.capitalSocial) && (
                  <div className="text-[11px] text-slate-200/90">
                    {[
                      issuer.capitalSocial ? `Capital : ${issuer.capitalSocial}` : '',
                      issuer.siegeSocial ? `Siège : ${issuer.siegeSocial}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <div className="text-[11px] text-slate-200/90 tabular-nums">
                  {[
                    issuer.rccm ? `RCCM : ${issuer.rccm}` : '',
                    issuer.ninea ? `NINEA : ${issuer.ninea}` : '',
                    issuer.telephone ? `Tél. : ${issuer.telephone}` : '',
                    issuer.email ? `E-mail : ${issuer.email}` : '',
                    issuer.website || '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>
          </div>
        )}

        <div
          className={`relative z-10 px-6 sm:px-10 pb-8 space-y-6 ${
            isModern ? 'pt-7' : 'pt-10'
          } ${isMinimal ? 'pl-8 sm:pl-12' : ''}`}
        >
          {/* En-tête Émetteur (Prestige / Classique / Minimal) */}
          {!isModern && (
            <div
              className={`flex flex-wrap items-start gap-4 pt-2 ${
                isPrestige && issuer.showDecorativeShapes ? 'pr-20 sm:pr-28' : ''
              }`}
            >
              {issuer.showLogoOnDocuments && (
                <div
                  className="w-20 h-20 rounded-lg overflow-hidden border-2 bg-white shrink-0 flex items-center justify-center"
                  style={{ borderColor: accentHex }}
                >
                  {issuer.logoUrl && !logoError ? (
                    <img
                      src={issuer.logoUrl}
                      alt={issuer.nomCommercial}
                      referrerPolicy="no-referrer"
                      onError={() => setLogoError(true)}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center text-lg font-bold tracking-wider"
                      style={{ backgroundColor: headerPrimary, color: accentHex }}
                    >
                      {getInitials(issuer.nomCommercial)}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-0.5 text-xs text-slate-700 min-w-0 flex-1">
                <div
                  className={`${isPrestige || isClassic ? 'font-editorial' : ''} text-base font-bold tracking-wide`}
                  style={{ color: headerPrimary }}
                >
                  {issuer.nomCommercial}
                </div>
                {(issuer.raisonSociale !== issuer.nomCommercial || issuer.formeJuridique) && (
                  <div className="font-semibold text-slate-800">
                    {[
                      issuer.raisonSociale !== issuer.nomCommercial ? issuer.raisonSociale : '',
                      issuer.formeJuridique,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {(issuer.capitalSocial || issuer.siegeSocial) && (
                  <div className="text-[11px] text-slate-600">
                    {[
                      issuer.capitalSocial ? `Capital social : ${issuer.capitalSocial}` : '',
                      issuer.siegeSocial ? `Siège : ${issuer.siegeSocial}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {(issuer.rccm || issuer.ninea) && (
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    {[
                      issuer.rccm ? `RCCM : ${issuer.rccm}` : '',
                      issuer.ninea ? `NINEA : ${issuer.ninea}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {(issuer.telephone || issuer.email || issuer.website) && (
                  <div className="text-[11px] text-slate-600">
                    {[
                      issuer.telephone ? `Tél. : ${issuer.telephone}` : '',
                      issuer.email ? `E-mail : ${issuer.email}` : '',
                      issuer.website || '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Titre principal + filet couleur */}
          <div className="space-y-2">
            <h2
              className={`${
                isPrestige || isClassic ? 'font-editorial font-normal' : 'font-bold'
              } text-3xl sm:text-4xl tracking-wider uppercase`}
              style={{ color: headerPrimary }}
            >
              {document.docType}
            </h2>
            <div
              className="h-[2.5px] w-48"
              style={{
                background: `linear-gradient(to right, ${accentHex}, ${hexWithAlpha(accentHex, 0.25)}, transparent)`,
              }}
            />
          </div>

          {/* Bloc Références & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs" style={{ color: textHex }}>
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <span className="font-bold w-24 shrink-0" style={{ color: headerPrimary }}>
                  N° :
                </span>
                <span className="font-semibold tabular-nums">{document.docNumber}</span>
              </div>
              <div className="flex gap-2">
                <span className="font-bold w-24 shrink-0" style={{ color: headerPrimary }}>
                  Date :
                </span>
                <span className="tabular-nums">{formatCommercialDate(document.date)}</span>
              </div>
              <div className="flex gap-2">
                <span className="font-bold w-24 shrink-0" style={{ color: headerPrimary }}>
                  {dueLbl}
                </span>
                <span className="tabular-nums">
                  {document.dueDateOrValidity
                    ? formatCommercialDate(document.dueDateOrValidity)
                    : isQuote
                    ? issuer.quoteValidityLabel
                    : 'À réception'}
                </span>
              </div>
              {document.reference && (
                <div className="flex gap-2">
                  <span className="font-bold w-24 shrink-0" style={{ color: headerPrimary }}>
                    Dossier :
                  </span>
                  <span className="tabular-nums">{document.reference}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="font-bold" style={{ color: headerPrimary }}>
                Client :
              </div>
              <div className="flex gap-2">
                <span className="font-semibold text-slate-600 w-20 shrink-0">Nom :</span>
                <span className="font-semibold" style={{ color: headerPrimary }}>
                  {clientDisplayName}
                </span>
              </div>
              <div className="flex gap-2">
                <span className="font-semibold text-slate-600 w-20 shrink-0">Adresse :</span>
                <span>{document.client.address || document.client.email || issuer.cityCountry}</span>
              </div>
              <div className="flex gap-2">
                <span className="font-semibold text-slate-600 w-20 shrink-0">Ville :</span>
                <span>{document.client.city || issuer.cityCountry || 'Sénégal'}</span>
              </div>
            </div>
          </div>

          {(document.subject || resolvedHeaderNote) && (
            <div className="text-xs border-b border-slate-200 pb-2 space-y-1" style={{ color: textHex }}>
              {document.subject && (
                <div>
                  <span className="font-bold" style={{ color: headerPrimary }}>
                    Objet :
                  </span>{' '}
                  {document.subject}
                </div>
              )}
              {resolvedHeaderNote && (
                <div className="text-[11px] text-slate-600">{resolvedHeaderNote}</div>
              )}
            </div>
          )}

          {/* Tableau des prestations */}
          <div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="text-white" style={{ backgroundColor: tableHeaderHex }}>
                    <th
                      className="px-3 py-2.5 text-left font-bold border"
                      style={{ borderColor: tableHeaderHex }}
                    >
                      Désignation
                    </th>
                    <th
                      className="px-3 py-2.5 text-center font-bold w-20 border"
                      style={{ borderColor: tableHeaderHex }}
                    >
                      Quantité
                    </th>
                    <th
                      className="px-3 py-2.5 text-right font-bold w-36 whitespace-nowrap border"
                      style={{ borderColor: tableHeaderHex }}
                    >
                      PU HT
                    </th>
                    <th
                      className="px-3 py-2.5 text-right font-bold w-40 whitespace-nowrap border"
                      style={{ borderColor: tableHeaderHex }}
                    >
                      Montant HT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {document.lines.map((line, idx) => (
                    <tr
                      key={`${line.label}-${idx}`}
                      style={
                        idx % 2 === 1 && surfaceTintHex.toUpperCase() !== '#FFFFFF'
                          ? { backgroundColor: surfaceTintHex }
                          : undefined
                      }
                    >
                      <td className="border border-slate-300 px-3 py-2.5" style={{ color: textHex }}>
                        <div className="font-semibold">{line.label}</div>
                        {line.details && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{line.details}</div>
                        )}
                      </td>
                      <td
                        className="border border-slate-300 px-3 py-2.5 text-center tabular-nums whitespace-nowrap"
                        style={{ color: textHex }}
                      >
                        {line.quantity}
                      </td>
                      <td
                        className="border border-slate-300 px-3 py-2.5 text-right tabular-nums whitespace-nowrap"
                        style={{ color: textHex }}
                      >
                        {formatCommercialFcfa(line.unitPriceHt)}
                      </td>
                      <td
                        className="border border-slate-300 px-3 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap"
                        style={{ color: textHex }}
                      >
                        {formatCommercialFcfa(line.totalHt)}
                      </td>
                    </tr>
                  ))}
                  {Array.from({ length: paddedEmptyRowsCount }).map((_, idx) => (
                    <tr key={`pad-${idx}`} className="h-8">
                      <td className="border border-slate-300 px-3 py-2">&nbsp;</td>
                      <td className="border border-slate-300 px-3 py-2">&nbsp;</td>
                      <td className="border border-slate-300 px-3 py-2">&nbsp;</td>
                      <td className="border border-slate-300 px-3 py-2">&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Conditions de paiement + RIB / Mobile Money & Totaux */}
            <div className="grid grid-cols-1 md:grid-cols-12 items-start">
              <div className="md:col-span-6 pt-5 pr-4 space-y-2 text-xs">
                <div className="font-bold" style={{ color: headerPrimary }}>
                  Conditions de paiement :
                </div>
                <div className="h-[1.5px] w-56" style={{ backgroundColor: accentHex }} />
                <p className="text-[11px] text-slate-600 leading-relaxed">{resolvedPaymentTerms}</p>
                {(issuer.bankName || issuer.bankIban) && (
                  <p className="text-[11px] font-medium text-slate-700 tabular-nums">
                    Virement bancaire : {[issuer.bankName, issuer.bankIban].filter(Boolean).join(' · ')}
                  </p>
                )}
                {issuer.mobileMoneyInfo && (
                  <p className="text-[11px] font-medium text-slate-700 tabular-nums">
                    Mobile Money : {issuer.mobileMoneyInfo}
                  </p>
                )}
                {document.notes && (
                  <p className="text-[11px] text-slate-500 italic">{document.notes}</p>
                )}
              </div>

              <div className="md:col-span-6 flex md:justify-end">
                <table className="w-full md:w-[304px] border-collapse text-xs">
                  <tbody>
                    <tr>
                      <td
                        className="border border-slate-300 border-t-0 px-3 py-2 font-bold w-36 whitespace-nowrap"
                        style={{ color: headerPrimary }}
                      >
                        Sous-total HT
                      </td>
                      <td className="border border-slate-300 border-t-0 px-3 py-2 text-right font-semibold tabular-nums w-40 whitespace-nowrap">
                        {formatCommercialFcfa(document.totals.ht)}
                      </td>
                    </tr>
                    <tr>
                      <td
                        className="border border-slate-300 px-3 py-2 font-bold whitespace-nowrap"
                        style={{ color: headerPrimary }}
                      >
                        TVA ({vatRateDisplay} %)
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {formatCommercialFcfa(document.totals.tva)}
                      </td>
                    </tr>
                    <tr className="text-white" style={{ backgroundColor: tableHeaderHex }}>
                      <td
                        className="border px-3 py-2.5 font-bold whitespace-nowrap"
                        style={{ borderColor: tableHeaderHex }}
                      >
                        Total TTC
                      </td>
                      <td
                        className="border px-3 py-2.5 text-right font-bold tabular-nums whitespace-nowrap"
                        style={{ borderColor: tableHeaderHex }}
                      >
                        {formatCommercialFcfa(document.totals.ttc)}
                      </td>
                    </tr>
                    {typeof document.totals.paid === 'number' && document.totals.paid > 0 && (
                      <>
                        <tr>
                          <td className="border border-slate-300 px-3 py-2 font-semibold text-emerald-700 whitespace-nowrap">
                            Déjà réglé
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatCommercialFcfa(document.totals.paid)}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 px-3 py-2 font-bold text-amber-700 whitespace-nowrap">
                            Reste à payer
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-right font-bold text-amber-700 tabular-nums whitespace-nowrap">
                            {formatCommercialFcfa(
                              document.totals.remaining ??
                                Math.max(0, document.totals.ttc - document.totals.paid),
                            )}
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Remerciement, Cachet/Signature & Mentions administratives */}
          <div className="pt-4 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div
                className="font-editorial italic text-base"
                style={{ color: headerPrimary }}
              >
                {issuer.thankYouText}
              </div>

              {issuer.showStampBlock && (
                <div
                  className={`text-center min-w-[160px] ${
                    isPrestige && issuer.showDecorativeShapes ? 'mr-20 sm:mr-28' : ''
                  }`}
                >
                  <div className="text-[11px] font-bold mb-1.5" style={{ color: headerPrimary }}>
                    {issuer.signatureCaption}
                  </div>
                  {issuer.stampImageUrl && !stampError ? (
                    <img
                      src={issuer.stampImageUrl}
                      alt="Cachet de l'entreprise"
                      referrerPolicy="no-referrer"
                      onError={() => setStampError(true)}
                      className="h-16 w-32 object-contain mx-auto"
                    />
                  ) : (
                    <div
                      className="h-14 w-36 mx-auto rounded border border-dashed flex items-center justify-center text-[10px] text-slate-400"
                      style={{ borderColor: accentHex }}
                    >
                      Cachet &amp; Signature
                    </div>
                  )}
                </div>
              )}
            </div>

            <div
              className={`border-t pt-2.5 text-[11px] text-slate-600 space-y-0.5 ${
                isPrestige && issuer.showDecorativeShapes ? 'pr-24 sm:pr-32' : ''
              }`}
              style={{ borderTopColor: hexWithAlpha(accentHex, 0.7) }}
            >
              <div className="font-bold" style={{ color: headerPrimary }}>
                {issuer.raisonSociale && issuer.raisonSociale !== issuer.nomCommercial
                  ? `${issuer.raisonSociale} — ${issuer.nomCommercial}`
                  : issuer.nomCommercial}
              </div>
              {issuer.pdfFooterText ? (
                <div>{issuer.pdfFooterText}</div>
              ) : (
                (issuer.formeJuridique || issuer.capitalSocial) && (
                  <div>
                    {[
                      issuer.formeJuridique ? `Forme juridique : ${issuer.formeJuridique}` : '',
                      issuer.capitalSocial ? `Capital social : ${issuer.capitalSocial}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )
              )}
              {(issuer.siegeSocial || issuer.rccm || issuer.ninea) && (
                <div>
                  {[
                    issuer.siegeSocial ? `Siège social : ${issuer.siegeSocial}` : '',
                    issuer.rccm ? `RCCM : ${issuer.rccm}` : '',
                    issuer.ninea ? `NINEA : ${issuer.ninea}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
              {(issuer.telephone || issuer.email || issuer.website) && (
                <div>
                  {[
                    issuer.telephone ? `Téléphone : ${issuer.telephone}` : '',
                    issuer.email ? `E-mail : ${issuer.email}` : '',
                    issuer.website || '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
