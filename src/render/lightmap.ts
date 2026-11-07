import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector3 } from 'three';
import { rayHit, raycastLevel } from '../sim/raycast';
import type { Box } from '../sim/types';

/**
 * Baked light for the static level (v2 M23): per face texels with the sun's visibility
 * (soft shadows from a few rays across the sun's disk) and ambient occlusion (rays into
 * the hemisphere, nearby geometry darkens corners and contact lines). Computed once at
 * load on the CPU with the sim's own ray casts; at runtime it is one texture lookup.
 *
 * Texture: R sun visibility, G ambient occlusion (1 = open), in an atlas of face rects.
 */
export interface LightBake {
  texture: DataTexture;
  /** Per face (box-major, 6 faces in `FACE_AXES` order): atlas rect in texels x0, y0, nw, nh. */
  rects: Int32Array;
  /** Per face: m per texel along u and v. */
  texelSize: Float32Array;
  width: number;
  height: number;
}

/** Outward normal and in-plane axes per face, the order of `buildBoxGeometry`. */
export const FACE_AXES: readonly { n: [number, number, number]; u: number; v: number }[] = [
  { n: [1, 0, 0], u: 2, v: 1 },
  { n: [-1, 0, 0], u: 2, v: 1 },
  { n: [0, 1, 0], u: 0, v: 2 },
  { n: [0, -1, 0], u: 0, v: 2 },
  { n: [0, 0, 1], u: 0, v: 1 },
  { n: [0, 0, -1], u: 0, v: 1 },
];

/** m: geometry further than this does not darken a point (ambient occlusion reach). */
const AO_REACH = 2.5;
const AO_RAYS = 12;
const SUN_RAYS = 4;
/** rad: angular radius used for soft sun shadows (wider than the real sun: softer edges). */
const SUN_SPREAD = 0.035;
/** Texels of padding around each face rect (bilinear filtering must not bleed). */
const PAD = 1;
const MAX_WIDTH = 2048;
/** Texels per side of the tiles that share one filtered occluder list (bake speed). */
const TILE = 16;

export interface BoxLike {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

function axis(p: { x: number; y: number; z: number }, a: number): number {
  return a === 0 ? p.x : a === 1 ? p.y : p.z;
}

function setAxis(p: Vector3, a: number, v: number): void {
  if (a === 0) p.x = v;
  else if (a === 1) p.y = v;
  else p.z = v;
}

/** Cosine-weighted directions around +Z (rotated onto each normal per texel). */
function hemisphere(): [number, number, number][] {
  const out: [number, number, number][] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < AO_RAYS; i++) {
    const r = Math.sqrt((i + 0.5) / AO_RAYS);
    const phi = i * golden;
    out.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - r * r)]);
  }
  return out;
}

let ambientCache: Float64Array | null = null;

/** The same six face normals and 97 rotations recur on every box of every map. */
function ambientDirections(): Float64Array {
  if (ambientCache) return ambientCache;
  const samples = new Float64Array(6 * 97 * AO_RAYS * 3);
  const dirs = hemisphere();
  const n = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  const d = new Vector3();
  let offset = 0;
  for (const face of FACE_AXES) {
    n.set(...face.n);
    t1.set(face.n[1] !== 0 ? 1 : 0, face.n[1] !== 0 ? 0 : 1, 0);
    t2.crossVectors(n, t1);
    t1.crossVectors(t2, n);
    for (let rotation = 0; rotation < 97; rotation++) {
      const angle = (rotation / 97) * Math.PI * 2;
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      for (const [hx, hy, hz] of dirs) {
        d.set(0, 0, 0)
          .addScaledVector(t1, hx * c - hy * sn)
          .addScaledVector(t2, hx * sn + hy * c)
          .addScaledVector(n, hz);
        samples[offset++] = d.x;
        samples[offset++] = d.y;
        samples[offset++] = d.z;
      }
    }
  }
  ambientCache = samples;
  return samples;
}

function intersects(a: BoxLike, b: BoxLike, grow: number): boolean {
  return (
    a.min.x - grow < b.max.x &&
    a.max.x + grow > b.min.x &&
    a.min.y - grow < b.max.y &&
    a.max.y + grow > b.min.y &&
    a.min.z - grow < b.max.z &&
    a.max.z + grow > b.min.z
  );
}

/**
 * Bakes sun and ambient occlusion for `faces` of `boxes` (which also occlude, together
 * with `occluders`), `texel` m per texel. `sunDir` points toward the sun.
 */
