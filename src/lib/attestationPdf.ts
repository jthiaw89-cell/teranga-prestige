import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { buildAttestationVerifyUrl } from '../components/ui/VerifiableQrCode';
import {
  loadImageForPdf,
  resolveActiveIssuerProfile,
  sanitizePdfText,
} from './commercialDocumentPdf';

export interface AttestationPdfPayload {
  certificateNumber: string;
  recipientName: string;
  recipientRoleOrDepartment?: string;
  organizationName: string;
  courseTitle: string;
  instructorName: string;
  modalityLabel: string;
  durationHours: number;
  issuedAt: string;
  issuedBy?: string;
  mention?: string;
}

export function formatLongFrenchDate(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(iso);
  const day = String(d.getDate()).padStart(2, '0');
  const monthRaw = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(d);
  const month = monthRaw.charAt(0).toUpperCase() + monthRaw.slice(1);
  return sanitizePdfText(`${day} ${month} ${d.getFullYear()}`);
}

function drawGoldMedal(doc: jsPDF, cx: number, cy: number) {
  // Two golden ribbons hanging beneath the rosette
  doc.setFillColor(218, 178, 84);
  doc.triangle(cx - 5.5, cy + 7, cx - 1, cy + 7, cx - 7, cy + 16.5, 'F');
  doc.triangle(cx - 1, cy + 7, cx - 3.5, cy + 13.5, cx - 7, cy + 16.5, 'F');
  doc.setFillColor(196, 150, 58);
  doc.triangle(cx + 1, cy + 7, cx + 5.5, cy + 7, cx + 7, cy + 16.5, 'F');
  doc.triangle(cx + 1, cy + 7, cx + 3.5, cy + 13.5, cx + 7, cy + 16.5, 'F');

  // Scalloped outer petals
  doc.setFillColor(200, 154, 62);
  const petals = 16;
  for (let i = 0; i < petals; i++) {
    const angle = (i * 2 * Math.PI) / petals;
    const px = cx + Math.cos(angle) * 8.4;
    const py = cy + Math.sin(angle) * 8.4;
    doc.circle(px, py, 1.8, 'F');
  }

  // Outer & inner medal discs
  doc.setFillColor(226, 187, 94);
  doc.circle(cx, cy, 8.2, 'F');
  doc.setDrawColor(174, 128, 42);
  doc.setLineWidth(0.45);
  doc.circle(cx, cy, 6.6, 'S');
  doc.setFillColor(240, 210, 126);
  doc.circle(cx, cy, 5.4, 'F');
  doc.setDrawColor(192, 144, 52);
  doc.setLineWidth(0.3);
  doc.circle(cx, cy, 4.3, 'S');
}

function drawFloralFiligree(
  doc: jsPDF,
  originX: number,
  originY: number,
  dirX: 1 | -1,
  dirY: 1 | -1,
  scale = 1,
) {
  doc.setDrawColor(206, 160, 68);
  doc.setFillColor(206, 160, 68);
  doc.setLineWidth(0.55);

  const spirals = [
    { x: 10, y: 8, r: 5.2 },
    { x: 22, y: 12, r: 4.1 },
    { x: 14, y: 21, r: 3.8 },
    { x: 33, y: 8, r: 2.9 },
    { x: 7, y: 31, r: 3.1 },
  ];

  for (const sp of spirals) {
    const sx = originX + dirX * sp.x * scale;
    const sy = originY + dirY * sp.y * scale;
    doc.circle(sx, sy, sp.r * scale, 'S');
    doc.circle(sx + dirX * 1.2 * scale, sy + dirY * 1.2 * scale, sp.r * 0.48 * scale, 'S');
  }

  // Decorative curved stems & leaf accents
  doc.line(originX, originY, originX + dirX * 38 * scale, originY + dirY * 12 * scale);
  doc.line(originX, originY, originX + dirX * 14 * scale, originY + dirY * 36 * scale);
  doc.circle(originX + dirX * 28 * scale, originY + dirY * 16 * scale, 1.3 * scale, 'F');
  doc.circle(originX + dirX * 19 * scale, originY + dirY * 27 * scale, 1.1 * scale, 'F');
  doc.circle(originX + dirX * 39 * scale, originY + dirY * 6 * scale, 0.9 * scale, 'F');
}

