import type { Express, Request, Response } from 'express';
import type {
  SyscohadaFinancialSynthesis,
  TaxCalendarDeadline,
  TaxDeclarationLine,
  TaxDeclarationRecord,
  TaxDeclarationsOverviewPayload,
  TaxDeclarationStatus,
  TaxDeclarationType,
  TaxPaymentMethod,
  TaxRegimeCode,
} from '../src/types.js';
import { getCahierNgoBridge } from './cahierModules.js';
import { sanitizeChatAttachments } from './chatAttachmentUtils.js';
import { store, type AccountingEntryLine, type AccountingUser } from './db.js';
import { registerModulePersistence, scheduleServerSave } from './persistence.js';

export interface RegisterTaxDeclarationsDeps {
  getAccountingUser: (req: Request) => AccountingUser | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: 'accounting' | 'intranet';
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const TAX_TYPE_LABELS: Record<TaxDeclarationType, string> = {
  TVA_MENSUELLE: 'Déclaration TVA mensuelle (18%)',
  VRS_SALAIRES: 'VRS — Retenues salaires (IR, TRIMF, CFCE)',
  BRS_PRESTATAIRES: 'BRS — Retenue 5% sur prestations',
  IS_IMF_ACOMPTE: 'Acompte IS (30%) / IMF (0,5%)',
  LIASSE_FISCALE_SYSCOHADA: 'Liasse fiscale annuelle SYSCOHADA',
};

const VALID_TYPES = new Set<TaxDeclarationType>([
  'TVA_MENSUELLE',
  'VRS_SALAIRES',
  'BRS_PRESTATAIRES',
  'IS_IMF_ACOMPTE',
  'LIASSE_FISCALE_SYSCOHADA',
]);

const VALID_REGIMES = new Set<TaxRegimeCode>(['REEL_NORMAL', 'REEL_SIMPLIFIE', 'CGU']);
const VALID_PAYMENT_METHODS = new Set<TaxPaymentMethod>([
  'VIREMENT_E_TAX',
  'CHEQUE_TRESOR',
  'MOBILE_MONEY_TRESOR',
  'COMPENSATION_CREDIT',
]);

interface OrgTaxProfile {
  ninea: string;
  cofi: string;
  taxOfficeLabel: string;
  regimeFiscal: TaxRegimeCode;
}

const declarationsStore: TaxDeclarationRecord[] = [];
const orgTaxProfiles = new Map<string, OrgTaxProfile>();
let seeded = false;

registerModulePersistence('tax_declarations', {
  getState: () => ({
    declarations: declarationsStore,
    orgTaxProfiles: Array.from(orgTaxProfiles.entries()),
  }),
  restoreState: (data) => {
    if (Array.isArray(data.declarations)) {
      declarationsStore.splice(
        0,
        declarationsStore.length,
        ...(data.declarations as TaxDeclarationRecord[]),
      );
      if (data.declarations.length > 0) {
        seeded = true;
      }
    }
    if (Array.isArray(data.orgTaxProfiles)) {
      orgTaxProfiles.clear();
      for (const entry of data.orgTaxProfiles) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1]) {
          orgTaxProfiles.set(entry[0], entry[1] as OrgTaxProfile);
        }
      }
    }
  },
});

function getOrInitTaxProfile(orgId: string, orgName: string): OrgTaxProfile {
  const existing = orgTaxProfiles.get(orgId);
  if (existing) return existing;

  let ninea = '012378130 2V3';
  try {
    const bridge = getCahierNgoBridge();
    const mappedTheme = bridge.getOrInitTheme(orgId, orgName);
    if (mappedTheme.rccmNinea) {
      const m = mappedTheme.rccmNinea.match(/NINEA\s*[:\-]?\s*([A-Z0-9 ]+)/i);
      if (m?.[1]) ninea = m[1].trim();
    }
  } catch {
    // keep default NINEA
  }

  const created: OrgTaxProfile = {
    ninea,
    cofi: 'SN-DKR-CME-2026-0194',
    taxOfficeLabel: 'Centre des Moyennes Entreprises (CME Dakar) · Plateforme E-Tax DGID',
    regimeFiscal: 'REEL_NORMAL',
  };
  orgTaxProfiles.set(orgId, created);
  return created;
}

function ensureFiscalSyscohadaAccounts(orgId: string): void {
  const requiredAccounts: Array<{
    code: string;
    label: string;
    accountClass: string;
    normalBalance: 'DEBIT' | 'CREDIT';
  }> = [
    { code: '441', label: 'État, impôts sur les bénéfices (IS / IMF)', accountClass: '4', normalBalance: 'CREDIT' },
    { code: '4441', label: 'État, TVA due', accountClass: '4', normalBalance: 'CREDIT' },
    { code: '4449', label: 'État, crédit de TVA à reporter', accountClass: '4', normalBalance: 'DEBIT' },
    { code: '4472', label: 'État, impôts sur salaires (VRS : IR, TRIMF, CFCE)', accountClass: '4', normalBalance: 'CREDIT' },
    { code: '4478', label: 'État, autres impôts retenus à la source (BRS 5%)', accountClass: '4', normalBalance: 'CREDIT' },
    { code: '891', label: 'Impôts sur les bénéfices de l’exercice', accountClass: '8', normalBalance: 'DEBIT' },
  ];
  for (const req of requiredAccounts) {
    const exists = store.accountingAccounts.some(
      (a) => a.organizationId === orgId && a.code === req.code,
    );
    if (!exists) {
      store.accountingAccounts.push({
        id: `a-${req.code}-${orgId.slice(0, 8)}`,
        organizationId: orgId,
        code: req.code,
        label: req.label,
        accountClass: req.accountClass,
        normalBalance: req.normalBalance,
      });
    }
  }
}

function formatPeriodLabel(type: TaxDeclarationType, period: string): string {
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    const [y, m] = period.split('-');
    const monthName = MONTH_NAMES_FR[Number(m) - 1] || m;
    return `${monthName} ${y}`;
  }
  if (/^\d{4}-Q[1-4]$/.test(period)) {
    const [y, q] = period.split('-');
    return `${q} ${y}`;
  }
  if (/^\d{4}$/.test(period)) {
    return type === 'LIASSE_FISCALE_SYSCOHADA' ? `Exercice ${period}` : `Année ${period}`;
  }
  return period;
}

