import { useEffect, useState } from 'react';
import { UserPlus, X, Lock, User, Smile, Flag, ChevronRight, Loader2, CheckCircle2, LogIn, Fingerprint, Vote } from 'lucide-react';
import { signUp, signIn, lookupUserIdByUsername, type PartyOption } from '@/lib/supabase';
import { logSecurityEvent } from '@/lib/security';
import { signInWithFingerprint, isFingerprintSignInAvailable } from '@/lib/passkeys';

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: () => void;
}

const PARTY_LIST: { value: Exclude<PartyOption, null>; label: string; color: string }[] = [
  { value: 'Democratic', label: 'Democratic', color: '#0a3161' },
  { value: 'Republican', label: 'Republican', color: '#b31942' },
  { value: 'Libertarian', label: 'Libertarian', color: '#0066ff' },
  { value: 'Green', label: 'Green', color: '#2e7a4a' },
  { value: 'Independent', label: 'Independent', color: '#6a4e18' },
  { value: 'Progressivists', label: 'Progressivists', color: '#1f6f8b' },
  { value: 'Inclusivists', label: 'Inclusivists', color: '#9a6b1f' },
  { value: 'Pragmatists', label: 'Pragmatists', color: '#4a5568' },
  { value: 'Innovators', label: 'Innovators', color: '#b4551f' },
];

