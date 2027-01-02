import type { AttachmentMeta } from '../types';

const TOKEN_KEY = 'interactive_auth_token';
const STAY_KEY = 'interactive_stay_signed_in';

export function getStaySignedInPreference(): boolean {
  try {
    const val = localStorage.getItem(STAY_KEY);
    return val !== '0';
  } catch {
    return true;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null, staySignedIn = true): void {
  try {
    if (token) {
      localStorage.setItem(STAY_KEY, staySignedIn ? '1' : '0');
      if (staySignedIn) {
        localStorage.setItem(TOKEN_KEY, token);
        sessionStorage.removeItem(TOKEN_KEY);
      } else {
        sessionStorage.setItem(TOKEN_KEY, token);
        localStorage.removeItem(TOKEN_KEY);
      }
    } else {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !(options.body instanceof ArrayBuffer) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let errMessage = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) errMessage = data.error;
    } catch {
      // keep default
    }
    throw new Error(errMessage);
  }
  return (await res.json()) as T;
}

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks for resumable uploads up to 2GB

export async function uploadFileSmart(
  file: File | Blob,
  options: {
    name: string;
    mimeType: string;
    conversationId: string;
    durationSec?: number;
    waveform?: number[];
    onProgress?: (pct: number) => void;
  }
): Promise<AttachmentMeta> {
  const token = getStoredToken();
  const size = file.size;

  // Use chunked upload for files larger than 8 MB (supports up to 2GB seamlessly)
  if (size > 8 * 1024 * 1024) {
    const init = await apiFetch<{ uploadId: string }>('/api/upload/init', {
      method: 'POST',
      body: JSON.stringify({
        name: options.name,
        mimeType: options.mimeType,
        size,
        conversationId: options.conversationId,
      }),
    });

    let offset = 0;
    while (offset < size) {
      const end = Math.min(offset + CHUNK_SIZE, size);
      const chunk = file.slice(offset, end);
      const buf = await chunk.arrayBuffer();
      const res = await fetch(`/api/upload/chunk/${init.uploadId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: buf,
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Chunk upload failed.');
      offset = end;
      options.onProgress?.(Math.round((offset / size) * 100));
    }

    const done = await apiFetch<{ attachment: AttachmentMeta }>(`/api/upload/complete/${init.uploadId}`, {
      method: 'POST',
    });
    return done.attachment;
  }

  // Fast single-request multipart upload for standard files & voice notes
  const form = new FormData();
  form.append('file', file, options.name);
  form.append('conversationId', options.conversationId);
  if (options.mimeType) form.append('mimeType', options.mimeType);
  if (options.durationSec !== undefined) form.append('durationSec', String(options.durationSec));
  if (options.waveform) form.append('waveform', JSON.stringify(options.waveform));

  const res = await new Promise<{ attachment: AttachmentMeta }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.withCredentials = true;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) options.onProgress?.(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(parsed);
        else reject(new Error(parsed?.error || 'Upload failed'));
      } catch {
        reject(new Error('Upload failed'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(form);
  });

  options.onProgress?.(100);
  return res.attachment;
}

export function buildWsUrl(token: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}
