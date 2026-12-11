import React, { useEffect, useRef, useState } from 'react';
import { Phone, PhoneIncoming, PhoneOff, Video, X } from 'lucide-react';
import { resolveWsUrl } from '../lib/apiBase';
import { buildAuthHeaders, getSpaceToken } from '../lib/authHeaders';
import { startIncomingRingtone } from '../lib/teamsRtc';
import { ProfileAvatar } from './ui/MediaAvatar';
import type { AuthSessionSummary } from './LoginScreen';
import type { TeamsIncomingCallNotification, TeamsMeetingMode } from '../types';

interface Props {
  session: AuthSessionSummary;
  enabled: boolean;
  onAcceptCall: (req: { meetingId: string; conversationId: string; mode: TeamsMeetingMode }) => void;
}

export const TeamsIncomingCallBanner: React.FC<Props> = ({ session, enabled, onAcceptCall }) => {
  const [incomingCall, setIncomingCall] = useState<TeamsIncomingCallNotification | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled) {
      setIncomingCall(null);
      return;
    }
    if (session.space === 'superadmin' || session.space === 'client') return;
    if (session.space === 'accounting' && session.role === 'READ_ONLY') return;

    let closedByUnmount = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const token = getSpaceToken(session.space) || '';
      const url = resolveWsUrl(
        `/ws/teams?token=${encodeURIComponent(token)}&space=${encodeURIComponent(session.space)}`,
      );
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string; payload?: any };
          const p = msg.payload || {};
          if (msg.type === 'call:incoming' && p.meetingId && p.callerUserId !== session.userId) {
            setIncomingCall(p as TeamsIncomingCallNotification);
          } else if (msg.type === 'meeting:updated' && p.meeting?.status === 'TERMINEE') {
            setIncomingCall((prev) => (prev?.meetingId === p.meeting.id ? null : prev));
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [enabled, session.role, session.space, session.userId]);

  useEffect(() => {
    if (!incomingCall) return;
    const stopRing = startIncomingRingtone();
    return () => stopRing();
  }, [incomingCall]);

  if (!enabled || !incomingCall) return null;

  const handleDecline = () => {
    const target = incomingCall;
    setIncomingCall(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'call:decline', payload: { meetingId: target.meetingId } }),
      );
    }
    void fetch(`/api/teams/meetings/${target.meetingId}/state`, {
      method: 'PATCH',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ action: 'DECLINE' }),
    }).catch(() => {});
  };

  const handleAccept = (mode: TeamsMeetingMode) => {
    const target = incomingCall;
    setIncomingCall(null);
    onAcceptCall({
      meetingId: target.meetingId,
      conversationId: target.conversationId,
      mode,
    });
  };

  return (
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
          onClick={handleDecline}
          className="text-slate-400 hover:text-white p-1"
          title="Ignorer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleAccept('VIDEO')}
          className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Video className="w-3.5 h-3.5" />
          Vidéo
        </button>
        <button
          type="button"
          onClick={() => handleAccept('AUDIO')}
          className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Phone className="w-3.5 h-3.5 text-emerald-400" />
          Audio
        </button>
        <button
          type="button"
          onClick={handleDecline}
          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          Refuser
        </button>
      </div>
    </div>
  );
};