function drawBaobabWatermark(doc: jsPDF, cx: number, baseY: number) {
  // Faint parchment baobab silhouette on the bottom-right of the white panel
  doc.setFillColor(242, 234, 214);
  doc.setDrawColor(242, 234, 214);

  // Trunk
  doc.triangle(cx - 10, baseY, cx + 10, baseY, cx + 5.5, baseY - 46, 'F');
  doc.triangle(cx - 10, baseY, cx + 5.5, baseY - 46, cx - 5.5, baseY - 46, 'F');

  // Main branches
  doc.setLineWidth(3.2);
  doc.line(cx, baseY - 43, cx - 20, baseY - 58);
  doc.line(cx, baseY - 43, cx + 18, baseY - 59);
  doc.line(cx, baseY - 45, cx - 4, baseY - 64);
  doc.line(cx, baseY - 45, cx + 7, baseY - 63);

  // Layered baobab canopy clusters
  const canopy = [
    { x: cx - 22, y: baseY - 60, rx: 12, ry: 4.8 },
    { x: cx + 20, y: baseY - 60, rx: 12, ry: 4.8 },
    { x: cx - 6, y: baseY - 66, rx: 14, ry: 5.5 },
    { x: cx + 9, y: baseY - 65, rx: 13, ry: 5.2 },
    { x: cx, y: baseY - 70, rx: 15, ry: 5.0 },
  ];
  for (const c of canopy) {
    doc.ellipse(c.x, c.y, c.rx, c.ry, 'F');
  }
}

/**
 * Génère et télécharge immédiatement une attestation officielle PDF
 * fidèle au modèle TERANGA PRESTIGE (panneau gauche marine + logo or,
 * panneau droit blanc avec médaille or, filigranes et QR code vérifiable).
 */
