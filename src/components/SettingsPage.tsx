import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, ShieldCheck, Fingerprint, Bell, Eye, Globe, Lock,
  LogOut, ChevronRight, Volume2, Smartphone, KeyRound,
  AlertCircle, Loader2, FileText, EyeOff, Camera, Edit2, Save, X, Check, Trash2,
} from 'lucide-react';
import { supabase, uploadAvatar, updateProfile, type Profile } from '@/lib/supabase';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';

interface Props {
  onBack: () => void;
  profile: Profile;
  onSignOut: () => void;
  onProfileUpdate: () => void;
  onOpenDeleteAccount: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

/* ── Patriotic palette (matches ProfilePage) ───────────── */
const US = {
  red: '#b31942',
  blue: '#0a3161',
  blueDeep: '#06203f',
  blueLight: '#134a8f',
  white: '#ffffff',
  gold: '#0066ff',
  goldLight: '#0052cc',
  green: '#00aa7a',
  cyan: '#38bdf8',
  text: '#334e68',
  textDim: '#829ab1',
  border: 'rgba(0,102,255,0.2)',
};

const CINZEL = "'Cinzel', serif";
const PLAYFAIR = "'Playfair Display', serif";
const INTER = "'Inter', sans-serif";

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

export default function SettingsPage({ onBack, profile, onSignOut, onProfileUpdate, onOpenDeleteAccount, onOpenPrivacy, onOpenTerms }: Props) {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [sessionInfo, setSessionInfo] = useState<{ lastSignIn: string | null; expiresAt: string | null }>({ lastSignIn: null, expiresAt: null });
  const [loadingSignOut, setLoadingSignOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [accountError, setAccountError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recordHash] = useState(() => {
    const chars = '0123456789abcdef';
    let s = '';
    for (let i = 0; i < 12; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  });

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
    <div className="fixed inset-0 overflow-y-auto cd-scroll">
      <FlagPhotoBackdrop stars={40} />

      <div className="relative z-10 min-h-full flex flex-col">
        <TricolorStripe />

        {/* Header */}
        <header
          className="relative flex items-center justify-between px-4 sm:px-5 py-3 sticky top-0 z-30"
          style={{
            background: 'rgba(255,255,255,0.9)',
            backdropFilter: 'blur(12px)',
            borderBottom: `1px solid ${US.border}`,
          }}
        >
          <button onClick={onBack}
            className="flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors hover:bg-white/[0.06]"
            style={{ color: '#102a43' }}>
            <ArrowLeft size={18} style={{ color: US.gold }} />
            <span className="text-xs font-medium" style={{ fontFamily: INTER }}>Back</span>
          </button>
          <div className="flex items-center gap-2">
            <ShieldCheck size={12} style={{ color: US.gold }} />
            <span className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: US.gold, fontFamily: CINZEL }}>
              SETTINGS
            </span>
          </div>
        </header>

        {/* Title block */}
        <div className="relative px-4 sm:px-5 py-6 overflow-hidden flex items-center gap-4"
          style={{
            background: 'linear-gradient(135deg, rgba(20,20,28,0.5) 0%, rgba(10,10,14,0.3) 60%, rgba(138,18,51,0.15) 100%)',
            borderBottom: `1px solid ${US.border}`,
          }}>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ opacity: 0.06 }}>
            <EagleSeal size={120} />
          </div>
          <div className="flex-shrink-0 w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(0,102,255,0.08)', border: `1px solid ${US.border}` }}>
            <ShieldCheck size={26} style={{ color: US.gold }} />
          </div>
          <div className="flex flex-col items-start relative">
            <span className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: US.gold, fontFamily: CINZEL }}>
              STUDENT VOTER PROFILE
            </span>
            <h1 className="text-xl sm:text-2xl font-bold leading-tight mt-1" style={{ color: '#102a43', fontFamily: PLAYFAIR }}>
              Settings
            </h1>
            <p className="text-[10px] mt-1" style={{ color: US.textDim, fontFamily: CINZEL }}>
              SECURE NODE: {recordHash.slice(0, 8).toUpperCase()} · E2EE ACTIVE
            </p>
          </div>
        </div>

        <div className="relative max-w-2xl mx-auto w-full px-4 sm:px-5 py-6 pb-24">

          {/* Account Summary */}
          <div className="us-panel rounded-lg mb-5 overflow-hidden">
            <div className="px-5 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${US.border}` }}>
              <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                Account Summary
              </span>
              {!editingAccount && (
                <button onClick={startEditAccount}
                  className="flex items-center gap-1.5 text-xs font-semibold transition-opacity hover:opacity-80 rounded-full px-3 py-1"
                  style={{ background: 'rgba(0,102,255,0.1)', border: '1px solid rgba(0,102,255,0.25)', color: US.goldLight, fontFamily: CINZEL }}>
                  <Edit2 size={12} /> Edit
                </button>
              )}
            </div>
            <div className="p-5">
              {/* Avatar + name row */}
              <div className="flex items-center gap-4">
                <div className="relative flex-shrink-0">
                  {profile.avatar_url ? (
                    <img src={profile.avatar_url} alt={displayName}
                      className="rounded-full object-cover"
                      style={{ width: 56, height: 56, border: '2px solid rgba(0,102,255,0.4)', padding: 2 }} />
                  ) : (
                    <div className="flex items-center justify-center font-bold text-lg rounded-full"
                      style={{ width: 56, height: 56, background: 'linear-gradient(135deg, #102a43, #0066ff)', border: '2px solid rgba(0,102,255,0.4)', color: '#ffffff', fontFamily: CINZEL }}>
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={avatarUploading}
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center transition-opacity disabled:opacity-50"
                    style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15,23,42,0.15)' }}
                    title="Upload photo"
                    aria-label="Upload photo">
                    {avatarUploading ? <Loader2 size={13} className="animate-spin" style={{ color: US.gold }} /> : <Camera size={13} style={{ color: US.gold }} />}
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
                </div>

                <div className="flex-1 min-w-0">
                  {editingAccount ? (
                    <input type="text" value={draft.full_legal_name} onChange={e => setDraft({ ...draft, full_legal_name: e.target.value })}
                      placeholder="Full legal name"
                      className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                      style={{ background: 'rgba(15,23,42,0.06)', border: '1px solid rgba(0,102,255,0.2)', color: '#102a43', fontFamily: INTER }} />
                  ) : (
                    <p className="text-base font-bold truncate" style={{ color: '#102a43', fontFamily: PLAYFAIR }}>{displayName}</p>
                  )}
                  <p className="text-xs mt-0.5" style={{ color: US.textDim, fontFamily: INTER }}>@{profile.username}</p>
                  {!editingAccount && <p className="text-[11px] mt-1.5" style={{ color: US.textDim, fontFamily: INTER }}>Registered {joinDate}</p>}
                </div>

                {!editingAccount && (
                  <>
                    {profile.has_voted ? (
                      <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full flex-shrink-0"
                        style={{ background: 'rgba(46,204,113,0.1)', border: '1px solid rgba(46,204,113,0.25)', color: US.green, fontFamily: CINZEL }}>
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: US.green, animation: 'cc-pulse-dot 2s infinite' }} />
                        Voted
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full flex-shrink-0"
                        style={{ background: 'rgba(0,102,255,0.1)', border: '1px solid rgba(0,102,255,0.25)', color: US.goldLight, fontFamily: CINZEL }}>
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: US.gold, animation: 'cc-pulse-dot 2s infinite' }} />
                        Not Voted
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Editable fields */}
              {editingAccount && (
                <div className="mt-5 pt-5 space-y-4" style={{ borderTop: `1px solid ${US.border}` }}>
                  <EditField label="Official Title" value={draft.official_title} onChange={v => setDraft({ ...draft, official_title: v })} placeholder="Election Integrity Officer" />
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: US.textDim, fontFamily: CINZEL }}>Agency / Department</label>
                    <select value={draft.agency_id} onChange={e => setDraft({ ...draft, agency_id: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                      style={{ background: 'rgba(15,23,42,0.03)', border: '1px solid rgba(0,102,255,0.2)', color: '#102a43', fontFamily: INTER }}>
                      <option value="">— Select agency —</option>
                      {AGENCY_PRESETS.map(a => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: US.textDim, fontFamily: CINZEL }}>Clearance Level</label>
                    <select value={draft.clearance_level} onChange={e => setDraft({ ...draft, clearance_level: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                      style={{ background: 'rgba(15,23,42,0.03)', border: '1px solid rgba(0,102,255,0.2)', color: '#102a43', fontFamily: INTER }}>
                      <option value="">— Select level —</option>
                      {CLEARANCE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: US.textDim, fontFamily: CINZEL }}>Bio</label>
                    <textarea value={draft.bio} onChange={e => setDraft({ ...draft, bio: e.target.value })} maxLength={280} rows={2}
                      placeholder="Short bio (optional, max 280 chars)"
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none resize-none"
                      style={{ background: 'rgba(15,23,42,0.03)', border: '1px solid rgba(0,102,255,0.2)', color: '#102a43', fontFamily: INTER }} />
                    <div className="text-right mt-1"><span className="text-[10px]" style={{ color: US.textDim, fontFamily: CINZEL }}>{draft.bio.length}/280</span></div>
                  </div>

                  {accountError && <p className="text-xs" style={{ color: '#cc3300' }}>{accountError}</p>}

                  <div className="flex items-center gap-2">
                    <button onClick={handleSaveAccount} disabled={savingAccount}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-full font-bold text-xs transition-opacity disabled:opacity-50"
                      style={{ background: 'rgba(46,204,113,0.12)', border: '1px solid rgba(46,204,113,0.3)', color: US.green, fontFamily: CINZEL }}>
                      {savingAccount ? <Loader2 size={14} className="animate-spin" /> : <><Save size={14} /> Save</>}
                    </button>
                    <button onClick={() => { setEditingAccount(false); setAccountError(''); }}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-full font-bold text-xs transition-opacity"
                      style={{ background: 'transparent', border: `1px solid ${US.border}`, color: US.textDim, fontFamily: CINZEL }}>
                      <X size={14} /> Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Read-only tags */}
              {!editingAccount && (profile.official_title || profile.agency_id || profile.clearance_level) && (
                <div className="mt-4 pt-4 flex flex-wrap gap-1.5" style={{ borderTop: `1px solid ${US.border}` }}>
                  {profile.official_title && (
                    <span className="text-[9px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.2)', color: US.cyan, fontFamily: CINZEL }}>
                      {profile.official_title}
                    </span>
                  )}
                  {profile.agency_id && (
                    <span className="text-[9px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(0,102,255,0.1)', border: '1px solid rgba(0,102,255,0.2)', color: US.goldLight, fontFamily: CINZEL }}>
                      {profile.agency_id}
                    </span>
                  )}
                  {profile.clearance_level && (
                    <span className="text-[9px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(46,204,113,0.1)', border: '1px solid rgba(46,204,113,0.2)', color: US.green, fontFamily: CINZEL }}>
                      <Lock size={8} className="inline mr-1" />{profile.clearance_level}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Security & Authentication */}
          <SettingsSection icon={<Lock size={14} />} title="Security & Authentication">
            <MandatoryRow icon={<Fingerprint size={16} />} label="Biometric Verification" description="Fingerprint / Face ID is required before every ballot submission" />
            <ToggleRow icon={<Smartphone size={16} />} label="Auto Session Lock" description="Lock voting session after 10 minutes of inactivity" checked={settings.autoSessionLock} onChange={v => update('autoSessionLock', v)} />
            <InfoRow icon={<KeyRound size={16} />} label="Public Key Fingerprint" value={profile.key_fingerprint ? `${profile.key_fingerprint.slice(0, 24)}…` : 'Not configured'} status={profile.key_fingerprint ? 'VERIFIED' : 'PENDING'} statusColor={profile.key_fingerprint ? US.green : US.gold} isLast />
          </SettingsSection>

          {/* Notifications */}
          <SettingsSection icon={<Bell size={14} />} title="Notifications">
            <ToggleRow icon={<Bell size={16} />} label="Vote Receipt Alerts" description="Receive a confirmation notification after your ballot is sealed" checked={settings.voteReceiptAlerts} onChange={v => update('voteReceiptAlerts', v)} />
            <ToggleRow icon={<ShieldCheck size={16} />} label="Encryption Audit Notices" description="Get notified when your encryption keys are accessed or rotated" checked={settings.encryptionNotifications} onChange={v => update('encryptionNotifications', v)} isLast />
          </SettingsSection>

          {/* Privacy & Data */}
          <SettingsSection icon={<Eye size={14} />} title="Privacy & Data">
            <InfoRow icon={<FileText size={16} />} label="Ballot Anonymity" value="All votes are sealed and dissociated from your identity" status="ENFORCED" statusColor={US.green} />
            <InfoRow icon={<Globe size={16} />} label="Profile Visibility" value={profile.party_affiliation ? `Affiliation visible as ${profile.party_affiliation}` : 'Unaffiliated'} status="VISIBLE" statusColor={US.cyan} />
            <InfoRow icon={<EyeOff size={16} />} label="Vote History" value={profile.has_voted ? '1 ballot on record (anonymous)' : 'No ballots on record'} status={profile.has_voted ? 'SEALED' : 'EMPTY'} statusColor={profile.has_voted ? US.green : US.textDim} isLast />
          </SettingsSection>

          {/* Accessibility */}
          <SettingsSection icon={<Volume2 size={14} />} title="Accessibility">
            <ToggleRow icon={<Eye size={16} />} label="Large Text" description="Increase font size for ballot and interface text" checked={settings.largeText} onChange={v => update('largeText', v)} />
            <ToggleRow icon={<EyeOff size={16} />} label="High Contrast" description="Maximize contrast between text and background" checked={settings.highContrast} onChange={v => update('highContrast', v)} />
            <ToggleRow icon={<Volume2 size={16} />} label="Reduce Motion" description="Minimize animations and transitions" checked={settings.reduceMotion} onChange={v => update('reduceMotion', v)} isLast />
          </SettingsSection>

          {/* Session Info */}
          <div className="us-panel rounded-lg mb-5 overflow-hidden">
            <div className="px-5 py-3" style={{ borderBottom: `1px solid ${US.border}` }}>
              <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.textDim, fontFamily: CINZEL }}>
                Session Data
              </span>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: US.textDim, fontFamily: CINZEL }}>LAST SIGN-IN</span>
                <span className="text-xs" style={{ color: '#102a43', fontFamily: INTER }}>{sessionInfo.lastSignIn || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: US.textDim, fontFamily: CINZEL }}>SESSION EXPIRES</span>
                <span className="text-xs" style={{ color: '#102a43', fontFamily: INTER }}>{sessionInfo.expiresAt || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: US.textDim, fontFamily: CINZEL }}>RECORD ID</span>
                <span className="text-xs" style={{ color: US.textDim, fontFamily: CINZEL }}>{recordHash.toUpperCase()}</span>
              </div>
            </div>
          </div>

          {/* Sign Out */}
          <div className="rounded-lg mb-5 overflow-hidden" style={{ background: 'linear-gradient(135deg, rgba(12,12,16,0.9) 0%, rgba(6,6,8,0.8) 100%)', border: '1px solid rgba(179,25,66,0.3)' }}>
            <div className="px-5 py-3 flex items-center gap-2" style={{ background: 'rgba(179,25,66,0.08)', borderBottom: '1px solid rgba(179,25,66,0.2)' }}>
              <AlertCircle size={14} style={{ color: '#cc3300' }} />
              <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#cc3300', fontFamily: CINZEL }}>
                Sign Out
              </span>
            </div>
            <div className="p-5">
              {!confirmSignOut ? (
                <button onClick={() => setConfirmSignOut(true)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider transition-opacity w-full sm:w-auto justify-center"
                  style={{ background: 'rgba(179,25,66,0.1)', border: '1px solid rgba(179,25,66,0.4)', color: '#cc3300', fontFamily: CINZEL }}>
                  <LogOut size={15} /> Sign Out
                </button>
              ) : (
                <div>
                  <p className="text-sm mb-4" style={{ color: '#102a43', fontFamily: INTER }}>
                    Are you sure you want to sign out? You will need to sign back in to cast or view ballots.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <button onClick={handleSignOut} disabled={loadingSignOut}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider transition-opacity disabled:opacity-50"
                      style={{ background: 'rgba(179,25,66,0.15)', border: '1px solid rgba(179,25,66,0.5)', color: '#cc3300', fontFamily: CINZEL }}>
                      {loadingSignOut ? <Loader2 size={15} className="animate-spin" /> : <><Check size={15} /> Yes, Sign Out</>}
                    </button>
                    <button onClick={() => setConfirmSignOut(false)}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs uppercase tracking-wider transition-opacity"
                      style={{ background: 'transparent', border: `1px solid ${US.border}`, color: US.textDim, fontFamily: CINZEL }}>
                      <X size={15} /> Cancel
                    </button>
                  </div>
                </div>
              )}
              {!confirmSignOut && (
                <p className="text-[11px] mt-3" style={{ color: US.textDim, fontFamily: INTER }}>
                  Signing out locks your session. You will need to re-authenticate to cast or view ballots.
                </p>
              )}
            </div>
          </div>

          {/* Legal + Account */}
          <div className="us-panel rounded-lg mb-5 overflow-hidden">
            <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: `1px solid ${US.border}` }}>
              <FileText size={14} style={{ color: US.gold }} />
              <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                Legal &amp; Account
              </span>
            </div>
            <button
              onClick={onOpenPrivacy}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-white/[0.04]"
              style={{ borderBottom: `1px solid ${US.border}` }}
            >
              <FileText size={16} style={{ color: US.gold }} />
              <span className="flex-1 text-sm font-semibold" style={{ color: '#102a43', fontFamily: INTER }}>Privacy Policy</span>
              <ChevronRight size={15} style={{ color: US.textDim }} />
            </button>
            <button
              onClick={onOpenTerms}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-white/[0.04]"
              style={{ borderBottom: `1px solid ${US.border}` }}
            >
              <FileText size={16} style={{ color: US.gold }} />
              <span className="flex-1 text-sm font-semibold" style={{ color: '#102a43', fontFamily: INTER }}>Terms of Service</span>
              <ChevronRight size={15} style={{ color: US.textDim }} />
            </button>
            <button
              onClick={() => onOpenDeleteAccount?.()}
              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-error-50/50"
            >
              <Trash2 size={16} className="text-error-600" />
              <span className="flex-1 text-sm font-semibold text-error-600" style={{ fontFamily: INTER }}>Delete Account</span>
              <ChevronRight size={15} style={{ color: US.textDim }} />
            </button>
          </div>
        </div>

        {/* Watermark */}
        <div className="fixed bottom-3 right-3 pointer-events-none" style={{ opacity: 0.04 }}>
          <ShieldCheck size={120} style={{ color: US.gold }} />
        </div>
      </div>
    </div>
  );
}

