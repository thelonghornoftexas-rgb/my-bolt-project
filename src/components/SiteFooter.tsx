import { ShieldCheck } from 'lucide-react';

interface Props {
  onOpen: (kind: 'privacy' | 'cookies' | 'terms' | 'dpa') => void;
  onContact: () => void;
}

export default function SiteFooter({ onOpen, onContact }: Props) {
  const links: { label: string; kind: 'privacy' | 'cookies' | 'terms' | 'dpa' }[] = [
    { label: 'Privacy Policy', kind: 'privacy' },
    { label: 'Cookie & Storage Notice', kind: 'cookies' },
    { label: 'Terms of Service', kind: 'terms' },
    { label: 'Data Processing', kind: 'dpa' },
  ];

  return (
    <footer className="mt-auto border-t border-slate-200/70 bg-white/70 backdrop-blur">
      <div className="max-w-5xl mx-auto px-4 sm:px-5 py-6">
        <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {links.map(l => (
            <button
              key={l.kind}
              onClick={() => onOpen(l.kind)}
              className="text-xs font-medium text-slate-500 hover:text-primary-700 transition-colors underline-offset-2 hover:underline"
            >
              {l.label}
            </button>
          ))}
          <a
            href="mailto:support@yourdomain.com"
            onClick={e => { if (onContact) { e.preventDefault(); onContact(); } }}
            className="text-xs font-medium text-slate-500 hover:text-primary-700 transition-colors underline-offset-2 hover:underline"
          >
            Contact
          </a>
        </nav>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck size={12} className="text-primary-500" />
          Tracker-free voting. No ads. No third-party cookies.
        </p>
      </div>
    </footer>
  );
}
