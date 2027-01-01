import { useState } from 'react';
import { X, Type, Camera, Upload, Send, Loader2 } from 'lucide-react';
import { STORY_GRADIENTS } from '../types';
import { apiFetch, uploadFileSmart } from '../lib/api';
import { CameraModal, type CameraCaptureResult } from './CameraModal';

export function StoryComposerModal({
  onCreated,
  onClose,
  onToast,
}: {
  onCreated: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<'text' | 'media'>('text');
  const [text, setText] = useState('');
  const [gradient, setGradient] = useState<string>(STORY_GRADIENTS[0].css);
  const [fontStyle, setFontStyle] = useState<'sans' | 'display' | 'mono'>('display');
  const [openCamera, setOpenCamera] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{
    blob: Blob;
    url: string;
    name: string;
    mimeType: string;
    kind: 'image' | 'video';
    durationSec?: number;
  } | null>(null);
  const [caption, setCaption] = useState('');
  const [posting, setPosting] = useState(false);

  const handleCameraCapture = (res: CameraCaptureResult) => {
    setOpenCamera(false);
    setTab('media');
    setCaption(res.caption || '');
    setPendingMedia({
      blob: res.blob,
      url: URL.createObjectURL(res.blob),
      name: res.name,
      mimeType: res.mimeType,
      kind: res.kind,
      durationSec: res.durationSec,
    });
  };

  const handleFileSelect = (file: File) => {
    const kind = file.type.startsWith('video/') ? 'video' : 'image';
    setTab('media');
    setPendingMedia({
      blob: file,
      url: URL.createObjectURL(file),
      name: file.name,
      mimeType: file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
      kind,
    });
  };

  const handlePost = async () => {
    if (tab === 'text' && !text.trim()) {
      onToast('Write a message for your 24-hour status.');
      return;
    }
    if (tab === 'media' && !pendingMedia) {
      onToast('Snap or pick a photo or video first.');
      return;
    }
    setPosting(true);
    try {
      if (tab === 'text') {
        await apiFetch('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            type: 'text',
            text: text.trim(),
            bgGradient: gradient,
            fontStyle,
          }),
        });
      } else if (pendingMedia) {
        const att = await uploadFileSmart(pendingMedia.blob, {
          name: pendingMedia.name,
          mimeType: pendingMedia.mimeType,
          conversationId: 'stories',
          durationSec: pendingMedia.durationSec,
        });
        await apiFetch('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            type: pendingMedia.kind,
            mediaUrl: att.url,
            mimeType: att.mimeType,
            text: caption.trim() || undefined,
            durationSec: pendingMedia.durationSec,
          }),
        });
      }
      onToast('Posted your 24-hour status!');
      onCreated();
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to post status.');
    } finally {
      setPosting(false);
    }
  };

  if (openCamera) {
    return (
      <CameraModal
        initialMode="photo"
        allowVideo
        allowCaption
        onCapture={handleCameraCapture}
        onClose={() => setOpenCamera(false)}
      />
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Create 24-hour status"
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Post 24-Hour Status</h3>
            <p className="text-[11px] text-[var(--text-muted)]">Visible to contacts for 24 hours</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status composer"
            className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center cursor-pointer text-[var(--text-secondary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-surface-muted)]">
            <button
              type="button"
              onClick={() => setTab('text')}
              className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'text' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Text Status</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('media')}
              className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'media' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Photo / Video</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'text' ? (
            <>
              <div
                className="w-full h-[260px] rounded-2xl p-6 flex items-center justify-center text-center shadow-inner"
                style={{ background: gradient }}
              >
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={320}
                  placeholder="Type a status update…"
                  className={`w-full h-full bg-transparent text-white placeholder:text-white/65 text-center resize-none focus:outline-none text-xl leading-snug flex items-center ${
                    fontStyle === 'display'
                      ? 'font-display font-bold'
                      : fontStyle === 'mono'
                      ? 'font-mono font-medium'
                      : 'font-sans font-semibold'
                  }`}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {STORY_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGradient(g.css)}
                      aria-label={g.label}
                      className={`w-8 h-8 rounded-full shrink-0 cursor-pointer ring-2 transition-transform ${
                        gradient === g.css ? 'ring-[var(--text-primary)] scale-110' : 'ring-transparent'
                      }`}
                      style={{ background: g.css }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFontStyle((f) => (f === 'display' ? 'sans' : f === 'sans' ? 'mono' : 'display'))
                  }
                  className="px-3 h-8 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  Font: {fontStyle}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {pendingMedia ? (
                <div className="relative h-[280px] rounded-2xl overflow-hidden bg-black">
                  {pendingMedia.kind === 'video' ? (
                    <video src={pendingMedia.url} controls playsInline className="w-full h-full object-contain" />
                  ) : (
                    <img src={pendingMedia.url} alt="Status preview" className="w-full h-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingMedia(null)}
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove media"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setOpenCamera(true)}
                    className="h-44 rounded-2xl border border-dashed border-[var(--accent-blue)] bg-[var(--accent-blue-soft)] flex flex-col items-center justify-center gap-2 text-sm font-semibold text-[var(--text-primary)] cursor-pointer hover:opacity-90"
                  >
                    <Camera className="w-7 h-7 text-[var(--accent-blue)]" />
                    <span>Snap / Record</span>
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">Phone camera</span>
                  </button>
                  <label className="h-44 rounded-2xl border border-dashed border-[var(--accent-green)] bg-[var(--accent-green-soft)] flex flex-col items-center justify-center gap-2 text-sm font-semibold text-[var(--text-primary)] cursor-pointer hover:opacity-90">
                    <Upload className="w-7 h-7 text-[var(--accent-green)]" />
                    <span>Upload Media</span>
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">Photo or video</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileSelect(f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
              )}
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a caption to your story…"
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
              />
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            disabled={posting}
            onClick={() => void handlePost()}
            className="w-full h-12 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{posting ? 'Publishing status…' : 'Share to Story (24h)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
