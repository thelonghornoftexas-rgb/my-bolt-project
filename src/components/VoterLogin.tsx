import { useEffect, useState } from 'react';
import { ChevronRight, UserPlus, Loader2, ShieldCheck, Fingerprint, CheckCircle2, ArrowLeft } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';
import { registerFingerprint, isFingerprintSignInAvailable } from '@/lib/passkeys';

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

  useEffect(() => {
    isFingerprintSignInAvailable().then(setFingerprintAvailable);
  }, []);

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
      <FlagPhotoBackdrop stars={50} />

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-2xl overflow-hidden us-panel">
        <TricolorStripe />

        <button onClick={onBack}
          className="absolute top-3 left-3 z-20 flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
          aria-label="Go back">
          <ArrowLeft size={16} /> Back
        </button>

        <div className="p-5 sm:p-8 pt-12">
          <div className="flex justify-center mb-5">
            <EagleSeal size={64} />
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
            <button onClick={onOpenAccount}
              className="cp-btn-primary w-full flex items-center justify-center gap-2">
              <UserPlus size={14} />
              SIGN IN OR CREATE ACCOUNT
            </button>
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
