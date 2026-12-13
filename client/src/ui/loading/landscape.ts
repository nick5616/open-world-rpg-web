// The loading screen's landscape, as numbers: three ridges, the trees and
// houses standing on them, the stars and fireflies. Pure and deterministic (a
// fixed seed), so every load draws the same land and screenshots compare.
// Panorama.tsx draws it; landscape.test.ts checks it.
//
// Coordinates: x across the panorama 0..1, y up from its foot 0..1.

export interface Ridge {
  /** Mean height. */
  base: number;
  /** Sine waves [amplitude, cycles across the width, phase]. */
  waves: [number, number, number][];
  /** Share of sharpened (|sin|) crags in the outline. */
  crag: number;
}

export const FAR: Ridge = { base: 0.6, waves: [[0.12, 1.3, 0.4], [0.06, 3.1, 2.2], [0.025, 7.7, 0.9]], crag: 0.55 };
export const MID: Ridge = { base: 0.37, waves: [[0.07, 1.7, 3.1], [0.035, 4.3, 1.3], [0.012, 11, 0.2]], crag: 0.2 };
export const NEAR: Ridge = { base: 0.16, waves: [[0.045, 1.1, 5.2], [0.02, 3.7, 0.6], [0.008, 13, 2.4]], crag: 0 };

export function ridgeHeight(r: Ridge, x: number): number {
  let h = r.base;
  for (const [a, f, p] of r.waves) {
    const s = Math.sin(Math.PI * 2 * f * x + p);
    // A crag folds the wave's troughs up into peaks: sharp tops, soft valleys.
    h += a * ((1 - r.crag) * s + r.crag * (1 - 2 * Math.abs(Math.cos(Math.PI * f * x + p / 2))));
  }
  return h;
}

/** The ridge as a closed SVG path in a 1000 x 1000 box (y down), filled to the foot. */
export function ridgePath(r: Ridge, steps = 160): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    pts.push(`${(x * 1000).toFixed(1)},${((1 - ridgeHeight(r, x)) * 1000).toFixed(1)}`);
  }
  return `M0,1000 L${pts.join(' L')} L1000,1000 Z`;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Sprite {
  x: number;
  /** Foot of the sprite (sunk a little into the ridge). */
  y: number;
  /** Height in vh. */
  h: number;
  /** Seconds after its cue before it grows. */
  delay: number;
  /** Which outline (trees: 0..2 pine shapes; houses: 0..1). */
  shape: number;
}

/** The town on the middle ridge spans this stretch; no trees stand in it. */
export const TOWN_SPAN: [number, number] = [0.64, 0.8];

function scatter(seed: number, ridge: Ridge, count: number, hMin: number, hMax: number, skip: [number, number] | null, shapes: number): Sprite[] {
  const r = rng(seed);
  const out: Sprite[] = [];
  for (let i = 0; out.length < count && i < count * 8; i++) {
    const x = 0.01 + r() * 0.98;
    if (skip && x > skip[0] && x < skip[1]) continue;
    out.push({ x, y: ridgeHeight(ridge, x) - 0.012, h: hMin + r() * (hMax - hMin), delay: 0, shape: Math.floor(r() * shapes) });
  }
  // They grow left to right like a wave, with a little jitter.
  out.sort((a, b) => a.x - b.x);
  const j = rng(seed ^ 0x9e3779b9);
  out.forEach((s, i) => (s.delay = (i / out.length) * 1.1 + j() * 0.25));
  return out;
}

export const MID_TREES = scatter(7, MID, 30, 2.4, 4.2, TOWN_SPAN, 3);
export const NEAR_TREES = scatter(11, NEAR, 18, 6.5, 11, null, 3);
export const HOUSES: Sprite[] = (() => {
  const r = rng(23);
  const n = 7;
  return Array.from({ length: n }, (_, i) => {
    const x = TOWN_SPAN[0] + 0.012 + (i / (n - 1)) * (TOWN_SPAN[1] - TOWN_SPAN[0] - 0.024) + (r() - 0.5) * 0.01;
    return { x, y: ridgeHeight(MID, x) - 0.008, h: 2.6 + r() * 1.4, delay: 0.15 + i * 0.12, shape: i % 2 };
  });
})();

export interface Spark {
  /** % of the screen (stars) or of the panorama (fireflies). */
  x: number;
  y: number;
  size: number;
  /** Seconds: animation length and offset. */
  dur: number;
  delay: number;
}

export const STARS: Spark[] = (() => {
  const r = rng(31);
  return Array.from({ length: 46 }, () => ({ x: r() * 100, y: r() * 52, size: 1 + Math.floor(r() * 3) * 0.6, dur: 2.4 + r() * 4, delay: -r() * 6 }));
})();

export const FIREFLIES: Spark[] = (() => {
  const r = rng(43);
  return Array.from({ length: 14 }, () => ({ x: 3 + r() * 94, y: 4 + r() * 22, size: 3 + r() * 2, dur: 5 + r() * 5, delay: -r() * 8 }));
})();
