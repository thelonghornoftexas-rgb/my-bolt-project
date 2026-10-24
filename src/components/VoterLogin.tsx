import { useState } from 'react';
import { User, ChevronRight } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';

interface Props {
  onNext: (name: string, id: string) => void;
}

export default function VoterLogin({ onNext }: Props) {
  const [name, setName] = useState('');
  const [voterId, setVoterId] = useState('');
  const [error, setError] = useState('');

  function handleSubmit() {
    if (!name.trim() || !voterId.trim()) {
      setError('Please enter your full name and Voter ID.');
      return;
    }
    setError('');
    onNext(name.trim(), voterId.trim());
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center pb-14">
      <FlagPhotoBackdrop stars={50} />

      <div className="relative z-10 w-full max-w-sm mx-3 sm:mx-4 rounded-sm overflow-hidden us-panel">
        <TricolorStripe />

        <div className="p-5 sm:p-8">
          {/* Eagle seal */}
          <div className="flex justify-center mb-5">
            <EagleSeal size={64} />
          </div>

          <p className="font-cinzel text-[10px] tracking-[0.3em] text-center mb-1"
            style={{ color: 'rgba(201,168,76,0.85)' }}>
            UNITED STATES FEDERAL VOTING AUTHORITY
          </p>
          <h2 className="font-playfair font-bold text-center mb-1" style={{ fontSize: '1.7rem', color: 'white' }}>
            Voter Identification
          </h2>
          <p className="text-xs text-center mb-1" style={{ color: 'rgba(255,255,255,0.5)' }}>
            We the People — your voice, your vote.
          </p>
          <p className="text-xs text-center mb-7" style={{ color: 'rgba(255,255,255,0.45)' }}>
            Enter your registered voter credentials to proceed.
          </p>

          <div className="space-y-4">
            <div>
              <label className="font-cinzel text-[10px] tracking-widest block mb-1.5"
                style={{ color: 'rgba(201,168,76,0.8)' }}>
                FULL NAME
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Eleanor Hart"
                className="w-full px-4 py-3 rounded text-sm outline-none transition-all"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: 'white',
                  fontFamily: 'Inter, sans-serif',
                }}
                onFocus={e => (e.target.style.borderColor = 'rgba(201,168,76,0.5)')}
                onBlur={e => (e.target.style.borderColor = 'rgba(255,255,255,0.12)')}
              />
            </div>

            <div>
              <label className="font-cinzel text-[10px] tracking-widest block mb-1.5"
                style={{ color: 'rgba(201,168,76,0.8)' }}>
                VOTER ID
              </label>
              <input
                type="text"
                value={voterId}
                onChange={e => setVoterId(e.target.value)}
                placeholder="e.g. US-0894RC1V"
                className="w-full px-4 py-3 rounded text-sm outline-none transition-all"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: 'white',
                  fontFamily: 'Inter, sans-serif',
                  letterSpacing: '0.05em',
                }}
                onFocus={e => (e.target.style.borderColor = 'rgba(201,168,76,0.5)')}
                onBlur={e => (e.target.style.borderColor = 'rgba(255,255,255,0.12)')}
                onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              />
            </div>

            {error && (
              <p className="text-xs" style={{ color: '#e05555' }}>{error}</p>
            )}
          </div>

          <button onClick={handleSubmit}
            className="btn-primary mt-6 flex items-center justify-center gap-2">
            CONTINUE TO VERIFICATION
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
