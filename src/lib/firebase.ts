import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  type Firestore,
  getDoc,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore/lite';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AttachmentMeta,
  Conversation,
  LinkedDevice,
  Message,
  UserPreferences,
  UserProfile,
} from '../types';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    // Use Firestore Lite (stateless HTTPS REST) because live messaging runs over Express /ws.
    // This eliminates persistent WebChannel Listen/channel drops and offline-mode errors
    // in mobile networks, iframes, and strict proxies while keeping all security rules enforced.
    return initializeFirestore(
      app,
      { ignoreUndefinedProperties: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Keep Firebase Google sessions signed in across browser restarts
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code;
  const msg = error.message.toLowerCase();
  return code === 'unavailable' || msg.includes('the client is offline');
}

function canReachFirestore(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}

let connectionCheckStarted = false;

export async function testConnection(): Promise<void> {
  if (!canReachFirestore() || !auth.currentUser) {
    return;
  }
  try {
    // Firestore Lite has no local cache, so getDoc always queries the Cloud Firestore server over REST.
    await getDoc(doc(db, 'test', 'connection'));
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      // Errors like permission-denied prove Cloud Firestore is reachable.
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (!canReachFirestore() || !auth.currentUser) {
      return;
    }
    try {
      await getDoc(doc(db, 'test', 'connection'));
    } catch (retryError) {
      if (isOfflineOrUnavailableError(retryError)) {
        console.warn('Cloud Firestore is temporarily unreachable; operating with backend sync until connection resumes.');
      }
    }
  }
}

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (fbUser) => {
    if (fbUser && !connectionCheckStarted) {
      connectionCheckStarted = true;
      window.setTimeout(() => {
        void testConnection();
      }, 400);
    }
  });
}

// Sanitize strings strictly against firebase-blueprint.json bounds
function clamp(value: string | undefined, max: number, fallback = ''): string {
  const v = (value ?? fallback).trim();
  return v.slice(0, max);
}

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export async function syncUserProfileToFirestore(
  profile: UserProfile,
  preferences: UserPreferences
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = safeId(fbUser.uid);

  const pubPath = `users/${uid}/public/profile`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'public', 'profile'),
      {
        userId: uid,
        name: clamp(profile.name, 64, 'Member'),
        avatarUrl: clamp(profile.avatarUrl, 512),
        language: clamp(profile.language, 10, 'en'),
        bio: clamp(profile.bio, 140),
        online: true,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pubPath);
  }

  const privPath = `users/${uid}/private/info`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'info'),
      {
        userId: uid,
        email: clamp(fbUser.email || profile.email, 120, 'user@interactive.global'),
        phone: clamp(profile.phone || 'Not set', 32, 'Not set'),
        countryCode: clamp(profile.countryCode || '+1', 8, '+1'),
        preferences,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privPath);
  }
}

