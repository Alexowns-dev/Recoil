import { Matrix4, type Texture } from 'three';

/**
 * The receiving side of the figures' real-time shadows (figureShadows.ts): the uniforms all
 * receiving materials share and the GLSL that reads them. Its own module without imports
 * from the render code, so shader sources can include it while they are built.
 */
/** Shared by every material that receives figure shadows (one set of objects). */
export const figureShadowUniforms = {
  uFigShadow: { value: null as Texture | null },
  uFigShadowMatrix: { value: new Matrix4() },
  uFigShadowTexel: { value: 1 / 1024 },
  uFigShadowOn: { value: 0 },
  /** 1 with a reversed depth buffer (farther is smaller). */
  uFigShadowReversed: { value: 0 },
};

/** GLSL: 1 lit .. 0 in a figure's shadow, at a world position. Needs FIGURE_SHADOWS. */
export const FIGURE_SHADOW_GLSL = /* glsl */ `
  #ifdef FIGURE_SHADOWS
  uniform sampler2D uFigShadow;
  uniform mat4 uFigShadowMatrix;
  uniform float uFigShadowTexel;
  uniform float uFigShadowOn;
  uniform float uFigShadowReversed;
  // 1 lit, 0 behind the stored figure depth (the bias keeps surfaces off themselves).
  float figLit(float depth, float stored) {
    return uFigShadowReversed > 0.5
      ? step(stored, depth + 0.0008)
      : step(depth - 0.0008, stored);
  }
  float figureShadow(vec3 world) {
    if (uFigShadowOn < 0.5) return 1.0;
    vec3 s = (uFigShadowMatrix * vec4(world, 1.0)).xyz;
    if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z <= 0.0 || s.z >= 1.0) return 1.0;
    // Four taps a texel and a half apart: soft edges without a blur pass.
    float r = 0.75 * uFigShadowTexel;
    float lit = 0.0;
    lit += figLit(s.z, texture2D(uFigShadow, s.xy + vec2(-r, -r)).r);
    lit += figLit(s.z, texture2D(uFigShadow, s.xy + vec2(r, -r)).r);
    lit += figLit(s.z, texture2D(uFigShadow, s.xy + vec2(-r, r)).r);
    lit += figLit(s.z, texture2D(uFigShadow, s.xy + vec2(r, r)).r);
    vec2 e = min(s.xy, 1.0 - s.xy);
    return mix(1.0, lit * 0.25, smoothstep(0.0, 0.08, min(e.x, e.y)));
  }
  #endif
`;
