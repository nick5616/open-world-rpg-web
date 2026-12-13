// The loading screen: stage slices, the creep, when the world counts as ready, the checklist, the store's rules, the hints.

import { beforeEach, describe, expect, it } from 'vitest';
import { creep, CREEP_SHARE, isSlow, NO_PARTS, readyStep, rowViews, RUNTIME_STAGES, SETTLE_CAP_MS, SETTLE_FRAMES, SLOW_MS, STAGE_ORDER, STAGES, stageProgress, type ReadyCheck } from './stages';
import { HINTS, hintAt } from './hints';
import { useLoadingStore } from '../../stores/loadingStore';
import { useAppStore } from '../../stores/appStore';

const READY: ReadyCheck = { under: true, textures: true, shaders: true, details: true, backlog: 0, backlogAtStart: 1, calmFrames: SETTLE_FRAMES, sinceDetails: 500 };

describe('stages', () => {
  it('tile the bar from 0 to 1 in order, without gaps', () => {
    expect(STAGES[STAGE_ORDER[0]].at).toBe(0);
    expect(STAGES[STAGE_ORDER[STAGE_ORDER.length - 1]].next).toBe(1);
    for (let i = 1; i < STAGE_ORDER.length; i++) expect(STAGES[STAGE_ORDER[i]].at).toBe(STAGES[STAGE_ORDER[i - 1]].next);
    for (const id of STAGE_ORDER) expect(STAGES[id].next).toBeGreaterThan(STAGES[id].at);
  });

  it('know every status the world runtime reports', () => {
    for (const s of ['Loading generator', 'Shaping the world', 'Starting workers', 'Raising towns']) expect(RUNTIME_STAGES[s]).toBeDefined();
  });

  it('place a fraction inside its slice', () => {
    expect(stageProgress('details', 0)).toBe(STAGES.details.at);
    expect(stageProgress('details', 1)).toBe(STAGES.details.next);
    expect(stageProgress('details', 7)).toBe(STAGES.details.next);
  });
});

describe('creep', () => {
  it('starts at the floor, rises, and never reaches the next stage', () => {
    expect(creep(0.4, 0.6, 0)).toBe(0.4);
    expect(creep(0.4, 0.6, 3)).toBeGreaterThan(0.4);
    expect(creep(0.4, 0.6, 3)).toBeLessThan(creep(0.4, 0.6, 9));
    expect(creep(0.4, 0.6, 1e6)).toBeCloseTo(0.4 + 0.2 * CREEP_SHARE, 6);
    expect(creep(1, 1, 10)).toBe(1);
  });
});

describe('readyStep', () => {
  it('waits for the ground, then textures, then shaders, then details, then smooth frames', () => {
    expect(readyStep({ ...READY, under: false, textures: false, shaders: false }).stage).toBe('land');
    expect(readyStep({ ...READY, textures: false, shaders: false }).stage).toBe('paint');
    expect(readyStep({ ...READY, shaders: false }).stage).toBe('shaders');
    expect(readyStep({ ...READY, details: false, backlog: 3, backlogAtStart: 4 })).toEqual({ stage: 'details', frac: 0.25 });
    expect(readyStep({ ...READY, calmFrames: SETTLE_FRAMES / 2 })).toEqual({ stage: 'settle', frac: 0.5 });
    expect(readyStep(READY)).toEqual({ stage: 'ready' });
  });

  it('never lets the world through on a timer before it is built; only the smooth frames have a cap', () => {
    expect(readyStep({ ...READY, under: false, textures: false, shaders: false, details: false, calmFrames: 0, sinceDetails: 1e9 }).stage).toBe('land');
    expect(readyStep({ ...READY, details: false, calmFrames: 0, sinceDetails: 1e9 }).stage).toBe('details');
    expect(readyStep({ ...READY, calmFrames: 0, sinceDetails: 0 }).stage).toBe('settle');
    expect(readyStep({ ...READY, calmFrames: 0, sinceDetails: SETTLE_CAP_MS + 1 }).stage).toBe('ready');
  });

  it('offers "Enter now" only for a world step that runs long', () => {
    expect(isSlow('details', SLOW_MS + 1)).toBe(true);
    expect(isSlow('land', SLOW_MS + 1)).toBe(true);
    expect(isSlow('details', SLOW_MS - 1)).toBe(false);
    for (const st of ['open', 'connect', 'generator', 'atlas', 'settle'] as const) expect(isSlow(st, 1e9)).toBe(false);
  });
});

