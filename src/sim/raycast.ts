import type { BodyExtents } from './collision';
import { cellX, cellZ, gridOf, type BoxGrid } from './grid';
import type { Box, Vec3 } from './types';
import { vec3 } from './vec';

/** Result of the last `raycast*` call, reused (no allocations). Normal points out of the hit surface. */
export const rayHit = { hit: false, t: 0, nx: 0, ny: 0, nz: 0, entity: -1, box: -1 };

/** m of slack when deciding that the rest of the ray's cells are behind the nearest hit. */
const WALK_SLACK = 0.02;
/** m the ray must pass above a cell's highest box before that cell's boxes are skipped. */
const TOP_SLACK = 0.01;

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
  const grid = gridOf(boxes);
  if (grid) walkGrid(grid, o, d, boxes, maxT);
  for (let i = grid ? grid.count : 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    if (rayVsBox(o, d, b.min, b.max, rayHit.t)) take(-1, d, i);
  }
  return rayHit.hit;
}

// Scratch of the walk (object fields: no boxed doubles).
const walk = { tx: 0, tz: 0, x: 0, z: 0 };

/**
 * The ray through the grid, cell by cell from its origin, testing each cell's boxes once.
 * The loop over all boxes kept the last of several boxes hit at the same distance; here the
 * order differs, so that rule is spelled out: nearer wins, and at equal distance the higher
 * index. It stops once the next cell starts beyond the nearest hit. A cell the ray crosses
 * above its highest box is skipped: a box hit there would be hit inside another cell it sits
 * in (where the ray is low enough), so the nearest hit stays the same.
 */
function walkGrid(
  g: BoxGrid,
  o: Readonly<Vec3>,
  d: Readonly<Vec3>,
  boxes: readonly Box[],
  maxT: number,
): void {
  const { cell, nx, nz, start, items, stamp, top } = g;
  const maxX = g.minX + nx * cell;
  const maxZ = g.minZ + nz * cell;
  // Where the ray is inside the grid's rectangle: t0 .. t1.
  let t0 = 0;
  let t1 = maxT;
  for (let axis = 0; axis < 2; axis++) {
    const oa = axis === 0 ? o.x : o.z;
    const da = axis === 0 ? d.x : d.z;
    const lo = axis === 0 ? g.minX : g.minZ;
    const hi = axis === 0 ? maxX : maxZ;
    if (da === 0) {
      if (oa < lo || oa > hi) return;
      continue;
    }
    const a = (lo - oa) / da;
    const b = (hi - oa) / da;
    const near = a < b ? a : b;
    const far = a < b ? b : a;
    if (near > t0) t0 = near;
    if (far < t1) t1 = far;
  }
  if (t0 > t1) return;
  walk.x = o.x + d.x * t0;
  walk.z = o.z + d.z * t0;
  let cx = cellX(g, walk.x);
  let cz = cellZ(g, walk.z);
  const stepX = d.x > 0 ? 1 : -1;
  const stepZ = d.z > 0 ? 1 : -1;
  // Distance along the ray to the next cell border on each axis, and between borders.
  const dtx = d.x === 0 ? Infinity : cell / Math.abs(d.x);
  const dtz = d.z === 0 ? Infinity : cell / Math.abs(d.z);
  walk.tx = d.x === 0 ? Infinity : (g.minX + (cx + (d.x > 0 ? 1 : 0)) * cell - o.x) / d.x;
  walk.tz = d.z === 0 ? Infinity : (g.minZ + (cz + (d.z > 0 ? 1 : 0)) * cell - o.z) / d.z;
  const id = ++g.query;
  let enter = t0;
  for (;;) {
    const c = cz * nx + cx;
    // The ray's lowest point while in this cell (borders known to float precision).
    const exit = walk.tx < walk.tz ? walk.tx : walk.tz;
    const low = o.y + d.y * (d.y < 0 ? exit + WALK_SLACK : enter - WALK_SLACK);
    const end = low > (top[c] as number) + TOP_SLACK ? 0 : (start[c + 1] as number);
    for (let k = start[c] as number; k < end; k++) {
      const i = items[k] as number;
      if (stamp[i] === id) continue;
      stamp[i] = id;
      const b = boxes[i] as Box;
      if (!rayVsBox(o, d, b.min, b.max, rayHit.t)) continue;
      if (!rayHit.hit || slab.t < rayHit.t || i > rayHit.box) take(-1, d, i);
    }
    // On to the neighbor the ray enters next.
    if (walk.tx < walk.tz) {
      enter = walk.tx;
      walk.tx += dtx;
      cx += stepX;
      if (cx < 0 || cx >= nx) return;
    } else {
      enter = walk.tz;
      walk.tz += dtz;
      cz += stepZ;
      if (cz < 0 || cz >= nz) return;
    }
    // A cell border is only known to float precision: a little slack before giving up.
    if (enter > rayHit.t + WALK_SLACK || enter > t1 + WALK_SLACK) return;
  }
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
