import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getActiveWhiteLabelConfig, hexToRgbTuple } from './brandingTheme';
import type {
  DocumentColorCategory,
  DocumentLayoutTemplateId,
  EnterpriseDocumentBrandingConfig,
  OrgThemeConfig,
} from '../types';

export const TERANGA_LOGO_PATH =
  '/assets/aistudio/WhatsApp_Image_2026-11-28_at_13.53.58_e5bf24e5.jpeg';

export const TERANGA_ISSUER_PROFILE = {
  raisonSociale: 'T-AGENCY CONNECT SASU',
  nomCommercial: 'TERANGA PRESTIGE',
  formeJuridique: 'Société par Actions Simplifiée Unipersonnelle (SASU)',
  capitalSocial: '500 000 FCFA',
  siegeSocial: 'Diamniadio Sud Extension, Sénégal',
  rccm: 'SN.DKR.2025.B.30568',
  ninea: '012378130',
  telephone: '+221 78 796 15 36',
  email: 'Terangprestige@hotmail.com',
} as const;

export interface ResolvedIssuerProfile {
  templateId: DocumentLayoutTemplateId;
  useCompanyIdentityOnly: boolean;
  showLogoOnDocuments: boolean;
  showDecorativeShapes: boolean;
  showStampBlock: boolean;
  raisonSociale: string;
  nomCommercial: string;
  formeJuridique: string;
  capitalSocial: string;
  siegeSocial: string;
  cityCountry: string;
  rccm: string;
  ninea: string;
  telephone: string;
  email: string;
  website: string;
  bankName: string;
  bankIban: string;
  mobileMoneyInfo: string;
  logoUrl?: string;
  stampImageUrl?: string;
  headerColorHex: string;
  accentColorHex: string;
  tableHeaderColorHex: string;
  textColorHex: string;
  surfaceTintColorHex: string;
  primaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  tableHeaderRgb: [number, number, number];
  textRgb: [number, number, number];
  surfaceTintRgb: [number, number, number];
  invoicePaymentTerms: string;
  quotePaymentTerms: string;
  quoteValidityLabel: string;
  invoiceHeaderNote: string;
  quoteHeaderNote: string;
  thankYouText: string;
  signatureCaption: string;
  pdfFooterText: string;
  reportHeaderLabel: string;
  reportFooterText: string;
  isWhiteLabel: boolean;
}

export function inferCommercialDocCategory(docType: CommercialDocType): DocumentColorCategory {
  const upper = (docType || '').toUpperCase();
  if (upper.includes('DEVIS')) return 'QUOTE';
  if (upper.includes('COMMANDE') || upper.includes('LIVRAISON')) return 'ORDER';
  return 'INVOICE';
}

