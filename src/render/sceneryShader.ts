import { FIGURE_SHADOW_GLSL } from './figureShadowGlsl';

/**
 * Shader of the low-poly scenery and rocks (flat facets, vertex colors). With the new
 * graphics (`SURFACE_DETAIL`, gfx=next and not Low) each facet also takes the map's surface
 * texture layer `aLayer` (the same texture arrays as the level boxes), projected along its
 * dominant axis (2 texture reads, no UVs needed), so roofs, posts, stalls and trees sit
 * with the textured walls instead of standing out as flat color. `aLayer` -1: plain color;
 * `SHOWPIECE_LAYER` (-2): brushed, polished metal with a warm rim (the island's RECOIL
 * letters).
 */
export const PLAIN_LAYER = -1;
export const SHOWPIECE_LAYER = -2;

export const sceneryVertex = /* glsl */ `
  attribute vec3 color;
  attribute float aLayer;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vDepth;
  varying float vLayer;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 view = viewMatrix * world;
    vWorld = world.xyz;
    vColor = color;
    vLayer = aLayer;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

export const sceneryFragment = /* glsl */ `
  ${FIGURE_SHADOW_GLSL}
  #ifdef SURFACE_DETAIL
  precision highp sampler2DArray;
  uniform sampler2DArray uDetailTex;
  uniform sampler2DArray uNormalTex;
  uniform vec3 uAccent;
  #endif
  uniform vec3 uLightDir;
  uniform vec3 uShade;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vDepth;
  varying float vLayer;
  void main() {
    // Flat shading from screen-space derivatives: crisp low-poly facets.
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    vec3 N = n;
    vec3 base = vColor;
    float ao = 1.0;
    vec3 glow = vec3(0.0);
    #ifdef SURFACE_DETAIL
    // Projection along the facet's dominant axis, 4 m per texture tile like the boxes.
    vec3 an = abs(n);
    vec2 p;
    vec3 tu;
    vec3 tv;
    if (an.y >= an.x && an.y >= an.z) { p = vWorld.xz; tu = vec3(1.0, 0.0, 0.0); tv = vec3(0.0, 0.0, 1.0); }
    else if (an.x >= an.z) { p = vWorld.zy; tu = vec3(0.0, 0.0, 1.0); tv = vec3(0.0, 1.0, 0.0); }
    else { p = vWorld.xy; tu = vec3(1.0, 0.0, 0.0); tv = vec3(0.0, 1.0, 0.0); }
    if (vLayer > -0.5) {
      vec2 tuv = p / 4.0;
      vec4 detail = texture(uDetailTex, vec3(tuv, vLayer));
      vec3 tn = texture(uNormalTex, vec3(tuv, vLayer)).xyz * 2.0 - 1.0;
      N = normalize(n + (tu * tn.x + tv * tn.y) * 0.8);
      base *= mix(1.0, detail.r * 2.0, 0.8);
      ao = mix(1.0, detail.b, 0.8);
    } else if (vLayer < -1.5) {
      // Polished metal: the sky's gradient in the reflection and a hard sun glint.
      vec3 V = normalize(cameraPosition - vWorld);
      vec3 R = reflect(-V, n);
      vec3 env = mix(vec3(0.8), vec3(1.35), clamp(R.y * 0.6 + 0.5, 0.0, 1.0));
      float fres = 0.75 + 0.35 * pow(1.0 - max(dot(n, V), 0.0), 3.0);
      float sun = max(dot(n, uLightDir), 0.0);
      vec3 metal = vColor * env * fres * (0.7 + 0.35 * sun);
      metal += vec3(1.0, 0.95, 0.85) * pow(max(dot(R, uLightDir), 0.0), 80.0) * 1.6;
      // Brushed: fine horizontal grain, a little brighter or darker per stroke.
      float stroke = fract(sin(floor(vWorld.y * 48.0) * 12.9898) * 43758.5453);
      metal *= 0.9 + 0.12 * stroke;
      // A warm accent rim where the face turns away (reads as a lit edge, not a grid).
      metal += uAccent * 0.35 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
      float fogM = smoothstep(uFogNear, uFogFar, vDepth);
      gl_FragColor = vec4(mix(metal, uFogColor, fogM), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    #endif
    float ndl = max(dot(N, uLightDir), 0.0);
    #ifdef FIGURE_SHADOWS
    ndl *= figureShadow(vWorld);
    #endif
    vec3 light = mix(uShade, vec3(1.0), ndl);
    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    #ifdef SURFACE_DETAIL
    // Glow-up: more light from the open sky above than from below (crowns and roofs read
    // round), and the same aerial perspective as the level boxes.
    light *= 0.9 + 0.16 * N.y;
    fog = max(fog, (1.0 - exp(-vDepth * 0.0045)) * (0.3 - 0.12 * smoothstep(10.0, 120.0, vWorld.y)));
    #endif
    vec3 c = base * light * ao + glow;
    gl_FragColor = vec4(mix(c, uFogColor, fog), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
