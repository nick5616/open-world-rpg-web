// Play-screen mount for the generated world: loads the world runtime (wasm,
// atlas, workers), then renders WP02's GameCanvas with the wasm-backed ground
// query, the streamed terrain and the world's own sky/post chain. It reports
// every step into the loading screen (stores/loadingStore.ts, ui/loading),
// which stays up until the world is entirely ready: the ground under the
// player drawn and textured, every shader compiled, the towns built, trees and
// grass in range binned, the terrain queue drained, then a run of smooth
// frames (ui/loading/stages.ts `readyStep`). That moment is the "first
// playable frame" the benchmark measures (worldDebug.firstPlayableMs).
//
// Takes the same props as GameCanvas (minus ground/terrain/environment), so
// WP06 can pass onStep here exactly as it would to GameCanvas.

import { useEffect, useState, type ComponentProps } from 'react';
import { GameCanvas } from '../scene/GameCanvas';
import { useDebugStore } from '../stores/debugStore';
import { localPlayer } from '../state/live';
import { DEBUG, SOLO } from '../config';
import { WorldRuntime } from './core/runtime';
import { MESH_CACHE, worldSeed } from './config';
import { WorldScene } from './WorldScene';
import { worldDebug } from './debug/worldDebug';
import { tileSize } from './terrain/quadtree';
import { useLoadingStore } from '../stores/loadingStore';
import { RUNTIME_STAGES, SETTLE_FRAME_MS, isSlow, readyStep } from '../ui/loading/stages';
// WP12: towers and waypoint stones (structure overlay visuals).
import { StructuresLayer } from './structures/StructuresLayer';
// WP20: towns, roads, structures and townsfolk (client/src/world/buildings/README.md).
import { TownsLayer } from './buildings/TownsLayer';
// Playtest 4 (CR 052): the guiding wisp, signposts, board papers, landmarks from afar, the level-up glow.
import { DiegeticLayer } from './DiegeticLayer';

type Props = Omit<ComponentProps<typeof GameCanvas>, 'ground' | 'terrain' | 'environment' | 'ownComposer'> & {
  /** Teleport to the atlas spawn once loaded. Default: in solo (online, the zone server places you). */
  spawnOnLand?: boolean;
  /** World seed; online play passes the zone's Welcome seed, solo uses the URL/env default. */
  seed?: string;
  /** The world's genVersion (online: Welcome.genVersion), so a world pinned to an older generator loads its archived wasm. */
  genVersion?: string;
  /** Called with the loaded runtime before the canvas mounts (online play swaps its prediction ground to it). */
  onRuntime?: (r: WorldRuntime) => void;
};

