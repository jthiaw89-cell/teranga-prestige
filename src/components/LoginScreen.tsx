import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeClosed,
  Lock,
  Mail,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  checkBackendHealth,
  getApiBaseUrl,
  readApiJson,
  setApiBaseUrl,
  type BackendHealthResult,
} from '../lib/apiBase';
import { clearAllSpaceTokens, setActiveOrganizationId, setSpaceToken } from '../lib/authHeaders';
import { initSupabaseBrowserClient, restoreSupabaseSession } from '../lib/supabaseClient';
import { resolveMediaUrl } from '../lib/mediaAssets';
import {
  SignInBackdrop,
  SignInCardShell,
  SignInGlassInput,
} from './ui/sign-in-card-2';
import type { AuthSessionSummary, AuthSpace } from '../types';

interface PublicBrandingConfig {
  organizationId: string;
  displayName: string;
  brandSubtitle?: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  useWhiteLabelColors?: boolean;
  supportEmail?: string;
  supportPhone?: string;
  hidePlatformWatermark?: boolean;
  loginHeadline?: string;
  loginSubtitle?: string;
}

export type { AuthSessionSummary };

interface Props {
  initialSpace?: AuthSpace;
  onBackToVitrine?: () => void;
  onAuthenticated: (
    session: AuthSessionSummary,
    targetSection:
      | 'dashboard'
      | 'accounting'
      | 'intranet'
      | 'events'
      | 'training'
      | 'learner'
      | 'instructor'
      | 'provider'
      | 'client'
      | 'superadmin',
  ) => void;
}

const SPACE_LABELS: Record<AuthSpace, string> = {
  intranet: 'Intranet & CRM',
  accounting: 'Comptabilité',
  learner: 'Apprenant',
  instructor: 'Formateur',
  provider: 'Prestataire',
  client: 'Portail Client',
  superadmin: 'Superadmin',
};

type FocusedField = 'org' | 'email' | 'password' | null;

const REMEMBER_EMAIL_KEY = 'tpd_remember_email';
const REMEMBER_ORG_KEY = 'tpd_remember_org';

