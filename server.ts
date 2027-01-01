import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Shared Gemini AI clients (server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Types
type DisappearingOption = 'off' | '30s' | '5m' | '1h' | '24h' | '7d';

interface StoredUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  passwordHash: string;
  passwordSalt: string;
  avatarUrl: string;
  language: string;
  bio: string;
  publicKeyJwk?: Record<string, unknown>;
  lastSeen: number;
  isSeedContact?: boolean;
  preferences: {
    darkMode: boolean;
    theme: 'emerald-ocean' | 'lagoon' | 'forest' | 'cobalt';
    language: string;
    autoTranslateIncoming: boolean;
    autoTranscribeVoice: boolean;
    notificationsEnabled: boolean;
    readReceipts: boolean;
    defaultDisappearing: DisappearingOption;
    compactMode: boolean;
  };
  devices: Array<{
    id: string;
    name: string;
    platform: 'iOS' | 'Android' | 'macOS' | 'Windows' | 'Web';
    location: string;
    lastActive: number;
  }>;
}

interface StoredSession {
  token: string;
  userId: string;
  deviceId: string;
  createdAt: number;
  staySignedIn?: boolean;
  expiresAt?: number;
}

interface StoredAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  storedFile: string;
  url: string;
  durationSec?: number;
  waveform?: number[];
  uploadedAt: number;
  senderId: string;
  conversationId: string;
  encrypted?: boolean;
}

interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  type: 'text' | 'voice' | 'file' | 'image' | 'video' | 'location' | 'system' | 'call';
  text: string;
  originalLang?: string;
  ciphertext?: string;
  iv?: string;
  encrypted: boolean;
  attachment?: Omit<StoredAttachment, 'storedFile'>;
  location?: {
    lat: number;
    lng: number;
    accuracy?: number;
    label?: string;
    isLive: boolean;
    liveUntil?: number;
    updatedAt: number;
  };
  callLog?: {
    callType: 'voice' | 'video' | 'screen';
    status: 'completed' | 'missed' | 'ongoing';
    durationSec?: number;
  };
  transcript?: string;
  translations?: Record<string, string>;
  reactions?: Record<string, string[]>;
  replyToId?: string;
  createdAt: number;
  expiresAt?: number | null;
  readBy: string[];
}

interface StoredConversation {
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
  pinned?: boolean;
}

interface StoredStory {
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  type: 'text' | 'image' | 'video';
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

interface StoredSyncedContact {
  id: string;
  name: string;
  phone: string;
  email?: string;
  relationship?: 'brother' | 'sister' | 'contact';
  addedManually?: boolean;
  normalizedDigits: string;
  inviteSentAt?: number;
}

interface Database {
  users: StoredUser[];
  sessions: StoredSession[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  attachments: StoredAttachment[];
  stories?: StoredStory[];
  syncedContacts?: Record<string, StoredSyncedContact[]>;
}

const DISAPPEARING_MS: Record<DisappearingOption, number | null> = {
  off: null,
  '30s': 30_000,
  '5m': 300_000,
  '1h': 3_600_000,
  '24h': 86_400_000,
  '7d': 604_800_000,
};

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const s = salt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, s, 64).toString('hex');
  return { hash, salt: s };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function createInitialDb(): Database {
  const now = Date.now();
  const seedUsers: StoredUser[] = [
    {
      id: 'u_kenji',
      name: 'Kenji Tanaka',
      email: 'kenji@interactive.global',
      phone: '+81 90 4821 3019',
      countryCode: '+81',
      ...(() => {
        const p = hashPassword(crypto.randomBytes(24).toString('hex'));
        return { passwordHash: p.hash, passwordSalt: p.salt };
      })(),
      avatarUrl: '/src/assets/images/avatar_kenji_1798797578742.jpg',
      language: 'ja',
      bio: 'Product Designer · Tokyo, JP',
      lastSeen: now - 40_000,
      isSeedContact: true,
      preferences: {
        darkMode: false,
        theme: 'emerald-ocean',
        language: 'ja',
        autoTranslateIncoming: true,
        autoTranscribeVoice: true,
        notificationsEnabled: true,
        readReceipts: true,
        defaultDisappearing: 'off',
        compactMode: false,
      },
      devices: [],
    },
    {
      id: 'u_amara',
      name: 'Amara Okafor',
      email: 'amara@interactive.global',
      phone: '+234 803 551 7742',
      countryCode: '+234',
      ...(() => {
        const p = hashPassword(crypto.randomBytes(24).toString('hex'));
        return { passwordHash: p.hash, passwordSalt: p.salt };
      })(),
      avatarUrl: '/src/assets/images/avatar_amara_1798797580499.jpg',
      language: 'en',
      bio: 'Systems Architect · Lagos, NG',
      lastSeen: now - 120_000,
      isSeedContact: true,
      preferences: {
        darkMode: true,
        theme: 'lagoon',
        language: 'en',
        autoTranslateIncoming: true,
        autoTranscribeVoice: true,
        notificationsEnabled: true,
        readReceipts: true,
        defaultDisappearing: '24h',
        compactMode: false,
      },
      devices: [],
    },
    {
      id: 'u_sofia',
      name: 'Sofia Mendes',
      email: 'sofia@interactive.global',
      phone: '+55 11 98234 1190',
      countryCode: '+55',
      ...(() => {
        const p = hashPassword(crypto.randomBytes(24).toString('hex'));
        return { passwordHash: p.hash, passwordSalt: p.salt };
      })(),
      avatarUrl: '/src/assets/images/avatar_sofia_1798797580817.jpg',
      language: 'pt',
      bio: 'Creative Director · São Paulo, BR',
      lastSeen: now - 600_000,
      isSeedContact: true,
      preferences: {
        darkMode: false,
        theme: 'emerald-ocean',
        language: 'pt',
        autoTranslateIncoming: true,
        autoTranscribeVoice: true,
        notificationsEnabled: true,
        readReceipts: true,
        defaultDisappearing: 'off',
        compactMode: false,
      },
      devices: [],
    },
    {
      id: 'u_lukas',
      name: 'Lukas Weber',
      email: 'lukas@interactive.global',
      phone: '+49 170 924 6103',
      countryCode: '+49',
      ...(() => {
        const p = hashPassword(crypto.randomBytes(24).toString('hex'));
        return { passwordHash: p.hash, passwordSalt: p.salt };
      })(),
      avatarUrl: '/src/assets/images/avatar_lukas_1798797580889.jpg',
      language: 'de',
      bio: 'Encryption Engineer · Berlin, DE',
      lastSeen: now - 1_800_000,
      isSeedContact: true,
      preferences: {
        darkMode: true,
        theme: 'forest',
        language: 'de',
        autoTranslateIncoming: false,
        autoTranscribeVoice: true,
        notificationsEnabled: true,
        readReceipts: true,
        defaultDisappearing: '7d',
        compactMode: false,
      },
      devices: [],
    },
  ];

  return {
    users: seedUsers,
    sessions: [],
    conversations: [],
    messages: [],
    attachments: [],
    stories: [],
    syncedContacts: {},
  };
}

let db: Database;

function ensureSeedStories(target: Database): void {
  if (!target.stories) target.stories = [];
  if (!target.syncedContacts) target.syncedContacts = {};
  const now = Date.now();
  const active = target.stories.filter((s) => s.expiresAt > now);
  if (active.length > 0) return;

  target.stories = [
    {
      id: 'st_seed_kenji',
      userId: 'u_kenji',
      userName: 'Kenji Tanaka',
      userAvatar: '/src/assets/images/avatar_kenji_1798797578742.jpg',
      type: 'text',
      text: 'Morning sync from Tokyo ☕ Testing real-time encrypted group calls on interactive!',
      bgGradient: 'linear-gradient(155deg, #047857 0%, #0d9488 48%, #0369a1 100%)',
      fontStyle: 'display',
      createdAt: now - 3_600_000 * 2,
      expiresAt: now + 3_600_000 * 22,
      viewedBy: [],
      likes: ['u_amara'],
    },
    {
      id: 'st_seed_sofia',
      userId: 'u_sofia',
      userName: 'Sofia Mendes',
      userAvatar: '/src/assets/images/avatar_sofia_1798797580817.jpg',
      type: 'image',
      mediaUrl: '/src/assets/images/media_office_collab_1798797579682.jpg',
      mimeType: 'image/jpeg',
      text: 'Coastal studio session · Live screen sharing & 2 GB uploads flowing smoothly.',
      createdAt: now - 3_600_000 * 4,
      expiresAt: now + 3_600_000 * 20,
      viewedBy: [],
      likes: ['u_kenji', 'u_lukas'],
    },
    {
      id: 'st_seed_amara',
      userId: 'u_amara',
      userName: 'Amara Okafor',
      userAvatar: '/src/assets/images/avatar_amara_1798797580499.jpg',
      type: 'text',
      text: 'Shipping faster with end-to-end encrypted voice notes and live transcription 🌍',
      bgGradient: 'linear-gradient(155deg, #f59e0b 0%, #ec4899 52%, #7c3aed 100%)',
      fontStyle: 'sans',
      createdAt: now - 3_600_000 * 6,
      expiresAt: now + 3_600_000 * 18,
      viewedBy: [],
      likes: [],
    },
  ];
}

function loadDb(): Database {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Database;
      ensureSeedStories(parsed);
      return parsed;
    }
  } catch (err) {
    console.error('Failed to read store.json, recreating initial store:', err);
  }
  const initial = createInitialDb();
  ensureSeedStories(initial);
  saveDb(initial);
  return initial;
}

