export type DisappearingOption = 'off' | '30s' | '5m' | '1h' | '24h' | '7d';

export type ThemeId = 'emerald-ocean' | 'lagoon' | 'forest' | 'cobalt';

export type MessageType = 'text' | 'voice' | 'file' | 'image' | 'video' | 'location' | 'system' | 'call';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  avatarUrl: string;
  language: string;
  bio: string;
  gender?: 'brother' | 'sister';
  publicKeyJwk?: JsonWebKey;
  lastSeen: number;
  online?: boolean;
  isSeedContact?: boolean;
}

export function friendTitleLabel(genderOrRel?: string | null): 'Brother' | 'Sister' | '' {
  if (genderOrRel === 'brother') return 'Brother';
  if (genderOrRel === 'sister') return 'Sister';
  return '';
}

export function formatFriendDisplayName(name: string, genderOrRel?: string | null): string {
  const title = friendTitleLabel(genderOrRel);
  if (!title) return name;
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('brother ') || lower.startsWith('sister ')) return trimmed;
  return `${title} ${trimmed}`;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  durationSec?: number;
  waveform?: number[];
  uploadedAt: number;
  senderId: string;
  conversationId: string;
  encrypted?: boolean;
}

export interface LocationPayload {
  lat: number;
  lng: number;
  accuracy?: number;
  label?: string;
  isLive: boolean;
  liveUntil?: number;
  updatedAt: number;
}

export interface CallLogPayload {
  callType: 'voice' | 'video' | 'screen';
  status: 'completed' | 'missed' | 'ongoing';
  durationSec?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  type: MessageType;
  text: string;
  originalLang?: string;
  ciphertext?: string;
  iv?: string;
  encrypted: boolean;
  attachment?: AttachmentMeta;
  location?: LocationPayload;
  callLog?: CallLogPayload;
  transcript?: string;
  translations?: Record<string, string>;
  reactions?: Record<string, string[]>;
  replyToId?: string;
  createdAt: number;
  expiresAt?: number | null;
  readBy: string[];
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  description?: string;
  avatarUrl?: string;
  memberIds: string[];
  maxMembers: number;
  adminIds: string[];
  disappearing: DisappearingOption;
  encrypted: boolean;
  autoTranslate: boolean;
  defaultTargetLang: string;
  createdAt: number;
  updatedAt: number;
  lastMessage?: {
    text: string;
    senderName: string;
    type: MessageType;
    createdAt: number;
  };
  unreadCount?: number;
  pinned?: boolean;
}

export interface LinkedDevice {
  id: string;
  name: string;
  platform: 'iOS' | 'Android' | 'macOS' | 'Windows' | 'Web';
  location: string;
  lastActive: number;
  current?: boolean;
}

export interface UserPreferences {
  darkMode: boolean;
  theme: ThemeId;
  language: string;
  autoTranslateIncoming: boolean;
  autoTranscribeVoice: boolean;
  notificationsEnabled: boolean;
  readReceipts: boolean;
  defaultDisappearing: DisappearingOption;
  compactMode: boolean;
  glassMode?: boolean;
}

export type StoryType = 'text' | 'image' | 'video';

export interface StoryItem {
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  type: StoryType;
  mediaUrl?: string;
  mimeType?: string;
  text?: string;
  bgGradient?: string;
  fontStyle?: 'sans' | 'display' | 'mono';
  createdAt: number;
  expiresAt: number;
  viewedBy: string[];
  likes: string[];
  durationSec?: number;
}

export interface StoryGroup {
  userId: string;
  userName: string;
  userAvatar: string;
  isMine: boolean;
  hasUnviewed: boolean;
  latestAt: number;
  items: StoryItem[];
}

export interface SyncedContactEntry {
  id: string;
  name: string;
  phone: string;
  email?: string;
  relationship?: 'brother' | 'sister' | 'contact';
  addedManually?: boolean;
  normalizedDigits: string;
  matchedUser?: UserProfile;
  inviteSentAt?: number;
  inviteUrl?: string;
}

