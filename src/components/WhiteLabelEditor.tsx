import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  FileText,
  Globe,
  Mail,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import {
  applyRuntimeBrandingAndPrefs,
  applyShellThemeMode,
  getAccessibleButtonInk,
  getContrastRatio,
  hexWithAlpha,
  WHITE_LABEL_PRESETS,
} from '../lib/brandingTheme';
import { resolveMediaUrl } from '../lib/mediaAssets';
import { CompactImageUploader } from './ui/MediaAvatar';
import type {
  AuthSpace,
  NgoTerminologyConfig,
  OrgAdminOverviewPayload,
  OrgBorderRadiusPreset,
  OrganizationType,
  OrgSurfacePreset,
  OrgThemeConfig,
} from '../types';

const DEFAULT_NGO_TERMINOLOGY: NgoTerminologyConfig = {
  projectLabel: 'Projet',
  donorLabel: 'Bailleur',
  conventionLabel: 'Convention',
  beneficiaryLabel: 'Bénéficiaire',
  partnerLabel: 'Partenaire',
  countryOfficeLabel: 'Bureau pays',
  interventionZoneLabel: "Zone d'intervention",
};

interface WhiteLabelEditorProps {
  space: AuthSpace;
  initialTheme: OrgThemeConfig;
  canEdit?: boolean;
  onThemeSaved?: (theme: OrgThemeConfig, fullOverview?: OrgAdminOverviewPayload) => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

export const WhiteLabelEditor: React.FC<WhiteLabelEditorProps> = ({
  space,
  initialTheme,
  canEdit = true,
  onThemeSaved,
  onNotice,
  onError,
}) => {
  const [saving, setSaving] = useState(false);

  const [displayName, setDisplayName] = useState(initialTheme.displayName || '');
  const [brandSubtitle, setBrandSubtitle] = useState(initialTheme.brandSubtitle || '');
  const [logoUrl, setLogoUrl] = useState<string | undefined>(initialTheme.logoUrl);
  const [faviconUrl, setFaviconUrl] = useState<string | undefined>(initialTheme.faviconUrl);

  const [primaryColor, setPrimaryColor] = useState(initialTheme.primaryColor || '#ec7d43');
  const [secondaryColor, setSecondaryColor] = useState(initialTheme.secondaryColor || '#0B1F3A');
  const [cardBorderColor, setCardBorderColor] = useState(initialTheme.cardBorderColor || '');
  const [surfacePreset, setSurfacePreset] = useState<OrgSurfacePreset>(initialTheme.surfacePreset || 'ivory');
  const [borderRadiusPreset, setBorderRadiusPreset] = useState<OrgBorderRadiusPreset>(
    initialTheme.borderRadiusPreset || 'balanced',
  );
  const [defaultThemeMode, setDefaultThemeMode] = useState<'light' | 'dark' | 'system'>(
    initialTheme.defaultThemeMode || 'light',
  );
  const [useWhiteLabelColors, setUseWhiteLabelColors] = useState<boolean>(
    Boolean(initialTheme.useWhiteLabelColors),
  );

  const [customDomain, setCustomDomain] = useState(initialTheme.customDomain || '');
  const [supportEmail, setSupportEmail] = useState(initialTheme.supportEmail || '');
  const [supportPhone, setSupportPhone] = useState(initialTheme.supportPhone || '');
  const [legalEntityName, setLegalEntityName] = useState(initialTheme.legalEntityName || '');
  const [rccmNinea, setRccmNinea] = useState(initialTheme.rccmNinea || '');
  const [headquartersAddress, setHeadquartersAddress] = useState(initialTheme.headquartersAddress || '');
  const [pdfFooterText, setPdfFooterText] = useState(initialTheme.pdfFooterText || '');
  const [hidePlatformWatermark, setHidePlatformWatermark] = useState<boolean>(
    Boolean(initialTheme.hidePlatformWatermark),
  );
  const [loginHeadline, setLoginHeadline] = useState(initialTheme.loginHeadline || '');
  const [loginSubtitle, setLoginSubtitle] = useState(initialTheme.loginSubtitle || '');
  const [emailSenderName, setEmailSenderName] = useState(initialTheme.emailSenderName || '');
  const [emailReplyTo, setEmailReplyTo] = useState(initialTheme.emailReplyTo || '');

  const [organizationType, setOrganizationType] = useState<OrganizationType>(
    initialTheme.organizationType || 'ENTREPRISE',
  );
  const [memberLabel, setMemberLabel] = useState<'Collaborateur' | 'Agent'>(
    initialTheme.memberLabel || 'Collaborateur',
  );
  const [unitLabel, setUnitLabel] = useState<'Direction' | 'Département'>(
    initialTheme.unitLabel || 'Direction',
  );
  const [ngoTerminology, setNgoTerminology] = useState<NgoTerminologyConfig>(
    initialTheme.ngoTerminology || DEFAULT_NGO_TERMINOLOGY,
  );

  useEffect(() => {
    setDisplayName(initialTheme.displayName || '');
    setBrandSubtitle(initialTheme.brandSubtitle || '');
    setLogoUrl(initialTheme.logoUrl);
    setFaviconUrl(initialTheme.faviconUrl);
    setPrimaryColor(initialTheme.primaryColor || '#ec7d43');
    setSecondaryColor(initialTheme.secondaryColor || '#0B1F3A');
    setCardBorderColor(initialTheme.cardBorderColor || '');
    setSurfacePreset(initialTheme.surfacePreset || 'ivory');
    setBorderRadiusPreset(initialTheme.borderRadiusPreset || 'balanced');
    setDefaultThemeMode(initialTheme.defaultThemeMode || 'light');
    setUseWhiteLabelColors(Boolean(initialTheme.useWhiteLabelColors));
    setCustomDomain(initialTheme.customDomain || '');
    setSupportEmail(initialTheme.supportEmail || '');
    setSupportPhone(initialTheme.supportPhone || '');
    setLegalEntityName(initialTheme.legalEntityName || '');
    setRccmNinea(initialTheme.rccmNinea || '');
    setHeadquartersAddress(initialTheme.headquartersAddress || '');
    setPdfFooterText(initialTheme.pdfFooterText || '');
    setHidePlatformWatermark(Boolean(initialTheme.hidePlatformWatermark));
    setLoginHeadline(initialTheme.loginHeadline || '');
    setLoginSubtitle(initialTheme.loginSubtitle || '');
    setEmailSenderName(initialTheme.emailSenderName || '');
    setEmailReplyTo(initialTheme.emailReplyTo || '');
    setOrganizationType(initialTheme.organizationType || 'ENTREPRISE');
    setMemberLabel(initialTheme.memberLabel || 'Collaborateur');
    setUnitLabel(initialTheme.unitLabel || 'Direction');
    setNgoTerminology(initialTheme.ngoTerminology || DEFAULT_NGO_TERMINOLOGY);
  }, [initialTheme]);

  const btnInk = getAccessibleButtonInk(primaryColor);
  const btnContrast = getContrastRatio(primaryColor, btnInk);
  const resolvedPreviewLogo = resolveMediaUrl(logoUrl);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    onError?.('');
    onNotice?.('');
    try {
      const res = await fetch('/api/org-admin/theme', {
        method: 'PUT',
        headers: buildAuthHeaders(space, true),
        credentials: 'include',
        body: JSON.stringify({
          displayName: displayName.trim(),
          brandSubtitle: brandSubtitle.trim(),
          logoUrl: logoUrl || '',
          faviconUrl: faviconUrl || '',
          primaryColor,
          secondaryColor,
          cardBorderColor,
          surfacePreset,
          borderRadiusPreset,
          defaultThemeMode,
          useWhiteLabelColors,
          customDomain: customDomain.trim(),
          supportEmail: supportEmail.trim(),
          supportPhone: supportPhone.trim(),
          legalEntityName: legalEntityName.trim(),
          rccmNinea: rccmNinea.trim(),
          headquartersAddress: headquartersAddress.trim(),
          pdfFooterText: pdfFooterText.trim(),
          hidePlatformWatermark,
          loginHeadline: loginHeadline.trim(),
          loginSubtitle: loginSubtitle.trim(),
          emailSenderName: emailSenderName.trim(),
          emailReplyTo: emailReplyTo.trim(),
          organizationType,
          memberLabel,
          unitLabel,
          ngoTerminology: organizationType === 'ONG_ASSOCIATION' ? ngoTerminology : undefined,
        }),
      });
      const parsed = await readApiJson<OrgAdminOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        onError?.(parsed.data?.error || 'Impossible de sauvegarder la marque blanche.');
        return;
      }
      if (parsed.data.theme.defaultThemeMode) {
        applyShellThemeMode(parsed.data.theme.defaultThemeMode);
      }
      applyRuntimeBrandingAndPrefs({
        orgTheme: parsed.data.theme,
        isAuthenticated: true,
      });
      onThemeSaved?.(parsed.data.theme, parsed.data);
      onNotice?.('Marque blanche appliquée en direct sur toute la plateforme et les exports PDF.');
    } catch {
      onError?.('Erreur réseau lors de l’enregistrement de la marque blanche.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (!canEdit) return;
    setSaving(true);
    onError?.('');
    onNotice?.('');
    try {
      const res = await fetch('/api/org-admin/theme/reset', {
        method: 'POST',
        headers: buildAuthHeaders(space, true),
        credentials: 'include',
      });
      const parsed = await readApiJson<OrgAdminOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        onError?.(parsed.data?.error || 'Réinitialisation impossible.');
        return;
      }
      applyRuntimeBrandingAndPrefs({
        orgTheme: parsed.data.theme,
        isAuthenticated: true,
      });
      onThemeSaved?.(parsed.data.theme, parsed.data);
      onNotice?.('Identité marque blanche réinitialisée aux réglages par défaut.');
    } catch {
      onError?.('Erreur réseau lors de la réinitialisation.');
    } finally {
      setSaving(false);
    }
  }

