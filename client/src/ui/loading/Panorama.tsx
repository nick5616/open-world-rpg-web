// The land the loading screen raises as the world is built (landscape.ts has
// the numbers). It never re-renders: the curtain's stage classes
// (`ls-at-<stage>`, `ls-part-houses`) drive every change through CSS
// transitions on transform and opacity, which run on the compositor and stay
// smooth while the main thread compiles shaders.
//
//   land     the sky clears out of the cavern; three ridges rise
//   paint    the hills take their colour
//   shaders  the sun kindles on the horizon, the sky warms
//   details  trees grow along the ridges, the town's houses go up,
//            their windows light when the town is built
//   settle   fireflies over the near hill

import { memo, type CSSProperties } from 'react';
import { FAR, FIREFLIES, HOUSES, MID, MID_TREES, NEAR, NEAR_TREES, ridgePath, STARS, type Sprite } from './landscape';

const FAR_PATH = ridgePath(FAR);
const MID_PATH = ridgePath(MID);
const NEAR_PATH = ridgePath(NEAR);

function Tree({ s, near }: { s: Sprite; near: boolean }) {
  const style = { left: `${s.x * 100}%`, bottom: `${s.y * 100}%`, height: `${s.h}vh`, '--d': `${s.delay}s` } as CSSProperties;
  return (
    <div className={`ls-pan-tree${near ? ' ls-pan-near-tree' : ''}`} style={style}>
      <svg viewBox="0 0 20 40" preserveAspectRatio="xMidYMax meet">
        {s.shape === 2 ? (
          <>
            <rect x="9" y="26" width="2.2" height="14" />
            <ellipse cx="10" cy="18" rx="8.5" ry="11" />
            <ellipse cx="6" cy="24" rx="5" ry="5.5" />
            <ellipse cx="14.5" cy="23" rx="4.5" ry="5" />
          </>
        ) : s.shape === 1 ? (
          <>
            <rect x="9.1" y="34" width="1.8" height="6" />
            <polygon points="10,0 14.5,11 12,11 16,21 12.5,21 17.5,35 2.5,35 7.5,21 4,21 8,11 5.5,11" />
          </>
        ) : (
          <>
            <rect x="9" y="35" width="2" height="5" />
            <polygon points="10,1 16,13 12.5,13 18,24 13,24 19.5,36 0.5,36 7,24 2,24 7.5,13 4,13" />
          </>
        )}
      </svg>
    </div>
  );
}

function House({ s }: { s: Sprite }) {
  const style = { left: `${s.x * 100}%`, bottom: `${s.y * 100}%`, height: `${s.h}vh`, '--d': `${s.delay}s` } as CSSProperties;
  return (
    <div className="ls-pan-house" style={style}>
      <svg viewBox="0 0 30 28" preserveAspectRatio="xMidYMax meet">
        {s.shape === 0 ? (
          <>
            <rect x="20" y="3" width="3.2" height="8" />
            <polygon points="0,13.5 15,2 30,13.5" />
            <rect x="3" y="12" width="24" height="16" />
            <rect className="ls-pan-win" x="12.5" y="17" width="5" height="5.5" />
          </>
        ) : (
          <>
            <polygon points="3,11 15,0 27,11" />
            <rect x="5" y="10" width="20" height="18" />
            <rect className="ls-pan-win" x="8.5" y="15" width="4.5" height="4.5" />
            <rect className="ls-pan-win" x="17" y="15" width="4.5" height="4.5" />
            <rect className="ls-pan-win" x="12.8" y="21.5" width="4.4" height="6.5" />
          </>
        )}
      </svg>
    </div>
  );
}

const Ridge = ({ d, className }: { d: string; className: string }) => (
  <svg className={className} viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
    <path d={d} />
  </svg>
);

