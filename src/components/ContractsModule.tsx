import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSignature,
  Layers,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import { resolveActiveIssuerProfile } from '../lib/commercialDocumentPdf';
import { exportContractPdf, generateContractPdfBase64 } from '../lib/reportPdfExport';
import type { AuthSessionSummary } from './LoginScreen';
import { SignatureApiModal, type SignatureRecipientDraft } from './SignatureApiModal';
import type {
  ContractClause,
  ContractOverviewPayload,
  ContractParty,
  ContractRecord,
  ContractRenewalMode,
  ContractStatus,
  ContractTemplate,
  ContractType,
  OrganizationOption,
} from '../types';

interface Props {
  session: AuthSessionSummary;
  organization?: OrganizationOption;
}

type ContractTab = 'list' | 'editor' | 'templates';

const CONTRACT_TYPE_META: Record<ContractType, { label: string; shortLabel: string }> = {
  PRESTATION_SERVICE: { label: 'Prestation de services', shortLabel: 'Prestation' },
  TRAVAIL_CDI: { label: 'Contrat de travail (CDI)', shortLabel: 'Travail CDI' },
  TRAVAIL_CDD: { label: 'Contrat de travail (CDD)', shortLabel: 'Travail CDD' },
  PARTENARIAT: { label: 'Convention de partenariat', shortLabel: 'Partenariat' },
  NDA_CONFIDENTIALITE: { label: 'Accord de confidentialité (NDA)', shortLabel: 'NDA' },
  SOUS_TRAITANCE: { label: 'Contrat de sous-traitance', shortLabel: 'Sous-traitance' },
};

