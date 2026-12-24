import { useEffect, useState, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import BullIntro from '@/components/BullIntro';
import EnvironmentScan from '@/components/EnvironmentScan';
import VoterLogin from '@/components/VoterLogin';
import OtpVerification from '@/components/OtpVerification';

import VotingBallot from '@/components/VotingBallot';
import VoteSealed from '@/components/VoteSealed';
import VoteReceipt from '@/components/VoteReceipt';
import AdminDashboard from '@/components/AdminDashboard';
import LiveResults from '@/components/LiveResults';
import CivicPulseHome from '@/components/CivicPulseHome';
import CreateAccountModal from '@/components/CreateAccountModal';
import ConnectPeople from '@/components/ConnectPeople';
import ChatScreen from '@/components/ChatScreen';
import ProfilePage from '@/components/ProfilePage';
import SettingsPage from '@/components/SettingsPage';
import { Eye, X, ShieldAlert, Vote } from 'lucide-react';
import SecurityMonitor from '@/components/SecurityMonitor';
import CaptureProhibitionGuard from '@/components/CaptureProhibitionGuard';
import SecurityFailure from '@/components/SecurityFailure';
import NotFound from '@/components/NotFound';
import LegalPage from '@/components/LegalPage';
import SiteFooter from '@/components/SiteFooter';
import DeleteAccount from '@/components/DeleteAccount';
import Onboarding from '@/components/Onboarding';
import CookieBanner from '@/components/CookieBanner';
import ResetPasswordModal from '@/components/ResetPasswordModal';
import { initErrorTracking, initTracking, trackPageView, getConsent, setConsent } from '@/lib/analytics';
import SecurityAlertBanner from '@/components/SecurityAlertBanner';
import NandiVoiceGuide from '@/components/NandiVoiceGuide';
import { nandi, nandiConversation, type VotingStep, type ToolCall } from '@/lib/nandiVoice';
import { logSecurityEvent } from '@/lib/security';
import { getFaceModel } from '@/lib/faceDetection';
import { loadDeviceModel } from '@/lib/deviceModel';
import type { Candidate } from '@/components/VotingBallot';
import {
  fetchCandidates, submitEncryptedBallot, fetchActivePollId,
  fetchElgamalPublicY, submitElGamalBallot,
  type CandidateRow,
  getCurrentProfile, signOutAccount, markHasVoted, type Profile,
  ensureSsoProfile,
} from '@/lib/supabase';
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { supabase } from '@/lib/supabase';
import { computeNullifier } from '@/lib/paillierVoting';
import { generateBallotReceipt } from '@/lib/ballotReceipt';
import { validateRanking } from '@/lib/rcv';
import { fetchElectionSettings, submitRankedBallot, checkVoterEligibility, canAccessAdmin } from '@/lib/supabase';
import { saveReceipt } from '@/lib/receiptHistory';
import { initAuditChain, logAuditEvent } from '@/lib/auditLog';
import { rasp, BallotSubmissionSchema } from '@/lib/rasp';

type Screen =
  | 'intro'
  | 'home'
  | 'scan'
  | 'login'
  | 'otp'

  | 'ballot'
  | 'sealed'
  | 'results'
  | 'connect'
  | 'chat'
  | 'profile'
  | 'settings'
  | 'verify'
  | 'admin'
  | 'no-elections'
  | 'privacy'
  | 'terms'
  | 'cookies'
  | 'refund'
  | 'about'
  | 'dpa'
  | 'delete-account'
  | 'security-failure';

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161',
  Republican: '#b31942',
  Libertarian: '#c9a84c',
  Green: '#2e7a4a',
  Independent: '#6a4e18',
  Progressivists: '#1f6f8b',
  Inclusivists: '#9a6b1f',
  Pragmatists: '#4a5568',
  Innovators: '#b4551f',
};

function mapCandidates(rows: CandidateRow[]): Candidate[] {
  return rows.map(r => ({
    id: r.candidate_id,
    name: r.candidate_name,
    party: r.party,
    partyColor: PARTY_COLORS[r.party] ?? '#6a4e18',
    description: r.description,
    avatar: '',
  }));
}

const ELECTION_ID = 'student-council-2026';

