import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSignature,
  Globe,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import { buildAuthHeaders } from '../lib/authHeaders';
import {
  ACCENT_PRESET_COLORS,
  applyRuntimeBrandingAndPrefs,
  applyShellThemeMode,
} from '../lib/brandingTheme';
import { CompactImageUploader, ProfileAvatar } from './ui/MediaAvatar';
import { WhiteLabelEditor } from './WhiteLabelEditor';
import type {
  AuthSessionSummary,
  NgoRoleCode,
  NotificationPreferences,
  OrgThemeConfig,
  SettingsAccentPreset,
  SettingsBorderRadiusStyle,
  SettingsCardBorderStyle,
  SettingsCurrencyDisplay,
  SettingsDateFormat,
  SettingsFontScale,
  SettingsOverviewPayload,
  SettingsThemePreference,
  SettingsUserAccountSummary,
  UserAccountStatus,
  UserSettingsPreferences,
} from '../types';

type SettingsTabId = 'account' | 'personalization' | 'whitelabel' | 'security' | 'notifications' | 'access';

interface SettingsModuleProps {
  session: AuthSessionSummary;
  allowedSections: string[];
  onSessionUpdated: (patch: Partial<AuthSessionSummary>) => void;
  onOrgModulesUpdated?: (enabledModules: string[]) => void;
  onWhiteLabelUpdated?: (theme: OrgThemeConfig) => void;
  onPreferencesUpdated?: (prefs: UserSettingsPreferences) => void;
  onOpenOrgAdmin?: () => void;
}

const NGO_ROLE_LABELS: Record<NgoRoleCode, string> = {
  NGO_COUNTRY_DIRECTOR: 'Directeur Pays ONG',
  NGO_PROJECT_MANAGER: 'Chef de Projet ONG',
  NGO_FINANCE_ADMIN: 'Responsable Finance ONG',
  NGO_MEAL: 'Responsable MEAL',
  NGO_FIELD_AGENT: 'Agent de Terrain',
  NGO_DONOR: 'Bailleur (Lecture)',
  NGO_PARTNER: 'Partenaire ONG',
  NGO_BOARD: 'Conseil / Gouvernance',
  NGO_AUDITOR: 'Auditeur ONG',
  NGO_VOLUNTEER: 'Volontaire / Bénévole',
};

