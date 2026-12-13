import { useState, useRef } from 'react';
import {
  ArrowLeft, Camera, Loader2, Edit2, Check, X, Vote as VoteIcon,
  Calendar, AtSign, ShieldCheck, Fingerprint, Building2, BadgeCheck,
  KeyRound, Lock, Save, AlertCircle, Award, CheckCircle2, Circle,
} from 'lucide-react';
import { uploadAvatar, updateProfile, type Profile } from '@/lib/supabase';

interface Props {
  onBack: () => void;
  profile: Profile;
  isOwn: boolean;
  onProfileUpdate: () => void;
}

const CLEARANCE_LEVELS = ['Public Trust', 'Confidential', 'Secret', 'Top Secret'];
const AGENCY_PRESETS = [
  'Department of State', 'Department of Defense', 'Department of Justice',
  'Department of Homeland Security', 'Department of Treasury', 'Department of Veterans Affairs',
  'General Services Administration', 'Election Assistance Commission', 'Federal Bureau of Investigation',
];

function generateFingerprint(): string {
  const hex = '0123456789ABCDEF';
  const parts: string[] = [];
  for (let i = 0; i < 8; i++) {
    let part = '';
    for (let j = 0; j < 4; j++) part += hex[Math.floor(Math.random() * 16)];
    parts.push(part);
  }
  return parts.join(':');
}