function computeDueDate(type: TaxDeclarationType, period: string): string {
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    const [yStr, mStr] = period.split('-');
    let year = Number(yStr);
    let month = Number(mStr) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    return `${year}-${String(month).padStart(2, '0')}-15`;
  }
  if (type === 'IS_IMF_ACOMPTE') {
    const yearMatch = period.match(/^(\d{4})/);
    const yr = yearMatch ? Number(yearMatch[1]) : 2026;
    if (period.endsWith('-Q1')) return `${yr}-02-15`;
    if (period.endsWith('-Q2')) return `${yr}-04-30`;
    if (period.endsWith('-Q3')) return `${yr}-06-15`;
    return `${yr}-04-30`;
  }
  if (type === 'LIASSE_FISCALE_SYSCOHADA') {
    const yearMatch = period.match(/^(\d{4})/);
    const yr = yearMatch ? Number(yearMatch[1]) + 1 : 2027;
    return `${yr}-04-30`;
  }
  return '2026-12-15';
}

function normalizePeriod(type: TaxDeclarationType, rawPeriod?: string): string {
  const clean = (rawPeriod || '').trim().toUpperCase();
  if (type === 'LIASSE_FISCALE_SYSCOHADA') {
    if (/^\d{4}$/.test(clean)) return clean;
    const m = clean.match(/^(\d{4})/);
    return m ? m[1] : '2026';
  }
  if (type === 'IS_IMF_ACOMPTE') {
    if (/^\d{4}(-Q[1-4])?$/.test(clean)) return clean;
    const m = clean.match(/^(\d{4})/);
    return m ? m[1] : '2026-Q2';
  }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(clean)) return clean;
  return '2026-11';
}

function getPreviousMonthPeriod(period: string): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return null;
  const [yStr, mStr] = period.split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

function computeSyscohadaSynthesis(orgId: string, yearPrefix = '2026'): SyscohadaFinancialSynthesis {
  const fy =
    store.accountingFiscalYears.find((f) => f.organizationId === orgId) ||
    store.accountingFiscalYears[0];
  const entries = store.accountingEntries.filter(
    (e) => e.organizationId === orgId && e.entryDate.startsWith(yearPrefix),
  );

  let rev7 = 0;
  let exp6 = 0;
  let equity1 = 0;
  let assets2 = 0;
  let thirdParties4 = 0;
  let treasury5 = 0;

  for (const entry of entries) {
    for (const line of entry.lines) {
      const code = line.accountCode || '';
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);
      if (code.startsWith('7')) rev7 += credit - debit;
      else if (code.startsWith('6')) exp6 += debit - credit;
      else if (code.startsWith('1')) equity1 += credit - debit;
      else if (code.startsWith('2')) assets2 += debit - credit;
      else if (code.startsWith('4')) thirdParties4 += debit - credit;
      else if (code.startsWith('5')) treasury5 += debit - credit;
    }
  }

  const accountingResultFcfa = Math.round(rev7 - exp6);
  const estimatedIs30PctFcfa = accountingResultFcfa > 0 ? Math.round(accountingResultFcfa * 0.3) : 0;
  const rawImf = rev7 > 0 ? Math.round(rev7 * 0.005) : 0;
  const estimatedImfFcfa = rev7 > 0 ? Math.max(500000, Math.min(5000000, rawImf)) : 0;
  const taxDueIsOrImfFcfa = Math.max(estimatedIs30PctFcfa, estimatedImfFcfa);

  return {
    fiscalYearLabel: fy?.label || `Exercice ${yearPrefix}`,
    period: yearPrefix,
    revenueClass7Fcfa: Math.round(rev7),
    expensesClass6Fcfa: Math.round(exp6),
    accountingResultFcfa,
    equityClass1Fcfa: Math.round(equity1),
    fixedAssetsNetClass2Fcfa: Math.round(assets2),
    receivablesAndThirdPartiesClass4Fcfa: Math.round(thirdParties4),
    treasuryNetClass5Fcfa: Math.round(treasury5),
    estimatedIs30PctFcfa,
    estimatedImfFcfa,
    taxDueIsOrImfFcfa,
  };
}