export function bakeLight(
  boxes: readonly BoxLike[],
  occluders: readonly Box[],
  sunDir: Vector3,
  texel: number,
): LightBake {
  const faceCount = boxes.length * 6;
  const rects = new Int32Array(faceCount * 4);
  const texelSize = new Float32Array(faceCount * 2);

  // Rect sizes, then shelf packing (tallest first).
  const order: number[] = [];
  for (let f = 0; f < faceCount; f++) {
    const b = boxes[Math.floor(f / 6)] as BoxLike;
    const face = FACE_AXES[f % 6] as (typeof FACE_AXES)[number];
    const du = axis(b.max, face.u) - axis(b.min, face.u);
    const dv = axis(b.max, face.v) - axis(b.min, face.v);
    // Undersides are rarely seen: a coarse grid is enough.
    const t = face.n[1] === -1 ? texel * 4 : texel;
    const nw = Math.max(1, Math.min(MAX_WIDTH - 2 * PAD, Math.ceil(du / t)));
    const nh = Math.max(1, Math.min(MAX_WIDTH - 2 * PAD, Math.ceil(dv / t)));
    rects[f * 4 + 2] = nw;
    rects[f * 4 + 3] = nh;
    texelSize[f * 2] = du / nw;
    texelSize[f * 2 + 1] = dv / nh;
    order.push(f);
  }
  order.sort((a, b) => (rects[b * 4 + 3] as number) - (rects[a * 4 + 3] as number));
  let area = 0;
  for (let f = 0; f < faceCount; f++) {
    area += ((rects[f * 4 + 2] as number) + 2 * PAD) * ((rects[f * 4 + 3] as number) + 2 * PAD);
  }
  const width = Math.min(MAX_WIDTH, 2 ** Math.ceil(Math.log2(Math.sqrt(area) * 1.15 + 1)));
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const f of order) {
    const w = (rects[f * 4 + 2] as number) + 2 * PAD;
    const h = (rects[f * 4 + 3] as number) + 2 * PAD;
    if (x + w > width) {
      x = 0;
      y += shelf;
      shelf = 0;
    }
    rects[f * 4] = x + PAD;
    rects[f * 4 + 1] = y + PAD;
    x += w;
    shelf = Math.max(shelf, h);
  }
  const height = Math.max(1, 2 ** Math.ceil(Math.log2(y + shelf)));
  const data = new Uint8Array(width * height * 4);

  const p = new Vector3();
  const o = new Vector3();
  const d = new Vector3();
  const n = new Vector3();
  const sunT1 = new Vector3();
  const sunT2 = new Vector3();
  const sun = sunDir.clone().normalize();
  sunT1.set(sun.y, -sun.x, 0);
  if (sunT1.lengthSq() < 1e-6) sunT1.set(1, 0, 0);
  sunT1.normalize();
  sunT2.crossVectors(sun, sunT1);
  // These sixteen directions repeat for every texel. Keep the exact double precision
  // calculations, but do each once rather than millions of times on the larger maps.
  const sunSamples: Vector3[] = [];
  for (let spin = 0; spin < 4; spin++) {
    for (let s = 0; s < SUN_RAYS; s++) {
      const a = ((s + spin * 0.25) / SUN_RAYS) * Math.PI * 2;
      sunSamples.push(
        sun
          .clone()
          .addScaledVector(sunT1, Math.cos(a) * SUN_SPREAD)
          .addScaledVector(sunT2, Math.sin(a) * SUN_SPREAD)
          .normalize(),
      );
    }
  }
  const ambientSamples = ambientDirections();
  const all: Box[] = [...occluders];
  const near: Box[] = [];
  const shadowing: Box[] = [];
  const tileMin = new Vector3();
  const tileMax = new Vector3();
  const sweep = { min: new Vector3(), max: new Vector3() };
  let topY = -Infinity;
  for (const c of occluders) topY = Math.max(topY, c.max.y);

  for (let f = 0; f < faceCount; f++) {
    const b = boxes[Math.floor(f / 6)] as BoxLike;
    const face = FACE_AXES[f % 6] as (typeof FACE_AXES)[number];
    const na = face.n.findIndex((c) => c !== 0);
    const fixed = axis(face.n[na] === 1 ? b.max : b.min, na);
    n.set(...face.n);
    const x0 = rects[f * 4] as number;
    const y0 = rects[f * 4 + 1] as number;
    const nw = rects[f * 4 + 2] as number;
    const nh = rects[f * 4 + 3] as number;
    const su = texelSize[f * 2] as number;
    const sv = texelSize[f * 2 + 1] as number;
    const u0 = axis(b.min, face.u);
    const v0 = axis(b.min, face.v);
    const facing = n.dot(sun);
    // Tiles of texels: each ray only tests the occluders that can reach its tile (AO) or
    // lie in the tile's sun shadow sweep. Big floors bake many times faster that way.
    for (let tj = 0; tj < nh; tj += TILE) {
      for (let ti = 0; ti < nw; ti += TILE) {
        setAxis(tileMin, na, fixed);
        setAxis(tileMax, na, fixed);
        setAxis(tileMin, face.u, u0 + ti * su);
        setAxis(tileMax, face.u, u0 + Math.min(nw, ti + TILE) * su);
        setAxis(tileMin, face.v, v0 + tj * sv);
        setAxis(tileMax, face.v, v0 + Math.min(nh, tj + TILE) * sv);
        let nearCount = 0;
        let sunCount = 0;
        const tile = { min: tileMin, max: tileMax };
        for (const c of occluders) if (intersects(c, tile, AO_REACH)) near[nearCount++] = c;
        near.length = nearCount;
        if (facing > 0) {
          // The tile swept toward the sun up to the highest occluder (or far, if the sun is low).
          const len = sun.y > 0.05 ? Math.max(0, topY - tileMin.y) / sun.y + 1 : 400;
          const grow = 0.1 + len * SUN_SPREAD * 1.2;
          sweep.min.x = Math.min(tileMin.x, tileMin.x + sun.x * len) - grow;
          sweep.min.y = Math.min(tileMin.y, tileMin.y + sun.y * len) - grow;
          sweep.min.z = Math.min(tileMin.z, tileMin.z + sun.z * len) - grow;
          sweep.max.x = Math.max(tileMax.x, tileMax.x + sun.x * len) + grow;
          sweep.max.y = Math.max(tileMax.y, tileMax.y + sun.y * len) + grow;
          sweep.max.z = Math.max(tileMax.z, tileMax.z + sun.z * len) + grow;
          for (const c of all) if (intersects(c, sweep, 0)) shadowing[sunCount++] = c;
        }
        shadowing.length = sunCount;
        bakeTile(ti, tj, Math.min(nw, ti + TILE), Math.min(nh, tj + TILE));
      }
    }
    function bakeTile(i0: number, j0: number, i1: number, j1: number): void {
      for (let j = j0; j < j1; j++) {
        for (let i = i0; i < i1; i++) {
          const out = ((y0 + j) * width + (x0 + i)) * 4;
          setAxis(p, na, fixed);
          setAxis(p, face.u, u0 + (i + 0.5) * su);
          setAxis(p, face.v, v0 + (j + 0.5) * sv);
          o.copy(p).addScaledVector(n, 0.02);
          // Sun: a few rays across a small disk around the sun direction.
          let lit = 0;
          if (facing > 0) {
            const spin = (i * 7 + j * 13) % 4;
            for (let s = 0; s < SUN_RAYS; s++) {
              if (!raycastLevel(o, sunSamples[spin * SUN_RAYS + s] as Vector3, shadowing, 400))
                lit++;
            }
          }
          // Ambient occlusion: nearer hits darken more.
          let open = 0;
          let offset = ((f % 6) * 97 + ((i * 37 + j * 61) % 97)) * AO_RAYS * 3;
          for (let sample = 0; sample < AO_RAYS; sample++) {
            d.set(
              ambientSamples[offset++] as number,
              ambientSamples[offset++] as number,
              ambientSamples[offset++] as number,
            );
            open += raycastLevel(o, d, near, AO_REACH) ? Math.pow(rayHit.t / AO_REACH, 0.7) : 1;
          }
          data[out] = Math.round((lit / SUN_RAYS) * 255);
          data[out + 1] = Math.round((open / AO_RAYS) * 255);
          data[out + 2] = 0;
          data[out + 3] = 255;
        }
      }
    }
    // Padding: copy the nearest inner texel outward.
    for (let j = -PAD; j < nh + PAD; j++) {
      for (let i = -PAD; i < nw + PAD; i++) {
        const ci = Math.min(nw - 1, Math.max(0, i));
        const cj = Math.min(nh - 1, Math.max(0, j));
        if (ci === i && cj === j) continue;
        const src = ((y0 + cj) * width + (x0 + ci)) * 4;
        const out = ((y0 + j) * width + (x0 + i)) * 4;
        data.copyWithin(out, src, src + 4);
      }
    }
  }

  return { texture: lightTexture(data, width, height), rects, texelSize, width, height };
}

/** The atlas texture for baked light data (also for bakes made in the worker). */
export function lightTexture(data: Uint8Array, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
