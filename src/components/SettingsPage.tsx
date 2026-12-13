import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, ShieldCheck, Fingerprint, Bell, Eye, Globe, Lock,
  LogOut, ChevronRight, Volume2, Smartphone, KeyRound,
  Loader2, FileText, EyeOff, Camera, Edit2, Save, X, Check, Trash2,
  Sparkles, BadgeCheck, Cookie, Receipt, Info,
} from 'lucide-react';
import { supabase, uploadAvatar, updateProfile, type Profile } from '@/lib/supabase';

interface Props {
  onBack: () => void;
  profile: Profile;
  onSignOut: () => void;
  onProfileUpdate: () => void;
  onOpenDeleteAccount: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenCookies: () => void;
  onOpenRefund: () => void;
  onOpenAbout: () => void;
}

const SETTINGS_KEY = 'votenandi_settings';

interface UserSettings {
  encryptionNotifications: boolean;
  voteReceiptAlerts: boolean;
  largeText: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
  autoSessionLock: boolean;
}

const DEFAULT_SETTINGS: UserSettings = {
  encryptionNotifications: true,
  voteReceiptAlerts: true,
  largeText: false,
  highContrast: false,
  reduceMotion: false,
  autoSessionLock: true,
};

function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: UserSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

const CLEARANCE_LEVELS = ['Public Trust', 'Confidential', 'Secret', 'Top Secret'];
const AGENCY_PRESETS = [
  'Department of State', 'Department of Defense', 'Department of Justice',
  'Department of Homeland Security', 'Department of Treasury', 'Department of Veterans Affairs',
  'General Services Administration', 'Election Assistance Commission', 'Federal Bureau of Investigation',
];