function computeDeclarationFromLedger(params: {
  orgId: string;
  type: TaxDeclarationType;
  period: string;
  adjustmentsFcfa?: number;
  priorCreditOverride?: number;
}): {
  lines: TaxDeclarationLine[];
  taxableBaseFcfa: number;
  grossTaxFcfa: number;
  deductibleOrCreditFcfa: number;
  priorCreditCarryforwardFcfa: number;
  adjustmentsFcfa: number;
  netPayableFcfa: number;
  creditToCarryForwardFcfa: number;
} {
  const { orgId, type, period } = params;
  const adjustments = Math.round(Number(params.adjustmentsFcfa || 0));
  const yearPrefix = period.slice(0, 4);
  const matchingEntries = store.accountingEntries.filter((e) => {
    if (e.organizationId !== orgId) return false;
    if (type === 'IS_IMF_ACOMPTE' || type === 'LIASSE_FISCALE_SYSCOHADA') {
      return e.entryDate.startsWith(yearPrefix);
    }
    return e.entryDate.startsWith(period);
  });

  const sumAccountCreditNet = (prefixes: string[]) => {
    let total = 0;
    for (const ent of matchingEntries) {
      for (const l of ent.lines) {
        if (prefixes.some((p) => l.accountCode.startsWith(p))) {
          total += Number(l.credit || 0) - Number(l.debit || 0);
        }
      }
    }
    return Math.round(total);
  };

  const sumAccountDebitNet = (prefixes: string[]) => {
    let total = 0;
    for (const ent of matchingEntries) {
      for (const l of ent.lines) {
        if (prefixes.some((p) => l.accountCode.startsWith(p))) {
          total += Number(l.debit || 0) - Number(l.credit || 0);
        }
      }
    }
    return Math.round(total);
  };

  if (type === 'TVA_MENSUELLE') {
    const caTaxable = Math.max(0, sumAccountCreditNet(['70']));
    const tvaCollecteeRecorded = Math.max(0, sumAccountCreditNet(['443']));
    const tvaCollectee = tvaCollecteeRecorded > 0 ? tvaCollecteeRecorded : Math.round(caTaxable * 0.18);
    const tvaDeductible = Math.max(0, sumAccountDebitNet(['445']));

    let priorCredit = 0;
    if (typeof params.priorCreditOverride === 'number') {
      priorCredit = Math.max(0, Math.round(params.priorCreditOverride));
    } else {
      const prevPeriod = getPreviousMonthPeriod(period);
      if (prevPeriod) {
        const prevDecl = declarationsStore.find(
          (d) =>
            d.organizationId === orgId &&
            d.type === 'TVA_MENSUELLE' &&
            d.period === prevPeriod,
        );
        if (prevDecl) {
          priorCredit = Math.max(0, prevDecl.creditToCarryForwardFcfa);
        }
      }
    }

    const totalDeductible = tvaDeductible + priorCredit;
    const rawBalance = tvaCollectee - totalDeductible + adjustments;
    const netPayableFcfa = rawBalance > 0 ? Math.round(rawBalance) : 0;
    const creditToCarryForwardFcfa = rawBalance < 0 ? Math.round(Math.abs(rawBalance)) : 0;

    const lines: TaxDeclarationLine[] = [
      {
        id: 'tva-1',
        code: 'CA_HT_18',
        label: 'Chiffre d’affaires taxable hors taxes (prestations & ventes)',
        accountCodes: '701, 706, 707',
        baseAmountFcfa: caTaxable,
        ratePct: 18,
        taxAmountFcfa: tvaCollectee,
        note: 'Base HT comptabilisée sur la période',
      },
      {
        id: 'tva-2',
        code: 'TVA_COLLECTEE',
        label: 'TVA brute collectée / facturée (18 %)',
        accountCodes: '4431, 4432',
        baseAmountFcfa: caTaxable,
        ratePct: 18,
        taxAmountFcfa: tvaCollectee,
      },
      {
        id: 'tva-3',
        code: 'TVA_DEDUCTIBLE',
        label: 'TVA récupérable sur achats, charges & immobilisations',
        accountCodes: '4451, 4452, 4454',
        baseAmountFcfa: Math.round(tvaDeductible / 0.18),
        ratePct: 18,
        taxAmountFcfa: tvaDeductible,
        note: 'Déduction autorisée sur factures conformes NINEA',
      },
      {
        id: 'tva-4',
        code: 'CREDIT_REPORTE',
        label: 'Crédit de TVA antérieur imputé',
        accountCodes: '4449',
        baseAmountFcfa: priorCredit,
        taxAmountFcfa: priorCredit,
      },
      {
        id: 'tva-5',
        code: 'TVA_NETTE_OU_CREDIT',
        label:
          netPayableFcfa > 0
            ? 'TVA nette à payer (compte 4441)'
            : 'Crédit de TVA à reporter (compte 4449)',
        accountCodes: netPayableFcfa > 0 ? '4441' : '4449',
        baseAmountFcfa: netPayableFcfa > 0 ? netPayableFcfa : creditToCarryForwardFcfa,
        taxAmountFcfa: netPayableFcfa > 0 ? netPayableFcfa : -creditToCarryForwardFcfa,
      },
    ];

    return {
      lines,
      taxableBaseFcfa: caTaxable,
      grossTaxFcfa: tvaCollectee,
      deductibleOrCreditFcfa: tvaDeductible,
      priorCreditCarryforwardFcfa: priorCredit,
      adjustmentsFcfa: adjustments,
      netPayableFcfa,
      creditToCarryForwardFcfa,
    };
  }

  if (type === 'VRS_SALAIRES') {
    const grossSalaries = Math.max(0, sumAccountDebitNet(['661', '662', '663']));
    const recordedSalaryTax = Math.max(0, sumAccountCreditNet(['4472']));
    // Senegal standard payroll tax estimates when not explicitly split onto 4472:
    // CFCE = 3% employer contribution on gross payroll; IR + TRIMF withheld (~9.8% effective average)
    const cfce3Pct = Math.round(grossSalaries * 0.03);
    const irEstimated = recordedSalaryTax > 0 ? Math.round(recordedSalaryTax * 0.85) : Math.round(grossSalaries * 0.085);
    const trimfEstimated = recordedSalaryTax > 0 ? Math.max(0, recordedSalaryTax - irEstimated) : Math.round(grossSalaries * 0.013);
    const grossTax = irEstimated + trimfEstimated + cfce3Pct;
    const netPayable = Math.max(0, grossTax + adjustments);

    const lines: TaxDeclarationLine[] = [
      {
        id: 'vrs-1',
        code: 'MASSE_SALARIALE',
        label: 'Masse salariale brute imposable (rémunérations du personnel)',
        accountCodes: '661, 662, 663',
        baseAmountFcfa: grossSalaries,
        taxAmountFcfa: 0,
      },
      {
        id: 'vrs-2',
        code: 'IR_SALAIRES',
        label: 'Impôt sur le Revenu (IR) retenu à la source (barème CGI)',
        accountCodes: '4472 / 431',
        baseAmountFcfa: grossSalaries,
        ratePct: 8.5,
        taxAmountFcfa: irEstimated,
      },
      {
        id: 'vrs-3',
        code: 'TRIMF',
        label: 'Taxe Représentative de l’Impôt du Minimum Fiscal (TRIMF)',
        accountCodes: '4472',
        baseAmountFcfa: grossSalaries,
        ratePct: 1.3,
        taxAmountFcfa: trimfEstimated,
      },
      {
        id: 'vrs-4',
        code: 'CFCE_3PCT',
        label: 'Contribution Forfaitaire à la Charge des Employeurs (CFCE 3 %)',
        accountCodes: '6413 / 4472',
        baseAmountFcfa: grossSalaries,
        ratePct: 3,
        taxAmountFcfa: cfce3Pct,
      },
    ];

    return {
      lines,
      taxableBaseFcfa: grossSalaries,
      grossTaxFcfa: grossTax,
      deductibleOrCreditFcfa: 0,
      priorCreditCarryforwardFcfa: 0,
      adjustmentsFcfa: adjustments,
      netPayableFcfa: netPayable,
      creditToCarryForwardFcfa: 0,
    };
  }

  if (type === 'BRS_PRESTATAIRES') {
    const providerBase = Math.max(0, sumAccountDebitNet(['622', '632']));
    const recordedBrs = Math.max(0, sumAccountCreditNet(['4478']));
    const brsAmount = recordedBrs > 0 ? recordedBrs : Math.round(providerBase * 0.05);
    const netPayable = Math.max(0, brsAmount + adjustments);

    const lines: TaxDeclarationLine[] = [
      {
        id: 'brs-1',
        code: 'BASE_PRESTATIONS',
        label: 'Prestations, honoraires & loyers soumis à la retenue BRS (5 %)',
        accountCodes: '622, 632',
        baseAmountFcfa: providerBase,
        ratePct: 5,
        taxAmountFcfa: brsAmount,
        note: 'Prestataires individuels / non assujettis TVA',
      },
      {
        id: 'brs-2',
        code: 'BRS_5PCT',
        label: 'Retenue BRS à reverser à la DGID (5 %)',
        accountCodes: '4478',
        baseAmountFcfa: providerBase,
        ratePct: 5,
        taxAmountFcfa: brsAmount,
      },
    ];

    return {
      lines,
      taxableBaseFcfa: providerBase,
      grossTaxFcfa: brsAmount,
      deductibleOrCreditFcfa: 0,
      priorCreditCarryforwardFcfa: 0,
      adjustmentsFcfa: adjustments,
      netPayableFcfa: netPayable,
      creditToCarryForwardFcfa: 0,
    };
  }

  // IS_IMF_ACOMPTE or LIASSE_FISCALE_SYSCOHADA
  const synth = computeSyscohadaSynthesis(orgId, yearPrefix);
  const isInstallment = type === 'IS_IMF_ACOMPTE';
  const grossTax = isInstallment
    ? Math.round(synth.taxDueIsOrImfFcfa / 3)
    : synth.taxDueIsOrImfFcfa;
  const netPayable = Math.max(0, grossTax + adjustments);

  const lines: TaxDeclarationLine[] = [
    {
      id: 'is-1',
      code: 'PRODUITS_CL7',
      label: 'Total Produits d’exploitation & financiers (Classe 7)',
      accountCodes: '70 - 78',
      baseAmountFcfa: synth.revenueClass7Fcfa,
      taxAmountFcfa: 0,
    },
    {
      id: 'is-2',
      code: 'CHARGES_CL6',
      label: 'Total Charges d’exploitation & personnel (Classe 6)',
      accountCodes: '60 - 69',
      baseAmountFcfa: synth.expensesClass6Fcfa,
      taxAmountFcfa: 0,
    },
    {
      id: 'is-3',
      code: 'RESULTAT_AVANT_IMPOT',
      label: 'Résultat comptable avant impôt',
      accountCodes: '131 / 139',
      baseAmountFcfa: synth.accountingResultFcfa,
      taxAmountFcfa: 0,
    },
    {
      id: 'is-4',
      code: 'IS_30PCT',
      label: 'Impôt sur les Sociétés (IS 30 % sur bénéfice fiscal)',
      accountCodes: '891 / 441',
      baseAmountFcfa: Math.max(0, synth.accountingResultFcfa),
      ratePct: 30,
      taxAmountFcfa: synth.estimatedIs30PctFcfa,
    },
    {
      id: 'is-5',
      code: 'IMF_05PCT',
      label: 'Impôt Minimum Forfaitaire (IMF 0,5 % du CA · plancher 500 000 FCFA)',
      accountCodes: '895 / 441',
      baseAmountFcfa: synth.revenueClass7Fcfa,
      ratePct: 0.5,
      taxAmountFcfa: synth.estimatedImfFcfa,
    },
    {
      id: 'is-6',
      code: isInstallment ? 'ACOMPTE_PROVISIONNEL' : 'SOLDE_IS_IMF_ANNUEL',
      label: isInstallment
        ? 'Acompte provisionnel tiers dû (max(IS, IMF) ÷ 3)'
        : 'Impôt exigible annuel retenu (max IS / IMF)',
      accountCodes: '441',
      baseAmountFcfa: synth.taxDueIsOrImfFcfa,
      taxAmountFcfa: grossTax,
    },
  ];

  return {
    lines,
    taxableBaseFcfa: isInstallment ? synth.revenueClass7Fcfa : Math.max(0, synth.accountingResultFcfa),
    grossTaxFcfa: grossTax,
    deductibleOrCreditFcfa: 0,
    priorCreditCarryforwardFcfa: 0,
    adjustmentsFcfa: adjustments,
    netPayableFcfa: netPayable,
    creditToCarryForwardFcfa: 0,
  };
}

