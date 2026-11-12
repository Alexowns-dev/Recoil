import { fitsAt } from '../../sim/collision';
import { indexBoxes } from '../../sim/grid';
import type { Box, Vec3, Waypoint } from '../../sim/types';
import { HALF, type NavNode } from './kit';

const BODY = { halfWidth: 0.4, height: 1.8 };
/** m between the lattice points on open ground (a ground cell's middle, every other cell). */
const LATTICE = 16;
/** m: nodes further apart are not linked. */
const MAX_LINK = 23;
/** m of a link checked per step: the steps of the level validation (a grazed corner counts). */
const STEP = 0.25;
/** m a node must be inside the surface it stands on (bots refuse to walk toward an edge). */
const INSIDE = 0.5;
const BUCKET = 8;

/** Box tops by 8 m bucket: what a body at a point may stand on. */
class Tops {
  private readonly cells = new Map<number, Box[]>();

  constructor(boxes: readonly Box[]) {
    for (const b of boxes) {
      const x0 = Math.floor(b.min.x / BUCKET);
      const x1 = Math.floor(b.max.x / BUCKET);
      const z0 = Math.floor(b.min.z / BUCKET);
      const z1 = Math.floor(b.max.z / BUCKET);
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const k = z * 4096 + x;
          const list = this.cells.get(k);
          if (list) list.push(b);
          else this.cells.set(k, [b]);
        }
      }
    }
  }

  /** Feet at `p` rest on a box top that reaches `margin` m around them (negative: under the body). */
  under(x: number, y: number, z: number, margin: number): boolean {
    const list = this.cells.get(Math.floor(z / BUCKET) * 4096 + Math.floor(x / BUCKET));
    if (!list) return false;
    for (const b of list) {
      const gap = y - b.max.y;
      if (gap < -1e-6 || gap > 0.01) continue;
      if (
        x - margin > b.min.x &&
        x + margin < b.max.x &&
        z - margin > b.min.z &&
        z + margin < b.max.z
      )
        return true;
    }
    return false;
  }
}

/**
 * The bot graph of the island: the places' own nodes (doors, rooms, roofs, pads) plus a
 * lattice over the open ground, linked wherever a body can walk the straight line. Nodes
 * that cannot reach the rest and come back (over links, pads and drops) are left out.
 */