export function resolveActiveIssuerProfile(
  overrideDocConfig?: EnterpriseDocumentBrandingConfig | null,
  overrideOrgTheme?: OrgThemeConfig | null,
  docCategory?: DocumentColorCategory,
): ResolvedIssuerProfile {
  const wl = overrideOrgTheme ?? getActiveWhiteLabelConfig();
  const dt = overrideDocConfig ?? wl?.documentTemplates;

  if (!wl && !dt) {
    return {
      templateId: 'prestige_geometric',
      useCompanyIdentityOnly: false,
      showLogoOnDocuments: true,
      showDecorativeShapes: true,
      showStampBlock: false,
      ...TERANGA_ISSUER_PROFILE,
      cityCountry: 'Dakar, Sénégal',
      website: '',
      bankName: '',
      bankIban: '',
      mobileMoneyInfo: '',
      logoUrl: TERANGA_LOGO_PATH,
      stampImageUrl: undefined,
      headerColorHex: '#0B1E33',
      accentColorHex: '#D4AF37',
      tableHeaderColorHex: '#0B1E33',
      textColorHex: '#0F172A',
      surfaceTintColorHex: '#F8FAFC',
      primaryRgb: [11, 30, 51],
      accentRgb: [212, 175, 55],
      tableHeaderRgb: [11, 30, 51],
      textRgb: [15, 23, 42],
      surfaceTintRgb: [248, 250, 252],
      invoicePaymentTerms:
        'Acompte de 50 % à la commande avant démarrage · Solde à réception (Wave, Orange Money, Virement bancaire).',
      quotePaymentTerms:
        'Acompte de 50 % à la commande avant démarrage · Solde à réception (Wave, Orange Money, Virement bancaire).',
      quoteValidityLabel: '30 jours',
      invoiceHeaderNote: '',
      quoteHeaderNote: '',
      thankYouText: 'Merci pour votre confiance.',
      signatureCaption: 'La Direction',
      pdfFooterText: '',
      reportHeaderLabel: TERANGA_ISSUER_PROFILE.nomCommercial,
      reportFooterText: '',
      isWhiteLabel: false,
    };
  }

  const isCompanyOnly = Boolean(
    dt?.useCompanyIdentityOnly ||
      overrideDocConfig ||
      wl?.hidePlatformWatermark ||
      wl?.useWhiteLabelColors ||
      Boolean(wl?.organizationId),
  );

  const nomCommercial =
    dt?.companyDisplayName?.trim() ||
    wl?.displayName?.trim() ||
    (isCompanyOnly ? 'Mon Entreprise' : TERANGA_ISSUER_PROFILE.nomCommercial);

  const raisonSociale =
    dt?.legalEntityName?.trim() ||
    wl?.legalEntityName?.trim() ||
    dt?.companyDisplayName?.trim() ||
    wl?.displayName?.trim() ||
    (isCompanyOnly ? nomCommercial : TERANGA_ISSUER_PROFILE.raisonSociale);

  const baseHeaderColorHex = dt?.headerColor?.trim() || wl?.secondaryColor?.trim() || '#0B1E33';
  const baseAccentColorHex =
    dt?.accentColor?.trim() ||
    (wl?.useWhiteLabelColors && wl.primaryColor ? wl.primaryColor : '#D4AF37');
  const baseTableHeaderColorHex = dt?.tableHeaderColor?.trim() || baseHeaderColorHex;
  const baseTextColorHex = dt?.textColor?.trim() || '#0F172A';
  const baseSurfaceTintColorHex = dt?.surfaceTintColor?.trim() || '#F8FAFC';

  const categoryOverride =
    dt?.usePerDocumentColors && docCategory
      ? docCategory === 'INVOICE'
        ? dt.perDocumentColors?.invoice
        : docCategory === 'QUOTE'
        ? dt.perDocumentColors?.quote
        : docCategory === 'ORDER'
        ? dt.perDocumentColors?.order
        : dt.perDocumentColors?.report
      : undefined;

  const headerColorHex = categoryOverride?.headerColor?.trim() || baseHeaderColorHex;
  const accentColorHex = categoryOverride?.accentColor?.trim() || baseAccentColorHex;
  const tableHeaderColorHex =
    categoryOverride?.tableHeaderColor?.trim() ||
    categoryOverride?.headerColor?.trim() ||
    baseTableHeaderColorHex;
  const textColorHex = categoryOverride?.textColor?.trim() || baseTextColorHex;
  const surfaceTintColorHex = categoryOverride?.surfaceTintColor?.trim() || baseSurfaceTintColorHex;

  const showLogo = dt?.showLogoOnDocuments !== false;
  const resolvedLogoUrl = !showLogo
    ? undefined
    : dt?.logoDataUrl?.trim() || wl?.logoUrl?.trim() || (isCompanyOnly ? undefined : TERANGA_LOGO_PATH);

  const rccmVal = dt?.rccm?.trim() || wl?.rccmNinea?.trim() || (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.rccm);
  const nineaVal =
    dt?.ninea?.trim() || (dt?.rccm?.trim() || wl?.rccmNinea?.trim() || isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.ninea);

  return {
    templateId: dt?.templateId || 'prestige_geometric',
    useCompanyIdentityOnly: isCompanyOnly,
    showLogoOnDocuments: showLogo,
    showDecorativeShapes: dt?.showDecorativeShapes !== false,
    showStampBlock: Boolean(dt?.showStampBlock),
    raisonSociale,
    nomCommercial,
    formeJuridique:
      dt?.legalForm?.trim() ||
      wl?.brandSubtitle?.trim() ||
      (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.formeJuridique),
    capitalSocial: dt?.capitalSocial?.trim() || (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.capitalSocial),
    siegeSocial:
      dt?.headquartersAddress?.trim() ||
      wl?.headquartersAddress?.trim() ||
      (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.siegeSocial),
    cityCountry: dt?.cityCountry?.trim() || 'Sénégal',
    rccm: rccmVal,
    ninea: nineaVal,
    telephone:
      dt?.phone?.trim() ||
      wl?.supportPhone?.trim() ||
      (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.telephone),
    email:
      dt?.email?.trim() ||
      wl?.supportEmail?.trim() ||
      (isCompanyOnly ? '' : TERANGA_ISSUER_PROFILE.email),
    website: dt?.website?.trim() || wl?.customDomain?.trim() || '',
    bankName: dt?.bankName?.trim() || '',
    bankIban: dt?.bankIban?.trim() || '',
    mobileMoneyInfo: dt?.mobileMoneyInfo?.trim() || '',
    logoUrl: resolvedLogoUrl,
    stampImageUrl: dt?.stampImageUrl?.trim() || undefined,
    headerColorHex,
    accentColorHex,
    tableHeaderColorHex,
    textColorHex,
    surfaceTintColorHex,
    primaryRgb: hexToRgbTuple(headerColorHex),
    accentRgb: hexToRgbTuple(accentColorHex),
    tableHeaderRgb: hexToRgbTuple(tableHeaderColorHex),
    textRgb: hexToRgbTuple(textColorHex),
    surfaceTintRgb: hexToRgbTuple(surfaceTintColorHex),
    invoicePaymentTerms:
      dt?.invoicePaymentTerms?.trim() ||
      'Règlement à réception par virement bancaire ou Mobile Money.',
    quotePaymentTerms:
      dt?.quotePaymentTerms?.trim() ||
      'Acompte de 50 % à la commande avant démarrage · Solde à réception.',
    quoteValidityLabel: dt?.quoteValidityLabel?.trim() || '30 jours',
    invoiceHeaderNote: dt?.invoiceHeaderNote?.trim() || '',
    quoteHeaderNote: dt?.quoteHeaderNote?.trim() || '',
    thankYouText: dt?.thankYouText?.trim() || 'Merci pour votre confiance.',
    signatureCaption: dt?.signatureCaption?.trim() || 'La Direction Générale',
    pdfFooterText: dt?.documentFooterText?.trim() || wl?.pdfFooterText?.trim() || '',
    reportHeaderLabel: dt?.reportHeaderLabel?.trim() || nomCommercial,
    reportFooterText:
      dt?.reportFooterText?.trim() || dt?.documentFooterText?.trim() || wl?.pdfFooterText?.trim() || '',
    isWhiteLabel: isCompanyOnly,
  };
}

