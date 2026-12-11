import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  CircleDot,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  FolderKanban,
  GraduationCap,
  Hash,
  History,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Paperclip,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Reply,
  Save,
  Search,
  Send,
  Settings,
  Smile,
  Square,
  Upload,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { resolveWsUrl } from '../lib/apiBase';
import { buildAuthHeaders, getSpaceToken } from '../lib/authHeaders';
import { DIRECT_CHAT_FILE_ACCEPT, readChatFilesFromInput } from '../lib/chatAttachments';
import {
  acquireDisplayMedia,
  acquireLocalMedia,
  createAudioLevelMonitor,
  createMixedRecordingStream,
  createPresentationShareStream,
  createSafeMediaRecorder,
  enumerateMediaDevices,
  type MediaDevicesSnapshot,
  type PresentationShareSession,
  recordingExtensionFromMime,
  RTC_CONFIGURATION,
  startIncomingRingtone,
} from '../lib/teamsRtc';
import { MessageAttachmentList, PendingChatAttachments } from './ui/ChatAttachments';
import { ProfileAvatar } from './ui/MediaAvatar';
import type { AuthSessionSummary } from './LoginScreen';
import type {
  ChatFileAttachment,
  OrganizationOption,
  TeamsCollabDoc,
  TeamsConversationKind,
  TeamsConversationRecord,
  TeamsDocCategory,
  TeamsFileCategory,
  TeamsHomeworkStatus,
  TeamsIncomingCallNotification,
  TeamsMeetingMode,
  TeamsMeetingRecord,
  TeamsMeetingRecording,
  TeamsMessageAttachment,
  TeamsMessageRecord,
  TeamsParticipantCallMediaState,
  TeamsParticipantSummary,
  TeamsPresenceStatus,
  TeamsSharedFile,
  TeamsWorkspacePayload,
} from '../types';

export interface PendingTeamsCallJoinRequest {
  meetingId: string;
  conversationId: string;
  mode: TeamsMeetingMode;
}

interface Props {
  session?: AuthSessionSummary;
  organization?: OrganizationOption;
  pendingCallToJoin?: PendingTeamsCallJoinRequest | null;
  onPendingCallHandled?: () => void;
}

const RemoteAudioSink: React.FC<{ stream: MediaStream; speakerDeviceId?: string }> = ({
  stream,
  speakerDeviceId,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    const sinkCapable = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (speakerDeviceId && typeof sinkCapable.setSinkId === 'function') {
      void sinkCapable.setSinkId(speakerDeviceId).catch(() => {});
    }
    void el.play().catch(() => {});
  }, [stream, speakerDeviceId]);
  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

type ChannelViewTab = 'chat' | 'meetings' | 'collab';

const PRESENCE_META: Record<TeamsPresenceStatus, { label: string; dot: string }> = {
  ONLINE: { label: 'En ligne', dot: 'bg-emerald-500' },
  IN_MEETING: { label: 'En réunion', dot: 'bg-rose-500' },
  BUSY: { label: 'Occupé', dot: 'bg-amber-500' },
  OFFLINE: { label: 'Hors ligne', dot: 'bg-slate-400' },
};

const KIND_META: Record<TeamsConversationKind, { label: string; badge: string }> = {
  CHANNEL: { label: 'Canal', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  PROJECT: { label: 'Projet', badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' },
  FORMATION: { label: 'Formation', badge: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300' },
  ONBOARDING: { label: 'Intégration', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
  GROUP: { label: 'Groupe', badge: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' },
  DM: { label: 'Privé', badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
};

const QUICK_EMOJIS = ['👍', '🚀', '✅', '❤️', '👏'];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface PendingCollabUpload {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  extractedText?: string;
}

const TEXT_UPLOAD_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'html',
  'htm',
  'xml',
  'yml',
  'yaml',
  'sql',
  'log',
  'js',
  'ts',
  'tsx',
  'jsx',
  'py',
  'css',
]);

function isTextExtractableFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (['application/json', 'application/xml', 'application/javascript'].includes(file.type)) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return TEXT_UPLOAD_EXTENSIONS.has(ext);
}

async function readCollabFileForUpload(file: File): Promise<PendingCollabUpload> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });

  let extractedText: string | undefined;
  if (isTextExtractableFile(file)) {
    const rawText = await file.text();
    if (rawText.trim().length > 0) {
      extractedText = rawText.slice(0, 400_000);
    }
  }

  return {
    filename: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    dataUrl,
    extractedText,
  };
}

