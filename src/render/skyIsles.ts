import { SurfaceLayer } from './textures';
import {
  BackSide,
  Color,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Camera,
  type Object3D,
} from 'three';
import { Prng } from '../sim/prng';
import type { LevelDef } from '../sim/types';
import { createWaterMaterial, farHarbor } from './harborScenery';
import { createLevelMaterial, surfaceSetup } from './levelMaterial';
import { gfxMode } from './gfxMode';
import { shoreMap } from './groundSurfaces';
import { createBoxMesh, type ColoredBox } from './levelMesh';
import { RockBuilder } from './rocks';
import { buildScenery } from './scenery';
import { createHorizon, HORIZON_FAR } from './horizon';
import type { IslesWorld, StyleDef } from './style';

const SKY_RADIUS = 450;
const CLOUD_SIZE = 1600;
/** m above killY: falling bodies pass the clouds shortly before they respawn. */
const CLOUD_ABOVE_KILL = 5;
const FAR_ISLANDS = 12;

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFragment = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uTop;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform float uTime;
  varying vec3 vDir;
  #ifdef SKY_NEXT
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
  #endif
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uTop, pow(h, 0.55));
    float s = max(dot(d, uSunDir), 0.0);
    #ifdef SKY_NEXT
    // New graphics (glow-up): a pale band of haze just above the horizon, warmer on the
    // sun's side; a wide soft glow round the sun; thin high clouds drifting slowly.
    vec2 flat2 = normalize(d.xz + 1e-4);
    float sunSide = max(dot(flat2, normalize(uSunDir.xz + 1e-4)), 0.0);
    float band = 1.0 - smoothstep(0.0, 0.22, h);
    c = mix(c, mix(uHorizon * 1.05, uSun, 0.18 * sunSide * sunSide), band * 0.55);
    c += uSun * pow(s, 5.0) * 0.12;
    if (d.y > 0.02) {
      vec2 q = d.xz / (d.y + 0.12) * 1.6 + uTime * vec2(0.006, 0.002);
      float wisp = vnoise(q * vec2(1.0, 3.2)) * 0.6 + vnoise(q * 3.1 + 4.0) * 0.3 + vnoise(q * 7.3) * 0.1;
      float cover = smoothstep(0.5, 0.82, wisp) * smoothstep(0.02, 0.25, d.y) * 0.55;
      vec3 lit = mix(vec3(1.0), uSun, 0.25) * (0.92 + 0.25 * pow(s, 3.0));
      c = mix(c, lit, cover);
    }
    #endif
    c += uSun * (pow(s, 900.0) * 1.6 + pow(s, 14.0) * 0.32);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const cloudVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const cloudFragment = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uShadow;
  uniform vec3 uHorizon;
  uniform vec3 uCamera;
  uniform float uTime;
  varying vec3 vWorld;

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
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWorld.xz * 0.014 + uTime * vec2(0.012, 0.005);
    float d = fbm(p);
    float puff = smoothstep(0.32, 0.72, d);
    // Puffs lit from above, the gaps between them a deeper haze.
    // Fine detail from one more noise lookup (a second fbm cost 4 more; v2 M23 perf).
    vec3 c = mix(uShadow, uLight, puff * (0.75 + 0.25 * vnoise(p * 5.3 + 3.0)));
    float dist = length(vWorld.xz - uCamera.xz);
    c = mix(c, uHorizon, smoothstep(120.0, 700.0, dist));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface IslesScenery {
  meshes: Object3D[];
  /** Keeps sky and clouds around the camera and lets the clouds drift. */
  update(camera: Camera, seconds: number): void;
  /**
   * The sky's live colors (island life's storm greys them): its top, the horizon (shared
   * with the clouds, the sea's haze and the far horizon) and the sun's glow.
   */
  sky: { top: Color; horizon: Color; sun: Color };
}

/** Bounds of all level boxes (x/z center and radius, lowest point). */
function levelBounds(level: LevelDef): { cx: number; cz: number; radius: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of level.boxes) {
    minX = Math.min(minX, b.min.x);
    maxX = Math.max(maxX, b.max.x);
    minZ = Math.min(minZ, b.min.z);
    maxZ = Math.max(maxZ, b.max.z);
  }
  return {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    radius: Math.hypot(maxX - minX, maxZ - minZ) / 2,
  };
}

