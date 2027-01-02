import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Phone,
  Video,
  Search,
  Image as ImageIcon,
  HardDrive,
  Star,
  Bell,
  Palette,
  Download,
  Timer,
  MessageSquareLock,
  Shield,
  Lock,
  CircleUserRound,
  Plus,
  Users,
  X,
  Copy,
  Check,
  ShieldCheck,
  FileText,
  Trash2,
  UserPlus,
  UserCheck,
} from 'lucide-react';
import { Avatar } from './Avatar';
import {
  DISAPPEARING_OPTIONS,
  SUPPORTED_LANGUAGES,
  THEMES,
  formatBytes,
  formatRelativeTime,
  friendTitleLabel,
  type Conversation,
  type DisappearingOption,
  type Message,
  type ThemeId,
  type UserPreferences,
  type UserProfile,
} from '../types';
import { computeSafetyNumber } from '../lib/crypto';

interface LocalContactMeta {
  nickname?: string;
  notes?: string;
  muted?: boolean;
  saveToPhotos?: 'default' | 'always' | 'never';
  locked?: boolean;
  restricted?: boolean;
  favourite?: boolean;
  blocked?: boolean;
  lists?: string[];
  starredIds?: string[];
}

const CONTACT_META_PREFIX = 'interactive_contact_meta_';
const LIST_OPTIONS = ['Brother', 'Sister', 'Family', 'Work', 'Close Friends'] as const;

function readContactMeta(contactId: string): LocalContactMeta {
  try {
    const raw = localStorage.getItem(`${CONTACT_META_PREFIX}${contactId}`);
    if (raw) return JSON.parse(raw) as LocalContactMeta;
  } catch {
    // ignore storage failures
  }
  return {};
}

function writeContactMeta(contactId: string, meta: LocalContactMeta): void {
  try {
    localStorage.setItem(`${CONTACT_META_PREFIX}${contactId}`, JSON.stringify(meta));
  } catch {
    // ignore storage failures
  }
}

