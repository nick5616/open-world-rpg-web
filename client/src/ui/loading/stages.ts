// The loading screen's stages, in the order a load passes through them, and
// the bar's arithmetic. Pure (stages.test.ts); the store is
// stores/loadingStore.ts, the screen LoadingScreen.tsx.
//
// Each stage owns a slice of the bar [at, next). Reaching a stage jumps the
// bar to its `at`; while the stage waits the bar creeps toward `next` (never
// reaching it), so a long step still looks alive without the bar lying about
// being done. Slices are sized by how long each step usually takes on a
// first visit (the atlas build and the shader warm-up are the long ones).

export type StageId = 'open' | 'connect' | 'generator' | 'atlas' | 'workers' | 'towns' | 'land' | 'paint' | 'shaders' | 'details' | 'settle';

export interface Stage {
  label: string;
  at: number;
  next: number;
}

export const STAGES: Record<StageId, Stage> = {
  open: { label: 'Opening the way', at: 0, next: 0.05 },
  connect: { label: 'Reaching the realm', at: 0.05, next: 0.1 },
  generator: { label: 'Waking the generator', at: 0.1, next: 0.16 },
  atlas: { label: 'Shaping the world', at: 0.16, next: 0.3 },
  workers: { label: 'Calling the workers', at: 0.3, next: 0.34 },
  towns: { label: 'Raising towns', at: 0.34, next: 0.42 },
  land: { label: 'Raising the land', at: 0.42, next: 0.56 },
  paint: { label: 'Painting the ground', at: 0.56, next: 0.62 },
  shaders: { label: 'Kindling the light', at: 0.62, next: 0.8 },
  details: { label: 'Growing forests, building towns', at: 0.8, next: 0.95 },
  settle: { label: 'Settling in', at: 0.95, next: 1 },
};

export const STAGE_ORDER: StageId[] = ['open', 'connect', 'generator', 'atlas', 'workers', 'towns', 'land', 'paint', 'shaders', 'details', 'settle'];

