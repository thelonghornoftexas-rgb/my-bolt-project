import { useEffect, useState } from 'react';
import { ChevronRight, UserPlus, Loader2, ShieldCheck, Fingerprint, CheckCircle2, ArrowLeft } from 'lucide-react';
import { EnvironmentScanIcon } from '@/components/votePlaceholders';
import { registerFingerprint, isFingerprintSignInAvailable } from '@/lib/passkeys';
import { fetchSsoEnabled, signInWithGoogle } from '@/lib/supabase';

export interface VoterAccount {
  name: string;
  id: string;
}

interface Props {
  isSignedIn: boolean;
  account: VoterAccount | null;
  onNext: (name: string, id: string) => void;
  onOpenAccount: () => void;
  onBack: () => void;
}

export default function VoterLogin({ isSignedIn, account, onNext, onOpenAccount, onBack }: Props) {
  const [fingerprintAvailable, setFingerprintAvailable] = useState(false);
  const [enrollState, setEnrollState] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [enrollError, setEnrollError] = useState('');
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoLoading, setSsoLoading] = useState(false);

  useEffect(() => {
    isFingerprintSignInAvailable().then(setFingerprintAvailable);
    fetchSsoEnabled('student-council-2026').then(s => setSsoEnabled(s.enabled));
  }, []);

  async function handleGoogleSignIn() {
    setSsoLoading(true);
    const { error } = await signInWithGoogle();
    if (error) {
      setSsoLoading(false);
    }
    // On success, OAuth redirect happens automatically — the onAuthStateChange
    // handler in App.tsx picks up the new session and creates a profile.
  }

  async function handleEnroll() {
    setEnrollState('working');
    setEnrollError('');
    try {
      await registerFingerprint();
      setEnrollState('done');
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Fingerprint setup failed.');
      setEnrollState('error');
    }
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center pb-14">
      <div className="absolute inset-0 bg-gradient-to-b from-slate-50 via-white to-blue-50/70" />

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-2xl overflow-hidden us-panel">
        <button onClick={onBack}
          className="absolute top-3 left-3 z-20 flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
          aria-label="Go back">
          <ArrowLeft size={16} /> Back
        </button>

        <div className="p-5 sm:p-8 pt-12">
          <div className="flex justify-center mb-5">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-600 to-sky-400 flex items-center justify-center shadow-lg shadow-primary-500/25">
              <EnvironmentScanIcon />
            </div>
          </div>

          <p className="font-cinzel text-[10px] tracking-[0.3em] text-center mb-1"
            style={{ color: '#0052cc' }}>
            STUDENT COUNCIL ELECTION AUTHORITY
          </p>
          <h2 className="font-playfair font-bold text-center mb-1" style={{ fontSize: '1.7rem', color: '#102a43' }}>
            Voter Sign-In
          </h2>
          <p className="text-xs text-center mb-7" style={{ color: '#64748b' }}>
            Voting requires a student account. Create one or sign in to continue.
          </p>

          {!isSignedIn ? (
            <div className="space-y-4">
              {ssoEnabled && (
                <button
                  onClick={handleGoogleSignIn}
                  disabled={ssoLoading}
                  className="w-full flex items-center justify-center gap-3 py-3 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-all disabled:opacity-60"
                >
                  {ssoLoading ? (
                    <Loader2 size={18} className="animate-spin text-accent-500" />
                  ) : (
                    <GoogleIcon size={18} />
                  )}
                  Sign in with Google
                </button>
              )}

              {ssoEnabled && (
                <div className="flex items-center gap-3">
                  <span className="flex-1 h-px bg-slate-200" />
                  <span className="text-[10px] font-semibold tracking-widest text-slate-400">OR</span>
                  <span className="flex-1 h-px bg-slate-200" />
                </div>
              )}

              <button onClick={onOpenAccount}
                className="cp-btn-primary w-full flex items-center justify-center gap-2">
                <UserPlus size={14} />
                SIGN IN OR CREATE ACCOUNT
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded px-4 py-3"
                style={{ background: 'rgba(0,170,122,0.07)', border: '1px solid rgba(0,170,122,0.3)' }}>
                <ShieldCheck size={16} style={{ color: '#00aa7a' }} className="flex-shrink-0" />
                <p className="text-xs" style={{ color: '#475569' }}>
                  Signed in as <span className="font-semibold" style={{ color: '#102a43' }}>{account?.name ?? '...'}</span>
                </p>
              </div>

              {fingerprintAvailable && (
                <div className="rounded px-4 py-3 space-y-2"
                  style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                  <p className="text-xs" style={{ color: '#64748b' }}>
                    Optional: add fingerprint sign-in to this device for faster sign-in next time.
                  </p>
                  {enrollState === 'done' ? (
                    <p className="flex items-center gap-2 text-xs" style={{ color: '#008864' }}>
                      <CheckCircle2 size={14} /> Fingerprint sign-in is set up on this device.
                    </p>
                  ) : (
                    <button
                      onClick={handleEnroll}
                      disabled={enrollState === 'working'}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded font-cinzel text-[11px] tracking-widest font-semibold transition-all disabled:opacity-60"
                      style={{ border: '1px solid rgba(0,102,255,0.4)', color: '#0052cc', background: 'rgba(0,102,255,0.06)' }}
                    >
                      {enrollState === 'working'
                        ? <><Loader2 size={14} className="animate-spin" /> WAITING FOR DEVICE...</>
                        : <><Fingerprint size={14} /> SET UP FINGERPRINT</>}
                    </button>
                  )}
                  {enrollState === 'error' && (
                    <p className="text-xs" style={{ color: '#cc3300' }}>{enrollError}</p>
                  )}
                </div>
              )}

              <button
                onClick={() => account && onNext(account.name, account.id)}
                disabled={!account}
                className="cp-btn-primary w-full flex items-center justify-center gap-2"
                style={{ opacity: account ? 1 : 0.5, cursor: account ? 'pointer' : 'not-allowed' }}>
                {account ? (
                  <>CONTINUE TO VERIFICATION <ChevronRight size={14} /></>
                ) : (
                  <><Loader2 size={14} className="animate-spin" /> LOADING ACCOUNT...</>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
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