export const Panorama = memo(function Panorama() {
  return (
    <div className="ls-pan" aria-hidden>
      <div className="ls-pan-sky">
        {STARS.map((s, i) => (
          <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }} />
        ))}
      </div>
      <div className="ls-pan-warm" />
      <div className="ls-pan-sun" />
      <div className="ls-pan-land">
        <div className="ls-pan-layer ls-pan-far">
          <Ridge d={FAR_PATH} className="ls-pan-ridge" />
        </div>
        <div className="ls-pan-layer ls-pan-mid">
          <Ridge d={MID_PATH} className="ls-pan-ridge" />
          <Ridge d={MID_PATH} className="ls-pan-ridge ls-pan-paint" />
          {MID_TREES.map((s, i) => (
            <Tree key={i} s={s} near={false} />
          ))}
          {HOUSES.map((s, i) => (
            <House key={i} s={s} />
          ))}
        </div>
        <div className="ls-pan-layer ls-pan-near">
          <Ridge d={NEAR_PATH} className="ls-pan-ridge" />
          <Ridge d={NEAR_PATH} className="ls-pan-ridge ls-pan-paint" />
          {NEAR_TREES.map((s, i) => (
            <Tree key={i} s={s} near />
          ))}
          <div className="ls-pan-flies">
            {FIREFLIES.map((f, i) => (
              <i key={i} style={{ left: `${f.x}%`, bottom: `${f.y}%`, width: f.size, height: f.size, animationDuration: `${f.dur}s, ${f.dur * 0.37}s`, animationDelay: `${f.delay}s, ${f.delay}s` }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

/** Rise and fade timings (the curtain's fade uses its own). */
const RISE = '1.9s cubic-bezier(.16,.84,.24,1)';

export const PANORAMA_CSS = `
.ls-pan { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }

/* the sky: clears out of the cavern when the land rises, warms when the light is kindled */
.ls-pan-sky {
  position: absolute; inset: 0; opacity: 0; transition: opacity 2.4s ease; will-change: opacity;
  background: linear-gradient(180deg, #04061a 0%, #0c1133 34%, #1d2257 62%, #36407a 84%, #4b5590 100%);
}
.ls-pan-sky i {
  position: absolute; border-radius: 50%; background: #dfe6ff; box-shadow: 0 0 6px rgba(200,215,255,.8);
  animation: lsPanTwinkle 4s ease-in-out infinite; will-change: opacity;
}
.ls-pan-warm {
  position: absolute; inset: 0; opacity: 0; transition: opacity 3.2s ease; will-change: opacity;
  background: linear-gradient(180deg, rgba(20,12,40,0) 30%, rgba(92,52,110,.55) 58%, rgba(214,120,88,.72) 76%, rgba(250,186,112,.9) 88%);
}
.ls-pan-sun {
  position: absolute; left: 31%; bottom: 25vh; width: 72vh; height: 48vh; margin-left: -36vh; margin-bottom: -24vh;
  border-radius: 50%; opacity: 0; transform: scale(.45); transition: opacity 2.6s ease, transform 3.4s cubic-bezier(.16,.84,.24,1); will-change: opacity, transform;
  background: radial-gradient(closest-side, rgba(255,236,190,1) 0%, rgba(255,206,140,.85) 9%, rgba(255,160,96,.45) 32%, rgba(220,110,90,.14) 62%, rgba(200,90,90,0) 100%);
}

/* the land */
.ls-pan-land { position: absolute; left: 0; right: 0; bottom: 0; height: 46vh; }
.ls-pan-layer { position: absolute; inset: 0; transform: translateY(105%); transition: transform ${RISE}; will-change: transform; }
.ls-pan-mid { transition-delay: .28s; }
.ls-pan-near { transition-delay: .55s; }
.ls-pan-ridge { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ls-pan-far .ls-pan-ridge { fill: #2a2a5c; }
.ls-pan-mid .ls-pan-ridge { fill: #17173a; }
.ls-pan-near .ls-pan-ridge { fill: #080919; }
.ls-pan-paint { opacity: 0; transition: opacity 2.2s ease; will-change: opacity; }
.ls-pan-mid .ls-pan-paint { fill: #1a3137; }
.ls-pan-near .ls-pan-paint { fill: #0a1512; transition-delay: .35s; }

.ls-pan-tree, .ls-pan-house { position: absolute; aspect-ratio: 1 / 2; translate: -50% 0; transform: scaleY(0); transform-origin: 50% 100%; will-change: transform; }
.ls-pan-tree svg, .ls-pan-house svg { display: block; width: 100%; height: 100%; overflow: visible; }
.ls-pan-tree { transition: transform .9s cubic-bezier(.2,1.4,.4,1) var(--d); }
.ls-pan-tree svg { fill: #121531; transition: fill 2.2s ease; }
.ls-pan-near-tree svg { fill: #05060f; }
.ls-pan-house { aspect-ratio: 30 / 28; transform: translateY(40%) scale(.6); opacity: 0; transition: transform .8s cubic-bezier(.2,1.3,.4,1) var(--d), opacity .5s ease var(--d); }
.ls-pan-house svg { fill: #0f1029; }
.ls-pan-win { fill: #2a2a48; transition: fill 1.2s ease; }

.ls-pan-flies { position: absolute; inset: 0; opacity: 0; transition: opacity 2s ease; }
.ls-pan-flies i {
  position: absolute; border-radius: 50%; background: radial-gradient(circle, #fffbe0 0%, #f6e48a 40%, rgba(240,210,110,0) 72%);
  box-shadow: 0 0 10px 3px rgba(246,220,120,.45); animation-name: lsPanDrift, lsPanGlow; animation-timing-function: ease-in-out; animation-iteration-count: infinite; will-change: transform, opacity;
}

/* cues */
.ls-at-land .ls-pan-sky { opacity: 1; }
.ls-at-land .ls-pan-layer { transform: none; }
.ls-at-paint .ls-pan-paint { opacity: 1; }
.ls-at-paint .ls-pan-mid .ls-pan-tree svg { fill: #12261f; }
.ls-at-shaders .ls-pan-warm { opacity: 1; }
.ls-at-shaders .ls-pan-sun { opacity: 1; transform: none; }
.ls-at-details .ls-pan-tree { transform: none; }
.ls-at-details .ls-pan-house { transform: none; opacity: 1; }
.ls-part-houses .ls-pan-win { fill: #ffc46e; }
.ls-part-houses .ls-pan-house svg { filter: drop-shadow(0 0 3px rgba(255,180,90,.35)); }
.ls-at-settle .ls-pan-flies { opacity: 1; }

@keyframes lsPanTwinkle { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
@keyframes lsPanDrift { 0%, 100% { transform: translate(0, 0); } 25% { transform: translate(14px, -10px); } 50% { transform: translate(4px, -22px); } 75% { transform: translate(-12px, -8px); } }
@keyframes lsPanGlow { 0%, 100% { opacity: .15; } 50% { opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .ls-pan-sky i, .ls-pan-flies i { animation: none !important; }
  .ls-pan-layer, .ls-pan-tree, .ls-pan-house, .ls-pan-sun { transition-duration: .01s !important; transition-delay: 0s !important; }
}
`;
