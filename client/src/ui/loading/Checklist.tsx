// The loading screen's checklist: every step of the way into the world, ticked
// off as it finishes with how long it took, the running one with what it is
// doing right now (tiles drawn, jobs left, smooth frames), and the time so far.
// Rows come from stages.ts `rowViews`; the numbers from the store's `facts`.

import { useEffect, useRef } from 'react';
import { useLoadingStore, type LoadingFacts } from '../../stores/loadingStore';
import { useQualityStore } from '../../stores/qualityStore';
import { STYLES } from '../../world/style/styles';
import { rowViews, SETTLE_FRAMES, type RowView } from './stages';

const secs = (ms: number) => (ms < 95 ? '<0.1 s' : `${(ms / 1000).toFixed(1)} s`);

/** What a row says beside its name: the live number while it runs, a result once done. */
function note(r: RowView, f: LoadingFacts, detail: string | null): string {
  if (r.state === 'waiting') return '';
  const done = r.state === 'done';
  switch (r.id) {
    case 'connect':
      return detail && !done ? detail : '';
    case 'land':
      return f.tiles ? `${f.tiles} tiles` : '';
    case 'shaders':
      return done ? (f.programs ? `${f.programs} shaders` : '') : 'compiling';
    case 'paint':
      return done && f.textureMB ? `${f.textureMB} MB` : '';
    case 'hills':
      return !done && f.backlog ? `${f.backlog} left` : '';
    case 'settle':
      return done ? '' : `${Math.min(f.calm, SETTLE_FRAMES)} / ${SETTLE_FRAMES} frames`;
    default:
      return '';
  }
}