let saveTimer: NodeJS.Timeout | null = null;
function saveDb(target: Database = db, immediate = false): void {
  const write = () => {
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(target, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  };
  if (immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    write();
    return;
  }
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      write();
    } catch (err) {
      console.error('Failed saving DB:', err);
    }
  }, 150);
}

db = loadDb();

// Ensure new users get starter global conversations so they immediately see multilingual chat, media, live location & encryption in action
function provisionStarterConversationsForUser(user: StoredUser): void {
  const now = Date.now();
  const hasAny = db.conversations.some((c) => c.memberIds.includes(user.id));
  if (hasAny) return;

  const groupId = `grp_global_${user.id}`;
  const dmKenjiId = `dm_${user.id}_kenji`;
  const dmAmaraId = `dm_${user.id}_amara`;
  const dmSofiaId = `dm_${user.id}_sofia`;

  const starterConvs: StoredConversation[] = [
    {
      id: groupId,
      type: 'group',
      title: 'Ummah Lounge',
      description: 'Real-time Islamic discussion open to signed-in members. For private 1-on-1 chat, add someone as a Brother or Sister first.',
      avatarUrl: '/src/assets/images/media_office_collab_1798797579682.jpg',
      memberIds: [user.id, 'u_kenji', 'u_amara', 'u_sofia', 'u_lukas'],
      maxMembers: 500,
      adminIds: [user.id, 'u_amara'],
      disappearing: 'off',
      encrypted: true,
      autoTranslate: true,
      defaultTargetLang: user.language || 'en',
      createdAt: now - 86_400_000 * 3,
      updatedAt: now - 120_000,
      pinned: true,
    },
    {
      id: dmKenjiId,
      type: 'direct',
      title: 'Kenji Tanaka',
      memberIds: [user.id, 'u_kenji'],
      maxMembers: 2,
      adminIds: [user.id, 'u_kenji'],
      disappearing: '24h',
      encrypted: true,
      autoTranslate: true,
      defaultTargetLang: user.language || 'en',
      createdAt: now - 86_400_000 * 2,
      updatedAt: now - 420_000,
    },
    {
      id: dmAmaraId,
      type: 'direct',
      title: 'Amara Okafor',
      memberIds: [user.id, 'u_amara'],
      maxMembers: 2,
      adminIds: [user.id, 'u_amara'],
      disappearing: 'off',
      encrypted: true,
      autoTranslate: false,
      defaultTargetLang: user.language || 'en',
      createdAt: now - 86_400_000,
      updatedAt: now - 1_500_000,
    },
    {
      id: dmSofiaId,
      type: 'direct',
      title: 'Sofia Mendes',
      memberIds: [user.id, 'u_sofia'],
      maxMembers: 2,
      adminIds: [user.id, 'u_sofia'],
      disappearing: '7d',
      encrypted: true,
      autoTranslate: true,
      defaultTargetLang: user.language || 'en',
      createdAt: now - 86_400_000 * 2,
      updatedAt: now - 3_600_000,
    },
  ];

  const starterMessages: StoredMessage[] = [
    {
      id: `m_${user.id}_1`,
      conversationId: groupId,
      senderId: 'u_amara',
      senderName: 'Amara Okafor',
      senderAvatar: '/src/assets/images/avatar_amara_1798797580499.jpg',
      type: 'text',
      text: 'Welcome to Ummah Lounge! Real-time Islamic discussion open to signed-in members. Group chats support 3 to 500 members. For private 1-on-1 chat, add someone as a Brother or Sister first.',
      originalLang: 'en',
      encrypted: true,
      createdAt: now - 3_900_000,
      readBy: [user.id, 'u_amara', 'u_kenji'],
    },
    {
      id: `m_${user.id}_2`,
      conversationId: groupId,
      senderId: 'u_sofia',
      senderName: 'Sofia Mendes',
      senderAvatar: '/src/assets/images/avatar_sofia_1798797580817.jpg',
      type: 'image',
      text: 'Olá equipe! Acabei de enviar as fotos do nosso espaço de trabalho costeiro. Podemos fazer a chamada de vídeo com compartilhamento de tela em 15 minutos?',
      originalLang: 'pt',
      encrypted: true,
      attachment: {
        id: `att_seed_${user.id}_studio`,
        name: 'coastal-studio-session.jpg',
        mimeType: 'image/jpeg',
        size: 1_840_220,
        url: '/src/assets/images/media_office_collab_1798797579682.jpg',
        uploadedAt: now - 2_800_000,
        senderId: 'u_sofia',
        conversationId: groupId,
        encrypted: true,
      },
      createdAt: now - 2_800_000,
      readBy: ['u_sofia', 'u_amara'],
    },
    {
      id: `m_${user.id}_3`,
      conversationId: groupId,
      senderId: 'u_lukas',
      senderName: 'Lukas Weber',
      senderAvatar: '/src/assets/images/avatar_lukas_1798797580889.jpg',
      type: 'text',
      text: 'Perfekt! Die neue Ende-zu-Ende-Verschlüsselung ist auf macOS, Windows, iOS und Android synchronisiert. Klickt einfach auf Übersetzen, wenn ihr es auf eurer Sprache lesen möchtet.',
      originalLang: 'de',
      encrypted: true,
      createdAt: now - 1_200_000,
      readBy: ['u_lukas'],
    },
    {
      id: `m_${user.id}_4`,
      conversationId: groupId,
      senderId: 'u_kenji',
      senderName: 'Kenji Tanaka',
      senderAvatar: '/src/assets/images/avatar_kenji_1798797578742.jpg',
      type: 'location',
      text: 'Sharing my live studio location in Shibuya for the handoff meetup.',
      originalLang: 'en',
      encrypted: true,
      location: {
        lat: 35.6595,
        lng: 139.7004,
        accuracy: 12,
        label: 'Shibuya Crossing Studio, Tokyo',
        isLive: true,
        liveUntil: now + 3_600_000 * 4,
        updatedAt: now - 120_000,
      },
      createdAt: now - 120_000,
      readBy: ['u_kenji'],
    },
    {
      id: `m_${user.id}_k1`,
      conversationId: dmKenjiId,
      senderId: 'u_kenji',
      senderName: 'Kenji Tanaka',
      senderAvatar: '/src/assets/images/avatar_kenji_1798797578742.jpg',
      type: 'text',
      text: 'こんにちは！モバイルとデスクトップ間の自動同期がとても快適です。2GBまでのファイル転送も問題なく動いていますか？',
      originalLang: 'ja',
      encrypted: true,
      createdAt: now - 420_000,
      expiresAt: now + 86_400_000,
      readBy: ['u_kenji'],
    },
    {
      id: `m_${user.id}_a1`,
      conversationId: dmAmaraId,
      senderId: 'u_amara',
      senderName: 'Amara Okafor',
      senderAvatar: '/src/assets/images/avatar_amara_1798797580499.jpg',
      type: 'call',
      text: 'Encrypted video call · 18m 42s',
      encrypted: true,
      callLog: {
        callType: 'video',
        status: 'completed',
        durationSec: 1122,
      },
      createdAt: now - 1_500_000,
      readBy: [user.id, 'u_amara'],
    },
    {
      id: `m_${user.id}_s1`,
      conversationId: dmSofiaId,
      senderId: 'u_sofia',
      senderName: 'Sofia Mendes',
      senderAvatar: '/src/assets/images/avatar_sofia_1798797580817.jpg',
      type: 'text',
      text: 'Oi! Adorei o novo tema verde e azul no modo escuro. Me avisa quando estiver livre para revisar os protótipos!',
      originalLang: 'pt',
      encrypted: true,
      createdAt: now - 3_600_000,
      expiresAt: now + 604_800_000,
      readBy: ['u_sofia'],
    },
  ];

  db.conversations.push(...starterConvs);
  db.messages.push(...starterMessages);
  saveDb(db, true);
}

