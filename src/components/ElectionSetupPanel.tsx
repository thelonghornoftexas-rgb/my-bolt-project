import { useState, useEffect, useCallback } from 'react';
import { Settings, Upload, Trash2, Bell, Crown, Check, Loader2, AlertTriangle, UserPlus, KeyRound } from 'lucide-react';
import {
  fetchElectionSettings, saveElectionSettings, triggerDataWipe, triggerReminders, supabase,
} from '@/lib/supabase';
import { parseRosterCsv, TIER_INFO, FREE_TIER_VOTER_CAP, type ElectionTier, type EligibilityMode, type VotingMode, type SecurityLevel } from '@/lib/rcv';

const ELECTION_ID = 'student-council-2026';

interface Props {
  rosterCount: number;
  onRefresh: () => void;
}

export default function ElectionSetupPanel({ rosterCount, onRefresh }: Props) {
  const [settings, setSettings] = useState<{
    voting_mode: VotingMode;
    eligibility_mode: EligibilityMode;
    allowed_domain: string | null;
    tier: ElectionTier;
    roster_wiped: boolean;
    sso_enabled: boolean;
    sso_provider: 'google' | null;
    security_level: SecurityLevel;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [wiping, setWiping] = useState(false);
  const [wipeConfirm, setWipeConfirm] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [remindMsg, setRemindMsg] = useState<string | null>(null);
  const [manualVoter, setManualVoter] = useState('');
  const [addingVoter, setAddingVoter] = useState(false);

  const load = useCallback(async () => {
    const s = await fetchElectionSettings(ELECTION_ID);
    if (s) {
      setSettings({
        voting_mode: s.voting_mode,
        eligibility_mode: s.eligibility_mode,
        allowed_domain: s.allowed_domain,
        tier: s.tier,
        roster_wiped: s.roster_wiped,
        sso_enabled: s.sso_enabled ?? false,
        sso_provider: s.sso_provider ?? null,
        security_level: s.security_level ?? 'high',
      });
    } else {
      setSettings({ voting_mode: 'standard', eligibility_mode: 'open', allowed_domain: null, tier: 'free', roster_wiped: false, sso_enabled: false, sso_provider: null, security_level: 'high' });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function update(patch: Partial<NonNullable<typeof settings>>) {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    setSaving(true);
    const { error } = await saveElectionSettings({
      election_id: ELECTION_ID,
      voting_mode: next.voting_mode,
      eligibility_mode: next.eligibility_mode,
      allowed_domain: next.eligibility_mode === 'domain' ? next.allowed_domain : null,
      tier: next.tier,
      sso_enabled: next.sso_enabled,
      sso_provider: next.sso_provider,
      security_level: next.security_level,
    });
    setSaving(false);
    if (error) {
      setUploadMsg(`Could not save: ${error}`);
      return;
    }
    setSavedFlash(true);
    setUploadMsg(null);
    setTimeout(() => setSavedFlash(false), 1500);
    onRefresh();
  }

  async function handleCsvUpload(file: File) {
    setUploading(true);
    setUploadMsg(null);
    try {
      const text = await file.text();
      const voters = parseRosterCsv(text);
      if (voters.length === 0) {
        setUploadMsg('No voters found — use one "email-or-id,segment" per line.');
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setUploadMsg('Sign in as an election admin to upload the voter list.');
        return;
      }
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/upload-roster`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ electionId: ELECTION_ID, voters }),
      });
      if (!res.ok) {
        setUploadMsg(`Upload failed (${res.status}).`);
        return;
      }
      const body = await res.json();
      setUploadMsg(body.error ?? `Added ${body.uploaded ?? voters.length} eligible voters.`);
      onRefresh();
    } catch {
      setUploadMsg('Could not read that file.');
    } finally {
      setUploading(false);
    }
  }

  async function handleAddVoter() {
    const voterKey = manualVoter.trim().toLowerCase();
    if (!voterKey) return;
    setAddingVoter(true);
    setUploadMsg(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setUploadMsg('Sign in as an election admin to add voters.');
        return;
      }
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/upload-roster`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ electionId: ELECTION_ID, voters: [{ voterKey, segment: null }] }),
      });
      if (!res.ok) {
        setUploadMsg(`Could not add the voter (${res.status}).`);
        return;
      }
      const body = await res.json();
      setUploadMsg(body.error ?? `Added ${voterKey} to the voter list.`);
      setManualVoter('');
      onRefresh();
    } catch {
      setUploadMsg('Could not add the voter. Check your connection and try again.');
    } finally {
      setAddingVoter(false);
    }
  }

  async function handleWipe() {
    setWiping(true);
    const { error } = await triggerDataWipe(ELECTION_ID);
    setWiping(false);
    setWipeConfirm(false);
    if (error) {
      setUploadMsg(error);
      return;
    }
    setSettings(s => (s ? { ...s, roster_wiped: true } : s));
    onRefresh();
  }

  async function handleRemind() {
    setReminding(true);
    setRemindMsg(null);
    const { reminded, error } = await triggerReminders(ELECTION_ID);
    setReminding(false);
    setRemindMsg(error ?? `Reminders queued for ${reminded} eligible voter${reminded === 1 ? '' : 's'} who has not voted yet.`);
  }

  if (!settings) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 shadow-sm flex items-center gap-2">
        <Loader2 size={16} className="animate-spin text-primary-500" />
        <p className="text-xs text-slate-400">Loading election settings…</p>
      </div>
    );
  }

  const tierInfo = TIER_INFO[settings.tier];
  const overCap = tierInfo.voterCap !== null && rosterCount > tierInfo.voterCap;

  return (
    <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden mb-4 shadow-sm">
      <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Settings size={16} className="text-primary-600" /> Election Setup
        </p>
        {saving ? (
          <Loader2 size={14} className="animate-spin text-primary-500" />
        ) : savedFlash ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-success-600"><Check size={12} /> Saved</span>
        ) : null}
      </div>

      <div className="p-5 space-y-5">
        {/* Security level */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Security level</p>
          <div className="grid grid-cols-2 gap-2">
            <SecurityLevelButton
              active={settings.security_level === 'high'}
              onClick={() => update({ security_level: 'high' })}
              title="High Security"
              subtitle="Camera & mic environment scan, identity checks, live monitoring"
            />
            <SecurityLevelButton
              active={settings.security_level === 'simple'}
              onClick={() => update({ security_level: 'simple' })}
              title="Simple Voting"
              subtitle="Fast & friendly — sign in and vote. Ballots stay encrypted"
            />
          </div>
          <p className="text-xs mt-2 leading-relaxed text-slate-400">
            {settings.security_level === 'high'
              ? 'Voters complete the full verification pipeline before their ballot. Best for formal or high-stakes elections.'
              : 'Voters sign in and vote right away — no camera scan, identity step, or live monitoring. The ballot is still encrypted and double-voting is still prevented. Best for class votes, clubs, and quick polls.'}
          </p>
        </div>

        {/* Tier / plan */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Plan</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(TIER_INFO) as ElectionTier[]).map(t => {
              const info = TIER_INFO[t];
              const active = settings.tier === t;
              return (
                <button
                  key={t}
                  onClick={() => update({ tier: t })}
                  className={`rounded-xl p-3 text-left transition-all border-2 ${
                    active ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {t !== 'free' && <Crown size={12} className="text-primary-600" />}
                    <span className={`text-xs font-bold tracking-wide ${active ? 'text-primary-700' : 'text-slate-600'}`}>
                      {info.label}
                    </span>
                  </div>
                  <p className="text-[11px] mt-1 text-slate-400 leading-snug">
                    {info.voterCap ? `${info.voterCap} voters` : 'Unlimited voters'}
                  </p>
                </button>
              );
            })}
          </div>
          {overCap && (
            <p className="flex items-center gap-1.5 text-xs mt-2 text-warning-700">
              <AlertTriangle size={13} />
              {rosterCount} voters exceeds the Free tier cap of {FREE_TIER_VOTER_CAP}. Upgrade to Pro for unlimited voters.
            </p>
          )}
        </div>

        {/* Voting mode */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Voting mode</p>
          <div className="grid grid-cols-2 gap-2">
            <ModeButton
              active={settings.voting_mode === 'standard'}
              disabled={false}
              onClick={() => update({ voting_mode: 'standard' })}
              title="Standard (Single-Choice)"
              subtitle="Pick one candidate"
            />
            <ModeButton
              active={settings.voting_mode === 'ranked_choice'}
              disabled={settings.tier === 'free'}
              onClick={() => update({ voting_mode: 'ranked_choice' })}
              title="Ranked-Choice (RCV)"
              subtitle="Rank 1st, 2nd, 3rd… · IRV tally"
              locked={settings.tier === 'free'}
            />
          </div>
          {settings.tier === 'free' && (
            <p className="text-xs mt-1.5 text-slate-400">
              Ranked-Choice is a Pro feature — switch the plan above to unlock.
            </p>
          )}
        </div>

        {/* Eligibility */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Who can vote</p>
          <div className="grid grid-cols-3 gap-2">
            <ModeButton
              active={settings.eligibility_mode === 'open'}
              disabled={false}
              onClick={() => update({ eligibility_mode: 'open' })}
              title="Open"
              subtitle="Anyone registered"
            />
            <ModeButton
              active={settings.eligibility_mode === 'domain'}
              disabled={false}
              onClick={() => update({ eligibility_mode: 'domain' })}
              title="Email domain"
              subtitle="e.g. @school.edu"
            />
            <ModeButton
              active={settings.eligibility_mode === 'roster'}
              disabled={false}
              onClick={() => update({ eligibility_mode: 'roster' })}
              title="Roster (CSV)"
              subtitle="Uploaded list"
            />
          </div>
          {settings.eligibility_mode === 'domain' && (
            <input
              value={settings.allowed_domain ?? ''}
              onChange={e => setSettings(s => (s ? { ...s, allowed_domain: e.target.value } : s))}
              onBlur={() => update({ allowed_domain: settings.allowed_domain })}
              placeholder="school.edu"
              className="w-full mt-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-700 outline-none focus:border-accent-400 transition-colors"
            />
          )}
        </div>

        {/* SSO / Single Sign-On */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Student sign-in method</p>
          <div className="rounded-xl border-2 border-slate-200 bg-white p-4 transition-all">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors ${
                  settings.sso_enabled ? 'bg-accent-50 text-accent-600' : 'bg-slate-100 text-slate-400'
                }`}>
                  <KeyRound size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-700">Google SSO for Students</p>
                  <p className="text-xs text-slate-400 leading-snug">
                    Let students sign in with their school Google account instead of creating a username.
                  </p>
                </div>
              </div>
              <button
                onClick={() => update({
                  sso_enabled: !settings.sso_enabled,
                  sso_provider: !settings.sso_enabled ? 'google' : null,
                })}
                className={`relative w-12 h-7 rounded-full flex-shrink-0 transition-colors ${
                  settings.sso_enabled ? 'bg-accent-500' : 'bg-slate-200'
                }`}
                aria-pressed={settings.sso_enabled}
                aria-label="Toggle Google SSO"
              >
                <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  settings.sso_enabled ? 'translate-x-5' : ''
                }`} />
              </button>
            </div>
            {settings.sso_enabled && (
              <div className="mt-3 pt-3 border-t border-slate-100 space-y-2" style={{ animation: 'fade-in-up 0.2s ease' }}>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Students will see a <span className="font-semibold">&ldquo;Sign in with Google&rdquo;</span> button on the
                  login screen. Their school email address is used for eligibility checks &mdash; pair this with
                  the <span className="font-semibold">Email domain</span> eligibility mode above to restrict
                  voting to <span className="font-mono">@your-school.edu</span> addresses.
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-1 rounded-lg bg-accent-50 text-accent-600 font-semibold">Google</span>
                  <span className="text-slate-400">&middot;</span>
                  <span className="text-slate-500">Best for schools using Google Workspace for Education</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Voter list — registration is required to vote, so always shown */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Registered voters</p>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm text-slate-600">
              {settings.roster_wiped
                ? 'Roster purged — this election\u2019s voter list has been permanently deleted.'
                : `${rosterCount} eligible voter${rosterCount === 1 ? '' : 's'} on the roster.`}
            </p>
            {!settings.roster_wiped && (
              <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors bg-primary-50 text-primary-700 hover:bg-primary-100">
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                Upload CSV
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) handleCsvUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          <p className="text-xs mt-2 leading-relaxed text-slate-400">
            Only voters on this list can cast a ballot. Upload a CSV or add usernames one at a time below — one voter per line as <span className="font-mono">email-or-id,segment</span>. The list is stored privately and purged with one click after the election.
          </p>

          {!settings.roster_wiped && (
            <form
              onSubmit={e => { e.preventDefault(); handleAddVoter(); }}
              className="mt-3 flex items-center gap-2"
            >
              <input
                value={manualVoter}
                onChange={e => setManualVoter(e.target.value)}
                placeholder="Add a voter by username"
                className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-700 outline-none focus:border-accent-400 transition-colors"
              />
              <button
                type="submit"
                disabled={addingVoter || manualVoter.trim().length === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {addingVoter ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                Add
              </button>
            </form>
          )}
          {uploadMsg && <p className="text-xs mt-2 text-slate-500">{uploadMsg}</p>}

          {!settings.roster_wiped && rosterCount > 0 && (
            <div className="mt-3">
                {wipeConfirm ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={handleWipe}
                      disabled={wiping}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-error-50 text-error-600 hover:bg-error-100 transition-colors"
                    >
                      {wiping ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      Yes, permanently delete the voter list
                    </button>
                    <button
                      onClick={() => setWipeConfirm(false)}
                      className="px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setWipeConfirm(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-error-50 text-error-600 hover:bg-error-100 transition-colors"
                  >
                    <Trash2 size={14} />
                    Purge voter list
                  </button>
                )}
              </div>
            )}
          </div>

        {/* Reminders */}
        {!settings.roster_wiped && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handleRemind}
                disabled={reminding || rosterCount === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-accent-50 text-accent-600 hover:bg-accent-100"
              >
                {reminding ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
                Remind non-voters
              </button>
              {remindMsg && <p className="text-xs text-slate-500">{remindMsg}</p>}
            </div>
            <p className="text-xs mt-2 leading-relaxed text-slate-400">
              Sends reminders only to eligible voters who have not cast a ballot. No reminder is ever linked to a ballot.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ModeButton({ active, disabled, onClick, title, subtitle, locked }: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  title: string;
  subtitle: string;
  locked?: boolean;
}) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`rounded-xl p-3 text-left transition-all border-2 ${
        active ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <p className={`text-xs font-bold tracking-wide ${active ? 'text-primary-700' : 'text-slate-600'}`}>
        {title}{locked ? ' · PRO' : ''}
      </p>
      <p className="text-[11px] mt-0.5 text-slate-400">{subtitle}</p>
    </button>
  );
}

function SecurityLevelButton({ active, onClick, title, subtitle }: {
  active: boolean;
  onClick: () => void;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl p-3 text-left transition-all border-2 ${
        active ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <p className={`text-xs font-bold tracking-wide ${active ? 'text-primary-700' : 'text-slate-600'}`}>{title}</p>
      <p className="text-[11px] mt-0.5 text-slate-400 leading-snug">{subtitle}</p>
    </button>
  );
}
