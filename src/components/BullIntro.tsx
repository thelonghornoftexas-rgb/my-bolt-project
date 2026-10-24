import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EagleSeal, WavingFlag } from '@/components/Patriotic';

interface Props {
  onComplete: () => void;
}

const bullFace = 'https://cxukwedsntkirckddosw.supabase.co/storage/v1/object/public/bull/bull-face.png';

export default function BullIntro({ onComplete }: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const layerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [titleActive, setTitleActive] = useState(false);
  const [reveal, setReveal] = useState(false);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const t1 = setTimeout(() => { setReveal(true); setTitleActive(true); }, 200);
    return () => { clearTimeout(t1); };
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      
      el.style.transform = `translate(-50%, -50%) perspective(1200px) rotateX(${-dy * 7}deg) rotateY(${dx * 7}deg)`;
      
      layerRefs.current.forEach((layer, i) => {
        if (!layer) return;
        const d = (i + 1) * 5;
        layer.style.transform = `translate3d(${dx * d}px, ${dy * d}px, 0)`;
      });
    };

    const reset = () => {
      if (stageRef.current) {
        stageRef.current.style.transform = 'translate(-50%, -50%) perspective(1200px) rotateX(0deg) rotateY(0deg)';
      }
      layerRefs.current.forEach((l) => { if (l) l.style.transform = 'translate3d(0,0,0)'; });
    };

    window.addEventListener('mousemove', handler);
    window.addEventListener('mouseleave', reset);
    return () => { 
      window.removeEventListener('mousemove', handler); 
      window.removeEventListener('mouseleave', reset); 
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[9999] overflow-hidden bg-[#030712]">
      {/* Flag backdrop */}
      <img
        src="https://images.pexels.com/photos/15084216/pexels-photo-15084216.jpeg?auto=compress&cs=tinysrgb&h=900&w=1600"
        alt="American flag"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ opacity: 0.12 }}
      />
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 42%, rgba(20,20,28,0.4) 0%, rgba(6,6,8,0.8) 45%, rgba(0,0,0,0.98) 100%)' }} />
      <div className="pointer-events-none absolute inset-0 opacity-[0.045]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#b31942 0px,#b31942 28px,transparent 28px,transparent 56px)' }} />

      {/* Gold aura glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ width: '80vmin', height: '80vmin', background: 'radial-gradient(circle, rgba(246,196,99,0.22) 0%, rgba(179,25,66,0.07) 42%, transparent 68%)', animation: 'aura-pulse 5s ease-in-out infinite' }}
      />

      {/* Starfield */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: 120 }, (_, i) => (
          <div key={i} className="absolute rounded-full" style={{ left: `${(i * 137.5) % 100}%`, top: `${(i * 79.3) % 100}%`, width: (i % 3) * 0.6 + 0.8, height: (i % 3) * 0.6 + 0.8, background: i % 6 === 0 ? '#ffdf9e' : 'white', opacity: 0.45, animation: `twinkle ${3 + (i % 4)}s ease ${(i * 0.17) % 5}s infinite` }} />
        ))}
      </div>

      {/* BULL ILLUSTRATION STAGE */}
      <div
        ref={stageRef}
        className="absolute left-1/2 top-1/2 z-[5]"
        style={{
          transformStyle: 'preserve-3d',
          transform: 'translate(-50%, -50%) perspective(1200px) rotateX(0deg) rotateY(0deg)',
          transition: 'transform 0.3s ease, opacity 0.7s ease, scale 0.7s ease',
          opacity: reveal ? 1 : 0,
          scale: reveal ? '1' : '0.6',
          width: 'min(56vmin, 520px)',
          height: 'min(56vmin, 520px)',
        }}
      >
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ width: '88%', height: '92%', background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.75), transparent 70%)', filter: 'blur(20px)', marginTop: '4%' }}
        />

        <div
          ref={(el) => { layerRefs.current[0] = el; }}
          className="absolute inset-0 overflow-hidden rounded-full"
          style={{
            background: '#f2ede1',
            border: '3px solid rgba(232,201,106,0.6)',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.6), 0 24px 60px rgba(0,0,0,0.75), inset 0 0 50px rgba(0,0,0,0.12)',
            transition: 'transform 0.3s ease',
          }}
        >
          <img
            src={bullFace}
            alt="Bull"
            className="h-full w-full object-cover"
            style={{ mixBlendMode: 'multiply', objectPosition: 'center center' }}
          />
          <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 42%, transparent 55%, rgba(0,0,0,0.28) 100%)' }} />
        </div>

        <div
          ref={(el) => { layerRefs.current[1] = el; }}
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            transition: 'transform 0.3s ease',
            boxShadow: 'inset 6px -6px 40px rgba(246,196,99,0.3), inset -8px 8px 30px rgba(20,20,28,0.2)',
            mixBlendMode: 'multiply',
          }}
        />

        <div
          ref={(el) => { layerRefs.current[2] = el; }}
          className="pointer-events-none absolute -inset-2 rounded-full"
          style={{ border: '1px solid rgba(179,25,66,0.4)', transition: 'transform 0.3s ease' }}
        />
        <div
          ref={(el) => { layerRefs.current[3] = el; }}
          className="pointer-events-none absolute -inset-4 rounded-full"
          style={{ border: '1px solid rgba(20,20,28,0.35)', transition: 'transform 0.3s ease' }}
        />
      </div>

      <div className="pointer-events-none absolute top-0 inset-x-0 z-10 flex h-1.5">
        <div className="flex-1 bg-[#b31942]" /><div className="flex-1 bg-white" /><div className="flex-1 bg-[#1a1a22]" />
      </div>
      <div className="pointer-events-none absolute bottom-0 inset-x-0 z-10 flex h-1.5">
        <div className="flex-1 bg-[#b31942]" /><div className="flex-1 bg-white" /><div className="flex-1 bg-[#1a1a22]" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[7vh] bg-black/90" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[7vh] bg-black/90" />

      <div className="pointer-events-none absolute left-6 top-[10vh] z-10" style={{ opacity: titleActive ? 1 : 0, transition: 'opacity 1s ease 0.3s' }}>
        <EagleSeal size={64} />
      </div>
      <div className="pointer-events-none absolute right-6 top-[10vh] z-10" style={{ opacity: titleActive ? 1 : 0, transition: 'opacity 1s ease 0.4s' }}>
        <WavingFlag width={90} />
      </div>

      <div
        className="absolute left-1/2 bottom-[8vh] w-[92%] -translate-x-1/2 text-center z-10 flex flex-col items-center"
        style={{ transform: `translate(-50%,0) scale(${titleActive ? 1 : 0.72})`, opacity: titleActive ? 1 : 0, transition: 'all 0.7s cubic-bezier(0.175,0.885,0.32,1.275)' }}
      >
        <p className="mb-2 font-mono font-bold uppercase text-[#FFFF00]/80 tracking-[0.15em] sm:tracking-[0.5em] text-[10px] sm:text-[14px] md:text-[25px]">United States Federal Voting Authority</p>
        <h1 className="gold-text font-display text-[clamp(2.4rem,8vw,5.5rem)] font-black uppercase leading-none" style={{ letterSpacing: '0.12em' }}>Votenandi</h1>
        
        <div className="mx-auto my-3 flex items-center justify-center gap-3">
          <div className="h-[2px] w-16 rounded-full" style={{ background: 'linear-gradient(90deg,transparent,#b31942)' }} />
          <div className="h-[3px] w-20 rounded-full bg-gradient-to-r from-transparent via-gold to-transparent" />
          <div className="h-[2px] w-16 rounded-full" style={{ background: 'linear-gradient(90deg,#1a1a22,transparent)' }} />
        </div>

        <p className="font-cinzel uppercase tracking-[0.2em] sm:tracking-[0.35em] text-[8px] sm:text-[10px] md:text-[12px]" style={{ color: '#e8d9b0' }}>Strength · Courage · We The People</p>
        
        <button
          onClick={finish}
          className="group relative mt-5 flex items-center gap-3 overflow-hidden rounded-full border border-[#f6c463]/60 bg-gradient-to-r from-[#1a1a22] via-[#111118] to-[#b31942] px-8 py-3.5 font-mono text-xs font-black uppercase tracking-[0.25em] text-white shadow-[0_0_30px_rgba(246,196,99,0.3)] transition-all duration-300 hover:scale-105 hover:border-[#f6c463] hover:shadow-[0_0_45px_rgba(246,196,99,0.5)] active:scale-95 cursor-pointer"
        >
          <span className="relative z-10">Let's Vote</span>
          <svg className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
          <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
        </button>
      </div>

      <button onClick={finish} className="absolute bottom-6 right-6 z-20 rounded-sm border border-white/25 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/60 transition-colors hover:border-gold hover:text-gold cursor-pointer">
        Skip intro →
      </button>

      <div className="pointer-events-none absolute top-[12vh] left-1/2 -translate-x-1/2 z-10 flex gap-2" style={{ opacity: titleActive ? 0.6 : 0, transition: 'opacity 1s ease 0.6s' }}>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} style={{ animation: `twinkle ${2 + i * 0.3}s ease ${i * 0.2}s infinite` }}>
            <svg width="12" height="12" viewBox="0 0 12 12"><polygon points="6,0 7.5,4.5 12,4.5 8.5,7 10,12 6,9 2,12 3.5,7 0,4.5 4.5,4.5" fill="#ffdf9e" /></svg>
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}