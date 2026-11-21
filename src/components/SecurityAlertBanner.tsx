import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ShieldAlert, ShieldX, Lock, LogOut, Mail, X } from 'lucide-react';

interface SecurityAlert {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  alert_type: string;
  message: string;
  created_at: string;
  resolved: boolean;
}

const SEVERITY_STYLES: Record<SecurityAlert['severity'], { bg: string; border: string; icon: JSX.Element; label: string }> = {
  critical: {
    bg: 'bg-error-50',
    border: 'border-error-500',
    icon: <ShieldX className="h-6 w-6 text-error-600" />,
    label: 'CRITICAL — ACCOUNT LIKELY COMPROMISED',
  },
  high: {
    bg: 'bg-warning-50',
    border: 'border-warning-500',
    icon: <ShieldAlert className="h-6 w-6 text-warning-600" />,
    label: 'HIGH — SUSPICIOUS ACTIVITY DETECTED',
  },
  medium: {
    bg: 'bg-warning-50',
    border: 'border-warning-400',
    icon: <ShieldAlert className="h-6 w-6 text-warning-600" />,
    label: 'MEDIUM — UNUSUAL ACTIVITY',
  },
  low: {
    bg: 'bg-accent-50',
    border: 'border-accent-300',
    icon: <ShieldAlert className="h-6 w-6 text-accent-600" />,
    label: 'NOTICE',
  },
};

export default function SecurityAlertBanner() {
  const [alert, setAlert] = useState<SecurityAlert | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function loadLatestAlert() {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (!userId) return;

      const { data } = await supabase
        .from('security_alerts')
        .select('*')
        .eq('user_id', userId)
        .eq('resolved', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) setAlert(data as SecurityAlert);

      // Live-update if a new alert fires while the voter is on the page
      channel = supabase
        .channel('security_alerts_realtime')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'security_alerts', filter: `user_id=eq.${userId}` },
          (payload) => {
            setAlert(payload.new as SecurityAlert);
            setDismissed(false);
          }
        )
        .subscribe();
    }

    loadLatestAlert();
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  if (!alert || dismissed) return null;

  const style = SEVERITY_STYLES[alert.severity];
  const isCritical = alert.severity === 'critical';

  const handleSecureAccount = async () => {
    // Force a full sign-out of every session, then send to password reset.
    await supabase.auth.signOut({ scope: 'global' });
    window.location.href = '/reset-password?reason=security_alert';
  };

  return (
    <div className={`w-full border-2 ${style.border} ${style.bg} px-4 py-4 sm:px-6`} role="alert" aria-live="assertive">
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {style.icon}
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-slate-900">{style.label}</p>
              <p className="mt-1 text-sm text-slate-600">{alert.message}</p>
            </div>
          </div>
          {!isCritical && (
            <button onClick={() => setDismissed(true)} className="text-slate-400 hover:text-slate-700" aria-label="Dismiss">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {isCritical && (
          <div className="mt-2 rounded-md border border-error-100 bg-white p-4">
            <p className="mb-3 font-mono text-xs font-bold uppercase tracking-widest text-slate-900">
              If this account is compromised, do this now:
            </p>
            <ol className="ml-1 space-y-2 text-sm text-slate-600">
              <li className="flex gap-2">
                <LogOut className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Sign out everywhere.</strong> Click "Secure My Account" below — this immediately ends every
                  active session on every device.
                </span>
              </li>
              <li className="flex gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Set a new password</strong> — use a unique password you haven't used anywhere else, and turn
                  on two-factor authentication if you haven't already.
                </span>
              </li>
              <li className="flex gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Review your vote history</strong> in Account → Voting Activity. If you see a vote you did not
                  cast, report it immediately using the link below — do not wait.
                </span>
              </li>
              <li className="flex gap-2">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Contact election support</strong> at{' '}
                  <a href="mailto:security@votenandi.gov" className="underline">
                    security@votenandi.gov
                  </a>{' '}
                  so this can be flagged and investigated, especially if a ballot was cast without your authorization.
                </span>
              </li>
            </ol>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                onClick={handleSecureAccount}
                className="rounded-md border border-error-500 bg-error-500 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-primary-900 hover:bg-error-600"
              >
                Secure My Account Now
              </button>
              <a
                href="/account/voting-activity"
                className="rounded-md border border-slate-300 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900"
              >
                Review Voting Activity
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
