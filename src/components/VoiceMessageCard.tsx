import { useEffect, useRef, useState } from 'react';
import { Play, Pause, FileText, Loader2 } from 'lucide-react';
import type { AttachmentMeta } from '../types';
import { formatDuration } from '../types';

const DEFAULT_WAVEFORM = [28, 46, 72, 42, 85, 62, 34, 90, 56, 48, 76, 38, 65, 82, 44, 58, 32, 70, 50, 36, 62, 40, 26];

export function VoiceMessageCard({
  attachment,
  isMine,
  transcript,
  onTranscribe,
  transcribing,
}: {
  attachment: AttachmentMeta;
  isMine: boolean;
  transcript?: string;
  onTranscribe: () => void;
  transcribing: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(attachment.durationSec || 0);

  const bars = attachment.waveform && attachment.waveform.length > 0 ? attachment.waveform : DEFAULT_WAVEFORM;

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => {
      setCurrentTime(el.currentTime);
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 1;
      setProgress(Math.min(1, el.currentTime / d));
    };
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnded);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnded);
    };
  }, [duration]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  return (
    <div className="w-[250px] sm:w-[278px] space-y-2">
      <audio ref={audioRef} src={attachment.url} preload="metadata" />
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause voice message' : 'Play voice message'}
          className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-transform active:scale-95 cursor-pointer ${
            isMine
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'accent-gradient-bg text-white hover:opacity-95'
          }`}
        >
          {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-[3px] h-7" aria-hidden="true">
            {bars.slice(0, 24).map((h, i) => {
              const filled = i / Math.min(bars.length, 24) <= progress;
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-full transition-colors ${
                    isMine
                      ? filled
                        ? 'bg-white'
                        : 'bg-white/40'
                      : filled
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-strong)]'
                  }`}
                  style={{ height: `${Math.max(20, Math.min(100, h))}%` }}
                />
              );
            })}
          </div>
          <div
            className={`flex items-center justify-between text-[11px] font-mono tabular-nums mt-1 ${
              isMine ? 'text-white/80' : 'text-[var(--text-muted)]'
            }`}
          >
            <span>{formatDuration(playing ? currentTime : duration)}</span>
            <button
              type="button"
              disabled={transcribing}
              onClick={onTranscribe}
              className={`inline-flex items-center gap-1 font-sans text-[11px] font-medium hover:underline cursor-pointer disabled:opacity-60 ${
                isMine ? 'text-white' : 'text-[var(--accent-blue)]'
              }`}
            >
              {transcribing ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Transcribing…</span>
                </>
              ) : (
                <>
                  <FileText className="w-3 h-3" />
                  <span>{transcript ? 'Re-transcribe' : 'Transcribe'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {transcript && (
        <div
          className={`pt-2 border-t text-[12.5px] leading-relaxed ${
            isMine ? 'border-white/20 text-white/95' : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
          }`}
        >
          <span className={`text-[11px] font-medium block mb-0.5 ${isMine ? 'text-white/70' : 'text-[var(--text-muted)]'}`}>
            Transcript
          </span>
          {transcript}
        </div>
      )}
    </div>
  );
}