export function ContactProfileView({
  contact,
  conversation,
  allConversations,
  messages,
  preferences,
  currentUserId,
  onClose,
  onVoiceCall,
  onVideoCall,
  onSearchInChat,
  onMessageContact,
  onCreateInteractionWith,
  onAddToInteraction,
  onOpenConversation,
  onUpdateConversation,
  onUpdatePreferences,
  onClearChat,
  savedRelationship,
  isSavedFriend,
  onAddToFriends,
  onRemoveFriend,
  onToast,
}: {
  contact: UserProfile;
  conversation?: Conversation;
  allConversations: Conversation[];
  messages: Message[];
  preferences: UserPreferences;
  currentUserId: string;
  onClose: () => void;
  onVoiceCall: () => void;
  onVideoCall: () => void;
  onSearchInChat: () => void;
  onMessageContact?: () => void;
  onCreateInteractionWith: (contact: UserProfile) => void;
  onAddToInteraction: (conversationId: string, contactId: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onUpdateConversation?: (patch: {
    disappearing?: DisappearingOption;
    autoTranslate?: boolean;
    defaultTargetLang?: string;
    pinned?: boolean;
    addMemberIds?: string[];
  }) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onClearChat?: () => Promise<void> | void;
  savedRelationship?: 'brother' | 'sister' | 'contact';
  isSavedFriend?: boolean;
  onAddToFriends?: () => Promise<void> | void;
  onRemoveFriend?: () => Promise<void> | void;
  onToast: (msg: string) => void;
}) {
  const [meta, setMeta] = useState<LocalContactMeta>(() => readContactMeta(contact.id));
  const [safetyNumber, setSafetyNumber] = useState('—');
  const [activeSheet, setActiveSheet] = useState<
    | null
    | 'edit'
    | 'media'
    | 'storage'
    | 'starred'
    | 'theme'
    | 'disappearing'
    | 'encryption'
    | 'details'
    | 'addToGroup'
    | 'lists'
    | 'clearConfirm'
    | 'report'
  >(null);

  const [editNickname, setEditNickname] = useState(meta.nickname || contact.name);
  const [editNotes, setEditNotes] = useState(meta.notes || '');
  const [reportReason, setReportReason] = useState('Spam or unwanted messages');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    const loaded = readContactMeta(contact.id);
    setMeta(loaded);
    setEditNickname(loaded.nickname || contact.name);
    setEditNotes(loaded.notes || '');
  }, [contact.id, contact.name]);

  useEffect(() => {
    const seed = conversation
      ? `${conversation.id}:${[...conversation.memberIds].sort().join(',')}`
      : [currentUserId, contact.id].sort().join(':');
    void computeSafetyNumber(seed).then(setSafetyNumber);
  }, [conversation, currentUserId, contact.id]);

  const updateMeta = (patch: Partial<LocalContactMeta>) => {
    setMeta((prev) => {
      const next = { ...prev, ...patch };
      writeContactMeta(contact.id, next);
      return next;
    });
  };

  const displayName = meta.nickname?.trim() || contact.name;
  const firstName = displayName.split(' ')[0] || displayName;
  const roleLabel = friendTitleLabel(contact.gender || savedRelationship);
  const subtitle = contact.phone || contact.email || contact.bio || 'interactive member';
  const currentTheme = THEMES.find((t) => t.id === preferences.theme) || THEMES[0];
  const langLabel = SUPPORTED_LANGUAGES.find((l) => l.code === contact.language)?.label || contact.language;

  const sharedMedia = useMemo(
    () => messages.filter((m) => Boolean(m.attachment)).map((m) => ({ msg: m, att: m.attachment! })),
    [messages]
  );
  const sharedLinks = useMemo(
    () => messages.filter((m) => m.type === 'text' && /https?:\/\/\S+/i.test(m.text)),
    [messages]
  );
  const totalStorageBytes = useMemo(
    () => sharedMedia.reduce((sum, item) => sum + (item.att.size || 0), 0),
    [sharedMedia]
  );
  const starredMessages = useMemo(
    () => messages.filter((m) => meta.starredIds?.includes(m.id)),
    [messages, meta.starredIds]
  );

  const commonInteractions = useMemo(
    () =>
      allConversations.filter(
        (c) => c.type === 'group' && c.memberIds.includes(contact.id) && c.memberIds.includes(currentUserId)
      ),
    [allConversations, contact.id, currentUserId]
  );

  const joinableInteractions = useMemo(
    () => allConversations.filter((c) => c.type === 'group' && !c.memberIds.includes(contact.id)),
    [allConversations, contact.id]
  );

  const disappearingLabel =
    DISAPPEARING_OPTIONS.find((o) => o.value === (conversation?.disappearing || 'off'))?.shortLabel || 'Off';

  const saveToPhotosLabel =
    meta.saveToPhotos === 'always' ? 'Always' : meta.saveToPhotos === 'never' ? 'Never' : 'Default';

  const handleCopy = async (value: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(`${label} copied.`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Could not copy in this browser.');
    }
  };

  const handleShareContact = async () => {
    const text = [
      displayName,
      contact.phone ? `Phone: ${contact.phone}` : '',
      contact.email ? `Email: ${contact.email}` : '',
      'On interactive — encrypted messaging & calls',
    ]
      .filter(Boolean)
      .join('\n');
    if (navigator.share) {
      try {
        await navigator.share({ title: displayName, text });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    void handleCopy(text, 'share', 'Contact details');
  };

  const handleExportChat = () => {
    if (messages.length === 0) {
      onToast('No messages to export yet.');
      return;
    }
    const lines = messages.map((m) => {
      const ts = new Date(m.createdAt).toLocaleString();
      const body = m.attachment ? `[Attachment: ${m.attachment.name}] ${m.text}`.trim() : m.text;
      return `[${ts}] ${m.senderName}: ${body}`;
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interactive-chat-${firstName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('Chat transcript exported.');
  };

  const handleConfirmClearChat = async () => {
    if (!onClearChat) {
      setActiveSheet(null);
      return;
    }
    setClearing(true);
    try {
      await onClearChat();
      setActiveSheet(null);
    } finally {
      setClearing(false);
    }
  };

  const rowClass =
    'w-full min-h-[54px] px-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/70 active:bg-[var(--bg-surface-muted)] cursor-pointer';
  const cardClass =
    'rounded-[24px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden divide-y divide-[var(--border-hairline)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]';

  return (
    <div
      role="dialog"
      aria-label={`Contact info for ${displayName}`}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex justify-end lg:items-center lg:justify-center"
    >
      <div className="relative w-full lg:max-w-[520px] h-full lg:h-[90vh] lg:rounded-3xl chat-canvas-surface border-l lg:border border-[var(--border-hairline)] shadow-[var(--shadow-elevated)] flex flex-col overflow-hidden animate-panel-in">
        {/* Sticky Top Bar (WhatsApp iOS style) */}
        <header className="sticky top-0 z-10 h-[58px] px-4 glass-bar border-b flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)] truncate">
            Contact info
          </h2>

          <button
            type="button"
            onClick={() => {
              setEditNickname(meta.nickname || contact.name);
              setEditNotes(meta.notes || '');
              setActiveSheet('edit');
            }}
            className="h-10 px-4 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer shrink-0"
          >
            Edit
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 pb-10 space-y-5">
          {/* Avatar, Name, Subtitle */}
          <div className="pt-2 flex flex-col items-center text-center">
            <Avatar name={displayName} src={contact.avatarUrl} size={104} online={Boolean(contact.online)} />
            <h1 className="mt-3 font-display text-[26px] font-bold tracking-[-0.025em] text-[var(--text-primary)] max-w-full truncate px-2">
              {displayName}
            </h1>
            {roleLabel && (
              <span
                className={`mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  roleLabel === 'Sister'
                    ? 'bg-[var(--accent-green-soft)] text-[var(--accent-green)]'
                    : 'bg-[var(--accent-blue-soft)] text-[var(--accent-blue)]'
                }`}
              >
                {roleLabel}
              </span>
            )}
            <p className="mt-0.5 text-[15px] text-[var(--text-muted)] font-mono truncate max-w-full px-3">
              {subtitle}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {contact.online ? 'Online' : `Last seen ${formatRelativeTime(contact.lastSeen)}`}
              {meta.favourite ? ' · Favourite' : ''}
              {meta.blocked ? ' · Blocked' : ''}
            </p>
            {meta.lists && meta.lists.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                {meta.lists.map((item) => (
                  <span
                    key={item}
                    className="px-2.5 py-0.5 rounded-full bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-[11px] font-semibold"
                  >
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 3 Circular Action Buttons: Voice, Video, Search */}
          <div className="grid grid-cols-3 gap-3 max-w-[300px] mx-auto pt-1 pb-1">
            {[
              { label: 'Voice', icon: Phone, onClick: onVoiceCall, aria: `Voice call ${displayName}` },
              { label: 'Video', icon: Video, onClick: onVideoCall, aria: `Video call ${displayName}` },
              { label: 'Search', icon: Search, onClick: onSearchInChat, aria: `Search messages with ${displayName}` },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  aria-label={action.aria}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer"
                >
                  <span className="w-[54px] h-[54px] rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs flex items-center justify-center text-[var(--text-primary)] group-hover:bg-[var(--bg-surface-muted)] group-active:scale-95 transition">
                    <Icon className="w-[22px] h-[22px]" />
                  </span>
                  <span className="text-xs font-medium text-[var(--text-primary)]">{action.label}</span>
                </button>
              );
            })}
          </div>

          {/* Friend list save / status action */}
          {(onAddToFriends || (isSavedFriend && onRemoveFriend)) && (
            <div className="flex items-center justify-center gap-2">
              {isSavedFriend ? (
                <div className="inline-flex items-center gap-2 px-3.5 h-9 rounded-full bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Saved as {roleLabel || 'Friend'}</span>
                  {onRemoveFriend && (
                    <button
                      type="button"
                      onClick={() => void onRemoveFriend()}
                      className="ml-1 pl-2 border-l border-[var(--accent-green)]/30 text-[var(--text-secondary)] hover:text-rose-500 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ) : (
                onAddToFriends && (
                  <button
                    type="button"
                    onClick={() => void onAddToFriends()}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-green)] text-xs font-semibold text-[var(--text-primary)] shadow-xs cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[var(--accent-green)]" />
                    <span>Add to Friends{roleLabel ? ` (${roleLabel})` : ''}</span>
                  </button>
                )
              )}
            </div>
          )}

          {/* Optional Message button when opened outside the active direct thread */}
          {onMessageContact && (
            <button
              type="button"
              onClick={onMessageContact}
              className="w-full h-11 rounded-2xl accent-gradient-bg text-white text-sm font-semibold hover:opacity-95 transition cursor-pointer"
            >
              Message {firstName}
            </button>
          )}

          {/* Card 1: Media, links and docs · Free up storage · Starred */}
          <div className={cardClass}>
            <button type="button" onClick={() => setActiveSheet('media')} className={rowClass}>
              <div className="flex items-center gap-3.5 min-w-0">
                <ImageIcon className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                  Media, links and docs
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)] tabular-nums">
                  {sharedMedia.length + sharedLinks.length}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <button type="button" onClick={() => setActiveSheet('storage')} className={rowClass}>
              <div className="flex items-center gap-3.5 min-w-0">
                <HardDrive className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Free up storage</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)] tabular-nums">
                  {formatBytes(totalStorageBytes)}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <button type="button" onClick={() => setActiveSheet('starred')} className={rowClass}>
              <div className="flex items-center gap-3.5 min-w-0">
                <Star className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Starred</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)] tabular-nums">
                  {starredMessages.length > 0 ? starredMessages.length : 'None'}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>
          </div>

          {/* Card 2: Notifications · Interact theme · Save to Photos */}
          <div className={cardClass}>
            <button
              type="button"
              onClick={() => {
                const nextMuted = !meta.muted;
                updateMeta({ muted: nextMuted });
                onToast(nextMuted ? `Notifications muted for ${displayName}.` : `Notifications enabled for ${displayName}.`);
              }}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Bell className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Notifications</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)]">{meta.muted ? 'Muted' : 'On'}</span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <button type="button" onClick={() => setActiveSheet('theme')} className={rowClass}>
              <div className="flex items-center gap-3.5 min-w-0">
                <Palette className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Interact theme</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)]">{currentTheme.name}</span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                const order: Array<'default' | 'always' | 'never'> = ['default', 'always', 'never'];
                const next = order[(order.indexOf(meta.saveToPhotos || 'default') + 1) % order.length];
                updateMeta({ saveToPhotos: next });
                onToast(`Save to Photos set to ${next === 'always' ? 'Always' : next === 'never' ? 'Never' : 'Default'}.`);
              }}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Download className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Save to Photos</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)]">{saveToPhotosLabel}</span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>
          </div>

          {/* Card 3: Disappearing messages · Lock chat · Restricted chat · Encryption */}
          <div className={cardClass}>
            <button
              type="button"
              onClick={() => {
                if (!conversation || !onUpdateConversation) {
                  onToast('Start a conversation first to set disappearing messages.');
                  return;
                }
                setActiveSheet('disappearing');
              }}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Timer className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                  Disappearing messages
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)]">{disappearingLabel}</span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <div className="w-full min-h-[64px] px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <MessageSquareLock className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <div className="min-w-0">
                  <span className="block text-[15px] font-medium text-[var(--text-primary)]">Lock chat</span>
                  <span className="block text-[12px] text-[var(--text-muted)] leading-snug">
                    Lock and hide this chat on this device.
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="Lock chat"
                aria-checked={Boolean(meta.locked)}
                onClick={() => {
                  const next = !meta.locked;
                  updateMeta({ locked: next });
                  onToast(next ? `Chat with ${firstName} locked on this device.` : `Chat unlocked.`);
                }}
                className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                  meta.locked ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                    meta.locked ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !meta.restricted;
                updateMeta({ restricted: next });
                onToast(next ? `Chat restricted for ${firstName}.` : `Chat restrictions turned off.`);
              }}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Shield className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Restricted chat</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[14px] text-[var(--text-muted)]">{meta.restricted ? 'On' : 'Off'}</span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </div>
            </button>

            <button type="button" onClick={() => setActiveSheet('encryption')} className={`${rowClass} py-2.5`}>
              <div className="flex items-center gap-3.5 min-w-0">
                <Lock className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <div className="min-w-0">
                  <span className="block text-[15px] font-medium text-[var(--text-primary)]">Encryption</span>
                  <span className="block text-[12px] text-[var(--text-muted)] leading-snug">
                    Messages and calls are end-to-end encrypted. Tap to verify.
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          {/* Standalone Card: Contact details */}
          <div className={cardClass}>
            <button type="button" onClick={() => setActiveSheet('details')} className={rowClass}>
              <div className="flex items-center gap-3.5 min-w-0">
                <CircleUserRound className="w-[20px] h-[20px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">Contact details</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          {/* Interactions in common */}
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[17px] font-bold text-[var(--text-primary)]">
              {commonInteractions.length === 0
                ? 'No interactions in common'
                : `${commonInteractions.length} interaction${commonInteractions.length === 1 ? '' : 's'} in common`}
            </h3>
            <div className={cardClass}>
              <button
                type="button"
                onClick={() => onCreateInteractionWith(contact)}
                className={rowClass}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                    <Plus className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                    Create interaction with {firstName}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('addToGroup')}
                className={rowClass}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                    <Users className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                    Add to interaction
                  </span>
                </div>
              </button>

              {commonInteractions.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => {
                    onOpenConversation(grp.id);
                    onClose();
                  }}
                  className={rowClass}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={grp.title} src={grp.avatarUrl} size={36} />
                    <div className="min-w-0">
                      <span className="block text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {grp.title}
                      </span>
                      <span className="block text-[11.5px] text-[var(--text-muted)]">
                        {grp.memberIds.length} members
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {/* Green & Crimson Actions Card */}
          <div className={cardClass}>
            <button type="button" onClick={() => void handleShareContact()} className={rowClass}>
              <span className="text-[15px] font-medium text-[var(--accent-green)]">Share contact</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !meta.favourite;
                updateMeta({ favourite: next });
                onToast(next ? `Added ${firstName} to Favourites.` : `Removed ${firstName} from Favourites.`);
              }}
              className={rowClass}
            >
              <span className="text-[15px] font-medium text-[var(--accent-green)]">
                {meta.favourite ? 'Remove from Favourites' : 'Add to Favourites'}
              </span>
            </button>
            <button type="button" onClick={() => setActiveSheet('lists')} className={rowClass}>
              <span className="text-[15px] font-medium text-[var(--accent-green)]">Add to list</span>
            </button>
            <button type="button" onClick={handleExportChat} className={rowClass}>
              <span className="text-[15px] font-medium text-[var(--accent-green)]">Export chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!onClearChat || messages.length === 0) {
                  onToast('No messages to clear.');
                  return;
                }
                setActiveSheet('clearConfirm');
              }}
              className={rowClass}
            >
              <span className="text-[15px] font-medium text-rose-600 dark:text-rose-400">Clear chat</span>
            </button>
          </div>

          {/* Block & Report Card */}
          <div className={cardClass}>
            <button
              type="button"
              onClick={() => {
                const next = !meta.blocked;
                updateMeta({ blocked: next });
                onToast(next ? `Blocked ${displayName}.` : `Unblocked ${displayName}.`);
              }}
              className={rowClass}
            >
              <span className="text-[15px] font-medium text-rose-600 dark:text-rose-400">
                {meta.blocked ? `Unblock ${firstName}` : `Block ${firstName}`}
              </span>
            </button>
            <button type="button" onClick={() => setActiveSheet('report')} className={rowClass}>
              <span className="text-[15px] font-medium text-rose-600 dark:text-rose-400">Report {firstName}</span>
            </button>
          </div>
        </div>

        {/* Sub-sheets */}
        {activeSheet && (
          <div
            role="dialog"
            aria-label="Contact option details"
            className="absolute inset-0 z-20 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[82%] flex flex-col">
              <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  {activeSheet === 'edit' && 'Edit Contact'}
                  {activeSheet === 'media' && 'Media, links and docs'}
                  {activeSheet === 'storage' && 'Free up storage'}
                  {activeSheet === 'starred' && 'Starred messages'}
                  {activeSheet === 'theme' && 'Interact theme'}
                  {activeSheet === 'disappearing' && 'Disappearing messages'}
                  {activeSheet === 'encryption' && 'Verify security code'}
                  {activeSheet === 'details' && 'Contact details'}
                  {activeSheet === 'addToGroup' && 'Add to interaction'}
                  {activeSheet === 'lists' && 'Add to list'}
                  {activeSheet === 'clearConfirm' && 'Clear chat?'}
                  {activeSheet === 'report' && `Report ${firstName}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSheet(null)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {activeSheet === 'edit' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateMeta({ nickname: editNickname.trim(), notes: editNotes.trim() });
                      onToast('Contact info updated on this device.');
                      setActiveSheet(null);
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Display name</label>
                      <input
                        type="text"
                        value={editNickname}
                        onChange={(e) => setEditNickname(e.target.value)}
                        placeholder={contact.name}
                        className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Notes</label>
                      <textarea
                        rows={3}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Add a personal note about this contact…"
                        className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full h-11 rounded-xl accent-gradient-bg text-white text-sm font-semibold cursor-pointer"
                    >
                      Save Contact
                    </button>
                  </form>
                )}

                {activeSheet === 'media' && (
                  <div className="space-y-3">
                    {sharedMedia.length === 0 && sharedLinks.length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)] text-center py-6">
                        No shared media, links, or documents yet.
                      </p>
                    ) : (
                      <>
                        {sharedMedia.map(({ att }) => (
                          <a
                            key={att.id}
                            href={att.url}
                            download={att.name}
                            className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{att.name}</p>
                                <p className="text-[11px] font-mono text-[var(--text-muted)]">{formatBytes(att.size)}</p>
                              </div>
                            </div>
                            <Download className="w-4 h-4 text-[var(--accent-green)] shrink-0" />
                          </a>
                        ))}
                        {sharedLinks.map((m) => (
                          <div
                            key={m.id}
                            className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] break-words"
                          >
                            {m.text}
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {activeSheet === 'storage' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 text-center">
                      <p className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                        {formatBytes(totalStorageBytes)}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {sharedMedia.length} shared file{sharedMedia.length === 1 ? '' : 's'} in this conversation
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSheet('clearConfirm')}
                      disabled={!onClearChat || messages.length === 0}
                      className="w-full h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear chat messages</span>
                    </button>
                  </div>
                )}

                {activeSheet === 'starred' && (
                  <div className="space-y-2.5">
                    {starredMessages.length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)] text-center py-6">
                        No starred messages in this chat yet.
                      </p>
                    ) : (
                      starredMessages.map((m) => (
                        <div key={m.id} className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                          <p className="text-xs font-semibold text-[var(--text-primary)]">{m.senderName}</p>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5">{m.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {activeSheet === 'theme' && (
                  <div className="space-y-2">
                    {THEMES.map((t) => {
                      const active = preferences.theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            onUpdatePreferences({ theme: t.id as ThemeId });
                            onToast(`Switched theme to ${t.name}.`);
                            setActiveSheet(null);
                          }}
                          className={`w-full p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)] bg-[var(--accent-green-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-7 h-7 rounded-full shrink-0"
                              style={{ background: `linear-gradient(135deg, ${t.swatchA}, ${t.swatchB})` }}
                            />
                            <div className="text-left min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{t.name}</p>
                              <p className="text-[11px] text-[var(--text-muted)] truncate">{t.subtitle}</p>
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-[var(--accent-green)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeSheet === 'disappearing' && onUpdateConversation && (
                  <div className="space-y-2">
                    {DISAPPEARING_OPTIONS.map((opt) => {
                      const active = (conversation?.disappearing || 'off') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            onUpdateConversation({ disappearing: opt.value });
                            setActiveSheet(null);
                          }}
                          className={`w-full h-11 px-4 rounded-xl border flex items-center justify-between text-sm cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)] bg-[var(--accent-green-soft)] font-semibold text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {active && <Check className="w-4 h-4 text-[var(--accent-green)]" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeSheet === 'encryption' && (
                  <div className="space-y-4 text-center">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center">
                      <ShieldCheck className="w-8 h-8" />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Messages, voice notes, files, and calls with <strong>{displayName}</strong> are secured with end-to-end AES-GCM-256 encryption.
                    </p>
                    <div className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                      <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1">Safety number</p>
                      <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums tracking-wider">
                        {safetyNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(safetyNumber, 'safety', 'Safety number')}
                      className="w-full h-11 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copiedKey === 'safety' ? <Check className="w-4 h-4 text-[var(--accent-green)]" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedKey === 'safety' ? 'Copied' : 'Copy safety number'}</span>
                    </button>
                  </div>
                )}

                {activeSheet === 'details' && (
                  <div className="space-y-3 text-sm">
                    {[
                      { label: 'Name', value: contact.name, key: 'name' },
                      ...(meta.nickname && meta.nickname !== contact.name
                        ? [{ label: 'Saved as', value: meta.nickname, key: 'nick' }]
                        : []),
                      ...(contact.phone ? [{ label: 'Phone', value: contact.phone, key: 'phone' }] : []),
                      ...(contact.email ? [{ label: 'Email', value: contact.email, key: 'email' }] : []),
                      { label: 'Language', value: langLabel, key: 'lang' },
                      ...(contact.bio ? [{ label: 'About', value: contact.bio, key: 'bio' }] : []),
                      ...(meta.notes ? [{ label: 'Personal note', value: meta.notes, key: 'notes' }] : []),
                    ].map((row) => (
                      <div
                        key={row.key}
                        className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] text-[var(--text-muted)]">{row.label}</p>
                          <p className="text-sm font-medium text-[var(--text-primary)] break-words">{row.value}</p>
                        </div>
                        {(row.key === 'phone' || row.key === 'email') && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(row.value, row.key, row.label)}
                            aria-label={`Copy ${row.label}`}
                            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 cursor-pointer"
                          >
                            {copiedKey === row.key ? <Check className="w-4 h-4 text-[var(--accent-green)]" /> : <Copy className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {activeSheet === 'addToGroup' && (
                  <div className="space-y-2.5">
                    {joinableInteractions.length === 0 ? (
                      <div className="text-center py-4 space-y-3">
                        <p className="text-xs text-[var(--text-muted)]">
                          No existing interactions available to add {firstName} to.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSheet(null);
                            onCreateInteractionWith(contact);
                          }}
                          className="h-10 px-4 rounded-xl accent-gradient-bg text-white text-xs font-semibold cursor-pointer"
                        >
                          Create interaction with {firstName}
                        </button>
                      </div>
                    ) : (
                      joinableInteractions.map((grp) => (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => {
                            onAddToInteraction(grp.id, contact.id);
                            setActiveSheet(null);
                          }}
                          className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5 cursor-pointer hover:bg-[var(--bg-surface-muted)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={grp.title} src={grp.avatarUrl} size={34} />
                            <div className="text-left min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{grp.title}</p>
                              <p className="text-[11px] text-[var(--text-muted)]">{grp.memberIds.length} members</p>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[var(--accent-green)]">Add</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {activeSheet === 'lists' && (
                  <div className="space-y-2">
                    {LIST_OPTIONS.map((listName) => {
                      const active = Boolean(meta.lists?.includes(listName));
                      return (
                        <button
                          key={listName}
                          type="button"
                          onClick={() => {
                            const curr = meta.lists || [];
                            const next = active ? curr.filter((x) => x !== listName) : [...curr, listName];
                            updateMeta({ lists: next });
                          }}
                          className={`w-full h-11 px-4 rounded-xl border flex items-center justify-between text-sm cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)] bg-[var(--accent-green-soft)] font-semibold text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                          }`}
                        >
                          <span>{listName}</span>
                          {active && <Check className="w-4 h-4 text-[var(--accent-green)]" />}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        onToast(`Lists updated for ${firstName}.`);
                        setActiveSheet(null);
                      }}
                      className="w-full h-10 mt-2 rounded-xl accent-gradient-bg text-white text-xs font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                )}

                {activeSheet === 'clearConfirm' && (
                  <div className="space-y-4">
                    <p className="text-sm text-[var(--text-secondary)]">
                      This will permanently remove all messages in your conversation with <strong>{displayName}</strong>.
                    </p>
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveSheet(null)}
                        className="flex-1 h-11 rounded-xl bg-[var(--bg-surface-muted)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={() => void handleConfirmClearChat()}
                        className="flex-1 h-11 rounded-xl bg-rose-600 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {clearing ? 'Clearing…' : 'Clear chat'}
                      </button>
                    </div>
                  </div>
                )}

                {activeSheet === 'report' && (
                  <div className="space-y-4">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Select a reason for reporting <strong>{displayName}</strong>.
                    </p>
                    <div className="space-y-2">
                      {[
                        'Spam or unwanted messages',
                        'Impersonation or fake profile',
                        'Harassment or inappropriate content',
                        'Scam or suspicious links',
                      ].map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setReportReason(reason)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium cursor-pointer ${
                            reportReason === reason
                              ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onToast(`Report submitted for ${displayName}.`);
                        setActiveSheet(null);
                      }}
                      className="w-full h-11 rounded-xl bg-rose-600 text-white text-sm font-semibold cursor-pointer"
                    >
                      Submit Report
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
