// The loading screen: from Play (or a character's Enter) until the world is
// entirely ready (ground drawn and textured, every shader compiled, towns,
// trees and grass in, frames smooth), then it fades away. Mounted by App for
// the whole play screen, so it is one element from the lazy PlayScreen chunk
// through the zone connection to the last settled frame (scripts wait for
// `[data-testid="world-loading"]` to detach).
//
// What it shows: the gem and the bar with the step in words; a checklist of
// every step with its time and live numbers (Checklist.tsx, wide screens);
// and a landscape that is raised in step with the real one (Panorama.tsx):
// out of the title's cavern the sky clears and the ridges rise with the
// terrain, take colour with its textures, the sun kindles with the shaders,
// trees grow and houses go up with the towns and scatter, fireflies come out
// while the frames settle.
//
// Pure CSS and a little SVG, no WebGL: the GPU is busy building the world
// behind it. Everything that moves is a transform/opacity animation or
// transition, so it stays smooth on the compositor while the main thread is
// blocked compiling shaders or instancing a town.
//
// Until the world is ready no key reaches the game: the player cannot walk,
// open a panel or cast unseen (see the capture listener below).

import { useEffect, useRef, useState } from 'react';
import { useLoadingStore } from '../../stores/loadingStore';
import { useAppStore } from '../../stores/appStore';
import { SOLO } from '../../config';
import { LodestoneMark } from './LodestoneMark';
import { creep, STAGE_ORDER, type Parts, type StageId } from './stages';
import { HINT_S, HINTS, hintAt } from './hints';
import { Panorama, PANORAMA_CSS } from './Panorama';
import { Checklist, CHECKLIST_CSS } from './Checklist';

const FADE_MS = 900;

