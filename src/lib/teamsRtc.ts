export interface AcquiredMediaResult {
  stream: MediaStream | null;
  hasAudio: boolean;
  hasVideo: boolean;
  warning: string | null;
  errorCode: string | null;
}

export interface AcquiredDisplayResult {
  stream: MediaStream | null;
  hasAudio: boolean;
  errorCode: string | null;
  blockedByPolicy: boolean;
  errorMessage: string | null;
}

export interface MediaDevicesSnapshot {
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
}

export const RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

function describeMediaError(err: unknown): { code: string; message: string } {
  const domErr = err as { name?: string; message?: string } | null;
  const name = domErr?.name || 'Error';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'PERMISSION_DENIED',
      message:
        'Accès micro/caméra bloqué par le navigateur ou la fenêtre intégrée. Autorisez les permissions ou restez connecté en mode écoute/partage d’écran.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NOT_FOUND',
      message:
        'Aucun périphérique micro/caméra détecté sur cet appareil — mode écoute et partage d’écran actif.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'DEVICE_BUSY',
      message:
        'Micro ou caméra déjà utilisé par une autre application/onglet — mode écoute/partage actif.',
    };
  }
  if (name === 'OverconstrainedError') {
    return {
      code: 'OVERCONSTRAINED',
      message: 'Le périphérique sélectionné ne supporte pas cette résolution — bascule automatique.',
    };
  }
  return {
    code: name,
    message:
      'Accès caméra/micro indisponible — vous restez connecté en mode écoute et partage d’écran.',
  };
}

export async function acquireLocalMedia(opts: {
  wantAudio: boolean;
  wantVideo: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
}): Promise<AcquiredMediaResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      hasAudio: false,
      hasVideo: false,
      warning:
        'Capture audio/vidéo indisponible dans ce contexte navigateur (HTTPS requis). Mode écoute/partage actif.',
      errorCode: 'UNSUPPORTED',
    };
  }

  const audioConstraint: boolean | MediaTrackConstraints = opts.wantAudio
    ? opts.audioDeviceId
      ? { deviceId: { exact: opts.audioDeviceId }, echoCancellation: true, noiseSuppression: true }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : false;

  const videoConstraint: boolean | MediaTrackConstraints = opts.wantVideo
    ? opts.videoDeviceId
      ? { deviceId: { exact: opts.videoDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
    : false;

  // Tier 1: Try requested audio + video together
  if (opts.wantAudio || opts.wantVideo) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraint,
        video: videoConstraint,
      });
      return {
        stream,
        hasAudio: stream.getAudioTracks().length > 0,
        hasVideo: stream.getVideoTracks().length > 0,
        warning: null,
        errorCode: null,
      };
    } catch (firstErr) {
      // Tier 2: If video was requested too, fallback to audio-only so user can still speak/hear
      if (opts.wantVideo && opts.wantAudio) {
        try {
          const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraint,
            video: false,
          });
          const desc = describeMediaError(firstErr);
          return {
            stream: audioOnlyStream,
            hasAudio: audioOnlyStream.getAudioTracks().length > 0,
            hasVideo: false,
            warning:
              desc.code === 'NOT_FOUND'
                ? 'Aucune caméra détectée — appel basculé avec votre microphone actif.'
                : 'Caméra indisponible ou refusée — vous participez avec votre microphone actif.',
            errorCode: desc.code,
          };
        } catch {
          // Tier 3: Try video-only if mic failed
          try {
            const videoOnlyStream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: videoConstraint,
            });
            return {
              stream: videoOnlyStream,
              hasAudio: false,
              hasVideo: videoOnlyStream.getVideoTracks().length > 0,
              warning: 'Microphone indisponible — caméra active sans micro.',
              errorCode: 'AUDIO_UNAVAILABLE',
            };
          } catch (thirdErr) {
            const desc = describeMediaError(thirdErr);
            return {
              stream: null,
              hasAudio: false,
              hasVideo: false,
              warning: desc.message,
              errorCode: desc.code,
            };
          }
        }
      }

      // If constrained deviceId failed, retry without exact deviceId constraint
      if (opts.audioDeviceId || opts.videoDeviceId) {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            audio: opts.wantAudio ? { echoCancellation: true, noiseSuppression: true } : false,
            video: opts.wantVideo ? true : false,
          });
          return {
            stream: fallbackStream,
            hasAudio: fallbackStream.getAudioTracks().length > 0,
            hasVideo: fallbackStream.getVideoTracks().length > 0,
            warning: null,
            errorCode: null,
          };
        } catch (retryErr) {
          const desc = describeMediaError(retryErr);
          return {
            stream: null,
            hasAudio: false,
            hasVideo: false,
            warning: desc.message,
            errorCode: desc.code,
          };
        }
      }

      const desc = describeMediaError(firstErr);
      return {
        stream: null,
        hasAudio: false,
        hasVideo: false,
        warning: desc.message,
        errorCode: desc.code,
      };
    }
  }

  return {
    stream: null,
    hasAudio: false,
    hasVideo: false,
    warning: null,
    errorCode: null,
  };
}

