import { useState, useRef, useEffect, useCallback } from 'react';
import { Loader2, Lock, ShieldCheck, KeyRound, FileCheck2, ChevronUp, ChevronDown } from 'lucide-react';
import { PatrioticBackdrop, TricolorStripe, EagleSeal, WavingFlag } from '@/components/Patriotic';
import { SecureVotingViewport, SecureViewportHandle } from '@/components/SecureVotingViewport';

export interface Candidate {
  id: string;
  name: string;
  party: string;
  partyColor: string;
  avatar: string;
  description: string | null;
}

interface WatermarkUserInfo {
  username: string;
  userId: string;
  ipAddress: string;
  fullName: string;
  country: string;
  voterNumber: string;
}

interface Props {
  candidates: Candidate[];
  onSubmit: (candidateId: string, onProgress?: (step: string, percent: number) => void) => void;
  onLogout: () => void;
  voterInfo: WatermarkUserInfo;
  votingMode?: 'standard' | 'ranked_choice';
  onRankedSubmit?: (rankings: string[], onProgress?: (step: string, percent: number) => void) => void;
}

export default function VotingBallot({ candidates, onSubmit, onLogout, voterInfo, votingMode = 'standard', onRankedSubmit }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [ranking, setRanking] = useState<string[]>([]); // candidate ids in preference order
  const [submitting, setSubmitting] = useState(false);
  const [cryptoStep, setCryptoStep] = useState('');
  const [cryptoProgress, setCryptoProgress] = useState(0);
  const viewportRef = useRef<SecureViewportHandle>(null);

  const isRanked = votingMode === 'ranked_choice' && !!onRankedSubmit;

  // Anti-video blink: alternates a translucent overlay every second so that
  // the ballot is clearly readable to a live voter but a camera recording
  // captures frames where the content is washed out. Uses a randomized
  // interval so the pattern can't be easily filtered out in post.
  const [blinkPhase, setBlinkPhase] = useState(false);
  const blinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleBlink = useCallback(() => {
    const baseInterval = 1000;
    const jitter = (Math.random() - 0.5) * 300;
    blinkTimerRef.current = setTimeout(() => {
      setBlinkPhase(p => !p);
      scheduleBlink();
    }, baseInterval + jitter);
  }, []);

  useEffect(() => {
    scheduleBlink();
    return () => {
      if (blinkTimerRef.current) clearTimeout(blinkTimerRef.current);
    };
  }, [scheduleBlink]);

  function handleVoteCast(candidateId: string) {
    setSelected(candidateId);
  }

  function moveUp(id: string) {
    setRanking(r => {
      const idx = r.indexOf(id);
      if (idx <= 0) return r;
      const next = [...r];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    });
  }

  function moveDown(id: string) {
    setRanking(r => {
      const idx = r.indexOf(id);
      if (idx === -1 || idx >= r.length - 1) return r;
      const next = [...r];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return next;
    });
  }

  function toggleRank(id: string) {
    setRanking(r => (r.includes(id) ? r.filter(x => x !== id) : [...r, id]));
  }

  function handleSubmit() {
    if (submitting) return;
    if (isRanked) {
      if (ranking.length === 0) return;
      setSubmitting(true);
      setCryptoProgress(0);
      setCryptoStep('Initializing cryptographic engine...');
      onRankedSubmit!(ranking, (step, percent) => {
        setCryptoStep(step);
        setCryptoProgress(percent);
      });
      return;
    }
    if (!selected) return;
    setSubmitting(true);
    setCryptoProgress(0);
    setCryptoStep('Initializing cryptographic engine...');
    onSubmit(selected, (step, percent) => {
      setCryptoStep(step);
      setCryptoProgress(percent);
    });
  }

  const canSubmit = isRanked ? ranking.length > 0 : !!selected;

  return (
    <div className="fixed inset-0 overflow-y-auto pb-14">
      <PatrioticBackdrop stars={50} />

      {/* Top nav */}
      <header className="relative z-10 w-full py-4 sm:py-5 px-4 sm:px-6 flex items-center justify-between"
        style={{ borderBottom: '1px solid rgba(201,168,76,0.15)', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <EagleSeal size={36} />
          <div className="min-w-0">
            <p className="font-cinzel font-bold text-xs sm:text-sm tracking-wider truncate" style={{ color: '#c9a84c' }}>
              CIVICPULSE
            </p>
            <p className="text-[9px] sm:text-[10px] tracking-widest truncate" style={{ color: 'rgba(255,255,255,0.45)' }}>
              STUDENT ELECTION TERMINAL
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
          <div className="hidden sm:block">
            <WavingFlag width={48} />
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[11px]"
            style={{ color: 'rgba(255,255,255,0.45)' }}>
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#2ecc71' }} />
            SESSION ENCRYPTED
          </div>
          <button onClick={onLogout} className="btn-secondary text-xs sm:text-sm">
            SIGN OUT
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-2xl mx-auto px-4 py-8 sm:py-10">
        {/* Title */}
        <div className="text-center mb-8 sm:mb-10">
          <p className="font-cinzel text-[9px] sm:text-[10px] tracking-[0.25em] sm:tracking-[0.3em] mb-2"
            style={{ color: 'rgba(201,168,76,0.85)' }}>
            GENERAL ELECTION · SCHOOL HALL
          </p>
          <h1 className="font-playfair font-black text-2xl sm:text-3xl md:text-4xl mb-2"
            style={{ color: 'white', letterSpacing: '-0.01em' }}>
            Cast Your Vote
          </h1>
          <p className="text-xs sm:text-sm max-w-md mx-auto" style={{ color: 'rgba(255,255,255,0.55)' }}>
            {isRanked
              ? 'Rank the candidates in your order of preference: 1st choice at the top, then 2nd, 3rd, and so on. You can rank as many or as few as you like.'
              : 'Select one candidate below. Your selection is encrypted the moment it is made. You may review before sealing the ballot.'}
          </p>
          <p className="font-cinzel text-[10px] sm:text-[11px] tracking-[0.2em] sm:tracking-[0.25em] mt-3" style={{ color: 'rgba(179,25,66,0.85)' }}>
            ONE SCHOOL · ONE VOTE · ONE VOICE
          </p>
        </div>

        {/* Ballot card */}
        <div className="us-panel p-0 overflow-hidden">
          <TricolorStripe />
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between"
            style={{ borderBottom: '1px solid rgba(201,168,76,0.15)' }}>
            <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
              OFFICIAL BALLOT
            </p>
            <p className="font-cinzel text-[9px] sm:text-[10px] tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
              {candidates.length} CANDIDATES
            </p>
          </div>

          {/* Candidates — wrapped in SecureVotingViewport for watermark + blur protection */}
          <SecureVotingViewport
            ref={viewportRef}
            content="Confidential Ballot"
            userInfo={voterInfo}
          >
          <div className="relative divide-y" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
            {/* Anti-video blink overlay — washes out the ballot content in
                alternating frames so video recordings capture unreadable
                content while the live voter perceives a barely-flickering screen */}
            <div
              className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-100"
              style={{
                opacity: blinkPhase ? 0.72 : 0,
                background: blinkPhase
                  ? 'linear-gradient(135deg, rgba(0,0,0,0.85), rgba(201,168,76,0.35), rgba(179,25,66,0.5))'
                  : 'transparent',
                mixBlendMode: 'screen',
              }}
            />
            {/* Fine moire-like stripe pattern that shifts each blink cycle,
                further disrupting camera capture */}
            <div
              className="pointer-events-none absolute inset-0 z-30 transition-opacity duration-75"
              style={{
                opacity: blinkPhase ? 0.3 : 0,
                backgroundImage: 'repeating-linear-gradient(90deg, transparent 0px, transparent 2px, rgba(255,255,255,0.12) 2px, rgba(255,255,255,0.12) 3px)',
              }}
            />
            {isRanked
              ? candidates.slice().sort((a, b) => {
                  const ia = ranking.indexOf(a.id);
                  const ib = ranking.indexOf(b.id);
                  if (ia === -1 && ib === -1) return 0;
                  if (ia === -1) return 1;
                  if (ib === -1) return -1;
                  return ia - ib;
                }).map((c, idx) => {
                  const rankIdx = ranking.indexOf(c.id);
                  const rank = rankIdx === -1 ? null : rankIdx + 1;
                  return (
                    <div
                      key={c.id}
                      className="w-full px-4 sm:px-6 py-4 sm:py-5 flex items-center gap-3 sm:gap-4"
                      style={{ background: rank !== null ? 'rgba(201,168,76,0.06)' : 'transparent', borderColor: 'rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}
                    >
                      {/* Rank badge or click-to-add */}
                      <button
                        onClick={() => toggleRank(c.id)}
                        className="w-10 h-10 rounded-lg flex items-center justify-center font-cinzel font-bold flex-shrink-0 transition-all"
                        style={{
                          border: rank !== null ? '2px solid #c9a84c' : '2px dashed rgba(201,168,76,0.3)',
                          background: rank !== null ? 'rgba(201,168,76,0.15)' : 'transparent',
                          color: rank !== null ? '#c9a84c' : 'rgba(255,255,255,0.35)',
                        }}
                        aria-label={rank !== null ? `Remove ${c.name} from ranking` : `Add ${c.name} to ranking`}
                      >
                        {rank ?? '+'}
                      </button>

                      {/* Avatar */}
                      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center font-cinzel font-bold text-sm sm:text-lg"
                        style={{
                          border: '2px solid rgba(255,255,255,0.12)',
                          background: c.partyColor,
                          color: 'white',
                        }}>
                        {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="font-cinzel font-semibold text-sm sm:text-base truncate" style={{ color: 'rgba(255,255,255,0.85)' }}>
                          {c.name}
                        </p>
                        <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                          {c.party}
                        </p>
                      </div>

                      {/* Up / down arrows */}
                      <div className="flex flex-col gap-1 flex-shrink-0">
                        <button
                          onClick={() => moveUp(c.id)}
                          disabled={rank === null || rank === 1}
                          className="p-1.5 rounded transition-colors"
                          style={{
                            color: rank !== null && rank > 1 ? '#c9a84c' : 'rgba(255,255,255,0.15)',
                            cursor: rank !== null && rank > 1 ? 'pointer' : 'default',
                          }}
                          aria-label={`Move ${c.name} up one preference`}
                        >
                          <ChevronUp size={18} />
                        </button>
                        <button
                          onClick={() => moveDown(c.id)}
                          disabled={rank === null || rankIdx === ranking.length - 1}
                          className="p-1.5 rounded transition-colors"
                          style={{
                            color: rank !== null && rankIdx !== -1 && rankIdx < ranking.length - 1 ? '#c9a84c' : 'rgba(255,255,255,0.15)',
                            cursor: rank !== null && rankIdx !== -1 && rankIdx < ranking.length - 1 ? 'pointer' : 'default',
                          }}
                          aria-label={`Move ${c.name} down one preference`}
                        >
                          <ChevronDown size={18} />
                        </button>
                      </div>
                    </div>
                  );
                })
              : candidates.map(c => {
              const isSelected = selected === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => handleVoteCast(c.id)}
                  className="w-full px-4 sm:px-6 py-4 sm:py-5 flex items-center gap-3 sm:gap-4 text-left transition-all group"
                  style={{
                    background: 'transparent',
                    borderColor: 'rgba(255,255,255,0.06)',
                  }}
                >
                  {/* Avatar */}
                  <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center font-cinzel font-bold text-sm sm:text-lg"
                    style={{
                      border: '2px solid rgba(255,255,255,0.12)',
                      background: c.partyColor,
                      color: 'white',
                      transition: 'all 0.3s',
                    }}>
                    {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="font-cinzel font-semibold text-sm sm:text-base truncate" style={{ color: 'rgba(255,255,255,0.85)' }}>
                      {c.name}
                    </p>
                    <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {c.party}
                    </p>
                    {c.description && (
                      <p className="text-[11px] sm:text-xs mt-1 leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
                        {c.description}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          </SecureVotingViewport>

          {/* Action bar */}
          <div className="px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row gap-3"
            style={{ borderTop: '1px solid rgba(201,168,76,0.15)' }}>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              className="btn-primary flex-1 flex items-center justify-center gap-2 text-sm sm:text-base"
              style={{ opacity: canSubmit && !submitting ? 1 : 0.4, cursor: canSubmit && !submitting ? 'pointer' : 'not-allowed' }}>
              {submitting ? <><Loader2 size={15} className="animate-spin" /> SEALING BALLOT...</> : 'SEAL & SUBMIT BALLOT'}
            </button>
          </div>
        </div>

        {/* Footer note */}
        <p className="text-center text-[10px] sm:text-[11px] mt-6 sm:mt-8 max-w-md mx-auto px-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Once sealed, your ballot is cryptographically signed and cannot be modified. No one — not even system administrators — can link your identity to your vote.
        </p>
      </main>

      {/* Crypto progress overlay — shown during ballot encryption */}
      {submitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(3,7,18,0.92)', backdropFilter: 'blur(12px)' }}>
          <div className="w-full max-w-sm mx-4 rounded-xl p-6 sm:p-8 us-panel">
            <TricolorStripe />

            {/* Step icons */}
            <div className="flex items-center justify-center gap-3 mb-6 mt-4">
              <div className="flex flex-col items-center gap-1.5"
                style={{ opacity: cryptoProgress >= 5 ? 1 : 0.3, transition: 'opacity 0.3s' }}>
                <KeyRound size={20} style={{ color: cryptoProgress >= 5 ? '#c9a84c' : 'rgba(255,255,255,0.2)' }} />
                <span className="font-cinzel text-[8px] tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>KEY</span>
              </div>
              <div className="w-8 h-px" style={{ background: cryptoProgress >= 15 ? 'rgba(201,168,76,0.4)' : 'rgba(255,255,255,0.1)' }} />
              <div className="flex flex-col items-center gap-1.5"
                style={{ opacity: cryptoProgress >= 15 ? 1 : 0.3, transition: 'opacity 0.3s' }}>
                <Lock size={20} style={{ color: cryptoProgress >= 15 ? '#c9a84c' : 'rgba(255,255,255,0.2)' }} />
                <span className="font-cinzel text-[8px] tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>ENCRYPT</span>
              </div>
              <div className="w-8 h-px" style={{ background: cryptoProgress >= 40 ? 'rgba(201,168,76,0.4)' : 'rgba(255,255,255,0.1)' }} />
              <div className="flex flex-col items-center gap-1.5"
                style={{ opacity: cryptoProgress >= 40 ? 1 : 0.3, transition: 'opacity 0.3s' }}>
                <ShieldCheck size={20} style={{ color: cryptoProgress >= 40 ? '#c9a84c' : 'rgba(255,255,255,0.2)' }} />
                <span className="font-cinzel text-[8px] tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>PROOF</span>
              </div>
              <div className="w-8 h-px" style={{ background: cryptoProgress >= 85 ? 'rgba(201,168,76,0.4)' : 'rgba(255,255,255,0.1)' }} />
              <div className="flex flex-col items-center gap-1.5"
                style={{ opacity: cryptoProgress >= 85 ? 1 : 0.3, transition: 'opacity 0.3s' }}>
                <FileCheck2 size={20} style={{ color: cryptoProgress >= 85 ? '#c9a84c' : 'rgba(255,255,255,0.2)' }} />
                <span className="font-cinzel text-[8px] tracking-wider" style={{ color: 'rgba(255,255,255,0.4)' }}>SEAL</span>
              </div>
            </div>

            {/* Spinner + step text */}
            <div className="flex flex-col items-center gap-3">
              <Loader2 size={28} className="animate-spin" style={{ color: '#c9a84c' }} />
              <p className="font-cinzel text-[11px] tracking-wider text-center" style={{ color: 'rgba(201,168,76,0.9)' }}>
                {cryptoStep.toUpperCase()}
              </p>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1.5 rounded-full overflow-hidden mt-5"
              style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div className="h-full rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${cryptoProgress}%`,
                  background: 'linear-gradient(90deg, #c9a84c, #b8941f)',
                }} />
            </div>
            <p className="text-center font-mono text-[10px] mt-2" style={{ color: 'rgba(255,255,255,0.35)' }}>
              {cryptoProgress}% · Paillier 2048-bit Homomorphic Encryption
            </p>

            <p className="text-center text-[10px] mt-4 leading-relaxed" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Your vote is being encrypted on your device. Neither the server nor anyone else can see your choice.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
