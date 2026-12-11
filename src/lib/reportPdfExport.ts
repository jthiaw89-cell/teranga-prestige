import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getActiveWhiteLabelConfig, hexToRgbTuple } from './brandingTheme';
import { resolveActiveIssuerProfile } from './commercialDocumentPdf';
import type {
  ContractRecord,
  ContractStatus,
  ContractType,
  InstructorModuleReport,
  InstructorModuleReportStatus,
  PvPresenceStatus,
  PvRecord,
  PvStatus,
  PvType,
  TrainingModality,
  WorkReportRecord,
  WorkReportStatus,
  WorkReportType,
} from '../types';

function resolveReportBranding(fallbackOrgName: string) {
  const wl = getActiveWhiteLabelConfig();
  const issuer = resolveActiveIssuerProfile(undefined, undefined, 'REPORT');
  return {
    orgName: issuer.isWhiteLabel ? issuer.nomCommercial : wl?.displayName?.trim() || fallbackOrgName,
    headerLabel: issuer.reportHeaderLabel || '',
    bannerRgb: issuer.primaryRgb || (wl?.secondaryColor ? hexToRgbTuple(wl.secondaryColor) : ([15, 23, 42] as [number, number, number])),
    accentRgb: issuer.accentRgb || (wl?.useWhiteLabelColors && wl.primaryColor ? hexToRgbTuple(wl.primaryColor) : ([16, 185, 129] as [number, number, number])),
    tableHeaderRgb: issuer.tableHeaderRgb || issuer.primaryRgb,
    textRgb: issuer.textRgb || ([15, 23, 42] as [number, number, number]),
    surfaceTintRgb: issuer.surfaceTintRgb || ([248, 250, 252] as [number, number, number]),
    footerSuffix: issuer.reportFooterText || wl?.pdfFooterText?.trim() || '',
    legalMeta: [issuer.raisonSociale, issuer.rccm, issuer.ninea ? `NINEA ${issuer.ninea}` : ''].filter(Boolean).join(' · '),
  };
}

const TYPE_LABELS: Record<WorkReportType, string> = {
  RAPPORT_MISSION: 'RAPPORT DE MISSION OFFICIEL',
  RAPPORT_TRAVAIL_HEBDO: 'RAPPORT DE TRAVAIL HEBDOMADAIRE',
  RAPPORT_TRAVAIL_MENSUEL: 'RAPPORT D’ACTIVITE MENSUEL',
  RAPPORT_PROJET: 'RAPPORT D’AVANCEMENT PROJET',
  RAPPORT_DIRECTION: 'RAPPORT CONSOLIDE DE DIRECTION',
};

const STATUS_LABELS: Record<WorkReportStatus, string> = {
  BROUILLON: 'Brouillon',
  SOUMIS: 'Soumis pour validation',
  REVISION_DEMANDEE: 'Révision demandée',
  VALIDE: 'Validé & Approuvé',
  ARCHIVE: 'Archivé',
};

function pdfSafe(value: string): string {
  return String(value || '')
    .replace(/\u202f|\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022/g, '-');
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || fallback;
}

