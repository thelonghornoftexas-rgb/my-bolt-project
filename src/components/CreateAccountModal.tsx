import { useEffect, useRef, useState } from 'react';
import { UserPlus, X, Lock, User, Smile, ChevronRight, Loader2, CheckCircle2, LogIn, Fingerprint, Vote, ShieldAlert, Eye, EyeOff } from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { signUp, signIn, lookupUserIdByUsername, fetchSsoEnabled, signInWithGoogle } from '@/lib/supabase';
import { logSecurityEvent } from '@/lib/security';
import { signInWithFingerprint, isFingerprintSignInAvailable } from '@/lib/passkeys';
import { validateUsername, validatePassword, validateNickname } from '@/lib/formValidation';

// ---------- Age gate ----------
type AgeBand = '13-17' | '18+';
type AgeResult = AgeBand | 'under-13' | 'verify';
type Signal = { status: 'shared' | 'unavailable' | 'verify'; lower?: number; upper?: number };
const AgeSignals = registerPlugin<{ getSignal(): Promise<Signal> }>('AgeSignals');
const BLOCK_KEY = 'cp-age-blocked';

function isBlocked(): boolean {
  try { return localStorage.getItem(BLOCK_KEY) === '1'; } catch { return false; }
}

function setBlocked(on: boolean) {
  try {
    if (on) localStorage.setItem(BLOCK_KEY, '1');
    else localStorage.removeItem(BLOCK_KEY);
  } catch { /* storage unavailable */ }
}

// Asks Apple/Google first. null means no answer, so ask the user.
async function checkStoreAge(): Promise<AgeResult | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const s = await AgeSignals.getSignal();
      if (s.status === 'verify') return 'verify';
      if (s.status === 'shared') {
        if (s.upper != null && s.upper < 13) { setBlocked(true); return 'under-13'; }
        if (s.lower != null && s.lower >= 13) {
          setBlocked(false);
          return s.lower >= 18 ? '18+' : '13-17';
        }
      }
    } catch { /* API unavailable on this device */ }
  }
  return isBlocked() ? 'under-13' : null;
}

/** Call at app start so an already signed-in child is signed out. */
export async function enforceAgeGate(signOut: () => Promise<unknown>) {
  if ((await checkStoreAge()) === 'under-13') await signOut();
}

// ---------- Modal ----------
interface Props {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: () => void;
  onForgotPassword?: () => void;
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
}

const inputClass = 'w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white';
const labelClass = 'text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5';