// Helpers to sanitize user objects before sending to client
function toPublicUser(u: StoredUser, onlineSet: Set<string>) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    countryCode: u.countryCode,
    avatarUrl: u.avatarUrl,
    language: u.language,
    bio: u.bio,
    publicKeyJwk: u.publicKeyJwk,
    lastSeen: u.lastSeen,
    online: onlineSet.has(u.id) || Boolean(u.isSeedContact && (u.id === 'u_kenji' || u.id === 'u_amara')),
    isSeedContact: u.isSeedContact,
  };
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function getAuthToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.interactive_session || null;
}

function isHttpsRequest(req: Request): boolean {
  const fwd = String(req.headers['x-forwarded-proto'] || '').split(',')[0]?.trim().toLowerCase();
  return req.secure || fwd === 'https';
}

function getRequestOrigin(req: Request): string {
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const STAY_SIGNED_IN_MS = 365 * ONE_DAY_MS;

function setSessionCookie(req: Request, res: Response, token: string, staySignedIn: boolean): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `interactive_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) attrs.push('Secure');
  if (staySignedIn) attrs.push(`Max-Age=${Math.floor(STAY_SIGNED_IN_MS / 1000)}`);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    'interactive_session=',
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getAuthenticatedUser(req: Request): { user: StoredUser; session: StoredSession } | null {
  const token = getAuthToken(req);
  if (!token) return null;
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return null;
  if (session.expiresAt && session.expiresAt < Date.now()) {
    db.sessions = db.sessions.filter((s) => s.token !== token);
    saveDb();
    return null;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return { user, session };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authSession?: StoredSession;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const auth = getAuthenticatedUser(req);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  req.authUser = auth.user;
  req.authSession = auth.session;
  next();
}

function detectPlatform(userAgent = ''): 'iOS' | 'Android' | 'macOS' | 'Windows' | 'Web' {
  const ua = userAgent.toLowerCase();
  if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macOS';
  if (ua.includes('windows')) return 'Windows';
  return 'Web';
}

// Express App
const app = express();
app.use(express.json({ limit: '25mb' }));

// File upload storage (supports single upload + chunked uploads up to 2GB)
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${safeName}`);
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

const chunkSessions = new Map<
  string,
  {
    id: string;
    filePath: string;
    storedFile: string;
    name: string;
    mimeType: string;
    totalSize: number;
    receivedBytes: number;
    senderId: string;
    conversationId: string;
    encrypted: boolean;
  }
>();

// WebSocket hub (noServer so non-/ws upgrades such as Vite HMR are never aborted with 400)
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  } catch {
    socket.destroy();
  }
});

interface ClientConn {
  ws: WebSocket;
  userId: string;
  deviceId: string;
}

const clients = new Set<ClientConn>();

function getOnlineUserIds(): Set<string> {
  const s = new Set<string>();
  for (const c of clients) s.add(c.userId);
  return s;
}

function sendToUser(userId: string, event: string, payload: unknown): void {
  const data = JSON.stringify({ event, payload });
  for (const c of clients) {
    if (c.userId === userId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(data);
    }
  }
}

function sendToConversation(conversationId: string, event: string, payload: unknown, excludeWs?: WebSocket): void {
  const conv = db.conversations.find((c) => c.id === conversationId);
  if (!conv) return;
  const memberSet = new Set(conv.memberIds);
  const data = JSON.stringify({ event, payload });
  for (const c of clients) {
    if (memberSet.has(c.userId) && c.ws !== excludeWs && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(data);
    }
  }
}

function broadcastPresence(): void {
  const onlineIds = Array.from(getOnlineUserIds());
  const data = JSON.stringify({ event: 'presence:update', payload: { onlineIds } });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(data);
    }
  }
}

wss.on('connection', (ws, req) => {
  let conn: ClientConn | null = null;

  // Support auth token via query string or cookie
  const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
  const tokenFromQuery = url.searchParams.get('token');
  const tokenFromCookie = parseCookies(req.headers.cookie).interactive_session;
  const initialToken = tokenFromQuery || tokenFromCookie;

  if (initialToken) {
    const session = db.sessions.find((s) => s.token === initialToken);
    if (session) {
      conn = { ws, userId: session.userId, deviceId: session.deviceId };
      clients.add(conn);
      const user = db.users.find((u) => u.id === session.userId);
      if (user) {
        user.lastSeen = Date.now();
        saveDb();
      }
      ws.send(JSON.stringify({ event: 'connected', payload: { userId: session.userId, onlineIds: Array.from(getOnlineUserIds()) } }));
      broadcastPresence();
    }
  }

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { event: string; payload?: Record<string, unknown> };
      const { event, payload = {} } = msg;

      if (event === 'auth' && typeof payload.token === 'string') {
        const session = db.sessions.find((s) => s.token === payload.token);
        if (!session) {
          ws.send(JSON.stringify({ event: 'error', payload: { message: 'Invalid session' } }));
          return;
        }
        if (conn) clients.delete(conn);
        conn = { ws, userId: session.userId, deviceId: session.deviceId };
        clients.add(conn);
        ws.send(JSON.stringify({ event: 'connected', payload: { userId: session.userId, onlineIds: Array.from(getOnlineUserIds()) } }));
        broadcastPresence();
        return;
      }

      if (!conn) return;

      if (event === 'typing') {
        const conversationId = String(payload.conversationId || '');
        const isTyping = Boolean(payload.isTyping);
        const user = db.users.find((u) => u.id === conn!.userId);
        if (conversationId && user) {
          sendToConversation(
            conversationId,
            'typing',
            { conversationId, userId: user.id, userName: user.name, isTyping },
            ws
          );
        }
        return;
      }

      if (event === 'location:update') {
        const messageId = String(payload.messageId || '');
        const conversationId = String(payload.conversationId || '');
        const lat = Number(payload.lat);
        const lng = Number(payload.lng);
        const accuracy = payload.accuracy ? Number(payload.accuracy) : undefined;
        const m = db.messages.find((x) => x.id === messageId && x.senderId === conn!.userId);
        if (m && m.location && Number.isFinite(lat) && Number.isFinite(lng)) {
          m.location.lat = lat;
          m.location.lng = lng;
          if (accuracy) m.location.accuracy = accuracy;
          m.location.updatedAt = Date.now();
          saveDb();
          sendToConversation(conversationId, 'location:updated', {
            messageId,
            conversationId,
            location: m.location,
          });
        }
        return;
      }

      // Real WebRTC Signaling relay
      if (event.startsWith('call:')) {
        const conversationId = String(payload.conversationId || '');
        const targetUserId = payload.targetUserId ? String(payload.targetUserId) : null;
        const sender = db.users.find((u) => u.id === conn!.userId);
        const outgoing = {
          ...payload,
          fromUserId: conn.userId,
          fromUserName: sender?.name || 'Member',
          fromUserAvatar: sender?.avatarUrl || '',
        };
        if (targetUserId) {
          sendToUser(targetUserId, event, outgoing);
        } else if (conversationId) {
          sendToConversation(conversationId, event, outgoing, ws);
        }
      }
    } catch (err) {
      console.error('WS message error:', err);
    }
  });

  ws.on('close', () => {
    if (conn) {
      clients.delete(conn);
      const user = db.users.find((u) => u.id === conn!.userId);
      if (user) {
        user.lastSeen = Date.now();
        saveDb();
      }
      broadcastPresence();
    }
  });
});

// Periodically expire disappearing messages across all synced clients
setInterval(() => {
  const now = Date.now();
  const expired = db.messages.filter((m) => m.expiresAt && m.expiresAt <= now);
  if (expired.length === 0) return;
  const expiredIds = new Set(expired.map((m) => m.id));
  db.messages = db.messages.filter((m) => !expiredIds.has(m.id));
  saveDb();
  for (const m of expired) {
    sendToConversation(m.conversationId, 'message:expired', {
      messageId: m.id,
      conversationId: m.conversationId,
    });
  }
  if (db.stories) {
    const expiredStories = db.stories.filter((s) => s.expiresAt <= now);
    if (expiredStories.length > 0) {
      const expSet = new Set(expiredStories.map((s) => s.id));
      db.stories = db.stories.filter((s) => !expSet.has(s.id));
      saveDb();
    }
  }
}, 5000);

