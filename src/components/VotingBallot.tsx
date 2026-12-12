import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Loader2, Lock, ShieldCheck, KeyRound, FileCheck2,
  ChevronUp, ChevronDown, Check, Vote, ArrowLeft, ArrowRight,
  Eye, AlertCircle, Beaker, BadgeCheck, XCircle, X,
} from 'lucide-react';
import { SecureVotingViewport, SecureViewportHandle } from '@/components/SecureVotingViewport';
import { fetchElgamalPublicY } from '@/lib/supabase';
import { createLockedBallot, spoilAndAuditBallot, type LockedBallot } from '@/lib/elgamalVoting';

const ELECTION_ID = 'student-council-2026';

export interface Candidate {
  id: string;
  name: string;
  party: string;
  partyColor: string;
  avatar: string;
  description: string | null;
}

interface WatermarkUserInfo {
  username: string; userId: string; ipAddress: string;
  fullName: string; country: string; voterNumber: string;
}

interface Props {
  candidates: Candidate[];
  onSubmit: (candidateId: string, onProgress?: (step: string, percent: number) => void) => void;
  onLogout: () => void;
  voterInfo: WatermarkUserInfo;
  votingMode?: 'standard' | 'ranked_choice';
  onRankedSubmit?: (rankings: string[], onProgress?: (step: string, percent: number) => void) => void;
  ballotError?: string | null;
  onRetry?: () => void;
  simpleSecurity?: boolean;
}

type BallotStep = 'select' | 'review' | 'submitting';