function buildCalendarDeadlines(
  orgId: string,
  declarations: TaxDeclarationRecord[],
): TaxCalendarDeadline[] {
  const templates: Array<{
    id: string;
    type: TaxDeclarationType;
    title: string;
    period: string;
    dueDate: string;
  }> = [
    {
      id: 'cal-tva-202602',
      type: 'TVA_MENSUELLE',
      title: 'TVA mensuelle (Février 2026)',
      period: '2026-02',
      dueDate: '2026-03-15',
    },
    {
      id: 'cal-tva-202611',
      type: 'TVA_MENSUELLE',
      title: 'TVA mensuelle (Novembre 2026)',
      period: '2026-11',
      dueDate: '2026-12-15',
    },
    {
      id: 'cal-vrs-202611',
      type: 'VRS_SALAIRES',
      title: 'VRS Salaires — IR, TRIMF & CFCE (Novembre 2026)',
      period: '2026-11',
      dueDate: '2026-12-15',
    },
    {
      id: 'cal-brs-202611',
      type: 'BRS_PRESTATAIRES',
      title: 'BRS 5 % Prestataires (Novembre 2026)',
      period: '2026-11',
      dueDate: '2026-12-15',
    },
    {
      id: 'cal-is-2026-q2',
      type: 'IS_IMF_ACOMPTE',
      title: 'Acompte IS / IMF — Exercice 2026',
      period: '2026-Q2',
      dueDate: '2026-12-20',
    },
    {
      id: 'cal-liasse-2026',
      type: 'LIASSE_FISCALE_SYSCOHADA',
      title: 'Liasse Fiscale Annuelle SYSCOHADA 2026',
      period: '2026',
      dueDate: '2027-04-30',
    },
  ];

  const todayIso = '2026-12-04';

  return templates.map((tpl) => {
    const match = declarations.find(
      (d) => d.organizationId === orgId && d.type === tpl.type && d.period === tpl.period,
    );
    const previewCalc =
      match ||
      computeDeclarationFromLedger({
        orgId,
        type: tpl.type,
        period: tpl.period,
      });

    let status: TaxCalendarDeadline['status'] = 'A_VENIR';
    if (match && (match.status === 'PAYEE' || match.status === 'DEPOSEE_DGID')) {
      status = 'REGLE';
    } else if (tpl.dueDate < todayIso) {
      status = 'EN_RETARD';
    } else if (tpl.dueDate <= '2026-12-20') {
      status = 'ECHEANCE_PROCHE';
    }

    return {
      id: tpl.id,
      type: tpl.type,
      title: tpl.title,
      period: tpl.period,
      periodLabel: formatPeriodLabel(tpl.type, tpl.period),
      dueDate: tpl.dueDate,
      status,
      declarationId: match?.id,
      estimatedAmountFcfa: previewCalc.netPayableFcfa,
    };
  });
}

