import type { Express, Request, Response } from 'express';
import type {
  AttendanceEntry,
  AttendanceScheduleDay,
  AttendanceScheduleDayStatus,
  EmployeeAttendanceSummary,
  EmployeeRecord,
  PayrollOverviewPayload,
  PayslipLineItem,
  PayslipRecord,
  PayslipStatus,
} from '../src/types.js';
import { getCahierCollections, pushPlatformNotification, type ActiveActorContext } from './cahierModules.js';
import { store } from './db.js';
import { getEmployeesList } from './employeesModule.js';
import { registerModulePersistence } from './persistence.js';

export interface RegisterPayrollDeps {
  getActiveActor: (req: Request) => ActiveActorContext | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: ActiveActorContext['space'];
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

const WEEKDAY_SHORT_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

const payslipsStore: PayslipRecord[] = [];
let demoSeeded = false;

function isValidPeriod(period: unknown): period is string {
  return typeof period === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
}

function isValidIsoDate(dateStr: unknown): dateStr is string {
  return typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

function isValidTimeHm(timeStr: unknown): timeStr is string {
  return typeof timeStr === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

function formatPeriodLabel(period: string): string {
  const [yStr, mStr] = period.split('-');
  const mIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES_FR[mIdx] || mStr;
  return `${monthName} ${yStr}`;
}

function parseMinutes(hm?: string): number | null {
  if (!hm || !isValidTimeHm(hm)) return null;
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

function computeWorkedHoursFromClock(checkIn?: string, checkOut?: string): number {
  const inMin = parseMinutes(checkIn);
  const outMin = parseMinutes(checkOut);
  if (inMin === null || outMin === null || outMin <= inMin) return 8;
  const rawHours = (outMin - inMin) / 60;
  // Standard 1h lunch pause if shift spans more than 6.5h
  const netHours = rawHours >= 6.5 ? rawHours - 1 : rawHours;
  return Math.max(0.5, Math.round(netHours * 100) / 100);
}

function computeLateMinutes(checkIn?: string, status?: AttendanceEntry['status']): number {
  const inMin = parseMinutes(checkIn);
  // Standard shift start 08:00 with 30-min grace threshold (08:30)
  const threshold = 8 * 60 + 30;
  if (inMin !== null && inMin > threshold) {
    return inMin - threshold;
  }
  return status === 'RETARD' ? 15 : 0;
}

function listMonthDates(period: string): string[] {
  const [year, month] = period.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const out: string[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    out.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return out;
}

function resolvePayrollCompanyOrgId(orgId: string): string {
  return orgId;
}

function canManagePayroll(actor: ActiveActorContext): boolean {
  return (
    (actor.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(actor.role)) ||
    (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role))
  );
}

function canEditAttendancePlanning(actor: ActiveActorContext): boolean {
  return canManagePayroll(actor) || (actor.space === 'intranet' && actor.role === 'MANAGER');
}

function computeSenegalMonthlyIr(taxableGrossFcfa: number, fiscalParts: number): number {
  if (taxableGrossFcfa <= 0) return 0;
  // 30% professional abatement capped at 75,000 FCFA / month
  const abatement = Math.min(Math.round(taxableGrossFcfa * 0.3), 75000);
  const netTaxable = Math.max(0, taxableGrossFcfa - abatement);
  // Monthly progressive IR brackets (CGI Sénégal annual brackets / 12)
  const brackets: Array<{ min: number; max: number; rate: number }> = [
    { min: 0, max: 52500, rate: 0 },
    { min: 52500, max: 125000, rate: 0.2 },
    { min: 125000, max: 333333, rate: 0.3 },
    { min: 333333, max: 666667, rate: 0.35 },
    { min: 666667, max: 1125000, rate: 0.37 },
    { min: 1125000, max: Number.POSITIVE_INFINITY, rate: 0.4 },
  ];
  let grossTax = 0;
  for (const b of brackets) {
    if (netTaxable > b.min) {
      const slice = Math.min(netTaxable, b.max) - b.min;
      grossTax += slice * b.rate;
    }
  }
  // Family quotient reduction by fiscalParts
  const parts = Math.max(1, fiscalParts || 1);
  let reductionRate = 0;
  if (parts >= 3.5) reductionRate = 0.35;
  else if (parts >= 3) reductionRate = 0.3;
  else if (parts >= 2.5) reductionRate = 0.25;
  else if (parts >= 2) reductionRate = 0.2;
  else if (parts >= 1.5) reductionRate = 0.1;

  const reduction = Math.min(grossTax * reductionRate, parts * 25000);
  return Math.max(0, Math.round(grossTax - reduction));
}

function computeEmployeeScheduleForPeriod(
  emp: EmployeeRecord,
  period: string,
  referenceDate: string,
): EmployeeAttendanceSummary {
  const { attendanceEntries, leaveRequests, senegalHolidays } = getCahierCollections();
  const holidayMap = new Map(senegalHolidays.map((h) => [h.date, h]));

  const empLeaves = leaveRequests.filter(
    (l) =>
      l.userId === emp.userId &&
      (l.status === 'APPROUVE' || l.status === 'APPROUVE_N1'),
  );

  const empAttByDate = new Map<string, AttendanceEntry[]>();
  for (const att of attendanceEntries) {
    if (att.userId !== emp.userId || !att.date.startsWith(period)) continue;
    const list = empAttByDate.get(att.date) || [];
    list.push(att);
    empAttByDate.set(att.date, list);
  }

  const dates = listMonthDates(period);
  const days: AttendanceScheduleDay[] = [];

  let scheduledWorkingDays = 0;
  let presentDays = 0;
  let teleworkDays = 0;
  let lateDays = 0;
  let totalLateMinutes = 0;
  let paidLeaveDays = 0;
  let holidayDays = 0;
  let justifiedAbsenceDays = 0;
  let unpaidAbsenceDays = 0;
  let unclockedDays = 0;
  let totalWorkedHours = 0;
  let overtimeHours = 0;

  for (const date of dates) {
    const dt = new Date(`${date}T12:00:00Z`);
    const dow = dt.getUTCDay();
    const dayNum = dt.getUTCDate();
    const weekdayLabel = WEEKDAY_SHORT_FR[dow] || '';

    if (dow === 0 || dow === 6) {
      // Allow weekend overtime attendance if explicitly clocked
      const weekendAtt = (empAttByDate.get(date) || [])[0];
      if (weekendAtt) {
        const hrs = computeWorkedHoursFromClock(weekendAtt.checkInTime, weekendAtt.checkOutTime);
        const ot = weekendAtt.overtimeHours > 0 ? weekendAtt.overtimeHours : hrs;
        totalWorkedHours += hrs;
        overtimeHours += ot;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: weekendAtt.status === 'TELETRAVAIL' ? 'TELETRAVAIL' : 'PRESENT',
          checkInTime: weekendAtt.checkInTime,
          checkOutTime: weekendAtt.checkOutTime,
          workedHours: hrs,
          overtimeHours: ot,
          lateMinutes: 0,
          site: weekendAtt.site,
          mode: weekendAtt.mode,
          sourceLabel: 'Astreinte week-end',
          attendanceEntryId: weekendAtt.id,
          note: weekendAtt.note,
        });
      } else {
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'WEEKEND',
          workedHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
        });
      }
      continue;
    }

    const holiday = holidayMap.get(date);
    if (holiday) {
      scheduledWorkingDays += 1;
      holidayDays += 1;
      totalWorkedHours += 8;
      days.push({
        date,
        weekdayLabel,
        dayOfMonth: dayNum,
        status: 'FERIE',
        workedHours: 8,
        overtimeHours: 0,
        lateMinutes: 0,
        sourceLabel: `Férié · ${holiday.label}`,
      });
      continue;
    }

    scheduledWorkingDays += 1;

    // 1. Check explicit attendance log on that date
    const dayEntries = empAttByDate.get(date) || [];
    if (dayEntries.length > 0) {
      const att = dayEntries[0];
      if (att.status === 'ABSENCE_INJUSTIFIEE') {
        unpaidAbsenceDays += 1;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'ABSENCE_INJUSTIFIEE',
          workedHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          site: att.site,
          mode: att.mode,
          sourceLabel: 'Absence non justifiée',
          attendanceEntryId: att.id,
          note: att.note,
        });
        continue;
      }
      if (att.status === 'ABSENCE_JUSTIFIEE') {
        justifiedAbsenceDays += 1;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'ABSENCE_JUSTIFIEE',
          workedHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          site: att.site,
          mode: att.mode,
          sourceLabel: 'Absence justifiée',
          attendanceEntryId: att.id,
          note: att.note,
        });
        continue;
      }

      const checkOut = att.checkOutTime || '17:00';
      const hrs = computeWorkedHoursFromClock(att.checkInTime, checkOut);
      const lateMin = computeLateMinutes(att.checkInTime, att.status);
      const extraFromClock = hrs > 8.25 ? Math.round((hrs - 8) * 100) / 100 : 0;
      const dayOt = att.overtimeHours > 0 ? att.overtimeHours : extraFromClock;

      const mappedStatus: AttendanceScheduleDayStatus =
        att.status === 'TELETRAVAIL'
          ? 'TELETRAVAIL'
          : lateMin > 0 || att.status === 'RETARD'
            ? 'RETARD'
            : 'PRESENT';

      presentDays += 1;
      if (mappedStatus === 'TELETRAVAIL') teleworkDays += 1;
      if (mappedStatus === 'RETARD') {
        lateDays += 1;
        totalLateMinutes += lateMin;
      }
      totalWorkedHours += hrs;
      overtimeHours += dayOt;

      days.push({
        date,
        weekdayLabel,
        dayOfMonth: dayNum,
        status: mappedStatus,
        checkInTime: att.checkInTime,
        checkOutTime: att.checkOutTime || checkOut,
        workedHours: hrs,
        overtimeHours: dayOt,
        lateMinutes: lateMin,
        site: att.site,
        mode: att.mode,
        sourceLabel:
          att.verifiedViaQr
            ? `QR ${att.qrCheckpointCode || 'Site'}`
            : att.mode === 'PLANNING_RH'
              ? 'Planning RH'
              : att.status === 'TELETRAVAIL'
                ? 'Télétravail'
                : 'Pointage',
        attendanceEntryId: att.id,
        note: att.note,
      });
      continue;
    }

    // 2. Check approved leave / mission covering date
    const matchingLeave = empLeaves.find((l) => date >= l.startDate && date <= l.endDate);
    if (matchingLeave) {
      if (matchingLeave.leaveType === 'SANS_SOLDE') {
        const dayFraction = matchingLeave.halfDay !== 'FULL' ? 0.5 : 1;
        unpaidAbsenceDays += dayFraction;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'ABSENCE_INJUSTIFIEE',
          workedHours: dayFraction === 0.5 ? 4 : 0,
          overtimeHours: 0,
          lateMinutes: 0,
          sourceLabel: `Congé sans solde (${matchingLeave.reference})`,
          note: matchingLeave.reason,
        });
      } else if (matchingLeave.leaveType === 'MISSION') {
        presentDays += 1;
        totalWorkedHours += 8;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'MISSION',
          checkInTime: '08:00',
          checkOutTime: '17:00',
          workedHours: 8,
          overtimeHours: 0,
          lateMinutes: 0,
          sourceLabel: `Mission (${matchingLeave.reference})`,
          note: matchingLeave.reason,
        });
      } else {
        const dayFraction = matchingLeave.halfDay !== 'FULL' ? 0.5 : 1;
        paidLeaveDays += dayFraction;
        totalWorkedHours += dayFraction === 0.5 ? 4 : 8;
        days.push({
          date,
          weekdayLabel,
          dayOfMonth: dayNum,
          status: 'CONGE_PAYE',
          workedHours: dayFraction === 0.5 ? 4 : 8,
          overtimeHours: 0,
          lateMinutes: 0,
          sourceLabel: `${matchingLeave.leaveType} (${matchingLeave.reference})`,
          note: matchingLeave.reason,
        });
      }
      continue;
    }

    // 3. Future vs past unclocked day
    if (date > referenceDate) {
      days.push({
        date,
        weekdayLabel,
        dayOfMonth: dayNum,
        status: 'A_VENIR',
        workedHours: 0,
        overtimeHours: 0,
        lateMinutes: 0,
        sourceLabel: 'Planifié',
      });
    } else {
      unclockedDays += 1;
      days.push({
        date,
        weekdayLabel,
        dayOfMonth: dayNum,
        status: 'NON_POINTE',
        workedHours: 0,
        overtimeHours: 0,
        lateMinutes: 0,
        sourceLabel: 'Non pointé',
      });
    }
  }

  const paidOrCoveredDays = presentDays + paidLeaveDays + holidayDays;
  const attendanceRatePct =
    scheduledWorkingDays > 0
      ? Math.min(100, Math.round((paidOrCoveredDays / scheduledWorkingDays) * 100))
      : 100;

  return {
    userId: emp.userId,
    employeeName: emp.name,
    matricule: emp.matricule,
    department: emp.department,
    jobTitle: emp.jobTitle,
    site: emp.site,
    workCycle: emp.workCycle,
    contractType: emp.contractType,
    avatarUrl: emp.avatarUrl,
    period,
    scheduledWorkingDays,
    scheduledHours: scheduledWorkingDays * 8,
    presentDays,
    teleworkDays,
    lateDays,
    totalLateMinutes,
    paidLeaveDays,
    holidayDays,
    justifiedAbsenceDays,
    unpaidAbsenceDays,
    unclockedDays,
    totalWorkedHours: Math.round(totalWorkedHours * 100) / 100,
    overtimeHours: Math.round(overtimeHours * 100) / 100,
    attendanceRatePct,
    days,
  };
}

