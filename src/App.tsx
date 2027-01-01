import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Phone,
  Video,
  MonitorUp,
  Cloud,
  Settings,
  Plus,
  Search,
  Send,
  Paperclip,
  Mic,
  Square,
  MapPin,
  ShieldCheck,
  Timer,
  Globe2,
  MoreVertical,
  ArrowLeft,
  Download,
  FileText,
  Trash2,
  Moon,
  Sun,
  Loader2,
  CheckCheck,
  Pin,
  X,
  Users,
  Smile,
  PhoneCall,
  Camera,
  CircleDashed,
  Heart,
  Eye,
  UserPlus,
  Type,
} from 'lucide-react';
import { Logo } from './components/Logo';
import { Avatar } from './components/Avatar';
import { AuthScreen } from './components/AuthScreen';
import { LocationCard } from './components/LocationCard';
import { VoiceMessageCard } from './components/VoiceMessageCard';
import { CallModal, type ActiveCallState } from './components/CallModal';
import { NewChatModal } from './components/NewChatModal';
import { VaultView } from './components/VaultView';
import { SettingsView } from './components/SettingsView';
import { ChatInfoDrawer } from './components/ChatInfoDrawer';
import { CameraModal, type CameraCaptureResult } from './components/CameraModal';
import { StoriesBar } from './components/StoriesBar';
import { StoryComposerModal } from './components/StoryComposerModal';
import { StoryViewer } from './components/StoryViewer';
import { ProfileView } from './components/ProfileView';
import { ContactsSyncModal } from './components/ContactsSyncModal';
import { apiFetch, buildWsUrl, getStoredToken, setStoredToken, uploadFileSmart } from './lib/api';
import { encryptMessageText } from './lib/crypto';
import { signOut as firebaseSignOut } from 'firebase/auth';
import {
  auth,
  deleteDeviceFromFirestore,
  syncConversationToFirestore,
  syncMessageToFirestore,
  syncPreferencesToFirestore,
  syncUserProfileToFirestore,
  syncVaultFileToFirestore,
} from './lib/firebase';
import {
  SUPPORTED_LANGUAGES,
  formatBytes,
  formatDuration,
  formatRelativeTime,
  type Conversation,
  type DisappearingOption,
  type LinkedDevice,
  type Message,
  type StoryGroup,
  type UserPreferences,
  type UserProfile,
} from './types';

type NavSection = 'updates' | 'calls' | 'groups' | 'chats' | 'you' | 'vault' | 'settings';

