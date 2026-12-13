// Hearth's clarity pass (playtest 6, style/styles.ts): a contrast-adaptive
// sharpen in the spirit of AMD's CAS, on the finished (tone mapped, graded,
// anti-aliased) picture. It is what lets Hearth cap high-DPI screens at 1.5x
// and still look crisp, and it puts back the edge FXAA softens on Low.
//
// Five taps (a cross). The sharpening weight shrinks where the neighbourhood
// is already near black or white (min / (1 - max)), so it never rings on hard
// edges or clips highlights, and it scales with `uSharp` (0 off .. 1 strong).
// Its own EffectPass: it samples its input around the pixel (a convolution),
// which cannot share the main pass with the fog's UV wobble.

import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const FRAG = /* glsl */ `
uniform float uSharp;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  if (uSharp <= 0.0) {
    outputColor = inputColor;
    return;
  }
  vec3 n = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
  vec3 s = texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb;
  vec3 e = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
  vec3 w = texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  // Headroom to black and white, relative to the local peak: 0 on a hard edge, 1 in soft detail.
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  vec3 k = -amp / mix(8.0, 4.5, clamp(uSharp, 0.0, 1.0));
  vec3 r = (c + (n + s + e + w) * k) / (1.0 + 4.0 * k);
  outputColor = vec4(clamp(r, 0.0, 1.0), inputColor.a);
}
`;

export class SharpenEffect extends Effect {
  constructor() {
    super('SharpenEffect', FRAG, {
      attributes: EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([['uSharp', new THREE.Uniform(0.4)]]),
    });
  }
  get strength(): number {
    return this.uniforms.get('uSharp')!.value as number;
  }
  set strength(v: number) {
    this.uniforms.get('uSharp')!.value = v;
  }
}
