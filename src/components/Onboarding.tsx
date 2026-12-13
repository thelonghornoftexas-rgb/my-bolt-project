import { useState } from 'react';
import { Vote, ShieldCheck, FileCheck, Users, ChevronRight, Check } from 'lucide-react';

interface Props {
  onFinish: () => void;
  isSignedIn: boolean;
}

const SLIDES: {
  icon: typeof Vote;
  title: string;
  body: string;
  points: string[];
}[] = [
  {
    icon: Vote,
    title: 'Your vote, sealed on your device',
    body: 'Your ballot is locked in before it leaves your screen and only ever counted as one big total — never opened individually. Nobody — not even election admins — can see how you voted.',
    points: ['Private on your device', 'Anonymous by design'],
  },
  {
    icon: ShieldCheck,
    title: 'Security matched to your election',
    body: 'Simple elections get a clean, fast ballot. High-security elections add environment checks and identity verification. Your election admin picks the level.',
    points: ['Camera and audio checks where required', 'Screenshots blocked in high security'],
  },
  {
    icon: FileCheck,
    title: 'Proof you can check yourself',
    body: 'After voting you get a receipt code. Use it to confirm your ballot was recorded, and watch the public audit ledger verify the tally with mathematical proofs.',
    points: ['Personal receipt code', 'Public tally verification'],
  },
  {
    icon: Users,
    title: 'More than a ballot box',
    body: 'Find classmates, chat, and get help from Nandi — the assistant that guides you through voting step by step.',
    points: ['Voter directory and chat', 'Nandi voice guidance'],
  },
];

export default function Onboarding({ onFinish, isSignedIn }: Props) {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const Icon = slide.icon;
  const isLast = index === SLIDES.length - 1;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm px-4">
      <div
        className="relative z-10 w-full max-w-md rounded-2xl overflow-hidden bg-white shadow-2xl"
        style={{ animation: 'fade-in-up 0.35s cubic-bezier(0.175,0.885,0.32,1.275) both' }}
      >
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, #0a3161 0%, #0066ff 100%)' }} />

        <div className="p-7 sm:p-9">
          {/* Progress dots */}
          <div className="flex justify-center gap-1.5 mb-6">
            {SLIDES.map((_, i) => (
              <div
                key={i}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: i === index ? 24 : 8,
                  background: i === index ? '#0066ff' : '#e2e8f0',
                }}
              />
            ))}
          </div>

          <div className="flex justify-center mb-5" key={index} style={{ animation: 'fade-in-up 0.3s ease both' }}>
            <div className="w-16 h-16 rounded-3xl bg-primary-900 flex items-center justify-center shadow-lg shadow-primary-900/20">
              <Icon size={30} className="text-white" />
            </div>
          </div>

          <h2 className="font-bold text-center text-2xl text-primary-900 leading-tight mb-3" key={`t-${index}`}>
            {slide.title}
          </h2>
          <p className="text-sm text-center text-slate-500 leading-relaxed mb-5" key={`b-${index}`}>
            {slide.body}
          </p>

          <ul className="space-y-2 mb-7" key={`p-${index}`}>
            {slide.points.map(point => (
              <li key={point} className="flex items-center gap-2.5 text-sm text-slate-700">
                <span className="w-5 h-5 rounded-full bg-success-50 border border-success-200 flex items-center justify-center flex-shrink-0">
                  <Check size={11} className="text-success-600" />
                </span>
                {point}
              </li>
            ))}
          </ul>

          <div className="flex gap-3">
            <button
              onClick={onFinish}
              className="px-5 py-3 rounded-xl text-sm font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Skip
            </button>
            <button
              onClick={() => (isLast ? onFinish() : setIndex(i => i + 1))}
              className="cp-btn-primary flex-1 flex items-center justify-center gap-2"
            >
              {isLast
                ? (isSignedIn ? 'Get Started' : 'Create Account')
                : <>Next <ChevronRight size={15} /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
