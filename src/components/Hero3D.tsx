import type { PointerEvent } from 'react';
import { Vote, TrendingUp, ShieldCheck } from 'lucide-react';

interface Props {
  onBeginVoting: () => void;
  onViewResults: () => void;
  onOpenVerify: () => void;
  canSeeResults: boolean;
  hasVoted: boolean;
}

const css = `
.h3d-stage{height:270px;perspective:900px;position:relative}
.h3d-anchor{position:absolute;left:50%;top:105px}
.h3d-box{transform-style:preserve-3d;transform:rotateX(-22deg) rotateY(var(--ry,-28deg));transition:transform .2s}
.h3d-f{position:absolute;width:180px;height:130px;left:-90px;top:0;background:#0066ff;border:2px solid #7fb0ff;display:grid;place-items:center;color:#fff;font-weight:800;font-size:1.6rem}
.h3d-front{transform:translateZ(90px)}
.h3d-back{transform:rotateY(180deg) translateZ(90px);background:#0047b3}
.h3d-right{transform:rotateY(90deg) translateZ(90px);background:#0052cc}
.h3d-left{transform:rotateY(-90deg) translateZ(90px);background:#0052cc}
.h3d-top{height:180px;top:-90px;transform:rotateX(90deg);background:#3385ff}
.h3d-top::after{content:"";width:120px;height:14px;background:#06101c;border-radius:9px}
.h3d-slip{position:absolute;left:-48px;top:-105px;width:96px;height:100px;background:#fff;color:#102a43;border-radius:6px;box-shadow:0 10px 30px #0004;display:grid;place-content:center;text-align:center;font-weight:600;font-size:.8rem;animation:h3d-float 2.4s ease-in-out infinite}
.h3d-slip b{font-size:2rem;color:#0066ff}
@keyframes h3d-float{50%{transform:translateY(-10px) rotateY(18deg)}}
`;

export default function Hero3D({ onBeginVoting, onViewResults, onOpenVerify, canSeeResults, hasVoted }: Props) {
  function turn(e: PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const deg = -28 + ((e.clientX - r.left) / r.width - 0.5) * 40;
    e.currentTarget.style.setProperty('--ry', `${deg}deg`);
  }

  return (
    <section onPointerMove={turn} className="mx-4 mt-4 rounded-3xl bg-primary-900 px-5 py-12 text-center text-white overflow-hidden">
      <style>{css}</style>
      <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight mb-3">
        {hasVoted ? 'Your ballot is in.' : 'Your voice. Your vote.'}
      </h1>
      <p className="text-slate-300 max-w-md mx-auto">
        Private, verifiable elections with a receipt for every voter.
      </p>

      <div className="h3d-stage" aria-hidden="true">
        <div className="h3d-anchor h3d-box">
          {['back', 'left', 'right', 'top'].map(side => <div key={side} className={`h3d-f h3d-${side}`} />)}
          <div className="h3d-f h3d-front">VOTE</div>
        </div>
        {!hasVoted && (
          <div className="h3d-anchor"><div className="h3d-slip"><b>✓</b>Your ballot</div></div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <button onClick={hasVoted ? onOpenVerify : onBeginVoting} className="cp-btn-accent inline-flex items-center justify-center gap-2">
          {hasVoted ? <><ShieldCheck size={18} /> Verify my ballot</> : <><Vote size={18} /> Vote now</>}
        </button>
        {canSeeResults && (
          <button onClick={onViewResults} className="cp-btn-secondary inline-flex items-center justify-center gap-2">
            <TrendingUp size={16} /> View live results
          </button>
        )}
      </div>
    </section>
  );
}