  const previewSurfaceBg =
    surfacePreset === 'slate'
      ? '#f1f5f9'
      : surfacePreset === 'pure'
      ? '#ffffff'
      : surfacePreset === 'sand'
      ? '#f4efe6'
      : '#f7f3ea';

  const previewRadiusClass =
    borderRadiusPreset === 'sharp'
      ? 'rounded-md'
      : borderRadiusPreset === 'rounded'
      ? 'rounded-2xl'
      : 'rounded-xl';

  const previewBorderColor = cardBorderColor
    ? hexWithAlpha(cardBorderColor, 0.55)
    : useWhiteLabelColors
    ? hexWithAlpha(primaryColor, 0.38)
    : 'rgba(209, 118, 62, 0.36)';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEFT: Configuration Form */}
      <form onSubmit={(e) => void handleSave(e)} className="xl:col-span-7 space-y-5">
        {/* Quick Presets */}
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
                <span>Thèmes Marque Blanche prêts à l’emploi</span>
              </h3>
              <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                Appliquez instantanément une charte sectorielle puis ajustez chaque détail.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[color:var(--bjork-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={useWhiteLabelColors}
                disabled={!canEdit}
                onChange={(e) => setUseWhiteLabelColors(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--bjork-accent)]"
              />
              <span>Activer les couleurs personnalisées</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {WHITE_LABEL_PRESETS.map((preset) => {
              const selected =
                useWhiteLabelColors &&
                primaryColor.toLowerCase() === preset.primaryColor.toLowerCase() &&
                surfacePreset === preset.surfacePreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => {
                    setPrimaryColor(preset.primaryColor);
                    setSecondaryColor(preset.secondaryColor);
                    setCardBorderColor(preset.cardBorderColor);
                    setSurfacePreset(preset.surfacePreset);
                    setBorderRadiusPreset(preset.borderRadiusPreset);
                    setUseWhiteLabelColors(preset.id !== 'teranex_copper');
                  }}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)]'
                      : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] hover:bg-[var(--bjork-surface-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: preset.secondaryColor }}
                    />
                    <span className="font-bold text-[color:var(--bjork-text)] truncate">{preset.label}</span>
                  </div>
                  <div className="text-[11px] text-[color:var(--bjork-text-muted)] line-clamp-2">
                    {preset.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Identity & Assets */}
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4 text-xs">
          <div className="pb-2.5 border-b border-[color:var(--bjork-border)]">
            <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
              <Palette className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
              <span>Identité visuelle, Logo &amp; Favicon</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]">
              <CompactImageUploader
                label="Logo principal de l’organisation"
                variant="logo"
                name={displayName || initialTheme.displayName}
                currentUrl={logoUrl}
                onUpload={(dataUrl) => setLogoUrl(dataUrl)}
                onRemove={() => setLogoUrl(undefined)}
                onError={(msg) => onError?.(msg)}
              />
            </div>
            <div className="p-3 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]">
              <CompactImageUploader
                label="Favicon navigateur (onglet web)"
                variant="logo"
                name={displayName || 'Favicon'}
                currentUrl={faviconUrl}
                onUpload={(dataUrl) => setFaviconUrl(dataUrl)}
                onRemove={() => setFaviconUrl(undefined)}
                onError={(msg) => onError?.(msg)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Nom commercial affiché (Portail &amp; PDF)
              </label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Sous-titre / Slogan barre latérale
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={brandSubtitle}
                onChange={(e) => setBrandSubtitle(e.target.value)}
                placeholder="Ex. Portail Digital Collaboratif"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
          </div>

          {/* Colors & Geometry */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-[color:var(--bjork-border)]">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Couleur primaire (Boutons &amp; Accent)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!canEdit}
                  value={primaryColor}
                  onChange={(e) => {
                    setPrimaryColor(e.target.value);
                    setUseWhiteLabelColors(true);
                  }}
                  className="h-9 w-12 rounded border border-[color:var(--bjork-border)] bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  disabled={!canEdit}
                  value={primaryColor}
                  onChange={(e) => {
                    setPrimaryColor(e.target.value);
                    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) setUseWhiteLabelColors(true);
                  }}
                  className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] font-mono"
                />
              </div>
              <div className="text-[11px] mt-1 text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                Contraste bouton : {btnContrast}:1 ({btnContrast >= 4.5 ? 'WCAG AA' : 'Lisible'})
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Couleur secondaire (En-têtes PDF)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!canEdit}
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value)}
                  className="h-9 w-12 rounded border border-[color:var(--bjork-border)] bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  disabled={!canEdit}
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value)}
                  className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Couleur bordure des cartes (Optionnel)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!canEdit}
                  value={cardBorderColor || primaryColor}
                  onChange={(e) => setCardBorderColor(e.target.value)}
                  className="h-9 w-12 rounded border border-[color:var(--bjork-border)] bg-transparent cursor-pointer"
                />
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setCardBorderColor('')}
                  className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-medium)] hover:text-[color:var(--bjork-text)] font-medium truncate"
                >
                  {cardBorderColor ? cardBorderColor : 'Défaut cuivre'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Fond de surface (Mode clair)
              </label>
              <select
                disabled={!canEdit}
                value={surfacePreset}
                onChange={(e) => setSurfacePreset(e.target.value as OrgSurfacePreset)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="ivory">Ivoire chaleureux (Signature)</option>
                <option value="slate">Ardoise institutionnelle</option>
                <option value="pure">Blanc pur haute netteté</option>
                <option value="sand">Sable doré doux</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Rayon des cartes
              </label>
              <select
                disabled={!canEdit}
                value={borderRadiusPreset}
                onChange={(e) => setBorderRadiusPreset(e.target.value as OrgBorderRadiusPreset)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="sharp">Carré professionnel</option>
                <option value="balanced">Équilibré (Standard)</option>
                <option value="rounded">Arrondi moderne</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Thème par défaut organisation
              </label>
              <select
                disabled={!canEdit}
                value={defaultThemeMode}
                onChange={(e) => setDefaultThemeMode(e.target.value as 'light' | 'dark' | 'system')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="light">Clair (Jour)</option>
                <option value="dark">Sombre (Obsidian)</option>
                <option value="system">Selon appareil</option>
              </select>
            </div>
          </div>
        </div>

        {/* Custom Domain, Legal Info & PDF Watermark */}
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4 text-xs">
          <div className="pb-2.5 border-b border-[color:var(--bjork-border)] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
              <span>Domaine personnalisé, Mentions légales &amp; Exports PDF</span>
            </h3>
            <label className="inline-flex items-center gap-2 font-semibold text-[color:var(--bjork-text)] cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={hidePlatformWatermark}
                onChange={(e) => setHidePlatformWatermark(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--bjork-accent)]"
              />
              <span>Marque blanche pure (masquer mention éditeur)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Domaine personnalisé (CNAME)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="intranet.votre-entreprise.sn"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] font-mono"
              />
              <div className="text-[11px] text-[color:var(--bjork-text-muted)] mt-1">
                {customDomain.includes('.') ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Routage CNAME configuré vers votre tenant
                  </span>
                ) : (
                  'Saisissez un domaine complet pour activer le routage.'
                )}
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Raison sociale officielle (Pieds de page &amp; Factures)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={legalEntityName}
                onChange={(e) => setLegalEntityName(e.target.value)}
                placeholder="Ex. GROUPE HORIZON SA"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                NINEA / RCCM / Agrément
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={rccmNinea}
                onChange={(e) => setRccmNinea(e.target.value)}
                placeholder="NINEA 0000000 · RCCM SN.DKR..."
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Adresse du siège social
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={headquartersAddress}
                onChange={(e) => setHeadquartersAddress(e.target.value)}
                placeholder="Plateau, Dakar, Sénégal"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                E-mail support organisation
              </label>
              <input
                type="email"
                disabled={!canEdit}
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="support@monentreprise.sn"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Téléphone support
              </label>
              <input
                type="tel"
                disabled={!canEdit}
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="+221 33 000 00 00"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Nom d’expéditeur des notifications e-mail
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={emailSenderName}
                onChange={(e) => setEmailSenderName(e.target.value)}
                placeholder="Portail RH Groupe Horizon"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Adresse de réponse (Reply-To)
              </label>
              <input
                type="email"
                disabled={!canEdit}
                value={emailReplyTo}
                onChange={(e) => setEmailReplyTo(e.target.value)}
                placeholder="noreply@monentreprise.sn"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[color:var(--bjork-border)]">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Titre d’accueil page de connexion
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={loginHeadline}
                onChange={(e) => setLoginHeadline(e.target.value)}
                placeholder="Accédez à votre espace sécurisé"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Mention pied de page documents PDF
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={pdfFooterText}
                onChange={(e) => setPdfFooterText(e.target.value)}
                placeholder="Ex. Document confidentiel — Direction Générale"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>
          </div>
        </div>

        {/* Business Terminology & Sector */}
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4 text-xs">
          <div className="pb-2.5 border-b border-[color:var(--bjork-border)]">
            <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
              <span>Typologie d’organisation &amp; Vocabulaire métier</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Type d’organisation
              </label>
              <select
                disabled={!canEdit}
                value={organizationType}
                onChange={(e) => setOrganizationType(e.target.value as OrganizationType)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="ENTREPRISE">Entreprise privée</option>
                <option value="ADMINISTRATION">Administration / Institution</option>
                <option value="ONG_ASSOCIATION">ONG / Association (Pack ONG)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Libellé membres
              </label>
              <select
                disabled={!canEdit}
                value={memberLabel}
                onChange={(e) => setMemberLabel(e.target.value as 'Collaborateur' | 'Agent')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="Collaborateur">Collaborateur</option>
                <option value="Agent">Agent</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Libellé entités
              </label>
              <select
                disabled={!canEdit}
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value as 'Direction' | 'Département')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              >
                <option value="Direction">Direction</option>
                <option value="Département">Département</option>
              </select>
            </div>
          </div>

          {organizationType === 'ONG_ASSOCIATION' && (
            <div className="p-3.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] space-y-2.5">
              <div className="font-bold text-[color:var(--bjork-text)]">Terminologie ONG personnalisée</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ['projectLabel', 'Projet'],
                    ['donorLabel', 'Bailleur'],
                    ['conventionLabel', 'Convention'],
                    ['beneficiaryLabel', 'Bénéficiaire'],
                    ['partnerLabel', 'Partenaire'],
                    ['countryOfficeLabel', 'Bureau pays'],
                    ['interventionZoneLabel', "Zone d'intervention"],
                  ] as const
                ).map(([key, fallback]) => (
                  <input
                    key={key}
                    type="text"
                    disabled={!canEdit}
                    value={ngoTerminology[key]}
                    onChange={(e) =>
                      setNgoTerminology((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    placeholder={fallback}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text)]"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleReset()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser le thème par défaut</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50"
              style={{
                backgroundColor: useWhiteLabelColors ? primaryColor : 'var(--bjork-accent)',
                color: useWhiteLabelColors ? btnInk : '#ffffff',
              }}
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Application en cours...' : 'Appliquer la marque blanche'}</span>
            </button>
          </div>
        )}
      </form>

      {/* RIGHT: Live Interactive Preview */}
      <div className="xl:col-span-5 xl:sticky xl:top-24 space-y-4">
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[color:var(--bjork-border)]">
            <div className="flex items-center gap-2 text-sm font-bold text-[color:var(--bjork-text)]">
              <Eye className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
              <span>Aperçu Marque Blanche en direct</span>
            </div>
            <span className="text-[11px] font-medium text-[color:var(--bjork-text-muted)]">
              Portail · PDF · Domaine
            </span>
          </div>

          {/* Browser Chrome Mock */}
          <div
            className="overflow-hidden border shadow-sm"
            style={{
              borderColor: previewBorderColor,
              borderRadius:
                borderRadiusPreset === 'sharp' ? '6px' : borderRadiusPreset === 'rounded' ? '16px' : '12px',
              backgroundColor: previewSurfaceBg,
            }}
          >
            {/* Browser tab + address bar */}
            <div className="px-3 py-2 bg-slate-900 text-slate-200 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                {faviconUrl || resolvedPreviewLogo ? (
                  <img
                    src={faviconUrl || resolvedPreviewLogo}
                    alt="Favicon"
                    className="h-3.5 w-3.5 rounded-xs object-cover shrink-0"
                  />
                ) : (
                  <span
                    className="h-3 w-3 rounded-xs shrink-0"
                    style={{ backgroundColor: primaryColor }}
                  />
                )}
                <span className="font-semibold truncate">{displayName || 'Portail Client'}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-400 truncate max-w-[160px]">
                {customDomain || 'portail.terangaprestige.sn'}
              </span>
            </div>

            {/* Mini App Frame */}
            <div className="grid grid-cols-12 min-h-[210px]">
              {/* Mini Sidebar */}
              <div
                className="col-span-4 p-2.5 border-r flex flex-col justify-between bg-white/80"
                style={{ borderColor: previewBorderColor }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    {resolvedPreviewLogo ? (
                      <img
                        src={resolvedPreviewLogo}
                        alt="Logo"
                        className="h-7 w-7 rounded-md object-contain bg-white border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div
                        className="h-7 w-7 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0"
                        style={{ backgroundColor: primaryColor, color: btnInk }}
                      >
                        {(displayName || 'TP').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-900 truncate">
                        {displayName || 'Organisation'}
                      </div>
                      <div className="text-[9px] text-slate-500 truncate">
                        {brandSubtitle || 'Portail métier'}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className="px-2 py-1.5 rounded-md text-[10px] font-semibold flex items-center gap-1.5 border"
                      style={{
                        backgroundColor: hexWithAlpha(primaryColor, 0.12),
                        borderColor: hexWithAlpha(primaryColor, 0.3),
                        color: '#0f172a',
                      }}
                    >
                      <span
                        className="h-2.5 w-1 rounded-full"
                        style={{ backgroundColor: primaryColor }}
                      />
                      <span className="truncate">Tableau de bord</span>
                    </div>
                    <div className="px-2 py-1 text-[10px] text-slate-600 truncate">
                      {memberLabel}s &amp; {unitLabel}s
                    </div>
                    <div className="px-2 py-1 text-[10px] text-slate-600 truncate">
                      Documents &amp; Contrats
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/70 text-[9px] text-slate-500 truncate">
                  {hidePlatformWatermark
                    ? legalEntityName || displayName
                    : 'Propulsé par Teranex Digital'}
                </div>
              </div>

              {/* Mini Canvas */}
              <div className="col-span-8 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-slate-900 truncate">
                      Espace {displayName || 'Organisation'}
                    </div>
                    <div className="text-[9px] text-slate-500 truncate">
                      {supportEmail || 'support@organisation.sn'}
                    </div>
                  </div>
                  <span
                    className="px-2.5 py-1 rounded-md text-[10px] font-semibold shrink-0"
                    style={{
                      backgroundColor: useWhiteLabelColors ? primaryColor : '#ec7d43',
                      color: useWhiteLabelColors ? btnInk : '#ffffff',
                    }}
                  >
                    Nouvelle action
                  </span>
                </div>

                <div
                  className={`p-2.5 bg-white border ${previewRadiusClass}`}
                  style={{ borderColor: previewBorderColor }}
                >
                  <div className="text-[10px] text-slate-500">Activité du mois</div>
                  <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    148 dossiers validés
                  </div>
                </div>

                {/* Mini PDF Letterhead Preview */}
                <div
                  className={`overflow-hidden bg-white border ${previewRadiusClass}`}
                  style={{ borderColor: previewBorderColor }}
                >
                  <div
                    className="px-2.5 py-1.5 text-white flex items-center justify-between"
                    style={{ backgroundColor: secondaryColor }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="text-[10px] font-bold truncate">
                        {(displayName || 'ORGANISATION').toUpperCase()}
                      </span>
                    </div>
                    <span className="text-[9px] opacity-80">PDF / Facture</span>
                  </div>
                  <div
                    className="h-[2px]"
                    style={{ backgroundColor: useWhiteLabelColors ? primaryColor : '#d4af37' }}
                  />
                  <div className="px-2.5 py-1.5 text-[9.5px] text-slate-600 space-y-0.5">
                    <div className="font-semibold text-slate-800 truncate">
                      {legalEntityName || displayName} {rccmNinea ? `· ${rccmNinea}` : ''}
                    </div>
                    <div className="truncate">
                      {pdfFooterText || headquartersAddress || 'En-tête & pied de page officiels'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[11px] text-[color:var(--bjork-text-muted)] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[color:var(--bjork-text)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Portée de l’application Marque Blanche</span>
            </div>
            <p>
              Une fois enregistrée, la marque blanche s’applique immédiatement à tous les comptes de{' '}
              <strong className="text-[color:var(--bjork-text)]">{displayName || initialTheme.displayName}</strong>{' '}
              (barre latérale, onglet navigateur, boutons, cartes, écran de connexion et exports PDF).
            </p>
            <div className="flex items-center gap-1.5 pt-0.5 text-[color:var(--bjork-text-medium)]">
              <Mail className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Expéditeur : {emailSenderName || displayName || 'Teranga Prestige'} ({emailReplyTo || supportEmail || '—'})
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