export function exportWorkReportPdf(
  report: WorkReportRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): string {
  const brand = resolveReportBranding(organizationName);
  const resolvedOrgName = brand.orgName;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;

  // Institutional Header Banner
  doc.setFillColor(...brand.bannerRgb);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...brand.accentRgb);
  doc.rect(0, 34, pageWidth, 1.5, 'F');

  doc.setTextColor(...brand.accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    pdfSafe(brand.headerLabel ? `${TYPE_LABELS[report.type]} · ${brand.headerLabel}` : TYPE_LABELS[report.type]),
    margin,
    10,
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text(pdfSafe(resolvedOrgName.toUpperCase()), margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  const titleLines = doc.splitTextToSize(pdfSafe(report.title), 125);
  doc.text(titleLines.slice(0, 2), margin, 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(`N° ${report.reference}`), pageWidth - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...brand.accentRgb);
  doc.text(pdfSafe(`Statut : ${STATUS_LABELS[report.status]}`), pageWidth - margin, 19, { align: 'right' });
  doc.setTextColor(226, 232, 240);
  doc.text(pdfSafe(`Complétude : ${report.completenessPct}%`), pageWidth - margin, 25.5, { align: 'right' });

  // Metadata Table
  autoTable(doc, {
    startY: 42,
    head: [['REDACTEUR & ENTITE', 'CADRE, PERIODE & REFERENCES']],
    body: [
      [
        pdfSafe(
          `Auteur : ${report.authorName}\nFonction : ${report.authorJobTitle} (${report.authorRole})\nDépartement : ${report.department}`,
        ),
        pdfSafe(
          `Période : ${report.periodLabel} (${report.startDate} au ${report.endDate})\nLieu / Site : ${report.location || 'Siège'}\n${report.linkedMissionRef ? `Ordre de mission : ${report.linkedMissionRef}` : 'Rapport d’activité interne'}${report.linkedTaskCodes.length > 0 ? `\nTâches liées : ${report.linkedTaskCodes.join(', ')}` : ''}`,
        ),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.2, textColor: brand.textRgb, lineColor: [203, 213, 225] },
    headStyles: { fillColor: brand.surfaceTintRgb, textColor: brand.bannerRgb, fontStyle: 'bold' },
  });

  let cursorY = getLastTableY(doc, 82) + 6;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 22) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const renderSection = (heading: string, bodyText: string, highlight = false) => {
    const clean = pdfSafe(bodyText || 'Non renseigné.');
    const wrapped = doc.splitTextToSize(clean, maxWidth - (highlight ? 6 : 0));
    const blockHeight = 8 + wrapped.length * 4.5 + 4;
    ensureSpace(Math.min(blockHeight, 48));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe(heading), margin, cursorY);
    cursorY += 4.5;

    if (highlight) {
      const boxHeight = wrapped.length * 4.5 + 6;
      doc.setFillColor(...brand.surfaceTintRgb);
      doc.setDrawColor(...brand.accentRgb);
      doc.roundedRect(margin, cursorY - 2, maxWidth, boxHeight, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...brand.textRgb);
      doc.text(wrapped, margin + 3, cursorY + 3);
      cursorY += boxHeight + 4;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...brand.textRgb);
      for (const line of wrapped) {
        if (cursorY > pageHeight - 20) {
          doc.addPage();
          cursorY = 18;
        }
        doc.text(line, margin, cursorY);
        cursorY += 4.5;
      }
      cursorY += 4;
    }
  };

  renderSection('SYNTHESE EXECUTIVE', report.executiveSummary, true);
  renderSection('1. CONTEXTE & OBJECTIFS', report.contextAndObjectives);
  renderSection('2. ACTIVITES REALISEES & LIVRABLES', report.activitiesAndDeliverables);
  renderSection('3. DIFFICULTES, ECARTS & RISQUES', report.difficultiesAndRisks);
  renderSection('4. RECOMMANDATIONS & PROCHAINES ETAPES', report.recommendationsAndNextSteps);

  if (report.kpis.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('5. INDICATEURS CHIFFRES (KPI)'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Indicateur', 'Cible', 'Réalisé', 'Unité', 'Statut']],
      body: report.kpis.map((k) => [
        pdfSafe(k.label),
        pdfSafe(k.targetValue || '-'),
        pdfSafe(k.actualValue || '-'),
        pdfSafe(k.unit || '-'),
        pdfSafe(k.status),
      ]),
      theme: 'striped',
      styles: { fontSize: 8.3, cellPadding: 2.5, textColor: brand.textRgb },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: brand.surfaceTintRgb },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  if (report.actionPlan.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('6. PLAN D’ACTION & SUIVI'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Action / Décision', 'Responsable', 'Échéance', 'Priorité', 'Statut']],
      body: report.actionPlan.map((a) => [
        pdfSafe(a.action),
        pdfSafe(a.owner || '-'),
        pdfSafe(a.deadline || '-'),
        pdfSafe(a.priority),
        pdfSafe(a.status),
      ]),
      theme: 'grid',
      styles: { fontSize: 8.3, cellPadding: 2.5, textColor: brand.textRgb, lineColor: [226, 232, 240] },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  if (report.attachmentsNote) {
    renderSection('PIECES JOINTES & REFERENCES DOCUMENTAIRES', report.attachmentsNote);
  }

  ensureSpace(32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...brand.bannerRgb);
  doc.text(pdfSafe('CIRCUIT DE REDACTION & VISAS HIERARCHIQUES'), margin, cursorY);
  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Étape', 'Acteur', 'Rôle', 'Date & Heure', 'Observation']],
    body: report.reviewTrail.map((step) => [
      pdfSafe(step.stepLabel),
      pdfSafe(step.actorName),
      pdfSafe(step.actorRole),
      pdfSafe(new Date(step.timestamp).toLocaleString('fr-FR')),
      pdfSafe(step.note || '-'),
    ]),
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2.3, textColor: brand.textRgb, lineColor: [226, 232, 240] },
    headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  // Page numbers & footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${resolvedOrgName} · ${report.reference} · ${brand.footerSuffix || brand.legalMeta || 'Document interne'}`),
      margin,
      pageHeight - 8.5,
    );
    doc.text(pdfSafe(`Page ${p}/${pageCount}`), pageWidth - margin, pageHeight - 8.5, { align: 'right' });
  }

  const fileName = `${report.reference}.pdf`;
  doc.save(fileName);
  return fileName;
}

