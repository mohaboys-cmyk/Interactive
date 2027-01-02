import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  PhoneIncoming,
  ShieldCheck,
  Users,
  Volume2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import callBackdropDarkImg from '../assets/images/chat_canvas_dark_1798880925945.jpg';
import { formatDuration } from '../types';

export interface ActiveCallState {
  conversationId: string;
  title: string;
  avatarUrl?: string;
  callType: 'voice' | 'video' | 'screen';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'active';
  memberCount: number;
  targetUserId?: string;
  fromUserId?: string;
  fromUserName?: string;
  fromUserAvatar?: string;
}

export function CallModal({
  call,
  wsSend,
  onAcceptIncoming,
  onEnd,
  remoteSignal,
}: {
  call: ActiveCallState;
  wsSend: (event: string, payload: Record<string, unknown>) => void;
  onAcceptIncoming: () => void;
  onEnd: (durationSec: number) => void;
  remoteSignal: { event: string; payload: Record<string, unknown>; seq: number } | null;
}) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<{ sdp: RTCSessionDescriptionInit; fromUserId?: string } | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(call.callType === 'voice');
  const [sharingScreen, setSharingScreen] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Elapsed timer when call is active
  useEffect(() => {
    if (call.status !== 'active') return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [call.status]);

  const attachRemoteStream = () => {
    const stream = remoteStreamRef.current;
    if (!stream) return;
    if (remoteAudioRef.current && remoteAudioRef.current.srcObject !== stream) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== stream) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.play().catch(() => {});
    }
  };

  useEffect(() => {
    if (hasRemoteVideo) attachRemoteStream();
  }, [hasRemoteVideo]);

  const processOffer = async (
    pc: RTCPeerConnection,
    sdp: RTCSessionDescriptionInit,
    fromUserId?: string
  ) => {
    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    while (pendingIceRef.current.length > 0) {
      const ice = pendingIceRef.current.shift();
      if (ice) {
        await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
      }
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    wsSend('call:answer', {
      conversationId: call.conversationId,
      targetUserId: fromUserId || call.fromUserId || call.targetUserId,
      sdp: answer,
    });
  };

  const sendOffer = async (pc: RTCPeerConnection, targetUserId?: string) => {
    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: call.callType !== 'voice',
    });
    await pc.setLocalDescription(offer);
    wsSend('call:offer', {
      conversationId: call.conversationId,
      targetUserId: targetUserId || call.targetUserId || call.fromUserId,
      callType: call.callType,
      sdp: offer,
    });
  };

  // Setup local media + RTCPeerConnection when call becomes active or outgoing
  useEffect(() => {
    if (call.status === 'ringing' && call.direction === 'incoming') return;
    let cancelled = false;

    const initMediaAndPeer = async () => {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.callType !== 'voice' ? { facingMode: 'user' } : false,
        });
      } catch {
        // Fallback to audio-only when camera is unavailable on a video call
        if (call.callType !== 'voice') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setCamOff(true);
            setMediaNotice('Camera unavailable — continuing with voice audio.');
          } catch {
            setMediaNotice(
              'Camera or microphone permission was unavailable. Call room stays open with encrypted signaling.'
            );
          }
        } else {
          setMediaNotice(
            'Microphone permission was unavailable. Call room stays open with encrypted signaling.'
          );
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }

      if (stream) {
        localStreamRef.current = stream;
        if (localVideoRef.current && stream.getVideoTracks().length > 0) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
      }

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      });
      pcRef.current = pc;

      stream?.getTracks().forEach((track) => pc.addTrack(track, stream!));

      pc.ontrack = (ev) => {
        const incomingStream = ev.streams[0] || new MediaStream([ev.track]);
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = incomingStream;
        } else if (!remoteStreamRef.current.getTracks().some((t) => t.id === ev.track.id)) {
          remoteStreamRef.current.addTrack(ev.track);
        }
        const checkVideo = () => {
          const activeVideo =
            remoteStreamRef.current?.getVideoTracks().some((t) => t.readyState === 'live') || false;
          setHasRemoteVideo(activeVideo);
        };
        checkVideo();
        ev.track.onunmute = checkVideo;
        ev.track.onended = checkVideo;
        attachRemoteStream();
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          wsSend('call:ice', {
            conversationId: call.conversationId,
            targetUserId: call.fromUserId || call.targetUserId,
            candidate: ev.candidate,
          });
        }
      };

      try {
        // Flush any offer that arrived while ringing/waiting for mic permission
        if (pendingOfferRef.current) {
          const queued = pendingOfferRef.current;
          pendingOfferRef.current = null;
          await processOffer(pc, queued.sdp, queued.fromUserId);
        } else if (call.direction === 'outgoing') {
          await sendOffer(pc);
        }
      } catch (err) {
        console.error('Initial WebRTC negotiation error:', err);
      }

      if (call.callType === 'screen') {
        void toggleScreenShare();
      }
    };

    void initMediaAndPeer();

    return () => {
      cancelled = true;
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.status === 'ringing' && call.direction === 'incoming']);

  // Handle incoming WebRTC signaling messages (with buffering so nothing is dropped)
  useEffect(() => {
    if (!remoteSignal) return;
    const { event, payload } = remoteSignal;
    const pc = pcRef.current;

    const handle = async () => {
      try {
        if (event === 'call:offer' && payload.sdp) {
          const sdp = payload.sdp as RTCSessionDescriptionInit;
          const fromUserId = typeof payload.fromUserId === 'string' ? payload.fromUserId : undefined;
          if (!pc) {
            pendingOfferRef.current = { sdp, fromUserId };
            return;
          }
          await processOffer(pc, sdp, fromUserId);
        } else if (event === 'call:accept' && call.direction === 'outgoing' && pc) {
          // Re-send offer once callee explicitly accepts so handshake always completes
          const fromUserId = typeof payload.fromUserId === 'string' ? payload.fromUserId : undefined;
          if (pc.signalingState === 'stable' && !pc.currentRemoteDescription) {
            await sendOffer(pc, fromUserId);
          } else if (pc.signalingState === 'have-local-offer' && pc.localDescription) {
            wsSend('call:offer', {
              conversationId: call.conversationId,
              targetUserId: fromUserId || call.targetUserId,
              callType: call.callType,
              sdp: pc.localDescription,
            });
          }
        } else if (event === 'call:answer' && payload.sdp && pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
          while (pendingIceRef.current.length > 0) {
            const ice = pendingIceRef.current.shift();
            if (ice) {
              await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
            }
          }
        } else if (event === 'call:ice' && payload.candidate) {
          const candidate = payload.candidate as RTCIceCandidateInit;
          if (!pc || !pc.remoteDescription) {
            pendingIceRef.current.push(candidate);
            return;
          }
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch (err) {
        console.error('WebRTC signal error:', err);
      }
    };
    void handle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteSignal, call.conversationId, wsSend]);

  const toggleMute = () => {
    const stream = localStreamRef.current;
    const next = !muted;
    setMuted(next);
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = async () => {
    const stream = localStreamRef.current;
    const nextOff = !camOff;
    if (!nextOff && stream && stream.getVideoTracks().length === 0) {
      try {
        const vid = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        const track = vid.getVideoTracks()[0];
        stream.addTrack(track);
        const pc = pcRef.current;
        if (pc) {
          pc.addTrack(track, stream);
          await sendOffer(pc);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        setCamOff(false);
      } catch {
        setMediaNotice('Unable to access camera device.');
      }
      return;
    }
    setCamOff(nextOff);
    stream?.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
  };

  const toggleScreenShare = async () => {
    if (sharingScreen) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
      setSharingScreen(false);
      wsSend('call:screen-toggle', { conversationId: call.conversationId, sharing: false });
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = display;
      if (screenVideoRef.current) screenVideoRef.current.srcObject = display;
      setSharingScreen(true);
      const track = display.getVideoTracks()[0];
      if (pcRef.current && track) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(track);
        else {
          pcRef.current.addTrack(track, display);
          await sendOffer(pcRef.current);
        }
      }
      track.onended = () => {
        setSharingScreen(false);
        screenStreamRef.current = null;
        wsSend('call:screen-toggle', { conversationId: call.conversationId, sharing: false });
      };
      wsSend('call:screen-toggle', { conversationId: call.conversationId, sharing: true });
    } catch {
      setMediaNotice('Screen sharing permission was canceled or unsupported in this browser.');
    }
  };

  const isIncomingRinging = call.direction === 'incoming' && call.status === 'ringing';

  return (
    <div
      role="dialog"
      aria-label={`${call.callType} call with ${call.title}`}
      className="fixed inset-0 z-50 bg-[#051016] text-white flex flex-col justify-between p-5 sm:p-8 overflow-hidden"
    >
      <img
        src={callBackdropDarkImg}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-70 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#041016]/70 via-[#05131b]/55 to-[#041016]/85 pointer-events-none" />
      {/* Permanently mounted remote audio element for reliable cross-browser voice/video sound */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">End-to-end encrypted</span>
          </div>
          {call.memberCount > 2 && (
            <div className="hidden sm:inline-flex items-center gap-1.5 text-xs text-white/70">
              <span aria-hidden="true">·</span>
              <Users className="w-3.5 h-3.5" />
              <span>{call.memberCount} members</span>
            </div>
          )}
        </div>
        <div className="font-mono text-sm tabular-nums text-white/85 whitespace-nowrap">
          {call.status === 'active' ? formatDuration(elapsedSec) : isIncomingRinging ? 'Incoming call' : 'Connecting…'}
        </div>
      </div>

      {/* Main Stage */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center my-6 min-h-0">
        {sharingScreen ? (
          <div className="w-full max-w-4xl h-full max-h-[62vh] rounded-2xl overflow-hidden border border-white/15 bg-black relative">
            <video ref={screenVideoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
            <div className="absolute top-3 left-3 px-3 py-1 rounded-lg bg-black/70 text-xs font-medium text-emerald-300 flex items-center gap-1.5">
              <MonitorUp className="w-3.5 h-3.5" />
              <span>Sharing your screen</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center w-full max-w-3xl">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full max-h-[55vh] rounded-2xl border border-white/15 bg-black object-cover mb-4 ${
                hasRemoteVideo ? 'block' : 'hidden'
              }`}
            />
            {!hasRemoteVideo && (
              <div className="relative">
                <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-emerald-500/25 to-sky-500/25 blur-xl" />
                <Avatar
                  name={call.fromUserName || call.title}
                  src={call.fromUserAvatar || call.avatarUrl}
                  size={112}
                  className="relative ring-2 ring-white/25"
                />
              </div>
            )}
            <h2 className="mt-4 font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em]">
              {call.fromUserName || call.title}
            </h2>
            <p className="mt-1.5 text-sm text-white/70">
              {isIncomingRinging
                ? `Incoming encrypted ${call.callType} call`
                : call.status === 'active'
                ? `Connected over internet · ${call.callType === 'voice' ? 'HD Audio' : call.callType === 'screen' ? 'Screen Collaboration' : 'HD Video'}`
                : 'Calling over encrypted internet relay…'}
            </p>
            {call.status === 'active' && !muted && (
              <div className="mt-5 flex items-center gap-1 h-5" aria-hidden="true">
                {[12, 20, 14, 24, 16, 22, 10].map((h, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-gradient-to-t from-emerald-400 to-sky-400 animate-pulse"
                    style={{ height: `${h}px`, animationDelay: `${i * 90}ms` }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Self Video PiP */}
        {!camOff && call.callType !== 'voice' && (
          <div className="absolute bottom-2 right-2 w-28 sm:w-44 aspect-video rounded-xl overflow-hidden border border-white/25 bg-[#0a1820] shadow-lg">
            <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
          </div>
        )}

        {mediaNotice && (
          <div className="mt-4 max-w-md text-center text-xs text-amber-200/90 bg-amber-950/50 border border-amber-500/30 rounded-xl px-3.5 py-2">
            {mediaNotice}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 flex flex-col items-center gap-3 pb-safe">
        {isIncomingRinging ? (
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => onEnd(0)}
              aria-label="Decline call"
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAcceptIncoming}
              aria-label="Accept call"
              className="w-16 h-16 rounded-full accent-gradient-bg hover:opacity-95 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer"
            >
              <PhoneIncoming className="w-6 h-6" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center flex-wrap gap-3 sm:gap-4 px-4 py-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`min-w-[48px] h-12 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span className="hidden sm:inline">{muted ? 'Unmute' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
              className={`min-w-[48px] h-12 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                camOff ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              <span className="hidden sm:inline">{camOff ? 'Start video' : 'Camera'}</span>
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              aria-label={sharingScreen ? 'Stop screen sharing' : 'Share screen'}
              className={`min-w-[48px] h-12 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                sharingScreen ? 'bg-emerald-500 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {sharingScreen ? <MonitorOff className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
              <span className="hidden sm:inline">{sharingScreen ? 'Stop share' : 'Share screen'}</span>
            </button>

            <button
              type="button"
              aria-label="Speaker active"
              onClick={() => {}}
              className="min-w-[48px] h-12 px-3 rounded-xl bg-white/15 text-white/85 flex items-center justify-center gap-1.5 text-xs font-medium"
            >
              <Volume2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => onEnd(elapsedSec)}
              aria-label="End call"
              className="min-w-[56px] h-12 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-1.5 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
              <span>End</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
