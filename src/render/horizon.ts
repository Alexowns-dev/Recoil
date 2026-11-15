import {
  BufferAttribute,
  Color,
  IcosahedronGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gfxMode } from './gfxMode';
import { Prng } from '../sim/prng';

/**
 * The world beyond a big map (v4 M37 playtest: "improve everything you see in the distance"):
 * a ring of far islands on the sea, 600 to 1200 m out, fixed in the world so they move as
 * far things do. Tall ones are rocky mountains with snow on top, low ones green with a
 * beach, some bare sea stacks; banks of cloud hang above. Smooth low-poly shapes (no boxes),
 * shaded once when built and hazed by distance in the shader (aerial perspective, a bluer
 * and paler far side). One mesh, one draw call.
 */

/** m: the camera's reach on a map with a horizon (the sky and sea are scaled to match). */
export const HORIZON_FAR = 2400;

const SAND = new Color(0xd9c79a);
const GRASS = new Color(0x5f8f45);
const FOREST = new Color(0x3f6b37);
const ROCK = new Color(0x77735f);
const DARK_ROCK = new Color(0x5f5c56);
const SNOW = new Color(0xf2f4f6);
const CLOUD = new Color(0xffffff);
const CLOUD_SHADE = new Color(0xc9d6e4);

const vertex = /* glsl */ `
  attribute vec3 color;
  varying vec3 vColor;
  varying vec3 vWorld;
  void main() {
    vColor = color;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const fragment = /* glsl */ `
  uniform vec3 uHaze;
  varying vec3 vColor;
  varying vec3 vWorld;
  void main() {
    float d = distance(cameraPosition, vWorld);
    // Thicker air low over the water than up on the peaks.
    float low = 1.0 - smoothstep(0.0, 160.0, vWorld.y);
    float haze = clamp((d - 250.0) / 1500.0, 0.0, 1.0) * (0.55 + 0.25 * low);
    gl_FragColor = vec4(mix(vColor, uHaze, haze), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A smooth noise on the unit sphere from a few sines with this lump's phases. */
function bumps(v: Vector3, ph: readonly number[], k: number): number {
  return (
    Math.sin(v.x * 3.1 * k + (ph[0] ?? 0)) * Math.cos(v.z * 2.7 * k + (ph[1] ?? 0)) * 0.5 +
    Math.sin((v.x + v.z) * 5.3 * k + (ph[2] ?? 0)) * 0.25 +
    Math.sin(v.y * 7.1 * k + v.x * 4.0 + (ph[3] ?? 0)) * 0.12
  );
}

type Paint = (h: number, slope: number, out: Color) => Color;

/**
 * A lump: a bumpy half ellipsoid standing on `y0` (its underside flat, under the water),
 * colored per vertex by height and steepness, lit by the sun once.
 */
function lump(
  rng: Prng,
  x: number,
  y0: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  rough: number,
  paint: Paint,
  sun: Vector3,
  detail = 3,
  soft = false,
): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, detail);
  const ph = [rng.next() * 6.3, rng.next() * 6.3, rng.next() * 6.3, rng.next() * 6.3];
  const turn = rng.next() * Math.PI * 2;
  let pos = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = 1 + rough * bumps(v, ph, 1);
    let y = Math.max(-0.05, v.y) * r;
    // Peaks: the top narrows a little more than an ellipsoid.
    const side = 1 - 0.25 * Math.max(0, v.y);
    const lx = v.x * r * side;
    const lz = v.z * r * side;
    y = y < 0 ? -0.3 : y;
    pos.setXYZ(
      i,
      x + (lx * Math.cos(turn) - lz * Math.sin(turn)) * rx,
      y0 + y * ry,
      z + (lx * Math.sin(turn) + lz * Math.cos(turn)) * rz,
    );
  }
  // Soft (clouds with the new graphics): shared corners, so the light runs round smoothly
  // instead of in facets.
  if (soft) {
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g);
    pos = g.getAttribute('position') as BufferAttribute;
  }
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new Color();
  const normal = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    normal.fromBufferAttribute(n, i);
    const h = Math.max(0, (pos.getY(i) - y0) / ry);
    paint(h, 1 - Math.abs(normal.y), c);
    // Sun and sky light, baked: a soft wrap so the shaded side is not black.
    const light = soft
      ? 0.86 + 0.3 * Math.max(0, normal.dot(sun) * 0.7 + 0.3) + 0.08 * normal.y
      : 0.5 + 0.62 * Math.max(0, normal.dot(sun) * 0.8 + 0.2) + 0.12 * normal.y;
    c.multiplyScalar(light);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  // Merged with the faceted lumps: all parts without an index.
  return soft ? g.toNonIndexed() : g;
}