/* ── Sub-components ────────────────────────────────────────────────── */

function EditField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div>
      <label className="block text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: US.textDim, fontFamily: CINZEL }}>
        {label}
      </label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
        style={{ background: 'rgba(15,23,42,0.06)', border: '1px solid rgba(0,102,255,0.2)', color: '#102a43', fontFamily: INTER }} />
    </div>
  );
}

function SettingsSection({ icon, title, children }: {
  icon: React.ReactNode; title: string; children: React.ReactNode;
}) {
  return (
    <div className="us-panel rounded-lg mb-5 overflow-hidden">
      <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: `1px solid ${US.border}` }}>
        <span style={{ color: US.gold }}>{icon}</span>
        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
          {title}
        </span>
      </div>
      <div>{children}</div>
    </div>
  );
}

function MandatoryRow({ icon, label, description }: {
  icon: React.ReactNode; label: string; description: string;
}) {
  return (
    <div className="px-5 py-4 flex items-center gap-4" style={{ borderBottom: `1px solid ${US.border}` }}>
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
        style={{ background: 'rgba(46,204,113,0.08)', border: '1px solid rgba(46,204,113,0.12)' }}>
        <span style={{ color: US.green }}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold" style={{ color: '#102a43', fontFamily: INTER }}>{label}</p>
        <p className="text-[11px] mt-0.5" style={{ color: US.textDim, fontFamily: INTER }}>{description}</p>
      </div>
      <span className="flex-shrink-0 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
        style={{ background: 'rgba(46,204,113,0.1)', border: '1px solid rgba(46,204,113,0.25)', color: US.green, fontFamily: CINZEL }}>
        <Lock size={9} /> Required
      </span>
    </div>
  );
}