export const LoginScreen: React.FC<Props> = ({
  initialSpace,
  onBackToVitrine,
  onAuthenticated,
}) => {
  const lockedSpace = initialSpace;

  const [organizationId, setOrganizationId] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_ORG_KEY) || '';
    } catch {
      return '';
    }
  });
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return false;
    }
  });
  const [focusedInput, setFocusedInput] = useState<FocusedField>(null);
  const [showPasswordHelp, setShowPasswordHelp] = useState(false);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [backendReason, setBackendReason] = useState<BackendHealthResult['reason'] | null>(null);
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(() => getApiBaseUrl());
  const [publicBranding, setPublicBranding] = useState<PublicBrandingConfig | null>(null);
  const [resetEmailNotice, setResetEmailNotice] = useState('');
  const [needsSuperadminSetup, setNeedsSuperadminSetup] = useState(false);
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [claimName, setClaimName] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteTokenInput, setInviteTokenInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const hashQuery = window.location.hash.split('?')[1] || '';
      const params = new URLSearchParams(window.location.search || hashQuery);
      return params.get('invite') || '';
    } catch {
      return '';
    }
  });

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap-status', { credentials: 'include' });
      const parsed = await readApiJson<{ ok?: boolean; needsSuperadminSetup?: boolean }>(res);
      if (res.ok && !parsed.isHtmlOrInvalid && parsed.data?.ok) {
        const needed = Boolean(parsed.data.needsSuperadminSetup);
        setNeedsSuperadminSetup(needed);
        if (!needed) setShowClaimForm(false);
      }
    } catch {
      // ignore if backend offline
    }
  }, []);

  const refreshAuthBackend = useCallback(async () => {
    setBackendStatus('checking');
    const health = await checkBackendHealth();
    if (!health.ok) {
      setBackendStatus('offline');
      setBackendReason(health.reason || 'network');
      return;
    }
    setBackendStatus('online');
    setBackendReason(null);
    void refreshBootstrapStatus();
  }, [refreshBootstrapStatus]);

  useEffect(() => {
    void refreshAuthBackend();
  }, [refreshAuthBackend]);

  useEffect(() => {
    let cancelled = false;
    const orgQuery = organizationId.trim();
    if (!orgQuery || (lockedSpace && lockedSpace !== 'intranet')) {
      setPublicBranding(null);
      return;
    }
    fetch(`/api/branding/public?orgId=${encodeURIComponent(orgQuery)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicBrandingConfig | null) => {
        if (!cancelled && data?.displayName) {
          setPublicBranding(data);
        }
      })
      .catch(() => {
        // keep default branding
      });
    return () => {
      cancelled = true;
    };
  }, [lockedSpace, organizationId]);

  function persistRememberedCredentials() {
    try {
      if (rememberMe && email.trim()) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim());
        if (organizationId.trim()) {
          localStorage.setItem(REMEMBER_ORG_KEY, organizationId.trim());
        } else {
          localStorage.removeItem(REMEMBER_ORG_KEY);
        }
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
        localStorage.removeItem(REMEMBER_ORG_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }

  function clearSessionsBeforeLogin() {
    clearAllSpaceTokens();
    if (backendStatus === 'offline') return;
    void Promise.allSettled([
      fetch('/api/intranet/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/accounting/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/learner/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/instructor/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/provider/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/client/auth/logout', { method: 'POST', credentials: 'include' }),
      fetch('/api/superadmin/auth/logout', { method: 'POST', credentials: 'include' }),
    ]);
  }

  function handleBackendUnavailable(reason: BackendHealthResult['reason']) {
    setBackendStatus('offline');
    setBackendReason(reason || 'network');
    if (reason === 'not_json') {
      setError(
        'Le serveur d’authentification (/api) ne répond pas à l’URL configurée. Vérifiez l’URL du serveur API.',
      );
    } else {
      setError(
        'Impossible de joindre le service d’authentification. Vérifiez que le serveur est actif.',
      );
    }
  }

  async function handleSaveApiUrl(e: React.FormEvent) {
    e.preventDefault();
    const saved = setApiBaseUrl(apiUrlInput);
    setApiUrlInput(saved);
    setError('');
    await refreshAuthBackend();
  }

  async function loginWithCredentials(space?: AuthSpace) {
    setError('');
    setLoading(true);
    try {
      clearSessionsBeforeLogin();
      persistRememberedCredentials();
      const endpoint = space ? `/api/${space}/auth/login` : '/api/auth/login';
      const payload =
        space === 'intranet'
          ? { organizationId: organizationId.trim() || undefined, email, password }
          : space
          ? { email, password }
          : { organizationId: organizationId.trim() || undefined, email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const parsed = await readApiJson<{ error?: string; token?: string; space?: AuthSpace; user?: any }>(res);
      if (parsed.isHtmlOrInvalid || res.status === 404 || res.status === 502 || res.status === 503) {
        handleBackendUnavailable(parsed.isHtmlOrInvalid ? 'not_json' : 'http');
        return;
      }
      const data = parsed.data;
      const resolvedSpace = space || data?.space;
      if (!res.ok || !data?.token || !data?.user || !resolvedSpace) {
        setError(data?.error || 'Identifiants invalides.');
        return;
      }

      setBackendStatus('online');
      setBackendReason(null);
      setSpaceToken(resolvedSpace, data.token);
      const u = data.user;
      const summary: AuthSessionSummary = {
        userId: u.id,
        space: resolvedSpace,
        name: u.name,
        email: u.email,
        role:
          resolvedSpace === 'learner'
            ? 'LEARNER'
            : resolvedSpace === 'instructor'
            ? 'INSTRUCTOR'
            : resolvedSpace === 'provider'
            ? 'PROVIDER'
            : resolvedSpace === 'client'
            ? 'CLIENT'
            : u.role,
        ngoRole: u.ngoRole,
        organizationId: u.organizationId || u.companyName || u.city || 'teranga-personal',
        organizationName:
          u.organizationName || u.companyName || (u.city ? `Formateur · ${u.city}` : 'Espace Personnel'),
        organizationType: u.organizationType,
        assignedProjectIds: u.assignedProjectIds,
        assignedDonorIds: u.assignedDonorIds,
        assignedPartnerIds: u.assignedPartnerIds,
        subtitle: u.title || u.jobTitle || u.specialty || u.roleTitle,
        avatarUrl: u.avatarUrl,
        companyLogoUrl: u.companyLogoUrl,
        accessMode: u.accessMode,
        customAllowedSections: u.customAllowedSections,
      };
      setActiveOrganizationId(summary.organizationId);
      onAuthenticated(summary, resolvedSpace === 'client' ? 'client' : 'dashboard');
    } catch {
      handleBackendUnavailable('network');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPasswordRequest() {
    setError('');
    setResetEmailNotice('');
    if (!email.trim()) {
      setError('Saisissez d’abord votre adresse e-mail ci-dessus pour recevoir le lien.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/saas/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      setResetEmailNotice(
        data.message ||
          'Si un compte existe pour cet e-mail, un lien de réinitialisation a été envoyé.',
      );
    } catch {
      setError('Impossible de contacter le service de réinitialisation.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAcceptInvite() {
    setError('');
    setResetEmailNotice('');
    if (!inviteTokenInput.trim()) {
      setError('Collez le jeton d’invitation reçu.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/saas/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: inviteTokenInput.trim(),
          fullName: inviteFullName.trim() || undefined,
          password: password || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Acceptation impossible.');
        return;
      }
      setResetEmailNotice(
        `Invitation acceptée pour ${data.organizationName}. Connectez-vous avec ${data.email}.`,
      );
      setEmail(data.email || '');
      if (data.organizationId) setOrganizationId(data.organizationId);
      setInviteTokenInput('');
      setInviteFullName('');
    } catch {
      setError('Erreur réseau lors de l’acceptation de l’invitation.');
    } finally {
      setLoading(false);
    }
  }

  const exchangeSupabaseGoogleSession = useCallback(
    async (accessToken: string, spaceHint?: AuthSpace) => {
      setError('');
      setLoading(true);
      try {
        clearSessionsBeforeLogin();
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          credentials: 'include',
          body: JSON.stringify({
            ...(spaceHint ? { space: spaceHint } : {}),
            accessToken,
          }),
        });
        const parsed = await readApiJson<{
          error?: string;
          token?: string;
          space?: AuthSpace;
          session?: AuthSessionSummary;
        }>(res);
        if (parsed.isHtmlOrInvalid || res.status === 404 || res.status === 502 || res.status === 503) {
          handleBackendUnavailable(parsed.isHtmlOrInvalid ? 'not_json' : 'http');
          return;
        }
        const data = parsed.data;
        if (!res.ok || !data?.token || !data?.session) {
          setError(data?.error || 'Connexion Google refusée.');
          return;
        }
        const resolvedSpace = data.session.space || data.space || spaceHint || 'intranet';
        setBackendStatus('online');
        setBackendReason(null);
        setSpaceToken(resolvedSpace, data.token);
        if (data.session.organizationId) {
          setActiveOrganizationId(data.session.organizationId);
        }
        onAuthenticated(data.session, resolvedSpace === 'client' ? 'client' : 'dashboard');
      } catch {
        setError('Erreur réseau lors de la validation de la session Google Supabase.');
      } finally {
        setLoading(false);
      }
    },
    [onAuthenticated],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let pendingSpaceRaw: string | null = null;
    try {
      pendingSpaceRaw = sessionStorage.getItem('tpd_supabase_google_oauth_space');
    } catch {
      pendingSpaceRaw = null;
    }
    const hasCallbackParams =
      window.location.search.includes('code=') ||
      window.location.hash.includes('access_token=') ||
      window.location.search.includes('error_description=');
    if (!hasCallbackParams && pendingSpaceRaw === null) return;

    const searchParams = new URLSearchParams(window.location.search);
    const oauthErr = searchParams.get('error_description');
    if (oauthErr) {
      try {
        sessionStorage.removeItem('tpd_supabase_google_oauth_space');
      } catch {
        // ignore
      }
      setError(`Connexion Google annulée : ${oauthErr}`);
      return;
    }

    let cancelled = false;
    void restoreSupabaseSession().then((supaSession) => {
      if (cancelled) return;
      try {
        sessionStorage.removeItem('tpd_supabase_google_oauth_space');
      } catch {
        // ignore
      }
      if (!supaSession?.access_token) return;
      const hintedSpace =
        lockedSpace ||
        (pendingSpaceRaw && pendingSpaceRaw !== 'auto' ? (pendingSpaceRaw as AuthSpace) : undefined);
      void exchangeSupabaseGoogleSession(supaSession.access_token, hintedSpace);
    });
    return () => {
      cancelled = true;
    };
  }, [exchangeSupabaseGoogleSession, lockedSpace]);

  async function handleGoogleLogin() {
    setError('');
    setLoading(true);
    try {
      const supabase = await initSupabaseBrowserClient();
      if (!supabase) {
        setError(
          'Connexion Google via Supabase non configurée. Vérifiez les variables SUPABASE_URL et SUPABASE_ANON_KEY.',
        );
        return;
      }

      const existing = await restoreSupabaseSession();
      if (existing?.access_token) {
        await exchangeSupabaseGoogleSession(existing.access_token, lockedSpace);
        return;
      }

      try {
        sessionStorage.setItem('tpd_supabase_google_oauth_space', lockedSpace || 'auto');
      } catch {
        // ignore storage errors
      }
      const redirectPath = lockedSpace
        ? `/#/connexion?space=${encodeURIComponent(lockedSpace)}`
        : '/#/connexion';
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${redirectPath}`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (oauthError) {
        try {
          sessionStorage.removeItem('tpd_supabase_google_oauth_space');
        } catch {
          // ignore
        }
        setError(oauthError.message || 'Impossible de lancer la connexion Google via Supabase.');
      }
    } catch {
      setError('Connexion Google impossible. Vérifiez la configuration Supabase Auth.');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaimSuperadmin() {
    setError('');
    if (!email.trim() || !password || password.length < 12) {
      setError('Saisissez un e-mail valide et un mot de passe d’au moins 12 caractères.');
      return;
    }
    setLoading(true);
    try {
      clearSessionsBeforeLogin();
      persistRememberedCredentials();
      const res = await fetch('/api/auth/superadmin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: email.trim(),
          name: claimName.trim() || undefined,
          password,
        }),
      });
      const parsed = await readApiJson<{ error?: string; token?: string; space?: AuthSpace; user?: any }>(res);
      if (parsed.isHtmlOrInvalid || res.status === 404 || res.status === 502 || res.status === 503) {
        handleBackendUnavailable(parsed.isHtmlOrInvalid ? 'not_json' : 'http');
        return;
      }
      const data = parsed.data;
      if (!res.ok || !data?.token || !data?.user) {
        setError(data?.error || 'Impossible d’initialiser le compte Superadmin.');
        if (res.status === 403) {
          setNeedsSuperadminSetup(false);
          setShowClaimForm(false);
        }
        return;
      }
      setNeedsSuperadminSetup(false);
      setShowClaimForm(false);
      setSpaceToken('superadmin', data.token);
      const u = data.user;
      const summary: AuthSessionSummary = {
        userId: u.id,
        space: 'superadmin',
        name: u.name,
        email: u.email,
        role: u.role,
        organizationId: u.organizationId || 'tpd-superadmin',
        organizationName: u.organizationName || 'Administration Plateforme',
        subtitle: u.title,
        avatarUrl: u.avatarUrl,
        accessMode: u.accessMode,
        customAllowedSections: u.customAllowedSections,
      };
      setActiveOrganizationId(summary.organizationId);
      onAuthenticated(summary, 'dashboard');
    } catch {
      handleBackendUnavailable('network');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (showClaimForm && needsSuperadminSetup) {
      void handleClaimSuperadmin();
      return;
    }
    void loginWithCredentials(lockedSpace);
  }

  const brandLogoResolved = resolveMediaUrl(publicBranding?.logoUrl);
  const brandTitleText = publicBranding?.displayName?.trim() || 'Teranex';
  const brandSubtitleText = publicBranding?.brandSubtitle?.trim() || 'Teranga Prestige Digital';
  const brandAccent =
    publicBranding?.useWhiteLabelColors !== false && publicBranding?.primaryColor
      ? publicBranding.primaryColor
      : '#ec7d43';

  return (
    <SignInBackdrop className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {onBackToVitrine ? (
            <button
              type="button"
              onClick={onBackToVitrine}
              className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white/75 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                {publicBranding?.hidePlatformWatermark
                  ? 'Retour au portail public'
                  : 'Retour au site vitrine Teranex'}
              </span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5 text-xs text-white/70 whitespace-nowrap shrink-0">
            <span className="font-semibold text-white">{brandTitleText}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span>{brandSubtitleText}</span>
            {lockedSpace && (
              <>
                <span aria-hidden="true" className="text-white/30">/</span>
                <span className="font-semibold" style={{ color: brandAccent }}>
                  {SPACE_LABELS[lockedSpace]}
                </span>
              </>
            )}
          </div>
        </div>

        {backendStatus === 'offline' && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-2.5">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-start gap-2 text-xs text-amber-100">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    {backendReason === 'not_json'
                      ? 'Serveur API configuré invalide'
                      : 'Serveur API hors ligne'}
                  </div>
                  <div className="text-[11px] text-amber-200/80 mt-0.5">
                    Le backend d’authentification est requis pour se connecter.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowApiConfig((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300/35 bg-amber-500/20 hover:bg-amber-500/30 text-[11px] font-semibold text-amber-100 whitespace-nowrap"
              >
                <Settings2 className="w-3 h-3" />
                <span>URL API</span>
              </button>
            </div>
            {showApiConfig && (
              <form onSubmit={(e) => void handleSaveApiUrl(e)} className="flex flex-wrap items-center gap-2 pt-1">
                <SignInGlassInput
                  type="url"
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  placeholder="https://api.votre-domaine.com"
                  className="flex-1 min-w-[200px] h-9 text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-white text-[#071426] hover:bg-[#FAF7F2] text-xs font-semibold whitespace-nowrap"
                >
                  Appliquer
                </button>
                {getApiBaseUrl() && (
                  <button
                    type="button"
                    onClick={() => {
                      setApiUrlInput('');
                      setApiBaseUrl('');
                      void refreshAuthBackend();
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.06] text-xs font-medium text-white/80 hover:text-white whitespace-nowrap"
                  >
                    Effacer
                  </button>
                )}
              </form>
            )}
          </div>
        )}

        {/* Centered Interactive Glass Sign-In Card */}
        <div className="max-w-md w-full mx-auto">
          <SignInCardShell>
            {/* Brand Emblem & Heading */}
            <div className="text-center space-y-1.5 mb-5">
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', duration: 0.7 }}
                className="mx-auto w-12 h-12 rounded-full border border-white/15 bg-gradient-to-br from-[#0f294d]/85 to-[#071426] flex items-center justify-center relative overflow-hidden shadow-lg"
                style={{
                  boxShadow: `0 0 24px ${brandAccent}33`,
                }}
              >
                {brandLogoResolved ? (
                  <img
                    src={brandLogoResolved}
                    alt={brandTitleText}
                    className="w-8 h-8 object-contain relative z-10"
                  />
                ) : (
                  <span className="font-bjork-display italic text-lg font-bold bg-clip-text text-transparent bg-gradient-to-b from-white to-white/75 relative z-10">
                    {brandTitleText.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="absolute inset-0 bg-gradient-to-br from-white/15 to-transparent opacity-60" />
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 }}
                className="font-display text-xl font-bold tracking-tight text-white text-balance"
              >
                {publicBranding?.loginHeadline?.trim() || `Bienvenue sur ${brandTitleText}`}
              </motion.h1>

              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.18 }}
                className="text-white/65 text-xs"
              >
                {publicBranding?.loginSubtitle?.trim() ||
                  (lockedSpace
                    ? `Connectez-vous à l'espace ${SPACE_LABELS[lockedSpace]}`
                    : 'Connectez-vous à votre espace professionnel')}
              </motion.p>
            </div>

            {/* First-run Superadmin initialization banner (shown only when no Superadmin exists yet) */}
            {needsSuperadminSetup && (
              <div className="mb-4 p-3 rounded-lg bg-[#ec7d43]/15 border border-[#ec7d43]/40 text-xs text-white/90 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#ec7d43] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-white">
                        Initialisation Superadmin requise
                      </div>
                      <p className="text-[11px] text-white/75 mt-0.5">
                        Aucun compte Superadmin n’est encore actif sur cette instance. Initialisez le premier compte administrateur avec votre e-mail et un mot de passe fort (12+ caractères).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowClaimForm((v) => !v);
                      setError('');
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#ec7d43] hover:bg-[#d96c32] text-white font-semibold text-[11px] whitespace-nowrap shrink-0"
                  >
                    {showClaimForm ? 'Retour connexion' : 'Initialiser'}
                  </button>
                </div>
              </div>
            )}

            {/* Error Alert */}
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-medium">
                {error}
              </div>
            )}

            {/* Credentials Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {showClaimForm && needsSuperadminSetup && (
                <div className="space-y-1">
                  <label
                    htmlFor="claim-superadmin-name"
                    className="block text-[11px] font-medium text-white/70"
                  >
                    Nom complet du Superadmin (optionnel)
                  </label>
                  <SignInGlassInput
                    id="claim-superadmin-name"
                    type="text"
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    placeholder="Super Administrateur"
                    className="px-3"
                  />
                </div>
              )}
              {lockedSpace === 'intranet' && (
                <div className="space-y-1">
                  <label
                    htmlFor="login-org-id"
                    className="block text-[11px] font-medium text-white/70"
                  >
                    Identifiant d’organisation (optionnel)
                  </label>
                  <div className={`relative ${focusedInput === 'org' ? 'z-10' : ''}`}>
                    <div className="relative flex items-center overflow-hidden rounded-lg">
                      <Building2
                        className={`absolute left-3 w-4 h-4 pointer-events-none transition-colors duration-200 ${
                          focusedInput === 'org' ? 'text-white' : 'text-white/45'
                        }`}
                      />
                      <SignInGlassInput
                        id="login-org-id"
                        type="text"
                        value={organizationId}
                        onChange={(e) => setOrganizationId(e.target.value)}
                        onFocus={() => setFocusedInput('org')}
                        onBlur={() => setFocusedInput(null)}
                        placeholder="identifiant-organisation"
                        className="pl-10 pr-3"
                      />
                      {focusedInput === 'org' && (
                        <motion.div
                          layoutId="login-input-highlight"
                          className="absolute inset-0 bg-white/[0.04] -z-10 pointer-events-none"
                          transition={{ duration: 0.18 }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

                {/* Email Input */}
                <div className="space-y-1">
                  <label
                    htmlFor="login-email"
                    className="block text-[11px] font-medium text-white/70"
                  >
                    Adresse e-mail professionnelle
                  </label>
                  <motion.div
                    className={`relative ${focusedInput === 'email' ? 'z-10' : ''}`}
                    whileHover={{ scale: 1.005 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                  >
                    <div className="relative flex items-center overflow-hidden rounded-lg">
                      <Mail
                        className={`absolute left-3 w-4 h-4 pointer-events-none transition-colors duration-200 ${
                          focusedInput === 'email' ? 'text-white' : 'text-white/45'
                        }`}
                      />
                      <SignInGlassInput
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        onFocus={() => setFocusedInput('email')}
                        onBlur={() => setFocusedInput(null)}
                        placeholder="nom@entreprise.com"
                        className="pl-10 pr-3"
                      />
                      {focusedInput === 'email' && (
                        <motion.div
                          layoutId="login-input-highlight"
                          className="absolute inset-0 bg-white/[0.04] -z-10 pointer-events-none"
                          transition={{ duration: 0.18 }}
                        />
                      )}
                    </div>
                  </motion.div>
                </div>

                {/* Password Input */}
                <div className="space-y-1">
                  <label
                    htmlFor="login-password"
                    className="block text-[11px] font-medium text-white/70"
                  >
                    Mot de passe
                  </label>
                  <motion.div
                    className={`relative ${focusedInput === 'password' ? 'z-10' : ''}`}
                    whileHover={{ scale: 1.005 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                  >
                    <div className="relative flex items-center overflow-hidden rounded-lg">
                      <Lock
                        className={`absolute left-3 w-4 h-4 pointer-events-none transition-colors duration-200 ${
                          focusedInput === 'password' ? 'text-white' : 'text-white/45'
                        }`}
                      />
                      <SignInGlassInput
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onFocus={() => setFocusedInput('password')}
                        onBlur={() => setFocusedInput(null)}
                        placeholder="••••••••••••"
                        className="pl-10 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        className="absolute right-2.5 p-1 rounded text-white/50 hover:text-white transition-colors"
                      >
                        {showPassword ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <EyeClosed className="w-4 h-4" />
                        )}
                      </button>
                      {focusedInput === 'password' && (
                        <motion.div
                          layoutId="login-input-highlight"
                          className="absolute inset-0 bg-white/[0.04] -z-10 pointer-events-none"
                          transition={{ duration: 0.18 }}
                        />
                      )}
                    </div>
                  </motion.div>
                </div>

                {/* Remember Me & Password Help */}
                <div className="flex items-center justify-between pt-0.5 gap-2">
                  <label
                    htmlFor="remember-me"
                    className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-white/65 hover:text-white/90 transition-colors"
                  >
                    <span className="relative flex items-center justify-center">
                      <input
                        id="remember-me"
                        name="remember-me"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={() => setRememberMe((v) => !v)}
                        className="appearance-none h-4 w-4 rounded border border-white/25 bg-white/5 checked:bg-white checked:border-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ec7d43]/50 transition-all cursor-pointer"
                      />
                      {rememberMe && (
                        <motion.svg
                          initial={{ opacity: 0, scale: 0.5 }}
                          animate={{ opacity: 1, scale: 1 }}
                          xmlns="http://www.w3.org/2000/svg"
                          width="11"
                          height="11"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#071426"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="absolute pointer-events-none"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </motion.svg>
                      )}
                    </span>
                    <span>Se souvenir de moi</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowPasswordHelp((v) => !v)}
                    className="text-xs text-white/65 hover:text-white transition-colors whitespace-nowrap"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>

                {(showPasswordHelp || inviteTokenInput || resetEmailNotice) && (
                  <div className="p-3 rounded-lg bg-white/[0.05] border border-white/10 text-[11px] leading-relaxed text-white/75 space-y-2">
                    {resetEmailNotice && (
                      <div className="p-2 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-medium">
                        {resetEmailNotice}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Recevoir un lien de réinitialisation pour l’e-mail saisi :</span>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleForgotPasswordRequest()}
                        className="px-2.5 py-1 rounded bg-white text-[#071426] font-semibold text-[11px]"
                      >
                        Envoyer le lien
                      </button>
                    </div>
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <div className="text-white/85 font-semibold">Accepter une invitation d’entreprise :</div>
                      <SignInGlassInput
                        type="text"
                        value={inviteFullName}
                        onChange={(e) => setInviteFullName(e.target.value)}
                        placeholder="Nom complet (optionnel)"
                        className="w-full h-8 text-xs"
                      />
                      <div className="flex gap-1.5">
                        <SignInGlassInput
                          type="text"
                          value={inviteTokenInput}
                          onChange={(e) => setInviteTokenInput(e.target.value)}
                          placeholder="Jeton d'invitation reçu"
                          className="flex-1 h-8 text-xs"
                        />
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void handleAcceptInvite()}
                          className="px-2.5 py-1 rounded bg-[#ec7d43] text-white font-semibold text-[11px] whitespace-nowrap"
                        >
                          Valider
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Primary Animated Submit CTA */}
                <motion.button
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  type="submit"
                  disabled={loading}
                  className="w-full relative group/button mt-2 disabled:opacity-60"
                >
                  <div className="absolute inset-0 bg-[#ec7d43]/20 rounded-lg blur-md opacity-0 group-hover/button:opacity-70 transition-opacity duration-300 pointer-events-none" />
                  <div className="relative overflow-hidden bg-white hover:bg-[#FAF7F2] text-[#071426] font-semibold h-10 rounded-lg transition-colors flex items-center justify-center px-4">
                    <AnimatePresence mode="wait">
                      {loading ? (
                        <motion.div
                          key="loading"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex items-center gap-2 text-xs"
                        >
                          <div className="w-4 h-4 border-2 border-[#071426]/70 border-t-transparent rounded-full animate-spin" />
                          <span>Connexion en cours...</span>
                        </motion.div>
                      ) : (
                        <motion.span
                          key="button-text"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex items-center justify-center gap-1.5 text-sm font-semibold whitespace-nowrap"
                        >
                          <span>
                            {showClaimForm && needsSuperadminSetup
                              ? 'Créer et activer le compte Superadmin'
                              : lockedSpace
                              ? `Se connecter (${SPACE_LABELS[lockedSpace]})`
                              : 'Se connecter'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover/button:translate-x-1 transition-transform duration-200" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.button>

                {/* Divider */}
                <div className="relative py-1 flex items-center">
                  <div className="flex-grow border-t border-white/10" />
                  <span className="mx-3 text-[11px] text-white/50">ou</span>
                  <div className="flex-grow border-t border-white/10" />
                </div>

                {/* Google Sign In */}
                <motion.button
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full relative group/google disabled:opacity-60"
                >
                  <div className="relative overflow-hidden bg-white/[0.05] hover:bg-white/[0.1] text-white font-medium h-10 rounded-lg border border-white/15 hover:border-white/30 transition-colors flex items-center justify-center gap-2.5 px-4">
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span className="text-xs font-semibold text-white/90 group-hover/google:text-white transition-colors whitespace-nowrap">
                      {lockedSpace ? `Continuer avec Google (${SPACE_LABELS[lockedSpace]})` : 'Continuer avec Google'}
                    </span>
                    <motion.div
                      className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/[0.08] to-white/0 pointer-events-none"
                      initial={{ x: '-100%' }}
                      whileHover={{ x: '100%' }}
                      transition={{ duration: 0.9, ease: 'easeInOut' }}
                    />
                  </div>
                </motion.button>

                <p className="text-center text-[11px] text-white/50 pt-1">
                  Accès réservé aux comptes actifs enregistrés ou invités par un administrateur.
                </p>
              </form>
            </SignInCardShell>
        </div>
      </div>
    </SignInBackdrop>
  );
};
