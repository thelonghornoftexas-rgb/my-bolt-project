import type { PointerEvent } from 'react';

interface Props {
  hasVoted: boolean;
}

const css = `
.h3d-stage{height:280px;perspective:900px;position:relative}
.h3d-anchor{position:absolute;left:50%;top:110px}
.h3d-box{transform-style:preserve-3d;transform:rotateX(-22deg) rotateY(var(--ry,-28deg));transition:transform .2s ease-out}
.h3d-f{position:absolute;width:180px;height:130px;left:-90px;top:0;background:#0066ff;border:2px solid #7fb0ff;display:grid;place-items:center;color:#fff;font-weight:800;font-size:1.6rem}
.h3d-front{transform:translateZ(90px)}
.h3d-back{transform:rotateY(180deg) translateZ(90px);background:#0047b3}
.h3d-right{transform:rotateY(90deg) translateZ(90px);background:#0052cc}
.h3d-left{transform:rotateY(-90deg) translateZ(90px);background:#0052cc}
.h3d-top{height:180px;top:-90px;transform:rotateX(90deg);background:#3385ff}
.h3d-top::after{content:"";width:120px;height:14px;background:#06101c;border-radius:9px}
.h3d-slip{position:absolute;left:-48px;top:-105px;width:96px;height:100px;background:#fff;color:#102a43;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.25);display:grid;place-content:center;text-align:center;font-weight:600;font-size:.8rem;animation:h3d-float 2.4s ease-in-out infinite}
.h3d-slip b{font-size:2rem;color:#0066ff}
.h3d-slip.counted b{color:#16a34a}
@keyframes h3d-float{50%{transform:translateY(-10px) rotateY(18deg)}}
@media (prefers-reduced-motion: reduce){.h3d-slip{animation:none}}
`;

export default function BallotBox3D({ hasVoted }: Props) {
  function turn(e: PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const deg = -28 + ((e.clientX - r.left) / r.width - 0.5) * 40;
    e.currentTarget.style.setProperty('--ry', `${deg}deg`);
  }

  function reset(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.setProperty('--ry', '-28deg');
  }

  return (
    <div
      className="h3d-stage"
      aria-hidden="true"
      onPointerMove={turn}
      onPointerLeave={reset}
    >
      <style>{css}</style>
      <div className="h3d-anchor h3d-box">
        {['back', 'left', 'right', 'top'].map(side => (
          <div key={side} className={`h3d-f h3d-${side}`} />
        ))}
        <div className="h3d-f h3d-front">VOTE</div>
      </div>
      <div className="h3d-anchor">
        {hasVoted ? (
          <div className="h3d-slip counted"><b>✓</b>Ballot counted</div>
        ) : (
          <div className="h3d-slip"><b>✓</b>Your ballot</div>
        )}
      </div>
    </div>
  );
}
