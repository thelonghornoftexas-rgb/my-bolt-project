import { useEffect, useState, useRef, useCallback } from 'react';
import { ChevronRight, TrendingUp, Vote, Landmark, Users, Star, Quote, UserCircle, LogOut, UsersRound, Camera, Loader2, BookOpen, UserPlus, ShieldCheck, MessageSquare, BarChart3, Lock, HelpCircle, Fingerprint, Settings as SettingsIcon, Database } from 'lucide-react';
import { PatrioticBackdrop, TricolorStripe, EagleSeal, WavingFlag } from '@/components/Patriotic';
import { fetchLiveTally, uploadAvatar, supabase, type TallyRow, type Profile } from '@/lib/supabase';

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
  onOpenSqlEditor: () => void;
  profile: Profile | null;
}

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161',
  Republican: '#b31942',
  Libertarian: '#c9a84c',
  Green: '#2e7a4a',
  Independent: '#6a4e18',
};

// Portraits from public/assets/images
const FIGURES = [
  {
    name: 'George Washington',
    role: '1st President of the United States',
    party: 'Unaffiliated',
    years: '1789–1797',
    quote: 'The basis of our political systems is the right of the people to make and to alter their constitutions of government.',
    img: '/assets/images/WhatsApp_Image_2026-07-29_at_12.32.08_PM_(2).jpeg',
  },
  {
    name: 'Thomas Jefferson',
    role: '3rd President · Author of the Declaration',
    party: 'Democratic-Republican',
    years: '1801–1809',
    quote: 'We hold these truths to be self-evident, that all men are created equal, endowed with certain unalienable Rights.',
    img: '/assets/images/WhatsApp_Image_2026-07-29_at_12.32.08_PM.jpeg',
  },
  {
    name: 'John Adams',
    role: '2nd President · Founding Father',
    party: 'Federalist',
    years: '1797–1801',
    quote: 'Liberty cannot be preserved without a general knowledge among the people.',
    img: '/assets/images/WhatsApp_Image_2026-07-29_at_12.32.08_PM_(1).jpeg',
  },
  {
    name: 'Abraham Lincoln',
    role: '16th President · The Great Emancipator',
    party: 'Republican',
    years: '1861–1865',
    quote: 'Government of the people, by the people, for the people, shall not perish from the Earth.',
    img: 'https://images.pexels.com/photos/14210476/pexels-photo-14210476.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
  },
];

const PARTIES = [
  {
    name: 'Democratic Party',
    founded: 1828,
    color: '#0a3161',
    symbol: '🫏',
    ideology: 'Social liberalism, progressive reform, workers\' rights',
    description: 'The oldest active political party in the world, founded on ideals of expanded suffrage and Jacksonian democracy.',
  },
  {
    name: 'Republican Party',
    founded: 1854,
    color: '#b31942',
    symbol: '🐘',
    ideology: 'Conservatism, free markets, individual liberty',
    description: 'Founded to oppose slavery\'s expansion, it became the party of Lincoln and the Union during the Civil War.',
  },
  {
    name: 'Libertarian Party',
    founded: 1971,
    color: '#c9a84c',
    symbol: '🦔',
    ideology: 'Minimal government, civil liberty, free markets',
    description: 'America\'s third-largest party advocates for maximum individual freedom and a non-interventionist foreign policy.',
  },
  {
    name: 'Green Party',
    founded: 1984,
    color: '#2e7a4a',
    symbol: '🌻',
    ideology: 'Environmentalism, social justice, grassroots democracy',
    description: 'Built on the four pillars of ecological wisdom, social justice, grassroots democracy, and non-violence.',
  },
];