export const STORY_GRADIENTS = [
  { id: 'emerald-ocean', label: 'Emerald Ocean', css: 'linear-gradient(155deg, #047857 0%, #0d9488 48%, #0369a1 100%)' },
  { id: 'sunset-pulse', label: 'Sunset Pulse', css: 'linear-gradient(155deg, #f59e0b 0%, #ec4899 52%, #7c3aed 100%)' },
  { id: 'lagoon-deep', label: 'Lagoon Deep', css: 'linear-gradient(155deg, #065f46 0%, #0f766e 50%, #0c4a6e 100%)' },
  { id: 'cobalt-sky', label: 'Cobalt Sky', css: 'linear-gradient(155deg, #1d4ed8 0%, #0284c7 50%, #10b981 100%)' },
  { id: 'obsidian', label: 'Midnight Slate', css: 'linear-gradient(155deg, #0f172a 0%, #1e293b 55%, #0f766e 100%)' },
  { id: 'aurora-berry', label: 'Aurora Berry', css: 'linear-gradient(155deg, #059669 0%, #2563eb 52%, #9333ea 100%)' },
] as const;

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'de', label: 'German', native: 'Deutsch' },
  { code: 'pt', label: 'Portuguese', native: 'Português' },
  { code: 'ja', label: 'Japanese', native: '日本語' },
  { code: 'zh', label: 'Chinese', native: '中文' },
  { code: 'ko', label: 'Korean', native: '한국어' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'it', label: 'Italian', native: 'Italiano' },
  { code: 'sw', label: 'Swahili', native: 'Kiswahili' },
  { code: 'ru', label: 'Russian', native: 'Русский' },
  { code: 'nl', label: 'Dutch', native: 'Nederlands' },
  { code: 'tr', label: 'Turkish', native: 'Türkçe' },
] as const;

export const COUNTRY_CODES = [
  { code: '+1', country: 'US / CA', flag: 'US' },
  { code: '+44', country: 'United Kingdom', flag: 'GB' },
  { code: '+49', country: 'Germany', flag: 'DE' },
  { code: '+33', country: 'France', flag: 'FR' },
  { code: '+34', country: 'Spain', flag: 'ES' },
  { code: '+55', country: 'Brazil', flag: 'BR' },
  { code: '+52', country: 'Mexico', flag: 'MX' },
  { code: '+81', country: 'Japan', flag: 'JP' },
  { code: '+82', country: 'South Korea', flag: 'KR' },
  { code: '+86', country: 'China', flag: 'CN' },
  { code: '+91', country: 'India', flag: 'IN' },
  { code: '+234', country: 'Nigeria', flag: 'NG' },
  { code: '+254', country: 'Kenya', flag: 'KE' },
  { code: '+27', country: 'South Africa', flag: 'ZA' },
  { code: '+971', country: 'UAE', flag: 'AE' },
  { code: '+61', country: 'Australia', flag: 'AU' },
  { code: '+31', country: 'Netherlands', flag: 'NL' },
  { code: '+39', country: 'Italy', flag: 'IT' },
  { code: '+90', country: 'Turkey', flag: 'TR' },
] as const;

export const DISAPPEARING_OPTIONS: { value: DisappearingOption; label: string; shortLabel: string; ms: number | null }[] = [
  { value: 'off', label: 'Off (Keep messages)', shortLabel: 'Off', ms: null },
  { value: '30s', label: '30 seconds', shortLabel: '30s', ms: 30_000 },
  { value: '5m', label: '5 minutes', shortLabel: '5m', ms: 300_000 },
  { value: '1h', label: '1 hour', shortLabel: '1h', ms: 3_600_000 },
  { value: '24h', label: '24 hours', shortLabel: '24h', ms: 86_400_000 },
  { value: '7d', label: '7 days', shortLabel: '7d', ms: 604_800_000 },
];

export const THEMES: { id: ThemeId; name: string; subtitle: string; swatchA: string; swatchB: string }[] = [
  { id: 'emerald-ocean', name: 'Emerald & Ocean', subtitle: 'Balanced green & blue', swatchA: '#059669', swatchB: '#0284c7' },
  { id: 'lagoon', name: 'Lagoon Teal', subtitle: 'Coastal teal & cyan', swatchA: '#0d9488', swatchB: '#0891b2' },
  { id: 'forest', name: 'Nordic Forest', subtitle: 'Deep pine & royal blue', swatchA: '#15803d', swatchB: '#1d4ed8' },
  { id: 'cobalt', name: 'Pacific Cobalt', subtitle: 'Sky blue & seafoam', swatchA: '#0284c7', swatchB: '#059669' },
];

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diff < 604_800_000) {
    return new Date(ts).toLocaleDateString([], { weekday: 'short' });
  }
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