export type CommercialDocType =
  | 'FACTURE'
  | 'DEVIS'
  | 'BON DE COMMANDE'
  | 'BON DE LIVRAISON'
  | 'FACTURE CLIENT'
  | 'BON DE COMMANDE FOURNISSEUR'
  | 'FACTURE FOURNISSEUR';

export interface CommercialDocumentLineItem {
  label: string;
  details?: string;
  quantity: number;
  unitPriceHt: number;
  totalHt: number;
  vatRate?: number;
}

export interface CommercialDocumentPdfInput {
  docType: CommercialDocType;
  docNumber: string;
  date: string;
  dueDateOrValidity?: string;
  dueLabel?: string;
  reference?: string;
  subject?: string;
  client: {
    name: string;
    company?: string;
    address?: string;
    city?: string;
    email?: string;
    phone?: string;
  };
  lines: CommercialDocumentLineItem[];
  totals: {
    ht: number;
    tva: number;
    ttc: number;
    vatRatePercent?: number;
    paid?: number;
    remaining?: number;
  };
  paymentTerms?: string;
  notes?: string;
}

const imageDataUrlCache = new Map<string, Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null>>();

function rasterizeDataUrlToPng(rawDataUrl: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (rawDataUrl.startsWith('data:image/png')) {
    return Promise.resolve({ dataUrl: rawDataUrl, format: 'PNG' });
  }
  if (rawDataUrl.startsWith('data:image/jpeg') || rawDataUrl.startsWith('data:image/jpg')) {
    return Promise.resolve({ dataUrl: rawDataUrl, format: 'JPEG' });
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = Math.max(1, img.naturalWidth || 256);
        const h = Math.max(1, img.naturalHeight || 256);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/png'), format: 'PNG' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = rawDataUrl;
  });
}

