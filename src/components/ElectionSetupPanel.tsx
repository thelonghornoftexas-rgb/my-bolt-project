import { useState, useEffect, useCallback } from 'react';
import { Settings, Upload, Trash2, Bell, Crown, Check, Loader2, AlertTriangle } from 'lucide-react';
import {
  fetchElectionSettings, saveElectionSettings, triggerDataWipe, triggerReminders,
} from '@/lib/supabase';
import { parseRosterCsv, TIER_INFO, FREE_TIER_VOTER_CAP, type ElectionTier, type EligibilityMode, type VotingMode } from '@/lib/rcv';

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
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [wiping, setWiping] = useState(false);
  const [wipeConfirm, setWipeConfirm] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [remindMsg, setRemindMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const s = await fetchElectionSettings(ELECTION_ID);
    if (s) {
      setSettings({
        voting_mode: s.voting_mode,
        eligibility_mode: s.eligibility_mode,
        allowed_domain: s.allowed_domain,
        tier: s.tier,
        roster_wiped: s.roster_wiped,
      });
    } else {
      setSettings({ voting_mode: 'standard', eligibility_mode: 'open', allowed_domain: null, tier: 'free', roster_wiped: false });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function update(patch: Partial<NonNullable<typeof settings>>) {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    setSaving(true);
    await saveElectionSettings({
      election_id: ELECTION_ID,
      voting_mode: next.voting_mode,
      eligibility_mode: next.eligibility_mode,
      allowed_domain: next.eligibility_mode === 'domain' ? next.allowed_domain : null,
      tier: next.tier,
    });
    setSaving(false);
    setSavedFlash(true);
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
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vote-tally/upload-roster`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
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
      <div className="rounded-lg p-4 mb-4 sm:mb-6 flex items-center gap-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
        <Loader2 size={16} className="animate-spin" style={{ color: '#c9a84c' }} />
        <p className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Loading election settings…</p>
      </div>
    );
  }

  const tierInfo = TIER_INFO[settings.tier];
  const overCap = tierInfo.voterCap !== null && rosterCount > tierInfo.voterCap;

  return (
    <div className="rounded-lg overflow-hidden mb-4 sm:mb-6" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(201,168,76,0.15)' }}>
      <div className="px-3 sm:px-5 py-3 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.12)' }}>
        <div className="flex items-center gap-2">
          <Settings size={14} style={{ color: 'rgba(201,168,76,0.85)' }} />
          <p className="font-cinzel text-[10px] sm:text-xs tracking-widest" style={{ color: 'rgba(201,168,76,0.85)' }}>
            ELECTION SETUP
          </p>
        </div>
        {saving ? (
          <Loader2 size={12} className="animate-spin" style={{ color: '#c9a84c' }} />
        ) : savedFlash ? (
          <span className="flex items-center gap-1 text-[10px]" style={{ color: '#2ecc71' }}><Check size={12} /> SAVED</span>
        ) : null}
      </div>

      <div className="p-3 sm:p-4 space-y-4">
        {/* Tier / plan */}
        <div>
          <p className="text-[10px] uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>Plan</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(TIER_INFO) as ElectionTier[]).map(t => {
              const info = TIER_INFO[t];
              const active = settings.tier === t;
              return (
                <button
                  key={t}
                  onClick={() => update({ tier: t })}
                  className="rounded-lg p-2.5 text-left transition-all"
                  style={{
                    background: active ? 'rgba(201,168,76,0.12)' : 'rgba(255,255,255,0.03)',
                    border: active ? '1.5px solid #c9a84c' : '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    {t !== 'free' && <Crown size={11} style={{ color: '#c9a84c' }} />}
                    <span className="font-cinzel text-[10px] font-bold tracking-wider" style={{ color: active ? '#c9a84c' : 'rgba(255,255,255,0.6)' }}>
                      {info.label}
                    </span>
                  </div>
                  <p className="text-[9px] mt-1 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>
                    {info.voterCap ? `${info.voterCap} voters` : 'Unlimited voters'}
                  </p>
                </button>
              );
            })}
          </div>
          {overCap && (
            <p className="flex items-center gap-1.5 text-[10px] mt-2" style={{ color: '#e0a855' }}>
              <AlertTriangle size={11} />
              {rosterCount} voters exceeds the Free tier cap of {FREE_TIER_VOTER_CAP}. Upgrade to Pro for unlimited voters.
            </p>
          )}
        </div>

        {/* Voting mode */}
        <div>
          <p className="text-[10px] uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>Voting mode</p>
          <div className="grid grid-cols-2 gap-2">
            <ModeButton
              active={settings.voting_mode === 'standard'}
              disabled={settings.tier === 'free'}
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
            <p className="text-[9px] mt-1.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
              RCV and roster controls are Pro features — switch the plan above to unlock.
            </p>
          )}
        </div>

        {/* Eligibility */}
        <div>
          <p className="text-[10px] uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>Who can vote</p>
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
              subtitle="e.g. @university.edu"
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
              placeholder="university.edu"
              className="w-full mt-2 px-3 py-2 rounded font-mono text-xs outline-none"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(201,168,76,0.3)', color: '#c9a84c' }}
            />
          )}
        </div>

        {/* Roster upload + wipe */}
        {settings.eligibility_mode === 'roster' && (
          <div className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.55)' }}>
                {settings.roster_wiped
                  ? 'Roster purged — this election\u2019s voter list has been permanently deleted.'
                  : `${rosterCount} eligible voter${rosterCount === 1 ? '' : 's'} on the roster.`}
              </p>
              {!settings.roster_wiped && (
                <label className="flex items-center gap-1.5 px-3 py-2 rounded text-[11px] cursor-pointer transition-colors"
                  style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c' }}>
                  {uploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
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
            <p className="text-[9px] mt-2 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>
              One voter per line: <span className="font-mono">email-or-id,segment</span> — segments like Freshman or Engineering assign sub-ballots. The list is stored privately and purged with one click after the election.
            </p>
            {uploadMsg && <p className="text-[10px] mt-2" style={{ color: 'rgba(255,255,255,0.55)' }}>{uploadMsg}</p>}

            {!settings.roster_wiped && rosterCount > 0 && (
              <div className="mt-3">
                {wipeConfirm ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={handleWipe}
                      disabled={wiping}
                      className="flex items-center gap-1.5 px-3 py-2 rounded text-[11px]"
                      style={{ background: 'rgba(224,85,85,0.15)', color: '#e05555' }}
                    >
                      {wiping ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                      Yes, permanently delete the voter list
                    </button>
                    <button
                      onClick={() => setWipeConfirm(false)}
                      className="px-3 py-2 rounded text-[11px]"
                      style={{ color: 'rgba(255,255,255,0.5)' }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setWipeConfirm(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded text-[11px]"
                    style={{ background: 'rgba(224,85,85,0.08)', color: '#e05555' }}
                  >
                    <Trash2 size={12} />
                    Purge voter list
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Reminders */}
        {settings.eligibility_mode === 'roster' && !settings.roster_wiped && (
          <div className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handleRemind}
                disabled={reminding || rosterCount === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded text-[11px] transition-colors"
                style={{
                  background: rosterCount > 0 ? 'rgba(74,144,217,0.15)' : 'rgba(255,255,255,0.04)',
                  color: rosterCount > 0 ? '#4a90d9' : 'rgba(255,255,255,0.3)',
                  cursor: reminding || rosterCount === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                {reminding ? <Loader2 size={12} className="animate-spin" /> : <Bell size={12} />}
                Remind non-voters
              </button>
              {remindMsg && <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.55)' }}>{remindMsg}</p>}
            </div>
            <p className="text-[9px] mt-2 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>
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
      className="rounded-lg p-2.5 text-left transition-all"
      style={{
        background: active ? 'rgba(201,168,76,0.12)' : 'rgba(255,255,255,0.03)',
        border: active ? '1.5px solid #c9a84c' : '1px solid rgba(255,255,255,0.08)',
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      <p className="font-cinzel text-[10px] font-bold tracking-wider" style={{ color: active ? '#c9a84c' : 'rgba(255,255,255,0.6)' }}>
        {title}{locked ? ' · PRO' : ''}
      </p>
      <p className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>{subtitle}</p>
    </button>
  );
}