export function WorldCanvas({ spawnOnLand = SOLO, seed, genVersion, onRuntime, ...rest }: Props) {
  const [runtime, setRuntime] = useState<WorldRuntime | null>(null);
  const [playable, setPlayable] = useState(false);

  // Leaving the world (or a reconnect that rebuilds it) starts the loading screen over.
  useEffect(() => () => useLoadingStore.getState().reset(), []);

  useEffect(() => {
    let alive = true;
    let loaded: WorldRuntime | null = null;
    const loading = useLoadingStore.getState();
    loading.advance('generator');
    const onStatus = (s: string) => {
      const stage = RUNTIME_STAGES[s];
      if (alive && stage) loading.advance(stage);
    };
    WorldRuntime.load(seed ?? worldSeed(), { meshCache: MESH_CACHE, genVersion, onStatus })
      .then((r) => {
        if (!alive) {
          r.dispose();
          return;
        }
        loaded = r;
        onRuntime?.(r);
        setRuntime(r);
        loading.advance('land');
        if (spawnOnLand) {
          const s = r.spawnPoint();
          useDebugStore.getState().teleport({ x: s.x, z: s.z });
        }
      })
      .catch((err: unknown) => {
        console.error('[world] failed to load', err);
        if (alive) loading.fail(String((err as Error)?.message ?? err));
      });
    return () => {
      alive = false;
      loaded?.dispose();
    };
  // onRuntime is read once per load on purpose (a new callback identity must not reload the world).
  }, [spawnOnLand, seed, genVersion]);

  // Entirely ready (ui/loading/stages.ts `readyStep`): a tile at lod <= 1
  // drawn under the player, the terrain textures in, the shader warm-up done
  // (WP19b, warmup.ts: play starts with every program compiled), then the
  // details (playtest 6 polish: a new character arrived to townsfolk on bare
  // grass while the houses popped in; now trees and grass too, and the
  // terrain queue), then smooth frames so the last GPU uploads hitch under
  // the curtain. Only the smooth frames have a cap (they measure the machine);
  // a step that runs long offers the player "Enter now" instead (stages.ts).
  useEffect(() => {
    if (!runtime || playable) return;
    const loading = useLoadingStore.getState();
    const noWarmup = new URLSearchParams(location.search).has('nowarmup');
    // `?loadhold` (debug builds): the details never finish, to see "Enter now" (ui/loading/dev/loading-shots.mjs).
    const hold = DEBUG && new URLSearchParams(location.search).has('loadhold');
    let detailsAt = 0;
    let backlogAtStart = 0;
    let lastStage = '';
    let stageSince = performance.now();
    // Frame pacing, sampled by rAF (the canvas draws in the same frames).
    let calmFrames = 0;
    let lastFrame = stageSince;
    let raf = 0;
    const frame = (now: number) => {
      calmFrames = now - lastFrame < SETTLE_FRAME_MS ? calmFrames + 1 : 0;
      lastFrame = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const backlog = () => runtime.pool.queued + runtime.pool.inFlight;
    const id = setInterval(() => {
      const now = performance.now();
      const p = localPlayer.pos;
      const drawn = worldDebug.terrain?.drawnTiles() ?? [];
      const under = drawn.some((t) => {
        const s = tileSize(t.lod);
        return t.lod <= 1 && p.x >= t.cx * 64 && p.x < t.cx * 64 + s && p.z >= t.cz * 64 && p.z < t.cz * 64 + s;
      });
      const towns = !worldDebug.townsIdle || worldDebug.townsIdle();
      const wilds = worldDebug.scatter ? worldDebug.scatter.idle() : true;
      const left = backlog();
      const step = readyStep({
        under,
        textures: worldDebug.textureBytes > 0,
        shaders: worldDebug.shadersWarm || noWarmup,
        details: towns && wilds && left === 0 && !hold,
        backlog: left,
        backlogAtStart,
        calmFrames,
        sinceDetails: detailsAt ? now - detailsAt : 0,
      });
      // The player chose "Enter now" (the screen offers it once a step runs long).
      if (step.stage === 'ready' || useLoadingStore.getState().forced) {
        worldDebug.firstPlayableMs = now;
        loading.finish();
        setPlayable(true);
        return;
      }
      if ((step.stage === 'details' || step.stage === 'settle') && !backlogAtStart) backlogAtStart = Math.max(1, left);
      if (step.stage === 'settle' && !detailsAt) {
        detailsAt = now;
        calmFrames = 0; // frames during the warm-up draw nothing: count from here
      }
      // The checklist's parts: the essentials as they come in, the details once the essentials are in (their times run from there).
      const essentials = step.stage === 'details' || step.stage === 'settle';
      loading.report(
        { tiles: drawn.length, textureMB: Math.round(worldDebug.textureBytes / 1e5) / 10, programs: worldDebug.warmup?.programs ?? 0, backlog: left, calm: step.stage === 'settle' ? calmFrames : 0 },
        { land: under, paint: worldDebug.textureBytes > 0, shaders: worldDebug.shadersWarm || noWarmup, houses: essentials && towns, wilds: essentials && wilds, hills: essentials && left === 0 },
      );
      const detail = step.stage === 'shaders' ? 'compiling shaders' : step.stage === 'details' ? (towns ? (wilds ? 'the far hills' : 'trees and grass') : 'townsfolk and houses') : null;
      loading.advance(step.stage, { frac: step.frac, detail });
      // Time in the screen's stage (which only moves forward; readyStep's can step back when a tile swaps).
      const shown = useLoadingStore.getState().stage;
      if (shown !== lastStage) {
        lastStage = shown;
        stageSince = now;
      }
      loading.setSlow(isSlow(shown, now - stageSince));
    }, 50);
    return () => {
      clearInterval(id);
      cancelAnimationFrame(raf);
    };
  }, [runtime, playable]);

  if (!runtime) return null;
  return <GameCanvas {...rest} ground={runtime.ground} terrain={<><WorldScene runtime={runtime} /><StructuresLayer runtime={runtime} /><TownsLayer runtime={runtime} /><DiegeticLayer runtime={runtime} /></>} environment={false} ownComposer />;
}
