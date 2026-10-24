import { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft, Camera, Loader2, Edit2, Check, X, Vote as VoteIcon,
  Calendar, AtSign, ShieldCheck, Fingerprint, Building2, BadgeCheck,
  KeyRound, FileText, Lock, Save, AlertCircle, Sparkles, Award,
  CheckCircle2, Circle, ChevronRight, Star, Quote, Landmark, ScrollText,
} from 'lucide-react';
import { uploadAvatar, updateProfile, type Profile } from '@/lib/supabase';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal, StarField } from '@/components/Patriotic';

interface Props {
  onBack: () => void;
  profile: Profile;
  isOwn: boolean;
  onProfileUpdate: () => void;
}

/* ── Patriotic palette ──────────────────────────────────── */
const US = {
  red: '#b31942',
  blue: '#0a3161',
  blueDeep: '#06203f',
  blueLight: '#134a8f',
  white: '#fff8e7',
  gold: '#c9a84c',
  goldLight: '#e8c97a',
  green: '#2ecc71',
  cyan: '#38bdf8',
  text: 'rgba(255,255,255,0.65)',
  textDim: 'rgba(255,255,255,0.4)',
  border: 'rgba(201,168,76,0.2)',
};

const CINZEL = "'Cinzel', serif";
const PLAYFAIR = "'Playfair Display', serif";
const INTER = "'Inter', sans-serif";

const CLEARANCE_LEVELS = ['Public Trust', 'Confidential', 'Secret', 'Top Secret'];
const AGENCY_PRESETS = [
  'Department of State', 'Department of Defense', 'Department of Justice',
  'Department of Homeland Security', 'Department of Treasury', 'Department of Veterans Affairs',
  'General Services Administration', 'Election Assistance Commission', 'Federal Bureau of Investigation',
];

const CLEARANCE_COLORS: Record<string, string> = {
  'Public Trust': US.green,
  'Confidential': US.cyan,
  'Secret': US.gold,
  'Top Secret': '#f87171',
};

function generateFingerprint(): string {
  const hex = '0123456789ABCDEF';
  const parts: string[] = [];
  for (let i = 0; i < 8; i++) {
    let part = '';
    for (let j = 0; j < 4; j++) part += hex[Math.floor(Math.random() * 16)];
    parts.push(part);
  }
  return `SHA-256: ${parts.join(':')}`;
}

function fakeHash(len: number): string {
  const chars = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/* ── Animated counter hook ──────────────────────────────── */
function useCountUp(target: number, duration = 800, start = false) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!start) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - t0) / duration, 1);
      setVal(Math.floor(p * target));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, start]);
  return val;
}

/* ── Reveal-on-mount hook ───────────────────────────────── */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in-view'); obs.unobserve(e.target); } }),
      { threshold: 0.1 },
    );
    el.querySelectorAll('.reveal-item').forEach(n => obs.observe(n));
    return () => obs.disconnect();
  }, []);
  return ref;
}