// While the curtain is up (and not fading) every key stops here, before the
// game's own listeners: this module loads with App, ahead of the play screen's
// chunk, so its window capture listener runs first (stopImmediatePropagation
// also stops the capture listeners PhotoMode, FishingHud and InstrumentHud add
// at their module load). Default actions are untouched: the browser's own keys
// (reload, full screen, dev tools) and the curtain's buttons still work.
let blocking = false;
if (typeof window !== 'undefined') {
  const swallow = (e: Event) => {
    if (!blocking) return;
    const t = e.target as Element | null;
    if (t?.closest?.('[data-testid="world-loading"] button, [data-testid="net-overlay"]')) return;
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', swallow, true);
  window.addEventListener('keypress', swallow, true);
}

/**
 * The curtain's classes for every stage reached so far, and for the parts
 * already in (the panorama's cues): the colour comes with the textures and
 * the sun with the shaders even while the near ground is still on its way.
 */
function stageClasses(stage: StageId, ready: boolean, parts: Parts): string {
  const at = ready ? STAGE_ORDER.length - 1 : STAGE_ORDER.indexOf(stage);
  let c = '';
  for (let i = 0; i <= at; i++) c += ` ls-at-${STAGE_ORDER[i]}`;
  if (at < STAGE_ORDER.indexOf('paint') && parts.paint) c += ' ls-at-paint';
  if (at < STAGE_ORDER.indexOf('shaders') && parts.shaders) c += ' ls-at-shaders';
  if (parts.houses || ready) c += ' ls-part-houses';
  return c;
}

export function LoadingScreen() {
  const ready = useLoadingStore((s) => s.ready);
  const label = useLoadingStore((s) => s.label);
  const detail = useLoadingStore((s) => s.detail);
  const error = useLoadingStore((s) => s.error);
  const [gone, setGone] = useState(ready);

  useEffect(() => {
    if (!ready) {
      setGone(false);
      return;
    }
    const t = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(t);
  }, [ready]);

  if (gone) return null;
  return <Curtain leaving={ready} label={label} detail={detail} error={error} />;
}

function Curtain({ leaving, label, detail, error }: { leaving: boolean; label: string; detail: string | null; error: string | null }) {
  const stage = useLoadingStore((s) => s.stage);
  const parts = useLoadingStore((s) => s.parts);
  const slow = useLoadingStore((s) => s.slow);
  const fill = useRef<HTMLDivElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const orbit = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(() => ({ start: Math.floor(Math.random() * HINTS.length), step: 0 }));

  // The bar: eases toward the store's floor plus a creep toward the next
  // stage, never backwards. Written straight to the DOM (no re-render per frame).
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let last = performance.now();
    let floor = -1;
    let since = last;
    const loop = (now: number) => {
      const s = useLoadingStore.getState();
      if (s.progress !== floor) {
        floor = s.progress;
        since = now;
      }
      const target = s.ready ? 1 : creep(s.progress, s.next, (now - since) / 1000);
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      shown = Math.max(shown, shown + (target - shown) * Math.min(1, dt * (s.ready ? 9 : 4)));
      if (fill.current) fill.current.style.clipPath = `inset(0 ${(1 - shown) * 100}% 0 0 round 6px)`;
      if (pct.current) pct.current.textContent = `${Math.floor(shown * 100)}%`;
      // The motes are drawn in as the world comes together (a lodestone pulls).
      if (orbit.current) orbit.current.style.transform = `scale(${1 - 0.32 * shown})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setHint((h) => ({ ...h, step: h.step + 1 })), HINT_S * 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    blocking = !leaving;
    return () => {
      blocking = false;
    };
  }, [leaving]);

  const h = hintAt(hint.start, hint.step);
  const back = () => useAppStore.getState().setScreen(SOLO ? 'title' : 'account');

  return (
    <div data-testid="world-loading" data-ready={leaving ? 'true' : 'false'} data-stage={leaving ? 'ready' : stage} className={`ls-ld${leaving ? ' ls-ld-leaving' : ''}${stageClasses(stage, leaving, parts)}`} aria-busy={!leaving}>
      <style>{CSS}</style>
      <style>{PANORAMA_CSS}</style>
      <style>{CHECKLIST_CSS}</style>
      <div className="ls-ld-cave" />
      <Panorama />
      <div className="ls-ld-veil" />
      {!error && <Checklist />}
      <div className="ls-ld-centre">
        <div className="ls-ld-stone">
          <div className="ls-ld-halo" />
          <div className="ls-ld-orbit" ref={orbit}>
            <div className="ls-ld-ring ls-ld-r1">
              <i style={{ top: '-3px', left: 'calc(50% - 3px)' }} />
              <i style={{ bottom: '12%', left: '6%' }} />
              <i style={{ bottom: '12%', right: '6%' }} />
            </div>
            <div className="ls-ld-ring ls-ld-r2">
              <i style={{ top: 'calc(50% - 2px)', left: '-2px' }} />
              <i style={{ top: 'calc(50% - 2px)', right: '-2px' }} />
            </div>
            <div className="ls-ld-ring ls-ld-r3">
              <i style={{ top: '8%', left: '20%' }} />
              <i style={{ bottom: '-2px', left: 'calc(50% - 2px)' }} />
              <i style={{ top: '30%', right: '-1px' }} />
              <i style={{ top: '12%', right: '16%' }} />
            </div>
          </div>
          <div className="ls-ld-gem">
            <LodestoneMark width={64} />
          </div>
        </div>

        <div className="ls-ld-logo">LODESTONE</div>

        {error ? (
          <div className="ls-ld-error" role="alert">
            <div className="ls-ld-error-title">The world could not be raised</div>
            <div className="ls-ld-error-text">{error}</div>
            <div className="ls-ld-buttons">
              <button className="ls-ld-btn" onClick={back}>
                {SOLO ? 'Title' : 'Characters'}
              </button>
              <button className="ls-ld-btn ls-ld-btn-main" onClick={() => location.reload()}>
                Reload
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="ls-ld-stage" role="status" aria-live="polite" data-testid="world-loading-stage">
              {leaving ? 'The way is open' : label}
              {!leaving && <span className="ls-ld-dots" aria-hidden><b>.</b><b>.</b><b>.</b></span>}
            </div>
            <div className="ls-ld-bar" role="progressbar" aria-label="Loading the world">
              <div className="ls-ld-fill" ref={fill} />
            </div>
            <div className="ls-ld-meta">
              <span>{detail ?? ' '}</span>
              <span ref={pct}>0%</span>
            </div>
            {slow && !leaving && (
              <div className="ls-ld-slow" data-testid="world-loading-slow">
                <span>This is taking longer than usual. You can keep waiting, or go in now and let the rest finish around you.</span>
                <button className="ls-ld-btn" onClick={() => useLoadingStore.getState().force()}>
                  Enter now
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="ls-ld-hint" key={hint.step}>
        <span className="ls-ld-hint-kind">{h.kind === 'tip' ? 'Tip' : 'Lore'}</span>
        <span className="ls-ld-hint-text">{h.text}</span>
      </div>
    </div>
  );
}

const CSS = `
.ls-ld {
  position: fixed; inset: 0; z-index: 80; overflow: hidden; background: #05060f; color: #e6e9ff;
  font-family: Georgia, 'Times New Roman', serif; opacity: 1; transition: opacity ${FADE_MS}ms ease; pointer-events: auto; cursor: progress;
  user-select: none; -webkit-user-select: none;
}
.ls-ld-leaving { opacity: 0; pointer-events: none; }
.ls-ld-cave {
  position: absolute; inset: 0; transition: opacity 2.4s ease; will-change: opacity;
  background: linear-gradient(180deg, rgba(5,6,15,0) 60%, #05060f 100%), radial-gradient(ellipse 70% 55% at 50% 38%, #1b2350 0%, #0d1030 45%, #05060f 80%), #05060f;
}
.ls-at-land .ls-ld-cave { opacity: 0; }
.ls-ld-veil {
  position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(ellipse 30% 30% at 50% 40%, rgba(5,6,15,.55) 0%, rgba(5,6,15,0) 100%), radial-gradient(ellipse 75% 70% at 50% 45%, rgba(5,6,15,0) 40%, rgba(5,6,15,.55) 100%);
}
.ls-ld-centre {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 0 16px 20vh; text-align: center; box-sizing: border-box;
}

/* the stone */
.ls-ld-stone { position: relative; width: 170px; height: 170px; margin-bottom: 10px; display: grid; place-items: center; }
.ls-ld-halo {
  position: absolute; inset: 18px; border-radius: 50%;
  background: radial-gradient(circle, rgba(143,176,255,.55) 0%, rgba(110,90,230,.22) 42%, rgba(60,40,160,0) 70%);
  animation: lsLdPulse 3.2s ease-in-out infinite;
}
.ls-ld-orbit { position: absolute; inset: 0; will-change: transform; }
.ls-ld-ring { position: absolute; border-radius: 50%; border: 1px solid rgba(170,180,255,.10); will-change: transform; }
.ls-ld-ring i {
  position: absolute; width: 6px; height: 6px; border-radius: 50%;
  background: radial-gradient(circle, #ffffff 0%, #b9c8ff 45%, rgba(140,160,255,0) 75%);
  box-shadow: 0 0 10px 2px rgba(150,170,255,.55);
}
.ls-ld-r1 { inset: 4px; animation: lsLdSpin 9s linear infinite; }
.ls-ld-r2 { inset: 24px; transform: rotateX(68deg); animation: lsLdTilt 6s linear infinite; border-color: rgba(195,139,255,.16); }
.ls-ld-r2 i { width: 5px; height: 5px; background: radial-gradient(circle, #fff 0%, #d9b8ff 45%, rgba(195,139,255,0) 75%); box-shadow: 0 0 10px 2px rgba(195,139,255,.55); }
.ls-ld-r3 { inset: 40px; animation: lsLdSpin 14s linear infinite reverse; border-color: rgba(77,255,152,.08); }
.ls-ld-r3 i { width: 4px; height: 4px; background: radial-gradient(circle, #fff 0%, #b8ffd6 45%, rgba(77,255,152,0) 75%); box-shadow: 0 0 8px 2px rgba(77,255,152,.4); }
.ls-ld-gem { position: relative; animation: lsLdFloat 4.2s ease-in-out infinite; filter: drop-shadow(0 0 16px rgba(120,150,255,.75)) drop-shadow(0 0 40px rgba(91,63,196,.45)); transition: transform ${FADE_MS}ms ease, filter ${FADE_MS}ms ease; }
.ls-ld-gem svg { display: block; }
.ls-ld-leaving .ls-ld-gem { transform: scale(1.18); filter: drop-shadow(0 0 26px rgba(200,215,255,1)) drop-shadow(0 0 70px rgba(140,120,255,.8)); }

/* words */
.ls-ld-logo {
  margin: 0 0 18px; font: 800 clamp(30px, 7.5vw, 58px)/1 Georgia, 'Times New Roman', serif; letter-spacing: .14em; padding-left: .14em;
  background: linear-gradient(180deg, #ffffff 0%, #d9ccff 32%, #8fa4ff 60%, #5a49d6 84%, #2fbf68 125%);
  -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 0 rgba(10,8,40,.9)) drop-shadow(0 0 22px rgba(110,130,255,.45));
}
.ls-ld-stage { min-height: 1.4em; font-size: clamp(15px, 3.6vw, 19px); letter-spacing: .06em; color: #eef0ff; text-shadow: 0 1px 10px #000; margin-bottom: 12px; }
.ls-ld-dots b { font-weight: 400; animation: lsLdDot 1.4s ease-in-out infinite; opacity: .2; }
.ls-ld-dots b:nth-child(2) { animation-delay: .2s; }
.ls-ld-dots b:nth-child(3) { animation-delay: .4s; }

/* the bar */
.ls-ld-bar {
  position: relative; width: min(440px, 100%); height: 6px; border-radius: 6px; overflow: hidden;
  background: rgba(120,130,230,.13); box-shadow: 0 0 0 1px rgba(170,160,255,.28), 0 0 18px rgba(110,100,255,.25);
}
.ls-ld-fill {
  position: absolute; inset: 0; border-radius: 6px; clip-path: inset(0 100% 0 0 round 6px);
  background: linear-gradient(90deg, #1f5fd6 0%, #4d8cff 30%, #c38bff 68%, #4dff98 100%);
  box-shadow: 0 0 12px rgba(150,140,255,.8);
}
.ls-ld-fill::after {
  content: ''; position: absolute; top: 0; bottom: 0; width: 40%; left: -40%;
  background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55), rgba(255,255,255,0));
  animation: lsLdSheen 2.2s ease-in-out infinite;
}
.ls-ld-meta {
  display: flex; justify-content: space-between; gap: 12px; width: min(440px, 100%); margin-top: 8px;
  font: 12px/1.3 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #aab4ff; opacity: .75;
}
.ls-ld-meta span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.ls-ld-meta span:last-child { font-variant-numeric: tabular-nums; }

/* the hint at the foot */
.ls-ld-hint {
  position: absolute; left: 0; right: 0; bottom: max(22px, env(safe-area-inset-bottom)); padding: 0 16px; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; animation: lsLdHintIn .8s ease both;
}
.ls-ld-hint-kind { font: 600 10px/1 system-ui, sans-serif; letter-spacing: .32em; text-transform: uppercase; color: #8fa4ff; opacity: .8; padding-left: .32em; }
.ls-ld-hint-text { max-width: 560px; font-size: clamp(13px, 3.2vw, 15px); line-height: 1.45; color: #d4daff; opacity: .85; font-style: italic; text-shadow: 0 1px 8px #000; }

/* a step running long */
.ls-ld-slow {
  display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 440px; margin-top: 16px;
  font: 13px/1.45 system-ui, sans-serif; color: #dfe3ff; opacity: .9; animation: lsLdHintIn .8s ease both;
}

/* failure */
.ls-ld-error { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 460px; }
.ls-ld-error-title { font-size: 19px; color: #f3d48a; }
.ls-ld-error-text { font: 13px/1.4 system-ui, sans-serif; color: #e9ecef; opacity: .75; word-break: break-word; user-select: text; -webkit-user-select: text; }
.ls-ld-buttons { display: flex; gap: 10px; margin-top: 6px; }
.ls-ld-btn {
  cursor: pointer; padding: 9px 22px; font: 700 13px/1 Georgia, serif; letter-spacing: .18em; text-transform: uppercase; color: #eef0ff;
  background: rgba(255,255,255,.06); border: 1px solid rgba(170,160,255,.45); border-radius: 3px;
}
.ls-ld-btn-main { background: linear-gradient(180deg, rgba(70,60,170,.85), rgba(30,26,90,.9)); border-color: rgba(170,160,255,.65); box-shadow: 0 0 22px rgba(110,100,255,.4); }
.ls-ld-btn:hover, .ls-ld-btn:focus-visible { outline: none; box-shadow: 0 0 0 1px rgba(10,8,40,.9), 0 0 30px rgba(140,130,255,.65); }

@keyframes lsLdSpin { to { transform: rotate(360deg); } }
@keyframes lsLdTilt { from { transform: rotateX(68deg) rotate(0deg); } to { transform: rotateX(68deg) rotate(360deg); } }
@keyframes lsLdFloat { 0%, 100% { translate: 0 -5px; } 50% { translate: 0 5px; } }
@keyframes lsLdPulse { 0%, 100% { opacity: .65; transform: scale(.94); } 50% { opacity: 1; transform: scale(1.06); } }
@keyframes lsLdSheen { 0% { transform: translateX(0); } 100% { transform: translateX(350%); } }
@keyframes lsLdDot { 0%, 100% { opacity: .2; } 40% { opacity: 1; } }
@keyframes lsLdHintIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

@media (max-width: 520px) {
  .ls-ld-stone { width: 140px; height: 140px; }
}
@media (prefers-reduced-motion: reduce) {
  .ls-ld-ring, .ls-ld-gem, .ls-ld-halo, .ls-ld-fill::after, .ls-ld-dots b, .ls-ld-hint { animation: none !important; }
  .ls-ld-dots b { opacity: .6; }
}
`;
