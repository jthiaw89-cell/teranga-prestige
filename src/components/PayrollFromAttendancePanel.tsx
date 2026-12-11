import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';
import { resolveActiveIssuerProfile } from '../lib/commercialDocumentPdf';
import { ProfileAvatar } from './ui/MediaAvatar';
import type {
  AttendanceScheduleDay,
  AttendanceScheduleDayStatus,
  AuthSessionSummary,
  EmployeeAttendanceSummary,
  PayrollOverviewPayload,
  PayslipRecord,
} from '../types';

interface Props {
  session: AuthSessionSummary;
  initialSubView?: 'payslips' | 'planning';
  onPayrollPostedToAccounting?: () => void;
}

type PayrollSubView = 'payslips' | 'planning';

function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

const DAY_STATUS_META: Record<
  AttendanceScheduleDayStatus,
  { short: string; label: string; cellCls: string }
> = {
  PRESENT: {
    short: 'P',
    label: 'Présent',
    cellCls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
  },
  TELETRAVAIL: {
    short: 'T',
    label: 'Télétravail',
    cellCls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
  },
  RETARD: {
    short: 'R',
    label: 'Retard',
    cellCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
  },
  CONGE_PAYE: {
    short: 'C',
    label: 'Congé payé',
    cellCls: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
  },
  MISSION: {
    short: 'M',
    label: 'Mission',
    cellCls: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
  },
  FERIE: {
    short: 'F',
    label: 'Férié SN',
    cellCls: 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/70',
  },
  ABSENCE_JUSTIFIEE: {
    short: 'AJ',
    label: 'Absence justifiée',
    cellCls: 'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70',
  },
  ABSENCE_INJUSTIFIEE: {
    short: 'A',
    label: 'Absence déduite',
    cellCls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold',
  },
  NON_POINTE: {
    short: '·',
    label: 'Non pointé',
    cellCls: 'bg-gray-100 dark:bg-gray-800/80 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700',
  },
  WEEKEND: {
    short: '',
    label: 'Week-end',
    cellCls: 'bg-gray-50/70 dark:bg-gray-950/40 text-gray-300 dark:text-gray-700 border-transparent',
  },
  A_VENIR: {
    short: '—',
    label: 'À venir',
    cellCls: 'bg-white dark:bg-gray-900 text-gray-300 dark:text-gray-600 border-gray-100 dark:border-gray-800',
  },
};

const PAYSLIP_STATUS_META: Record<PayslipRecord['status'], { label: string; cls: string }> = {
  BROUILLON: {
    label: 'Calculé (Brouillon)',
    cls: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70',
  },
  VALIDE: {
    label: 'Validé',
    cls: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/70',
  },
  PAYE: {
    label: 'Payé',
    cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70',
  },
};

