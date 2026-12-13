// Visual styles (playtest 2: "add graphics options for different kinds of rpg
// styles"): art-direction presets, independent of the quality tier. A style
// is a table of numbers; nothing here allocates per frame or recompiles a
// shader when the player switches (styleShader.ts feeds the lit materials
// through shared uniforms, post/styleEffect.ts the screen pass, WorldScene
// the fog, grade, sky, water and light multipliers). The one exception is
// Retro, which also *removes* work (bloom, god rays, MSAA, view distance) so
// that it is genuinely cheap; that changes the post chain, so it rebuilds it
// once (with the WP19b shader warm-up) like an explicit quality change.
//
//   lodestone  the default. Valheim and Breath of the Wild in spirit, on our
//              own low-poly art: soft two-tone cel light with a gentle rim,
//              brighter painterly skies, strong aerial perspective, moody
//              valley fog at dusk and night, warm torchlight, wind-swept grass.
//   painterly  stronger toon bands, ink outlines, flatter posterized colour.
//   grim       desaturated and cold, heavy fog, darker nights, vignette.
//   retro      a late-90s console look: low internal resolution upscaled with
//              nearest-neighbour, vertex snapping, affine texture wobble on
//              the town atlas, ordered dithering, 15-bit colour, short fog.
//              Lodestone's palette, not any particular game's.
//
//   hearth     the default since playtest 6 (Nicole: "cs2 on low graphics is
//              still weirdly beautiful and it runs so well... make a new one
//              based off this and valheim's similar principles"). Beauty from
//              light, not from cost: warm sun against cool sky-lit shade,
//              contact and crease shading from the depth buffer (the
//              grounded, baked-light look), shadows and anti-aliasing on every
//              tier, a light sharpen instead of a supersampled buffer, olive
//              (not neon) greens, layered aerial haze and Valheim's valley fog,
//              glowing hearths. It re-spends the budget (see StyleBudget): Low
//              gains shadows and FXAA, high-DPI screens render at 1.5x.
//   lodestone  shown as "Legacy": the playtest 2 default (below).
//
// See docs/decisions/0023-art-direction.md and 0025-hearth-art-style.md.

import type { AntiAlias, ShadowMode, VisualStyle } from '../../stores/qualityStore';

export interface StyleProfile {
  label: string;
  blurb: string;
  // Lit materials (styleShader.ts).
  /** 0..1 blend from smooth Lambert to banded light. */
  toon: number;
  /** Light bands across the lit side (2 = lit/shadow). */
  toonBands: number;
  /** Band edge softness (0 hard .. 0.5 smooth). */
  toonSoft: number;
  /** Rim light strength on upright surfaces (characters, trunks, walls). */
  rim: number;
  // Screen pass (styleEffect.ts).
  /** Ink outline strength 0..1 (depth edges). */
  outline: number;
  /** Luminance posterize levels (0 = off). */
  posterize: number;
  vignette: number;
  /** Colour quantization levels per channel with ordered dithering (0 = off). */
  quantize: number;
  // Grade (WorldScene, on top of time-of-day and biome).
  saturation: number;
  contrast: number;
  /** Gain tint multiplier. */
  tint: [number, number, number];
  // Atmosphere.
  /** Valley fog density multiplier (on the time-of-day fog). */
  fog: number;
  /** Constant extra height-fog density (pools in the low ground all day). */
  fogFloor: number;
  /** Extra valley fog at dusk and through the night (density units). */
  nightFog: number;
  /** Aerial-perspective haze multiplier. */
  haze: number;
  /** Linear distance fog [start, end] in m (retro); null = none. */
  fogRange: [number, number] | null;
  /** Night exposure lift multiplier (lower = darker nights). */
  nightExposure: number;
  /** Daylight exposure multiplier (above ground): below 1 = richer, lower-key colour. */
  exposure: number;
  /** Sky: saturation, brightness, painterly banding 0..1. */
  skySat: number;
  skyBright: number;
  skyBands: number;
  // Lights and post.
  bloomIntensity: number;
  bloomThreshold: number;
  /** God-ray weight multiplier. */
  rays: number;
  /** Warm point lights (torches, fires, lanterns) intensity multiplier. */
  torch: number;
  // Nature.
  /** Grass and foliage sway multiplier; gust sheen on grass. */
  windSweep: number;
  windSheen: number;
  /** Water: shallow turquoise boost and shore foam. */
  waterTurquoise: number;
  waterFoam: number;
  /** Water: the second (broken) foam band at the shore. */
  waterBand: number;
  // Hearth (playtest 6). Light-first shading; all uniforms, no recompile.
  /** Sun colour multiplier (warmth) and level. */
  sun: [number, number, number];
  sunLevel: number;
  /** Sky (hemisphere) ambient colour multiplier (cool shade) and level. */
  ambient: [number, number, number];
  ambientLevel: number;
  /** Grade lift added to the shadows (split toning: cool shade under a warm gain). */
  lift: [number, number, number];
  /** Pull neon yellow-greens toward olive, 0..1 (screen pass). */
  greenTame: number;
  /** Contact / crease shading from the depth buffer: strength 0..1 and world radius (m). */
  ao: number;
  aoRadius: number;
  /** Contrast-adaptive sharpen 0..1 (its own small pass, see StyleBudget.sharpen). */
  sharpen: number;
  // Retro.
  retro: RetroProfile | null;
  /** How the style re-spends the quality budget (resolveGraphics); null = the tier as is. */
  budget: StyleBudget | null;
}

