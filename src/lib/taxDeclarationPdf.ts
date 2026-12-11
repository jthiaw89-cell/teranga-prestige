import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getActiveWhiteLabelConfig, hexToRgbTuple } from './brandingTheme';
import { resolveActiveIssuerProfile } from './commercialDocumentPdf';
import type {
  TaxDeclarationRecord,
  TaxDeclarationStatus,
  TaxDeclarationType,
  TaxPaymentMethod,
  TaxRegimeCode,
} from '../types';

function pdfSafe(value: string): string {
  return String(value || '')
    .replace(/\u202f|\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022/g, '-');
}

function formatPdfFcfa(amount: number): string {
  const num = new Intl.NumberFormat('fr-FR').format(Math.round(amount || 0));
  return pdfSafe(`${num} FCFA`);
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || fallback;
}

const TAX_TYPE_PDF_LABELS: Record<TaxDeclarationType, string> = {
  TVA_MENSUELLE: 'DECLARATION MENSUELLE DE TVA (18%)',
  VRS_SALAIRES: 'VRS - VERSEMENT DES RETENUES SUR SALAIRES',
  BRS_PRESTATAIRES: 'BRS - RETENUE A LA SOURCE SUR PRESTATIONS (5%)',
  IS_IMF_ACOMPTE: 'ACOMPTE IMPOT SUR LES SOCIETES / IMF',
  LIASSE_FISCALE_SYSCOHADA: 'LIASSE FISCALE ANNUELLE SYSCOHADA',
};

const TAX_STATUS_PDF_LABELS: Record<TaxDeclarationStatus, string> = {
  BROUILLON: 'Brouillon de travail',
  A_VALIDER: 'A valider avant dépôt DGID',
  DEPOSEE_DGID: 'Déposée E-Tax DGID',
  PAYEE: 'Acquittée / Réglée Trésor Public',
};

const REGIME_PDF_LABELS: Record<TaxRegimeCode, string> = {
  REEL_NORMAL: 'Régime du Réel Normal',
  REEL_SIMPLIFIE: 'Régime du Réel Simplifié',
  CGU: 'Contribution Globale Unique (CGU)',
};

const PAYMENT_METHOD_PDF_LABELS: Record<TaxPaymentMethod, string> = {
  VIREMENT_E_TAX: 'Virement bancaire E-Tax / Trésor',
  CHEQUE_TRESOR: 'Chèque certifié Trésor Public',
  MOBILE_MONEY_TRESOR: 'Télépaiement Mobile Trésor',
  COMPENSATION_CREDIT: 'Imputation sur crédit antérieur',
};