const MODULE_STATUS_LABELS: Record<InstructorModuleReportStatus, string> = {
  BROUILLON: 'Brouillon',
  FINALISE: 'Finalisé',
  SOUMIS_RESPONSABLE: 'Transmis au Responsable Formation',
};

const MODALITY_PDF_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: 'En ligne',
  HYBRIDE: 'Hybride',
  PRESENTIEL: 'Présentiel',
};

export function exportInstructorModuleReportPdf(
  report: InstructorModuleReport,
  organizationName = 'STUDIO FORMATEUR',
): string {
  const brand = resolveReportBranding(organizationName);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;

  doc.setFillColor(...brand.bannerRgb);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...brand.accentRgb);
  doc.rect(0, 34, pageWidth, 1.5, 'F');

  doc.setTextColor(...brand.accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(pdfSafe(`RAPPORT DE FIN DE MODULE · MODULE ${report.moduleOrder}`), margin, 10);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(pdfSafe(brand.orgName.toUpperCase()), margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  const titleLines = doc.splitTextToSize(pdfSafe(report.title), 125);
  doc.text(titleLines.slice(0, 2), margin, 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(`N° ${report.reference}`), pageWidth - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...brand.accentRgb);
  doc.text(pdfSafe(`Statut : ${MODULE_STATUS_LABELS[report.status]}`), pageWidth - margin, 19, {
    align: 'right',
  });
  doc.setTextColor(226, 232, 240);
  doc.text(pdfSafe(`Date fin module : ${report.moduleEndDate}`), pageWidth - margin, 25.5, {
    align: 'right',
  });

  const presencePct =
    report.enrolledCount > 0 ? Math.round((report.presentCount / report.enrolledCount) * 100) : 0;

  autoTable(doc, {
    startY: 42,
    head: [['COURS & MODULE DISPENSE', 'COHORTE & INDICATEURS PEDAGOGIQUES']],
    body: [
      [
        pdfSafe(
          `Formateur : ${report.instructorName}\nCours : ${report.courseTitle}\nModule ${report.moduleOrder} : ${report.moduleTitle}\nModalité : ${MODALITY_PDF_LABELS[report.modality]} (${report.durationDeliveredHours} h dispensées)`,
        ),
        pdfSafe(
          `Cohorte / Client : ${report.clientOrCohortLabel || report.sessionCohortName || 'Cohorte catalogue'}\nParticipation : ${report.presentCount} / ${report.enrolledCount} présents (${presencePct}%)\nAtteinte des objectifs : ${report.completionRatePct}%\nScore moyen d’évaluation : ${report.averageEvaluationPct}%`,
        ),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.2, textColor: brand.textRgb, lineColor: [203, 213, 225] },
    headStyles: { fillColor: brand.surfaceTintRgb, textColor: brand.bannerRgb, fontStyle: 'bold' },
  });

  let cursorY = getLastTableY(doc, 82) + 7;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 22) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const renderSection = (heading: string, bodyText: string, highlight = false) => {
    const clean = pdfSafe(bodyText || 'Non renseigné.');
    const wrapped = doc.splitTextToSize(clean, maxWidth - (highlight ? 6 : 0));
    const blockHeight = 8 + wrapped.length * 4.5 + 4;
    ensureSpace(Math.min(blockHeight, 48));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe(heading), margin, cursorY);
    cursorY += 4.5;

    if (highlight) {
      const boxHeight = wrapped.length * 4.5 + 6;
      doc.setFillColor(...brand.surfaceTintRgb);
      doc.setDrawColor(...brand.accentRgb);
      doc.roundedRect(margin, cursorY - 2, maxWidth, boxHeight, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...brand.textRgb);
      doc.text(wrapped, margin + 3, cursorY + 3);
      cursorY += boxHeight + 4;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...brand.textRgb);
      for (const line of wrapped) {
        if (cursorY > pageHeight - 20) {
          doc.addPage();
          cursorY = 18;
        }
        doc.text(line, margin, cursorY);
        cursorY += 4.5;
      }
      cursorY += 4;
    }
  };

  renderSection('1. RESUME DE DEROULEMENT & OBJECTIFS ATTEINTS', report.pedagogicalSummary, true);
  renderSection('2. COMPETENCES ACQUISES & POINTS FORTS DU GROUPE', report.acquiredSkillsAndStrengths);
  renderSection('3. DIFFICULTES RENCONTREES & POINTS DE BLOCAGE', report.difficultiesAndBlockers);
  renderSection('4. EVALUATIONS, ATELIERS & TRAVAUX PRATIQUES', report.assessmentsAndExercises);
  renderSection('5. RECOMMANDATIONS POUR LE MODULE SUIVANT', report.recommendationsNextModule);

  if (report.actionItems.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('6. PLAN D’ACTIONS POST-MODULE'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Action à mener', 'Responsable', 'Échéance', 'État']],
      body: report.actionItems.map((a) => [
        pdfSafe(a.label),
        pdfSafe(a.owner || report.instructorName),
        pdfSafe(a.dueDate || '-'),
        pdfSafe(a.done ? 'Réalisée' : 'À faire'),
      ]),
      theme: 'grid',
      styles: { fontSize: 8.3, cellPadding: 2.5, textColor: brand.textRgb, lineColor: [226, 232, 240] },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${report.instructorName} · ${report.reference} · ${report.courseTitle}`),
      margin,
      pageHeight - 8.5,
    );
    doc.text(pdfSafe(`Page ${p}/${pageCount}`), pageWidth - margin, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const fileName = `${report.reference}.pdf`;
  doc.save(fileName);
  return fileName;
}

const PV_TYPE_PDF_LABELS: Record<PvType, string> = {
  PV_REUNION: 'PROCES-VERBAL DE REUNION',
  PV_ASSEMBLEE: 'PROCES-VERBAL D’ASSEMBLEE GENERALE',
  PV_RECEPTION: 'PROCES-VERBAL DE RECEPTION TECHNIQUE',
  PV_CONSTAT: 'PROCES-VERBAL DE CONSTAT / AUDIT',
  PV_PASSATION: 'PROCES-VERBAL DE PASSATION DE SERVICE',
};

const PV_STATUS_PDF_LABELS: Record<PvStatus, string> = {
  BROUILLON: 'Brouillon',
  EN_LECTURE: 'En relecture',
  VALIDE_SIGNE: 'Validé & Signé',
  ARCHIVE: 'Archivé',
};

const PV_PRESENCE_PDF_LABELS: Record<PvPresenceStatus, string> = {
  PRESENT: 'Présent',
  VISIO: 'Visioconférence',
  EXCUSE: 'Excusé',
  ABSENT: 'Absent',
};

function buildPvPdfDocument(
  pv: PvRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): jsPDF {
  const brand = resolveReportBranding(organizationName);
  const resolvedOrgName = brand.orgName;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;

  // Institutional Header Banner
  doc.setFillColor(...brand.bannerRgb);
  doc.rect(0, 0, pageWidth, 35, 'F');
  doc.setFillColor(...brand.accentRgb);
  doc.rect(0, 35, pageWidth, 1.5, 'F');

  doc.setTextColor(...brand.accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(pdfSafe(`PROCES-VERBAL OFFICIEL · ${PV_TYPE_PDF_LABELS[pv.type]}`), margin, 10);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(pdfSafe(resolvedOrgName.toUpperCase()), margin, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(226, 232, 240);
  const titleLines = doc.splitTextToSize(pdfSafe(pv.title), 124);
  doc.text(titleLines.slice(0, 2), margin, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(`N° ${pv.reference}`), pageWidth - margin, 11.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...brand.accentRgb);
  doc.text(pdfSafe(`Statut : ${PV_STATUS_PDF_LABELS[pv.status]}`), pageWidth - margin, 18.5, {
    align: 'right',
  });
  doc.setTextColor(226, 232, 240);
  doc.text(
    pdfSafe(`Séance : ${pv.sessionDate} (${pv.startTime} - ${pv.endTime})`),
    pageWidth - margin,
    25,
    { align: 'right' },
  );

  // Governance Metadata Table
  autoTable(doc, {
    startY: 42,
    head: [['BUREAU DE SEANCE & GOUVERNANCE', 'CADRE DE LA SEANCE']],
    body: [
      [
        pdfSafe(
          `Président de séance : ${pv.chairpersonName || '-'}\nSecrétaire de séance : ${pv.secretaryName || '-'}\nRédacteur : ${pv.authorName} (${pv.authorJobTitle})`,
        ),
        pdfSafe(
          `Département / Pôle : ${pv.department || '-'}\nLieu / Salle : ${pv.location || '-'}\nQuorum : ${pv.quorumReached ? 'Atteint' : 'Non atteint'} (${pv.participants.length} participant(s))`,
        ),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.2, textColor: brand.textRgb, lineColor: [203, 213, 225] },
    headStyles: { fillColor: brand.surfaceTintRgb, textColor: brand.bannerRgb, fontStyle: 'bold' },
  });

  let cursorY = getLastTableY(doc, 82) + 6;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 22) {
      doc.addPage();
      cursorY = 18;
    }
  };

  // Attendance Sheet
  if (pv.participants.length > 0) {
    ensureSpace(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('1. FEUILLE DE PRESENCE & EMARGEMENT'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Nom & Prénom', 'Fonction / Structure', 'Présence', 'Émargement']],
      body: pv.participants.map((p) => [
        pdfSafe(p.name),
        pdfSafe(p.organization ? `${p.roleOrTitle} · ${p.organization}` : p.roleOrTitle),
        pdfSafe(PV_PRESENCE_PDF_LABELS[p.presence]),
        pdfSafe(p.signed ? 'Signé' : 'En attente'),
      ]),
      theme: 'striped',
      styles: { fontSize: 8.2, cellPadding: 2.5, textColor: brand.textRgb },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: brand.surfaceTintRgb },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  // Opening Statement
  const openingText = pdfSafe(pv.openingStatement || 'Séance ouverte conformément à l’ordre du jour.');
  const openingLines = doc.splitTextToSize(openingText, maxWidth - 6);
  const openingBoxHeight = openingLines.length * 4.5 + 6;
  ensureSpace(12 + openingBoxHeight);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...brand.bannerRgb);
  doc.text(pdfSafe('2. OUVERTURE DE SEANCE & QUORUM'), margin, cursorY);
  cursorY += 4.5;
  doc.setFillColor(...brand.surfaceTintRgb);
  doc.setDrawColor(...brand.accentRgb);
  doc.roundedRect(margin, cursorY - 2, maxWidth, openingBoxHeight, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...brand.textRgb);
  doc.text(openingLines, margin + 3, cursorY + 3);
  cursorY += openingBoxHeight + 6;

  // Agenda & Resolutions
  if (pv.agendaItems.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('3. ORDRE DU JOUR, DEBATS & RESOLUTIONS ADOPTEES'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Point à l’ordre du jour', 'Synthèse des échanges', 'Décision / Résolution', 'Vote']],
      body: pv.agendaItems.map((item) => [
        pdfSafe(item.topic || '-'),
        pdfSafe(item.discussionSummary || '-'),
        pdfSafe(item.decisionAdopted || '-'),
        pdfSafe(item.voteResult || '-'),
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.5, textColor: brand.textRgb, lineColor: [226, 232, 240] },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 38 },
        1: { cellWidth: 58 },
        2: { cellWidth: 56 },
        3: { cellWidth: 30 },
      },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  // Action Plan
  if (pv.actionItems.length > 0) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe('4. PLAN D’ACTIONS & SUIVI POST-PV'), margin, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Action décidée', 'Responsable', 'Échéance', 'Priorité', 'État']],
      body: pv.actionItems.map((act) => [
        pdfSafe(act.action),
        pdfSafe(act.ownerName || '-'),
        pdfSafe(act.dueDate || '-'),
        pdfSafe(act.priority),
        pdfSafe(act.done ? 'Clôturée' : 'En cours'),
      ]),
      theme: 'grid',
      styles: { fontSize: 8.2, cellPadding: 2.5, textColor: brand.textRgb, lineColor: [226, 232, 240] },
      headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  // Closing Summary
  const closingText = pdfSafe(pv.resolutionsSummary || 'Séance levée après épuisement de l’ordre du jour.');
  const closingLines = doc.splitTextToSize(closingText, maxWidth);
  ensureSpace(14 + closingLines.length * 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe('5. SYNTHESE DE CLOTURE'), margin, cursorY);
  cursorY += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  for (const line of closingLines) {
    if (cursorY > pageHeight - 24) {
      doc.addPage();
      cursorY = 18;
    }
    doc.text(line, margin, cursorY);
    cursorY += 4.5;
  }
  cursorY += 4;

  if (pv.attachmentsNote) {
    const attLines = doc.splitTextToSize(pdfSafe(`Pièces annexées : ${pv.attachmentsNote}`), maxWidth);
    ensureSpace(8 + attLines.length * 4.5);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.4);
    doc.setTextColor(71, 85, 105);
    doc.text(attLines, margin, cursorY);
    cursorY += attLines.length * 4.5 + 4;
  }

  // Signature Boxes
  ensureSpace(34);
  const boxWidth = (maxWidth - 8) / 3;
  const sigY = cursorY + 2;
  const signatures = [
    { title: 'Le Président de séance', name: pv.chairpersonName || '-' },
    { title: 'Le Secrétaire de séance', name: pv.secretaryName || '-' },
    {
      title: 'Visa Direction / Validation',
      name: pv.validatedByName
        ? `${pv.validatedByName}${pv.validatedAt ? ` (${new Date(pv.validatedAt).toLocaleDateString('fr-FR')})` : ''}`
        : 'En attente de visa',
    },
  ];
  signatures.forEach((sig, idx) => {
    const x = margin + idx * (boxWidth + 4);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, sigY, boxWidth, 24, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(pdfSafe(sig.title), x + 3, sigY + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(15, 23, 42);
    const nameLines = doc.splitTextToSize(pdfSafe(sig.name), boxWidth - 6);
    doc.text(nameLines.slice(0, 2), x + 3, sigY + 12);
  });

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${resolvedOrgName} · ${pv.reference} · ${brand.footerSuffix || brand.legalMeta || 'Procès-Verbal officiel'}`),
      margin,
      pageHeight - 8.5,
    );
    doc.text(pdfSafe(`Page ${p}/${pageCount}`), pageWidth - margin, pageHeight - 8.5, {
      align: 'right',
    });
  }

  return doc;
}

