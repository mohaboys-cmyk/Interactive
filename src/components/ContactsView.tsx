import { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  Smartphone,
  Share2,
  MessageSquare,
  Phone,
  Video,
  Trash2,
  Send,
  RefreshCw,
  Users,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { Avatar } from './Avatar';
import contactsBannerImg from '../assets/images/banner_contacts_friends_1798880927227.jpg';
import {
  formatFriendDisplayName,
  friendTitleLabel,
  type SyncedContactEntry,
  type UserProfile,
} from '../types';

export function ContactsView({
  currentUser,
  savedEntries,
  loading,
  onRefresh,
  onOpenModal,
  onMessageUser,
  onCallUser,
  onViewProfile,
  onRemoveEntry,
  onInviteEntry,
  onBack,
}: {
  currentUser: UserProfile;
  savedEntries: SyncedContactEntry[];
  loading: boolean;
  onRefresh: () => void;
  onOpenModal: (tab: 'add' | 'sync' | 'invite') => void;
  onMessageUser: (user: UserProfile) => void;
  onCallUser: (user: UserProfile, callType: 'voice' | 'video') => void;
  onViewProfile: (user: UserProfile) => void;
  onRemoveEntry: (entryId: string) => Promise<void>;
  onInviteEntry: (entry: SyncedContactEntry) => void;
  onBack?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'brother' | 'sister'>('all');
  const [removingId, setRemovingId] = useState<string | null>(null);

  const matched = useMemo(
    () => savedEntries.filter((e) => Boolean(e.matchedUser && e.matchedUser.id !== currentUser.id)),
    [savedEntries, currentUser.id]
  );

  const pendingInvites = useMemo(
    () => savedEntries.filter((e) => !e.matchedUser),
    [savedEntries]
  );

  const effectiveRole = (entry: SyncedContactEntry): 'brother' | 'sister' | 'contact' => {
    const g = entry.matchedUser?.gender;
    if (g === 'brother' || g === 'sister') return g;
    if (entry.relationship === 'brother' || entry.relationship === 'sister') return entry.relationship;
    return 'contact';
  };

  const brotherCount = useMemo(
    () => matched.filter((e) => effectiveRole(e) === 'brother').length,
    [matched]
  );
  const sisterCount = useMemo(
    () => matched.filter((e) => effectiveRole(e) === 'sister').length,
    [matched]
  );

  const q = search.trim().toLowerCase();

  const filteredFriends = useMemo(() => {
    return matched.filter((entry) => {
      const role = effectiveRole(entry);
      if (filter !== 'all' && role !== filter) return false;
      if (!q) return true;
      const u = entry.matchedUser!;
      const label = formatFriendDisplayName(u.name, role).toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        label.includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    });
  }, [matched, filter, q]);

  const filteredInvites = useMemo(() => {
    if (filter !== 'all') return [];
    if (!q) return pendingInvites;
    return pendingInvites.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q)
    );
  }, [pendingInvites, filter, q]);

  const handleRemove = async (entryId: string) => {
    setRemovingId(entryId);
    try {
      await onRemoveEntry(entryId);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto chat-canvas-surface pb-24 lg:pb-12">
      <div className="max-w-[880px] mx-auto px-4 pt-4 sm:pt-6 space-y-5 animate-panel-in">
        {/* Elevated Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl bg-[#091c24] shadow-[var(--shadow-elevated)] border border-white/10">
          <img
            src={contactsBannerImg}
            alt="Connected emerald and ocean glass rings representing friends"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061820]/90 via-[#07202a]/70 to-[#061820]/50" />
          <div className="relative z-10 p-5 sm:p-7 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    aria-label="Back to Interact"
                    className="w-10 h-10 rounded-xl bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <div className="min-w-0">
                  <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-white leading-tight truncate">
                    Contacts &amp; Friends
                  </h1>
                  <p className="text-xs sm:text-[13px] text-white/80 mt-0.5">
                    {matched.length} saved
                    <span aria-hidden="true"> · </span>
                    {brotherCount} Brothers
                    <span aria-hidden="true"> · </span>
                    {sisterCount} Sisters
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Refresh contacts"
                  className="w-9 h-9 rounded-xl bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer transition"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal('add')}
                  className="h-9 px-3.5 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Find / Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal('sync')}
                  className="h-9 px-3 rounded-xl bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal('invite')}
                  className="h-9 px-3 rounded-xl bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Invite</span>
                </button>
              </div>
            </div>

            <div className="relative max-w-xl">
              <Search className="w-4 h-4 text-white/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search friends by name, Brother/Sister, phone, or email…"
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/14 backdrop-blur-md border border-white/22 text-sm text-white placeholder:text-white/65 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
              />
            </div>
          </div>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-soft)] w-fit">
          {([
            ['all', `All (${matched.length})`],
            ['brother', `Brothers (${brotherCount})`],
            ['sister', `Sisters (${sisterCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'accent-gradient-bg text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* My Saved Friends */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              My Friends ({filteredFriends.length})
            </h2>
          </div>

          {loading && matched.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] py-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading your friends…</span>
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 text-center space-y-3">
              <div className="w-11 h-11 mx-auto rounded-2xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {matched.length === 0 ? 'No friends saved yet' : 'No friends match this filter'}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Only your added friends appear here. Add Brothers and Sisters by their phone number or email address.
                </p>
              </div>
              {matched.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenModal('sync')}
                    className="h-9 px-4 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Sync iPhone Contacts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenModal('add')}
                    className="h-9 px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)]"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Find &amp; Add Friends</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl surface-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              {filteredFriends.map((entry) => {
                const u = entry.matchedUser!;
                const role = effectiveRole(entry);
                const roleLabel = friendTitleLabel(role);
                const displayName = formatFriendDisplayName(u.name, role);
                return (
                  <div key={entry.id} className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-surface-muted)]/50 transition-colors">
                    <button
                      type="button"
                      onClick={() => onViewProfile(u)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-85 transition-opacity cursor-pointer"
                    >
                      <Avatar name={u.name} src={u.avatarUrl} size={44} online={Boolean(u.online)} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {displayName}
                        </p>
                        <p className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                          <span className="font-semibold text-[var(--accent-green)]">Registered in interactive</span>
                          {[roleLabel, u.phone || entry.phone, u.email || entry.email]
                            .filter(Boolean)
                            .map((item) => ` · ${item}`)
                            .join('')}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onMessageUser(u)}
                        aria-label={`Message ${displayName}`}
                        title="Message"
                        className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCallUser(u, 'voice')}
                        aria-label={`Voice call ${displayName}`}
                        title="Voice call"
                        className="w-9 h-9 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCallUser(u, 'video')}
                        aria-label={`Video call ${displayName}`}
                        title="Video call"
                        className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={removingId === entry.id}
                        onClick={() => void handleRemove(entry.id)}
                        aria-label={`Remove ${displayName}`}
                        title="Remove from friends"
                        className="w-8 h-9 rounded-xl hover:bg-[var(--bg-surface-muted)] text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Unregistered synced contacts */}
        {filteredInvites.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Not registered in interactive ({filteredInvites.length})
            </h2>
            <div className="rounded-2xl surface-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              {filteredInvites.map((entry) => (
                <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={entry.name} size={40} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {formatFriendDisplayName(entry.name, entry.relationship)}
                      </p>
                      <p className="text-[11px] truncate mt-0.5">
                        <span className="font-medium text-[var(--text-secondary)]">Not registered in interactive</span>
                        {(entry.phone || entry.email) && (
                          <span className="font-mono text-[var(--text-muted)]"> · {[entry.phone, entry.email].filter(Boolean).join(' · ')}</span>
                        )}
                        {entry.inviteSentAt && (
                          <span className="text-[var(--accent-blue)]"> · Invited</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInviteEntry(entry)}
                      className="h-8 px-3 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:opacity-85"
                    >
                      <Send className="w-3 h-3" />
                      <span>{entry.inviteSentAt ? 'Resend' : 'Invite'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={removingId === entry.id}
                      onClick={() => void handleRemove(entry.id)}
                      aria-label={`Remove ${entry.name}`}
                      className="w-8 h-8 rounded-xl hover:bg-[var(--bg-surface-muted)] text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