export function buildWaypoints(
  boxes: readonly Box[],
  nodes: readonly NavNode[],
  home: Vec3,
): Waypoint[] {
  indexBoxes(boxes);
  const tops = new Tops(boxes);
  const p = { x: 0, y: 0, z: 0 };
  const stands = (x: number, y: number, z: number): boolean => {
    p.x = x;
    p.y = y;
    p.z = z;
    // Like the level validation: the four corners of the margin rest on tops (a seam
    // between two strips of ground is no edge).
    for (const dx of [-INSIDE, INSIDE]) {
      for (const dz of [-INSIDE, INSIDE]) {
        if (!tops.under(x + dx, y, z + dz, -1e-3)) return false;
      }
    }
    return fitsAt(p, boxes, BODY);
  };

  const pts: { x: number; y: number; z: number; jumps: number[]; from: number }[] = [];
  nodes.forEach((n, i) => {
    if (stands(n.x, n.y, n.z)) pts.push({ x: n.x, y: n.y, z: n.z, jumps: n.jumps, from: i });
  });
  for (let z = -HALF + 4; z < HALF; z += LATTICE) {
    for (let x = -HALF + 4; x < HALF; x += LATTICE) {
      for (const [dx, dz] of [
        [0, 0],
        [3, 0],
        [-3, 0],
        [0, 3],
        [0, -3],
      ] as const) {
        if (!stands(x + dx, 0, z + dz)) continue;
        pts.push({ x: x + dx, y: 0, z: z + dz, jumps: [], from: -1 });
        break;
      }
    }
  }

  const n = pts.length;
  const walk = (a: number, b: number): boolean => {
    const A = pts[a] as (typeof pts)[number];
    const B = pts[b] as (typeof pts)[number];
    const steps = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / STEP));
    // Every step and both ends, computed exactly as the level validation does (same floats).
    // Every step and both ends, computed exactly as the level validation does (same floats).
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      p.x = A.x + (B.x - A.x) * t;
      p.y = A.y;
      p.z = A.z + (B.z - A.z) * t;
      if (!tops.under(p.x, p.y, p.z, -BODY.halfWidth) || !fitsAt(p, boxes, BODY)) return false;
    }
    return true;
  };

  // Pairs within reach, found through buckets of the size of the reach.
  const links: number[][] = pts.map(() => []);
  const buckets = new Map<number, number[]>();
  const key = (x: number, z: number): number =>
    Math.floor(z / MAX_LINK) * 4096 + Math.floor(x / MAX_LINK);
  pts.forEach((q, i) => {
    const k = key(q.x, q.z);
    const list = buckets.get(k);
    if (list) list.push(i);
    else buckets.set(k, [i]);
  });
  for (let a = 0; a < n; a++) {
    const A = pts[a] as (typeof pts)[number];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const b of buckets.get(key(A.x + dx * MAX_LINK, A.z + dz * MAX_LINK)) ?? []) {
          if (b <= a) continue;
          const B = pts[b] as (typeof pts)[number];
          if (Math.abs(B.y - A.y) > 0.01) continue;
          if (Math.hypot(B.x - A.x, B.z - A.z) > MAX_LINK) continue;
          // Both ways: the steps of the way back fall on slightly different spots.
          if (!walk(a, b) || !walk(b, a)) continue;
          (links[a] as number[]).push(b);
          (links[b] as number[]).push(a);
        }
      }
    }
  }

  // Jumps between surviving nodes.
  const index = new Map<number, number>();
  pts.forEach((q, i) => {
    if (q.from >= 0) index.set(q.from, i);
  });
  const jumps: number[][] = pts.map((q) =>
    q.jumps.map((j) => index.get(j)).filter((j): j is number => j !== undefined),
  );

  // Keep what the home node reaches and what can come back to it.
  let start = 0;
  let best = Infinity;
  pts.forEach((q, i) => {
    const d = Math.hypot(q.x - home.x, q.z - home.z) + Math.abs(q.y - home.y) * 100;
    if (d < best) {
      best = d;
      start = i;
    }
  });
  const back: number[][] = pts.map(() => []);
  jumps.forEach((list, i) => list.forEach((j) => (back[j] as number[]).push(i)));
  const flood = (extra: number[][]): Uint8Array => {
    const seen = new Uint8Array(n);
    const queue = [start];
    seen[start] = 1;
    while (queue.length > 0) {
      const u = queue.pop() as number;
      for (const list of [links[u] as number[], extra[u] as number[]]) {
        for (const v of list) {
          if (!seen[v]) {
            seen[v] = 1;
            queue.push(v);
          }
        }
      }
    }
    return seen;
  };
  const out = flood(jumps);
  const home2 = flood(back);
  const keep = new Int32Array(n).fill(-1);
  let count = 0;
  for (let i = 0; i < n; i++) if (out[i] && home2[i]) keep[i] = count++;

  const result: Waypoint[] = [];
  for (let i = 0; i < n; i++) {
    if ((keep[i] as number) < 0) continue;
    const q = pts[i] as (typeof pts)[number];
    const wp: Waypoint = {
      pos: { x: q.x, y: q.y, z: q.z },
      links: (links[i] as number[]).map((j) => keep[j] as number).filter((j) => j >= 0),
    };
    const hop = (jumps[i] as number[]).map((j) => keep[j] as number).filter((j) => j >= 0);
    if (hop.length > 0) wp.jumps = hop;
    result.push(wp);
  }
  return result;
}
