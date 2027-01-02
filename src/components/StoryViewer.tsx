import { useEffect, useRef, useState } from 'react';
import { X, Heart, Send, Trash2, Eye, Pause, Play, Volume2, VolumeX, ChevronLeft, ChevronRight } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTime, type StoryGroup } from '../types';

export function StoryViewer({
  groups,
  initialGroupIndex,
  currentUserId,
  onClose,
  onMarkViewed,
  onToggleLike,
  onReply,
  onDeleteStory,
  onViewProfile,
}: {
  groups: StoryGroup[];
  initialGroupIndex: number;
  currentUserId: string;
  onClose: () => void;
  onMarkViewed: (storyId: string) => void;
  onToggleLike: (storyId: string) => void;
  onReply: (userId: string, userName: string, text: string) => void;
  onDeleteStory: (storyId: string) => void;
  onViewProfile?: (userId: string, userName: string, userAvatar?: string) => void;
}) {
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [itemIdx, setItemIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [replyText, setReplyText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progressRef = useRef(0);

  const group = groups[groupIdx];
  const item = group?.items[itemIdx];

  useEffect(() => {
    if (!item) {
      onClose();
      return;
    }
    onMarkViewed(item.id);
    progressRef.current = 0;
    setProgress(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupIdx, itemIdx, item?.id]);

  // Auto-advance timer for photo & text stories (5.5s each)
  useEffect(() => {
    if (!item || paused || item.type === 'video') return;
    const stepMs = 50;
    const totalMs = 5500;
    const t = window.setInterval(() => {
      const next = progressRef.current + (stepMs / totalMs) * 100;
      if (next >= 100) {
        window.clearInterval(t);
        progressRef.current = 0;
        setProgress(100);
        advance();
      } else {
        progressRef.current = next;
        setProgress(next);
      }
    }, stepMs);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, paused, groupIdx, itemIdx]);

  if (!group || !item) return null;

  const advance = () => {
    if (itemIdx + 1 < group.items.length) {
      setItemIdx(itemIdx + 1);
      setProgress(0);
    } else if (groupIdx + 1 < groups.length) {
      setGroupIdx(groupIdx + 1);
      setItemIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  };

  const goBack = () => {
    if (itemIdx > 0) {
      setItemIdx(itemIdx - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx(groupIdx - 1);
      setItemIdx(Math.max(0, prevGroup.items.length - 1));
      setProgress(0);
    }
  };

  const isLiked = item.likes.includes(currentUserId);
  const hoursLeft = Math.max(1, Math.round((item.expiresAt - Date.now()) / 3_600_000));

  const submitReply = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean) return;
    onReply(group.userId, group.userName, `Replied to your story: "${clean}"`);
    setReplyText('');
  };

  const fontClass =
    item.fontStyle === 'display'
      ? 'font-display font-bold'
      : item.fontStyle === 'mono'
      ? 'font-mono font-medium'
      : 'font-sans font-semibold';

  return (
    <div
      role="dialog"
      aria-label={`${group.userName}'s story`}
      className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center sm:p-4"
    >
      {/* Desktop prev/next arrows */}
      <button
        type="button"
        onClick={goBack}
        aria-label="Previous story"
        className="hidden sm:flex w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center mr-4 cursor-pointer"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Instagram 9:16 Story Frame */}
      <div className="relative w-full h-full sm:w-[410px] sm:h-[730px] sm:max-h-[92vh] sm:rounded-3xl overflow-hidden bg-[#0a1419] flex flex-col justify-between shadow-2xl">
        {/* Background Media */}
        {item.type === 'text' ? (
          <div
            className="absolute inset-0 flex items-center justify-center p-8 text-center"
            style={{ background: item.bgGradient || 'linear-gradient(155deg, #047857 0%, #0d9488 48%, #0369a1 100%)' }}
          >
            <p className={`text-white text-2xl sm:text-[26px] leading-snug drop-shadow-sm break-words ${fontClass}`}>
              {item.text}
            </p>
          </div>
        ) : item.type === 'video' ? (
          <video
            ref={videoRef}
            src={item.mediaUrl}
            autoPlay
            playsInline
            muted={muted}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) setProgress((el.currentTime / el.duration) * 100);
            }}
            onEnded={advance}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <img
            src={item.mediaUrl}
            alt={item.text || `${group.userName}'s status`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* Top & Bottom Scrims */}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />

        {/* Tap Zones (Left back / Right next) */}
        <button
          type="button"
          aria-label="Previous"
          onClick={goBack}
          className="absolute inset-y-20 left-0 w-1/3 z-10 cursor-pointer"
        />
        <button
          type="button"
          aria-label="Next"
          onClick={advance}
          className="absolute inset-y-20 right-0 w-2/3 z-10 cursor-pointer"
        />

        {/* Top Segmented Progress Bars & Author Header */}
        <div className="relative z-20 p-3.5 space-y-3">
          <div className="flex gap-1">
            {group.items.map((st, idx) => (
              <div key={st.id} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
                <div
                  className="h-full bg-white rounded-full transition-all duration-75"
                  style={{
                    width: idx < itemIdx ? '100%' : idx === itemIdx ? `${progress}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 text-white">
            <button
              type="button"
              onClick={() => {
                if (onViewProfile) {
                  onClose();
                  onViewProfile(group.userId, group.userName, group.userAvatar);
                }
              }}
              className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity cursor-pointer"
            >
              <Avatar name={group.userName} src={group.userAvatar} size={36} className="ring-1 ring-white/50" />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate drop-shadow-xs">{group.userName}</p>
                <p className="text-[11px] text-white/80 font-mono">
                  {formatRelativeTime(item.createdAt)} · {hoursLeft}h left
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {item.type === 'video' && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="w-9 h-9 rounded-full hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !paused;
                  setPaused(next);
                  if (videoRef.current) {
                    if (next) videoRef.current.pause();
                    else void videoRef.current.play();
                  }
                }}
                aria-label={paused ? 'Play' : 'Pause'}
                className="w-9 h-9 rounded-full hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4 fill-current" />}
              </button>
              {group.isMine && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteStory(item.id);
                    onClose();
                  }}
                  aria-label="Delete status"
                  className="w-9 h-9 rounded-full hover:bg-rose-500/40 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close story"
                className="w-9 h-9 rounded-full hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Caption, Views, Reply & Heart */}
        <div className="relative z-20 p-4 space-y-3">
          {item.type !== 'text' && item.text && (
            <p className="text-sm text-white text-center drop-shadow px-2 leading-relaxed">{item.text}</p>
          )}

          {group.isMine ? (
            <div className="flex items-center justify-center gap-4 text-xs text-white/90 pb-1">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-4 h-4" />
                <span className="tabular-nums">{item.viewedBy.length} viewed</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                <span className="tabular-nums">{item.likes.length} likes</span>
              </span>
            </div>
          ) : (
            <form onSubmit={submitReply} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${group.userName.split(' ')[0]}…`}
                className="flex-1 h-11 px-4 rounded-full bg-white/15 backdrop-blur-md border border-white/30 text-sm text-white placeholder:text-white/75 focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              />
              <button
                type="button"
                onClick={() => onToggleLike(item.id)}
                aria-label={isLiked ? 'Unlike story' : 'Like story'}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Heart className={`w-5 h-5 ${isLiked ? 'fill-rose-500 text-rose-500' : 'text-white'}`} />
              </button>
              {replyText.trim() && (
                <button
                  type="submit"
                  aria-label="Send reply"
                  className="w-11 h-11 rounded-full accent-gradient-bg text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={advance}
        aria-label="Next story"
        className="hidden sm:flex w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center ml-4 cursor-pointer"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
