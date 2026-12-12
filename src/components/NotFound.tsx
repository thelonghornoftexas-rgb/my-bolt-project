import { ArrowLeft, SearchX } from 'lucide-react';

export default function NotFound({ onGoHome }: { onGoHome: () => void }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-50 px-4">
      <div className="text-center max-w-sm w-full" style={{ animation: 'fade-in-up 0.4s ease both' }}>
        <div className="flex justify-center mb-6">
          <div className="w-20 h-20 rounded-3xl bg-white border border-slate-200 shadow-sm flex items-center justify-center">
            <SearchX size={36} className="text-accent-500" />
          </div>
        </div>
        <p className="font-mono text-[11px] tracking-[0.3em] text-slate-400 mb-2">404</p>
        <h1 className="text-2xl font-bold text-primary-900 mb-2">Page not found</h1>
        <p className="text-sm text-slate-500 leading-relaxed mb-8">
          This page doesn't exist or may have been moved. Your votes and account are safe —
          head back to the ballot box.
        </p>
        <button
          onClick={onGoHome}
          className="cp-btn-primary w-full flex items-center justify-center gap-2"
        >
          <ArrowLeft size={15} /> Back to CivicPulse
        </button>
      </div>
    </div>
  );
}