export async function syncPreferencesToFirestore(preferences: UserPreferences): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !canReachFirestore()) return;
  const uid = safeId(fbUser.uid);
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      preferences,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncDeviceToFirestore(device: LinkedDevice): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = safeId(fbUser.uid);
  const did = safeId(device.id);
  const path = `users/${uid}/devices/${did}`;
  try {
    await setDoc(doc(db, 'users', uid, 'devices', did), {
      deviceId: did,
      userId: uid,
      name: clamp(device.name, 80, 'Browser Session'),
      platform: device.platform,
      location: clamp(device.location, 80, 'Synced online'),
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDeviceFromFirestore(deviceId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = safeId(fbUser.uid);
  const did = safeId(deviceId);
  const path = `users/${uid}/devices/${did}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', did));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const ensuredConversations = new Set<string>();

export async function syncConversationToFirestore(
  conv: Conversation,
  ownerName: string,
  ownerAvatar = ''
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return false;
  const uid = safeId(fbUser.uid);
  const cid = safeId(conv.id);
  const cacheKey = `${uid}:${cid}`;
  if (ensuredConversations.has(cacheKey)) return true;

  const membershipRef = doc(db, 'users', uid, 'memberships', cid);
  try {
    // Owner can always read their own membership doc (never throws permission-denied).
    const existingMembership = await getDoc(membershipRef);
    if (existingMembership.exists()) {
      ensuredConversations.add(cacheKey);
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/memberships/${cid}`);
  }

  const path = `conversations/${cid}`;
  const rawLang = clamp(conv.defaultTargetLang, 10, 'en');
  const safeLang = rawLang.length >= 2 ? rawLang : 'en';
  const safeType = conv.type === 'group' ? 'group' : 'direct';
  const safeDisappearing = ['off', '30s', '5m', '1h', '24h', '7d'].includes(conv.disappearing)
    ? conv.disappearing
    : 'off';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', cid), {
      id: cid,
      type: safeType,
      title: clamp(conv.title, 80, 'Conversation'),
      description: clamp(conv.description, 240),
      avatarUrl: clamp(conv.avatarUrl, 512),
      ownerId: uid,
      maxMembers: Math.min(Math.max(Math.round(Number(conv.maxMembers) || 500), 2), 500),
      memberCount: Math.min(Math.max(Math.round(conv.memberIds?.length || 1), 1), 500),
      disappearing: safeDisappearing,
      encrypted: Boolean(conv.encrypted),
      autoTranslate: Boolean(conv.autoTranslate),
      defaultTargetLang: safeLang,
      pinned: Boolean(conv.pinned),
      lastMessageText: clamp(conv.lastMessage?.text, 200),
      lastMessageSender: clamp(conv.lastMessage?.senderName, 64),
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'conversations', cid, 'members', uid), {
      userId: uid,
      role: 'owner',
      name: clamp(ownerName, 64, 'Owner'),
      avatarUrl: clamp(ownerAvatar, 512),
      joinedAt: serverTimestamp(),
    });
    batch.set(membershipRef, {
      conversationId: cid,
      userId: uid,
      type: safeType,
      title: clamp(conv.title, 80, 'Conversation'),
      avatarUrl: clamp(conv.avatarUrl, 512),
      memberCount: Math.min(Math.max(Math.round(conv.memberIds?.length || 1), 1), 500),
      maxMembers: Math.min(Math.max(Math.round(Number(conv.maxMembers) || 500), 2), 500),
      disappearing: safeDisappearing,
      pinned: Boolean(conv.pinned),
      unreadCount: 0,
      lastMessageText: clamp(conv.lastMessage?.text, 200),
      lastMessageAt: serverTimestamp(),
    });
    await batch.commit();
    ensuredConversations.add(cacheKey);
    return true;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') {
      // Conversation may already exist in Firestore with another owner; skip silently
      // rather than overwriting immutable ownerId/createdAt fields.
      return false;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMessageToFirestore(msg: Message, conv?: Conversation): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = safeId(fbUser.uid);
  const cid = safeId(msg.conversationId);
  const mid = safeId(msg.id);
  const cacheKey = `${uid}:${cid}`;

  if (!ensuredConversations.has(cacheKey)) {
    if (conv) {
      const ready = await syncConversationToFirestore(conv, msg.senderName, msg.senderAvatar);
      if (!ready) return;
    } else {
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'memberships', cid));
        if (!snap.exists()) return;
        ensuredConversations.add(cacheKey);
      } catch {
        return;
      }
    }
  }

  const allowedTypes = new Set(['text', 'voice', 'video', 'file', 'image', 'location', 'system', 'call']);
  const safeType = allowedTypes.has(msg.type) ? msg.type : 'text';
  const path = `conversations/${cid}/messages/${mid}`;
  try {
    await setDoc(doc(db, 'conversations', cid, 'messages', mid), {
      id: mid,
      conversationId: cid,
      senderId: uid,
      senderName: clamp(msg.senderName, 64, 'Member'),
      senderAvatar: clamp(msg.senderAvatar, 512),
      type: safeType,
      text: clamp(msg.text, 8000),
      ...(msg.ciphertext ? { ciphertext: clamp(msg.ciphertext, 16000) } : {}),
      ...(msg.iv ? { iv: clamp(msg.iv, 64) } : {}),
      encrypted: Boolean(msg.encrypted),
      ...(msg.transcript ? { transcript: clamp(msg.transcript, 8000) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncVaultFileToFirestore(
  att: AttachmentMeta,
  conversationTitle = 'Cloud Vault'
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = safeId(fbUser.uid);
  const fid = safeId(att.id);
  const path = `users/${uid}/vault/${fid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'vault', fid), {
      id: fid,
      userId: uid,
      name: clamp(att.name, 160, 'file'),
      mimeType: clamp(att.mimeType, 120, 'application/octet-stream'),
      size: Math.min(Math.max(Math.round(att.size), 0), 2147483648),
      url: clamp(att.url, 512),
      conversationId: clamp(att.conversationId, 128),
      conversationTitle: clamp(conversationTitle, 80),
      uploadedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