/** Low-poly rock bases under every floor of the level (one mesh, level fog). */
function levelRocks(level: LevelDef, style: StyleDef, w: IslesWorld): Mesh | null {
  const rocks = new RockBuilder(new Prng(1234), w.rockLight, w.rockDark);
  for (const b of level.boxes) if (b.material === 'floor') rocks.addUnder(b, level.boxes, b);
  return rocks.build(style, { near: 40, far: 140 });
}

/**
 * Rolling hills and tree lines around a valley map (v3 M31): low, wide steps of green
 * that fade into the distance, no floating islands.
 */
function farHills(cx: number, cz: number, radius: number): ColoredBox[] {
  const rng = new Prng(91);
  const out: ColoredBox[] = [];
  const earth = new Color(0x5c6b3e);
  for (let i = 0; i < 46; i++) {
    const angle = (i / 46) * Math.PI * 2 + rng.spread(0.05);
    const half = 22 + rng.next() * 46;
    const depth = 16 + rng.next() * 34;
    // Clear of the map: these have no collision, and being inside one shows through it
    // (v3 M31 playtest). The whole box stays out, whatever its direction.
    const dist = radius + 40 + Math.hypot(half, depth) + rng.next() * 230;
    const x = cx + Math.cos(angle) * dist;
    const z = cz + Math.sin(angle) * dist;
    const green = new Color(0x4f8238).lerp(new Color(0x8aa657), rng.next());
    let h = 0;
    for (let k = 0; k < 4; k++) {
      const shrink = 1 - k * 0.22;
      const next = h + 3 + rng.next() * 7;
      out.push({
        min: { x: x - half * shrink, y: h - 2, z: z - depth * shrink },
        max: { x: x + half * shrink, y: next, z: z + depth * shrink },
        side: earth,
        top: green,
        layerTop: SurfaceLayer.moss,
        layerSide: SurfaceLayer.moss,
      });
      h = next;
    }
    // A clump of trees on top.
    const dark = new Color(0x2f5f2a);
    for (let k = 0; k < 3; k++) {
      const tx = x + rng.spread(0.3) * half;
      const tz = z + rng.spread(0.3) * depth;
      const size = 2.2 + rng.next() * 2.4;
      for (const [grow, y0, y1] of [
        [1, 1.2, 2.4],
        [0.62, 2.4, 3.2],
      ] as const) {
        out.push({
          min: { x: tx - size * grow, y: h + y0 * size, z: tz - size * grow },
          max: { x: tx + size * grow, y: h + y1 * size, z: tz + size * grow },
          side: dark,
          top: dark,
          layerTop: SurfaceLayer.moss,
          layerSide: SurfaceLayer.moss,
        });
      }
    }
  }
  return out;
}

/** The tops of other towers around the hotel (v3 M31), rising out of the clouds. */
function farTowers(cx: number, cz: number, radius: number, killY: number): ColoredBox[] {
  const rng = new Prng(57);
  const out: ColoredBox[] = [];
  for (let i = 0; i < 38; i++) {
    const angle = (i / 38) * Math.PI * 2 + rng.spread(0.07);
    const dist = radius + 70 + rng.next() * 300;
    const x = cx + Math.cos(angle) * dist;
    const z = cz + Math.sin(angle) * dist;
    const half = 9 + rng.next() * 18;
    const depth = 9 + rng.next() * 18;
    const top = -8 + rng.next() * 70;
    const side = new Color(0x6c7486).lerp(new Color(0xc0a890), rng.next());
    const smooth = { layerTop: SurfaceLayer.plaster, layerSide: SurfaceLayer.plaster };
    out.push({
      min: { x: x - half, y: killY - 10, z: z - depth },
      max: { x: x + half, y: top, z: z + depth },
      side,
      top: side.clone().multiplyScalar(0.6),
      ...smooth,
    });
    // Rows of windows: a dark band around the tower, every floor or two.
    const glass = side.clone().lerp(new Color(0x39506a), 0.7);
    for (let y = top - 2; y > -12; y -= 4) {
      out.push({
        min: { x: x - half - 0.15, y: y - 1.4, z: z - depth - 0.15 },
        max: { x: x + half + 0.15, y, z: z + depth + 0.15 },
        side: glass,
        top: glass,
        ...smooth,
      });
    }
    if (rng.next() < 0.5) {
      out.push({
        min: { x: x - half * 0.55, y: top, z: z - depth * 0.55 },
        max: { x: x + half * 0.55, y: top + 6 + rng.next() * 10, z: z + depth * 0.55 },
        side,
        top: side.clone().multiplyScalar(0.6),
        ...smooth,
      });
    }
  }
  return out;
}