export const IntranetModule: React.FC<Props> = ({
  session,
  organization,
  pendingCallToJoin,
  onPendingCallHandled,
}) => {
  const [workspace, setWorkspace] = useState<TeamsWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const [activeConvId, setActiveConvId] = useState<string>('');
  const [channelTab, setChannelTab] = useState<ChannelViewTab>('chat');
  const [sidebarSearch, setSidebarSearch] = useState('');

  // Messaging state
  const [msgText, setMsgText] = useState('');
  const [replyTo, setReplyTo] = useState<TeamsMessageRecord | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<ChatFileAttachment[]>([]);
  const [typingUsersByConv, setTypingUsersByConv] = useState<Record<string, string[]>>({});
  const typingTimeoutRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Create Channel / DM / Group modal
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [newConvKind, setNewConvKind] = useState<TeamsConversationKind>('PROJECT');
  const [newConvName, setNewConvName] = useState('');
  const [newConvTopic, setNewConvTopic] = useState('');
  const [newConvPrivate, setNewConvPrivate] = useState(false);
  const [newConvMembers, setNewConvMembers] = useState<string[]>([]);

  // Collaborative doc editor state
  const [activeDocId, setActiveDocId] = useState<string>('');
  const [docContentBuffer, setDocContentBuffer] = useState<string>('');
  const [newDocOpen, setNewDocOpen] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCategory, setNewDocCategory] = useState<TeamsDocCategory>('PROJET');
  const [newDocUploadFile, setNewDocUploadFile] = useState<PendingCollabUpload | null>(null);
  const [newDocDragActive, setNewDocDragActive] = useState(false);
  const [newDocSubmitting, setNewDocSubmitting] = useState(false);
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [gradeInput, setGradeInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const isRemoteDocUpdateRef = useRef(false);
  const docSyncTimerRef = useRef<number | null>(null);

  // Meetings, WebRTC, Screen Share, Devices & Recording state
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingMode, setNewMeetingMode] = useState<TeamsMeetingMode>('VIDEO');
  const [activeMeetingId, setActiveMeetingId] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [hardwareWarning, setHardwareWarning] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [callElapsedSeconds, setCallElapsedSeconds] = useState(0);
  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(null);
  const [screenStreamState, setScreenStreamState] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteMediaMeta, setRemoteMediaMeta] = useState<Record<string, TeamsParticipantCallMediaState>>({});
  const [peerConnStates, setPeerConnStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [remoteSpeaking, setRemoteSpeaking] = useState<Record<string, boolean>>({});
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [mediaDevices, setMediaDevices] = useState<MediaDevicesSnapshot>({
    audioInputs: [],
    videoInputs: [],
    audioOutputs: [],
  });
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState('');
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState('');
  const [selectedSpeakerDeviceId, setSelectedSpeakerDeviceId] = useState('');
  const [pinnedParticipantId, setPinnedParticipantId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<TeamsIncomingCallNotification | null>(null);
  const [playingRecording, setPlayingRecording] = useState<TeamsMeetingRecording | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [directCallBusyUserId, setDirectCallBusyUserId] = useState<string | null>(null);
  const [stageFeedback, setStageFeedback] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [screenPolicyBlocked, setScreenPolicyBlocked] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const presentationShareRef = useRef<PresentationShareSession | null>(null);
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerStateRef = useRef<
    Map<string, { makingOffer: boolean; ignoreOffer: boolean; pendingIce: RTCIceCandidateInit[] }>
  >(new Map());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordingCleanupRef = useRef<(() => void) | null>(null);
  const recordingMimeRef = useRef<string>('video/webm');
  const recordingStartedAtRef = useRef<number>(0);
  const recordingBusyRef = useRef<boolean>(false);

  // Authoritative refs so WebSocket lifecycle NEVER disconnects on tab/call/doc switches
  const activeMeetingIdRef = useRef<string | null>(null);
  const activeDocIdRef = useRef<string>('');
  const currentUserIdRef = useRef<string>('');
  const micEnabledRef = useRef<boolean>(true);
  const camEnabledRef = useRef<boolean>(true);
  const screenEnabledRef = useRef<boolean>(false);

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  useEffect(() => {
    activeMeetingIdRef.current = activeMeetingId;
  }, [activeMeetingId]);

  useEffect(() => {
    activeDocIdRef.current = activeDocId;
  }, [activeDocId]);

  useEffect(() => {
    currentUserIdRef.current = workspace?.currentUser.userId || session?.userId || '';
  }, [workspace?.currentUser.userId, session?.userId]);

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    screenEnabledRef.current = screenEnabled;
  }, [screenEnabled]);

  const activeSpace = session?.space || 'intranet';

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/teams/workspace', {
        headers: buildAuthHeaders(activeSpace, false),
        credentials: 'include',
      });
      const json = (await res.json()) as TeamsWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Chargement Teams impossible.');
      setWorkspace(json);
      setActiveConvId((prev) =>
        prev && json.conversations.some((c) => c.id === prev)
          ? prev
          : json.conversations[0]?.id || '',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur chargement Teams.');
    } finally {
      setLoading(false);
    }
  }, [activeSpace]);

  useEffect(() => {
    void loadWorkspace(false);
  }, [loadWorkspace]);

  const refreshDevices = useCallback(async () => {
    const snap = await enumerateMediaDevices();
    setMediaDevices(snap);
  }, []);

  // --- WebRTC Peer Management ---
  const sendWs = useCallback((type: string, payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
    }
  }, []);

  const broadcastLocalMediaState = useCallback(
    (meetingId: string, overrides?: Partial<TeamsParticipantCallMediaState>) => {
      const hasAudioTrack = Boolean(localStreamRef.current?.getAudioTracks().length);
      const hasVideoTrack = Boolean(localStreamRef.current?.getVideoTracks().length);
      const state: TeamsParticipantCallMediaState = {
        micEnabled: overrides?.micEnabled ?? (micEnabledRef.current && hasAudioTrack),
        camEnabled: overrides?.camEnabled ?? (camEnabledRef.current && hasVideoTrack),
        screenEnabled: overrides?.screenEnabled ?? screenEnabledRef.current,
        audioOnly: overrides?.audioOnly ?? !hasVideoTrack,
        joinedAt: new Date().toISOString(),
      };
      sendWs('rtc:signal', {
        meetingId,
        signalType: 'media-state',
        data: state,
      });
      void fetch(`/api/teams/meetings/${meetingId}/state`, {
        method: 'PATCH',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({ action: 'UPDATE_MEDIA', mediaState: state }),
      }).catch(() => {});
    },
    [activeSpace, sendWs],
  );

  const closePeerConnection = useCallback((targetUserId: string) => {
    const pc = peerConnectionsRef.current.get(targetUserId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(targetUserId);
    }
    peerStateRef.current.delete(targetUserId);
    setPeerConnStates((prev) => {
      if (!(targetUserId in prev)) return prev;
      const copy = { ...prev };
      delete copy[targetUserId];
      return copy;
    });
    setRemoteStreams((prev) => {
      if (!(targetUserId in prev)) return prev;
      const copy = { ...prev };
      delete copy[targetUserId];
      return copy;
    });
    setRemoteSpeaking((prev) => {
      if (!(targetUserId in prev)) return prev;
      const copy = { ...prev };
      delete copy[targetUserId];
      return copy;
    });
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: string, meetingId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(targetUserId);
      if (existing && existing.signalingState !== 'closed' && existing.connectionState !== 'closed') {
        return existing;
      }

      const pc = new RTCPeerConnection(RTC_CONFIGURATION);
      peerStateRef.current.set(targetUserId, {
        makingOffer: false,
        ignoreOffer: false,
        pendingIce: [],
      });

      const activeVideoTrack =
        screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ||
        localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ||
        null;
      const activeAudioTrack =
        localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ||
        screenStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ||
        null;

      const mediaBundle = new MediaStream();
      if (activeAudioTrack) mediaBundle.addTrack(activeAudioTrack);
      if (activeVideoTrack) mediaBundle.addTrack(activeVideoTrack);
      mediaBundle.getTracks().forEach((track) => {
        pc.addTrack(track, mediaBundle);
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs('rtc:signal', {
            meetingId,
            targetUserId,
            signalType: 'ice-candidate',
            data: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate,
          });
        }
      };

      pc.ontrack = (ev) => {
        const incomingTrack = ev.track;
        setRemoteStreams((prev) => {
          const base = prev[targetUserId];
          // Merge incoming track with existing live tracks of the peer so screen-share video never drops remote audio
          const keptTracks = (base?.getTracks() || []).filter(
            (t) =>
              t.readyState === 'live' &&
              t.id !== incomingTrack.id &&
              !(incomingTrack.kind === 'video' && t.kind === 'video'),
          );
          const merged = new MediaStream([...keptTracks, incomingTrack]);
          return { ...prev, [targetUserId]: merged };
        });

        incomingTrack.onended = () => {
          setRemoteStreams((prev) => {
            const cur = prev[targetUserId];
            if (!cur) return prev;
            const liveTracks = cur.getTracks().filter((t) => t.id !== incomingTrack.id && t.readyState === 'live');
            if (liveTracks.length === 0) {
              const copy = { ...prev };
              delete copy[targetUserId];
              return copy;
            }
            return { ...prev, [targetUserId]: new MediaStream(liveTracks) };
          });
        };
      };

      pc.onconnectionstatechange = () => {
        setPeerConnStates((prev) => ({ ...prev, [targetUserId]: pc.connectionState }));
        if (pc.connectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore if unsupported
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      peerConnectionsRef.current.set(targetUserId, pc);
      setPeerConnStates((prev) => ({ ...prev, [targetUserId]: pc.connectionState }));
      return pc;
    },
    [sendWs],
  );

  const negotiatePeer = useCallback(
    async (targetUserId: string, meetingId: string) => {
      const pc = createPeerConnection(targetUserId, meetingId);
      const st = peerStateRef.current.get(targetUserId);
      if (!st || st.makingOffer) return;
      try {
        st.makingOffer = true;
        if (pc.signalingState !== 'stable') {
          // Wait briefly once if a collision/answer is mid-flight
          await new Promise((r) => window.setTimeout(r, 180));
        }
        if (pc.signalingState !== 'stable') return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs('rtc:signal', {
          meetingId,
          targetUserId,
          signalType: 'offer',
          data: pc.localDescription || offer,
        });
      } catch {
        // ignore transient signaling race
      } finally {
        st.makingOffer = false;
      }
    },
    [createPeerConnection, sendWs],
  );

  const syncLocalTracksToAllPeers = useCallback(
    async (meetingId: string, needsRenegotiation = false) => {
      const audioTrack =
        localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ||
        screenStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ||
        null;
      const videoTrack =
        screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ||
        localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ||
        null;

      const peerEntries = Array.from(peerConnectionsRef.current.entries());
      for (const [peerId, pc] of peerEntries) {
        if (pc.signalingState === 'closed') continue;
        let changedStructure = needsRenegotiation;

        const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (audioTrack) {
          if (audioSender) {
            await audioSender.replaceTrack(audioTrack).catch(() => {});
          } else {
            pc.addTrack(audioTrack, localStreamRef.current || screenStreamRef.current || new MediaStream([audioTrack]));
            changedStructure = true;
          }
        }

        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoTrack) {
          const parentStream = screenStreamRef.current?.getVideoTracks().includes(videoTrack)
            ? screenStreamRef.current!
            : localStreamRef.current || new MediaStream([videoTrack]);
          if (videoSender) {
            await videoSender.replaceTrack(videoTrack).catch(() => {});
          } else {
            pc.addTrack(videoTrack, parentStream);
            changedStructure = true;
          }
        } else if (videoSender) {
          await videoSender.replaceTrack(null).catch(() => {});
        }

        if (changedStructure) {
          await negotiatePeer(peerId, meetingId);
        }
      }
    },
    [negotiatePeer],
  );

  const handleRtcSignal = useCallback(
    async (sig: {
      meetingId: string;
      fromUserId: string;
      signalType: string;
      data?: unknown;
    }) => {
      const currentMeetingId = activeMeetingIdRef.current;
      const selfUserId = currentUserIdRef.current;
      if (!currentMeetingId || sig.meetingId !== currentMeetingId) return;
      if (sig.fromUserId === selfUserId) return;

      if (sig.signalType === 'join-call') {
        if (sig.data && typeof sig.data === 'object') {
          setRemoteMediaMeta((prev) => ({
            ...prev,
            [sig.fromUserId]: sig.data as TeamsParticipantCallMediaState,
          }));
        }
        await negotiatePeer(sig.fromUserId, sig.meetingId);
        // Share our current media state with the newly joined peer
        sendWs('rtc:signal', {
          meetingId: sig.meetingId,
          targetUserId: sig.fromUserId,
          signalType: 'media-state',
          data: {
            micEnabled: micEnabledRef.current && Boolean(localStreamRef.current?.getAudioTracks().length),
            camEnabled: camEnabledRef.current && Boolean(localStreamRef.current?.getVideoTracks().length),
            screenEnabled: screenEnabledRef.current,
            audioOnly: !localStreamRef.current?.getVideoTracks().length,
            joinedAt: new Date().toISOString(),
          },
        });
      } else if (sig.signalType === 'media-state' && sig.data && typeof sig.data === 'object') {
        setRemoteMediaMeta((prev) => ({
          ...prev,
          [sig.fromUserId]: sig.data as TeamsParticipantCallMediaState,
        }));
      } else if (sig.signalType === 'offer' && sig.data) {
        const pc = createPeerConnection(sig.fromUserId, sig.meetingId);
        const st = peerStateRef.current.get(sig.fromUserId);
        const isPolite = selfUserId.localeCompare(sig.fromUserId) < 0;
        const offerCollision = Boolean(st?.makingOffer) || pc.signalingState !== 'stable';
        if (st) {
          st.ignoreOffer = !isPolite && offerCollision;
          if (st.ignoreOffer) return;
        }

        await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
        if (st && st.pendingIce.length > 0) {
          for (const cand of st.pendingIce.splice(0)) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs('rtc:signal', {
          meetingId: sig.meetingId,
          targetUserId: sig.fromUserId,
          signalType: 'answer',
          data: pc.localDescription || answer,
        });
      } else if (sig.signalType === 'answer' && sig.data) {
        const pc = peerConnectionsRef.current.get(sig.fromUserId);
        const st = peerStateRef.current.get(sig.fromUserId);
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
          if (st && st.pendingIce.length > 0) {
            for (const cand of st.pendingIce.splice(0)) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
          }
        }
      } else if (sig.signalType === 'ice-candidate' && sig.data) {
        const pc = peerConnectionsRef.current.get(sig.fromUserId);
        const st = peerStateRef.current.get(sig.fromUserId);
        const cand = sig.data as RTCIceCandidateInit;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else if (st) {
          st.pendingIce.push(cand);
        }
      } else if (sig.signalType === 'leave-call') {
        closePeerConnection(sig.fromUserId);
      }
    },
    [closePeerConnection, createPeerConnection, negotiatePeer, sendWs],
  );

  const handleRtcSignalRef = useRef(handleRtcSignal);
  useEffect(() => {
    handleRtcSignalRef.current = handleRtcSignal;
  }, [handleRtcSignal]);

  const negotiatePeerRef = useRef(negotiatePeer);
  useEffect(() => {
    negotiatePeerRef.current = negotiatePeer;
  }, [negotiatePeer]);

  // Forward-declared stopLocalMedia ref so meeting:updated END handler can invoke it safely
  const stopLocalMediaRef = useRef<() => void>(() => {});

  // --- Real WebSocket Connection with Reconnect & State Sync ---
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      const token = getSpaceToken(activeSpace) || '';
      const url = resolveWsUrl(
        `/ws/teams?token=${encodeURIComponent(token)}&space=${encodeURIComponent(activeSpace)}`,
      );
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        void loadWorkspace(true);
        // Re-announce active call membership after reconnect
        if (activeMeetingIdRef.current) {
          ws.send(
            JSON.stringify({
              type: 'rtc:signal',
              payload: {
                meetingId: activeMeetingIdRef.current,
                signalType: 'join-call',
                data: {
                  micEnabled: micEnabledRef.current,
                  camEnabled: camEnabledRef.current,
                  screenEnabled: screenEnabledRef.current,
                },
              },
            }),
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { type: string; payload: any };
          const p = msg.payload || {};

          if (msg.type === 'presence:update') {
            setWorkspace((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                directory: prev.directory.map((d) =>
                  d.userId === p.userId ? { ...d, presence: p.presence } : d,
                ),
                currentUser:
                  prev.currentUser.userId === p.userId
                    ? { ...prev.currentUser, presence: p.presence }
                    : prev.currentUser,
              };
            });
          } else if (msg.type === 'conversation:created' && p.conversation) {
            setWorkspace((prev) => {
              if (!prev) return prev;
              if (prev.conversations.some((c) => c.id === p.conversation.id)) return prev;
              return { ...prev, conversations: [...prev.conversations, p.conversation] };
            });
          } else if (msg.type === 'message:created' && p.message) {
            const incoming = p.message as TeamsMessageRecord;
            setWorkspace((prev) => {
              if (!prev) return prev;
              if (prev.messages.some((m) => m.id === incoming.id)) return prev;
              return {
                ...prev,
                messages: [...prev.messages, incoming],
                conversations: prev.conversations.map((c) =>
                  c.id === incoming.conversationId ? { ...c, lastMessageAt: incoming.createdAt } : c,
                ),
              };
            });
          } else if (msg.type === 'message:reacted' && p.message) {
            const updated = p.message as TeamsMessageRecord;
            setWorkspace((prev) =>
              prev
                ? {
                    ...prev,
                    messages: prev.messages.map((m) => (m.id === updated.id ? updated : m)),
                  }
                : prev,
            );
          } else if (msg.type === 'typing:update') {
            setTypingUsersByConv((prev) => {
              const curr = prev[p.conversationId] || [];
              const next = p.isTyping
                ? Array.from(new Set([...curr, p.userName]))
                : curr.filter((n) => n !== p.userName);
              return { ...prev, [p.conversationId]: next };
            });
          } else if (msg.type === 'meeting:updated' && p.meeting) {
            const updatedMtg = p.meeting as TeamsMeetingRecord;
            setWorkspace((prev) => {
              if (!prev) return prev;
              const exists = prev.meetings.some((m) => m.id === updatedMtg.id);
              const nextMeetings = exists
                ? prev.meetings.map((m) => (m.id === updatedMtg.id ? updatedMtg : m))
                : [updatedMtg, ...prev.meetings];
              return { ...prev, meetings: nextMeetings };
            });
            if (updatedMtg.participantStates) {
              setRemoteMediaMeta((prev) => ({ ...prev, ...updatedMtg.participantStates }));
            }
            if (updatedMtg.status === 'TERMINEE') {
              setIncomingCall((prev) => (prev?.meetingId === updatedMtg.id ? null : prev));
              if (activeMeetingIdRef.current === updatedMtg.id) {
                stopLocalMediaRef.current();
                setActiveMeetingId(null);
                setNotice(`L’appel « ${updatedMtg.title} » a été clôturé.`);
              }
            }
          } else if (msg.type === 'call:incoming' && p.meetingId) {
            const notif = p as TeamsIncomingCallNotification;
            if (
              notif.callerUserId !== currentUserIdRef.current &&
              activeMeetingIdRef.current !== notif.meetingId
            ) {
              setIncomingCall(notif);
            }
          } else if (msg.type === 'call:declined' && p.meetingId) {
            if (activeMeetingIdRef.current === p.meetingId) {
              setNotice(`${p.userName || 'Un participant'} a décliné l’appel.`);
            }
          } else if (msg.type === 'rtc:peers' && p.meetingId) {
            if (activeMeetingIdRef.current === p.meetingId) {
              if (p.participantStates) {
                setRemoteMediaMeta((prev) => ({ ...prev, ...p.participantStates }));
              }
              const peerIds = Array.isArray(p.peerIds) ? (p.peerIds as string[]) : [];
              // Fallback: if an existing peer has not sent an offer after 1.2s, initiate politely
              window.setTimeout(() => {
                if (activeMeetingIdRef.current !== p.meetingId) return;
                peerIds.forEach((uid) => {
                  if (uid !== currentUserIdRef.current && !peerConnectionsRef.current.has(uid)) {
                    void negotiatePeerRef.current(uid, p.meetingId);
                  }
                });
              }, 1200);
            }
          } else if (msg.type === 'doc:updated' && p.doc) {
            const updatedDoc = p.doc as TeamsCollabDoc;
            setWorkspace((prev) => {
              if (!prev) return prev;
              const exists = prev.collabDocs.some((d) => d.id === updatedDoc.id);
              const nextDocs = exists
                ? prev.collabDocs.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
                : [updatedDoc, ...prev.collabDocs];
              return { ...prev, collabDocs: nextDocs };
            });
            if (updatedDoc.id === activeDocIdRef.current && p.editorUserId !== currentUserIdRef.current) {
              isRemoteDocUpdateRef.current = true;
              setDocContentBuffer(updatedDoc.content);
            }
          } else if (msg.type === 'file:uploaded' && p.file) {
            const uploaded = p.file as TeamsSharedFile;
            setWorkspace((prev) => {
              if (!prev) return prev;
              if (prev.sharedFiles.some((f) => f.id === uploaded.id)) return prev;
              return { ...prev, sharedFiles: [uploaded, ...prev.sharedFiles] };
            });
          } else if (msg.type === 'rtc:signal') {
            void handleRtcSignalRef.current(p);
          }
        } catch {
          // ignore invalid frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connectWs, 2500);
        }
      };
    };

    connectWs();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [activeSpace, loadWorkspace]);

  // Derived data for selected conversation
  const conversations = workspace?.conversations || [];
  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || conversations[0] || null,
    [conversations, activeConvId],
  );

  const convMessages = useMemo(
    () => (workspace?.messages || []).filter((m) => m.conversationId === activeConversation?.id),
    [workspace?.messages, activeConversation?.id],
  );

  const convMeetings = useMemo(
    () => (workspace?.meetings || []).filter((m) => m.conversationId === activeConversation?.id),
    [workspace?.meetings, activeConversation?.id],
  );

  const convDocs = useMemo(
    () => (workspace?.collabDocs || []).filter((d) => d.conversationId === activeConversation?.id),
    [workspace?.collabDocs, activeConversation?.id],
  );

  const convFiles = useMemo(
    () => (workspace?.sharedFiles || []).filter((f) => f.conversationId === activeConversation?.id),
    [workspace?.sharedFiles, activeConversation?.id],
  );

  const activeDoc = useMemo(
    () => convDocs.find((d) => d.id === activeDocId) || convDocs[0] || null,
    [convDocs, activeDocId],
  );

  useEffect(() => {
    if (activeDoc) {
      setActiveDocId(activeDoc.id);
      setDocContentBuffer(activeDoc.content);
      setGradeInput(activeDoc.homeworkGrade || '');
      setFeedbackInput(activeDoc.homeworkFeedback || '');
    } else {
      setDocContentBuffer('');
    }
  }, [activeDoc?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [convMessages.length, activeConversation?.id]);

  // Split conversations into Channels/Projects/Formations vs Direct/Group chats
  const filteredConvs = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return conversations.filter((c) =>
      !q
        ? true
        : c.name.toLowerCase().includes(q) ||
          (c.topic || '').toLowerCase().includes(q) ||
          (c.linkedProjectCode || '').toLowerCase().includes(q),
    );
  }, [conversations, sidebarSearch]);

  const channelConvs = useMemo(
    () => filteredConvs.filter((c) => c.kind !== 'DM' && c.kind !== 'GROUP'),
    [filteredConvs],
  );
  const directConvs = useMemo(
    () => filteredConvs.filter((c) => c.kind === 'DM' || c.kind === 'GROUP'),
    [filteredConvs],
  );

  // --- Messaging handlers ---
  function handleTyping(val: string) {
    setMsgText(val);
    if (!activeConversation) return;
    sendWs('typing:update', { conversationId: activeConversation.id, isTyping: val.length > 0 });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      sendWs('typing:update', { conversationId: activeConversation.id, isTyping: false });
    }, 1800);
  }

  async function handleAttachmentPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files;
    e.target.value = '';
    const { files, error: readErr } = await readChatFilesFromInput(picked, pendingAttachments.length);
    if (readErr) setError(readErr);
    if (files.length > 0) {
      setPendingAttachments((prev) => [...prev, ...files]);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConversation || (!msgText.trim() && pendingAttachments.length === 0)) return;

    const payloadBody = {
      conversationId: activeConversation.id,
      content: msgText.trim(),
      replyToId: replyTo?.id,
      attachment: pendingAttachments[0] as TeamsMessageAttachment | undefined,
      attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
    };

    setMsgText('');
    setReplyTo(null);
    setPendingAttachments([]);
    sendWs('typing:update', { conversationId: activeConversation.id, isTyping: false });

    const res = await fetch('/api/teams/messages', {
      method: 'POST',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify(payloadBody),
    });
    const json = (await res.json()) as TeamsWorkspacePayload & { message?: TeamsMessageRecord; error?: string };
    if (!res.ok) {
      setError(json.error || 'Envoi impossible.');
      return;
    }
    if (json.message) {
      setWorkspace((prev) => {
        if (!prev) return json;
        if (prev.messages.some((m) => m.id === json.message!.id)) return prev;
        return { ...prev, messages: [...prev.messages, json.message!] };
      });
    }
  }

  async function handleReact(messageId: string, emoji: string) {
    const res = await fetch(`/api/teams/messages/${messageId}/react`, {
      method: 'POST',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ emoji }),
    });
    if (res.ok) {
      const json = (await res.json()) as { message: TeamsMessageRecord };
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) => (m.id === json.message.id ? json.message : m)),
            }
          : prev,
      );
    }
  }

  // --- Create Conversation / Start DM ---
  async function handleCreateConversation(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/teams/conversations', {
      method: 'POST',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({
        kind: newConvKind,
        name: newConvName.trim() || undefined,
        topic: newConvTopic.trim() || undefined,
        isPrivate: newConvPrivate,
        memberIds: newConvMembers,
      }),
    });
    const json = (await res.json()) as TeamsWorkspacePayload & {
      conversation?: TeamsConversationRecord;
      error?: string;
    };
    if (!res.ok) {
      setError(json.error || 'Création impossible.');
      return;
    }
    setWorkspace(json);
    if (json.conversation) setActiveConvId(json.conversation.id);
    setNewConvOpen(false);
    setNewConvName('');
    setNewConvTopic('');
    setNewConvMembers([]);
  }

  async function handleQuickDm(targetUserId: string) {
    const res = await fetch('/api/teams/conversations', {
      method: 'POST',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ kind: 'DM', memberIds: [targetUserId] }),
    });
    const json = (await res.json()) as TeamsWorkspacePayload & { conversation?: TeamsConversationRecord };
    if (res.ok) {
      setWorkspace(json);
      if (json.conversation) {
        setActiveConvId(json.conversation.id);
        setChannelTab('chat');
      }
    }
  }

  // --- Collaborative Document Co-editing ---
  function handleDocBufferChange(nextVal: string) {
    setDocContentBuffer(nextVal);
    if (isRemoteDocUpdateRef.current) {
      isRemoteDocUpdateRef.current = false;
      return;
    }
    if (!activeDoc) return;
    if (docSyncTimerRef.current) window.clearTimeout(docSyncTimerRef.current);
    docSyncTimerRef.current = window.setTimeout(() => {
      sendWs('doc:update', { docId: activeDoc.id, content: nextVal });
    }, 180);
  }

  async function handleSaveDocSnapshot(extra?: {
    homeworkStatus?: TeamsHomeworkStatus;
    homeworkGrade?: string;
    homeworkFeedback?: string;
  }) {
    if (!activeDoc) return;
    const res = await fetch(`/api/teams/docs/${activeDoc.id}`, {
      method: 'PATCH',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({
        content: docContentBuffer,
        saveSnapshot: !extra,
        snapshotSummary: `Sauvegarde par ${workspace?.currentUser.name || session?.name || 'Membre'}`,
        ...extra,
      }),
    });
    const json = (await res.json()) as TeamsWorkspacePayload & { error?: string };
    if (res.ok) {
      setWorkspace(json);
      setNotice(extra?.homeworkStatus ? `Statut devoir : ${extra.homeworkStatus}` : 'Version collaborative enregistrée.');
    } else {
      setError(json.error || 'Sauvegarde impossible.');
    }
  }

  async function handleSelectNewDocFile(file: File | null | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Fichier supérieur à 5 Mo.');
      return;
    }
    try {
      const prepared = await readCollabFileForUpload(file);
      setNewDocUploadFile(prepared);
      if (!newDocTitle.trim()) {
        const baseTitle = file.name.replace(/\.[^/.]+$/, '').trim() || file.name;
        setNewDocTitle(baseTitle);
      }
      setError(null);
    } catch {
      setError('Impossible de lire ce fichier.');
    }
  }

  async function handleCreateDoc(e: React.FormEvent) {
    e.preventDefault();
    const resolvedTitle =
      newDocTitle.trim() ||
      (newDocUploadFile ? newDocUploadFile.filename.replace(/\.[^/.]+$/, '').trim() || newDocUploadFile.filename : '');
    if (!activeConversation || !resolvedTitle || newDocSubmitting) return;

    setNewDocSubmitting(true);
    try {
      const res = await fetch('/api/teams/docs', {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          conversationId: activeConversation.id,
          title: resolvedTitle,
          category: newDocCategory,
          content: newDocUploadFile?.extractedText,
          sourceFileName: newDocUploadFile?.filename,
          sourceMimeType: newDocUploadFile?.mimeType,
          sourceSizeBytes: newDocUploadFile?.sizeBytes,
          sourceDataUrl: newDocUploadFile?.dataUrl,
        }),
      });
      const json = (await res.json()) as TeamsWorkspacePayload & { doc?: TeamsCollabDoc; error?: string };
      if (!res.ok) {
        setError(json.error || 'Création document impossible.');
        return;
      }
      setWorkspace(json);
      if (json.doc) setActiveDocId(json.doc.id);
      setShowSourcePreview(false);
      setNewDocOpen(false);
      setNewDocTitle('');
      setNewDocUploadFile(null);
      setChannelTab('collab');
      if (newDocUploadFile) {
        setNotice(`Document collaboratif « ${resolvedTitle} » importé et prêt pour la coédition.`);
      }
    } finally {
      setNewDocSubmitting(false);
    }
  }

  async function handleQuickUploadCollabDocs(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !activeConversation) return;

    const category: TeamsDocCategory =
      activeConversation.kind === 'FORMATION' ? 'DEVOIR_GROUPE' : 'PROJET';
    let lastUploadedDocId: string | null = null;
    let uploadedCount = 0;

    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        setError(`${file.name} dépasse la limite de 5 Mo.`);
        continue;
      }
      try {
        const prepared = await readCollabFileForUpload(file);
        const title = file.name.replace(/\.[^/.]+$/, '').trim() || file.name;
        const res = await fetch('/api/teams/docs', {
          method: 'POST',
          headers: buildAuthHeaders(activeSpace, true),
          credentials: 'include',
          body: JSON.stringify({
            conversationId: activeConversation.id,
            title,
            category,
            content: prepared.extractedText,
            sourceFileName: prepared.filename,
            sourceMimeType: prepared.mimeType,
            sourceSizeBytes: prepared.sizeBytes,
            sourceDataUrl: prepared.dataUrl,
          }),
        });
        const json = (await res.json()) as TeamsWorkspacePayload & { doc?: TeamsCollabDoc; error?: string };
        if (res.ok) {
          setWorkspace(json);
          if (json.doc) lastUploadedDocId = json.doc.id;
          uploadedCount += 1;
        } else {
          setError(json.error || `Impossible d’importer ${file.name}.`);
        }
      } catch {
        setError(`Lecture impossible pour ${file.name}.`);
      }
    }

    if (lastUploadedDocId) {
      setActiveDocId(lastUploadedDocId);
      setShowSourcePreview(false);
      setChannelTab('collab');
    }
    if (uploadedCount > 0) {
      setNotice(
        uploadedCount === 1
          ? 'Nouveau document collaboratif importé et prêt pour la coédition.'
          : `${uploadedCount} documents collaboratifs importés et prêts pour la coédition.`,
      );
    }
  }

  async function handleUploadSharedFile(e: React.ChangeEvent<HTMLInputElement>, category: TeamsFileCategory) {
    const file = e.target.files?.[0];
    if (!file || !activeConversation) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Fichier supérieur à 5 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await fetch('/api/teams/files', {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({
          conversationId: activeConversation.id,
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          dataUrl: String(reader.result || ''),
          category,
          homeworkStatus: category === 'DEVOIR' ? 'RENDU' : undefined,
        }),
      });
      const json = (await res.json()) as TeamsWorkspacePayload & { error?: string };
      if (res.ok) {
        setWorkspace(json);
        setNotice(`${file.name} partagé dans l’espace.`);
      } else {
        setError(json.error || 'Partage impossible.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  // --- Audio / Video / Screen-share / Recording Lifecycle ---
  const stopLocalMedia = useCallback(() => {
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (mr) {
      mr.onstop = null;
      mr.ondataavailable = null;
      mr.onerror = null;
      if (mr.state !== 'inactive') {
        try {
          mr.stop();
        } catch {
          // ignore already inactive
        }
      }
    }
    recordedChunksRef.current = [];
    recordingStartedAtRef.current = 0;
    recordingBusyRef.current = false;
    setRecordingBusy(false);

    if (recordingCleanupRef.current) {
      recordingCleanupRef.current();
      recordingCleanupRef.current = null;
    }
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (presentationShareRef.current) {
      presentationShareRef.current.cleanup();
      presentationShareRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current = null;
    setLocalStreamState(null);
    setScreenStreamState(null);
    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();
    peerStateRef.current.clear();
    setPeerConnStates({});
    setRemoteStreams({});
    setRemoteMediaMeta({});
    setRemoteSpeaking({});
    setLocalAudioLevel(0);
    setLocalSpeaking(false);
    setScreenEnabled(false);
    setScreenPolicyBlocked(false);
    setStageFeedback(null);
    setRecordingSeconds(0);
    setCallElapsedSeconds(0);
    setDevicesOpen(false);
    setPinnedParticipantId(null);
  }, []);

  useEffect(() => {
    stopLocalMediaRef.current = stopLocalMedia;
  }, [stopLocalMedia]);

  // Keep <video ref={localVideoRef} /> always bound to screen or camera stream after mount/tab switches
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    const targetStream = screenStreamState || localStreamState;
    if (targetStream && targetStream.getVideoTracks().some((t) => t.readyState === 'live')) {
      if (el.srcObject !== targetStream) {
        el.srcObject = targetStream;
      }
      void el.play().catch(() => {});
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [activeMeetingId, channelTab, screenStreamState, localStreamState, camEnabled, screenEnabled, pinnedParticipantId]);

  // Monitor real-time local microphone audio level
  useEffect(() => {
    const stopMon = createAudioLevelMonitor(localStreamState, (lvl, speaking) => {
      setLocalAudioLevel(lvl);
      setLocalSpeaking(speaking);
    });
    return () => stopMon();
  }, [localStreamState]);

  // Monitor real-time remote participant audio levels
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    Object.entries(remoteStreams).forEach(([uid, stream]) => {
      cleanups.push(
        createAudioLevelMonitor(stream, (_, speaking) => {
          setRemoteSpeaking((prev) => (prev[uid] === speaking ? prev : { ...prev, [uid]: speaking }));
        }),
      );
    });
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [remoteStreams]);

  // Live call duration timer
  useEffect(() => {
    if (!activeMeetingId) {
      setCallElapsedSeconds(0);
      return;
    }
    setCallElapsedSeconds(0);
    const timer = window.setInterval(() => {
      setCallElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeMeetingId]);

  // Incoming call ringtone loop
  useEffect(() => {
    if (!incomingCall) return;
    const stopRing = startIncomingRingtone();
    return () => stopRing();
  }, [incomingCall]);

  async function joinMeetingCall(meeting: TeamsMeetingRecord, overrideVideo?: boolean) {
    // Clean up any previous call before joining another
    if (activeMeetingIdRef.current && activeMeetingIdRef.current !== meeting.id) {
      const prevId = activeMeetingIdRef.current;
      sendWs('rtc:signal', { meetingId: prevId, signalType: 'leave-call' });
      stopLocalMedia();
      void fetch(`/api/teams/meetings/${prevId}/state`, {
        method: 'PATCH',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({ action: 'LEAVE' }),
      }).catch(() => {});
    }

    setIncomingCall((prev) => (prev?.meetingId === meeting.id ? null : prev));
    setHardwareWarning(null);
    const wantVideo = overrideVideo !== undefined ? overrideVideo : meeting.mode !== 'AUDIO';

    const media = await acquireLocalMedia({
      wantAudio: true,
      wantVideo,
      audioDeviceId: selectedAudioDeviceId || undefined,
      videoDeviceId: selectedVideoDeviceId || undefined,
    });

    localStreamRef.current = media.stream;
    setLocalStreamState(media.stream);
    setMicEnabled(media.hasAudio);
    setCamEnabled(wantVideo && media.hasVideo);
    setHardwareWarning(media.warning);

    void refreshDevices();

    setActiveConvId(meeting.conversationId);
    setActiveMeetingId(meeting.id);
    activeMeetingIdRef.current = meeting.id;
    setChannelTab('meetings');

    const myMediaState: TeamsParticipantCallMediaState = {
      micEnabled: media.hasAudio,
      camEnabled: wantVideo && media.hasVideo,
      screenEnabled: false,
      audioOnly: !media.hasVideo,
      joinedAt: new Date().toISOString(),
    };

    await fetch(`/api/teams/meetings/${meeting.id}/state`, {
      method: 'PATCH',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ action: 'JOIN', mediaState: myMediaState }),
    }).then(async (r) => {
      if (r.ok) {
        const json = (await r.json()) as TeamsWorkspacePayload;
        setWorkspace(json);
        if (meeting.participantStates) {
          setRemoteMediaMeta((prev) => ({ ...prev, ...meeting.participantStates }));
        }
      }
    });

    sendWs('rtc:signal', { meetingId: meeting.id, signalType: 'join-call', data: myMediaState });
  }

  // Auto-join if redirected from app-wide incoming call banner
  useEffect(() => {
    if (!pendingCallToJoin || !workspace) return;
    const mtg = workspace.meetings.find((m) => m.id === pendingCallToJoin.meetingId);
    if (mtg) {
      void joinMeetingCall(mtg, pendingCallToJoin.mode !== 'AUDIO');
      onPendingCallHandled?.();
    } else {
      void loadWorkspace(true);
    }
  }, [pendingCallToJoin, workspace]);

  async function startQuickMeeting(mode: TeamsMeetingMode, customTitle?: string) {
    if (!activeConversation) return;
    const res = await fetch('/api/teams/meetings', {
      method: 'POST',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({
        conversationId: activeConversation.id,
        mode,
        title: customTitle?.trim() || undefined,
        startImmediately: true,
      }),
    });
    const json = (await res.json()) as TeamsWorkspacePayload & { meeting?: TeamsMeetingRecord; error?: string };
    if (!res.ok || !json.meeting) {
      setError(json.error || 'Démarrage appel impossible.');
      return;
    }
    setWorkspace(json);
    setNewMeetingOpen(false);
    setNewMeetingTitle('');
    await joinMeetingCall(json.meeting);
  }

  async function startDirectCall(targetUserId: string, mode: 'AUDIO' | 'VIDEO') {
    if (directCallBusyUserId) return;
    setDirectCallBusyUserId(targetUserId);
    try {
      const res = await fetch('/api/teams/calls/direct', {
        method: 'POST',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({ targetUserId, mode }),
      });
      const json = (await res.json()) as TeamsWorkspacePayload & {
        conversation?: TeamsConversationRecord;
        meeting?: TeamsMeetingRecord;
        error?: string;
      };
      if (!res.ok || !json.meeting) {
        setError(json.error || 'Appel direct impossible.');
        return;
      }
      setWorkspace(json);
      if (json.conversation) setActiveConvId(json.conversation.id);
      await joinMeetingCall(json.meeting, mode === 'VIDEO');
    } finally {
      setDirectCallBusyUserId(null);
    }
  }

  function declineIncomingCall(notif: TeamsIncomingCallNotification) {
    setIncomingCall(null);
    sendWs('call:decline', { meetingId: notif.meetingId });
    void fetch(`/api/teams/meetings/${notif.meetingId}/state`, {
      method: 'PATCH',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ action: 'DECLINE' }),
    }).catch(() => {});
  }

  async function leaveOrEndMeeting(meetingId: string, endForAll = false) {
    // Save active local recording cleanly before leaving/ending the call
    const currentMtg = (workspace?.meetings || []).find((m) => m.id === meetingId);
    if (
      currentMtg &&
      (currentMtg.isRecording || (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive'))
    ) {
      await stopAndSaveRecording(currentMtg);
    }

    sendWs('rtc:signal', { meetingId, signalType: 'leave-call' });
    stopLocalMedia();
    setActiveMeetingId(null);
    activeMeetingIdRef.current = null;

    const res = await fetch(`/api/teams/meetings/${meetingId}/state`, {
      method: 'PATCH',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ action: endForAll ? 'END' : 'LEAVE' }),
    });
    if (res.ok) setWorkspace(await res.json());
  }

  async function retryHardwareAccess(meeting: TeamsMeetingRecord) {
    setHardwareWarning(null);
    const wantVideo = camEnabled || meeting.mode !== 'AUDIO';
    const media = await acquireLocalMedia({
      wantAudio: true,
      wantVideo,
      audioDeviceId: selectedAudioDeviceId || undefined,
      videoDeviceId: selectedVideoDeviceId || undefined,
    });
    if (media.stream) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = media.stream;
      setLocalStreamState(media.stream);
      setMicEnabled(media.hasAudio);
      setCamEnabled(wantVideo && media.hasVideo);
      await syncLocalTracksToAllPeers(meeting.id, true);
      broadcastLocalMediaState(meeting.id, {
        micEnabled: media.hasAudio,
        camEnabled: wantVideo && media.hasVideo,
        audioOnly: !media.hasVideo,
      });
      void refreshDevices();
    }
    setHardwareWarning(media.warning);
  }

  async function toggleMic() {
    const meetingId = activeMeetingIdRef.current;
    const existingAudio = localStreamRef.current?.getAudioTracks() || [];

    if (existingAudio.length === 0) {
      // User was in listen-only mode — acquire mic right now and add to peers
      const media = await acquireLocalMedia({
        wantAudio: true,
        wantVideo: false,
        audioDeviceId: selectedAudioDeviceId || undefined,
      });
      if (!media.stream || media.stream.getAudioTracks().length === 0) {
        setHardwareWarning(media.warning || 'Microphone inaccessible.');
        return;
      }
      const newTrack = media.stream.getAudioTracks()[0];
      const base = localStreamRef.current
        ? new MediaStream([...localStreamRef.current.getTracks(), newTrack])
        : media.stream;
      localStreamRef.current = base;
      setLocalStreamState(base);
      setMicEnabled(true);
      setHardwareWarning(null);
      if (meetingId) {
        await syncLocalTracksToAllPeers(meetingId, true);
        broadcastLocalMediaState(meetingId, { micEnabled: true });
      }
      void refreshDevices();
      return;
    }

    const next = !micEnabled;
    setMicEnabled(next);
    existingAudio.forEach((t) => {
      t.enabled = next;
    });
    if (meetingId) {
      broadcastLocalMediaState(meetingId, { micEnabled: next });
    }
  }

  async function toggleCam() {
    const meetingId = activeMeetingIdRef.current;
    const existingVideo = localStreamRef.current?.getVideoTracks() || [];

    if (existingVideo.length === 0) {
      // User started in AUDIO mode or camera failed initially — acquire camera dynamically
      const media = await acquireLocalMedia({
        wantAudio: false,
        wantVideo: true,
        videoDeviceId: selectedVideoDeviceId || undefined,
      });
      if (!media.stream || media.stream.getVideoTracks().length === 0) {
        setHardwareWarning(media.warning || 'Caméra inaccessible.');
        return;
      }
      const newTrack = media.stream.getVideoTracks()[0];
      const base = localStreamRef.current
        ? new MediaStream([...localStreamRef.current.getTracks(), newTrack])
        : media.stream;
      localStreamRef.current = base;
      setLocalStreamState(base);
      setCamEnabled(true);
      if (!hardwareWarning?.includes('Micro')) setHardwareWarning(null);
      if (meetingId) {
        await syncLocalTracksToAllPeers(meetingId, true);
        broadcastLocalMediaState(meetingId, { camEnabled: true, audioOnly: false });
      }
      void refreshDevices();
      return;
    }

    const next = !camEnabled;
    setCamEnabled(next);
    existingVideo.forEach((t) => {
      t.enabled = next;
    });
    if (meetingId) {
      broadcastLocalMediaState(meetingId, { camEnabled: next });
    }
  }

  async function switchAudioInput(deviceId: string) {
    setSelectedAudioDeviceId(deviceId);
    const media = await acquireLocalMedia({ wantAudio: true, wantVideo: false, audioDeviceId: deviceId });
    if (!media.stream || !media.stream.getAudioTracks().length) {
      setHardwareWarning(media.warning);
      return;
    }
    const newTrack = media.stream.getAudioTracks()[0];
    newTrack.enabled = micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => t.stop());
    const videoTracks = localStreamRef.current?.getVideoTracks() || [];
    const nextStream = new MediaStream([newTrack, ...videoTracks]);
    localStreamRef.current = nextStream;
    setLocalStreamState(nextStream);
    if (activeMeetingIdRef.current) {
      await syncLocalTracksToAllPeers(activeMeetingIdRef.current, false);
    }
  }

  async function switchVideoInput(deviceId: string) {
    setSelectedVideoDeviceId(deviceId);
    const media = await acquireLocalMedia({ wantAudio: false, wantVideo: true, videoDeviceId: deviceId });
    if (!media.stream || !media.stream.getVideoTracks().length) {
      setHardwareWarning(media.warning);
      return;
    }
    const newTrack = media.stream.getVideoTracks()[0];
    newTrack.enabled = camEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
    const audioTracks = localStreamRef.current?.getAudioTracks() || [];
    const nextStream = new MediaStream([...audioTracks, newTrack]);
    localStreamRef.current = nextStream;
    setLocalStreamState(nextStream);
    if (activeMeetingIdRef.current) {
      await syncLocalTracksToAllPeers(activeMeetingIdRef.current, false);
    }
  }

  const stopScreenShare = useCallback(
    async (meetingId: string) => {
      if (!screenStreamRef.current && !screenEnabledRef.current && !presentationShareRef.current) return;
      if (presentationShareRef.current) {
        presentationShareRef.current.cleanup();
        presentationShareRef.current = null;
      }
      screenStreamRef.current?.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
      setScreenStreamState(null);
      setScreenEnabled(false);

      if (activeMeetingIdRef.current === meetingId) {
        await syncLocalTracksToAllPeers(meetingId, false);
        broadcastLocalMediaState(meetingId, { screenEnabled: false });

        await fetch(`/api/teams/meetings/${meetingId}/state`, {
          method: 'PATCH',
          headers: buildAuthHeaders(activeSpace, true),
          credentials: 'include',
          body: JSON.stringify({ action: 'STOP_SCREEN' }),
        }).then(async (r) => {
          if (r.ok) setWorkspace(await r.json());
        });
      }
    },
    [activeSpace, broadcastLocalMediaState, syncLocalTracksToAllPeers],
  );

  async function activateScreenStream(meetingId: string, screenStream: MediaStream, label?: string) {
    screenStreamRef.current = screenStream;
    setScreenStreamState(screenStream);
    setScreenEnabled(true);
    setScreenPolicyBlocked(false);
    setStageFeedback(label ? { kind: 'info', text: label } : null);

    const screenTrack = screenStream.getVideoTracks()[0];
    if (screenTrack) {
      screenTrack.onended = () => {
        void stopScreenShare(meetingId);
      };
    }

    await syncLocalTracksToAllPeers(meetingId, true);
    broadcastLocalMediaState(meetingId, { screenEnabled: true });

    await fetch(`/api/teams/meetings/${meetingId}/state`, {
      method: 'PATCH',
      headers: buildAuthHeaders(activeSpace, true),
      credentials: 'include',
      body: JSON.stringify({ action: 'START_SCREEN' }),
    }).then(async (r) => {
      if (r.ok) setWorkspace(await r.json());
    });
  }

  async function startVisualPresentationShare(meeting: TeamsMeetingRecord, file?: File) {
    if (presentationShareRef.current) {
      presentationShareRef.current.cleanup();
      presentationShareRef.current = null;
    }

    let imageDataUrl: string | null = null;
    let slideBody = `Partage en direct par ${workspace?.currentUser.name || session?.name || 'Intervenant'} dans « ${meeting.title} ».`;

    if (file) {
      if (file.size > 8 * 1024 * 1024) {
        setStageFeedback({ kind: 'error', text: 'Image support trop volumineuse (max 8 Mo).' });
        return;
      }
      if (file.type.startsWith('image/')) {
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Lecture image impossible.'));
          reader.readAsDataURL(file);
        });
      } else {
        const txt = await file.text().catch(() => '');
        if (txt.trim()) slideBody = txt.trim().slice(0, 900);
      }
    }

    const pres = createPresentationShareStream({
      title: file ? `${meeting.title} — ${file.name}` : meeting.title,
      presenterName: workspace?.currentUser.name || session?.name || 'Animateur',
      imageDataUrl,
      imageLabel: file?.name,
      slideBody,
    });
    if (!pres) {
      setStageFeedback({ kind: 'error', text: 'Partage visuel non pris en charge par ce navigateur.' });
      return;
    }

    presentationShareRef.current = pres;
    await activateScreenStream(
      meeting.id,
      pres.stream,
      file
        ? `Support visuel partagé : ${file.name}`
        : 'Tableau de présentation partagé en direct avec les participants.',
    );
  }

  async function toggleScreenShare(meetingId: string) {
    if (screenEnabledRef.current || screenStreamRef.current) {
      await stopScreenShare(meetingId);
      return;
    }

    setStageFeedback(null);
    const result = await acquireDisplayMedia();
    if (!result.stream) {
      setScreenPolicyBlocked(result.blockedByPolicy);
      const msg = result.errorMessage || 'Partage d’écran impossible.';
      setStageFeedback({ kind: 'error', text: msg });
      if (!result.blockedByPolicy && result.errorCode !== 'CANCELLED') {
        setError(msg);
      }
      return;
    }

    await activateScreenStream(
      meetingId,
      result.stream,
      result.hasAudio ? 'Écran et audio système partagés.' : undefined,
    );
  }

  const stopAndSaveRecording = useCallback(
    async (meeting: TeamsMeetingRecord) => {
      if (recordingBusyRef.current) return;
      recordingBusyRef.current = true;
      setRecordingBusy(true);

      try {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }

        const elapsedByClock = recordingStartedAtRef.current
          ? Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
          : 0;
        const duration = Math.max(1, elapsedByClock, recordingSeconds);
        recordingStartedAtRef.current = 0;
        setRecordingSeconds(0);

        let dataUrl: string | undefined;
        let sizeBytes = 0;
        let mimeType = recordingMimeRef.current || (meeting.mode === 'AUDIO' ? 'audio/webm' : 'video/webm');
        let oversizedLocalBlobUrl: string | null = null;
        let recordFailedMessage: string | null = null;

        const mr = mediaRecorderRef.current;
        mediaRecorderRef.current = null;

        if (mr) {
          if (mr.state !== 'inactive') {
            await new Promise<void>((resolve) => {
              let done = false;
              const finish = () => {
                if (done) return;
                done = true;
                resolve();
              };
              const timeoutId = window.setTimeout(finish, 1800);
              mr.onstop = () => {
                window.clearTimeout(timeoutId);
                finish();
              };
              try {
                if (mr.state === 'recording') mr.requestData();
              } catch {
                // ignore if browser does not allow requestData before stop
              }
              try {
                mr.stop();
              } catch {
                window.clearTimeout(timeoutId);
                finish();
              }
            });
          }

          const firstChunkType = recordedChunksRef.current.find(
            (c): c is Blob => c instanceof Blob && Boolean(c.type),
          )?.type;
          mimeType = firstChunkType || mr.mimeType || mimeType;

          const blob = new Blob(recordedChunksRef.current, { type: mimeType });
          recordedChunksRef.current = [];
          sizeBytes = blob.size;

          if (blob.size === 0) {
            recordFailedMessage =
              'Aucune donnée vidéo/audio capturée pendant l’enregistrement (durée trop courte ou flux bloqué).';
          } else if (blob.size <= 12_000_000) {
            dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('Encodage de l’enregistrement impossible.'));
              reader.readAsDataURL(blob);
            });
          } else {
            oversizedLocalBlobUrl = URL.createObjectURL(blob);
            recordFailedMessage = `Enregistrement de ${(blob.size / (1024 * 1024)).toFixed(1)} Mo supérieur à la limite serveur (12 Mo) — téléchargement local déclenché.`;
          }
        }

        if (recordingCleanupRef.current) {
          recordingCleanupRef.current();
          recordingCleanupRef.current = null;
        }

        if (oversizedLocalBlobUrl) {
          const a = document.createElement('a');
          a.href = oversizedLocalBlobUrl;
          a.download = `${meeting.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${recordingExtensionFromMime(mimeType)}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(oversizedLocalBlobUrl!), 10_000);
        }

        const res = await fetch(`/api/teams/meetings/${meeting.id}/state`, {
          method: 'PATCH',
          headers: buildAuthHeaders(activeSpace, true),
          credentials: 'include',
          body: JSON.stringify({
            action: 'STOP_RECORDING',
            recordingDurationSeconds: duration,
            recordingSizeBytes: Math.max(256, sizeBytes || 1024),
            recordingMimeType: mimeType,
            recordingDataUrl: dataUrl,
          }),
        });
        const json = (await res.json()) as TeamsWorkspacePayload & { error?: string };
        if (res.ok) {
          setWorkspace(json);
          if (recordFailedMessage) {
            setStageFeedback({ kind: 'error', text: recordFailedMessage });
            setError(recordFailedMessage);
          } else if (dataUrl) {
            setStageFeedback({ kind: 'info', text: 'Enregistrement vidéo sauvegardé et prêt à lire.' });
            setNotice('Enregistrement sauvegardé dans la réunion et les fichiers du canal.');
          }
        } else {
          const errMsg = json.error || 'Échec de l’enregistrement côté serveur.';
          setStageFeedback({ kind: 'error', text: errMsg });
          setError(errMsg);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Erreur lors de la finalisation de l’enregistrement.';
        setStageFeedback({ kind: 'error', text: msg });
        setError(msg);
      } finally {
        recordingBusyRef.current = false;
        setRecordingBusy(false);
      }
    },
    [activeSpace, recordingSeconds],
  );

  async function toggleMeetingRecording(meeting: TeamsMeetingRecord) {
    if (recordingBusyRef.current) return;
    setStageFeedback(null);

    if (meeting.isRecording || (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive')) {
      await stopAndSaveRecording(meeting);
      return;
    }

    recordingBusyRef.current = true;
    setRecordingBusy(true);
    try {
      const mixed = await createMixedRecordingStream({
        localStream: localStreamRef.current,
        screenStream: screenStreamRef.current,
        remoteStreams: remoteStreamsRef.current,
        fallbackTitle: meeting.title,
        getLocalStream: () => localStreamRef.current,
        getScreenStream: () => screenStreamRef.current,
        getRemoteStreams: () => remoteStreamsRef.current,
        getParticipantNames: () => meeting.activeParticipantNames,
      });

      if (!mixed.stream) {
        mixed.cleanup();
        const msg = 'Impossible de créer le flux d’enregistrement vidéo dans ce navigateur.';
        setStageFeedback({ kind: 'error', text: msg });
        setError(msg);
        return;
      }

      let created: { recorder: MediaRecorder; mimeType: string };
      try {
        created = createSafeMediaRecorder(mixed.stream, mixed.hasVideo, mixed.hasAudio);
      } catch (e) {
        mixed.cleanup();
        const msg =
          e instanceof Error
            ? `Enregistrement vidéo impossible : ${e.message}`
            : 'Initialisation de MediaRecorder impossible.';
        setStageFeedback({ kind: 'error', text: msg });
        setError(msg);
        return;
      }

      recordedChunksRef.current = [];
      const mr = created.recorder;
      recordingMimeRef.current = created.mimeType;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      mr.onerror = () => {
        setStageFeedback({
          kind: 'error',
          text: 'Erreur du flux MediaRecorder pendant la capture vidéo.',
        });
      };

      try {
        mr.start(1000);
      } catch (e) {
        mixed.cleanup();
        const msg =
          e instanceof Error
            ? `Démarrage enregistrement impossible : ${e.message}`
            : 'Impossible de démarrer la capture vidéo.';
        setStageFeedback({ kind: 'error', text: msg });
        setError(msg);
        return;
      }

      recordingCleanupRef.current = mixed.cleanup;
      mediaRecorderRef.current = mr;
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.max(0, Math.floor((Date.now() - recordingStartedAtRef.current) / 1000)));
      }, 1000);

      const res = await fetch(`/api/teams/meetings/${meeting.id}/state`, {
        method: 'PATCH',
        headers: buildAuthHeaders(activeSpace, true),
        credentials: 'include',
        body: JSON.stringify({ action: 'START_RECORDING' }),
      });
      const json = (await res.json()) as TeamsWorkspacePayload & { error?: string };
      if (res.ok) {
        setWorkspace(json);
      } else {
        if (mr.state !== 'inactive') {
          try {
            mr.stop();
          } catch {
            // ignore
          }
        }
        mediaRecorderRef.current = null;
        mixed.cleanup();
        recordingCleanupRef.current = null;
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const msg = json.error || 'Impossible de démarrer l’enregistrement sur le serveur.';
        setStageFeedback({ kind: 'error', text: msg });
        setError(msg);
      }
    } finally {
      recordingBusyRef.current = false;
      setRecordingBusy(false);
    }
  }

  useEffect(() => {
    return () => {
      const mId = activeMeetingIdRef.current;
      if (mId) {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'rtc:signal', payload: { meetingId: mId, signalType: 'leave-call' } }),
          );
        }
        void fetch(`/api/teams/meetings/${mId}/state`, {
          method: 'PATCH',
          headers: buildAuthHeaders(activeSpace, true),
          credentials: 'include',
          keepalive: true,
          body: JSON.stringify({ action: 'LEAVE' }),
        }).catch(() => {});
      }
      stopLocalMedia();
    };
  }, [activeSpace, stopLocalMedia]);

  const activeMeeting = useMemo(
    () => (workspace?.meetings || []).find((m) => m.id === activeMeetingId) || null,
    [workspace?.meetings, activeMeetingId],
  );

  if (loading && !workspace) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Connexion à l’espace Teams...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Status & Quick Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Teams — Communication &amp; Collaboration
              </h2>
              <span
                className={`px-2 py-0.5 text-[10px] font-semibold rounded-full inline-flex items-center gap-1 ${
                  wsConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                }`}
              >
                <Radio className="w-3 h-3" />
                {wsConnected ? 'Temps réel WebSocket actif' : 'Reconnexion...'}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {organization?.name || workspace?.currentUser.organizationName} ·{' '}
              {workspace?.stats.onlineUsersCount ?? 0} collaborateurs connectés ·{' '}
              {workspace?.stats.liveMeetingsCount ?? 0} réunion(s) en cours
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={workspace?.currentUser.presence || 'ONLINE'}
            onChange={(e) => sendWs('presence:set', { presence: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value="ONLINE">🟢 En ligne</option>
            <option value="BUSY">🟡 Occupé</option>
            <option value="IN_MEETING">🔴 En réunion</option>
            <option value="OFFLINE">⚪ Absent</option>
          </select>

          <button
            type="button"
            onClick={() => setNewConvOpen(true)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Canal / Groupe / DM
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Teams Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT SIDEBAR: Canaux, Projets, Formations, Groupes, DMs & Collègues en ligne */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-4 h-fit">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Filtrer canaux, projets, collègues..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Canaux, Projets, Formations, Onboarding */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Canaux, Projets &amp; Cours ({channelConvs.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewConvKind('PROJECT');
                  setNewConvOpen(true);
                }}
                className="text-slate-400 hover:text-indigo-600"
                title="Créer un canal"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {channelConvs.map((c) => {
              const active = activeConversation?.id === c.id;
              const Icon =
                c.kind === 'PROJECT'
                  ? FolderKanban
                  : c.kind === 'FORMATION'
                    ? GraduationCap
                    : c.isPrivate
                      ? Lock
                      : Hash;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
                      active ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900' : KIND_META[c.kind].badge
                    }`}
                  >
                    {KIND_META[c.kind].label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Groupes & Échanges privés */}
          <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Groupes &amp; Privés ({directConvs.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewConvKind('GROUP');
                  setNewConvOpen(true);
                }}
                className="text-slate-400 hover:text-indigo-600"
                title="Nouvelle discussion"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {directConvs.map((c) => {
              const active = activeConversation?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="text-[10px] font-mono opacity-70">{c.memberIds.length}</span>
                </button>
              );
            })}
          </div>

          {/* Directory quick DM / Video Call */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Équipe &amp; Intervenants ({workspace?.directory.length || 0})
            </div>
            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              {(workspace?.directory || [])
                .filter((d) => d.userId !== workspace?.currentUser.userId)
                .filter((d) =>
                  !sidebarSearch.trim()
                    ? true
                    : d.name.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
                      d.title.toLowerCase().includes(sidebarSearch.toLowerCase()),
                )
                .map((person) => {
                  const pm = PRESENCE_META[person.presence];
                  return (
                    <div
                      key={person.userId}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    >
                      <button
                        type="button"
                        onClick={() => void handleQuickDm(person.userId)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <div className="relative shrink-0">
                          <ProfileAvatar name={person.name} src={person.avatarUrl} size="sm" />
                          <span
                            className={`w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 absolute -bottom-0.5 -right-0.5 ${pm.dot}`}
                            title={pm.label}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {person.name}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{person.title}</div>
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={directCallBusyUserId === person.userId}
                          onClick={() => void startDirectCall(person.userId, 'AUDIO')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40"
                          title="Appel vocal direct"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={directCallBusyUserId === person.userId}
                          onClick={() => void startDirectCall(person.userId, 'VIDEO')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40"
                          title="Appel vidéo direct"
                        >
                          <Video className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickDm(person.userId)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                          title="Message privé"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </aside>

        {/* MAIN CONVERSATION AREA */}
        <section className="lg:col-span-8 xl:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[640px] overflow-hidden">
          {!activeConversation ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Sélectionnez ou créez un canal.
            </div>
          ) : (
            <>
              {/* Conversation Header */}
              <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${KIND_META[activeConversation.kind].badge}`}>
                      {KIND_META[activeConversation.kind].label}
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                      {activeConversation.name}
                    </h3>
                    {activeConversation.linkedProjectCode && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {activeConversation.linkedProjectCode}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {activeConversation.topic || `${activeConversation.memberIds.length} membre(s)`}
                  </div>
                </div>

                {/* Call & View Switcher Controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void startQuickMeeting('AUDIO')}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    Audio
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void startQuickMeeting(
                        activeConversation.kind === 'FORMATION' ? 'COURS_DISTANT' : 'VIDEO',
                      )
                    }
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    {activeConversation.kind === 'FORMATION' ? 'Lancer cours visio' : 'Appel Vidéo'}
                  </button>
                </div>
              </div>

              {/* Persistent Floating Mini-Call Bar when browsing Messagerie or Coédition during a live call */}
              {activeMeeting && channelTab !== 'meetings' && (
                <div className="mx-4 mt-3 rounded-xl border border-emerald-500/40 bg-slate-950 text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{activeMeeting.title}</div>
                      <div className="text-[11px] font-mono text-emerald-300">
                        {formatDuration(callElapsedSeconds)} · {activeMeeting.activeParticipantNames.length} connecté(s)
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleMic()}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                        micEnabled ? 'bg-slate-800 hover:bg-slate-700' : 'bg-rose-600 hover:bg-rose-700'
                      }`}
                    >
                      {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                      {micEnabled ? 'Micro' : 'Muet'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleCam()}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                        camEnabled ? 'bg-slate-800 hover:bg-slate-700' : 'bg-rose-600 hover:bg-rose-700'
                      }`}
                    >
                      {camEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                      Caméra
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConvId(activeMeeting.conversationId);
                        setChannelTab('meetings');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Afficher l’appel
                    </button>
                    <button
                      type="button"
                      onClick={() => void leaveOrEndMeeting(activeMeeting.id, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      Quitter
                    </button>
                  </div>
                </div>
              )}

              {/* Conversation Sub-tabs */}
              <div className="px-4 pt-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 bg-slate-50/60 dark:bg-slate-950/30">
                <button
                  type="button"
                  onClick={() => setChannelTab('chat')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 ${
                    channelTab === 'chat'
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Messagerie ({convMessages.length})
                </button>
                <button
                  type="button"
                  onClick={() => setChannelTab('meetings')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 ${
                    channelTab === 'meetings'
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  Réunions &amp; Enregistrements ({convMeetings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setChannelTab('collab')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 ${
                    channelTab === 'collab'
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Coédition &amp; Fichiers ({convDocs.length + convFiles.length})
                </button>
              </div>

              {/* ========================================================= */}
              {/* TAB 1 : MESSAGERIE INSTANTANÉE (WEBSOCKET TEMPS RÉEL)     */}
              {/* ========================================================= */}
              {channelTab === 'chat' && (
                <div className="flex-1 flex flex-col justify-between p-4 space-y-3">
                  {/* Live meeting banner inside channel if a call is running */}
                  {convMeetings.some((m) => m.status === 'EN_COURS') && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      {convMeetings
                        .filter((m) => m.status === 'EN_COURS')
                        .slice(0, 1)
                        .map((liveMtg) => (
                          <React.Fragment key={liveMtg.id}>
                            <div className="flex items-center gap-2 text-xs">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              <span className="font-bold text-emerald-900 dark:text-emerald-200">
                                {liveMtg.title}
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-300 font-mono">
                                ({liveMtg.activeParticipantNames.length} participant(s))
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void joinMeetingCall(liveMtg)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              {activeMeetingId === liveMtg.id ? 'Revenir à l’appel' : 'Rejoindre la visio'}
                            </button>
                          </React.Fragment>
                        ))}
                    </div>
                  )}

                  {/* Messages Feed */}
                  <div className="flex-1 space-y-3 max-h-[450px] overflow-y-auto pr-1">
                    {convMessages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        Aucun message dans cette conversation.
                      </div>
                    ) : (
                      convMessages.map((m) => {
                        const isSelf = m.senderId === workspace?.currentUser.userId;
                        return (
                          <div
                            key={m.id}
                            className={`rounded-xl p-3 border space-y-1.5 ${
                              isSelf
                                ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200/70 dark:border-indigo-900/60'
                                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <ProfileAvatar name={m.senderName} src={m.senderAvatarUrl} size="sm" />
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {m.senderName}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-[10px] font-mono text-slate-700 dark:text-slate-300">
                                  {m.senderRole}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setReplyTo(m)}
                                  className="text-slate-400 hover:text-indigo-600 p-1"
                                  title="Répondre"
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-[10px] font-mono text-slate-400">
                                  {new Date(m.createdAt).toLocaleTimeString('fr-FR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                            </div>

                            {m.replyToPreview && (
                              <div className="pl-2.5 border-l-2 border-indigo-400 text-[11px] text-slate-500 dark:text-slate-400 italic">
                                {m.replyToPreview}
                              </div>
                            )}

                            {m.content && (
                              <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                                {m.content}
                              </p>
                            )}

                            {m.linkedDocId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDocId(m.linkedDocId!);
                                  setChannelTab('collab');
                                }}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50"
                              >
                                <FileCode2 className="w-3.5 h-3.5" />
                                Ouvrir document coédité : {m.linkedDocTitle || 'Document'}
                              </button>
                            )}

                            <MessageAttachmentList
                              attachments={
                                m.attachments && m.attachments.length > 0
                                  ? m.attachments
                                  : m.attachment
                                  ? [m.attachment]
                                  : undefined
                              }
                            />

                            {/* Reactions Bar */}
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {m.reactions.map((r) => (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => void handleReact(m.id, r.emoji)}
                                  className={`px-2 py-0.5 rounded-full text-[11px] border transition ${
                                    r.userIds.includes(workspace?.currentUser.userId || '')
                                      ? 'bg-indigo-100 border-indigo-300 text-indigo-800 dark:bg-indigo-900/40 dark:border-indigo-700 dark:text-indigo-200'
                                      : 'bg-white border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {r.emoji} {r.userIds.length}
                                </button>
                              ))}
                              <div className="inline-flex items-center gap-0.5 ml-1">
                                {QUICK_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void handleReact(m.id, em)}
                                    className="px-1 py-0.5 text-[11px] opacity-50 hover:opacity-100 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Typing Indicator */}
                  {(typingUsersByConv[activeConversation.id] || []).length > 0 && (
                    <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium px-1">
                      {typingUsersByConv[activeConversation.id].join(', ')} écrit...
                    </div>
                  )}

                  {/* Reply / Pending File Preview */}
                  {(replyTo || pendingAttachments.length > 0) && (
                    <div className="space-y-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                      {replyTo && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-slate-700 dark:text-slate-200">
                            Réponse à {replyTo.senderName} : {replyTo.content.slice(0, 60)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTo(null)}
                            className="text-slate-500 hover:text-rose-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <PendingChatAttachments
                        attachments={pendingAttachments}
                        onRemove={(id) =>
                          setPendingAttachments((prev) => prev.filter((f) => f.id !== id))
                        }
                      />
                    </div>
                  )}

                  {/* Message Input Form */}
                  <form onSubmit={handleSendMessage} className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label
                      className="cursor-pointer p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      title="Joindre un fichier (PDF, Excel, PowerPoint, Word, PNG, JPG, TXT…)"
                    >
                      <Paperclip className="w-4 h-4" />
                      <input
                        type="file"
                        multiple
                        accept={DIRECT_CHAT_FILE_ACCEPT}
                        className="hidden"
                        onChange={(e) => void handleAttachmentPick(e)}
                      />
                    </label>
                    <input
                      type="text"
                      value={msgText}
                      onChange={(e) => handleTyping(e.target.value)}
                      placeholder={`Écrire dans ${activeConversation.name}...`}
                      className="flex-1 min-w-[180px] px-3.5 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="min-h-[38px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Envoyer
                    </button>
                  </form>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 2 : RÉUNIONS, VISIOCONFÉRENCES, PARTAGE ÉCRAN & REC   */}
              {/* ========================================================= */}
              {/* Always mount hidden audio sinks for remote streams so voice plays across all tabs */}
              {activeMeeting &&
                Object.entries(remoteStreams).map(([uid, rStream]) => (
                  <RemoteAudioSink
                    key={`audio-sink-${uid}`}
                    stream={rStream}
                    speakerDeviceId={selectedSpeakerDeviceId || undefined}
                  />
                ))}

              {channelTab === 'meetings' && (
                <div className="p-4 space-y-4">
                  {/* Active WebRTC Video / Audio Stage */}
                  {activeMeeting && (() => {
                    const localHasLiveVideo = Boolean(
                      (screenStreamState && screenStreamState.getVideoTracks().some((t) => t.readyState === 'live')) ||
                        (camEnabled && localStreamState && localStreamState.getVideoTracks().some((t) => t.readyState === 'live')),
                    );
                    const localHasAudio = Boolean(
                      localStreamState && localStreamState.getAudioTracks().some((t) => t.readyState === 'live'),
                    );
                    const remoteParticipantIds = activeMeeting.activeParticipantIds.filter(
                      (uid) => uid !== workspace?.currentUser.userId,
                    );

                    return (
                      <div className="rounded-xl border border-slate-800 bg-slate-950 text-white p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-sm font-bold">{activeMeeting.title}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 font-mono text-[11px] font-semibold">
                              {formatDuration(callElapsedSeconds)}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-semibold uppercase">
                              {activeMeeting.mode === 'AUDIO' ? 'Audio' : 'Vidéo'}
                            </span>
                            {activeMeeting.isRecording && (
                              <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[11px] font-bold inline-flex items-center gap-1">
                                <CircleDot className="w-3 h-3" />
                                REC {formatDuration(recordingSeconds)}
                              </span>
                            )}
                            {activeMeeting.screenSharingUserName && (
                              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-semibold">
                                Partage écran : {activeMeeting.screenSharingUserName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                void refreshDevices();
                                setDevicesOpen((v) => !v);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 ${
                                devicesOpen ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                              }`}
                            >
                              <Settings className="w-3.5 h-3.5" />
                              Périphériques
                            </button>
                            <span className="text-xs font-mono text-slate-300">
                              {activeMeeting.activeParticipantNames.length} connecté(s)
                            </span>
                          </div>
                        </div>

                        {hardwareWarning && (
                          <div className="rounded-lg bg-amber-950/70 border border-amber-700 px-3 py-2 text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2">
                            <span>{hardwareWarning}</span>
                            <button
                              type="button"
                              onClick={() => void retryHardwareAccess(activeMeeting)}
                              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Réessayer micro/caméra
                            </button>
                          </div>
                        )}

                        {stageFeedback && (
                          <div
                            className={`rounded-lg border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                              stageFeedback.kind === 'error'
                                ? 'bg-rose-950/80 border-rose-700 text-rose-200'
                                : 'bg-blue-950/70 border-blue-700 text-blue-200'
                            }`}
                          >
                            <span className="flex-1 min-w-[200px]">{stageFeedback.text}</span>
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {screenPolicyBlocked && !screenEnabled && (
                                <>
                                  <label className="cursor-pointer px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                                    <Upload className="w-3 h-3" />
                                    Partager une image / diapo
                                    <input
                                      type="file"
                                      accept="image/*,.txt,.md"
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = '';
                                        if (f) void startVisualPresentationShare(activeMeeting, f);
                                      }}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => void startVisualPresentationShare(activeMeeting)}
                                    className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold"
                                  >
                                    Tableau de présentation
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => setStageFeedback(null)}
                                className="p-1 rounded hover:bg-white/10"
                                title="Fermer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {devicesOpen && (
                          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                                <span className="inline-flex items-center gap-1">
                                  <Mic className="w-3 h-3 text-emerald-400" />
                                  Microphone
                                </span>
                                <span className="text-[10px] font-mono text-emerald-400">
                                  {localHasAudio ? `${Math.round(localAudioLevel * 100)}%` : 'Inactif'}
                                </span>
                              </label>
                              <select
                                value={selectedAudioDeviceId}
                                onChange={(e) => void switchAudioInput(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                              >
                                <option value="">Microphone par défaut</option>
                                {mediaDevices.audioInputs.map((d, idx) => (
                                  <option key={d.deviceId || idx} value={d.deviceId}>
                                    {d.label || `Microphone ${idx + 1}`}
                                  </option>
                                ))}
                              </select>
                              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-400 transition-all duration-75"
                                  style={{ width: `${Math.round(localAudioLevel * 100)}%` }}
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1">
                                <Video className="w-3 h-3 text-blue-400" />
                                Caméra
                              </label>
                              <select
                                value={selectedVideoDeviceId}
                                onChange={(e) => void switchVideoInput(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                              >
                                <option value="">Caméra par défaut</option>
                                {mediaDevices.videoInputs.map((d, idx) => (
                                  <option key={d.deviceId || idx} value={d.deviceId}>
                                    {d.label || `Caméra ${idx + 1}`}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1">
                                <Volume2 className="w-3 h-3 text-indigo-400" />
                                Sortie audio / Haut-parleur
                              </label>
                              <select
                                value={selectedSpeakerDeviceId}
                                onChange={(e) => setSelectedSpeakerDeviceId(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                              >
                                <option value="">Haut-parleur par défaut</option>
                                {mediaDevices.audioOutputs.map((d, idx) => (
                                  <option key={d.deviceId || idx} value={d.deviceId}>
                                    {d.label || `Sortie audio ${idx + 1}`}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        {/* Video / Participant Tiles Grid */}
                        <div
                          className={`grid gap-3 ${
                            pinnedParticipantId
                              ? 'grid-cols-1'
                              : remoteParticipantIds.length === 0
                                ? 'grid-cols-1 sm:grid-cols-2'
                                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                          }`}
                        >
                          {/* Self video / audio / screen tile */}
                          {(!pinnedParticipantId || pinnedParticipantId === 'SELF') && (
                            <div
                              className={`relative rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center transition ${
                                pinnedParticipantId === 'SELF' ? 'aspect-video max-h-[420px] w-full' : 'aspect-video'
                              } ${
                                localSpeaking && micEnabled
                                  ? 'border-emerald-400 ring-2 ring-emerald-500/40'
                                  : 'border-slate-800'
                              }`}
                            >
                              <video
                                ref={localVideoRef}
                                autoPlay
                                muted
                                playsInline
                                className={`w-full h-full ${screenEnabled ? 'object-contain bg-black' : 'object-cover'} ${!localHasLiveVideo ? 'hidden' : ''}`}
                              />
                              {!localHasLiveVideo && (
                                <div className="flex flex-col items-center gap-2">
                                  <div
                                    className={`rounded-full p-1 transition ${
                                      localSpeaking && micEnabled ? 'ring-4 ring-emerald-400/70' : ''
                                    }`}
                                  >
                                    <ProfileAvatar
                                      name={workspace?.currentUser.name || session?.name || 'Moi'}
                                      src={workspace?.currentUser.avatarUrl}
                                      size="lg"
                                    />
                                  </div>
                                  <span className="text-xs font-semibold text-slate-200">
                                    {workspace?.currentUser.name} (Vous)
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {!localHasAudio
                                      ? 'Mode écoute / partage'
                                      : micEnabled
                                        ? localSpeaking
                                          ? 'Parle...'
                                          : 'Audio actif'
                                        : 'Micro coupé'}
                                  </span>
                                </div>
                              )}
                              <div className="absolute top-2 right-2 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPinnedParticipantId((p) => (p === 'SELF' ? null : 'SELF'))
                                  }
                                  className="p-1 rounded bg-black/60 hover:bg-black/80 text-slate-200"
                                  title={pinnedParticipantId === 'SELF' ? 'Réduire' : 'Agrandir'}
                                >
                                  {pinnedParticipantId === 'SELF' ? (
                                    <Minimize2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/65 text-[10px] font-semibold inline-flex items-center gap-1.5">
                                {micEnabled && localHasAudio ? (
                                  <Mic className={`w-3 h-3 ${localSpeaking ? 'text-emerald-400' : 'text-slate-300'}`} />
                                ) : (
                                  <MicOff className="w-3 h-3 text-rose-400" />
                                )}
                                <span>{screenEnabled ? 'Votre écran partagé' : 'Vous'}</span>
                              </div>
                            </div>
                          )}

                          {/* Remote Peer Tiles */}
                          {remoteParticipantIds
                            .filter((uid) => !pinnedParticipantId || pinnedParticipantId === uid)
                            .map((uid) => {
                              const part = workspace?.directory.find((d) => d.userId === uid);
                              const rStream = remoteStreams[uid];
                              const meta = remoteMediaMeta[uid] || activeMeeting.participantStates?.[uid];
                              const remoteHasLiveVideo = Boolean(
                                rStream &&
                                  rStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
                                  (meta ? meta.camEnabled || meta.screenEnabled : true),
                              );
                              const isSpeaking = Boolean(remoteSpeaking[uid]);
                              const connState = peerConnStates[uid];
                              return (
                                <div
                                  key={uid}
                                  className={`relative rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center transition ${
                                    pinnedParticipantId === uid ? 'aspect-video max-h-[420px] w-full' : 'aspect-video'
                                  } ${
                                    isSpeaking
                                      ? 'border-emerald-400 ring-2 ring-emerald-500/40'
                                      : 'border-slate-800'
                                  }`}
                                >
                                  {rStream && remoteHasLiveVideo ? (
                                    <video
                                      autoPlay
                                      muted
                                      playsInline
                                      ref={(el) => {
                                        if (el && el.srcObject !== rStream) el.srcObject = rStream;
                                      }}
                                      className={`w-full h-full ${meta?.screenEnabled ? 'object-contain bg-black' : 'object-cover'}`}
                                    />
                                  ) : (
                                    <div className="flex flex-col items-center gap-2">
                                      <div
                                        className={`rounded-full p-1 transition ${
                                          isSpeaking ? 'ring-4 ring-emerald-400/70' : ''
                                        }`}
                                      >
                                        <ProfileAvatar
                                          name={part?.name || 'Participant'}
                                          src={part?.avatarUrl}
                                          size="lg"
                                        />
                                      </div>
                                      <span className="text-xs font-semibold text-slate-200">
                                        {part?.name || 'Participant'}
                                      </span>
                                      <span className="text-[10px] font-mono text-slate-400">
                                        {connState === 'connected'
                                          ? isSpeaking
                                            ? 'Parle...'
                                            : meta?.micEnabled === false
                                              ? 'Micro coupé'
                                              : 'Audio connecté'
                                          : connState === 'connecting' || connState === 'new'
                                            ? 'Connexion WebRTC...'
                                            : rStream
                                              ? 'Audio actif'
                                              : 'En attente flux média...'}
                                      </span>
                                    </div>
                                  )}
                                  <div className="absolute top-2 right-2 flex items-center gap-1">
                                    {connState === 'connected' && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600/80 text-[9px] font-mono">
                                        HD
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPinnedParticipantId((p) => (p === uid ? null : uid))
                                      }
                                      className="p-1 rounded bg-black/60 hover:bg-black/80 text-slate-200"
                                      title={pinnedParticipantId === uid ? 'Réduire' : 'Agrandir'}
                                    >
                                      {pinnedParticipantId === uid ? (
                                        <Minimize2 className="w-3.5 h-3.5" />
                                      ) : (
                                        <Maximize2 className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/65 text-[10px] font-semibold inline-flex items-center gap-1.5">
                                    {meta?.micEnabled === false ? (
                                      <MicOff className="w-3 h-3 text-rose-400" />
                                    ) : (
                                      <Mic className={`w-3 h-3 ${isSpeaking ? 'text-emerald-400' : 'text-slate-300'}`} />
                                    )}
                                    <span>{part?.name || uid}</span>
                                  </div>
                                </div>
                              );
                            })}
                        </div>

                        {/* Waiting state helper when caller is alone */}
                        {remoteParticipantIds.length === 0 && (
                          <div className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-300 flex items-center justify-between gap-2">
                            <span>
                              En attente des autres participants du canal — l’appel est actif et prêt pour l’audio/vidéo en temps réel.
                            </span>
                            {localHasAudio && (
                              <span className="inline-flex items-center gap-1.5 font-mono text-emerald-400 shrink-0">
                                <span
                                  className="inline-block h-2 rounded-full bg-emerald-400 transition-all"
                                  style={{ width: `${Math.max(8, Math.round(localAudioLevel * 48))}px` }}
                                />
                                Micro OK
                              </span>
                            )}
                          </div>
                        )}

                        {/* In-Call Controls */}
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-slate-800">
                          <button
                            type="button"
                            onClick={() => void toggleMic()}
                            className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                              micEnabled && localHasAudio
                                ? 'bg-slate-800 hover:bg-slate-700'
                                : 'bg-rose-600 hover:bg-rose-700'
                            }`}
                          >
                            {micEnabled && localHasAudio ? (
                              <Mic className="w-4 h-4" />
                            ) : (
                              <MicOff className="w-4 h-4" />
                            )}
                            {micEnabled && localHasAudio
                              ? 'Micro actif'
                              : localHasAudio
                                ? 'Micro coupé'
                                : 'Activer micro'}
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleCam()}
                            className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                              camEnabled ? 'bg-slate-800 hover:bg-slate-700' : 'bg-rose-600 hover:bg-rose-700'
                            }`}
                          >
                            {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                            {camEnabled ? 'Caméra active' : 'Activer caméra'}
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleScreenShare(activeMeeting.id)}
                            className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                              screenEnabled ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-800 hover:bg-slate-700'
                            }`}
                          >
                            <MonitorUp className="w-4 h-4" />
                            {screenEnabled ? 'Arrêter partage écran' : 'Partager l’écran'}
                          </button>

                          <button
                            type="button"
                            disabled={recordingBusy}
                            onClick={() => void toggleMeetingRecording(activeMeeting)}
                            className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 ${
                              activeMeeting.isRecording
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-slate-800 hover:bg-slate-700'
                            }`}
                          >
                            {activeMeeting.isRecording ? (
                              <Square className="w-3.5 h-3.5" />
                            ) : (
                              <CircleDot className="w-4 h-4 text-rose-400" />
                            )}
                            {recordingBusy
                              ? 'Traitement...'
                              : activeMeeting.isRecording
                                ? 'Arrêter enregistrement'
                                : 'Enregistrer réunion'}
                          </button>

                          <button
                            type="button"
                            onClick={() => void leaveOrEndMeeting(activeMeeting.id, false)}
                            className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <PhoneOff className="w-4 h-4" />
                            Quitter
                          </button>

                          {activeMeeting.hostUserId === workspace?.currentUser.userId && (
                            <button
                              type="button"
                              onClick={() => void leaveOrEndMeeting(activeMeeting.id, true)}
                              className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold"
                            >
                              Clôturer pour tous
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Meetings Controls Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Réunions, Cours à distance &amp; Enregistrements ({convMeetings.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewMeetingOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Planifier / Démarrer réunion
                    </button>
                  </div>

                  {/* Meetings List & Recordings */}
                  <div className="space-y-3">
                    {convMeetings.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-400">
                        Aucune réunion enregistrée sur ce canal.
                      </div>
                    ) : (
                      convMeetings.map((mtg) => (
                        <div
                          key={mtg.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    mtg.status === 'EN_COURS'
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : mtg.status === 'PLANIFIEE'
                                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  {mtg.status === 'EN_COURS'
                                    ? 'EN COURS'
                                    : mtg.status === 'PLANIFIEE'
                                      ? 'PLANIFIÉE'
                                      : 'TERMINÉE'}
                                </span>
                                <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                                  {mtg.title}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Organisateur : {mtg.hostName} ·{' '}
                                {new Date(mtg.scheduledAt).toLocaleString('fr-FR')}
                              </div>
                            </div>

                            {mtg.status !== 'TERMINEE' && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void joinMeetingCall(mtg, false)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                                  Audio
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void joinMeetingCall(mtg)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <Video className="w-3.5 h-3.5" />
                                  {activeMeetingId === mtg.id ? 'Actif' : 'Rejoindre'}
                                </button>
                              </div>
                            )}
                          </div>

                          {mtg.recordings.length > 0 && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                                Enregistrements ({mtg.recordings.length})
                              </div>
                              {mtg.recordings.map((rec) => (
                                <div
                                  key={rec.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <CircleDot className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                      {rec.title}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-500">
                                      {formatDuration(rec.durationSeconds)} · {Math.round(rec.sizeBytes / 1024)} Ko
                                    </span>
                                  </div>
                                  {rec.dataUrl ? (
                                    <div className="flex items-center gap-3">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPlaybackError(null);
                                          setPlayingRecording(rec);
                                        }}
                                        className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                                      >
                                        <Play className="w-3.5 h-3.5" />
                                        Lire
                                      </button>
                                      <a
                                        href={rec.dataUrl}
                                        download={`${rec.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${recordingExtensionFromMime(rec.mimeType)}`}
                                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        Télécharger
                                      </a>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] font-mono text-slate-400">
                                      Archivé · {rec.recordedByName}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 3 : COÉDITION TEMPS RÉEL, STOCKAGE FICHIERS & DEVOIRS */}
              {/* ========================================================= */}
              {channelTab === 'collab' && (
                <div className="p-4 grid grid-cols-1 xl:grid-cols-12 gap-4">
                  {/* Left: Collaborative Docs & File Storage List */}
                  <div className="xl:col-span-5 space-y-4">
                    {/* Collaborative Docs */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Documents coédités ({convDocs.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold inline-flex items-center gap-1">
                            <Upload className="w-3 h-3" />
                            Uploader
                            <input
                              type="file"
                              multiple
                              accept=".txt,.md,.markdown,.csv,.tsv,.json,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.html,.xml,.png,.jpg,.jpeg,.webp"
                              className="hidden"
                              onChange={(e) => void handleQuickUploadCollabDocs(e)}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setNewDocCategory(
                                activeConversation.kind === 'FORMATION' ? 'DEVOIR_GROUPE' : 'PROJET',
                              );
                              setNewDocUploadFile(null);
                              setNewDocOpen(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <FilePlus2 className="w-3 h-3" />
                            Nouveau doc
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {convDocs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setActiveDocId(d.id);
                              setShowSourcePreview(false);
                            }}
                            className={`w-full text-left rounded-lg border p-2.5 transition ${
                              activeDoc?.id === d.id
                                ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {d.title}
                              </span>
                              {d.homeworkStatus && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 shrink-0">
                                  {d.homeworkStatus}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-1 flex items-center justify-between gap-2">
                              <span className="truncate">Modifié par {d.lastEditedByName}</span>
                              <span className="shrink-0">{d.versions.length} version(s)</span>
                            </div>
                            {d.sourceFileName && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400 truncate max-w-full">
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span className="truncate">{d.sourceFileName}</span>
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Shared Files & Homework Upload */}
                    <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Fichiers partagés ({convFiles.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1">
                            <Upload className="w-3 h-3" />
                            Fichier
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => void handleUploadSharedFile(e, 'DOCUMENT')}
                            />
                          </label>
                          {activeConversation.kind === 'FORMATION' && (
                            <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                              <BookOpen className="w-3 h-3" />
                              Rendre devoir
                              <input
                                type="file"
                                className="hidden"
                                onChange={(e) => void handleUploadSharedFile(e, 'DEVOIR')}
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                        {convFiles.map((f) => (
                          <div
                            key={f.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {f.filename}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {f.category} · {f.uploadedByName} · {Math.max(1, Math.round(f.sizeBytes / 1024))} Ko
                                {f.homeworkStatus ? ` · ${f.homeworkStatus}` : ''}
                              </div>
                            </div>
                            <a
                              href={f.dataUrl}
                              download={f.filename}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50"
                              title="Télécharger"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Multi-User Collaborative Editor */}
                  <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3.5 space-y-3">
                    {!activeDoc ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        Créez ou sélectionnez un document collaboratif.
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {activeDoc.title}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                              <span>Dernière modif : {activeDoc.lastEditedByName}</span>
                              {activeDoc.activeEditorNames.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
                                  En coédition : {activeDoc.activeEditorNames.join(', ')}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSaveDocSnapshot()}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Save className="w-3.5 h-3.5" />
                              Sauvegarder version
                            </button>
                            <a
                              href={`data:text/markdown;charset=utf-8,${encodeURIComponent(docContentBuffer)}`}
                              download={`${activeDoc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.md`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Exporter .md
                            </a>
                          </div>
                        </div>

                        {activeDoc.sourceDataUrl && activeDoc.sourceFileName && (
                          <div className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/20 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 text-xs">
                                <Paperclip className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {activeDoc.sourceFileName}
                                </span>
                                {activeDoc.sourceSizeBytes && (
                                  <span className="text-[11px] text-slate-500 shrink-0">
                                    ({Math.max(1, Math.round(activeDoc.sourceSizeBytes / 1024))} Ko)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {(/^data:image\/(png|jpe?g|webp|gif);/i.test(activeDoc.sourceDataUrl) ||
                                  /^data:application\/pdf;/i.test(activeDoc.sourceDataUrl)) && (
                                  <button
                                    type="button"
                                    onClick={() => setShowSourcePreview((prev) => !prev)}
                                    className="px-2 py-1 rounded border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1"
                                  >
                                    <Eye className="w-3 h-3" />
                                    {showSourcePreview ? 'Masquer aperçu' : 'Aperçu'}
                                  </button>
                                )}
                                <a
                                  href={activeDoc.sourceDataUrl}
                                  download={activeDoc.sourceFileName}
                                  className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  Télécharger l&apos;original
                                </a>
                              </div>
                            </div>

                            {showSourcePreview &&
                              /^data:image\/(png|jpe?g|webp|gif);/i.test(activeDoc.sourceDataUrl) && (
                                <img
                                  src={activeDoc.sourceDataUrl}
                                  alt={activeDoc.sourceFileName}
                                  className="max-h-72 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-900"
                                />
                              )}
                            {showSourcePreview &&
                              /^data:application\/pdf;/i.test(activeDoc.sourceDataUrl) && (
                                <object
                                  data={activeDoc.sourceDataUrl}
                                  type="application/pdf"
                                  className="w-full h-72 rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
                                >
                                  <p className="text-xs text-slate-500 p-3">
                                    Aperçu PDF indisponible dans ce navigateur. Utilisez « Télécharger l&apos;original ».
                                  </p>
                                </object>
                              )}
                          </div>
                        )}

                        <textarea
                          rows={12}
                          value={docContentBuffer}
                          onChange={(e) => handleDocBufferChange(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 leading-relaxed"
                        />

                        {/* Homework Submission / Evaluation Controls when DEVOIR_GROUPE */}
                        {activeDoc.category === 'DEVOIR_GROUPE' && (
                          <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                                Suivi Devoir / Travail de Groupe · Statut : {activeDoc.homeworkStatus || 'BROUILLON'}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleSaveDocSnapshot({ homeworkStatus: 'RENDU' })}
                                className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Rendre le devoir
                              </button>
                            </div>

                            {(session?.space === 'instructor' ||
                              session?.role === 'OWNER' ||
                              session?.role === 'DIRECTION' ||
                              session?.role === 'MANAGER') && (
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                                <input
                                  type="text"
                                  value={gradeInput}
                                  onChange={(e) => setGradeInput(e.target.value)}
                                  placeholder="Note (ex. 17/20)"
                                  className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900"
                                />
                                <input
                                  type="text"
                                  value={feedbackInput}
                                  onChange={(e) => setFeedbackInput(e.target.value)}
                                  placeholder="Appréciation formateur..."
                                  className="sm:col-span-6 px-2.5 py-1.5 text-xs rounded border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveDocSnapshot({
                                      homeworkStatus: 'CORRIGE',
                                      homeworkGrade: gradeInput,
                                      homeworkFeedback: feedbackInput,
                                    })
                                  }
                                  className="sm:col-span-3 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                                >
                                  Corriger
                                </button>
                              </div>
                            )}

                            {activeDoc.homeworkGrade && (
                              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                Note : {activeDoc.homeworkGrade}
                                {activeDoc.homeworkFeedback ? ` — ${activeDoc.homeworkFeedback}` : ''}
                              </div>
                            )}
                          </div>
                        )}

                        {activeDoc.versions.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <div className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
                              <History className="w-3 h-3" />
                              Historique récent
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {activeDoc.versions.slice(0, 4).map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => handleDocBufferChange(v.contentSnapshot)}
                                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] text-slate-600 dark:text-slate-300 hover:border-indigo-400"
                                >
                                  {v.editorName} · {new Date(v.savedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* ================================================================= */}
      {/* MODALS : NOUVEAU CANAL / GROUPE / DM, NOUVELLE RÉUNION, NOUVEAU DOC */}
      {/* ================================================================= */}
      {newConvOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateConversation}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Créer un espace Teams (Canal, Projet, Groupe ou DM)
              </h3>
              <button type="button" onClick={() => setNewConvOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  ['CHANNEL', 'Canal thème'],
                  ['PROJECT', 'Canal projet'],
                  ['FORMATION', 'Cours / Formation'],
                  ['ONBOARDING', 'Intégration RH'],
                  ['GROUP', 'Discussion groupe'],
                  ['DM', 'Échange privé'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setNewConvKind(k)}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-semibold ${
                    newConvKind === k
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {newConvKind !== 'DM' && (
              <>
                <input
                  type="text"
                  required
                  value={newConvName}
                  onChange={(e) => setNewConvName(e.target.value)}
                  placeholder="Nom du canal ou groupe..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  type="text"
                  value={newConvTopic}
                  onChange={(e) => setNewConvTopic(e.target.value)}
                  placeholder="Thème / Objectif..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Participants ({newConvMembers.length} sélectionné(s))
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
                {(workspace?.directory || [])
                  .filter((d) => d.userId !== workspace?.currentUser.userId)
                  .map((person) => {
                    const checked = newConvMembers.includes(person.userId);
                    return (
                      <label
                        key={person.userId}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-xs"
                      >
                        <span className="truncate">
                          {person.name} <span className="text-slate-400">({person.title})</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewConvMembers((prev) =>
                              newConvKind === 'DM'
                                ? [person.userId]
                                : checked
                                  ? prev.filter((id) => id !== person.userId)
                                  : [...prev, person.userId],
                            )
                          }
                        />
                      </label>
                    );
                  })}
              </div>
            </div>

            {newConvKind !== 'DM' && newConvKind !== 'GROUP' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={newConvPrivate}
                  onChange={(e) => setNewConvPrivate(e.target.checked)}
                />
                Canal privé (membres invités uniquement)
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewConvOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                Créer
              </button>
            </div>
          </form>
        </div>
      )}

      {newMeetingOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Démarrer une réunion ou classe virtuelle
              </h3>
              <button type="button" onClick={() => setNewMeetingOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              value={newMeetingTitle}
              onChange={(e) => setNewMeetingTitle(e.target.value)}
              placeholder="Objet de la réunion / du cours..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <select
              value={newMeetingMode}
              onChange={(e) => setNewMeetingMode(e.target.value as TeamsMeetingMode)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="VIDEO">Visioconférence Vidéo &amp; Partage d’écran</option>
              <option value="AUDIO">Appel Audio d’équipe</option>
              <option value="REUNION_PROJET">Réunion Projet à distance</option>
              <option value="COURS_DISTANT">Cours / Formation à distance</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewMeetingOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void startQuickMeeting(newMeetingMode, newMeetingTitle)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Démarrer maintenant
              </button>
            </div>
          </div>
        </div>
      )}

      {newDocOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDoc}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Nouveau document collaboratif
              </h3>
              <button
                type="button"
                onClick={() => {
                  setNewDocOpen(false);
                  setNewDocUploadFile(null);
                }}
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required={!newDocUploadFile}
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              placeholder="Titre du document ou devoir..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <select
              value={newDocCategory}
              onChange={(e) => setNewDocCategory(e.target.value as TeamsDocCategory)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="PROJET">Document Projet</option>
              <option value="COMPTE_RENDU">Compte rendu réunion</option>
              <option value="DEVOIR_GROUPE">Devoir / Travail de groupe (Formation)</option>
              <option value="COURS_SUPPORT">Support de cours</option>
              <option value="ONBOARDING">Guide d’intégration</option>
            </select>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setNewDocDragActive(true);
              }}
              onDragLeave={() => setNewDocDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setNewDocDragActive(false);
                void handleSelectNewDocFile(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border-2 border-dashed p-3.5 text-center transition ${
                newDocDragActive
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
              }`}
            >
              {newDocUploadFile ? (
                <div className="flex items-center justify-between gap-2 text-left">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {newDocUploadFile.filename}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {Math.max(1, Math.round(newDocUploadFile.sizeBytes / 1024))} Ko
                        {newDocUploadFile.extractedText
                          ? ' · Contenu texte chargé dans l’éditeur'
                          : ' · Fichier joint pour coédition et téléchargement'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewDocUploadFile(null)}
                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    title="Retirer le fichier"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer block space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    <Upload className="w-4 h-4" />
                    Importer un document depuis votre ordinateur
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Glisser-déposer ou parcourir (.md, .txt, .csv, .json, .pdf, .docx, images — max 5 Mo)
                  </div>
                  <input
                    type="file"
                    accept=".txt,.md,.markdown,.csv,.tsv,.json,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.html,.xml,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleSelectNewDocFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNewDocOpen(false);
                  setNewDocUploadFile(null);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={newDocSubmitting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {newDocSubmitting
                  ? 'Importation...'
                  : newDocUploadFile
                    ? 'Importer & Coéditer'
                    : 'Créer & Coéditer'}
              </button>
            </div>
          </form>
        </div>
      )}
      {incomingCall && (
        <div className="fixed bottom-5 right-5 z-50 w-full max-w-sm rounded-2xl border border-emerald-500/40 bg-slate-950 text-white shadow-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <ProfileAvatar name={incomingCall.callerName} src={incomingCall.callerAvatarUrl} size="md" />
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center animate-bounce">
                  <PhoneIncoming className="w-3 h-3 text-white" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-400">
                  {incomingCall.mode === 'AUDIO' ? 'Appel audio entrant' : 'Appel vidéo entrant'}
                </div>
                <div className="text-sm font-bold truncate">{incomingCall.callerName}</div>
                <div className="text-xs text-slate-300 truncate">{incomingCall.title}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => declineIncomingCall(incomingCall)}
              className="text-slate-400 hover:text-white p-1"
              title="Ignorer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const targetMtg: TeamsMeetingRecord =
                  workspace?.meetings.find((m) => m.id === incomingCall.meetingId) || {
                    id: incomingCall.meetingId,
                    conversationId: incomingCall.conversationId,
                    conversationName: incomingCall.conversationName,
                    title: incomingCall.title,
                    mode: incomingCall.mode,
                    status: 'EN_COURS',
                    hostUserId: incomingCall.callerUserId,
                    hostName: incomingCall.callerName,
                    scheduledAt: incomingCall.startedAt,
                    startedAt: incomingCall.startedAt,
                    activeParticipantIds: [incomingCall.callerUserId],
                    activeParticipantNames: [incomingCall.callerName],
                    isRecording: false,
                    recordings: [],
                  };
                void joinMeetingCall(targetMtg, true);
              }}
              className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5" />
              Vidéo
            </button>
            <button
              type="button"
              onClick={() => {
                const targetMtg: TeamsMeetingRecord =
                  workspace?.meetings.find((m) => m.id === incomingCall.meetingId) || {
                    id: incomingCall.meetingId,
                    conversationId: incomingCall.conversationId,
                    conversationName: incomingCall.conversationName,
                    title: incomingCall.title,
                    mode: incomingCall.mode,
                    status: 'EN_COURS',
                    hostUserId: incomingCall.callerUserId,
                    hostName: incomingCall.callerName,
                    scheduledAt: incomingCall.startedAt,
                    startedAt: incomingCall.startedAt,
                    activeParticipantIds: [incomingCall.callerUserId],
                    activeParticipantNames: [incomingCall.callerName],
                    isRecording: false,
                    recordings: [],
                  };
                void joinMeetingCall(targetMtg, false);
              }}
              className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              Audio
            </button>
            <button
              type="button"
              onClick={() => declineIncomingCall(incomingCall)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Refuser
            </button>
          </div>
        </div>
      )}

      {playingRecording && playingRecording.dataUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-slate-950 text-white border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{playingRecording.title}</div>
                <div className="text-[11px] text-slate-400">
                  Enregistré par {playingRecording.recordedByName} · {formatDuration(playingRecording.durationSeconds)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlaybackError(null);
                  setPlayingRecording(null);
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {playbackError && (
              <div className="rounded-lg bg-rose-950/70 border border-rose-700 px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
                <span>{playbackError}</span>
                <a
                  href={playingRecording.dataUrl}
                  download={`${playingRecording.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${recordingExtensionFromMime(playingRecording.mimeType)}`}
                  className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shrink-0"
                >
                  Télécharger
                </a>
              </div>
            )}
            {playingRecording.mimeType.startsWith('audio/') ? (
              <audio
                src={playingRecording.dataUrl}
                controls
                autoPlay
                onError={() => setPlaybackError('Lecture audio directe impossible dans ce navigateur — téléchargez le fichier.')}
                className="w-full"
              />
            ) : (
              <video
                src={playingRecording.dataUrl}
                controls
                autoPlay
                playsInline
                onError={() => setPlaybackError('Codec vidéo non lisible en aperçu — utilisez Télécharger pour le lire localement.')}
                className="w-full max-h-[360px] rounded-xl bg-black"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