// ========================
// AUTH ROUTES
// ========================
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { name, email, phone, countryCode, password, language, publicKeyJwk, registerMethod, staySignedIn } = req.body ?? {};
  const keepSignedIn = staySignedIn !== false;
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCountryCode = String(countryCode || '+1').trim();
  const cleanPhoneRaw = String(phone || '').trim();
  const cleanPassword = String(password || '');
  const cleanLang = String(language || 'en').trim();
  const usePhone = registerMethod === 'phone' || (!cleanEmail && cleanPhoneRaw.length > 0);
  const useEmail = !usePhone;

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (useEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const digits = cleanPhoneRaw.replace(/[^\d]/g, '');
  if (usePhone && (digits.length < 6 || digits.length > 15)) {
    res.status(400).json({ error: 'Please enter a valid phone number.' });
    return;
  }
  if (cleanPassword.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  const fullPhone = usePhone
    ? cleanPhoneRaw.startsWith('+')
      ? cleanPhoneRaw
      : `${cleanCountryCode} ${cleanPhoneRaw}`
    : '';
  const finalEmail = useEmail ? cleanEmail : '';

  const fullPhoneDigits = fullPhone.replace(/[^\d]/g, '');
  const existing = db.users.find(
    (u) =>
      (finalEmail && u.email && u.email === finalEmail) ||
      (fullPhoneDigits.length >= 6 && u.phone && u.phone.replace(/[^\d]/g, '') === fullPhoneDigits)
  );
  if (existing) {
    res.status(409).json({
      error: usePhone
        ? 'An account with this phone number already exists.'
        : 'An account with this email address already exists.',
    });
    return;
  }

  const { hash, salt } = hashPassword(cleanPassword);
  const now = Date.now();
  const deviceId = `dev_${crypto.randomBytes(6).toString('hex')}`;
  const platform = detectPlatform(req.headers['user-agent']);

  const newUser: StoredUser = {
    id: `u_${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    email: finalEmail,
    phone: fullPhone,
    countryCode: usePhone ? cleanCountryCode : '',
    passwordHash: hash,
    passwordSalt: salt,
    avatarUrl: '',
    language: cleanLang,
    bio: `Available on interactive`,
    publicKeyJwk: publicKeyJwk && typeof publicKeyJwk === 'object' ? publicKeyJwk : undefined,
    lastSeen: now,
    preferences: {
      darkMode: false,
      theme: 'emerald-ocean',
      language: cleanLang,
      autoTranslateIncoming: false,
      autoTranscribeVoice: true,
      notificationsEnabled: true,
      readReceipts: true,
      defaultDisappearing: 'off',
      compactMode: false,
    },
    devices: [
      {
        id: deviceId,
        name: `${platform} Browser`,
        platform,
        location: 'Current session',
        lastActive: now,
      },
    ],
  };

  db.users.push(newUser);
  provisionStarterConversationsForUser(newUser);

  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({
    token,
    userId: newUser.id,
    deviceId,
    createdAt: now,
    staySignedIn: keepSignedIn,
    expiresAt: now + (keepSignedIn ? STAY_SIGNED_IN_MS : ONE_DAY_MS),
  });
  saveDb(db, true);

  setSessionCookie(req, res, token, keepSignedIn);
  res.status(201).json({
    token,
    staySignedIn: keepSignedIn,
    user: toPublicUser(newUser, getOnlineUserIds()),
    preferences: newUser.preferences,
    devices: newUser.devices.map((d) => ({ ...d, current: d.id === deviceId })),
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { identifier, password, staySignedIn } = req.body ?? {};
  const keepSignedIn = staySignedIn !== false;
  const cleanId = String(identifier || '').trim().toLowerCase();
  const cleanDigits = cleanId.replace(/[^\d]/g, '');
  const cleanPassword = String(password || '');

  if (!cleanId || !cleanPassword) {
    res.status(400).json({ error: 'Please enter your email or phone number and password.' });
    return;
  }

  const user = db.users.find(
    (u) =>
      !u.isSeedContact &&
      ((u.email && u.email === cleanId) ||
        (cleanDigits.length >= 6 && u.phone && u.phone.replace(/[^\d]/g, '') === cleanDigits))
  );

  if (!user || !verifyPassword(cleanPassword, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'Invalid credentials. Please check your email/phone and password.' });
    return;
  }

  const now = Date.now();
  const deviceId = `dev_${crypto.randomBytes(6).toString('hex')}`;
  const platform = detectPlatform(req.headers['user-agent']);
  user.devices.unshift({
    id: deviceId,
    name: `${platform} Session`,
    platform,
    location: 'Synced via internet',
    lastActive: now,
  });
  user.devices = user.devices.slice(0, 10);
  user.lastSeen = now;

  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({
    token,
    userId: user.id,
    deviceId,
    createdAt: now,
    staySignedIn: keepSignedIn,
    expiresAt: now + (keepSignedIn ? STAY_SIGNED_IN_MS : ONE_DAY_MS),
  });
  saveDb(db, true);

  setSessionCookie(req, res, token, keepSignedIn);
  res.json({
    token,
    staySignedIn: keepSignedIn,
    user: toPublicUser(user, getOnlineUserIds()),
    preferences: user.preferences,
    devices: user.devices.map((d) => ({ ...d, current: d.id === deviceId })),
  });
});

app.post('/api/auth/google', (req: Request, res: Response) => {
  const { uid, name, email, phone, countryCode, avatarUrl, language, publicKeyJwk, staySignedIn } = req.body ?? {};
  const keepSignedIn = staySignedIn !== false;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || 'Google User').trim().slice(0, 64);
  const cleanUid = String(uid || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);

  if (!cleanEmail || !cleanUid) {
    res.status(400).json({ error: 'Valid Google account email and UID are required.' });
    return;
  }

  const now = Date.now();
  const deviceId = `dev_${crypto.randomBytes(6).toString('hex')}`;
  const platform = detectPlatform(req.headers['user-agent']);

  let user = db.users.find((u) => !u.isSeedContact && (u.id === `fb_${cleanUid}` || u.email === cleanEmail));
  if (!user) {
    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
    user = {
      id: `fb_${cleanUid}`,
      name: cleanName,
      email: cleanEmail,
      phone: String(phone || '+1 000 000 0000').trim(),
      countryCode: String(countryCode || '+1').trim(),
      passwordHash: hash,
      passwordSalt: salt,
      avatarUrl: String(avatarUrl || '').slice(0, 512),
      language: String(language || 'en').slice(0, 10),
      bio: 'Available on interactive',
      publicKeyJwk: publicKeyJwk && typeof publicKeyJwk === 'object' ? publicKeyJwk : undefined,
      lastSeen: now,
      preferences: {
        darkMode: false,
        theme: 'emerald-ocean',
        language: String(language || 'en').slice(0, 10),
        autoTranslateIncoming: false,
        autoTranscribeVoice: true,
        notificationsEnabled: true,
        readReceipts: true,
        defaultDisappearing: 'off',
        compactMode: false,
      },
      devices: [],
    };
    db.users.push(user);
    provisionStarterConversationsForUser(user);
  } else {
    if (avatarUrl && !user.avatarUrl) user.avatarUrl = String(avatarUrl).slice(0, 512);
    if (phone && String(phone).trim()) user.phone = String(phone).trim();
    user.lastSeen = now;
  }

  user.devices.unshift({
    id: deviceId,
    name: `${platform} Google Sync`,
    platform,
    location: 'Cloud synced',
    lastActive: now,
  });
  user.devices = user.devices.slice(0, 10);

  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({
    token,
    userId: user.id,
    deviceId,
    createdAt: now,
    staySignedIn: keepSignedIn,
    expiresAt: now + (keepSignedIn ? STAY_SIGNED_IN_MS : ONE_DAY_MS),
  });
  saveDb(db, true);

  setSessionCookie(req, res, token, keepSignedIn);
  res.json({
    token,
    staySignedIn: keepSignedIn,
    user: toPublicUser(user, getOnlineUserIds()),
    preferences: user.preferences,
    devices: user.devices.map((d) => ({ ...d, current: d.id === deviceId })),
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = getAuthToken(req);
  if (token) {
    db.sessions = db.sessions.filter((s) => s.token !== token);
    saveDb(db, true);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const session = req.authSession!;
  // Extend persistent sessions automatically on active return visits
  if (session.staySignedIn !== false) {
    const newExpiry = Date.now() + STAY_SIGNED_IN_MS;
    if (!session.expiresAt || newExpiry - session.expiresAt > ONE_DAY_MS) {
      session.expiresAt = newExpiry;
      saveDb();
    }
    setSessionCookie(req, res, session.token, true);
  }
  res.json({
    user: toPublicUser(user, getOnlineUserIds()),
    preferences: user.preferences,
    devices: user.devices.map((d) => ({ ...d, current: d.id === session.deviceId })),
    staySignedIn: session.staySignedIn !== false,
  });
});

app.patch('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const { name, bio, language, avatarUrl, phone, countryCode, email, preferences } = req.body ?? {};
  if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim().slice(0, 64);
  if (typeof bio === 'string') user.bio = bio.trim().slice(0, 140);
  if (typeof language === 'string' && language.trim()) user.language = language.trim().slice(0, 10);
  if (typeof avatarUrl === 'string' && avatarUrl.length <= 512) user.avatarUrl = avatarUrl.trim();
  if (typeof phone === 'string') {
    const cleanPhone = phone.trim().slice(0, 32);
    if (cleanPhone.length === 0 || cleanPhone.replace(/[^\d]/g, '').length >= 6) {
      user.phone = cleanPhone;
    }
  }
  if (typeof countryCode === 'string') user.countryCode = countryCode.trim().slice(0, 8);
  if (typeof email === 'string') {
    const cleanEmail = email.trim().toLowerCase().slice(0, 120);
    if (cleanEmail.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      user.email = cleanEmail;
    }
  }
  if (preferences && typeof preferences === 'object') {
    user.preferences = { ...user.preferences, ...preferences };
  }
  saveDb(db, true);
  sendToUser(user.id, 'preferences:updated', { preferences: user.preferences, user: toPublicUser(user, getOnlineUserIds()) });
  res.json({
    user: toPublicUser(user, getOnlineUserIds()),
    preferences: user.preferences,
  });
});

app.delete('/api/devices/:deviceId', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const deviceId = req.params.deviceId;
  user.devices = user.devices.filter((d) => d.id !== deviceId);
  db.sessions = db.sessions.filter((s) => !(s.userId === user.id && s.deviceId === deviceId));
  saveDb(db, true);
  res.json({
    devices: user.devices.map((d) => ({ ...d, current: d.id === req.authSession!.deviceId })),
  });
});

// ========================
// CONTACTS & CONVERSATIONS
// ========================
app.get('/api/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
  const onlineSet = getOnlineUserIds();
  const q = String(req.query.q || '').trim().toLowerCase();
  const list = db.users
    .filter((u) => u.id !== req.authUser!.id)
    .filter(
      (u) =>
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
    )
    .map((u) => toPublicUser(u, onlineSet));
  res.json({ contacts: list });
});

function matchPhoneDigits(a: string, b: string): boolean {
  const da = a.replace(/[^\d]/g, '');
  const dbDigits = b.replace(/[^\d]/g, '');
  if (da.length < 6 || dbDigits.length < 6) return false;
  if (da === dbDigits) return true;
  const tail = Math.min(9, da.length, dbDigits.length);
  return da.slice(-tail) === dbDigits.slice(-tail);
}

function hydrateSyncedContacts(userId: string, baseOrigin: string) {
  const onlineSet = getOnlineUserIds();
  const entries = db.syncedContacts?.[userId] || [];
  const otherUsers = db.users.filter((u) => u.id !== userId);
  const currentUser = db.users.find((u) => u.id === userId);
  const refName = encodeURIComponent(currentUser?.name || 'A friend');

  return entries.map((entry) => {
    const matchedByPhone = entry.phone ? otherUsers.find((u) => u.phone && matchPhoneDigits(u.phone, entry.phone)) : undefined;
    const matchedByEmail = entry.email
      ? otherUsers.find((u) => u.email && u.email.toLowerCase() === entry.email!.toLowerCase())
      : undefined;
    const matched = matchedByPhone || matchedByEmail;
    const phoneParam = entry.phone ? `&phone=${encodeURIComponent(entry.phone)}` : '';
    const emailParam = entry.email ? `&email=${encodeURIComponent(entry.email)}` : '';
    return {
      ...entry,
      matchedUser: matched ? toPublicUser(matched, onlineSet) : undefined,
      inviteUrl: matched
        ? undefined
        : `${baseOrigin}/?invite=${encodeURIComponent(entry.id)}${phoneParam}${emailParam}&ref=${refName}`,
    };
  });
}

app.get('/api/contacts/synced', requireAuth, (req: AuthedRequest, res: Response) => {
  const baseOrigin = getRequestOrigin(req);
  const list = hydrateSyncedContacts(req.authUser!.id, baseOrigin);
  res.json({
    synced: list,
    matched: list.filter((x) => Boolean(x.matchedUser)),
    unregistered: list.filter((x) => !x.matchedUser),
  });
});

app.post('/api/contacts/sync', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const rawContacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
  if (!db.syncedContacts) db.syncedContacts = {};
  const existing = db.syncedContacts[uid] || [];
  const byKey = new Map<string, StoredSyncedContact>();
  for (const e of existing) {
    const key = e.normalizedDigits ? `p:${e.normalizedDigits.slice(-9)}` : `e:${(e.email || '').toLowerCase()}`;
    byKey.set(key, e);
  }

  for (const c of rawContacts.slice(0, 500)) {
    const phone = String(c?.phone || '').trim().slice(0, 32);
    const digits = phone.replace(/[^\d]/g, '');
    const email = String(c?.email || '').trim().toLowerCase().slice(0, 120);
    if (digits.length < 6 && !email) continue;
    const key = digits.length >= 6 ? `p:${digits.slice(-9)}` : `e:${email}`;
    const cleanName = String(c?.name || phone || email).trim().slice(0, 64);
    const prev = byKey.get(key);
    byKey.set(key, {
      id: prev?.id || `sc_${crypto.randomBytes(5).toString('hex')}`,
      name: cleanName || prev?.name || phone || email,
      phone: phone || prev?.phone || '',
      email: email || prev?.email || undefined,
      relationship: prev?.relationship || 'contact',
      addedManually: prev?.addedManually,
      normalizedDigits: digits || prev?.normalizedDigits || '',
      inviteSentAt: prev?.inviteSentAt,
    });
  }

  db.syncedContacts[uid] = Array.from(byKey.values());
  saveDb(db, true);

  const baseOrigin = getRequestOrigin(req);
  const list = hydrateSyncedContacts(uid, baseOrigin);
  res.json({
    synced: list,
    matched: list.filter((x) => Boolean(x.matchedUser)),
    unregistered: list.filter((x) => !x.matchedUser),
  });
});

app.post('/api/contacts/add', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const { name, phone, countryCode, email, relationship, userId } = req.body ?? {};
  const rel: 'brother' | 'sister' | 'contact' =
    relationship === 'brother' || relationship === 'sister' ? relationship : 'contact';

  let cleanPhone = String(phone || '').trim().slice(0, 32);
  let cleanEmail = String(email || '').trim().toLowerCase().slice(0, 120);
  let cleanName = String(name || '').trim().slice(0, 64);

  if (userId) {
    const target = db.users.find((u) => u.id === String(userId) && u.id !== uid);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    cleanName = cleanName || target.name;
    cleanPhone = cleanPhone || target.phone;
    cleanEmail = cleanEmail || target.email;
  }

  const digits = cleanPhone.replace(/[^\d]/g, '');
  if (digits.length >= 6 && !cleanPhone.startsWith('+') && countryCode) {
    cleanPhone = `${String(countryCode).trim()} ${cleanPhone}`;
  }

  const hasValidPhone = digits.length >= 6;
  const hasValidEmail = Boolean(cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));
  if (!hasValidPhone && !hasValidEmail) {
    res.status(400).json({ error: 'Enter a valid phone number or email address.' });
    return;
  }
  if (!cleanName) cleanName = hasValidPhone ? cleanPhone : cleanEmail.split('@')[0];

  if (!db.syncedContacts) db.syncedContacts = {};
  const existing = db.syncedContacts[uid] || [];
  let entry = existing.find(
    (e) =>
      (hasValidPhone && e.phone && matchPhoneDigits(e.phone, cleanPhone)) ||
      (hasValidEmail && e.email && e.email.toLowerCase() === cleanEmail)
  );

  if (entry) {
    entry.name = cleanName || entry.name;
    if (hasValidPhone) {
      entry.phone = cleanPhone;
      entry.normalizedDigits = cleanPhone.replace(/[^\d]/g, '');
    }
    if (hasValidEmail) entry.email = cleanEmail;
    entry.relationship = rel;
    entry.addedManually = true;
  } else {
    entry = {
      id: `sc_${crypto.randomBytes(5).toString('hex')}`,
      name: cleanName,
      phone: hasValidPhone ? cleanPhone : '',
      email: hasValidEmail ? cleanEmail : undefined,
      relationship: rel,
      addedManually: true,
      normalizedDigits: hasValidPhone ? cleanPhone.replace(/[^\d]/g, '') : '',
    };
    existing.unshift(entry);
    db.syncedContacts[uid] = existing;
  }

  saveDb(db, true);

  const baseOrigin = getRequestOrigin(req);
  const list = hydrateSyncedContacts(uid, baseOrigin);
  const hydrated = list.find((x) => x.id === entry!.id);
  res.status(201).json({
    entry: hydrated,
    matchedUser: hydrated?.matchedUser,
    inviteUrl: hydrated?.inviteUrl,
    synced: list,
    matched: list.filter((x) => Boolean(x.matchedUser)),
    unregistered: list.filter((x) => !x.matchedUser),
  });
});

app.delete('/api/contacts/synced/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  if (!db.syncedContacts) db.syncedContacts = {};
  const prev = db.syncedContacts[uid] || [];
  db.syncedContacts[uid] = prev.filter((e) => e.id !== req.params.id);
  saveDb(db, true);
  const baseOrigin = getRequestOrigin(req);
  const list = hydrateSyncedContacts(uid, baseOrigin);
  res.json({
    synced: list,
    matched: list.filter((x) => Boolean(x.matchedUser)),
    unregistered: list.filter((x) => !x.matchedUser),
  });
});

app.post('/api/contacts/invite', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const phone = String(req.body?.phone || '').trim().slice(0, 32);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  const name = String(req.body?.name || '').trim().slice(0, 64);
  const relationship: 'brother' | 'sister' | 'contact' =
    req.body?.relationship === 'brother' || req.body?.relationship === 'sister' ? req.body.relationship : 'contact';
  const digits = phone.replace(/[^\d]/g, '');
  const hasValidPhone = digits.length >= 6;
  const hasValidEmail = Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (!hasValidPhone && !hasValidEmail) {
    res.status(400).json({ error: 'Valid phone number or email address is required.' });
    return;
  }
  if (!db.syncedContacts) db.syncedContacts = {};
  const existing = db.syncedContacts[uid] || [];
  let entry = existing.find(
    (e) =>
      (hasValidPhone && e.phone && matchPhoneDigits(e.phone, phone)) ||
      (hasValidEmail && e.email && e.email.toLowerCase() === email)
  );
  if (!entry) {
    entry = {
      id: `sc_${crypto.randomBytes(5).toString('hex')}`,
      name: name || (hasValidPhone ? phone : email.split('@')[0]),
      phone: hasValidPhone ? phone : '',
      email: hasValidEmail ? email : undefined,
      relationship,
      normalizedDigits: hasValidPhone ? digits : '',
    };
    existing.unshift(entry);
    db.syncedContacts[uid] = existing;
  } else {
    if (name) entry.name = name;
    if (hasValidPhone) {
      entry.phone = phone;
      entry.normalizedDigits = digits;
    }
    if (hasValidEmail) entry.email = email;
  }
  entry.inviteSentAt = Date.now();
  saveDb(db, true);

  const baseOrigin = getRequestOrigin(req);
  const phoneParam = hasValidPhone ? `&phone=${encodeURIComponent(phone)}` : '';
  const emailParam = hasValidEmail ? `&email=${encodeURIComponent(email)}` : '';
  const inviteUrl = `${baseOrigin}/?invite=${encodeURIComponent(entry.id)}${phoneParam}${emailParam}&ref=${encodeURIComponent(req.authUser!.name)}`;
  const message = `${req.authUser!.name} invited you to chat, call, join Ummah Lounge, and share media securely on interactive. Register now: ${inviteUrl}`;
  const subject = `${req.authUser!.name} invited you to interactive`;
  res.json({
    inviteUrl,
    message,
    smsUri: hasValidPhone ? `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(message)}` : undefined,
    mailtoUri: hasValidEmail
      ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
      : undefined,
    entry,
  });
});

// ========================
// 24-HOUR STATUS STORIES (Instagram Story style)
// ========================
function buildStoryGroups(currentUserId: string) {
  const now = Date.now();
  const active = (db.stories || []).filter((s) => s.expiresAt > now);
  const grouped = new Map<string, StoredStory[]>();
  for (const s of active) {
    const arr = grouped.get(s.userId) || [];
    arr.push(s);
    grouped.set(s.userId, arr);
  }
  const groups = Array.from(grouped.entries()).map(([userId, items]) => {
    const sorted = items.sort((a, b) => a.createdAt - b.createdAt);
    const latest = sorted[sorted.length - 1];
    const hasUnviewed = userId !== currentUserId && sorted.some((it) => !it.viewedBy.includes(currentUserId));
    return {
      userId,
      userName: latest.userName,
      userAvatar: latest.userAvatar,
      isMine: userId === currentUserId,
      hasUnviewed,
      latestAt: latest.createdAt,
      items: sorted,
    };
  });
  return groups.sort((a, b) => {
    if (a.isMine && !b.isMine) return -1;
    if (!a.isMine && b.isMine) return 1;
    if (a.hasUnviewed && !b.hasUnviewed) return -1;
    if (!a.hasUnviewed && b.hasUnviewed) return 1;
    return b.latestAt - a.latestAt;
  });
}

app.get('/api/stories', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ groups: buildStoryGroups(req.authUser!.id) });
});

app.post('/api/stories', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const { type, text, mediaUrl, mimeType, bgGradient, fontStyle, durationSec } = req.body ?? {};
  const storyType = (type === 'image' || type === 'video' ? type : 'text') as StoredStory['type'];
  if (storyType === 'text' && !String(text || '').trim()) {
    res.status(400).json({ error: 'Please write a status message.' });
    return;
  }
  if ((storyType === 'image' || storyType === 'video') && !mediaUrl) {
    res.status(400).json({ error: 'Media file is required for photo or video status.' });
    return;
  }
  const now = Date.now();
  const story: StoredStory = {
    id: `st_${crypto.randomBytes(6).toString('hex')}`,
    userId: user.id,
    userName: user.name,
    userAvatar: user.avatarUrl,
    type: storyType,
    text: text ? String(text).trim().slice(0, 400) : undefined,
    mediaUrl: mediaUrl ? String(mediaUrl).slice(0, 512) : undefined,
    mimeType: mimeType ? String(mimeType).slice(0, 120) : undefined,
    bgGradient: bgGradient ? String(bgGradient).slice(0, 200) : 'linear-gradient(155deg, #047857 0%, #0d9488 48%, #0369a1 100%)',
    fontStyle: fontStyle === 'display' || fontStyle === 'mono' ? fontStyle : 'sans',
    durationSec: durationSec ? Number(durationSec) : undefined,
    createdAt: now,
    expiresAt: now + 86_400_000, // 24 hours
    viewedBy: [user.id],
    likes: [],
  };
  if (!db.stories) db.stories = [];
  db.stories.push(story);
  saveDb(db, true);

  const payload = JSON.stringify({ event: 'story:new', payload: { story } });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
  }
  res.status(201).json({ story, groups: buildStoryGroups(user.id) });
});

app.post('/api/stories/:id/view', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const story = (db.stories || []).find((s) => s.id === req.params.id);
  if (story && !story.viewedBy.includes(uid)) {
    story.viewedBy.push(uid);
    saveDb();
  }
  res.json({ ok: true });
});

app.post('/api/stories/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const story = (db.stories || []).find((s) => s.id === req.params.id);
  if (!story) {
    res.status(404).json({ error: 'Story not found' });
    return;
  }
  if (story.likes.includes(uid)) story.likes = story.likes.filter((x) => x !== uid);
  else story.likes.push(uid);
  saveDb();
  res.json({ likes: story.likes });
});

app.delete('/api/stories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const idx = (db.stories || []).findIndex((s) => s.id === req.params.id && s.userId === uid);
  if (idx === -1) {
    res.status(404).json({ error: 'Story not found or not yours.' });
    return;
  }
  db.stories!.splice(idx, 1);
  saveDb(db, true);
  const payload = JSON.stringify({ event: 'story:deleted', payload: { storyId: req.params.id } });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
  }
  res.json({ ok: true });
});

app.get('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const now = Date.now();
  const conversations = db.conversations
    .filter((c) => c.memberIds.includes(uid))
    .map((c) => {
      const msgs = db.messages.filter(
        (m) => m.conversationId === c.id && (!m.expiresAt || m.expiresAt > now)
      );
      const last = msgs[msgs.length - 1];
      const unreadCount = msgs.filter((m) => m.senderId !== uid && !m.readBy.includes(uid)).length;
      let displayTitle = c.title;
      let displayAvatar = c.avatarUrl || '';
      if (c.type === 'direct') {
        const peerId = c.memberIds.find((id) => id !== uid);
        const peer = db.users.find((u) => u.id === peerId);
        if (peer) {
          displayTitle = peer.name;
          displayAvatar = peer.avatarUrl;
        }
      }
      return {
        ...c,
        title: displayTitle,
        avatarUrl: displayAvatar,
        lastMessage: last
          ? {
              text: last.type === 'voice' ? 'Voice message' : last.type === 'location' ? 'Live location' : last.text || last.attachment?.name || 'Attachment',
              senderName: last.senderName,
              type: last.type,
              createdAt: last.createdAt,
            }
          : undefined,
        unreadCount,
      };
    })
    .sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return (b.lastMessage?.createdAt || b.updatedAt) - (a.lastMessage?.createdAt || a.updatedAt);
    });
  res.json({ conversations });
});

app.post('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const { type, title, description, memberIds, disappearing, maxMembers } = req.body ?? {};
  const convType = type === 'group' ? 'group' : 'direct';
  const uniqueMembers = Array.from(
    new Set([uid, ...(Array.isArray(memberIds) ? memberIds.map(String) : [])])
  );

  if (convType === 'group' && uniqueMembers.length < 3) {
    res.status(400).json({ error: 'Group chats in Ummah Lounge require at least 3 members (you plus at least 2 others).' });
    return;
  }

  if (convType === 'group' && uniqueMembers.length > 500) {
    res.status(400).json({ error: 'Group chats in Ummah Lounge can have a maximum of 500 members.' });
    return;
  }

  if (convType === 'direct' && uniqueMembers.length === 2) {
    const existing = db.conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.memberIds.length === 2 &&
        uniqueMembers.every((id) => c.memberIds.includes(id))
    );
    if (existing) {
      res.json({ conversation: existing });
      return;
    }
  }

  const now = Date.now();
  const conv: StoredConversation = {
    id: `${convType === 'group' ? 'grp' : 'dm'}_${crypto.randomBytes(6).toString('hex')}`,
    type: convType,
    title: convType === 'group' ? String(title || 'New Group').trim().slice(0, 60) : String(title || 'Direct Chat'),
    description:
      convType === 'group'
        ? String(description || 'Real-time Islamic discussion open to signed-in members. For private 1-on-1 chat, add someone as a Brother or Sister first.').slice(0, 240)
        : undefined,
    memberIds: uniqueMembers,
    maxMembers: convType === 'group' ? Math.min(Math.max(Number(maxMembers) || 500, 3), 500) : 2,
    adminIds: [uid],
    disappearing: (disappearing in DISAPPEARING_MS ? disappearing : 'off') as DisappearingOption,
    encrypted: true,
    autoTranslate: false,
    defaultTargetLang: req.authUser!.language || 'en',
    createdAt: now,
    updatedAt: now,
  };

  db.conversations.push(conv);
  if (convType === 'group') {
    db.messages.push({
      id: `m_${crypto.randomBytes(6).toString('hex')}`,
      conversationId: conv.id,
      senderId: uid,
      senderName: req.authUser!.name,
      senderAvatar: req.authUser!.avatarUrl,
      type: 'system',
      text: `${req.authUser!.name} created "${conv.title}" in Ummah Lounge (up to ${conv.maxMembers} members, end-to-end encrypted).`,
      encrypted: true,
      createdAt: now,
      readBy: [uid],
    });
  }
  saveDb(db, true);
  for (const memberId of uniqueMembers) {
    sendToUser(memberId, 'conversation:created', { conversation: conv });
  }
  res.status(201).json({ conversation: conv });
});

app.patch('/api/conversations/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const conv = db.conversations.find((c) => c.id === req.params.id && c.memberIds.includes(req.authUser!.id));
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const { disappearing, autoTranslate, defaultTargetLang, pinned, addMemberIds, title } = req.body ?? {};
  if (disappearing && disappearing in DISAPPEARING_MS) {
    conv.disappearing = disappearing as DisappearingOption;
  }
  if (typeof autoTranslate === 'boolean') conv.autoTranslate = autoTranslate;
  if (typeof defaultTargetLang === 'string') conv.defaultTargetLang = defaultTargetLang;
  if (typeof pinned === 'boolean') conv.pinned = pinned;
  if (typeof title === 'string' && title.trim() && conv.type === 'group') {
    conv.title = title.trim().slice(0, 60);
  }
  if (Array.isArray(addMemberIds) && conv.type === 'group') {
    const merged = Array.from(new Set([...conv.memberIds, ...addMemberIds.map(String)]));
    const limit = Math.min(conv.maxMembers, 500);
    if (merged.length > limit) {
      res.status(400).json({ error: `Group chats in Ummah Lounge have a maximum of ${limit} members.` });
      return;
    }
    conv.memberIds = merged;
  }
  conv.updatedAt = Date.now();
  saveDb(db, true);
  sendToConversation(conv.id, 'conversation:updated', { conversation: conv });
  res.json({ conversation: conv });
});

// ========================
// MESSAGES
// ========================
app.get('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const conv = db.conversations.find((c) => c.id === req.params.id && c.memberIds.includes(uid));
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const now = Date.now();
  const messages = db.messages.filter(
    (m) => m.conversationId === conv.id && (!m.expiresAt || m.expiresAt > now)
  );
  // Mark as read
  let changed = false;
  for (const m of messages) {
    if (!m.readBy.includes(uid)) {
      m.readBy.push(uid);
      changed = true;
    }
  }
  if (changed) saveDb();
  res.json({ messages });
});

app.post('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const conv = db.conversations.find((c) => c.id === req.params.id && c.memberIds.includes(user.id));
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const { type, text, ciphertext, iv, attachmentId, attachment, location, callLog, transcript, replyToId, disappearingOverride } =
    req.body ?? {};
  const msgType = (type || 'text') as StoredMessage['type'];
  const now = Date.now();
  const dispKey = (disappearingOverride && disappearingOverride in DISAPPEARING_MS
    ? disappearingOverride
    : conv.disappearing) as DisappearingOption;
  const ttl = DISAPPEARING_MS[dispKey];

  let resolvedAttachment: StoredMessage['attachment'] | undefined;
  if (attachmentId) {
    const found = db.attachments.find((a) => a.id === attachmentId);
    if (found) {
      const { storedFile: _omit, ...pub } = found;
      resolvedAttachment = pub;
    }
  } else if (attachment && typeof attachment === 'object') {
    resolvedAttachment = attachment;
  }

  const message: StoredMessage = {
    id: `m_${crypto.randomBytes(6).toString('hex')}`,
    conversationId: conv.id,
    senderId: user.id,
    senderName: user.name,
    senderAvatar: user.avatarUrl,
    type: msgType,
    text: String(text || '').slice(0, 8000),
    originalLang: user.language || 'en',
    ciphertext: typeof ciphertext === 'string' ? ciphertext : undefined,
    iv: typeof iv === 'string' ? iv : undefined,
    encrypted: conv.encrypted,
    attachment: resolvedAttachment,
    location: location && typeof location === 'object' ? { ...location, updatedAt: now } : undefined,
    callLog: callLog && typeof callLog === 'object' ? callLog : undefined,
    transcript: typeof transcript === 'string' ? transcript : undefined,
    replyToId: typeof replyToId === 'string' ? replyToId : undefined,
    createdAt: now,
    expiresAt: ttl ? now + ttl : null,
    readBy: [user.id],
  };

  db.messages.push(message);
  conv.updatedAt = now;
  saveDb(db, true);

  sendToConversation(conv.id, 'message:new', { message });
  res.status(201).json({ message });
});

app.delete('/api/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const idx = db.messages.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  const msg = db.messages[idx];
  if (msg.senderId !== uid) {
    res.status(403).json({ error: 'You can only delete your own messages.' });
    return;
  }
  db.messages.splice(idx, 1);
  saveDb(db, true);
  sendToConversation(msg.conversationId, 'message:expired', {
    messageId: msg.id,
    conversationId: msg.conversationId,
  });
  res.json({ ok: true });
});

app.post('/api/messages/:id/react', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const emoji = String(req.body?.emoji || '').slice(0, 8);
  const msg = db.messages.find((m) => m.id === req.params.id);
  if (!msg || !emoji) {
    res.status(404).json({ error: 'Message or emoji missing' });
    return;
  }
  if (!msg.reactions) msg.reactions = {};
  const list = msg.reactions[emoji] || [];
  if (list.includes(uid)) {
    msg.reactions[emoji] = list.filter((x) => x !== uid);
    if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
  } else {
    msg.reactions[emoji] = [...list, uid];
  }
  saveDb();
  sendToConversation(msg.conversationId, 'message:updated', { message: msg });
  res.json({ message: msg });
});

app.post('/api/messages/:id/stop-location', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const msg = db.messages.find((m) => m.id === req.params.id && m.senderId === uid);
  if (!msg || !msg.location) {
    res.status(404).json({ error: 'Location message not found' });
    return;
  }
  msg.location.isLive = false;
  msg.location.updatedAt = Date.now();
  saveDb();
  sendToConversation(msg.conversationId, 'location:updated', {
    messageId: msg.id,
    conversationId: msg.conversationId,
    location: msg.location,
  });
  res.json({ message: msg });
});

// ========================
// MEDIA VAULT & CHUNKED UPLOAD (UP TO 2GB)
// ========================
app.post('/api/upload', requireAuth, upload.single('file'), (req: AuthedRequest, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file provided' });
    return;
  }
  const conversationId = String(req.body?.conversationId || '');
  const durationSec = req.body?.durationSec ? Number(req.body.durationSec) : undefined;
  let waveform: number[] | undefined;
  if (req.body?.waveform) {
    try {
      waveform = JSON.parse(String(req.body.waveform));
    } catch {
      waveform = undefined;
    }
  }
  const id = `att_${crypto.randomBytes(6).toString('hex')}`;
  const stored: StoredAttachment = {
    id,
    name: file.originalname,
    mimeType: file.mimetype || 'application/octet-stream',
    size: file.size,
    storedFile: file.filename,
    url: `/api/files/${id}`,
    durationSec,
    waveform,
    uploadedAt: Date.now(),
    senderId: req.authUser!.id,
    conversationId,
    encrypted: true,
  };
  db.attachments.push(stored);
  saveDb(db, true);
  const { storedFile: _omit, ...pub } = stored;
  res.status(201).json({ attachment: pub });
});

// Chunked resumable upload endpoints for large files (up to 2GB)
app.post('/api/upload/init', requireAuth, (req: AuthedRequest, res: Response) => {
  const { name, mimeType, size, conversationId } = req.body ?? {};
  const totalSize = Number(size) || 0;
  const max2GB = 2 * 1024 * 1024 * 1024;
  if (totalSize <= 0 || totalSize > max2GB) {
    res.status(400).json({ error: 'File must be between 1 byte and 2 GB.' });
    return;
  }
  const id = `att_${crypto.randomBytes(6).toString('hex')}`;
  const safeName = String(name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storedFile = `${Date.now()}_${id}_${safeName}`;
  const filePath = path.join(UPLOAD_DIR, storedFile);
  fs.writeFileSync(filePath, Buffer.alloc(0));
  chunkSessions.set(id, {
    id,
    filePath,
    storedFile,
    name: String(name || 'file'),
    mimeType: String(mimeType || 'application/octet-stream'),
    totalSize,
    receivedBytes: 0,
    senderId: req.authUser!.id,
    conversationId: String(conversationId || ''),
    encrypted: true,
  });
  res.json({ uploadId: id });
});

app.post(
  '/api/upload/chunk/:uploadId',
  requireAuth,
  express.raw({ type: 'application/octet-stream', limit: '15mb' }),
  (req: AuthedRequest, res: Response) => {
    const sess = chunkSessions.get(req.params.uploadId);
    if (!sess || sess.senderId !== req.authUser!.id) {
      res.status(404).json({ error: 'Upload session not found' });
      return;
    }
    const chunk = req.body as Buffer;
    fs.appendFileSync(sess.filePath, chunk);
    sess.receivedBytes += chunk.length;
    res.json({ receivedBytes: sess.receivedBytes, totalSize: sess.totalSize });
  }
);

app.post('/api/upload/complete/:uploadId', requireAuth, (req: AuthedRequest, res: Response) => {
  const sess = chunkSessions.get(req.params.uploadId);
  if (!sess || sess.senderId !== req.authUser!.id) {
    res.status(404).json({ error: 'Upload session not found' });
    return;
  }
  chunkSessions.delete(req.params.uploadId);
  const stored: StoredAttachment = {
    id: sess.id,
    name: sess.name,
    mimeType: sess.mimeType,
    size: sess.receivedBytes || sess.totalSize,
    storedFile: sess.storedFile,
    url: `/api/files/${sess.id}`,
    uploadedAt: Date.now(),
    senderId: sess.senderId,
    conversationId: sess.conversationId,
    encrypted: true,
  };
  db.attachments.push(stored);
  saveDb(db, true);
  const { storedFile: _omit, ...pub } = stored;
  res.status(201).json({ attachment: pub });
});

app.get('/api/files/:id', (req: Request, res: Response) => {
  const att = db.attachments.find((a) => a.id === req.params.id);
  if (!att) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  const fullPath = path.join(UPLOAD_DIR, att.storedFile);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File missing on disk' });
    return;
  }
  res.setHeader('Content-Type', att.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${att.name.replace(/"/g, '')}"`);
  fs.createReadStream(fullPath).pipe(res);
});

