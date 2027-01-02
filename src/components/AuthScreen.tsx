import { useState, FormEvent } from 'react';
import { Eye, EyeOff, ArrowRight, ShieldCheck, Globe2, PhoneCall, Smartphone, Monitor, Mail, Phone } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { Logo } from './Logo';
import heroAuthBackdropImg from '../assets/images/hero_auth_backdrop_1798797581894.jpg';
import { COUNTRY_CODES, SUPPORTED_LANGUAGES, type UserPreferences, type UserProfile, type LinkedDevice } from '../types';
import { apiFetch, setStoredToken } from '../lib/api';
import { generateIdentityKeyPair } from '../lib/crypto';
import { auth, googleProvider, syncDeviceToFirestore, syncUserProfileToFirestore } from '../lib/firebase';

interface AuthPayload {
  token: string;
  user: UserProfile;
  preferences: UserPreferences;
  devices: LinkedDevice[];
}

export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (data: AuthPayload) => void;
}) {
  const inviteParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const invitedBy = inviteParams?.get('ref') || '';
  const invitedPhone = inviteParams?.get('phone') || '';
  const invitedEmail = inviteParams?.get('email') || '';

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [registerMethod, setRegisterMethod] = useState<'phone' | 'email'>(invitedEmail && !invitedPhone ? 'email' : 'phone');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invitedEmail);
  const [countryCode, setCountryCode] = useState('+1');
  const [phone, setPhone] = useState(invitedPhone);
  const [identifier, setIdentifier] = useState(invitedPhone || invitedEmail);
  const [password, setPassword] = useState('');
  const [language, setLanguage] = useState('en');
  const [gender, setGender] = useState<'brother' | 'sister'>('brother');
  const [staySignedIn, setStaySignedIn] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const keyPair = await generateIdentityKeyPair();
        localStorage.setItem('interactive_identity_priv_jwk', JSON.stringify(keyPair.privateKeyJwk));
        const res = await apiFetch<AuthPayload>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            registerMethod,
            email: registerMethod === 'email' ? email : '',
            countryCode,
            phone: registerMethod === 'phone' ? phone : '',
            password,
            language,
            gender,
            staySignedIn,
            publicKeyJwk: keyPair.publicKeyJwk,
          }),
        });
        setStoredToken(res.token, staySignedIn);
        onAuthenticated(res);
      } else {
        const res = await apiFetch<AuthPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password, staySignedIn }),
        });
        setStoredToken(res.token, staySignedIn);
        onAuthenticated(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      const keyPair = await generateIdentityKeyPair();
      localStorage.setItem('interactive_identity_priv_jwk', JSON.stringify(keyPair.privateKeyJwk));
      const fullPhone = phone.trim() ? (phone.trim().startsWith('+') ? phone.trim() : `${countryCode} ${phone.trim()}`) : '';
      const res = await apiFetch<AuthPayload>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          uid: fbUser.uid,
          name: fbUser.displayName || name.trim() || 'Member',
          email: fbUser.email || '',
          phone: fullPhone || fbUser.phoneNumber || '',
          countryCode,
          avatarUrl: fbUser.photoURL || '',
          language,
          gender,
          staySignedIn,
          publicKeyJwk: keyPair.publicKeyJwk,
        }),
      });
      setStoredToken(res.token, staySignedIn);
      void syncUserProfileToFirestore(res.user, res.preferences).catch(() => {});
      if (res.devices[0]) {
        void syncDeviceToFirestore(res.devices[0]).catch(() => {});
      }
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] grid lg:grid-cols-12 items-stretch">
      {/* Left Visual Hero Panel (Desktop) */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 overflow-hidden flex-col justify-between p-10 xl:p-14 bg-[#07151c]">
        <img
          src={heroAuthBackdropImg}
          alt="Translucent ocean blue and emerald green architectural glass"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#051218]/92 via-[#061820]/50 to-[#061820]/65" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5 text-white">
            <Logo size={34} showWordmark={false} />
            <span className="font-display text-xl font-bold tracking-[-0.03em]">interactive</span>
          </div>
          <span className="text-xs text-white/75 tracking-wide">Global internet messaging</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1
            className="font-display font-bold text-white leading-[1.1] tracking-[-0.025em]"
            style={{ fontSize: 'clamp(2.1rem, 3.2vw, 3.2rem)', textWrap: 'balance' }}
          >
            Private calls, texts, and media across every device.
          </h1>
          <p className="text-[15px] leading-relaxed text-white/80">
            Communicate worldwide over the internet with end-to-end encryption, real-time translation, voice transcription, screen sharing, and 2 GB file transfers — no SMS or carrier voice plan required.
          </p>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 pt-4 border-t border-white/15 text-sm text-white/85">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>End-to-end encrypted personal chats &amp; calls</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Globe2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>Live translation in 15+ world languages</span>
            </div>
            <div className="flex items-start gap-2.5">
              <PhoneCall className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Voice, video &amp; team screen sharing</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Monitor className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>Auto-synced on iOS, Android, macOS &amp; Windows</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-3 text-xs text-white/65">
          <span>Interactions of 2–500 members</span>
          <span aria-hidden="true">·</span>
          <span>Live location</span>
          <span aria-hidden="true">·</span>
          <span>2 GB transfers</span>
          <span aria-hidden="true">·</span>
          <span>Cloud media vault</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center items-center px-5 py-8 sm:px-10 lg:px-16">
        <div className="w-full max-w-[440px]">
          <div className="flex items-center justify-between mb-8 lg:hidden">
            <Logo size={32} />
            <span className="text-xs text-[var(--text-muted)]">iOS · Android · Desktop</span>
          </div>

          <div className="mb-7">
            <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              {mode === 'register' ? 'Create your account' : 'Sign in to interactive'}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {mode === 'register'
                ? 'Register with your phone number or email address to connect with anyone worldwide.'
                : 'Use your registered email or phone number to sync all your devices.'}
            </p>
            {invitedBy && mode === 'register' && (
              <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-[var(--accent-green-soft)] border border-[var(--accent-green)]/30 text-xs text-[var(--accent-green)] font-medium">
                {invitedBy} invited you to join interactive. Complete registration to connect right away.
              </div>
            )}
          </div>

          {/* Segmented Mode Control */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Sign In
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Google Sign-In (Firebase Auth + Firestore Sync) */}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full h-11 mb-4 px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-sm font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="relative flex items-center gap-3 mb-4 text-[11px] text-[var(--text-muted)]">
            <div className="flex-1 h-px bg-[var(--border-hairline)]" />
            <span>or use {mode === 'register' ? 'phone or email' : 'your account'}</span>
            <div className="flex-1 h-px bg-[var(--border-hairline)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' ? (
              <>
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40 focus:border-[var(--accent-blue)]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Register as
                  </span>
                  <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => setGender('brother')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        gender === 'brother'
                          ? 'bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Brother (Male)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGender('sister')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        gender === 'sister'
                          ? 'bg-[var(--accent-green-soft)] text-[var(--accent-green)] shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Sister (Female)</span>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Register with
                  </span>
                  <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => {
                        setRegisterMethod('phone');
                        setError(null);
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        registerMethod === 'phone'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Phone Number</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegisterMethod('email');
                        setError(null);
                      }}
                      className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        registerMethod === 'email'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email Address</span>
                    </button>
                  </div>
                </div>

                {registerMethod === 'email' ? (
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40 focus:border-[var(--accent-blue)]"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Phone Number
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Country code"
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="h-11 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={`${c.flag}-${c.code}`} value={c.code}>
                            {c.flag} {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="555 234 5678"
                        className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40 focus:border-[var(--accent-blue)]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="reg-lang" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Preferred Language (for translation)
                  </label>
                  <select
                    id="reg-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} — {l.native}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="login-id" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Email or Phone Number
                </label>
                <input
                  id="login-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or +1 555 234 5678"
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40 focus:border-[var(--accent-blue)]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-pass" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]/40 focus:border-[var(--accent-blue)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-0.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={staySignedIn}
                onChange={(e) => setStaySignedIn(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--accent-green)] cursor-pointer"
              />
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Stay signed in on this device
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 mt-1 rounded-xl accent-gradient-bg text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
            >
              <span>{loading ? 'Securing session…' : mode === 'register' ? 'Register & Start Messaging' : 'Sign In'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-green)]" />
              ECDH P-256 keys generated locally
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
              Mobile &amp; desktop sync
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