export const PayrollFromAttendancePanel: React.FC<Props> = ({
  session,
  initialSubView = 'payslips',
  onPayrollPostedToAccounting,
}) => {
  const [period, setPeriod] = useState('2026-11');
  const [subView, setSubView] = useState<PayrollSubView>(initialSubView);
  const [deductUnclockedDays, setDeductUnclockedDays] = useState(true);
  const [applyLateDeduction, setApplyLateDeduction] = useState(false);

  const [data, setData] = useState<PayrollOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Planning day edit modal state
  const [editingDay, setEditingDay] = useState<{
    schedule: EmployeeAttendanceSummary;
    day: AttendanceScheduleDay;
  } | null>(null);
  const [dayStatus, setDayStatus] = useState<
    'PRESENT' | 'RETARD' | 'TELETRAVAIL' | 'ABSENCE_JUSTIFIEE' | 'ABSENCE_INJUSTIFIEE' | 'CLEAR'
  >('PRESENT');
  const [dayCheckIn, setDayCheckIn] = useState('08:05');
  const [dayCheckOut, setDayCheckOut] = useState('17:05');
  const [dayOvertime, setDayOvertime] = useState('0');
  const [dayNote, setDayNote] = useState('');

  // Payslip detail & print modal state
  const [selectedPayslipId, setSelectedPayslipId] = useState<string | null>(null);
  const [showAdjustForm, setShowAdjustForm] = useState(false);
  const [adjAdvance, setAdjAdvance] = useState('0');
  const [adjBonus, setAdjBonus] = useState('0');
  const [adjNotes, setAdjNotes] = useState('');

  const loadPayroll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          period,
          deductUnclocked: deductUnclockedDays ? '1' : '0',
          applyLate: applyLateDeduction ? '1' : '0',
        });
        const res = await fetch(`/api/payroll/overview?${params.toString()}`, {
          headers: buildAuthHeaders(session.space, false),
          credentials: 'include',
        });
        const payload = await res.json();
        if (!res.ok) {
          setError(payload.error || 'Chargement de la paie impossible.');
          return;
        }
        setData(payload as PayrollOverviewPayload);
      } catch {
        setError('Erreur réseau lors du chargement du module Paie & Pointages.');
      } finally {
        setLoading(false);
      }
    },
    [applyLateDeduction, deductUnclockedDays, period, session.space],
  );

  useEffect(() => {
    void loadPayroll(false);
  }, [loadPayroll]);

  const selectedPayslip = useMemo(
    () => (data?.payslips || []).find((p) => p.id === selectedPayslipId) || null,
    [data?.payslips, selectedPayslipId],
  );

  useEffect(() => {
    if (selectedPayslip) {
      setAdjAdvance(String(selectedPayslip.advanceDeductionFcfa || 0));
      setAdjBonus(String(selectedPayslip.bonusAdjustmentFcfa || 0));
      setAdjNotes(selectedPayslip.notes || '');
      setShowAdjustForm(false);
    }
  }, [selectedPayslip?.id]);

  async function calculatePayslips(targetUserId: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/payroll/payslips/calculate', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          period,
          userId: targetUserId,
          deductUnclockedDays,
          applyLateDeduction,
          ...(targetUserId !== 'ALL' && selectedPayslip?.userId === targetUserId && showAdjustForm
            ? {
                advanceDeductionFcfa: Number(adjAdvance || 0),
                bonusAdjustmentFcfa: Number(adjBonus || 0),
                notes: adjNotes,
              }
            : {}),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Calcul des bulletins impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      setNotice(
        targetUserId === 'ALL'
          ? `${payload.generatedCount || 0} bulletin(s) calculé(s) pour ${payload.periodLabel} à partir du planning des pointages.`
          : 'Bulletin recalculé depuis le planning des pointages.',
      );
      setShowAdjustForm(false);
    } catch {
      setError('Erreur réseau lors du calcul de la paie.');
    } finally {
      setBusy(false);
    }
  }

  async function updatePayslipStatus(
    payslipId: string,
    status: PayslipRecord['status'],
    archiveToGed = false,
  ) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch(`/api/payroll/payslips/${payslipId}/status`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          status,
          archiveToGed,
          deductUnclockedDays,
          applyLateDeduction,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Mise à jour du statut impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      setNotice(
        status === 'PAYE'
          ? 'Bulletin marqué payé, archivé en GED et notifié au salarié.'
          : status === 'VALIDE'
            ? 'Bulletin validé et mis à disposition du salarié.'
            : 'Statut du bulletin mis à jour.',
      );
    } catch {
      setError('Erreur réseau.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteDraftPayslip(payslipId: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch(`/api/payroll/payslips/${payslipId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Suppression impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      if (selectedPayslipId === payslipId) setSelectedPayslipId(null);
      setNotice('Brouillon de bulletin supprimé.');
    } catch {
      setError('Erreur réseau.');
    } finally {
      setBusy(false);
    }
  }

  async function postPayrollToAccounting() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/payroll/payslips/post-accounting', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ period, deductUnclockedDays, applyLateDeduction }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Centralisation comptable impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      setNotice(
        `Écriture SYSCOHADA ${payload.entry?.entryNumber || ''} générée (Journal OD : 661 / 422 / 431).`,
      );
      onPayrollPostedToAccounting?.();
    } catch {
      setError('Erreur réseau lors de la centralisation comptable.');
    } finally {
      setBusy(false);
    }
  }

  function openDayEditor(schedule: EmployeeAttendanceSummary, day: AttendanceScheduleDay) {
    if (!data?.canEditAttendancePlanning) return;
    setEditingDay({ schedule, day });
    if (
      day.status === 'PRESENT' ||
      day.status === 'TELETRAVAIL' ||
      day.status === 'RETARD' ||
      day.status === 'ABSENCE_JUSTIFIEE' ||
      day.status === 'ABSENCE_INJUSTIFIEE'
    ) {
      setDayStatus(day.status);
    } else {
      setDayStatus('PRESENT');
    }
    setDayCheckIn(day.checkInTime && day.checkInTime !== '00:00' ? day.checkInTime : '08:05');
    setDayCheckOut(day.checkOutTime && day.checkOutTime !== '00:00' ? day.checkOutTime : '17:05');
    setDayOvertime(String(day.overtimeHours || 0));
    setDayNote(day.note || '');
  }

  async function savePlanningDay(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDay) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/payroll/planning-day', {
        method: 'PUT',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          userId: editingDay.schedule.userId,
          date: editingDay.day.date,
          status: dayStatus,
          checkInTime: dayCheckIn,
          checkOutTime: dayCheckOut,
          overtimeHours: Number(dayOvertime || 0),
          note: dayNote,
          period,
          deductUnclockedDays,
          applyLateDeduction,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Enregistrement du pointage impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      setEditingDay(null);
      setNotice(
        `Planning du ${editingDay.day.date} mis à jour pour ${editingDay.schedule.employeeName}.`,
      );
    } catch {
      setError('Erreur réseau.');
    } finally {
      setBusy(false);
    }
  }

  async function fillMissingMonthDays() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/payroll/planning/fill-month', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ period, deductUnclockedDays, applyLateDeduction }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Complétion du planning impossible.');
        return;
      }
      setData(payload as PayrollOverviewPayload);
      setNotice(
        `${payload.filledDaysCount || 0} journée(s) ouvrée(s) non pointée(s) validée(s) selon le cycle normal.`,
      );
    } catch {
      setError('Erreur réseau.');
    } finally {
      setBusy(false);
    }
  }

  function exportPayslipsCsv() {
    if (!data || data.payslips.length === 0) return;
    const headers = [
      'Reference',
      'Periode',
      'Matricule',
      'Collaborateur',
      'Jours_Prevus',
      'Jours_Travailles',
      'Conges_Payes_j',
      'Absences_Deduites_j',
      'Heures_Pointees',
      'Heures_Sup',
      'Retards_Min',
      'Brut_Imposable_FCFA',
      'Transport_FCFA',
      'Brut_Total_FCFA',
      'IPRES_Salarie_FCFA',
      'TRIMF_IR_FCFA',
      'Net_A_Payer_FCFA',
      'Statut',
    ];
    const rows = data.payslips.map((p) =>
      [
        p.reference,
        p.period,
        p.matricule,
        `"${p.employeeName.replace(/"/g, '""')}"`,
        p.attendanceSummary.scheduledWorkingDays,
        p.attendanceSummary.presentDays,
        p.attendanceSummary.paidLeaveDays,
        p.attendanceSummary.unpaidAbsenceDays,
        p.attendanceSummary.totalWorkedHours,
        p.attendanceSummary.overtimeHours,
        p.attendanceSummary.totalLateMinutes,
        p.taxableGrossFcfa,
        p.transportAllowanceFcfa,
        p.totalGrossFcfa,
        p.ipresEmployeeFcfa + p.ipresCadreEmployeeFcfa,
        p.trimfFcfa + p.irFcfa,
        p.netPayableFcfa,
        p.status,
      ].join(';'),
    );
    const csv = [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bulletins_paie_${data.period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice(`Export CSV de la paie (${data.periodLabel}) téléchargé.`);
  }

  function downloadPayslipHtml(p: PayslipRecord) {
    const iss = resolveActiveIssuerProfile(undefined, undefined, 'REPORT');
    const rowsHtml = p.lines
      .map((line) => {
        const isDeduction = line.category === 'RETENUE_SALARIALE' || line.amountFcfa < 0;
        const isEmployer = line.category === 'CHARGE_PATRONALE';
        return `<tr>
          <td>${line.code}</td>
          <td>${line.label}</td>
          <td style="text-align:right">${line.baseAmount ? line.baseAmount.toLocaleString('fr-FR') : '—'}</td>
          <td style="text-align:right">${line.rateOrQty || '—'}</td>
          <td style="text-align:right">${!isDeduction && !isEmployer ? line.amountFcfa.toLocaleString('fr-FR') : ''}</td>
          <td style="text-align:right">${isDeduction ? Math.abs(line.amountFcfa).toLocaleString('fr-FR') : ''}</td>
          <td style="text-align:right;color:#64748b">${isEmployer ? line.amountFcfa.toLocaleString('fr-FR') : ''}</td>
        </tr>`;
      })
      .join('\n');

    const issuerTitle = `${iss.nomCommercial}${iss.raisonSociale && iss.raisonSociale !== iss.nomCommercial ? ` — ${iss.raisonSociale}` : ''}`;
    const issuerMeta = [iss.ninea ? `NINEA : ${iss.ninea}` : '', iss.rccm ? `RCCM : ${iss.rccm}` : '', iss.siegeSocial].filter(Boolean).join(' · ');

    const html = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8" /><title>Bulletin ${p.reference}</title>
<style>
  body { font-family: Arial, sans-serif; color: ${iss.textColorHex}; margin: 28px; font-size: 12px; }
  .head { display:flex; justify-content:space-between; border-bottom:2px solid ${iss.headerColorHex}; padding-bottom:12px; margin-bottom:14px; }
  .head strong { color: ${iss.headerColorHex}; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px; }
  .box { border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px; background:${iss.surfaceTintColorHex}; }
  table { width:100%; border-collapse:collapse; margin-top:8px; }
  th, td { border-bottom:1px solid #e2e8f0; padding:6px 8px; }
  th { background:${iss.tableHeaderColorHex}; color:#fff; text-align:left; font-size:11px; text-transform:uppercase; }
  .net { margin-top:14px; padding:12px 16px; background:${iss.headerColorHex}; color:#fff; border-left:4px solid ${iss.accentColorHex}; border-radius:6px; display:flex; justify-content:space-between; font-size:15px; font-weight:bold; }
</style></head>
<body>
  <div class="head">
    <div><strong>${issuerTitle}</strong><br/>${issuerMeta}</div>
    <div style="text-align:right"><strong>BULLETIN DE PAIE</strong><br/>${p.reference} · ${p.periodLabel} (${p.status})</div>
  </div>
  <div class="grid">
    <div class="box"><strong>${p.employeeName}</strong> (${p.matricule})<br/>${p.jobTitle} · ${p.department}<br/>${p.contractType} · IPRES : ${p.ipresNumber || 'N/C'} · Parts : ${p.fiscalParts.toFixed(1)}</div>
    <div class="box"><strong>Planning des pointages (${p.periodLabel})</strong><br/>${p.attendanceSummary.presentDays}/${p.attendanceSummary.scheduledWorkingDays} j travaillés · ${p.attendanceSummary.totalWorkedHours}h pointées · +${p.attendanceSummary.overtimeHours}h sup · ${p.attendanceSummary.unpaidAbsenceDays} j absence déduite</div>
  </div>
  <table><thead><tr><th>Code</th><th>Rubrique</th><th style="text-align:right">Base</th><th style="text-align:right">Taux/Qté</th><th style="text-align:right">Gains</th><th style="text-align:right">Retenues</th><th style="text-align:right">Patronal</th></tr></thead><tbody>${rowsHtml}</tbody></table>
  <div class="net"><span>NET À PAYER (${p.paymentMethod})</span><span>${formatFcfa(p.netPayableFcfa)}</span></div>
</body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${p.reference}_${p.employeeName.replace(/\s+/g, '_')}.html`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800" />
        <div className="h-72 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800" />
      </div>
    );
  }

  const stats = data?.stats;
  const isManagerView = Boolean(data?.canManagePayroll);
  const firstScheduleDays = data?.schedules[0]?.days || [];

  return (
    <div className="space-y-5">
      {(error || notice) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            error
              ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="Fermer"
            className="p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-column Clean Summary Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800">
          <div className="p-4">
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {isManagerView ? 'Brut total calculé' : 'Mon brut du mois'}
            </div>
            <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
              {formatFcfa(stats.totalGrossFcfa)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
              {stats.calculatedCount} bulletin(s) · {data?.periodLabel}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {isManagerView ? 'Net à payer total' : 'Mon net à payer'}
            </div>
            <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatFcfa(stats.totalNetFcfa)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
              {stats.validatedCount} validé(s) · {stats.paidCount} payé(s)
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-gray-500 dark:text-gray-400">Heures sup. pointées</div>
            <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-1">
              +{stats.totalOvertimeHours} h
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
              Majoration Code du Travail (+15% / +40%)
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-gray-500 dark:text-gray-400">Assiduité &amp; Absences</div>
            <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100 mt-1">
              {stats.avgAttendanceRatePct}% · {stats.totalUnpaidAbsenceDays} j déduits
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
              Synchronisé avec le planning des pointages
            </div>
          </div>
        </div>
      )}

      {/* Compact Action & Period Toolbar */}
      <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setSubView('payslips')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                subView === 'payslips'
                  ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Bulletins de paie</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('planning')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                subView === 'planning'
                  ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Planning des pointages</span>
            </button>
          </div>

          <input
            type="month"
            value={period}
            onChange={(e) => {
              if (e.target.value) setPeriod(e.target.value);
            }}
            aria-label="Mois de paie"
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs font-semibold text-gray-800 dark:text-gray-200"
          />

          {isManagerView && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 dark:text-gray-300 pl-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductUnclockedDays}
                  onChange={(e) => setDeductUnclockedDays(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600"
                />
                <span>Déduire jours non pointés</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyLateDeduction}
                  onChange={(e) => setApplyLateDeduction(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600"
                />
                <span>Déduire retards (&gt;15 min)</span>
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPayroll(true)}
            aria-label="Actualiser"
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {data && data.payslips.length > 0 && (
            <button
              type="button"
              onClick={exportPayslipsCsv}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          {isManagerView && subView === 'planning' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void fillMissingMonthDays()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Compléter jours ouvrés</span>
            </button>
          )}

          {isManagerView && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void postPayrollToAccounting()}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <BookOpenCheck className="w-3.5 h-3.5" />
                <span>Centraliser SYSCOHADA</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void calculatePayslips('ALL')}
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{busy ? 'Calcul...' : 'Calculer les bulletins'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* VIEW 1: PAYSLIPS LIST */}
      {subView === 'payslips' && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Bulletins de paie — {data?.periodLabel}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Chaque bulletin est calculé automatiquement à partir des heures pointées, heures supplémentaires, congés et absences du planning.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubView('planning')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Ajuster le planning des pointages →
            </button>
          </div>

          {!data || data.payslips.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Aucun bulletin généré pour {data?.periodLabel || period}.
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                Vérifiez les pointages du mois dans l&apos;onglet Planning des pointages puis lancez le calcul automatique de la paie.
              </p>
              {isManagerView && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void calculatePayslips('ALL')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <Calculator className="w-4 h-4" />
                  Générer les bulletins de {data?.periodLabel || period}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400">
                    <th className="py-3 px-4 font-semibold">Collaborateur</th>
                    <th className="py-3 px-4 font-semibold">Pointages ({data.periodLabel})</th>
                    <th className="py-3 px-4 font-semibold text-right">Brut calculé</th>
                    <th className="py-3 px-4 font-semibold text-right">Retenues &amp; IR</th>
                    <th className="py-3 px-4 font-semibold text-right">Net à payer</th>
                    <th className="py-3 px-4 font-semibold">Statut</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {data.payslips.map((slip) => {
                    const st = PAYSLIP_STATUS_META[slip.status];
                    const att = slip.attendanceSummary;
                    return (
                      <tr key={slip.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <ProfileAvatar
                              src={slip.employeeAvatarUrl}
                              name={slip.employeeName}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-gray-900 dark:text-gray-100">
                                {slip.employeeName}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-gray-400">
                                {slip.reference} · {slip.contractType}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-mono tabular-nums font-medium text-gray-800 dark:text-gray-200">
                            {att.presentDays + att.paidLeaveDays + att.holidayDays}/
                            {att.scheduledWorkingDays} j · {att.totalWorkedHours}h
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] mt-0.5">
                            {att.overtimeHours > 0 && (
                              <span className="text-blue-600 dark:text-blue-400 font-semibold">
                                +{att.overtimeHours}h sup
                              </span>
                            )}
                            {att.unpaidAbsenceDays > 0 && (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                -{att.unpaidAbsenceDays}j abs.
                              </span>
                            )}
                            {att.totalLateMinutes > 0 && (
                              <span className="text-amber-600 dark:text-amber-400">
                                {att.totalLateMinutes} min retard
                              </span>
                            )}
                            {att.overtimeHours === 0 &&
                              att.unpaidAbsenceDays === 0 &&
                              att.totalLateMinutes === 0 && (
                                <span className="text-gray-400 dark:text-gray-500">
                                  Assiduité {att.attendanceRatePct}%
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {formatFcfa(slip.totalGrossFcfa)}
                          </div>
                          {(slip.overtimePayFcfa > 0 || slip.absenceDeductionFcfa > 0) && (
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {slip.overtimePayFcfa > 0
                                ? `+${slip.overtimePayFcfa.toLocaleString('fr-FR')} h.sup `
                                : ''}
                              {slip.absenceDeductionFcfa > 0
                                ? `-${slip.absenceDeductionFcfa.toLocaleString('fr-FR')} abs.`
                                : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-600 dark:text-gray-300">
                          {formatFcfa(slip.totalEmployeeDeductionsFcfa)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatFcfa(slip.netPayableFcfa)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${st.cls}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedPayslipId(slip.id)}
                              className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Bulletin</span>
                            </button>
                            {isManagerView && slip.status === 'BROUILLON' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void calculatePayslips(slip.userId)}
                                  title="Recalculer depuis le planning"
                                  className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void updatePayslipStatus(slip.id, 'VALIDE', true)}
                                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Valider</span>
                                </button>
                              </>
                            )}
                            {isManagerView && slip.status === 'VALIDE' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void updatePayslipStatus(slip.id, 'PAYE', true)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Payer</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MONTHLY ATTENDANCE PLANNING MATRIX */}
      {subView === 'planning' && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Planning mensuel des pointages — {data?.periodLabel}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {data?.canEditAttendancePlanning
                  ? 'Cliquez sur une journée pour ajuster un pointage, ajouter des heures supplémentaires ou signaler une absence.'
                  : 'Historique journalier de vos pointages, congés et heures supplémentaires pris en compte pour votre bulletin.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {(
                ['PRESENT', 'TELETRAVAIL', 'RETARD', 'CONGE_PAYE', 'FERIE', 'ABSENCE_INJUSTIFIEE', 'NON_POINTE'] as const
              ).map((code) => (
                <span
                  key={code}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${DAY_STATUS_META[code].cellCls}`}
                >
                  <span className="font-mono font-bold">{DAY_STATUS_META[code].short}</span>
                  <span>{DAY_STATUS_META[code].label}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
                  <th className="py-2.5 px-4 font-semibold sticky left-0 bg-white dark:bg-gray-900 z-10 min-w-[200px] border-r border-gray-100 dark:border-gray-800">
                    Collaborateur
                  </th>
                  {firstScheduleDays.map((d) => (
                    <th key={d.date} className="py-2 px-1 text-center font-mono min-w-[30px]">
                      <div className="text-[9px] text-gray-400">{d.weekdayLabel.slice(0, 1)}</div>
                      <div>{String(d.dayOfMonth).padStart(2, '0')}</div>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right font-semibold min-w-[110px] border-l border-gray-100 dark:border-gray-800">
                    Bilan mois
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {(data?.schedules || []).map((sched) => (
                  <tr key={sched.userId} className="hover:bg-gray-50/40 dark:hover:bg-gray-800/20">
                    <td className="py-2.5 px-4 sticky left-0 bg-white dark:bg-gray-900 z-10 border-r border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-2">
                        <ProfileAvatar src={sched.avatarUrl} name={sched.employeeName} size="xs" />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {sched.employeeName}
                          </div>
                          <div className="text-[10px] font-mono text-gray-500 dark:text-gray-400">
                            {sched.matricule} · {sched.totalWorkedHours}h
                          </div>
                        </div>
                      </div>
                    </td>
                    {sched.days.map((d) => {
                      const meta = DAY_STATUS_META[d.status];
                      const isEditable =
                        Boolean(data?.canEditAttendancePlanning) &&
                        d.status !== 'FERIE' &&
                        d.status !== 'CONGE_PAYE' &&
                        d.status !== 'MISSION';
                      return (
                        <td key={d.date} className="p-0.5 text-center">
                          <button
                            type="button"
                            disabled={!isEditable}
                            onClick={() => openDayEditor(sched, d)}
                            title={`${d.date} · ${meta.label}${d.checkInTime ? ` (${d.checkInTime}–${d.checkOutTime || ''})` : ''}${d.overtimeHours > 0 ? ` · +${d.overtimeHours}h sup` : ''}${d.note ? ` · ${d.note}` : ''}`}
                            className={`w-7 h-7 rounded border text-[10px] font-mono inline-flex flex-col items-center justify-center relative transition ${
                              meta.cellCls
                            } ${isEditable ? 'hover:ring-2 hover:ring-blue-500/40 cursor-pointer' : 'cursor-default'}`}
                          >
                            <span>{meta.short}</span>
                            {d.overtimeHours > 0 && (
                              <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-blue-600 text-white text-[8px] leading-none flex items-center justify-center font-bold">
                                +
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] border-l border-gray-100 dark:border-gray-800 whitespace-nowrap">
                      <div className="font-semibold text-gray-900 dark:text-gray-100">
                        {sched.attendanceRatePct}% · {sched.presentDays}/{sched.scheduledWorkingDays}j
                      </div>
                      <div className="text-[10px] text-gray-500 dark:text-gray-400">
                        {sched.overtimeHours > 0 ? `+${sched.overtimeHours}h sup ` : ''}
                        {sched.unpaidAbsenceDays > 0 ? `-${sched.unpaidAbsenceDays}j abs` : ''}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: EDIT ATTENDANCE PLANNING DAY */}
      {editingDay && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void savePlanningDay(e)}
            className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Pointage du {editingDay.day.date}
                </h4>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {editingDay.schedule.employeeName} · {editingDay.schedule.matricule}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                aria-label="Fermer"
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Statut de présence
                </label>
                <select
                  value={dayStatus}
                  onChange={(e) =>
                    setDayStatus(
                      e.target.value as
                        | 'PRESENT'
                        | 'RETARD'
                        | 'TELETRAVAIL'
                        | 'ABSENCE_JUSTIFIEE'
                        | 'ABSENCE_INJUSTIFIEE'
                        | 'CLEAR',
                    )
                  }
                  className="w-full min-h-[38px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="PRESENT">Présent sur site (Journée payée)</option>
                  <option value="TELETRAVAIL">Télétravail (Journée payée)</option>
                  <option value="RETARD">Retard constaté</option>
                  <option value="ABSENCE_JUSTIFIEE">Absence justifiée</option>
                  <option value="ABSENCE_INJUSTIFIEE">
                    Absence injustifiée (Déduite du salaire de base)
                  </option>
                  <option value="CLEAR">Effacer le pointage de ce jour</option>
                </select>
              </div>

              {dayStatus !== 'ABSENCE_JUSTIFIEE' &&
                dayStatus !== 'ABSENCE_INJUSTIFIEE' &&
                dayStatus !== 'CLEAR' && (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Arrivée
                      </label>
                      <input
                        type="time"
                        value={dayCheckIn}
                        onChange={(e) => setDayCheckIn(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Sortie
                      </label>
                      <input
                        type="time"
                        value={dayCheckOut}
                        onChange={(e) => setDayCheckOut(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                        H. sup. (h)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="12"
                        value={dayOvertime}
                        onChange={(e) => setDayOvertime(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
                      />
                    </div>
                  </div>
                )}

              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Commentaire / motif
                </label>
                <input
                  type="text"
                  value={dayNote}
                  onChange={(e) => setDayNote(e.target.value)}
                  placeholder="Ex. Intervention client tardive, certificat..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                className="px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Enregistrement...' : 'Appliquer au planning'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: OFFICIAL PAYSLIP PREVIEW & PRINT */}
      {selectedPayslip && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
            {/* Modal Top Bar */}
            <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-gray-800 dark:text-gray-200">
                  {selectedPayslip.reference}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${PAYSLIP_STATUS_META[selectedPayslip.status].cls}`}
                >
                  {PAYSLIP_STATUS_META[selectedPayslip.status].label}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isManagerView && selectedPayslip.status === 'BROUILLON' && (
                  <button
                    type="button"
                    onClick={() => setShowAdjustForm((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Ajuster primes / acompte</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => downloadPayslipHtml(selectedPayslip)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-2.5 py-1.5 rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPayslipId(null)}
                  aria-label="Fermer"
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Variable Adjustment Form */}
            {showAdjustForm && isManagerView && selectedPayslip.status === 'BROUILLON' && (
              <div className="px-5 py-3 bg-gray-50 dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs no-print">
                <div>
                  <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">
                    Prime / régul. (FCFA)
                  </label>
                  <input
                    type="number"
                    value={adjBonus}
                    onChange={(e) => setAdjBonus(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">
                    Acompte à retenir (FCFA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={adjAdvance}
                    onChange={(e) => setAdjAdvance(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">
                    Note bulletin
                  </label>
                  <input
                    type="text"
                    value={adjNotes}
                    onChange={(e) => setAdjNotes(e.target.value)}
                    placeholder="Ex. Prime objectif..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void calculatePayslips(selectedPayslip.userId)}
                  className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Recalculer le bulletin
                </button>
              </div>
            )}

            {/* Printable Payslip Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
              <div className="flex flex-wrap justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
                <div>
                  <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    {(() => {
                      const iss = resolveActiveIssuerProfile();
                      return iss.raisonSociale && iss.raisonSociale !== iss.nomCommercial
                        ? `${iss.nomCommercial} — ${iss.raisonSociale}`
                        : iss.nomCommercial;
                    })()}
                  </div>
                  <div className="text-gray-500 dark:text-gray-400">
                    {(() => {
                      const iss = resolveActiveIssuerProfile();
                      return [
                        iss.ninea ? `NINEA : ${iss.ninea}` : '',
                        iss.rccm ? `RCCM : ${iss.rccm}` : '',
                        iss.siegeSocial,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Bulletin officiel employeur';
                    })()}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    BULLETIN DE PAIE — {selectedPayslip.periodLabel.toUpperCase()}
                  </div>
                  <div className="font-mono text-gray-500 dark:text-gray-400">
                    Édité le {selectedPayslip.calculatedAt.slice(0, 10)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-1">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    {selectedPayslip.employeeName} · {selectedPayslip.matricule}
                  </div>
                  <div className="text-gray-600 dark:text-gray-300">
                    {selectedPayslip.jobTitle} · {selectedPayslip.department}
                  </div>
                  <div className="text-gray-500 dark:text-gray-400">
                    Contrat {selectedPayslip.contractType} ·{' '}
                    {selectedPayslip.conventionCategory || 'Standard'}
                  </div>
                  <div className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                    IPRES : {selectedPayslip.ipresNumber || 'N/C'} · CSS :{' '}
                    {selectedPayslip.cssNumber || 'N/C'} · Parts :{' '}
                    {selectedPayslip.fiscalParts.toFixed(1)}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 space-y-1">
                  <div className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Calcul basé sur le Planning des Pointages</span>
                  </div>
                  <div className="font-mono tabular-nums text-gray-700 dark:text-gray-300">
                    Jours ouvrés : {selectedPayslip.attendanceSummary.scheduledWorkingDays} j ·
                    Travaillés/Couvert :{' '}
                    {selectedPayslip.attendanceSummary.presentDays +
                      selectedPayslip.attendanceSummary.paidLeaveDays +
                      selectedPayslip.attendanceSummary.holidayDays}{' '}
                    j
                  </div>
                  <div className="font-mono tabular-nums text-gray-700 dark:text-gray-300">
                    Heures pointées : {selectedPayslip.attendanceSummary.totalWorkedHours}h · H. sup :{' '}
                    +{selectedPayslip.attendanceSummary.overtimeHours}h · Retards :{' '}
                    {selectedPayslip.attendanceSummary.totalLateMinutes} min
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
                    Taux jour : {formatFcfa(selectedPayslip.dailyRateFcfa)} · Taux horaire :{' '}
                    {formatFcfa(selectedPayslip.hourlyRateFcfa)} · Abs. déduites :{' '}
                    {selectedPayslip.attendanceSummary.unpaidAbsenceDays} j
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-[11px] text-gray-500 dark:text-gray-400">
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Rubrique de paie</th>
                      <th className="py-2.5 px-3 text-right">Base</th>
                      <th className="py-2.5 px-3 text-right">Taux / Qté</th>
                      <th className="py-2.5 px-3 text-right">Gains</th>
                      <th className="py-2.5 px-3 text-right">Retenues</th>
                      <th className="py-2.5 px-3 text-right">Patronal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800 font-mono tabular-nums">
                    {selectedPayslip.lines.map((line, idx) => {
                      const isDeduction =
                        line.category === 'RETENUE_SALARIALE' || line.amountFcfa < 0;
                      const isEmployer = line.category === 'CHARGE_PATRONALE';
                      return (
                        <tr key={`${line.code}-${idx}`}>
                          <td className="py-2 px-3 text-gray-500">{line.code}</td>
                          <td className="py-2 px-3 font-sans font-medium text-gray-800 dark:text-gray-200">
                            {line.label}
                          </td>
                          <td className="py-2 px-3 text-right text-gray-500">
                            {line.baseAmount ? line.baseAmount.toLocaleString('fr-FR') : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-gray-500 font-sans">
                            {line.rateOrQty || '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400">
                            {!isDeduction && !isEmployer
                              ? line.amountFcfa.toLocaleString('fr-FR')
                              : ''}
                          </td>
                          <td className="py-2 px-3 text-right text-rose-600 dark:text-rose-400">
                            {isDeduction ? Math.abs(line.amountFcfa).toLocaleString('fr-FR') : ''}
                          </td>
                          <td className="py-2 px-3 text-right text-gray-400">
                            {isEmployer ? line.amountFcfa.toLocaleString('fr-FR') : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-xl bg-gray-900 dark:bg-gray-950 border border-gray-800 text-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-gray-400">
                    Net à payer · {selectedPayslip.paymentMethod}
                    {selectedPayslip.bankOrWalletRef ? ` (${selectedPayslip.bankOrWalletRef})` : ''}
                  </div>
                  <div className="text-xs text-gray-300 mt-0.5 font-mono tabular-nums">
                    Brut total : {formatFcfa(selectedPayslip.totalGrossFcfa)} · Retenues :{' '}
                    {formatFcfa(selectedPayslip.totalEmployeeDeductionsFcfa)} · Charges patronales :{' '}
                    {formatFcfa(selectedPayslip.employerChargesFcfa)}
                  </div>
                </div>
                <div className="font-display text-2xl font-bold tabular-nums text-emerald-400">
                  {formatFcfa(selectedPayslip.netPayableFcfa)}
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            {isManagerView && (
              <div className="px-5 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex flex-wrap items-center justify-between gap-2 no-print">
                <div>
                  {selectedPayslip.status !== 'PAYE' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void deleteDraftPayslip(selectedPayslip.id)}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Supprimer</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedPayslip.status === 'BROUILLON' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updatePayslipStatus(selectedPayslip.id, 'VALIDE', true)}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Valider &amp; Archiver GED</span>
                    </button>
                  )}
                  {selectedPayslip.status !== 'PAYE' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updatePayslipStatus(selectedPayslip.id, 'PAYE', true)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Marquer Payé</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
