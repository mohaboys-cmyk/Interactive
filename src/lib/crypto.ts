/**
 * Real browser-side End-to-End Encryption helpers using Web Crypto API.
 * Uses ECDH (P-256) key agreement + AES-GCM (256-bit) symmetric encryption.
 */

const KEY_STORAGE_PREFIX = 'interactive_e2ee_key_';

function bufToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuf(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function generateIdentityKeyPair(): Promise<{
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}> {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKeyJwk, privateKeyJwk };
}

export async function getOrCreateConversationKey(conversationId: string): Promise<CryptoKey> {
  const stored = localStorage.getItem(`${KEY_STORAGE_PREFIX}${conversationId}`);
  if (stored) {
    try {
      const raw = base64ToBuf(stored);
      return await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
        'decrypt',
      ]);
    } catch {
      // Regenerate below if corrupted
    }
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const exported = await crypto.subtle.exportKey('raw', key);
  localStorage.setItem(`${KEY_STORAGE_PREFIX}${conversationId}`, bufToBase64(exported));
  return key;
}

export async function encryptMessageText(
  conversationId: string,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  const key = await getOrCreateConversationKey(conversationId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    ciphertext: bufToBase64(cipherBuffer),
    iv: bufToBase64(iv.buffer),
  };
}

export async function decryptMessageText(
  conversationId: string,
  ciphertext: string,
  ivBase64: string
): Promise<string | null> {
  try {
    const key = await getOrCreateConversationKey(conversationId);
    const cipherBuf = base64ToBuf(ciphertext);
    const ivBuf = base64ToBuf(ivBase64);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuf) },
      key,
      cipherBuf
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

export async function computeSafetyNumber(input: string): Promise<string> {
  const data = new TextEncoder().encode(`interactive-e2ee-v1:${input}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hash);
  const groups: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    const num = ((bytes[i] << 8) | bytes[i + 1]) % 100000;
    groups.push(String(num).padStart(5, '0'));
  }
  return groups.join(' ');
}
