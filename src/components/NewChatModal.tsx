import { useState } from 'react';
import { X, Users, UserPlus, Check, Search, UserRound } from 'lucide-react';
import { Avatar } from './Avatar';
import { DISAPPEARING_OPTIONS, formatFriendDisplayName, friendTitleLabel, type DisappearingOption, type UserProfile } from '../types';

export function NewChatModal({
  contacts,
  initialTab = 'direct',
  initialSelectedIds = [],
  onClose,
  onCreateDirect,
  onCreateGroup,
  onViewProfile,
}: {
  contacts: UserProfile[];
  initialTab?: 'direct' | 'group';
  initialSelectedIds?: string[];
  onClose: () => void;
  onCreateDirect: (contact: UserProfile) => void;
  onCreateGroup: (payload: {
    title: string;
    description: string;
    memberIds: string[];
    disappearing: DisappearingOption;
  }) => void;
  onViewProfile?: (contact: UserProfile) => void;
}) {
  const [tab, setTab] = useState<'direct' | 'group'>(initialTab);
  const [search, setSearch] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const [disappearing, setDisappearing] = useState<DisappearingOption>('off');

  const filtered = contacts.filter(
    (c) =>
      !search.trim() ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.toLowerCase().includes(search.toLowerCase())
  );

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 499) return prev; // Max 500 members total including creator
      return [...prev, id];
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        role="dialog"
        aria-label="Start new chat or interaction"
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-3 sm:hidden" />

        <div className="px-5 py-4 flex items-center justify-between border-b border-[var(--border-hairline)]">
          <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">New Conversation</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setTab('direct')}
              className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'direct'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Direct Message</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('group')}
              className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'group'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Interactions (2–500)</span>
            </button>
          </div>

          {tab === 'group' && (
            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Interaction name (e.g., Team Sync)"
                className="w-full h-10 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Purpose or description (optional)"
                  className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
                />
                <select
                  aria-label="Self-deleting timer"
                  value={disappearing}
                  onChange={(e) => setDisappearing(e.target.value as DisappearingOption)}
                  className="h-10 px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  {DISAPPEARING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Timer: {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="relative mt-4">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your friends by name, email, or phone…"
              className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1 min-h-[180px]">
          {filtered.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] text-center py-8 px-4">
              {contacts.length === 0
                ? 'No friends added yet. Add a friend by phone number or email in Contacts & Friends to start chatting.'
                : 'No matching friends found.'}
            </p>
          ) : (
            filtered.map((contact) => {
              const selected = selectedIds.includes(contact.id);
              const title = friendTitleLabel(contact.gender);
              const displayName = formatFriendDisplayName(contact.name, contact.gender);
              return (
                <div
                  key={contact.id}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center gap-3 transition-colors"
                >
                  {onViewProfile ? (
                    <button
                      type="button"
                      onClick={() => onViewProfile(contact)}
                      aria-label={`View ${displayName}'s profile`}
                      className="rounded-full shrink-0 hover:opacity-85 transition-opacity cursor-pointer"
                    >
                      <Avatar name={contact.name} src={contact.avatarUrl} size={40} online={contact.online} />
                    </button>
                  ) : (
                    <Avatar name={contact.name} src={contact.avatarUrl} size={40} online={contact.online} />
                  )}
                  <button
                    type="button"
                    onClick={() => (tab === 'direct' ? onCreateDirect(contact) : toggleMember(contact.id))}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {displayName}
                      {title && (
                        <span
                          className={`ml-1.5 text-[10.5px] font-semibold ${
                            title === 'Sister' ? 'text-[var(--accent-green)]' : 'text-[var(--accent-blue)]'
                          }`}
                        >
                          · {title}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {[contact.phone, contact.email].filter(Boolean).join(' · ')}
                    </p>
                  </button>
                  {onViewProfile && tab === 'direct' && (
                    <button
                      type="button"
                      onClick={() => onViewProfile(contact)}
                      aria-label={`View profile for ${displayName}`}
                      title="View profile"
                      className="w-8 h-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <UserRound className="w-4 h-4" />
                    </button>
                  )}
                  {tab === 'group' && (
                    <button
                      type="button"
                      onClick={() => toggleMember(contact.id)}
                      aria-label={selected ? `Remove ${displayName}` : `Select ${displayName}`}
                      className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        selected
                          ? 'accent-gradient-bg border-transparent text-white'
                          : 'border-[var(--border-strong)] bg-transparent'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {tab === 'group' && (
          <div className="p-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-xs text-[var(--text-muted)] tabular-nums">
                {selectedIds.length + 1} / 500 members
              </span>
              {selectedIds.length < 1 && (
                <span className="block text-[11px] text-amber-600 dark:text-amber-400">
                  Select at least 1 more member (min 2 total)
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!groupTitle.trim() || selectedIds.length < 1}
              onClick={() =>
                onCreateGroup({
                  title: groupTitle.trim(),
                  description: groupDesc.trim(),
                  memberIds: selectedIds,
                  disappearing,
                })
              }
              className="h-10 px-5 rounded-xl accent-gradient-bg text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Create Interaction
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