export async function downloadAttestationPdf(payload: AttestationPdfPayload): Promise<void> {
  const issuer = resolveActiveIssuerProfile();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm

  const leftPanelWidth = 98;
  const goldBarWidth = 4.5;
  const rightPanelX = leftPanelWidth + goldBarWidth; // 102.5mm
  const rightPanelWidth = pageWidth - rightPanelX; // 194.5mm
  const rightCenterX = rightPanelX + rightPanelWidth / 2; // 199.75mm

  // Fond blanc panneau droit
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // Panneau gauche aux couleurs de l'entreprise
  doc.setFillColor(...issuer.primaryRgb);
  doc.rect(0, 0, leftPanelWidth, pageHeight, 'F');

  // Bande verticale d'accent séparatrice
  doc.setFillColor(...issuer.accentRgb);
  doc.rect(leftPanelWidth, 0, goldBarWidth, pageHeight, 'F');

  // Logo officiel de l'entreprise centré dans le panneau gauche
  const logoImg = issuer.logoUrl ? await loadImageForPdf(issuer.logoUrl) : null;
  if (logoImg) {
    doc.addImage(logoImg.dataUrl, logoImg.format, 13, 62, 72, 72);
  } else {
    doc.setDrawColor(...issuer.accentRgb);
    doc.setLineWidth(0.9);
    doc.circle(leftPanelWidth / 2, 82, 20, 'S');
    doc.setTextColor(...issuer.accentRgb);
    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    const wrappedBrand = doc.splitTextToSize(sanitizePdfText(issuer.nomCommercial.toUpperCase()), leftPanelWidth - 16);
    doc.text(wrappedBrand.slice(0, 2), leftPanelWidth / 2, 118, { align: 'center' });
  }

  // Ornements dorés : bas gauche du panneau marine & haut droit du panneau blanc
  drawFloralFiligree(doc, 4, pageHeight - 4, 1, -1, 1.08);
  drawFloralFiligree(doc, pageWidth - 4, 4, -1, 1, 1.05);

  // Filigrane baobab subtil en bas à droite
  drawBaobabWatermark(doc, pageWidth - 40, pageHeight);

  // Médaille / sceau doré en haut au centre du panneau droit
  drawGoldMedal(doc, rightCenterX, 24);

  // Titre principal ATTESTATION en lettres capitales serif or
  doc.setTextColor(200, 152, 64);
  doc.setFont('times', 'bold');
  doc.setFontSize(31);
  doc.text('ATTESTATION', rightCenterX, 56, { align: 'center' });

  // Sous-mention "Nous certifions que"
  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(13.5);
  doc.text('Nous certifions que', rightCenterX, 68, { align: 'center' });

  // Nom du bénéficiaire
  doc.setTextColor(11, 30, 51);
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  const recipientDisplay = sanitizePdfText(payload.recipientName);
  const wrappedName = doc.splitTextToSize(recipientDisplay, rightPanelWidth - 36);
  doc.text(wrappedName, rightCenterX, 80, { align: 'center' });

  const nameOffset = Math.max(0, (wrappedName.length - 1) * 8);
  let cursorY = 89 + nameOffset;

  const deptAndOrg = [payload.recipientRoleOrDepartment, payload.organizationName]
    .filter(Boolean)
    .map((v) => sanitizePdfText(v))
    .join(' - ');
  if (deptAndOrg) {
    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    doc.setTextColor(71, 85, 105);
    doc.text(deptAndOrg, rightCenterX, cursorY, { align: 'center' });
    cursorY += 8;
  } else {
    cursorY += 3;
  }

  // Corps narratif de certification (fidèle au style éditorial du modèle)
  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(12.5);

  const courseLine = sanitizePdfText(
    `a participé avec succès à la formation « ${payload.courseTitle} » de ${issuer.nomCommercial}, en vue de renforcer ses capacités professionnelles (${payload.durationHours} heures · ${payload.modalityLabel}).`,
  );
  const wrappedBody = doc.splitTextToSize(courseLine, rightPanelWidth - 40);
  doc.text(wrappedBody, rightCenterX, cursorY + 3, {
    align: 'center',
    lineHeightFactor: 1.42,
  });

  const bodyEndY = cursorY + 3 + wrappedBody.length * 6.5;

  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const secondaryMeta = sanitizePdfText(
    `Formateur référent : ${payload.instructorName}${
      payload.mention ? ` · ${payload.mention}` : ''
    }`,
  );
  const wrappedSecondary = doc.splitTextToSize(secondaryMeta, rightPanelWidth - 44);
  doc.text(wrappedSecondary, rightCenterX, Math.min(bodyEndY + 5, 152), { align: 'center' });

  // Pied de page du panneau droit : Lieu/Date/Réf à gauche | Signature au centre-droit | QR à droite
  const footerBaseY = 173;
  const leftTextX = rightPanelX + 14;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(sanitizePdfText(issuer.nomCommercial), leftTextX, footerBaseY);
  doc.text(`Dakar, le ${formatLongFrenchDate(payload.issuedAt)}`, leftTextX, footerBaseY + 5.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(sanitizePdfText(`N° ${payload.certificateNumber}`), leftTextX, footerBaseY + 12);

  // Bloc Signature centré sur la partie droite avant le QR code
  const sigCenterX = rightCenterX + 18;
  doc.setDrawColor(...issuer.accentRgb);
  doc.setLineWidth(0.5);
  doc.line(sigCenterX - 22, footerBaseY + 2.5, sigCenterX + 22, footerBaseY + 2.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Signature', sigCenterX, footerBaseY + 7.5, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    sanitizePdfText(payload.issuedBy || `Direction Formation · ${issuer.nomCommercial}`),
    sigCenterX,
    footerBaseY + 12.5,
    { align: 'center' },
  );

  // QR Code d'authenticité en bas à droite
  try {
    const verifyUrl = buildAttestationVerifyUrl(payload.certificateNumber);
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 300,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1E33', light: '#FFFFFF' },
    });
    const qrSize = 24;
    const qrX = pageWidth - qrSize - 11;
    const qrY = pageHeight - qrSize - 14;
    doc.setDrawColor(200, 152, 64);
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.4);
    doc.roundedRect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3, 1.5, 1.5, 'FD');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Vérification QR', qrX + qrSize / 2, qrY + qrSize + 4.8, { align: 'center' });
  } catch {
    // fallback if canvas QR generation fails
  }

  const safeCode = payload.certificateNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Attestation_${safeCode}.pdf`);
}
