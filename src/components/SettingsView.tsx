import { useState } from 'react';
import {
  Moon,
  Sun,
  ShieldCheck,
  Globe2,
  Bell,
  Smartphone,
  Laptop,
  LogOut,
  Trash2,
  Check,
  Download,
  Layers,
} from 'lucide-react';
import { Avatar } from './Avatar';
import {
  SUPPORTED_LANGUAGES,
  THEMES,
  DISAPPEARING_OPTIONS,
  formatRelativeTime,
  type LinkedDevice,
  type UserPreferences,
  type UserProfile,
  type ThemeId,
  type DisappearingOption,
} from '../types';

export function SettingsView({
  user,
  preferences,
  devices,
  onUpdatePreferences,
  onUpdateProfile,
  onRevokeDevice,
  onLogout,
  onToast,
}: {
  user: UserProfile;
  preferences: UserPreferences;
  devices: LinkedDevice[];
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onUpdateProfile: (patch: { name?: string; bio?: string; language?: string }) => void;
  onRevokeDevice: (deviceId: string) => void;
  onLogout: () => void;
  onToast: (msg: string) => void;
}) {
  const [nameDraft, setNameDraft] = useState(user.name);
  const [bioDraft, setBioDraft] = useState(user.bio);

  const handleEnableNotifications = async () => {
    if (!('Notification' in window)) {
      onToast('Push notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      onUpdatePreferences({ notificationsEnabled: true });
      onToast('Push notifications enabled for new messages & calls.');
    } else {
      onUpdatePreferences({ notificationsEnabled: false });
      onToast('Notification permission was declined.');
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto chat-canvas-surface px-4 py-6 sm:px-8 lg:px-10 pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto space-y-6 animate-panel-in">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
            Settings &amp; Sync
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Customize themes, dark mode, translation language, privacy timers, and connected devices.
          </p>
        </div>

        {/* Profile */}
        <section className="p-5 sm:p-6 rounded-2xl surface-card space-y-4">
          <div className="flex items-center gap-4">
            <Avatar name={user.name} src={user.avatarUrl} size={56} online />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">{user.name}</h2>
              <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                {[user.phone, user.email].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 pt-2">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Display Name
              </label>
              <input
                id="set-name"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (nameDraft.trim() && nameDraft.trim() !== user.name) {
                    onUpdateProfile({ name: nameDraft.trim() });
                  }
                }}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
              />
            </div>
            <div>
              <label htmlFor="set-bio" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Status / Bio
              </label>
              <input
                id="set-bio"
                type="text"
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                onBlur={() => {
                  if (bioDraft.trim() !== user.bio) {
                    onUpdateProfile({ bio: bioDraft.trim() });
                  }
                }}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
              />
            </div>
          </div>
        </section>

        {/* Appearance, Glass View & Custom Themes */}
        <section className="p-5 sm:p-6 rounded-2xl surface-card space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">Appearance, Glass &amp; Themes</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Switch between Day and Night views, toggle Glass View, and pick a green &amp; blue palette.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ darkMode: false })}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    !preferences.darkMode
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>Day</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ darkMode: true })}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    preferences.darkMode
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                  <span>Night</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ glassMode: preferences.glassMode === false })}
                className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  preferences.glassMode !== false
                    ? 'border-[var(--accent-green)] bg-[var(--accent-green-soft)] text-[var(--accent-green)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>{preferences.glassMode !== false ? 'Glass View On' : 'Classic View'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {THEMES.map((t) => {
              const active = preferences.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ theme: t.id as ThemeId })}
                  className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-green-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className="w-10 h-10 rounded-lg shrink-0"
                    style={{ background: `linear-gradient(135deg, ${t.swatchA} 0%, ${t.swatchB} 100%)` }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{t.name}</p>
                    <p className="text-xs text-[var(--text-muted)] truncate">{t.subtitle}</p>
                  </div>
                  {active && <Check className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Language, Translation & Privacy */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
          <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-[var(--accent-blue)]" />
            <span>Language, Translation &amp; Privacy</span>
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pref-lang" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Default Translation Language
              </label>
              <select
                id="pref-lang"
                value={preferences.language}
                onChange={(e) => {
                  onUpdatePreferences({ language: e.target.value });
                  onUpdateProfile({ language: e.target.value });
                }}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.native}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pref-disp" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Default Self-Deleting Timer
              </label>
              <select
                id="pref-disp"
                value={preferences.defaultDisappearing}
                onChange={(e) => onUpdatePreferences({ defaultDisappearing: e.target.value as DisappearingOption })}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              >
                {DISAPPEARING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] pt-2">
            <ToggleRow
              label="Auto-translate incoming messages"
              description="Translate messages from other languages into your preferred language automatically."
              checked={preferences.autoTranslateIncoming}
              onChange={(v) => onUpdatePreferences({ autoTranslateIncoming: v })}
            />
            <ToggleRow
              label="Auto-transcribe voice messages"
              description="Generate searchable text transcripts for voice notes you receive."
              checked={preferences.autoTranscribeVoice}
              onChange={(v) => onUpdatePreferences({ autoTranscribeVoice: v })}
            />
            <ToggleRow
              label="Read receipts"
              description="Let contacts know when you have opened their encrypted messages."
              checked={preferences.readReceipts}
              onChange={(v) => onUpdatePreferences({ readReceipts: v })}
            />
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[var(--accent-green)]" />
                  <span>Push notifications</span>
                </p>
                <p className="text-xs text-[var(--text-muted)]">Receive instant alerts for messages, interaction mentions &amp; calls.</p>
              </div>
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-muted)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
              >
                {preferences.notificationsEnabled ? 'Enabled' : 'Enable'}
              </button>
            </div>
          </div>
        </section>

        {/* Cross-Platform Apps & Linked Devices */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-green)]" />
              <span>Linked Devices &amp; Cross-Platform Apps</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Every session stays automatically synced with end-to-end encrypted keys.
            </p>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {devices.map((d) => (
              <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--accent-blue)] shrink-0">
                    {d.platform === 'iOS' || d.platform === 'Android' ? (
                      <Smartphone className="w-4 h-4" />
                    ) : (
                      <Laptop className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {d.name}
                      {d.current ? ' · This device' : ''}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {d.platform} · {d.location} · {formatRelativeTime(d.lastActive)}
                    </p>
                  </div>
                </div>
                {!d.current && (
                  <button
                    type="button"
                    onClick={() => onRevokeDevice(d.id)}
                    aria-label={`Unlink ${d.name}`}
                    className="w-9 h-9 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[var(--text-muted)] hover:text-rose-600 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Native Desktop & Mobile Download Cards */}
          <div className="pt-2">
            <p className="text-xs font-medium text-[var(--text-secondary)] mb-2.5">
              Use interactive everywhere — install on mobile &amp; desktop
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { name: 'Windows', sub: 'Desktop app' },
                { name: 'macOS', sub: 'Apple Silicon & Intel' },
                { name: 'iOS', sub: 'iPhone & iPad' },
                { name: 'Android', sub: 'Phones & tablets' },
              ].map((plat) => (
                <button
                  key={plat.name}
                  type="button"
                  onClick={() =>
                    onToast(`${plat.name} client sync is active via this web app. Add to Home Screen or Install App from your browser menu.`)
                  }
                  className="p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--accent-blue)] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{plat.name}</span>
                    <Download className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{plat.sub}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Sign Out */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-5 rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-sm font-semibold text-rose-700 dark:text-rose-200 inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out of this device</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="py-3 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-[var(--text-primary)]">{label}</p>
        <p className="text-xs text-[var(--text-muted)]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'accent-gradient-bg' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
