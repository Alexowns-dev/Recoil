import { Color, ShaderMaterial, Vector2, Vector3, type DataTexture, type Texture } from 'three';
import { activeStyle } from './style';
import { gfxMode } from './gfxMode';
import { FIGURE_SHADOW_GLSL, figureShadowUniforms } from './figureShadowGlsl';
import { surfaceTextures, TEXTURE_METERS } from './textures';
import { groundSurfaces } from './groundSurfaces';

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aFaceUv;
  attribute vec2 aFaceSize;
  attribute vec2 aLightUv;
  attribute float aLayer;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vFaceUv;
  varying vec2 vFaceSize;
  varying vec2 vLightUv;
  varying float vLayer;
  varying float vDepth;

  void main() {
    // Surfaces are textured in the mesh's own space: a moving platform carries its
    // texture along instead of sliding through it (v2 M25 playtest). Static level
    // meshes have no transform, so for them it is the world position.
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 view = viewMatrix * world;
    vWorld = world.xyz;
    vNormal = normal;
    vColor = aColor;
    vFaceUv = aFaceUv;
    vFaceSize = aFaceSize;
    vLightUv = aLightUv;
    vLayer = aLayer;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp sampler2DArray;
  uniform vec3 uLightDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyLight;
  uniform vec3 uFogColor;
  uniform vec3 uGridColor;
  uniform vec2 uGrid;
  uniform vec3 uEdgeColor;
  uniform float uEdgeAmount;
  uniform float uEdgeWidth;
  uniform vec3 uShade;
  uniform float uNoise;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uDetail;
  uniform float uBaked;
  uniform vec3 uCamera;
  uniform sampler2DArray uDetailTex;
  uniform sampler2DArray uNormalTex;
  uniform sampler2D uLightMap;
  #ifdef GROUND_MAP
  uniform sampler2D uGroundColor;
  uniform sampler2D uGroundLayer;
  uniform float uGroundHalf;
  #endif
  #ifdef GROUND_RICH
  uniform sampler2DArray uGroundTex;
  uniform sampler2DArray uGroundNormal;
  #endif
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vFaceUv;
  varying vec2 vFaceSize;
  varying vec2 vLightUv;
  varying float vLayer;
  varying float vDepth;

  // Anti-aliased grid lines in world meters (classic look).
  float grid(vec2 p, float spacing) {
    vec2 c = p / spacing;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  ${FIGURE_SHADOW_GLSL}
  void main() {
    vec3 n = normalize(vNormal);
    // Thin lines (grid, face edges) shimmer once smaller than a pixel: gone beyond 160 m.
    float farLines = smoothstep(70.0, 160.0, vDepth);
    // Faces are axis-aligned: the plane's two axes are the tangent frame.
    vec3 tu = abs(n.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : (abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
    vec3 tv = abs(n.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec2 plane = vec2(dot(vLocal, tu), dot(vLocal, tv));

    // Surface detail: albedo, roughness, cavity and the normal from the texture layer.
    vec2 tuv = plane / SURFACE_METERS;
    vec3 surfaceColor = vColor;
    float layer = vLayer;
    float notGround = 1.0;
    float rich = 0.0;
    #ifdef UPRIGHT_GRAIN
    // New graphics: boards on tall, narrow side faces (posts, legs) run upright, not across.
    if (abs(n.y) < 0.5 && abs(layer - 7.0) < 0.5 && vFaceSize.x < 0.75 && vFaceSize.y > 2.0 * vFaceSize.x) {
      tuv = tuv.yx;
      vec3 t = tu;
      tu = tv;
      tv = t;
    }
    #endif
    #ifdef AERIAL
    // Lawns and earth on boxes (town greens, beds) get the same broad patches as the ground.
    if (n.y > 0.5 && (abs(layer - 3.0) < 0.5 || abs(layer - 6.0) < 0.5)) {
      vec2 q = vWorld.xz;
      surfaceColor *= 0.88 + 0.24 * (vnoise(q * 0.021) * 0.65 + vnoise(q * 0.083) * 0.35);
    }
    #endif
    #ifdef GROUND_MAP
    // The island's ground (v4 M36 playtest: "blocky like Minecraft, no transitions"): colors
    // from a filtered map, so neighbors blend; the surface texture from a nearest map read
    // through wavy noise, so borders run organically instead of along the cells.
    if (n.y > 0.5 && abs(vWorld.y) < 0.02) {
      notGround = 0.0;
      vec2 p = vWorld.xz;
      vec2 warp = vec2(vnoise(p * 0.11), vnoise(p * 0.11 + 17.3)) - 0.5;
      warp += 0.5 * (vec2(vnoise(p * 0.37 + 5.1), vnoise(p * 0.37 + 9.7)) - 0.5);
      vec2 guv = (p + warp * 9.0 + uGroundHalf) / (2.0 * uGroundHalf);
      surfaceColor = texture2D(uGroundColor, guv).rgb;
      vec4 kinds = texture2D(uGroundLayer, guv);
      layer = floor(kinds.r * 255.0 + 0.5);
      // A little variation in tone across big fields.
      surfaceColor *= 0.93 + 0.14 * vnoise(p * 0.05);
      #ifdef GROUND_RICH
      rich = floor(kinds.g * 255.0 + 0.5);
      if (rich > 0.5) {
        // Natural ground (glow-up): broad patches in tone and hue, so a meadow reads as
        // grown, not painted (dry, sunlit spots and deeper, lusher ones).
        float tone = vnoise(p * 0.021) * 0.65 + vnoise(p * 0.083) * 0.35;
        float dry = smoothstep(0.5, 0.85, vnoise(p * 0.009 + 3.7));
        surfaceColor *= 0.86 + 0.28 * tone;
        surfaceColor = mix(surfaceColor, surfaceColor * vec3(1.12, 1.04, 0.72), dry * 0.55);
        if (rich < 1.5) {
          // Grass: less lawn-green, some patches olive, some cooler and deeper.
          float grey = dot(surfaceColor, vec3(0.3, 0.55, 0.15));
          surfaceColor = mix(vec3(grey), surfaceColor, 0.8);
          float cool = smoothstep(0.35, 0.7, vnoise(p * 0.033 + 11.0));
          surfaceColor = mix(surfaceColor, surfaceColor * vec3(0.82, 0.92, 0.95), cool * 0.6);
        }
      }
      #endif
    }
    #endif
    vec4 detail;
    #ifdef GROUND_RICH
    // The ground array, read twice (the layer and a larger, turned copy of it) so its 2 m
    // tiles never line up into a visible repeat.
    vec3 gA = vec3(tuv, rich - 1.0);
    vec3 gB = vec3(mat2(0.8, -0.6, 0.6, 0.8) * tuv * 0.37 + 0.31, rich - 1.0);
    if (rich > 0.5) {
      vec4 a = texture(uGroundTex, gA);
      vec4 b = texture(uGroundTex, gB);
      // Far off the fine read blurs to its average: the larger one carries the structure.
      float wide = mix(0.7, 1.5, smoothstep(25.0, 120.0, vDepth));
      detail = vec4(clamp(a.r + (b.r - 0.5) * wide, 0.0, 1.0), mix(a.g, b.g, 0.35), min(a.b, mix(1.0, b.b, 0.6)), 1.0);
    } else
    #endif
    detail = texture(uDetailTex, vec3(tuv, layer));
    vec2 toMin = vFaceUv;
    vec2 toMax = vFaceSize - vFaceUv;
    #ifdef SURFACE_LITE
    vec3 N = n;
    #else
    vec3 tn;
    #ifdef GROUND_RICH
    if (rich > 0.5)
      tn = (texture(uGroundNormal, gA).xyz + texture(uGroundNormal, gB).xyz * 0.6) / 1.6 * 2.0 - 1.0;
    else
    #endif
    tn = texture(uNormalTex, vec3(tuv, layer)).xyz * 2.0 - 1.0;
    // Far away (seen from the sky island, the glide down) the fine detail is smaller than a
    // pixel and only shimmers while the view moves: it fades out between 70 and 160 m
    // (normal detail to 40 %, bevels, grid and edge lines fully). Up close nothing changes.
    float far = smoothstep(70.0, 160.0, vDepth);
    vec3 N = normalize(n + (tu * tn.x + tv * tn.y) * uDetail * (1.0 - 0.6 * far));

    // Rounded edges: near a face border the normal leans outward (a soft bevel).
    float bevel = 0.045;
    vec2 lean = vec2(
      (1.0 - smoothstep(0.0, bevel, toMax.x)) - (1.0 - smoothstep(0.0, bevel, toMin.x)),
      (1.0 - smoothstep(0.0, bevel, toMax.y)) - (1.0 - smoothstep(0.0, bevel, toMin.y))
    );
    N = normalize(N + (tu * lean.x + tv * lean.y) * 0.8 * uDetail * notGround * (1.0 - far));
    #endif

    vec3 base = surfaceColor * mix(1.0, detail.r * 2.0, uDetail);
    if (uNoise > 0.0) {
      float stone = 0.6 * vnoise(plane * 0.9) + 0.4 * vnoise(plane * 3.7);
      base *= 1.0 + uNoise * (stone - 0.5) * 2.0;
    }

    // Baked light: R sun visibility, G ambient occlusion.
    vec2 baked = uBaked > 0.5 && vLightUv.x >= 0.0 ? texture2D(uLightMap, vLightUv).rg : vec2(1.0);
    float sunVis = mix(1.0, baked.r, uBaked);
    #ifdef FIGURE_SHADOWS
    // Live shadows of the figures on top of the baked light (gfx=next, figureShadows.ts).
    sunVis *= figureShadow(vWorld);
    #endif
    // The bake's occlusion is gentle; a curve makes contact lines and corners read.
    #ifdef AERIAL
    // Glow-up: a firmer curve, so wall feet and corners hold buildings onto the ground.
    float aoCurve = 2.4;
    #else
    float aoCurve = 1.8;
    #endif
    float ao = mix(1.0, pow(baked.g, aoCurve), uBaked) * mix(1.0, detail.b, uDetail);

    // The style's palette: shade is the light on faces away from the sun; the sun adds the
    // rest. Ambient comes a little more from the sky above than from the ground.
    float ndl = max(dot(N, uLightDir), 0.0);
    float sky = 0.82 + 0.28 * (N.y * 0.5 + 0.5);
    vec3 ambient = uShade * uSkyLight * sky * ao;
    vec3 direct = (vec3(1.0) - uShade) * uSunColor * ndl * sunVis;
    vec3 color = base * (ambient + direct);

    #ifndef SURFACE_LITE
    // Sun highlight (Blinn-Phong, rougher surfaces spread and dim it).
    vec3 V = normalize(uCamera - vWorld);
    vec3 H = normalize(uLightDir + V);
    float rough = mix(0.85, detail.g, uDetail);
    float shininess = mix(90.0, 6.0, rough);
    float spec = pow(max(dot(N, H), 0.0), shininess) * (1.0 - rough) * 0.9;
    color += uSunColor * spec * sunVis * ndl * uDetail;
    // A faint sky sheen at grazing angles.
    float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
    color += uSkyLight * fres * 0.08 * (1.0 - rough) * ao * uDetail;
    #endif

    // Lines blend toward the style's grid and edge colors (dark outlines or glow lines).
    float lines = (uGrid.x * grid(plane, 1.0) + uGrid.y * grid(plane, 4.0)) * (1.0 - farLines);
    color = mix(color, uGridColor * (ambient + direct), lines);

    float d = min(min(toMin.x, toMax.x), min(toMin.y, toMax.y));
    float edge = (1.0 - smoothstep(uEdgeWidth, uEdgeWidth + 1.5 * fwidth(d), d)) * (1.0 - farLines);
    // No seams between the strips the ground is laid in.
    color = mix(color, uEdgeColor * (ambient + direct + 0.25), uEdgeAmount * edge * notGround);

    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    #ifdef AERIAL
    // Aerial perspective (glow-up): the air between eye and surface lifts distant things
    // toward the sky's color long before the fog, a little less high up.
    fog = max(fog, (1.0 - exp(-vDepth * 0.0045)) * (0.3 - 0.12 * smoothstep(10.0, 120.0, vWorld.y)));
    #endif
    gl_FragColor = vec4(mix(color, uFogColor, fog), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A big map's ground as two small textures (see `groundMaps` in chunks.ts). */
export interface GroundMaps {
  color: Texture;
  layer: Texture;
  half: number;
}

/** What the level shader gets beyond the style: textures and the baked light. */
export interface SurfaceSetup {
  textureSize: number;
  anisotropy: number;
  /** Cheaper shading (Low): no normal maps, highlights or rounded edges. */
  lite?: boolean;
}

let surface: SurfaceSetup = { textureSize: 256, anisotropy: 1 };

/** Texture size and filtering for level materials made from now on (per quality preset). */
export function setSurfaceSetup(setup: SurfaceSetup): void {
  surface = setup;
}

/** The surface setup materials are made with now (scenery shares the level's textures). */
export function surfaceSetup(): SurfaceSetup {
  return surface;
}

/**
 * The level surface shader; `fog` overrides the distance fog (far decorations), `lightMap`
 * is the level's baked light (none: fully lit, no occlusion).
 */
export function createLevelMaterial(
  fog?: { near: number; far: number },
  lightMap: DataTexture | null = null,
  farmSurfaces = false,
  ground: GroundMaps | null = null,
): ShaderMaterial {
  const style = activeStyle();
  const sun = style.world?.sunDir ?? [0.45, 1.0, 0.3];
  const textures = surfaceTextures(surface.textureSize, surface.anisotropy);
  // The Sky Isles look gets the textures at full strength; the classic look stays flat.
  // Farm surfaces use the same samples at a finer scale, with softer joints and grain.
  const detail = style.world ? 1 : 0;
  // Live figure shadows with the new graphics, not on Low (figureShadows.ts).
  const figureShadows = gfxMode() === 'next' && !surface.lite;
  // The island's own ground layers (groundSurfaces.ts): new graphics, not on Low.
  const groundRich = ground && figureShadows ? groundSurfaces() : null;
  const next = figureShadows;
  return new ShaderMaterial({
    defines: {
      SURFACE_METERS: (farmSurfaces ? 3 : TEXTURE_METERS).toFixed(1),
      ...(surface.lite ? { SURFACE_LITE: '' } : {}),
      ...(ground ? { GROUND_MAP: '' } : {}),
      ...(gfxMode() === 'next' ? { UPRIGHT_GRAIN: '' } : {}),
      ...(figureShadows ? { FIGURE_SHADOWS: '' } : {}),
      ...(groundRich ? { GROUND_RICH: '' } : {}),
      ...(figureShadows ? { AERIAL: '' } : {}),
    },
    vertexShader,
    fragmentShader,
    uniforms: {
      // Shared objects: every level material reads the same figure shadow map.
      ...(figureShadows ? figureShadowUniforms : {}),
      uLightDir: { value: new Vector3(...sun).normalize() },
      uSunColor: {
        value: new Color(style.world ? 0xffffff : 0xffffff).lerp(
          new Color(style.world?.sunColor ?? 0xffffff),
          // New graphics: a warmer sun, against the cooler sky light below.
          next ? 0.5 : 0.35,
        ),
      },
      uSkyLight: {
        value: new Color(0xffffff).lerp(
          new Color(style.world?.skyTop ?? 0xffffff),
          next ? 0.2 : 0.12,
        ),
      },
      uFogColor: { value: new Color(style.sky) },
      uGridColor: { value: new Color(style.gridColor) },
      uGrid: { value: new Vector2(...style.grid).multiplyScalar(1 - detail * 0.85) },
      uEdgeColor: { value: new Color(style.edgeColor) },
      uEdgeAmount: { value: style.edgeAmount * (1 - detail * 0.6) },
      // Isles: wider, soft light bevels; classic: thin dark outlines.
      uEdgeWidth: { value: style.world ? 0.05 : 0.025 },
      uShade: { value: new Vector3(...style.shade) },
      // The textures carry the variation: no extra value noise (8 sin per pixel).
      uNoise: { value: style.noise * (1 - detail) },
      uFogNear: { value: fog?.near ?? 40 },
      uFogFar: { value: fog?.far ?? 140 },
      uDetail: { value: detail * (farmSurfaces ? 0.72 : 1) },
      uBaked: { value: lightMap ? 1 : 0 },
      uCamera: { value: new Vector3() },
      uDetailTex: { value: textures.detail },
      uNormalTex: { value: textures.normal },
      uLightMap: { value: lightMap },
      uGroundColor: { value: ground?.color ?? null },
      uGroundLayer: { value: ground?.layer ?? null },
      uGroundHalf: { value: ground?.half ?? 1 },
      uGroundTex: { value: groundRich?.detail ?? null },
      uGroundNormal: { value: groundRich?.normal ?? null },
    },
  });
}

/** Per frame: the camera position for the sun highlight. */
export function updateLevelMaterial(material: ShaderMaterial, camera: Vector3): void {
  const u = material.uniforms.uCamera;
  if (u) (u.value as Vector3).copy(camera);
}