function isPolicyBlockedError(err: unknown, elapsedMs: number): boolean {
  const domErr = err as { name?: string; message?: string } | null;
  const name = domErr?.name || '';
  const msg = (domErr?.message || '').toLowerCase();
  if (
    msg.includes('permissions policy') ||
    msg.includes('display-capture') ||
    msg.includes('disallowed by') ||
    name === 'SecurityError'
  ) {
    return true;
  }
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  if (inIframe && (name === 'NotAllowedError' || name === 'PermissionDeniedError') && elapsedMs < 350) {
    return true;
  }
  return false;
}

export async function acquireDisplayMedia(): Promise<AcquiredDisplayResult> {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return {
      stream: null,
      hasAudio: false,
      errorCode: 'INSECURE_CONTEXT',
      blockedByPolicy: true,
      errorMessage:
        'Le partage d’écran nécessite un contexte sécurisé (HTTPS). Vous pouvez partager un support visuel à la place.',
    };
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return {
      stream: null,
      hasAudio: false,
      errorCode: 'UNSUPPORTED',
      blockedByPolicy: true,
      errorMessage:
        'Capture d’écran système indisponible dans ce navigateur ou fenêtre intégrée. Utilisez le partage de support visuel ci-dessous.',
    };
  }

  // Tier 1: Video + System/Tab Audio
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 24, max: 60 } },
      audio: true,
    });
    return {
      stream,
      hasAudio: stream.getAudioTracks().length > 0,
      errorCode: null,
      blockedByPolicy: false,
      errorMessage: null,
    };
  } catch (err1) {
    const elapsed1 = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    const domErr1 = err1 as { name?: string; message?: string } | null;
    const name1 = domErr1?.name || 'Error';

    if (isPolicyBlockedError(err1, elapsed1)) {
      return {
        stream: null,
        hasAudio: false,
        errorCode: 'POLICY_BLOCKED',
        blockedByPolicy: true,
        errorMessage:
          'Le partage d’écran système est restreint par la fenêtre intégrée (Permissions-Policy display-capture). Ouvrez dans un onglet dédié ou partagez un support/diapositive ci-dessous.',
      };
    }

    // If user explicitly clicked Cancel in the browser screen picker after it appeared
    if ((name1 === 'NotAllowedError' || name1 === 'AbortError') && elapsed1 >= 450) {
      return {
        stream: null,
        hasAudio: false,
        errorCode: 'CANCELLED',
        blockedByPolicy: false,
        errorMessage: 'Partage d’écran annulé.',
      };
    }

    // Tier 2: Retry video-only (many browsers/OS throw NotSupportedError / TypeError / OverconstrainedError when audio: true)
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const videoOnlyStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      return {
        stream: videoOnlyStream,
        hasAudio: false,
        errorCode: null,
        blockedByPolicy: false,
        errorMessage: null,
      };
    } catch (err2) {
      const elapsed2 = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t1;
      const domErr2 = err2 as { name?: string } | null;
      const name2 = domErr2?.name || 'Error';

      if (isPolicyBlockedError(err2, elapsed2)) {
        return {
          stream: null,
          hasAudio: false,
          errorCode: 'POLICY_BLOCKED',
          blockedByPolicy: true,
          errorMessage:
            'Le partage d’écran système est bloqué dans cet aperçu intégré. Utilisez le partage de support visuel ci-dessous ou ouvrez l’application dans un onglet indépendant.',
        };
      }

      if (name2 === 'NotAllowedError' || name2 === 'AbortError') {
        return {
          stream: null,
          hasAudio: false,
          errorCode: 'CANCELLED',
          blockedByPolicy: false,
          errorMessage: 'Partage d’écran annulé.',
        };
      }

      if (name2 === 'NotReadableError' || name2 === 'InvalidStateError') {
        return {
          stream: null,
          hasAudio: false,
          errorCode: name2,
          blockedByPolicy: false,
          errorMessage: 'Impossible de capturer la fenêtre ou l’écran sélectionné (accès système refusé).',
        };
      }

      return {
        stream: null,
        hasAudio: false,
        errorCode: name2,
        blockedByPolicy: false,
        errorMessage: `Échec du partage d’écran (${name2}).`,
      };
    }
  }
}