function sha256Hex(input: string): string {
  return Array.from(nobleSha256(new TextEncoder().encode(input)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  s += '-';
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  s += '-';
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// Legal pages live at real URLs (/privacy, /terms, …) so they can be linked
// from app-store listings, emails, and school procurement documents.
const LEGAL_ROUTES: Record<string, Screen> = {
  '/privacy': 'privacy',
  '/terms': 'terms',
  '/cookies': 'cookies',
  '/refund': 'refund',
  '/about': 'about',
  '/dpa': 'dpa',
};

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => LEGAL_ROUTES[window.location.pathname] ?? 'intro');
  const [voterName, setVoterName] = useState('');
  const [voterId, setVoterId] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [ballotError, setBallotError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidatesLoaded, setCandidatesLoaded] = useState(false);
  const [votingMode, setVotingMode] = useState<'standard' | 'ranked_choice'>('standard');
  const [securityLevel, setSecurityLevel] = useState<'high' | 'simple'>('high');

  // Auth state
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [pendingConnect, setPendingConnect] = useState(false);
  const [chatPartner, setChatPartner] = useState<Profile | null>(null);
  const [profileView, setProfileView] = useState<Profile | null>(null);
  const [prevScreen, setPrevScreen] = useState<Screen>('home');
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [securityFailureKey, setSecurityFailureKey] = useState<string>('');
  const [scanRetryKey, setScanRetryKey] = useState(0);
  const [gazeWarning, setGazeWarning] = useState<string | null>(null);
  const [monitorActive, setMonitorActive] = useState(false);
  const [navDirection, setNavDirection] = useState<'forward' | 'back'>('forward');
  const [voteGate, setVoteGate] = useState<'no-election' | 'not-on-roster' | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try { return !localStorage.getItem('votenandi_onboarding_done'); } catch { return false; }
  });
  const [cookieConsent, setCookieConsent] = useState<'accepted' | 'declined' | null>(() => getConsent());
  const deviceAlertedRef = useRef(false);

  const showSecurityMonitor = monitorActive && screen !== 'security-failure';

  // Capture prohibition is active on EVERY screen in high-security
  // elections. Simple (no-security) elections allow screenshots and
  // screen sharing — only the ballot encryption stays.
  const captureProhibitionActive = securityLevel === 'high' && screen !== 'security-failure';

  // The voice assistant is intentionally OFF during the environment scan
  // (the scan uses the microphone for audio analysis — the assistant's
  // speech recognition would conflict and get confused) and during the
  // ballot (the voter needs silence to make their choice). It re-enables
  // on the sealed screen after the ballot has been cast.
  const NANDI_SCREENS: Set<Screen> = new Set(['home', 'login', 'otp', 'sealed']);
  const nandiStep: VotingStep | null = NANDI_SCREENS.has(screen) ? (screen as VotingStep) : null;

  const VALID_NAV_SCREENS: Set<string> = new Set([
    'home', 'scan', 'login', 'otp', 'ballot', 'sealed',
    'results', 'connect', 'settings', 'profile', 'verify', 'admin',
  ]);

  // Voting protocol order — steps must be completed in sequence. Simple-level
  // elections skip the environment scan and identity-verification steps.
  const PROTOCOL_ORDER: Screen[] = securityLevel === 'simple'
    ? ['home', 'login', 'ballot', 'sealed']
    : ['home', 'login', 'scan', 'otp', 'ballot', 'sealed'];
  const AUXILIARY_SCREENS: Set<string> = new Set(['results', 'connect', 'settings', 'profile', 'verify', 'admin']);

  // Returns true if the voter is allowed to navigate from their current
  // screen to the target screen under the voting protocol.
  function isProtocolNavigationAllowed(from: Screen, to: string): boolean {
    // Auxiliary screens don't bypass voting security — always allowed.
    if (AUXILIARY_SCREENS.has(to)) return true;

    const fromIdx = PROTOCOL_ORDER.indexOf(from);
    const toIdx = PROTOCOL_ORDER.indexOf(to as Screen);
    if (fromIdx === -1 || toIdx === -1) return false;

    // Can go back to review previous steps, or forward exactly one step.
    // Cannot skip forward past unverified steps.
    return toIdx <= fromIdx || toIdx === fromIdx + 1;
  }

  useEffect(() => {
    const unsub = nandiConversation.onToolCall((toolCall: ToolCall) => {
      if (toolCall.name === 'navigate_to_screen') {
        const target = toolCall.parameters.screen_name;
        if (!target || !VALID_NAV_SCREENS.has(target)) return;

        // Frontend protocol guard — even if the server missed something,
        // the navigation will not execute if it violates the voting protocol.
        if (!isProtocolNavigationAllowed(screen, target)) {
          nandi.announceCustom(
            "I can't take you there — the voting protocol requires every security step to be completed in order. I can only take you to the next step."
          );
          return;
        }

        if (target === 'profile' && profile) {
          handleOpenProfile(profile);
        } else if (target === 'settings') {
          handleOpenSettings();
        } else if (target === 'connect') {
          handleOpenConnect();
        } else if (target === 'results') {
          handleViewResults();
        } else {
          navigate(target as Screen);
        }
      } else if (toolCall.name === 'confirm_and_submit_ballot') {
        // Only allow ballot submission from the ballot step
        if (screen === 'ballot' && selectedCandidateId) {
          handleBallotSubmit(selectedCandidateId);
        } else {
          nandi.announceCustom(
            "I can't submit a ballot right now. You need to complete all security verification steps and reach the ballot screen first."
          );
        }
      } else if (toolCall.name === 'cast_ballot_draft') {
        // Only allow ballot draft from the ballot step
        if (screen !== 'ballot') {
          nandi.announceCustom(
            "I can't prepare a ballot selection right now. You need to complete all security verification steps first."
          );
        }
      }
    });
    return () => { unsub(); };
  }, [screen, profile, selectedCandidateId]);

  useEffect(() => {
    if (!nandiStep) {
      nandi.stop();
    }
  }, [nandiStep]);

  useEffect(() => {
    if (screen === 'ballot' && !checkingAuth && !session) navigate('login');
  }, [screen, session, checkingAuth]);

  const FORWARD_SCREENS: Set<Screen> = new Set(['scan', 'login', 'otp', 'ballot', 'sealed', 'connect', 'chat', 'profile', 'settings', 'results', 'verify', 'admin']);

  function navigate(next: Screen) {
    setNavDirection(FORWARD_SCREENS.has(next) ? 'forward' : 'back');
    // Keep the address bar in sync so legal pages are linkable and the
    // browser back button works when arriving from an external link.
    try {
      const legalPath = Object.keys(LEGAL_ROUTES).find(p => LEGAL_ROUTES[p] === next);
      if (legalPath) {
        if (window.location.pathname !== legalPath) history.pushState({}, '', legalPath);
      } else if (window.location.pathname !== '/' && window.location.pathname !== '') {
        history.pushState({}, '', '/');
      }
    } catch { /* ignore */ }
    setScreen(next);
  }

  // Browser back/forward buttons: land on the legal page from a link, then
  // pressing back should leave it (and not show a stale internal screen).
  useEffect(() => {
    function onPopState() {
      const legal = LEGAL_ROUTES[window.location.pathname];
      if (legal) {
        setScreen(legal);
        return;
      }
      setScreen(s => (['privacy', 'terms', 'cookies', 'refund', 'about', 'dpa'].includes(s) ? 'home' : s));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function handleSecurityFailure(failedScanKey: string) {
    setSecurityFailureKey(failedScanKey);
    setScreen('security-failure');
  }

  function handleGazeWarning(direction: string) {
    setGazeWarning(`You looked ${direction}. Keep your eyes on the screen — looking away again will block your vote.`);
  }

  function handleSecurityRestart() {
    setSecurityFailureKey('');
    setVoterName('');
    setVoterId('');
    setSelectedCandidateId('');
    setGazeWarning(null);
    setMonitorActive(false);
    deviceAlertedRef.current = false;
    setScanRetryKey(k => k + 1);
    setScreen('scan');
  }

  useEffect(() => {
    fetchCandidates()
      .then(rows => {
        setCandidates(mapCandidates(rows));
        setCandidatesLoaded(true);
      })
      .catch(() => setCandidatesLoaded(true));

    fetchElectionSettings(ELECTION_ID)
      .then(s => {
        if (s) {
          setVotingMode(s.voting_mode);
          setSecurityLevel(s.security_level ?? 'high');
        }
      })
      .catch(() => {});

    // Auth: restore session + listen for changes
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) {
        getCurrentProfile().then(p => setProfile(p));
        // Don't clobber a legal deep link (/privacy etc.) with the home screen.
        setScreen(s => (s === 'intro' ? 'home' : s));
      }
      setCheckingAuth(false);
    });

    // Preload AI models in the background so they're ready the moment
    // the user starts voting — eliminates the "Loading..." delay.
    getFaceModel().catch(() => {});
    loadDeviceModel().catch(() => {});

    supabase.auth.onAuthStateChange((_event, newSession) => {
      (async () => {
        setSession(newSession);
        if (newSession) {
          let p = await getCurrentProfile();
          // SSO users (Google) don't have a profile yet — create one automatically
          if (!p && newSession.user?.app_metadata?.provider === 'google') {
            p = await ensureSsoProfile();
          }
          setProfile(p);
        } else {
          setProfile(null);
        }
      })();
    });

    // Initialize RASP and audit chain on app load
    rasp.start();
    initAuditChain().catch(() => {});
    initTracking();
    initErrorTracking();
  }, []);

  // Anonymous page analytics — no user data attached. Nothing is written
  // until the visitor accepts on the cookie banner.
  useEffect(() => {
    if (cookieConsent === 'accepted' && screen !== 'intro') trackPageView(screen);
  }, [screen, cookieConsent]);

  function handleCookieChoice(value: 'accepted' | 'declined') {
    setConsent(value);
    setCookieConsent(value);
  }

  function finishOnboarding() {
    try { localStorage.setItem('votenandi_onboarding_done', '1'); } catch { /* ignore */ }
    setOnboardingOpen(false);
  }

  function handleAccountDeleted() {
    setProfile(null);
    setSession(null);
    navigate('home');
  }

  useEffect(() => {
    if (!session || !profile) { setIsRegistered(false); return; }
    if (canAccessAdmin(profile)) { setIsRegistered(true); return; }
    checkVoterEligibility(ELECTION_ID, profile.username).then(e => setIsRegistered(e.eligible));
  }, [session, profile]);

  function refreshProfile() {
    getCurrentProfile().then(p => setProfile(p));
  }

  function handleIntroDone() { navigate('home'); }
  async function handleBeginVoting() {
    // Registration gate: only voters on the election's list may proceed
    if (session && profile) {
      const eligibility = await checkVoterEligibility(ELECTION_ID, profile.username);
      if (!eligibility.eligible) {
        setVoteGate(eligibility.reason === 'not-on-roster' ? 'not-on-roster' : 'no-election');
        navigate('no-elections');
        return;
      }
    }
    navigate('login');
  }
  function handleScanComplete() {
    setMonitorActive(true);
    navigate('otp');
  }

  function handleLogin(name: string, id: string) {
    setVoterName(name);
    setVoterId(id);
    // Simple-level elections skip the environment scan + identity steps.
    const nextStep: Screen = securityLevel === 'simple' ? 'ballot' : 'scan';
    // Registration gate for signed-in voters: username must be on the roster
    if (session && profile) {
      checkVoterEligibility(ELECTION_ID, profile.username).then(eligibility => {
        if (!eligibility.eligible) {
          setVoteGate(eligibility.reason === 'not-on-roster' ? 'not-on-roster' : 'no-election');
          navigate('no-elections');
          return;
        }
        navigate(nextStep);
      });
      return;
    }
    navigate(nextStep);
  }

  function handleOtpDone() { navigate('ballot'); }

  async function handleBallotSubmit(candidateId: string, onProgress?: (step: string, percent: number) => void) {
    if (!session) {
      navigate('login');
      return;
    }
    setSelectedCandidateId(candidateId);
    try {
      // RASP: validate the ballot payload before submission
      rasp.start();
      const { valid, sanitized } = rasp.validatePayload(
        { candidateId, electionId: ELECTION_ID, precinctId: 'HALL-1' },
        BallotSubmissionSchema,
      );
      if (!valid) {
        setSecurityFailureKey('identity');
        setScreen('security-failure');
        return;
      }
      const safeCandidateId = (sanitized as { candidateId: string }).candidateId;

      const voterSecretToken = (session?.user.id) ?? (voterId || 'anonymous');
      const voterSalt = ((session?.user.id) ?? voterId ?? 'salt').slice(0, 32);

      // Check if already voted via nullifier
      const nullifier = await computeNullifier(voterSecretToken, ELECTION_ID);
      const { data: existing } = await supabase
        .from('cast_nullifiers')
        .select('nullifier')
        .eq('election_id', ELECTION_ID)
        .eq('nullifier', nullifier)
        .maybeSingle();
      if (existing) {
        setBallotError('This voter profile has already cast a ballot in this election. Each voter may vote only once — check the results screen or verify your receipt code.');
        return;
      }

      // Fetch the active poll ID
      const pollId = await fetchActivePollId();

      // ElGamal path: when the election has an ElGamal public key, submit
      // through the Chaum-Pedersen engine (0/1 proof verified server-side,
      // ballot stamped into the tamper-evident chain).
      const elgamalY = await fetchElgamalPublicY(ELECTION_ID);
      const candidateIndex = candidates.findIndex(c => c.id === safeCandidateId);
      if (elgamalY && candidateIndex >= 0) {
        onProgress?.('Preparing receipt', 15);
        const ballotNullifier = nullifier;
        const receiptHash = await sha256Hex(`${ballotNullifier}:${candidateIndex}:${Date.now()}`);
        const trackerCode = `${receiptHash.slice(0, 4)}-${receiptHash.slice(-4)}`.toUpperCase();
        const result = await submitElGamalBallot({
          electionId: ELECTION_ID,
          pollId,
          candidateIndex,
          publicY: elgamalY,
          nullifier: ballotNullifier,
          receiptHash,
          trackerCode,
          vote: 1,
          onProgress,
        });
        saveReceipt(result.trackerCode);

        if (session) await markHasVoted();
        if (session) await logSecurityEvent('vote_cast', session.user.id);

        await logAuditEvent('ballot_cast', session?.user.id ?? 'anonymous',
          `ElGamal ballot cast with receipt ${result.trackerCode}`,
          { receiptHash, nullifier, verified: result.verified, scheme: 'elgamal' });
        setConfirmationCode(result.trackerCode);
        navigate('sealed');
        if (session) refreshProfile();
        return;
      }

      // Submit the encrypted Paillier ballot with ZK proof
      const result = await submitEncryptedBallot({
        electionId: ELECTION_ID,
        pollId,
        candidates: candidates.map(c => ({ candidate_id: c.id })),
        selectedCandidateId: safeCandidateId,
        voterSecretToken,
        voterSalt,
        onProgress,
      });

      saveReceipt(result.trackerCode);

      if (session) await markHasVoted();
      if (session) await logSecurityEvent('vote_cast', session.user.id);

      // Audit log: record the ballot cast event
      await logAuditEvent('ballot_cast', session?.user.id ?? 'anonymous',
        `Ballot cast with receipt ${result.trackerCode}`,
        { receiptHash: result.receiptHash, nullifier, verified: result.verified });

      setConfirmationCode(result.trackerCode);
    } catch (err) {
      onProgress?.('Submission failed', 100);
      setBallotError(err instanceof Error ? err.message : 'Your ballot could not be submitted. Please try again.');
      return;
    }
    navigate('sealed');
    if (session) refreshProfile();
  }

  // Ranked-choice (RCV) submission: an anonymous ranking stored under the
  // receipt hash only. Double-vote prevention reuses the existing nullifier
  // registry exactly like standard ballots — no identity is linked to rankings.
  async function handleRankedBallotSubmit(rankings: string[], onProgress?: (step: string, percent: number) => void) {
    if (!session) {
      navigate('login');
      return;
    }
    try {
      onProgress?.('Validating ranking', 10);
      if (!validateRanking(rankings, candidates.map(c => c.id))) {
        return;
      }

      onProgress?.('Computing anonymous receipt', 30);
      const voterSecretToken = (session?.user.id) ?? (voterId || 'anonymous');
      const nullifier = await computeNullifier(voterSecretToken, ELECTION_ID);

      // Insert the nullifier FIRST — the unique constraint on
      // (election_id, nullifier) is the race-condition guard. If two
      // simultaneous voters share the same identity, exactly one insert
      // succeeds and the other gets a 23505 error. This prevents the
      // double-ballot window that existed when the ballot was stored
      // before the nullifier.
      const { error: nullErr } = await supabase
        .from('cast_nullifiers')
        .insert({ election_id: ELECTION_ID, nullifier });
      if (nullErr) {
        if (nullErr.code === '23505') {
          setBallotError('This voter profile has already cast a ballot in this election. Each voter may vote only once — check the results screen or verify your receipt code.');
          return;
        }
        throw new Error('Failed to record ballot — please try again.');
      }

      onProgress?.('Sealing ranked ballot', 60);
      const receipt = await generateBallotReceipt({
        encryptedPayload: JSON.stringify(rankings),
        nullifier,
        timestamp: Date.now(),
      });

      onProgress?.('Recording anonymous ballot', 85);
      const { error } = await submitRankedBallot({
        electionId: ELECTION_ID,
        receiptHash: receipt.receiptHash,
        rankings,
      });
      if (error) throw new Error(error);

      saveReceipt(receipt.trackerCode);
      await logAuditEvent('ballot_cast', session.user.id,
        `Ranked ballot cast with receipt ${receipt.trackerCode}`,
        { receiptHash: receipt.receiptHash, rankedChoice: true });

      onProgress?.('Ballot sealed', 100);
      setConfirmationCode(receipt.trackerCode);
    } catch (err) {
      onProgress?.('Submission failed', 100);
      setBallotError(err instanceof Error ? err.message : 'Your ballot could not be submitted. Please try again.');
      return;
    }
    navigate('sealed');
    if (session) refreshProfile();
  }

  function handleSealedProceed() {
    setGazeWarning(null);
    setMonitorActive(false);
    deviceAlertedRef.current = false;
    deviceAlertedRef.current = false;
    setConfirmationCode(generateCode());
    navigate('home');
  }

  function handleAcceptedDone() {
    navigate('home');
    setGazeWarning(null);
    setVoterName('');
    setVoterId('');
    setSelectedCandidateId('');
    setMonitorActive(false);
    deviceAlertedRef.current = false;
  }

  function handleViewResults() {
    // Only registered voters and admins may see the live tally / results
    if (session && profile && !isRegistered && !canAccessAdmin(profile)) {
      setVoteGate('not-on-roster');
      navigate('no-elections');
      return;
    }
    navigate('results');
  }
  function handleOpenVerify() { setPrevScreen('home'); navigate('verify'); }
  function handleOpenAdmin() { setPrevScreen('home'); navigate('admin'); }

  function handleLogout() {
    setScreen('login');
    setGazeWarning(null);
    setVoterName('');
    setVoterId('');
    setSelectedCandidateId('');
    setMonitorActive(false);
    deviceAlertedRef.current = false;
  }

  async function handleSignOut() {
    if (session) {
      try { await logSecurityEvent('logout', session.user.id); } catch { /* non-blocking */ }
    }
    await signOutAccount();
    setProfile(null);
    setSession(null);
  }

  function handleOpenConnect() {
    if (!session) {
      setPendingConnect(true);
      setAccountModalOpen(true);
      return;
    }
    setPrevScreen('home');
    navigate('connect');
  }

  function handleAuthSuccess() {
    refreshProfile();
    if (pendingConnect) {
      setPendingConnect(false);
      setPrevScreen('home');
      navigate('connect');
    }
  }

  function handleOpenChat(otherUser: Profile) {
    setChatPartner(otherUser);
    setPrevScreen('connect');
    navigate('chat');
  }

  function handleOpenSettings() {
    // Settings is account-based; signed-out visitors get the sign-in modal
    // instead of a silent bounce-back.
    if (!session) {
      setAccountModalOpen(true);
      return;
    }
    setPrevScreen('home');
    navigate('settings');
  }

  function handleOpenProfile(profile: Profile) {
    setProfileView(profile);
    setPrevScreen(screen === 'connect' || screen === 'chat' ? screen : 'home');
    navigate('profile');
  }

  const selectedCandidate = candidates.find(c => c.id === selectedCandidateId);

  const screenContent = (() => {
  switch (screen) {
    case 'intro':
      if (checkingAuth) {
        return (
          <div className="fixed inset-0 flex items-center justify-center bg-slate-50">
            <div className="flex flex-col items-center gap-4">
              <div className="w-10 h-10 rounded-full border-2 border-accent-200 border-t-accent-500 animate-spin" />
              <p className="font-mono text-[10px] tracking-[0.3em] text-slate-400">RESTORING SESSION…</p>
            </div>
  </div>
        );
      }
      return <BullIntro onComplete={handleIntroDone} />;
    case 'home':
      return (
        <>
          <SecurityAlertBanner />
          <CivicPulseHome
            onBeginVoting={handleBeginVoting}
            onViewResults={handleViewResults}
            onOpenAccount={() => setAccountModalOpen(true)}
            onOpenConnect={handleOpenConnect}
            onSignOut={handleSignOut}
            onProfileUpdate={refreshProfile}
            onOpenProfile={handleOpenProfile}
            onOpenSettings={handleOpenSettings}
            onOpenVerify={handleOpenVerify}
            onOpenAdmin={handleOpenAdmin}
            profile={profile}
            canSeeResults={isRegistered || canAccessAdmin(profile)}
          />
          <CreateAccountModal
            open={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
            onAuthSuccess={handleAuthSuccess}
            onForgotPassword={() => setResetModalOpen(true)}
            onOpenLegal={kind => { setPrevScreen('home'); navigate(kind); }}
          />
          <ResetPasswordModal open={resetModalOpen} onClose={() => setResetModalOpen(false)} />
        </>
      );
    case 'scan':
      return (
        <>
          <EnvironmentScan
            key={scanRetryKey}
            onComplete={handleScanComplete}
            onCancel={() => {
              setMonitorActive(false);
              navigate('home');
            }}
          />
        </>
      );
    case 'login':
      return (
        <>
          <VoterLogin
            isSignedIn={!!session}
            account={session && profile ? { name: profile.full_legal_name || profile.username, id: session.user.id } : null}
            onNext={handleLogin}
            onOpenAccount={() => setAccountModalOpen(true)}
            onBack={() => navigate('home')}
          />
          <CreateAccountModal
            open={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
            onAuthSuccess={handleAuthSuccess}
            onForgotPassword={() => setResetModalOpen(true)}
            onOpenLegal={kind => { setPrevScreen('home'); navigate(kind); }}
          />
          <ResetPasswordModal open={resetModalOpen} onClose={() => setResetModalOpen(false)} />
        </>
      );
    case 'otp':
      return (
        <OtpVerification
          voterName={voterName}
          voterId={voterId}
          onNext={handleOtpDone}
          onBack={() => navigate('scan')}
        />
      );
    case 'ballot':
      return (
        <VotingBallot
          candidates={candidatesLoaded ? candidates : []}
          onSubmit={handleBallotSubmit}
          onRankedSubmit={handleRankedBallotSubmit}
          votingMode={votingMode}
          simpleSecurity={securityLevel === 'simple'}
          onLogout={handleLogout}
          ballotError={ballotError}
          onRetry={() => setBallotError(null)}
          voterInfo={{
            username: profile?.username ?? 'Voter',
            userId: session?.user.id ?? (voterId || 'session'),
            ipAddress: '72.184.1.24',
            fullName: profile?.full_legal_name || voterName || 'Registered Student',
            country: 'United States',
            voterNumber: `SCH-${(session?.user.id ?? (voterId || '000000')).slice(0, 8).toUpperCase()}`,
          }}
        />
      );
    case 'sealed':
      return (
        <VoteSealed
          candidateName={selectedCandidate?.name ?? ''}
          receiptCode={confirmationCode}
          onProceed={handleSealedProceed}
          onBack={() => navigate('ballot')}
        />
      );
    case 'no-elections':
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-5">
          <div className="max-w-sm w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-4">
              <Vote size={22} className="text-slate-400" />
            </div>
            {voteGate === 'not-on-roster' ? (
              <>
                <p className="font-semibold text-slate-800 mb-1">You are not registered for this election</p>
                <p className="text-sm text-slate-500 mb-6">
                  Your username must be added to the election's voter list by the election host before you can vote.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-800 mb-1">No elections for now</p>
                <p className="text-sm text-slate-500 mb-6">
                  There is no election open for voting at the moment. Please check back later.
                </p>
              </>
            )}
            <button onClick={() => navigate('home')}
              className="px-4 py-2 rounded-lg bg-primary-900 text-white text-sm font-semibold hover:bg-primary-800 transition-colors">
              Go Back
            </button>
          </div>
        </div>
      );
    case 'security-failure':
      return (
        <SecurityFailure
          failedScan={securityFailureKey}
          reason=""
          onAbort={handleSecurityRestart}
        />
      );
    case 'results':
      return <LiveResults highlightedCandidateId={selectedCandidateId} onBack={handleAcceptedDone} />;
    case 'verify':
      return <VoteReceipt onBack={() => navigate(prevScreen)} />;
    case 'admin':
      if (!session || !profile) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-slate-50 px-5">
            <div className="max-w-sm w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-8 text-center">
              <div className="w-12 h-12 rounded-full bg-primary-50 flex items-center justify-center mx-auto mb-4">
                <ShieldAlert size={22} className="text-primary-600" />
              </div>
              <p className="font-semibold text-slate-800 mb-1">Sign in required</p>
              <p className="text-sm text-slate-500 mb-6">Sign in to host or manage elections. Any registered voter can create and run their own election.</p>
              <button onClick={() => navigate('home')}
                className="px-4 py-2 rounded-lg bg-primary-900 text-white text-sm font-semibold hover:bg-primary-800 transition-colors">
                Back to Home
              </button>
            </div>
          </div>
        );
      }
      return <AdminDashboard onBack={() => navigate(prevScreen)} />;
    case 'connect':
      return (
        <>
          <SecurityAlertBanner />
          <ConnectPeople
            onBack={() => navigate('home')}
            currentUserId={session?.user.id ?? null}
            onOpenChat={handleOpenChat}
            onOpenProfile={handleOpenProfile}
            onOpenMyProfile={() => {
              if (profile) handleOpenProfile(profile);
              else setAccountModalOpen(true);
            }}
            onOpenSettings={handleOpenSettings}
          />
          <CreateAccountModal
            open={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
            onAuthSuccess={handleAuthSuccess}
            onForgotPassword={() => setResetModalOpen(true)}
            onOpenLegal={kind => { setPrevScreen('home'); navigate(kind); }}
          />
          <ResetPasswordModal open={resetModalOpen} onClose={() => setResetModalOpen(false)} />
        </>
      );
    case 'chat':
      if (!chatPartner || !session) { setScreen('connect'); return null; }
      return (
        <ChatScreen
          onBack={() => navigate('connect')}
          otherUser={chatPartner}
          currentUserId={session.user.id}
          onOpenProfile={handleOpenProfile}
        />
      );
    case 'profile':
      if (!profileView) { setScreen(prevScreen); return null; }
      return (
        <ProfilePage
          onBack={() => navigate(prevScreen)}
          profile={profileView}
          isOwn={profileView.id === session?.user.id}
          onProfileUpdate={() => { refreshProfile(); if (profileView.id === session?.user.id) { getCurrentProfile().then(p => { if (p) setProfileView(p); }); } }}
        />
      );
    case 'settings':
      if (!profile) { setScreen(prevScreen); return null; }
      return (
        <>
          <SecurityAlertBanner />
          <SettingsPage
            onBack={() => navigate(prevScreen)}
            profile={profile}
            onSignOut={handleSignOut}
            onProfileUpdate={refreshProfile}
            onOpenDeleteAccount={() => { setPrevScreen('settings'); navigate('delete-account'); }}
            onOpenPrivacy={() => { setPrevScreen('settings'); navigate('privacy'); }}
            onOpenTerms={() => { setPrevScreen('settings'); navigate('terms'); }}
            onOpenCookies={() => { setPrevScreen('settings'); navigate('cookies'); }}
            onOpenRefund={() => { setPrevScreen('settings'); navigate('refund'); }}
            onOpenAbout={() => { setPrevScreen('settings'); navigate('about'); }}
          />
        </>
      );
    case 'privacy':
      return <LegalPage kind="privacy" onBack={() => navigate(prevScreen)} />;
    case 'terms':
      return <LegalPage kind="terms" onBack={() => navigate(prevScreen)} />;
    case 'cookies':
      return <LegalPage kind="cookies" onBack={() => navigate(prevScreen)} />;
    case 'refund':
      return <LegalPage kind="refund" onBack={() => navigate(prevScreen)} />;
    case 'about':
      return <LegalPage kind="about" onBack={() => navigate(prevScreen)} />;
    case 'dpa':
      return <LegalPage kind="dpa" onBack={() => navigate(prevScreen)} />;
    case 'delete-account':
      if (!profile) { setScreen('home'); return null; }
      return <DeleteAccount onBack={() => navigate(prevScreen)} onDeleted={handleAccountDeleted} />;
  }
  // Unknown screen — render the 404 page instead of a blank area.
  return <NotFound onGoHome={() => navigate('home')} />;
  })();

  const animClass = navDirection === 'forward' ? 'screen-enter' : 'screen-enter-back';

  return (
    <>
      <div key={screen} className={animClass}>
      {screenContent}
      </div>
      {screen === 'home' && (
        <SiteFooter
          onOpen={kind => { setPrevScreen('home'); navigate(kind); }}
        />
      )}
      {gazeWarning && showSecurityMonitor && (
        <div className="fixed top-0 left-0 right-0 z-[55] pointer-events-none">
          <div className="mx-auto max-w-2xl mt-2 px-4 pointer-events-auto">
            <div
              className="flex items-center gap-3 rounded-lg border border-amber-400/50 bg-amber-950/95 backdrop-blur-md px-4 py-3 shadow-lg"
              style={{ animation: 'fade-in-up 0.3s ease' }}
            >
              <Eye size={18} className="text-amber-400 flex-shrink-0" />
              <p className="text-sm text-amber-100 flex-1">{gazeWarning}</p>
              <button
                onClick={() => setGazeWarning(null)}
                className="text-amber-300/60 hover:text-amber-100 flex-shrink-0"
                aria-label="Dismiss"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
      <SecurityMonitor
        active={showSecurityMonitor}
        onFailure={handleSecurityFailure}
        onGazeWarning={handleGazeWarning}
      />
      <CaptureProhibitionGuard
        active={captureProhibitionActive}
      />
      {nandiStep && <NandiVoiceGuide step={nandiStep} />}
      {onboardingOpen && screen === 'home' && (
        <Onboarding onFinish={finishOnboarding} isSignedIn={!!session} />
      )}
      {cookieConsent === null && (
        <CookieBanner onOpenCookies={() => { setPrevScreen('home'); navigate('cookies'); }} />
      )}
    </>
  );
}
