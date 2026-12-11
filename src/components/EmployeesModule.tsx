import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Network,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';
import {
  CV_FILE_INPUT_ACCEPT,
  fetchEmployeeCvBlob,
  isPreviewableCvMime,
  readCvFileAsDataUrl,
  type PreparedCvPayload,
} from '../lib/cvUpload';
import { CompactImageUploader, ProfileAvatar } from './ui/MediaAvatar';
import { PayrollFromAttendancePanel } from './PayrollFromAttendancePanel';
import type {
  AuthSessionSummary,
  EmployeeCareerEventKind,
  EmployeeChecklistOwner,
  EmployeeChecklistPhase,
  EmployeeDocumentCategory,
  EmployeeDocumentStatus,
  EmployeePaymentMethod,
  EmployeeRecord,
  EmployeeStatus,
  EmployeesOverviewPayload,
} from '../types';

interface Props {
  session: AuthSessionSummary;
  onNavigateHr?: () => void;
  onAvatarUpdated?: (userId: string, avatarUrl?: string) => void;
}

type MainTab = 'directory' | 'orgchart' | 'contracts' | 'onboarding' | 'payroll';
type DossierTab = 'identity' | 'contract' | 'compensation' | 'checklist' | 'documents' | 'reviews';

const STATUS_META: Record<EmployeeStatus, { label: string; cls: string }> = {
  ACTIF: { label: 'Actif', cls: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
  PERIODE_ESSAI: { label: 'Période d’essai', cls: 'text-amber-700 dark:text-amber-400 font-semibold' },
  EN_CONGE: { label: 'En congé', cls: 'text-blue-700 dark:text-blue-400 font-semibold' },
  PREAVIS: { label: 'En préavis', cls: 'text-orange-700 dark:text-orange-400 font-semibold' },
  SORTI: { label: 'Sorti', cls: 'text-gray-500 dark:text-gray-400 font-medium' },
};

const CONTRACT_LABEL: Record<EmployeeRecord['contractType'], string> = {
  CDI: 'CDI',
  CDD: 'CDD',
  STAGE: 'Stage',
  PRESTATAIRE: 'Prestataire',
  BENEVOLE: 'Bénévole',
  CONSULTANT: 'Consultant',
};

const WORK_CYCLE_LABEL: Record<EmployeeRecord['workCycle'], string> = {
  FIXE_08_17: 'Fixe 08h–17h',
  ROTATION_EQUIPE: 'Rotation équipe',
  HYBRIDE: 'Hybride',
};

const PAYMENT_METHOD_LABEL: Record<EmployeePaymentMethod, string> = {
  VIREMENT: 'Virement bancaire',
  WAVE: 'Wave Business',
  ORANGE_MONEY: 'Orange Money',
  CHEQUE: 'Chèque',
};

const CAREER_KIND_LABEL: Record<EmployeeCareerEventKind, string> = {
  EMBAUCHE: 'Embauche',
  TITULARISATION: 'Titularisation',
  PROMOTION: 'Promotion',
  MUTATION: 'Mutation / Affectation',
  AVENANT: 'Avenant contractuel',
  RENOUVELLEMENT_CDD: 'Renouvellement CDD',
  DEPART: 'Départ / Offboarding',
};

const DOC_STATUS_META: Record<EmployeeDocumentStatus, { label: string; cls: string }> = {
  VALIDE: { label: 'Validée', cls: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
  EN_ATTENTE: { label: 'En attente', cls: 'text-amber-700 dark:text-amber-400 font-semibold' },
  MANQUANT: { label: 'Manquante', cls: 'text-rose-700 dark:text-rose-400 font-semibold' },
  EXPIRE: { label: 'Expirée', cls: 'text-rose-700 dark:text-rose-400 font-semibold' },
};

function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

function getGrossSalary(emp: EmployeeRecord): number {
  return (
    (emp.baseSalaryFcfa || 0) +
    (emp.extraSalaryFcfa || 0) +
    (emp.transportAllowanceFcfa || 0) +
    (emp.responsibilityAllowanceFcfa || 0)
  );
}

function getOnboardingProgress(emp: EmployeeRecord, phase: EmployeeChecklistPhase = 'ONBOARDING') {
  const items = emp.checklist.filter((c) => c.phase === phase);
  if (items.length === 0) return { done: 0, total: 0, pct: 100 };
  const done = items.filter((c) => c.completed).length;
  return { done, total: items.length, pct: Math.round((done / items.length) * 100) };
}

export const EmployeesModule: React.FC<Props> = ({ session, onNavigateHr, onAvatarUpdated }) => {
  const [data, setData] = useState<EmployeesOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<MainTab>('directory');
  const [payrollSubView, setPayrollSubView] = useState<'bulletins' | 'grille'>('bulletins');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [siteFilter, setSiteFilter] = useState('ALL');
  const [contractFilter, setContractFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Selected employee 360° modal
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [dossierTab, setDossierTab] = useState<DossierTab>('identity');

  // Edit buffers inside 360° dossier
  const [editDraft, setEditDraft] = useState<Partial<EmployeeRecord>>({});
  const [savingDossier, setSavingDossier] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [cvPreview, setCvPreview] = useState<{
    employeeName: string;
    fileName: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  // Career event form inside dossier or contracts tab
  const [careerKind, setCareerKind] = useState<EmployeeCareerEventKind>('PROMOTION');
  const [careerTitle, setCareerTitle] = useState('');
  const [careerDetails, setCareerDetails] = useState('');
  const [careerDate, setCareerDate] = useState(new Date().toISOString().slice(0, 10));
  const [careerNewJob, setCareerNewJob] = useState('');
  const [careerNewDept, setCareerNewDept] = useState('');
  const [careerNewContract, setCareerNewContract] = useState<'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE'>('CDI');
  const [careerNewEndDate, setCareerNewEndDate] = useState('');
  const [careerSalaryDelta, setCareerSalaryDelta] = useState('');

  // Quick career modal from Contracts tab
  const [careerModalEmp, setCareerModalEmp] = useState<EmployeeRecord | null>(null);

  // Checklist custom task form
  const [newTaskLabel, setNewTaskLabel] = useState('');
  const [newTaskOwner, setNewTaskOwner] = useState<EmployeeChecklistOwner>('RH');
  const [newTaskPhase, setNewTaskPhase] = useState<EmployeeChecklistPhase>('ONBOARDING');
  const [newTaskDue, setNewTaskDue] = useState(new Date().toISOString().slice(0, 10));

  // Document form
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCategory, setNewDocCategory] = useState<EmployeeDocumentCategory>('AUTRE');
  const [newDocRef, setNewDocRef] = useState('');
  const [newDocExpiry, setNewDocExpiry] = useState('');

  // Performance review form
  const [revPeriod, setRevPeriod] = useState('Évaluation Annuelle 2026');
  const [revScore, setRevScore] = useState('4.5');
  const [revStrengths, setRevStrengths] = useState('');
  const [revImprovements, setRevImprovements] = useState('');
  const [revObjectives, setRevObjectives] = useState('');
  const [revTraining, setRevTraining] = useState('');

  // New employee creation modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newEmp, setNewEmp] = useState({
    name: '',
    email: '',
    phone: '+221 77 ',
    department: 'Opérations & Projets',
    service: 'Production',
    site: 'Dakar Plateau',
    jobTitle: '',
    managerName: session.name,
    contractType: 'CDI' as 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE' | 'BENEVOLE' | 'CONSULTANT',
    hireDate: new Date().toISOString().slice(0, 10),
    probationEndDate: '',
    contractEndDate: '',
    linkedProjectId: '',
    fundingAmendmentRef: '',
    workCycle: 'FIXE_08_17' as 'FIXE_08_17' | 'ROTATION_EQUIPE' | 'HYBRIDE',
    baseSalaryFcfa: '450000',
    extraSalaryFcfa: '50000',
    transportAllowanceFcfa: '40000',
    responsibilityAllowanceFcfa: '0',
    paymentMethod: 'VIREMENT' as EmployeePaymentMethod,
    bankOrWalletRef: '',
    nationality: 'Sénégalaise',
    city: 'Dakar',
    skillsText: '',
    avatarUrl: '',
    createIntranetAccount: true,
    intranetRole: 'EMPLOYEE' as 'DIRECTION' | 'MANAGER' | 'EMPLOYEE',
    initialPassword: 'Teranga2026!',
  });
  const [newEmpCv, setNewEmpCv] = useState<PreparedCvPayload | null>(null);
  const [ngoProjects, setNgoProjects] = useState<Array<{ id: string; code: string; title: string; endDate: string }>>([]);

  const loadEmployees = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/employees/overview', {
          headers: buildAuthHeaders(session.space, false),
          credentials: 'include',
        });
        const payload = await res.json();
        if (!res.ok) {
          setError(payload.error || 'Impossible de charger les dossiers employés.');
          return;
        }
        setData(payload as EmployeesOverviewPayload);
      } catch {
        setError('Erreur réseau lors du chargement du module Employés.');
      } finally {
        setLoading(false);
      }
    },
    [session.space],
  );

  useEffect(() => {
    void loadEmployees(false);
    if (session.ngoRole || session.organizationType === 'ONG_ASSOCIATION') {
      fetch('/v1/ngo/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { projects?: Array<{ id: string; code: string; title: string; endDate: string }> } | null) => {
          if (d?.projects) setNgoProjects(d.projects);
        })
        .catch(() => {});
    }
  }, [loadEmployees, session.ngoRole, session.organizationType, session.space]);

  const selectedEmployee = useMemo(
    () => (data?.employees || []).find((e) => e.userId === selectedUserId) || null,
    [data?.employees, selectedUserId],
  );

  function openEmployeeDossier(emp: EmployeeRecord, initialDossierTab: DossierTab = 'identity') {
    setSelectedUserId(emp.userId);
    setDossierTab(initialDossierTab);
    setEditDraft({
      name: emp.name,
      email: emp.email,
      phone: emp.phone,
      department: emp.department,
      service: emp.service,
      site: emp.site,
      jobTitle: emp.jobTitle,
      managerName: emp.managerName,
      contractType: emp.contractType,
      status: emp.status,
      hireDate: emp.hireDate,
      contractEndDate: emp.contractEndDate || '',
      linkedProjectId: emp.linkedProjectId || '',
      fundingAmendmentRef: emp.fundingAmendmentRef || '',
      probationEndDate: emp.probationEndDate || '',
      medicalVisitDate: emp.medicalVisitDate || '',
      idExpiryDate: emp.idExpiryDate || '',
      workCycle: emp.workCycle,
      birthDate: emp.birthDate || '',
      nationality: emp.nationality,
      cniNumber: emp.cniNumber || '',
      address: emp.address || '',
      city: emp.city,
      maritalStatus: emp.maritalStatus || 'CELIBATAIRE',
      dependentsCount: emp.dependentsCount,
      fiscalParts: emp.fiscalParts,
      emergencyContactName: emp.emergencyContactName || '',
      emergencyContactPhone: emp.emergencyContactPhone || '',
      conventionCategory: emp.conventionCategory || '',
      baseSalaryFcfa: emp.baseSalaryFcfa,
      extraSalaryFcfa: emp.extraSalaryFcfa,
      transportAllowanceFcfa: emp.transportAllowanceFcfa,
      responsibilityAllowanceFcfa: emp.responsibilityAllowanceFcfa,
      paymentMethod: emp.paymentMethod,
      bankOrWalletRef: emp.bankOrWalletRef || '',
      ipresNumber: emp.ipresNumber || '',
      cssNumber: emp.cssNumber || '',
      ipmScheme: emp.ipmScheme || '',
      skills: emp.skills,
      notes: emp.notes || '',
    });
  }

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.employees || []).filter((emp) => {
      if (deptFilter !== 'ALL' && emp.department !== deptFilter) return false;
      if (siteFilter !== 'ALL' && emp.site !== siteFilter) return false;
      if (contractFilter !== 'ALL' && emp.contractType !== contractFilter) return false;
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.matricule.toLowerCase().includes(q) ||
        emp.jobTitle.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [data?.employees, search, deptFilter, siteFilter, contractFilter, statusFilter]);

  const allCareerFeed = useMemo(() => {
    const items: Array<{ employee: EmployeeRecord; event: EmployeeRecord['careerHistory'][number] }> = [];
    for (const emp of data?.employees || []) {
      for (const ev of emp.careerHistory) {
        items.push({ employee: emp, event: ev });
      }
    }
    return items.sort((a, b) => b.event.date.localeCompare(a.event.date));
  }, [data?.employees]);

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreating(true);
    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          name: newEmp.name,
          email: newEmp.email,
          phone: newEmp.phone,
          department: newEmp.department,
          service: newEmp.service,
          site: newEmp.site,
          jobTitle: newEmp.jobTitle,
          managerName: newEmp.managerName,
          contractType: newEmp.contractType,
          hireDate: newEmp.hireDate,
          probationEndDate: newEmp.probationEndDate || undefined,
          contractEndDate: newEmp.contractEndDate || undefined,
          linkedProjectId: newEmp.linkedProjectId || undefined,
          fundingAmendmentRef: newEmp.fundingAmendmentRef || undefined,
          workCycle: newEmp.workCycle,
          baseSalaryFcfa: Number(newEmp.baseSalaryFcfa || 0),
          extraSalaryFcfa: Number(newEmp.extraSalaryFcfa || 0),
          transportAllowanceFcfa: Number(newEmp.transportAllowanceFcfa || 0),
          responsibilityAllowanceFcfa: Number(newEmp.responsibilityAllowanceFcfa || 0),
          paymentMethod: newEmp.paymentMethod,
          bankOrWalletRef: newEmp.bankOrWalletRef || undefined,
          nationality: newEmp.nationality,
          city: newEmp.city,
          skills: newEmp.skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          avatarUrl: newEmp.avatarUrl || undefined,
          cvFile: newEmpCv
            ? {
                fileName: newEmpCv.fileName,
                mimeType: newEmpCv.mimeType,
                fileDataUrl: newEmpCv.fileDataUrl,
              }
            : undefined,
          createIntranetAccount: newEmp.createIntranetAccount,
          intranetRole: newEmp.intranetRole,
          initialPassword: newEmp.initialPassword,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Création du dossier impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setCreateOpen(false);
      setNewEmpCv(null);
      setNotice(
        `Dossier ${payload.employee?.matricule || ''} créé pour ${payload.employee?.name || ''} avec parcours d’intégration généré.`,
      );
      setNewEmp((prev) => ({
        ...prev,
        name: '',
        email: '',
        jobTitle: '',
        skillsText: '',
        avatarUrl: '',
        bankOrWalletRef: '',
      }));
    } catch {
      setError('Erreur réseau lors de la création.');
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateEmployeeAvatar(targetUserId: string, dataUrl: string | null) {
    setError('');
    setNotice('');
    setUploadingAvatar(true);
    try {
      const res = await fetch(`/api/employees/${targetUserId}/avatar`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      const payload = (await res.json()) as {
        error?: string;
        avatarUrl?: string;
        employees?: EmployeeRecord[];
      };
      if (!res.ok) {
        setError(payload.error || 'Mise à jour de la photo impossible.');
        return;
      }
      if (payload.employees) {
        setData(payload as unknown as EmployeesOverviewPayload);
      } else {
        setData((prev) =>
          prev
            ? {
                ...prev,
                employees: prev.employees.map((e) =>
                  e.userId === targetUserId ? { ...e, avatarUrl: payload.avatarUrl } : e,
                ),
              }
            : prev,
        );
      }
      onAvatarUpdated?.(targetUserId, payload.avatarUrl);
      setNotice(
        payload.avatarUrl
          ? 'Photo de profil employé mise à jour et synchronisée.'
          : 'Photo de profil employé retirée.',
      );
    } catch {
      setError('Erreur réseau lors de la mise à jour de la photo.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  function closeCvPreview() {
    setCvPreview((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }

  async function handleSelectNewEmpCv(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const prepared = await readCvFileAsDataUrl(file);
      setNewEmpCv(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire le fichier CV.');
    }
  }

  async function handleUploadEmployeeCv(targetUserId: string, file: File | undefined) {
    if (!file) return;
    setError('');
    setNotice('');
    setUploadingCv(true);
    try {
      const prepared = await readCvFileAsDataUrl(file);
      const res = await fetch(`/api/employees/${targetUserId}/cv`, {
        method: 'PUT',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          fileDataUrl: prepared.fileDataUrl,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        employee?: EmployeeRecord;
        employees?: EmployeeRecord[];
      };
      if (!res.ok) {
        setError(payload.error || 'Téléversement du CV impossible.');
        return;
      }
      if (payload.employees) {
        setData(payload as unknown as EmployeesOverviewPayload);
      } else if (payload.employee) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                employees: prev.employees.map((e) => (e.userId === targetUserId ? payload.employee! : e)),
              }
            : prev,
        );
      }
      setNotice(`CV « ${prepared.fileName} » enregistré dans le dossier collaborateur.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’envoi du CV.');
    } finally {
      setUploadingCv(false);
    }
  }

  async function handleDownloadEmployeeCv(userId: string, fileName?: string) {
    setError('');
    try {
      const { objectUrl } = await fetchEmployeeCvBlob(userId, session.space, true);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName || 'cv_employe.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement du CV impossible.');
    }
  }

  async function handlePreviewEmployeeCv(
    employeeName: string,
    userId: string,
    fileName: string,
    mimeType: string,
  ) {
    setError('');
    try {
      const { objectUrl } = await fetchEmployeeCvBlob(userId, session.space, false);
      setCvPreview((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return { employeeName, fileName, mimeType, objectUrl };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aperçu du CV impossible.');
    }
  }

  async function handleDeleteEmployeeCv(targetUserId: string) {
    setError('');
    setNotice('');
    setUploadingCv(true);
    try {
      const res = await fetch(`/api/employees/${targetUserId}/cv`, {
        method: 'DELETE',
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const payload = (await res.json()) as {
        error?: string;
        employee?: EmployeeRecord;
        employees?: EmployeeRecord[];
      };
      if (!res.ok) {
        setError(payload.error || 'Suppression du CV impossible.');
        return;
      }
      if (payload.employees) {
        setData(payload as unknown as EmployeesOverviewPayload);
      } else if (payload.employee) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                employees: prev.employees.map((e) => (e.userId === targetUserId ? payload.employee! : e)),
              }
            : prev,
        );
      }
      setNotice('CV retiré du dossier collaborateur.');
    } catch {
      setError('Erreur réseau lors de la suppression du CV.');
    } finally {
      setUploadingCv(false);
    }
  }

  async function handleSaveDossier(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmployee) return;
    setSavingDossier(true);
    setError('');
    try {
      const res = await fetch(`/api/employees/${selectedEmployee.userId}`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify(editDraft),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Mise à jour impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setNotice(`Dossier ${selectedEmployee.matricule} mis à jour.`);
    } catch {
      setError('Erreur réseau lors de la sauvegarde.');
    } finally {
      setSavingDossier(false);
    }
  }

  async function handleRecordCareerEvent(targetUserId: string, e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`/api/employees/${targetUserId}/career-events`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          kind: careerKind,
          date: careerDate,
          title: careerTitle,
          details: careerDetails,
          newJobTitle: careerNewJob || undefined,
          newDepartment: careerNewDept || undefined,
          newContractType: careerKind === 'TITULARISATION' || careerKind === 'PROMOTION' || careerKind === 'AVENANT' ? careerNewContract : undefined,
          newContractEndDate: careerKind === 'RENOUVELLEMENT_CDD' ? careerNewEndDate : undefined,
          salaryDeltaFcfa: careerSalaryDelta ? Number(careerSalaryDelta) : undefined,
          departureStatus: careerKind === 'DEPART' ? 'PREAVIS' : undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Enregistrement du mouvement impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      if (payload.employee && selectedEmployee?.userId === targetUserId) {
        openEmployeeDossier(payload.employee as EmployeeRecord, dossierTab);
      }
      setCareerModalEmp(null);
      setCareerTitle('');
      setCareerDetails('');
      setCareerNewJob('');
      setCareerNewDept('');
      setCareerSalaryDelta('');
      setNotice('Mouvement de carrière enregistré dans l’historique collaborateur.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function toggleChecklistItem(userId: string, itemId: string, completed: boolean) {
    try {
      const res = await fetch(`/api/employees/${userId}/checklist/${itemId}`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ completed }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Action impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function addChecklistTask(userId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskLabel.trim()) return;
    try {
      const res = await fetch(`/api/employees/${userId}/checklist`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          phase: newTaskPhase,
          label: newTaskLabel,
          ownerTeam: newTaskOwner,
          dueDate: newTaskDue,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Ajout impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setNewTaskLabel('');
      setNotice('Tâche ajoutée au parcours.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function updateDocumentStatus(userId: string, docId: string, status: EmployeeDocumentStatus) {
    try {
      const res = await fetch(`/api/employees/${userId}/documents/${docId}`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Mise à jour impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setNotice('Statut de pièce administrative actualisé.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function addDocument(userId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!newDocTitle.trim()) return;
    try {
      const res = await fetch(`/api/employees/${userId}/documents`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          title: newDocTitle,
          category: newDocCategory,
          status: 'VALIDE',
          required: false,
          reference: newDocRef || undefined,
          expiryDate: newDocExpiry || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Ajout impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setNewDocTitle('');
      setNewDocRef('');
      setNewDocExpiry('');
      setNotice('Document ajouté au dossier collaborateur.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function addPerformanceReview(userId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!revStrengths.trim()) return;
    try {
      const res = await fetch(`/api/employees/${userId}/reviews`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          periodLabel: revPeriod,
          overallScore: Number(revScore),
          strengths: revStrengths,
          improvements: revImprovements,
          objectivesNext: revObjectives,
          recommendedTraining: revTraining || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Enregistrement impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setRevStrengths('');
      setRevImprovements('');
      setRevObjectives('');
      setRevTraining('');
      setNotice('Évaluation professionnelle enregistrée.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  async function handleDeleteEmployee(userId: string) {
    try {
      const res = await fetch(`/api/employees/${userId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || 'Suppression impossible.');
        return;
      }
      setData(payload as EmployeesOverviewPayload);
      setSelectedUserId(null);
      setNotice('Dossier collaborateur retiré.');
    } catch {
      setError('Erreur réseau.');
    }
  }

  function exportEmployeesCsv() {
    if (!data) return;
    const rows = [
      [
        'Matricule',
        'Nom complet',
        'Email',
        'Téléphone',
        'Direction',
        'Poste',
        'Site',
        'Contrat',
        'Statut',
        'Date embauche',
        'Brut mensuel FCFA',
        'Mode paiement',
        'N° IPRES',
      ].join(';'),
      ...filteredEmployees.map((emp) =>
        [
          emp.matricule,
          emp.name,
          emp.email,
          emp.phone,
          emp.department,
          emp.jobTitle,
          emp.site,
          emp.contractType,
          STATUS_META[emp.status].label,
          emp.hireDate,
          data.canViewCompensation || emp.userId === session.userId ? getGrossSalary(emp) : 'Confidentiel',
          PAYMENT_METHOD_LABEL[emp.paymentMethod],
          emp.ipresNumber || '',
        ].join(';'),
      ),
    ].join('\n');

    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `effectif_employes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Export CSV des dossiers employés téléchargé.');
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800" />
          ))}
        </div>
        <div className="h-96 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800" />
      </div>
    );
  }

  const stats = data?.stats || {
    totalActive: 0,
    totalCount: 0,
    cdiCount: 0,
    cddCount: 0,
    stageOrProviderCount: 0,
    probationCount: 0,
    totalGrossPayrollFcfa: 0,
    avgOnboardingPct: 100,
    alertsCount: 0,
  };

  return (
    <div className="space-y-6">
      {(error || notice) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            error
              ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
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

      {/* KPI STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>Effectif actif entreprise</span>
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {stats.totalActive} collaborateurs
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 tabular-nums">
            {stats.cdiCount} CDI · {stats.cddCount} CDD · {stats.stageOrProviderCount} Stage/Ext.
          </p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>{data?.canViewCompensation ? 'Masse salariale brute / mois' : 'Ma rémunération brute'}</span>
            <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {formatFcfa(stats.totalGrossPayrollFcfa)}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Salaire de base + primes &amp; indemnités
          </p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>Complétude Onboarding</span>
            <ClipboardCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {stats.avgOnboardingPct} %
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 tabular-nums">
            {stats.probationCount} collaborateur(s) en essai
          </p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>Échéances &amp; Conformité RH</span>
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
            {stats.alertsCount} alerte(s)
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Fins CDD, essais, CNI &amp; visites médicales
          </p>
        </div>
      </div>

      {/* TOOLBAR & SEGMENTED TABS */}
      <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
          {(
            [
              { id: 'directory', label: 'Effectifs & Dossiers' },
              { id: 'orgchart', label: 'Organigramme' },
              { id: 'contracts', label: 'Contrats & Carrière' },
              { id: 'onboarding', label: 'Onboarding & Départs' },
              { id: 'payroll', label: 'Rémunérations & Paie' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigateHr && (
            <button
              type="button"
              onClick={onNavigateHr}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Congés &amp; Pointage</span>
            </button>
          )}
          <button
            type="button"
            onClick={exportEmployeesCsv}
            className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadEmployees(true)}
            aria-label="Actualiser"
            className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          {data?.canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Nouvel employé</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: DIRECTORY & EMPLOYEE DOSSIERS */}
      {tab === 'directory' && (
        <div className="space-y-4">
          {/* Search & Filters Bar */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom, matricule, poste, compétence..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Filter className="w-4 h-4 text-gray-400 hidden sm:block" />
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filtrer par département"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                <option value="ALL">Toutes directions</option>
                {(data?.departments || []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                aria-label="Filtrer par site"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                <option value="ALL">Tous sites</option>
                {(data?.sites || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={contractFilter}
                onChange={(e) => setContractFilter(e.target.value)}
                aria-label="Filtrer par contrat"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                <option value="ALL">Tous contrats</option>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="STAGE">Stage</option>
                <option value="PRESTATAIRE">Prestataire</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filtrer par statut"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                <option value="ALL">Tous statuts</option>
                {(Object.keys(STATUS_META) as EmployeeStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>

              <div className="flex items-center p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Vue tableau"
                  className={`p-1.5 rounded-md ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-500'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Vue fiches"
                  className={`p-1.5 rounded-md ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-500'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {filteredEmployees.length === 0 ? (
            <div className="p-10 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-center space-y-3">
              <Users className="w-8 h-8 text-gray-400 mx-auto" />
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Aucun collaborateur ne correspond à ces critères
              </h3>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                Ajustez vos filtres ou réinitialisez la recherche pour afficher l’ensemble du personnel.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDeptFilter('ALL');
                  setSiteFilter('ALL');
                  setContractFilter('ALL');
                  setStatusFilter('ALL');
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : viewMode === 'table' ? (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400">
                    <th className="py-3 px-4 font-semibold">Collaborateur</th>
                    <th className="py-3 px-4 font-semibold">Poste &amp; Direction</th>
                    <th className="py-3 px-4 font-semibold">Site &amp; Manager</th>
                    <th className="py-3 px-4 font-semibold">Contrat &amp; Embauche</th>
                    <th className="py-3 px-4 font-semibold">Statut</th>
                    <th className="py-3 px-4 font-semibold text-right">Rémunération / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredEmployees.map((emp) => {
                    const st = STATUS_META[emp.status];
                    const canSeeRowPay = data?.canViewCompensation || emp.userId === session.userId;
                    return (
                      <tr
                        key={emp.userId}
                        onClick={() => openEmployeeDossier(emp)}
                        className="hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <ProfileAvatar src={emp.avatarUrl} name={emp.name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                                {emp.name}
                              </div>
                              <div className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                                {emp.matricule} · {emp.email}
                                {emp.cv ? ' · CV' : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-gray-900 dark:text-gray-100">{emp.jobTitle}</div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {emp.department} · {emp.service}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="text-gray-800 dark:text-gray-200 font-medium">{emp.site}</div>
                          <div className="text-gray-500 dark:text-gray-400">N+1 : {emp.managerName}</div>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums">
                          <div className="font-semibold text-gray-900 dark:text-gray-100">
                            {CONTRACT_LABEL[emp.contractType]} · {emp.seniorityYears} an(s)
                          </div>
                          <div className="text-gray-500 dark:text-gray-400">
                            Depuis {emp.hireDate}
                            {emp.contractEndDate ? ` → ${emp.contractEndDate}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className={st.cls}>{st.label}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-3">
                            <span className="text-xs font-mono tabular-nums font-semibold text-gray-800 dark:text-gray-200">
                              {canSeeRowPay ? formatFcfa(getGrossSalary(emp)) : 'Confidentiel'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEmployeeDossier(emp);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                            >
                              Dossier 360°
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredEmployees.map((emp) => {
                const st = STATUS_META[emp.status];
                const onb = getOnboardingProgress(emp, 'ONBOARDING');
                return (
                  <button
                    key={emp.userId}
                    type="button"
                    onClick={() => openEmployeeDossier(emp)}
                    className="text-left p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-blue-300 dark:hover:border-blue-800 transition-colors space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProfileAvatar src={emp.avatarUrl} name={emp.name} size="md" />
                        <div className="min-w-0">
                          <div className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                            {emp.matricule} · {CONTRACT_LABEL[emp.contractType]}
                          </div>
                          <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                            {emp.name}
                          </h3>
                          <p className="text-xs text-gray-600 dark:text-gray-400 truncate">{emp.jobTitle}</p>
                        </div>
                      </div>
                      <span className={`text-xs shrink-0 ${st.cls}`}>{st.label}</span>
                    </div>

                    <div className="pt-2 border-t border-gray-100 dark:border-gray-800 grid grid-cols-2 gap-2 text-xs text-gray-600 dark:text-gray-400">
                      <div className="flex items-center gap-1.5 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{emp.department}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{emp.site}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-mono tabular-nums truncate">{emp.phone}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <UserCheck className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">N+1 : {emp.managerName}</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-gray-500 dark:text-gray-400">
                        Intégration : {onb.pct}%
                      </span>
                      <span className="text-blue-600 dark:text-blue-400 font-semibold inline-flex items-center gap-1">
                        Ouvrir dossier <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ORGANIGRAMME & ÉQUIPES */}
      {tab === 'orgchart' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(data?.departmentSummary || []).map((dept) => {
              const members = (data?.employees || []).filter(
                (e) => e.department === dept.department && e.status !== 'SORTI',
              );
              return (
                <div
                  key={dept.department}
                  className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-gray-100 dark:border-gray-800">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                        <Network className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{dept.department}</span>
                      </h3>
                      <p className="mt-1 text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                        {dept.headcount} membre(s) · {dept.cdiCount} CDI · {dept.cddCount} CDD · {dept.stageCount} Stage
                      </p>
                    </div>
                    {data?.canViewCompensation && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatFcfa(dept.grossPayrollFcfa)}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {members.map((member) => {
                      const directReports = members.filter(
                        (r) => r.managerUserId === member.userId || r.managerName === member.name,
                      );
                      return (
                        <button
                          key={member.userId}
                          type="button"
                          onClick={() => openEmployeeDossier(member)}
                          className="w-full text-left p-3 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-blue-300 dark:hover:border-blue-700 bg-gray-50/50 dark:bg-gray-950/50 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProfileAvatar src={member.avatarUrl} name={member.name} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                                {member.name}
                              </div>
                              <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                                {member.jobTitle} · {member.site}
                              </div>
                              <div className="text-[11px] text-gray-500 dark:text-gray-400">
                                Rapporte à : {member.managerName}
                                {directReports.length > 0 ? ` · Supervise ${directReports.length} pers.` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-gray-400 shrink-0">
                            {member.matricule}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: CONTRATS, MOUVEMENTS & ÉCHÉANCES */}
      {tab === 'contracts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Alerts & Contract Compliance */}
          <div className="space-y-4">
            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Échéances contractuelles &amp; alertes</span>
              </h3>
              {(data?.alerts || []).length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400">Aucune échéance critique en cours.</p>
              ) : (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {(data?.alerts || []).map((al) => {
                    const emp = (data?.employees || []).find((e) => e.userId === al.userId);
                    return (
                      <div key={al.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-gray-900 dark:text-gray-100">{al.userName}</span>
                          <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                            {al.dueDate}
                          </span>
                        </div>
                        <p className="text-gray-600 dark:text-gray-400">{al.message}</p>
                        {emp && data?.canManage && (
                          <button
                            type="button"
                            onClick={() => openEmployeeDossier(emp, 'contract')}
                            className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                          >
                            Traiter dans le dossier contrat →
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {data?.canManage && (
              <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Enregistrer un mouvement rapide
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Sélectionnez un collaborateur ci-dessous pour enregistrer une titularisation, promotion, renouvellement CDD ou procédure de départ.
                </p>
                <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-64 overflow-y-auto">
                  {(data?.employees || []).map((emp) => (
                    <div key={emp.userId} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{emp.name}</div>
                        <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                          {emp.contractType} · {STATUS_META[emp.status].label}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCareerModalEmp(emp);
                          setCareerKind(emp.status === 'PERIODE_ESSAI' ? 'TITULARISATION' : emp.contractType === 'CDD' ? 'RENOUVELLEMENT_CDD' : 'PROMOTION');
                          setCareerTitle('');
                          setCareerDetails('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 shrink-0"
                      >
                        Mouvement
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Career Movements Log */}
          <div className="lg:col-span-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Historique consolidé des mouvements de carrière
              </h3>
              <span className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                {allCareerFeed.length} événement(s)
              </span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {allCareerFeed.map(({ employee, event }) => (
                <div key={event.id} className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <ProfileAvatar src={employee.avatarUrl} name={employee.name} size="sm" />
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                        <span>{event.date}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700 dark:text-blue-400 font-sans">
                          {CAREER_KIND_LABEL[event.kind]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{employee.matricule}</span>
                      </div>
                      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {employee.name} — {event.title}
                      </h4>
                      <p className="text-xs text-gray-600 dark:text-gray-400">{event.details}</p>
                      {(event.previousRoleOrDept || event.newRoleOrDept) && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {event.previousRoleOrDept ? `${event.previousRoleOrDept} → ` : ''}
                          {event.newRoleOrDept}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    {event.salaryDeltaFcfa && (data?.canViewCompensation || employee.userId === session.userId) && (
                      <div className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        +{formatFcfa(event.salaryDeltaFcfa)}
                      </div>
                    )}
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      Par {event.recordedBy}
                    </div>
                    <button
                      type="button"
                      onClick={() => openEmployeeDossier(employee, 'contract')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Voir dossier
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ONBOARDING & OFFBOARDING */}
      {tab === 'onboarding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(data?.employees || [])
            .filter(
              (emp) =>
                emp.status === 'PERIODE_ESSAI' ||
                emp.status === 'PREAVIS' ||
                emp.checklist.some((c) => !c.completed),
            )
            .concat(
              (data?.employees || []).filter(
                (emp) =>
                  emp.status !== 'PERIODE_ESSAI' &&
                  emp.status !== 'PREAVIS' &&
                  emp.checklist.every((c) => c.completed),
              ),
            )
            .slice(0, 8)
            .map((emp) => {
              const hasOffboarding = emp.checklist.some((c) => c.phase === 'OFFBOARDING');
              const activePhase: EmployeeChecklistPhase =
                hasOffboarding && (emp.status === 'PREAVIS' || emp.status === 'SORTI')
                  ? 'OFFBOARDING'
                  : 'ONBOARDING';
              const phaseItems = emp.checklist.filter((c) => c.phase === activePhase);
              const prog = getOnboardingProgress(emp, activePhase);

              return (
                <div
                  key={emp.userId}
                  className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProfileAvatar src={emp.avatarUrl} name={emp.name} size="md" />
                      <div className="min-w-0">
                        <div className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                          {emp.matricule} · {activePhase === 'OFFBOARDING' ? 'Parcours Départ' : 'Parcours Intégration'}
                        </div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                          {emp.name}
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {emp.jobTitle} · Embauche {emp.hireDate}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEmployeeDossier(emp, 'checklist')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                    >
                      Gérer
                    </button>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-gray-600 dark:text-gray-400">
                        {prog.done} / {prog.total} étape(s) validée(s)
                      </span>
                      <span className="font-bold text-gray-900 dark:text-gray-100">{prog.pct} %</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          prog.pct === 100
                            ? 'bg-emerald-600'
                            : activePhase === 'OFFBOARDING'
                            ? 'bg-orange-500'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${prog.pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {phaseItems.map((item) => {
                      const canToggle = data?.canManage || emp.userId === session.userId;
                      return (
                        <label
                          key={item.id}
                          className={`py-2 flex items-start gap-2.5 text-xs ${
                            canToggle ? 'cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={item.completed}
                            disabled={!canToggle}
                            onChange={(e) =>
                              void toggleChecklistItem(emp.userId, item.id, e.target.checked)
                            }
                            className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="flex-1 min-w-0">
                            <div
                              className={
                                item.completed
                                  ? 'line-through text-gray-400 dark:text-gray-500'
                                  : 'text-gray-800 dark:text-gray-200 font-medium'
                              }
                            >
                              {item.label}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-gray-400">
                              Équipe {item.ownerTeam} · Échéance {item.dueDate}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* TAB 5: RÉMUNÉRATIONS & PAIE SÉNÉGAL */}
      {tab === 'payroll' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setPayrollSubView('bulletins')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  payrollSubView === 'bulletins'
                    ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Bulletins de paie &amp; Planning pointages
              </button>
              <button
                type="button"
                onClick={() => setPayrollSubView('grille')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  payrollSubView === 'grille'
                    ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                Grille salariale &amp; Social
              </button>
            </div>
          </div>

          {payrollSubView === 'bulletins' ? (
            <PayrollFromAttendancePanel session={session} />
          ) : (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-x-auto">
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                  Grille de rémunération &amp; immatriculations sociales (Sénégal / UEMOA)
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Base contractuelle, sursalaire, transport, indemnités, IPRES, CSS et parts fiscales IR/TRIMF.
                </p>
              </div>
              {!data?.canViewCompensation && (
                <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                  Données salariales des collègues masquées par confidentialité RH
                </span>
              )}
            </div>
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400">
                  <th className="py-3 px-4 font-semibold">Collaborateur</th>
                  <th className="py-3 px-4 font-semibold text-right">Salaire base</th>
                  <th className="py-3 px-4 font-semibold text-right">Sursalaire &amp; Primes</th>
                  <th className="py-3 px-4 font-semibold text-right">Transport</th>
                  <th className="py-3 px-4 font-semibold text-right">Brut mensuel</th>
                  <th className="py-3 px-4 font-semibold">Règlement &amp; Social</th>
                  <th className="py-3 px-4 font-semibold text-right">Parts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {(data?.employees || [])
                  .filter((e) => data?.canViewCompensation || e.userId === session.userId)
                  .map((emp) => {
                    const gross = getGrossSalary(emp);
                    const primes = (emp.extraSalaryFcfa || 0) + (emp.responsibilityAllowanceFcfa || 0);
                    return (
                      <tr
                        key={emp.userId}
                        onClick={() => openEmployeeDossier(emp, 'compensation')}
                        className="hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <ProfileAvatar src={emp.avatarUrl} name={emp.name} size="sm" />
                            <div>
                              <div className="font-semibold text-gray-900 dark:text-gray-100">{emp.name}</div>
                              <div className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                                {emp.matricule} · {emp.conventionCategory || emp.contractType}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-800 dark:text-gray-200">
                          {formatFcfa(emp.baseSalaryFcfa)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300">
                          {formatFcfa(primes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300">
                          {formatFcfa(emp.transportAllowanceFcfa)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatFcfa(gross)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-gray-800 dark:text-gray-200">
                            {PAYMENT_METHOD_LABEL[emp.paymentMethod]}
                          </div>
                          <div className="font-mono tabular-nums text-gray-500 dark:text-gray-400">
                            {emp.ipresNumber || 'IPRES N/C'} · {emp.cssNumber || 'CSS N/C'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700 dark:text-gray-300">
                          {emp.fiscalParts.toFixed(1)}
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

      {/* =================================================================== */}
      {/* MODAL: DOSSIER COLLABORATEUR 360°                                  */}
      {/* =================================================================== */}
      {selectedEmployee && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ProfileAvatar src={selectedEmployee.avatarUrl} name={selectedEmployee.name} size="lg" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                    <span>{selectedEmployee.matricule}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CONTRACT_LABEL[selectedEmployee.contractType]}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-sans ${STATUS_META[selectedEmployee.status].cls}`}>
                      {STATUS_META[selectedEmployee.status].label}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 truncate">
                    {selectedEmployee.name}
                  </h2>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                    {selectedEmployee.jobTitle} · {selectedEmployee.department} · {selectedEmployee.site}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedEmployee.cv ? (
                  <button
                    type="button"
                    onClick={() => setDossierTab('documents')}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                    title={selectedEmployee.cv.fileName}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span className="max-w-[140px] truncate">CV : {selectedEmployee.cv.fileName}</span>
                  </button>
                ) : (data?.canManage || selectedEmployee.userId === session.userId) ? (
                  <button
                    type="button"
                    onClick={() => setDossierTab('documents')}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importer CV</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  aria-label="Fermer le dossier"
                  className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Inner Tabs */}
            <div className="px-5 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'identity', label: 'Identité & Contact' },
                  { id: 'contract', label: 'Contrat & Carrière' },
                  { id: 'compensation', label: 'Rémunération & Social' },
                  { id: 'checklist', label: 'Onboarding / Départ' },
                  { id: 'documents', label: 'Pièces Admin' },
                  { id: 'reviews', label: 'Évaluations' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDossierTab(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    dossierTab === t.id
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {/* SUB-TAB 1: IDENTITY */}
              {dossierTab === 'identity' && (
                <form onSubmit={(e) => void handleSaveDossier(e)} className="space-y-4">
                  {(data?.canManage || selectedEmployee.userId === session.userId) && (
                    <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-1.5">
                      <CompactImageUploader
                        variant="avatar"
                        label="Photo de profil professionnelle"
                        currentUrl={selectedEmployee.avatarUrl}
                        name={selectedEmployee.name}
                        uploading={uploadingAvatar}
                        onUpload={(dataUrl) => handleUpdateEmployeeAvatar(selectedEmployee.userId, dataUrl)}
                        onRemove={() => handleUpdateEmployeeAvatar(selectedEmployee.userId, null)}
                        onError={(msg) => setError(msg)}
                      />
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        PNG, JPG ou WebP ≤ 5 Mo · Affichée dans l’annuaire, le pointage QR et toute la plateforme
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Nom complet</label>
                      <input
                        type="text"
                        disabled={!data?.canManage}
                        value={editDraft.name || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, name: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">E-mail professionnel</label>
                      <input
                        type="email"
                        disabled={!data?.canManage}
                        value={editDraft.email || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, email: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Téléphone mobile</label>
                      <input
                        type="text"
                        value={editDraft.phone || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, phone: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Ville / Adresse</label>
                      <input
                        type="text"
                        value={editDraft.address || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, address: e.target.value }))}
                        placeholder="Quartier, ville..."
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">N° CNI / Passeport</label>
                      <input
                        type="text"
                        disabled={!data?.canManage && selectedEmployee.userId !== session.userId}
                        value={editDraft.cniNumber || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, cniNumber: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Expiration pièce d’identité</label>
                      <input
                        type="date"
                        disabled={!data?.canManage}
                        value={editDraft.idExpiryDate || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, idExpiryDate: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Situation familiale</label>
                      <select
                        disabled={!data?.canManage}
                        value={editDraft.maritalStatus || 'CELIBATAIRE'}
                        onChange={(e) =>
                          setEditDraft((p) => ({
                            ...p,
                            maritalStatus: e.target.value as EmployeeRecord['maritalStatus'],
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      >
                        <option value="CELIBATAIRE">Célibataire</option>
                        <option value="MARIE">Marié(e)</option>
                        <option value="DIVORCE">Divorcé(e)</option>
                        <option value="VEUF">Veuf / Veuve</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Parts fiscales (TRIMF / IR)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        disabled={!data?.canManage}
                        value={editDraft.fiscalParts ?? 1}
                        onChange={(e) => setEditDraft((p) => ({ ...p, fiscalParts: Number(e.target.value) }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Contact d’urgence (Nom)</label>
                      <input
                        type="text"
                        value={editDraft.emergencyContactName || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, emergencyContactName: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Contact d’urgence (Tél.)</label>
                      <input
                        type="text"
                        value={editDraft.emergencyContactPhone || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, emergencyContactPhone: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Compétences clés (séparées par des virgules)
                      </label>
                      <input
                        type="text"
                        value={(editDraft.skills || []).join(', ')}
                        onChange={(e) =>
                          setEditDraft((p) => ({
                            ...p,
                            skills: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-gray-800">
                    {data?.canManage && selectedEmployee.userId !== session.userId ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteEmployee(selectedEmployee.userId)}
                        className="min-h-[38px] px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer dossier</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    {(data?.canManage || selectedEmployee.userId === session.userId) && (
                      <button
                        type="submit"
                        disabled={savingDossier}
                        className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold"
                      >
                        {savingDossier ? 'Enregistrement...' : 'Enregistrer modifications'}
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* SUB-TAB 2: CONTRACT & CAREER */}
              {dossierTab === 'contract' && (
                <div className="space-y-6">
                  <form onSubmit={(e) => void handleSaveDossier(e)} className="space-y-4 pb-6 border-b border-gray-200 dark:border-gray-800">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs sm:text-sm">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Poste / Fonction</label>
                        <input
                          type="text"
                          disabled={!data?.canManage}
                          value={editDraft.jobTitle || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, jobTitle: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Direction / Département</label>
                        <input
                          type="text"
                          disabled={!data?.canManage}
                          value={editDraft.department || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, department: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Site d’affectation</label>
                        <input
                          type="text"
                          disabled={!data?.canManage}
                          value={editDraft.site || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, site: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Type de contrat</label>
                        <select
                          disabled={!data?.canManage}
                          value={editDraft.contractType || 'CDI'}
                          onChange={(e) =>
                            setEditDraft((p) => ({
                              ...p,
                              contractType: e.target.value as EmployeeRecord['contractType'],
                            }))
                          }
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        >
                          <option value="CDI">CDI</option>
                          <option value="CDD">CDD</option>
                          <option value="STAGE">Stage</option>
                          <option value="PRESTATAIRE">Prestataire</option>
                          <option value="BENEVOLE">Bénévole</option>
                          <option value="CONSULTANT">Consultant</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Statut collaborateur</label>
                        <select
                          disabled={!data?.canManage}
                          value={editDraft.status || 'ACTIF'}
                          onChange={(e) =>
                            setEditDraft((p) => ({ ...p, status: e.target.value as EmployeeStatus }))
                          }
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        >
                          {(Object.keys(STATUS_META) as EmployeeStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Cycle de travail</label>
                        <select
                          disabled={!data?.canManage}
                          value={editDraft.workCycle || 'FIXE_08_17'}
                          onChange={(e) =>
                            setEditDraft((p) => ({
                              ...p,
                              workCycle: e.target.value as EmployeeRecord['workCycle'],
                            }))
                          }
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        >
                          {(Object.keys(WORK_CYCLE_LABEL) as EmployeeRecord['workCycle'][]).map((wc) => (
                            <option key={wc} value={wc}>
                              {WORK_CYCLE_LABEL[wc]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Manager N+1</label>
                        <input
                          type="text"
                          disabled={!data?.canManage}
                          value={editDraft.managerName || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, managerName: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Fin période d’essai</label>
                        <input
                          type="date"
                          disabled={!data?.canManage}
                          value={editDraft.probationEndDate || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, probationEndDate: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Échéance CDD / Stage</label>
                        <input
                          type="date"
                          disabled={!data?.canManage}
                          value={editDraft.contractEndDate || ''}
                          onChange={(e) => setEditDraft((p) => ({ ...p, contractEndDate: e.target.value }))}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                        />
                      </div>
                      {ngoProjects.length > 0 && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Projet ONG rattaché</label>
                            <select
                              disabled={!data?.canManage}
                              value={editDraft.linkedProjectId || ''}
                              onChange={(e) => setEditDraft((p) => ({ ...p, linkedProjectId: e.target.value }))}
                              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                            >
                              <option value="">Aucun projet</option>
                              {ngoProjects.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.code} (fin {p.endDate})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Réf. avenant financement</label>
                            <input
                              type="text"
                              disabled={!data?.canManage}
                              value={editDraft.fundingAmendmentRef || ''}
                              onChange={(e) => setEditDraft((p) => ({ ...p, fundingAmendmentRef: e.target.value }))}
                              placeholder="Si fin contrat > fin projet"
                              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {data?.canManage && (
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingDossier}
                          className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold"
                        >
                          {savingDossier ? 'Enregistrement...' : 'Mettre à jour contrat'}
                        </button>
                      </div>
                    )}
                  </form>

                  {/* Career History Timeline */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      Parcours &amp; mouvements enregistrés ({selectedEmployee.careerHistory.length})
                    </h4>
                    <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl">
                      {selectedEmployee.careerHistory.map((ev) => (
                        <div key={ev.id} className="p-3.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-gray-900 dark:text-gray-100">
                              {CAREER_KIND_LABEL[ev.kind]} · {ev.title}
                            </span>
                            <span className="font-mono tabular-nums text-gray-500 dark:text-gray-400">{ev.date}</span>
                          </div>
                          <p className="text-gray-600 dark:text-gray-400">{ev.details}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: COMPENSATION & SOCIAL */}
              {dossierTab === 'compensation' && (
                <form onSubmit={(e) => void handleSaveDossier(e)} className="space-y-4">
                  <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">Brut mensuel total calculé</div>
                      <div className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatFcfa(
                          Number(editDraft.baseSalaryFcfa || 0) +
                            Number(editDraft.extraSalaryFcfa || 0) +
                            Number(editDraft.transportAllowanceFcfa || 0) +
                            Number(editDraft.responsibilityAllowanceFcfa || 0),
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                      Catégorie : {editDraft.conventionCategory || 'Standard'}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Salaire de base (FCFA)</label>
                      <input
                        type="number"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.baseSalaryFcfa ?? 0}
                        onChange={(e) => setEditDraft((p) => ({ ...p, baseSalaryFcfa: Number(e.target.value) }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Sursalaire (FCFA)</label>
                      <input
                        type="number"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.extraSalaryFcfa ?? 0}
                        onChange={(e) => setEditDraft((p) => ({ ...p, extraSalaryFcfa: Number(e.target.value) }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Indemnité de transport (FCFA)</label>
                      <input
                        type="number"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.transportAllowanceFcfa ?? 0}
                        onChange={(e) => setEditDraft((p) => ({ ...p, transportAllowanceFcfa: Number(e.target.value) }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Prime fonction / responsabilité (FCFA)</label>
                      <input
                        type="number"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.responsibilityAllowanceFcfa ?? 0}
                        onChange={(e) => setEditDraft((p) => ({ ...p, responsibilityAllowanceFcfa: Number(e.target.value) }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Mode de règlement</label>
                      <select
                        disabled={!data?.canViewCompensation}
                        value={editDraft.paymentMethod || 'VIREMENT'}
                        onChange={(e) =>
                          setEditDraft((p) => ({ ...p, paymentMethod: e.target.value as EmployeePaymentMethod }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                      >
                        {(Object.keys(PAYMENT_METHOD_LABEL) as EmployeePaymentMethod[]).map((pm) => (
                          <option key={pm} value={pm}>
                            {PAYMENT_METHOD_LABEL[pm]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">RIB Bancaire / Compte Mobile Money</label>
                      <input
                        type="text"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.bankOrWalletRef || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, bankOrWalletRef: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">N° Affiliation IPRES</label>
                      <input
                        type="text"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.ipresNumber || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, ipresNumber: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">N° Caisse de Sécurité Sociale (CSS)</label>
                      <input
                        type="text"
                        disabled={!data?.canViewCompensation}
                        value={editDraft.cssNumber || ''}
                        onChange={(e) => setEditDraft((p) => ({ ...p, cssNumber: e.target.value }))}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {data?.canViewCompensation && (
                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={savingDossier}
                        className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold"
                      >
                        {savingDossier ? 'Enregistrement...' : 'Sauvegarder paie & social'}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* SUB-TAB 4: ONBOARDING / OFFBOARDING CHECKLIST */}
              {dossierTab === 'checklist' && (
                <div className="space-y-5">
                  {data?.canManage && (
                    <form
                      onSubmit={(e) => void addChecklistTask(selectedEmployee.userId, e)}
                      className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs"
                    >
                      <input
                        type="text"
                        required
                        value={newTaskLabel}
                        onChange={(e) => setNewTaskLabel(e.target.value)}
                        placeholder="Ajouter une tâche d’intégration ou de sortie..."
                        className="sm:col-span-5 min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      />
                      <select
                        value={newTaskPhase}
                        onChange={(e) => setNewTaskPhase(e.target.value as EmployeeChecklistPhase)}
                        className="sm:col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      >
                        <option value="ONBOARDING">Onboarding</option>
                        <option value="OFFBOARDING">Offboarding</option>
                      </select>
                      <select
                        value={newTaskOwner}
                        onChange={(e) => setNewTaskOwner(e.target.value as EmployeeChecklistOwner)}
                        className="sm:col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      >
                        <option value="RH">RH</option>
                        <option value="IT">IT</option>
                        <option value="MANAGER">Manager</option>
                        <option value="SECURITE">Sécurité</option>
                        <option value="FINANCE">Finance</option>
                      </select>
                      <input
                        type="date"
                        value={newTaskDue}
                        onChange={(e) => setNewTaskDue(e.target.value)}
                        className="sm:col-span-2 min-h-[38px] px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono tabular-nums"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        +
                      </button>
                    </form>
                  )}

                  <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl">
                    {selectedEmployee.checklist.map((item) => {
                      const canToggle = data?.canManage || selectedEmployee.userId === session.userId;
                      return (
                        <label
                          key={item.id}
                          className={`p-3.5 flex items-start gap-3 text-xs sm:text-sm ${
                            canToggle ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/40' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={item.completed}
                            disabled={!canToggle}
                            onChange={(e) =>
                              void toggleChecklistItem(selectedEmployee.userId, item.id, e.target.checked)
                            }
                            className="mt-1 rounded border-gray-300 text-blue-600"
                          />
                          <div className="flex-1">
                            <div className={item.completed ? 'line-through text-gray-400' : 'font-medium text-gray-900 dark:text-gray-100'}>
                              {item.label}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-gray-500 dark:text-gray-400">
                              {item.phase} · Équipe {item.ownerTeam} · Échéance {item.dueDate}
                              {item.completedAt ? ` · Validé le ${item.completedAt}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SUB-TAB 5: DOCUMENTS ADMIN */}
              {dossierTab === 'documents' && (
                <div className="space-y-5">
                  {/* CURRICULUM VITAE (CV) DEDICATED UPLOAD CARD */}
                  <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-950/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                            Curriculum Vitae (CV)
                          </h4>
                          {selectedEmployee.cv ? (
                            <p className="text-xs font-mono tabular-nums text-gray-600 dark:text-gray-400 truncate">
                              {selectedEmployee.cv.fileName} · {selectedEmployee.cv.sizeKb} Ko · Déposé le{' '}
                              {selectedEmployee.cv.uploadedAt} par {selectedEmployee.cv.uploadedByName}
                            </p>
                          ) : (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              Aucun CV importé · PDF, Word (.doc, .docx, .odt) ou Image ≤ 8 Mo
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {selectedEmployee.cv && (
                          <>
                            {isPreviewableCvMime(selectedEmployee.cv.mimeType) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePreviewEmployeeCv(
                                    selectedEmployee.name,
                                    selectedEmployee.userId,
                                    selectedEmployee.cv!.fileName,
                                    selectedEmployee.cv!.mimeType,
                                  )
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Aperçu</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadEmployeeCv(
                                  selectedEmployee.userId,
                                  selectedEmployee.cv?.fileName,
                                )
                              }
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-semibold hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Télécharger</span>
                            </button>
                          </>
                        )}

                        {(data?.canManage || selectedEmployee.userId === session.userId) && (
                          <>
                            <label
                              className={`min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                uploadingCv ? 'opacity-60 pointer-events-none' : ''
                              }`}
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {uploadingCv
                                  ? 'Envoi...'
                                  : selectedEmployee.cv
                                    ? 'Remplacer le CV'
                                    : 'Téléverser le CV'}
                              </span>
                              <input
                                type="file"
                                accept={CV_FILE_INPUT_ACCEPT}
                                disabled={uploadingCv}
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  void handleUploadEmployeeCv(selectedEmployee.userId, f);
                                }}
                              />
                            </label>
                            {selectedEmployee.cv && (
                              <button
                                type="button"
                                disabled={uploadingCv}
                                onClick={() => void handleDeleteEmployeeCv(selectedEmployee.userId)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold inline-flex items-center gap-1"
                                title="Supprimer le CV"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {(data?.canManage || selectedEmployee.userId === session.userId) && (
                    <form
                      onSubmit={(e) => void addDocument(selectedEmployee.userId, e)}
                      className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs"
                    >
                      <input
                        type="text"
                        required
                        value={newDocTitle}
                        onChange={(e) => setNewDocTitle(e.target.value)}
                        placeholder="Intitulé de la pièce (ex. Attestation de résidence)"
                        className="sm:col-span-5 min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      />
                      <select
                        value={newDocCategory}
                        onChange={(e) => setNewDocCategory(e.target.value as EmployeeDocumentCategory)}
                        className="sm:col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      >
                        <option value="IDENTITE">Identité</option>
                        <option value="CONTRAT">Contrat</option>
                        <option value="PAIE_FISCAL">Paie / RIB</option>
                        <option value="MEDICAL">Médical</option>
                        <option value="DIPLOME">Diplôme</option>
                        <option value="CV">CV</option>
                        <option value="AUTRE">Autre</option>
                      </select>
                      <input
                        type="text"
                        value={newDocRef}
                        onChange={(e) => setNewDocRef(e.target.value)}
                        placeholder="Référence"
                        className="sm:col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
                      />
                      <input
                        type="date"
                        value={newDocExpiry}
                        onChange={(e) => setNewDocExpiry(e.target.value)}
                        className="sm:col-span-2 min-h-[38px] px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono tabular-nums"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        +
                      </button>
                    </form>
                  )}

                  <div className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl">
                    {selectedEmployee.documents.map((doc) => {
                      const dMeta = DOC_STATUS_META[doc.status];
                      return (
                        <div key={doc.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-gray-900 dark:text-gray-100">
                              {doc.title} {doc.required ? '· Obligatoire' : ''}
                            </div>
                            <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                              {doc.category}
                              {doc.fileName ? ` · ${doc.fileName}` : ''}
                              {doc.uploadedAt ? ` · Déposé le ${doc.uploadedAt}` : ''}
                              {doc.expiryDate ? ` · Expire le ${doc.expiryDate}` : ''}
                              {doc.reference ? ` · Réf ${doc.reference}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {doc.category === 'CV' && doc.hasFileContent && selectedEmployee.cv && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDownloadEmployeeCv(
                                    selectedEmployee.userId,
                                    selectedEmployee.cv?.fileName,
                                  )
                                }
                                className="min-h-[32px] px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Télécharger</span>
                              </button>
                            )}
                            <span className={dMeta.cls}>{dMeta.label}</span>
                            {data?.canManage && (
                              <select
                                value={doc.status}
                                onChange={(e) =>
                                  void updateDocumentStatus(
                                    selectedEmployee.userId,
                                    doc.id,
                                    e.target.value as EmployeeDocumentStatus,
                                  )
                                }
                                className="min-h-[32px] px-2 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs"
                              >
                                <option value="VALIDE">Validée</option>
                                <option value="EN_ATTENTE">En attente</option>
                                <option value="MANQUANT">Manquante</option>
                                <option value="EXPIRE">Expirée</option>
                              </select>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SUB-TAB 6: PERFORMANCE REVIEWS */}
              {dossierTab === 'reviews' && (
                <div className="space-y-5">
                  {data?.canManage && (
                    <form
                      onSubmit={(e) => void addPerformanceReview(selectedEmployee.userId, e)}
                      className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 space-y-3 text-xs"
                    >
                      <h4 className="font-semibold text-gray-900 dark:text-gray-100">
                        Enregistrer un entretien annuel ou bilan de performance
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={revPeriod}
                          onChange={(e) => setRevPeriod(e.target.value)}
                          placeholder="Période (ex. Annuel 2026)"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                        />
                        <select
                          value={revScore}
                          onChange={(e) => setRevScore(e.target.value)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono tabular-nums"
                        >
                          <option value="5">5.0 / 5 — Exceptionnel</option>
                          <option value="4.5">4.5 / 5 — Dépasse les attentes</option>
                          <option value="4">4.0 / 5 — Très satisfaisant</option>
                          <option value="3.5">3.5 / 5 — Conforme</option>
                          <option value="3">3.0 / 5 — À consolider</option>
                        </select>
                        <input
                          type="text"
                          value={revTraining}
                          onChange={(e) => setRevTraining(e.target.value)}
                          placeholder="Formation recommandée (optionnel)"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <textarea
                          rows={2}
                          required
                          value={revStrengths}
                          onChange={(e) => setRevStrengths(e.target.value)}
                          placeholder="Points forts observés..."
                          className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                        />
                        <textarea
                          rows={2}
                          value={revImprovements}
                          onChange={(e) => setRevImprovements(e.target.value)}
                          placeholder="Axes d’amélioration..."
                          className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                        />
                        <textarea
                          rows={2}
                          value={revObjectives}
                          onChange={(e) => setRevObjectives(e.target.value)}
                          placeholder="Objectifs période suivante..."
                          className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                        >
                          Enregistrer l’évaluation
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedEmployee.reviews.length === 0 ? (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Aucune évaluation enregistrée pour ce collaborateur.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {selectedEmployee.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-gray-900 dark:text-gray-100">
                              {rev.periodLabel}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              {rev.overallScore.toFixed(1)} / 5
                            </span>
                          </div>
                          <div className="text-gray-500 dark:text-gray-400 font-mono tabular-nums">
                            Évalué le {rev.reviewDate} par {rev.reviewerName}
                          </div>
                          <p className="text-gray-800 dark:text-gray-200">
                            <span className="font-semibold">Points forts :</span> {rev.strengths}
                          </p>
                          <p className="text-gray-700 dark:text-gray-300">
                            <span className="font-semibold">Axes d’amélioration :</span> {rev.improvements}
                          </p>
                          <p className="text-gray-700 dark:text-gray-300">
                            <span className="font-semibold">Objectifs :</span> {rev.objectivesNext}
                          </p>
                          {rev.recommendedTraining && (
                            <p className="text-blue-700 dark:text-blue-300 font-medium">
                              Formation recommandée : {rev.recommendedTraining}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: MOUVEMENT DE CARRIÈRE / CONTRAT                              */}
      {/* =================================================================== */}
      {careerModalEmp && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleRecordCareerEvent(careerModalEmp.userId, e)}
            className="w-full max-w-lg rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Mouvement collaborateur · {careerModalEmp.name}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {careerModalEmp.matricule} · {careerModalEmp.jobTitle} ({careerModalEmp.contractType})
                </p>
              </div>
              <button type="button" onClick={() => setCareerModalEmp(null)} aria-label="Fermer">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Type de mouvement</label>
                <select
                  value={careerKind}
                  onChange={(e) => setCareerKind(e.target.value as EmployeeCareerEventKind)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  {(Object.keys(CAREER_KIND_LABEL) as EmployeeCareerEventKind[]).map((k) => (
                    <option key={k} value={k}>
                      {CAREER_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Date d’effet</label>
                <input
                  type="date"
                  required
                  value={careerDate}
                  onChange={(e) => setCareerDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Intitulé officiel</label>
                <input
                  type="text"
                  required
                  value={careerTitle}
                  onChange={(e) => setCareerTitle(e.target.value)}
                  placeholder="Ex. Titularisation CDI ou Renouvellement 12 mois"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>

              {(careerKind === 'PROMOTION' || careerKind === 'MUTATION' || careerKind === 'TITULARISATION') && (
                <>
                  <div>
                    <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Nouveau poste (optionnel)</label>
                    <input
                      type="text"
                      value={careerNewJob}
                      onChange={(e) => setCareerNewJob(e.target.value)}
                      placeholder={careerModalEmp.jobTitle}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Nouveau contrat</label>
                    <select
                      value={careerNewContract}
                      onChange={(e) => setCareerNewContract(e.target.value as 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                    >
                      <option value="CDI">CDI</option>
                      <option value="CDD">CDD</option>
                      <option value="STAGE">Stage</option>
                    </select>
                  </div>
                </>
              )}

              {careerKind === 'RENOUVELLEMENT_CDD' && (
                <div className="sm:col-span-2">
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Nouvelle date de fin CDD</label>
                  <input
                    type="date"
                    required
                    value={careerNewEndDate}
                    onChange={(e) => setCareerNewEndDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                  />
                </div>
              )}

              {careerKind !== 'DEPART' && data?.canViewCompensation && (
                <div className="sm:col-span-2">
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Revalorisation mensuelle brute (FCFA, optionnel)</label>
                  <input
                    type="number"
                    value={careerSalaryDelta}
                    onChange={(e) => setCareerSalaryDelta(e.target.value)}
                    placeholder="Ex. 75000"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Observations RH</label>
                <textarea
                  rows={2}
                  value={careerDetails}
                  onChange={(e) => setCareerDetails(e.target.value)}
                  placeholder="Précisez les motifs, conditions d’avenant ou modalités de passation..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCareerModalEmp(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Valider mouvement
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: NOUVEL EMPLOYÉ                                               */}
      {/* =================================================================== */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <form
            onSubmit={(e) => void handleCreateEmployee(e)}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  Recruter / Ajouter un employé
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Crée le dossier SIRH complet, initialise les congés et génère la checklist d’intégration.
                </p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Fermer">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-1.5">
              <CompactImageUploader
                variant="avatar"
                label="Photo de profil du collaborateur (optionnel)"
                currentUrl={newEmp.avatarUrl || undefined}
                name={newEmp.name || 'Nouvel Employé'}
                onUpload={(dataUrl) => setNewEmp((p) => ({ ...p, avatarUrl: dataUrl }))}
                onRemove={() => setNewEmp((p) => ({ ...p, avatarUrl: '' }))}
                onError={(msg) => setError(msg)}
              />
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                PNG, JPG ou WebP ≤ 5 Mo
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                    Curriculum Vitae (CV) (optionnel)
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-gray-500 dark:text-gray-400 truncate">
                    {newEmpCv
                      ? `${newEmpCv.fileName} · ${newEmpCv.sizeKb} Ko`
                      : 'PDF, DOC, DOCX, ODT ou Image ≤ 8 Mo'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label className="min-h-[34px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{newEmpCv ? 'Changer' : 'Importer CV'}</span>
                  <input
                    type="file"
                    accept={CV_FILE_INPUT_ACCEPT}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleSelectNewEmpCv(f);
                    }}
                  />
                </label>
                {newEmpCv && (
                  <button
                    type="button"
                    onClick={() => setNewEmpCv(null)}
                    className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 font-semibold"
                  >
                    Retirer
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Nom complet *</label>
                <input
                  type="text"
                  required
                  value={newEmp.name}
                  onChange={(e) => setNewEmp((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ex. Khadija Diop"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">E-mail professionnel *</label>
                <input
                  type="email"
                  required
                  value={newEmp.email}
                  onChange={(e) => setNewEmp((p) => ({ ...p, email: e.target.value }))}
                  placeholder="khadija.diop@entreprise.sn"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Téléphone</label>
                <input
                  type="text"
                  value={newEmp.phone}
                  onChange={(e) => setNewEmp((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Intitulé du poste *</label>
                <input
                  type="text"
                  required
                  value={newEmp.jobTitle}
                  onChange={(e) => setNewEmp((p) => ({ ...p, jobTitle: e.target.value }))}
                  placeholder="Ex. Chargée de Communication B2B"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Direction / Département</label>
                <input
                  type="text"
                  value={newEmp.department}
                  onChange={(e) => setNewEmp((p) => ({ ...p, department: e.target.value }))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Site d’affectation</label>
                <select
                  value={newEmp.site}
                  onChange={(e) => setNewEmp((p) => ({ ...p, site: e.target.value }))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="Dakar Plateau">Dakar Plateau</option>
                  <option value="Diamniadio">Diamniadio</option>
                  <option value="Thiès">Thiès</option>
                  <option value="Saint-Louis">Saint-Louis</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Type de contrat</label>
                <select
                  value={newEmp.contractType}
                  onChange={(e) =>
                    setNewEmp((p) => ({
                      ...p,
                      contractType: e.target.value as 'CDI' | 'CDD' | 'STAGE' | 'PRESTATAIRE' | 'BENEVOLE' | 'CONSULTANT',
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="CDI">CDI</option>
                  <option value="CDD">CDD</option>
                  <option value="STAGE">Stage</option>
                  <option value="PRESTATAIRE">Prestataire</option>
                  <option value="BENEVOLE">Bénévole</option>
                  <option value="CONSULTANT">Consultant</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Date d’embauche</label>
                <input
                  type="date"
                  value={newEmp.hireDate}
                  onChange={(e) => setNewEmp((p) => ({ ...p, hireDate: e.target.value }))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                />
              </div>
              {ngoProjects.length > 0 && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Échéance contrat</label>
                    <input
                      type="date"
                      value={newEmp.contractEndDate}
                      onChange={(e) => setNewEmp((p) => ({ ...p, contractEndDate: e.target.value }))}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Projet ONG rattaché</label>
                    <select
                      value={newEmp.linkedProjectId}
                      onChange={(e) => setNewEmp((p) => ({ ...p, linkedProjectId: e.target.value }))}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                    >
                      <option value="">Aucun</option>
                      {ngoProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} (fin {p.endDate})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Réf. avenant financement</label>
                    <input
                      type="text"
                      value={newEmp.fundingAmendmentRef}
                      onChange={(e) => setNewEmp((p) => ({ ...p, fundingAmendmentRef: e.target.value }))}
                      placeholder="Requis si échéance > fin projet"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                    />
                  </div>
                </>
              )}
              {data?.canViewCompensation && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Salaire de base (FCFA)</label>
                  <input
                    type="number"
                    value={newEmp.baseSalaryFcfa}
                    onChange={(e) => setNewEmp((p) => ({ ...p, baseSalaryFcfa: e.target.value }))}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Mode de paiement</label>
                <select
                  value={newEmp.paymentMethod}
                  onChange={(e) =>
                    setNewEmp((p) => ({ ...p, paymentMethod: e.target.value as EmployeePaymentMethod }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                >
                  <option value="VIREMENT">Virement bancaire</option>
                  <option value="WAVE">Wave Business</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                  <option value="CHEQUE">Chèque</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Compétences (séparées par des virgules)
                </label>
                <input
                  type="text"
                  value={newEmp.skillsText}
                  onChange={(e) => setNewEmp((p) => ({ ...p, skillsText: e.target.value }))}
                  placeholder="Ex. Communication, Gestion de projet, Excel"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
                />
              </div>

              {session.space === 'intranet' && ['OWNER', 'DIRECTION'].includes(session.role) && (
                <div className="sm:col-span-2 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-gray-900 dark:text-gray-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newEmp.createIntranetAccount}
                      onChange={(e) => setNewEmp((p) => ({ ...p, createIntranetAccount: e.target.checked }))}
                      className="rounded border-gray-300 text-blue-600"
                    />
                    <span>Créer automatiquement son accès au Bureau Numérique (Intranet)</span>
                  </label>
                  {newEmp.createIntranetAccount && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                      <select
                        value={newEmp.intranetRole}
                        onChange={(e) =>
                          setNewEmp((p) => ({
                            ...p,
                            intranetRole: e.target.value as 'DIRECTION' | 'MANAGER' | 'EMPLOYEE',
                          }))
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                      >
                        <option value="EMPLOYEE">Rôle Collaborateur</option>
                        <option value="MANAGER">Rôle Manager d’équipe</option>
                        <option value="DIRECTION">Rôle Direction</option>
                      </select>
                      <input
                        type="text"
                        value={newEmp.initialPassword}
                        onChange={(e) => setNewEmp((p) => ({ ...p, initialPassword: e.target.value }))}
                        placeholder="Mot de passe initial"
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setNewEmpCv(null);
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold"
              >
                {creating ? 'Création...' : 'Créer le dossier employé'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: APERÇU CV EMPLOYÉ                                            */}
      {/* =================================================================== */}
      {cvPreview && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                  CV — {cvPreview.employeeName}
                </h3>
                <p className="text-xs font-mono text-gray-500 dark:text-gray-400 truncate">
                  {cvPreview.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={cvPreview.objectUrl}
                  download={cvPreview.fileName}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </a>
                <button
                  type="button"
                  onClick={closeCvPreview}
                  aria-label="Fermer l’aperçu"
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-gray-100 dark:bg-gray-950 flex-1 flex items-center justify-center">
              {cvPreview.mimeType === 'application/pdf' ? (
                <iframe
                  src={cvPreview.objectUrl}
                  title={`CV ${cvPreview.fileName}`}
                  className="w-full h-[72vh] rounded-lg border border-gray-200 dark:border-gray-800 bg-white"
                />
              ) : (
                <img
                  src={cvPreview.objectUrl}
                  alt={`CV ${cvPreview.employeeName}`}
                  className="max-h-[72vh] w-auto object-contain rounded-lg border border-gray-200 dark:border-gray-800"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