export interface PresentationShareSession {
  stream: MediaStream;
  setImageDataUrl: (dataUrl: string | null, label?: string) => void;
  setSlideText: (headline: string, body?: string) => void;
  cleanup: () => void;
}

export function createPresentationShareStream(initial: {
  title: string;
  presenterName: string;
  imageDataUrl?: string | null;
  imageLabel?: string;
  slideBody?: string;
}): PresentationShareSession | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  if (typeof canvas.captureStream !== 'function') return null;

  let currentTitle = initial.title || 'Présentation en direct';
  let currentBody = initial.slideBody || 'Support visuel partagé dans la réunion';
  let currentImage: HTMLImageElement | null = null;
  let currentImageLabel = initial.imageLabel || '';
  let stopped = false;

  const loadImage = (dataUrl: string | null, label?: string) => {
    currentImageLabel = label || '';
    if (!dataUrl) {
      currentImage = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (!stopped) currentImage = img;
    };
    img.src = dataUrl;
  };

  if (initial.imageDataUrl) {
    loadImage(initial.imageDataUrl, initial.imageLabel);
  }

  const drawFrame = () => {
    if (stopped) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Header bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvas.width, 58);
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(32, 29, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(currentTitle.slice(0, 68), 52, 36);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px "JetBrains Mono", monospace';
    const rightTag = `${initial.presenterName} · ${new Date().toLocaleTimeString('fr-FR')}`;
    const tagW = ctx.measureText(rightTag).width;
    ctx.fillText(rightTag, canvas.width - tagW - 28, 35);

    if (currentImage && currentImage.complete && currentImage.naturalWidth > 0) {
      const pad = 28;
      const availW = canvas.width - pad * 2;
      const availH = canvas.height - 58 - pad * 2;
      const scale = Math.min(availW / currentImage.naturalWidth, availH / currentImage.naturalHeight);
      const dw = currentImage.naturalWidth * scale;
      const dh = currentImage.naturalHeight * scale;
      const dx = (canvas.width - dw) / 2;
      const dy = 58 + (canvas.height - 58 - dh) / 2;
      ctx.drawImage(currentImage, dx, dy, dw, dh);
      if (currentImageLabel) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(28, canvas.height - 44, 420, 28);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(currentImageLabel.slice(0, 52), 38, canvas.height - 25);
      }
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.fillRect(72, 110, canvas.width - 144, canvas.height - 170);
      ctx.strokeRect(72, 110, canvas.width - 144, canvas.height - 170);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 16px "JetBrains Mono", monospace';
      ctx.fillText('PARTAGE DE PRÉSENTATION EN DIRECT', 110, 175);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(currentTitle.slice(0, 48), 110, 235);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '22px "Plus Jakarta Sans", sans-serif';
      const words = currentBody.split(/\s+/);
      let line = '';
      let y = 305;
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > canvas.width - 230) {
          ctx.fillText(line, 110, y);
          line = w;
          y += 34;
          if (y > canvas.height - 95) break;
        } else {
          line = test;
        }
      }
      if (line && y <= canvas.height - 95) {
        ctx.fillText(line, 110, y);
      }
    }
  };

  drawFrame();
  const timerId = typeof window !== 'undefined' ? window.setInterval(drawFrame, 120) : 0;
  const stream = canvas.captureStream(10);

  return {
    stream,
    setImageDataUrl: (dataUrl, label) => {
      loadImage(dataUrl, label);
      drawFrame();
    },
    setSlideText: (headline, body) => {
      currentTitle = headline || currentTitle;
      if (body !== undefined) currentBody = body;
      drawFrame();
    },
    cleanup: () => {
      stopped = true;
      if (timerId && typeof window !== 'undefined') window.clearInterval(timerId);
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

export async function enumerateMediaDevices(): Promise<MediaDevicesSnapshot> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { audioInputs: [], videoInputs: [], audioOutputs: [] };
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      audioInputs: devices.filter((d) => d.kind === 'audioinput'),
      videoInputs: devices.filter((d) => d.kind === 'videoinput'),
      audioOutputs: devices.filter((d) => d.kind === 'audiooutput'),
    };
  } catch {
    return { audioInputs: [], videoInputs: [], audioOutputs: [] };
  }
}