/** WorldRuntime.load's onStatus strings (world/core/runtime.ts) to stages. */
export const RUNTIME_STAGES: Record<string, StageId> = {
  'Loading generator': 'generator',
  'Shaping the world': 'atlas',
  'Starting workers': 'workers',
  'Raising towns': 'towns',
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Where the bar stands `frac` of the way through a stage. */
export function stageProgress(id: StageId, frac = 0): number {
  const s = STAGES[id];
  return s.at + (s.next - s.at) * clamp01(frac);
}

/** Share of the gap toward `next` the creep can cover; it never arrives on its own. */
export const CREEP_SHARE = 0.85;
/** Seconds for the creep to cover ~63% of its share. */
export const CREEP_TAU_S = 6;

/** The bar's target `seconds` after reaching `at` with `next` ahead. */
export function creep(at: number, next: number, seconds: number): number {
  if (next <= at) return at;
  return at + (next - at) * CREEP_SHARE * (1 - Math.exp(-Math.max(0, seconds) / CREEP_TAU_S));
}

/**
 * When the world counts as ready: the ground under you drawn and textured,
 * every shader compiled, then the details (towns built, trees and grass in
 * range binned, the terrain queue drained), then SETTLE_FRAMES smooth frames
 * in a row so whatever the GPU still uploads hitches under the curtain
 * instead of in the first second of play.
 *
 * Only the smooth frames have a cap (SETTLE_CAP_MS): they measure the
 * machine, not the world, and a slow GPU may never manage them. Nothing else
 * lets the world through on a timer: a step that takes longer than SLOW_MS
 * offers the player "Enter now" instead (isSlow), and only the player can
 * take it.
 */
export const SETTLE_FRAMES = 20;
export const SETTLE_FRAME_MS = 40;
export const SETTLE_CAP_MS = 4_000;
export const SLOW_MS = 25_000;

export interface ReadyCheck {
  /** A lod <= 1 terrain tile drawn under the player. */
  under: boolean;
  textures: boolean;
  shaders: boolean;
  /** Towns built, scatter binned, no terrain or scatter jobs left. */
  details: boolean;
  /** Pending terrain/scatter jobs now, and when the details stage began. */
  backlog: number;
  backlogAtStart: number;
  /** Consecutive frames under SETTLE_FRAME_MS. */
  calmFrames: number;
  /** ms since the details were in (0: not yet). */
  sinceDetails: number;
}

export type ReadyStep = { stage: StageId; frac: number } | { stage: 'ready' };

/** Which stage a world load is in, from what the world reports. */
export function readyStep(c: ReadyCheck): ReadyStep {
  if (!c.under) return { stage: 'land', frac: 0 };
  if (!c.textures) return { stage: 'paint', frac: 0 };
  if (!c.shaders) return { stage: 'shaders', frac: 0 };
  if (!c.details) {
    const frac = c.backlogAtStart > 0 ? 1 - Math.min(c.backlog, c.backlogAtStart) / c.backlogAtStart : 0;
    return { stage: 'details', frac };
  }
  if (c.calmFrames < SETTLE_FRAMES && c.sinceDetails <= SETTLE_CAP_MS) return { stage: 'settle', frac: c.calmFrames / SETTLE_FRAMES };
  return { stage: 'ready' };
}

/** Whether a world step has run long enough to offer "Enter now" (never before the world exists, never while settling). */
export function isSlow(stage: StageId, msInStage: number): boolean {
  return (stage === 'land' || stage === 'paint' || stage === 'shaders' || stage === 'details') && msInStage > SLOW_MS;
}

// The checklist: every step the screen lists, in order. Two groups run side
// by side inside their stages, each row ticking off on its own: the
// essentials (the ground under you, its textures, the shaders: `land` to
// `shaders`; textures and the warm-up usually finish before the near ground
// does) and the details (houses, trees and grass, far hills: `details`). The
// rest follow the stages.

export type PartId = 'land' | 'paint' | 'shaders' | 'houses' | 'wilds' | 'hills';
export const PART_IDS: PartId[] = ['land', 'paint', 'shaders', 'houses', 'wilds', 'hills'];
export type RowId = Exclude<StageId, 'details'> | PartId;

const GROUPS: { parts: PartId[]; first: StageId; last: StageId }[] = [
  { parts: ['land', 'paint', 'shaders'], first: 'land', last: 'shaders' },
  { parts: ['houses', 'wilds', 'hills'], first: 'details', last: 'details' },
];

export const ROWS: { id: RowId; label: string }[] = [
  { id: 'open', label: 'Opening the way' },
  { id: 'connect', label: 'Reaching the realm' },
  { id: 'generator', label: 'Waking the generator' },
  { id: 'atlas', label: 'Shaping the world' },
  { id: 'workers', label: 'Calling the workers' },
  { id: 'towns', label: 'Laying out towns' },
  { id: 'land', label: 'Raising the land' },
  { id: 'paint', label: 'Painting the ground' },
  { id: 'shaders', label: 'Kindling the light' },
  { id: 'houses', label: 'Building the towns' },
  { id: 'wilds', label: 'Growing forests and grass' },
  { id: 'hills', label: 'Drawing the far hills' },
  { id: 'settle', label: 'Settling in' },
];

export type RowState = 'done' | 'active' | 'waiting';
export interface RowView {
  id: RowId;
  label: string;
  state: RowState;
  /** How long it took, once done (null: unknown, e.g. a step the load skipped). */
  ms: number | null;
}

/** When each stage was reached, and the world let through (`ready`); performance.now() ms. */
export type Times = Partial<Record<StageId | 'ready', number>>;
/** When each part first finished. */
export type DoneAt = Partial<Record<PartId, number>>;
export type Parts = Record<PartId, boolean>;
export const NO_PARTS: Parts = { land: false, paint: false, shaders: false, houses: false, wilds: false, hills: false };

/** The checklist as it stands. `connect` is listed only for an online load (one that reached it). */
export function rowViews(stage: StageId, ready: boolean, times: Times, doneAt: DoneAt, parts: Parts): RowView[] {
  const idx = (id: StageId) => STAGE_ORDER.indexOf(id);
  const cur = idx(stage);
  /** When the first stage after `i` was reached (or the world let through). */
  const end = (i: number): number | undefined => {
    for (let j = i + 1; j < STAGE_ORDER.length; j++) {
      const t = times[STAGE_ORDER[j]];
      if (t !== undefined) return t;
    }
    return times.ready;
  };
  const out: RowView[] = [];
  for (const row of ROWS) {
    if (row.id === 'connect' && times.connect === undefined) continue;
    const g = GROUPS.find((x) => (x.parts as string[]).includes(row.id));
    if (g) {
      const id = row.id as PartId;
      const lo = idx(g.first);
      const hi = idx(g.last);
      const inside = cur >= lo && cur <= hi;
      const done = ready || cur > hi || (inside && parts[id]);
      const state: RowState = done ? 'done' : inside ? 'active' : 'waiting';
      const start = times[g.first];
      const fin = doneAt[id] ?? (done ? end(hi) : undefined);
      out.push({ ...row, state, ms: done && start !== undefined && fin !== undefined ? Math.max(0, fin - start) : null });
      continue;
    }
    const i = idx(row.id as StageId);
    const state: RowState = ready || i < cur ? 'done' : i === cur ? 'active' : 'waiting';
    const start = times[row.id as StageId];
    const fin = end(i);
    out.push({ ...row, state, ms: state === 'done' && start !== undefined && fin !== undefined ? Math.max(0, fin - start) : null });
  }
  return out;
}
