// The visual style's screen pass (playtest 2 graphics styles, style/styles.ts):
// one Effect merged into the post chain's single EffectPass, after the grade.
// Every knob is a uniform, so switching style never recompiles it.
//
//   ink outlines   depth Laplacian over 4 taps, relative to depth, faded out
//                  with distance (Painterly)
//   posterize      luminance bands with soft edges, hue kept (Painterly's
//                  flatter colour)
//   vignette
//   quantize       per-channel colour levels in sRGB with a 4x4 ordered
//                  (Bayer) dither in internal pixels (Retro's 15-bit look)
//   contact shade  Hearth (playtest 6): crease and contact shading from the
//                  depth buffer, the grounded "baked light" look. Symmetric
//                  pairs of depth taps at a world-space radius: a flat surface
//                  is convex in view depth (the pair's mean lies behind the
//                  centre), so only a real crease (wall foot, roots, a leaf
//                  mass, a body against the ground) darkens; a range check
//                  stops halos around silhouettes. 4 pairs on Low, 8 above.
//                  No normals, no extra buffer, no blur pass.
//   green taming   Hearth: saturated yellow-greens drift toward olive (the
//                  difference between a toy meadow and a landscape).

import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const FRAG = /* glsl */ `
uniform vec4 uOutline;   // strength, thickness (px), threshold, fade distance (m)
uniform vec4 uLook;      // posterize levels, vignette, quantize levels, dither strength
uniform vec4 uAO;        // strength, radius (m), internal px per m at 1 m, fade distance (m)
uniform vec4 uHearth;    // green taming, contact-shade pairs (0, 4 or 8), -, -
float lsLinZ(const in vec2 p) { return -getViewZ(readDepth(p)); }
const vec2 LS_AO_DIR[8] = vec2[8](
  vec2(1.0, 0.0), vec2(0.7071, 0.7071), vec2(0.0, 1.0), vec2(-0.7071, 0.7071),
  vec2(0.4619, 0.1913), vec2(0.1913, 0.4619), vec2(-0.1913, 0.4619), vec2(-0.4619, 0.1913)
);
float lsContact(const in vec2 uv, const in float z0) {
  float rpx = clamp(uAO.y * uAO.z / max(z0, 0.05), 1.5, 30.0);
  vec2 ts = texelSize * rpx;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uHearth.y) break;
    vec2 o = LS_AO_DIR[i] * ts;
    float za = lsLinZ(uv + o);
    float zb = lsLinZ(uv - o);
    // < 0 in a crease: both neighbours come toward the camera.
    float d = 0.5 * (za + zb) - z0;
    float reach = max(abs(za - z0), abs(zb - z0));
    // Range check (no halo around a silhouette far in front), and nothing within arm's reach of the
    // camera occludes (the first-person arms and weapon would outline themselves on the ground).
    float w = (1.0 - smoothstep(uAO.y, uAO.y * 2.5, reach)) * step(1.3, min(za, zb));
    occ += clamp(-d / uAO.y, 0.0, 1.0) * w;
  }
  occ /= max(uHearth.y, 1.0);
  return 1.0 - uAO.x * min(1.0, occ * 1.8) * (1.0 - smoothstep(uAO.w * 0.45, uAO.w, z0));
}
float lsBayer(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int idx = i.x + i.y * 4;
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[idx] + 0.5) / 16.0 - 0.5;
}
vec3 lsToSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 lsToLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  if (uHearth.y > 0.0 && uAO.x > 0.0 && depth < 0.999999) {
    float z0 = lsLinZ(uv);
    if (z0 > 1.3) c *= lsContact(uv, z0);
  }
  if (uHearth.x > 0.0) {
    float mx = max(c.r, max(c.g, c.b));
    float sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
    float green = smoothstep(0.03, 0.22, (c.g - max(c.r, c.b)) / max(c.g, 1e-4));
    float t = uHearth.x * green * smoothstep(0.2, 0.7, sat);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, mix(vec3(l), c, 0.6) * vec3(1.03, 0.97, 0.88), t);
  }
  if (uOutline.x > 0.0 && depth < 0.999999) {
    float z0 = lsLinZ(uv);
    vec2 t = texelSize * uOutline.y;
    float lap = abs(lsLinZ(uv + vec2(t.x, 0.0)) + lsLinZ(uv - vec2(t.x, 0.0)) + lsLinZ(uv + vec2(0.0, t.y)) + lsLinZ(uv - vec2(0.0, t.y)) - 4.0 * z0) / max(z0, 0.5);
    float edge = smoothstep(uOutline.z, uOutline.z * 3.0, lap) * (1.0 - smoothstep(uOutline.w * 0.4, uOutline.w, z0));
    c = mix(c, c * vec3(0.16, 0.14, 0.2), edge * uOutline.x);
  }
  if (uLook.x > 0.0) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float x = sqrt(max(l, 0.0)) * uLook.x;
    float q = (floor(x) + smoothstep(0.3, 0.7, fract(x))) / uLook.x;
    c *= mix(1.0, (q * q) / max(l, 1e-4), 0.75);
  }
  if (uLook.y > 0.0) {
    float v = (1.0 - smoothstep(0.3, 0.95, length((uv - 0.5) * vec2(1.0, 0.82)) * 1.35));
    c *= mix(1.0, v, uLook.y);
  }
  if (uLook.z > 0.0) {
    vec3 s = lsToSrgb(clamp(c, 0.0, 1.0));
    s = floor(s * uLook.z + 0.5 + lsBayer(gl_FragCoord.xy) * uLook.w) / uLook.z;
    c = lsToLin(clamp(s, 0.0, 1.0));
  }
  outputColor = vec4(c, inputColor.a);
}
`;

export class StyleEffect extends Effect {
  constructor() {
    super('StyleEffect', FRAG, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uOutline', new THREE.Uniform(new THREE.Vector4(0, 1, 0.08, 220))],
        ['uLook', new THREE.Uniform(new THREE.Vector4(0, 0, 0, 0))],
        ['uAO', new THREE.Uniform(new THREE.Vector4(0, 0.7, 600, 90))],
        ['uHearth', new THREE.Uniform(new THREE.Vector4(0, 0, 0, 0))],
      ]),
    });
  }
  get outline(): THREE.Vector4 {
    return this.uniforms.get('uOutline')!.value as THREE.Vector4;
  }
  get look(): THREE.Vector4 {
    return this.uniforms.get('uLook')!.value as THREE.Vector4;
  }
  get ao(): THREE.Vector4 {
    return this.uniforms.get('uAO')!.value as THREE.Vector4;
  }
  get hearth(): THREE.Vector4 {
    return this.uniforms.get('uHearth')!.value as THREE.Vector4;
  }
}
