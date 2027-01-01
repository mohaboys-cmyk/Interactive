import { useCallback, useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  Upload,
  UserPlus,
  MessageSquare,
  Phone,
  Send,
  Copy,
  Check,
  Loader2,
  Smartphone,
  Share2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { apiFetch } from '../lib/api';
import { COUNTRY_CODES, type SyncedContactEntry, type UserProfile } from '../types';

interface SyncResponse {
  synced: SyncedContactEntry[];
  matched: SyncedContactEntry[];
  unregistered: SyncedContactEntry[];
}

interface InviteResponse {
  inviteUrl: string;
  message: string;
  smsUri: string;
  entry: SyncedContactEntry;
}

type ContactPickerNavigator = Navigator & {
  contacts?: {
    select: (props: string[], options?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
};

function parseVCard(text: string): Array<{ name: string; phone: string }> {
  const results: Array<{ name: string; phone: string }> = [];
  const cards = text.split(/BEGIN:VCARD/i).slice(1);
  for (const card of cards) {
    const fnMatch = card.match(/^FN[^:]*:(.+)$/im);
    const name = fnMatch ? fnMatch[1].trim() : '';
    const telMatches = card.matchAll(/^TEL[^:]*:(.+)$/gim);
    for (const m of telMatches) {
      const phone = m[1].trim();
      if (phone.replace(/[^\d]/g, '').length >= 6) {
        results.push({ name: name || phone, phone });
      }
    }
  }
  return results;
}

export function ContactsSyncModal({
  onClose,
  onMessageUser,
  onCallUser,
  onToast,
}: {
  onClose: () => void;
  onMessageUser: (user: UserProfile) => void;
  onCallUser: (user: UserProfile) => void;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [matched, setMatched] = useState<SyncedContactEntry[]>([]);
  const [unregistered, setUnregistered] = useState<SyncedContactEntry[]>([]);

  const [manualName, setManualName] = useState('');
  const [countryCode, setCountryCode] = useState('+1');
  const [manualPhone, setManualPhone] = useState('');

  const [activeInvite, setActiveInvite] = useState<InviteResponse | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const loadSynced = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SyncResponse>('/api/contacts/synced');
      setMatched(res.matched);
      setUnregistered(res.unregistered);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load synced contacts.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadSynced();
  }, [loadSynced]);

  const submitContactsBatch = async (contacts: Array<{ name: string; phone: string }>) => {
    if (contacts.length === 0) {
      onToast('No valid phone numbers found.');
      return;
    }
    setSyncing(true);
    try {
      const res = await apiFetch<SyncResponse>('/api/contacts/sync', {
        method: 'POST',
        body: JSON.stringify({ contacts }),
      });
      setMatched(res.matched);
      setUnregistered(res.unregistered);
      onToast(`Synced ${contacts.length} number${contacts.length === 1 ? '' : 's'} — ${res.matched.length} on interactive.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Contact sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDevicePickerSync = async () => {
    const nav = navigator as ContactPickerNavigator;
    if (!nav.contacts?.select) {
      onToast('Phone Contact Picker is supported on Android/mobile browsers. Use .vcf import or add numbers manually below.');
      return;
    }
    try {
      const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
      const rows: Array<{ name: string; phone: string }> = [];
      for (const c of picked) {
        const name = c.name?.[0] || '';
        for (const tel of c.tel || []) {
          if (tel.replace(/[^\d]/g, '').length >= 6) {
            rows.push({ name: name || tel, phone: tel });
          }
        }
      }
      await submitContactsBatch(rows);
    } catch {
      onToast('Contact selection was canceled.');
    }
  };

  const handleVcfImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseVCard(text);
      await submitContactsBatch(parsed);
    } catch {
      onToast('Could not read vCard file.');
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualPhone.trim();
    if (raw.replace(/[^\d]/g, '').length < 6) {
      onToast('Enter a valid phone number.');
      return;
    }
    const fullPhone = raw.startsWith('+') ? raw : `${countryCode} ${raw}`;
    await submitContactsBatch([{ name: manualName.trim() || fullPhone, phone: fullPhone }]);
    setManualName('');
    setManualPhone('');
  };

  const handleSendInvite = async (entry: SyncedContactEntry) => {
    setInvitingId(entry.id);
    try {
      const res = await apiFetch<InviteResponse>('/api/contacts/invite', {
        method: 'POST',
        body: JSON.stringify({ phone: entry.phone, name: entry.name }),
      });
      setActiveInvite(res);
      setUnregistered((prev) =>
        prev.map((x) => (x.id === entry.id ? { ...x, inviteSentAt: Date.now(), inviteUrl: res.inviteUrl } : x))
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not prepare invite link.');
    } finally {
      setInvitingId(null);
    }
  };

  const handleCopyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(true);
      onToast('Registration invite link copied.');
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      onToast('Copy failed — select and copy the link manually.');
    }
  };

  const handleShareLink = async (inv: InviteResponse) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join interactive', text: inv.message, url: inv.inviteUrl });
        return;
      } catch {
        // canceled
      }
    }
    void handleCopyLink(inv.inviteUrl);
  };

  return (
    <div
      role="dialog"
      aria-label="Sync contacts and invite friends"
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Contacts Sync</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Connect with registered users or send registration links
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contacts sync"
            className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Quick Sync Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleDevicePickerSync()}
              className="h-12 px-3 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
              <span>Sync Phone Book</span>
            </button>
            <label className="h-12 px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:border-[var(--border-strong)] cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Import .vcf</span>
              <input
                type="file"
                accept=".vcf,text/vcard"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleVcfImport(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>

          {/* Manual Phone Number Entry */}
          <form onSubmit={(e) => void handleManualAdd(e)} className="p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-[var(--accent-green)]" />
              <span>Check or add a phone number</span>
            </p>
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Contact name (optional)"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
            />
            <div className="flex gap-2">
              <select
                aria-label="Country code"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="h-10 px-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)]"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={`${c.flag}-${c.code}`} value={c.code}>
                    {c.flag} {c.code}
                  </option>
                ))}
              </select>
              <input
                type="tel"
                required
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="555 234 5678"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
              />
              <button
                type="submit"
                disabled={syncing}
                className="h-10 px-3.5 rounded-xl bg-[var(--accent-green)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Check
              </button>
            </div>
          </form>

          {/* Active Invite Sheet */}
          {activeInvite && (
            <div className="p-4 rounded-2xl bg-[var(--accent-green-soft)] border border-[var(--accent-green)]/35 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--accent-green)]">Registration link ready</p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 break-all font-mono">
                    {activeInvite.inviteUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveInvite(null)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Close invite box"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={activeInvite.smsUri}
                  className="flex-1 min-w-[110px] h-9 px-3 rounded-xl bg-[var(--accent-green)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send SMS</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleShareLink(activeInvite)}
                  className="flex-1 min-w-[100px] h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyLink(activeInvite.inviteUrl)}
                  className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5 text-[var(--accent-green)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Matching phone numbers…</span>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Matched / Registered Users */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Registered on interactive ({matched.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => void loadSynced()}
                    className="text-[11px] font-medium text-[var(--accent-blue)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>

                {matched.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                    Sync your phone contacts or enter a number above to automatically connect with people already on interactive.
                  </p>
                ) : (
                  <div className="rounded-2xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {matched.map((entry) => {
                      const u = entry.matchedUser!;
                      return (
                        <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={u.name} src={u.avatarUrl} size={40} online={Boolean(u.online)} />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{u.name}</p>
                              <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">{entry.phone}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onMessageUser(u)}
                              aria-label={`Message ${u.name}`}
                              className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center cursor-pointer hover:opacity-85"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onCallUser(u)}
                              aria-label={`Call ${u.name}`}
                              className="w-9 h-9 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center cursor-pointer hover:opacity-85"
                            >
                              <Phone className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Unregistered Contacts -> Send Registration Invite */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                  Invite to interactive ({unregistered.length})
                </h4>
                {unregistered.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                    Any phone numbers not registered yet will appear here with a one-tap registration invite link.
                  </p>
                ) : (
                  <div className="rounded-2xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {unregistered.map((entry) => (
                      <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={entry.name} size={40} />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{entry.name}</p>
                            <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                              {entry.phone}
                              {entry.inviteSentAt ? ' · Invited' : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={invitingId === entry.id}
                          onClick={() => void handleSendInvite(entry)}
                          className="h-9 px-3 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 hover:opacity-85 cursor-pointer disabled:opacity-50"
                        >
                          {invitingId === entry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>{entry.inviteSentAt ? 'Resend' : 'Invite'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