export default function CreateAccountModal({ open, onClose, onAuthSuccess, onForgotPassword, onOpenLegal }: Props) {
  const [mode, setMode] = useState<'create' | 'login'>('create');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [fingerprintAvailable, setFingerprintAvailable] = useState(false);
  const [age, setAge] = useState<AgeResult | 'picked-under-13' | 'ask' | 'loading'>('loading');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoLoading, setSsoLoading] = useState(false);
  const failedAttempts = useRef(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [now, setNow] = useState(Date.now());

  // After 5 failed sign-ins, lock submissions for 60 seconds.
  const lockoutActive = now < lockoutUntil;
  useEffect(() => {
    if (!lockoutActive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [lockoutActive]);
  const lockoutSecondsLeft = Math.max(0, Math.ceil((lockoutUntil - now) / 1000));

  function registerFailedAttempt() {
    failedAttempts.current += 1;
    if (failedAttempts.current >= 5) {
      setNow(Date.now());
      setLockoutUntil(Date.now() + 60_000);
      failedAttempts.current = 0;
    }
  }

  useEffect(() => {
    isFingerprintSignInAvailable().then(setFingerprintAvailable);
    fetchSsoEnabled('student-council-2026').then(s => setSsoEnabled(s.enabled));
  }, []);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setAge('loading');
    checkStoreAge().then(r => { if (live) setAge(r ?? 'ask'); });
    return () => { live = false; };
  }, [open]);

  if (!open) return null;

  const allowed = age === '13-17' || age === '18+';

  function handleClose() {
    setUsername(''); setPassword(''); setNickname('');
    setError(''); setSuccess(false); setLoading(false);
    onClose();
  }

  async function handleSubmit() {
    if (age !== '13-17' && age !== '18+') return;
    setError('');
    if (lockoutActive) {
      setError(`Too many failed attempts. Try again in ${lockoutSecondsLeft}s.`);
      return;
    }
    const fieldError = validateUsername(username) || validatePassword(password)
      || (mode === 'create' ? validateNickname(nickname) : null);
    if (fieldError) { setError(fieldError); return; }
    if (mode === 'create' && !agreedToTerms) {
      setError('Please agree to the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'create') {
        const { error: err } = await signUp(username.trim(), password, nickname.trim(), age);
        if (err) { setError(translateError(err)); setLoading(false); return; }
        setSuccess(true);
        setTimeout(() => { setLoading(false); onAuthSuccess(); handleClose(); }, 1200);
      } else {
        const { user, error: err } = await signIn(username.trim(), password, rememberMe);
        if (err) {
          setError(translateError(err)); setLoading(false);
          registerFailedAttempt();
          const uid = await lookupUserIdByUsername(username.trim());
          if (uid) { try { await logSecurityEvent('login_failed', uid); } catch { /* non-blocking */ } }
          return;
        }
        failedAttempts.current = 0;
        if (user) { try { await logSecurityEvent('login_success', user.id); } catch { /* non-blocking */ } }
        setLoading(false);
        onAuthSuccess();
        handleClose();
      }
    } catch {
      setError('Something went wrong. Please try again.');
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setSsoLoading(true);
    const { error: err } = await signInWithGoogle();
    if (err) {
      setError(err);
      setSsoLoading(false);
    }
  }

  async function handleFingerprintSignIn() {
    setError('');
    if (!username.trim()) {
      setError('Enter your username, then use your fingerprint.');
      return;
    }
    setLoading(true);
    try {
      const userId = await signInWithFingerprint(username.trim());
      try { await logSecurityEvent('login_success', userId); } catch { /* non-blocking */ }
      setLoading(false);
      onAuthSuccess();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fingerprint sign-in failed.');
      setLoading(false);
    }
  }

  const divider = (
    <div className="flex items-center gap-3 my-4">
      <span className="flex-1 h-px bg-slate-200" />
      <span className="text-[10px] font-semibold text-slate-400">OR</span>
      <span className="flex-1 h-px bg-slate-200" />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center px-4" style={{ animation: 'fade-in 0.2s ease' }}>
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={handleClose} />
      <div className="relative z-10 w-full max-w-md max-h-[95vh] overflow-y-auto rounded-2xl bg-white shadow-2xl"
        style={{ animation: 'fade-in-up 0.35s cubic-bezier(0.175,0.885,0.32,1.275) both' }}>
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, #0a3161 0%, #0066ff 100%)' }} />
        <button onClick={handleClose} aria-label="Close"
          className="absolute top-4 right-4 z-20 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100">
          <X size={18} />
        </button>

        <div className="p-7">
          <div className="flex justify-center mb-4">
            <div className="w-14 h-14 rounded-2xl bg-primary-900 flex items-center justify-center shadow-lg shadow-primary-900/20">
              <Vote size={26} className="text-white" />
            </div>
          </div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-center mb-1 font-semibold text-accent-600">CivicPulse</p>

          {!allowed ? (
            <div className="text-center mt-4">
              {age === 'loading' && <p className="text-sm text-slate-500">Checking…</p>}
              {age === 'under-13' && <p className="text-sm text-slate-700">Sorry, you can’t create or sign in to a CivicPulse account.</p>}
              {age === 'picked-under-13' && (
                <>
                  <p className="text-sm text-slate-700 mb-4">You must be 13 or older to use CivicPulse.</p>
                  <button type="button" onClick={() => setAge('ask')} className="cp-btn-primary w-full">Go back</button>
                </>
              )}
              {age === 'verify' && <p className="text-sm text-slate-700">Open the Google Play Store to confirm your age, then try again.</p>}
              {age === 'ask' && (
                <>
                  <p className="text-sm font-semibold text-primary-900 mb-3">Age range</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['under-13', '13-17', '18+'] as const).map(band => (
                      <button key={band} type="button"
                        onClick={() => setAge(band === 'under-13' ? 'picked-under-13' : band)}
                        className="py-2.5 rounded-xl text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300">
                        {band === 'under-13' ? 'Under 13' : band === '13-17' ? '13–17' : '18+'}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <h2 className="font-bold text-center text-2xl text-primary-900 leading-tight">
                {mode === 'create' ? 'Create Your Account' : 'Welcome Back'}
              </h2>
              <p className="text-sm text-center mb-6 mt-1.5 text-slate-500">
                {mode === 'create' ? 'Join your fellow students and make your voice heard.' : 'Sign in to your CivicPulse account.'}
              </p>

              <div className="flex mb-6 rounded-xl bg-slate-100 p-1">
                {(['create', 'login'] as const).map(m => (
                  <button key={m} onClick={() => { setMode(m); setError(''); }}
                    className={`flex-1 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${mode === m ? 'bg-white text-primary-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                    {m === 'create' ? <UserPlus size={13} className="inline mr-1.5 -mt-0.5" /> : <LogIn size={13} className="inline mr-1.5 -mt-0.5" />}
                    {m === 'create' ? 'Create' : 'Sign In'}
                  </button>
                ))}
              </div>

              {success ? (
                <div className="text-center py-8">
                  <CheckCircle2 size={48} className="mx-auto mb-4 text-success-500" />
                  <p className="text-base font-bold text-primary-900">Account Created!</p>
                  <p className="text-sm mt-2 text-slate-500">Welcome to CivicPulse, student.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {ssoEnabled && (
                    <div>
                      <button onClick={handleGoogleSignIn} disabled={ssoLoading || loading}
                        className="w-full flex items-center justify-center gap-3 py-3 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                        {ssoLoading ? <Loader2 size={18} className="animate-spin text-accent-500" /> : <GoogleIcon size={18} />}
                        Sign in with Google
                      </button>
                      {divider}
                    </div>
                  )}

                  <div>
                    <label htmlFor="ca-username" className={labelClass}><User size={12} /> Username</label>
                    <input id="ca-username" type="text" autoComplete="username" value={username}
                      onChange={e => setUsername(e.target.value)} placeholder="3–24 characters: a-z, 0-9, underscore" className={inputClass} />
                  </div>

                  <div>
                    <label htmlFor="ca-password" className={labelClass}><Lock size={12} /> Password</label>
                    <div className="relative">
                      <input id="ca-password" type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                        value={password} onChange={e => setPassword(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleSubmit(); }}
                        placeholder="8+ characters, letters and numbers" className={`${inputClass} pr-12`} />
                      <button type="button" onClick={() => setShowPassword(v => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  {mode === 'login' && (
                    <div className="flex items-center justify-between -mt-1">
                      <label htmlFor="ca-remember" className="flex items-center gap-2 cursor-pointer select-none">
                        <input id="ca-remember" type="checkbox" checked={rememberMe}
                          onChange={e => setRememberMe(e.target.checked)} className="w-4 h-4 accent-primary-600" />
                        <span className="text-xs text-slate-600">Remember me</span>
                      </label>
                      <button onClick={() => onForgotPassword?.()} className="text-[11px] font-semibold text-accent-600 hover:text-accent-700">
                        Forgot password?
                      </button>
                    </div>
                  )}

                  {mode === 'create' && (
                    <>
                      <div>
                        <label htmlFor="ca-nickname" className={labelClass}><Smile size={12} /> Nickname</label>
                        <input id="ca-nickname" type="text" autoComplete="nickname" value={nickname}
                          onChange={e => setNickname(e.target.value)} placeholder="How others will see you" className={inputClass} />
                      </div>
                      <label htmlFor="ca-terms" className="flex items-start gap-2.5 cursor-pointer">
                        <input id="ca-terms" type="checkbox" checked={agreedToTerms}
                          onChange={e => setAgreedToTerms(e.target.checked)} className="mt-0.5 w-4 h-4 flex-shrink-0 accent-primary-600" />
                        <span className="text-[11px] text-slate-500 leading-relaxed">
                          I agree to the{' '}
                          <button type="button" onClick={() => onOpenLegal?.('terms')} className="font-semibold text-accent-600 underline">Terms of Service</button>
                          {' '}and{' '}
                          <button type="button" onClick={() => onOpenLegal?.('privacy')} className="font-semibold text-accent-600 underline">Privacy Policy</button>
                          , including anonymous ballot storage as described there.
                        </span>
                      </label>
                    </>
                  )}

                  {error && <p role="alert" className="text-xs text-error-600">{error}</p>}

                  {mode === 'create' && (
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      CivicPulse is an independent platform for schools and private organizations — not affiliated
                      with any government election authority. No ads, no third-party tracking.
                    </p>
                  )}

                  <button onClick={handleSubmit} disabled={loading || lockoutActive}
                    className="cp-btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60">
                    {lockoutActive ? (
                      <><ShieldAlert size={14} /> Locked — try again in {lockoutSecondsLeft}s</>
                    ) : loading ? (
                      <><Loader2 size={14} className="animate-spin" /> Please wait…</>
                    ) : (
                      <>{mode === 'create' ? 'Create Account' : 'Sign In'} <ChevronRight size={14} /></>
                    )}
                  </button>

                  {mode === 'login' && fingerprintAvailable && (
                    <div>
                      {divider}
                      <button onClick={handleFingerprintSignIn} disabled={loading}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold border border-slate-200 text-primary-900 hover:bg-slate-50 disabled:opacity-60">
                        <Fingerprint size={16} /> Sign in with Fingerprint
                      </button>
                      <p className="text-[11px] text-center mt-2 text-slate-400">Optional. Enter your username first, then confirm with this device.</p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function translateError(msg: string): string {
  if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
    return 'That username is already taken. Please choose another.';
  }
  if (msg.includes('Invalid login') || msg.includes('credentials')) return 'Invalid username or password.';
  if (msg.includes('rate limit') || msg.includes('too many')) return 'Too many attempts. Please wait a moment and try again.';
  return msg;
}

function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}