export function createAudioLevelMonitor(
  stream: MediaStream | null,
  onLevel: (level: number, isSpeaking: boolean) => void,
): () => void {
  if (!stream || stream.getAudioTracks().length === 0 || typeof window === 'undefined') {
    onLevel(0, false);
    return () => {};
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    onLevel(0, false);
    return () => {};
  }

  let closed = false;
  let rafId = 0;
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (closed) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        sum += data[i];
      }
      const avg = sum / (data.length * 255);
      const trackEnabled = stream.getAudioTracks().some((t) => t.enabled && t.readyState === 'live');
      const level = trackEnabled ? Math.min(1, avg * 2.4) : 0;
      onLevel(level, level > 0.08);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
  } catch {
    onLevel(0, false);
  }

  return () => {
    closed = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  };
}

export function startIncomingRingtone(): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timerId: number | null = null;
  let ctx: AudioContext | null = null;

  const playPulse = () => {
    if (stopped) return;
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      gain.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc1.frequency.setValueAtTime(659.25, now + 0.16); // E5
      osc1.connect(gain);
      osc1.start(now);
      osc1.stop(now + 0.45);
    } catch {
      // Autoplay policies may block audio until interaction
    }
  };

  playPulse();
  timerId = window.setInterval(playPulse, 2200);

  return () => {
    stopped = true;
    if (timerId) window.clearInterval(timerId);
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  };
}

export function recordingExtensionFromMime(mimeType: string): 'webm' | 'mp4' | 'ogg' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4')) return 'mp4';
  if (lower.includes('ogg')) return 'ogg';
  return 'webm';
}

