/**
 * Shared GLSL of the skin patterns (locker milestone 2026-11-15): uniforms, value noise,
 * fbm, cellular noise, hue and triplanar helpers. Positions are in gun space (meters, the
 * barrel along -Z, Y up), baked per vertex in `skinShader.ts`.
 */
export const SKIN_LIB = /* glsl */ `
uniform float uSkinTime;
uniform float uSkinHeat;
uniform float uSkinRole;
uniform vec3 uSkinLight;
uniform vec3 uSkinDark;
uniform vec3 uSkinMetal;
uniform vec3 uSkinCore;
varying vec3 vSkinP;
varying vec3 vSkinN;

float skHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
vec3 skHash3(vec3 p) {
  return vec3(skHash(p), skHash(p + 19.19), skHash(p + 47.47));
}
float skNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(skHash(i), skHash(i + vec3(1, 0, 0)), f.x),
        mix(skHash(i + vec3(0, 1, 0)), skHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(skHash(i + vec3(0, 0, 1)), skHash(i + vec3(1, 0, 1)), f.x),
        mix(skHash(i + vec3(0, 1, 1)), skHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float skFbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * skNoise(p);
    p = p * 2.03 + 3.1;
    a *= 0.5;
  }
  return v;
}
// Cellular noise: x = distance to the nearest point, y = to the second, z = cell hash.
vec3 skCells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 h = skHash3(i + o);
    float d = length(o + h - f);
    if (d < d1) { d2 = d1; d1 = d; id = h.x; }
    else if (d < d2) { d2 = d; }
  }
  return vec3(d1, d2, id);
}
vec3 skHue(float h, float s, float v) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
// Triplanar weights from the gun-space normal.
vec3 skW(vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  return w / (w.x + w.y + w.z + 1e-4);
}
// Anti-aliased thin line at the integer steps of a coordinate.
float skLine(float x, float width) {
  float d = abs(fract(x - 0.5) - 0.5);
  float w = fwidth(x) + 1e-4;
  return 1.0 - smoothstep(width, width + w, d);
}
`;