export function exportTaxDeclarationPdf(
  declaration: TaxDeclarationRecord,
  organizationName = 'Entreprise',
): string {
  const wl = getActiveWhiteLabelConfig();
  const issuer = resolveActiveIssuerProfile(undefined, undefined, 'REPORT');
  const resolvedOrgName = issuer.isWhiteLabel ? issuer.nomCommercial : wl?.displayName?.trim() || organizationName;
  const bannerRgb = issuer.primaryRgb;
  const accentRgb = issuer.accentRgb;
  const tableHeadRgb = issuer.tableHeaderRgb;
  const footerSuffix = issuer.reportFooterText || wl?.pdfFooterText?.trim() || 'Bordereau fiscal SYSCOHADA · DGID E-Tax';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(...bannerRgb);
  doc.rect(0, 0, pageWidth, 35, 'F');
  doc.setFillColor(...accentRgb);
  doc.rect(0, 35, pageWidth, 1.6, 'F');

  doc.setTextColor(...accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(pdfSafe(`BORDEREAU FISCAL · ${TAX_TYPE_PDF_LABELS[declaration.type]}`), margin, 10);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(pdfSafe(resolvedOrgName.toUpperCase()), margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text(
    pdfSafe(`NINEA : ${declaration.ninea}${declaration.cofi ? ` · COFI : ${declaration.cofi}` : ''}`),
    margin,
    25.5,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(`Réf. ${declaration.reference}`), pageWidth - margin, 11.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...accentRgb);
  doc.text(pdfSafe(`Période : ${declaration.periodLabel}`), pageWidth - margin, 18.5, {
    align: 'right',
  });
  doc.setTextColor(226, 232, 240);
  doc.text(pdfSafe(`Échéance DGID : ${declaration.dueDate}`), pageWidth - margin, 25.5, {
    align: 'right',
  });

  // Taxpayer & Filing Identification Table
  autoTable(doc, {
    startY: 42,
    head: [['IDENTIFICATION CONTRIBUABLE', 'STATUT & REFERENCES DGID']],
    body: [
      [
        pdfSafe(
          `Raison sociale : ${resolvedOrgName}\nNINEA : ${declaration.ninea}\nCOFI : ${declaration.cofi || '-'}\nRégime : ${REGIME_PDF_LABELS[declaration.regimeFiscal]}\nCentre : ${declaration.taxOfficeLabel}`,
        ),
        pdfSafe(
          `Statut : ${TAX_STATUS_PDF_LABELS[declaration.status]}\nQuittance / Récépissé : ${declaration.receiptNumber || 'En attente de dépôt'}\nMode de règlement : ${declaration.paymentMethod ? PAYMENT_METHOD_PDF_LABELS[declaration.paymentMethod] : 'Non réglée'}\nPièce OD liquidation : ${declaration.liquidationEntryNumber || '-'}\nPièce BQ règlement : ${declaration.paymentEntryNumber || '-'}`,
        ),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 3, textColor: issuer.textRgb, lineColor: [203, 213, 225] },
    headStyles: { fillColor: issuer.surfaceTintRgb, textColor: bannerRgb, fontStyle: 'bold' },
  });

  let cursorY = getLastTableY(doc, 82) + 7;

  // Calculation Lines Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...bannerRgb);
  doc.text(pdfSafe('1. DETAIL DE LIQUIDATION FISCALE (BASE GRAND LIVRE SYSCOHADA)'), margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Code', 'Rubrique fiscale', 'Comptes OHADA', 'Base (FCFA)', 'Taux', 'Montant (FCFA)']],
    body: declaration.lines.map((line) => [
      pdfSafe(line.code),
      pdfSafe(line.label),
      pdfSafe(line.accountCodes || '-'),
      pdfSafe(line.baseAmountFcfa ? new Intl.NumberFormat('fr-FR').format(Math.round(line.baseAmountFcfa)) : '-'),
      pdfSafe(typeof line.ratePct === 'number' ? `${line.ratePct}%` : '-'),
      pdfSafe(new Intl.NumberFormat('fr-FR').format(Math.round(line.taxAmountFcfa))),
    ]),
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2.5, textColor: issuer.textRgb },
    headStyles: { fillColor: tableHeadRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: issuer.surfaceTintRgb },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: 'bold' },
      2: { cellWidth: 28 },
      3: { cellWidth: 26, halign: 'right' },
      4: { cellWidth: 16, halign: 'right' },
      5: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
    },
  });

  cursorY = getLastTableY(doc, cursorY + 35) + 7;
  if (cursorY > pageHeight - 65) {
    doc.addPage();
    cursorY = 18;
  }

  // Liquidation Summary Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...bannerRgb);
  doc.text(pdfSafe('2. SYNTHESE DE LIQUIDATION & POSITION NETTE'), margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    body: [
      ['Base imposable totale', formatPdfFcfa(declaration.taxableBaseFcfa)],
      ['Impôt brut / Collecté', formatPdfFcfa(declaration.grossTaxFcfa)],
      ['Taxes déductibles / Imputations', formatPdfFcfa(declaration.deductibleOrCreditFcfa)],
      ['Crédit antérieur reporté', formatPdfFcfa(declaration.priorCreditCarryforwardFcfa)],
      ['Régularisations / Ajustements', formatPdfFcfa(declaration.adjustmentsFcfa)],
      ['NET A PAYER AU TRESOR PUBLIC', formatPdfFcfa(declaration.netPayableFcfa)],
      ['CREDIT D’IMPOT / TVA A REPORTER', formatPdfFcfa(declaration.creditToCarryForwardFcfa)],
    ],
    theme: 'grid',
    styles: { fontSize: 8.6, cellPadding: 2.8, textColor: issuer.textRgb, lineColor: [203, 213, 225] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: maxWidth - 52 },
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 52 },
    },
  });

  cursorY = getLastTableY(doc, cursorY + 45) + 7;

  if (declaration.notes) {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe('3. OBSERVATIONS & JUSTIFICATIFS'), margin, cursorY);
    cursorY += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(pdfSafe(declaration.notes), maxWidth) as string[];
    doc.text(noteLines, margin, cursorY);
    cursorY += noteLines.length * 4.2 + 5;
  }

  // Signature / Visa Block
  if (cursorY > pageHeight - 38) {
    doc.addPage();
    cursorY = 18;
  }
  const boxW = (maxWidth - 6) / 2;
  const sigBoxes = [
    {
      title: 'Etabli par (Service Comptable)',
      sub: `${declaration.createdBy} · Le ${new Date(declaration.createdAt).toLocaleDateString('fr-FR')}`,
    },
    {
      title: 'Visa DGID / Validation Direction',
      sub: declaration.filedByName
        ? `${declaration.filedByName} · Quittance ${declaration.receiptNumber || '-'}`
        : 'En attente de dépôt E-Tax',
    },
  ];
  sigBoxes.forEach((box, i) => {
    const x = margin + i * (boxW + 6);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, cursorY, boxW, 22, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(box.title), x + 3, cursorY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(pdfSafe(box.sub), boxW - 6) as string[];
    doc.text(subLines.slice(0, 2), x + 3, cursorY + 12.5);
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${resolvedOrgName} · ${declaration.reference} · ${footerSuffix}`),
      margin,
      pageHeight - 8.5,
    );
    doc.text(pdfSafe(`Page ${p}/${pageCount}`), pageWidth - margin, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const fileName = `${declaration.reference}.pdf`;
  doc.save(fileName);
  return fileName;
}