function ensureDemoTaxSeed(): void {
  seeded = true;
}

function buildOverview(user: AccountingUser): TaxDeclarationsOverviewPayload {
  ensureDemoTaxSeed();
  const orgId = user.organizationId;
  ensureFiscalSyscohadaAccounts(orgId);
  const profile = getOrInitTaxProfile(orgId, user.organizationName);

  const declarations = declarationsStore
    .filter((d) => d.organizationId === orgId)
    .sort((a, b) => b.period.localeCompare(a.period) || b.updatedAt.localeCompare(a.updatedAt));

  const calendarDeadlines = buildCalendarDeadlines(orgId, declarations);
  const synthesis = computeSyscohadaSynthesis(orgId, '2026');

  const filedOrPaidCount = declarations.filter(
    (d) => d.status === 'DEPOSEE_DGID' || d.status === 'PAYEE',
  ).length;
  const pendingPaymentFcfa = declarations
    .filter((d) => d.status !== 'PAYEE')
    .reduce((sum, d) => sum + d.netPayableFcfa, 0);
  const totalPaidYtdFcfa = declarations
    .filter((d) => d.status === 'PAYEE')
    .reduce((sum, d) => sum + d.netPayableFcfa, 0);

  const latestTvaWithCredit = declarations.find(
    (d) => d.type === 'TVA_MENSUELLE' && d.creditToCarryForwardFcfa > 0,
  );
  const overdueCount = calendarDeadlines.filter((c) => c.status === 'EN_RETARD').length;

  return {
    ninea: profile.ninea,
    cofi: profile.cofi,
    taxOfficeLabel: profile.taxOfficeLabel,
    regimeFiscal: profile.regimeFiscal,
    declarations,
    calendarDeadlines,
    synthesis,
    summary: {
      totalDeclarationsCount: declarations.length,
      filedOrPaidCount,
      pendingPaymentFcfa,
      totalPaidYtdFcfa,
      vatCreditAvailableFcfa: latestTvaWithCredit?.creditToCarryForwardFcfa || 0,
      overdueCount,
    },
  };
}

