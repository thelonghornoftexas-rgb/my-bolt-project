import { Link2 } from 'lucide-react';
import { setConsent } from '@/lib/analytics';

interface Props {
  onOpenCookies: () => void;
  onChoose: (value: 'accepted' | 'declined') => void;
}

export default function CookieBanner({ onOpenCookies, onChoose }: Props) {
  function choose(value: 'accepted' | 'declined') {
    setConsent(value);
    onChoose(value);
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[75] px-3 pb-3 sm:px-4 sm:pb-4" role="dialog" aria-label="Privacy choice">
      <div
        className="mx-auto max-w-2xl rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200 shadow-xl p-4 sm:p-5"
        style={{ animation: 'fade-in-up 0.4s ease' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800">Your privacy, your choice</p>
            <p className="text-xs text-slate-500 leading-relaxed mt-1">
              CivicPulse uses no cookies and no trackers. With your permission we
              collect fully anonymous usage stats — like which screens get visited —
              to improve the app. Nothing is ever linked to your identity or vote.{' '}
              <button onClick={onOpenCookies} className="inline-flex items-center gap-1 underline underline-offset-2 text-primary-700 font-medium hover:text-primary-800">
                <Link2 size={11} className="inline" /> Cookie policy
              </button>
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => choose('declined')}
              className="px-4 py-2.5 rounded-full text-xs font-semibold text-slate-600 bg-slate-100 transition-colors hover:bg-slate-200"
            >
              No thanks
            </button>
            <button
              onClick={() => choose('accepted')}
              className="px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-primary-600 to-primary-500 shadow-md shadow-primary-500/25 transition-all hover:shadow-lg active:scale-95"
            >
              Allow
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