/** Far islands around the level, in the haze (some with ruined pillars). */
function farIslands(
  level: LevelDef,
  style: StyleDef,
  w: IslesWorld,
  rocks: RockBuilder,
): ColoredBox[] {
  const rng = new Prng(77);
  const { cx, cz, radius } = levelBounds(level);
  const out: ColoredBox[] = [];
  const topColor = new Color(w.islandTop);
  const rock = new Color(w.rockLight);
  const pillar = new Color(style.materials.wall);
  const trunk = new Color(0x5b4632);
  const canopy = new Color(w.islandTop).multiplyScalar(0.7);
  const canopyTop = new Color(w.islandTop);
  const waterfall = new Color(0xdcefff);
  for (let i = 0; i < FAR_ISLANDS; i++) {
    const angle = (i / FAR_ISLANDS) * Math.PI * 2 + rng.spread(0.15);
    const dist = radius + 140 + rng.next() * 160;
    const x = cx + Math.cos(angle) * dist;
    const z = cz + Math.sin(angle) * dist;
    const y = -12 + rng.next() * 50;
    const half = 7 + rng.next() * 16;
    const depth = half * (0.6 + rng.next() * 0.6);
    const slab = {
      min: { x: x - half, y: y - 2.5, z: z - depth },
      max: { x: x + half, y, z: z + depth },
    };
    out.push({ ...slab, side: rock, top: topColor });
    rocks.addUnder(slab);
    // Trees and waterfalls on some (v3 M29 playtest: more life in the distance).
    const trees = Math.floor(rng.next() * 4);
    for (let k = 0; k < trees; k++) {
      const tx = x + rng.spread(0.6) * half;
      const tz = z + rng.spread(0.6) * depth;
      const h = 3 + rng.next() * 4;
      const c = 2.2 + rng.next() * 2;
      out.push({
        min: { x: tx - 0.5, y, z: tz - 0.5 },
        max: { x: tx + 0.5, y: y + h, z: tz + 0.5 },
        side: trunk,
        top: trunk,
      });
      out.push({
        min: { x: tx - c, y: y + h - 0.5, z: tz - c },
        max: { x: tx + c, y: y + h + c * 1.3, z: tz + c },
        side: canopy,
        top: canopyTop,
      });
    }
    if (rng.next() < 0.35) {
      const wx = x + rng.spread(0.5) * half;
      const fall = 18 + rng.next() * 22;
      out.push({
        min: { x: wx - 1.4, y: y - 2.5 - fall, z: z + depth },
        max: { x: wx + 1.4, y: y + 0.05, z: z + depth + 0.5 },
        side: waterfall,
        top: waterfall,
      });
    }
    const pillars = Math.floor(rng.next() * 4);
    for (let k = 0; k < pillars; k++) {
      const px = x + rng.spread(0.4) * half;
      const pz = z + rng.spread(0.4) * depth;
      const h = 4 + rng.next() * 7;
      out.push({
        min: { x: px - 0.8, y, z: pz - 0.8 },
        max: { x: px + 0.8, y: y + h, z: pz + 0.8 },
        side: pillar,
        top: pillar,
      });
    }
  }
  return out;
}