function postAccountingEntry(params: {
  user: AccountingUser;
  journalCode: string;
  entryDate: string;
  reference: string;
  description: string;
  lines: AccountingEntryLine[];
}): { id: string; entryNumber: string } {
  const { user, journalCode, entryDate, reference, description, lines } = params;
  const fy =
    store.accountingFiscalYears.find((f) => f.organizationId === user.organizationId) ||
    store.accountingFiscalYears[0];
  const seq =
    store.accountingEntries.filter((e) => e.organizationId === user.organizationId).length + 1;
  const id = `ent-tax-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const entryNumber = `${journalCode}-${entryDate.slice(0, 4)}-${String(seq).padStart(4, '0')}`;

  store.accountingEntries.unshift({
    id,
    organizationId: user.organizationId,
    fiscalYearId: fy?.id || 'fy-2026',
    journalCode,
    entryNumber,
    entryDate,
    reference,
    description,
    lines,
    createdBy: user.name,
    createdAt: new Date().toISOString(),
  });
  return { id, entryNumber };
}

export function registerTaxDeclarationsModule(
  app: Express,
  deps: RegisterTaxDeclarationsDeps,
): void {
  app.get('/api/accounting/tax-declarations/overview', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    return res.json(buildOverview(user));
  });

  app.put('/api/accounting/tax-declarations/profile', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const profile = getOrInitTaxProfile(user.organizationId, user.organizationName);
    const body = req.body as Partial<OrgTaxProfile>;
    if (typeof body.ninea === 'string' && body.ninea.trim()) {
      profile.ninea = body.ninea.trim().slice(0, 40);
    }
    if (typeof body.cofi === 'string' && body.cofi.trim()) {
      profile.cofi = body.cofi.trim().slice(0, 40);
    }
    if (typeof body.taxOfficeLabel === 'string' && body.taxOfficeLabel.trim()) {
      profile.taxOfficeLabel = body.taxOfficeLabel.trim().slice(0, 120);
    }
    if (body.regimeFiscal && VALID_REGIMES.has(body.regimeFiscal)) {
      profile.regimeFiscal = body.regimeFiscal;
    }

    scheduleServerSave();
    return res.json(buildOverview(user));
  });

  app.post('/api/accounting/tax-declarations/compute', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const body = req.body as {
      type?: TaxDeclarationType;
      period?: string;
      adjustmentsFcfa?: number;
      notes?: string;
      status?: TaxDeclarationStatus;
    };

    const type: TaxDeclarationType =
      body.type && VALID_TYPES.has(body.type) ? body.type : 'TVA_MENSUELLE';
    const period = normalizePeriod(type, body.period);
    const profile = getOrInitTaxProfile(user.organizationId, user.organizationName);
    const fy =
      store.accountingFiscalYears.find((f) => f.organizationId === user.organizationId) ||
      store.accountingFiscalYears[0];

    const existing = declarationsStore.find(
      (d) =>
        d.organizationId === user.organizationId &&
        d.type === type &&
        d.period === period &&
        d.status !== 'DEPOSEE_DGID' &&
        d.status !== 'PAYEE',
    );

    const calc = computeDeclarationFromLedger({
      orgId: user.organizationId,
      type,
      period,
      adjustmentsFcfa:
        typeof body.adjustmentsFcfa === 'number'
          ? body.adjustmentsFcfa
          : existing?.adjustmentsFcfa,
    });

    const now = new Date().toISOString();
    if (existing) {
      existing.lines = calc.lines;
      existing.taxableBaseFcfa = calc.taxableBaseFcfa;
      existing.grossTaxFcfa = calc.grossTaxFcfa;
      existing.deductibleOrCreditFcfa = calc.deductibleOrCreditFcfa;
      existing.priorCreditCarryforwardFcfa = calc.priorCreditCarryforwardFcfa;
      existing.adjustmentsFcfa = calc.adjustmentsFcfa;
      existing.netPayableFcfa = calc.netPayableFcfa;
      existing.creditToCarryForwardFcfa = calc.creditToCarryForwardFcfa;
      if (typeof body.notes === 'string') existing.notes = body.notes.trim().slice(0, 500);
      if (body.status === 'BROUILLON' || body.status === 'A_VALIDER') {
        existing.status = body.status;
      }
      existing.updatedAt = now;

      deps.addAuditLog({
        actorId: user.id,
        actorName: user.name,
        actorSpace: 'accounting',
        action: 'TAX_DECLARATION_RECOMPUTED',
        target: existing.reference,
        details: `${TAX_TYPE_LABELS[type]} (${existing.periodLabel}) recalculée depuis le Grand Livre.`,
        severity: 'INFO',
      });
      scheduleServerSave();
      return res.json({ declaration: existing, ...buildOverview(user) });
    }

    const seq =
      declarationsStore.filter((d) => d.organizationId === user.organizationId).length + 1;
    const typeShort = type.split('_')[0];
    const reference = `DECL-${typeShort}-${period.replace('-', '')}-${String(seq).padStart(3, '0')}`;
    const created: TaxDeclarationRecord = {
      id: `tax-${Date.now()}-${seq}`,
      organizationId: user.organizationId,
      reference,
      type,
      regimeFiscal: profile.regimeFiscal,
      period,
      periodLabel: formatPeriodLabel(type, period),
      dueDate: computeDueDate(type, period),
      fiscalYearId: fy?.id || 'fy-2026',
      ninea: profile.ninea,
      cofi: profile.cofi,
      taxOfficeLabel: profile.taxOfficeLabel,
      lines: calc.lines,
      taxableBaseFcfa: calc.taxableBaseFcfa,
      grossTaxFcfa: calc.grossTaxFcfa,
      deductibleOrCreditFcfa: calc.deductibleOrCreditFcfa,
      priorCreditCarryforwardFcfa: calc.priorCreditCarryforwardFcfa,
      adjustmentsFcfa: calc.adjustmentsFcfa,
      netPayableFcfa: calc.netPayableFcfa,
      creditToCarryForwardFcfa: calc.creditToCarryForwardFcfa,
      status: body.status === 'A_VALIDER' ? 'A_VALIDER' : 'BROUILLON',
      notes: body.notes?.trim().slice(0, 500) || undefined,
      createdBy: user.name,
      createdAt: now,
      updatedAt: now,
    };
    declarationsStore.unshift(created);

    deps.addAuditLog({
      actorId: user.id,
      actorName: user.name,
      actorSpace: 'accounting',
      action: 'TAX_DECLARATION_CREATED',
      target: reference,
      details: `Nouvelle déclaration fiscale ${TAX_TYPE_LABELS[type]} (${created.periodLabel}).`,
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.status(201).json({ declaration: created, ...buildOverview(user) });
  });

  app.patch('/api/accounting/tax-declarations/:id', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const decl = declarationsStore.find(
      (d) => d.id === req.params.id && d.organizationId === user.organizationId,
    );
    if (!decl) return res.status(404).json({ error: 'Déclaration fiscale introuvable.' });

    const body = req.body as {
      adjustmentsFcfa?: number;
      priorCreditCarryforwardFcfa?: number;
      notes?: string;
      ninea?: string;
      cofi?: string;
      taxOfficeLabel?: string;
      regimeFiscal?: TaxRegimeCode;
      status?: 'BROUILLON' | 'A_VALIDER';
      supportingAttachments?: unknown;
    };

    if (decl.status === 'BROUILLON' || decl.status === 'A_VALIDER') {
      const nextAdj =
        typeof body.adjustmentsFcfa === 'number' && Number.isFinite(body.adjustmentsFcfa)
          ? Math.round(body.adjustmentsFcfa)
          : decl.adjustmentsFcfa;
      const nextPriorCredit =
        typeof body.priorCreditCarryforwardFcfa === 'number' &&
        Number.isFinite(body.priorCreditCarryforwardFcfa)
          ? Math.max(0, Math.round(body.priorCreditCarryforwardFcfa))
          : decl.priorCreditCarryforwardFcfa;

      const calc = computeDeclarationFromLedger({
        orgId: user.organizationId,
        type: decl.type,
        period: decl.period,
        adjustmentsFcfa: nextAdj,
        priorCreditOverride: nextPriorCredit,
      });

      decl.lines = calc.lines;
      decl.taxableBaseFcfa = calc.taxableBaseFcfa;
      decl.grossTaxFcfa = calc.grossTaxFcfa;
      decl.deductibleOrCreditFcfa = calc.deductibleOrCreditFcfa;
      decl.priorCreditCarryforwardFcfa = calc.priorCreditCarryforwardFcfa;
      decl.adjustmentsFcfa = calc.adjustmentsFcfa;
      decl.netPayableFcfa = calc.netPayableFcfa;
      decl.creditToCarryForwardFcfa = calc.creditToCarryForwardFcfa;

      if (body.status === 'BROUILLON' || body.status === 'A_VALIDER') {
        decl.status = body.status;
      }
      if (typeof body.ninea === 'string' && body.ninea.trim()) {
        decl.ninea = body.ninea.trim().slice(0, 40);
      }
      if (typeof body.cofi === 'string') {
        decl.cofi = body.cofi.trim().slice(0, 40);
      }
      if (typeof body.taxOfficeLabel === 'string' && body.taxOfficeLabel.trim()) {
        decl.taxOfficeLabel = body.taxOfficeLabel.trim().slice(0, 120);
      }
      if (body.regimeFiscal && VALID_REGIMES.has(body.regimeFiscal)) {
        decl.regimeFiscal = body.regimeFiscal;
      }
    }

    if (typeof body.notes === 'string') {
      decl.notes = body.notes.trim().slice(0, 500) || undefined;
    }
    if (body.supportingAttachments !== undefined) {
      decl.supportingAttachments = sanitizeChatAttachments(body.supportingAttachments);
    }

    decl.updatedAt = new Date().toISOString();
    scheduleServerSave();
    return res.json({ declaration: decl, ...buildOverview(user) });
  });

  app.post('/api/accounting/tax-declarations/:id/file', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const decl = declarationsStore.find(
      (d) => d.id === req.params.id && d.organizationId === user.organizationId,
    );
    if (!decl) return res.status(404).json({ error: 'Déclaration fiscale introuvable.' });
    if (decl.status === 'DEPOSEE_DGID' || decl.status === 'PAYEE') {
      return res.status(400).json({ error: 'Cette déclaration a déjà été déposée à la DGID.' });
    }

    const body = req.body as {
      receiptNumber?: string;
      postLiquidationEntry?: boolean;
      entryDate?: string;
    };

    ensureFiscalSyscohadaAccounts(user.organizationId);
    const now = new Date().toISOString();
    const entryDate =
      typeof body.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.entryDate)
        ? body.entryDate
        : now.slice(0, 10);

    decl.status = 'DEPOSEE_DGID';
    decl.filedAt = now;
    decl.filedByName = user.name;
    decl.receiptNumber =
      body.receiptNumber?.trim() ||
      `ETAX-${decl.period.replace('-', '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    // Post balanced SYSCOHADA liquidation entry in OD journal if requested (default true)
    if (body.postLiquidationEntry !== false && !decl.liquidationEntryId) {
      let lines: AccountingEntryLine[] = [];
      if (decl.type === 'TVA_MENSUELLE') {
        const debitTotal = decl.grossTaxFcfa + decl.creditToCarryForwardFcfa;
        const creditTotal =
          decl.deductibleOrCreditFcfa + decl.priorCreditCarryforwardFcfa + decl.netPayableFcfa;
        const balanceDelta = debitTotal - creditTotal;
        const tvaDueAdjusted = Math.max(0, decl.netPayableFcfa + (balanceDelta > 0 ? balanceDelta : 0));
        if (decl.grossTaxFcfa > 0) {
          lines.push({
            accountCode: '4431',
            accountLabel: 'TVA facturée sur ventes (18%)',
            label: `Solde TVA collectée ${decl.periodLabel}`,
            debit: decl.grossTaxFcfa,
            credit: 0,
          });
        }
        if (decl.creditToCarryForwardFcfa > 0) {
          lines.push({
            accountCode: '4449',
            accountLabel: 'État, crédit de TVA à reporter',
            label: `Constatation crédit TVA ${decl.periodLabel}`,
            debit: decl.creditToCarryForwardFcfa,
            credit: 0,
          });
        }
        if (decl.deductibleOrCreditFcfa > 0) {
          lines.push({
            accountCode: '4452',
            accountLabel: 'TVA récupérable sur achats',
            label: `Solde TVA déductible ${decl.periodLabel}`,
            debit: 0,
            credit: decl.deductibleOrCreditFcfa,
          });
        }
        if (decl.priorCreditCarryforwardFcfa > 0) {
          lines.push({
            accountCode: '4449',
            accountLabel: 'État, crédit de TVA à reporter',
            label: `Imputation crédit antérieur ${decl.periodLabel}`,
            debit: 0,
            credit: decl.priorCreditCarryforwardFcfa,
          });
        }
        if (tvaDueAdjusted > 0) {
          lines.push({
            accountCode: '4441',
            accountLabel: 'État, TVA due',
            label: `TVA nette due DGID (${decl.periodLabel})`,
            debit: 0,
            credit: tvaDueAdjusted,
          });
        }
      } else if (decl.netPayableFcfa > 0) {
        const liabilityAccount =
          decl.type === 'VRS_SALAIRES'
            ? { code: '4472', label: 'État, impôts sur salaires (VRS : IR, TRIMF, CFCE)' }
            : decl.type === 'BRS_PRESTATAIRES'
            ? { code: '4478', label: 'État, autres impôts retenus à la source (BRS 5%)' }
            : { code: '441', label: 'État, impôts sur les bénéfices (IS / IMF)' };
        const chargeAccount =
          decl.type === 'VRS_SALAIRES'
            ? { code: '641', label: 'Impôts et taxes directs' }
            : decl.type === 'BRS_PRESTATAIRES'
            ? { code: '401', label: 'Fournisseurs, dettes en compte' }
            : { code: '891', label: 'Impôts sur les bénéfices de l’exercice' };

        lines = [
          {
            accountCode: chargeAccount.code,
            accountLabel: chargeAccount.label,
            label: `Liquidation ${decl.reference} (${decl.periodLabel})`,
            debit: decl.netPayableFcfa,
            credit: 0,
          },
          {
            accountCode: liabilityAccount.code,
            accountLabel: liabilityAccount.label,
            label: `Dette fiscale DGID ${decl.reference}`,
            debit: 0,
            credit: decl.netPayableFcfa,
          },
        ];
      }

      const dSum = lines.reduce((s, l) => s + l.debit, 0);
      const cSum = lines.reduce((s, l) => s + l.credit, 0);
      if (lines.length >= 2 && Math.abs(dSum - cSum) < 0.01 && dSum > 0) {
        const posted = postAccountingEntry({
          user,
          journalCode: 'OD',
          entryDate,
          reference: decl.reference,
          description: `Liquidation fiscale ${TAX_TYPE_LABELS[decl.type]} — ${decl.periodLabel}`,
          lines,
        });
        decl.liquidationEntryId = posted.id;
        decl.liquidationEntryNumber = posted.entryNumber;
      }
    }

    // If netPayable is 0 (e.g. TVA credit carryforward), filing immediately settles payment status cleanly
    if (decl.netPayableFcfa === 0) {
      decl.status = 'PAYEE';
      decl.paymentMethod = 'COMPENSATION_CREDIT';
      decl.paidAt = now;
      decl.paidByName = user.name;
    }

    decl.updatedAt = now;
    deps.addAuditLog({
      actorId: user.id,
      actorName: user.name,
      actorSpace: 'accounting',
      action: 'TAX_DECLARATION_FILED_DGID',
      target: decl.reference,
      details: `Déclaration ${decl.reference} déposée DGID (quittance ${decl.receiptNumber}, net à payer ${decl.netPayableFcfa.toLocaleString('fr-FR')} FCFA).`,
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json({ declaration: decl, ...buildOverview(user) });
  });

  app.post('/api/accounting/tax-declarations/:id/pay', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const decl = declarationsStore.find(
      (d) => d.id === req.params.id && d.organizationId === user.organizationId,
    );
    if (!decl) return res.status(404).json({ error: 'Déclaration fiscale introuvable.' });
    if (decl.status === 'PAYEE') {
      return res.status(400).json({ error: 'Cette déclaration fiscale est déjà marquée comme payée.' });
    }

    const body = req.body as {
      paymentMethod?: TaxPaymentMethod;
      receiptNumber?: string;
      paymentDate?: string;
      postPaymentEntry?: boolean;
    };

    ensureFiscalSyscohadaAccounts(user.organizationId);
    const now = new Date().toISOString();
    const paymentDate =
      typeof body.paymentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate)
        ? body.paymentDate
        : now.slice(0, 10);

    const method: TaxPaymentMethod =
      body.paymentMethod && VALID_PAYMENT_METHODS.has(body.paymentMethod)
        ? body.paymentMethod
        : 'VIREMENT_E_TAX';

    if (!decl.filedAt) {
      decl.filedAt = now;
      decl.filedByName = user.name;
    }
    decl.status = 'PAYEE';
    decl.paymentMethod = method;
    decl.receiptNumber =
      body.receiptNumber?.trim() ||
      decl.receiptNumber ||
      `Q-TRESOR-${decl.period.replace('-', '')}-${String(Math.floor(100 + Math.random() * 900))}`;
    decl.paidAt = now;
    decl.paidByName = user.name;

    if (body.postPaymentEntry !== false && decl.netPayableFcfa > 0 && !decl.paymentEntryId) {
      const taxAccount =
        decl.type === 'TVA_MENSUELLE'
          ? { code: '4441', label: 'État, TVA due' }
          : decl.type === 'VRS_SALAIRES'
          ? { code: '4472', label: 'État, impôts sur salaires (VRS : IR, TRIMF, CFCE)' }
          : decl.type === 'BRS_PRESTATAIRES'
          ? { code: '4478', label: 'État, autres impôts retenus à la source (BRS 5%)' }
          : { code: '441', label: 'État, impôts sur les bénéfices (IS / IMF)' };

      const posted = postAccountingEntry({
        user,
        journalCode: 'BQ',
        entryDate: paymentDate,
        reference: decl.receiptNumber,
        description: `Règlement Trésor Public DGID — ${decl.reference} (${decl.periodLabel})`,
        lines: [
          {
            accountCode: taxAccount.code,
            accountLabel: taxAccount.label,
            label: `Règlement ${decl.reference} (${decl.receiptNumber})`,
            debit: decl.netPayableFcfa,
            credit: 0,
          },
          {
            accountCode: '521',
            accountLabel: 'Banques locales',
            label: `Virement Trésor / DGID ${decl.periodLabel}`,
            debit: 0,
            credit: decl.netPayableFcfa,
          },
        ],
      });
      decl.paymentEntryId = posted.id;
      decl.paymentEntryNumber = posted.entryNumber;
    }

    decl.updatedAt = now;
    deps.addAuditLog({
      actorId: user.id,
      actorName: user.name,
      actorSpace: 'accounting',
      action: 'TAX_DECLARATION_PAID',
      target: decl.reference,
      details: `Règlement DGID enregistré (${decl.netPayableFcfa.toLocaleString('fr-FR')} FCFA · quittance ${decl.receiptNumber}).`,
      severity: 'INFO',
    });
    scheduleServerSave();
    return res.json({ declaration: decl, ...buildOverview(user) });
  });

  app.delete('/api/accounting/tax-declarations/:id', (req: Request, res: Response) => {
    const user = deps.getAccountingUser(req);
    if (!user) return res.status(401).json({ error: 'Authentification comptable requise.' });
    if (user.role === 'READ_ONLY') return res.status(403).json({ error: 'Accès en lecture seule.' });

    const idx = declarationsStore.findIndex(
      (d) => d.id === req.params.id && d.organizationId === user.organizationId,
    );
    if (idx === -1) return res.status(404).json({ error: 'Déclaration fiscale introuvable.' });
    if (declarationsStore[idx].status === 'DEPOSEE_DGID' || declarationsStore[idx].status === 'PAYEE') {
      return res.status(400).json({
        error: 'Impossible de supprimer une déclaration déjà déposée ou payée.',
      });
    }
    const removed = declarationsStore.splice(idx, 1)[0];
    deps.addAuditLog({
      actorId: user.id,
      actorName: user.name,
      actorSpace: 'accounting',
      action: 'TAX_DECLARATION_DELETED',
      target: removed.reference,
      details: `Brouillon fiscal ${removed.reference} supprimé.`,
      severity: 'WARNING',
    });
    scheduleServerSave();
    return res.json(buildOverview(user));
  });
}
