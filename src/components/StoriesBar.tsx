import { Plus } from 'lucide-react';
import { Avatar } from './Avatar';
import type { StoryGroup, UserProfile } from '../types';

export function StoriesBar({
  user,
  groups,
  onOpenComposer,
  onOpenGroup,
  compact = false,
}: {
  user: UserProfile;
  groups: StoryGroup[];
  onOpenComposer: () => void;
  onOpenGroup: (index: number) => void;
  compact?: boolean;
}) {
  const myGroupIdx = groups.findIndex((g) => g.isMine);
  const myGroup = myGroupIdx >= 0 ? groups[myGroupIdx] : null;
  const others = groups
    .map((g, idx) => ({ group: g, idx }))
    .filter((x) => !x.group.isMine);

  const ringSize = compact ? 52 : 66;

  return (
    <div className={`flex items-start gap-3 overflow-x-auto no-scrollbar ${compact ? 'px-3.5 py-2.5' : 'py-2'}`}>
      {/* Your Story (Instagram-style first ring with + badge) */}
      <div className="flex flex-col items-center gap-1.5 shrink-0 w-[64px] sm:w-[72px]">
        <div className="relative">
          <button
            type="button"
            onClick={() => (myGroup ? onOpenGroup(myGroupIdx) : onOpenComposer())}
            className="rounded-full p-[2.5px] cursor-pointer transition-transform active:scale-95"
            style={{
              background: myGroup
                ? 'linear-gradient(45deg, #10b981 0%, #06b6d4 50%, #2563eb 100%)'
                : 'transparent',
            }}
            aria-label={myGroup ? 'View your story' : 'Add to your story'}
          >
            <div className="rounded-full p-[2px] bg-[var(--bg-surface)]">
              <Avatar name={user.name} src={user.avatarUrl} size={ringSize} />
            </div>
          </button>
          <button
            type="button"
            onClick={onOpenComposer}
            aria-label="Post new 24h status"
            className="absolute bottom-0 right-0 w-6 h-6 rounded-full accent-gradient-bg text-white border-2 border-[var(--bg-surface)] flex items-center justify-center cursor-pointer shadow-sm hover:scale-105 transition-transform"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
          </button>
        </div>
        <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate w-full text-center">
          Your story
        </span>
      </div>

      {/* Other Users' Stories */}
      {others.map(({ group, idx }) => (
        <button
          key={group.userId}
          type="button"
          onClick={() => onOpenGroup(idx)}
          className="flex flex-col items-center gap-1.5 shrink-0 w-[64px] sm:w-[72px] cursor-pointer group"
        >
          <div
            className="rounded-full p-[2.5px] transition-transform group-active:scale-95"
            style={{
              background: group.hasUnviewed
                ? 'linear-gradient(45deg, #059669 0%, #06b6d4 45%, #2563eb 78%, #ec4899 100%)'
                : 'var(--border-strong)',
            }}
          >
            <div className="rounded-full p-[2px] bg-[var(--bg-surface)]">
              <Avatar name={group.userName} src={group.userAvatar} size={ringSize} />
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--text-primary)] truncate w-full text-center">
            {group.userName.split(' ')[0]}
          </span>
        </button>
      ))}
    </div>
  );
}
