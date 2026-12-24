import { useEffect, useState, useRef } from 'react';
import {
  ChevronRight, Vote, TrendingUp, ShieldCheck, BarChart3, Lock,
  Users, CheckCircle2, Clock, UserCircle, LogOut, Camera, Loader2,
  Settings as SettingsIcon, UsersRound, BookOpen, ArrowRight,
  GraduationCap, Building2, Briefcase, Landmark, Sparkles, FileCheck2,
  Fingerprint, KeyRound, Zap,
} from 'lucide-react';
import { fetchLiveTally, uploadAvatar, supabase, type TallyRow, type Profile } from '@/lib/supabase';
import BallotBox3D from '@/components/Hero3D';
import SiteFooter from '@/components/SiteFooter';
import ComplianceNotice from '@/components/ComplianceNotice';

interface Props {
  onBeginVoting: () => void;
  onViewResults: () => void;
  onOpenAccount: () => void;
  onOpenConnect: () => void;
  onSignOut: () => void;
  onProfileUpdate: () => void;
  onOpenSettings: () => void;
  onOpenVerify: () => void;
  onOpenAdmin: () => void;
  profile: Profile | null;
  onOpenProfile: (p: Profile) => void;
  canSeeResults: boolean;
  onOpenLegal: (kind: 'privacy' | 'cookies' | 'terms' | 'dpa') => void;
}

type OrgType = 'high-school' | 'college' | 'corporate' | 'national';

const TEMPLATES: { id: OrgType; name: string; icon: React.ReactNode; examples: string[]; defaultMode: string; desc: string }[] = [
  {
    id: 'high-school',
    name: 'High School',
    icon: <GraduationCap size={28} />,
    examples: ['Student Council', 'Class Officers', 'Homecoming Court'],
    defaultMode: 'Single-choice',
    desc: 'Simple, fast elections for student councils and class representatives.',
  },
  {
    id: 'college',
    name: 'College',
    icon: <Building2 size={28} />,
    examples: ['SGA Executive Board', 'Senate by Major', 'Club Officers (RCV)'],
    defaultMode: 'Ranked-choice',
    desc: 'Ranked-choice voting for SGA, student senate, and club elections.',
  },
  {
    id: 'corporate',
    name: 'Corporate & Org',
    icon: <Briefcase size={28} />,
    examples: ['Board of Directors', 'HOA / Union Votes', 'Team Governance'],
    defaultMode: 'Single-choice',
    desc: 'Secure governance voting for boards, unions, and organizations.',
  },
  {
    id: 'national',
    name: 'National Election',
    icon: <Landmark size={28} />,
    examples: ['Presidential Race', 'Parliamentary / Congressional', 'Ballot Measures'],
    defaultMode: 'Single-choice',
    desc: 'Verified, tamper-evident elections for nationwide and federal races.',
  },
];

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161', Republican: '#b31942', Libertarian: '#0066ff',
  Green: '#2e7a4a', Independent: '#6a4e18',
  Progressivists: '#1f6f8b', Inclusivists: '#9a6b1f', Pragmatists: '#4a5568', Innovators: '#b4551f',
};