export function getSupportedRecordingMimeCandidates(hasVideo: boolean, hasAudio: boolean): string[] {
  if (typeof MediaRecorder === 'undefined') {
    return [hasVideo ? 'video/webm' : 'audio/webm'];
  }

  let candidates: string[];
  if (hasVideo && hasAudio) {
    candidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=h264,opus',
      'video/webm',
      'video/mp4',
    ];
  } else if (hasVideo && !hasAudio) {
    // Crucial: never specify ",opus" when stream has zero audio tracks, otherwise MediaRecorder throws NotSupportedError
    candidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm;codecs=h264',
      'video/webm',
      'video/mp4',
    ];
  } else {
    candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4', 'video/webm'];
  }

  return candidates.filter((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

export function pickSupportedRecordingMimeType(hasVideo: boolean, hasAudio = true): string {
  const supported = getSupportedRecordingMimeCandidates(hasVideo, hasAudio);
  if (supported.length > 0) return supported[0];
  return hasVideo ? 'video/webm' : 'audio/webm';
}

export function createSafeMediaRecorder(
  stream: MediaStream,
  hasVideo: boolean,
  hasAudio: boolean,
): { recorder: MediaRecorder; mimeType: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Enregistrement média non supporté par ce navigateur.');
  }

  const candidates = getSupportedRecordingMimeCandidates(hasVideo, hasAudio);
  const attempts: MediaRecorderOptions[] = [];
  for (const mime of candidates) {
    attempts.push({
      mimeType: mime,
      ...(hasVideo ? { videoBitsPerSecond: 750_000 } : {}),
      ...(hasAudio ? { audioBitsPerSecond: 96_000 } : {}),
    });
    attempts.push({ mimeType: mime });
  }
  attempts.push({
    ...(hasVideo ? { videoBitsPerSecond: 750_000 } : {}),
    ...(hasAudio ? { audioBitsPerSecond: 96_000 } : {}),
  });
  attempts.push({});

  let lastErr: unknown = null;
  for (const opts of attempts) {
    try {
      const mr = Object.keys(opts).length > 0 ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
      const actualMime = mr.mimeType || opts.mimeType || (hasVideo ? 'video/webm' : 'audio/webm');
      return { recorder: mr, mimeType: actualMime };
    } catch (e) {
      lastErr = e;
    }
  }

  throw new Error(
    lastErr instanceof Error ? lastErr.message : 'Impossible d’initialiser MediaRecorder.',
  );
}

function drawVideoContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.min(dw / vw, dh / vh);
  const w = vw * scale;
  const h = vh * scale;
  const x = dx + (dw - w) / 2;
  const y = dy + (dh - h) / 2;
  ctx.drawImage(video, x, y, w, h);
}