export function exportPvPdf(
  pv: PvRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): string {
  const doc = buildPvPdfDocument(pv, organizationName);
  const fileName = `${pv.reference}.pdf`;
  doc.save(fileName);
  return fileName;
}

export function generatePvPdfBase64(
  pv: PvRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): { base64: string; fileName: string } {
  const doc = buildPvPdfDocument(pv, organizationName);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return {
    base64: btoa(binary),
    fileName: `${pv.reference}.pdf`,
  };
}

const CONTRACT_TYPE_PDF_LABELS: Record<ContractType, string> = {
  PRESTATION_SERVICE: 'CONTRAT DE PRESTATION DE SERVICES',
  TRAVAIL_CDI: 'CONTRAT DE TRAVAIL A DUREE INDETERMINEE (CDI)',
  TRAVAIL_CDD: 'CONTRAT DE TRAVAIL A DUREE DETERMINEE (CDD)',
  PARTENARIAT: 'CONVENTION DE PARTENARIAT',
  NDA_CONFIDENTIALITE: 'ACCORD DE CONFIDENTIALITE (NDA)',
  SOUS_TRAITANCE: 'CONTRAT DE SOUS-TRAITANCE',
};

const CONTRACT_STATUS_PDF_LABELS: Record<ContractStatus, string> = {
  BROUILLON: 'Brouillon',
  EN_VALIDATION: 'En validation juridique',
  SIGNE: 'Signé',
  ACTIF: 'Actif & En vigueur',
  EXPIRE: 'Expiré',
  RESILIE: 'Résilié',
};