function ToggleRow({ icon, label, description, checked, onChange, isLast }: {
  icon: React.ReactNode; label: string; description: string; checked: boolean; onChange: (v: boolean) => void; isLast?: boolean;
}) {
  return (
    <div className="px-5 py-4 flex items-center gap-4" style={{ borderBottom: isLast ? 'none' : `1px solid ${US.border}` }}>
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
        style={{ background: 'rgba(0,102,255,0.08)', border: '1px solid rgba(0,102,255,0.12)' }}>
        <span style={{ color: US.gold }}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold" style={{ color: '#102a43', fontFamily: INTER }}>{label}</p>
        <p className="text-[11px] mt-0.5" style={{ color: US.textDim, fontFamily: INTER }}>{description}</p>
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
      className="relative flex-shrink-0 transition-colors"
      style={{
        width: 42,
        height: 24,
        background: checked ? 'rgba(0,102,255,0.25)' : 'rgba(15,23,42,0.06)',
        border: `1px solid ${checked ? 'rgba(0,102,255,0.5)' : 'rgba(15,23,42,0.12)'}`,
        borderRadius: 12,
        cursor: 'pointer',
      }}
    >
      <span
        className="absolute top-0.5 transition-all"
        style={{
          width: 18,
          height: 18,
          background: checked ? US.gold : 'rgba(255,255,255,0.4)',
          borderRadius: '50%',
          left: checked ? 21 : 2,
          boxShadow: checked ? `0 0 8px ${US.gold}80` : 'none',
        }}
      />
    </button>
  );
}

function InfoRow({ icon, label, value, status, statusColor, isLast }: {
  icon: React.ReactNode; label: string; value: string; status: string; statusColor: string; isLast?: boolean;
}) {
  return (
    <div className="px-5 py-4" style={{ borderBottom: isLast ? 'none' : `1px solid ${US.border}` }}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.12)' }}>
            <span style={{ color: US.cyan }}>{icon}</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold" style={{ color: '#102a43', fontFamily: INTER }}>{label}</p>
            <p className="text-[11px] mt-0.5" style={{ color: US.textDim, fontFamily: INTER }}>{value}</p>
          </div>
        </div>
        <span className="flex-shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
          style={{ background: `${statusColor}15`, border: `1px solid ${statusColor}30`, color: statusColor, fontFamily: CINZEL }}>
          {status}
        </span>
      </div>
    </div>
  );
}
