import { useEffect, useState } from 'react';
import { X, ShieldCheck, Timer, Globe2, Users, UserPlus, Pin, Download } from 'lucide-react';
import { Avatar } from './Avatar';
import {
  DISAPPEARING_OPTIONS,
  SUPPORTED_LANGUAGES,
  formatBytes,
  type Conversation,
  type DisappearingOption,
  type Message,
  type UserProfile,
} from '../types';
import { computeSafetyNumber } from '../lib/crypto';

export function ChatInfoDrawer({
  conversation,
  contacts,
  currentUser,
  messages,
  onClose,
  onUpdateConversation,
  onViewProfile,
}: {
  conversation: Conversation;
  contacts: UserProfile[];
  currentUser: UserProfile;
  messages: Message[];
  onClose: () => void;
  onUpdateConversation: (patch: {
    disappearing?: DisappearingOption;
    autoTranslate?: boolean;
    defaultTargetLang?: string;
    pinned?: boolean;
    addMemberIds?: string[];
  }) => void;
  onViewProfile?: (member: UserProfile) => void;
}) {
  const [safetyNumber, setSafetyNumber] = useState('—');
  const [showAddMember, setShowAddMember] = useState(false);

  useEffect(() => {
    void computeSafetyNumber(`${conversation.id}:${conversation.memberIds.sort().join(',')}`).then(setSafetyNumber);
  }, [conversation.id, conversation.memberIds]);

  const members = conversation.memberIds.map((id) => {
    if (id === currentUser.id) return currentUser;
    return (
      contacts.find((c) => c.id === id) || {
        id,
        name: 'Team Member',
        email: '',
        phone: '',
        countryCode: '+1',
        avatarUrl: '',
        language: 'en',
        bio: '',
        lastSeen: Date.now(),
      }
    );
  });

  const nonMembers = contacts.filter((c) => !conversation.memberIds.includes(c.id));
  const sharedFiles = messages.filter((m) => m.attachment).map((m) => m.attachment!);

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full sm:w-[340px] bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col shadow-xl lg:shadow-none">
      <div className="h-[60px] px-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">Conversation Details</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <div className="flex flex-col items-center text-center">
          <Avatar name={conversation.title} src={conversation.avatarUrl} size={72} />
          <h4 className="mt-3 font-display text-lg font-bold text-[var(--text-primary)]">{conversation.title}</h4>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {conversation.type === 'group'
              ? `${conversation.memberIds.length} / ${conversation.maxMembers} members · Interaction`
              : 'Personal conversation'}
          </p>
          {conversation.description && (
            <p className="mt-2 text-xs text-[var(--text-secondary)] leading-relaxed">{conversation.description}</p>
          )}
        </div>

        {/* Pin & Encryption */}
        <div className="space-y-3 pt-4 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => onUpdateConversation({ pinned: !conversation.pinned })}
            className="w-full min-h-[40px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] flex items-center justify-between text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Pin className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
              <span>{conversation.pinned ? 'Unpin conversation' : 'Pin conversation'}</span>
            </span>
          </button>

          <div className="p-3.5 rounded-xl bg-[var(--accent-green-soft)] border border-[var(--accent-green)]/20 space-y-1.5">
            <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-green)]" />
              <span>End-to-end encrypted</span>
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Messages and calls in this chat are secured with AES-GCM-256 keys. Safety number:
            </p>
            <p className="text-[11px] font-mono tabular-nums text-[var(--text-primary)] pt-0.5">{safetyNumber}</p>
          </div>
        </div>

        {/* Self-deleting messages */}
        <div className="space-y-2 pt-4 border-t border-[var(--border-hairline)]">
          <label
            htmlFor="drawer-disp"
            className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5"
          >
            <Timer className="w-4 h-4 text-[var(--accent-blue)]" />
            <span>Self-deleting messages</span>
          </label>
          <select
            id="drawer-disp"
            value={conversation.disappearing}
            onChange={(e) => onUpdateConversation({ disappearing: e.target.value as DisappearingOption })}
            className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {DISAPPEARING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Real-time translation */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--border-hairline)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Globe2 className="w-4 h-4 text-[var(--accent-green)]" />
              <span>Auto-translate chat</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={conversation.autoTranslate}
              onClick={() => onUpdateConversation({ autoTranslate: !conversation.autoTranslate })}
              className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
                conversation.autoTranslate ? 'accent-gradient-bg' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  conversation.autoTranslate ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <select
            aria-label="Target translation language"
            value={conversation.defaultTargetLang}
            onChange={(e) => onUpdateConversation({ defaultTargetLang: e.target.value })}
            className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                Translate to {l.label} ({l.native})
              </option>
            ))}
          </select>
        </div>

        {/* Members */}
        {conversation.type === 'group' && (
          <div className="space-y-2.5 pt-4 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 tabular-nums">
                <Users className="w-4 h-4 text-[var(--accent-blue)]" />
                <span>Members ({members.length} / {conversation.maxMembers})</span>
              </span>
              {nonMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddMember((v) => !v)}
                  className="text-xs font-medium text-[var(--accent-blue)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>

            {showAddMember && nonMembers.length > 0 && (
              <div className="p-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-1">
                {nonMembers.map((nm) => (
                  <button
                    key={nm.id}
                    type="button"
                    onClick={() => {
                      onUpdateConversation({ addMemberIds: [nm.id] });
                      setShowAddMember(false);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg hover:bg-[var(--bg-surface-muted)] flex items-center gap-2 text-left text-xs cursor-pointer"
                  >
                    <Avatar name={nm.name} src={nm.avatarUrl} size={26} />
                    <span className="flex-1 truncate text-[var(--text-primary)]">{nm.name}</span>
                    <span className="text-[var(--accent-green)] font-medium">Add</span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              {members.map((m) => {
                const isSelf = m.id === currentUser.id;
                const canOpen = !isSelf && Boolean(onViewProfile);
                if (canOpen) {
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onViewProfile?.(m)}
                      className="w-full px-2 py-1.5 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                    >
                      <Avatar name={m.name} src={m.avatarUrl} size={32} online={m.online} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{m.name}</p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">{m.bio || m.phone || 'View contact info'}</p>
                      </div>
                    </button>
                  );
                }
                return (
                  <div key={m.id} className="flex items-center gap-2.5 px-2 py-1">
                    <Avatar name={m.name} src={m.avatarUrl} size={32} online={m.online} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {m.name}
                        {isSelf ? ' (You)' : ''}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{m.bio || m.phone}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Shared Media */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--border-hairline)]">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Shared files &amp; media ({sharedFiles.length})
          </span>
          {sharedFiles.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No files shared in this chat yet.</p>
          ) : (
            <div className="space-y-2">
              {sharedFiles.map((att) => (
                <a
                  key={att.id}
                  href={att.url}
                  download={att.name}
                  className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">{att.name}</p>
                    <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      {formatBytes(att.size)}
                    </p>
                  </div>
                  <Download className="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
