import { useEffect, useState } from 'react';
import { UserPlus, X, Lock, User, Smile, Flag, ChevronRight, Loader2, CheckCircle2, LogIn, Fingerprint } from 'lucide-react';
import { TricolorStripe, EagleSeal } from '@/components/Patriotic';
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
  { value: 'Libertarian', label: 'Libertarian', color: '#c9a84c' },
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
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={handleClose} />

      <div
        className="relative z-10 w-full max-w-md rounded-sm overflow-hidden us-panel"
        style={{ animation: 'fade-in-up 0.35s cubic-bezier(0.175,0.885,0.32,1.275) both' }}
      >
        <TricolorStripe />

        {/* Close button */}
        <button
          onClick={handleClose}
          className="absolute top-3 right-3 z-20 w-8 h-8 rounded flex items-center justify-center transition-colors"
          style={{ color: 'rgba(255,255,255,0.5)' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#c9a84c'; e.currentTarget.style.background = 'rgba(201,168,76,0.1)'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.5)'; e.currentTarget.style.background = 'none'; }}
        >
          <X size={18} />
        </button>

        <div className="p-7">
          {/* Header */}
          <div className="flex justify-center mb-4">
            <EagleSeal size={56} />
          </div>
          <p className="font-cinzel text-[10px] tracking-[0.3em] text-center mb-1" style={{ color: 'rgba(201,168,76,0.85)' }}>
            STUDENT COUNCIL ELECTION AUTHORITY
          </p>
          <h2 className="font-playfair font-bold text-center mb-1" style={{ fontSize: '1.6rem', color: 'white' }}>
            {mode === 'create' ? 'Create Your Account' : 'Welcome Back'}
          </h2>
          <p className="text-xs text-center mb-6" style={{ color: 'rgba(255,255,255,0.5)' }}>
            {mode === 'create' ? 'Join your fellow students on SchoolVote.' : 'Sign in to your SchoolVote account.'}
          </p>

          {/* Mode tabs */}
          <div className="flex mb-6 rounded overflow-hidden" style={{ border: '1px solid rgba(201,168,76,0.25)' }}>
            <button
              onClick={() => { setMode('create'); setError(''); }}
              className="flex-1 py-2.5 font-cinzel text-[11px] tracking-widest font-semibold transition-all"
              style={{
                background: mode === 'create' ? 'rgba(201,168,76,0.18)' : 'transparent',
                color: mode === 'create' ? '#c9a84c' : 'rgba(255,255,255,0.5)',
              }}
            >
              <UserPlus size={13} className="inline mr-1.5 -mt-0.5" /> CREATE
            </button>
            <button
              onClick={() => { setMode('login'); setError(''); }}
              className="flex-1 py-2.5 font-cinzel text-[11px] tracking-widest font-semibold transition-all"
              style={{
                background: mode === 'login' ? 'rgba(201,168,76,0.18)' : 'transparent',
                color: mode === 'login' ? '#c9a84c' : 'rgba(255,255,255,0.5)',
              }}
            >
              <LogIn size={13} className="inline mr-1.5 -mt-0.5" /> SIGN IN
            </button>
          </div>

          {success ? (
            <div className="text-center py-8" style={{ animation: 'fade-in-up 0.3s ease' }}>
              <CheckCircle2 size={48} className="mx-auto mb-4" style={{ color: '#2ecc71' }} />
              <p className="font-cinzel text-sm font-semibold" style={{ color: 'white' }}>Account Created!</p>
              <p className="text-xs mt-2" style={{ color: 'rgba(255,255,255,0.5)' }}>Welcome to SchoolVote, student.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Username */}
              <div>
                <label className="font-cinzel text-[10px] tracking-widest block mb-1.5" style={{ color: 'rgba(201,168,76,0.8)' }}>
                  <User size={10} className="inline mr-1 -mt-0.5" /> USERNAME
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Choose any username"
                  className="w-full px-4 py-3 rounded text-sm outline-none transition-all"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'white', fontFamily: 'Inter, sans-serif' }}
                  onFocus={e => (e.target.style.borderColor = 'rgba(201,168,76,0.5)')}
                  onBlur={e => (e.target.style.borderColor = 'rgba(255,255,255,0.12)')}
                />
              </div>

              {/* Password */}
              <div>
                <label className="font-cinzel text-[10px] tracking-widest block mb-1.5" style={{ color: 'rgba(201,168,76,0.8)' }}>
                  <Lock size={10} className="inline mr-1 -mt-0.5" /> PASSWORD
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Choose any password (6+ chars)"
                  className="w-full px-4 py-3 rounded text-sm outline-none transition-all"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'white', fontFamily: 'Inter, sans-serif' }}
                  onFocus={e => (e.target.style.borderColor = 'rgba(201,168,76,0.5)')}
                  onBlur={e => (e.target.style.borderColor = 'rgba(255,255,255,0.12)')}
                  onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                />
              </div>

              {/* Nickname (create mode only) */}
              {mode === 'create' && (
                <div style={{ animation: 'fade-in-up 0.25s ease' }}>
                  <label className="font-cinzel text-[10px] tracking-widest block mb-1.5" style={{ color: 'rgba(201,168,76,0.8)' }}>
                    <Smile size={10} className="inline mr-1 -mt-0.5" /> NICKNAME
                  </label>
                  <input
                    type="text"
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                    placeholder="How others will see you"
                    className="w-full px-4 py-3 rounded text-sm outline-none transition-all"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'white', fontFamily: 'Inter, sans-serif' }}
                    onFocus={e => (e.target.style.borderColor = 'rgba(201,168,76,0.5)')}
                    onBlur={e => (e.target.style.borderColor = 'rgba(255,255,255,0.12)')}
                  />
                </div>
              )}

              {/* Party affiliation (create mode only, optional) */}
              {mode === 'create' && (
                <div style={{ animation: 'fade-in-up 0.3s ease' }}>
                  <label className="font-cinzel text-[10px] tracking-widest block mb-2" style={{ color: 'rgba(201,168,76,0.8)' }}>
                    <Flag size={10} className="inline mr-1 -mt-0.5" /> PARTY AFFILIATION <span style={{ color: 'rgba(255,255,255,0.35)' }}>(OPTIONAL)</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {PARTY_LIST.map(p => (
                      <button
                        key={p.value}
                        onClick={() => setParty(party === p.value ? null : p.value)}
                        className="py-2.5 rounded text-[11px] font-cinzel font-semibold tracking-wide transition-all"
                        style={{
                          background: party === p.value ? `${p.color}33` : 'rgba(255,255,255,0.04)',
                          border: party === p.value ? `1.5px solid ${p.color}` : '1px solid rgba(255,255,255,0.1)',
                          color: party === p.value ? p.color : 'rgba(255,255,255,0.6)',
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  {party && (
                    <button
                      onClick={() => setParty(null)}
                      className="mt-2 text-[10px] font-mono uppercase tracking-wider transition-colors"
                      style={{ color: 'rgba(255,255,255,0.4)' }}
                    >
                      Clear selection
                    </button>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs" style={{ color: '#e05555' }}>{error}</p>
              )}

              <button
                onClick={handleSubmit}
                disabled={loading}
                className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? (
                  <><Loader2 size={14} className="animate-spin" /> PLEASE WAIT…</>
                ) : mode === 'create' ? (
                  <>CREATE ACCOUNT <ChevronRight size={14} /></>
                ) : (
                  <>SIGN IN <ChevronRight size={14} /></>
                )}
              </button>

              {mode === 'login' && fingerprintAvailable && (
                <div style={{ animation: 'fade-in-up 0.25s ease' }}>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="flex-1 h-px" style={{ background: 'rgba(201,168,76,0.2)' }} />
                    <span className="font-cinzel text-[10px] tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>OR</span>
                    <span className="flex-1 h-px" style={{ background: 'rgba(201,168,76,0.2)' }} />
                  </div>
                  <button
                    onClick={handleFingerprintSignIn}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded font-cinzel text-[11px] tracking-widest font-semibold transition-all disabled:opacity-60"
                    style={{ border: '1px solid rgba(201,168,76,0.4)', color: '#c9a84c', background: 'rgba(201,168,76,0.08)' }}
                  >
                    <Fingerprint size={14} /> SIGN IN WITH FINGERPRINT
                  </button>
                  <p className="text-[11px] text-center mt-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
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