/**
 * Hearth's "light first" budget: what makes a picture read (shadows, clean
 * edges) is kept on every tier; raw pixel count is traded for a sharpen.
 * Each rule yields to the player's own override of that control.
 */
export interface StyleBudget {
  /** Shadows at least this (Low: off -> low). Raised shadows are a light rig: this many cascades over this reach (m). */
  shadowsFloor: ShadowMode;
  shadowFloorCascades: number;
  shadowFloorDistance: number;
  /** Anti-aliasing at least FXAA (Low: off -> fxaa), even with post effects off. */
  aaFloor: AntiAlias;
  /** Device-pixel-ratio cap (the sharpen pass keeps the edges crisp). */
  dprCap: number;
  /** Ambient life (birds, motes, fireflies, leaves) at full count on Low too: particles are cheap and make the air alive. */
  fullLife: boolean;
}

export interface RetroProfile {
  /** Internal render height in pixels (nearest-neighbour upscale to the window). */
  lines: number;
  /** Vertex snap grid (clip-space cells across the half screen). */
  snap: [number, number];
  /** Affine texture interpolation on the town atlas (0..1). */
  affine: number;
  /** Caps: view distance (m). */
  maxView: number;
}

export const STYLES: Record<VisualStyle, StyleProfile> = {
  hearth: {
    label: 'Hearth',
    blurb: 'Warm sun, cool shade, grounded contact shadows and crisp, clean detail. Built to look good on every quality setting.',
    // Nearly physical light: a whisper of banding so faces still read as planes.
    toon: 0.15,
    toonBands: 2,
    toonSoft: 0.32,
    rim: 0.12,
    outline: 0,
    posterize: 0,
    vignette: 0.16,
    quantize: 0,
    saturation: 0.02,
    contrast: 1.08,
    tint: [1.035, 1.0, 0.95],
    // Layered depth: clear near air, a deep blue-grey distance, fog that pools in hollows.
    fog: 1.3,
    fogFloor: 0.0009,
    nightFog: 0.0042,
    haze: 2.4,
    fogRange: null,
    nightExposure: 0.72,
    exposure: 0.92,
    skySat: 1.12,
    skyBright: 0.97,
    skyBands: 0,
    bloomIntensity: 0.62,
    bloomThreshold: 1.0,
    rays: 1.1,
    torch: 2.3,
    windSweep: 1.3,
    windSheen: 0.14,
    waterTurquoise: 0.85,
    waterFoam: 1.1,
    waterBand: 0.25,
    sun: [1.07, 1.0, 0.88],
    sunLevel: 1.15,
    ambient: [0.86, 0.96, 1.14],
    ambientLevel: 0.74,
    lift: [0.0, 0.006, 0.02],
    greenTame: 0.55,
    ao: 0.7,
    aoRadius: 1.0,
    sharpen: 0.4,
    retro: null,
    budget: { shadowsFloor: 'low', shadowFloorCascades: 1, shadowFloorDistance: 80, aaFloor: 'fxaa', dprCap: 1.5, fullLife: true },
  },
  lodestone: {
    label: 'Legacy',
    blurb: 'The original look: soft cel light, bright painterly skies, deep haze and warm firelight.',
    toon: 0.6,
    toonBands: 2,
    toonSoft: 0.16,
    rim: 0.32,
    outline: 0,
    posterize: 0,
    vignette: 0.12,
    quantize: 0,
    saturation: 0.1,
    contrast: 1.0,
    tint: [1.01, 1.0, 0.98],
    fog: 1.15,
    fogFloor: 0.0005,
    nightFog: 0.0035,
    haze: 1.6,
    fogRange: null,
    nightExposure: 0.8,
    exposure: 1,
    skySat: 1.18,
    skyBright: 1.08,
    skyBands: 0,
    bloomIntensity: 0.6,
    bloomThreshold: 1.05,
    rays: 1.15,
    torch: 1.6,
    windSweep: 1.4,
    windSheen: 0.22,
    waterTurquoise: 1,
    waterFoam: 1,
    waterBand: 0.25,
    sun: [1, 1, 1],
    sunLevel: 1,
    ambient: [1, 1, 1],
    ambientLevel: 1,
    lift: [0, 0, 0],
    greenTame: 0,
    ao: 0,
    aoRadius: 0.7,
    sharpen: 0,
    retro: null,
    budget: null,
  },
  painterly: {
    label: 'Painterly',
    blurb: 'Bold toon bands, ink outlines and flat, saturated colour.',
    toon: 0.95,
    toonBands: 3,
    toonSoft: 0.05,
    rim: 0.4,
    outline: 0.85,
    posterize: 7,
    vignette: 0.08,
    quantize: 0,
    saturation: 0.22,
    contrast: 1.02,
    tint: [1.02, 1.0, 0.97],
    fog: 1.0,
    fogFloor: 0.0003,
    nightFog: 0.002,
    haze: 1.3,
    fogRange: null,
    nightExposure: 1.1,
    exposure: 1,
    skySat: 1.25,
    skyBright: 1.06,
    skyBands: 0.7,
    bloomIntensity: 0.45,
    bloomThreshold: 1.15,
    rays: 1.0,
    torch: 1.5,
    windSweep: 1.3,
    windSheen: 0.18,
    waterTurquoise: 1.2,
    waterFoam: 1.3,
    waterBand: 0,
    sun: [1, 1, 1],
    sunLevel: 1,
    ambient: [1, 1, 1],
    ambientLevel: 1,
    lift: [0, 0, 0],
    greenTame: 0,
    ao: 0,
    aoRadius: 0.7,
    sharpen: 0,
    retro: null,
    budget: null,
  },
  grim: {
    label: 'Grim',
    blurb: 'Cold, desaturated and fog-bound, with dark nights and a heavy vignette.',
    toon: 0.15,
    toonBands: 2,
    toonSoft: 0.3,
    rim: 0.08,
    outline: 0,
    posterize: 0,
    vignette: 0.5,
    quantize: 0,
    saturation: -0.38,
    contrast: 1.12,
    tint: [0.95, 0.99, 1.06],
    fog: 2.4,
    fogFloor: 0.0035,
    nightFog: 0.006,
    haze: 2.6,
    fogRange: null,
    nightExposure: 0.45,
    exposure: 1,
    skySat: 0.7,
    skyBright: 0.85,
    skyBands: 0,
    bloomIntensity: 0.35,
    bloomThreshold: 1.35,
    rays: 0.8,
    torch: 1.25,
    windSweep: 1.1,
    windSheen: 0,
    waterTurquoise: 0,
    waterFoam: 0.6,
    waterBand: 0,
    sun: [1, 1, 1],
    sunLevel: 1,
    ambient: [1, 1, 1],
    ambientLevel: 1,
    lift: [0, 0, 0],
    greenTame: 0,
    ao: 0,
    aoRadius: 0.7,
    sharpen: 0,
    retro: null,
    budget: null,
  },
  retro: {
    label: 'Retro 32-bit',
    blurb: 'Chunky low-res pixels, wobbling vertices, dithered 15-bit colour and close fog.',
    toon: 0,
    toonBands: 2,
    toonSoft: 0.5,
    rim: 0,
    outline: 0,
    posterize: 0,
    vignette: 0.15,
    quantize: 24,
    saturation: 0.05,
    contrast: 1.06,
    tint: [1.03, 0.99, 0.95],
    fog: 1.0,
    fogFloor: 0,
    nightFog: 0.002,
    haze: 1.0,
    fogRange: [45, 230],
    nightExposure: 0.9,
    exposure: 1,
    skySat: 1.0,
    skyBright: 1.0,
    skyBands: 0.35,
    bloomIntensity: 0,
    bloomThreshold: 10,
    rays: 0,
    torch: 1.4,
    windSweep: 1.0,
    windSheen: 0,
    waterTurquoise: 0.4,
    waterFoam: 0.5,
    waterBand: 0,
    sun: [1, 1, 1],
    sunLevel: 1,
    ambient: [1, 1, 1],
    ambientLevel: 1,
    lift: [0, 0, 0],
    greenTame: 0,
    ao: 0,
    aoRadius: 0.7,
    sharpen: 0,
    retro: { lines: 240, snap: [160, 120], affine: 1, maxView: 520 },
    budget: null,
  },
};

export const STYLE_ORDER: VisualStyle[] = ['hearth', 'lodestone', 'painterly', 'grim', 'retro'];

export function isVisualStyle(v: unknown): v is VisualStyle {
  return typeof v === 'string' && v in STYLES;
}

/**
 * Per-frame style values for code outside the world scene (WorldScene writes
 * them): warm point lights (town lanterns, fires) multiply their intensity
 * by `torch`.
 */
export const liveStyle = { torch: 1 };
