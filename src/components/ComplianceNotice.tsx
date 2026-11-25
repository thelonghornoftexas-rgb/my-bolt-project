import { ShieldCheck, Landmark, Lock } from 'lucide-react';

// Shared governance/compliance notice. Rendered in onboarding and footers.
// States the platform's independence from government elections and the
// privacy posture for minor participants (FERPA data minimization).
export default function ComplianceNotice({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-1.5">
        <Landmark size={12} className="flex-shrink-0 mt-0.5" />
        <span>
          CivicPulse is an independent voting platform for schools and private
          organizations. It is not affiliated with any government election
          authority and is not for use in public elections.
        </span>
      </p>
    );
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600 flex-shrink-0">
          <Landmark size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-800">Platform governance notice</p>
          <p className="text-xs text-slate-500 leading-relaxed mt-1">
            CivicPulse is an independent voting platform for high schools,
            colleges, and private organizations. It is not affiliated with any
            government election authority, and ballots cast here have no
            connection to any public, municipal, state, or national election.
          </p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-success-50 flex items-center justify-center text-success-600 flex-shrink-0">
          <Lock size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-800">Student privacy (FERPA-safe)</p>
          <p className="text-xs text-slate-500 leading-relaxed mt-1">
            For high school elections we collect the minimum data needed to
            verify eligibility — no birthdates, no exact ages, no ad tracking,
            no third-party analytics. Voter lists are purged automatically
            after results are certified. Participants under 13 require
            school/parental consent per your institution's policy; age signals
            from the App Store or Google Play are honored where provided.
          </p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent-50 flex items-center justify-center text-accent-600 flex-shrink-0">
          <ShieldCheck size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-800">Verifiable &amp; anonymous</p>
          <p className="text-xs text-slate-500 leading-relaxed mt-1">
            Ballots are encrypted on your device and can only be counted as a
            combined total — never opened individually. You receive a receipt
            to confirm your ballot was included.
          </p>
        </div>
      </div>
    </div>
  );
}