function calculatePayslipFromSchedule(
  emp: EmployeeRecord,
  schedule: EmployeeAttendanceSummary,
  actorName: string,
  options?: {
    deductUnclockedDays?: boolean;
    applyLateDeduction?: boolean;
    advanceDeductionFcfa?: number;
    bonusAdjustmentFcfa?: number;
    notes?: string;
    existing?: PayslipRecord;
  },
): PayslipRecord {
  const deductUnclockedDays = Boolean(options?.deductUnclockedDays);
  const applyLateDeduction = Boolean(options?.applyLateDeduction);
  const advanceDeductionFcfa = Math.max(0, Math.round(Number(options?.advanceDeductionFcfa ?? 0)));
  const bonusAdjustmentFcfa = Math.round(Number(options?.bonusAdjustmentFcfa ?? 0));

  const scheduledDays = Math.max(1, schedule.scheduledWorkingDays);
  const baseSalaryContractFcfa = Math.max(0, Math.round(emp.baseSalaryFcfa || 0));
  const extraSalaryFcfa = Math.max(0, Math.round(emp.extraSalaryFcfa || 0));
  const responsibilityAllowanceFcfa = Math.max(0, Math.round(emp.responsibilityAllowanceFcfa || 0));
  const rawTransport = Math.max(0, Math.round(emp.transportAllowanceFcfa || 0));

  const dailyRateFcfa = Math.round(baseSalaryContractFcfa / scheduledDays);
  const hourlyRateFcfa = Math.round((baseSalaryContractFcfa + extraSalaryFcfa) / 173.33);

  const deductibleAbsenceDays =
    schedule.unpaidAbsenceDays + (deductUnclockedDays ? schedule.unclockedDays : 0);
  const absenceDeductionFcfa = Math.min(
    baseSalaryContractFcfa,
    Math.round(dailyRateFcfa * deductibleAbsenceDays),
  );

  const lateDeductionFcfa =
    applyLateDeduction && schedule.totalLateMinutes > 15
      ? Math.round((schedule.totalLateMinutes / 60) * hourlyRateFcfa)
      : 0;

  // Code du Travail Sénégal overtime tiers: +15% up to 8h, +40% beyond 8h
  const otTier1Hours = Math.min(schedule.overtimeHours, 8);
  const otTier2Hours = Math.max(0, schedule.overtimeHours - 8);
  const overtimePayFcfa = Math.round(
    (otTier1Hours * 1.15 + otTier2Hours * 1.4) * hourlyRateFcfa,
  );

  const taxableGrossFcfa = Math.max(
    0,
    baseSalaryContractFcfa +
      extraSalaryFcfa +
      responsibilityAllowanceFcfa +
      overtimePayFcfa +
      bonusAdjustmentFcfa -
      absenceDeductionFcfa -
      lateDeductionFcfa,
  );

  const activePaidDaysRatio =
    emp.contractType === 'BENEVOLE'
      ? 0
      : Math.max(0, Math.min(1, (scheduledDays - deductibleAbsenceDays) / scheduledDays));
  const transportAllowanceFcfa = Math.round(rawTransport * activePaidDaysRatio);
  const totalGrossFcfa = taxableGrossFcfa + transportAllowanceFcfa;

  const isSalariedContract = emp.contractType === 'CDI' || emp.contractType === 'CDD';

  const ipresEmployeeFcfa = isSalariedContract
    ? Math.round(Math.min(taxableGrossFcfa, 432000) * 0.056)
    : 0;
  const isCadre =
    isSalariedContract &&
    ((emp.conventionCategory || '').toLowerCase().includes('cadre') || taxableGrossFcfa > 432000);
  const ipresCadreEmployeeFcfa = isCadre
    ? Math.round(Math.min(taxableGrossFcfa, 1296000) * 0.024)
    : 0;
  const ipmEmployeeFcfa =
    isSalariedContract &&
    emp.ipmScheme &&
    !emp.ipmScheme.toLowerCase().includes('non applicable')
      ? 7500
      : 0;
  const trimfFcfa = !isSalariedContract
    ? 0
    : taxableGrossFcfa < 100000
      ? 0
      : taxableGrossFcfa < 250000
        ? 900
        : taxableGrossFcfa < 600000
          ? 1500
          : 3000;
  const irFcfa = isSalariedContract
    ? computeSenegalMonthlyIr(taxableGrossFcfa, emp.fiscalParts || 1)
    : 0;

  const totalEmployeeDeductionsFcfa =
    ipresEmployeeFcfa +
    ipresCadreEmployeeFcfa +
    ipmEmployeeFcfa +
    trimfFcfa +
    irFcfa +
    advanceDeductionFcfa;

  const netPayableFcfa = Math.max(0, totalGrossFcfa - totalEmployeeDeductionsFcfa);

  // Employer charges (informatif + SYSCOHADA)
  const ipresEmployerRg = isSalariedContract ? Math.round(Math.min(taxableGrossFcfa, 432000) * 0.084) : 0;
  const ipresEmployerCadre = isCadre ? Math.round(Math.min(taxableGrossFcfa, 1296000) * 0.036) : 0;
  const cssPf = isSalariedContract ? Math.round(Math.min(taxableGrossFcfa, 63000) * 0.07) : 0;
  const cssAt = isSalariedContract ? Math.round(Math.min(taxableGrossFcfa, 63000) * 0.03) : 0;
  const cfce = isSalariedContract ? Math.round(taxableGrossFcfa * 0.03) : 0;
  const employerChargesFcfa = ipresEmployerRg + ipresEmployerCadre + cssPf + cssAt + cfce;

  const lines: PayslipLineItem[] = [
    {
      code: '100',
      label: emp.contractType === 'STAGE' ? 'Gratification mensuelle de stage' : 'Salaire de base contractuel',
      category: 'GAIN',
      baseAmount: baseSalaryContractFcfa,
      rateOrQty: `${scheduledDays} j prévus`,
      amountFcfa: baseSalaryContractFcfa,
    },
  ];
  if (extraSalaryFcfa > 0) {
    lines.push({
      code: '110',
      label: 'Sursalaire contractuel',
      category: 'GAIN',
      amountFcfa: extraSalaryFcfa,
    });
  }
  if (responsibilityAllowanceFcfa > 0) {
    lines.push({
      code: '120',
      label: 'Prime de fonction & responsabilité',
      category: 'GAIN',
      amountFcfa: responsibilityAllowanceFcfa,
    });
  }
  if (overtimePayFcfa > 0) {
    lines.push({
      code: '150',
      label: `Heures supplémentaires pointées (${schedule.overtimeHours}h)`,
      category: 'GAIN',
      baseAmount: hourlyRateFcfa,
      rateOrQty: otTier2Hours > 0 ? `${otTier1Hours}h×1,15 + ${otTier2Hours}h×1,40` : `${otTier1Hours}h × 1,15`,
      amountFcfa: overtimePayFcfa,
    });
  }
  if (bonusAdjustmentFcfa !== 0) {
    lines.push({
      code: '160',
      label: bonusAdjustmentFcfa > 0 ? 'Prime exceptionnelle / régularisation' : 'Ajustement variable',
      category: 'GAIN',
      amountFcfa: bonusAdjustmentFcfa,
    });
  }
  if (absenceDeductionFcfa > 0) {
    lines.push({
      code: '210',
      label: `Retenue absences non rémunérées (${deductibleAbsenceDays} j)`,
      category: 'GAIN',
      baseAmount: dailyRateFcfa,
      rateOrQty: `-${deductibleAbsenceDays} j × ${dailyRateFcfa.toLocaleString('fr-FR')}`,
      amountFcfa: -absenceDeductionFcfa,
    });
  }
  if (lateDeductionFcfa > 0) {
    lines.push({
      code: '220',
      label: `Retenue retards cumulés (${schedule.totalLateMinutes} min)`,
      category: 'GAIN',
      baseAmount: hourlyRateFcfa,
      rateOrQty: `-${(schedule.totalLateMinutes / 60).toFixed(2)}h`,
      amountFcfa: -lateDeductionFcfa,
    });
  }
  if (transportAllowanceFcfa > 0) {
    lines.push({
      code: '300',
      label: 'Indemnité de transport (non imposable)',
      category: 'INDEMNITE',
      rateOrQty: deductibleAbsenceDays > 0 ? `Prorata ${Math.round(activePaidDaysRatio * 100)}%` : '100%',
      amountFcfa: transportAllowanceFcfa,
    });
  }

  if (ipresEmployeeFcfa > 0) {
    lines.push({
      code: '410',
      label: 'IPRES Régime Général (Part salariale)',
      category: 'RETENUE_SALARIALE',
      baseAmount: Math.min(taxableGrossFcfa, 432000),
      rateOrQty: '5,60 %',
      amountFcfa: ipresEmployeeFcfa,
    });
  }
  if (ipresCadreEmployeeFcfa > 0) {
    lines.push({
      code: '415',
      label: 'IPRES Régime Complémentaire Cadres (RCC)',
      category: 'RETENUE_SALARIALE',
      baseAmount: Math.min(taxableGrossFcfa, 1296000),
      rateOrQty: '2,40 %',
      amountFcfa: ipresCadreEmployeeFcfa,
    });
  }
  if (ipmEmployeeFcfa > 0) {
    lines.push({
      code: '420',
      label: emp.ipmScheme || 'Mutuelle santé IPM (Part salariale)',
      category: 'RETENUE_SALARIALE',
      rateOrQty: 'Forfait',
      amountFcfa: ipmEmployeeFcfa,
    });
  }
  if (trimfFcfa > 0) {
    lines.push({
      code: '430',
      label: 'TRIMF (Impôt Minimum Fiscal)',
      category: 'RETENUE_SALARIALE',
      rateOrQty: 'Barème SN',
      amountFcfa: trimfFcfa,
    });
  }
  if (irFcfa > 0) {
    lines.push({
      code: '440',
      label: `Impôt sur le Revenu (IR · ${emp.fiscalParts.toFixed(1)} part(s))`,
      category: 'RETENUE_SALARIALE',
      baseAmount: taxableGrossFcfa,
      rateOrQty: 'Barème CGI',
      amountFcfa: irFcfa,
    });
  }
  if (advanceDeductionFcfa > 0) {
    lines.push({
      code: '450',
      label: 'Acompte / Avance sur salaire récupéré',
      category: 'RETENUE_SALARIALE',
      amountFcfa: advanceDeductionFcfa,
    });
  }

  if (isSalariedContract) {
    lines.push({
      code: '510',
      label: 'IPRES Patronale (RG 8,4% + RCC 3,6%)',
      category: 'CHARGE_PATRONALE',
      amountFcfa: ipresEmployerRg + ipresEmployerCadre,
    });
    lines.push({
      code: '520',
      label: 'CSS Allocations Familiales (7%) & Accidents Travail (3%)',
      category: 'CHARGE_PATRONALE',
      amountFcfa: cssPf + cssAt,
    });
    lines.push({
      code: '530',
      label: 'CFCE Contribution Employeur (3%)',
      category: 'CHARGE_PATRONALE',
      amountFcfa: cfce,
    });
  }

  const { days: _days, ...summaryWithoutDays } = schedule;
  const periodCompact = schedule.period.replace('-', '');
  const cleanMat = emp.matricule.replace(/[^A-Z0-9]/gi, '');
  const nowIso = new Date().toISOString();

  return {
    id: options?.existing?.id || `pay-${periodCompact}-${emp.userId}`,
    reference: options?.existing?.reference || `BP-${periodCompact}-${cleanMat}`,
    period: schedule.period,
    periodLabel: formatPeriodLabel(schedule.period),
    userId: emp.userId,
    matricule: emp.matricule,
    employeeName: emp.name,
    employeeEmail: emp.email,
    employeeAvatarUrl: emp.avatarUrl,
    jobTitle: emp.jobTitle,
    department: emp.department,
    site: emp.site,
    organizationId: emp.organizationId,
    contractType: emp.contractType,
    conventionCategory: emp.conventionCategory,
    workCycle: emp.workCycle,
    fiscalParts: emp.fiscalParts || 1,
    ipresNumber: emp.ipresNumber,
    cssNumber: emp.cssNumber,
    ipmScheme: emp.ipmScheme,
    paymentMethod: emp.paymentMethod,
    bankOrWalletRef: emp.bankOrWalletRef,
    attendanceSummary: summaryWithoutDays,
    dailyRateFcfa,
    hourlyRateFcfa,
    baseSalaryContractFcfa,
    extraSalaryFcfa,
    responsibilityAllowanceFcfa,
    transportAllowanceFcfa,
    bonusAdjustmentFcfa,
    overtimePayFcfa,
    absenceDeductionFcfa,
    lateDeductionFcfa,
    advanceDeductionFcfa,
    taxableGrossFcfa,
    totalGrossFcfa,
    ipresEmployeeFcfa,
    ipresCadreEmployeeFcfa,
    ipmEmployeeFcfa,
    trimfFcfa,
    irFcfa,
    totalEmployeeDeductionsFcfa,
    employerChargesFcfa,
    netPayableFcfa,
    lines,
    deductUnclockedDays,
    applyLateDeduction,
    status: options?.existing?.status === 'PAYE' ? 'PAYE' : 'BROUILLON',
    calculatedAt: nowIso,
    calculatedByName: actorName,
    validatedAt: options?.existing?.status === 'PAYE' ? options.existing.validatedAt : undefined,
    validatedByName: options?.existing?.status === 'PAYE' ? options.existing.validatedByName : undefined,
    paidAt: options?.existing?.status === 'PAYE' ? options.existing.paidAt : undefined,
    gedDocumentId: options?.existing?.gedDocumentId,
    accountingEntryId: options?.existing?.accountingEntryId,
    notes: options?.notes?.trim() || options?.existing?.notes,
  };
}