export async function loadImageForPdf(
  url?: string | null,
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  if (typeof window === 'undefined' || !url?.trim()) return null;
  const trimmed = url.trim();
  const existing = imageDataUrlCache.get(trimmed);
  if (existing) return existing;

  const task = (async (): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> => {
    if (trimmed.startsWith('data:image/')) {
      return rasterizeDataUrlToPng(trimmed);
    }
    if (!trimmed.startsWith('/')) return null;
    try {
      const res = await fetch(trimmed);
      if (!res.ok) return null;
      const blob = await res.blob();
      const rawDataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (!rawDataUrl) return null;
      return rasterizeDataUrlToPng(rawDataUrl);
    } catch {
      return null;
    }
  })();

  imageDataUrlCache.set(trimmed, task);
  return task;
}

export async function loadTerangaLogoDataUrl(): Promise<string | null> {
  const res = await loadImageForPdf(TERANGA_LOGO_PATH);
  return res?.dataUrl || null;
}

export function sanitizePdfText(value?: string | null): string {
  if (!value) return '';
  return String(value)
    .replace(/[\u00A0\u202F\u2007\u2009\u200B]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022]/g, '-')
    .replace(/\u2713|\u2714/g, 'OK')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ');
}

export function formatCommercialFcfa(amount: number): string {
  const safeNum = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safeNum < 0 ? '-' : '';
  const digits = String(Math.abs(safeNum)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

export function formatCommercialDate(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function drawTemplateDecorations(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  issuer: ResolvedIssuerProfile,
) {
  const { primaryRgb, accentRgb, templateId, showDecorativeShapes } = issuer;
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  if (templateId === 'modern_clean') {
    doc.setFillColor(...primaryRgb);
    doc.rect(0, 0, pageWidth, 42, 'F');
    doc.setFillColor(...accentRgb);
    doc.rect(0, 42, pageWidth, 1.8, 'F');
    return;
  }

  if (templateId === 'executive_classic') {
    doc.setDrawColor(...primaryRgb);
    doc.setLineWidth(1.2);
    doc.rect(8, 8, pageWidth - 16, pageHeight - 16);
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.4);
    doc.rect(10.5, 10.5, pageWidth - 21, pageHeight - 21);
    return;
  }

  if (templateId === 'minimal_stripe') {
    doc.setFillColor(...primaryRgb);
    doc.rect(0, 0, 5.5, pageHeight, 'F');
    doc.setFillColor(...accentRgb);
    doc.rect(5.5, 0, 1.2, pageHeight, 'F');
    return;
  }

  // prestige_geometric
  if (!showDecorativeShapes) {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageWidth, 2, 'F');
    return;
  }

  doc.setFillColor(...primaryRgb);
  doc.triangle(0, 0, 46, 0, 0, 20, 'F');
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.7);
  doc.line(0, 20.5, 47, 0);

  doc.setFillColor(...primaryRgb);
  doc.triangle(pageWidth - 78, 0, pageWidth, 0, pageWidth, 68, 'F');

  doc.setFillColor(...accentRgb);
  doc.triangle(pageWidth - 60, 0, pageWidth - 51, 0, pageWidth, 45, 'F');
  doc.triangle(pageWidth - 60, 0, pageWidth, 53, pageWidth, 45, 'F');

  doc.setFillColor(...primaryRgb);
  doc.triangle(pageWidth - 68, pageHeight, pageWidth, pageHeight - 62, pageWidth, pageHeight, 'F');

  doc.setFillColor(...accentRgb);
  doc.triangle(pageWidth - 54, pageHeight, pageWidth - 45, pageHeight, pageWidth, pageHeight - 40, 'F');
  doc.triangle(pageWidth - 54, pageHeight, pageWidth, pageHeight - 48, pageWidth, pageHeight - 40, 'F');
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

async function buildCommercialDocumentPdf(
  input: CommercialDocumentPdfInput,
  overrideDocConfig?: EnterpriseDocumentBrandingConfig | null,
): Promise<jsPDF> {
  const docCategory = inferCommercialDocCategory(input.docType);
  const issuer = resolveActiveIssuerProfile(overrideDocConfig, undefined, docCategory);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  drawTemplateDecorations(doc, pageWidth, pageHeight, issuer);

  const [logoImg, stampImg] = await Promise.all([
    issuer.showLogoOnDocuments && issuer.logoUrl ? loadImageForPdf(issuer.logoUrl) : Promise.resolve(null),
    issuer.showStampBlock && issuer.stampImageUrl ? loadImageForPdf(issuer.stampImageUrl) : Promise.resolve(null),
  ]);

  const leftMargin = issuer.templateId === 'minimal_stripe' ? 17 : 16;
  const rightMargin = 16;
  const contentWidth = pageWidth - leftMargin - rightMargin;

  const isModernBanner = issuer.templateId === 'modern_clean';
  const headerTop = isModernBanner ? 8.5 : 17;
  const logoSize = isModernBanner ? 24 : 25;

  if (issuer.showLogoOnDocuments) {
    if (logoImg) {
      doc.setDrawColor(...issuer.accentRgb);
      doc.setFillColor(255, 255, 255);
      doc.setLineWidth(0.5);
      doc.rect(leftMargin, headerTop, logoSize, logoSize, 'FD');
      try {
        doc.addImage(logoImg.dataUrl, logoImg.format, leftMargin + 0.5, headerTop + 0.5, logoSize - 1, logoSize - 1);
      } catch {
        // ignore rendering errors gracefully
      }
    } else {
      doc.setFillColor(isModernBanner ? 255 : issuer.primaryRgb[0], isModernBanner ? 255 : issuer.primaryRgb[1], isModernBanner ? 255 : issuer.primaryRgb[2]);
      doc.setDrawColor(...issuer.accentRgb);
      doc.setLineWidth(0.6);
      doc.rect(leftMargin, headerTop, logoSize, logoSize, 'FD');
      doc.setTextColor(...(isModernBanner ? issuer.primaryRgb : issuer.accentRgb));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(getInitials(issuer.nomCommercial), leftMargin + logoSize / 2, headerTop + logoSize / 2 + 2, {
        align: 'center',
      });
    }
  }

  const infoX = issuer.showLogoOnDocuments ? leftMargin + logoSize + 5 : leftMargin;
  const infoTextColor: [number, number, number] = isModernBanner ? [255, 255, 255] : issuer.primaryRgb;
  const infoSubColor: [number, number, number] = isModernBanner ? [226, 232, 240] : [71, 85, 105];

  doc.setTextColor(...infoTextColor);
  doc.setFont(issuer.templateId === 'prestige_geometric' || issuer.templateId === 'executive_classic' ? 'times' : 'helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(sanitizePdfText(issuer.nomCommercial), infoX, headerTop + 5);

  const companyMetaLine = [
    issuer.raisonSociale !== issuer.nomCommercial ? issuer.raisonSociale : '',
    issuer.formeJuridique,
  ]
    .filter(Boolean)
    .join(' · ');

  let infoLineY = headerTop + 10;
  if (companyMetaLine) {
    const metaTextColor: [number, number, number] = isModernBanner ? [241, 245, 249] : [51, 65, 85];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...metaTextColor);
    doc.text(sanitizePdfText(companyMetaLine), infoX, infoLineY);
    infoLineY += 4.3;
  }

  const addressLine = [
    issuer.capitalSocial ? `Capital : ${issuer.capitalSocial}` : '',
    issuer.siegeSocial ? `Siège : ${issuer.siegeSocial}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...infoSubColor);
  if (addressLine) {
    doc.text(sanitizePdfText(addressLine), infoX, infoLineY);
    infoLineY += 4.1;
  }

  const regLine = [
    issuer.rccm ? `RCCM : ${issuer.rccm}` : '',
    issuer.ninea ? `NINEA : ${issuer.ninea}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (regLine) {
    doc.text(sanitizePdfText(regLine), infoX, infoLineY);
    infoLineY += 4.1;
  }

  const contactLine = [
    issuer.telephone ? `Tél. : ${issuer.telephone}` : '',
    issuer.email ? `E-mail : ${issuer.email}` : '',
    issuer.website || '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (contactLine) {
    doc.text(sanitizePdfText(contactLine), infoX, infoLineY);
  }

  // Titre du document
  const titleY = isModernBanner ? 55 : 54;
  doc.setTextColor(...issuer.primaryRgb);
  doc.setFont(issuer.templateId === 'prestige_geometric' || issuer.templateId === 'executive_classic' ? 'times' : 'helvetica', 'bold');
  const titleText = sanitizePdfText(input.docType.toUpperCase());
  doc.setFontSize(titleText.length > 14 ? 19 : 24);
  doc.text(titleText, leftMargin, titleY);

  doc.setDrawColor(...issuer.accentRgb);
  doc.setLineWidth(0.8);
  doc.line(leftMargin, titleY + 2.8, leftMargin + 72, titleY + 2.8);

  // Bloc 2 colonnes : Références à gauche | Client à droite
  const metaStartY = titleY + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('N° :', leftMargin, metaStartY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  doc.text(sanitizePdfText(input.docNumber || '000001'), leftMargin + 24, metaStartY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('Date :', leftMargin, metaStartY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  doc.text(formatCommercialDate(input.date), leftMargin + 24, metaStartY + 6);

  const isQuote = input.docType.includes('DEVIS');
  const dueLbl = sanitizePdfText(input.dueLabel || (isQuote ? 'Validité :' : 'Échéance :'));
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...issuer.primaryRgb);
  doc.text(dueLbl, leftMargin, metaStartY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  doc.text(
    input.dueDateOrValidity
      ? formatCommercialDate(input.dueDateOrValidity)
      : isQuote
      ? issuer.quoteValidityLabel
      : 'À réception',
    leftMargin + 24,
    metaStartY + 12,
  );

  if (input.reference) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...issuer.primaryRgb);
    doc.text('Dossier :', leftMargin, metaStartY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...issuer.textRgb);
    doc.text(sanitizePdfText(input.reference), leftMargin + 24, metaStartY + 18);
  }

  // Colonne Client à droite
  const clientX = 114;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('Client :', clientX, metaStartY);

  const clientDisplayName = sanitizePdfText(
    input.client.company && input.client.company !== input.client.name
      ? `${input.client.company} (${input.client.name})`
      : input.client.company || input.client.name || 'Client',
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Nom :', clientX, metaStartY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  const wrappedName = doc.splitTextToSize(clientDisplayName, 64);
  doc.text(wrappedName[0] || clientDisplayName, clientX + 18, metaStartY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('Adresse :', clientX, metaStartY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  const addr = sanitizePdfText(input.client.address || input.client.email || issuer.cityCountry || '-');
  const wrappedAddr = doc.splitTextToSize(addr, 64);
  doc.text(wrappedAddr[0] || addr, clientX + 18, metaStartY + 12);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('Ville :', clientX, metaStartY + 18);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...issuer.textRgb);
  doc.text(sanitizePdfText(input.client.city || issuer.cityCountry || 'Sénégal'), clientX + 18, metaStartY + 18);

  let tableStartY = metaStartY + 26;
  const docHeaderNote = isQuote ? issuer.quoteHeaderNote : issuer.invoiceHeaderNote;
  if (input.subject || docHeaderNote) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...issuer.textRgb);
    const subjText = [
      input.subject ? `Objet : ${input.subject}` : '',
      docHeaderNote || '',
    ]
      .filter(Boolean)
      .join(' · ');
    const subjLines = doc.splitTextToSize(sanitizePdfText(subjText), contentWidth);
    doc.text(subjLines, leftMargin, tableStartY);
    tableStartY += subjLines.length * 4.5 + 2;
  }

  // Tableau principal
  const tableRows: string[][] = input.lines.map((line) => [
    sanitizePdfText(line.details ? `${line.label}\n${line.details}` : line.label),
    String(line.quantity),
    formatCommercialFcfa(line.unitPriceHt),
    formatCommercialFcfa(line.totalHt),
  ]);

  while (tableRows.length < 4) {
    tableRows.push(['', '', '', '']);
  }

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: leftMargin, right: rightMargin },
    theme: issuer.templateId === 'modern_clean' ? 'striped' : 'grid',
    head: [['Désignation', 'Quantité', 'PU HT', 'Montant HT']],
    body: tableRows,
    headStyles: {
      fillColor: issuer.tableHeaderRgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9.2,
      halign: 'center',
      cellPadding: 3,
      lineColor: issuer.tableHeaderRgb,
      lineWidth: 0.25,
    },
    bodyStyles: {
      textColor: issuer.textRgb,
      fontSize: 8.6,
      lineColor: [185, 194, 206],
      lineWidth: 0.25,
      cellPadding: 2.8,
      minCellHeight: 8.5,
    },
    alternateRowStyles: {
      fillColor: issuer.surfaceTintRgb,
    },
    columnStyles: {
      0: { cellWidth: contentWidth - 100, halign: 'left' },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 38, halign: 'right' },
      3: { cellWidth: 40, halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
    tableStartY + 46;

  const vatRateDisplay =
    typeof input.totals.vatRatePercent === 'number'
      ? input.totals.vatRatePercent
      : input.totals.ht > 0 && input.totals.tva > 0
      ? Math.round((input.totals.tva / input.totals.ht) * 100)
      : 18;

  const summaryRows: Array<[string, string]> = [
    ['Sous-total HT', formatCommercialFcfa(input.totals.ht)],
    [`TVA (${vatRateDisplay} %)`, formatCommercialFcfa(input.totals.tva)],
    ['Total TTC', formatCommercialFcfa(input.totals.ttc)],
  ];
  if (typeof input.totals.paid === 'number' && input.totals.paid > 0) {
    summaryRows.push(['Déjà réglé', formatCommercialFcfa(input.totals.paid)]);
    summaryRows.push([
      'Reste à payer',
      formatCommercialFcfa(input.totals.remaining ?? Math.max(0, input.totals.ttc - input.totals.paid)),
    ]);
  }

  autoTable(doc, {
    startY: lastTableY,
    margin: { left: leftMargin + (contentWidth - 78), right: rightMargin },
    theme: 'grid',
    body: summaryRows,
    bodyStyles: {
      fontSize: 8.8,
      lineColor: [185, 194, 206],
      lineWidth: 0.25,
      cellPadding: 2.8,
    },
    columnStyles: {
      0: { cellWidth: 38, halign: 'left', fontStyle: 'bold', textColor: issuer.textRgb },
      1: { cellWidth: 40, halign: 'right', fontStyle: 'bold', textColor: issuer.textRgb },
    },
    didParseCell: (hookData) => {
      if (hookData.row.index === 2) {
        hookData.cell.styles.fillColor = issuer.tableHeaderRgb;
        hookData.cell.styles.textColor = [255, 255, 255];
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fontSize = 9.2;
      }
      if (hookData.row.index === 4) {
        hookData.cell.styles.textColor = [180, 83, 9];
      }
    },
  });

  // Conditions de paiement + RIB / Mobile Money à gauche
  const termsY = lastTableY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...issuer.primaryRgb);
  doc.text('Conditions de paiement :', leftMargin, termsY);

  doc.setDrawColor(...issuer.accentRgb);
  doc.setLineWidth(0.45);
  doc.line(leftMargin, termsY + 2, leftMargin + 72, termsY + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const resolvedTerms =
    input.paymentTerms ||
    (isQuote ? issuer.quotePaymentTerms : issuer.invoicePaymentTerms);
  const wrappedTerms = doc.splitTextToSize(sanitizePdfText(resolvedTerms), contentWidth - 86);
  doc.text(wrappedTerms, leftMargin, termsY + 6.8);

  let extraLeftY = termsY + 6.8 + wrappedTerms.length * 4;
  const bankingDetails = [
    issuer.bankName || issuer.bankIban
      ? `Banque : ${[issuer.bankName, issuer.bankIban].filter(Boolean).join(' · ')}`
      : '',
    issuer.mobileMoneyInfo ? `Mobile Money : ${issuer.mobileMoneyInfo}` : '',
  ].filter(Boolean);

  if (bankingDetails.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(30, 41, 59);
    for (const line of bankingDetails) {
      const wrappedBank = doc.splitTextToSize(sanitizePdfText(line), contentWidth - 86);
      doc.text(wrappedBank, leftMargin, extraLeftY + 2);
      extraLeftY += wrappedBank.length * 3.8 + 1;
    }
  }

  if (input.notes) {
    const wrappedNotes = doc.splitTextToSize(sanitizePdfText(`Notes : ${input.notes}`), contentWidth - 86);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(wrappedNotes.slice(0, 3), leftMargin, extraLeftY + 2.5);
  }

  // Bloc Cachet / Signature à droite (si activé)
  const summaryFinalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
    termsY + 26;

  if (issuer.showStampBlock) {
    const sigX = leftMargin + contentWidth - 52;
    const sigY = Math.max(summaryFinalY + 6, termsY + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...issuer.primaryRgb);
    doc.text(sanitizePdfText(issuer.signatureCaption || 'La Direction'), sigX + 24, Math.min(sigY, 232), {
      align: 'center',
    });
    if (stampImg) {
      try {
        doc.addImage(stampImg.dataUrl, stampImg.format, sigX + 7, Math.min(sigY + 2, 234), 34, 18);
      } catch {
        // ignore stamp errors
      }
    } else {
      doc.setDrawColor(...issuer.accentRgb);
      doc.setLineWidth(0.35);
      doc.roundedRect(sigX + 2, Math.min(sigY + 3, 235), 44, 16, 2, 2, 'S');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('Cachet & Signature', sigX + 24, Math.min(sigY + 12, 244), { align: 'center' });
    }
  }

  // Mention de remerciement
  const thanksY = Math.max(summaryFinalY + 14, 244);
  doc.setFont('times', 'italic');
  doc.setFontSize(11);
  doc.setTextColor(...issuer.primaryRgb);
  doc.text(sanitizePdfText(issuer.thankYouText), leftMargin, Math.min(thanksY, 254));

  // Pied de page administratif complet (PROFIL ENTREPRISE EXCLUSIF)
  const footerStartY = 264;
  doc.setDrawColor(...issuer.accentRgb);
  doc.setLineWidth(0.45);
  doc.line(
    leftMargin,
    footerStartY - 3,
    pageWidth - (issuer.templateId === 'prestige_geometric' && issuer.showDecorativeShapes ? 58 : rightMargin),
    footerStartY - 3,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...issuer.primaryRgb);
  const footerHeader =
    issuer.raisonSociale && issuer.raisonSociale !== issuer.nomCommercial
      ? `${issuer.raisonSociale} - ${issuer.nomCommercial}`
      : issuer.nomCommercial;
  doc.text(sanitizePdfText(footerHeader), leftMargin, footerStartY + 1);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const line2 =
    issuer.pdfFooterText ||
    [
      issuer.formeJuridique,
      issuer.capitalSocial ? `Capital : ${issuer.capitalSocial}` : '',
      issuer.siegeSocial ? `Siège : ${issuer.siegeSocial}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  if (line2) {
    doc.text(sanitizePdfText(line2), leftMargin, footerStartY + 5);
  }

  const line3 = [
    issuer.siegeSocial && issuer.pdfFooterText ? `Siège : ${issuer.siegeSocial}` : '',
    issuer.rccm ? `RCCM : ${issuer.rccm}` : '',
    issuer.ninea ? `NINEA : ${issuer.ninea}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (line3) {
    doc.text(sanitizePdfText(line3), leftMargin, footerStartY + 9);
  }

  const line4 = [
    issuer.telephone ? `Tél. : ${issuer.telephone}` : '',
    issuer.email ? `E-mail : ${issuer.email}` : '',
    issuer.website || '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (line4) {
    doc.text(sanitizePdfText(line4), leftMargin, footerStartY + 13);
  }

  return doc;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function downloadCommercialDocumentPdf(
  input: CommercialDocumentPdfInput,
  overrideDocConfig?: EnterpriseDocumentBrandingConfig | null,
): Promise<void> {
  const doc = await buildCommercialDocumentPdf(input, overrideDocConfig);
  const safeType = input.docType.replace(/\s+/g, '_');
  const safeNum = (input.docNumber || '000001').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeType}_${safeNum}.pdf`);
}

export async function generateCommercialDocumentPdfBase64(
  input: CommercialDocumentPdfInput,
  overrideDocConfig?: EnterpriseDocumentBrandingConfig | null,
): Promise<{ base64: string; fileName: string }> {
  const doc = await buildCommercialDocumentPdf(input, overrideDocConfig);
  const safeType = input.docType.replace(/\s+/g, '_');
  const safeNum = (input.docNumber || '000001').replace(/[^a-zA-Z0-9_-]/g, '_');
  const arrayBuffer = doc.output('arraybuffer');
  return {
    base64: arrayBufferToBase64(arrayBuffer),
    fileName: `${safeType}_${safeNum}.pdf`,
  };
}