export default function SettingsPage({ onBack, profile, onSignOut, onProfileUpdate, onOpenDeleteAccount, onOpenPrivacy, onOpenTerms, onOpenCookies, onOpenRefund, onOpenAbout }: Props) {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [sessionInfo, setSessionInfo] = useState<{ lastSignIn: string | null; expiresAt: string | null }>({ lastSignIn: null, expiresAt: null });
  const [loadingSignOut, setLoadingSignOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState({
    full_legal_name: profile.full_legal_name ?? '',
    agency_id: profile.agency_id ?? '',
    clearance_level: profile.clearance_level ?? '',
    official_title: profile.official_title ?? '',
    bio: profile.bio ?? '',
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setSessionInfo({
          lastSignIn: data.session.user.last_sign_in_at
            ? new Date(data.session.user.last_sign_in_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
            : null,
          expiresAt: data.session.expires_at
            ? new Date(data.session.expires_at * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
            : null,
        });
      }
    });
  }, []);

  function update<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAccountError('');
    setAvatarUploading(true);
    try {
      const { error: err } = await uploadAvatar(file);
      if (err) setAccountError(err);
      else onProfileUpdate();
    } catch {
      setAccountError('Upload failed. Please try again.');
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function startEditAccount() {
    setDraft({
      full_legal_name: profile.full_legal_name ?? '',
      agency_id: profile.agency_id ?? '',
      clearance_level: profile.clearance_level ?? '',
      official_title: profile.official_title ?? '',
      bio: profile.bio ?? '',
    });
    setEditingAccount(true);
  }

  async function handleSaveAccount() {
    setSavingAccount(true);
    const { error: err } = await updateProfile({
      full_legal_name: draft.full_legal_name.trim() || null,
      agency_id: draft.agency_id.trim() || null,
      clearance_level: draft.clearance_level || null,
      official_title: draft.official_title.trim() || null,
      bio: draft.bio.trim() || null,
    });
    if (err) setAccountError(err);
    else {
      setEditingAccount(false);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
      onProfileUpdate();
    }
    setSavingAccount(false);
  }

  async function handleSignOut() {
    setLoadingSignOut(true);
    await onSignOut();
    setLoadingSignOut(false);
  }

  const displayName = profile.full_legal_name || profile.nickname;
  const joinDate = new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="fixed inset-0 overflow-y-auto cd-scroll bg-gradient-to-b from-slate-50 via-white to-blue-50/60">
      <div className="min-h-full flex flex-col">

        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
          <div className="flex items-center justify-between px-4 sm:px-5 py-3">
            <button onClick={onBack}
              className="flex items-center gap-2 rounded-full px-3 py-1.5 text-slate-600 transition-all hover:bg-slate-100 hover:text-slate-900">
              <ArrowLeft size={18} />
              <span className="text-xs font-medium">Back</span>
            </button>
            <div className="flex items-center gap-1.5 rounded-full bg-primary-50 border border-primary-100 px-3 py-1">
              <ShieldCheck size={12} className="text-primary-600" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-primary-700">Settings</span>
            </div>
          </div>
        </header>

        <div className="max-w-2xl mx-auto w-full px-4 sm:px-5 py-6 pb-24">

          {/* Hero card */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary-600 via-primary-500 to-sky-400 p-6 sm:p-7 mb-6 shadow-lg shadow-primary-500/20">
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
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarUploading}
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center bg-white text-primary-600 border border-slate-200 shadow-sm transition-transform hover:scale-110 active:scale-95 disabled:opacity-50"
                  title="Upload photo"
                  aria-label="Upload photo">
                  {avatarUploading ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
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
                    <Sparkles size={10} /> Ready to vote
                  </span>
                )}
              </div>
            </div>
            <p className="relative mt-4 text-[12px] leading-relaxed text-white/90">
              {profile.has_voted
                ? 'Your ballot is encrypted, anonymous, and safely counted. Your receipt code lets you verify it any time.'
                : 'Your account is protected end-to-end. Whenever you are ready, your ballot will be encrypted on your device before it ever leaves.'}
            </p>
          </div>

          {/* Account details */}
          <SettingsSection
            icon={<Edit2 size={14} />}
            title="Your profile"
            action={savedFlash ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-success-600">
                <Check size={13} /> Saved
              </span>
            ) : !editingAccount ? (
              <button onClick={startEditAccount}
                className="flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1.5 bg-primary-50 text-primary-700 border border-primary-100 transition-all hover:bg-primary-100">
                <Edit2 size={12} /> Edit
              </button>
            ) : undefined}>
            <div className="p-5">
              {editingAccount ? (
                <div className="space-y-4">
                  <EditField label="Full name" value={draft.full_legal_name} onChange={v => setDraft({ ...draft, full_legal_name: v })} placeholder="Your name" />
                  <EditField label="Official title" value={draft.official_title} onChange={v => setDraft({ ...draft, official_title: v })} placeholder="e.g. Student body candidate" />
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
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">Bio</label>
                    <textarea value={draft.bio} onChange={e => setDraft({ ...draft, bio: e.target.value })} maxLength={280} rows={2}
                      placeholder="A short introduction (optional, max 280 characters)"
                      className="w-full px-3 py-2.5 rounded-xl text-sm text-slate-800 bg-slate-50 border border-slate-200 outline-none resize-none transition-colors focus:border-primary-400 focus:bg-white" />
                    <div className="text-right mt-1"><span className="text-[10px] text-slate-400">{draft.bio.length}/280</span></div>
                  </div>

                  {accountError && <p className="text-xs text-error-600">{accountError}</p>}

                  <div className="flex items-center gap-2 pt-1">
                    <button onClick={handleSaveAccount} disabled={savingAccount}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold text-xs text-white bg-gradient-to-r from-primary-600 to-primary-500 shadow-md shadow-primary-500/25 transition-all hover:shadow-lg hover:shadow-primary-500/30 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:translate-y-0 disabled:shadow-none">
                      {savingAccount ? <Loader2 size={14} className="animate-spin" /> : <><Save size={14} /> Save changes</>}
                    </button>
                    <button onClick={() => { setEditingAccount(false); setAccountError(''); }}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-full font-semibold text-xs text-slate-500 transition-colors hover:bg-slate-100">
                      <X size={14} /> Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-400">Name</p>
                      <p className="text-sm font-semibold text-slate-800 truncate">{displayName}</p>
                    </div>
                    <span className={`flex-shrink-0 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${profile.has_voted ? 'bg-success-50 text-success-700 border border-success-200' : 'bg-primary-50 text-primary-700 border border-primary-100'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${profile.has_voted ? 'bg-success-500' : 'bg-primary-500'}`} />
                      {profile.has_voted ? 'Voted' : 'Not voted yet'}
                    </span>
                  </div>
                  {(profile.official_title || profile.agency_id || profile.clearance_level || profile.bio) && (
                    <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
                      {profile.official_title && <DetailLine label="Title" value={profile.official_title} />}
                      {profile.agency_id && <DetailLine label="Agency" value={profile.agency_id} />}
                      {profile.clearance_level && <DetailLine label="Clearance" value={profile.clearance_level} />}
                      {profile.bio && <DetailLine label="Bio" value={profile.bio} />}
                    </div>
                  )}
                </>
              )}
            </div>
          </SettingsSection>

          {/* Security & Authentication */}
          <SettingsSection icon={<Lock size={14} />} title="Security">
            <MandatoryRow icon={<Fingerprint size={16} />} label="Biometric verification" description="Fingerprint or Face ID confirms it is really you before every ballot" />
            <ToggleRow icon={<Smartphone size={16} />} label="Auto session lock" description="Lock your voting session after 10 minutes of inactivity" checked={settings.autoSessionLock} onChange={v => update('autoSessionLock', v)} />
            <InfoRow icon={<KeyRound size={16} />} label="Public key fingerprint" value={profile.key_fingerprint ? `${profile.key_fingerprint.slice(0, 24)}…` : 'Not configured'} status={profile.key_fingerprint ? 'Verified' : 'Pending'} statusOk={!!profile.key_fingerprint} isLast />
          </SettingsSection>

          {/* Notifications */}
          <SettingsSection icon={<Bell size={14} />} title="Notifications">
            <ToggleRow icon={<Bell size={16} />} label="Vote receipt alerts" description="A friendly confirmation the moment your ballot is sealed" checked={settings.voteReceiptAlerts} onChange={v => update('voteReceiptAlerts', v)} />
            <ToggleRow icon={<ShieldCheck size={16} />} label="Encryption notices" description="Hear about it whenever your encryption keys are accessed or rotated" checked={settings.encryptionNotifications} onChange={v => update('encryptionNotifications', v)} isLast />
          </SettingsSection>

          {/* Privacy & Data */}
          <SettingsSection icon={<Eye size={14} />} title="Privacy &amp; data">
            <InfoRow icon={<FileText size={16} />} label="Ballot anonymity" value="Your vote is sealed and never linked back to you" status="Always on" statusOk />
            <InfoRow icon={<Globe size={16} />} label="Profile visibility" value={profile.party_affiliation ? `Affiliation visible as ${profile.party_affiliation}` : 'Unaffiliated'} status="Visible" statusOk={false} />
            <InfoRow icon={<EyeOff size={16} />} label="Vote history" value={profile.has_voted ? '1 ballot on record (anonymous)' : 'No ballots on record'} status={profile.has_voted ? 'Sealed' : 'Empty'} statusOk={profile.has_voted} isLast />
          </SettingsSection>

          {/* Accessibility */}
          <SettingsSection icon={<Volume2 size={14} />} title="Accessibility">
            <ToggleRow icon={<Eye size={16} />} label="Large text" description="Bigger, easier-to-read ballot and interface text" checked={settings.largeText} onChange={v => update('largeText', v)} />
            <ToggleRow icon={<EyeOff size={16} />} label="High contrast" description="Stronger contrast between text and background" checked={settings.highContrast} onChange={v => update('highContrast', v)} />
            <ToggleRow icon={<Volume2 size={16} />} label="Reduce motion" description="Calm things down by minimizing animations" checked={settings.reduceMotion} onChange={v => update('reduceMotion', v)} isLast />
          </SettingsSection>

          {/* Session info */}
          <SettingsSection icon={<Smartphone size={14} />} title="Session">
            <div className="p-5 space-y-3">
              <DetailLine label="Last sign-in" value={sessionInfo.lastSignIn || '—'} />
              <DetailLine label="Session expires" value={sessionInfo.expiresAt || '—'} />
            </div>
          </SettingsSection>

          {/* Sign out */}
          <div className="rounded-2xl bg-white/80 backdrop-blur border border-slate-200 mb-5 overflow-hidden shadow-sm transition-shadow hover:shadow-md">
            <div className="p-5">
              {!confirmSignOut ? (
                <button onClick={() => setConfirmSignOut(true)}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm text-slate-700 bg-slate-100 transition-all hover:bg-slate-200 active:scale-[0.99]">
                  <LogOut size={15} /> Sign out
                </button>
              ) : (
                <div>
                  <p className="text-sm text-slate-600 mb-4 text-center">
                    See you soon! Sign back in any time to cast or view ballots.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2">
                    <button onClick={handleSignOut} disabled={loadingSignOut}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-semibold text-xs text-white bg-gradient-to-r from-primary-600 to-primary-500 shadow-md shadow-primary-500/25 transition-all hover:shadow-lg disabled:opacity-60">
                      {loadingSignOut ? <Loader2 size={15} className="animate-spin" /> : <><Check size={15} /> Yes, sign out</>}
                    </button>
                    <button onClick={() => setConfirmSignOut(false)}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full font-semibold text-xs text-slate-500 transition-colors hover:bg-slate-100">
                      <X size={15} /> Stay signed in
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Legal + Account */}
          <SettingsSection icon={<FileText size={14} />} title="Legal &amp; account" isLast>
            <button onClick={onOpenPrivacy}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-primary-50/50">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
                <FileText size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-slate-800">Privacy policy</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
            <button onClick={onOpenTerms}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-primary-50/50 border-t border-slate-100">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
                <FileText size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-slate-800">Terms of service</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
            <button onClick={onOpenCookies}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-primary-50/50 border-t border-slate-100">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
                <Cookie size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-slate-800">Cookie policy</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
            <button onClick={onOpenRefund}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-primary-50/50 border-t border-slate-100">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
                <Receipt size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-slate-800">Refund policy</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
            <button onClick={onOpenAbout}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-primary-50/50 border-t border-slate-100">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
                <Info size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-slate-800">About CivicPulse</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
            <button onClick={() => onOpenDeleteAccount?.()}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-error-50/60">
              <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-error-50 text-error-600">
                <Trash2 size={15} />
              </div>
              <span className="flex-1 text-sm font-semibold text-error-600">Delete account</span>
              <ChevronRight size={15} className="text-slate-300" />
            </button>
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}