const mountain: Paint = (h, slope, out) => {
  if (h > 0.8 && slope < 0.7) return out.copy(SNOW);
  if (h < 0.04) return out.copy(SAND);
  if (h < 0.5 && slope < 0.65) return out.copy(FOREST).lerp(GRASS, h * 2);
  return out.copy(ROCK).lerp(DARK_ROCK, slope * 0.6);
};
const green: Paint = (h, slope, out) => {
  if (h < 0.12) return out.copy(SAND);
  if (slope > 0.7) return out.copy(ROCK);
  return out.copy(GRASS).lerp(FOREST, Math.min(1, h * 1.4));
};
const stack: Paint = (h, slope, out) => {
  if (h > 0.92 && slope < 0.5) return out.copy(GRASS);
  return out.copy(ROCK).lerp(DARK_ROCK, 0.3 + slope * 0.4);
};
const cloud: Paint = (h, _slope, out) => out.copy(CLOUD_SHADE).lerp(CLOUD, Math.min(1, h * 1.6));

/** The far islands and clouds round a map whose middle is (cx, cz), sea level `sea`. */
export function createHorizon(
  cx: number,
  cz: number,
  sea: number,
  haze: Color,
  sunDir: Vector3,
): Mesh {
  const rng = new Prng(4711);
  const sun = sunDir.clone().normalize();
  const parts: BufferGeometry[] = [];
  const count = 17;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng.spread(0.12);
    const dist = 640 + rng.next() * 520;
    const x = cx + Math.cos(a) * dist;
    const z = cz + Math.sin(a) * dist;
    const kind = rng.next();
    if (kind < 0.4) {
      // A mountain island: a main peak, shoulders, a green foot with a beach.
      const h = 70 + rng.next() * 80;
      const w = h * (0.9 + rng.next() * 0.5);
      parts.push(lump(rng, x, sea, z, w, h, w * (0.6 + rng.next() * 0.4), 0.22, mountain, sun));
      for (let k = 0; k < 2; k++) {
        const ox = rng.spread(0.8) * w;
        const oz = rng.spread(0.6) * w;
        const sh = h * (0.35 + rng.next() * 0.3);
        parts.push(lump(rng, x + ox, sea, z + oz, sh * 1.6, sh, sh * 1.3, 0.2, mountain, sun, 2));
      }
      parts.push(lump(rng, x, sea, z, w * 1.5, 10, w * 1.2, 0.15, green, sun, 2));
    } else if (kind < 0.8) {
      // A low green island, long and flat.
      const w = 60 + rng.next() * 90;
      parts.push(
        lump(
          rng,
          x,
          sea,
          z,
          w,
          14 + rng.next() * 22,
          w * (0.4 + rng.next() * 0.3),
          0.18,
          green,
          sun,
          2,
        ),
      );
    } else {
      // Sea stacks: a few tall bare rocks close together.
      for (let k = 0; k < 3; k++) {
        const h = 25 + rng.next() * 45;
        const r = 8 + rng.next() * 10;
        parts.push(
          lump(
            rng,
            x + rng.spread(1) * 30,
            sea,
            z + rng.spread(1) * 30,
            r,
            h,
            r,
            0.12,
            stack,
            sun,
            2,
          ),
        );
      }
    }
  }
  // Banks of cloud over the sea, higher and further out.
  const soft = gfxMode() === 'next';
  for (let i = 0; i < 14; i++) {
    const a = rng.next() * Math.PI * 2;
    const dist = 800 + rng.next() * 700;
    const x = cx + Math.cos(a) * dist;
    const z = cz + Math.sin(a) * dist;
    const y = sea + 150 + rng.next() * 140;
    for (let k = 0; k < 4; k++) {
      const s = 30 + rng.next() * 40;
      parts.push(
        lump(
          rng,
          x + rng.spread(1) * 70,
          y,
          z + rng.spread(1) * 40,
          s * 1.8,
          s * 0.7,
          s,
          0.1,
          cloud,
          sun,
          soft ? 2 : 1,
          soft,
        ),
      );
    }
  }
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    // The sky's own horizon color (shared: the storm greys both together).
    uniforms: { uHaze: { value: haze } },
  });
  const mesh = new Mesh(mergeGeometries(parts) as BufferGeometry, material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}