app.get('/api/vault', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.id;
  const userConvIds = new Set(db.conversations.filter((c) => c.memberIds.includes(uid)).map((c) => c.id));
  const files: Array<Omit<StoredAttachment, 'storedFile'> & { conversationTitle?: string }> = [];
  const seen = new Set<string>();

  for (const att of db.attachments) {
    if (att.senderId === uid || userConvIds.has(att.conversationId)) {
      const { storedFile: _omit, ...pub } = att;
      const conv = db.conversations.find((c) => c.id === att.conversationId);
      files.push({ ...pub, conversationTitle: conv?.title || 'Cloud Vault' });
      seen.add(att.id);
    }
  }
  for (const m of db.messages) {
    if (userConvIds.has(m.conversationId) && m.attachment && !seen.has(m.attachment.id)) {
      const conv = db.conversations.find((c) => c.id === m.conversationId);
      files.push({ ...m.attachment, conversationTitle: conv?.title || 'Shared Media' });
      seen.add(m.attachment.id);
    }
  }
  files.sort((a, b) => b.uploadedAt - a.uploadedAt);
  const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
  res.json({ files, totalBytes, count: files.length });
});

// ========================
// GEMINI AI: REAL-TIME TRANSLATION & VOICE TRANSCRIPTION
// ========================
app.post('/api/ai/translate', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { text, targetLanguage, messageId } = req.body ?? {};
  const cleanText = String(text || '').trim();
  const cleanTarget = String(targetLanguage || 'English').trim();

  if (!cleanText) {
    res.status(400).json({ error: 'Text is required for translation.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Translation service is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a real-time chat translator. Translate the user's message naturally and accurately into ${cleanTarget}. Output only the translated text with no quotes, labels, or explanations.`,
      input: cleanText,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const translated = (interaction.output_text || '').trim();
    if (!translated) {
      res.status(502).json({ error: 'Empty translation returned from service.' });
      return;
    }

    if (messageId) {
      const msg = db.messages.find((m) => m.id === messageId);
      if (msg) {
        if (!msg.translations) msg.translations = {};
        msg.translations[cleanTarget] = translated;
        saveDb();
      }
    }

    res.json({ translated, targetLanguage: cleanTarget });
  } catch (err) {
    console.error('Translation error:', err);
    const message = err instanceof Error ? err.message : 'Translation failed.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/transcribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { audioBase64, mimeType, attachmentId, messageId, targetLanguage } = req.body ?? {};

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Transcription service is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  let base64Data = typeof audioBase64 === 'string' ? audioBase64 : '';
  let resolvedMime = typeof mimeType === 'string' && mimeType ? mimeType : 'audio/webm';

  if (!base64Data && attachmentId) {
    const att = db.attachments.find((a) => a.id === attachmentId);
    if (!att) {
      res.status(404).json({ error: 'Voice attachment not found.' });
      return;
    }
    const fullPath = path.join(UPLOAD_DIR, att.storedFile);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Audio file missing on server.' });
      return;
    }
    base64Data = fs.readFileSync(fullPath).toString('base64');
    resolvedMime = att.mimeType.split(';')[0] || 'audio/webm';
  }

  if (!base64Data) {
    res.status(400).json({ error: 'Audio data is required.' });
    return;
  }

  // Strip data URL prefix if present
  const commaIdx = base64Data.indexOf(',');
  if (base64Data.startsWith('data:') && commaIdx !== -1) {
    base64Data = base64Data.slice(commaIdx + 1);
  }
  resolvedMime = resolvedMime.split(';')[0];

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: base64Data,
          mime_type: resolvedMime,
        },
        {
          type: 'text',
          text: targetLanguage
            ? `Transcribe this voice message accurately and also provide a natural translation into ${targetLanguage} if it is in another language.`
            : 'Transcribe this voice message accurately verbatim. Return only the spoken text.',
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || '').trim();
    if (messageId && transcript) {
      const msg = db.messages.find((m) => m.id === messageId);
      if (msg) {
        msg.transcript = transcript;
        saveDb(db, true);
        sendToConversation(msg.conversationId, 'message:updated', { message: msg });
      }
    }
    res.json({ transcript });
  } catch (err) {
    console.error('Transcription error:', err);
    const message = err instanceof Error ? err.message : 'Transcription failed.';
    res.status(500).json({ error: message });
  }
});

// Mount Vite in dev or static build in production
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`interactive server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