const CONTRACT_STATUS_META: Record<
  ContractStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  BROUILLON: {
    label: 'Brouillon',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  EN_VALIDATION: {
    label: 'En validation',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  SIGNE: {
    label: 'Signé',
    dotClass: 'bg-blue-500',
    textClass: 'text-blue-700 dark:text-blue-300',
  },
  ACTIF: {
    label: 'Actif',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  EXPIRE: {
    label: 'Expiré',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-500 dark:text-slate-400',
  },
  RESILIE: {
    label: 'Résilié',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
};

const RENEWAL_LABELS: Record<ContractRenewalMode, string> = {
  EXPRES: 'Renouvellement exprès (écrit)',
  TACITE: 'Reconduction tacite',
  NON_RENOUVELABLE: 'Non renouvelable',
};

interface ContractDraftState {
  editingId: string | null;
  type: ContractType;
  title: string;
  objectSummary: string;
  department: string;
  parties: ContractParty[];
  effectiveDate: string;
  endDate: string;
  durationLabel: string;
  renewalMode: ContractRenewalMode;
  amountFcfa: string;
  currency: 'FCFA' | 'EUR' | 'USD';
  paymentTerms: string;
  governingLaw: string;
  jurisdictionCity: string;
  terminationNoticeDays: number;
  preamble: string;
  clauses: ContractClause[];
  specialConditions: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function createEmptyContractDraft(
  authorName: string,
  orgName?: string,
  defaultType: ContractType = 'PRESTATION_SERVICE',
): ContractDraftState {
  const today = getTodayIso();
  const issuer = resolveActiveIssuerProfile();
  const effectiveEntityName = issuer.isWhiteLabel
    ? issuer.raisonSociale || issuer.nomCommercial
    : orgName || issuer.raisonSociale;
  const rccmNineaLine = [issuer.rccm, issuer.ninea ? `NINEA ${issuer.ninea}` : ''].filter(Boolean).join(' · ');
  return {
    editingId: null,
    type: defaultType,
    title: '',
    objectSummary: '',
    department: 'Direction Générale',
    parties: [
      {
        id: `ctrp-${Date.now()}-1`,
        role: 'PREMIERE_PARTIE',
        entityName: effectiveEntityName,
        legalForm: issuer.formeJuridique || 'SASU',
        rccmNinea: rccmNineaLine,
        representativeName: authorName || 'Direction Générale',
        representativeTitle: 'Représentant habilité',
        address: [issuer.siegeSocial, issuer.cityCountry].filter(Boolean).join(', ') || 'Dakar, Sénégal',
        email: issuer.email || '',
        phone: issuer.telephone || '',
      },
      {
        id: `ctrp-${Date.now()}-2`,
        role: 'DEUXIEME_PARTIE',
        entityName: '',
        legalForm: 'SARL',
        rccmNinea: '',
        representativeName: '',
        representativeTitle: '',
        address: 'Dakar, Sénégal',
        email: '',
        phone: '',
      },
    ],
    effectiveDate: today,
    endDate: '',
    durationLabel: '12 mois renouvelable',
    renewalMode: 'EXPRES',
    amountFcfa: '',
    currency: 'FCFA',
    paymentTerms: '50 % à la signature · 50 % à la livraison ou selon échéancier convenu.',
    governingLaw: 'Droit sénégalais & Actes Uniformes OHADA',
    jurisdictionCity: 'Tribunal de Commerce Hors Classe de Dakar',
    terminationNoticeDays: 30,
    preamble: '',
    clauses: [
      {
        id: `ctrc-${Date.now()}-1`,
        articleNumber: 'Article 1',
        title: 'Objet du contrat',
        mandatory: true,
        body: '',
      },
    ],
    specialConditions: '',
  };
}

function computeDraftMetrics(d: ContractDraftState): { pct: number; words: number } {
  const p1 = d.parties[0];
  const p2 = d.parties[1];
  const checks = [
    Boolean(d.title.trim()),
    Boolean(d.objectSummary.trim().length >= 10),
    Boolean(p1?.entityName.trim() && p1?.representativeName.trim()),
    Boolean(p2?.entityName.trim() && p2?.representativeName.trim()),
    Boolean(d.effectiveDate.trim()),
    Boolean(d.paymentTerms.trim().length >= 5),
    Boolean(d.preamble.trim().length >= 15),
    d.clauses.length >= 2 && d.clauses.every((c) => c.title.trim() && c.body.trim()),
  ];
  const pct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const full = [
    d.title,
    d.objectSummary,
    d.preamble,
    d.paymentTerms,
    ...d.clauses.flatMap((c) => [c.articleNumber, c.title, c.body]),
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  const words = full ? full.split(/\s+/).filter(Boolean).length : 0;
  return { pct, words };
}

export const ContractsModule: React.FC<Props> = ({ session, organization }) => {
  const [data, setData] = useState<ContractOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ContractTab>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ContractType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ContractStatus>('ALL');

  const [previewContract, setPreviewContract] = useState<ContractRecord | null>(null);
  const [signatureContractTarget, setSignatureContractTarget] = useState<ContractRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedDirectoryContactId, setSelectedDirectoryContactId] = useState('');

  const issuer = resolveActiveIssuerProfile();
  const orgName = issuer.isWhiteLabel
    ? issuer.nomCommercial
    : organization?.name || session.organizationName || issuer.nomCommercial;
  const [draft, setDraft] = useState<ContractDraftState>(() =>
    createEmptyContractDraft(session.name, orgName, 'PRESTATION_SERVICE'),
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/contracts/overview', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<
        ContractOverviewPayload & { error?: string }
      >(res);
      if (isHtmlOrInvalid || !payload) {
        throw new Error('Réponse serveur invalide lors du chargement des contrats.');
      }
      if (!res.ok) {
        throw new Error(payload.error || 'Chargement du registre des contrats impossible.');
      }
      setData(payload);
      setPreviewContract((prev) =>
        prev ? payload.records.find((r) => r.id === prev.id) || null : null,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [session.space]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const templates = data?.templates || [];
  const directoryContacts = data?.directoryContacts || [];
  const canValidate = Boolean(data?.canValidate);
  const draftMetrics = useMemo(() => computeDraftMetrics(draft), [draft]);

  const filteredRecords = useMemo(() => {
    const records = data?.records || [];
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.objectSummary.toLowerCase().includes(q) ||
        r.parties.some(
          (p) =>
            p.entityName.toLowerCase().includes(q) ||
            p.representativeName.toLowerCase().includes(q),
        )
      );
    });
  }, [data?.records, searchQuery, typeFilter, statusFilter]);

  function handleStartNewContract(type: ContractType = 'PRESTATION_SERVICE') {
    const tpl = templates.find((t) => t.type === type);
    const fresh = createEmptyContractDraft(session.name, orgName, type);
    if (tpl) {
      fresh.durationLabel = tpl.defaultDurationLabel;
      fresh.terminationNoticeDays = tpl.defaultTerminationNoticeDays;
      fresh.jurisdictionCity = tpl.defaultJurisdiction;
      fresh.governingLaw = tpl.legalBasis;
      fresh.preamble = tpl.defaultPreamble;
      fresh.clauses = tpl.defaultClauses.map((c, idx) => ({
        id: `ctrc-tpl-${Date.now()}-${idx}`,
        articleNumber: c.articleNumber,
        title: c.title,
        body: c.body,
        mandatory: c.mandatory,
      }));
    }
    setDraft(fresh);
    setActiveTab('editor');
    setError(null);
    setFeedback(null);
  }

  function applyTemplate(tpl: ContractTemplate, preservePartiesAndTitle = false) {
    setDraft((prev) => ({
      ...prev,
      editingId: preservePartiesAndTitle ? prev.editingId : null,
      type: tpl.type,
      title:
        preservePartiesAndTitle && prev.title.trim()
          ? prev.title
          : `${tpl.title} — ${getTodayIso()}`,
      durationLabel: tpl.defaultDurationLabel,
      terminationNoticeDays: tpl.defaultTerminationNoticeDays,
      jurisdictionCity: tpl.defaultJurisdiction,
      governingLaw: tpl.legalBasis,
      preamble:
        preservePartiesAndTitle && prev.preamble.trim() ? prev.preamble : tpl.defaultPreamble,
      clauses: tpl.defaultClauses.map((c, idx) => ({
        id: `ctrc-tpl-${Date.now()}-${idx}`,
        articleNumber: c.articleNumber,
        title: c.title,
        body: c.body,
        mandatory: c.mandatory,
      })),
    }));
    setActiveTab('editor');
    setFeedback(`Modèle « ${tpl.code} » appliqué dans le rédacteur.`);
  }

  function handleEditContract(contract: ContractRecord) {
    setDraft({
      editingId: contract.id,
      type: contract.type,
      title: contract.title,
      objectSummary: contract.objectSummary,
      department: contract.department,
      parties:
        contract.parties.length > 0
          ? structuredClone(contract.parties)
          : createEmptyContractDraft(session.name, orgName, contract.type).parties,
      effectiveDate: contract.effectiveDate,
      endDate: contract.endDate || '',
      durationLabel: contract.durationLabel,
      renewalMode: contract.renewalMode,
      amountFcfa:
        contract.amountFcfa !== undefined && contract.amountFcfa > 0
          ? String(contract.amountFcfa)
          : '',
      currency: contract.currency,
      paymentTerms: contract.paymentTerms,
      governingLaw: contract.governingLaw,
      jurisdictionCity: contract.jurisdictionCity,
      terminationNoticeDays: contract.terminationNoticeDays,
      preamble: contract.preamble,
      clauses:
        contract.clauses.length > 0
          ? structuredClone(contract.clauses)
          : [{ id: `ctrc-${Date.now()}`, articleNumber: 'Article 1', title: '', body: '' }],
      specialConditions: contract.specialConditions || '',
    });
    setPreviewContract(null);
    setActiveTab('editor');
    setError(null);
  }

  function applyContactToSecondParty() {
    if (!selectedDirectoryContactId) return;
    const contact = directoryContacts.find((c) => c.id === selectedDirectoryContactId);
    if (!contact) return;
    setDraft((prev) => {
      const nextParties = [...prev.parties];
      while (nextParties.length < 2) {
        nextParties.push({
          id: `ctrp-${Date.now()}-${nextParties.length + 1}`,
          role: 'DEUXIEME_PARTIE',
          entityName: '',
          representativeName: '',
        });
      }
      nextParties[1] = {
        ...nextParties[1],
        role: 'DEUXIEME_PARTIE',
        entityName: contact.organizationName,
        representativeName: contact.name,
        representativeTitle: contact.roleOrType,
        email: contact.email || nextParties[1].email,
        phone: contact.phone || nextParties[1].phone,
        address: contact.address || nextParties[1].address,
      };
      return { ...prev, parties: nextParties };
    });
    setSelectedDirectoryContactId('');
    setFeedback(`${contact.name} importé comme Deuxième Partie.`);
  }

  function updateParty(idx: number, patch: Partial<ContractParty>) {
    setDraft((prev) => ({
      ...prev,
      parties: prev.parties.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  }

  function addClause() {
    const nextNum = draft.clauses.length + 1;
    setDraft((prev) => ({
      ...prev,
      clauses: [
        ...prev.clauses,
        {
          id: `ctrc-${Date.now()}`,
          articleNumber: `Article ${nextNum}`,
          title: '',
          body: '',
        },
      ],
    }));
  }

  function moveClause(idx: number, direction: -1 | 1) {
    const target = idx + direction;
    if (target < 0 || target >= draft.clauses.length) return;
    setDraft((prev) => {
      const copy = [...prev.clauses];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return {
        ...prev,
        clauses: copy.map((c, i) => ({
          ...c,
          articleNumber: `Article ${i + 1}`,
        })),
      };
    });
  }

  function removeClause(id: string) {
    setDraft((prev) => {
      const remaining = prev.clauses.filter((c) => c.id !== id);
      return {
        ...prev,
        clauses: remaining.map((c, i) => ({
          ...c,
          articleNumber: `Article ${i + 1}`,
        })),
      };
    });
  }

  async function handleSaveContract(targetStatus: ContractStatus) {
    if (!draft.title.trim()) {
      setError('Veuillez saisir un intitulé de contrat.');
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const isUpdate = Boolean(draft.editingId);
      const url = isUpdate ? `/api/contracts/${draft.editingId}` : '/api/contracts';
      const parsedAmount = draft.amountFcfa.trim() ? Number(draft.amountFcfa) : undefined;
      const res = await fetch(url, {
        method: isUpdate ? 'PATCH' : 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          type: draft.type,
          title: draft.title.trim(),
          objectSummary: draft.objectSummary.trim(),
          department: draft.department.trim(),
          parties: draft.parties,
          effectiveDate: draft.effectiveDate,
          endDate: draft.endDate.trim() || undefined,
          durationLabel: draft.durationLabel.trim(),
          renewalMode: draft.renewalMode,
          amountFcfa: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
          currency: draft.currency,
          paymentTerms: draft.paymentTerms.trim(),
          governingLaw: draft.governingLaw.trim(),
          jurisdictionCity: draft.jurisdictionCity.trim(),
          terminationNoticeDays: draft.terminationNoticeDays,
          preamble: draft.preamble.trim(),
          clauses: draft.clauses,
          specialConditions: draft.specialConditions.trim() || undefined,
          targetStatus,
        }),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<
        (ContractOverviewPayload & { record?: ContractRecord; error?: string })
      >(res);
      if (isHtmlOrInvalid || !payload) {
        throw new Error('Réponse serveur invalide.');
      }
      if (!res.ok) {
        throw new Error(payload.error || 'Enregistrement impossible.');
      }
      setData(payload);
      setActiveTab('list');
      setFeedback(
        targetStatus === 'ACTIF' || targetStatus === 'SIGNE'
          ? `Contrat ${payload.record?.reference || ''} validé et enregistré.`
          : targetStatus === 'EN_VALIDATION'
          ? `Contrat ${payload.record?.reference || ''} soumis pour validation juridique.`
          : `Brouillon ${payload.record?.reference || ''} enregistré.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusAction(
    contractId: string,
    action: 'SUBMIT' | 'VALIDATE' | 'ACTIVATE' | 'RETURN_DRAFT' | 'TERMINATE',
  ) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/status`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ action }),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<
        (ContractOverviewPayload & { record?: ContractRecord; error?: string })
      >(res);
      if (isHtmlOrInvalid || !payload || !res.ok) {
        throw new Error(payload?.error || 'Action impossible.');
      }
      setData(payload);
      if (payload.record && previewContract?.id === payload.record.id) {
        setPreviewContract(payload.record);
      }
      const actionLabels: Record<typeof action, string> = {
        SUBMIT: 'Contrat soumis pour validation.',
        VALIDATE: 'Contrat validé et marqué signé.',
        ACTIVATE: 'Contrat activé et mis en vigueur.',
        RETURN_DRAFT: 'Contrat remis en brouillon.',
        TERMINATE: 'Contrat résilié.',
      };
      setFeedback(actionLabels[action]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateContract(contractId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/duplicate`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<
        (ContractOverviewPayload & { record?: ContractRecord; error?: string })
      >(res);
      if (isHtmlOrInvalid || !payload || !res.ok) {
        throw new Error(payload?.error || 'Duplication impossible.');
      }
      setData(payload);
      setFeedback(`Contrat dupliqué (${payload.record?.reference || ''}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteContract(contractId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${encodeURIComponent(contractId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<
        (ContractOverviewPayload & { error?: string })
      >(res);
      if (isHtmlOrInvalid || !payload || !res.ok) {
        throw new Error(payload?.error || 'Suppression impossible.');
      }
      setData(payload);
      setConfirmDeleteId(null);
      if (previewContract?.id === contractId) setPreviewContract(null);
      setFeedback('Contrat supprimé du registre.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportDraftPdf() {
    const tempContract: ContractRecord = {
      id: draft.editingId || 'draft',
      reference: draft.editingId
        ? data?.records.find((r) => r.id === draft.editingId)?.reference || 'CTR-BROUILLON'
        : 'CTR-BROUILLON',
      type: draft.type,
      status: 'BROUILLON',
      title: draft.title.trim() || 'Projet de contrat',
      objectSummary: draft.objectSummary.trim(),
      organizationId: session.organizationId || '',
      department: draft.department.trim() || 'Direction Générale',
      authorUserId: session.userId,
      authorName: session.name,
      parties: draft.parties,
      effectiveDate: draft.effectiveDate,
      endDate: draft.endDate.trim() || undefined,
      durationLabel: draft.durationLabel,
      renewalMode: draft.renewalMode,
      amountFcfa: draft.amountFcfa ? Number(draft.amountFcfa) : undefined,
      currency: draft.currency,
      paymentTerms: draft.paymentTerms,
      governingLaw: draft.governingLaw,
      jurisdictionCity: draft.jurisdictionCity,
      terminationNoticeDays: draft.terminationNoticeDays,
      preamble: draft.preamble,
      clauses: draft.clauses,
      specialConditions: draft.specialConditions || undefined,
      completenessPct: draftMetrics.pct,
      wordCount: draftMetrics.words,
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const file = exportContractPdf(tempContract, orgName);
    setFeedback(`PDF généré : ${file}`);
  }

  const stats = data?.stats || {
    total: 0,
    drafts: 0,
    inReview: 0,
    activeOrSigned: 0,
    expiringSoon: 0,
    totalValueFcfa: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Rédacteur de Contrats &amp; Conventions
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Modèles juridiques OHADA &amp; Droit sénégalais, gestion des clauses, export PDF officiel et signature électronique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleStartNewContract('PRESTATION_SERVICE')}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Nouveau contrat
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            Modèles ({templates.length})
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Contrats enregistrés</span>
            <Scale className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.drafts} brouillon(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>En validation</span>
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.inReview}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Attente revue juridique
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Actifs &amp; Signés</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.activeOrSigned}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.expiringSoon} échéance(s) à 30 j
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Engagements actifs</span>
            <FileSignature className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums font-mono text-slate-900 dark:text-slate-100 truncate">
            {stats.totalValueFcfa.toLocaleString('fr-FR')}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">FCFA engagés</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'list'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Registre des contrats ({data?.records.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'editor'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {draft.editingId ? 'Édition du contrat' : 'Rédacteur de contrat'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            activeTab === 'templates'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Modèles juridiques ({templates.length})
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} aria-label="Fermer" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Fermer" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: REGISTRE */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par référence, intitulé, cocontractant..."
                className="w-full min-h-[38px] pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ContractType)}
                className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">Tous types de contrats</option>
                {(Object.keys(CONTRACT_TYPE_META) as ContractType[]).map((t) => (
                  <option key={t} value={t}>
                    {CONTRACT_TYPE_META[t].label}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ContractStatus)}
                className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">Tous les statuts</option>
                {(Object.keys(CONTRACT_STATUS_META) as ContractStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {CONTRACT_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && !data ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
              Chargement du registre des contrats...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Aucun contrat ne correspond à votre sélection.
              </p>
              <button
                type="button"
                onClick={() => handleStartNewContract('PRESTATION_SERVICE')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Rédiger un premier contrat
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRecords.map((contract) => {
                const statusMeta = CONTRACT_STATUS_META[contract.status];
                const typeMeta = CONTRACT_TYPE_META[contract.type];
                const p2 = contract.parties[1] || contract.parties[0];
                const canEditThis =
                  contract.status !== 'RESILIE' &&
                  contract.status !== 'EXPIRE' &&
                  (contract.authorUserId === session.userId || canValidate);
                const canDeleteThis =
                  (contract.authorUserId === session.userId ||
                    data?.actorRoleGroup === 'DIRECTION') &&
                  ((contract.status !== 'ACTIF' && contract.status !== 'SIGNE') ||
                    data?.actorRoleGroup === 'DIRECTION');

                return (
                  <div
                    key={contract.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {contract.reference}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className="font-medium text-blue-700 dark:text-blue-400">
                            {typeMeta.shortLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${statusMeta.textClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {statusMeta.label}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            Complétude {contract.completenessPct}%
                          </span>
                        </div>

                        <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                          {contract.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            Cocontractant :{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {p2?.entityName || 'À définir'}
                            </span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Effet : {contract.effectiveDate}
                            {contract.endDate ? ` -> ${contract.endDate}` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{contract.clauses.length} article(s)</span>
                          {contract.amountFcfa !== undefined && contract.amountFcfa > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                                {contract.amountFcfa.toLocaleString('fr-FR')} {contract.currency}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewContract(contract)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> Aperçu
                        </button>

                        {canEditThis && (
                          <button
                            type="button"
                            onClick={() => handleEditContract(contract)}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {contract.status === 'BROUILLON' ? 'Continuer' : 'Modifier'}
                          </button>
                        )}

                        {contract.status === 'BROUILLON' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleStatusAction(contract.id, 'SUBMIT')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" /> Soumettre
                          </button>
                        )}

                        {canValidate && contract.status === 'EN_VALIDATION' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleStatusAction(contract.id, 'ACTIVATE')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" /> Valider &amp; Activer
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            const file = exportContractPdf(contract, orgName);
                            setFeedback(`PDF généré : ${file}`);
                          }}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => setSignatureContractTarget(contract)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <FileSignature className="w-3.5 h-3.5" /> SignatureAPI
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDuplicateContract(contract.id)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                        >
                          <Copy className="w-3.5 h-3.5" /> Dupliquer
                        </button>

                        {canDeleteThis &&
                          (confirmDeleteId === contract.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleDeleteContract(contract.id)}
                                className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
                              >
                                Confirmer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[34px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                              >
                                Annuler
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(contract.id)}
                              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Supprimer
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RÉDACTEUR DE CONTRAT */}
      {activeTab === 'editor' && (
        <div className="space-y-5">
          {/* Completeness bar & Template Switch */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>Complétude juridique du projet :</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {draftMetrics.pct}%
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  {draftMetrics.words} mots · {draft.clauses.length} article(s)
                </span>
              </div>
              <div className="w-full md:w-80 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${draftMetrics.pct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Modèle :</span>
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl, true)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition whitespace-nowrap ${
                    draft.type === tpl.type
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tpl.code}
                </button>
              ))}
            </div>
          </div>

          {/* 1. Identification & Objet */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              01. Identification &amp; Objet du contrat
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nature du contrat
                </label>
                <select
                  value={draft.type}
                  onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value as ContractType }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(CONTRACT_TYPE_META) as ContractType[]).map((t) => (
                    <option key={t} value={t}>
                      {CONTRACT_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Intitulé officiel du contrat *
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex : Contrat de Prestation de Services — Sommet Économique CICAD"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Pôle / Département émetteur
                </label>
                <input
                  type="text"
                  value={draft.department}
                  onChange={(e) => setDraft((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Objet synthétique
                </label>
                <input
                  type="text"
                  value={draft.objectSummary}
                  onChange={(e) => setDraft((p) => ({ ...p, objectSummary: e.target.value }))}
                  placeholder="Résumé en une phrase de la mission, du poste ou de la coopération"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* 2. Parties contractantes */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                02. Parties contractantes (Entre les soussignés)
              </h3>

              {directoryContacts.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={selectedDirectoryContactId}
                    onChange={(e) => setSelectedDirectoryContactId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 max-w-[260px]"
                  >
                    <option value="">Importer cocontractant (CRM / Annuaire)…</option>
                    {directoryContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.source}] {c.name} — {c.roleOrType}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={applyContactToSecondParty}
                    disabled={!selectedDirectoryContactId}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Pré-remplir Partie 2
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {draft.parties.map((party, idx) => (
                <div
                  key={party.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {idx === 0
                      ? 'Première Partie (Entité émettrice / Employeur)'
                      : 'Deuxième Partie (Client / Salarié / Partenaire)'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={party.entityName}
                      onChange={(e) => updateParty(idx, { entityName: e.target.value })}
                      placeholder="Raison sociale ou Nom complet *"
                      className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.legalForm || ''}
                      onChange={(e) => updateParty(idx, { legalForm: e.target.value })}
                      placeholder="Forme / Statut (SASU, SARL, Salarié)"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.rccmNinea || ''}
                      onChange={(e) => updateParty(idx, { rccmNinea: e.target.value })}
                      placeholder="RCCM / NINEA / N° CNI"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.representativeName}
                      onChange={(e) => updateParty(idx, { representativeName: e.target.value })}
                      placeholder="Nom du signataire / représentant *"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.representativeTitle || ''}
                      onChange={(e) => updateParty(idx, { representativeTitle: e.target.value })}
                      placeholder="Qualité / Fonction"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="email"
                      value={party.email || ''}
                      onChange={(e) => updateParty(idx, { email: e.target.value })}
                      placeholder="E-mail (utilisé pour SignatureAPI)"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.phone || ''}
                      onChange={(e) => updateParty(idx, { phone: e.target.value })}
                      placeholder="Téléphone"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={party.address || ''}
                      onChange={(e) => updateParty(idx, { address: e.target.value })}
                      placeholder="Adresse / Siège social"
                      className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Durée, Montant & Cadre juridique */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              03. Durée, Conditions financières &amp; Droit applicable
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date de prise d&apos;effet
                </label>
                <input
                  type="date"
                  value={draft.effectiveDate}
                  onChange={(e) => setDraft((p) => ({ ...p, effectiveDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date d&apos;échéance (optionnelle)
                </label>
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => setDraft((p) => ({ ...p, endDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Libellé de durée
                </label>
                <input
                  type="text"
                  value={draft.durationLabel}
                  onChange={(e) => setDraft((p) => ({ ...p, durationLabel: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Renouvellement
                </label>
                <select
                  value={draft.renewalMode}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, renewalMode: e.target.value as ContractRenewalMode }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(RENEWAL_LABELS) as ContractRenewalMode[]).map((m) => (
                    <option key={m} value={m}>
                      {RENEWAL_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Montant contractuel
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.amountFcfa}
                  onChange={(e) => setDraft((p) => ({ ...p, amountFcfa: e.target.value }))}
                  placeholder="Ex : 2500000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Devise
                </label>
                <select
                  value={draft.currency}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      currency: e.target.value as 'FCFA' | 'EUR' | 'USD',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="FCFA">FCFA (XOF)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Préavis résiliation (jours)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={draft.terminationNoticeDays}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      terminationNoticeDays: Number(e.target.value || 0),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Juridiction compétente
                </label>
                <input
                  type="text"
                  value={draft.jurisdictionCity}
                  onChange={(e) => setDraft((p) => ({ ...p, jurisdictionCity: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Modalités de paiement / rémunération
                </label>
                <input
                  type="text"
                  value={draft.paymentTerms}
                  onChange={(e) => setDraft((p) => ({ ...p, paymentTerms: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Droit applicable
                </label>
                <input
                  type="text"
                  value={draft.governingLaw}
                  onChange={(e) => setDraft((p) => ({ ...p, governingLaw: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* 4. Préambule & Clauses / Articles */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                04. Préambule &amp; Articles contractuels ({draft.clauses.length})
              </h3>
              <button
                type="button"
                onClick={addClause}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Ajouter un article
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Préambule / Exposé préalable
              </label>
              <textarea
                rows={3}
                value={draft.preamble}
                onChange={(e) => setDraft((p) => ({ ...p, preamble: e.target.value }))}
                placeholder="Contexte de l'accord et intention commune des parties..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-3">
              {draft.clauses.map((clause, idx) => (
                <div
                  key={clause.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={clause.articleNumber}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clauses: p.clauses.map((c) =>
                              c.id === clause.id ? { ...c, articleNumber: e.target.value } : c,
                            ),
                          }))
                        }
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={clause.title}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            clauses: p.clauses.map((c) =>
                              c.id === clause.id ? { ...c, title: e.target.value } : c,
                            ),
                          }))
                        }
                        placeholder="Titre de la clause (ex : Confidentialité & Propriété intellectuelle)"
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveClause(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Monter l'article"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClause(idx, 1)}
                        disabled={idx === draft.clauses.length - 1}
                        aria-label="Descendre l'article"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeClause(clause.id)}
                        disabled={draft.clauses.length <= 1}
                        aria-label="Supprimer l'article"
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={clause.body}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        clauses: p.clauses.map((c) =>
                          c.id === clause.id ? { ...c, body: e.target.value } : c,
                        ),
                      }))
                    }
                    placeholder="Rédaction détaillée de la clause..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 leading-relaxed"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Conditions particulières / Annexes (optionnel)
              </label>
              <textarea
                rows={2}
                value={draft.specialConditions}
                onChange={(e) => setDraft((p) => ({ ...p, specialConditions: e.target.value }))}
                placeholder="Ex : Annexe technique jointe, pénalités de retard ou clauses dérogatoires..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              Retour au registre
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDraftPdf}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Exporter PDF
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveContract('BROUILLON')}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap disabled:opacity-50"
              >
                Enregistrer brouillon
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveContract('EN_VALIDATION')}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> Soumettre pour validation
              </button>
              {canValidate && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveContract('ACTIF')}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Valider &amp; Activer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MODÈLES JURIDIQUES */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                    {tpl.code}
                  </span>
                  <span className="text-blue-700 dark:text-blue-400 font-medium">
                    {CONTRACT_TYPE_META[tpl.type].shortLabel}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tpl.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {tpl.description}
                </p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                  <div className="text-slate-600 dark:text-slate-300 font-medium">
                    Base légale : {tpl.legalBasis}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {tpl.defaultClauses.length} clauses structurées · Préavis {tpl.defaultTerminationNoticeDays} jours
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyTemplate(tpl, false)}
                className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Utiliser ce modèle
              </button>
            </div>
          ))}
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewContract && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {previewContract.reference}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-medium text-blue-700 dark:text-blue-400">
                    {CONTRACT_TYPE_META[previewContract.type].label}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      CONTRACT_STATUS_META[previewContract.status].textClass
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        CONTRACT_STATUS_META[previewContract.status].dotClass
                      }`}
                    />
                    {CONTRACT_STATUS_META[previewContract.status].label}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {previewContract.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setPreviewContract(null)}
                aria-label="Fermer l'aperçu"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs text-slate-700 dark:text-slate-300">
              {/* Parties */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {previewContract.parties.map((party, idx) => (
                  <div
                    key={party.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-1"
                  >
                    <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                      {idx === 0 ? 'Première Partie' : 'Deuxième Partie'}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {party.entityName}
                      {party.legalForm ? ` (${party.legalForm})` : ''}
                    </div>
                    {party.rccmNinea && (
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {party.rccmNinea}
                      </div>
                    )}
                    <div>
                      Représentée par <span className="font-semibold">{party.representativeName}</span>
                      {party.representativeTitle ? ` · ${party.representativeTitle}` : ''}
                    </div>
                    {(party.address || party.email) && (
                      <div className="text-slate-500 dark:text-slate-400">
                        {[party.address, party.email, party.phone].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Metadata grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Durée &amp; Effet</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {previewContract.durationLabel} (du {previewContract.effectiveDate}
                    {previewContract.endDate ? ` au ${previewContract.endDate}` : ''})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Montant &amp; Paiement</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {previewContract.amountFcfa
                      ? `${previewContract.amountFcfa.toLocaleString('fr-FR')} ${previewContract.currency} · `
                      : ''}
                    {previewContract.paymentTerms}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Droit &amp; Juridiction</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewContract.governingLaw} · {previewContract.jurisdictionCity}
                  </span>
                </div>
              </div>

              {previewContract.objectSummary && (
                <div className="space-y-1">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Objet synthétique
                  </h4>
                  <p className="leading-relaxed">{previewContract.objectSummary}</p>
                </div>
              )}

              {previewContract.preamble && (
                <div className="space-y-1">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Préambule
                  </h4>
                  <p className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 leading-relaxed">
                    {previewContract.preamble}
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                  Articles &amp; Clauses ({previewContract.clauses.length})
                </h4>
                {previewContract.clauses.map((clause) => (
                  <div
                    key={clause.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {clause.articleNumber} — {clause.title}
                    </div>
                    <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                      {clause.body}
                    </p>
                  </div>
                ))}
              </div>

              {previewContract.specialConditions && (
                <div className="space-y-1">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Conditions particulières
                  </h4>
                  <p className="leading-relaxed">{previewContract.specialConditions}</p>
                </div>
              )}

              {previewContract.history.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
                    Historique &amp; Traçabilité
                  </h4>
                  <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {previewContract.history.map((h) => (
                      <li key={h.id}>
                        • <span className="font-semibold text-slate-700 dark:text-slate-200">{h.label}</span> —{' '}
                        {h.actorName} ({new Date(h.timestamp).toLocaleString('fr-FR')})
                        {h.note ? ` · ${h.note}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {previewContract.status !== 'RESILIE' &&
                  previewContract.status !== 'EXPIRE' &&
                  (previewContract.authorUserId === session.userId || canValidate) && (
                    <button
                      type="button"
                      onClick={() => handleEditContract(previewContract)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Modifier
                    </button>
                  )}

                {previewContract.status === 'EN_VALIDATION' &&
                  (canValidate || previewContract.authorUserId === session.userId) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewContract.id, 'RETURN_DRAFT')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Remettre en brouillon
                    </button>
                  )}

                {(previewContract.status === 'ACTIF' || previewContract.status === 'SIGNE') &&
                  data?.actorRoleGroup === 'DIRECTION' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewContract.id, 'TERMINATE')}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Résilier
                    </button>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canValidate &&
                  (previewContract.status === 'BROUILLON' ||
                    previewContract.status === 'EN_VALIDATION') && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStatusAction(previewContract.id, 'ACTIVATE')}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Valider &amp; Activer
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setSignatureContractTarget(previewContract)}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" /> SignatureAPI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const file = exportContractPdf(previewContract, orgName);
                    setFeedback(`PDF généré : ${file}`);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> Exporter PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <SignatureApiModal
        open={Boolean(signatureContractTarget)}
        space={session.space}
        onClose={() => setSignatureContractTarget(null)}
        sourceType="CONTRAT"
        sourceId={signatureContractTarget?.id}
        sourceRef={signatureContractTarget?.reference}
        defaultTitle={signatureContractTarget ? signatureContractTarget.title : ''}
        defaultRecipients={
          signatureContractTarget
            ? (signatureContractTarget.parties
                .map((p) =>
                  p.representativeName || p.entityName
                    ? {
                        name: p.representativeName || p.entityName,
                        email: p.email || '',
                        type: 'signer' as const,
                      }
                    : null,
                )
                .filter(Boolean) as SignatureRecipientDraft[])
            : undefined
        }
        preloadedPdf={
          signatureContractTarget
            ? () => Promise.resolve(generateContractPdfBase64(signatureContractTarget, orgName))
            : undefined
        }
        onCreated={(env) => {
          setFeedback(`Contrat transmis pour signature via SignatureAPI (« ${env.title} »).`);
        }}
      />
    </div>
  );
};
