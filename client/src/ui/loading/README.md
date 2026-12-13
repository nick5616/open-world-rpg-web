# client/src/ui/loading

The loading screen: one opaque Lodestone screen from Play (or a character's
Enter) until the world is entirely ready, then a 0.9 s fade. Nothing of the
game shows before that, and no key reaches it.

| File | What |
| --- | --- |
| `stages.ts` | Pure: the stages in order with their slice of the bar, the creep while a stage waits, `readyStep` (when the world counts as ready), `isSlow` ("Enter now"), and the checklist's rows (`rowViews`). |
| `../../stores/loadingStore.ts` | zustand: stage, label, detail, progress, when each stage was reached and each part finished, the live numbers (`facts`), slow / forced, ready, error. `advance` only moves forward; it resets itself when the play screen opens or closes, and on a reconnect that rebuilds the world. `window.__lodestoneLoading` in debug builds. |
| `LoadingScreen.tsx` | The screen. Mounted by `App` beside the lazy PlayScreen, so it is one element (`data-testid="world-loading"`, `data-stage` = the stage) from the click to the end of the fade. Its window capture listener swallows every key while it is up. |
| `Checklist.tsx` | Every step with a tick and its time, the running ones with a live number (tiles drawn, shaders, jobs left, smooth frames), the time so far, quality and style. Wide screens only (over 1020 x 560). |
| `Panorama.tsx`, `landscape.ts` | The land raised in step with the real one; `landscape.ts` has the numbers (ridges, trees, houses, stars, fireflies; a fixed seed). |
| `hints.ts` | The tips and lore lines it turns through (every 7 s). Keep each true of the game and short. |
| `LodestoneMark.tsx` | The faceted gem (also the title screen's mark). |
| `stages.test.ts`, `landscape.test.ts` | Stage slices, creep, `readyStep`, `isSlow`, `rowViews`, the store, the hints; the landscape's geometry. |
| `dev/loading-shots.mjs` | Evidence from the real client: a screenshot per stage, the timeline, every frame checked for the game showing early, keys during the load, long tasks, the "Enter now" path. |

Who reports what:

- `open`: the store's start, timed from the moment the play screen opens (the PlayScreen chunk is loading).
- `connect`: `net/NetPlay.tsx` while connecting (online), with the character's name. Listed in the checklist only online.
- `generator` / `atlas` / `workers` / `towns`: `world/WorldCanvas.tsx` from `WorldRuntime.load`'s status.
- `land` / `paint` / `shaders` / `details` / `settle`, then ready: `WorldCanvas`'s
  50 ms check through `readyStep`: a lod <= 1 tile drawn under the player,
  terrain textures, the shader warm-up (`world/warmup.ts`), then towns idle,
  scatter idle (`ScatterManager.idle()`) and no terrain or scatter jobs left,
  then 20 frames in a row under 40 ms. `worldDebug.firstPlayableMs` is set at
  that moment (audio, tips and the Auto quality governor start from it).

The checklist's two groups run side by side and tick off on their own: the
essentials (ground, textures, shaders; the textures and the warm-up usually
finish before the near ground) and the details (towns, trees and grass, far
hills). The panorama follows the same facts: the sky clears and the ridges
rise with `land`, the hills take colour with the textures, the sun kindles
with the shaders, trees grow and houses go up with `details`, their windows
light when the towns are built, fireflies come out while the frames settle.

No timer lets the world through before it is built. Only the smooth frames
have a cap (4 s: they measure the machine, not the world). A world step that
runs past 25 s offers "Enter now"; only the player can take it. `?loadhold`
(debug builds) holds the details forever, to see that path.

No WebGL here: the GPU is busy building the world behind it. Everything that
moves is a transform/opacity animation or transition (the compositor keeps it
smooth while the main thread compiles shaders or instances a town). Not the
title's CSS cavern: its glowing, filtered gems under the panorama's layers
cost a multi-second paint during the load, so the screen starts from the
cavern's plain gradient instead.

A failed world load shows the error with Reload and Characters (Title, solo);
a lost connection is NetPlay's own panel, drawn above this screen.
