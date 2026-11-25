import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { buildAuthHeaders, clearAllSpaceTokens, setSpaceToken } from '../lib/authHeaders';
import { ProfileAvatar } from './ui/MediaAvatar';
import type {
  AccountDirectoryEntry,
  AttendanceEntry,
  AttendanceQrPortalResolvePayload,
  AuthSessionSummary,
  AuthSpace,
} from '../types';

interface Props {
  session: AuthSessionSummary | null;
  onAuthenticated: (nextSession: AuthSessionSummary, targetSection?: 'dashboard' | 'hr') => void;
  onSignOut?: () => void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

function extractTokenFromScan(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    const qIdx = trimmed.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(trimmed.slice(qIdx + 1));
      const t = params.get('token');
      if (t) return t.trim();
    }
  }
  return trimmed;
}

export const QrAttendancePortalPage: React.FC<Props> = ({
  session,
  onAuthenticated,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const tokenParam = searchParams.get('token') || '';

  const [resolving, setResolving] = useState(false);
  const [resolveData, setResolveData] = useState<AttendanceQrPortalResolvePayload | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [scanError, setScanError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);

  // Employee login inside portal
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [switchAccountOpen, setSwitchAccountOpen] = useState(false);
  const [directoryAccounts, setDirectoryAccounts] = useState<AccountDirectoryEntry[]>([]);

  // Clocking form state
  const [clockStatus, setClockStatus] = useState<'PRESENT' | 'RETARD' | 'TELETRAVAIL'>('PRESENT');
  const [clockNote, setClockNote] = useState('');
  const [clocking, setClocking] = useState(false);
  const [clockReceipt, setClockReceipt] = useState<string>('');
  const [clockError, setClockError] = useState<string>('');

  // Live Dakar clock
  const [nowStr, setNowStr] = useState(() =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowStr(
        new Date().toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const resolveToken = useCallback(
    async (tok: string) => {
      const cleaned = extractTokenFromScan(tok);
      if (!cleaned) {
        setResolveData(null);
        return;
      }
      setResolving(true);
      setClockError('');
      try {
        const res = await fetch(
          `/api/public/attendance/qr-resolve?token=${encodeURIComponent(cleaned)}`,
          {
            headers: buildAuthHeaders(session?.space, false),
            credentials: 'include',
          },
        );
        const payload = (await res.json()) as AttendanceQrPortalResolvePayload;
        setResolveData(payload);
      } catch {
        setResolveData({
          valid: false,
          error: 'Impossible de vérifier ce QR Code pour le moment.',
        });
      } finally {
        setResolving(false);
      }
    },
    [session?.space],
  );

  useEffect(() => {
    if (tokenParam) {
      void resolveToken(tokenParam);
    } else {
      setResolveData(null);
    }
  }, [tokenParam, resolveToken]);

  useEffect(() => {
    fetch('/api/auth/directory')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: AccountDirectoryEntry[] } | null) => {
        if (data?.accounts) {
          setDirectoryAccounts(data.accounts);
        }
      })
      .catch(() => {
        // optional helper list
      });
  }, []);

  const applyScannedValue = useCallback(
    (rawVal: string) => {
      const tok = extractTokenFromScan(rawVal);
      if (!tok) {
        setScanError('QR Code non reconnu pour le pointage employé.');
        return;
      }
      stopCamera();
      setScanError('');
      setClockReceipt('');
      setSearchParams({ token: tok });
    },
    [setSearchParams, stopCamera],
  );

  async function startCameraScanner() {
    setScanError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Caméra non disponible sur cet appareil. Importez une image QR ou collez le lien ci-dessous.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);

      if (window.BarcodeDetector) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        scanTimerRef.current = window.setInterval(() => {
          const vid = videoRef.current;
          if (!vid || vid.readyState < 2) return;
          detector
            .detect(vid)
            .then((codes) => {
              const raw = codes.find((c) => c.rawValue)?.rawValue;
              if (raw) applyScannedValue(raw);
            })
            .catch(() => {});
        }, 450);
      } else {
        setScanError(
          'Votre navigateur ne prend pas en charge la lecture QR automatique en direct. Importez la photo du QR code ou collez son lien.',
        );
      }
    } catch {
      setScanError('Accès à la caméra refusé ou indisponible.');
    }
  }

  async function handleQrImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    if (!window.BarcodeDetector) {
      setScanError(
        'Le décodage automatique d’image QR n’est pas supporté par ce navigateur. Ouvrez directement le lien du QR code.',
      );
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      const raw = codes.find((c) => c.rawValue)?.rawValue;
      if (!raw) {
        setScanError('Aucun QR Code détecté dans cette image.');
        return;
      }
      applyScannedValue(raw);
    } catch {
      setScanError('Impossible de décoder ce QR Code.');
    }
  }

  async function loginEmployee(opts: {
    space: AuthSpace;
    demoUserId?: string;
    email?: string;
    password?: string;
  }) {
    setAuthError('');
    setAuthLoading(true);
    try {
      clearAllSpaceTokens();
      const orgId = resolveData?.checkpoint?.organizationId || 'tpd-demo-intranet';
      const trySpace = async (targetSpace: AuthSpace) => {
        const endpoint = `/api/${targetSpace}/auth/login`;
        const payload = opts.demoUserId
          ? { demoUserId: opts.demoUserId }
          : targetSpace === 'intranet'
            ? { organizationId: orgId, email: opts.email, password: opts.password }
            : { email: opts.email, password: opts.password };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        return { res, data: await res.json() };
      };

      let activeSpace: AuthSpace = opts.space;
      let result = await trySpace(activeSpace);
      if (!result.res.ok && !opts.demoUserId && activeSpace === 'intranet') {
        const accAttempt = await trySpace('accounting');
        if (accAttempt.res.ok) {
          result = accAttempt;
          activeSpace = 'accounting';
        }
      }

      if (!result.res.ok) {
        setAuthError(result.data.error || 'Identifiants employé invalides.');
        return;
      }

      const u = result.data.user;
      setSpaceToken(activeSpace, result.data.token);
      const nextSession: AuthSessionSummary = {
        userId: u.id,
        space: activeSpace,
        name: u.name,
        email: u.email,
        role: u.role,
        organizationId: u.organizationId || orgId,
        organizationName: u.organizationName || resolveData?.checkpoint?.organizationName || 'Teranga Prestige Digital',
        subtitle: u.title || u.jobTitle,
        avatarUrl: u.avatarUrl,
      };
      onAuthenticated(nextSession);
      setSwitchAccountOpen(false);
      setEmail('');
      setPassword('');
      setClockReceipt('');
      // Re-resolve immediately with new token
      const tok = extractTokenFromScan(tokenParam);
      if (tok) {
        const headers: Record<string, string> = {
          'X-Active-Space': activeSpace,
          Authorization: `Bearer ${result.data.token}`,
        };
        const r = await fetch(`/api/public/attendance/qr-resolve?token=${encodeURIComponent(tok)}`, {
          headers,
          credentials: 'include',
        });
        const payload = (await r.json()) as AttendanceQrPortalResolvePayload;
        setResolveData(payload);
      }
    } catch {
      setAuthError('Erreur de connexion au service d’authentification.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleQrClock(action: 'IN' | 'OUT') {
    if (!tokenParam || clocking) return;
    setClockError('');
    setClockReceipt('');
    setClocking(true);
    try {
      const res = await fetch('/api/hr/attendance/qr-clock', {
        method: 'POST',
        headers: buildAuthHeaders(session?.space, true),
        credentials: 'include',
        body: JSON.stringify({
          token: extractTokenFromScan(tokenParam),
          action,
          status: clockStatus,
          note: clockNote,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        entry?: AttendanceEntry;
        activeShift?: AttendanceEntry | null;
        recentEntries?: AttendanceEntry[];
      };
      if (!res.ok) {
        setClockError(payload.error || 'Pointage refusé.');
        return;
      }
      setClockNote('');
      setResolveData((prev) =>
        prev
          ? {
              ...prev,
              activeShift: payload.activeShift ?? null,
              recentEntries: payload.recentEntries ?? prev.recentEntries,
            }
          : prev,
      );
      setClockReceipt(
        action === 'IN'
          ? `Arrivée enregistrée à ${payload.entry?.checkInTime || nowStr} sur ${payload.entry?.site || 'site'}.`
          : `Fin de journée enregistrée à ${payload.entry?.checkOutTime || nowStr}.`,
      );
    } catch {
      setClockError('Impossible de joindre le serveur de pointage.');
    } finally {
      setClocking(false);
    }
  }

  const companyDemoAccounts = directoryAccounts.filter((acc) => {
    const cpOrg = resolveData?.checkpoint?.organizationId;
    if (!cpOrg) return acc.space === 'intranet';
    const normalizedAccOrg = acc.organizationId === 'tpd-demo-accounting' ? 'tpd-demo-intranet' : acc.organizationId;
    return (
      normalizedAccOrg === cpOrg &&
      (acc.space === 'intranet' || (acc.space === 'accounting' && acc.role !== 'READ_ONLY'))
    );
  });

  const cp = resolveData?.checkpoint;
  const emp = resolveData?.employee;
  const activeShift = resolveData?.activeShift;

  return (
    <div className="min-h-screen bg-[#FAF7F2] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Header minimal sécurisé */}
      <header className="bg-[#0B1F3A] text-white border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base truncate">
                Portail de Pointage Sécurisé
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {cp ? `${cp.organizationName} · ${cp.siteName}` : 'Entrée par QR Code employé'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-emerald-300 bg-white/5 px-2.5 py-1 rounded-lg">
              <Clock className="w-3.5 h-3.5" />
              {nowStr}
            </span>
            {session ? (
              <Link
                to="/app"
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Espace RH
              </Link>
            ) : (
              <Link
                to="/"
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Accueil
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* CAS 1 : Aucun QR token dans l'URL -> Point d'entrée Scanner */}
        {!tokenParam && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                Point d’entrée obligatoire par QR Code
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                Scannez le QR Code de votre entreprise
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Pour enregistrer votre arrivée ou votre départ, scannez le QR code officiel affiché sur votre site ou importez une capture du QR code.
              </p>
            </div>

            {scanError && (
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200">
                {scanError}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={() => void startCameraScanner()}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition"
                >
                  <Camera className="w-4 h-4" />
                  Activer la caméra
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition"
                >
                  Arrêter la caméra
                </button>
              )}

              <label className="cursor-pointer px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition">
                <Upload className="w-4 h-4" />
                Lire depuis une image QR
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleQrImageUpload(e)}
                />
              </label>
            </div>

            {cameraActive && (
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black aspect-video max-h-72 flex items-center justify-center">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                applyScannedValue(manualInput);
              }}
              className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2"
            >
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Ou coller le lien / jeton QR de pointage :
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Collez ici l’URL ou le code du QR sécurisé..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={!manualInput.trim()}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Ouvrir le portail
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Chargement vérification cryptographique */}
        {tokenParam && resolving && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-600 dark:text-slate-400">
            Vérification cryptographique du QR Code sécurisé...
          </div>
        )}

        {/* CAS 2 : QR Code invalide ou révoqué */}
        {tokenParam && !resolving && resolveData && !resolveData.valid && (
          <section className="rounded-2xl border-2 border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  QR Code de pointage invalide ou révoqué
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {resolveData.error ||
                    'Ce QR code n’est pas reconnu ou a été renouvelé par la direction.'}
                </p>
              </div>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/pointage-qr')}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
              >
                Scanner un autre QR Code
              </button>
            </div>
          </section>
        )}

        {/* CAS 3 : QR Code valide -> Portail Employé */}
        {tokenParam && !resolving && resolveData?.valid && cp && (
          <div className="space-y-6">
            {/* Bandeau Entreprise & Site vérifié */}
            <section className="rounded-2xl bg-[#0B1F3A] text-white p-6 space-y-3 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-emerald-300">
                  <ShieldCheck className="w-4 h-4" />
                  QR Code Sécurisé Vérifié · {cp.code} (v{cp.tokenVersion})
                </span>
                <button
                  type="button"
                  onClick={() => void resolveToken(tokenParam)}
                  className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Actualiser
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-amber-300 shrink-0" />
                    {cp.organizationName}
                  </h1>
                  <p className="text-sm text-slate-200 mt-1 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
                    {cp.label} — Site : <span className="font-semibold text-white">{cp.siteName}</span>
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-2xl font-bold text-white">{nowStr}</div>
                  <div className="text-xs text-slate-300">
                    {new Date().toLocaleDateString('fr-FR', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Sous-cas A : Employé non connecté ou changement de compte */}
            {(!emp || switchAccountOpen) && (
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      Identification de l’employé
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Connectez-vous avec votre compte collaborateur {cp.organizationName} pour accéder à votre portail de pointage.
                    </p>
                  </div>
                  {switchAccountOpen && (
                    <button
                      type="button"
                      onClick={() => setSwitchAccountOpen(false)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Annuler
                    </button>
                  )}
                </div>

                {authError && (
                  <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                    {authError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loginEmployee({ space: 'intranet', email, password });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="E-mail professionnel..."
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mot de passe..."
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-4 h-4" />
                    {authLoading ? 'Connexion...' : 'Accéder au pointage'}
                  </button>
                </form>

                {companyDemoAccounts.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Accès rapide collaborateurs ({cp.organizationName}) :
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {companyDemoAccounts.map((acc) => (
                        <button
                          key={acc.userId}
                          type="button"
                          disabled={authLoading}
                          onClick={() =>
                            void loginEmployee({ space: acc.space, demoUserId: acc.userId })
                          }
                          className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProfileAvatar src={acc.avatarUrl} name={acc.name} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {acc.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {acc.subtitle}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                            Pointer →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Sous-cas B : Connecté mais pas employé de cette entreprise */}
            {emp && !resolveData.sameOrganization && !switchAccountOpen && (
              <section className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Compte connecté non rattaché à cette entreprise
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Vous êtes actuellement connecté en tant que <strong>{emp.name}</strong> ({emp.organizationName}). Ce QR code est réservé aux employés internes de <strong>{cp.organizationName}</strong>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSwitchAccountOpen(true)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Changer de compte employé
                </button>
              </section>
            )}

            {/* Sous-cas C : Portail de Pointage de l'employé authentifié */}
            {emp && resolveData.sameOrganization && !switchAccountOpen && (
              <>
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProfileAvatar src={emp.avatarUrl} name={emp.name} size="lg" />
                      <div className="min-w-0">
                        <div className="font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                          {emp.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {emp.jobTitle || emp.role} · {emp.department || cp.organizationName}
                          {emp.matricule ? ` · ${emp.matricule}` : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSwitchAccountOpen(true)}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Changer d’employé
                    </button>
                  </div>

                  {clockReceipt && (
                    <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-sm font-medium flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>{clockReceipt}</span>
                    </div>
                  )}

                  {clockError && (
                    <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-medium">
                      {clockError}
                    </div>
                  )}

                  {/* État du poste du jour */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Statut de votre journée
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {activeShift
                          ? `En poste depuis ${activeShift.checkInTime} (${activeShift.site})`
                          : 'Prêt pour un pointage d’arrivée'}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        activeShift
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {activeShift ? 'Arrivée enregistrée' : 'Hors poste'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {!activeShift && (
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Statut de présence
                        </label>
                        <select
                          value={clockStatus}
                          onChange={(e) =>
                            setClockStatus(e.target.value as 'PRESENT' | 'RETARD' | 'TELETRAVAIL')
                          }
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                        >
                          <option value="PRESENT">Présent sur site</option>
                          <option value="RETARD">Retard signalé</option>
                          <option value="TELETRAVAIL">Télétravail</option>
                        </select>
                      </div>
                    )}
                    <div className={activeShift ? 'sm:col-span-2' : ''}>
                      <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Commentaire optionnel
                      </label>
                      <input
                        type="text"
                        value={clockNote}
                        onChange={(e) => setClockNote(e.target.value)}
                        placeholder="Ex. Prise de poste accueil, intervention client..."
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    {!activeShift ? (
                      <button
                        type="button"
                        disabled={clocking}
                        onClick={() => void handleQrClock('IN')}
                        className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        {clocking ? 'Enregistrement...' : 'Pointer mon arrivée maintenant'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={clocking}
                        onClick={() => void handleQrClock('OUT')}
                        className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
                      >
                        <LogOut className="w-5 h-5" />
                        {clocking ? 'Clôture...' : 'Pointer ma sortie (fin de journée)'}
                      </button>
                    )}
                  </div>
                </section>

                {/* Historique personnel des pointages */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Mes derniers pointages
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      {(resolveData.recentEntries || []).length} entrée(s)
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(resolveData.recentEntries || []).length === 0 ? (
                      <div className="p-5 text-xs text-slate-500">
                        Aucun pointage enregistré pour le moment.
                      </div>
                    ) : (
                      (resolveData.recentEntries || []).map((att) => (
                        <div
                          key={att.id}
                          className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProfileAvatar
                              src={att.userAvatarUrl || emp.avatarUrl}
                              name={att.userName || emp.name}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {att.date} · {att.site}
                              </div>
                              <div className="text-slate-500 dark:text-slate-400 truncate">
                                {att.verifiedViaQr ? `QR Sécurisé (${att.qrCheckpointCode || att.mode})` : att.mode}
                                {att.note ? ` · ${att.note}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {att.checkInTime} {att.checkOutTime ? `→ ${att.checkOutTime}` : '· En poste'}
                            </div>
                            <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                              {att.status}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
