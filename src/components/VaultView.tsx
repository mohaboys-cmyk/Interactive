import { useEffect, useState } from 'react';
import { Cloud, Download, FileText, Image as ImageIcon, Mic, UploadCloud, ShieldCheck, Search } from 'lucide-react';
import { apiFetch, uploadFileSmart } from '../lib/api';
import callsMediaBannerImg from '../assets/images/banner_calls_media_1798880927090.jpg';
import { formatBytes, formatRelativeTime, type AttachmentMeta } from '../types';

type VaultFile = AttachmentMeta & { conversationTitle?: string };

export function VaultView({ onToast }: { onToast: (msg: string) => void }) {
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [filter, setFilter] = useState<'all' | 'image' | 'audio' | 'video' | 'file'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  const loadVault = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ files: VaultFile[]; totalBytes: number }>('/api/vault');
      setFiles(data.files);
      setTotalBytes(data.totalBytes);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load cloud vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadVault();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDirectUpload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024 * 1024) {
      onToast('Maximum file transfer size is 2 GB.');
      return;
    }
    setUploadPct(0);
    try {
      await uploadFileSmart(file, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        conversationId: 'vault',
        onProgress: (p) => setUploadPct(p),
      });
      onToast(`Saved "${file.name}" to your cloud vault.`);
      await loadVault();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadPct(null);
    }
  };

  const categoryOf = (mime: string): 'image' | 'audio' | 'video' | 'file' => {
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('video/')) return 'video';
    return 'file';
  };

  const filtered = files.filter((f) => {
    if (filter !== 'all' && categoryOf(f.mimeType) !== filter) return false;
    if (search.trim() && !f.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="flex-1 h-full overflow-y-auto chat-canvas-surface px-4 py-5 sm:px-8 lg:px-10 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6 animate-panel-in">
        {/* Elevated Graphic Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl bg-[#071923] border border-white/10 shadow-[var(--shadow-elevated)]">
          <img
            src={callsMediaBannerImg}
            alt="Sculptural emerald and cobalt glass acoustic wave fins"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061820]/90 via-[#061b26]/70 to-[#061820]/40" />
          <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-white">
                Cloud Media Vault
              </h1>
              <p className="mt-1.5 text-sm text-white/80 max-w-xl">
                Unlimited encrypted storage synced across phones, tablets, and computers · Up to 2 GB per file.
              </p>
            </div>

            <label className="min-h-[44px] px-5 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-95 transition-opacity whitespace-nowrap shrink-0">
              <UploadCloud className="w-4 h-4" />
              <span>{uploadPct !== null ? `Uploading ${uploadPct}%` : 'Upload File'}</span>
              <input
                type="file"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleDirectUpload(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl surface-card surface-lift">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Stored Media</span>
              <Cloud className="w-4 h-4 text-[var(--accent-blue)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {formatBytes(totalBytes)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">Unlimited cloud quota</p>
          </div>

          <div className="p-5 rounded-2xl surface-card surface-lift">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Total Files</span>
              <FileText className="w-4 h-4 text-[var(--accent-green)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {files.length}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">Available on all linked devices</p>
          </div>

          <div className="p-5 rounded-2xl surface-card surface-lift">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Max Transfer Size</span>
              <ShieldCheck className="w-4 h-4 text-[var(--accent-green)]" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              2.0 GB
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">Chunked resumable encryption</p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] overflow-x-auto">
            {([
              ['all', 'All'],
              ['image', 'Images'],
              ['video', 'Videos'],
              ['audio', 'Voice'],
              ['file', 'Documents'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter vault files…"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
            />
          </div>
        </div>

        {/* Files Grid */}
        {loading ? (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">Loading encrypted cloud vault…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] text-center px-6">
            <Cloud className="w-8 h-8 mx-auto text-[var(--text-muted)] mb-2" />
            <p className="text-sm font-medium text-[var(--text-primary)]">No files in this view yet</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Share photos, voice messages, or documents up to 2 GB in any chat or upload directly here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((file) => {
              const cat = categoryOf(file.mimeType);
              return (
                <div
                  key={file.id}
                  className="rounded-2xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col"
                >
                  {cat === 'image' ? (
                    <div className="h-40 bg-[var(--bg-surface-muted)] overflow-hidden">
                      <img
                        src={file.url}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : cat === 'video' ? (
                    <div className="h-40 bg-black overflow-hidden">
                      <video
                        src={file.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : cat === 'audio' ? (
                    <div className="h-28 px-4 bg-gradient-to-br from-[var(--accent-green-soft)] to-[var(--accent-blue-soft)] flex flex-col items-center justify-center gap-2">
                      <Mic className="w-6 h-6 text-[var(--accent-green)]" />
                      <audio src={file.url} controls preload="metadata" className="w-full h-8" />
                    </div>
                  ) : (
                    <div className="h-28 bg-gradient-to-br from-[var(--accent-green-soft)] to-[var(--accent-blue-soft)] flex items-center justify-center">
                      <FileText className="w-8 h-8 text-[var(--accent-blue)]" />
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate" title={file.name}>
                        {file.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap tabular-nums">
                        {cat === 'image' && <ImageIcon className="w-3 h-3" />}
                        <span>{formatBytes(file.size)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(file.uploadedAt)}</span>
                        {file.conversationTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[120px]">{file.conversationTitle}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <a
                      href={file.url}
                      download={file.name}
                      className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
