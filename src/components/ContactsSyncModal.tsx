import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Mail,
  Trash2,
  Link2,
  Search,
  Video,
  CheckCircle2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { apiFetch } from '../lib/api';
import { COUNTRY_CODES, formatFriendDisplayName, friendTitleLabel, type SyncedContactEntry, type UserProfile } from '../types';

interface SyncResponse {
  synced: SyncedContactEntry[];
  matched: SyncedContactEntry[];
  unregistered: SyncedContactEntry[];
}

interface AddContactResponse extends SyncResponse {
  entry?: SyncedContactEntry;
  matchedUser?: UserProfile;
  inviteUrl?: string;
}

interface InviteResponse {
  inviteUrl: string;
  message: string;
  smsUri?: string;
  mailtoUri?: string;
  entry: SyncedContactEntry;
}

interface LookupResponse {
  found: boolean;
  isSelf?: boolean;
  user?: UserProfile;
  alreadyContact?: boolean;
  entry?: SyncedContactEntry;
  query: string;
}

type ContactPickerNavigator = Navigator & {
  contacts?: {
    select: (props: string[], options?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
};

function parseVCard(text: string): Array<{ name: string; phone: string; email?: string }> {
  const results: Array<{ name: string; phone: string; email?: string }> = [];
  const cards = text.split(/BEGIN:VCARD/i).slice(1);
  for (const card of cards) {
    const fnMatch = card.match(/^FN[^:]*:(.+)$/im);
    const name = fnMatch ? fnMatch[1].trim() : '';
    const emailMatch = card.match(/^EMAIL[^:]*:(.+)$/im);
    const email = emailMatch ? emailMatch[1].trim() : undefined;
    const telMatches = card.matchAll(/^TEL[^:]*:(.+)$/gim);
    let addedPhone = false;
    for (const m of telMatches) {
      const phone = m[1].trim();
      if (phone.replace(/[^\d]/g, '').length >= 6) {
        results.push({ name: name || phone, phone, email });
        addedPhone = true;
      }
    }
    if (!addedPhone && email) {
      results.push({ name: name || email.split('@')[0], phone: '', email });
    }
  }
  return results;
}

export function ContactsSyncModal({
  currentUser,
  initialTab = 'add',
  onClose,
  onMessageUser,
  onCallUser,
  onViewProfile,
  onContactsChanged,
  onToast,
}: {
  currentUser: UserProfile;
  initialTab?: 'add' | 'sync' | 'invite';
  onClose: () => void;
  onMessageUser: (user: UserProfile) => void;
  onCallUser: (user: UserProfile, callType?: 'voice' | 'video') => void;
  onViewProfile?: (user: UserProfile) => void;
  onContactsChanged?: () => void;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<'add' | 'sync' | 'invite'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [matched, setMatched] = useState<SyncedContactEntry[]>([]);
  const [unregistered, setUnregistered] = useState<SyncedContactEntry[]>([]);

  // Add Contact form state
  const [addName, setAddName] = useState('');
  const [addMethod, setAddMethod] = useState<'phone' | 'email'>('phone');
  const [addCountryCode, setAddCountryCode] = useState('+1');
  const [addPhone, setAddPhone] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [relationship, setRelationship] = useState<'brother' | 'sister' | 'contact'>('brother');

  // Invite form state
  const [inviteMethod, setInviteMethod] = useState<'phone' | 'email'>('phone');
  const [inviteName, setInviteName] = useState('');
  const [inviteCountryCode, setInviteCountryCode] = useState('+1');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');

  // Find friend lookup state
  const [lookupMethod, setLookupMethod] = useState<'phone' | 'email'>('phone');
  const [lookupCountryCode, setLookupCountryCode] = useState('+1');
  const [lookupValue, setLookupValue] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupResponse | null>(null);

  const [activeInvite, setActiveInvite] = useState<InviteResponse | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [addingUserId, setAddingUserId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'active' | 'general' | null>(null);

  const generalInviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?invite=app&ref=${encodeURIComponent(currentUser.name)}`;
  }, [currentUser.name]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const syncRes = await apiFetch<SyncResponse>('/api/contacts/synced');
      setMatched(syncRes.matched);
      setUnregistered(syncRes.unregistered);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load contacts.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setActiveInvite(null);
    try {
      const res = await apiFetch<AddContactResponse>('/api/contacts/add', {
        method: 'POST',
        body: JSON.stringify({
          name: addName.trim(),
          relationship,
          countryCode: addCountryCode,
          phone: addMethod === 'phone' ? addPhone.trim() : '',
          email: addMethod === 'email' ? addEmail.trim() : '',
        }),
      });
      setMatched(res.matched);
      setUnregistered(res.unregistered);
      onContactsChanged?.();
      const addedLabel = friendTitleLabel(res.matchedUser?.gender || res.entry?.relationship) || 'Contact';
      if (res.matchedUser) {
        onToast(`Added ${formatFriendDisplayName(res.matchedUser.name, res.matchedUser.gender || res.entry?.relationship)} as a ${addedLabel}!`);
      } else if (res.entry && res.inviteUrl) {
        const message = `${currentUser.name} invited you to chat, call, join Interactions, and share media securely on interactive. Register now: ${res.inviteUrl}`;
        const phone = res.entry.phone;
        const email = res.entry.email;
        setActiveInvite({
          inviteUrl: res.inviteUrl,
          message,
          smsUri: phone ? `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(message)}` : undefined,
          mailtoUri: email
            ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`${currentUser.name} invited you to interactive`)}&body=${encodeURIComponent(message)}`
            : undefined,
          entry: res.entry,
        });
        onToast(`Saved ${res.entry.name} — share the invite link below to connect.`);
      }
      setAddName('');
      setAddPhone('');
      setAddEmail('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add contact.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = lookupValue.trim();
    if (!raw) return;
    setLookingUp(true);
    setLookupResult(null);
    try {
      const params = new URLSearchParams({ q: raw });
      if (lookupMethod === 'phone' && !raw.startsWith('+')) {
        params.set('countryCode', lookupCountryCode);
      }
      const res = await apiFetch<LookupResponse>(`/api/contacts/lookup?${params.toString()}`);
      setLookupResult(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleQuickAddRegistered = async (u: UserProfile, rel: 'brother' | 'sister' | 'contact') => {
    setAddingUserId(u.id);
    try {
      const res = await apiFetch<AddContactResponse>('/api/contacts/add', {
        method: 'POST',
        body: JSON.stringify({ userId: u.id, relationship: rel }),
      });
      setMatched(res.matched);
      setUnregistered(res.unregistered);
      onContactsChanged?.();
      setLookupResult((prev) =>
        prev?.user?.id === u.id ? { ...prev, alreadyContact: true, entry: res.entry } : prev
      );
      const lbl = friendTitleLabel(u.gender || res.entry?.relationship || rel) || 'Contact';
      onToast(`Added ${formatFriendDisplayName(u.name, u.gender || res.entry?.relationship || rel)} as a ${lbl}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add user.');
    } finally {
      setAddingUserId(null);
    }
  };

  const handleRemoveEntry = async (id: string) => {
    try {
      const res = await apiFetch<SyncResponse>(`/api/contacts/synced/${id}`, { method: 'DELETE' });
      setMatched(res.matched);
      setUnregistered(res.unregistered);
      onContactsChanged?.();
      onToast('Contact removed.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove contact.');
    }
  };

  const submitContactsBatch = async (contacts: Array<{ name: string; phone: string; email?: string }>) => {
    if (contacts.length === 0) {
      onToast('No valid phone numbers or emails found.');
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
      onContactsChanged?.();
      onToast(`Synced ${contacts.length} contact${contacts.length === 1 ? '' : 's'} — ${res.matched.length} on interactive.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Contact sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDevicePickerSync = async () => {
    const nav = navigator as ContactPickerNavigator;
    if (!nav.contacts?.select) {
      onToast('Phone Contact Picker is supported on Android/mobile browsers. Use .vcf import or add contacts manually.');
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
      await submitContactsBatch(parseVCard(text));
    } catch {
      onToast('Could not read vCard file.');
    }
  };

  const handleSendInvite = async (payload: { phone?: string; email?: string; name?: string; id?: string }) => {
    setInvitingId(payload.id || 'form');
    try {
      const res = await apiFetch<InviteResponse>('/api/contacts/invite', {
        method: 'POST',
        body: JSON.stringify({
          phone: payload.phone || '',
          email: payload.email || '',
          name: payload.name || '',
        }),
      });
      setActiveInvite(res);
      await loadData();
      onContactsChanged?.();
      onToast('Invite link ready to send!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not prepare invite link.');
    } finally {
      setInvitingId(null);
    }
  };

  const handleInviteFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inviteMethod === 'phone') {
      const raw = invitePhone.trim();
      const fullPhone = raw.startsWith('+') ? raw : `${inviteCountryCode} ${raw}`;
      await handleSendInvite({ phone: fullPhone, name: inviteName.trim() });
      setInvitePhone('');
    } else {
      await handleSendInvite({ email: inviteEmail.trim(), name: inviteName.trim() });
      setInviteEmail('');
    }
    setInviteName('');
  };

  const handleCopy = async (text: string, which: 'active' | 'general') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(which);
      onToast('Invite link copied.');
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onToast('Copy failed — select and copy the link manually.');
    }
  };

  const handleShare = async (title: string, text: string, url: string, which: 'active' | 'general') => {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // canceled
      }
    }
    void handleCopy(url, which);
  };

  const relLabel = (rel?: string) => friendTitleLabel(rel);

  return (
    <div
      role="dialog"
      aria-label="Add contacts and invite people"
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">Contacts &amp; Invites</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Add a Brother or Sister, sync your phone, or invite people to interactive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contacts dialog"
            className="w-9 h-9 rounded-full hover:bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-3 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
            {([
              ['add', 'Add Contact'],
              ['sync', 'Sync Phone'],
              ['invite', 'Invite People'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === key
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Active Invite Banner */}
          {activeInvite && (
            <div className="p-4 rounded-2xl bg-[var(--accent-green-soft)] border border-[var(--accent-green)]/35 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--accent-green)]">Invite link ready</p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 break-all font-mono">
                    {activeInvite.inviteUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveInvite(null)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  aria-label="Close invite box"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeInvite.smsUri && (
                  <a
                    href={activeInvite.smsUri}
                    className="flex-1 min-w-[100px] h-9 px-3 rounded-xl bg-[var(--accent-green)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send SMS</span>
                  </a>
                )}
                {activeInvite.mailtoUri && (
                  <a
                    href={activeInvite.mailtoUri}
                    className="flex-1 min-w-[100px] h-9 px-3 rounded-xl bg-[var(--accent-blue)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Send Email</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleShare('Join interactive', activeInvite.message, activeInvite.inviteUrl, 'active')}
                  className="flex-1 min-w-[90px] h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(activeInvite.inviteUrl, 'active')}
                  className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'active' ? <Check className="w-3.5 h-3.5 text-[var(--accent-green)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'active' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'add' && (
            <div className="space-y-5">
              {/* Find Friends on interactive by Phone Number or Email */}
              <form
                onSubmit={(e) => void handleLookupFriend(e)}
                className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                    <span>Find friends on interactive</span>
                  </p>
                  <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => {
                        setLookupMethod('phone');
                        setLookupValue('');
                        setLookupResult(null);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                        lookupMethod === 'phone'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Number
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLookupMethod('email');
                        setLookupValue('');
                        setLookupResult(null);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                        lookupMethod === 'email'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Email
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  {lookupMethod === 'phone' && (
                    <select
                      aria-label="Lookup country code"
                      value={lookupCountryCode}
                      onChange={(e) => setLookupCountryCode(e.target.value)}
                      className="h-10 px-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)]"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={`lu-${c.flag}-${c.code}`} value={c.code}>
                          {c.flag} {c.code}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type={lookupMethod === 'phone' ? 'tel' : 'email'}
                    required
                    value={lookupValue}
                    onChange={(e) => setLookupValue(e.target.value)}
                    placeholder={lookupMethod === 'phone' ? 'Enter friend’s phone number' : 'friend@example.com'}
                    className={`flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35 ${
                      lookupMethod === 'phone' ? 'font-mono' : ''
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={lookingUp}
                    className="h-10 px-3.5 rounded-xl bg-[var(--accent-blue)] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Find</span>
                  </button>
                </div>

                {lookupResult && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
                    {lookupResult.isSelf ? (
                      <p className="text-xs text-[var(--text-secondary)]">
                        That’s your own registered {lookupMethod === 'phone' ? 'phone number' : 'email address'}.
                      </p>
                    ) : lookupResult.found && lookupResult.user ? (
                      <div className="space-y-2.5">
                        {(() => {
                          const lu = lookupResult.user!;
                          const luTitle = friendTitleLabel(lu.gender || lookupResult.entry?.relationship);
                          const luDisplayName = formatFriendDisplayName(lu.name, lu.gender || lookupResult.entry?.relationship);
                          return (
                            <>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => onViewProfile?.(lu)}
                                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <Avatar
                                    name={lu.name}
                                    src={lu.avatarUrl}
                                    size={42}
                                    online={Boolean(lu.online)}
                                  />
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                      {luDisplayName}
                                    </p>
                                    <p className="text-[11px] font-medium text-[var(--accent-green)] inline-flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                                      <span>
                                        {lookupResult.alreadyContact
                                          ? `On interactive · Saved as ${luTitle || 'Contact'}`
                                          : luTitle
                                          ? `On interactive · ${luTitle}`
                                          : 'On interactive'}
                                      </span>
                                    </p>
                                    <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                                      {[lu.phone, lu.email].filter(Boolean).join(' · ')}
                                    </p>
                                  </div>
                                </button>
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onMessageUser(lu)}
                                  className="flex-1 min-w-[78px] h-8 px-2.5 rounded-lg bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>Message</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onCallUser(lu, 'voice')}
                                  className="flex-1 min-w-[66px] h-8 px-2.5 rounded-lg bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  <span>Voice</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onCallUser(lu, 'video')}
                                  className="flex-1 min-w-[66px] h-8 px-2.5 rounded-lg bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <Video className="w-3.5 h-3.5" />
                                  <span>Video</span>
                                </button>
                              </div>

                              {!lookupResult.alreadyContact && (
                                <div className="pt-1 border-t border-[var(--border-hairline)]">
                                  {lu.gender ? (
                                    <button
                                      type="button"
                                      disabled={addingUserId === lu.id}
                                      onClick={() => void handleQuickAddRegistered(lu, lu.gender!)}
                                      className="w-full h-8 rounded-lg border border-[var(--accent-green)] bg-[var(--accent-green-soft)] text-[11px] font-semibold text-[var(--accent-green)] cursor-pointer disabled:opacity-50"
                                    >
                                      + Add as {friendTitleLabel(lu.gender)}
                                    </button>
                                  ) : (
                                    <div className="grid grid-cols-3 gap-1.5">
                                      {([
                                        ['brother', '+ Brother'],
                                        ['sister', '+ Sister'],
                                        ['contact', '+ Contact'],
                                      ] as const).map(([rel, label]) => (
                                        <button
                                          key={rel}
                                          type="button"
                                          disabled={addingUserId === lu.id}
                                          onClick={() => void handleQuickAddRegistered(lu, rel)}
                                          className="h-8 rounded-lg border border-[var(--border-hairline)] hover:border-[var(--accent-green)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
                                        >
                                          {label}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            Not registered on interactive yet
                          </p>
                          <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                            {lookupResult.query}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSendInvite({
                              phone: lookupMethod === 'phone' ? lookupResult.query : undefined,
                              email: lookupMethod === 'email' ? lookupResult.query : undefined,
                            })
                          }
                          className="h-8 px-3 rounded-lg bg-[var(--accent-green)] text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Invite</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </form>

              {/* Manual Add Contact Form */}
              <form
                onSubmit={(e) => void handleAddContact(e)}
                className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-[var(--accent-green)]" />
                    <span>Add a Brother, Sister, or Contact</span>
                  </p>
                </div>

                {/* Relationship selector */}
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    ['brother', 'Brother'],
                    ['sister', 'Sister'],
                    ['contact', 'Contact'],
                  ] as const).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRelationship(val)}
                      className={`h-8 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        relationship === val
                          ? 'bg-[var(--accent-green-soft)] border-[var(--accent-green)] text-[var(--accent-green)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                />

                <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => setAddMethod('phone')}
                    className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                      addMethod === 'phone' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Phone className="w-3 h-3" /> Phone
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMethod('email')}
                    className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                      addMethod === 'email' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Mail className="w-3 h-3" /> Email
                  </button>
                </div>

                {addMethod === 'phone' ? (
                  <div className="flex gap-2">
                    <select
                      aria-label="Country code"
                      value={addCountryCode}
                      onChange={(e) => setAddCountryCode(e.target.value)}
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
                      value={addPhone}
                      onChange={(e) => setAddPhone(e.target.value)}
                      placeholder="555 234 5678"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                    />
                  </div>
                ) : (
                  <input
                    type="email"
                    required
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                  />
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>Add Contact</span>
                </button>
              </form>

              {/* Saved / Added Registered Contacts */}
              {matched.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                    My Contacts ({matched.length})
                  </h4>
                  <div className="rounded-2xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {matched.map((entry) => {
                      const u = entry.matchedUser!;
                      const rel = relLabel(u.gender || entry.relationship);
                      const displayName = formatFriendDisplayName(u.name, u.gender || entry.relationship);
                      return (
                        <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => onViewProfile?.(u)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85 transition-opacity"
                          >
                            <Avatar name={u.name} src={u.avatarUrl} size={40} online={Boolean(u.online)} />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                {displayName}
                                {rel && <span className="text-[11px] font-medium text-[var(--accent-green)]"> · {rel}</span>}
                              </p>
                              <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                                {[entry.phone, entry.email].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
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
                              onClick={() => onCallUser(u, 'voice')}
                              aria-label={`Voice call ${u.name}`}
                              className="w-9 h-9 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center cursor-pointer hover:opacity-85"
                            >
                              <Phone className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onCallUser(u, 'video')}
                              aria-label={`Video call ${u.name}`}
                              className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center cursor-pointer hover:opacity-85"
                            >
                              <Video className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveEntry(entry.id)}
                              aria-label={`Remove ${u.name}`}
                              className="w-8 h-8 rounded-xl hover:bg-[var(--bg-surface-muted)] text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'sync' && (
            <div className="space-y-5">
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

              {loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Matching phone numbers…</span>
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        Registered on interactive ({matched.length})
                      </h4>
                      <button
                        type="button"
                        onClick={() => void loadData()}
                        className="text-[11px] font-medium text-[var(--accent-blue)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Refresh</span>
                      </button>
                    </div>
                    {matched.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-3 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                        Sync your phone book or import a .vcf file to connect with people already on interactive.
                      </p>
                    ) : (
                      <div className="rounded-2xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                        {matched.map((entry) => {
                          const u = entry.matchedUser!;
                          const rel = relLabel(u.gender || entry.relationship);
                          const displayName = formatFriendDisplayName(u.name, u.gender || entry.relationship);
                          return (
                            <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                              <button
                                type="button"
                                onClick={() => onViewProfile?.(u)}
                                className="flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-85 transition-opacity cursor-pointer"
                              >
                                <Avatar name={u.name} src={u.avatarUrl} size={40} online={Boolean(u.online)} />
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                    {displayName}
                                    {rel && (
                                      <span className="text-[11px] font-medium text-[var(--accent-green)]"> · {rel}</span>
                                    )}
                                  </p>
                                  <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                                    {[entry.phone, entry.email].filter(Boolean).join(' · ')}
                                  </p>
                                </div>
                              </button>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onMessageUser(u)}
                                  aria-label={`Message ${u.name}`}
                                  className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center cursor-pointer"
                                >
                                  <MessageSquare className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onCallUser(u, 'voice')}
                                  aria-label={`Voice call ${u.name}`}
                                  className="w-9 h-9 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] flex items-center justify-center cursor-pointer"
                                >
                                  <Phone className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onCallUser(u, 'video')}
                                  aria-label={`Video call ${u.name}`}
                                  className="w-9 h-9 rounded-xl bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] flex items-center justify-center cursor-pointer"
                                >
                                  <Video className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                      Not registered yet ({unregistered.length})
                    </h4>
                    {unregistered.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-3 px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                        Unregistered numbers or emails will appear here with a one-tap registration invite link.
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
                                  {[entry.phone, entry.email].filter(Boolean).join(' · ')}
                                  {entry.inviteSentAt ? ' · Invited' : ''}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={invitingId === entry.id}
                              onClick={() =>
                                void handleSendInvite({
                                  id: entry.id,
                                  phone: entry.phone,
                                  email: entry.email,
                                  name: entry.name,
                                })
                              }
                              className="h-9 px-3 rounded-xl bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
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
                </>
              )}
            </div>
          )}

          {tab === 'invite' && (
            <div className="space-y-5">
              {/* General App Invite Link */}
              <div className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
                <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                  <span>Share your personal invite link</span>
                </p>
                <p className="text-[11px] font-mono text-[var(--text-secondary)] break-all bg-[var(--bg-surface)] px-3 py-2 rounded-xl border border-[var(--border-hairline)]">
                  {generalInviteUrl}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy(generalInviteUrl, 'general')}
                    className="flex-1 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'general' ? <Check className="w-4 h-4 text-[var(--accent-green)]" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKey === 'general' ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleShare(
                        'Join interactive',
                        `${currentUser.name} invited you to join interactive — encrypted messaging, calls, and Interactions: ${generalInviteUrl}`,
                        generalInviteUrl,
                        'general'
                      )
                    }
                    className="flex-1 h-10 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share Invite</span>
                  </button>
                </div>
              </div>

              {/* Direct Invite by Phone or Email */}
              <form
                onSubmit={(e) => void handleInviteFormSubmit(e)}
                className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3"
              >
                <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-[var(--accent-green)]" />
                  <span>Invite someone directly</span>
                </p>

                <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => setInviteMethod('phone')}
                    className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                      inviteMethod === 'phone' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Phone className="w-3 h-3" /> SMS / Phone
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteMethod('email')}
                    className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                      inviteMethod === 'email' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Mail className="w-3 h-3" /> Email
                  </button>
                </div>

                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Their name (optional)"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                />

                {inviteMethod === 'phone' ? (
                  <div className="flex gap-2">
                    <select
                      aria-label="Country code"
                      value={inviteCountryCode}
                      onChange={(e) => setInviteCountryCode(e.target.value)}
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
                      value={invitePhone}
                      onChange={(e) => setInvitePhone(e.target.value)}
                      placeholder="555 234 5678"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                    />
                  </div>
                ) : (
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="friend@example.com"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/35"
                  />
                )}

                <button
                  type="submit"
                  disabled={invitingId === 'form'}
                  className="w-full h-10 rounded-xl accent-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {invitingId === 'form' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Generate Invite Link</span>
                </button>
              </form>

              {/* Previously Sent Invites */}
              {unregistered.some((x) => x.inviteSentAt) && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">
                    Invited People
                  </h4>
                  <div className="rounded-2xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {unregistered
                      .filter((x) => x.inviteSentAt)
                      .map((entry) => (
                        <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{entry.name}</p>
                            <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                              {[entry.phone, entry.email].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleSendInvite({
                                id: entry.id,
                                phone: entry.phone,
                                email: entry.email,
                                name: entry.name,
                              })
                            }
                            className="h-8 px-3 rounded-lg bg-[var(--accent-green-soft)] text-[var(--accent-green)] text-xs font-semibold cursor-pointer"
                          >
                            Resend
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
