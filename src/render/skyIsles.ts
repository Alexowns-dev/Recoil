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
import { createLevelMaterial } from './levelMaterial';
import { createBoxMesh, type ColoredBox } from './levelMesh';
import { RockBuilder } from './rocks';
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
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 c = mix(uHorizon, uTop, pow(clamp(d.y, 0.0, 1.0), 0.55));
    float s = max(dot(d, uSunDir), 0.0);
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
      },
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
  const sea = water !== undefined ? createWaterMaterial(style, w, sunDir) : null;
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
  const farBoxes =
    water !== undefined ? farHarbor(cx, cz, radius, water) : farIslands(level, style, w, farRocks);
  const far = createBoxMesh(farBoxes, createLevelMaterial(farFog));
  const meshes: Object3D[] = [sky, clouds, far];
  const rocks =
    water !== undefined ? [] : [levelRocks(level, style, w), farRocks.build(style, farFog)];
  for (const m of rocks) if (m) meshes.push(m);

  return {
    meshes,
    update(camera, seconds) {
      sky.position.copy(camera.position);
      sky.updateMatrix();
      clouds.position.x = camera.position.x;
      clouds.position.z = camera.position.z;
      cloudUniforms.uCamera.value.copy(camera.position);
      cloudUniforms.uTime.value = seconds;
      if (sea) {
        sea.uniforms.uCamera.value.copy(camera.position);
        sea.uniforms.uTime.value = seconds;
      }
    },
  };
}
