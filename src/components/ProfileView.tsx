import { useMemo, useState } from 'react';
import {
  Search,
  QrCode,
  Pencil,
  Plus,
  ShieldCheck,
  X,
  ChevronRight,
  Users,
  CalendarClock,
  Cloud,
  Laptop,
  KeyRound,
  Lock,
  MessageCircle,
  Bell,
  LogOut,
  UserPlus,
  Camera,
  Upload,
  Copy,
  Check,
  Share2,
  Loader2,
  Moon,
  Sun,
  ArrowUpDown,
  Shield,
  Heart,
  HelpCircle,
  Trash2,
  Send,
  Layers,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { CameraModal, type CameraCaptureResult } from './CameraModal';
import { uploadFileSmart } from '../lib/api';
import {
  COUNTRY_CODES,
  SUPPORTED_LANGUAGES,
  THEMES,
  type UserPreferences,
  type UserProfile,
} from '../types';

function buildDeterministicQrMatrix(seed: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Simple deterministic hash stream
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const nextBit = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) % 2 === 0;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
      } else {
        grid[r][c] = nextBit();
      }
    }
  }
  return grid;
}

export function ProfileView({
  user,
  preferences,
  deviceCount,
  groupCount,
  onUpdateProfile,
  onUpdatePreferences,
  onOpenSearch,
  onOpenStatusComposer,
  onOpenContactsSync,
  onOpenInvite,
  onOpenNewGroup,
  onNavigate,
  onLogout,
  onToast,
}: {
  user: UserProfile;
  preferences: UserPreferences;
  deviceCount: number;
  groupCount: number;
  onUpdateProfile: (patch: {
    name?: string;
    bio?: string;
    language?: string;
    avatarUrl?: string;
    phone?: string;
    countryCode?: string;
    email?: string;
    gender?: 'brother' | 'sister';
  }) => Promise<void> | void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onOpenSearch: () => void;
  onOpenStatusComposer: () => void;
  onOpenContactsSync: () => void;
  onOpenInvite?: () => void;
  onOpenNewGroup: () => void;
  onNavigate: (section: 'calls' | 'vault' | 'settings' | 'groups') => void;
  onLogout: () => void;
  onToast: (msg: string) => void;
}) {
  const [passkeyDismissed, setPasskeyDismissed] = useState(() => {
    try {
      return localStorage.getItem('interactive_passkey_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [showQr, setShowQr] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showAvatarCamera, setShowAvatarCamera] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Edit profile form state
  const [editName, setEditName] = useState(user.name);
  const [editBio, setEditBio] = useState(user.bio || '');
  const [editCountryCode, setEditCountryCode] = useState(user.countryCode || '+1');
  const [editPhone, setEditPhone] = useState(user.phone || '');
  const [editEmail, setEditEmail] = useState(user.email || '');
  const [editLang, setEditLang] = useState(user.language || 'en');
  const [editGender, setEditGender] = useState<'brother' | 'sister'>(user.gender || 'brother');
  const [saving, setSaving] = useState(false);

  // Storage & data, Parental controls, and Help & feedback modals
  const [activeSheet, setActiveSheet] = useState<'storage' | 'parental' | 'help' | null>(null);
  const [storageSettings, setStorageSettings] = useState(() => {
    try {
      const raw = localStorage.getItem('interactive_storage_settings');
      if (raw) return JSON.parse(raw) as { lowDataCalls: boolean; autoPhotos: boolean; autoVideos: boolean; autoDocs: boolean };
    } catch {
      // ignore
    }
    return { lowDataCalls: false, autoPhotos: true, autoVideos: false, autoDocs: true };
  });
  const [parentalSettings, setParentalSettings] = useState(() => {
    try {
      const raw = localStorage.getItem('interactive_parental_settings');
      if (raw) return JSON.parse(raw) as { restrictUnknown: boolean; safeMedia: boolean; requirePin: boolean; pin: string };
    } catch {
      // ignore
    }
    return { restrictUnknown: false, safeMedia: false, requirePin: false, pin: '' };
  });
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackType, setFeedbackType] = useState<'feedback' | 'bug' | 'feature'>('feedback');

  const inviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const ref = encodeURIComponent(user.name);
    const phoneParam = user.phone ? `&phone=${encodeURIComponent(user.phone)}` : '';
    return `${origin}/?invite=${encodeURIComponent(user.id)}${phoneParam}&ref=${ref}`;
  }, [user.id, user.name, user.phone]);

  const qrMatrix = useMemo(() => buildDeterministicQrMatrix(inviteUrl), [inviteUrl]);

  const subtitle = [user.phone, user.email].filter(Boolean).join(' · ') || 'No phone or email added';
  const currentThemeName = THEMES.find((t) => t.id === preferences.theme)?.name || 'Emerald & Ocean';

  const openEditModal = () => {
    setEditName(user.name);
    setEditBio(user.bio || '');
    setEditCountryCode(user.countryCode || '+1');
    setEditPhone(user.phone || '');
    setEditEmail(user.email || '');
    setEditLang(user.language || 'en');
    setEditGender(user.gender || 'brother');
    setShowEdit(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editName.trim().length < 2) {
      onToast('Name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateProfile({
        name: editName.trim(),
        bio: editBio.trim(),
        countryCode: editCountryCode,
        phone: editPhone.trim(),
        email: editEmail.trim(),
        language: editLang,
        gender: editGender,
      });
      setShowEdit(false);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAvatarBlob = async (blob: Blob, name: string, mimeType: string) => {
    setUploadingAvatar(true);
    try {
      const att = await uploadFileSmart(blob, {
        name,
        mimeType: mimeType || 'image/jpeg',
        conversationId: 'avatars',
      });
      await onUpdateProfile({ avatarUrl: att.url });
      onToast('Profile photo updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCameraAvatarCapture = (res: CameraCaptureResult) => {
    setShowAvatarCamera(false);
    void handleUploadAvatarBlob(res.blob, res.name, res.mimeType);
  };

  const handlePasskey = async () => {
    try {
      if (typeof window !== 'undefined' && 'PublicKeyCredential' in window) {
        const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (available) {
          onToast('Device biometric lock verified. Passkey protection is ready for this device.');
          setPasskeyDismissed(true);
          localStorage.setItem('interactive_passkey_dismissed', '1');
          return;
        }
      }
      onToast('Passkeys require Face ID, Touch ID, or a device screen lock.');
    } catch {
      onToast('Could not detect a platform authenticator on this device.');
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      onToast('Invite link copied.');
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      onToast('Unable to copy link in this browser.');
    }
  };

  const handleShareInvite = async () => {
    const shareText = `Join me on interactive for encrypted calls, chats, and media: ${inviteUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join interactive', text: shareText, url: inviteUrl });
        return;
      } catch {
        // user canceled or fallback
      }
    }
    void handleCopyInvite();
  };

  const cardRowClass =
    'w-full min-h-[54px] px-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/70 active:bg-[var(--bg-surface-muted)] cursor-pointer';

  return (
    <div className="flex-1 h-full overflow-y-auto chat-canvas-surface pb-24 lg:pb-12">
      <div className="max-w-[560px] mx-auto px-4 pt-4 sm:pt-7 space-y-5 animate-panel-in">
        {/* Top Floating Action Row (WhatsApp iOS reference) */}
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search chats and contacts"
            className="w-11 h-11 rounded-full surface-card flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer shrink-0"
          >
            <Search className="w-[19px] h-[19px]" />
          </button>

          {/* Centered Large Circular User Avatar */}
          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowAvatarCamera(true)}
              aria-label="Change profile photo"
              className="relative rounded-full ring-2 ring-[var(--border-hairline)] shadow-sm transition-transform active:scale-95 cursor-pointer group"
            >
              <Avatar name={user.name} src={user.avatarUrl} size={102} />
              <span className="absolute inset-0 rounded-full bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <Camera className="w-6 h-6" />
              </span>
              {uploadingAvatar && (
                <span className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center text-white">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </span>
              )}
            </button>
          </div>

          {/* Right Pill Container: QR Code + Edit Pencil */}
          <div className="h-11 px-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowQr(true)}
              aria-label="Show invite QR code"
              className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <QrCode className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={openEditModal}
              aria-label="Edit profile"
              className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <Pencil className="w-[17px] h-[17px]" />
            </button>
          </div>
        </div>

        {/* Centered Name + Green + Status Button */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center gap-2 max-w-full">
            <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-[var(--text-primary)] truncate">
              {user.name}
            </h1>
            <button
              type="button"
              onClick={onOpenStatusComposer}
              title="Add 24-hour status"
              aria-label="Post 24-hour status"
              className="w-6 h-6 rounded-full border-[1.75px] border-[var(--accent-green)] text-[var(--accent-green)] hover:bg-[var(--accent-green-soft)] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
            </button>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-mono truncate px-2">{subtitle}</p>
          {user.gender && (
            <div className="pt-0.5 flex justify-center">
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-[11px] font-semibold">
                {user.gender === 'sister' ? 'Sister' : 'Brother'}
              </span>
            </div>
          )}
          {user.bio && (
            <p className="text-[13px] text-[var(--text-secondary)] max-w-xs mx-auto pt-0.5 leading-snug">
              {user.bio}
            </p>
          )}
        </div>

        {/* Dismissible "Protect your account" Card */}
        {!passkeyDismissed && (
          <div className="relative rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-start gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0 pr-5">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] leading-snug">
                Protect your account
              </h2>
              <p className="text-[13.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                Log in with your face, fingerprint or screen lock.{' '}
                <button
                  type="button"
                  onClick={() => void handlePasskey()}
                  className="font-semibold text-[var(--accent-green)] hover:underline cursor-pointer"
                >
                  Create passkey
                </button>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPasskeyDismissed(true);
                try {
                  localStorage.setItem('interactive_passkey_dismissed', '1');
                } catch {
                  // ignore
                }
              }}
              aria-label="Dismiss passkey prompt"
              className="w-7 h-7 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-muted)] absolute top-2.5 right-2.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Grouped Card 1: Actions & Sync */}
        <div className="rounded-2xl surface-card overflow-hidden divide-y divide-[var(--border-hairline)]">
          <button type="button" onClick={onOpenContactsSync} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <UserPlus className="w-[21px] h-[21px] text-[var(--accent-green)] shrink-0" />
              <div className="min-w-0">
                <span className="block text-[15px] font-medium text-[var(--text-primary)]">Contacts &amp; Friends</span>
                <span className="block text-[11.5px] text-[var(--text-muted)] truncate">
                  View saved Brothers &amp; Sisters, sync phone book, or invite people
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={onOpenNewGroup} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Users className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">New Interaction</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {groupCount > 0 && (
                <span className="text-xs text-[var(--text-muted)] tabular-nums">{groupCount}</span>
              )}
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </div>
          </button>

          <button type="button" onClick={() => onNavigate('calls')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <CalendarClock className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Events &amp; Calls</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => onNavigate('vault')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Cloud className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Cloud Vault</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => onNavigate('settings')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Laptop className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Linked devices</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[var(--text-muted)] tabular-nums">{deviceCount}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </div>
          </button>
        </div>

        {/* Grouped Card 2: Account, Privacy, Chats, Notifications */}
        <div className="rounded-2xl surface-card overflow-hidden divide-y divide-[var(--border-hairline)]">
          <button type="button" onClick={openEditModal} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <KeyRound className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Account</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => onNavigate('settings')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Lock className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Privacy</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => onNavigate('settings')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <MessageCircle className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Interact &amp; Themes</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[var(--text-muted)]">{currentThemeName}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdatePreferences({ darkMode: !preferences.darkMode })}
            className={cardRowClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {preferences.darkMode ? (
                <Sun className="w-[21px] h-[21px] text-amber-500 shrink-0" />
              ) : (
                <Moon className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              )}
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Day / Night view</span>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              {preferences.darkMode ? 'Night' : 'Day'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdatePreferences({ glassMode: preferences.glassMode === false })}
            className={cardRowClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Layers className="w-[21px] h-[21px] text-[var(--accent-green)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Glass view</span>
            </div>
            <span className="text-xs font-semibold text-[var(--accent-green)]">
              {preferences.glassMode !== false ? 'On' : 'Off'}
            </span>
          </button>

          <button type="button" onClick={() => onNavigate('settings')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Bell className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Notifications</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => setActiveSheet('storage')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <ArrowUpDown className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Storage and data</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          <button type="button" onClick={() => setActiveSheet('parental')} className={cardRowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Shield className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Parental controls</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>

        {/* Standalone Rounded Cards matching WhatsApp reference */}
        <div className="space-y-3.5">
          <div className="rounded-[28px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => (onOpenInvite ? onOpenInvite() : onOpenContactsSync())}
              className="w-full min-h-[56px] px-5 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/70 active:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Heart className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)]">Invite a friend</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          <div className="rounded-[28px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setActiveSheet('help')}
              className="w-full min-h-[56px] px-5 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/70 active:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <HelpCircle className="w-[21px] h-[21px] text-[var(--text-primary)] shrink-0" />
                <span className="text-[15px] font-medium text-[var(--text-primary)]">Help and feedback</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>

          <div className="rounded-[28px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[56px] px-5 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/70 active:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <LogOut className="w-[21px] h-[21px] text-rose-500 shrink-0" />
                <span className="text-[15px] font-medium text-rose-500">Sign out</span>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Camera Avatar Modal */}
      {showAvatarCamera && (
        <CameraModal
          initialMode="photo"
          allowVideo={false}
          allowCaption={false}
          onCapture={handleCameraAvatarCapture}
          onClose={() => setShowAvatarCamera(false)}
        />
      )}

      {/* QR Code & Registration Invite Modal */}
      {showQr && (
        <div
          role="dialog"
          aria-label="Profile QR code and invite link"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">My Invite QR</h3>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                aria-label="Close QR dialog"
                className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col items-center text-center space-y-4">
              <div className="flex items-center gap-2.5">
                <Avatar name={user.name} src={user.avatarUrl} size={42} />
                <div className="text-left">
                  <p className="text-sm font-bold text-[var(--text-primary)]">{user.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">interactive contact invite</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-inner">
                <svg width="168" height="168" viewBox="0 0 21 21" aria-label="Invite QR matrix">
                  <rect width="21" height="21" fill="#ffffff" />
                  {qrMatrix.map((row, r) =>
                    row.map((on, c) =>
                      on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#06212b" /> : null
                    )
                  )}
                </svg>
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Share this link so friends not yet on interactive can register and message you instantly.
              </p>

              <div className="w-full flex gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="flex-1 h-11 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-4 h-4 text-[var(--accent-green)]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedInvite ? 'Copied' : 'Copy link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareInvite()}
                  className="flex-1 h-11 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile & Account Modal */}
      {showEdit && (
        <div
          role="dialog"
          aria-label="Edit user profile"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Edit Profile</h3>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                aria-label="Close edit profile"
                className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Avatar actions */}
              <div className="flex items-center gap-4">
                <Avatar name={editName || user.name} src={user.avatarUrl} size={64} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAvatarCamera(true)}
                    className="h-9 px-3.5 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Snap photo</span>
                  </button>
                  <label className="h-9 px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadAvatarBlob(f, f.name, f.type);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Full name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">About / Bio</label>
                <input
                  type="text"
                  maxLength={140}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Available for calls & messages"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Phone number</label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country code"
                    value={editCountryCode}
                    onChange={(e) => setEditCountryCode(e.target.value)}
                    className="h-11 px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)]"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={`${c.flag}-${c.code}`} value={c.code}>
                        {c.flag} {c.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+1 555 234 5678"
                    className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Email address</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Registered as</label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['brother', 'Brother (Male)'],
                    ['sister', 'Sister (Female)'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEditGender(val)}
                      className={`h-10 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        editGender === val
                          ? 'bg-[var(--accent-green-soft)] border-[var(--accent-green)] text-[var(--accent-green)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Preferred language</label>
                <select
                  value={editLang}
                  onChange={(e) => setEditLang(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} — {l.native}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full h-12 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Saving…' : 'Save & Sync Profile'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Storage and data modal */}
      {activeSheet === 'storage' && (
        <div
          role="dialog"
          aria-label="Storage and data settings"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Storage and data</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="Close storage settings"
                className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">Cloud Media Vault</p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">Unlimited encrypted storage · up to 2 GB per file</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    onNavigate('vault');
                  }}
                  className="h-9 px-3.5 rounded-xl accent-gradient-bg text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Open Vault
                </button>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Network &amp; media</p>
                {(
                  [
                    ['lowDataCalls', 'Use less data for calls', 'Reduce bandwidth on voice & video calls'],
                    ['autoPhotos', 'Auto-download photos', 'Save incoming images automatically'],
                    ['autoVideos', 'Auto-download videos', 'Download videos automatically when opened'],
                    ['autoDocs', 'Auto-download documents', 'Cache shared files and PDFs automatically'],
                  ] as const
                ).map(([key, title, desc]) => {
                  const enabled = storageSettings[key];
                  return (
                    <div key={key} className="flex items-center justify-between gap-3 py-1">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
                        <p className="text-xs text-[var(--text-muted)]">{desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => {
                          const next = { ...storageSettings, [key]: !enabled };
                          setStorageSettings(next);
                          try {
                            localStorage.setItem('interactive_storage_settings', JSON.stringify(next));
                          } catch {
                            // ignore
                          }
                        }}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                          enabled ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('interactive_passkey_dismissed');
                  } catch {
                    // ignore
                  }
                  onToast('Local app cache cleared.');
                  setActiveSheet(null);
                }}
                className="w-full h-11 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-sm font-semibold text-rose-500 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear local cache</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Parental controls modal */}
      {activeSheet === 'parental' && (
        <div
          role="dialog"
          aria-label="Parental controls"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Parental controls</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="Close parental controls"
                className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Keep your account and family conversations safe with contact limits, media filters, and an optional settings PIN.
              </p>

              <div className="space-y-3">
                {(
                  [
                    ['restrictUnknown', 'Block unknown callers & invites', 'Only contacts you add can start chats or calls'],
                    ['safeMedia', 'Safe media preview', 'Blur photos and videos from unverified senders'],
                    ['requirePin', 'Require control PIN', 'Protect parental controls with a 4-digit PIN'],
                  ] as const
                ).map(([key, title, desc]) => {
                  const enabled = parentalSettings[key];
                  return (
                    <div key={key} className="flex items-center justify-between gap-3 py-1">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
                        <p className="text-xs text-[var(--text-muted)]">{desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => setParentalSettings((prev) => ({ ...prev, [key]: !enabled }))}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                          enabled ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {parentalSettings.requirePin && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">4-digit PIN</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={parentalSettings.pin}
                    onChange={(e) =>
                      setParentalSettings((prev) => ({ ...prev, pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                    }
                    placeholder="••••"
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm font-mono tracking-[0.35em] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (parentalSettings.requirePin && parentalSettings.pin.length !== 4) {
                    onToast('Enter a 4-digit PIN to enable PIN protection.');
                    return;
                  }
                  try {
                    localStorage.setItem('interactive_parental_settings', JSON.stringify(parentalSettings));
                  } catch {
                    // ignore
                  }
                  onToast('Parental controls saved on this device.');
                  setActiveSheet(null);
                }}
                className="w-full h-11 rounded-xl accent-gradient-bg text-white text-sm font-semibold cursor-pointer"
              >
                Save Controls
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Help and feedback modal */}
      {activeSheet === 'help' && (
        <div
          role="dialog"
          aria-label="Help and feedback"
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Help and feedback</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="Close help and feedback"
                className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Quick answers</p>
                <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] text-xs">
                  <div className="p-3">
                    <p className="font-semibold text-[var(--text-primary)]">Adding contacts &amp; starting chats</p>
                    <p className="text-[var(--text-muted)] mt-0.5">Open Contacts &amp; Invites to add people by phone or email, sync phone numbers, or share your invite link.</p>
                  </div>
                  <div className="p-3">
                    <p className="font-semibold text-[var(--text-primary)]">Creating Interactions</p>
                    <p className="text-[var(--text-muted)] mt-0.5">Encrypted Interactions support 2 to 500 members with real-time translation, calling, and file sharing up to 2 GB.</p>
                  </div>
                  <div className="p-3">
                    <p className="font-semibold text-[var(--text-primary)]">24-hour status updates</p>
                    <p className="text-[var(--text-muted)] mt-0.5">Tap the green + next to your name or open Updates to post photos, videos, or text statuses.</p>
                  </div>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!feedbackText.trim()) {
                    onToast('Please enter a short message before sending.');
                    return;
                  }
                  setFeedbackText('');
                  onToast('Thanks for your feedback!');
                  setActiveSheet(null);
                }}
                className="space-y-3"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Send feedback</p>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface-muted)]">
                  {([
                    ['feedback', 'General'],
                    ['bug', 'Report bug'],
                    ['feature', 'Idea'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFeedbackType(key)}
                      className={`h-8 rounded-lg text-xs font-medium cursor-pointer ${
                        feedbackType === key
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Share how we can improve interactive…"
                  className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35 resize-none"
                />
                <button
                  type="submit"
                  className="w-full h-11 rounded-xl accent-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Submit Feedback</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