export async function createMixedRecordingStream(opts: {
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  fallbackTitle?: string;
  getLocalStream?: () => MediaStream | null;
  getScreenStream?: () => MediaStream | null;
  getRemoteStreams?: () => Record<string, MediaStream>;
  getParticipantNames?: () => string[];
}): Promise<{ stream: MediaStream | null; hasVideo: boolean; hasAudio: boolean; cleanup: () => void }> {
  const readLocal = () => (opts.getLocalStream ? opts.getLocalStream() : opts.localStream);
  const readScreen = () => (opts.getScreenStream ? opts.getScreenStream() : opts.screenStream);
  const readRemotes = () => (opts.getRemoteStreams ? opts.getRemoteStreams() : opts.remoteStreams);

  // Collect & mix all live audio tracks using a resumed AudioContext
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const connectedTrackIds = new Set<string>();
  const rawAudioTracks: MediaStreamTrack[] = [];

  const collectLiveAudioTracks = (): MediaStreamTrack[] => {
    const out: MediaStreamTrack[] = [];
    const seen = new Set<string>();
    const addFrom = (s: MediaStream | null | undefined) => {
      if (!s) return;
      for (const t of s.getAudioTracks()) {
        if (t.readyState === 'live' && !seen.has(t.id)) {
          seen.add(t.id);
          out.push(t);
        }
      }
    };
    addFrom(readLocal());
    addFrom(readScreen());
    Object.values(readRemotes()).forEach(addFrom);
    return out;
  };

  const initialAudioTracks = collectLiveAudioTracks();
  let mixedAudioTracks: MediaStreamTrack[] = [];

  if (AudioCtx && initialAudioTracks.length > 0) {
    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      if (audioCtx.state === 'running') {
        audioDest = audioCtx.createMediaStreamDestination();
        const wireTracks = (tracks: MediaStreamTrack[]) => {
          for (const t of tracks) {
            if (connectedTrackIds.has(t.id) || !audioCtx || !audioDest) continue;
            try {
              const singleStream = new MediaStream([t]);
              const srcNode = audioCtx.createMediaStreamSource(singleStream);
              srcNode.connect(audioDest);
              connectedTrackIds.add(t.id);
            } catch {
              // ignore unmixable track
            }
          }
        };
        wireTracks(initialAudioTracks);
        mixedAudioTracks = audioDest.stream.getAudioTracks();
      } else {
        rawAudioTracks.push(...initialAudioTracks);
        mixedAudioTracks = rawAudioTracks;
      }
    } catch {
      mixedAudioTracks = initialAudioTracks;
    }
  } else if (initialAudioTracks.length > 0) {
    mixedAudioTracks = initialAudioTracks;
  }

  let audioSyncTimer = 0;
  if (audioCtx && audioDest && typeof window !== 'undefined') {
    audioSyncTimer = window.setInterval(() => {
      if (!audioCtx || audioCtx.state === 'closed' || !audioDest) return;
      for (const t of collectLiveAudioTracks()) {
        if (connectedTrackIds.has(t.id)) continue;
        try {
          const srcNode = audioCtx.createMediaStreamSource(new MediaStream([t]));
          srcNode.connect(audioDest);
          connectedTrackIds.add(t.id);
        } catch {
          // ignore
        }
      }
    }, 500);
  }

  // Always prefer a dynamic live compositor canvas (960x540 @ 12fps) so:
  // 1. Mid-recording transitions (camera/screen share on or off) are recorded seamlessly
  // 2. Audio-only / no-hardware calls produce valid continuous video frames instead of 0-byte static canvas files
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    if (typeof canvas.captureStream === 'function') {
      const mainVideoEl = document.createElement('video');
      mainVideoEl.muted = true;
      mainVideoEl.playsInline = true;
      mainVideoEl.autoplay = true;

      const pipVideoEl = document.createElement('video');
      pipVideoEl.muted = true;
      pipVideoEl.playsInline = true;
      pipVideoEl.autoplay = true;

      let mainTrackId = '';
      let pipTrackId = '';
      const startedAt = Date.now();
      let stopped = false;

      const bindVideoElement = (
        el: HTMLVideoElement,
        track: MediaStreamTrack | null,
        currentTrackId: string,
      ): string => {
        if (!track) {
          if (currentTrackId) {
            el.srcObject = null;
          }
          return '';
        }
        if (track.id !== currentTrackId || !el.srcObject) {
          el.srcObject = new MediaStream([track]);
          void el.play().catch(() => {});
        }
        return track.id;
      };

      const renderFrame = () => {
        if (stopped) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const screenTrack =
          readScreen()
            ?.getVideoTracks()
            .find((t) => t.readyState === 'live' && t.enabled) || null;
        const localCamTrack =
          readLocal()
            ?.getVideoTracks()
            .find((t) => t.readyState === 'live' && t.enabled) || null;
        const remoteVideoTrack =
          Object.values(readRemotes())
            .flatMap((s) => s.getVideoTracks())
            .find((t) => t.readyState === 'live' && t.enabled) || null;

        const primaryTrack = screenTrack || localCamTrack || remoteVideoTrack;
        const pipTrack = screenTrack ? localCamTrack || remoteVideoTrack : localCamTrack && remoteVideoTrack ? localCamTrack : null;

        mainTrackId = bindVideoElement(mainVideoEl, primaryTrack, mainTrackId);
        pipTrackId = bindVideoElement(pipVideoEl, pipTrack, pipTrackId);

        // Background
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const hasPrimaryVideo =
          primaryTrack && mainVideoEl.readyState >= 2 && mainVideoEl.videoWidth > 0 && mainVideoEl.videoHeight > 0;

        if (hasPrimaryVideo) {
          drawVideoContain(ctx, mainVideoEl, 0, 0, canvas.width, canvas.height);

          if (pipTrack && pipVideoEl.readyState >= 2 && pipVideoEl.videoWidth > 0) {
            const pipW = 216;
            const pipH = 122;
            const pipX = canvas.width - pipW - 18;
            const pipY = canvas.height - pipH - 18;
            ctx.fillStyle = '#020617';
            ctx.fillRect(pipX - 2, pipY - 2, pipW + 4, pipH + 4);
            drawVideoContain(ctx, pipVideoEl, pipX, pipY, pipW, pipH);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 2;
            ctx.strokeRect(pipX - 2, pipY - 2, pipW + 4, pipH + 4);
          }
        } else {
          // Audio / meeting stage fallback card with continuous live clock so frames always advance
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 2;
          ctx.fillRect(48, 48, canvas.width - 96, canvas.height - 96);
          ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 14px "JetBrains Mono", monospace';
          ctx.fillText('TERANEX TEAMS · ENREGISTREMENT RÉUNION', 84, 112);

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
          ctx.fillText((opts.fallbackTitle || 'Réunion Teranex').slice(0, 44), 84, 168);

          const names = opts.getParticipantNames ? opts.getParticipantNames() : [];
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '18px "Plus Jakarta Sans", sans-serif';
          const subtitle =
            names.length > 0
              ? `Participants (${names.length}) : ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}`
              : 'Session audio / collaboration enregistrée';
          ctx.fillText(subtitle.slice(0, 74), 84, 218);

          const audioLive = collectLiveAudioTracks().length > 0;
          ctx.fillStyle = audioLive ? '#34d399' : '#94a3b8';
          ctx.font = '16px "JetBrains Mono", monospace';
          ctx.fillText(
            audioLive ? 'Flux audio actif capturé' : 'Mode conférence sans caméra active',
            84,
            262,
          );
        }

        // Top-left live REC badge (ensures canvas pixels change every second even on still screens)
        const elapsedSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
        const ss = String(elapsedSec % 60).padStart(2, '0');
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(16, 16, 124, 30);
        ctx.fillStyle = elapsedSec % 2 === 0 ? '#ef4444' : '#f87171';
        ctx.beginPath();
        ctx.arc(32, 31, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px "JetBrains Mono", monospace';
        ctx.fillText(`REC ${mm}:${ss}`, 46, 36);
      };

      renderFrame();
      const renderTimer = typeof window !== 'undefined' ? window.setInterval(renderFrame, 90) : 0;
      const canvasStream = canvas.captureStream(12);
      const out = new MediaStream();
      canvasStream.getVideoTracks().forEach((t) => out.addTrack(t));
      mixedAudioTracks.forEach((t) => out.addTrack(t));

      return {
        stream: out,
        hasVideo: out.getVideoTracks().length > 0,
        hasAudio: out.getAudioTracks().length > 0,
        cleanup: () => {
          stopped = true;
          if (renderTimer && typeof window !== 'undefined') window.clearInterval(renderTimer);
          if (audioSyncTimer && typeof window !== 'undefined') window.clearInterval(audioSyncTimer);
          mainVideoEl.srcObject = null;
          pipVideoEl.srcObject = null;
          canvasStream.getTracks().forEach((t) => t.stop());
          if (audioCtx && audioCtx.state !== 'closed') {
            void audioCtx.close().catch(() => {});
          }
        },
      };
    }
  }

  // Fallback for environments without canvas.captureStream
  const fallbackVideoTrack =
    readScreen()
      ?.getVideoTracks()
      .find((t) => t.readyState === 'live') ||
    readLocal()
      ?.getVideoTracks()
      .find((t) => t.readyState === 'live') ||
    Object.values(readRemotes())
      .flatMap((s) => s.getVideoTracks())
      .find((t) => t.readyState === 'live') ||
    null;

  if (fallbackVideoTrack || mixedAudioTracks.length > 0) {
    const out = new MediaStream();
    if (fallbackVideoTrack) out.addTrack(fallbackVideoTrack);
    mixedAudioTracks.forEach((t) => out.addTrack(t));
    return {
      stream: out,
      hasVideo: Boolean(fallbackVideoTrack),
      hasAudio: mixedAudioTracks.length > 0,
      cleanup: () => {
        if (audioSyncTimer && typeof window !== 'undefined') window.clearInterval(audioSyncTimer);
        if (audioCtx && audioCtx.state !== 'closed') {
          void audioCtx.close().catch(() => {});
        }
      },
    };
  }

  return {
    stream: null,
    hasVideo: false,
    hasAudio: false,
    cleanup: () => {
      if (audioSyncTimer && typeof window !== 'undefined') window.clearInterval(audioSyncTimer);
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
    },
  };
}