export function Checklist() {
  const stage = useLoadingStore((s) => s.stage);
  const ready = useLoadingStore((s) => s.ready);
  const times = useLoadingStore((s) => s.times);
  const parts = useLoadingStore((s) => s.parts);
  const doneAt = useLoadingStore((s) => s.doneAt);
  const facts = useLoadingStore((s) => s.facts);
  const detail = useLoadingStore((s) => s.detail);
  const tier = useQualityStore((s) => s.tier);
  const setting = useQualityStore((s) => s.setting);
  const style = useQualityStore((s) => s.style);
  const clock = useRef<HTMLSpanElement>(null);
  const rows = rowViews(stage, ready, times, doneAt, parts);
  const doneCount = rows.filter((r) => r.state === 'done').length;

  // The running time, written straight to the DOM.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const s = useLoadingStore.getState();
      const t0 = s.times.open;
      const t1 = s.times.ready ?? performance.now();
      if (clock.current) clock.current.textContent = t0 === undefined ? '' : secs(t1 - t0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const quality = `${setting === 'auto' ? 'Auto · ' : ''}${tier[0].toUpperCase()}${tier.slice(1)}`;
  return (
    <div className="ls-ck" data-testid="world-loading-checklist">
      <div className="ls-ck-head">
        <span>Building the world</span>
        <span className="ls-ck-count">
          {doneCount} / {rows.length}
        </span>
      </div>
      <ol className="ls-ck-rows">
        {rows.map((r, i) => {
          const n = note(r, facts, detail);
          return (
            <li key={r.id} className={`ls-ck-row ls-ck-${r.state}`} style={{ animationDelay: `${0.04 * i}s` }} data-row={r.id} data-state={r.state}>
              <span className="ls-ck-icon" aria-hidden>
                {r.state === 'done' ? (
                  <svg viewBox="0 0 16 16">
                    <path d="M3.5 8.5 L6.6 11.4 L12.5 4.8" />
                  </svg>
                ) : r.state === 'active' ? (
                  <i />
                ) : (
                  <b />
                )}
              </span>
              <span className="ls-ck-label">{r.label}</span>
              <span className="ls-ck-note">{n}</span>
              <span className="ls-ck-time">{r.state === 'done' && r.ms !== null ? secs(r.ms) : ''}</span>
            </li>
          );
        })}
      </ol>
      <div className="ls-ck-foot">
        <span>
          {quality} · {STYLES[style]?.label ?? style}
        </span>
        <span ref={clock} className="ls-ck-clock" />
      </div>
    </div>
  );
}

export const CHECKLIST_CSS = `
.ls-ck {
  position: absolute; left: clamp(18px, 3vw, 44px); top: 50%; transform: translateY(-58%); width: 300px; box-sizing: border-box;
  padding: 14px 16px 12px; border-radius: 10px; background: linear-gradient(180deg, rgba(14,14,40,.72), rgba(8,8,24,.62));
  box-shadow: 0 0 0 1px rgba(170,160,255,.18), 0 12px 40px rgba(0,0,0,.45); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  font: 12.5px/1.25 system-ui, sans-serif; color: #c9cff5; text-align: left; animation: lsCkIn .7s ease .15s both;
}
.ls-ck-head, .ls-ck-foot { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.ls-ck-head { font: 600 10.5px/1 system-ui, sans-serif; letter-spacing: .26em; text-transform: uppercase; color: #8fa4ff; margin-bottom: 10px; }
.ls-ck-count { letter-spacing: .08em; font-variant-numeric: tabular-nums; color: #aab4ff; opacity: .8; }
.ls-ck-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
.ls-ck-row {
  display: grid; grid-template-columns: 18px 1fr auto auto; align-items: center; column-gap: 8px; min-height: 21px;
  animation: lsCkRowIn .45s ease both;
}
.ls-ck-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .4s ease, opacity .4s ease; }
.ls-ck-note { font-size: 11px; color: #9fb0ff; opacity: .8; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ls-ck-time { min-width: 42px; text-align: right; font-size: 11px; font-variant-numeric: tabular-nums; color: #7ee6a8; opacity: .85; }
.ls-ck-waiting .ls-ck-label { opacity: .38; }
.ls-ck-active .ls-ck-label { color: #ffffff; text-shadow: 0 0 12px rgba(150,170,255,.6); }
.ls-ck-done .ls-ck-label { color: #d6dcff; opacity: .78; }
.ls-ck-icon { width: 16px; height: 16px; display: grid; place-items: center; }
.ls-ck-icon svg { width: 16px; height: 16px; fill: none; stroke: #6ff0a4; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 16; stroke-dashoffset: 16; animation: lsCkTick .45s ease-out forwards; filter: drop-shadow(0 0 4px rgba(111,240,164,.6)); }
.ls-ck-icon i { width: 11px; height: 11px; box-sizing: border-box; border-radius: 50%; border: 2px solid rgba(160,175,255,.22); border-top-color: #c9d3ff; animation: lsCkSpin .8s linear infinite; will-change: transform; }
.ls-ck-icon b { width: 5px; height: 5px; border-radius: 50%; background: rgba(170,180,255,.28); }
.ls-ck-foot { margin-top: 10px; padding-top: 9px; border-top: 1px solid rgba(170,160,255,.14); font-size: 11px; color: #9aa6e6; opacity: .8; }
.ls-ck-clock { font-variant-numeric: tabular-nums; }

@keyframes lsCkIn { from { opacity: 0; transform: translate(-14px, -58%); } to { opacity: 1; transform: translateY(-58%); } }
@keyframes lsCkRowIn { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: none; } }
@keyframes lsCkTick { to { stroke-dashoffset: 0; } }
@keyframes lsCkSpin { to { transform: rotate(360deg); } }

@media (max-width: 1020px), (max-height: 560px) { .ls-ck { display: none; } }
@media (prefers-reduced-motion: reduce) {
  .ls-ck, .ls-ck-row { animation: none !important; }
  .ls-ck-icon svg { animation: none !important; stroke-dashoffset: 0; }
  .ls-ck-icon i { animation-duration: 2.4s !important; }
}
`;