export default function PatrioticHome({ onBeginVoting, onViewResults, onOpenAccount, onOpenConnect, onSignOut, onProfileUpdate, onOpenSettings, onOpenVerify, onOpenAdmin, onOpenSqlEditor, onOpenProfile, profile }: Props & { onOpenProfile: (p: Profile) => void }) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [tally, setTally] = useState<TallyRow[]>([]);
  const [totalVotes, setTotalVotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeFigure, setActiveFigure] = useState(0);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadTally() {
    try {
      const data = await fetchLiveTally();
      setTally(data);
      setTotalVotes(data.reduce((sum, r) => sum + r.vote_count, 0));
    } catch {
      /* keep last known state */
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTally();
    const ch = supabase
      .channel('home-tally')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'anonymous_ballot_box' },
        () => loadTally(),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  useEffect(() => {
    const rotator = setInterval(() => {
      setActiveFigure(i => (i + 1) % FIGURES.length);
    }, 6000);
    return () => clearInterval(rotator);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -60px 0px' },
    );
    const reveals = document.querySelectorAll('.reveal');
    reveals.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError('');
    setAvatarUploading(true);
    try {
      const { error } = await uploadAvatar(file);
      if (error) { setAvatarError(error); }
      else { onProfileUpdate(); }
    } catch {
      setAvatarError('Upload failed. Please try again.');
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const maxVotes = Math.max(1, ...tally.map(t => t.vote_count));
  const leading = tally[0];

  return (
    <div className="fixed inset-0 overflow-y-auto">
      <PatrioticBackdrop stars={60} />

      <div className="relative z-10">

        {/* ── Sticky header ─────────────────────────────────── */}
        <header
          className="w-full px-5 py-3 flex items-center justify-between sticky top-0 z-30"
          style={{
            background: 'rgba(0,0,0,0.92)',
            backdropFilter: 'blur(14px)',
            borderBottom: '1px solid rgba(201,168,76,0.2)',
          }}
        >
          <div className="flex items-center gap-3">
            <EagleSeal size={32} />
            <div>
              <p className="font-cinzel font-bold text-sm tracking-wider" style={{ color: '#c9a84c' }}>CIVICPULSE</p>
              <p className="text-[9px] tracking-[0.18em]" style={{ color: 'rgba(255,255,255,0.4)' }}>STUDENT ELECTION TERMINAL · HS</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Connect with People */}
            <button
              onClick={onOpenConnect}
              className="flex items-center gap-2 px-5 py-2.5 rounded font-cinzel text-xs tracking-widest font-semibold transition-all duration-300 relative overflow-hidden"
              style={{
                color: '#ffffff',
                border: '1px solid rgba(179,25,66,0.5)',
                background: 'linear-gradient(135deg, #8a1233 0%, #b31942 45%, #8a1233 100%)',
                boxShadow: '0 2px 12px rgba(179,25,66,0.35)',
              }}
              onMouseEnter={e => { e.currentTarget.style.filter = 'brightness(1.15)'; e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 4px 20px rgba(179,25,66,0.45)'; }}
              onMouseLeave={e => { e.currentTarget.style.filter = 'brightness(1)'; e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 2px 12px rgba(179,25,66,0.35)'; }}
            >
              <span className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(110deg, transparent 30%, rgba(255,255,255,0.25) 50%, transparent 70%)', backgroundSize: '200% 100%', animation: 'btn-shine 3s ease-in-out infinite' }} />
              <UsersRound size={16} /> <span className="hidden sm:inline relative">CONNECT</span>
            </button>

            {/* Account tab */}
            <div className="relative">
              <button
                onClick={() => profile ? setAccountMenuOpen(o => !o) : onOpenAccount()}
                className="flex items-center gap-2 px-3 py-2 rounded-full transition-all duration-200"
                style={{
                  color: profile ? '#c9a84c' : 'rgba(255,255,255,0.7)',
                  border: `1px solid ${profile ? 'rgba(201,168,76,0.35)' : 'rgba(255,255,255,0.12)'}`,
                  background: profile ? 'rgba(201,168,76,0.08)' : 'rgba(255,255,255,0.03)',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(201,168,76,0.6)'; e.currentTarget.style.boxShadow = '0 0 12px rgba(201,168,76,0.25)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = profile ? 'rgba(201,168,76,0.35)' : 'rgba(255,255,255,0.12)'; e.currentTarget.style.boxShadow = 'none'; }}
              >
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.nickname}
                    className="w-8 h-8 rounded-full object-cover"
                    style={{ border: '1.5px solid rgba(201,168,76,0.5)' }} />
                ) : (
                  <span className="w-8 h-8 rounded-full flex items-center justify-center"
                    style={{ border: '1.5px solid rgba(201,168,76,0.4)', background: 'rgba(201,168,76,0.1)' }}>
                    <UserCircle size={18} />
                  </span>
                )}
                {profile ? (
                  <span className="font-cinzel text-xs tracking-wide font-semibold max-w-[100px] truncate pr-1">{profile.nickname}</span>
                ) : (
                  <span className="font-cinzel text-xs tracking-widest font-semibold pr-1">CREATE ACCOUNT</span>
                )}
              </button>

              {accountMenuOpen && profile && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                  <div
                    className="absolute right-0 top-full mt-2 w-72 overflow-hidden z-50"
                    style={{
                      background: 'rgba(6,6,8,0.96)',
                      backdropFilter: 'blur(14px)',
                      border: '1px solid rgba(201,168,76,0.25)',
                      boxShadow: '0 8px 32px rgba(0,0,0,0.8), 0 0 24px rgba(201,168,76,0.08)',
                      animation: 'fade-in-up 0.2s ease',
                      fontFamily: "'Inter', sans-serif",
                    }}
                  >
                    {/* Tricolor accent line */}
                    <div className="flex h-0.5">
                      <div className="flex-1" style={{ background: '#b31942' }} />
                      <div className="flex-1" style={{ background: '#fff8e7' }} />
                      <div className="flex-1" style={{ background: '#0a3161' }} />
                    </div>

                    {/* Identity header */}
                    <div className="p-4" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
                      <div className="flex items-center gap-1.5 mb-3">
                        <ShieldCheck size={10} style={{ color: '#c9a84c' }} />
                        <span className="text-[9px] font-bold uppercase tracking-[0.25em]" style={{ color: '#c9a84c', fontFamily: "'Cinzel', serif" }}>
                          STUDENT IDENTITY
                        </span>
                      </div>
                      <div
                        onClick={() => { setAccountMenuOpen(false); if (profile) onOpenProfile(profile); }}
                        className="w-full text-left transition-opacity hover:opacity-80 cursor-pointer"
                        title="View profile"
                      >
                        <div className="flex items-center gap-3">
                          {/* Profile picture with upload */}
                          <div className="relative flex-shrink-0">
                            <div className="w-12 h-12 overflow-hidden flex items-center justify-center rounded-full"
                              style={{ border: '2px solid rgba(201,168,76,0.35)', background: 'rgba(201,168,76,0.08)' }}>
                              {profile.avatar_url ? (
                                <img src={profile.avatar_url} alt={profile.nickname} className="w-full h-full object-cover" />
                              ) : (
                                <span className="font-bold text-sm" style={{ color: '#c9a84c', fontFamily: "'Cinzel', serif" }}>
                                  {profile.nickname.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                              disabled={avatarUploading}
                              className="absolute -bottom-1 -right-1 w-6 h-6 flex items-center justify-center transition-all disabled:opacity-50 rounded-full"
                              style={{ background: 'rgba(6,6,8,0.96)', border: '1px solid rgba(201,168,76,0.4)' }}
                              title="Upload profile picture"
                            >
                              {avatarUploading ? <Loader2 size={11} className="animate-spin" style={{ color: '#c9a84c' }} /> : <Camera size={12} style={{ color: '#c9a84c' }} />}
                            </button>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarChange}
                              className="hidden"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm truncate" style={{ color: '#fff8e7', fontFamily: "'Playfair Display', serif" }}>{profile.nickname}</p>
                            <p className="text-[10px] mt-0.5 truncate" style={{ color: 'rgba(255,255,255,0.45)' }}>@{profile.username}</p>
                          </div>
                        </div>
                        {avatarError && <p className="text-[10px] mt-2" style={{ color: '#f87171' }}>{avatarError}</p>}

                        {/* Metadata tags */}
                        <div className="flex items-center gap-1.5 mt-3 flex-wrap">
                          {profile.clearance_level && (
                            <span className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                              style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.25)', color: '#c9a84c' }}>
                              <Lock size={8} /> {profile.clearance_level}
                            </span>
                          )}
                          {profile.party_affiliation && (
                            <span className="text-[8px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                              style={{ background: 'rgba(179,25,66,0.1)', border: '1px solid rgba(179,25,66,0.25)', color: '#e8a0b8' }}>
                              {profile.party_affiliation}
                            </span>
                          )}
                          {profile.key_fingerprint && (
                            <span className="flex items-center gap-1 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full"
                              style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.2)', color: '#2ecc71' }}>
                              <Fingerprint size={8} /> E2EE
                            </span>
                          )}
                        </div>

                        {profile.has_voted && (
                          <p className="mt-2.5 text-[9px] uppercase tracking-wider flex items-center gap-1.5" style={{ color: '#2ecc71' }}>
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#2ecc71', animation: 'cc-pulse-dot 2s infinite' }} />
                            <Vote size={10} /> BALLOT CAST
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action items */}
                    <button
                      onClick={() => { setAccountMenuOpen(false); onOpenConnect(); }}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left transition-all duration-200 group"
                      style={{ color: 'rgba(255,255,255,0.7)', borderBottom: '1px solid rgba(201,168,76,0.08)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(201,168,76,0.06)'; e.currentTarget.style.paddingLeft = '20px'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.paddingLeft = '16px'; }}
                    >
                      <UsersRound size={15} style={{ color: '#c9a84c' }} />
                      <span className="text-[11px] font-bold uppercase tracking-wider flex-1" style={{ fontFamily: "'Cinzel', serif" }}>CONNECT WITH PEOPLE</span>
                      <ChevronRight size={13} style={{ color: 'rgba(201,168,76,0.3)', opacity: 0, transition: 'opacity 0.2s' }} className="group-hover:opacity-100" />
                    </button>
                    <button
                      onClick={() => { setAccountMenuOpen(false); if (profile) onOpenProfile(profile); }}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left transition-all duration-200 group"
                      style={{ color: 'rgba(255,255,255,0.7)', borderBottom: '1px solid rgba(201,168,76,0.08)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(201,168,76,0.06)'; e.currentTarget.style.paddingLeft = '20px'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.paddingLeft = '16px'; }}
                    >
                      <UserCircle size={15} style={{ color: '#c9a84c' }} />
                      <span className="text-[11px] font-bold uppercase tracking-wider flex-1" style={{ fontFamily: "'Cinzel', serif" }}>MY PROFILE</span>
                      <ChevronRight size={13} style={{ color: 'rgba(201,168,76,0.3)', opacity: 0, transition: 'opacity 0.2s' }} className="group-hover:opacity-100" />
                    </button>
                    <button
                      onClick={() => { setAccountMenuOpen(false); onOpenSettings(); }}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left transition-all duration-200 group"
                      style={{ color: 'rgba(255,255,255,0.7)', borderBottom: '1px solid rgba(201,168,76,0.08)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(201,168,76,0.06)'; e.currentTarget.style.paddingLeft = '20px'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.paddingLeft = '16px'; }}
                    >
                      <SettingsIcon size={15} style={{ color: '#c9a84c' }} />
                      <span className="text-[11px] font-bold uppercase tracking-wider flex-1" style={{ fontFamily: "'Cinzel', serif" }}>SETTINGS</span>
                      <ChevronRight size={13} style={{ color: 'rgba(201,168,76,0.3)', opacity: 0, transition: 'opacity 0.2s' }} className="group-hover:opacity-100" />
                    </button>
                    <button
                      onClick={() => setConfirmSignOut(true)}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left transition-all duration-200 group"
                      style={{ color: '#f87171' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(248,113,113,0.08)'; e.currentTarget.style.paddingLeft = '20px'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.paddingLeft = '16px'; }}
                    >
                      <LogOut size={15} />
                      <span className="text-[11px] font-bold uppercase tracking-wider flex-1" style={{ fontFamily: "'Cinzel', serif" }}>SIGN OUT</span>
                      <ChevronRight size={13} style={{ color: 'rgba(248,113,113,0.3)', opacity: 0, transition: 'opacity 0.2s' }} className="group-hover:opacity-100" />
                    </button>
                  </div>
                </>
              )}
            </div>

            <WavingFlag width={40} />
          </div>
        </header>

        {/* ── Hero: Capitol background + big headline ────────── */}
        <section className="relative overflow-hidden" style={{ minHeight: '540px' }}>
          {/* Capitol background image */}
          <img
            src="https://images.pexels.com/photos/9539114/pexels-photo-9539114.jpeg?auto=compress&cs=tinysrgb&h=650&w=940"
            alt="US Capitol building with American flag"
            className="absolute inset-0 w-full h-full object-cover"
            style={{ opacity: 0.35 }}
          />
          {/* Dark gradient overlay */}
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.75) 60%, rgba(0,0,0,1) 100%)',
          }} />

          <div className="relative z-10 flex flex-col items-center text-center px-6 pt-16 pb-16">
            <EagleSeal size={80} className="mb-5" />
            <p className="font-cinzel text-[11px] tracking-[0.4em] mb-4" style={{ color: 'rgba(201,168,76,0.9)' }}>
              STUDENT COUNCIL ELECTION AUTHORITY
            </p>
            <h1
              className="font-playfair font-black mb-4"
              style={{
                fontSize: 'clamp(2.8rem, 8vw, 5.5rem)',
                lineHeight: 1.08,
                color: 'white',
                textShadow: '0 4px 40px rgba(0,0,0,0.6)',
                animation: 'hero-title-glow 4s ease-in-out infinite',
              }}
            >
              Of the People.<br />
              <span style={{ color: '#b31942' }}>By the People.</span><br />
              For the People.
            </h1>
            <p className="font-cinzel text-sm tracking-[0.22em] mb-2" style={{ color: '#e8d9b0' }}>
              E Pluribus Unum · Land of the Free · Since 1776
            </p>
            <p className="text-sm max-w-lg mt-3 mb-8" style={{ color: 'rgba(255,255,255,0.55)' }}>
              Exercise your right as a student. Cast a secure, anonymous, verifiable ballot in the Student Council Election.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
              <button onClick={onBeginVoting} className="btn-primary flex items-center justify-center gap-2">
                <Vote size={14} /> CAST YOUR BALLOT <ChevronRight size={13} />
              </button>
              <button onClick={onViewResults} className="btn-secondary flex items-center justify-center gap-2">
                <TrendingUp size={13} /> LIVE RESULTS
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm mt-3">
              <button onClick={onOpenVerify} className="btn-secondary flex items-center justify-center gap-2" style={{ fontSize: '11px' }}>
                <ShieldCheck size={12} /> VERIFY YOUR VOTE
              </button>
              <button onClick={onOpenAdmin} className="btn-secondary flex items-center justify-center gap-2" style={{ fontSize: '11px' }}>
                <BarChart3 size={12} /> ADMIN DASHBOARD
              </button>
              <button onClick={onOpenSqlEditor} className="btn-secondary flex items-center justify-center gap-2" style={{ fontSize: '11px' }}>
                <Database size={12} /> SQL EDITOR
              </button>
            </div>
          </div>
        </section>

        <TricolorStripe />

        {/* ── Live Tally ────────────────────────────────────── */}
        <section className="px-5 py-12 reveal">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#2ecc71' }} />
              <p className="font-cinzel text-[10px] tracking-[0.3em]" style={{ color: 'rgba(201,168,76,0.85)' }}>
                LIVE POLLING DATA · REALTIME BALLOT COUNT
              </p>
            </div>
            <h2 className="font-playfair font-black text-3xl mb-1" style={{ color: 'white' }}>
              Student Council Election Tally
            </h2>
            <p className="text-sm mb-6" style={{ color: 'rgba(255,255,255,0.5)' }}>
              {loading ? 'Loading…' : `${totalVotes.toLocaleString()} ballots counted · Precinct 14`}
            </p>

            <div className="us-panel overflow-hidden">
              <div className="px-4 sm:px-6 py-4 flex items-center justify-between"
                style={{ borderBottom: '1px solid rgba(201,168,76,0.15)' }}>
                <p className="font-cinzel text-xs tracking-widest flex items-center gap-2" style={{ color: 'rgba(201,168,76,0.85)' }}>
                  <TrendingUp size={13} /> OFFICIAL TALLY
                </p>
                {leading && !loading && (
                  <p className="font-mono text-[10px]" style={{ color: 'rgba(255,255,255,0.5)' }}>
                    LEADING: <span style={{ color: '#c9a84c' }}>{leading.candidate_name}</span>
                  </p>
                )}
              </div>
              <div className="p-4 sm:p-6 space-y-5">
                {loading ? (
                  <p className="text-center py-6 text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>Loading live tally…</p>
                ) : tally.length === 0 ? (
                  <p className="text-center py-6 text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>No ballots cast yet. Be first to vote.</p>
                ) : tally.map((row, i) => {
                  const pct = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                  const barWidth = (row.vote_count / maxVotes) * 100;
                  const color = PARTY_COLORS[row.party] ?? '#c9a84c';
                  const isLeading = i === 0;
                  return (
                    <div key={row.candidate_id}>
                      <div className="flex items-start justify-between mb-1.5 gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isLeading && (
                            <span className="font-cinzel text-[8px] font-bold tracking-widest px-1.5 py-0.5 rounded flex-shrink-0"
                              style={{ background: 'rgba(201,168,76,0.2)', color: '#c9a84c' }}>
                              LEAD
                            </span>
                          )}
                          <span className="font-cinzel text-sm font-semibold truncate" style={{ color: 'white' }}>
                            {row.candidate_name}
                          </span>
                          <span className="font-mono text-[10px] hidden sm:inline flex-shrink-0" style={{ color: 'rgba(255,255,255,0.4)' }}>
                            {row.party}
                          </span>
                        </div>
                        <span className="font-mono text-xs tabular-nums flex-shrink-0" style={{ color: 'rgba(255,255,255,0.65)' }}>
                          {row.vote_count.toLocaleString()} · {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-8 rounded overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                        <div
                          className="h-full rounded transition-all duration-700 ease-out flex items-center pl-3"
                          style={{
                            width: `${Math.max(barWidth, 4)}%`,
                            background: `linear-gradient(90deg, ${color}bb 0%, ${color} 100%)`,
                            boxShadow: isLeading ? `0 0 18px ${color}55` : 'none',
                          }}
                        >
                          {barWidth > 14 && (
                            <span className="font-cinzel text-[8px] tracking-widest text-white/70">
                              {row.party.toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ── Historical Figures Gallery ────────────────────── */}
        <section className="px-5 py-14 reveal" style={{ background: 'rgba(6,6,8,0.6)' }}>
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <p className="font-cinzel text-[10px] tracking-[0.35em] mb-2" style={{ color: 'rgba(201,168,76,0.85)' }}>
                ON THE SHOULDERS OF GIANTS
              </p>
              <h2 className="font-playfair font-black text-3xl sm:text-4xl" style={{ color: 'white' }}>
                Student Voices
              </h2>
            </div>

            {/* Portrait gallery row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
              {FIGURES.map((fig, i) => (
                <button
                  key={fig.name}
                  onClick={() => setActiveFigure(i)}
                  className="group relative overflow-hidden rounded"
                  style={{
                    aspectRatio: '3/4',
                    border: activeFigure === i
                      ? '2px solid #c9a84c'
                      : '2px solid rgba(201,168,76,0.15)',
                    boxShadow: activeFigure === i ? '0 0 24px rgba(201,168,76,0.35)' : 'none',
                    transition: 'all 0.3s ease',
                    cursor: 'pointer',
                    background: 'none',
                    padding: 0,
                  }}
                >
                  <img
                    src={fig.img}
                    alt={fig.name}
                    className="w-full h-full object-cover"
                    style={{
                      filter: activeFigure === i ? 'none' : 'grayscale(40%) brightness(0.75)',
                      transition: 'filter 0.3s ease',
                    }}
                  />
                  {/* Gradient overlay on portrait */}
                  <div className="absolute inset-0" style={{
                    background: 'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.2) 50%, transparent 100%)',
                  }} />
                  {/* Active shimmer ring */}
                  {activeFigure === i && (
                    <div className="absolute inset-0 rounded" style={{
                      boxShadow: 'inset 0 0 0 2px rgba(201,168,76,0.6)',
                    }} />
                  )}
                  <div className="absolute bottom-0 left-0 right-0 p-2 text-left">
                    <p className="font-cinzel font-bold text-[10px] leading-tight" style={{ color: activeFigure === i ? '#c9a84c' : 'white' }}>
                      {fig.name}
                    </p>
                    <p className="font-mono text-[8px] mt-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {fig.years}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Quote spotlight */}
            <div className="us-panel p-7 relative overflow-hidden">
              <Quote size={50} className="absolute top-4 right-4" style={{ color: 'rgba(201,168,76,0.08)' }} />
              <div key={activeFigure} style={{ animation: 'fade-in-up 0.45s ease both' }}>
                <p className="font-playfair text-lg sm:text-xl italic leading-relaxed mb-5"
                  style={{ color: 'rgba(255,255,255,0.88)' }}>
                  "{FIGURES[activeFigure].quote}"
                </p>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded overflow-hidden flex-shrink-0"
                    style={{ border: '1.5px solid rgba(201,168,76,0.4)' }}>
                    <img src={FIGURES[activeFigure].img} alt={FIGURES[activeFigure].name}
                      className="w-full h-full object-cover object-top" />
                  </div>
                  <div>
                    <p className="font-cinzel font-semibold text-sm" style={{ color: '#c9a84c' }}>
                      {FIGURES[activeFigure].name}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {FIGURES[activeFigure].role} · {FIGURES[activeFigure].years} · {FIGURES[activeFigure].party}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Mount Rushmore banner ─────────────────────────── */}
        <div className="relative h-48 sm:h-64 overflow-hidden">
          <img
            src="https://images.pexels.com/photos/5851949/pexels-photo-5851949.jpeg?auto=compress&cs=tinysrgb&h=650&w=940"
            alt="Mount Rushmore"
            className="w-full h-full object-cover"
            style={{ objectPosition: 'center 40%', opacity: 0.7 }}
          />
          <div className="absolute inset-0 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.6)' }}>
            <div className="text-center">
              <p className="font-cinzel font-black text-xl sm:text-3xl tracking-widest" style={{ color: 'white' }}>
                ONE NATION UNDER GOD
              </p>
              <p className="font-cinzel text-[11px] tracking-[0.3em] mt-2" style={{ color: 'rgba(201,168,76,0.85)' }}>
                UNITED · EVERY VOICE COUNTS · TOGETHER WE DECIDE
              </p>
            </div>
          </div>
        </div>

        {/* ── Political Parties ─────────────────────────────── */}
        <section className="px-5 py-14 reveal">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <p className="font-cinzel text-[10px] tracking-[0.35em] mb-2" style={{ color: 'rgba(201,168,76,0.85)' }}>
                THE AMERICAN POLITICAL TRADITION
              </p>
              <h2 className="font-playfair font-black text-3xl sm:text-4xl" style={{ color: 'white' }}>
                Parties on the Ballot
              </h2>
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              {PARTIES.map(p => (
                <div
                  key={p.name}
                  className="us-panel p-6 flex gap-4"
                  style={{ transition: 'transform 0.2s' }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)')}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.transform = 'none')}
                >
                  {/* Color swatch / symbol */}
                  <div className="flex-shrink-0 w-14 h-14 rounded flex items-center justify-center text-2xl"
                    style={{ background: `${p.color}22`, border: `2px solid ${p.color}55` }}>
                    {p.symbol}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: p.color }} />
                      <p className="font-cinzel font-semibold text-sm" style={{ color: 'white' }}>{p.name}</p>
                    </div>
                    <p className="font-mono text-[10px] mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
                      Est. {p.founded}
                    </p>
                    <p className="text-xs mb-2" style={{ color: 'rgba(255,255,255,0.55)' }}>{p.ideology}</p>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.4)' }}>{p.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Civic Pillars ─────────────────────────────────── */}
        <section className="px-5 py-12 reveal" style={{ background: 'rgba(6,6,8,0.6)' }}>
          <div className="max-w-3xl mx-auto grid sm:grid-cols-3 gap-4">
            {[
              { icon: <Landmark size={20} />, title: 'Constitutional Right', text: 'The 15th Amendment guarantees the right to vote shall not be denied or abridged.' },
              { icon: <Vote size={20} />, title: 'Secret Ballot', text: 'Your vote is anonymous and permanently sealed — no vote can ever be traced to a voter.' },
              { icon: <Users size={20} />, title: 'One Voice, One Vote', text: 'Every eligible citizen gets exactly one vote. Equal under law, equal at the ballot.' },
            ].map(item => (
              <div key={item.title} className="us-panel p-6 text-center">
                <div className="w-11 h-11 rounded-full mx-auto mb-3 flex items-center justify-center"
                  style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.3)', color: '#c9a84c' }}>
                  {item.icon}
                </div>
                <p className="font-cinzel font-semibold text-sm mb-2" style={{ color: 'white' }}>{item.title}</p>
                <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.52)' }}>{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        <TricolorStripe />

        {/* ── How to Use the App ─────────────────────────────── */}
        <section className="px-5 py-14 reveal" style={{ background: 'rgba(6,6,8,0.6)' }}>
          <div className="max-w-3xl mx-auto">
            <div className="text-center mb-10">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full mb-3" style={{ background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)' }}>
                <BookOpen size={22} style={{ color: '#c9a84c' }} />
              </div>
              <h2 className="font-cinzel text-2xl md:text-3xl font-bold" style={{ color: 'white' }}>How to Use CivicPulse</h2>
              <p className="text-sm mt-2 max-w-xl mx-auto" style={{ color: 'rgba(255,255,255,0.55)' }}>
                A quick walkthrough of everything you can do on this platform — from creating your account to casting your vote and connecting with fellow citizens.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { icon: <UserPlus size={18} />, step: '01', title: 'Create Your Account', desc: 'Tap "Create Account" in the top bar. Choose a unique username and password, then set your nickname and party affiliation to personalize your profile.' },
                { icon: <Vote size={18} />, step: '02', title: 'Cast Your Vote', desc: 'Press "Begin Voting" to enter the secure ballot. Browse candidate cards, select your choice, and submit. You\'ll see a confirmation once your ballot is sealed.' },
                { icon: <BarChart3 size={18} />, step: '03', title: 'View Live Results', desc: 'Tap "Live Results" to watch the national tally update in real time. Vote counts refresh automatically as ballots are submitted across the country.' },
                { icon: <UsersRound size={18} />, step: '04', title: 'Connect with Citizens', desc: 'Tap "Connect" to browse the citizen directory. Search by name, filter by party, and send a connection request to start a conversation.' },
                { icon: <MessageSquare size={18} />, step: '05', title: 'Chat in Real Time', desc: 'Once connected, open a chat to exchange messages instantly. Tap the person\'s avatar or name at the top to view their full profile — just like your favorite messaging app.' },
                { icon: <ShieldCheck size={18} />, step: '06', title: 'Manage Your Profile', desc: 'Click your avatar in the top-right and select "My Profile." Upload a photo, add your official title, agency, clearance level, and a personal statement.' },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg p-5 transition-all duration-300 hover:translate-y-[-2px]"
                  style={{
                    background: 'linear-gradient(135deg, rgba(12,12,16,0.7) 0%, rgba(6,6,8,0.5) 100%)',
                    border: '1px solid rgba(201,168,76,0.08)',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(201,168,76,0.25)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.4)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(201,168,76,0.08)'; e.currentTarget.style.boxShadow = 'none'; }}
                >
                  <div className="flex items-start gap-4">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.25)', color: '#c9a84c' }}>
                      {item.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-bold tracking-widest" style={{ color: 'rgba(201,168,76,0.5)' }}>{item.step}</span>
                        <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.2)' }}>—</span>
                        <h3 className="font-cinzel text-sm font-semibold" style={{ color: 'white' }}>{item.title}</h3>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>{item.desc}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex items-center justify-center gap-2 text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
              <Lock size={12} />
              <span>All actions are secured with school-grade authentication and row-level security.</span>
            </div>
          </div>
        </section>

        {/* ── Footer CTA ───────────────────────────────────── */}
        <section className="px-5 py-16 text-center reveal">
          <EagleSeal size={60} className="mx-auto mb-5" />
          <h2 className="font-playfair font-black text-3xl mb-3" style={{ color: 'white' }}>
            Your Vote Is Your Voice
          </h2>
          <p className="text-sm max-w-md mx-auto mb-8" style={{ color: 'rgba(255,255,255,0.6)' }}>
            Join your fellow students in the most important decision of the school year. Every vote counts. Every voice matters.
          </p>
          <button onClick={onBeginVoting} className="btn-primary inline-flex items-center gap-2 mx-auto" style={{ width: 'auto', paddingLeft: 24, paddingRight: 24 }}>
            <Vote size={15} /> BEGIN VOTING PROCESS <ChevronRight size={14} />
          </button>
          <p className="font-cinzel text-[10px] tracking-[0.3em] mt-10" style={{ color: 'rgba(255,255,255,0.3)' }}>
            EVERY VOICE MATTERS · EVERY VOTE COUNTS · TOGETHER WE DECIDE
          </p>
        </section>

      </div>

      {/* Sign-out confirmation modal */}
      {confirmSignOut && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4"
          style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', animation: 'fade-in 0.15s ease' }}
          onClick={() => !signingOut && setConfirmSignOut(false)}>
          <div onClick={e => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden"
            style={{ background: '#0a0a0e', border: '1px solid rgba(248,113,113,0.3)', boxShadow: '0 8px 32px rgba(0,0,0,0.8)', animation: 'fade-in-up 0.2s ease' }}>
            <div style={{ height: 2, background: '#f87171' }} />
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)' }}>
                <LogOut size={22} style={{ color: '#f87171' }} />
              </div>
              <h3 className="font-cinzel font-bold text-lg mb-2" style={{ color: 'white' }}>Sign Out?</h3>
              <p className="text-sm mb-6" style={{ color: 'rgba(255,255,255,0.55)' }}>
                You will need to sign back in to vote, connect, and chat. Your ballot remains sealed.
              </p>
              <div className="flex gap-3">
                <button onClick={() => setConfirmSignOut(false)} disabled={signingOut}
                  className="flex-1 py-2.5 text-xs font-bold uppercase tracking-wider transition-opacity disabled:opacity-50"
                  style={{ color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.12)', background: 'transparent' }}>
                  Cancel
                </button>
                <button onClick={async () => { setSigningOut(true); await new Promise(r => setTimeout(r, 300)); setSigningOut(false); setConfirmSignOut(false); setAccountMenuOpen(false); onSignOut(); }} disabled={signingOut}
                  className="flex-1 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
                  style={{ color: 'white', border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.15)' }}>
                  {signingOut ? <Loader2 size={14} className="animate-spin" /> : <><LogOut size={14} /> Sign Out</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