export default function CreateAccountModal({ open, onClose, onAuthSuccess }: Props) {
  const [mode, setMode] = useState<'create' | 'login'>('create');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [party, setParty] = useState<PartyOption>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [fingerprintAvailable, setFingerprintAvailable] = useState(false);

  useEffect(() => {
    isFingerprintSignInAvailable().then(setFingerprintAvailable);
  }, []);

  if (!open) return null;

  function reset() {
    setUsername(''); setPassword(''); setNickname(''); setParty(null);
    setError(''); setSuccess(false); setLoading(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function handleSubmit() {
    setError('');
    if (!username.trim() || !password.trim()) {
      setError('Username and password are required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'create' && !nickname.trim()) {
      setError('Please choose a nickname.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'create') {
        const { error: err } = await signUp(username.trim(), password, nickname.trim(), party);
        if (err) { setError(translateError(err)); setLoading(false); return; }
        setSuccess(true);
        setTimeout(() => { setLoading(false); onAuthSuccess(); handleClose(); }, 1200);
      } else {
        const { user, error: err } = await signIn(username.trim(), password);
        if (err) {
          setError(translateError(err)); setLoading(false);
          const uid = await lookupUserIdByUsername(username.trim());
          if (uid) { try { await logSecurityEvent('login_failed', uid); } catch { /* non-blocking */ } }
          return;
        }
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

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center px-4" style={{ animation: 'fade-in 0.2s ease' }}>
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={handleClose} />

      <div
        className="relative z-10 w-full max-w-md rounded-2xl overflow-hidden bg-white shadow-2xl"
        style={{ animation: 'fade-in-up 0.35s cubic-bezier(0.175,0.885,0.32,1.275) both' }}
      >
        {/* Top accent */}
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, #0a3161 0%, #0066ff 100%)' }} />

        {/* Close button */}
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 z-20 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div className="p-7">
          {/* Header */}
          <div className="flex justify-center mb-4">
            <div className="w-14 h-14 rounded-2xl bg-primary-900 flex items-center justify-center shadow-lg shadow-primary-900/20">
              <Vote size={26} className="text-primary-900" />
            </div>
          </div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-center mb-1 font-semibold text-accent-600">
            CivicPulse
          </p>
          <h2 className="font-bold text-center text-2xl text-primary-900 leading-tight">
            {mode === 'create' ? 'Create Your Account' : 'Welcome Back'}
          </h2>
          <p className="text-sm text-center mb-6 mt-1.5 text-slate-500 leading-relaxed">
            {mode === 'create' ? 'Join your fellow students and make your voice heard.' : 'Sign in to your CivicPulse account.'}
          </p>

          {/* Mode tabs */}
          <div className="flex mb-6 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => { setMode('create'); setError(''); }}
              className={`flex-1 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                mode === 'create' ? 'bg-white text-primary-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <UserPlus size={13} className="inline mr-1.5 -mt-0.5" /> Create
            </button>
            <button
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                mode === 'login' ? 'bg-white text-primary-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <LogIn size={13} className="inline mr-1.5 -mt-0.5" /> Sign In
            </button>
          </div>

          {success ? (
            <div className="text-center py-8" style={{ animation: 'fade-in-up 0.3s ease' }}>
              <CheckCircle2 size={48} className="mx-auto mb-4 text-success-500" />
              <p className="text-base font-bold text-primary-900">Account Created!</p>
              <p className="text-sm mt-2 text-slate-500">Welcome to CivicPulse, student.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Username */}
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5 flex items-center gap-1.5">
                  <User size={12} /> Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Choose any username"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white"
                />
              </div>

              {/* Password */}
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5 flex items-center gap-1.5">
                  <Lock size={12} /> Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="6+ characters"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white"
                  onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                />
              </div>

              {/* Nickname (create mode only) */}
              {mode === 'create' && (
                <div style={{ animation: 'fade-in-up 0.25s ease' }}>
                  <label className="text-xs font-semibold text-slate-600 block mb-1.5 flex items-center gap-1.5">
                    <Smile size={12} /> Nickname
                  </label>
                  <input
                    type="text"
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                    placeholder="How others will see you"
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white"
                  />
                </div>
              )}

              {/* Party affiliation (create mode only, optional) */}
              {mode === 'create' && (
                <div style={{ animation: 'fade-in-up 0.3s ease' }}>
                  <label className="text-xs font-semibold text-slate-600 block mb-2 flex items-center gap-1.5">
                    <Flag size={12} /> Party Affiliation <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {PARTY_LIST.map(p => {
                      const active = party === p.value;
                      return (
                        <button
                          key={p.value}
                          onClick={() => setParty(active ? null : p.value)}
                          className="py-2.5 rounded-xl text-[11px] font-semibold tracking-wide transition-all"
                          style={{
                            background: active ? `${p.color}14` : 'white',
                            border: active ? `1.5px solid ${p.color}` : '1px solid #e2e8f0',
                            color: active ? p.color : '#64748b',
                            boxShadow: active ? 'none' : undefined,
                          }}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  {party && (
                    <button
                      onClick={() => setParty(null)}
                      className="mt-2 text-[11px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs text-error-600">{error}</p>
              )}

              <button
                onClick={handleSubmit}
                disabled={loading}
                className="cp-btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? (
                  <><Loader2 size={14} className="animate-spin" /> Please wait…</>
                ) : mode === 'create' ? (
                  <>Create Account <ChevronRight size={14} /></>
                ) : (
                  <>Sign In <ChevronRight size={14} /></>
                )}
              </button>

              {mode === 'login' && fingerprintAvailable && (
                <div style={{ animation: 'fade-in-up 0.25s ease' }}>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="flex-1 h-px bg-slate-200" />
                    <span className="text-[10px] font-semibold tracking-widest text-slate-400">OR</span>
                    <span className="flex-1 h-px bg-slate-200" />
                  </div>
                  <button
                    onClick={handleFingerprintSignIn}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold transition-all disabled:opacity-60 border border-slate-200 text-primary-900 hover:border-accent-300 hover:bg-slate-50"
                  >
                    <Fingerprint size={16} /> Sign in with Fingerprint
                  </button>
                  <p className="text-[11px] text-center mt-2 text-slate-400">
                    Optional. Enter your username first, then confirm with this device.
                  </p>
                </div>
              )}
            </div>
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
  if (msg.includes('Invalid login') || msg.includes('credentials')) {
    return 'Invalid username or password.';
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return msg;
}