export function buildContractPdfDocument(
  contract: ContractRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): jsPDF {
  const brand = resolveReportBranding(organizationName);
  const resolvedOrgName = brand.orgName;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const maxWidth = pageWidth - margin * 2;

  doc.setFillColor(...brand.bannerRgb);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...brand.accentRgb);
  doc.rect(0, 34, pageWidth, 1.8, 'F');

  doc.setTextColor(...brand.accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafe(`ACTE CONTRACTUEL · ${CONTRACT_TYPE_PDF_LABELS[contract.type]}`),
    margin,
    10,
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  const titleLines = doc.splitTextToSize(pdfSafe(contract.title), 124);
  doc.text(titleLines.slice(0, 2), margin, 18.5);

  doc.setFontSize(9.5);
  doc.setTextColor(...brand.accentRgb);
  doc.text(pdfSafe(`N° ${contract.reference}`), pageWidth - margin, 11.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(
    pdfSafe(`Statut : ${CONTRACT_STATUS_PDF_LABELS[contract.status]}`),
    pageWidth - margin,
    18.5,
    { align: 'right' },
  );
  doc.text(
    pdfSafe(`Effet : ${contract.effectiveDate}${contract.endDate ? ` au ${contract.endDate}` : ''}`),
    pageWidth - margin,
    25,
    { align: 'right' },
  );

  let cursorY = 43;

  const ensureSpace = (needed = 24) => {
    if (cursorY + needed > pageHeight - 20) {
      doc.addPage();
      cursorY = 18;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...brand.bannerRgb);
  doc.text(pdfSafe('ENTRE LES SOUSSIGNES'), margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Rôle', 'Entité / Personne', 'Représentant & Identification', 'Coordonnées']],
    body: contract.parties.map((party) => [
      pdfSafe(
        party.role === 'PREMIERE_PARTIE'
          ? 'Première Partie'
          : party.role === 'DEUXIEME_PARTIE'
          ? 'Deuxième Partie'
          : 'Témoin',
      ),
      pdfSafe(`${party.entityName}${party.legalForm ? ` (${party.legalForm})` : ''}`),
      pdfSafe(
        `${party.representativeName}${party.representativeTitle ? ` — ${party.representativeTitle}` : ''}${
          party.rccmNinea ? `\n${party.rccmNinea}` : ''
        }`,
      ),
      pdfSafe(
        [party.address, party.email, party.phone].filter(Boolean).join('\n') || '-',
      ),
    ]),
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.6, textColor: brand.textRgb, lineColor: [226, 232, 240] },
    headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
  });
  cursorY = getLastTableY(doc, cursorY + 28) + 7;

  ensureSpace(32);
  autoTable(doc, {
    startY: cursorY,
    head: [['Durée & Renouvellement', 'Montant & Paiement', 'Droit & Juridiction']],
    body: [
      [
        pdfSafe(
          `Durée : ${contract.durationLabel}\nEffet : ${contract.effectiveDate}${
            contract.endDate ? ` -> ${contract.endDate}` : ''
          }\nPréavis résiliation : ${contract.terminationNoticeDays} jours`,
        ),
        pdfSafe(
          `${
            contract.amountFcfa !== undefined && contract.amountFcfa > 0
              ? `Montant : ${contract.amountFcfa.toLocaleString('fr-FR')} ${contract.currency}\n`
              : ''
          }${contract.paymentTerms || 'Selon conditions convenues'}`,
        ),
        pdfSafe(`${contract.governingLaw}\nJuridiction : ${contract.jurisdictionCity}`),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.8, textColor: brand.textRgb, lineColor: [226, 232, 240] },
    headStyles: { fillColor: brand.tableHeaderRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
  });
  cursorY = getLastTableY(doc, cursorY + 24) + 7;

  const renderLegalBlock = (heading: string, text: string) => {
    const clean = pdfSafe(text.trim());
    if (!clean) return;
    ensureSpace(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(...brand.bannerRgb);
    doc.text(pdfSafe(heading), margin, cursorY);
    cursorY += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...brand.textRgb);
    const lines = doc.splitTextToSize(clean, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(6);
      doc.text(line, margin, cursorY);
      cursorY += 4.4;
    }
    cursorY += 3.5;
  };

  renderLegalBlock('OBJET SYNTHETIQUE', contract.objectSummary);
  renderLegalBlock('PREAMBULE', contract.preamble);

  for (const clause of contract.clauses) {
    renderLegalBlock(`${clause.articleNumber.toUpperCase()} — ${clause.title}`, clause.body);
  }

  if (contract.specialConditions) {
    renderLegalBlock('CONDITIONS PARTICULIERES', contract.specialConditions);
  }

  ensureSpace(40);
  cursorY += 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    pdfSafe(
      `Fait en autant d'exemplaires originaux que de Parties, à Dakar, le ${contract.effectiveDate}.`,
    ),
    margin,
    cursorY,
  );
  cursorY += 5;

  const p1 = contract.parties[0];
  const p2 = contract.parties[1];
  const boxes = [
    {
      title: `Pour ${p1?.entityName || 'La Première Partie'}`,
      sub: `${p1?.representativeName || '-'}${p1?.representativeTitle ? ` (${p1.representativeTitle})` : ''}`,
    },
    {
      title: `Pour ${p2?.entityName || 'La Deuxième Partie'}`,
      sub: `${p2?.representativeName || '-'}${p2?.representativeTitle ? ` (${p2.representativeTitle})` : ''}`,
    },
  ];
  const boxW = (maxWidth - 8) / 2;
  boxes.forEach((box, idx) => {
    const x = margin + idx * (boxW + 8);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, cursorY, boxW, 28, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(11, 30, 51);
    const hLines = doc.splitTextToSize(pdfSafe(box.title), boxW - 6) as string[];
    doc.text(hLines.slice(0, 2), x + 3, cursorY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const sLines = doc.splitTextToSize(pdfSafe(box.sub), boxW - 6) as string[];
    doc.text(sLines.slice(0, 2), x + 3, cursorY + 14);
    doc.text('Lu et approuvé · Signature :', x + 3, cursorY + 24);
  });

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${resolvedOrgName} · ${contract.reference} · ${brand.footerSuffix || brand.legalMeta || 'Acte contractuel'}`),
      margin,
      pageHeight - 8.5,
    );
    doc.text(pdfSafe(`Page ${p}/${pageCount}`), pageWidth - margin, pageHeight - 8.5, {
      align: 'right',
    });
  }

  return doc;
}

export function exportContractPdf(
  contract: ContractRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): string {
  const doc = buildContractPdfDocument(contract, organizationName);
  const fileName = `${contract.reference}.pdf`;
  doc.save(fileName);
  return fileName;
}

export function generateContractPdfBase64(
  contract: ContractRecord,
  organizationName = 'TERANGA PRESTIGE DIGITAL',
): { base64: string; fileName: string } {
  const doc = buildContractPdfDocument(contract, organizationName);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return {
    base64: btoa(binary),
    fileName: `${contract.reference}.pdf`,
  };
}
