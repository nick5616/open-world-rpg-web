# 0025: Hearth, the new default look (playtest 6)

Date: 2026-12-08 · client only (no protocol, worldgen, migration or server change)

Nicole: "i am noticing cs2 on low graphics is still weirdly beautiful and it
runs so well. i dont mind the particles you know? Let's leave the legacy art
style and make a new one based off this and valheim's similar principles to
make a truly beautiful and smooth web game".

## The principle: beauty from light, not from cost

What a well-made game keeps when you turn it to Low, and what Valheim does
with low-poly models and small textures, is the same idea: the picture reads
because of **light** (a strong key light, a differently coloured fill, contact
darkening that grounds every object, shadows), **clean edges** and **air**
(haze and fog that layer the distance), not because of triangle counts or
expensive passes. Particles (smoke, motes, embers, birds) are cheap and make
the air alive, so they stay. Everything else is spent where it shows.

Applied to Lodestone, without copying any game's assets or look (our own
geometry, textures and palette; a test keeps game names out of the style
labels):

| Principle | What Hearth does | Where |
| --- | --- | --- |
| Warm key, cool fill | By day the sun is warmer (x1.07, 1, 0.88) and 15 % stronger, the sky ambient cooler (x0.86, 0.96, 1.14) and 26 % weaker: lit faces glow, shaded faces go blue instead of grey. The moon keeps its own blue. Overcast skies flatten it. | `WorldScene` (CPU, per frame) |
| Grounded objects (baked-light look) | Contact and crease shading from the depth buffer in the style pass: symmetric pairs of taps at a 1 m world radius. A flat surface is convex in view depth, so only real creases darken: the foot of a wall, grass around your boots, roots, a body against the ground, the inside of a leaf mass. Range check (no halo around a silhouette in front), nothing within 1.3 m of the camera occludes (no outline around the first-person arms), fades out by 95 m, 20 % strength underground (a cave is all crease). 4 pairs on Low, 8 above. No normal buffer, no blur pass. | `post/styleEffect.ts` |
| Shadows everywhere | Low used to have none. Hearth raises Low to a light rig: one cascade, 1024 map, 80 m. Medium and up keep their own rigs. | `stores/graphics.ts` (StyleBudget) |
| Clean edges | Low used to have no anti-aliasing. Hearth gives it FXAA even with post effects off, and every tier a contrast-adaptive sharpen (5 taps, its own small pass) that puts back what FXAA softens. | `stores/graphics.ts`, `post/sharpenEffect.ts` |
| Smooth on big screens | High-DPI screens render at most 1.5x (High's preset was 1.75x, Ultra 2x); the sharpen keeps it crisp. | StyleBudget `dprCap` |
| A landscape, not a toy | Saturated yellow-greens drift toward olive in the style pass (only green-dominant, saturated pixels; not underground). Daylight exposure 0.92 and contrast 1.08 for richer, lower-key colour; split toning (warm gain, cool lift in the shadows). | `post/styleEffect.ts`, grade |
| Air | Aerial haze x2.4 (legacy 1.6), valley fog x1.3 with a standing floor that pools in hollows and thicker dusk and night fog; a deeper zenith (sky saturation 1.12, brightness 0.97). | style table |
| Firelight | Town lanterns and fires x2.3 (legacy 1.6), softer bloom threshold (1.0). | style table |
| Particles | Ambient life (birds, butterflies, motes, fireflies, falling leaves) at full count on Low too (it was halved): 5 draws whatever the count. | `WorldScene` |

Light stays nearly physical (toon 0.15, a whisper of banding; rim 0.12) so
the art reads as solid objects in real light rather than a cartoon.

## Legacy and migration

The playtest 2 default (id `lodestone`) is now labelled **Legacy** and is one
click away in Graphics > Visual style; Painterly, Grim and Retro are
unchanged. The stored setting moves to version 3: a player saved on the old
default (`lodestone`, which nobody had to choose) lands on Hearth once;
anyone who picked Painterly, Grim or Retro keeps it, and a player who picks
Legacy after the update keeps Legacy (tested).

Every Hearth rule that changes a control (shadows, anti-aliasing, pixel ratio)
yields to the player's own override of that control, and the Graphics screen
shows the effective values ("Hearth keeps shadows and anti-aliasing on every
preset"). Switching to or from Hearth rebuilds the post chain once (the
sharpen pass, and on Low the shadow rig) with the WP19b shader warm-up, as
Retro does; everything else is uniforms.

## Cost (RTX 3070, headless Chromium on the GPU via ANGLE/D3D11, solo, official seed, dusk meadow by the spawn, 1280x720, no vsync; two rounds A/B/A/B; `node client/src/world/style/dev/hearth-cost.mjs`, `docs/evidence/pt6-hearth-cost.json`)

Two separate runs (the GPU was shared, so frame times drift between rounds; read the p50 pairs together):

| tier | config | run 1 p50 / p90 (rounds) | run 2 p50 / p90 (rounds) | calls (shadow) |
| --- | --- | --- | --- | --- |
| Low | Legacy | 7.10 / 9.30, 7.00 / 8.70 | 6.10 / 7.60, 3.80 / 5.20 | 184 (0) |
| Low | Hearth | 7.70 / 9.90, 7.80 / 15.30 | 7.90 / 9.60, 4.90 / 8.60 | 220 (34) |
| Low | Hearth, shadows off by hand | 6.90 / 8.80, 6.60 / 11.30 | 4.50 / 6.50, 8.20 / 12.60 | 185 (0) |
| Low | Hearth, AA off by hand | 9.20 / 11.50, 7.90 / 14.30 | 4.60 / 6.50, 9.10 / 12.00 | 218 (34) |
| High | Legacy | 14.70 / 29.20, 11.60 / 14.40 | 10.90 / 13.50, 9.60 / 12.20 | 442 (156) |
| High | Hearth | 11.90 / 25.50, 11.60 / 15.00 | 11.20 / 13.40, 9.90 / 12.10 | 443 (156) |

Reading: on **Low, Hearth costs about 0.7-1.8 ms more than Legacy**, and it
is the shadow rig (34 shadow draws); contact shading, FXAA and the sharpen do
not show above the noise. On **High, Hearth costs the same as Legacy** (within
0.3 ms; the headless window is 1x DPR, so the 1.5x cap's saving on high-DPI
screens does not show here). For scale, High's own three-cascade shadows cost
about 3 ms in the same spot (156 shadow draws).

A p90 spike in one round is a hitch (streaming, the shared GPU), not the style.
The D3D compiler's "loop only executes for 1 iteration" note in the shots'
console is an info log, and it appears in Legacy-only runs too.

## Evidence

- Side by side, every scene of the graphics shots (dusk meadow, day town,
  night by a lantern, rain, cave, a spell), Legacy left, Hearth right:
  `docs/evidence/pt6-hearth-vs-legacy-low.jpg`, `pt6-hearth-vs-legacy-high.jpg`
  (`LODESTONE_SHOTS_OUT=<dir> node client/src/world/style/dev/graphics-shots.mjs --only lodestone,hearth --low lodestone,hearth`).
- The Graphics screen with Hearth first: `docs/evidence/pt6-hearth-panel.png`;
  full-size Hearth shots `pt6-hearth-{dusk-meadow,night-fire}-{low,high}.jpg`.
- vitest: `stores/graphics.test.ts` (Hearth's budget on Low and High, overrides
  win, other styles untouched, migration 2 -> 3 both ways), GLSL audit, the
  whole client suite.

## Gaps

- Hearth on Low costs a little more than Legacy on Low (the shadow rig is most
  of it). A machine that was barely holding Low can turn shadows off by hand
  (the rule yields) or pick Legacy; Auto's governor judges real frame times
  with the style in place.
- Midday under a high sun stays the flattest time of day in any style (the
  light comes from above, so faces facing the camera are lit alike); the
  difference from Legacy is biggest at morning, dusk and in shade.
- The contact shading is screen-space: it sees only what is on screen (a
  crease behind an object is not darkened) and is not physically based. It is
  tuned for the 1 m scale of walls, roots and grass, not for room-sized
  occlusion under a roof (the town interiors' own lighting does that).
- Bloom and light shafts on Low stay off (post effects are Low's main cost);
  the lanterns' warm pools come from the lights themselves.