export default function CivicPulseHome({
  onBeginVoting, onViewResults, onOpenAccount, onOpenConnect, onSignOut,
  onProfileUpdate, onOpenSettings, onOpenVerify, onOpenAdmin, onOpenProfile, profile, canSeeResults, onOpenLegal,
}: Props) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [tally, setTally] = useState<TallyRow[]>([]);
  const [totalVotes, setTotalVotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<OrgType | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadTally() {
    try {
      const data = await fetchLiveTally();
      setTally(data);
      setTotalVotes(data.reduce((sum, r) => sum + r.vote_count, 0));
    } catch { /* keep last known state */ }
    finally { setLoading(false); }
  }

  useEffect(() => {
    loadTally();
    const ch = supabase
      .channel('home-tally')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'anonymous_ballot_box' }, () => loadTally())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) { entry.target.classList.add('in-view'); observer.unobserve(entry.target); }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -60px 0px' },
    );
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(''); setAvatarUploading(true);
    try {
      const { error } = await uploadAvatar(file);
      if (error) setAvatarError(error); else onProfileUpdate();
    } catch { setAvatarError('Upload failed. Please try again.'); }
    finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const maxVotes = Math.max(1, ...tally.map(t => t.vote_count));
  const leading = tally[0];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Sticky header ─────────────────────────────────── */}
      <header className="sticky top-0 z-30 cp-glass border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-5 py-3 flex items-center justify-between">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-900 flex items-center justify-center flex-shrink-0">
              <Vote size={18} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-base text-primary-900 tracking-tight leading-none">CivicPulse</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Secure Election Platform</p>
            </div>
          </div>

          {/* Nav */}
          <nav className="hidden md:flex items-center gap-1">
            {[
              { label: 'Vote', icon: <Vote size={15} />, action: onBeginVoting },
              ...(canSeeResults ? [{ label: 'Results', icon: <TrendingUp size={15} />, action: onViewResults }] : []),
              { label: 'Verify', icon: <ShieldCheck size={15} />, action: onOpenVerify },
              ...(profile ? [{ label: 'Admin', icon: <BarChart3 size={15} />, action: onOpenAdmin }] : []),
              { label: 'Connect', icon: <UsersRound size={15} />, action: onOpenConnect },
            ].map(item => (
              <button key={item.label} onClick={item.action}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-primary-900 hover:bg-slate-100 transition-all">
                {item.icon} {item.label}
              </button>
            ))}
          </nav>

          {/* Account */}
          <div className="relative flex items-center gap-2">
            <button onClick={onBeginVoting}
              className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-900 text-white text-sm font-semibold hover:bg-primary-800 transition-all">
              <Vote size={15} /> Cast Ballot
            </button>
            <button
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="w-9 h-9 rounded-full flex items-center justify-center transition-all border border-slate-200 hover:border-slate-300 bg-white text-slate-600 hover:text-primary-700"
            >
              <SettingsIcon size={17} />
            </button>
            <button
              onClick={() => profile ? setAccountMenuOpen(o => !o) : onOpenAccount()}
              className="flex items-center gap-2 px-2 py-1.5 rounded-full transition-all border border-slate-200 hover:border-slate-300 bg-white"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={profile.nickname} className="w-8 h-8 rounded-full object-cover" />
              ) : (
                <span className="w-8 h-8 rounded-full flex items-center justify-center bg-primary-100">
                  <UserCircle size={18} className="text-primary-700" />
                </span>
              )}
              {profile ? (
                <span className="font-medium text-sm text-slate-700 max-w-[100px] truncate pr-1">{profile.nickname}</span>
              ) : (
                <span className="font-medium text-sm text-slate-600 pr-1">Sign in</span>
              )}
            </button>

            {accountMenuOpen && profile && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-xl z-50 menu-enter overflow-hidden">
                  {/* Identity header */}
                  <div className="p-4 border-b border-slate-100">
                    <div className="flex items-center gap-1.5 mb-3">
                      <ShieldCheck size={12} className="text-success-600" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-success-600">Verified Voter</span>
                    </div>
                    <button
                      onClick={() => { setAccountMenuOpen(false); onOpenProfile(profile); }}
                      className="w-full text-left flex items-center gap-3 group"
                    >
                      <div className="relative flex-shrink-0">
                        <div className="w-12 h-12 rounded-full overflow-hidden flex items-center justify-center bg-primary-100 border-2 border-slate-200">
                          {profile.avatar_url ? (
                            <img src={profile.avatar_url} alt={profile.nickname} className="w-full h-full object-cover" />
                          ) : (
                            <span className="font-bold text-sm text-primary-700">{profile.nickname.slice(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                          disabled={avatarUploading}
                          className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center shadow-sm"
                        >
                          {avatarUploading ? <Loader2 size={11} className="animate-spin text-primary-600" /> : <Camera size={12} className="text-primary-600" />}
                        </button>
                        <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 truncate group-hover:text-primary-700">{profile.nickname}</p>
                        <p className="text-xs text-slate-500 truncate">@{profile.username}</p>
                      </div>
                    </button>
                    {avatarError && <p className="text-xs text-error-600 mt-2">{avatarError}</p>}
                    {profile.has_voted && (
                      <p className="mt-3 flex items-center gap-1.5 text-xs text-success-600 font-medium">
                        <CheckCircle2 size={14} /> Ballot cast
                      </p>
                    )}
                  </div>
                  {/* Actions */}
                  {[
                    { label: 'Connect with People', icon: <UsersRound size={16} />, action: () => { setAccountMenuOpen(false); onOpenConnect(); } },
                    { label: 'My Profile', icon: <UserCircle size={16} />, action: () => { setAccountMenuOpen(false); onOpenProfile(profile); } },
                    { label: 'Settings', icon: <SettingsIcon size={16} />, action: () => { setAccountMenuOpen(false); onOpenSettings(); } },
                  ].map(item => (
                    <button key={item.label} onClick={item.action}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left text-sm text-slate-600 hover:bg-slate-50 border-b border-slate-50 transition-colors">
                      <span className="text-primary-600">{item.icon}</span>
                      <span className="font-medium flex-1">{item.label}</span>
                      <ChevronRight size={14} className="text-slate-300" />
                    </button>
                  ))}
                  <button onClick={() => setConfirmSignOut(true)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left text-sm text-error-600 hover:bg-error-50 transition-colors">
                    <LogOut size={16} /> <span className="font-medium flex-1">Sign Out</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto">
        {/* ── Hero ────────────────────────────────────────── */}
        <section className="relative overflow-hidden px-5 pt-16 pb-12 sm:pt-24 sm:pb-20">
          <div className="absolute inset-0 grid-bg opacity-60" />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-slate-50" />
          <div className="relative max-w-5xl mx-auto grid lg:grid-cols-2 gap-10 items-center text-center">
            <div>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary-50 border border-primary-100 mb-6">
              <Sparkles size={14} className="text-primary-600" />
              <span className="text-xs font-medium text-primary-700">Voting your community can trust</span>
            </div>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold text-primary-900 leading-[1.1] tracking-tight mb-5">
              Trustworthy elections.<br />
              <span className="text-accent-500">Built for your community.</span>
            </h1>
            <p className="text-lg text-slate-600 max-w-xl mx-auto mb-8 leading-relaxed">
              Run safe, private, verifiable elections for high schools, colleges, and organizations — with a paper-trail receipt for every voter.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button onClick={onBeginVoting}
                className="cp-btn-primary inline-flex items-center justify-center gap-2">
                <Vote size={18} /> Cast Your Ballot <ChevronRight size={16} />
              </button>
              {canSeeResults && (
                <button onClick={onViewResults}
                  className="cp-btn-secondary inline-flex items-center justify-center gap-2">
                  <TrendingUp size={16} /> View Live Results
                </button>
              )}
            </div>

            {/* Trust badges */}
            <div className="flex flex-wrap justify-center gap-4 mt-10">
              {[
                { icon: <Lock size={14} />, label: 'Private ballot' },
                { icon: <ShieldCheck size={14} />, label: 'One person, one vote' },
                { icon: <FileCheck2 size={14} />, label: 'Verifiable receipt' },
                { icon: <Fingerprint size={14} />, label: 'Quick sign-in' },
              ].map(badge => (
                <div key={badge.label} className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <span className="text-primary-500">{badge.icon}</span>
                  {badge.label}
                </div>
              ))}
            </div>
            </div>
            <BallotBox3D hasVoted={!!profile?.has_voted} />
          </div>
        </section>

        {/* ── Election Template Selector ──────────────────── */}
        <section className="px-5 py-14 reveal">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <p className="text-sm font-semibold text-accent-600 uppercase tracking-wider mb-2">Quick Start</p>
              <h2 className="text-3xl font-bold text-primary-900 mb-2">Choose your election type</h2>
              <p className="text-slate-500">Sensible defaults are applied automatically — you can customize everything later.</p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {TEMPLATES.map(tpl => {
                const isSelected = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`text-left rounded-2xl p-6 transition-all duration-200 border-2 ${
                      isSelected
                        ? 'border-accent-500 bg-accent-50 shadow-lg'
                        : 'border-slate-200 bg-white hover:border-slate-300 cp-card-lift'
                    }`}
                  >
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${
                      isSelected ? 'bg-accent-500 text-white' : 'bg-primary-50 text-primary-700'
                    }`}>
                      {tpl.icon}
                    </div>
                    <h3 className="font-bold text-lg text-primary-900 mb-1">{tpl.name}</h3>
                    <p className="text-sm text-slate-500 mb-3 leading-relaxed">{tpl.desc}</p>
                    <div className="space-y-1 mb-3">
                      {tpl.examples.map(ex => (
                        <div key={ex} className="flex items-center gap-1.5 text-xs text-slate-600">
                          <CheckCircle2 size={12} className="text-success-500" /> {ex}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 pt-3 border-t border-slate-100">
                      <Zap size={12} className="text-accent-500" />
                      <span className="text-xs font-medium text-slate-500">Default: {tpl.defaultMode}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedTemplate && (
              <div className="mt-6 rounded-2xl bg-primary-900 p-6 text-center" style={{ animation: 'fade-in-up 0.3s ease' }}>
                <p className="text-white font-medium mb-3">
                  {TEMPLATES.find(t => t.id === selectedTemplate)?.name} template selected. Ready to set up your election?
                </p>
                <button onClick={onOpenAdmin}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-primary-900 font-semibold hover:bg-slate-100 transition-all">
                  {profile ? <>Configure Election <ArrowRight size={16} /></> : <>Sign in to Configure <ArrowRight size={16} /></>}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* ── Live Tally — only visible to registered voters/admins ── */}
        {canSeeResults && (
        <section className="px-5 py-12 reveal">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-2 h-2 rounded-full bg-success-500 animate-pulse" />
              <p className="text-xs font-semibold text-success-600 uppercase tracking-wider">Live · Realtime count</p>
            </div>
            <h2 className="text-2xl font-bold text-primary-900 mb-1">Live Election Tally</h2>
            <p className="text-sm text-slate-500 mb-6">
              {loading ? 'Loading…' : `${totalVotes.toLocaleString()} ballots counted`}
            </p>

            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
                <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <TrendingUp size={16} className="text-accent-500" /> Official Tally
                </p>
                {leading && !loading && (
                  <p className="text-xs text-slate-500">Leading: <span className="font-semibold text-primary-900">{leading.candidate_name}</span></p>
                )}
              </div>
              <div className="p-5 space-y-4">
                {loading ? (
                  <p className="text-center py-6 text-sm text-slate-400">Loading live tally…</p>
                ) : tally.length === 0 ? (
                  <p className="text-center py-6 text-sm text-slate-400">No ballots cast yet. Be the first to vote.</p>
                ) : (
                  tally.map((row, i) => {
                    const pct = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                    const barWidth = (row.vote_count / maxVotes) * 100;
                    const color = PARTY_COLORS[row.party] ?? '#0066ff';
                    const isLeading = i === 0;
                    return (
                      <div key={row.candidate_id}>
                        <div className="flex items-start justify-between mb-1.5 gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isLeading && (
                              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-accent-50 text-accent-600 flex-shrink-0">Lead</span>
                            )}
                            <span className="text-sm font-semibold text-slate-800 truncate">{row.candidate_name}</span>
                            <span className="text-xs text-slate-400 hidden sm:inline">{row.party}</span>
                          </div>
                          <span className="text-sm font-mono text-slate-600 flex-shrink-0 tabular-nums">
                            {row.vote_count.toLocaleString()} · {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-700 ease-out"
                            style={{ width: `${Math.max(barWidth, 3)}%`, background: `linear-gradient(90deg, ${color}aa 0%, ${color} 100%)` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </section>
        )}

        {/* ── How It Works — 3-Step Flow ──────────────────── */}
        <section className="px-5 py-14 reveal bg-white border-y border-slate-200">
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-10">
              <p className="text-sm font-semibold text-accent-600 uppercase tracking-wider mb-2">Voting Process</p>
              <h2 className="text-3xl font-bold text-primary-900 mb-2">Three simple steps</h2>
              <p className="text-slate-500">From verification to cryptographic receipt in under two minutes.</p>
            </div>
            <div className="grid sm:grid-cols-3 gap-6">
              {[
                { icon: <KeyRound size={24} />, step: '1', title: 'Verify Eligibility', desc: 'Confirm your identity with your .edu email or organization access code.' },
                { icon: <Vote size={24} />, step: '2', title: 'Cast Ballot', desc: 'Review candidates, make your selection, and confirm before submission.' },
                { icon: <ShieldCheck size={24} />, step: '3', title: 'Cryptographic Receipt', desc: 'Get a verifiable receipt with your ballot hash — prove your vote was counted.' },
              ].map(item => (
                <div key={item.step} className="relative">
                  <div className="w-14 h-14 rounded-2xl bg-accent-50 flex items-center justify-center text-accent-600 mb-4">
                    {item.icon}
                  </div>
                  <div className="absolute top-0 right-0 text-5xl font-extrabold text-slate-100 leading-none">{item.step}</div>
                  <h3 className="font-bold text-lg text-primary-900 mb-1">{item.title}</h3>
                  <p className="text-sm text-slate-500 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Features grid ───────────────────────────────── */}
        <section className="px-5 py-14 reveal">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="text-3xl font-bold text-primary-900 mb-2">Voting that just works</h2>
              <p className="text-slate-500">Simple for voters, tamper-proof for organizers.</p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { icon: <Lock size={20} />, title: 'Private by default', desc: 'Your choice stays yours. No one can connect your name to your ballot.' },
                { icon: <ShieldCheck size={20} />, title: 'One person, one vote', desc: 'Only eligible voters can vote, and no one can vote twice.' },
                { icon: <FileCheck2 size={20} />, title: 'Receipt you can check', desc: 'Every voter gets a code to confirm their ballot was counted.' },
                { icon: <Users size={20} />, title: 'Open to your community', desc: 'Eligibility is checked automatically against the election roster.' },
                { icon: <Fingerprint size={20} />, title: 'Fast sign-in', desc: 'Optional fingerprint or Face ID sign-in on your own device.' },
                { icon: <Clock size={20} />, title: 'Live turnout', desc: 'Watch participation grow in real time while polls are open.' },
              ].map(item => (
                <div key={item.title} className="rounded-2xl bg-white border border-slate-200 p-5 cp-card-lift">
                  <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600 mb-3">
                    {item.icon}
                  </div>
                  <h3 className="font-semibold text-primary-900 mb-1">{item.title}</h3>
                  <p className="text-sm text-slate-500 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Footer CTA ─────────────────────────────────── */}
        <section className="px-5 py-16 text-center reveal">
          <div className="max-w-md mx-auto">
            <h2 className="text-3xl font-bold text-primary-900 mb-3">Your vote is your voice</h2>
            <p className="text-slate-600 mb-8">Join your community in the most important decision of the year. Every vote counts. Every voice matters.</p>
            <button onClick={onBeginVoting}
              className="cp-btn-accent inline-flex items-center gap-2">
              <Vote size={18} /> Begin Voting <ChevronRight size={16} />
            </button>
          </div>
        </section>

        <footer className="px-5 py-8 border-t border-slate-200">
          <div className="max-w-6xl mx-auto flex flex-col gap-4">
            <ComplianceNotice compact />
            <SiteFooter onOpen={onOpenLegal} />
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-primary-900 flex items-center justify-center">
                  <Vote size={14} className="text-white" />
                </div>
                <span className="font-bold text-sm text-primary-900">CivicPulse</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Lock size={12} /> Private and verifiable
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Sign-out modal */}
      {confirmSignOut && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4 bg-black/40 backdrop-blur-sm"
          onClick={() => !signingOut && setConfirmSignOut(false)}>
          <div onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white shadow-xl p-6 text-center" style={{ animation: 'fade-in-up 0.2s ease' }}>
            <div className="w-12 h-12 rounded-full bg-error-50 flex items-center justify-center mx-auto mb-4">
              <LogOut size={22} className="text-error-500" />
            </div>
            <h3 className="font-bold text-lg text-primary-900 mb-2">Sign out?</h3>
            <p className="text-sm text-slate-500 mb-6">You will need to sign back in to vote, connect, and chat. Your ballot remains sealed.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmSignOut(false)} disabled={signingOut}
                className="cp-btn-secondary flex-1">Cancel</button>
              <button onClick={async () => { setSigningOut(true); await new Promise(r => setTimeout(r, 200)); setSigningOut(false); setConfirmSignOut(false); setAccountMenuOpen(false); onSignOut(); }}
                disabled={signingOut}
                className="flex-1 py-3 rounded-xl bg-error-500 text-primary-900 font-semibold text-sm hover:bg-error-600 transition-all flex items-center justify-center gap-2 disabled:opacity-50">
                {signingOut ? <Loader2 size={14} className="animate-spin" /> : <><LogOut size={14} /> Sign out</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
