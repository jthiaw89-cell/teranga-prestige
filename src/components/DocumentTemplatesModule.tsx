import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Building2,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Landmark,
  LayoutTemplate,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Stamp,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import { applyRuntimeBrandingAndPrefs } from '../lib/brandingTheme';
import {
  downloadCommercialDocumentPdf,
  resolveActiveIssuerProfile,
  type CommercialDocumentPdfInput,
} from '../lib/commercialDocumentPdf';
import { CompactImageUploader } from './ui/MediaAvatar';
import { CommercialDocumentSheet } from './ui/CommercialDocumentSheet';
import type {
  AuthSessionSummary,
  DocumentCategoryColorScheme,
  DocumentColorCategory,
  DocumentLayoutTemplateId,
  EnterpriseDocumentBrandingConfig,
  OrgThemeConfig,
} from '../types';

interface Props {
  session: AuthSessionSummary;
  onThemeUpdated?: (theme: OrgThemeConfig) => void;
}

type StudioTab = 'identity' | 'templates' | 'invoices' | 'reports';
type PreviewDocKind = 'FACTURE' | 'DEVIS' | 'BON_COMMANDE' | 'RAPPORT';

interface DocumentTemplatesApiPayload {
  theme: OrgThemeConfig;
  documentTemplates: EnterpriseDocumentBrandingConfig;
  canEdit: boolean;
  error?: string;
}

const TEMPLATE_OPTIONS: Array<{
  id: DocumentLayoutTemplateId;
  name: string;
  subtitle: string;
}> = [
  {
    id: 'prestige_geometric',
    name: 'Prestige Géométrique',
    subtitle: 'Angles graphiques colorés, carte résumé et pied de page centré',
  },
  {
    id: 'modern_clean',
    name: 'Moderne Épuré',
    subtitle: 'Bandeau plein large bicolore, blocs épurés et lecture rapide',
  },
  {
    id: 'executive_classic',
    name: 'Classique Direction',
    subtitle: 'En-tête institutionnel centré, filets sobres et cadre formel',
  },
  {
    id: 'minimal_stripe',
    name: 'Minimaliste Ligne',
    subtitle: 'Trait vertical accentué à gauche et design haute sobriété',
  },
];

type PerDocColorBucket = 'invoice' | 'quote' | 'order' | 'report';

interface ColorPalettePreset {
  label: string;
  headerColor: string;
  accentColor: string;
  tableHeaderColor: string;
  textColor: string;
  surfaceTintColor: string;
}

const COLOR_PALETTES: ColorPalettePreset[] = [
  {
    label: 'Marine & Or',
    headerColor: '#0B1E33',
    accentColor: '#D4AF37',
    tableHeaderColor: '#0B1E33',
    textColor: '#0F172A',
    surfaceTintColor: '#F8FAFC',
  },
  {
    label: 'Ardoise & Terracotta',
    headerColor: '#1E293B',
    accentColor: '#EA580C',
    tableHeaderColor: '#1E293B',
    textColor: '#0F172A',
    surfaceTintColor: '#FFF7ED',
  },
  {
    label: 'Océan & Cyan',
    headerColor: '#0F3D5E',
    accentColor: '#0EA5E9',
    tableHeaderColor: '#0C4A6E',
    textColor: '#0F172A',
    surfaceTintColor: '#F0F9FF',
  },
  {
    label: 'Forêt & Émeraude',
    headerColor: '#064E3B',
    accentColor: '#10B981',
    tableHeaderColor: '#065F46',
    textColor: '#0F172A',
    surfaceTintColor: '#ECFDF5',
  },
  {
    label: 'Bordeaux & Ambre',
    headerColor: '#4C0519',
    accentColor: '#D97706',
    tableHeaderColor: '#500724',
    textColor: '#1F2937',
    surfaceTintColor: '#FFFBEB',
  },
  {
    label: 'Indigo & Violet',
    headerColor: '#1E1B4B',
    accentColor: '#6366F1',
    tableHeaderColor: '#312E81',
    textColor: '#0F172A',
    surfaceTintColor: '#EEF2FF',
  },
];

const DOC_COLOR_BUCKETS: Array<{
  key: PerDocColorBucket;
  label: string;
  previewKind: PreviewDocKind;
}> = [
  { key: 'invoice', label: 'Factures', previewKind: 'FACTURE' },
  { key: 'quote', label: 'Devis', previewKind: 'DEVIS' },
  { key: 'order', label: 'Bons de commande', previewKind: 'BON_COMMANDE' },
  { key: 'report', label: 'Rapports & PV', previewKind: 'RAPPORT' },
];

const COLOR_ROLE_LABELS: Array<{
  field: keyof DocumentCategoryColorScheme;
  label: string;
  fallback: string;
}> = [
  { field: 'headerColor', label: 'Principale (en-tête & titres)', fallback: '#0B1E33' },
  { field: 'accentColor', label: 'Accent (filets & encadrés)', fallback: '#D4AF37' },
  { field: 'tableHeaderColor', label: 'En-têtes tableaux & Total TTC', fallback: '#0B1E33' },
  { field: 'textColor', label: 'Texte principal', fallback: '#0F172A' },
  { field: 'surfaceTintColor', label: 'Fond lignes & encarts', fallback: '#F8FAFC' },
];