/* ── Sub-components ────────────────────────────────────────────────── */

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[11px] font-semibold text-slate-400 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-xs text-slate-700 text-right leading-relaxed">{value}</span>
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

function SettingsSection({ icon, title, children, action, isLast }: {
  icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode; isLast?: boolean;
}) {
  return (
    <div className={`rounded-2xl bg-white/80 backdrop-blur border border-slate-200 overflow-hidden shadow-sm mb-5 transition-shadow hover:shadow-md ${isLast ? '' : ''}`}>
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

function MandatoryRow({ icon, label, description }: {
  icon: React.ReactNode; label: string; description: string;
}) {
  return (
    <div className="px-5 py-4 flex items-center gap-4 border-b border-slate-100">
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-success-50 text-success-600">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="text-[11px] mt-0.5 text-slate-400 leading-relaxed">{description}</p>
      </div>
      <span className="flex-shrink-0 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-success-50 border border-success-200 text-success-700">
        <Lock size={9} /> Required
      </span>
    </div>
  );
}

function ToggleRow({ icon, label, description, checked, onChange, isLast }: {
  icon: React.ReactNode; label: string; description: string; checked: boolean; onChange: (v: boolean) => void; isLast?: boolean;
}) {
  return (
    <div className={`px-5 py-4 flex items-center gap-4 ${isLast ? '' : 'border-b border-slate-100'}`}>
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-600">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="text-[11px] mt-0.5 text-slate-400 leading-relaxed">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-all duration-200 ${checked
        ? 'bg-gradient-to-r from-primary-600 to-primary-500 shadow-inner'
        : 'bg-slate-200'}`}
    >
      <span
        className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all duration-200"
        style={{ left: checked ? 22 : 2 }}
      />
    </button>
  );
}

function InfoRow({ icon, label, value, status, statusOk, isLast }: {
  icon: React.ReactNode; label: string; value: string; status: string; statusOk: boolean; isLast?: boolean;
}) {
  return (
    <div className={`px-5 py-4 ${isLast ? '' : 'border-b border-slate-100'}`}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-sky-50 text-sky-600">
            {icon}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800">{label}</p>
            <p className="text-[11px] mt-0.5 text-slate-400 leading-relaxed">{value}</p>
          </div>
        </div>
        <span className={`flex-shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${statusOk
          ? 'bg-success-50 border border-success-200 text-success-700'
          : 'bg-slate-100 border border-slate-200 text-slate-500'}`}>
          {status}
        </span>
      </div>
    </div>
  );
}
