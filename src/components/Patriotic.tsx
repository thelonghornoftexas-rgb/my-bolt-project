import { useMemo } from 'react';

// Old Glory palette
export const US = {
  red: '#B31942',
  blue: '#0A3161',
  blueDeep: '#06203f',
  white: '#ffffff',
  gold: '#0066ff',
  goldLight: '#e8c97a',
};

/* ── Twinkling stars background ────────────────────────── */
export function StarField({ count = 60, className = '' }: { count?: number; className?: string }) {
  const stars = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        x: (i * 137.5) % 100,
        y: (i * 79.3) % 100,
        size: (i % 3) * 0.6 + 0.7,
        delay: (i * 0.17) % 5,
        dur: 3 + (i % 4),
      })),
    [count],
  );
  return (
    <div className={`absolute inset-0 pointer-events-none overflow-hidden ${className}`}>
      {stars.map(s => (
        <div
          key={s.id}
          className="absolute rounded-full"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            background: s.id % 6 === 0 ? US.goldLight : '#627d98',
            opacity: 0.45,
            animation: `twinkle ${s.dur}s ease ${s.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

/* ── Patriotic backdrop (light wash + faint stars) ── */
export function PatrioticBackdrop({ stars = 60 }: { stars?: number }) {
  return (
    <>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, #ffffff 0%, #f0f4f8 40%, #e6f0ff 100%)',
        }}
      />
      <StarField count={stars} />
      {/* Faint diagonal stripes far in background */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage: `repeating-linear-gradient(0deg, ${US.red} 0px, ${US.red} 22px, transparent 22px, transparent 44px)`,
        }}
      />
    </>
  );
}

/* ── Flag photo backdrop (soft light wash, blue tint) ── */
export function FlagPhotoBackdrop({ stars = 40 }: { stars?: number }) {
  return (
    <>
      <img
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect width='4' height='4' fill='%23f0f4f8'/%3E%3C/svg%3E"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover"
        style={{ opacity: 0.1 }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.94) 0%, rgba(240,244,248,0.96) 50%, rgba(230,240,255,0.98) 100%)',
        }}
      />
      <StarField count={stars} />
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: `repeating-linear-gradient(0deg, ${US.red} 0px, ${US.red} 26px, transparent 26px, transparent 52px)`,
        }}
      />
    </>
  );
}

/* ── Red-white-blue top accent stripe ──────────────────── */
export function TricolorStripe() {
  return (
    <div className="flex h-1 w-full">
      <div className="flex-1" style={{ background: US.red }} />
      <div className="flex-1" style={{ background: US.white }} />
      <div className="flex-1" style={{ background: US.blue }} />
    </div>
  );
}

/* ── Eagle seal emblem (stylized Great Seal) ───────────── */
export function EagleSeal({ size = 80, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      className={className}
      style={{ filter: 'drop-shadow(0 0 8px rgba(0,102,255,0.3))' }}
    >
      {/* Outer ring */}
      <circle cx="50" cy="50" r="48" fill="none" stroke={US.gold} strokeWidth="1.2" />
      <circle cx="50" cy="50" r="44" fill="none" stroke={US.gold} strokeWidth="0.6" opacity="0.6" />

      {/* 13 stars around top */}
      {Array.from({ length: 13 }, (_, i) => {
        const angle = (-Math.PI / 2) + (i / 12) * (Math.PI * 0.7) - Math.PI * 0.35;
        const r = 40;
        const cx = 50 + Math.cos(angle) * r;
        const cy = 50 + Math.sin(angle) * r;
        return <Star key={i} cx={cx} cy={cy} r={1.4} fill={US.goldLight} />;
      })}

      {/* Eagle body (stylized) */}
      {/* Head */}
      <circle cx="50" cy="38" r="6" fill={US.white} opacity="0.92" />
      {/* Beak */}
      <path d="M50 38 L56 40 L53 42 Z" fill={US.gold} />
      {/* Eye */}
      <circle cx="51" cy="37" r="0.9" fill={US.blueDeep} />

      {/* Body / shield */}
      <path d="M38 48 Q50 44 62 48 L60 68 Q50 74 40 68 Z" fill={US.white} opacity="0.92" />
      {/* Shield stripes */}
      <rect x="42" y="50" width="16" height="2.5" fill={US.red} />
      <rect x="42" y="54" width="16" height="2.5" fill={US.white} opacity="0.9" />
      <rect x="42" y="58" width="16" height="2.5" fill={US.red} />
      <rect x="42" y="62" width="16" height="2.5" fill={US.white} opacity="0.9" />
      {/* Shield chief (blue) */}
      <rect x="42" y="49" width="16" height="2" fill={US.blue} />

      {/* Wings */}
      <path d="M38 48 Q28 44 24 54 Q30 52 38 56 Z" fill={US.white} opacity="0.85" />
      <path d="M62 48 Q72 44 76 54 Q70 52 62 56 Z" fill={US.white} opacity="0.85" />

      {/* Olive branch (left) */}
      <path d="M40 64 Q34 66 30 70" stroke={US.gold} strokeWidth="1" fill="none" />
      <ellipse cx="33" cy="67" rx="2" ry="1" fill={US.goldLight} opacity="0.7" transform="rotate(-30 33 67)" />

      {/* Arrows (right) */}
      <line x1="60" y1="64" x2="68" y2="70" stroke={US.gold} strokeWidth="1" />
      <path d="M68 70 L66 68 M68 70 L67 72" stroke={US.gold} strokeWidth="0.8" />

      {/* E PLURIBUS UNUM banner */}
      <path d="M30 78 Q50 73 70 78" stroke={US.gold} strokeWidth="0.8" fill="none" />
    </svg>
  );
}

function Star({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.42;
    pts.push(`${cx + Math.cos(angle) * rad},${cy + Math.sin(angle) * rad}`);
  }
  return <polygon points={pts.join(' ')} fill={fill} />;
}

/* ── Animated waving American flag ─────────────────────── */
export function WavingFlag({ width = 120, className = '' }: { width?: number; className?: string }) {
  const height = width * (10 / 19);
  const unionW = width * 0.4;
  const unionH = height * (7 / 13);
  const stripeH = height / 13;
  const starR = (unionH / 10) * 0.42;
  const starRows = 9;
  const starCols = 11;

  const stars: React.ReactNode[] = [];
  for (let r = 0; r < starRows; r++) {
    for (let c = 0; c < starCols; c++) {
      if ((r + c) % 2 !== 0) continue;
      const cx = (unionW / starCols) * (c + 0.5);
      const cy = (unionH / starRows) * (r + 0.5);
      stars.push(<FlagStar key={`${r}-${c}`} cx={cx} cy={cy} r={starR} />);
    }
  }

  return (
    <div className={className} style={{ width, height, perspective: 200 }}>
      <div
        className="relative origin-left"
        style={{
          width,
          height,
          animation: 'flag-wave 4s ease-in-out infinite',
          transformStyle: 'preserve-3d',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {/* 13 stripes */}
          {Array.from({ length: 13 }, (_, i) => (
            <rect
              key={i}
              x="0"
              y={i * stripeH}
              width={width}
              height={stripeH}
              fill={i % 2 === 0 ? US.red : US.white}
            />
          ))}
          {/* Union */}
          <rect x="0" y="0" width={unionW} height={unionH} fill={US.blue} />
          {stars}
        </svg>
      </div>
    </div>
  );
}

function FlagStar({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.4;
    pts.push(`${cx + Math.cos(angle) * rad},${cy + Math.sin(angle) * rad}`);
  }
  return <polygon points={pts.join(' ')} fill={US.white} />;
}

/* ── Corner flourish (stars cluster) ───────────────────── */
export function CornerStars({ corner = 'tl' }: { corner?: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-3 left-3',
    tr: 'top-3 right-3',
    bl: 'bottom-3 left-3',
    br: 'bottom-3 right-3',
  };
  return (
    <div className={`absolute ${pos[corner]} pointer-events-none flex gap-1.5`}>
      {[0, 1, 2].map(i => (
        <Star key={i} cx={3} cy={3} r={2.5} fill={US.goldLight} />
      ))}
    </div>
  );
}