const DEFAULT_PREFS: UserPreferences = {
  darkMode: false,
  theme: 'emerald-ocean',
  language: 'en',
  autoTranslateIncoming: false,
  autoTranscribeVoice: true,
  notificationsEnabled: false,
  readReceipts: true,
  defaultDisappearing: 'off',
  compactMode: false,
};

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '🔥'];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);

  const [section, setSection] = useState<NavSection>('chats');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contacts, setContacts] = useState<UserProfile[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [messagesByConv, setMessagesByConv] = useState<Record<string, Message[]>>({});
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [convSearch, setConvSearch] = useState('');
  const [convFilter, setConvFilter] = useState<'all' | 'group' | 'direct'>('all');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ name: string; pct: number } | null>(null);
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatInitialTab, setNewChatInitialTab] = useState<'direct' | 'group'>('direct');
  const [showCamera, setShowCamera] = useState(false);
  const [showStoryComposer, setShowStoryComposer] = useState(false);
  const [showContactsSync, setShowContactsSync] = useState(false);
  const [contactsInitialTab, setContactsInitialTab] = useState<'add' | 'sync' | 'invite'>('add');
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [activeStoryGroupIdx, setActiveStoryGroupIdx] = useState<number | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);

  // Translation & transcription states
  const [translatingIds, setTranslatingIds] = useState<Set<string>>(new Set());
  const [transcribingIds, setTranscribingIds] = useState<Set<string>>(new Set());
  const [translatedText, setTranslatedText] = useState<Record<string, string>>({});

  // Typing indicators
  const [typingByConv, setTypingByConv] = useState<Record<string, string>>({});
  const typingTimeoutRef = useRef<number | null>(null);

  // Voice Recording
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Live location watch
  const geoWatchRef = useRef<number | null>(null);

  // Calls & WebRTC Signaling
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [remoteSignal, setRemoteSignal] = useState<{
    event: string;
    payload: Record<string, unknown>;
    seq: number;
  } | null>(null);
  const signalSeqRef = useRef(0);

  // WebSocket ref
  const wsRef = useRef<WebSocket | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = activeConvId;

  // Messages bottom anchor
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  // Apply Dark Mode & Custom Theme to <html>
  useEffect(() => {
    const html = document.documentElement;
    if (preferences.darkMode) html.classList.add('dark');
    else html.classList.remove('dark');
    html.setAttribute('data-theme', preferences.theme || 'emerald-ocean');
  }, [preferences.darkMode, preferences.theme]);

  const wsSend = useCallback((event: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, payload }));
    }
  }, []);

  // Initial session hydration
  useEffect(() => {
    const boot = async () => {
      try {
        const me = await apiFetch<{
          user: UserProfile;
          preferences: UserPreferences;
          devices: LinkedDevice[];
        }>('/api/auth/me');
        setUser(me.user);
        setPreferences(me.preferences);
        setDevices(me.devices);
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    };
    void boot();
  }, []);

  const refreshStories = useCallback(async () => {
    try {
      const res = await apiFetch<{ groups: StoryGroup[] }>('/api/stories');
      setStoryGroups(res.groups);
    } catch {
      // ignore transient story fetch errors
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const [convRes, contactRes, storyRes] = await Promise.all([
      apiFetch<{ conversations: Conversation[] }>('/api/conversations'),
      apiFetch<{ contacts: UserProfile[] }>('/api/contacts'),
      apiFetch<{ groups: StoryGroup[] }>('/api/stories').catch(() => ({ groups: [] as StoryGroup[] })),
    ]);
    setConversations(convRes.conversations);
    setContacts(contactRes.contacts);
    setStoryGroups(storyRes.groups);
    if (!activeConvIdRef.current && convRes.conversations.length > 0) {
      setActiveConvId(convRes.conversations[0].id);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadWorkspaceData().catch((err) => {
      showToast(err instanceof Error ? err.message : 'Failed to sync conversations.');
    });
  }, [user, loadWorkspaceData, showToast]);

  // Load messages whenever active conversation changes
  useEffect(() => {
    if (!user || !activeConvId) return;
    let cancelled = false;
    setLoadingMsgs(true);
    apiFetch<{ messages: Message[] }>(`/api/conversations/${activeConvId}/messages`)
      .then((res) => {
        if (cancelled) return;
        setMessagesByConv((prev) => ({ ...prev, [activeConvId]: res.messages }));
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConvId ? { ...c, unreadCount: 0 } : c))
        );
      })
      .catch((err) => {
        if (!cancelled) showToast(err instanceof Error ? err.message : 'Failed to load messages.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeConvId, showToast]);

  // Auto-scroll messages when new ones arrive
  const activeMessages = activeConvId ? messagesByConv[activeConvId] || [] : [];
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, activeConvId]);

  // Real-time WebSocket connection
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken() || '';
    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const ws = new WebSocket(buildWsUrl(token));
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const { event, payload } = JSON.parse(ev.data) as {
            event: string;
            payload: Record<string, unknown>;
          };

          if (event === 'connected' || event === 'presence:update') {
            const ids = Array.isArray(payload.onlineIds) ? (payload.onlineIds as string[]) : [];
            setOnlineIds(new Set(ids));
            return;
          }

          if (event === 'message:new') {
            const msg = payload.message as Message;
            setMessagesByConv((prev) => {
              const existing = prev[msg.conversationId] || [];
              if (existing.some((x) => x.id === msg.id)) return prev;
              return { ...prev, [msg.conversationId]: [...existing, msg] };
            });
            setConversations((prev) => {
              const next = prev.map((c) => {
                if (c.id !== msg.conversationId) return c;
                const isViewing = activeConvIdRef.current === msg.conversationId;
                return {
                  ...c,
                  updatedAt: msg.createdAt,
                  lastMessage: {
                    text:
                      msg.type === 'voice'
                        ? 'Voice message'
                        : msg.type === 'video'
                        ? msg.text || 'Video message'
                        : msg.type === 'location'
                        ? 'Live location'
                        : msg.text || msg.attachment?.name || 'Attachment',
                    senderName: msg.senderName,
                    type: msg.type,
                    createdAt: msg.createdAt,
                  },
                  unreadCount: isViewing || msg.senderId === user.id ? 0 : (c.unreadCount || 0) + 1,
                };
              });
              return next.sort((a, b) => {
                if (a.pinned && !b.pinned) return -1;
                if (!a.pinned && b.pinned) return 1;
                return (b.lastMessage?.createdAt || b.updatedAt) - (a.lastMessage?.createdAt || a.updatedAt);
              });
            });

            if (
              msg.senderId !== user.id &&
              document.hidden &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              new Notification(`${msg.senderName} · interactive`, {
                body: msg.type === 'voice' ? 'Sent a voice message' : msg.text || 'Sent an attachment',
              });
            }
            return;
          }

          if (event === 'message:updated') {
            const msg = payload.message as Message;
            setMessagesByConv((prev) => ({
              ...prev,
              [msg.conversationId]: (prev[msg.conversationId] || []).map((m) => (m.id === msg.id ? msg : m)),
            }));
            return;
          }

          if (event === 'message:expired') {
            const messageId = String(payload.messageId || '');
            const conversationId = String(payload.conversationId || '');
            setMessagesByConv((prev) => ({
              ...prev,
              [conversationId]: (prev[conversationId] || []).filter((m) => m.id !== messageId),
            }));
            return;
          }

          if (event === 'location:updated') {
            const messageId = String(payload.messageId || '');
            const conversationId = String(payload.conversationId || '');
            const location = payload.location as Message['location'];
            setMessagesByConv((prev) => ({
              ...prev,
              [conversationId]: (prev[conversationId] || []).map((m) =>
                m.id === messageId ? { ...m, location } : m
              ),
            }));
            return;
          }

          if (event === 'typing') {
            const cid = String(payload.conversationId || '');
            const uName = String(payload.userName || '');
            const isTyping = Boolean(payload.isTyping);
            setTypingByConv((prev) => {
              const next = { ...prev };
              if (isTyping) next[cid] = uName;
              else delete next[cid];
              return next;
            });
            return;
          }

          if (event === 'conversation:created' || event === 'conversation:updated') {
            void loadWorkspaceData();
            return;
          }

          if (event === 'story:new' || event === 'story:deleted') {
            void refreshStories();
            return;
          }

          if (event === 'preferences:updated') {
            if (payload.preferences) setPreferences(payload.preferences as UserPreferences);
            if (payload.user) setUser(payload.user as UserProfile);
            return;
          }

          // WebRTC call signaling
          if (event === 'call:invite') {
            setActiveCall({
              conversationId: String(payload.conversationId || ''),
              title: String(payload.fromUserName || 'Incoming call'),
              avatarUrl: String(payload.fromUserAvatar || ''),
              callType: (payload.callType as 'voice' | 'video' | 'screen') || 'voice',
              direction: 'incoming',
              status: 'ringing',
              memberCount: Number(payload.memberCount) || 2,
              fromUserId: String(payload.fromUserId || ''),
              fromUserName: String(payload.fromUserName || ''),
              fromUserAvatar: String(payload.fromUserAvatar || ''),
            });
            return;
          }

          if (event === 'call:accept') {
            setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
            return;
          }

          if (event === 'call:end' || event === 'call:reject') {
            setActiveCall(null);
            showToast('Call ended.');
            return;
          }

          if (event.startsWith('call:')) {
            signalSeqRef.current += 1;
            setRemoteSignal({ event, payload, seq: signalSeqRef.current });
          }
        } catch (err) {
          console.error('WS parse error:', err);
        }
      };

      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [user, loadWorkspaceData, refreshStories, showToast]);

  // Derived active conversation & enriched contacts
  const contactsWithPresence = useMemo(
    () =>
      contacts.map((c) => ({
        ...c,
        online: onlineIds.has(c.id) || Boolean(c.online),
      })),
    [contacts, onlineIds]
  );

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    return conversations.filter((c) => {
      if (convFilter === 'group' && c.type !== 'group') return false;
      if (convFilter === 'direct' && c.type !== 'direct') return false;
      if (q && !c.title.toLowerCase().includes(q) && !(c.lastMessage?.text || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [conversations, convSearch, convFilter]);

  const peerForConv = (c: Conversation): UserProfile | undefined => {
    if (c.type !== 'direct' || !user) return undefined;
    const peerId = c.memberIds.find((id) => id !== user.id);
    return contactsWithPresence.find((x) => x.id === peerId);
  };

  // Actions
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || !activeConv || !user || sending) return;
    setSending(true);
    setDraft('');
    wsSend('typing', { conversationId: activeConv.id, isTyping: false });
    try {
      const encryptedPayload = activeConv.encrypted
        ? await encryptMessageText(activeConv.id, text)
        : undefined;
      const res = await apiFetch<{ message: Message }>(`/api/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'text',
          text,
          ciphertext: encryptedPayload?.ciphertext,
          iv: encryptedPayload?.iv,
        }),
      });
      if (auth.currentUser?.emailVerified) {
        void syncMessageToFirestore(res.message).catch(() => {});
      }
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeConv) return;
    wsSend('typing', { conversationId: activeConv.id, isTyping: val.length > 0 });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      wsSend('typing', { conversationId: activeConv.id, isTyping: false });
    }, 2000);
  };

  const handleFileAttach = async (file: File) => {
    if (!activeConv) return;
    if (file.size > 2 * 1024 * 1024 * 1024) {
      showToast('File exceeds the 2 GB transfer limit.');
      return;
    }
    setUploadProgress({ name: file.name, pct: 0 });
    try {
      const att = await uploadFileSmart(file, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        conversationId: activeConv.id,
        onProgress: (pct) => setUploadProgress({ name: file.name, pct }),
      });
      const isImg = att.mimeType.startsWith('image/');
      const isVid = att.mimeType.startsWith('video/');
      if (auth.currentUser?.emailVerified) {
        void syncVaultFileToFirestore(att, activeConv.title).catch(() => {});
      }
      await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: isImg ? 'image' : isVid ? 'video' : 'file',
          text: isImg || isVid ? '' : att.name,
          attachmentId: att.id,
        }),
      });
      showToast(`Sent ${file.name} (${formatBytes(file.size)})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleCameraCaptureToChat = async (res: CameraCaptureResult) => {
    setShowCamera(false);
    if (!activeConv) return;
    setUploadProgress({ name: res.name, pct: 0 });
    try {
      const att = await uploadFileSmart(res.blob, {
        name: res.name,
        mimeType: res.mimeType,
        conversationId: activeConv.id,
        durationSec: res.durationSec,
        onProgress: (pct) => setUploadProgress({ name: res.name, pct }),
      });
      if (auth.currentUser?.emailVerified) {
        void syncVaultFileToFirestore(att, activeConv.title).catch(() => {});
      }
      await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: res.kind,
          text: res.caption || '',
          attachmentId: att.id,
        }),
      });
      showToast(`Sent captured ${res.kind}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send captured media.');
    } finally {
      setUploadProgress(null);
    }
  };

  const toggleVoiceRecording = async () => {
    if (!activeConv) return;
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      const startedAt = Date.now();
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        setRecordSec(0);
        try {
          const waveform = Array.from({ length: 24 }, () => Math.round(25 + Math.random() * 68));
          const att = await uploadFileSmart(blob, {
            name: `voice-note-${Date.now()}.webm`,
            mimeType: blob.type || 'audio/webm',
            conversationId: activeConv.id,
            durationSec: dur,
            waveform,
          });
          await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              type: 'voice',
              text: 'Voice message',
              attachmentId: att.id,
            }),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to send voice message.');
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      showToast('Microphone permission is required to record voice messages.');
    }
  };

  const handleShareLocation = () => {
    if (!activeConv) return;
    if (!('geolocation' in navigator)) {
      showToast('Geolocation is not supported in this browser.');
      return;
    }
    showToast('Acquiring encrypted GPS location…');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await apiFetch<{ message: Message }>(`/api/conversations/${activeConv.id}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              type: 'location',
              text: 'Sharing my live location',
              location: {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
                label: 'Current Location',
                isLive: true,
                liveUntil: Date.now() + 3_600_000,
                updatedAt: Date.now(),
              },
            }),
          });
          showToast('Live location sharing started.');
          if (geoWatchRef.current !== null) navigator.geolocation.clearWatch(geoWatchRef.current);
          geoWatchRef.current = navigator.geolocation.watchPosition(
            (update) => {
              wsSend('location:update', {
                messageId: res.message.id,
                conversationId: activeConv.id,
                lat: update.coords.latitude,
                lng: update.coords.longitude,
                accuracy: update.coords.accuracy,
              });
            },
            () => {},
            { enableHighAccuracy: false, maximumAge: 10000 }
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to share location.');
        }
      },
      () => {
        showToast('Location access denied. Allow location permission to share live coordinates.');
      }
    );
  };

  const handleStopLiveLocation = async (messageId: string) => {
    if (geoWatchRef.current !== null) {
      navigator.geolocation.clearWatch(geoWatchRef.current);
      geoWatchRef.current = null;
    }
    try {
      await apiFetch(`/api/messages/${messageId}/stop-location`, { method: 'POST' });
      showToast('Stopped sharing live location.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not stop live location.');
    }
  };

  const handleTranslateMessage = async (msg: Message, targetCode?: string) => {
    const code = targetCode || activeConv?.defaultTargetLang || preferences.language || 'en';
    const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === code);
    const targetName = langObj ? langObj.label : 'English';
    const key = `${msg.id}:${code}`;
    if (msg.translations?.[targetName]) {
      setTranslatedText((prev) => ({ ...prev, [key]: msg.translations![targetName] }));
      return;
    }
    setTranslatingIds((prev) => new Set(prev).add(msg.id));
    try {
      const res = await apiFetch<{ translated: string }>('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({
          text: msg.text,
          targetLanguage: targetName,
          messageId: msg.id,
        }),
      });
      setTranslatedText((prev) => ({ ...prev, [key]: res.translated }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslatingIds((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
    }
  };

  const handleTranscribeVoice = async (msg: Message) => {
    if (!msg.attachment) return;
    setTranscribingIds((prev) => new Set(prev).add(msg.id));
    try {
      const res = await apiFetch<{ transcript: string }>('/api/ai/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          attachmentId: msg.attachment.id,
          messageId: msg.id,
        }),
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [msg.conversationId]: (prev[msg.conversationId] || []).map((m) =>
          m.id === msg.id ? { ...m, transcript: res.transcript } : m
        ),
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Voice transcription failed.');
    } finally {
      setTranscribingIds((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
    }
  };

  const handleStartCall = (conv: Conversation, callType: 'voice' | 'video' | 'screen') => {
    const peer = peerForConv(conv);
    setActiveCall({
      conversationId: conv.id,
      title: conv.title,
      avatarUrl: conv.avatarUrl,
      callType,
      direction: 'outgoing',
      status: 'active',
      memberCount: conv.memberIds.length,
      targetUserId: peer?.id,
    });
    wsSend('call:invite', {
      conversationId: conv.id,
      targetUserId: peer?.id,
      callType,
      memberCount: conv.memberIds.length,
    });
  };

  const handleEndCall = async (durationSec: number) => {
    const current = activeCall;
    setActiveCall(null);
    if (!current) return;
    wsSend('call:end', {
      conversationId: current.conversationId,
      targetUserId: current.fromUserId || current.targetUserId,
    });
    if (durationSec > 0) {
      try {
        await apiFetch(`/api/conversations/${current.conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'call',
            text: `Encrypted ${current.callType} call · ${formatDuration(durationSec)}`,
            callLog: {
              callType: current.callType,
              status: 'completed',
              durationSec,
            },
          }),
        });
      } catch {
        // ignore log error
      }
    }
  };

  const handleCreateDirect = async (contact: UserProfile) => {
    setShowNewChat(false);
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', title: contact.name, memberIds: [contact.id] }),
      });
      await loadWorkspaceData();
      setActiveConvId(res.conversation.id);
      setSection('chats');
      setMobileShowThread(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start chat.');
    }
  };

  const handleCreateGroup = async (payload: {
    title: string;
    description: string;
    memberIds: string[];
    disappearing: DisappearingOption;
  }) => {
    setShowNewChat(false);
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          type: 'group',
          ...payload,
          maxMembers: 500,
        }),
      });
      if (auth.currentUser?.emailVerified && user) {
        void syncConversationToFirestore(res.conversation, user.name, user.avatarUrl).catch(() => {});
      }
      await loadWorkspaceData();
      setActiveConvId(res.conversation.id);
      setSection('chats');
      setMobileShowThread(true);
      showToast(`Created encrypted group "${payload.title}" in Ummah Lounge (3–500 members).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create group.');
    }
  };

  const handleUpdateConversation = async (patch: {
    disappearing?: DisappearingOption;
    autoTranslate?: boolean;
    defaultTargetLang?: string;
    pinned?: boolean;
    addMemberIds?: string[];
  }) => {
    if (!activeConv) return;
    try {
      const res = await apiFetch<{ conversation: Conversation }>(`/api/conversations/${activeConv.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConv.id ? { ...c, ...res.conversation } : c))
      );
      if (patch.disappearing) {
        showToast(
          patch.disappearing === 'off'
            ? 'Disappearing messages turned off.'
            : `Messages now auto-delete after ${patch.disappearing}.`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update conversation.');
    }
  };

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferences: patch }),
      });
      if (auth.currentUser?.emailVerified) {
        void syncPreferencesToFirestore(next).catch(() => {});
      }
    } catch {
      // keep optimistic theme
    }
  };

  const handleUpdateProfile = async (patch: {
    name?: string;
    bio?: string;
    language?: string;
    avatarUrl?: string;
    phone?: string;
    countryCode?: string;
    email?: string;
  }) => {
    try {
      const res = await apiFetch<{ user: UserProfile; preferences: UserPreferences }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUser(res.user);
      setPreferences(res.preferences);
      if (auth.currentUser?.emailVerified) {
        void syncUserProfileToFirestore(res.user, res.preferences).catch(() => {});
      }
      showToast('Profile synced across all devices.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save profile.');
    }
  };

  const handleMarkStoryViewed = (storyId: string) => {
    setStoryGroups((prev) =>
      prev.map((g) => {
        const items = g.items.map((it) =>
          it.id === storyId && user && !it.viewedBy.includes(user.id)
            ? { ...it, viewedBy: [...it.viewedBy, user.id] }
            : it
        );
        const hasUnviewed = !g.isMine && Boolean(user) && items.some((it) => !it.viewedBy.includes(user!.id));
        return { ...g, items, hasUnviewed };
      })
    );
    void apiFetch(`/api/stories/${storyId}/view`, { method: 'POST' }).catch(() => {});
  };

  const handleToggleStoryLike = async (storyId: string) => {
    try {
      const res = await apiFetch<{ likes: string[] }>(`/api/stories/${storyId}/like`, { method: 'POST' });
      setStoryGroups((prev) =>
        prev.map((g) => ({
          ...g,
          items: g.items.map((it) => (it.id === storyId ? { ...it, likes: res.likes } : it)),
        }))
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await apiFetch(`/api/stories/${storyId}`, { method: 'DELETE' });
      await refreshStories();
      showToast('24-hour status deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete status.');
    }
  };

  const handleReplyToStory = async (authorId: string, authorName: string, text: string) => {
    setActiveStoryGroupIdx(null);
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', title: authorName, memberIds: [authorId] }),
      });
      await apiFetch(`/api/conversations/${res.conversation.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ type: 'text', text }),
      });
      await loadWorkspaceData();
      setActiveConvId(res.conversation.id);
      setSection('chats');
      setMobileShowThread(true);
      showToast(`Replied to ${authorName.split(' ')[0]}'s story.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send story reply.');
    }
  };

  const handleCallContactUser = async (contact: UserProfile) => {
    setShowContactsSync(false);
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', title: contact.name, memberIds: [contact.id] }),
      });
      await loadWorkspaceData();
      handleStartCall(res.conversation, 'voice');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start call.');
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    try {
      const res = await apiFetch<{ devices: LinkedDevice[] }>(`/api/devices/${deviceId}`, {
        method: 'DELETE',
      });
      setDevices(res.devices);
      if (auth.currentUser?.emailVerified) {
        void deleteDeviceFromFirestore(deviceId).catch(() => {});
      }
      showToast('Device session unlinked.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to unlink device.');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setConversations([]);
    setMessagesByConv({});
    setActiveConvId(null);
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await apiFetch(`/api/messages/${msgId}`, { method: 'DELETE' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete message.');
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    setReactionPickerMsgId(null);
    try {
      await apiFetch(`/api/messages/${msgId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
    } catch {
      // ignore
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen w-full bg-[var(--bg-canvas)] flex flex-col items-center justify-center gap-3">
        <Logo size={40} />
        <p className="text-xs text-[var(--text-muted)]">Establishing encrypted connection…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(data) => {
          setUser(data.user);
          setPreferences(data.preferences);
          setDevices(data.devices);
        }}
      />
    );
  }

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const groupConversations = conversations.filter((c) => c.type === 'group');
  const unviewedStoriesCount = storyGroups.filter((g) => g.hasUnviewed).length;
  const currentLangLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === (activeConv?.defaultTargetLang || preferences.language))?.label ||
    'English';

  const desktopNavItems: Array<{ id: NavSection; label: string; icon: typeof MessageSquare; badge?: number }> = [
    { id: 'updates', label: 'Updates', icon: CircleDashed, badge: unviewedStoriesCount },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'groups', label: 'Ummah Lounge', icon: Users },
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnread },
    { id: 'vault', label: 'Vault', icon: Cloud },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const mobileNavItems: Array<{ id: NavSection; label: string; icon: typeof MessageSquare; badge?: number; isAvatar?: boolean }> = [
    { id: 'updates', label: 'Updates', icon: CircleDashed, badge: unviewedStoriesCount },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'groups', label: 'Ummah Lounge', icon: Users },
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnread },
    { id: 'you', label: 'You', icon: Settings, isAvatar: true },
  ];

  const openNewChatModal = (tab: 'direct' | 'group' = 'direct') => {
    setNewChatInitialTab(tab);
    setShowNewChat(true);
  };

  const isMobileThreadOpen = section === 'chats' && mobileShowThread && Boolean(activeConv);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex w-[72px] shrink-0 flex-col items-center justify-between py-4 bg-[var(--bg-surface)] border-r border-[var(--border-hairline)]">
        <div className="flex flex-col items-center gap-5">
          <button
            type="button"
            onClick={() => setSection('chats')}
            aria-label="interactive home"
            className="cursor-pointer"
          >
            <Logo size={34} showWordmark={false} />
          </button>

          <nav className="flex flex-col items-center gap-1.5" aria-label="Primary navigation">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  title={item.label}
                  className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'accent-gradient-bg text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => void handleUpdatePreferences({ darkMode: !preferences.darkMode })}
            title={preferences.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="Toggle dark mode"
            className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            {preferences.darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setSection('you')}
            aria-label="User profile"
            title="You (Profile)"
            className={`cursor-pointer rounded-full p-0.5 transition ${section === 'you' ? 'ring-2 ring-[var(--accent-green)]' : ''}`}
          >
            <Avatar name={user.name} src={user.avatarUrl} size={36} online />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex min-w-0 min-h-0 relative">
        {section === 'chats' && (
          <>
            {/* Conversation List Panel */}
            <section
              aria-label="Conversations"
              className={`${
                isMobileThreadOpen ? 'hidden lg:flex' : 'flex'
              } w-full lg:w-[332px] xl:w-[360px] shrink-0 flex-col bg-[var(--bg-surface)] border-r border-[var(--border-hairline)] min-h-0`}
            >
              {/* Header */}
              <div className="h-[52px] lg:h-[64px] px-4 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="lg:hidden">
                    <Logo size={26} />
                  </div>
                  <h1 className="hidden lg:block font-display text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)] truncate">
                    Messages
                  </h1>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleUpdatePreferences({ darkMode: !preferences.darkMode })}
                    aria-label="Toggle dark mode"
                    className="lg:hidden w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                  >
                    {preferences.darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContactsInitialTab('add');
                      setShowContactsSync(true);
                    }}
                    title="Add contact & invite people"
                    aria-label="Add contact and invite"
                    className="w-9 h-9 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewChatModal('direct')}
                    className="h-9 px-3 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New</span>
                  </button>
                </div>
              </div>

              {/* Search & Filter */}
              <div className="px-3.5 pt-3 pb-2 space-y-2.5 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={convSearch}
                    onChange={(e) => setConvSearch(e.target.value)}
                    placeholder="Search chats or people…"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-surface-muted)]">
                  {([
                    ['all', 'All'],
                    ['direct', 'Direct'],
                    ['group', 'Groups'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setConvFilter(key)}
                      className={`h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        convFilter === key
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Instagram-style 24h Stories Strip */}
              <div className="border-b border-[var(--border-hairline)] shrink-0">
                <StoriesBar
                  user={user}
                  groups={storyGroups}
                  compact
                  onOpenComposer={() => setShowStoryComposer(true)}
                  onOpenGroup={(idx) => setActiveStoryGroupIdx(idx)}
                />
              </div>

              {/* Conversation Rows */}
              <div className="flex-1 overflow-y-auto px-2 pb-20 lg:pb-3 space-y-0.5">
                {filteredConversations.length === 0 ? (
                  <div className="py-14 px-4 text-center">
                    <p className="text-sm font-medium text-[var(--text-primary)]">No conversations yet</p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Tap New to message a contact or start a group in Ummah Lounge (3–500 members).
                    </p>
                  </div>
                ) : (
                  filteredConversations.map((c) => {
                    const active = c.id === activeConvId;
                    const peer = peerForConv(c);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setActiveConvId(c.id);
                          setMobileShowThread(true);
                          setShowInfo(false);
                        }}
                        className={`w-full min-h-[68px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-blue-soft)]'
                            : 'hover:bg-[var(--bg-surface-muted)]'
                        }`}
                      >
                        <Avatar
                          name={c.title}
                          src={c.avatarUrl}
                          size={44}
                          online={c.type === 'direct' ? Boolean(peer?.online) : undefined}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate flex items-center gap-1">
                              {c.pinned && <Pin className="w-3 h-3 text-[var(--accent-blue)] shrink-0" />}
                              <span className="truncate">{c.title}</span>
                            </p>
                            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                              {formatRelativeTime(c.lastMessage?.createdAt || c.updatedAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-xs text-[var(--text-secondary)] truncate">
                              {typingByConv[c.id]
                                ? `${typingByConv[c.id]} is typing…`
                                : c.lastMessage?.text || (c.type === 'group' ? `${c.memberIds.length} members` : 'Say hello')}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {c.disappearing !== 'off' && (
                                <Timer className="w-3 h-3 text-[var(--accent-green)]" aria-label={`Auto-deletes in ${c.disappearing}`} />
                              )}
                              {c.unreadCount && c.unreadCount > 0 ? (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full accent-gradient-bg text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                                  {c.unreadCount}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Active Chat Thread */}
            <main
              className={`${
                isMobileThreadOpen ? 'flex' : 'hidden lg:flex'
              } flex-1 flex-col min-w-0 min-h-0 bg-[var(--bg-canvas)] relative`}
            >
              {activeConv ? (
                <>
                  {/* Chat Header */}
                  <header className="h-[56px] lg:h-[64px] px-3 sm:px-5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        aria-label="Back to chats"
                        className="lg:hidden w-10 h-10 -ml-1 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                      >
                        <ArrowLeft className="w-5 h-5" />
                      </button>
                      <Avatar
                        name={activeConv.title}
                        src={activeConv.avatarUrl}
                        size={38}
                        online={activeConv.type === 'direct' ? Boolean(peerForConv(activeConv)?.online) : undefined}
                      />
                      <div className="min-w-0">
                        <h2 className="font-display text-sm sm:text-[15px] font-bold text-[var(--text-primary)] truncate">
                          {activeConv.title}
                        </h2>
                        <p className="text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1.5">
                          <ShieldCheck className="w-3 h-3 text-[var(--accent-green)] shrink-0" />
                          <span>Encrypted</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {activeConv.type === 'group'
                              ? `${activeConv.memberIds.length}/${activeConv.maxMembers} members`
                              : peerForConv(activeConv)?.online
                              ? 'Online'
                              : 'Synced'}
                          </span>
                          {activeConv.disappearing !== 'off' && (
                            <>
                              <span aria-hidden="true" className="hidden sm:inline">·</span>
                              <span className="hidden sm:inline text-[var(--accent-green)]">
                                Auto-delete {activeConv.disappearing}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartCall(activeConv, 'voice')}
                        title="Voice call"
                        aria-label="Start voice call"
                        className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-green)] transition-colors cursor-pointer"
                      >
                        <Phone className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartCall(activeConv, 'video')}
                        title="Video call"
                        aria-label="Start video call"
                        className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-blue)] transition-colors cursor-pointer"
                      >
                        <Video className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartCall(activeConv, 'screen')}
                        title="Share screen"
                        aria-label="Start screen sharing"
                        className="hidden sm:flex w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-blue)] transition-colors cursor-pointer"
                      >
                        <MonitorUp className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowInfo((v) => !v)}
                        title="Conversation details"
                        aria-label="Open conversation details"
                        className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                      >
                        <MoreVertical className="w-[18px] h-[18px]" />
                      </button>
                    </div>
                  </header>

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-3">
                    {/* Encryption Banner */}
                    <div className="mx-auto max-w-md py-2 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center text-[11px] text-[var(--text-muted)] flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                      <span>
                        Personal messages and calls are end-to-end encrypted. No one outside this chat can read them.
                      </span>
                    </div>

                    {loadingMsgs ? (
                      <div className="py-12 text-center text-xs text-[var(--text-muted)]">Syncing encrypted history…</div>
                    ) : (
                      activeMessages.map((msg) => {
                        if (msg.type === 'system') {
                          return (
                            <div key={msg.id} className="text-center text-[11px] text-[var(--text-muted)] py-1">
                              {msg.text}
                            </div>
                          );
                        }

                        if (msg.type === 'call') {
                          return (
                            <div key={msg.id} className="flex justify-center py-1">
                              <div className="px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] flex items-center gap-2">
                                <PhoneCall className="w-3.5 h-3.5 text-[var(--accent-green)]" />
                                <span>{msg.text}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                  {formatRelativeTime(msg.createdAt)}
                                </span>
                              </div>
                            </div>
                          );
                        }

                        const isMine = msg.senderId === user.id;
                        const langCode = activeConv.defaultTargetLang || preferences.language || 'en';
                        const trKey = `${msg.id}:${langCode}`;
                        const shownTranslation = translatedText[trKey];
                        const isTranslating = translatingIds.has(msg.id);

                        return (
                          <div
                            key={msg.id}
                            className={`group flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                          >
                            {!isMine && activeConv.type === 'group' && (
                              <Avatar name={msg.senderName} src={msg.senderAvatar} size={28} className="mb-1" />
                            )}

                            <div className={`max-w-[84%] sm:max-w-[70%] xl:max-w-[60%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                              {!isMine && activeConv.type === 'group' && (
                                <span className="text-[11px] font-medium text-[var(--text-muted)] mb-1 ml-1">
                                  {msg.senderName}
                                </span>
                              )}

                              <div
                                className={`relative rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed ${
                                  msg.type === 'location'
                                    ? 'p-0 bg-transparent border-0'
                                    : isMine
                                    ? 'bubble-out-bg text-white rounded-br-md shadow-xs'
                                    : 'bg-[var(--bubble-in)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-bl-md'
                                }`}
                              >
                                {msg.type === 'location' && msg.location ? (
                                  <LocationCard
                                    location={msg.location}
                                    isMine={isMine}
                                    onStopLive={() => void handleStopLiveLocation(msg.id)}
                                  />
                                ) : msg.type === 'voice' && msg.attachment ? (
                                  <VoiceMessageCard
                                    attachment={msg.attachment}
                                    isMine={isMine}
                                    transcript={msg.transcript}
                                    transcribing={transcribingIds.has(msg.id)}
                                    onTranscribe={() => void handleTranscribeVoice(msg)}
                                  />
                                ) : (
                                  <div className="space-y-2">
                                    {msg.type === 'image' && msg.attachment && (
                                      <div className="rounded-xl overflow-hidden -mx-1 -mt-0.5 max-w-sm">
                                        <img
                                          src={msg.attachment.url}
                                          alt={msg.attachment.name}
                                          referrerPolicy="no-referrer"
                                          className="w-full max-h-[280px] object-cover"
                                        />
                                      </div>
                                    )}

                                    {msg.type === 'video' && msg.attachment && (
                                      <div className="rounded-xl overflow-hidden -mx-1 -mt-0.5 max-w-sm bg-black">
                                        <video
                                          src={msg.attachment.url}
                                          controls
                                          playsInline
                                          className="w-full max-h-[280px] object-contain"
                                        />
                                      </div>
                                    )}

                                    {msg.type === 'file' && msg.attachment && (
                                      <a
                                        href={msg.attachment.url}
                                        download={msg.attachment.name}
                                        className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                                          isMine
                                            ? 'bg-white/15 border-white/25 hover:bg-white/20 text-white'
                                            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
                                        }`}
                                      >
                                        <FileText className="w-5 h-5 shrink-0" />
                                        <div className="min-w-0 flex-1">
                                          <p className="text-xs font-semibold truncate">{msg.attachment.name}</p>
                                          <p className={`text-[11px] font-mono tabular-nums ${isMine ? 'text-white/75' : 'text-[var(--text-muted)]'}`}>
                                            {formatBytes(msg.attachment.size)}
                                          </p>
                                        </div>
                                        <Download className="w-4 h-4 shrink-0" />
                                      </a>
                                    )}

                                    {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}

                                    {shownTranslation && (
                                      <div
                                        className={`pt-2 border-t text-[13px] ${
                                          isMine
                                            ? 'border-white/25 text-white/95'
                                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                                        }`}
                                      >
                                        <span className={`text-[10.5px] font-medium block mb-0.5 ${isMine ? 'text-white/70' : 'text-[var(--accent-blue)]'}`}>
                                          Translated to {currentLangLabel}
                                        </span>
                                        {shownTranslation}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Reaction Picker Popover */}
                                {reactionPickerMsgId === msg.id && (
                                  <div
                                    className={`absolute -top-11 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-lg ${
                                      isMine ? 'right-0' : 'left-0'
                                    }`}
                                  >
                                    {QUICK_REACTIONS.map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        onClick={() => void handleReact(msg.id, em)}
                                        className="w-8 h-8 rounded-full hover:bg-[var(--bg-surface-muted)] text-base flex items-center justify-center cursor-pointer"
                                      >
                                        {em}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Reactions Display */}
                              {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {Object.entries(msg.reactions).map(([em, users]) => (
                                    <button
                                      key={em}
                                      type="button"
                                      onClick={() => void handleReact(msg.id, em)}
                                      className="px-2 py-0.5 rounded-full text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer tabular-nums"
                                    >
                                      <span>{em}</span>
                                      <span className="text-[11px] text-[var(--text-muted)]">{users.length}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              {/* Quiet Message Metadata & Actions */}
                              <div className="mt-1 px-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                <span className="font-mono tabular-nums">{formatRelativeTime(msg.createdAt)}</span>
                                {msg.expiresAt && (
                                  <span className="inline-flex items-center gap-0.5 text-[var(--accent-green)]" title="Self-deleting message">
                                    <Timer className="w-3 h-3" />
                                  </span>
                                )}
                                {isMine && <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-blue)]" />}

                                {msg.text && msg.type !== 'location' && (
                                  <button
                                    type="button"
                                    disabled={isTranslating}
                                    onClick={() => void handleTranslateMessage(msg)}
                                    className="inline-flex items-center gap-1 text-[var(--accent-blue)] hover:underline cursor-pointer disabled:opacity-50"
                                  >
                                    {isTranslating ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Globe2 className="w-3 h-3" />
                                    )}
                                    <span>{shownTranslation ? 'Re-translate' : 'Translate'}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setReactionPickerMsgId((v) => (v === msg.id ? null : msg.id))}
                                  aria-label="Add reaction"
                                  className="opacity-70 sm:opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)] transition-opacity cursor-pointer"
                                >
                                  <Smile className="w-3.5 h-3.5" />
                                </button>

                                {isMine && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteMessage(msg.id)}
                                    aria-label="Delete message"
                                    className="opacity-70 sm:opacity-0 group-hover:opacity-100 hover:text-rose-500 transition-opacity cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {typingByConv[activeConv.id] && (
                      <div className="text-xs text-[var(--text-muted)] px-1">{typingByConv[activeConv.id]} is typing…</div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Upload Progress Bar */}
                  {uploadProgress && (
                    <div className="mx-3 sm:mx-6 mb-2 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-3 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-blue)] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between mb-1">
                          <span className="truncate font-medium">{uploadProgress.name}</span>
                          <span className="font-mono tabular-nums text-[var(--text-muted)]">{uploadProgress.pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                          <div
                            className="h-full accent-gradient-bg transition-all duration-150"
                            style={{ width: `${uploadProgress.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Message Composer */}
                  <footer className="bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] px-3 sm:px-5 py-2.5 pb-safe shrink-0 relative">
                    {showTimerMenu && (
                      <div className="absolute bottom-[68px] left-3 sm:left-5 z-30 w-48 p-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl">
                        <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">Self-deleting timer</p>
                        {(['off', '30s', '5m', '1h', '24h', '7d'] as DisappearingOption[]).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setShowTimerMenu(false);
                              void handleUpdateConversation({ disappearing: opt });
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium cursor-pointer ${
                              activeConv.disappearing === opt
                                ? 'bg-[var(--accent-green-soft)] text-[var(--accent-green)]'
                                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                            }`}
                          >
                            {opt === 'off' ? 'Off (Keep messages)' : `Delete after ${opt}`}
                          </button>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleSendMessage} className="flex items-end gap-1.5 sm:gap-2">
                      <div className="flex items-center shrink-0">
                        <label
                          title="Attach file or media (up to 2 GB)"
                          aria-label="Attach file"
                          className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-blue)] cursor-pointer transition-colors"
                        >
                          <Paperclip className="w-[19px] h-[19px]" />
                          <input
                            type="file"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleFileAttach(f);
                              e.currentTarget.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowCamera(true)}
                          title="Snap photo or record video"
                          aria-label="Open camera"
                          className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-green)] cursor-pointer transition-colors"
                        >
                          <Camera className="w-[19px] h-[19px]" />
                        </button>
                        <button
                          type="button"
                          onClick={handleShareLocation}
                          title="Share live location"
                          aria-label="Share live location"
                          className="w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-green)] cursor-pointer transition-colors"
                        >
                          <MapPin className="w-[19px] h-[19px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowTimerMenu((v) => !v)}
                          title="Self-deleting message timer"
                          aria-label="Set disappearing timer"
                          className={`hidden sm:flex w-10 h-10 rounded-xl hover:bg-[var(--bg-surface-muted)] items-center justify-center cursor-pointer transition-colors ${
                            activeConv.disappearing !== 'off'
                              ? 'text-[var(--accent-green)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          <Timer className="w-[19px] h-[19px]" />
                        </button>
                      </div>

                      {recording ? (
                        <div className="flex-1 h-11 px-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/70 flex items-center justify-between text-sm text-rose-700 dark:text-rose-200">
                          <span className="inline-flex items-center gap-2 font-medium">
                            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                            <span>Recording voice message…</span>
                          </span>
                          <span className="font-mono tabular-nums">{formatDuration(recordSec)}</span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={draft}
                          onChange={(e) => handleDraftChange(e.target.value)}
                          placeholder="Message securely…"
                          className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35 focus:border-[var(--accent-blue)]"
                        />
                      )}

                      {draft.trim() ? (
                        <button
                          type="submit"
                          disabled={sending}
                          aria-label="Send message"
                          className="w-11 h-11 rounded-xl accent-gradient-bg text-white flex items-center justify-center shrink-0 hover:opacity-95 active:scale-95 transition cursor-pointer"
                        >
                          <Send className="w-[18px] h-[18px]" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void toggleVoiceRecording()}
                          aria-label={recording ? 'Stop and send voice message' : 'Record voice message'}
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer ${
                            recording
                              ? 'bg-rose-600 text-white hover:bg-rose-500'
                              : 'accent-gradient-bg text-white hover:opacity-95'
                          }`}
                        >
                          {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-[19px] h-[19px]" />}
                        </button>
                      )}
                    </form>
                  </footer>

                  {/* Right Details Drawer */}
                  {showInfo && (
                    <ChatInfoDrawer
                      conversation={activeConv}
                      contacts={contactsWithPresence}
                      currentUser={user}
                      messages={activeMessages}
                      onClose={() => setShowInfo(false)}
                      onUpdateConversation={(patch) => void handleUpdateConversation(patch)}
                    />
                  )}
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                  <Logo size={48} showWordmark={false} />
                  <h2 className="mt-4 font-display text-xl font-bold text-[var(--text-primary)]">
                    Select a conversation
                  </h2>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-sm">
                    Text, call, share screens, send files up to 2 GB, and translate across languages seamlessly.
                  </p>
                  <button
                    type="button"
                    onClick={() => openNewChatModal('direct')}
                    className="mt-5 h-11 px-5 rounded-xl accent-gradient-bg text-white text-sm font-semibold cursor-pointer"
                  >
                    Start new chat or group
                  </button>
                </div>
              )}
            </main>
          </>
        )}

        {section === 'updates' && (
          <div className="flex-1 h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-8 lg:px-10 pb-24 lg:pb-10">
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                    Updates
                  </h1>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Share photos, videos, and text status updates that automatically disappear after 24 hours.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStoryComposer(true)}
                    className="h-10 px-4 rounded-xl accent-gradient-bg text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-95"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Add Status</span>
                  </button>
                </div>
              </div>

              {/* Instagram-style Story Rings Row */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4">
                <StoriesBar
                  user={user}
                  groups={storyGroups}
                  onOpenComposer={() => setShowStoryComposer(true)}
                  onOpenGroup={(idx) => setActiveStoryGroupIdx(idx)}
                />
              </div>

              {/* Active 24h Status Cards Grid */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Recent 24-hour statuses
                </h2>
                {storyGroups.length === 0 ? (
                  <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-10 text-center space-y-3">
                    <CircleDashed className="w-9 h-9 mx-auto text-[var(--accent-green)]" />
                    <p className="text-sm font-semibold text-[var(--text-primary)]">No active status updates yet</p>
                    <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto">
                      Snap a photo, record a video from your camera, or share a colorful text status.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowStoryComposer(true)}
                      className="h-10 px-4 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Type className="w-3.5 h-3.5" />
                      <span>Create your first status</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                    {storyGroups.map((group, idx) => {
                      const latest = group.items[group.items.length - 1];
                      return (
                        <button
                          key={group.userId}
                          type="button"
                          onClick={() => setActiveStoryGroupIdx(idx)}
                          className="group relative aspect-[9/14] rounded-2xl overflow-hidden bg-[#0a1419] border border-[var(--border-hairline)] text-left cursor-pointer shadow-xs hover:shadow-md transition-shadow"
                        >
                          {latest.type === 'text' ? (
                            <div
                              className="absolute inset-0 flex items-center justify-center p-4 text-center"
                              style={{ background: latest.bgGradient || 'linear-gradient(155deg, #047857 0%, #0d9488 48%, #0369a1 100%)' }}
                            >
                              <p className="text-white text-sm font-bold leading-snug line-clamp-5">{latest.text}</p>
                            </div>
                          ) : latest.type === 'video' ? (
                            <video
                              src={latest.mediaUrl}
                              muted
                              playsInline
                              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <img
                              src={latest.mediaUrl}
                              alt={latest.text || group.userName}
                              referrerPolicy="no-referrer"
                              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )}

                          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75 pointer-events-none" />

                          {/* Top author ring */}
                          <div className="absolute top-3 left-3 flex items-center gap-2 right-3">
                            <div
                              className="rounded-full p-[2px] shrink-0"
                              style={{
                                background: group.hasUnviewed
                                  ? 'linear-gradient(45deg, #059669 0%, #06b6d4 48%, #ec4899 100%)'
                                  : 'rgba(255,255,255,0.55)',
                              }}
                            >
                              <Avatar name={group.userName} src={group.userAvatar} size={30} />
                            </div>
                          </div>

                          {/* Bottom label */}
                          <div className="absolute bottom-3 left-3 right-3 text-white">
                            <p className="text-xs font-semibold truncate">{group.isMine ? 'Your story' : group.userName}</p>
                            <div className="flex items-center gap-2 text-[10.5px] text-white/80 mt-0.5 font-mono">
                              <span>{formatRelativeTime(latest.createdAt)}</span>
                              {group.isMine && (
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="w-3 h-3" /> {latest.viewedBy.length}
                                  <Heart className="w-3 h-3 ml-1" /> {latest.likes.length}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {section === 'groups' && (
          <div className="flex-1 h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-8 lg:px-10 pb-24 lg:pb-10">
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                    Ummah Lounge
                  </h1>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
                    Real-time Islamic discussion open to signed-in members. For private 1-on-1 chat, add someone as a Brother or Sister first.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setContactsInitialTab('add');
                      setShowContactsSync(true);
                    }}
                    className="h-10 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[var(--bg-surface-muted)]"
                  >
                    <UserPlus className="w-4 h-4 text-[var(--accent-green)]" />
                    <span>Add &amp; Invite</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewChatModal('group')}
                    className="h-10 px-4 rounded-xl accent-gradient-bg text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-95"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Group</span>
                  </button>
                </div>
              </div>

              {groupConversations.length === 0 ? (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-12 text-center space-y-3">
                  <Users className="w-10 h-10 mx-auto text-[var(--accent-blue)]" />
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)]">No groups in Ummah Lounge yet</h2>
                  <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                    Create an encrypted group chat with 3 to 500 members for real-time Islamic discussion.
                  </p>
                  <button
                    type="button"
                    onClick={() => openNewChatModal('group')}
                    className="h-10 px-5 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create your first group</span>
                  </button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3.5">
                  {groupConversations.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <Avatar name={c.title} src={c.avatarUrl} size={48} />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[15px] font-bold text-[var(--text-primary)] truncate">{c.title}</h3>
                          <p className="text-xs text-[var(--text-muted)] mt-0.5 line-clamp-2">
                            {c.description || 'End-to-end encrypted group conversation'}
                          </p>
                          <p className="text-[11px] font-mono text-[var(--accent-green)] mt-1.5">
                            {c.memberIds.length} / {c.maxMembers} members
                            {c.disappearing !== 'off' ? ` · Auto-delete ${c.disappearing}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-hairline)]">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(c.id);
                            setSection('chats');
                            setMobileShowThread(true);
                          }}
                          className="flex-1 h-9 px-3 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Open Chat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartCall(c, 'video')}
                          aria-label={`Start video call in ${c.title}`}
                          className="h-9 px-3 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Call</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {section === 'calls' && (
          <div className="flex-1 h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-8 lg:px-10 pb-24 lg:pb-10">
            <div className="max-w-4xl mx-auto space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  Calls &amp; Collaboration
                </h1>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Encrypted HD voice, video, and live screen sharing over the internet — no carrier minutes used.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {conversations.map((c) => {
                  const peer = peerForConv(c);
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={c.title}
                          src={c.avatarUrl}
                          size={44}
                          online={c.type === 'direct' ? Boolean(peer?.online) : undefined}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{c.title}</p>
                          <p className="text-xs text-[var(--text-muted)] flex items-center gap-1 truncate">
                            {c.type === 'group' ? (
                              <>
                                <Users className="w-3 h-3" />
                                <span>{c.memberIds.length} members</span>
                              </>
                            ) : (
                              <span>{peer?.bio || peer?.phone || 'Encrypted line'}</span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartCall(c, 'voice')}
                          aria-label={`Voice call ${c.title}`}
                          className="w-10 h-10 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartCall(c, 'video')}
                          aria-label={`Video call ${c.title}`}
                          className="w-10 h-10 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartCall(c, 'screen')}
                          aria-label={`Share screen with ${c.title}`}
                          className="w-10 h-10 rounded-xl bg-[var(--bg-surface-muted)] text-[var(--text-primary)] flex items-center justify-center hover:opacity-85 cursor-pointer"
                        >
                          <MonitorUp className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {section === 'you' && (
          <ProfileView
            user={user}
            preferences={preferences}
            deviceCount={devices.length}
            groupCount={groupConversations.length}
            onUpdateProfile={handleUpdateProfile}
            onUpdatePreferences={(patch) => void handleUpdatePreferences(patch)}
            onOpenSearch={() => setSection('chats')}
            onOpenStatusComposer={() => setShowStoryComposer(true)}
            onOpenContactsSync={() => setShowContactsSync(true)}
            onOpenNewGroup={() => openNewChatModal('group')}
            onNavigate={(dest) => setSection(dest)}
            onLogout={() => void handleLogout()}
            onToast={showToast}
          />
        )}

        {section === 'vault' && <VaultView onToast={showToast} />}

        {section === 'settings' && (
          <SettingsView
            user={user}
            preferences={preferences}
            devices={devices}
            onUpdatePreferences={(patch) => void handleUpdatePreferences(patch)}
            onUpdateProfile={(patch) => void handleUpdateProfile(patch)}
            onRevokeDevice={(id) => void handleRevokeDevice(id)}
            onLogout={() => void handleLogout()}
            onToast={showToast}
          />
        )}
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (WhatsApp iOS 5-tab layout) */}
      {!isMobileThreadOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[60px] pb-safe bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] grid grid-cols-5 items-center"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  active ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'
                }`}
              >
                <div className="relative">
                  {item.isAvatar ? (
                    <div
                      className={`rounded-full p-[1.5px] ${
                        active ? 'ring-[1.5px] ring-[var(--text-primary)]' : ''
                      }`}
                    >
                      <Avatar name={user.name} src={user.avatarUrl} size={22} />
                    </div>
                  ) : (
                    <Icon className="w-[21px] h-[21px]" />
                  )}
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--accent-green)] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-[9.5px] leading-[1.08] mt-0.5 text-center truncate max-w-full px-0.5">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Modals & Call Stage */}
      {showNewChat && (
        <NewChatModal
          contacts={contactsWithPresence}
          initialTab={newChatInitialTab}
          onClose={() => setShowNewChat(false)}
          onCreateDirect={(c) => void handleCreateDirect(c)}
          onCreateGroup={(p) => void handleCreateGroup(p)}
        />
      )}

      {showCamera && (
        <CameraModal
          initialMode="photo"
          allowVideo
          allowCaption
          onCapture={(res) => void handleCameraCaptureToChat(res)}
          onClose={() => setShowCamera(false)}
        />
      )}

      {showStoryComposer && (
        <StoryComposerModal
          onCreated={() => void refreshStories()}
          onClose={() => setShowStoryComposer(false)}
          onToast={showToast}
        />
      )}

      {activeStoryGroupIdx !== null && storyGroups[activeStoryGroupIdx] && (
        <StoryViewer
          groups={storyGroups}
          initialGroupIndex={activeStoryGroupIdx}
          currentUserId={user.id}
          onClose={() => setActiveStoryGroupIdx(null)}
          onMarkViewed={handleMarkStoryViewed}
          onToggleLike={(id) => void handleToggleStoryLike(id)}
          onReply={(uid, uName, txt) => void handleReplyToStory(uid, uName, txt)}
          onDeleteStory={(id) => void handleDeleteStory(id)}
        />
      )}

      {showContactsSync && (
        <ContactsSyncModal
          currentUser={user}
          initialTab={contactsInitialTab}
          onClose={() => setShowContactsSync(false)}
          onMessageUser={(u) => {
            setShowContactsSync(false);
            void handleCreateDirect(u);
          }}
          onCallUser={(u) => void handleCallContactUser(u)}
          onToast={showToast}
        />
      )}

      {activeCall && (
        <CallModal
          call={activeCall}
          wsSend={wsSend}
          remoteSignal={remoteSignal}
          onAcceptIncoming={() => {
            setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
            wsSend('call:accept', {
              conversationId: activeCall.conversationId,
              targetUserId: activeCall.fromUserId,
            });
          }}
          onEnd={(dur) => void handleEndCall(dur)}
        />
      )}

      {/* Non-intrusive Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] px-4 py-2.5 rounded-xl bg-[#0e202b] text-white text-xs font-medium shadow-lg border border-white/10 flex items-center gap-2.5"
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification" className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