export default function ProfilePage({ onBack, profile, isOwn, onProfileUpdate }: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [error, setError] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState({
    full_legal_name: profile.full_legal_name ?? '',
    agency_id: profile.agency_id ?? '',
    clearance_level: profile.clearance_level ?? '',
    official_title: profile.official_title ?? '',
    key_fingerprint: profile.key_fingerprint ?? '',
    bio: profile.bio ?? '',
  });

  const joinDate = new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const displayName = profile.full_legal_name || profile.nickname;

  const credsFilled = [profile.full_legal_name, profile.agency_id, profile.clearance_level, profile.official_title, profile.key_fingerprint, profile.bio].filter(Boolean).length;
  const credPct = Math.round((credsFilled / 6) * 100);

  const steps = [
    { label: 'Identity added', done: !!profile.full_legal_name },
    { label: 'Agency connected', done: !!profile.agency_id },
    { label: 'Clearance set', done: !!profile.clearance_level },
    { label: 'Encryption key ready', done: !!profile.key_fingerprint },
    { label: 'Ballot cast', done: profile.has_voted },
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
    else {
      setEditing(false);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
      onProfileUpdate();
    }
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
    <div className="fixed inset-0 overflow-y-auto cd-scroll bg-gradient-to-b from-slate-50 via-white to-blue-50/60">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3">
          <button onClick={onBack}
            className="flex items-center gap-2 rounded-full px-3 py-1.5 text-slate-600 transition-all hover:bg-slate-100 hover:text-slate-900">
            <ArrowLeft size={18} />
            <span className="text-xs font-medium">Back</span>
          </button>
          <div className="flex items-center gap-1.5 rounded-full bg-primary-50 border border-primary-100 px-3 py-1">
            <ShieldCheck size={12} className="text-primary-600" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary-700">Profile</span>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-5 py-6 pb-24 space-y-5">

        {/* Hero card */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary-600 via-primary-500 to-sky-400 p-6 sm:p-7 shadow-lg shadow-primary-500/20">
          <div className="absolute -right-8 -top-10 w-44 h-44 rounded-full bg-white/10 pointer-events-none" />
          <div className="absolute right-10 -bottom-14 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
          <div className="relative flex items-center gap-4">
            <div className="relative flex-shrink-0">
              <div className="rounded-full p-[2.5px] bg-white/40">
                {profile.avatar_url ? (
                  <img src={profile.avatar_url} alt={displayName}
                    className="rounded-full object-cover w-16 h-16 ring-2 ring-white/60" />
                ) : (
                  <div className="flex items-center justify-center font-bold text-xl rounded-full w-16 h-16 bg-white text-primary-700">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              {isOwn && (
                <>
                  <button onClick={() => fileInputRef.current?.click()} disabled={avatarUploading}
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center bg-white text-primary-600 border border-slate-200 shadow-sm transition-transform hover:scale-110 active:scale-95 disabled:opacity-50"
                    title="Change photo" aria-label="Change photo">
                    {avatarUploading ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
                </>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h1 className="text-lg sm:text-xl font-bold text-white truncate">{displayName}</h1>
                <BadgeCheck size={16} className="text-white/90 flex-shrink-0" />
              </div>
              <p className="text-xs text-white/80 mt-0.5">@{profile.username} · Joined {joinDate}</p>
              {profile.has_voted ? (
                <span className="inline-flex items-center gap-1.5 mt-2 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/20 border border-white/30 text-white">
                  <Check size={10} /> Ballot cast &amp; sealed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 mt-2 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/20 border border-white/30 text-white">
                  <VoteIcon size={10} /> Ready to vote
                </span>
              )}
            </div>
          </div>
          {profile.official_title && !editing && (
            <p className="relative mt-4 text-[13px] font-medium text-white/95">{profile.official_title}</p>
          )}
          <p className="relative mt-1 text-[12px] leading-relaxed text-white/90">
            {profile.has_voted
              ? 'Thanks for making your voice heard — your ballot is anonymous and safely counted.'
              : 'Complete your profile and your vote will be encrypted on your device the moment you cast it.'}
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          <StatCard icon={<Award size={15} />} label="Profile" value={`${credPct}%`} sub={`${credsFilled}/6 details`} tone="primary" />
          <StatCard icon={<CheckCircle2 size={15} />} label="Progress" value={`${completedSteps}/${steps.length}`} sub={completedSteps === steps.length ? 'All done' : 'In progress'} tone="success" />
          <StatCard icon={<Calendar size={15} />} label="Member" value={joinDate.split(' ')[0]} sub={joinDate.split(' ')[1] ?? ''} tone="sky" />
        </div>

        {/* Verification progress */}
        <Section icon={<CheckCircle2 size={14} />} title="Your progress"
          action={<span className="text-[11px] font-semibold text-slate-400">{completedSteps} of {steps.length} done</span>}>
          <div className="p-5 space-y-4">
            {steps.map(step => (
              <div key={step.label} className="flex items-center gap-3">
                <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${step.done
                  ? 'bg-success-50 text-success-600'
                  : 'bg-slate-100 text-slate-300'}`}>
                  {step.done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                </div>
                <span className={`flex-1 text-sm font-medium ${step.done ? 'text-slate-800' : 'text-slate-400'}`}>{step.label}</span>
                <span className={`flex-shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${step.done
                  ? 'bg-success-50 text-success-700'
                  : 'bg-slate-100 text-slate-400'}`}>
                  {step.done ? 'Done' : 'To do'}
                </span>
              </div>
            ))}
          </div>
        </Section>

        {/* Details */}
        <Section icon={<BadgeCheck size={14} />} title="Details"
          action={isOwn && !editing ? (
            <button onClick={startEdit}
              className="flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1.5 bg-primary-50 text-primary-700 border border-primary-100 transition-all hover:bg-primary-100">
              <Edit2 size={12} /> Edit
            </button>
          ) : undefined}>
          <div className="p-5">
            {editing ? (
              <div className="space-y-4">
                <EditField label="Full name" value={draft.full_legal_name} onChange={v => setDraft({ ...draft, full_legal_name: v })} placeholder="Your name" />
                <EditField label="Title" value={draft.official_title} onChange={v => setDraft({ ...draft, official_title: v })} placeholder="e.g. Student body candidate" />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">Agency / Department</label>
                  <select value={draft.agency_id} onChange={e => setDraft({ ...draft, agency_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl text-sm text-slate-800 bg-slate-50 border border-slate-200 outline-none transition-colors focus:border-primary-400 focus:bg-white">
                    <option value="">— Select agency —</option>
                    {AGENCY_PRESETS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">Clearance level</label>
                  <select value={draft.clearance_level} onChange={e => setDraft({ ...draft, clearance_level: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl text-sm text-slate-800 bg-slate-50 border border-slate-200 outline-none transition-colors focus:border-primary-400 focus:bg-white">
                    <option value="">— Select level —</option>
                    {CLEARANCE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                <DataField icon={<Building2 size={14} />} label="Agency" value={profile.agency_id || 'Not set'} />
                <DataField icon={<Lock size={14} />} label="Clearance" value={profile.clearance_level || 'Not set'} />
                <DataField icon={<BadgeCheck size={14} />} label="Affiliation" value={profile.party_affiliation || 'Unaffiliated'} />
                <DataField icon={<Calendar size={14} />} label="Joined" value={joinDate} />
              </div>
            )}
          </div>
        </Section>

        {/* About */}
        <Section icon={<Edit2 size={14} />} title="About">
          <div className="p-5">
            {editing ? (
              <>
                <textarea value={draft.bio} onChange={e => setDraft({ ...draft, bio: e.target.value })} maxLength={280} rows={3}
                  placeholder="Tell people a little about yourself (optional, max 280 characters)…"
                  className="w-full px-3 py-2.5 rounded-xl text-sm text-slate-800 bg-slate-50 border border-slate-200 outline-none resize-none transition-colors focus:border-primary-400 focus:bg-white" />
                <div className="text-right mt-1"><span className="text-[10px] text-slate-400">{draft.bio.length}/280</span></div>
              </>
            ) : profile.bio ? (
              <p className="text-sm leading-relaxed text-slate-700">{profile.bio}</p>
            ) : (
              <p className="text-sm text-slate-400">Nothing here yet — add a short introduction so friends can find you.</p>
            )}
          </div>
        </Section>

        {/* Security */}
        <Section icon={<Fingerprint size={14} />} title="Security" isLast>
          <div className="px-5 py-4 flex items-center gap-4">
            <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-sky-50 text-sky-600">
              <KeyRound size={15} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800">Encryption key</p>
              {editing ? (
                <div className="flex items-center gap-2 mt-1.5">
                  <input type="text" value={draft.key_fingerprint} onChange={e => setDraft({ ...draft, key_fingerprint: e.target.value })}
                    placeholder="Your key fingerprint…"
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-800 bg-slate-50 border border-slate-200 outline-none focus:border-primary-400 focus:bg-white" />
                  <button onClick={() => setDraft({ ...draft, key_fingerprint: generateFingerprint() })}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-bold uppercase rounded-lg bg-primary-50 text-primary-700 border border-primary-100 transition-colors hover:bg-primary-100">
                    <KeyRound size={10} /> Generate
                  </button>
                </div>
              ) : (
                <p className="text-[11px] mt-0.5 text-slate-400 truncate">
                  {profile.key_fingerprint ? profile.key_fingerprint : 'No key yet — generate one to verify your votes.'}
                </p>
              )}
            </div>
            {!editing && (
              <span className={`flex-shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${profile.key_fingerprint
                ? 'bg-success-50 border border-success-200 text-success-700'
                : 'bg-slate-100 border border-slate-200 text-slate-500'}`}>
                {profile.key_fingerprint ? 'Ready' : 'Not set'}
              </span>
            )}
          </div>
        </Section>

        {error && (
          <div className="px-4 py-3 flex items-center gap-2 text-sm rounded-xl bg-error-50 border border-error-200 text-error-700" role="alert">
            <AlertCircle size={15} className="flex-shrink-0" />
            {error}
          </div>
        )}

        {isOwn && editing && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold text-xs text-white bg-gradient-to-r from-primary-600 to-primary-500 shadow-md shadow-primary-500/25 transition-all hover:shadow-lg hover:-translate-y-0.5 disabled:opacity-60">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <><Save size={15} /> Save changes</>}
            </button>
            <button onClick={() => { setEditing(false); setError(''); }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full font-semibold text-xs text-slate-500 transition-colors hover:bg-slate-100">
              <X size={15} /> Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Sub-components ─────────────────────────────────────── */

function StatCard({ icon, label, value, sub, tone }: {
  icon: React.ReactNode; label: string; value: string; sub: string; tone: 'primary' | 'success' | 'sky';
}) {
  const tones = {
    primary: 'bg-primary-50 text-primary-600',
    success: 'bg-success-50 text-success-600',
    sky: 'bg-sky-50 text-sky-600',
  };
  return (
    <div className="rounded-2xl bg-white/80 backdrop-blur border border-slate-200 p-3 sm:p-4 text-center shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5">
      <div className={`w-8 h-8 mx-auto rounded-full flex items-center justify-center mb-2 ${tones[tone]}`}>
        {icon}
      </div>
      <p className="text-base font-bold text-slate-800 tabular-nums">{value}</p>
      <p className="text-[9px] font-bold uppercase tracking-wider mt-0.5 text-slate-400">{label}</p>
      <p className="text-[9px] mt-0.5 text-slate-400">{sub}</p>
    </div>
  );
}

function Section({ icon, title, children, action, isLast }: {
  icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode; isLast?: boolean;
}) {
  return (
    <div className={`rounded-2xl bg-white/80 backdrop-blur border border-slate-200 overflow-hidden shadow-sm transition-shadow hover:shadow-md ${isLast ? '' : ''}`}>
      <div className="px-5 py-3.5 flex items-center justify-between border-b border-slate-100">
        <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          <span className="text-primary-600">{icon}</span>
          {title}
        </span>
        {action}
      </div>
      <div>{children}</div>
    </div>
 );
}

function DataField({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-slate-400">{icon}</span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
      </div>
      <p className="text-sm font-medium text-slate-800">{value}</p>
    </div>
  );
}

function EditField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">{label}</label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl text-sm text-slate-800 bg-slate-50 border border-slate-200 outline-none transition-colors focus:border-primary-400 focus:bg-white" />
    </div>
  );
}
