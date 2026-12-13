// The loading screen's state (ui/loading): which stage the way into the world
// has reached and when, what the world reports while it builds (the
// checklist's live numbers), whether the world is ready, or why it failed.
// The play flow reports into it (App's lazy PlayScreen, NetPlay connecting,
// WorldCanvas's runtime load and readiness checks); ui/loading/LoadingScreen.tsx
// draws it.

import { create } from 'zustand';
import { useAppStore } from './appStore';
import { DEBUG } from '../config';
import { NO_PARTS, PART_IDS, STAGE_ORDER, STAGES, stageProgress, type DoneAt, type Parts, type StageId, type Times } from '../ui/loading/stages';

/** Live numbers for the checklist (WorldCanvas's 50 ms check). */
export interface LoadingFacts {
  /** Terrain tiles drawn. */
  tiles: number;
  textureMB: number;
  /** Shader programs compiled by the warm-up (0 until it is done). */
  programs: number;
  /** Terrain and scatter jobs queued or running. */
  backlog: number;
  /** Smooth frames in a row while settling. */
  calm: number;
}

const NO_FACTS: LoadingFacts = { tiles: 0, textureMB: 0, programs: 0, backlog: 0, calm: 0 };

interface LoadingState {
  stage: StageId;
  label: string;
  /** A small second line (the character's name while connecting, what the step is doing). */
  detail: string | null;
  /** The bar's floor (0..1) and the point it creeps toward while it waits. */
  progress: number;
  next: number;
  /** When each stage was reached, and the world let through (performance.now()). */
  times: Times;
  /** The parts that run side by side (the essentials, the details), as they stand now, and when each first finished. */
  parts: Parts;
  doneAt: DoneAt;
  facts: LoadingFacts;
  /** A step has run long (stages.ts isSlow): the screen offers "Enter now". */
  slow: boolean;
  /** The player chose "Enter now": WorldCanvas lets the world through at its next check. */
  forced: boolean;
  ready: boolean;
  error: string | null;
  /** Moves forward only: an earlier stage than the current one is ignored. */
  advance: (stage: StageId, opts?: { frac?: number; detail?: string | null }) => void;
  /** The live numbers and the parts; a report that changes nothing changes no state. */
  report: (facts: LoadingFacts, parts?: Parts) => void;
  setSlow: (slow: boolean) => void;
  force: () => void;
  finish: () => void;
  fail: (error: string) => void;
  /** Back to the start (leaving the world, or a reconnect that rebuilds it). */
  reset: () => void;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const initial = () => ({
  stage: 'open' as StageId,
  label: STAGES.open.label,
  detail: null,
  progress: 0,
  next: STAGES.open.next,
  times: {} as Times,
  parts: NO_PARTS,
  doneAt: {} as DoneAt,
  facts: NO_FACTS,
  slow: false,
  forced: false,
  ready: false,
  error: null,
});

const sameFacts = (a: LoadingFacts, b: LoadingFacts) => a.tiles === b.tiles && a.textureMB === b.textureMB && a.programs === b.programs && a.backlog === b.backlog && a.calm === b.calm;

export const useLoadingStore = create<LoadingState>()((set, get) => ({
  ...initial(),
  advance: (stage, opts) => {
    const s = get();
    if (s.ready || s.error) return;
    const i = STAGE_ORDER.indexOf(stage);
    const cur = STAGE_ORDER.indexOf(s.stage);
    if (i < cur) return;
    const progress = Math.max(s.progress, stageProgress(stage, opts?.frac ?? 0));
    const detail = opts && 'detail' in opts ? (opts.detail ?? null) : i === cur ? s.detail : null;
    if (stage === s.stage && progress === s.progress && detail === s.detail) return;
    const times = stage === s.stage || s.times[stage] !== undefined ? s.times : { ...s.times, [stage]: now() };
    set({ stage, label: STAGES[stage].label, detail, progress, next: STAGES[stage].next, times, slow: stage === s.stage ? s.slow : false });
  },
  report: (facts, parts) => {
    const s = get();
    if (s.ready) return;
    const patch: Partial<LoadingState> = {};
    if (!sameFacts(facts, s.facts)) patch.facts = facts;
    if (parts && PART_IDS.some((id) => parts[id] !== s.parts[id])) {
      patch.parts = parts;
      let doneAt = s.doneAt;
      for (const id of PART_IDS) if (parts[id] && doneAt[id] === undefined) doneAt = { ...doneAt, [id]: now() };
      patch.doneAt = doneAt;
    }
    if (patch.facts || patch.parts) set(patch);
  },
  setSlow: (slow) => {
    if (get().slow !== slow) set({ slow });
  },
  force: () => set({ forced: true }),
  finish: () => set((s) => ({ ready: true, progress: 1, next: 1, error: null, slow: false, times: { ...s.times, ready: now() } })),
  fail: (error) => set({ error }),
  reset: () => set({ ...initial(), times: useAppStore.getState().screen === 'play' ? { open: now() } : {} }),
}));

// Every way into the world starts the screen from its first stage, timed from
// the moment the play screen opens (Play, a character's Enter, autoplay);
// leaving the world clears it. Synchronous with setScreen, so it lands before
// the play screen renders (and before anything there reports a stage).
const onScreen = (screen: string, prev?: string) => {
  if (screen === 'play' && prev !== 'play') useLoadingStore.setState({ ...initial(), times: { open: now() } });
  else if (screen !== 'play') useLoadingStore.getState().reset();
};
onScreen(useAppStore.getState().screen);
useAppStore.subscribe((s, p) => {
  if (s.screen !== p.screen) onScreen(s.screen, p.screen);
});

// Debug builds: scripts read the stages and times (ui/loading/dev/loading-shots.mjs).
if (DEBUG && typeof window !== 'undefined') (window as unknown as { __lodestoneLoading: typeof useLoadingStore }).__lodestoneLoading = useLoadingStore;