describe('rowViews', () => {
  it('ticks off the steps behind, spins the current one, waits on the rest', () => {
    const rows = rowViews('atlas', false, { open: 0, generator: 100, atlas: 300 }, {}, NO_PARTS);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.connect).toBeUndefined(); // solo: never connected
    expect(by.generator).toMatchObject({ state: 'done', ms: 200 });
    expect(by.atlas).toMatchObject({ state: 'active', ms: null });
    expect(by.land.state).toBe('waiting');
    expect(by.settle.state).toBe('waiting');
  });

  it('ticks the essentials on their own: textures and shaders may finish before the near ground', () => {
    const times = { open: 0, generator: 100, atlas: 300, workers: 1300, towns: 1400, land: 1500 };
    const rows = rowViews('land', false, times, { paint: 3500, shaders: 4000 }, { ...NO_PARTS, paint: true, shaders: true });
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.land).toMatchObject({ state: 'active', ms: null });
    expect(by.paint).toMatchObject({ state: 'done', ms: 2000 });
    expect(by.shaders).toMatchObject({ state: 'done', ms: 2500 });
    expect(by.houses.state).toBe('waiting');
  });

  it('lists the connection online, and ticks the three detail parts on their own', () => {
    const times = { open: 0, connect: 50, generator: 900, land: 2000, details: 3000 };
    const rows = rowViews('details', false, times, { land: 2900, wilds: 3600 }, { ...NO_PARTS, land: true, paint: true, shaders: true, wilds: true });
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.connect).toMatchObject({ state: 'done', ms: 850 });
    expect(by.land).toMatchObject({ state: 'done', ms: 900 });
    expect(by.paint).toMatchObject({ state: 'done', ms: 1000 }); // no time of its own: ends with its group
    expect(by.wilds).toMatchObject({ state: 'done', ms: 600 });
    expect(by.houses.state).toBe('active');
    expect(by.hills.state).toBe('active');
    expect(by.workers).toMatchObject({ state: 'done', ms: null }); // a step the load did not report
  });

  it('is all done once ready', () => {
    const rows = rowViews('settle', true, { open: 0, settle: 5000, ready: 5400 }, {}, NO_PARTS);
    expect(rows.every((r) => r.state === 'done')).toBe(true);
    expect(rows.find((r) => r.id === 'settle')?.ms).toBe(400);
  });
});

describe('loadingStore', () => {
  beforeEach(() => useLoadingStore.getState().reset());

  it('only moves forward', () => {
    const s = useLoadingStore.getState();
    s.advance('atlas');
    s.advance('generator');
    expect(useLoadingStore.getState().stage).toBe('atlas');
    s.advance('details', { frac: 0.5 });
    s.advance('details', { frac: 0.2 });
    expect(useLoadingStore.getState().progress).toBeCloseTo(stageProgress('details', 0.5));
  });

  it('keeps a detail within its stage and drops it on the next', () => {
    const s = useLoadingStore.getState();
    s.advance('connect', { detail: 'Nell' });
    s.advance('connect');
    expect(useLoadingStore.getState().detail).toBe('Nell');
    s.advance('generator');
    expect(useLoadingStore.getState().detail).toBeNull();
  });

  it('times each stage once, and the parts as they finish', () => {
    const s = useLoadingStore.getState();
    s.advance('land');
    const at = useLoadingStore.getState().times.land;
    s.advance('land', { frac: 0.5 });
    expect(useLoadingStore.getState().times.land).toBe(at);
    s.advance('details');
    s.report({ tiles: 4, textureMB: 1, programs: 0, backlog: 3, calm: 0 }, { ...NO_PARTS, houses: true });
    const st = useLoadingStore.getState();
    expect(st.doneAt.houses).toBeDefined();
    expect(st.doneAt.wilds).toBeUndefined();
    s.report({ tiles: 4, textureMB: 1, programs: 0, backlog: 3, calm: 0 }, { ...NO_PARTS, houses: true, wilds: true });
    expect(useLoadingStore.getState().doneAt.houses).toBe(st.doneAt.houses);
    expect(st.facts.backlog).toBe(3);
  });

  it('starts timing when the play screen opens', () => {
    useAppStore.getState().setScreen('play');
    expect(useLoadingStore.getState().times.open).toBeDefined();
    useAppStore.getState().setScreen('title');
    expect(useLoadingStore.getState().times.open).toBeUndefined();
  });

  it('clears "slow" on a new stage, and lets the player force the way in', () => {
    const s = useLoadingStore.getState();
    s.advance('details');
    s.setSlow(true);
    s.advance('settle');
    expect(useLoadingStore.getState().slow).toBe(false);
    s.force();
    expect(useLoadingStore.getState().forced).toBe(true);
  });

  it('finishes, fails and resets', () => {
    const s = useLoadingStore.getState();
    s.finish();
    s.advance('land');
    expect(useLoadingStore.getState()).toMatchObject({ ready: true, progress: 1 });
    s.reset();
    expect(useLoadingStore.getState()).toMatchObject({ ready: false, progress: 0, stage: 'open', error: null });
    s.fail('no wasm');
    s.advance('land');
    expect(useLoadingStore.getState()).toMatchObject({ error: 'no wasm', stage: 'open' });
  });
});

describe('hints', () => {
  it('turn through every hint and wrap', () => {
    const seen = new Set(Array.from({ length: HINTS.length }, (_, i) => hintAt(3, i).text));
    expect(seen.size).toBe(HINTS.length);
    expect(hintAt(0, HINTS.length)).toBe(HINTS[0]);
  });

  it('are short enough for two lines on a phone', () => {
    for (const h of HINTS) expect(h.text.length).toBeLessThanOrEqual(110);
  });
});