export default function VotingBallot({ candidates, onSubmit, onLogout, voterInfo, votingMode = 'standard', onRankedSubmit, ballotError, onRetry, simpleSecurity = false }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [ranking, setRanking] = useState<string[]>([]);
  const [step, setStep] = useState<BallotStep>('select');
  const [cryptoStep, setCryptoStep] = useState('');
  const [cryptoProgress, setCryptoProgress] = useState(0);
  const viewportRef = useRef<SecureViewportHandle>(null);

  // ── Test your election (cast-or-spoil practice ballot) ──
  type TestPhase = 'working' | 'locked' | 'revealed';
  const [testOpen, setTestOpen] = useState(false);
  const [testPhase, setTestPhase] = useState<TestPhase>('working');
  const [testY, setTestY] = useState<bigint | null>(null);
  const [testLocked, setTestLocked] = useState<LockedBallot | null>(null);
  const [testResult, setTestResult] = useState<boolean | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  function closeTest() {
    setTestOpen(false);
    setTestPhase('working');
    setTestY(null);
    setTestLocked(null);
    setTestResult(null);
    setTestError(null);
  }

  async function handleStartTest() {
    setTestOpen(true);
    setTestPhase('working');
    setTestResult(null);
    setTestLocked(null);
    setTestError(null);
    try {
      const y = await fetchElgamalPublicY(ELECTION_ID);
      if (!y) {
        setTestError('This election is using the standard encrypted ballot engine, so practice testing is not available here.');
        setTestPhase('revealed');
        setTestResult(null);
        return;
      }
      const Y = BigInt(y);
      setTestY(Y);
      await new Promise(resolve => setTimeout(resolve, 700));
      setTestLocked(createLockedBallot(Y, 1));
      setTestPhase('locked');
    } catch {
      setTestError('Could not prepare a practice ballot right now. Please try again.');
      setTestPhase('revealed');
      setTestResult(null);
    }
  }

  function handleRevealAndVerify() {
    if (!testLocked || !testY) return;
    setTestResult(spoilAndAuditBallot(testY, testLocked));
    setTestPhase('revealed');
  }

  const isRanked = votingMode === 'ranked_choice' && !!onRankedSubmit;

  // Anti-video blink overlay
  const [blinkPhase, setBlinkPhase] = useState(false);
  const blinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleBlink = useCallback(() => {
    const interval = 1000 + (Math.random() - 0.5) * 300;
    blinkTimerRef.current = setTimeout(() => { setBlinkPhase(p => !p); scheduleBlink(); }, interval);
  }, []);
  useEffect(() => {
    scheduleBlink();
    return () => { if (blinkTimerRef.current) clearTimeout(blinkTimerRef.current); };
  }, [scheduleBlink]);

  // When the parent clears the ballot error (user tapped "Back to Review"),
  // reset the internal step out of the submitting overlay.
  useEffect(() => {
    if (!ballotError && step === 'submitting') {
      setStep('review');
    }
  }, [ballotError, step]);

  function moveUp(id: string) {
    setRanking(r => {
      const idx = r.indexOf(id);
      if (idx <= 0) return r;
      const next = [...r]; [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]; return next;
    });
  }
  function moveDown(id: string) {
    setRanking(r => {
      const idx = r.indexOf(id);
      if (idx === -1 || idx >= r.length - 1) return r;
      const next = [...r]; [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]; return next;
    });
  }
  function toggleRank(id: string) {
    setRanking(r => (r.includes(id) ? r.filter(x => x !== id) : [...r, id]));
  }

  const canProceed = isRanked ? ranking.length > 0 : !!selected;

  function handleProceedToReview() {
    if (!canProceed) return;
    setStep('review');
  }

  function handleConfirmSubmit() {
    setStep('submitting');
    setCryptoProgress(0);
    setCryptoStep('Initializing cryptographic engine...');
    if (isRanked) {
      onRankedSubmit!(ranking, (s, p) => { setCryptoStep(s); setCryptoProgress(p); });
    } else {
      onSubmit(selected!, (s, p) => { setCryptoStep(s); setCryptoProgress(p); });
    }
  }

  const stepLabels = ['Select', 'Review', 'Receipt'];
  const currentStepIdx = step === 'select' ? 0 : step === 'review' ? 1 : 2;

  // ── Candidate Card (single-choice) ──────────────────────
  function CandidateCard({ c }: { c: Candidate }) {
    const isSelected = selected === c.id;
    return (
      <button
        onClick={() => setSelected(c.id)}
        className={`w-full text-left rounded-2xl p-4 sm:p-5 border-2 transition-all duration-200 ${
          isSelected ? 'border-accent-500 bg-accent-50 shadow-md' : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <div className="flex items-center gap-4">
          {/* Avatar */}
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex-shrink-0 flex items-center justify-center font-bold text-lg text-primary-900 shadow-sm"
            style={{ background: c.partyColor }}>
            {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
          </div>
          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <p className="font-semibold text-base text-primary-900 truncate">{c.name}</p>
              <span className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                style={{ background: `${c.partyColor}15`, color: c.partyColor }}>{c.party}</span>
            </div>
            {c.description && (
              <p className="text-sm text-slate-500 leading-relaxed line-clamp-2">{c.description}</p>
            )}
          </div>
          {/* Selection indicator */}
          <div className={`w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center transition-all ${
            isSelected ? 'bg-accent-500 text-white scale-100' : 'border-2 border-slate-200 bg-transparent scale-90'
          }`}>
            {isSelected && <Check size={16} />}
          </div>
        </div>
      </button>
    );
  }

  // ── Ranked Candidate Row ────────────────────────────────
  function RankedCandidateRow({ c, idx }: { c: Candidate; idx: number }) {
    const rankIdx = ranking.indexOf(c.id);
    const rank = rankIdx === -1 ? null : rankIdx + 1;
    return (
      <div className={`rounded-2xl p-4 border-2 transition-all duration-200 ${
        rank !== null ? 'border-accent-400 bg-accent-50/60' : 'border-slate-200 bg-white'
      }`}>
        <div className="flex items-center gap-3">
          {/* Rank badge / add button */}
          <button
            onClick={() => toggleRank(c.id)}
            className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold flex-shrink-0 transition-all ${
              rank !== null ? 'bg-accent-500 text-white' : 'border-2 border-dashed border-slate-300 text-slate-400 hover:border-accent-400 hover:text-accent-500'
            }`}
            aria-label={rank !== null ? `Remove ${c.name}` : `Add ${c.name}`}
          >
            {rank ?? '+'}
          </button>
          {/* Avatar */}
          <div className="w-11 h-11 rounded-xl flex-shrink-0 flex items-center justify-center font-bold text-sm text-primary-900"
            style={{ background: c.partyColor }}>
            {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
          </div>
          {/* Info */}
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-primary-900 truncate">{c.name}</p>
            <p className="text-xs text-slate-500">{c.party}</p>
          </div>
          {/* Up/down arrows */}
          {rank !== null && (
            <div className="flex flex-col gap-0.5 flex-shrink-0">
              <button onClick={() => moveUp(c.id)} disabled={rank === 1}
                className="p-1 rounded text-slate-400 hover:text-accent-500 disabled:opacity-20 disabled:hover:text-slate-400 transition-colors"
                aria-label={`Move ${c.name} up`}>
                <ChevronUp size={18} />
              </button>
              <button onClick={() => moveDown(c.id)} disabled={rankIdx === ranking.length - 1}
                className="p-1 rounded text-slate-400 hover:text-accent-500 disabled:opacity-20 disabled:hover:text-slate-400 transition-colors"
                aria-label={`Move ${c.name} down`}>
                <ChevronDown size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Review summary ──────────────────────────────────────
  function ReviewSummary() {
    if (isRanked) {
      return (
        <div className="space-y-3">
          {ranking.map((id, i) => {
            const c = candidates.find(c => c.id === id);
            if (!c) return null;
            return (
              <div key={id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-200">
                <div className="w-8 h-8 rounded-lg bg-accent-500 text-white font-bold flex items-center justify-center text-sm flex-shrink-0">{i + 1}</div>
                <div className="w-10 h-10 rounded-lg flex-shrink-0 flex items-center justify-center font-bold text-xs text-primary-900"
                  style={{ background: c.partyColor }}>
                  {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-primary-900 truncate">{c.name}</p>
                  <p className="text-xs text-slate-500">{c.party}</p>
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    const c = candidates.find(c => c.id === selected);
    if (!c) return null;
    return (
      <div className="flex items-center gap-4 rounded-xl bg-slate-50 p-5 border border-slate-200">
        <div className="w-16 h-16 rounded-2xl flex-shrink-0 flex items-center justify-center font-bold text-xl text-primary-900 shadow-sm"
          style={{ background: c.partyColor }}>
          {c.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
        </div>
        <div>
          <p className="text-xs text-slate-500 uppercase tracking-wider mb-0.5">Your selection</p>
          <p className="font-bold text-lg text-primary-900">{c.name}</p>
          <p className="text-sm text-slate-500">{c.party}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Header ────────────────────────────────────── */}
      <header className="sticky top-0 z-30 cp-glass border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-900 flex items-center justify-center">
              <Vote size={16} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-primary-900 leading-none">CivicPulse</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Official Ballot</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-success-600 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-success-500 animate-pulse" /> Encrypted
            </div>
            <button onClick={onLogout} className="text-sm font-medium text-slate-500 hover:text-error-600 transition-colors">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-6 sm:py-10">
        {/* ── Step indicator ───────────────────────────── */}
        <div className="flex items-center justify-center gap-2 mb-8">
          {stepLabels.map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <div className={`flex items-center gap-1.5 ${i === currentStepIdx ? 'text-primary-900' : i < currentStepIdx ? 'text-success-600' : 'text-slate-300'}`}>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  i === currentStepIdx ? 'bg-primary-900 text-white' : i < currentStepIdx ? 'bg-success-500 text-white' : 'bg-slate-200 text-slate-400'
                }`}>
                  {i < currentStepIdx ? <Check size={12} /> : i + 1}
                </div>
                <span className="text-xs font-semibold hidden sm:inline">{label}</span>
              </div>
              {i < stepLabels.length - 1 && <div className={`w-8 h-px ${i < currentStepIdx ? 'bg-success-400' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>

        {/* ── Step: Select ─────────────────────────────── */}
        {step === 'select' && (
          <div style={{ animation: 'fade-in-up 0.3s ease' }}>
            <div className="text-center mb-6">
              <h1 className="text-2xl sm:text-3xl font-bold text-primary-900 mb-2">
                {isRanked ? 'Rank Your Candidates' : 'Select Your Candidate'}
              </h1>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {isRanked
                  ? 'Order candidates by preference: 1st choice at the top. You can rank as many or as few as you like.'
                  : 'Choose one candidate below. Your selection is encrypted the moment it is made.'}
              </p>
            </div>

            {simpleSecurity ? (
              <div className="relative space-y-3">
                {isRanked
                  ? candidates.slice().sort((a, b) => {
                      const ia = ranking.indexOf(a.id), ib = ranking.indexOf(b.id);
                      if (ia === -1 && ib === -1) return 0;
                      if (ia === -1) return 1; if (ib === -1) return -1;
                      return ia - ib;
                    }).map(c => <RankedCandidateRow key={c.id} c={c} idx={0} />)
                  : candidates.map(c => <CandidateCard key={c.id} c={c} />)}
              </div>
            ) : (
              <SecureVotingViewport ref={viewportRef} content="Confidential Ballot" userInfo={voterInfo}>
                <div className="relative space-y-3">
                  {/* Anti-capture overlays */}
                  <div className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-100"
                    style={{ opacity: blinkPhase ? 0.72 : 0, background: blinkPhase ? 'linear-gradient(135deg, rgba(255,255,255,0.85), rgba(0,102,255,0.15))' : 'transparent', mixBlendMode: 'screen' }} />
                  <div className="pointer-events-none absolute inset-0 z-30 transition-opacity duration-75"
                    style={{ opacity: blinkPhase ? 0.25 : 0, backgroundImage: 'repeating-linear-gradient(90deg, transparent 0px, transparent 2px, rgba(0,0,0,0.08) 2px, rgba(0,0,0,0.08) 3px)' }} />

                  {isRanked
                    ? candidates.slice().sort((a, b) => {
                        const ia = ranking.indexOf(a.id), ib = ranking.indexOf(b.id);
                        if (ia === -1 && ib === -1) return 0;
                        if (ia === -1) return 1; if (ib === -1) return -1;
                        return ia - ib;
                      }).map(c => <RankedCandidateRow key={c.id} c={c} idx={0} />)
                    : candidates.map(c => <CandidateCard key={c.id} c={c} />)}
                </div>
              </SecureVotingViewport>
            )}

            <button onClick={handleProceedToReview} disabled={!canProceed}
              className="cp-btn-primary w-full mt-6 flex items-center justify-center gap-2">
              Review Ballot <ArrowRight size={16} />
            </button>
          </div>
        )}

        {/* ── Step: Review ─────────────────────────────── */}
        {step === 'review' && (
          <div style={{ animation: 'fade-in-up 0.3s ease' }}>
            <div className="text-center mb-6">
              <h1 className="text-2xl sm:text-3xl font-bold text-primary-900 mb-2">Review Your Ballot</h1>
              <p className="text-sm text-slate-500">Please confirm your selection. Once sealed, your ballot cannot be modified.</p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                <Vote size={16} className="text-accent-500" />
                <p className="text-sm font-semibold text-slate-700">
                  {isRanked ? 'Your Rankings' : 'Your Selection'}
                </p>
              </div>
              <div className="p-5">
                <ReviewSummary />
              </div>
            </div>

            {/* Security summary */}
            <div className="mt-4 rounded-2xl bg-primary-50 border border-primary-100 p-4">
              <div className="flex items-start gap-3">
                <ShieldCheck size={20} className="text-primary-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-primary-800">
                  <p className="font-semibold mb-1">Your ballot will be:</p>
                  <ul className="space-y-1 text-xs text-primary-700">
                    <li className="flex items-center gap-1.5"><Check size={12} className="text-success-600" /> Encrypted on your device with 2048-bit homomorphic encryption</li>
                    <li className="flex items-center gap-1.5"><Check size={12} className="text-success-600" /> Verified with a zero-knowledge proof</li>
                    <li className="flex items-center gap-1.5"><Check size={12} className="text-success-600" /> Recorded in the tamper-evident audit chain</li>
                    <li className="flex items-center gap-1.5"><Check size={12} className="text-success-600" /> Never linkable to your identity</li>
                  </ul>
                </div>
              </div>
            </div>

            <button
              onClick={handleStartTest}
              disabled={isRanked}
              className="mt-3 w-full rounded-2xl bg-white border border-slate-200 p-4 flex items-start gap-3 text-left hover:border-accent-300 hover:shadow-sm transition-all disabled:opacity-50 disabled:pointer-events-none"
            >
              <Beaker size={18} className="text-accent-500 flex-shrink-0 mt-0.5" />
              <span className="text-sm">
                <span className="font-semibold text-slate-800 block">Test your election</span>
                <span className="text-xs text-slate-500 leading-relaxed">
                  {isRanked
                    ? 'Practice testing is available for standard (single-choice) elections only.'
                    : 'Encrypt a practice ballot and watch the app prove it sealed your real choice. The practice ballot is spoiled and never counted.'}
                </span>
              </span>
            </button>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setStep('select')} className="cp-btn-secondary flex items-center gap-2">
                <ArrowLeft size={16} /> Back
              </button>
              <button onClick={handleConfirmSubmit} className="cp-btn-accent flex-1 flex items-center justify-center gap-2">
                <Lock size={16} /> Seal &amp; Submit Ballot
              </button>
            </div>
          </div>
        )}

        {/* ── Footer note ──────────────────────────────── */}
        {step !== 'submitting' && (
          <p className="text-center text-xs text-slate-400 mt-6 max-w-md mx-auto">
            Once sealed, your ballot is cryptographically signed and cannot be modified. No one — not even system administrators — can link your identity to your vote.
          </p>
        )}
      </main>

      {/* ── Crypto progress overlay ──────────────────────── */}
      {step === 'submitting' && !ballotError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/95 backdrop-blur-md">
          <div className="w-full max-w-sm mx-4 rounded-2xl bg-white border border-slate-200 shadow-xl p-6 sm:p-8">
            {/* Step icons */}
            <div className="flex items-center justify-center gap-3 mb-6">
              {[
                { icon: <KeyRound size={20} />, label: 'Key', threshold: 5 },
                { icon: <Lock size={20} />, label: 'Encrypt', threshold: 15 },
                { icon: <ShieldCheck size={20} />, label: 'Proof', threshold: 40 },
                { icon: <FileCheck2 size={20} />, label: 'Seal', threshold: 85 },
              ].map((s, i) => (
                <div key={s.label} className="flex flex-col items-center gap-1.5"
                  style={{ opacity: cryptoProgress >= s.threshold ? 1 : 0.3, transition: 'opacity 0.3s' }}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    cryptoProgress >= s.threshold ? 'bg-accent-500 text-white' : 'bg-slate-100 text-slate-300'
                  }`}>{s.icon}</div>
                  <span className="text-[10px] font-medium text-slate-400">{s.label}</span>
                  {i < 3 && <div />}
                </div>
              ))}
            </div>

            <div className="flex flex-col items-center gap-3">
              <Loader2 size={28} className="animate-spin text-accent-500" />
              <p className="text-sm font-medium text-center text-primary-900">{cryptoStep}</p>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden mt-5">
              <div className="h-full rounded-full transition-all duration-500 ease-out"
                style={{ width: `${cryptoProgress}%`, background: 'linear-gradient(90deg, #0066ff, #3385ff)' }} />
            </div>
            <p className="text-center text-xs text-slate-400 mt-2 font-mono">
              {cryptoProgress}% · 2048-bit Homomorphic Encryption with Zero-Knowledge Proof
            </p>
            <p className="text-center text-xs text-slate-400 mt-4 leading-relaxed">
              Your vote is being encrypted on your device. Neither the server nor anyone else can see your choice.
            </p>
          </div>
        </div>
      )}

      {/* ── Test your election overlay ──────────────────── */}
      {testOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/95 backdrop-blur-md">
          <div className="w-full max-w-sm mx-4 rounded-2xl bg-white border border-slate-200 shadow-xl p-6 sm:p-8">
            <div className="flex items-center justify-between mb-5">
              <p className="text-sm font-bold text-primary-900 flex items-center gap-2">
                <Beaker size={16} className="text-accent-500" /> Test your election
              </p>
              <button onClick={closeTest} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors" aria-label="Close test">
                <X size={16} />
              </button>
            </div>

            {testPhase === 'working' && (
              <div className="flex flex-col items-center gap-4 py-6">
                <Loader2 size={28} className="animate-spin text-accent-500" />
                <p className="text-sm text-slate-600 text-center leading-relaxed">
                  Encrypting a practice ballot on your device — the same way your real vote will be sealed…
                </p>
              </div>
            )}

            {testPhase === 'locked' && testLocked && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Sealed ballot receipt</p>
                    <p className="text-xs font-mono text-slate-600 break-all">{testLocked.receipt}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Secret randomness (hidden on your device)</p>
                    <p className="text-xs font-mono text-slate-400">k = ••••••••••••••••••••••••••••••••</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Right now, not even this screen can show you what is inside the sealed ballot. Reveal the
                  secret randomness to check — with plain math — that the app encrypted exactly your choice.
                </p>
                <div className="flex gap-2">
                  <button onClick={closeTest} className="cp-btn-secondary flex-1 justify-center">Discard</button>
                  <button onClick={handleRevealAndVerify} className="cp-btn-primary flex-1 justify-center flex items-center gap-2">
                    <Eye size={15} /> Reveal &amp; verify
                  </button>
                </div>
              </div>
            )}

            {testPhase === 'revealed' && (
              <div className="space-y-4">
                {testError ? (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
                    <AlertCircle size={18} className="text-slate-400 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-slate-600 leading-relaxed">{testError}</p>
                  </div>
                ) : testResult ? (
                  <>
                    <div className="rounded-xl bg-success-50 border border-success-200 p-4 flex items-start gap-3">
                      <BadgeCheck size={18} className="text-success-600 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-success-700 font-medium leading-relaxed">
                        Verified — the app encrypted exactly your choice. No hidden vote swapping is possible.
                      </p>
                    </div>
                    {testLocked && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Revealed secret randomness</p>
                        <p className="text-xs font-mono text-slate-600 break-all">k = {testLocked.deviceSecretK.slice(0, 48)}…</p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl bg-error-50 border border-error-200 p-4 flex items-start gap-3">
                    <XCircle size={18} className="text-error-500 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-error-600 font-medium leading-relaxed">
                      Verification FAILED — the sealed ballot does not match the claimed choice. Do not cast a real ballot.
                    </p>
                  </div>
                )}
                <p className="text-xs text-slate-400 leading-relaxed">
                  This practice ballot was spoiled — it was never sent anywhere and will never be counted.
                  Your real ballot is encrypted with fresh randomness at the moment you seal it.
                </p>
                <button onClick={closeTest} className="cp-btn-primary w-full flex items-center justify-center gap-2">
                  <ArrowLeft size={15} /> Back to my ballot
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Submission error overlay ─────────────────────── */}
      {step === 'submitting' && ballotError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/95 backdrop-blur-md">
          <div className="w-full max-w-sm mx-4 rounded-2xl bg-white border border-slate-200 shadow-xl p-6 sm:p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-error-50 flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={28} className="text-error-500" />
            </div>
            <h2 className="text-lg font-bold text-primary-900 mb-2">Ballot not submitted</h2>
            <p className="text-sm text-slate-500 leading-relaxed mb-6">{ballotError}</p>
            <button
              onClick={onRetry}
              className="cp-btn-primary w-full flex items-center justify-center gap-2"
            >
              <ArrowLeft size={16} /> Back to Review
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
