import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  NgoBudgetLine,
  NgoCurrency,
  NgoGeneratedDonorReport,
  NgoIndicator,
  NgoProject,
  NgoProjectStatus,
  NgoRoleCode,
} from '../../types';

export function formatDateFr(value?: string): string {
  if (!value) return '—';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const y = dt.getFullYear();
  return `${d}/${m}/${y}`;
}

function formatNumberAsciiSpace(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${String(Math.abs(safe)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
}

export function formatMoney(amount: number, currency: NgoCurrency = 'FCFA'): string {
  const formatted = formatNumberAsciiSpace(amount);
  if (currency === 'EUR') return `${formatted} €`;
  if (currency === 'USD') return `$${formatted}`;
  return `${formatted} FCFA`;
}

export const PROJECT_STATUS_META: Record<
  NgoProjectStatus,
  { label: string; textClass: string }
> = {
  MONTAGE: { label: 'Montage', textClass: 'text-amber-700 dark:text-amber-300' },
  ACTIF: { label: 'Actif', textClass: 'text-emerald-700 dark:text-emerald-300' },
  CLOTURE: { label: 'Clôture', textClass: 'text-orange-700 dark:text-orange-300' },
  TERMINE: { label: 'Terminé', textClass: 'text-gray-600 dark:text-gray-400' },
};

export const REGION_LABELS: Record<NgoProject['regionCode'], string> = {
  DAKAR: 'Dakar',
  THIES: 'Thiès',
  SAINT_LOUIS: 'Saint-Louis',
  MATAM: 'Matam',
  TAMBACOUNDA: 'Tambacounda',
  KOLDA: 'Kolda',
  ZIGUINCHOR: 'Ziguinchor',
  KAOLACK: 'Kaolack',
};

export const NGO_ROLE_LABELS: Record<NgoRoleCode, string> = {
  NGO_COUNTRY_DIRECTOR: 'Directeur Pays',
  NGO_PROJECT_MANAGER: 'Responsable de Projet',
  NGO_FINANCE_ADMIN: 'Responsable Admin & Financier',
  NGO_MEAL: 'Responsable Suivi-Évaluation (S&E)',
  NGO_FIELD_AGENT: 'Agent de Terrain',
  NGO_DONOR: 'Bailleur (Accès Externe)',
  NGO_PARTNER: 'Partenaire / Sous-bénéficiaire',
  NGO_BOARD: 'Administrateur / Conseil',
  NGO_AUDITOR: 'Auditeur / Commissaire aux comptes',
  NGO_VOLUNTEER: 'Bénévole / Consultant / Stagiaire',
};

export function exportDonorReportPdf(params: {
  report: NgoGeneratedDonorReport;
  project?: NgoProject;
  donorName: string;
  budgetLines: NgoBudgetLine[];
  indicators: NgoIndicator[];
}): void {
  const { report, project, donorName, budgetLines, indicators } = params;
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text(`Rapport Bailleur - ${donorName}`, 14, 18);
  doc.setFontSize(10);
  doc.text(
    `Projet : ${project ? `${project.code} · ${project.title}` : report.projectId}`,
    14,
    26,
  );
  doc.text(
    `Période : ${report.periodLabel} · Type : ${report.reportType} · Devise : ${report.currency} (Taux : ${report.fxRateApplied})`,
    14,
    32,
  );
  doc.text(
    `Budget converti : ${formatMoney(report.totalBudgetConverted, report.currency)} · Dépensé converti : ${formatMoney(report.totalSpentConverted, report.currency)}`,
    14,
    38,
  );
  doc.text(`Généré le ${formatDateFr(report.generatedAt)} par ${report.generatedBy}`, 14, 44);

  if (report.narrativeSummary) {
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(report.narrativeSummary, 180) as string[];
    doc.text(lines.slice(0, 5), 14, 52);
  }

  autoTable(doc, {
    startY: 68,
    head: [['Code', 'Ligne budgétaire', 'Prévu (FCFA)', 'Engagé (FCFA)', 'Dépensé (FCFA)', 'Solde (FCFA)']],
    body: budgetLines.map((b) => [
      b.code,
      b.label,
      formatNumberAsciiSpace(b.plannedFcfa),
      formatNumberAsciiSpace(b.committedFcfa),
      formatNumberAsciiSpace(b.spentFcfa),
      formatNumberAsciiSpace(b.plannedFcfa - b.spentFcfa),
    ]),
    styles: { fontSize: 8 },
  });

  const lastY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 10;
  if (indicators.length > 0) {
    autoTable(doc, {
      startY: lastY,
      head: [['Code', 'Indicateur', 'Cible', 'Réalisé', 'Unité', 'Statut']],
      body: indicators.map((ind) => [
        ind.code,
        ind.label,
        String(ind.targetValue),
        String(ind.actualValue),
        ind.unit,
        ind.status,
      ]),
      styles: { fontSize: 8 },
    });
  }

  doc.save(`Rapport_${project?.code || 'ONG'}_${report.periodLabel.replace(/\s+/g, '_')}.pdf`);
}

export function exportCsvRows(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[;"\n,]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escapeCell).join(';'),
    ...rows.map((row) => row.map(escapeCell).join(';')),
  ].join('\n');
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