function safePickerHex(value: string | undefined, fallback: string): string {
  const trimmed = (value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

const EMPTY_DRAFT: EnterpriseDocumentBrandingConfig = {
  templateId: 'prestige_geometric',
  useCompanyIdentityOnly: true,
  showLogoOnDocuments: true,
  showDecorativeShapes: true,
  showStampBlock: false,
  logoDataUrl: '',
  stampImageUrl: '',
  companyDisplayName: '',
  legalEntityName: '',
  legalForm: 'SARL',
  capitalSocial: '',
  rccm: '',
  ninea: '',
  headquartersAddress: '',
  cityCountry: 'Dakar, Sénégal',
  phone: '',
  email: '',
  website: '',
  headerColor: '#0B1E33',
  accentColor: '#D4AF37',
  tableHeaderColor: '#0B1E33',
  textColor: '#0F172A',
  surfaceTintColor: '#F8FAFC',
  usePerDocumentColors: false,
  perDocumentColors: {
    invoice: {},
    quote: {},
    order: {},
    report: {},
  },
  bankName: '',
  bankIban: '',
  mobileMoneyInfo: '',
  invoicePrefix: 'FAC',
  quotePrefix: 'DEV',
  invoicePaymentTerms:
    'Règlement à réception par virement bancaire, chèque ou Mobile Money.',
  quotePaymentTerms:
    'Acompte de 50 % à la commande avant démarrage · Solde à réception.',
  quoteValidityLabel: '30 jours',
  invoiceHeaderNote: '',
  quoteHeaderNote: '',
  reportHeaderLabel: 'RAPPORT OFFICIEL D’ENTREPRISE',
  reportFooterText: '',
  documentFooterText: '',
  thankYouText: 'Merci pour votre confiance.',
  signatureCaption: 'La Direction Générale',
};

function normalizeLoadedDraft(
  incoming?: Partial<EnterpriseDocumentBrandingConfig> | null,
): EnterpriseDocumentBrandingConfig {
  return {
    ...EMPTY_DRAFT,
    ...(incoming || {}),
    perDocumentColors: {
      invoice: { ...(incoming?.perDocumentColors?.invoice || {}) },
      quote: { ...(incoming?.perDocumentColors?.quote || {}) },
      order: { ...(incoming?.perDocumentColors?.order || {}) },
      report: { ...(incoming?.perDocumentColors?.report || {}) },
    },
  };
}

function renderMiniTemplateThumbnail(
  id: DocumentLayoutTemplateId,
  headerColor: string,
  accentColor: string,
) {
  if (id === 'modern_clean') {
    return (
      <div className="h-14 w-full rounded border border-gray-200 dark:border-gray-700 bg-white overflow-hidden flex flex-col justify-between">
        <div className="h-5 px-2 flex items-center justify-between" style={{ backgroundColor: headerColor }}>
          <div className="w-6 h-1.5 rounded-xs bg-white/80" />
          <div className="w-5 h-1.5 rounded-xs" style={{ backgroundColor: accentColor }} />
        </div>
        <div className="px-2 py-1.5 space-y-1">
          <div className="w-full h-1 rounded-xs bg-gray-200" />
          <div className="w-3/4 h-1 rounded-xs bg-gray-200" />
          <div className="flex justify-end">
            <div className="w-6 h-1.5 rounded-xs" style={{ backgroundColor: accentColor }} />
          </div>
        </div>
      </div>
    );
  }
  if (id === 'executive_classic') {
    return (
      <div className="h-14 w-full rounded border border-gray-200 dark:border-gray-700 bg-white overflow-hidden p-1.5 flex flex-col justify-between">
        <div className="flex flex-col items-center gap-0.5 pb-1 border-b" style={{ borderColor: accentColor }}>
          <div className="w-4 h-2 rounded-xs" style={{ backgroundColor: headerColor }} />
          <div className="w-10 h-1 rounded-xs" style={{ backgroundColor: headerColor }} />
        </div>
        <div className="space-y-1">
          <div className="w-full h-1 rounded-xs bg-gray-200" />
          <div className="w-2/3 h-1 rounded-xs bg-gray-200" />
        </div>
      </div>
    );
  }
  if (id === 'minimal_stripe') {
    return (
      <div className="h-14 w-full rounded border border-gray-200 dark:border-gray-700 bg-white overflow-hidden flex">
        <div className="w-1.5 h-full shrink-0" style={{ backgroundColor: accentColor }} />
        <div className="flex-1 p-1.5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-7 h-1.5 rounded-xs" style={{ backgroundColor: headerColor }} />
            <div className="w-4 h-1 rounded-xs bg-gray-300" />
          </div>
          <div className="space-y-1">
            <div className="w-full h-1 rounded-xs bg-gray-200" />
            <div className="w-4/5 h-1 rounded-xs bg-gray-200" />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="h-14 w-full rounded border border-gray-200 dark:border-gray-700 bg-white overflow-hidden relative p-1.5 flex flex-col justify-between">
      <div
        className="absolute top-0 right-0 w-6 h-4 rounded-bl-full opacity-90"
        style={{ backgroundColor: headerColor }}
      />
      <div
        className="absolute bottom-0 left-0 w-5 h-3 rounded-tr-full opacity-90"
        style={{ backgroundColor: accentColor }}
      />
      <div className="flex items-center gap-1.5 relative z-10">
        <div className="w-3.5 h-3.5 rounded-xs border border-gray-300" />
        <div className="w-8 h-1.5 rounded-xs" style={{ backgroundColor: headerColor }} />
      </div>
      <div className="space-y-1 relative z-10 pl-3">
        <div className="w-full h-1 rounded-xs bg-gray-200" />
        <div className="w-3/4 h-1 rounded-xs bg-gray-200" />
      </div>
    </div>
  );
}

export const DocumentTemplatesModule: React.FC<Props> = ({ session, onThemeUpdated }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [downloadingReportPdf, setDownloadingReportPdf] = useState(false);
  const [canEdit, setCanEdit] = useState(true);
  const [syncOrgBrand, setSyncOrgBrand] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [tab, setTab] = useState<StudioTab>('identity');
  const [previewKind, setPreviewKind] = useState<PreviewDocKind>('FACTURE');
  const [commercialColorTarget, setCommercialColorTarget] = useState<'invoice' | 'quote' | 'order'>('invoice');
  const [draft, setDraft] = useState<EnterpriseDocumentBrandingConfig>(EMPTY_DRAFT);

  const loadConfig = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/document-templates', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<DocumentTemplatesApiPayload>(res);
      if (isHtmlOrInvalid || !payload) {
        setError('Réponse serveur invalide.');
        return;
      }
      if (!res.ok) {
        setError(payload.error || 'Chargement impossible.');
        return;
      }
      setDraft(normalizeLoadedDraft(payload.documentTemplates));
      setCanEdit(payload.canEdit);
    } catch {
      setError('Erreur réseau lors du chargement des modèles documentaires.');
    } finally {
      setLoading(false);
    }
  }, [session.space]);

  useEffect(() => {
    void loadConfig(false);
  }, [loadConfig]);

  const previewCategory: DocumentColorCategory =
    previewKind === 'DEVIS'
      ? 'QUOTE'
      : previewKind === 'BON_COMMANDE'
      ? 'ORDER'
      : previewKind === 'RAPPORT'
      ? 'REPORT'
      : 'INVOICE';

  const resolvedPreviewIssuer = useMemo(
    () => resolveActiveIssuerProfile(draft, undefined, previewCategory),
    [draft, previewCategory],
  );
  const resolvedReportIssuer = useMemo(
    () => resolveActiveIssuerProfile(draft, undefined, 'REPORT'),
    [draft],
  );

  const sampleCommercialDoc = useMemo<CommercialDocumentPdfInput>(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const invPrefix = (draft.invoicePrefix || 'FAC').trim().toUpperCase() || 'FAC';
    const quotePrefix = (draft.quotePrefix || 'DEV').trim().toUpperCase() || 'DEV';

    if (previewKind === 'DEVIS') {
      return {
        docType: 'DEVIS',
        docNumber: `${quotePrefix}-2026-0148`,
        date: todayIso,
        dueLabel: 'Validité :',
        dueDateOrValidity: draft.quoteValidityLabel || '30 jours',
        reference: 'PRJ-2026-042',
        subject: 'Prestation de conseil, déploiement & accompagnement annuel',
        client: {
          name: 'Mme Aminata Diop',
          company: 'Groupe Atlantique Sénégal SA',
          address: '14 Avenue Léopold Sédar Senghor',
          city: 'Dakar, Sénégal',
          phone: '+221 77 540 12 80',
          email: 'achats@atlantique-sn.com',
        },
        lines: [
          {
            label: 'Audit organisationnel & cadrage technique',
            details: 'Diagnostic complet des flux et feuille de route',
            quantity: 1,
            unitPriceHt: 850000,
            totalHt: 850000,
            vatRate: 18,
          },
          {
            label: 'Déploiement solution & paramétrage sur mesure',
            details: 'Intégration des modules et formation des équipes',
            quantity: 2,
            unitPriceHt: 600000,
            totalHt: 1200000,
            vatRate: 18,
          },
        ],
        totals: {
          ht: 2050000,
          tva: 369000,
          ttc: 2419000,
          vatRatePercent: 18,
        },
        paymentTerms: resolvedPreviewIssuer.quotePaymentTerms,
        notes: resolvedPreviewIssuer.quoteHeaderNote || undefined,
      };
    }

    if (previewKind === 'BON_COMMANDE') {
      return {
        docType: 'BON DE COMMANDE',
        docNumber: 'BC-2026-0094',
        date: todayIso,
        dueLabel: 'Livraison :',
        dueDateOrValidity: 'Sous 10 jours ouvrés',
        reference: 'CMD-2026-094',
        subject: 'Commande de fournitures, licences et logistique opérationnelle',
        client: {
          name: 'M. Moussa Ndiaye',
          company: 'Société Industrielle du Sahel',
          address: 'Zone Industrielle Km 12',
          city: 'Dakar, Sénégal',
          phone: '+221 33 832 45 10',
          email: 'commandes@sahel-ind.sn',
        },
        lines: [
          {
            label: 'Pack équipement bureautique & postes collaborateurs',
            details: 'Livraison, installation et garantie 24 mois',
            quantity: 5,
            unitPriceHt: 320000,
            totalHt: 1600000,
            vatRate: 18,
          },
        ],
        totals: {
          ht: 1600000,
          tva: 288000,
          ttc: 1888000,
          vatRatePercent: 18,
        },
        paymentTerms: resolvedPreviewIssuer.invoicePaymentTerms,
      };
    }

    return {
      docType: 'FACTURE',
      docNumber: `${invPrefix}-2026-0312`,
      date: todayIso,
      dueLabel: 'Échéance :',
      dueDateOrValidity: 'À réception',
      reference: 'DOS-2026-119',
      subject: 'Facturation prestations de services & accompagnement Q4 2026',
      client: {
        name: 'M. Cheikh Tidiane Fall',
        company: 'Compagnie Ouest-Africaine de Logistique',
        address: 'Immeuble El Hadji Omar Tall, Plateau',
        city: 'Dakar, Sénégal',
        phone: '+221 77 310 88 22',
        email: 'compta@coal-logistics.sn',
      },
      lines: [
        {
          label: 'Accompagnement stratégique & pilotage opérationnel',
          details: 'Livrables validés selon bon de commande',
          quantity: 1,
          unitPriceHt: 1500000,
          totalHt: 1500000,
          vatRate: 18,
        },
        {
          label: 'Support prioritaire & maintenance mensuelle',
          details: 'Couverture SLA étendue',
          quantity: 3,
          unitPriceHt: 250000,
          totalHt: 750000,
          vatRate: 18,
        },
      ],
      totals: {
        ht: 2250000,
        tva: 405000,
        ttc: 2655000,
        vatRatePercent: 18,
        paid: 1327500,
        remaining: 1327500,
      },
      paymentTerms: resolvedPreviewIssuer.invoicePaymentTerms,
      notes: resolvedPreviewIssuer.invoiceHeaderNote || undefined,
    };
  }, [draft.invoicePrefix, draft.quotePrefix, draft.quoteValidityLabel, previewKind, resolvedPreviewIssuer]);

  function updateField<K extends keyof EnterpriseDocumentBrandingConfig>(
    key: K,
    value: EnterpriseDocumentBrandingConfig[K],
  ) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function getGlobalColorValue(field: keyof DocumentCategoryColorScheme): string {
    if (field === 'headerColor') return draft.headerColor || '#0B1E33';
    if (field === 'accentColor') return draft.accentColor || '#D4AF37';
    if (field === 'tableHeaderColor') return draft.tableHeaderColor || draft.headerColor || '#0B1E33';
    if (field === 'textColor') return draft.textColor || '#0F172A';
    return draft.surfaceTintColor || '#F8FAFC';
  }

  function updatePerDocColor(
    bucket: PerDocColorBucket,
    field: keyof DocumentCategoryColorScheme,
    value: string,
  ) {
    setDraft((prev) => ({
      ...prev,
      usePerDocumentColors: true,
      perDocumentColors: {
        ...(prev.perDocumentColors || {}),
        [bucket]: {
          ...(prev.perDocumentColors?.[bucket] || {}),
          [field]: value,
        },
      },
    }));
  }

  function applyPaletteGlobal(pal: ColorPalettePreset) {
    setDraft((prev) => ({
      ...prev,
      headerColor: pal.headerColor,
      accentColor: pal.accentColor,
      tableHeaderColor: pal.tableHeaderColor,
      textColor: pal.textColor,
      surfaceTintColor: pal.surfaceTintColor,
    }));
  }

  function applyPaletteToBucket(bucket: PerDocColorBucket, pal: ColorPalettePreset) {
    setDraft((prev) => ({
      ...prev,
      usePerDocumentColors: true,
      perDocumentColors: {
        ...(prev.perDocumentColors || {}),
        [bucket]: {
          headerColor: pal.headerColor,
          accentColor: pal.accentColor,
          tableHeaderColor: pal.tableHeaderColor,
          textColor: pal.textColor,
          surfaceTintColor: pal.surfaceTintColor,
        },
      },
    }));
  }

  function resetBucketColors(bucket: PerDocColorBucket) {
    setDraft((prev) => ({
      ...prev,
      perDocumentColors: {
        ...(prev.perDocumentColors || {}),
        [bucket]: {},
      },
    }));
  }

  function getEffectiveBucketColor(
    bucket: PerDocColorBucket,
    field: keyof DocumentCategoryColorScheme,
  ): string {
    if (draft.usePerDocumentColors) {
      const overrideVal = draft.perDocumentColors?.[bucket]?.[field];
      if (overrideVal && overrideVal.trim()) return overrideVal;
    }
    return getGlobalColorValue(field);
  }

  async function handleSave() {
    if (!canEdit) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/document-templates', {
        method: 'PUT',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          ...draft,
          syncOrgBrand,
        }),
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        ok?: boolean;
        error?: string;
        theme?: OrgThemeConfig;
        documentTemplates?: EnterpriseDocumentBrandingConfig;
      }>(res);
      if (isHtmlOrInvalid || !payload) {
        setError('Réponse serveur invalide.');
        return;
      }
      if (!res.ok || !payload.theme) {
        setError(payload.error || 'Enregistrement impossible.');
        return;
      }
      if (payload.documentTemplates) {
        setDraft(normalizeLoadedDraft(payload.documentTemplates));
      }
      applyRuntimeBrandingAndPrefs({
        orgTheme: payload.theme,
        isAuthenticated: true,
      });
      onThemeUpdated?.(payload.theme);
      setNotice(
        'Modèles et couleurs de factures, devis et rapports enregistrés et appliqués immédiatement à toute l’entreprise.',
      );
    } catch {
      setError('Erreur réseau lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (!canEdit) return;
    setResetting(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/document-templates/reset', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
      });
      const { data: payload, isHtmlOrInvalid } = await readApiJson<{
        ok?: boolean;
        error?: string;
        theme?: OrgThemeConfig;
        documentTemplates?: EnterpriseDocumentBrandingConfig;
      }>(res);
      if (isHtmlOrInvalid || !payload) {
        setError('Réponse serveur invalide.');
        return;
      }
      if (!res.ok || !payload.theme) {
        setError(payload.error || 'Réinitialisation impossible.');
        return;
      }
      if (payload.documentTemplates) {
        setDraft(normalizeLoadedDraft(payload.documentTemplates));
      }
      applyRuntimeBrandingAndPrefs({
        orgTheme: payload.theme,
        isAuthenticated: true,
      });
      onThemeUpdated?.(payload.theme);
      setNotice('Modèles documentaires réinitialisés aux paramètres de l’organisation.');
    } catch {
      setError('Erreur réseau lors de la réinitialisation.');
    } finally {
      setResetting(false);
    }
  }

  async function handleDownloadSampleReportPdf() {
    setDownloadingReportPdf(true);
    try {
      const issuer = resolvedReportIssuer;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;

      doc.setFillColor(...issuer.primaryRgb);
      doc.rect(0, 0, pageWidth, 34, 'F');
      doc.setFillColor(...issuer.accentRgb);
      doc.rect(0, 34, pageWidth, 1.8, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(
        (issuer.reportHeaderLabel || issuer.nomCommercial || 'RAPPORT OFFICIEL').toUpperCase(),
        margin,
        11,
      );
      doc.setFontSize(14);
      doc.text((issuer.nomCommercial || 'MON ENTREPRISE').toUpperCase(), margin, 19);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text('Exemple de Rapport de Mission & Activité — Direction Générale', margin, 26);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('N° RPT-2026-EXEMPLE', pageWidth - margin, 13, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.text(new Date().toLocaleDateString('fr-FR'), pageWidth - margin, 20, { align: 'right' });

      let y = 46;
      doc.setTextColor(...issuer.primaryRgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('1. SYNTHESE EXECUTIVE', margin, y);
      y += 2;
      doc.setDrawColor(...issuer.accentRgb);
      doc.line(margin, y, pageWidth - margin, y);
      y += 5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...issuer.textRgb);
      const intro = doc.splitTextToSize(
        `Ce rapport utilise exclusivement l'identité visuelle, les coordonnées légales et la palette de couleurs configurées pour ${issuer.raisonSociale || issuer.nomCommercial}.`,
        pageWidth - margin * 2,
      ) as string[];
      doc.text(intro, margin, y);
      y += intro.length * 5 + 6;

      doc.setDrawColor(...issuer.accentRgb);
      doc.setFillColor(...issuer.surfaceTintRgb);
      doc.roundedRect(margin, y, pageWidth - margin * 2, 24, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...issuer.primaryRgb);
      doc.text('COORDONNEES EMETTEUR APPLIQUEES', margin + 4, y + 7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...issuer.textRgb);
      doc.text(
        [issuer.raisonSociale, issuer.rccm, issuer.ninea ? `NINEA ${issuer.ninea}` : '']
          .filter(Boolean)
          .join(' · ') || issuer.nomCommercial,
        margin + 4,
        y + 13.5,
      );
      doc.text(
        [issuer.siegeSocial, issuer.telephone, issuer.email].filter(Boolean).join(' · ') || 'Siège social & contacts',
        margin + 4,
        y + 19.5,
      );
      y += 32;

      doc.setTextColor(...issuer.primaryRgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text('2. INDICATEURS DE PERFORMANCE', margin, y);
      y += 4;

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Indicateur', 'Objectif', 'Réalisé', 'Statut']],
        body: [
          ['Taux d’avancement des livrables', '100 %', '96 %', 'Conforme'],
          ['Respect des délais contractuels', '95 %', '98 %', 'Validé'],
          ['Budget engagé vs prévisionnel', '100 %', '92 %', 'Maîtrisé'],
        ],
        headStyles: {
          fillColor: issuer.tableHeaderRgb,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        bodyStyles: {
          textColor: issuer.textRgb,
          fontSize: 8.5,
        },
        alternateRowStyles: {
          fillColor: issuer.surfaceTintRgb,
        },
      });

      doc.setDrawColor(...issuer.accentRgb);
      doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
      doc.setFontSize(8);
      doc.setTextColor(...issuer.textRgb);
      doc.text(
        issuer.reportFooterText ||
          issuer.pdfFooterText ||
          `${issuer.raisonSociale || issuer.nomCommercial} · Document officiel`,
        margin,
        pageHeight - 9.5,
      );
      doc.text('Page 1/1', pageWidth - margin, pageHeight - 9.5, { align: 'right' });

      const slug = (issuer.nomCommercial || 'entreprise')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      doc.save(`Exemple-Rapport-${slug || 'entreprise'}.pdf`);
    } finally {
      setDownloadingReportPdf(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-20 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 animate-pulse" />
        <div className="h-96 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100">
              Personnalisation des Documents Entreprise
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Factures, devis, bons de commande, rapports, contrats &amp; attestations aux couleurs et coordonnées de votre société
            </p>
            <div className="mt-1.5 text-[11px] font-medium text-gray-600 dark:text-gray-300">
              <span>
                Émetteur actif :{' '}
                <strong className="text-gray-900 dark:text-gray-100">
                  {resolvedPreviewIssuer.nomCommercial}
                </strong>
              </span>
              <span className="mx-1.5 text-gray-400">·</span>
              <span
                className={
                  draft.useCompanyIdentityOnly
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : 'text-amber-700 dark:text-amber-400'
                }
              >
                {draft.useCompanyIdentityOnly
                  ? 'Identité 100 % entreprise (aucun logo externe)'
                  : 'Mode démonstration par défaut'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadConfig(true)}
            aria-label="Actualiser"
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualiser</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                disabled={resetting || saving}
                onClick={() => void handleReset()}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{resetting ? 'Réinitialisation...' : 'Réinitialiser'}</span>
              </button>
              <button
                type="button"
                disabled={saving || resetting}
                onClick={() => void handleSave()}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-95 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer & Appliquer partout'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback / Alerts */}
      {(error || notice) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            error
              ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {!error && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{error || notice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!canEdit && (
        <div className="px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
          Consultation seule : seuls les profils Direction, Manager ou Comptabilité peuvent modifier les modèles documentaires de l’organisation.
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Configuration Controls */}
        <div className="xl:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 space-y-5">
          {/* Sub-tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
            {(
              [
                { id: 'identity', label: 'Identité & Logo', icon: Building2 },
                { id: 'templates', label: 'Modèles & Couleurs', icon: LayoutTemplate },
                { id: 'invoices', label: 'Factures & Devis', icon: FileText },
                { id: 'reports', label: 'Rapports', icon: FileCheck2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[36px] px-2 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                    tab === item.id
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: IDENTITY & LOGO */}
          {tab === 'identity' && (
            <div className="space-y-4">
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.useCompanyIdentityOnly}
                  onChange={(e) => updateField('useCompanyIdentityOnly', e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-gray-900 dark:text-gray-100">
                    Afficher exclusivement mon entreprise (masquer Teranga Prestige)
                  </div>
                  <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed">
                    Activez cette option pour remplacer entièrement le logo, la raison sociale, le RCCM, le NINEA et les contacts sur vos factures, devis et rapports.
                  </p>
                </div>
              </label>

              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-4">
                <CompactImageUploader
                  label="Logo officiel de votre entreprise"
                  name={draft.companyDisplayName || session.organizationName || 'Entreprise'}
                  variant="logo"
                  currentUrl={draft.logoDataUrl || undefined}
                  onUpload={(dataUrl) => {
                    updateField('logoDataUrl', dataUrl);
                    updateField('showLogoOnDocuments', true);
                  }}
                  onRemove={() => updateField('logoDataUrl', '')}
                  onError={(msg) => setError(msg)}
                />

                <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
                  <CompactImageUploader
                    label="Cachet officiel ou signature scannée (optionnel)"
                    name="Cachet"
                    variant="logo"
                    currentUrl={draft.stampImageUrl || undefined}
                    onUpload={(dataUrl) => {
                      updateField('stampImageUrl', dataUrl);
                      updateField('showStampBlock', true);
                    }}
                    onRemove={() => updateField('stampImageUrl', '')}
                    onError={(msg) => setError(msg)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Nom commercial affiché *
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.companyDisplayName || ''}
                    onChange={(e) => updateField('companyDisplayName', e.target.value)}
                    placeholder="Ex: Senegal Horizon BTP"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Raison sociale légale
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.legalEntityName || ''}
                    onChange={(e) => updateField('legalEntityName', e.target.value)}
                    placeholder="Ex: SENEGAL HORIZON BTP SARL"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Forme juridique
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.legalForm || ''}
                    onChange={(e) => updateField('legalForm', e.target.value)}
                    placeholder="SARL, SA, SAS, GIE, ONG..."
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Capital social
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.capitalSocial || ''}
                    onChange={(e) => updateField('capitalSocial', e.target.value)}
                    placeholder="Ex: 10 000 000 FCFA"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    RCCM
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.rccm || ''}
                    onChange={(e) => updateField('rccm', e.target.value)}
                    placeholder="Ex: SN.DKR.2024.B.14890"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    NINEA / Identifiant fiscal
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.ninea || ''}
                    onChange={(e) => updateField('ninea', e.target.value)}
                    placeholder="Ex: 009841250 2B1"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Adresse du siège social
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.headquartersAddress || ''}
                    onChange={(e) => updateField('headquartersAddress', e.target.value)}
                    placeholder="Ex: 25 Rue Carnot, Plateau"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Ville &amp; Pays
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.cityCountry || ''}
                    onChange={(e) => updateField('cityCountry', e.target.value)}
                    placeholder="Dakar, Sénégal"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Téléphone entreprise
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.phone || ''}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="+221 33 800 00 00"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    E-mail facturation / contact
                  </label>
                  <input
                    type="email"
                    disabled={!canEdit}
                    value={draft.email || ''}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="facturation@entreprise.sn"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Site web
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.website || ''}
                    onChange={(e) => updateField('website', e.target.value)}
                    placeholder="www.entreprise.sn"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TEMPLATES & COLORS */}
          {tab === 'templates' && (
            <div className="space-y-5">
              <div>
                <div className="text-xs font-bold text-gray-900 dark:text-gray-100 mb-2">
                  Choisir la mise en page des factures &amp; devis
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TEMPLATE_OPTIONS.map((tpl) => {
                    const active = draft.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => updateField('templateId', tpl.id)}
                        className={`p-3 rounded-xl border text-left transition space-y-2 ${
                          active
                            ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-gray-800/70'
                            : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                        }`}
                      >
                        {renderMiniTemplateThumbnail(
                          tpl.id,
                          resolvedPreviewIssuer.headerColorHex,
                          resolvedPreviewIssuer.accentColorHex,
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {tpl.name}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                          {tpl.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-gray-100">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Couleurs globales des documents (Factures, Devis, Rapports…)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {COLOR_ROLE_LABELS.map((role) => {
                    const currentVal = getGlobalColorValue(role.field);
                    return (
                      <div key={role.field}>
                        <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                          {role.label}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            disabled={!canEdit}
                            value={safePickerHex(currentVal, role.fallback)}
                            onChange={(e) => updateField(role.field, e.target.value)}
                            className="w-9 h-9 rounded border border-gray-200 dark:border-gray-700 cursor-pointer bg-transparent p-0.5 shrink-0"
                          />
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={currentVal}
                            onChange={(e) => updateField(role.field, e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-mono text-gray-900 dark:text-gray-100"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400 mb-1.5">
                    Palettes complètes rapides :
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {COLOR_PALETTES.map((pal) => (
                      <button
                        key={pal.label}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyPaletteGlobal(pal)}
                        className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/70 flex items-center gap-2 text-[11px] font-medium text-gray-700 dark:text-gray-200"
                      >
                        <span className="flex items-center shrink-0">
                          <span
                            className="w-2.5 h-3 rounded-l-xs"
                            style={{ backgroundColor: pal.headerColor }}
                          />
                          <span
                            className="w-2.5 h-3"
                            style={{ backgroundColor: pal.accentColor }}
                          />
                          <span
                            className="w-2.5 h-3 rounded-r-xs border border-gray-200 dark:border-gray-700"
                            style={{ backgroundColor: pal.surfaceTintColor }}
                          />
                        </span>
                        <span className="truncate">{pal.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
                <label className="flex items-start gap-2.5 text-xs text-gray-800 dark:text-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(draft.usePerDocumentColors)}
                    onChange={(e) => updateField('usePerDocumentColors', e.target.checked)}
                    className="mt-0.5 rounded border-gray-300"
                  />
                  <div>
                    <div className="font-bold text-gray-900 dark:text-gray-100">
                      Personnaliser des couleurs distinctes par type de document
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Attribuez une charte spécifique aux Factures, aux Devis, aux Bons de commande ou aux Rapports.
                    </p>
                  </div>
                </label>

                {draft.usePerDocumentColors && (
                  <div className="space-y-2.5">
                    {DOC_COLOR_BUCKETS.map((bucket) => {
                      const bucketHeader = getEffectiveBucketColor(bucket.key, 'headerColor');
                      const bucketAccent = getEffectiveBucketColor(bucket.key, 'accentColor');
                      const bucketTable = getEffectiveBucketColor(bucket.key, 'tableHeaderColor');
                      const bucketText = getEffectiveBucketColor(bucket.key, 'textColor');
                      const bucketSurface = getEffectiveBucketColor(bucket.key, 'surfaceTintColor');
                      return (
                        <div
                          key={bucket.key}
                          className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center">
                                <span className="w-3 h-3 rounded-l-xs" style={{ backgroundColor: bucketHeader }} />
                                <span className="w-3 h-3" style={{ backgroundColor: bucketAccent }} />
                                <span className="w-3 h-3 rounded-r-xs border border-gray-300" style={{ backgroundColor: bucketSurface }} />
                              </span>
                              <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                                {bucket.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewKind(bucket.previewKind)}
                                className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[10px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                              >
                                Aperçu
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => resetBucketColors(bucket.key)}
                                  className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[10px] font-medium text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                                >
                                  Hériter du global
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-5 gap-2">
                            {(
                              [
                                { field: 'headerColor', short: 'En-tête', val: bucketHeader, fallback: '#0B1E33' },
                                { field: 'accentColor', short: 'Accent', val: bucketAccent, fallback: '#D4AF37' },
                                { field: 'tableHeaderColor', short: 'Tableau', val: bucketTable, fallback: '#0B1E33' },
                                { field: 'textColor', short: 'Texte', val: bucketText, fallback: '#0F172A' },
                                { field: 'surfaceTintColor', short: 'Fond', val: bucketSurface, fallback: '#F8FAFC' },
                              ] as const
                            ).map((item) => (
                              <label key={item.field} className="flex flex-col items-center gap-1 cursor-pointer">
                                <input
                                  type="color"
                                  disabled={!canEdit}
                                  value={safePickerHex(item.val, item.fallback)}
                                  onChange={(e) => updatePerDocColor(bucket.key, item.field, e.target.value)}
                                  className="w-full h-7 rounded border border-gray-200 dark:border-gray-700 cursor-pointer bg-transparent p-0.5"
                                />
                                <span className="text-[10px] font-medium text-gray-600 dark:text-gray-400">
                                  {item.short}
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                <label className="flex items-center gap-2.5 text-xs text-gray-800 dark:text-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={draft.showLogoOnDocuments}
                    onChange={(e) => updateField('showLogoOnDocuments', e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  <span>Afficher le logo de l’entreprise sur les documents</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-gray-800 dark:text-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={draft.showDecorativeShapes}
                    onChange={(e) => updateField('showDecorativeShapes', e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  <span>Afficher les formes décoratives d’angle (modèle Prestige)</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-gray-800 dark:text-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={draft.showStampBlock}
                    onChange={(e) => updateField('showStampBlock', e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  <span>Afficher le bloc Cachet &amp; Signature sur les factures et devis</span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: INVOICES & QUOTES */}
          {tab === 'invoices' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-gray-100">
                    <Palette className="w-3.5 h-3.5" />
                    <span>Couleurs des Factures, Devis &amp; Bons de commande</span>
                  </div>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                    {(
                      [
                        { id: 'invoice', label: 'Factures', preview: 'FACTURE' },
                        { id: 'quote', label: 'Devis', preview: 'DEVIS' },
                        { id: 'order', label: 'Bons cmd.', preview: 'BON_COMMANDE' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setCommercialColorTarget(item.id);
                          setPreviewKind(item.preview);
                        }}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition ${
                          commercialColorTarget === item.id
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {COLOR_ROLE_LABELS.map((role) => {
                    const val = getEffectiveBucketColor(commercialColorTarget, role.field);
                    return (
                      <div key={role.field}>
                        <label className="block text-[10.5px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                          {role.label}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            disabled={!canEdit}
                            value={safePickerHex(val, role.fallback)}
                            onChange={(e) =>
                              updatePerDocColor(commercialColorTarget, role.field, e.target.value)
                            }
                            className="w-8 h-8 rounded border border-gray-200 dark:border-gray-700 cursor-pointer bg-transparent p-0.5 shrink-0"
                          />
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={val}
                            onChange={(e) =>
                              updatePerDocColor(commercialColorTarget, role.field, e.target.value)
                            }
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[11px] font-mono text-gray-900 dark:text-gray-100"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_PALETTES.slice(0, 4).map((pal) => (
                      <button
                        key={pal.label}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => applyPaletteToBucket(commercialColorTarget, pal)}
                        className="px-2 py-1 rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5 text-[10px] font-medium text-gray-700 dark:text-gray-200"
                      >
                        <span className="inline-flex">
                          <span className="w-2 h-2.5 rounded-l-xs" style={{ backgroundColor: pal.headerColor }} />
                          <span className="w-2 h-2.5 rounded-r-xs" style={{ backgroundColor: pal.accentColor }} />
                        </span>
                        <span>{pal.label}</span>
                      </button>
                    ))}
                  </div>
                  {canEdit && draft.usePerDocumentColors && (
                    <button
                      type="button"
                      onClick={() => resetBucketColors(commercialColorTarget)}
                      className="text-[10.5px] font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-gray-200 underline"
                    >
                      Réinitialiser aux couleurs globales
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Préfixe Facture
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.invoicePrefix || 'FAC'}
                    onChange={(e) => updateField('invoicePrefix', e.target.value)}
                    placeholder="FAC"
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-mono text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Préfixe Devis
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.quotePrefix || 'DEV'}
                    onChange={(e) => updateField('quotePrefix', e.target.value)}
                    placeholder="DEV"
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-mono text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Validité Devis
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.quoteValidityLabel || '30 jours'}
                    onChange={(e) => updateField('quoteValidityLabel', e.target.value)}
                    placeholder="30 jours"
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-gray-100">
                  <Landmark className="w-3.5 h-3.5" />
                  <span>Coordonnées bancaires &amp; Mobile Money (bas de facture)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Banque
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={draft.bankName || ''}
                      onChange={(e) => updateField('bankName', e.target.value)}
                      placeholder="Ex: CBAO Attijariwafa / Ecobank"
                      className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      RIB / IBAN
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={draft.bankIban || ''}
                      onChange={(e) => updateField('bankIban', e.target.value)}
                      placeholder="SN012 01001 036145210001 44"
                      className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs font-mono text-gray-900 dark:text-gray-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Wave / Orange Money / Compte marchand
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.mobileMoneyInfo || ''}
                    onChange={(e) => updateField('mobileMoneyInfo', e.target.value)}
                    placeholder="Ex: Wave / Orange Money : +221 77 000 00 00 (Code Marchand #12345)"
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Conditions de règlement — Factures
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={draft.invoicePaymentTerms || ''}
                  onChange={(e) => updateField('invoicePaymentTerms', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Conditions commerciales — Devis
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={draft.quotePaymentTerms || ''}
                  onChange={(e) => updateField('quotePaymentTerms', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Message de remerciement
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.thankYouText || ''}
                    onChange={(e) => updateField('thankYouText', e.target.value)}
                    placeholder="Merci pour votre confiance."
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Légende bloc signature / cachet
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.signatureCaption || ''}
                    onChange={(e) => updateField('signatureCaption', e.target.value)}
                    placeholder="La Direction Générale"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Pied de page légal personnalisé (factures &amp; devis)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.documentFooterText || ''}
                  onChange={(e) => updateField('documentFooterText', e.target.value)}
                  placeholder="Laisser vide pour générer automatiquement depuis Raison sociale, RCCM, NINEA & Contacts"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Mention fixe par défaut sur les devis (optionnel)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.quoteHeaderNote || ''}
                  onChange={(e) => updateField('quoteHeaderNote', e.target.value)}
                  placeholder="Ex: Prix exprimés en Francs CFA (XOF). Bon pour accord requis avant démarrage."
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Mention fixe par défaut sur les factures (optionnel)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.invoiceHeaderNote || ''}
                  onChange={(e) => updateField('invoiceHeaderNote', e.target.value)}
                  placeholder="Ex: En cas de retard de paiement, pénalités légales applicables."
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>
            </div>
          )}

          {/* TAB 4: REPORTS & PORTAL SYNC */}
          {tab === 'reports' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-gray-100">
                    <Palette className="w-3.5 h-3.5" />
                    <span>Couleurs des Rapports, PV, Contrats &amp; Déclarations</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewKind('RAPPORT')}
                    className="px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[10.5px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    Voir l’aperçu Rapport
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {COLOR_ROLE_LABELS.map((role) => {
                    const val = getEffectiveBucketColor('report', role.field);
                    return (
                      <div key={role.field}>
                        <label className="block text-[10.5px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                          {role.label}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            disabled={!canEdit}
                            value={safePickerHex(val, role.fallback)}
                            onChange={(e) => {
                              updatePerDocColor('report', role.field, e.target.value);
                              setPreviewKind('RAPPORT');
                            }}
                            className="w-8 h-8 rounded border border-gray-200 dark:border-gray-700 cursor-pointer bg-transparent p-0.5 shrink-0"
                          />
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={val}
                            onChange={(e) => updatePerDocColor('report', role.field, e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[11px] font-mono text-gray-900 dark:text-gray-100"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_PALETTES.slice(0, 4).map((pal) => (
                      <button
                        key={pal.label}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          applyPaletteToBucket('report', pal);
                          setPreviewKind('RAPPORT');
                        }}
                        className="px-2 py-1 rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-1.5 text-[10px] font-medium text-gray-700 dark:text-gray-200"
                      >
                        <span className="inline-flex">
                          <span className="w-2 h-2.5 rounded-l-xs" style={{ backgroundColor: pal.headerColor }} />
                          <span className="w-2 h-2.5 rounded-r-xs" style={{ backgroundColor: pal.accentColor }} />
                        </span>
                        <span>{pal.label}</span>
                      </button>
                    ))}
                  </div>
                  {canEdit && draft.usePerDocumentColors && (
                    <button
                      type="button"
                      onClick={() => resetBucketColors('report')}
                      className="text-[10.5px] font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-gray-200 underline"
                    >
                      Réinitialiser aux couleurs globales
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Surtitre institutionnel des Rapports, PV &amp; Ordres de Mission
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.reportHeaderLabel || ''}
                  onChange={(e) => updateField('reportHeaderLabel', e.target.value)}
                  placeholder="Ex: DIRECTION DES OPERATIONS · RAPPORT OFFICIEL"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Pied de page des Rapports, PV, Contrats &amp; Déclarations fiscales
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={draft.reportFooterText || ''}
                  onChange={(e) => updateField('reportFooterText', e.target.value)}
                  placeholder="Ex: Document confidentiel — Propriété exclusive de l'entreprise"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100"
                />
              </div>

              <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-gray-100">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Documents automatiquement personnalisés dans le Bureau Numérique</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-gray-600 dark:text-gray-400">
                  <li>· Factures clients, Devis commerciaux, Avoirs &amp; Bons de commande (CRM &amp; Portail Client)</li>
                  <li>· Devis événementiels, bons prestataires et devis de formation professionnelle</li>
                  <li>· Rapports de mission, rapports hebdomadaires/mensuels, PV de séance et Contrats OHADA</li>
                  <li>· Ordres de mission, Attestations officielles, Bulletins de paie RH et Déclarations SYSCOHADA</li>
                </ul>
              </div>
            </div>
          )}

          {/* Sync checkbox */}
          {canEdit && (
            <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncOrgBrand}
                  onChange={(e) => setSyncOrgBrand(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span>Synchroniser nom, logo &amp; coordonnées avec la Marque Blanche du portail</span>
              </label>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Live Document Preview */}
        <div className="xl:col-span-7 xl:sticky xl:top-4 space-y-4">
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-gray-500" />
              <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                Aperçu en direct de votre modèle
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
              {(
                [
                  { id: 'FACTURE', label: 'Facture' },
                  { id: 'DEVIS', label: 'Devis' },
                  { id: 'BON_COMMANDE', label: 'Bon de commande' },
                  { id: 'RAPPORT', label: 'Rapport' },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setPreviewKind(k.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                    previewKind === k.id
                      ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={downloadingReportPdf}
              onClick={() => {
                if (previewKind === 'RAPPORT') {
                  void handleDownloadSampleReportPdf();
                } else {
                  void downloadCommercialDocumentPdf(sampleCommercialDoc, draft);
                }
              }}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger exemple PDF</span>
            </button>
          </div>

          {draft.useCompanyIdentityOnly && !draft.companyDisplayName?.trim() && (
            <div className="px-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
              Renseignez le nom commercial et importez le logo de votre entreprise dans l’onglet « Identité &amp; Logo » pour personnaliser l’en-tête.
            </div>
          )}

          {previewKind === 'RAPPORT' ? (
            <div
              className="bg-white rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-xs"
              style={{ color: resolvedReportIssuer.textColorHex }}
            >
              <div
                className="px-6 py-5 text-white flex items-start justify-between gap-4"
                style={{ backgroundColor: resolvedReportIssuer.headerColorHex }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {resolvedReportIssuer.showLogoOnDocuments && resolvedReportIssuer.logoUrl ? (
                    <img
                      src={resolvedReportIssuer.logoUrl}
                      alt={resolvedReportIssuer.nomCommercial}
                      className="h-12 w-12 rounded-lg bg-white object-contain p-1 shrink-0"
                    />
                  ) : resolvedReportIssuer.showLogoOnDocuments ? (
                    <div
                      className="h-12 w-12 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 bg-white/15 border border-white/25"
                    >
                      {(resolvedReportIssuer.nomCommercial || 'EN').slice(0, 2).toUpperCase()}
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    <div
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: resolvedReportIssuer.accentColorHex }}
                    >
                      {resolvedReportIssuer.reportHeaderLabel || 'RAPPORT DE MISSION OFFICIEL'}
                    </div>
                    <h3 className="text-lg font-bold tracking-tight truncate">
                      {resolvedReportIssuer.nomCommercial.toUpperCase()}
                    </h3>
                    <div className="text-xs text-slate-200 truncate">
                      Mission de supervision et synthèse opérationnelle — T4 2026
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 text-xs">
                  <div className="font-bold tabular-nums">N° RPT-2026-014</div>
                  <div className="text-slate-200 tabular-nums">
                    {new Date().toLocaleDateString('fr-FR')}
                  </div>
                </div>
              </div>
              <div
                className="h-1"
                style={{ backgroundColor: resolvedReportIssuer.accentColorHex }}
              />

              <div className="p-6 space-y-5 text-xs">
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg p-3.5 border"
                  style={{
                    backgroundColor: resolvedReportIssuer.surfaceTintColorHex,
                    borderColor: `${resolvedReportIssuer.accentColorHex}55`,
                  }}
                >
                  <div>
                    <div
                      className="text-[10px] font-bold uppercase tracking-wider opacity-70"
                      style={{ color: resolvedReportIssuer.headerColorHex }}
                    >
                      Entité émettrice
                    </div>
                    <div className="font-bold mt-0.5">
                      {resolvedReportIssuer.raisonSociale}
                    </div>
                    <div className="opacity-80">
                      {[resolvedReportIssuer.rccm, resolvedReportIssuer.ninea ? `NINEA ${resolvedReportIssuer.ninea}` : '']
                        .filter(Boolean)
                        .join(' · ') || 'Identifiants légaux de l’entreprise'}
                    </div>
                  </div>
                  <div>
                    <div
                      className="text-[10px] font-bold uppercase tracking-wider opacity-70"
                      style={{ color: resolvedReportIssuer.headerColorHex }}
                    >
                      Cadre de la mission
                    </div>
                    <div className="font-semibold mt-0.5">
                      Direction des Opérations · Dakar / Régions
                    </div>
                    <div className="opacity-80 tabular-nums">
                      Période : 01/12/2026 au 05/12/2026 · Statut : Validé
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div
                    className="text-[11px] font-bold uppercase tracking-wider border-b pb-1"
                    style={{
                      color: resolvedReportIssuer.headerColorHex,
                      borderColor: resolvedReportIssuer.accentColorHex,
                    }}
                  >
                    1. Synthèse exécutive
                  </div>
                  <p className="leading-relaxed opacity-90">
                    Tous les rapports de mission, rapports hebdomadaires, procès-verbaux et contrats générés depuis le Bureau Numérique héritent automatiquement de ce papier à en-tête, de votre logo et de vos couleurs.
                  </p>
                </div>

                <div className="space-y-2">
                  <div
                    className="text-[11px] font-bold uppercase tracking-wider border-b pb-1"
                    style={{
                      color: resolvedReportIssuer.headerColorHex,
                      borderColor: resolvedReportIssuer.accentColorHex,
                    }}
                  >
                    2. Tableau récapitulatif des indicateurs
                  </div>
                  <div className="overflow-hidden rounded-lg border border-slate-200">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr
                          className="text-white"
                          style={{ backgroundColor: resolvedReportIssuer.tableHeaderColorHex }}
                        >
                          <th className="px-3 py-2 font-semibold">Indicateur</th>
                          <th className="px-3 py-2 font-semibold text-right">Objectif</th>
                          <th className="px-3 py-2 font-semibold text-right">Réalisé</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="px-3 py-2 border-t border-slate-200">Avancement livrables</td>
                          <td className="px-3 py-2 border-t border-slate-200 text-right tabular-nums">100 %</td>
                          <td className="px-3 py-2 border-t border-slate-200 text-right tabular-nums font-semibold">96 %</td>
                        </tr>
                        <tr style={{ backgroundColor: resolvedReportIssuer.surfaceTintColorHex }}>
                          <td className="px-3 py-2 border-t border-slate-200">Délais contractuels</td>
                          <td className="px-3 py-2 border-t border-slate-200 text-right tabular-nums">95 %</td>
                          <td className="px-3 py-2 border-t border-slate-200 text-right tabular-nums font-semibold">98 %</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {resolvedReportIssuer.showStampBlock && (
                  <div className="flex justify-end pt-2">
                    <div
                      className="text-center border rounded-lg px-5 py-3 min-w-[170px]"
                      style={{
                        backgroundColor: resolvedReportIssuer.surfaceTintColorHex,
                        borderColor: `${resolvedReportIssuer.accentColorHex}66`,
                      }}
                    >
                      <div
                        className="text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: resolvedReportIssuer.headerColorHex }}
                      >
                        {resolvedReportIssuer.signatureCaption || 'La Direction'}
                      </div>
                      {resolvedReportIssuer.stampImageUrl ? (
                        <img
                          src={resolvedReportIssuer.stampImageUrl}
                          alt="Cachet"
                          className="h-14 mx-auto my-1.5 object-contain"
                        />
                      ) : (
                        <div className="h-10 flex items-center justify-center text-[10px] opacity-60 italic">
                          <Stamp className="w-3.5 h-3.5 mr-1" /> Cachet / Signature
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div
                  className="pt-3 border-t flex items-center justify-between text-[10.5px] opacity-75"
                  style={{ borderColor: `${resolvedReportIssuer.accentColorHex}55` }}
                >
                  <span className="truncate">
                    {resolvedReportIssuer.reportFooterText ||
                      resolvedReportIssuer.pdfFooterText ||
                      [
                        resolvedReportIssuer.raisonSociale,
                        resolvedReportIssuer.siegeSocial,
                        resolvedReportIssuer.telephone,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                  </span>
                  <span className="tabular-nums shrink-0 ml-4">Page 1/1</span>
                </div>
              </div>
            </div>
          ) : (
            <CommercialDocumentSheet
              document={sampleCommercialDoc}
              overrideBranding={draft}
              showActionsBar={false}
            />
          )}
        </div>
      </div>
    </div>
  );
};
