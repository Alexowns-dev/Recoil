import type { BodyExtents } from './collision';
import type { Box, Vec3 } from './types';
import { vec3 } from './vec';

/** Result of the last `raycast*` call, reused (no allocations). Normal points out of the hit surface. */
export const rayHit = { hit: false, t: 0, nx: 0, ny: 0, nz: 0, entity: -1, box: -1 };

// Scratch for one slab test.
const slab = { t: 0, axis: -1, sign: 0 };

// Scratch box for entity tests. Bounds are passed as objects, not as loose number
// arguments: V8 boxes fresh doubles passed to a call it does not inline.
const entityMin = vec3();
const entityMax = vec3();

/**
 * Ray (origin `o`, unit direction `d`) against an AABB. On a hit with t in [0, maxT]
 * fills `slab` and returns true. A ray starting inside the box hits at t = 0.
 */
function rayVsBox(
  o: Readonly<Vec3>,
  d: Readonly<Vec3>,
  min: Readonly<Vec3>,
  max: Readonly<Vec3>,
  maxT: number,
): boolean {
  let tEnter = -Infinity;
  let tExit = Infinity;
  let axis = -1;
  let sign = 0;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z;
    const da = a === 0 ? d.x : a === 1 ? d.y : d.z;
    const lo = a === 0 ? min.x : a === 1 ? min.y : min.z;
    const hi = a === 0 ? max.x : a === 1 ? max.y : max.z;
    if (da === 0) {
      if (oa < lo || oa > hi) return false;
      continue;
    }
    const t1 = (lo - oa) / da;
    const t2 = (hi - oa) / da;
    const near = da > 0 ? t1 : t2;
    const far = da > 0 ? t2 : t1;
    if (near > tEnter) {
      tEnter = near;
      axis = a;
      sign = da > 0 ? -1 : 1;
    }
    if (far < tExit) tExit = far;
  }
  if (tEnter > tExit || tExit < 0 || tEnter > maxT) return false;
  slab.t = tEnter < 0 ? 0 : tEnter;
  slab.axis = tEnter < 0 ? -1 : axis;
  slab.sign = sign;
  return true;
}

function take(entity: number, d: Readonly<Vec3>, box = -1): void {
  rayHit.hit = true;
  rayHit.box = box;
  rayHit.t = slab.t;
  rayHit.entity = entity;
  if (slab.axis < 0) {
    // Started inside: report the surface as facing the ray.
    rayHit.nx = -d.x;
    rayHit.ny = -d.y;
    rayHit.nz = -d.z;
  } else {
    rayHit.nx = slab.axis === 0 ? slab.sign : 0;
    rayHit.ny = slab.axis === 1 ? slab.sign : 0;
    rayHit.nz = slab.axis === 2 ? slab.sign : 0;
  }
}

/** Nearest hit against level boxes within `maxT` meters. Resets `rayHit` first. */
export function raycastLevel(
  o: Readonly<Vec3>,
  d: Readonly<Vec3>,
  boxes: readonly Box[],
  maxT: number,
): boolean {
  rayHit.hit = false;
  rayHit.t = maxT;
  rayHit.entity = -1;
  rayHit.box = -1;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    if (rayVsBox(o, d, b.min, b.max, rayHit.t)) take(-1, d, i);
  }
  return rayHit.hit;
}

/**
 * Continues the search started by `raycastLevel` with one entity box (feet at `pos`).
 * Only replaces the current hit if this one is nearer.
 */
export function raycastEntity(
  o: Readonly<Vec3>,
  d: Readonly<Vec3>,
  pos: Readonly<Vec3>,
  e: BodyExtents,
  entity: number,
): boolean {
  const hw = e.halfWidth;
  entityMin.x = pos.x - hw;
  entityMin.y = pos.y;
  entityMin.z = pos.z - hw;
  entityMax.x = pos.x + hw;
  entityMax.y = pos.y + e.height;
  entityMax.z = pos.z + hw;
  if (!rayVsBox(o, d, entityMin, entityMax, rayHit.t)) return false;
  if (rayHit.hit && slab.t >= rayHit.t) return false;
  take(entity, d);
  return true;
}
