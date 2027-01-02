import { useEffect, useRef, useState } from 'react';
import { X, Camera, Video, RefreshCw, Check, RotateCcw, Upload, Square } from 'lucide-react';
import { formatDuration } from '../types';

export interface CameraCaptureResult {
  blob: Blob;
  name: string;
  mimeType: string;
  kind: 'image' | 'video';
  caption?: string;
  durationSec?: number;
}

export function CameraModal({
  initialMode = 'photo',
  allowVideo = true,
  allowCaption = true,
  onCapture,
  onClose,
}: {
  initialMode?: 'photo' | 'video';
  allowVideo?: boolean;
  allowCaption?: boolean;
  onCapture: (result: CameraCaptureResult) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<'photo' | 'video'>(allowVideo ? initialMode : 'photo');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');

  const [preview, setPreview] = useState<{
    url: string;
    blob: Blob;
    kind: 'image' | 'video';
    mimeType: string;
    name: string;
    durationSec?: number;
  } | null>(null);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    setCameraError(null);

    const startCamera = async () => {
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: mode === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setCameraError(
          'Camera permission was unavailable. Use the upload button below to take a photo or pick a video from your device.'
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode, mode, preview]);

  // Revoke object URL on cleanup
  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const snapPhoto = () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setPreview({
          url,
          blob,
          kind: 'image',
          mimeType: 'image/jpeg',
          name: `photo-${Date.now()}.jpg`,
        });
      },
      'image/jpeg',
      0.9
    );
  };

  const toggleRecordVideo = () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    const stream = streamRef.current;
    if (!stream) return;
    try {
      const candidates = [
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const supportedMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? candidates.find((m) => MediaRecorder.isTypeSupported(m))
          : undefined;
      const mr = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      const started = Date.now();
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const mime = (mr.mimeType || supportedMime || 'video/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size === 0) {
          setCameraError('Recorded video was empty. Please try again.');
          return;
        }
        const url = URL.createObjectURL(blob);
        const dur = Math.max(1, Math.round((Date.now() - started) / 1000));
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        setRecordSec(0);
        setPreview({
          url,
          blob,
          kind: 'video',
          mimeType: mime,
          name: `video-${Date.now()}.${ext}`,
          durationSec: dur,
        });
      };
      mediaRecorderRef.current = mr;
      mr.start(250);
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      setCameraError('Video recording is not supported in this browser. Use Upload below to send a video.');
    }
  };

  const handleFallbackFile = (file: File) => {
    const kind = file.type.startsWith('video/') ? 'video' : 'image';
    const url = URL.createObjectURL(file);
    setPreview({
      url,
      blob: file,
      kind,
      mimeType: file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
      name: file.name,
    });
  };

  return (
    <div
      role="dialog"
      aria-label="Camera capture"
      className="fixed inset-0 z-[65] bg-black text-white flex flex-col justify-between"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent z-10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {recording ? (
          <div className="px-3 py-1 rounded-full bg-rose-600/90 text-xs font-mono tabular-nums flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span>{formatDuration(recordSec)}</span>
          </div>
        ) : (
          <span className="text-xs font-medium text-white/85">
            {preview ? (preview.kind === 'video' ? 'Video preview' : 'Photo preview') : mode === 'video' ? 'Video camera' : 'Photo camera'}
          </span>
        )}

        {!preview ? (
          <button
            type="button"
            onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
            aria-label="Switch camera"
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-10" />
        )}
      </div>

      {/* Center Viewfinder / Preview */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#060b0f]">
        {preview ? (
          preview.kind === 'video' ? (
            <video src={preview.url} controls autoPlay playsInline className="w-full h-full object-contain" />
          ) : (
            <img src={preview.url} alt="Captured preview" className="w-full h-full object-contain" />
          )
        ) : cameraError ? (
          <div className="max-w-xs text-center px-6 space-y-4">
            <Camera className="w-10 h-10 mx-auto text-white/50" />
            <p className="text-sm text-white/80 leading-relaxed">{cameraError}</p>
            <label className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl accent-gradient-bg text-white text-sm font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Open device camera / gallery</span>
              <input
                type="file"
                accept={allowVideo ? 'image/*,video/*' : 'image/*'}
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFallbackFile(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />
        )}
      </div>

      {/* Bottom Shutter / Confirmation Bar */}
      <div className="px-5 pt-4 pb-7 bg-gradient-to-t from-black/90 via-black/65 to-transparent space-y-4 z-10">
        {preview ? (
          <div className="max-w-md mx-auto space-y-3">
            {allowCaption && (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a caption…"
                className="w-full h-11 px-4 rounded-xl bg-white/15 border border-white/20 text-sm text-white placeholder:text-white/60 focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="flex-1 h-12 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onCapture({
                    blob: preview.blob,
                    name: preview.name,
                    mimeType: preview.mimeType,
                    kind: preview.kind,
                    caption: caption.trim() || undefined,
                    durationSec: preview.durationSec,
                  })
                }
                className="flex-1 h-12 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Use {preview.kind === 'video' ? 'video' : 'photo'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            {allowVideo && (
              <div className="inline-flex p-1 rounded-full bg-white/15">
                <button
                  type="button"
                  disabled={recording}
                  onClick={() => setMode('photo')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'photo' ? 'bg-white text-slate-900' : 'text-white/80'
                  }`}
                >
                  Photo
                </button>
                <button
                  type="button"
                  disabled={recording}
                  onClick={() => setMode('video')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'video' ? 'bg-white text-slate-900' : 'text-white/80'
                  }`}
                >
                  Video
                </button>
              </div>
            )}

            <div className="w-full max-w-xs flex items-center justify-between">
              <label
                aria-label="Pick from gallery"
                className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <Upload className="w-5 h-5" />
                <input
                  type="file"
                  accept={allowVideo ? 'image/*,video/*' : 'image/*'}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFallbackFile(f);
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                disabled={Boolean(cameraError)}
                onClick={mode === 'photo' ? snapPhoto : toggleRecordVideo}
                aria-label={mode === 'photo' ? 'Take photo' : recording ? 'Stop recording' : 'Start recording video'}
                className={`w-[72px] h-[72px] rounded-full border-4 border-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer disabled:opacity-40 ${
                  recording ? 'bg-rose-600' : mode === 'video' ? 'bg-rose-500' : 'bg-white/25'
                }`}
              >
                {recording ? (
                  <Square className="w-6 h-6 fill-white text-white" />
                ) : mode === 'video' ? (
                  <Video className="w-6 h-6 text-white" />
                ) : (
                  <span className="w-12 h-12 rounded-full bg-white" />
                )}
              </button>

              <div className="w-12" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