function formatDateFr(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPasswordStrength(pwd: string): { score: number; label: string; barColor: string } {
  if (!pwd) return { score: 0, label: 'Aucun mot de passe saisi', barColor: 'bg-slate-300 dark:bg-slate-700' };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { score: 1, label: 'Faible (min. 8 caractères recommandés)', barColor: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Moyen — ajoutez majuscules et chiffres', barColor: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Solide', barColor: 'bg-emerald-500' };
  return { score: 4, label: 'Très élevé', barColor: 'bg-emerald-600' };
}

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  session,
  allowedSections,
  onSessionUpdated,
  onOrgModulesUpdated,
  onWhiteLabelUpdated,
  onPreferencesUpdated,
  onOpenOrgAdmin,
}) => {
  const [tab, setTab] = useState<SettingsTabId>('account');
  const [data, setData] = useState<SettingsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Account & Profile state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [site, setSite] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [emailSignatureDraft, setEmailSignatureDraft] = useState('');

  // Preferences & Notifications state
  const [prefs, setPrefs] = useState<UserSettingsPreferences | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences | null>(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);

  // Access management state (admin)
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [editingAccessUser, setEditingAccessUser] = useState<SettingsUserAccountSummary | null>(null);
  const [editAccessMode, setEditAccessMode] = useState<'ROLE_DEFAULT' | 'CUSTOM'>('ROLE_DEFAULT');
  const [editCustomSections, setEditCustomSections] = useState<string[]>([]);

  // Reset password modal
  const [resetPwdUser, setResetPwdUser] = useState<SettingsUserAccountSummary | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [resetRevokeSessions, setResetRevokeSessions] = useState(true);

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserProfileKey, setNewUserProfileKey] = useState('intranet:EMPLOYEE');
  const [newUserNgoRole, setNewUserNgoRole] = useState<NgoRoleCode | ''>('');
  const [newUserJobTitle, setNewUserJobTitle] = useState('');
  const [newUserDepartment, setNewUserDepartment] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserAccessMode, setNewUserAccessMode] = useState<'ROLE_DEFAULT' | 'CUSTOM'>('ROLE_DEFAULT');
  const [newUserCustomSections, setNewUserCustomSections] = useState<string[]>([
    'dashboard',
    'settings',
    'comms',
    'tasks',
    'planning',
  ]);

  // Org modules draft
  const [orgModulesDraft, setOrgModulesDraft] = useState<string[]>([]);

  const hydrateFromPayload = useCallback((payload: SettingsOverviewPayload) => {
    setData(payload);
    setName(payload.profile.name);
    setEmail(payload.profile.email);
    setPhone(payload.profile.phone || '');
    setJobTitle(payload.profile.jobTitle || '');
    setDepartment(payload.profile.department || '');
    setSite(payload.profile.site || '');
    setAvatarUrl(payload.profile.avatarUrl);
    setEmailSignatureDraft(payload.preferences.emailSignature || '');
    setPrefs(payload.preferences);
    setNotifPrefs(payload.notificationPreferences);
    setOrgModulesDraft(payload.orgEnabledModules || []);
  }, []);

  const loadSettings = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/settings/overview', {
          headers: buildAuthHeaders(session.space, false),
          credentials: 'include',
        });
        const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
        if (!res.ok || !parsed.data) {
          setError(parsed.data?.error || 'Impossible de charger les paramètres.');
          return;
        }
        hydrateFromPayload(parsed.data);
        applyRuntimeBrandingAndPrefs({
          orgTheme: parsed.data.whiteLabel,
          userPrefs: parsed.data.preferences,
          isAuthenticated: true,
        });
      } catch {
        setError('Erreur réseau lors du chargement des paramètres.');
      } finally {
        setLoading(false);
      }
    },
    [hydrateFromPayload, session.space],
  );

  useEffect(() => {
    void loadSettings(false);
  }, [loadSettings]);

  function applyShellTheme(themeMode: SettingsThemePreference) {
    applyShellThemeMode(themeMode);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/settings/profile', {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          jobTitle: jobTitle.trim(),
          department: department.trim(),
          site: site.trim(),
          avatarUrl: avatarUrl ?? null,
        }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Impossible d’enregistrer le profil.');
        return;
      }
      hydrateFromPayload(parsed.data);
      onSessionUpdated({
        name: parsed.data.profile.name,
        email: parsed.data.profile.email,
        subtitle: parsed.data.profile.jobTitle,
        avatarUrl: parsed.data.profile.avatarUrl,
      });
      setNotice('Profil et informations de compte mis à jour.');
    } catch {
      setError('Erreur réseau lors de l’enregistrement du profil.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(nextDataUrl: string | null) {
    setAvatarUrl(nextDataUrl ?? undefined);
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/settings/profile', {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ avatarUrl: nextDataUrl }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de mettre à jour la photo.');
        return;
      }
      hydrateFromPayload(parsed.data);
      onSessionUpdated({ avatarUrl: parsed.data.profile.avatarUrl });
      setNotice(nextDataUrl ? 'Photo de profil mise à jour.' : 'Photo de profil supprimée.');
    } catch {
      setError('Erreur réseau lors de la mise à jour de la photo.');
    } finally {
      setSaving(false);
    }
  }

  async function savePreferences(nextPrefs?: Partial<UserSettingsPreferences>, nextNotif?: Partial<NotificationPreferences>) {
    if (!prefs || !notifPrefs) return;
    setSaving(true);
    setError('');
    setNotice('');
    const mergedPrefs = { ...prefs, ...(nextPrefs || {}) };
    const mergedNotif = { ...notifPrefs, ...(nextNotif || {}) };
    setPrefs(mergedPrefs);
    setNotifPrefs(mergedNotif);
    if (nextPrefs?.themeMode) {
      applyShellTheme(nextPrefs.themeMode);
    }
    applyRuntimeBrandingAndPrefs({
      orgTheme: data?.whiteLabel,
      userPrefs: mergedPrefs,
      isAuthenticated: true,
    });
    onPreferencesUpdated?.(mergedPrefs);
    try {
      const res = await fetch('/api/settings/preferences', {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          ...mergedPrefs,
          notificationPreferences: mergedNotif,
        }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de sauvegarder les préférences.');
        return;
      }
      hydrateFromPayload(parsed.data);
      applyRuntimeBrandingAndPrefs({
        orgTheme: parsed.data.whiteLabel,
        userPrefs: parsed.data.preferences,
        isAuthenticated: true,
      });
      onPreferencesUpdated?.(parsed.data.preferences);
      setNotice('Préférences et personnalisation enregistrées.');
    } catch {
      setError('Erreur réseau lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPreferences() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/settings/preferences/reset', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Réinitialisation impossible.');
        return;
      }
      hydrateFromPayload(parsed.data);
      applyShellTheme(parsed.data.preferences.themeMode);
      applyRuntimeBrandingAndPrefs({
        orgTheme: parsed.data.whiteLabel,
        userPrefs: parsed.data.preferences,
        isAuthenticated: true,
      });
      onPreferencesUpdated?.(parsed.data.preferences);
      setNotice('Préférences d’interface réinitialisées par défaut.');
    } catch {
      setError('Erreur réseau lors de la réinitialisation.');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportPersonalData() {
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/settings/export-personal-data', {
        headers: buildAuthHeaders(session.space, false),
        credentials: 'include',
      });
      const parsed = await readApiJson<Record<string, unknown>>(res);
      if (!res.ok || !parsed.data) {
        setError('Impossible d’exporter vos données personnelles.');
        return;
      }
      const blob = new Blob([JSON.stringify(parsed.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mes_donnees_personnelles_${session.userId}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Archive JSON de vos données personnelles téléchargée.');
    } catch {
      setError('Erreur lors de l’export RGPD.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPassword.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmation ne correspond pas au nouveau mot de passe.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/settings/password', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const parsed = await readApiJson<{ ok?: boolean; message?: string; overview?: SettingsOverviewPayload; error?: string }>(res);
      if (!res.ok || !parsed.data?.ok) {
        setError(parsed.data?.error || 'Échec de modification du mot de passe.');
        return;
      }
      if (parsed.data.overview) hydrateFromPayload(parsed.data.overview);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(parsed.data.message || 'Mot de passe modifié avec succès.');
    } catch {
      setError('Erreur réseau lors du changement de mot de passe.');
    } finally {
      setSaving(false);
    }
  }

  async function revokeSessions(mode: 'ONE' | 'ALL_OTHERS', sessionIdPrefix?: string) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/settings/sessions/revoke', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ mode, sessionIdPrefix }),
      });
      const parsed = await readApiJson<{ revokedCount?: number; overview?: SettingsOverviewPayload; error?: string }>(res);
      if (!res.ok) {
        setError(parsed.data?.error || 'Impossible de révoquer la session.');
        return;
      }
      if (parsed.data?.overview) hydrateFromPayload(parsed.data.overview);
      setNotice(`${parsed.data?.revokedCount || 0} autre(s) session(s) révoquée(s).`);
    } catch {
      setError('Erreur réseau lors de la révocation.');
    } finally {
      setSaving(false);
    }
  }

  async function patchUserAccess(
    target: SettingsUserAccountSummary,
    patch: {
      role?: string;
      ngoRole?: NgoRoleCode | null;
      status?: UserAccountStatus;
      accessMode?: 'ROLE_DEFAULT' | 'CUSTOM';
      customSections?: string[];
    },
    successMsg: string,
  ) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/settings/access/users/${encodeURIComponent(target.userId)}`, {
        method: 'PATCH',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ space: target.space, ...patch }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de modifier les accès.');
        return false;
      }
      hydrateFromPayload(parsed.data);
      if (target.userId === session.userId) {
        onSessionUpdated({
          role: patch.role ?? session.role,
          ngoRole: patch.ngoRole === null ? undefined : patch.ngoRole ?? session.ngoRole,
          accessMode: parsed.data.effectiveAccessMode,
          customAllowedSections: parsed.data.effectiveCustomSections,
        });
      }
      setNotice(successMsg);
      return true;
    } catch {
      setError('Erreur réseau lors de la mise à jour des accès.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function submitResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPwdUser) return;
    if (resetPwdValue.length < 8) {
      setError('Le mot de passe temporaire doit contenir au moins 8 caractères.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/settings/access/users/${encodeURIComponent(resetPwdUser.userId)}/reset-password`, {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          space: resetPwdUser.space,
          newPassword: resetPwdValue,
          revokeActiveSessions: resetRevokeSessions,
        }),
      });
      const parsed = await readApiJson<{ message?: string; overview?: SettingsOverviewPayload; error?: string }>(res);
      if (!res.ok) {
        setError(parsed.data?.error || 'Échec de réinitialisation.');
        return;
      }
      if (parsed.data?.overview) hydrateFromPayload(parsed.data.overview);
      setNotice(parsed.data?.message || 'Mot de passe réinitialisé.');
      setResetPwdUser(null);
      setResetPwdValue('');
    } catch {
      setError('Erreur réseau.');
    } finally {
      setSaving(false);
    }
  }

  function defaultCustomSectionsForProfile(profileKey: string): string[] {
    if (profileKey === 'accounting:READ_ONLY') {
      return ['dashboard', 'accounting', 'crm', 'notifications', 'settings'];
    }
    if (profileKey.startsWith('accounting:')) {
      return ['dashboard', 'accounting', 'crm', 'doc_templates', 'ged', 'notifications', 'settings'];
    }
    return ['dashboard', 'settings', 'comms', 'tasks', 'planning'];
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const [targetSpace, targetRole] = newUserProfileKey.split(':') as ['intranet' | 'accounting', string];
    try {
      const res = await fetch('/api/settings/access/users', {
        method: 'POST',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({
          space: targetSpace,
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          role: targetRole,
          ngoRole: targetSpace === 'intranet' ? newUserNgoRole || undefined : undefined,
          jobTitle: newUserJobTitle.trim(),
          department: newUserDepartment.trim(),
          phone: newUserPhone.trim(),
          password: newUserPassword,
          accessMode: newUserAccessMode,
          customSections: newUserAccessMode === 'CUSTOM' ? newUserCustomSections : undefined,
        }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Création du compte impossible.');
        return;
      }
      hydrateFromPayload(parsed.data);
      setCreateOpen(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserProfileKey('intranet:EMPLOYEE');
      setNewUserNgoRole('');
      setNewUserJobTitle('');
      setNewUserDepartment('');
      setNewUserPhone('');
      setNewUserPassword('');
      setNewUserAccessMode('ROLE_DEFAULT');
      setNewUserCustomSections(['dashboard', 'settings', 'comms', 'tasks', 'planning']);
      setNotice(`Compte et accès créés pour ${newUserName.trim()}.`);
    } catch {
      setError('Erreur réseau lors de la création du compte.');
    } finally {
      setSaving(false);
    }
  }

  async function saveOrgModules(nextModules: string[]) {
    setOrgModulesDraft(nextModules);
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/settings/access/org-modules', {
        method: 'PUT',
        headers: buildAuthHeaders(session.space, true),
        credentials: 'include',
        body: JSON.stringify({ enabledModules: nextModules }),
      });
      const parsed = await readApiJson<SettingsOverviewPayload & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        setError(parsed.data?.error || 'Impossible de mettre à jour les modules.');
        return;
      }
      hydrateFromPayload(parsed.data);
      onOrgModulesUpdated?.(parsed.data.orgEnabledModules);
      setNotice('Modules actifs de l’organisation mis à jour.');
    } catch {
      setError('Erreur réseau lors de la sauvegarde des modules.');
    } finally {
      setSaving(false);
    }
  }

  const groupedCatalog = useMemo(() => {
    if (!data) return [];
    const groups = new Map<string, typeof data.accessCatalog>();
    for (const item of data.accessCatalog) {
      if (item.group === 'Pack ONG' && data.profile.organizationType !== 'ONG_ASSOCIATION' && !data.orgEnabledModules.includes('pack_ngo')) {
        continue;
      }
      const arr = groups.get(item.group) || [];
      arr.push(item);
      groups.set(item.group, arr);
    }
    return Array.from(groups.entries());
  }, [data]);

  const filteredOrgUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    return data.orgUsers.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    });
  }, [data, roleFilter, userSearch]);

  const strength = getPasswordStrength(newPassword);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-14 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] animate-pulse" />
        <div className="h-96 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl">
      {(error || notice) && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            error
              ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{error || notice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="Fermer le message"
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs Header */}
      <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-[var(--bjork-field-inset)] border border-[color:var(--bjork-border)] overflow-x-auto">
          {(
            [
              { id: 'account', label: 'Compte & Profil', icon: User },
              { id: 'personalization', label: 'Personnalisation UI', icon: SlidersHorizontal },
              ...(data?.canManageWhiteLabel
                ? [{ id: 'whitelabel', label: 'Marque Blanche', icon: Palette }]
                : []),
              { id: 'security', label: 'Sécurité & Sessions', icon: Lock },
              { id: 'notifications', label: 'Notifications', icon: Bell },
              {
                id: 'access',
                label: data?.canManageAccess ? 'Accès, Rôles & Modules' : 'Mes Accès & Modules',
                icon: Shield,
              },
            ] as Array<{ id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-xs border border-[color:var(--bjork-border)]'
                    : 'text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {data?.canManageOrgModules && onOpenOrgAdmin && allowedSections.includes('org_admin') && (
            <button
              type="button"
              onClick={onOpenOrgAdmin}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Admin Org &amp; API</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSettings(true)}
            disabled={saving}
            aria-label="Actualiser les paramètres"
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ACCOUNT & PREFERENCES */}
      {tab === 'account' && data && prefs && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => void saveProfile(e)}
            className="lg:col-span-2 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[color:var(--bjork-border)]">
              <div className="flex items-center gap-3 min-w-0">
                <ProfileAvatar src={avatarUrl} name={name || data.profile.name} size="lg" />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[color:var(--bjork-text)] truncate">
                    {data.profile.name}
                  </h2>
                  <p className="text-xs text-[color:var(--bjork-text-muted)] truncate">
                    {data.profile.organizationName} · {data.profile.role}
                    {data.profile.ngoRole ? ` · ${NGO_ROLE_LABELS[data.profile.ngoRole]}` : ''}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs text-[color:var(--bjork-text-muted)] tabular-nums">
                <div>Dernière connexion : {formatDateFr(data.profile.lastLoginAt)}</div>
                <div className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>{data.profile.status === 'ACTIVE' ? 'Compte actif' : 'Suspendu'}</span>
                </div>
              </div>
            </div>

            <div className="pb-4 border-b border-[color:var(--bjork-border)]">
              <CompactImageUploader
                label="Photo de profil du compte"
                variant="avatar"
                name={name || data.profile.name}
                currentUrl={avatarUrl}
                uploading={saving}
                onUpload={(url) => void handleAvatarUpload(url)}
                onRemove={() => void handleAvatarUpload(null)}
                onError={(msg) => setError(msg)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Nom complet
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Adresse e-mail de connexion
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Téléphone professionnel
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+221 77 000 00 00"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Fonction / Poste
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Service / Département
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Site / Ville
                </label>
                <input
                  type="text"
                  value={site}
                  onChange={(e) => setSite(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--bjork-border)]">
              <span className="text-[11px] text-[color:var(--bjork-text-muted)]">
                Espace connecté : <strong className="text-[color:var(--bjork-text)]">{data.profile.space}</strong> · Identifiant {data.profile.userId}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--bjork-accent)] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer mon profil</span>
              </button>
            </div>
          </form>

          {/* Signatures, Quick Preferences & RGPD Portability */}
          <div className="space-y-5">
            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
                  <FileSignature className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
                  <span>Signature &amp; Paraphe officiel</span>
                </h3>
                <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                  Utilisé pour vos PV, contrats, attestations et messages sortants.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]">
                <CompactImageUploader
                  label="Signature manuscrite / cachet (PNG ou JPG)"
                  variant="logo"
                  name={name || data.profile.name}
                  currentUrl={prefs.handwrittenSignatureUrl}
                  uploading={saving}
                  onUpload={(url) => void savePreferences({ handwrittenSignatureUrl: url })}
                  onRemove={() => void savePreferences({ handwrittenSignatureUrl: undefined })}
                  onError={(msg) => setError(msg)}
                />
              </div>

              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                  Signature e-mail &amp; messages
                </label>
                <textarea
                  rows={3}
                  value={emailSignatureDraft}
                  onChange={(e) => setEmailSignatureDraft(e.target.value)}
                  placeholder={`Cordialement,\n${name} · ${jobTitle || data.profile.role}`}
                  className="w-full px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] resize-y"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void savePreferences({ emailSignature: emailSignatureDraft })}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Enregistrer la signature</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3 text-xs">
              <div>
                <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                  Confidentialité &amp; Portabilité (RGPD)
                </h3>
                <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                  Gérez la visibilité de vos coordonnées et téléchargez vos données.
                </p>
              </div>

              <label className="flex items-start justify-between gap-3 cursor-pointer py-1">
                <span>
                  <span className="block font-semibold text-[color:var(--bjork-text)]">
                    Masquer mon numéro dans l’annuaire
                  </span>
                  <span className="block text-[11px] text-[color:var(--bjork-text-muted)]">
                    Limite la visibilité de votre téléphone personnel aux RH/Direction.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={prefs.hidePersonalPhone}
                  onChange={(e) => void savePreferences({ hidePersonalPhone: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)]"
                />
              </label>

              <div className="pt-2 border-t border-[color:var(--bjork-border)] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTab('personalization')}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] font-semibold text-[color:var(--blk-accent-ink)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Personnaliser l’UI</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPersonalData()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter mes données (JSON)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1B: FULL UI PERSONALIZATION & REGIONAL PREFERENCES */}
      {tab === 'personalization' && data && prefs && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Appearance, Colors & Geometry */}
            <div className="lg:col-span-2 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[color:var(--bjork-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                    Apparence, Palette &amp; Géométrie de votre interface
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                    Les changements sont appliqués instantanément à votre espace sans recharger la page.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleResetPreferences()}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser</span>
                </button>
              </div>

              {/* Theme mode */}
              <div>
                <span className="block font-semibold text-[color:var(--bjork-text-medium)] mb-2">
                  Mode d’affichage
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Clair', icon: Sun },
                      { id: 'dark', label: 'Sombre', icon: Moon },
                      { id: 'system', label: 'Système', icon: Monitor },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const selected = prefs.themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void savePreferences({ themeMode: opt.id })}
                        className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          selected
                            ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)]'
                            : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-medium)] hover:text-[color:var(--bjork-text)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Personal Accent Palette */}
              <div>
                <span className="block font-semibold text-[color:var(--bjork-text-medium)] mb-2">
                  Couleur d’accentuation personnelle
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => void savePreferences({ accentPreset: 'org_default' })}
                    className={`min-h-[40px] px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 ${
                      (prefs.accentPreset || 'org_default') === 'org_default'
                        ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)] font-bold text-[color:var(--bjork-text)]'
                        : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-medium)]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: data.whiteLabel?.primaryColor || '#ec7d43' }}
                    />
                    <span className="truncate">Marque org</span>
                  </button>
                  {(Object.entries(ACCENT_PRESET_COLORS) as Array<[Exclude<SettingsAccentPreset, 'org_default' | 'custom'>, { label: string; hex: string }]>).map(
                    ([presetId, meta]) => {
                      const selected = prefs.accentPreset === presetId;
                      return (
                        <button
                          key={presetId}
                          type="button"
                          onClick={() => void savePreferences({ accentPreset: presetId })}
                          className={`min-h-[40px] px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 ${
                            selected
                              ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)] font-bold text-[color:var(--bjork-text)]'
                              : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-medium)]'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: meta.hex }}
                          />
                          <span className="truncate">{meta.label}</span>
                        </button>
                      );
                    },
                  )}
                  <div
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border flex items-center gap-2 ${
                      prefs.accentPreset === 'custom'
                        ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)]'
                        : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]'
                    }`}
                  >
                    <input
                      type="color"
                      aria-label="Couleur d’accentuation personnalisée"
                      value={prefs.customAccentHex || '#ec7d43'}
                      onChange={(e) =>
                        void savePreferences({
                          accentPreset: 'custom',
                          customAccentHex: e.target.value,
                        })
                      }
                      className="h-6 w-7 rounded border border-[color:var(--bjork-border)] bg-transparent cursor-pointer shrink-0"
                    />
                    <span className="font-semibold text-[color:var(--bjork-text)] truncate">Libre</span>
                  </div>
                </div>
              </div>

              {/* Card Borders & Radius & Font Scale */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[color:var(--bjork-border)]">
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                    Bordures des cartes
                  </label>
                  <select
                    value={prefs.cardBorderStyle || 'copper'}
                    onChange={(e) =>
                      void savePreferences({ cardBorderStyle: e.target.value as SettingsCardBorderStyle })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <option value="copper">Cuivre signature (Fin)</option>
                    <option value="accent">Assorties à l’accent</option>
                    <option value="neutral">Ardoise neutre</option>
                    <option value="subtle">Ultra-discret</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                    Arrondi des composants
                  </label>
                  <select
                    value={prefs.borderRadiusStyle || 'balanced'}
                    onChange={(e) =>
                      void savePreferences({ borderRadiusStyle: e.target.value as SettingsBorderRadiusStyle })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <option value="sharp">Structuré (Carré pro)</option>
                    <option value="balanced">Équilibré (Défaut)</option>
                    <option value="rounded">Souple &amp; arrondi</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1.5">
                    Taille du texte
                  </label>
                  <select
                    value={prefs.fontScale || 'normal'}
                    onChange={(e) =>
                      void savePreferences({ fontScale: e.target.value as SettingsFontScale })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <option value="small">Compact (92%)</option>
                    <option value="normal">Standard (100%)</option>
                    <option value="large">Confort lecture (108%)</option>
                  </select>
                </div>
              </div>

              {/* Workspace Behavior Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[color:var(--bjork-border)]">
                {(
                  [
                    {
                      key: 'compactDensity',
                      title: 'Affichage dense des tableaux',
                      desc: 'Affiche plus de lignes simultanément sur grand écran.',
                    },
                    {
                      key: 'sidebarCollapsedDefault',
                      title: 'Replier le menu latéral par défaut',
                      desc: 'Maximise la largeur utile des modules métier.',
                    },
                    {
                      key: 'showWelcomeBanner',
                      title: 'Bannière de synthèse tableau de bord',
                      desc: 'Affiche les rappels et raccourcis dès la connexion.',
                    },
                    {
                      key: 'highContrastText',
                      title: 'Contraste typographique renforcé',
                      desc: 'Améliore la lisibilité des textes secondaires.',
                    },
                    {
                      key: 'reducedMotion',
                      title: 'Réduire les animations',
                      desc: 'Transitions instantanées pour plus de sobriété.',
                    },
                    {
                      key: 'keyboardShortcutsEnabled',
                      title: 'Raccourcis clavier rapides',
                      desc: 'Navigation rapide et validation clavier.',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="p-3 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-[color:var(--bjork-text)]">{item.title}</div>
                      <div className="text-[11px] text-[color:var(--bjork-text-muted)] mt-0.5">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs[item.key])}
                      onChange={(e) => void savePreferences({ [item.key]: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)] shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Regional, Formats & Productivity */}
            <div className="space-y-5 text-xs">
              <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3.5">
                <div className="pb-2 border-b border-[color:var(--bjork-border)]">
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                    Formats régionaux &amp; Productivité
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                    Langue, fuseau, devise et comportement par défaut.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Langue de l’interface
                  </label>
                  <div className="relative">
                    <Globe className="w-3.5 h-3.5 text-[color:var(--bjork-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={prefs.locale}
                      onChange={(e) => void savePreferences({ locale: e.target.value as 'fr-SN' | 'en-US' })}
                      className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="fr-SN">Français (Sénégal / OHADA)</option>
                      <option value="en-US">English (International)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Fuseau horaire
                  </label>
                  <select
                    value={prefs.timezone}
                    onChange={(e) => void savePreferences({ timezone: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <option value="Africa/Dakar">Africa/Dakar (GMT+0)</option>
                    <option value="Africa/Abidjan">Africa/Abidjan (GMT+0)</option>
                    <option value="Europe/Paris">Europe/Paris (GMT+1/+2)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Module affiché à l’ouverture
                  </label>
                  <select
                    value={prefs.defaultLandingSection}
                    onChange={(e) => void savePreferences({ defaultLandingSection: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    {data.accessCatalog
                      .filter((item) => allowedSections.includes(item.id))
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                      Format de date
                    </label>
                    <select
                      value={prefs.dateFormat || 'DD/MM/YYYY'}
                      onChange={(e) =>
                        void savePreferences({ dateFormat: e.target.value as SettingsDateFormat })
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="DD/MM/YYYY">JJ/MM/AAAA</option>
                      <option value="YYYY-MM-DD">AAAA-MM-JJ</option>
                      <option value="DD MMM YYYY">04 Déc 2026</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                      Devise principale
                    </label>
                    <select
                      value={prefs.currencyDisplay || 'FCFA'}
                      onChange={(e) =>
                        void savePreferences({ currencyDisplay: e.target.value as SettingsCurrencyDisplay })
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="FCFA">FCFA (BCEAO)</option>
                      <option value="XOF">XOF</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                      Début de semaine
                    </label>
                    <select
                      value={prefs.weekStartsOn || 'monday'}
                      onChange={(e) =>
                        void savePreferences({ weekStartsOn: e.target.value as 'monday' | 'sunday' })
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="monday">Lundi</option>
                      <option value="sunday">Dimanche</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                      Export par défaut
                    </label>
                    <select
                      value={prefs.defaultExportFormat || 'PDF'}
                      onChange={(e) =>
                        void savePreferences({
                          defaultExportFormat: e.target.value as 'PDF' | 'XLSX' | 'CSV',
                        })
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="PDF">PDF Officiel</option>
                      <option value="XLSX">Excel (.xlsx)</option>
                      <option value="CSV">CSV UTF-8</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Sauvegarde automatique des brouillons
                  </label>
                  <select
                    value={prefs.autoSaveDraftsSeconds ?? 30}
                    onChange={(e) =>
                      void savePreferences({
                        autoSaveDraftsSeconds: Number(e.target.value) as 0 | 15 | 30 | 60,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <option value={15}>Toutes les 15 secondes</option>
                    <option value={30}>Toutes les 30 secondes (Recommandé)</option>
                    <option value={60}>Toutes les minutes</option>
                    <option value={0}>Sauvegarde manuelle uniquement</option>
                  </select>
                </div>

                <label className="flex items-start justify-between gap-3 cursor-pointer pt-1">
                  <span>
                    <span className="block font-semibold text-[color:var(--bjork-text)]">
                      Alertes sonores subtiles
                    </span>
                    <span className="block text-[11px] text-[color:var(--bjork-text-muted)]">
                      Signal doux lors d’un appel Teams ou d’une validation urgente.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.soundAlertsEnabled)}
                    onChange={(e) => void savePreferences({ soundAlertsEnabled: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)]"
                  />
                </label>
              </div>

              {/* Active White-Label Organization Identity Summary */}
              {data.whiteLabel && (
                <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[color:var(--bjork-text)]">
                      Identité organisation active
                    </span>
                    {data.canManageWhiteLabel && (
                      <button
                        type="button"
                        onClick={() => setTab('whitelabel')}
                        className="text-[11px] font-semibold text-[color:var(--blk-accent-ink)] hover:underline"
                      >
                        Personnaliser →
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-[color:var(--bjork-text-muted)]">
                    Portail : <strong className="text-[color:var(--bjork-text)]">{data.whiteLabel.displayName}</strong>
                    {data.whiteLabel.customDomain ? ` · ${data.whiteLabel.customDomain}` : ''}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1C: WHITE-LABEL CONFIGURATION */}
      {tab === 'whitelabel' && data && data.whiteLabel && data.canManageWhiteLabel && (
        <WhiteLabelEditor
          space={session.space}
          initialTheme={data.whiteLabel}
          canEdit={Boolean(data.canManageWhiteLabel)}
          onNotice={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg)}
          onThemeSaved={(savedTheme) => {
            setData((prev) => (prev ? { ...prev, whiteLabel: savedTheme } : prev));
            onWhiteLabelUpdated?.(savedTheme);
          }}
        />
      )}

      {/* TAB 2: SECURITY & ACTIVE SESSIONS */}
      {tab === 'security' && data && prefs && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Password Change */}
          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[color:var(--bjork-border)]">
              <div>
                <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                  Mot de passe &amp; Protection du compte
                </h3>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  Minimum 8 caractères. Votre mot de passe actuel est requis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPwdFields((v) => !v)}
                className="min-h-[32px] px-2.5 rounded-lg border border-[color:var(--bjork-border)] text-xs font-medium text-[color:var(--bjork-text-medium)] inline-flex items-center gap-1 whitespace-nowrap"
              >
                {showPwdFields ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPwdFields ? 'Masquer' : 'Afficher'}</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                  Mot de passe actuel
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                  Nouveau mot de passe
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
                {newPassword && (
                  <div className="mt-2 space-y-1">
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-full ${
                            step <= strength.score ? strength.barColor : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="text-[11px] text-[color:var(--bjork-text-muted)]">{strength.label}</div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                  Confirmer le nouveau mot de passe
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--bjork-accent)] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Mettre à jour le mot de passe</span>
              </button>
            </div>

            {/* Security Toggles */}
            <div className="pt-4 border-t border-[color:var(--bjork-border)] space-y-3 text-xs">
              <h4 className="font-bold text-[color:var(--bjork-text)]">Contrôles de sécurité</h4>
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <span>
                  <span className="block font-semibold text-[color:var(--bjork-text)]">
                    Double authentification (2FA)
                  </span>
                  <span className="block text-[11px] text-[color:var(--bjork-text-muted)]">
                    Exiger une confirmation additionnelle lors des connexions sensibles.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={prefs.twoFactorEnabled}
                  onChange={(e) => void savePreferences({ twoFactorEnabled: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)]"
                />
              </label>

              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <span>
                  <span className="block font-semibold text-[color:var(--bjork-text)]">
                    Alertes de nouvelle connexion
                  </span>
                  <span className="block text-[11px] text-[color:var(--bjork-text-muted)]">
                    Recevoir une alerte dès qu’une session s’ouvre sur un autre appareil.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={prefs.loginAlertsEnabled}
                  onChange={(e) => void savePreferences({ loginAlertsEnabled: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)]"
                />
              </label>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="font-semibold text-[color:var(--bjork-text)]">
                  Expiration automatique de session
                </label>
                <select
                  value={prefs.sessionTimeoutMinutes}
                  onChange={(e) => void savePreferences({ sessionTimeoutMinutes: Number(e.target.value) })}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] tabular-nums"
                >
                  <option value={60}>1 heure</option>
                  <option value={240}>4 heures</option>
                  <option value={480}>8 heures (journée)</option>
                  <option value={1440}>24 heures</option>
                </select>
              </div>
            </div>
          </form>

          {/* Active Sessions & Audit Events */}
          <div className="space-y-5">
            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[color:var(--bjork-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                    Sessions actives (<span className="tabular-nums">{data.activeSessions.length}</span>)
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                    Déconnectez à distance les autres navigateurs ou postes encore ouverts.
                  </p>
                </div>
                {data.activeSessions.some((s) => !s.isCurrent) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void revokeSessions('ALL_OTHERS')}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Déconnecter les autres</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-[color:var(--bjork-border)]">
                {data.activeSessions.map((sess) => (
                  <div key={sess.sessionIdPrefix} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[color:var(--bjork-text)] flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            sess.isCurrent ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span className="truncate">{sess.label}</span>
                      </div>
                      <div className="text-[11px] text-[color:var(--bjork-text-muted)] tabular-nums mt-0.5">
                        {sess.sessionIdPrefix} · Ouverte le {formatDateFr(sess.createdAt)}
                      </div>
                    </div>
                    {sess.isCurrent ? (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                        Appareil actuel
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void revokeSessions('ONE', sess.sessionIdPrefix)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0 whitespace-nowrap"
                      >
                        Révoquer
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3">
              <div className="pb-2 border-b border-[color:var(--bjork-border)] flex items-center justify-between">
                <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                  Journal d’activité sécurité récent
                </h3>
                <span className="text-[11px] text-[color:var(--bjork-text-muted)] tabular-nums">
                  {data.recentSecurityEvents.length} événement(s)
                </span>
              </div>
              {data.recentSecurityEvents.length === 0 ? (
                <p className="text-xs text-[color:var(--bjork-text-muted)] py-3">
                  Aucun événement récent enregistré pour ce périmètre.
                </p>
              ) : (
                <div className="divide-y divide-[color:var(--bjork-border)] max-h-72 overflow-y-auto pr-1">
                  {data.recentSecurityEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[color:var(--bjork-text)] truncate">
                          {ev.action}
                        </span>
                        <span className="text-[11px] text-[color:var(--bjork-text-muted)] tabular-nums shrink-0">
                          {formatDateFr(ev.timestamp)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[color:var(--bjork-text-muted)] mt-0.5">
                        {ev.actorName} · {ev.details}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICATIONS & WORKFLOW PREFERENCES */}
      {tab === 'notifications' && notifPrefs && (
        <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-5 max-w-3xl">
          <div className="pb-3 border-b border-[color:var(--bjork-border)]">
            <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
              Canaux de notifications &amp; heures silencieuses
            </h3>
            <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
              Choisissez comment vous souhaitez être informé des validations, contrats, congés et missions.
            </p>
          </div>

          <div className="divide-y divide-[color:var(--bjork-border)] text-xs">
            {(
              [
                {
                  key: 'inAppEnabled',
                  title: 'Notifications dans la plateforme (cloche)',
                  desc: 'Affichage instantané dans la barre supérieure et le centre de notifications.',
                },
                {
                  key: 'emailEnabled',
                  title: 'Notifications par e-mail',
                  desc: 'Envoi pour les demandes à valider, signatures de contrats et alertes RH.',
                },
                {
                  key: 'smsEnabled',
                  title: 'Alertes SMS prioritaires',
                  desc: 'Réservé aux urgences opérationnelles et approbations critiques.',
                },
                {
                  key: 'pushWebEnabled',
                  title: 'Notifications navigateur (Push Web)',
                  desc: 'Alertes bureau lorsque la session est ouverte en arrière-plan.',
                },
                {
                  key: 'dailyDigest',
                  title: 'Résumé quotidien matinal',
                  desc: 'Synthèse groupée des tâches, échéances et demandes en attente chaque matin.',
                },
              ] as const
            ).map((row) => (
              <label key={row.key} className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-semibold text-[color:var(--bjork-text)]">{row.title}</div>
                  <div className="text-[11px] text-[color:var(--bjork-text-muted)] mt-0.5">{row.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(notifPrefs[row.key])}
                  onChange={(e) => void savePreferences(undefined, { [row.key]: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded accent-[var(--bjork-accent)]"
                />
              </label>
            ))}
          </div>

          <div className="pt-4 border-t border-[color:var(--bjork-border)] space-y-3 text-xs">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="font-semibold text-[color:var(--bjork-text)]">Plage horaire silencieuse</div>
                <div className="text-[11px] text-[color:var(--bjork-text-muted)]">
                  Met en pause les alertes non urgentes en dehors des heures ouvrées.
                </div>
              </div>
              <input
                type="checkbox"
                checked={notifPrefs.quietHoursEnabled}
                onChange={(e) => void savePreferences(undefined, { quietHoursEnabled: e.target.checked })}
                className="mt-1 h-4 w-4 rounded accent-[var(--bjork-accent)]"
              />
            </label>

            {notifPrefs.quietHoursEnabled && (
              <div className="grid grid-cols-2 gap-3 max-w-sm">
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Début silence
                  </label>
                  <input
                    type="time"
                    value={notifPrefs.quietStart}
                    onChange={(e) => void savePreferences(undefined, { quietStart: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Reprise
                  </label>
                  <input
                    type="time"
                    value={notifPrefs.quietEnd}
                    onChange={(e) => void savePreferences(undefined, { quietEnd: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[color:var(--bjork-border)] space-y-3 text-xs">
            <div>
              <div className="font-bold text-[color:var(--bjork-text)]">Catégories d’événements suivies</div>
              <div className="text-[11px] text-[color:var(--bjork-text-muted)]">
                Affinez les modules métier autorisés à vous notifier.
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  { key: 'notifyHrLeaves', label: 'RH, Congés & Pointage' },
                  { key: 'notifyWorkflows', label: 'Validations & Workflows' },
                  { key: 'notifyContracts', label: 'Contrats & Signatures' },
                  { key: 'notifyMissions', label: 'Ordres de Mission & Frais' },
                  { key: 'notifyChatMentions', label: 'Mentions Teams & Notes' },
                ] as const
              ).map((cat) => (
                <label
                  key={cat.key}
                  className="p-2.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-medium text-[color:var(--bjork-text)]">{cat.label}</span>
                  <input
                    type="checkbox"
                    checked={notifPrefs[cat.key] !== false}
                    onChange={(e) => void savePreferences(undefined, { [cat.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-[var(--bjork-accent)]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ACCESS CONTROL, ROLES & ORG MODULES */}
      {tab === 'access' && data && (
        <div className="space-y-5">
          {/* My Effective Access & Integrations Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[color:var(--bjork-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                    Mes droits d’accès effectifs
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                    Rôle : <strong className="text-[color:var(--bjork-text)]">{data.profile.role}</strong> · Mode :{' '}
                    <strong className="text-[color:var(--bjork-text)]">
                      {data.effectiveAccessMode === 'CUSTOM' ? 'Accès personnalisé par module' : 'Hérité du rôle par défaut'}
                    </strong>
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {allowedSections.length} module(s) accessible(s)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                {data.accessCatalog
                  .filter((m) => allowedSections.includes(m.id))
                  .map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] flex items-center gap-2 min-w-0"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate font-medium text-[color:var(--bjork-text)]">{m.label}</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[color:var(--bjork-text)] pb-2 border-b border-[color:var(--bjork-border)]">
                État des intégrations &amp; sécurité
              </h3>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[color:var(--bjork-text-muted)]">Signature électronique</span>
                  <span
                    className={`font-semibold inline-flex items-center gap-1.5 ${
                      data.integrations.signatureApiConfigured
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        data.integrations.signatureApiConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    {data.integrations.signatureApiMode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[color:var(--bjork-text-muted)]">Clés API actives</span>
                  <span className="font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {data.integrations.activeApiTokensCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[color:var(--bjork-text-muted)]">Webhooks actifs</span>
                  <span className="font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {data.integrations.activeWebhooksCount}
                  </span>
                </div>
              </div>
              {data.canManageOrgModules && onOpenOrgAdmin && allowedSections.includes('org_admin') && (
                <button
                  type="button"
                  onClick={onOpenOrgAdmin}
                  className="w-full min-h-[36px] mt-2 px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] text-xs font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)]"
                >
                  Gérer les clés API &amp; webhooks
                </button>
              )}
            </div>
          </div>

          {/* Admin Section: User Access & Role Management */}
          {data.canManageAccess ? (
            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[color:var(--bjork-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
                    <UserCog className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
                    <span>Gestion des utilisateurs, rôles &amp; permissions (<span className="tabular-nums">{data.orgUsers.length}</span>)</span>
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                    Modifiez les rôles, activez ou suspendez un compte, ou personnalisez finement l’accès aux modules.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[var(--bjork-accent)] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Nouveau compte utilisateur</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-[color:var(--bjork-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Rechercher par nom, e-mail, poste ou service..."
                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                >
                  <option value="ALL">Tous les rôles</option>
                  <option value="OWNER">OWNER — Direction / Propriétaire &amp; SYSCOHADA</option>
                  <option value="DIRECTION">DIRECTION — Membre Direction</option>
                  <option value="MANAGER">MANAGER — Manager Pôle &amp; CRM</option>
                  <option value="EMPLOYEE">EMPLOYEE — Collaborateur</option>
                  <option value="ACCOUNTANT">ACCOUNTANT — Chef Comptable / DAF</option>
                  <option value="READ_ONLY">READ_ONLY — Audit Externe</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[color:var(--bjork-border)] text-[11px] uppercase tracking-wider text-[color:var(--bjork-text-muted)]">
                      <th className="py-2.5 pr-3 font-semibold">Utilisateur</th>
                      <th className="py-2.5 px-3 font-semibold">Rôle</th>
                      <th className="py-2.5 px-3 font-semibold">Politique d’accès</th>
                      <th className="py-2.5 px-3 font-semibold">Statut</th>
                      <th className="py-2.5 pl-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[color:var(--bjork-border)]">
                    {filteredOrgUsers.map((u) => {
                      const canChangeRole =
                        u.space === 'intranet' || u.space === 'accounting' || u.space === 'superadmin';
                      const roleOptions =
                        u.space === 'accounting'
                          ? [
                              { value: 'OWNER', label: 'OWNER — Propriétaire SYSCOHADA' },
                              { value: 'ACCOUNTANT', label: 'ACCOUNTANT — Chef Comptable / DAF' },
                              { value: 'READ_ONLY', label: 'READ_ONLY — Audit Externe' },
                            ]
                          : u.space === 'superadmin'
                          ? [
                              { value: 'SUPERADMIN', label: 'SUPERADMIN — Administrateur Plateforme' },
                              { value: 'SECURITY_ADMIN', label: 'SECURITY_ADMIN — Audit & Sécurité' },
                            ]
                          : [
                              { value: 'OWNER', label: 'OWNER — Direction / Propriétaire' },
                              { value: 'DIRECTION', label: 'DIRECTION — Membre Direction' },
                              { value: 'MANAGER', label: 'MANAGER — Manager Pôle & CRM' },
                              { value: 'EMPLOYEE', label: 'EMPLOYEE — Collaborateur' },
                            ];
                      const spaceLabel =
                        u.space === 'accounting'
                          ? 'Comptabilité SYSCOHADA'
                          : u.space === 'intranet'
                          ? 'Intranet & CRM'
                          : u.space;

                      return (
                        <tr key={`${u.space}-${u.userId}`} className="hover:bg-[var(--bjork-surface-hover)]/50">
                          <td className="py-3 pr-3 min-w-[210px]">
                            <div className="flex items-center gap-2.5">
                              <ProfileAvatar src={u.avatarUrl} name={u.name} size="sm" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[color:var(--bjork-text)] truncate">
                                  {u.name}
                                  {u.userId === session.userId ? ' (Vous)' : ''}
                                </div>
                                <div className="text-[11px] text-[color:var(--bjork-text-muted)] truncate">
                                  {u.email} · {spaceLabel} · {u.jobTitle || u.space}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {canChangeRole ? (
                              <select
                                aria-label={`Rôle de ${u.name}`}
                                value={u.role}
                                disabled={saving}
                                onChange={(e) =>
                                  void patchUserAccess(
                                    u,
                                    { role: e.target.value },
                                    `Rôle de ${u.name} mis à jour (${e.target.value}).`,
                                  )
                                }
                                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)] text-xs font-medium"
                              >
                                {roleOptions.map((r) => (
                                  <option key={r.value} value={r.value}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-medium text-[color:var(--bjork-text)]">{u.role}</span>
                            )}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-medium text-[color:var(--bjork-text)]">
                              {u.accessMode === 'CUSTOM'
                                ? `Personnalisé (${u.customSections.length} modules)`
                                : 'Par rôle par défaut'}
                            </div>
                            <div className="text-[11px] text-[color:var(--bjork-text-muted)] tabular-nums">
                              {u.activeSessionsCount} session(s) active(s)
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${
                                u.status === 'ACTIVE'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  u.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-rose-500'
                                }`}
                              />
                              {u.status === 'ACTIVE' ? 'Actif' : 'Suspendu'}
                            </span>
                          </td>

                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAccessUser(u);
                                  setEditAccessMode(u.accessMode);
                                  setEditCustomSections(
                                    u.customSections.length > 0
                                      ? u.customSections
                                      : ['dashboard', 'settings', 'comms', 'tasks', 'planning'],
                                  );
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)] whitespace-nowrap"
                              >
                                Modifier accès
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setResetPwdUser(u);
                                  setResetPwdValue('');
                                  setResetRevokeSessions(true);
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] whitespace-nowrap"
                              >
                                Mot de passe
                              </button>

                              {u.userId !== session.userId && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    void patchUserAccess(
                                      u,
                                      { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' },
                                      u.status === 'ACTIVE'
                                        ? `Compte ${u.name} suspendu et sessions révoquées.`
                                        : `Compte ${u.name} réactivé.`,
                                    )
                                  }
                                  className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                                    u.status === 'ACTIVE'
                                      ? 'border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                                      : 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                  }`}
                                >
                                  {u.status === 'ACTIVE' ? 'Suspendre' : 'Réactiver'}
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
            </div>
          ) : (
            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 text-xs text-[color:var(--bjork-text-muted)] flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[color:var(--blk-accent-ink)] shrink-0" />
              <span>
                La modification des rôles et permissions des autres collaborateurs est réservée à la Direction ou au
                propriétaire de l’organisation.
              </span>
            </div>
          )}

          {/* Organization Modules Toggle (Admin / Direction) */}
          {data.canManageOrgModules && (
            <div className="rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[color:var(--bjork-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[color:var(--bjork-text)] flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[color:var(--blk-accent-ink)]" />
                    <span>Modules activés pour l’organisation</span>
                  </h3>
                  <p className="text-xs text-[color:var(--bjork-text-muted)] mt-0.5">
                    Activez ou masquez des modules métier pour l’ensemble de votre espace ({data.profile.organizationName}).
                  </p>
                </div>
                <span className="text-xs font-semibold tabular-nums text-[color:var(--bjork-text-medium)]">
                  {orgModulesDraft.length} actif(s)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {data.accessCatalog
                  .filter((m) => m.isOrgModule)
                  .map((mod) => {
                    const moduleKey = mod.id === 'ngo_projects' ? 'pack_ngo' : mod.id;
                    const label = mod.id === 'ngo_projects' ? 'Pack ONG (Projets, Bailleurs, Terrain)' : mod.label;
                    const enabled = orgModulesDraft.includes(moduleKey);
                    return (
                      <label
                        key={moduleKey}
                        className={`p-3 rounded-lg border cursor-pointer flex items-start justify-between gap-2.5 transition-colors ${
                          enabled
                            ? 'border-[color:var(--bjork-accent-muted)] bg-[var(--bjork-accent-soft)]/40'
                            : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[color:var(--bjork-text)] truncate">{label}</div>
                          <div className="text-[11px] text-[color:var(--bjork-text-muted)] line-clamp-1 mt-0.5">
                            {mod.description}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={enabled}
                          disabled={saving}
                          onChange={() => {
                            const next = enabled
                              ? orgModulesDraft.filter((id) => id !== moduleKey)
                              : [...orgModulesDraft, moduleKey];
                            void saveOrgModules(next);
                          }}
                          className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)] shrink-0"
                        />
                      </label>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: EDIT USER GRANULAR ACCESS */}
      {editingAccessUser && data && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[color:var(--bjork-border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[color:var(--bjork-text)] truncate">
                  Permissions d’accès — {editingAccessUser.name}
                </h3>
                <p className="text-xs text-[color:var(--bjork-text-muted)] truncate">
                  {editingAccessUser.email} · Rôle actuel : {editingAccessUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccessUser(null)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setEditAccessMode('ROLE_DEFAULT')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    editAccessMode === 'ROLE_DEFAULT'
                      ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)]/50'
                      : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]'
                  }`}
                >
                  <div className="font-bold text-[color:var(--bjork-text)]">Hériter du rôle par défaut</div>
                  <div className="text-[11px] text-[color:var(--bjork-text-muted)] mt-0.5">
                    Applique automatiquement les permissions standard du rôle ({editingAccessUser.role}).
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setEditAccessMode('CUSTOM')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    editAccessMode === 'CUSTOM'
                      ? 'border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)]/50'
                      : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]'
                  }`}
                >
                  <div className="font-bold text-[color:var(--bjork-text)]">Accès personnalisé par module</div>
                  <div className="text-[11px] text-[color:var(--bjork-text-muted)] mt-0.5">
                    Cochez exactement les modules accessibles à cet utilisateur.
                  </div>
                </button>
              </div>

              {editAccessMode === 'CUSTOM' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[color:var(--bjork-text)]">
                      Modules autorisés ({editCustomSections.length})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const isIntranetOwner =
                            editingAccessUser.space === 'intranet' && editingAccessUser.role === 'OWNER';
                          setEditCustomSections(
                            Array.from(
                              new Set(
                                data.accessCatalog
                                  .filter((i) => !(isIntranetOwner && (i.id === 'events' || i.id === 'training')))
                                  .map((i) => i.id),
                              ),
                            ),
                          );
                        }}
                        className="px-2.5 py-1 rounded-md border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)]"
                      >
                        Tout sélectionner
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditCustomSections(['dashboard', 'settings', 'notifications'])}
                        className="px-2.5 py-1 rounded-md border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)]"
                      >
                        Accès minimal
                      </button>
                    </div>
                  </div>

                  {groupedCatalog.map(([groupName, items]) => {
                    const isIntranetOwner =
                      editingAccessUser.space === 'intranet' && editingAccessUser.role === 'OWNER';
                    const visibleItems = isIntranetOwner
                      ? items.filter((item) => item.id !== 'events' && item.id !== 'training')
                      : items;
                    if (visibleItems.length === 0) return null;
                    return (
                    <div key={groupName} className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[color:var(--bjork-text-muted)]">
                        {groupName}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {visibleItems.map((item) => {
                          const locked = item.id === 'dashboard' || item.id === 'settings';
                          const checked = locked || editCustomSections.includes(item.id);
                          return (
                            <label
                              key={item.id}
                              className={`p-2.5 rounded-lg border flex items-start justify-between gap-2 cursor-pointer ${
                                checked
                                  ? 'border-[color:var(--bjork-accent-muted)] bg-[var(--bjork-accent-soft)]/30'
                                  : 'border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[color:var(--bjork-text)] truncate">
                                  {item.label}
                                </div>
                                <div className="text-[11px] text-[color:var(--bjork-text-muted)] truncate">
                                  {item.description}
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={() => {
                                  if (locked) return;
                                  setEditCustomSections((prev) =>
                                    prev.includes(item.id)
                                      ? prev.filter((x) => x !== item.id)
                                      : [...prev, item.id],
                                  );
                                }}
                                className="mt-0.5 h-4 w-4 rounded accent-[var(--bjork-accent)] shrink-0"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[color:var(--bjork-border)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAccessUser(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[color:var(--bjork-border)] text-xs font-semibold text-[color:var(--bjork-text-medium)]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const ok = await patchUserAccess(
                    editingAccessUser,
                    {
                      accessMode: editAccessMode,
                      customSections: editAccessMode === 'CUSTOM' ? editCustomSections : [],
                    },
                    `Droits d’accès enregistrés pour ${editingAccessUser.name}.`,
                  );
                  if (ok) setEditingAccessUser(null);
                }}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[var(--bjork-accent)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                Enregistrer les accès
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN RESET PASSWORD */}
      {resetPwdUser && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void submitResetPassword(e)}
            className="w-full max-w-md rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--bjork-border)]">
              <div>
                <h3 className="text-sm font-bold text-[color:var(--bjork-text)]">
                  Réinitialiser le mot de passe
                </h3>
                <p className="text-[11px] text-[color:var(--bjork-text-muted)]">
                  {resetPwdUser.name} ({resetPwdUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetPwdUser(null)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                Nouveau mot de passe temporaire (min. 8 caractères)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={resetPwdValue}
                onChange={(e) => setResetPwdValue(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={resetRevokeSessions}
                onChange={(e) => setResetRevokeSessions(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--bjork-accent)]"
              />
              <span className="text-[color:var(--bjork-text)]">
                Déconnecter toutes ses sessions actives
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetPwdUser(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[var(--bjork-accent)] text-white font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Confirmer la réinitialisation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE USER ACCOUNT */}
      {createOpen && data && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 border-b border-[color:var(--bjork-border)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[color:var(--bjork-text)]">
                  Créer un compte utilisateur
                </h3>
                <p className="text-[11px] text-[color:var(--bjork-text-muted)]">
                  Organisation : {data.profile.organizationName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Nom complet
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Adresse e-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Espace &amp; Rôle principal
                  </label>
                  <select
                    value={newUserProfileKey}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setNewUserProfileKey(nextKey);
                      setNewUserCustomSections(defaultCustomSectionsForProfile(nextKey));
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  >
                    <optgroup label="Intranet & CRM">
                      <option value="intranet:EMPLOYEE">Collaborateur (EMPLOYEE)</option>
                      <option value="intranet:DIRECTION">Membre Direction (DIRECTION)</option>
                      <option value="intranet:MANAGER">Manager Pôle &amp; CRM (MANAGER)</option>
                      {session.role === 'OWNER' && (
                        <option value="intranet:OWNER">Direction / Propriétaire (OWNER)</option>
                      )}
                    </optgroup>
                    {session.role === 'OWNER' && (
                      <optgroup label="Comptabilité SYSCOHADA">
                        <option value="accounting:ACCOUNTANT">Chef Comptable / DAF (ACCOUNTANT)</option>
                        <option value="accounting:READ_ONLY">Audit Externe (READ_ONLY)</option>
                        <option value="accounting:OWNER">Propriétaire SYSCOHADA (OWNER)</option>
                      </optgroup>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Mot de passe initial (min. 8 car.)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Poste / Fonction
                  </label>
                  <input
                    type="text"
                    value={newUserJobTitle}
                    onChange={(e) => setNewUserJobTitle(e.target.value)}
                    placeholder={
                      newUserProfileKey.startsWith('accounting:')
                        ? 'Ex. Chef Comptable / DAF'
                        : 'Ex. Chargé de projets'
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Service / Département
                  </label>
                  <input
                    type="text"
                    value={newUserDepartment}
                    onChange={(e) => setNewUserDepartment(e.target.value)}
                    placeholder={
                      newUserProfileKey.startsWith('accounting:')
                        ? 'Ex. Finance & Comptabilité'
                        : 'Ex. Opérations'
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                    Téléphone
                  </label>
                  <input
                    type="tel"
                    value={newUserPhone}
                    onChange={(e) => setNewUserPhone(e.target.value)}
                    placeholder="+221 77 000 00 00"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                  />
                </div>
                {newUserProfileKey.startsWith('intranet:') &&
                  (data.profile.organizationType === 'ONG_ASSOCIATION' ||
                    data.orgEnabledModules.includes('pack_ngo')) && (
                  <div>
                    <label className="block font-semibold text-[color:var(--bjork-text-medium)] mb-1">
                      Rôle ONG (optionnel)
                    </label>
                    <select
                      value={newUserNgoRole}
                      onChange={(e) => setNewUserNgoRole(e.target.value as NgoRoleCode | '')}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text)]"
                    >
                      <option value="">Aucun rôle ONG spécifique</option>
                      {(Object.keys(NGO_ROLE_LABELS) as NgoRoleCode[]).map((code) => (
                        <option key={code} value={code}>
                          {NGO_ROLE_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[color:var(--bjork-border)] space-y-2">
                <span className="block font-semibold text-[color:var(--bjork-text)]">
                  Attribution des accès
                </span>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newUserAccessMode"
                      checked={newUserAccessMode === 'ROLE_DEFAULT'}
                      onChange={() => setNewUserAccessMode('ROLE_DEFAULT')}
                    />
                    <span>Selon le rôle choisi</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newUserAccessMode"
                      checked={newUserAccessMode === 'CUSTOM'}
                      onChange={() => setNewUserAccessMode('CUSTOM')}
                    />
                    <span>Sélection personnalisée de modules</span>
                  </label>
                </div>

                {newUserAccessMode === 'CUSTOM' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[color:var(--bjork-text-muted)]">
                        {newUserCustomSections.length} module(s) sélectionné(s)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const isIntranetOwner = newUserProfileKey === 'intranet:OWNER';
                            setNewUserCustomSections(
                              Array.from(
                                new Set(
                                  data.accessCatalog
                                    .filter((i) => !(isIntranetOwner && (i.id === 'events' || i.id === 'training')))
                                    .map((i) => i.id),
                                ),
                              ),
                            );
                          }}
                          className="px-2 py-1 rounded-md border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)]"
                        >
                          Tout sélectionner
                        </button>
                        <button
                          type="button"
                          onClick={() => setNewUserCustomSections(['dashboard', 'settings', 'notifications'])}
                          className="px-2 py-1 rounded-md border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)]"
                        >
                          Accès minimal
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto p-2 rounded-lg border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)]">
                      {data.accessCatalog
                        .filter(
                          (item) =>
                            !(
                              newUserProfileKey === 'intranet:OWNER' &&
                              (item.id === 'events' || item.id === 'training')
                            ),
                        )
                        .map((item) => {
                          const locked = item.id === 'dashboard' || item.id === 'settings';
                          const checked = locked || newUserCustomSections.includes(item.id);
                          return (
                            <label key={item.id} className="flex items-center gap-1.5 py-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={() => {
                                  if (locked) return;
                                  setNewUserCustomSections((prev) =>
                                    prev.includes(item.id)
                                      ? prev.filter((x) => x !== item.id)
                                      : [...prev, item.id],
                                  );
                                }}
                              />
                              <span className="truncate">{item.label}</span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[color:var(--bjork-border)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[color:var(--bjork-border)] font-semibold text-[color:var(--bjork-text-medium)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[var(--bjork-accent)] text-white font-semibold hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Créer l’accès</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