export function createIslesScenery(level: LevelDef, style: StyleDef, w: IslesWorld): IslesScenery {
  const sunDir = new Vector3(...w.sunDir).normalize();
  const horizon = new Color(style.sky);

  const sky = new Mesh(
    new SphereGeometry(SKY_RADIUS, 32, 16),
    new ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      uniforms: {
        uHorizon: { value: horizon },
        uTop: { value: new Color(w.skyTop) },
        uSun: { value: new Color(w.sunColor) },
        uSunDir: { value: sunDir },
        uTime: { value: 0 },
      },
      defines: gfxMode() === 'next' && !surfaceSetup().lite ? { SKY_NEXT: '' } : {},
      side: BackSide,
      depthWrite: false,
    }),
  );
  // Drawn after the level (v2 M23 perf): the depth test skips every pixel the level
  // already covers, instead of shading the whole screen first.
  sky.renderOrder = 2;
  sky.frustumCulled = false;

  const cloudUniforms = {
    uLight: { value: new Color(w.cloudLight) },
    uShadow: { value: new Color(w.cloudShadow) },
    uHorizon: { value: horizon },
    uCamera: { value: new Vector3() },
    uTime: { value: 0 },
  };
  // A level on the water (v3 M28, Freighter since M29): the sea instead of the cloud sea, the port
  // around it instead of far islands, quay walls instead of rock bases.
  const water = level.water;
  // The island's coast gets foam and shallows with the new graphics (not on Low).
  const shore =
    level.ground && gfxMode() === 'next' && !surfaceSetup().lite ? shoreMap(level.ground) : null;
  const sea = water !== undefined ? createWaterMaterial(style, w, sunDir, shore) : null;
  const clouds = new Mesh(
    new PlaneGeometry(CLOUD_SIZE, CLOUD_SIZE),
    sea?.material ??
      new ShaderMaterial({
        vertexShader: cloudVertex,
        fragmentShader: cloudFragment,
        uniforms: cloudUniforms,
      }),
  );
  clouds.rotation.x = -Math.PI / 2;
  // Like the sky: after the level, so pixels under the floor are never shaded.
  clouds.renderOrder = 1;
  clouds.position.y = water ?? level.killY + CLOUD_ABOVE_KILL;
  clouds.frustumCulled = false;

  // Far islands fade out much later than the level (aerial perspective, not fog).
  const farFog = { near: 120, far: 650 };
  const farRocks = new RockBuilder(new Prng(78), w.rockLight, w.rockDark);
  const { cx, cz, radius } = levelBounds(level);
  // A chunked map (the island) is its own horizon: open sea around it.
  const farBoxes = level.chunk
    ? []
    : water !== undefined
      ? farHarbor(cx, cz, radius, water)
      : level.theme === 'meadow'
        ? level.id === 'hollow-farm'
          ? []
          : farHills(cx, cz, radius)
        : level.theme === 'skyline'
          ? farTowers(cx, cz, radius, level.killY)
          : farIslands(level, style, w, farRocks);
  const far = createBoxMesh(farBoxes, createLevelMaterial(farFog));
  const meshes: Object3D[] = [sky, clouds, far];
  // A chunked map gets a world beyond it (v4 M37 playtest): far islands and clouds out to
  // HORIZON_FAR, so the sky and the sea grow with the camera's reach.
  if (level.chunk) {
    meshes.push(createHorizon(cx, cz, water ?? 0, horizon, sunDir));
    sky.scale.setScalar((HORIZON_FAR * 0.9) / SKY_RADIUS);
    clouds.scale.setScalar((HORIZON_FAR * 2.6) / CLOUD_SIZE);
  }
  // A chunked map builds its scenery chunk by chunk (chunks.ts).
  if (!level.chunk) meshes.push(...buildScenery(level, style, farFog));
  const rocks =
    water !== undefined ? [] : [levelRocks(level, style, w), farRocks.build(style, farFog)];
  for (const m of rocks) if (m) meshes.push(m);

  return {
    meshes,
    sky: {
      top: sky.material.uniforms.uTop?.value as Color,
      horizon,
      sun: sky.material.uniforms.uSun?.value as Color,
    },
    update(camera, seconds) {
      sky.position.copy(camera.position);
      sky.updateMatrix();
      clouds.position.x = camera.position.x;
      clouds.position.z = camera.position.z;
      cloudUniforms.uCamera.value.copy(camera.position);
      cloudUniforms.uTime.value = seconds;
      (sky.material.uniforms.uTime as { value: number }).value = seconds;
      if (sea) {
        sea.uniforms.uCamera.value.copy(camera.position);
        sea.uniforms.uTime.value = seconds;
      }
    },
  };
}
