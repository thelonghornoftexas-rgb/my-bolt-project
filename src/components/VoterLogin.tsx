import { useEffect, useState } from 'react';
import { ChevronRight, UserPlus, Loader2, ShieldCheck, Fingerprint, CheckCircle2 } from 'lucide-react';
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
}

export default function VoterLogin({ isSignedIn, account, onNext, onOpenAccount }: Props) {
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

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-sm overflow-hidden us-panel">
        <TricolorStripe />

        <div className="p-5 sm:p-8">
          <div className="flex justify-center mb-5">
            <EagleSeal size={64} />
          </div>

          <p className="font-cinzel text-[10px] tracking-[0.3em] text-center mb-1"
            style={{ color: 'rgba(201,168,76,0.85)' }}>
            STUDENT COUNCIL ELECTION AUTHORITY
          </p>
          <h2 className="font-playfair font-bold text-center mb-1" style={{ fontSize: '1.7rem', color: 'white' }}>
            Voter Sign-In
          </h2>
          <p className="text-xs text-center mb-7" style={{ color: 'rgba(255,255,255,0.5)' }}>
            Voting requires a student account. Create one or sign in to continue.
          </p>

          {!isSignedIn ? (
            <button onClick={onOpenAccount}
              className="btn-primary w-full flex items-center justify-center gap-2">
              <UserPlus size={14} />
              SIGN IN OR CREATE ACCOUNT
            </button>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded px-4 py-3"
                style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.3)' }}>
                <ShieldCheck size={16} style={{ color: '#2ecc71' }} className="flex-shrink-0" />
                <p className="text-xs" style={{ color: 'rgba(255,255,255,0.8)' }}>
                  Signed in as <span className="font-semibold" style={{ color: 'white' }}>{account?.name ?? '...'}</span>
                </p>
              </div>

              {fingerprintAvailable && (
                <div className="rounded px-4 py-3 space-y-2"
                  style={{ border: '1px solid rgba(201,168,76,0.25)', background: 'rgba(255,255,255,0.03)' }}>
                  <p className="text-xs" style={{ color: 'rgba(255,255,255,0.7)' }}>
                    Optional: add fingerprint sign-in to this device for faster sign-in next time.
                  </p>
                  {enrollState === 'done' ? (
                    <p className="flex items-center gap-2 text-xs" style={{ color: '#2ecc71' }}>
                      <CheckCircle2 size={14} /> Fingerprint sign-in is set up on this device.
                    </p>
                  ) : (
                    <button
                      onClick={handleEnroll}
                      disabled={enrollState === 'working'}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded font-cinzel text-[11px] tracking-widest font-semibold transition-all disabled:opacity-60"
                      style={{ border: '1px solid rgba(201,168,76,0.4)', color: '#c9a84c', background: 'rgba(201,168,76,0.08)' }}
                    >
                      {enrollState === 'working'
                        ? <><Loader2 size={14} className="animate-spin" /> WAITING FOR DEVICE...</>
                        : <><Fingerprint size={14} /> SET UP FINGERPRINT</>}
                    </button>
                  )}
                  {enrollState === 'error' && (
                    <p className="text-xs" style={{ color: '#e05555' }}>{enrollError}</p>
                  )}
                </div>
              )}

              <button
                onClick={() => account && onNext(account.name, account.id)}
                disabled={!account}
                className="btn-primary w-full flex items-center justify-center gap-2"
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