function seedDemoAttendanceScheduleIfNeeded(): void {
  demoSeeded = true;
}

function buildPayslipHtmlDocument(p: PayslipRecord): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rowsHtml = p.lines
    .map((line) => {
      const isDeduction = line.category === 'RETENUE_SALARIALE' || line.amountFcfa < 0;
      const isEmployer = line.category === 'CHARGE_PATRONALE';
      return `<tr>
        <td>${esc(line.code)}</td>
        <td>${esc(line.label)}</td>
        <td style="text-align:right">${line.baseAmount ? line.baseAmount.toLocaleString('fr-FR') : '—'}</td>
        <td style="text-align:right">${esc(line.rateOrQty || '—')}</td>
        <td style="text-align:right">${!isDeduction && !isEmployer ? line.amountFcfa.toLocaleString('fr-FR') : ''}</td>
        <td style="text-align:right">${isDeduction ? Math.abs(line.amountFcfa).toLocaleString('fr-FR') : ''}</td>
        <td style="text-align:right;color:#64748b">${isEmployer ? line.amountFcfa.toLocaleString('fr-FR') : ''}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Bulletin de paie ${esc(p.reference)} - ${esc(p.employeeName)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
  .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; }
  th { background: #f8fafc; text-align: left; font-size: 11px; text-transform: uppercase; }
  .net { margin-top: 16px; padding: 12px 16px; background: #0f172a; color: #fff; border-radius: 6px; display: flex; justify-content: space-between; font-size: 15px; font-weight: bold; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <strong>TERANGA PRESTIGE DIGITAL — T-AGENCY CONNECT SASU</strong><br/>
      NINEA : 012378130 · Diamniadio / Dakar Plateau, Sénégal<br/>
      Convention Collective Nationale Interprofessionnelle (Sénégal)
    </div>
    <div style="text-align:right">
      <strong>BULLETIN DE PAIE</strong><br/>
      Réf. : ${esc(p.reference)}<br/>
      Période : ${esc(p.periodLabel)}<br/>
      Statut : ${esc(p.status)}
    </div>
  </div>
  <div class="grid">
    <div class="box">
      <strong>Salarié : ${esc(p.employeeName)}</strong> (${esc(p.matricule)})<br/>
      Poste : ${esc(p.jobTitle)} · ${esc(p.department)}<br/>
      Contrat : ${esc(p.contractType)} · ${esc(p.conventionCategory || 'Standard')}<br/>
      IPRES : ${esc(p.ipresNumber || 'N/C')} · CSS : ${esc(p.cssNumber || 'N/C')} · Parts : ${p.fiscalParts.toFixed(1)}
    </div>
    <div class="box">
      <strong>Synthèse Planning des Pointages (${esc(p.periodLabel)})</strong><br/>
      Jours ouvrés prévus : ${p.attendanceSummary.scheduledWorkingDays} j (${p.attendanceSummary.scheduledHours}h)<br/>
      Présence / Couvert : ${p.attendanceSummary.presentDays} j travaillés · ${p.attendanceSummary.paidLeaveDays} j congé · ${p.attendanceSummary.holidayDays} j férié<br/>
      Heures pointées : ${p.attendanceSummary.totalWorkedHours}h · H. sup : ${p.attendanceSummary.overtimeHours}h · Absences déduites : ${p.attendanceSummary.unpaidAbsenceDays} j · Retards : ${p.attendanceSummary.totalLateMinutes} min
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Code</th>
        <th>Rubrique</th>
        <th style="text-align:right">Base (FCFA)</th>
        <th style="text-align:right">Taux / Qté</th>
        <th style="text-align:right">Gains</th>
        <th style="text-align:right">Retenues</th>
        <th style="text-align:right">Part Patronale</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="net">
    <span>NET À PAYER (${esc(p.paymentMethod)}${p.bankOrWalletRef ? ` · ${esc(p.bankOrWalletRef)}` : ''})</span>
    <span>${p.netPayableFcfa.toLocaleString('fr-FR')} FCFA</span>
  </div>
</body>
</html>`;
}

export function registerPayrollModule(app: Express, deps: RegisterPayrollDeps): void {
  const { getActiveActor, addAuditLog } = deps;

  seedDemoAttendanceScheduleIfNeeded();

  function requireInternalPayrollActor(req: Request, res: Response): ActiveActorContext | null {
    const actor = getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise.' });
      return null;
    }
    const allowed =
      actor.space === 'intranet' ||
      (actor.space === 'accounting' && ['OWNER', 'ACCOUNTANT'].includes(actor.role));
    if (!allowed) {
      res.status(403).json({
        error: 'Accès réservé aux collaborateurs internes et à la comptabilité.',
      });
      return null;
    }
    return actor;
  }

  function buildPayrollOverview(
    actor: ActiveActorContext,
    period: string,
    deductUnclockedDays: boolean,
    applyLateDeduction: boolean,
  ): PayrollOverviewPayload {
    seedDemoAttendanceScheduleIfNeeded();

    const managePayroll = canManagePayroll(actor);
    const editPlanning = canEditAttendancePlanning(actor);
    const actorCompanyOrgId = resolvePayrollCompanyOrgId(actor.organizationId);
    const referenceDate = new Date().toISOString().slice(0, 10);

    const allEmployees = getEmployeesList().filter((e) => e.status !== 'SORTI');
    const orgEmployees =
      actor.space === 'accounting'
        ? allEmployees
        : allEmployees.filter(
            (e) =>
              resolvePayrollCompanyOrgId(e.organizationId) === actorCompanyOrgId ||
              e.userId === actor.id,
          );

    const visibleForPlanning = editPlanning
      ? orgEmployees
      : orgEmployees.filter((e) => e.userId === actor.id);

    const schedules = visibleForPlanning
      .map((emp) => computeEmployeeScheduleForPeriod(emp, period, referenceDate))
      .sort((a, b) => a.matricule.localeCompare(b.matricule, 'fr'));

    const visiblePayslipEmployees = managePayroll
      ? orgEmployees
      : orgEmployees.filter((e) => e.userId === actor.id);
    const visibleIds = new Set(visiblePayslipEmployees.map((e) => e.userId));

    const periodSlips = payslipsStore
      .filter((p) => p.period === period && visibleIds.has(p.userId))
      .sort((a, b) => a.matricule.localeCompare(b.matricule, 'fr'));

    const totalGrossFcfa = periodSlips.reduce((s, p) => s + p.totalGrossFcfa, 0);
    const totalNetFcfa = periodSlips.reduce((s, p) => s + p.netPayableFcfa, 0);
    const totalEmployerCostFcfa = periodSlips.reduce(
      (s, p) => s + p.totalGrossFcfa + p.employerChargesFcfa,
      0,
    );
    const totalOvertimeHours = schedules.reduce((s, sc) => s + sc.overtimeHours, 0);
    const totalUnpaidAbsenceDays = schedules.reduce((s, sc) => s + sc.unpaidAbsenceDays, 0);
    const avgAttendanceRatePct =
      schedules.length > 0
        ? Math.round(schedules.reduce((s, sc) => s + sc.attendanceRatePct, 0) / schedules.length)
        : 100;

    return {
      period,
      periodLabel: formatPeriodLabel(period),
      referenceDate,
      canManagePayroll: managePayroll,
      canEditAttendancePlanning: editPlanning,
      deductUnclockedDays,
      applyLateDeduction,
      schedules,
      payslips: periodSlips,
      stats: {
        employeesCount: visibleForPlanning.length,
        calculatedCount: periodSlips.length,
        validatedCount: periodSlips.filter((p) => p.status === 'VALIDE').length,
        paidCount: periodSlips.filter((p) => p.status === 'PAYE').length,
        totalGrossFcfa,
        totalNetFcfa,
        totalEmployerCostFcfa,
        totalOvertimeHours: Math.round(totalOvertimeHours * 100) / 100,
        totalUnpaidAbsenceDays: Math.round(totalUnpaidAbsenceDays * 100) / 100,
        avgAttendanceRatePct,
      },
    };
  }

  app.get('/api/payroll/overview', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;

    const rawPeriod = typeof req.query.period === 'string' ? req.query.period.trim() : '2026-11';
    const period = isValidPeriod(rawPeriod) ? rawPeriod : '2026-11';
    const deductUnclocked = req.query.deductUnclocked === '1';
    const applyLate = req.query.applyLate === '1';

    return res.json(buildPayrollOverview(actor, period, deductUnclocked, applyLate));
  });

  app.put('/api/payroll/planning-day', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canEditAttendancePlanning(actor)) {
      return res.status(403).json({
        error: 'Seuls les Managers, la Direction et la Comptabilité peuvent ajuster le planning des pointages.',
      });
    }

    const body = req.body as {
      userId?: string;
      date?: string;
      status?: 'PRESENT' | 'RETARD' | 'TELETRAVAIL' | 'ABSENCE_JUSTIFIEE' | 'ABSENCE_INJUSTIFIEE' | 'CLEAR';
      checkInTime?: string;
      checkOutTime?: string;
      overtimeHours?: number;
      site?: string;
      note?: string;
      period?: string;
      deductUnclockedDays?: boolean;
      applyLateDeduction?: boolean;
    };

    if (!body.userId || !isValidIsoDate(body.date)) {
      return res.status(400).json({ error: 'Collaborateur et date valide (AAAA-MM-JJ) requis.' });
    }

    const emp = getEmployeesList().find((e) => e.userId === body.userId);
    if (!emp) return res.status(404).json({ error: 'Collaborateur introuvable.' });

    if (
      actor.space !== 'accounting' &&
      resolvePayrollCompanyOrgId(emp.organizationId) !== resolvePayrollCompanyOrgId(actor.organizationId)
    ) {
      return res.status(403).json({ error: 'Accès interdit hors organisation.' });
    }

    const { attendanceEntries } = getCahierCollections();
    const existingIdx = attendanceEntries.findIndex(
      (a) => a.userId === emp.userId && a.date === body.date,
    );

    if (body.status === 'CLEAR') {
      if (existingIdx >= 0) attendanceEntries.splice(existingIdx, 1);
    } else {
      const allowedStatuses = new Set([
        'PRESENT',
        'RETARD',
        'TELETRAVAIL',
        'ABSENCE_JUSTIFIEE',
        'ABSENCE_INJUSTIFIEE',
      ]);
      const nextStatus = allowedStatuses.has(String(body.status))
        ? (body.status as AttendanceEntry['status'])
        : 'PRESENT';
      const isAbs = nextStatus === 'ABSENCE_JUSTIFIEE' || nextStatus === 'ABSENCE_INJUSTIFIEE';
      const cleanIn = isAbs
        ? '00:00'
        : isValidTimeHm(body.checkInTime)
          ? body.checkInTime
          : nextStatus === 'RETARD'
            ? '09:00'
            : '08:05';
      const cleanOut = isAbs
        ? '00:00'
        : isValidTimeHm(body.checkOutTime)
          ? body.checkOutTime
          : '17:05';
      const cleanOt = isAbs
        ? 0
        : Math.max(0, Math.min(12, Number(body.overtimeHours ?? 0) || 0));
      const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : undefined;
      const cleanSite =
        typeof body.site === 'string' && body.site.trim()
          ? body.site.trim().slice(0, 80)
          : nextStatus === 'TELETRAVAIL'
            ? 'Télétravail'
            : emp.site;

      if (existingIdx >= 0) {
        attendanceEntries[existingIdx] = {
          ...attendanceEntries[existingIdx],
          status: nextStatus,
          checkInTime: cleanIn,
          checkOutTime: cleanOut,
          overtimeHours: cleanOt,
          site: cleanSite,
          mode: 'PLANNING_RH',
          note: cleanNote,
        };
      } else {
        attendanceEntries.unshift({
          id: `att-pln-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          userId: emp.userId,
          userName: emp.name,
          organizationId: emp.organizationId,
          date: body.date,
          checkInTime: cleanIn,
          checkOutTime: cleanOut,
          site: cleanSite,
          mode: 'PLANNING_RH',
          overtimeHours: cleanOt,
          status: nextStatus,
          note: cleanNote,
        });
      }
    }

    const period = isValidPeriod(body.period) ? body.period : body.date.slice(0, 7);
    const referenceDate = new Date().toISOString().slice(0, 10);

    // If a draft payslip exists for this employee & period, automatically refresh it from the updated schedule!
    const draftIdx = payslipsStore.findIndex(
      (p) => p.userId === emp.userId && p.period === period && p.status === 'BROUILLON',
    );
    if (draftIdx >= 0 && canManagePayroll(actor)) {
      const updatedSchedule = computeEmployeeScheduleForPeriod(emp, period, referenceDate);
      payslipsStore[draftIdx] = calculatePayslipFromSchedule(emp, updatedSchedule, actor.name, {
        deductUnclockedDays: Boolean(body.deductUnclockedDays),
        applyLateDeduction: Boolean(body.applyLateDeduction),
        advanceDeductionFcfa: payslipsStore[draftIdx].advanceDeductionFcfa,
        bonusAdjustmentFcfa: payslipsStore[draftIdx].bonusAdjustmentFcfa,
        notes: payslipsStore[draftIdx].notes,
        existing: payslipsStore[draftIdx],
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PAYROLL_PLANNING_DAY_UPDATED',
      target: `${emp.matricule} · ${body.date}`,
      details: `Statut pointage mis à jour : ${body.status || 'PRESENT'}`,
      severity: 'INFO',
    });

    return res.json(
      buildPayrollOverview(
        actor,
        period,
        Boolean(body.deductUnclockedDays),
        Boolean(body.applyLateDeduction),
      ),
    );
  });

  app.post('/api/payroll/planning/fill-month', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canEditAttendancePlanning(actor)) {
      return res.status(403).json({ error: 'Droits Manager, Direction ou Comptabilité requis.' });
    }

    const body = req.body as {
      period?: string;
      userId?: string;
      deductUnclockedDays?: boolean;
      applyLateDeduction?: boolean;
    };
    const period = isValidPeriod(body.period) ? body.period : '2026-11';
    const referenceDate = new Date().toISOString().slice(0, 10);
    const { attendanceEntries, senegalHolidays, leaveRequests } = getCahierCollections();
    const holidaySet = new Set(senegalHolidays.map((h) => h.date));

    const actorCompanyOrgId = resolvePayrollCompanyOrgId(actor.organizationId);
    const targets = getEmployeesList().filter((e) => {
      if (e.status === 'SORTI') return false;
      if (body.userId && e.userId !== body.userId) return false;
      if (actor.space === 'accounting') return true;
      return resolvePayrollCompanyOrgId(e.organizationId) === actorCompanyOrgId;
    });

    let added = 0;
    for (const emp of targets) {
      for (const date of listMonthDates(period)) {
        if (date > referenceDate) continue;
        const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
        if (dow === 0 || dow === 6 || holidaySet.has(date)) continue;
        const hasLeave = leaveRequests.some(
          (l) =>
            l.userId === emp.userId &&
            (l.status === 'APPROUVE' || l.status === 'APPROUVE_N1') &&
            date >= l.startDate &&
            date <= l.endDate,
        );
        if (hasLeave) continue;
        const hasEntry = attendanceEntries.some((a) => a.userId === emp.userId && a.date === date);
        if (hasEntry) continue;

        attendanceEntries.unshift({
          id: `att-fill-${emp.userId}-${date}-${Date.now()}`,
          userId: emp.userId,
          userName: emp.name,
          organizationId: emp.organizationId,
          date,
          checkInTime: '08:05',
          checkOutTime: '17:05',
          site: emp.site,
          mode: 'PLANNING_RH',
          overtimeHours: 0,
          status: 'PRESENT',
          note: 'Cycle normal validé au planning',
        });
        added += 1;
      }
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PAYROLL_PLANNING_MONTH_FILLED',
      target: period,
      details: `${added} journée(s) ouvrée(s) complétée(s) selon le cycle contractuel.`,
      severity: 'INFO',
    });

    return res.json({
      filledDaysCount: added,
      ...buildPayrollOverview(
        actor,
        period,
        Boolean(body.deductUnclockedDays),
        Boolean(body.applyLateDeduction),
      ),
    });
  });

  app.post('/api/payroll/payslips/calculate', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canManagePayroll(actor)) {
      return res.status(403).json({
        error: 'Seuls la Direction et la Comptabilité peuvent calculer et émettre des bulletins de paie.',
      });
    }

    const body = req.body as {
      period?: string;
      userId?: string;
      deductUnclockedDays?: boolean;
      applyLateDeduction?: boolean;
      advanceDeductionFcfa?: number;
      bonusAdjustmentFcfa?: number;
      notes?: string;
    };

    const period = isValidPeriod(body.period) ? body.period : '2026-11';
    const referenceDate = new Date().toISOString().slice(0, 10);
    const actorCompanyOrgId = resolvePayrollCompanyOrgId(actor.organizationId);

    const targets = getEmployeesList().filter((e) => {
      if (e.status === 'SORTI') return false;
      if (body.userId && body.userId !== 'ALL' && e.userId !== body.userId) return false;
      if (actor.space === 'accounting') return true;
      return resolvePayrollCompanyOrgId(e.organizationId) === actorCompanyOrgId;
    });

    if (targets.length === 0) {
      return res.status(404).json({ error: 'Aucun collaborateur actif trouvé pour le calcul.' });
    }

    let generatedCount = 0;
    for (const emp of targets) {
      const existingIdx = payslipsStore.findIndex(
        (p) => p.userId === emp.userId && p.period === period,
      );
      const existing = existingIdx >= 0 ? payslipsStore[existingIdx] : undefined;
      if (existing && existing.status === 'PAYE' && body.userId === 'ALL') {
        // Do not overwrite already paid payslips during bulk run
        continue;
      }

      const schedule = computeEmployeeScheduleForPeriod(emp, period, referenceDate);
      const computed = calculatePayslipFromSchedule(emp, schedule, actor.name, {
        deductUnclockedDays: Boolean(body.deductUnclockedDays),
        applyLateDeduction: Boolean(body.applyLateDeduction),
        advanceDeductionFcfa:
          body.userId && body.userId !== 'ALL'
            ? body.advanceDeductionFcfa
            : existing?.advanceDeductionFcfa,
        bonusAdjustmentFcfa:
          body.userId && body.userId !== 'ALL'
            ? body.bonusAdjustmentFcfa
            : existing?.bonusAdjustmentFcfa,
        notes: body.userId && body.userId !== 'ALL' ? body.notes : existing?.notes,
        existing,
      });

      if (existingIdx >= 0) {
        payslipsStore[existingIdx] = computed;
      } else {
        payslipsStore.unshift(computed);
      }
      generatedCount += 1;
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PAYROLL_PAYSLIPS_CALCULATED',
      target: `${period} (${generatedCount} bulletin(s))`,
      details: `Calcul des bulletins à partir du planning des pointages (${formatPeriodLabel(period)}).`,
      severity: 'INFO',
    });

    return res.status(201).json({
      generatedCount,
      ...buildPayrollOverview(
        actor,
        period,
        Boolean(body.deductUnclockedDays),
        Boolean(body.applyLateDeduction),
      ),
    });
  });

  app.patch('/api/payroll/payslips/:id/status', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canManagePayroll(actor)) {
      return res.status(403).json({
        error: 'Seuls la Direction et la Comptabilité peuvent valider ou payer un bulletin.',
      });
    }

    const slip = payslipsStore.find((p) => p.id === req.params.id);
    if (!slip) return res.status(404).json({ error: 'Bulletin de paie introuvable.' });

    const body = req.body as {
      status?: PayslipStatus;
      archiveToGed?: boolean;
      deductUnclockedDays?: boolean;
      applyLateDeduction?: boolean;
    };
    if (!body.status || !['BROUILLON', 'VALIDE', 'PAYE'].includes(body.status)) {
      return res.status(400).json({ error: 'Statut de bulletin invalide.' });
    }

    const nowIso = new Date().toISOString();
    slip.status = body.status;
    if (body.status === 'VALIDE') {
      slip.validatedAt = nowIso;
      slip.validatedByName = actor.name;
    } else if (body.status === 'PAYE') {
      slip.validatedAt = slip.validatedAt || nowIso;
      slip.validatedByName = slip.validatedByName || actor.name;
      slip.paidAt = nowIso;
    }

    // Optional archive into GED (BULLETIN_PAIE)
    if ((body.archiveToGed || body.status === 'PAYE') && !slip.gedDocumentId) {
      const { gedDocuments, gedVersionBinaries, gedFolders } = getCahierCollections();
      const rhFolder = gedFolders.find((f) => f.id === 'fld-rh') || gedFolders[0];
      const docId = `doc-bp-${slip.id}`;
      const htmlBuf = Buffer.from(buildPayslipHtmlDocument(slip), 'utf8');
      gedVersionBinaries.set(`${docId}:v1`, {
        fileName: `${slip.reference}_${slip.employeeName.replace(/\s+/g, '_')}.html`,
        mimeType: 'text/html',
        buffer: htmlBuf,
      });
      gedDocuments.unshift({
        id: docId,
        reference: `GED-${slip.reference}`,
        folderId: rhFolder?.id || 'fld-rh',
        title: `Bulletin de paie — ${slip.periodLabel} — ${slip.employeeName}.html`,
        category: 'BULLETIN_PAIE',
        mimeType: 'text/html',
        sizeKb: Math.max(1, Math.round(htmlBuf.length / 1024)),
        organizationId: slip.organizationId,
        ownerUserId: actor.id,
        ownerName: actor.name,
        targetUserId: slip.userId,
        classification: 'SECRET',
        currentVersion: 1,
        versions: [
          {
            version: 1,
            uploadedBy: actor.name,
            uploadedAt: nowIso,
            changeNote: `Émission automatique depuis planning des pointages (${slip.periodLabel})`,
            sizeKb: Math.max(1, Math.round(htmlBuf.length / 1024)),
            fileName: `${slip.reference}.html`,
            mimeType: 'text/html',
            hasFileContent: true,
          },
        ],
        tags: ['Paie', slip.periodLabel, slip.matricule, 'Pointages'],
        signedByName: actor.name,
        signedAt: nowIso,
        requiresAcknowledgement: false,
        acknowledgedByIds: [],
        shareLinks: [],
        retentionUntil: `${Number(slip.period.slice(0, 4)) + 10}-${slip.period.slice(5, 7)}-01`,
        updatedAt: nowIso,
      });
      slip.gedDocumentId = docId;
    }

    if (body.status === 'VALIDE' || body.status === 'PAYE') {
      pushPlatformNotification({
        userId: slip.userId,
        organizationId: slip.organizationId,
        title: `Bulletin de paie ${slip.periodLabel} (${slip.status === 'PAYE' ? 'Payé' : 'Validé'})`,
        message: `Votre bulletin ${slip.reference} calculé sur ${slip.attendanceSummary.presentDays} j travaillés (${slip.attendanceSummary.overtimeHours}h sup) est disponible : Net ${slip.netPayableFcfa.toLocaleString('fr-FR')} FCFA.`,
        category: 'RH',
        priority: 'NORMALE',
        targetSection: 'hr',
      });
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: `PAYROLL_PAYSLIP_${body.status}`,
      target: slip.reference,
      details: `${slip.employeeName} · Net ${slip.netPayableFcfa.toLocaleString('fr-FR')} FCFA`,
      severity: 'INFO',
    });

    return res.json({
      payslip: slip,
      ...buildPayrollOverview(
        actor,
        slip.period,
        Boolean(body.deductUnclockedDays),
        Boolean(body.applyLateDeduction),
      ),
    });
  });

  app.post('/api/payroll/payslips/post-accounting', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canManagePayroll(actor)) {
      return res.status(403).json({
        error: 'Seuls la Direction et la Comptabilité peuvent centraliser la paie en SYSCOHADA.',
      });
    }

    const body = req.body as {
      period?: string;
      deductUnclockedDays?: boolean;
      applyLateDeduction?: boolean;
    };
    const period = isValidPeriod(body.period) ? body.period : '2026-11';
    const slips = payslipsStore.filter(
      (p) => p.period === period && (p.status === 'VALIDE' || p.status === 'PAYE'),
    );
    if (slips.length === 0) {
      return res.status(400).json({
        error: 'Validez au moins un bulletin de paie pour ce mois avant de centraliser en comptabilité.',
      });
    }

    const totalGross = slips.reduce((s, p) => s + p.totalGrossFcfa, 0);
    const totalNet = slips.reduce((s, p) => s + p.netPayableFcfa, 0);
    const totalDeductionsBalanced = Math.max(0, totalGross - totalNet);

    const accOrgId = actor.organizationId;
    const fy =
      store.accountingFiscalYears.find((f) => f.organizationId === accOrgId) ||
      store.accountingFiscalYears[0];
    const entryId = `acc-paie-${period.replace('-', '')}`;
    const entryNum = `OD-PAIE-${period.replace('-', '')}`;
    const existingAcc = store.accountingEntries.find((e) => e.id === entryId);

    const lines = [
      {
        accountCode: '661',
        accountLabel: 'Rémunérations directes versées au personnel',
        label: `Salaires bruts ${formatPeriodLabel(period)} (${slips.length} bulletins · pointages)`,
        debit: totalGross,
        credit: 0,
      },
      {
        accountCode: '422',
        accountLabel: 'Personnel, rémunérations dues',
        label: `Net à payer personnel ${formatPeriodLabel(period)}`,
        debit: 0,
        credit: totalNet,
      },
      {
        accountCode: '431',
        accountLabel: 'Sécurité sociale (IPRES / CSS) & retenues fiscales',
        label: `Retenues sociales IPRES, IPM, TRIMF & IR ${formatPeriodLabel(period)}`,
        debit: 0,
        credit: totalDeductionsBalanced,
      },
    ];

    const newEntry = {
      id: entryId,
      organizationId: accOrgId,
      fiscalYearId: fy?.id || 'fy-2026',
      journalCode: 'OD',
      entryNumber: entryNum,
      entryDate: `${period}-28`,
      reference: `PAIE-${period.replace('-', '')}`,
      description: `Centralisation paie calculée depuis pointages — ${formatPeriodLabel(period)} (${slips.length} salariés)`,
      lines,
      createdBy: actor.name,
      createdAt: new Date().toISOString(),
    };

    if (existingAcc) {
      Object.assign(existingAcc, newEntry);
    } else {
      store.accountingEntries.unshift(newEntry);
    }

    for (const s of slips) {
      s.accountingEntryId = entryId;
    }

    addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'PAYROLL_POSTED_SYSCOHADA',
      target: entryNum,
      details: `Centralisation SYSCOHADA ${formatPeriodLabel(period)} : Brut ${totalGross.toLocaleString('fr-FR')} FCFA / Net ${totalNet.toLocaleString('fr-FR')} FCFA`,
      severity: 'INFO',
    });

    return res.json({
      entry: newEntry,
      ...buildPayrollOverview(
        actor,
        period,
        Boolean(body.deductUnclockedDays),
        Boolean(body.applyLateDeduction),
      ),
    });
  });

  app.delete('/api/payroll/payslips/:id', (req: Request, res: Response) => {
    const actor = requireInternalPayrollActor(req, res);
    if (!actor) return;
    if (!canManagePayroll(actor)) {
      return res.status(403).json({ error: 'Droits Direction ou Comptabilité requis.' });
    }

    const idx = payslipsStore.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Bulletin introuvable.' });
    if (payslipsStore[idx].status === 'PAYE') {
      return res.status(400).json({ error: 'Impossible de supprimer un bulletin déjà marqué comme payé.' });
    }

    const period = payslipsStore[idx].period;
    payslipsStore.splice(idx, 1);

    return res.json(buildPayrollOverview(actor, period, false, false));
  });

  registerModulePersistence('payroll', {
    getState: () => ({
      payslipsStore,
      demoSeeded,
    }),
    restoreState: (data) => {
      if (Array.isArray(data.payslipsStore)) {
        payslipsStore.splice(0, payslipsStore.length, ...(data.payslipsStore as PayslipRecord[]));
      }
      if (typeof data.demoSeeded === 'boolean') {
        demoSeeded = data.demoSeeded;
      }
    },
  });
}