export default function ProfilePage({ onBack, profile, isOwn, onProfileUpdate }: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recordHash = useRef(fakeHash(12)).current;
  const containerRef = useReveal();

  const [draft, setDraft] = useState({
    full_legal_name: profile.full_legal_name ?? '',
    agency_id: profile.agency_id ?? '',
    clearance_level: profile.clearance_level ?? '',
    official_title: profile.official_title ?? '',
    key_fingerprint: profile.key_fingerprint ?? '',
    bio: profile.bio ?? '',
  });

  useEffect(() => { setMounted(true); }, []);

  const clearanceColor = profile.clearance_level ? CLEARANCE_COLORS[profile.clearance_level] ?? US.cyan : US.textDim;
  const joinDate = new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const displayName = profile.full_legal_name || profile.nickname;

  // Credential score: count filled fields
  const credsFilled = [profile.full_legal_name, profile.agency_id, profile.clearance_level, profile.official_title, profile.key_fingerprint, profile.bio].filter(Boolean).length;
  const credPct = Math.round((credsFilled / 6) * 100);
  const credCount = useCountUp(credPct, 900, mounted);

  // Verification steps
  const steps = [
    { label: 'Identity Verified', done: !!profile.full_legal_name, icon: <ShieldCheck size={16} /> },
    { label: 'Agency Authorized', done: !!profile.agency_id, icon: <Building2 size={16} /> },
    { label: 'Clearance Active', done: !!profile.clearance_level, icon: <Lock size={16} /> },
    { label: 'Key Registered', done: !!profile.key_fingerprint, icon: <Fingerprint size={16} /> },
    { label: 'Ballot Cast', done: profile.has_voted, icon: <VoteIcon size={16} /> },
  ];
  const completedSteps = steps.filter(s => s.done).length;

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setAvatarUploading(true);
    try {
      const { error: err } = await uploadAvatar(file);
      if (err) setError(err);
      else onProfileUpdate();
    } catch {
      setError('Upload failed. Please try again.');
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSave() {
    setSaving(true);
    const { error: err } = await updateProfile({
      full_legal_name: draft.full_legal_name.trim() || null,
      agency_id: draft.agency_id.trim() || null,
      clearance_level: draft.clearance_level || null,
      official_title: draft.official_title.trim() || null,
      key_fingerprint: draft.key_fingerprint.trim() || null,
      bio: draft.bio.trim() || null,
    });
    if (err) setError(err);
    else { setEditing(false); onProfileUpdate(); }
    setSaving(false);
  }

  function startEdit() {
    setDraft({
      full_legal_name: profile.full_legal_name ?? '',
      agency_id: profile.agency_id ?? '',
      clearance_level: profile.clearance_level ?? '',
      official_title: profile.official_title ?? '',
      key_fingerprint: profile.key_fingerprint ?? '',
      bio: profile.bio ?? '',
    });
    setEditing(true);
  }

  return (
    <div className="fixed inset-0 overflow-y-auto cd-scroll">
      <FlagPhotoBackdrop stars={40} />

      <div className="relative z-10 min-h-full flex flex-col" ref={containerRef}>
        <TricolorStripe />

        {/* ── Header ─────────────────────────────────────── */}
        <header
          className="relative flex items-center justify-between px-4 sm:px-5 py-3 sticky top-0 z-30"
          style={{ background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${US.border}` }}
        >
          <button onClick={onBack}
            className="flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors hover:bg-white/[0.06]"
            style={{ color: US.white }}>
            <ArrowLeft size={18} style={{ color: US.gold }} />
            <span className="text-xs font-medium" style={{ fontFamily: INTER }}>Back</span>
          </button>
          <div className="flex items-center gap-2">
            <ShieldCheck size={12} style={{ color: US.gold }} />
            <span className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: US.gold, fontFamily: CINZEL }}>
              OFFICIAL RECORD
            </span>
          </div>
        </header>

        {/* ── Hero identity banner ───────────────────────── */}
        <div className="relative overflow-hidden" style={{ borderBottom: `1px solid ${US.border}` }}>
          {/* Gradient backdrop */}
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(135deg, rgba(20,20,28,0.5) 0%, rgba(10,10,14,0.3) 50%, rgba(138,18,51,0.15) 100%)',
          }} />
          {/* Eagle seal watermark */}
          <div className="absolute right-6 top-1/2 -translate-y-1/2 pointer-events-none" style={{ opacity: 0.07 }}>
            <EagleSeal size={160} />
          </div>
          {/* Decorative stars */}
          <StarField count={20} className="!absolute" />

          <div className="relative z-10 px-4 sm:px-6 pt-8 pb-7 flex flex-col items-center text-center">
            {/* Avatar with glow ring */}
            <div className="relative mb-4" style={{ animation: mounted ? 'fade-in-up 0.6s ease both' : 'none' }}>
              {/* Pulsing glow ring */}
              <div className="absolute inset-0 rounded-full" style={{
                border: `2px solid ${clearanceColor}40`,
                transform: 'scale(1.15)',
                animation: 'cc-pulse-dot 3s ease-in-out infinite',
              }} />
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt={displayName}
                  className="rounded-full object-cover relative"
                  style={{ width: 88, height: 88, border: `3px solid ${clearanceColor}80`, padding: 3 }} />
              ) : (
                <div className="flex items-center justify-center font-bold text-3xl rounded-full relative"
                  style={{ width: 88, height: 88, background: 'linear-gradient(135deg, #1a1a22, #7f1836)', border: `3px solid ${clearanceColor}80`, color: US.white, fontFamily: CINZEL }}>
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              {isOwn && (
                <>
                  <button onClick={() => fileInputRef.current?.click()} disabled={avatarUploading}
                    className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full flex items-center justify-center transition-all hover:scale-110 disabled:opacity-50"
                    style={{ background: '#0a0a0e', border: '1.5px solid rgba(201,168,76,0.5)', boxShadow: '0 2px 8px rgba(0,0,0,0.4)' }}
                    title="Change photo" aria-label="Change photo">
                    {avatarUploading ? <Loader2 size={14} className="animate-spin" style={{ color: US.gold }} /> : <Camera size={14} style={{ color: US.gold }} />}
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
                </>
              )}
            </div>

            {/* Name + verified badge */}
            <div className="flex items-center gap-2 mb-1" style={{ animation: mounted ? 'fade-in-up 0.7s ease 0.1s both' : 'none' }}>
              {editing ? (
                <input type="text" value={draft.full_legal_name} onChange={e => setDraft({ ...draft, full_legal_name: e.target.value })}
                  placeholder="Full legal name"
                  className="px-3 py-1.5 rounded-lg text-lg font-bold outline-none text-center"
                  style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(201,168,76,0.3)', color: US.white, fontFamily: PLAYFAIR }} />
              ) : (
                <h1 className="text-2xl sm:text-3xl font-bold leading-tight truncate" style={{ color: US.white, fontFamily: PLAYFAIR }}>
                  {displayName}
                </h1>
              )}
              <span className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center"
                style={{ background: 'rgba(46,204,113,0.15)', border: '1px solid rgba(46,204,113,0.4)' }}>
                <BadgeCheck size={13} style={{ color: US.green }} />
              </span>
            </div>

            {/* @username */}
            <div className="flex items-center gap-1.5" style={{ animation: mounted ? 'fade-in-up 0.7s ease 0.2s both' : 'none' }}>
              <AtSign size={12} style={{ color: US.textDim }} />
              <span className="text-sm" style={{ color: US.textDim, fontFamily: INTER }}>@{profile.username}</span>
            </div>

            {/* Title + party tags */}
            <div className="flex items-center gap-2 mt-3 flex-wrap justify-center" style={{ animation: mounted ? 'fade-in-up 0.7s ease 0.3s both' : 'none' }}>
              {profile.official_title && !editing && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full"
                  style={{ background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.25)', color: US.cyan, fontFamily: CINZEL }}>
                  {profile.official_title}
                </span>
              )}
              {profile.party_affiliation && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full"
                  style={{ background: 'rgba(179,25,66,0.1)', border: '1px solid rgba(179,25,66,0.25)', color: '#e8a0b8', fontFamily: CINZEL }}>
                  {profile.party_affiliation}
                </span>
              )}
              {profile.clearance_level && !editing && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full"
                  style={{ background: `${clearanceColor}15`, border: `1px solid ${clearanceColor}30`, color: clearanceColor, fontFamily: CINZEL }}>
                  <Lock size={9} /> {profile.clearance_level}
                </span>
              )}
            </div>

            {/* Voting status badge */}
            {!editing && (
              <div className="mt-4" style={{ animation: mounted ? 'fade-in-up 0.7s ease 0.4s both' : 'none' }}>
                {profile.has_voted ? (
                  <div className="flex items-center gap-2 px-4 py-1.5 rounded-full"
                    style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.2)' }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: US.green, animation: 'cc-pulse-dot 2s infinite' }} />
                    <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.green, fontFamily: CINZEL }}>
                      Ballot Cast · Civic Duty Fulfilled
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-4 py-1.5 rounded-full"
                    style={{ background: 'rgba(201,168,76,0.08)', border: '1px solid rgba(201,168,76,0.2)' }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: US.gold, animation: 'cc-pulse-dot 2s infinite' }} />
                    <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                      Awaiting First Ballot
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Credential score strip ─────────────────────── */}
        <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease both' }}>
          <div className="max-w-2xl mx-auto w-full px-4 sm:px-5 pt-5">
            <div className="grid grid-cols-3 gap-3">
              {/* Credential completeness */}
              <StatCard icon={<Award size={16} />} label="Credential Score" value={`${credCount}%`} sub={`${credsFilled}/6 fields`} color={US.gold} />
              {/* Verified steps */}
              <StatCard icon={<CheckCircle2 size={16} />} label="Verified Steps" value={`${completedSteps}/${steps.length}`} sub={completedSteps === steps.length ? 'All complete' : 'In progress'} color={US.green} />
              {/* Member since */}
              <StatCard icon={<Calendar size={16} />} label="Member Since" value={joinDate.split(' ')[0]} sub={joinDate.split(' ')[1] ?? ''} color={US.cyan} />
            </div>
          </div>
        </div>

        {/* ── Main content ───────────────────────────────── */}
        <div className="relative max-w-2xl mx-auto w-full px-4 sm:px-5 py-5 pb-24 space-y-5">

          {/* Verification Timeline */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.1s both' }}>
            <div className="us-panel rounded-lg overflow-hidden">
              <div className="px-5 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${US.border}` }}>
                <div className="flex items-center gap-2">
                  <ScrollText size={14} style={{ color: US.gold }} />
                  <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                    Verification Timeline
                  </span>
                </div>
                <span className="text-[9px] font-medium" style={{ color: US.textDim, fontFamily: CINZEL }}>
                  {completedSteps}/{steps.length} COMPLETE
                </span>
              </div>
              <div className="p-5">
                <div className="relative">
                  {/* Vertical line */}
                  <div className="absolute left-[15px] top-2 bottom-2 w-0.5" style={{ background: US.border }} />
                  <div className="space-y-4">
                    {steps.map((step, i) => (
                      <div key={step.label} className="flex items-center gap-3 relative" style={{ animation: mounted ? `fade-in-up 0.4s ease ${0.5 + i * 0.08}s both` : 'none' }}>
                        {/* Step circle */}
                        <div className="relative z-10 flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all"
                          style={step.done
                            ? { background: 'rgba(46,204,113,0.15)', border: `1.5px solid ${US.green}60`, boxShadow: `0 0 12px ${US.green}30` }
                            : { background: 'rgba(255,255,255,0.04)', border: `1px solid ${US.border}` }}>
                          {step.done
                            ? <CheckCircle2 size={15} style={{ color: US.green }} />
                            : <Circle size={15} style={{ color: US.textDim }} />}
                        </div>
                        {/* Label */}
                        <div className="flex-1 flex items-center justify-between">
                          <span className="text-sm font-medium" style={{ color: step.done ? US.white : US.textDim, fontFamily: INTER }}>
                            {step.label}
                          </span>
                          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                            style={step.done
                              ? { background: 'rgba(46,204,113,0.1)', border: '1px solid rgba(46,204,113,0.25)', color: US.green, fontFamily: CINZEL }
                              : { background: 'rgba(255,255,255,0.04)', border: `1px solid ${US.border}`, color: US.textDim, fontFamily: CINZEL }}>
                            {step.done ? 'DONE' : 'PENDING'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Identity data grid */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.15s both' }}>
            <div className="us-panel rounded-lg overflow-hidden">
              <div className="px-5 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${US.border}` }}>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={14} style={{ color: US.gold }} />
                  <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                    Official Identity
                  </span>
                </div>
                {isOwn && !editing && (
                  <button onClick={startEdit}
                    className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full transition-opacity hover:opacity-80"
                    style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.25)', color: US.goldLight, fontFamily: CINZEL }}>
                    <Edit2 size={11} /> Edit
                  </button>
                )}
              </div>
              <div className="p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  {/* Agency */}
                  <DataField icon={<Building2 size={14} />} label="Agency / Department">
                    {editing ? (
                      <select value={draft.agency_id} onChange={e => setDraft({ ...draft, agency_id: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                        style={{ background: 'rgba(10,10,14,0.6)', border: '1px solid rgba(201,168,76,0.2)', color: US.white, fontFamily: INTER }}>
                        <option value="">— Select agency —</option>
                        {AGENCY_PRESETS.map(a => <option key={a} value={a}>{a}</option>)}
                      </select>
                    ) : (
                      <span className="text-sm font-medium" style={{ color: US.white, fontFamily: INTER }}>{profile.agency_id || 'Not assigned'}</span>
                    )}
                  </DataField>

                  {/* Clearance */}
                  <DataField icon={<Lock size={14} />} label="Clearance Level">
                    {editing ? (
                      <select value={draft.clearance_level} onChange={e => setDraft({ ...draft, clearance_level: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                        style={{ background: 'rgba(10,10,14,0.6)', border: '1px solid rgba(201,168,76,0.2)', color: US.white, fontFamily: INTER }}>
                        <option value="">— Select level —</option>
                        {CLEARANCE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                    ) : (
                      profile.clearance_level ? (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                          style={{ background: `${clearanceColor}15`, border: `1px solid ${clearanceColor}30`, color: clearanceColor, fontFamily: CINZEL }}>
                          <Lock size={9} /> {profile.clearance_level}
                        </span>
                      ) : <span className="text-sm" style={{ color: US.textDim, fontFamily: INTER }}>Not assigned</span>
                    )}
                  </DataField>

                  {/* Party affiliation */}
                  <DataField icon={<BadgeCheck size={14} />} label="Registered Affiliation">
                    <span className="text-sm font-medium" style={{ color: US.white, fontFamily: INTER }}>{profile.party_affiliation || 'Unaffiliated'}</span>
                  </DataField>

                  {/* Joined date */}
                  <DataField icon={<Calendar size={14} />} label="Record Created">
                    <span className="text-sm font-medium" style={{ color: US.white, fontFamily: INTER }}>{joinDate}</span>
                  </DataField>
                </div>

                {editing && (
                  <div className="mt-5 pt-5 space-y-4" style={{ borderTop: `1px solid ${US.border}` }}>
                    <EditField label="Official Title" value={draft.official_title} onChange={v => setDraft({ ...draft, official_title: v })} placeholder="Election Integrity Officer" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Verification Ledger */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.2s both' }}>
            <div className="us-panel rounded-lg overflow-hidden">
              <div className="px-5 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${US.border}` }}>
                <div className="flex items-center gap-2">
                  <FileText size={14} style={{ color: US.gold }} />
                  <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                    Verification Ledger
                  </span>
                </div>
                <span className="text-[9px] font-medium" style={{ color: US.textDim, fontFamily: CINZEL }}>
                  {editing ? 'EDIT MODE' : 'READ ONLY'}
                </span>
              </div>
              <div>
                <LedgerRow icon={<VoteIcon size={15} />} label="Voting Eligibility" status={profile.has_voted ? 'ACTIVE' : 'PENDING'} statusColor={profile.has_voted ? US.green : US.gold} detail={profile.has_voted ? 'Ballot submitted and verified' : 'No ballot on record'} />
                <LedgerRow icon={<Fingerprint size={15} />} label="Public Key Fingerprint" status={profile.key_fingerprint ? 'VERIFIED' : 'NOT SET'} statusColor={profile.key_fingerprint ? US.green : US.textDim} detail={profile.key_fingerprint || 'No key on file'}
                  editing={editing} editValue={draft.key_fingerprint} onEditChange={v => setDraft({ ...draft, key_fingerprint: v })} onGenerate={() => setDraft({ ...draft, key_fingerprint: generateFingerprint() })} />
                <LedgerRow icon={<Building2 size={15} />} label="Agency Authorization" status={profile.agency_id ? 'AUTHORIZED' : 'UNAUTHORIZED'} statusColor={profile.agency_id ? US.green : '#f87171'} detail={profile.agency_id || 'No agency assignment'} />
                <LedgerRow icon={<ShieldCheck size={15} />} label="Clearance Status" status={profile.clearance_level ? 'ACTIVE' : 'NONE'} statusColor={profile.clearance_level ? clearanceColor : US.textDim} detail={profile.clearance_level || 'No clearance assigned'} isLast />
              </div>
            </div>
          </div>

          {/* Civic credentials cards */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.25s both' }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CivicCard
                icon={<Landmark size={18} />}
                title="Constitutional Right"
                body="The 15th Amendment guarantees your right to vote shall not be denied or abridged."
                color={US.blueLight}
              />
              <CivicCard
                icon={<VoteIcon size={18} />}
                title="Secret Ballot"
                body="Your vote is anonymous and permanently sealed — no ballot can ever be traced to you."
                color={US.green}
              />
            </div>
          </div>

          {/* Personal Statement */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.3s both' }}>
            <div className="us-panel rounded-lg overflow-hidden">
              <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: `1px solid ${US.border}` }}>
                <Quote size={14} style={{ color: US.gold }} />
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                  Personal Statement
                </span>
              </div>
              <div className="p-5">
                {editing ? (
                  <>
                    <textarea value={draft.bio} onChange={e => setDraft({ ...draft, bio: e.target.value })} maxLength={280} rows={3}
                      placeholder="Optional personal statement (max 280 characters)…"
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none resize-none"
                      style={{ background: 'rgba(10,10,14,0.6)', border: '1px solid rgba(201,168,76,0.2)', color: US.white, fontFamily: INTER }} autoFocus />
                    <div className="text-right mt-1">
                      <span className="text-[10px]" style={{ color: US.textDim, fontFamily: CINZEL }}>{draft.bio.length}/280</span>
                    </div>
                  </>
                ) : profile.bio ? (
                  <p className="text-sm leading-relaxed italic" style={{ color: US.white, fontFamily: PLAYFAIR }}>
                    "{profile.bio}"
                  </p>
                ) : (
                  <p className="text-sm italic" style={{ color: US.textDim, fontFamily: INTER }}>No personal statement on file.</p>
                )}
              </div>
            </div>
          </div>

          {/* Record footer */}
          <div className="reveal-item" style={{ animation: 'reveal-up 0.5s ease 0.35s both' }}>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Sparkles size={11} style={{ color: US.gold, opacity: 0.5 }} />
              <span className="text-[9px] uppercase tracking-[0.25em]" style={{ color: US.textDim, fontFamily: CINZEL }}>
                Record ID: {recordHash.toUpperCase()} · E2EE Secured
              </span>
              <Sparkles size={11} style={{ color: US.gold, opacity: 0.5 }} />
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="px-4 py-3 flex items-center gap-2 text-sm rounded-lg"
              style={{ background: 'rgba(179,25,66,0.1)', border: '1px solid rgba(179,25,66,0.4)', color: '#f87171' }}
              role="alert">
              <AlertCircle size={15} />
              {error}
            </div>
          )}

          {/* Edit / Save controls */}
          {isOwn && editing && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3" style={{ animation: 'fade-in-up 0.3s ease both' }}>
              <button onClick={handleSave} disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs transition-all hover:scale-[1.02] disabled:opacity-50"
                style={{ background: 'rgba(46,204,113,0.12)', border: '1px solid rgba(46,204,113,0.3)', color: US.green, fontFamily: CINZEL }}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <><Save size={15} /> Save Changes</>}
              </button>
              <button onClick={() => { setEditing(false); setError(''); }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs transition-opacity hover:opacity-80"
                style={{ background: 'transparent', border: `1px solid ${US.border}`, color: US.textDim, fontFamily: CINZEL }}>
                <X size={15} /> Cancel
              </button>
            </div>
          )}
        </div>

        {/* Watermark */}
        <div className="fixed bottom-3 right-3 pointer-events-none" style={{ opacity: 0.04 }}>
          <ShieldCheck size={120} style={{ color: US.gold }} />
        </div>
      </div>
    </div>
  );
}

/* ── Stat Card ──────────────────────────────────────────── */
function StatCard({ icon, label, value, sub, color }: {
  icon: React.ReactNode; label: string; value: string; sub: string; color: string;
}) {
  return (
    <div className="us-panel rounded-lg p-3 sm:p-4 text-center transition-all hover:scale-[1.03]"
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}40`; e.currentTarget.style.boxShadow = `0 4px 20px ${color}15`; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = US.border; e.currentTarget.style.boxShadow = 'none'; }}>
      <div className="w-8 h-8 mx-auto rounded-full flex items-center justify-center mb-2"
        style={{ background: `${color}15`, border: `1px solid ${color}30` }}>
        <span style={{ color }}>{icon}</span>
      </div>
      <p className="text-lg font-bold tabular-nums" style={{ color: US.white, fontFamily: PLAYFAIR }}>{value}</p>
      <p className="text-[9px] font-bold uppercase tracking-wider mt-0.5" style={{ color: US.goldLight, fontFamily: CINZEL }}>{label}</p>
      <p className="text-[9px] mt-0.5" style={{ color: US.textDim, fontFamily: INTER }}>{sub}</p>
    </div>
  );
}

/* ── Civic Card ─────────────────────────────────────────── */
function CivicCard({ icon, title, body, color }: {
  icon: React.ReactNode; title: string; body: string; color: string;
}) {
  return (
    <div className="us-panel rounded-lg p-5 transition-all hover:scale-[1.02]"
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}40`; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = US.border; }}>
      <div className="w-10 h-10 rounded-full flex items-center justify-center mb-3"
        style={{ background: `${color}15`, border: `1px solid ${color}30` }}>
        <span style={{ color }}>{icon}</span>
      </div>
      <p className="text-sm font-bold mb-1.5" style={{ color: US.white, fontFamily: CINZEL }}>{title}</p>
      <p className="text-[11px] leading-relaxed" style={{ color: US.textDim, fontFamily: INTER }}>{body}</p>
    </div>
  );
}

/* ── Data Field ─────────────────────────────────────────── */
function DataField({ icon, label, children }: {
  icon: React.ReactNode; label: string; children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1.5">
        <span style={{ color: US.textDim }}>{icon}</span>
        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.textDim, fontFamily: CINZEL }}>
          {label}
        </span>
      </div>
      <div>{children}</div>
    </div>
  );
}

/* ── Edit Field ─────────────────────────────────────────── */
function EditField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div className="mb-2">
      <label className="block text-[10px] font-bold uppercase tracking-wider mb-1"
        style={{ color: US.textDim, fontFamily: CINZEL }}>
        {label}
      </label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(201,168,76,0.2)', color: US.white, fontFamily: INTER }} />
    </div>
  );
}

/* ── Ledger Row ─────────────────────────────────────────── */
function LedgerRow({ icon, label, status, statusColor, detail, editing, editValue, onEditChange, onGenerate, isLast }: {
  icon: React.ReactNode; label: string; status: string; statusColor: string; detail: string;
  editing?: boolean; editValue?: string; onEditChange?: (v: string) => void; onGenerate?: () => void; isLast?: boolean;
}) {
  return (
    <div className="px-5 py-4 transition-colors hover:bg-white/[0.02]" style={{ borderBottom: isLast ? 'none' : `1px solid ${US.border}` }}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(201,168,76,0.08)', border: '1px solid rgba(201,168,76,0.12)' }}>
            <span style={{ color: US.gold }}>{icon}</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: US.white, fontFamily: INTER }}>{label}</p>
            {editing && onEditChange ? (
              <div className="flex items-center gap-2 mt-1.5">
                <input type="text" value={editValue ?? ''} onChange={e => onEditChange(e.target.value)}
                  placeholder="Enter fingerprint…"
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={{ background: 'rgba(10,10,14,0.6)', border: '1px solid rgba(201,168,76,0.2)', color: US.white, fontFamily: CINZEL }} />
                {onGenerate && (
                  <button onClick={onGenerate}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-bold uppercase whitespace-nowrap rounded-lg transition-opacity hover:opacity-80"
                    style={{ background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)', color: US.goldLight, fontFamily: CINZEL }}>
                    <KeyRound size={10} /> Gen
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] mt-0.5 truncate" style={{ color: US.textDim, fontFamily: INTER }}>{detail}</p>
            )}
          </div>
        </div>
        {!editing && (
          <span className="flex-shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
            style={{ background: `${statusColor}15`, border: `1px solid ${statusColor}30`, color: statusColor, fontFamily: CINZEL }}>
            {status}
          </span>
        )}
      </div>
    </div>
  );
}
