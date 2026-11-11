import { collect, foundBoxes, gridOf, rect } from './grid';
import type { Box, Vec3 } from './types';
import { vec3 } from './vec';

/** Gap kept between a body and the surface it touches, so the next sweep starts outside. */
export const SKIN = 0.001;
/** Max distance between feet and a box top that still counts as standing on it. */
export const GROUND_PROBE = 0.01;
const MAX_ITERATIONS = 4;
/** Tolerance for sweeps that start a hair inside a surface due to float error. */
const T_EPSILON = 1e-7;
/** m added around a grid query: more than any tolerance in the tests it feeds. */
const QUERY_MARGIN = 0.05;

export interface BodyExtents {
  halfWidth: number;
  height: number;
}

export interface MoveResult {
  /** A surface with an upward normal stopped the move (landing). */
  hitFloor: boolean;
  hitCeiling: boolean;
  hitWall: boolean;
}

// Scratch state, reused every call (no allocations per tick). Held in an object
// rather than module-level `let`s: V8 boxes doubles stored in module variables on
// every assignment, but updates double object fields in place.
const rem = vec3();
const hit = { t: 0, axis: -1, face: 0, sign: 0 };

/** One box against the sweep; kept in `hit` if it is hit earlier than what is there. */
function testBox(p: Readonly<Vec3>, d: Readonly<Vec3>, b: Box, e: BodyExtents): void {
  let tEnter = -Infinity;
  let tExit = Infinity;
  let enterAxis = -1;
  let enterFace = 0;
  let miss = false;
  for (let axis = 0; axis < 3; axis++) {
    // Direct field reads: V8 boxes doubles returned from helper calls it does not inline.
    const lo =
      axis === 0 ? b.min.x - e.halfWidth : axis === 1 ? b.min.y - e.height : b.min.z - e.halfWidth;
    const hi = axis === 0 ? b.max.x + e.halfWidth : axis === 1 ? b.max.y : b.max.z + e.halfWidth;
    const pa = axis === 0 ? p.x : axis === 1 ? p.y : p.z;
    const da = axis === 0 ? d.x : axis === 1 ? d.y : d.z;
    if (da === 0) {
      if (pa <= lo || pa >= hi) {
        miss = true;
        break;
      }
      continue;
    }
    const t1 = (lo - pa) / da;
    const t2 = (hi - pa) / da;
    const near = da > 0 ? t1 : t2;
    const far = da > 0 ? t2 : t1;
    if (near > tEnter) {
      tEnter = near;
      enterAxis = axis;
      enterFace = da > 0 ? lo : hi;
    }
    if (far < tExit) tExit = far;
  }
  if (miss || enterAxis < 0 || tEnter >= tExit || tEnter > 1 || tEnter < -T_EPSILON) return;
  if (tEnter < hit.t) {
    hit.t = tEnter < 0 ? 0 : tEnter;
    hit.axis = enterAxis;
    hit.face = enterFace;
    hit.sign = (enterAxis === 0 ? d.x : enterAxis === 1 ? d.y : d.z) > 0 ? -1 : 1;
  }
}

/**
 * Finds the earliest hit of the body (feet point `p`, moving by `d`) against all boxes.
 * Each box is grown by the body extents (Minkowski sum), so the body becomes a point
 * and the sweep becomes a ray-vs-box slab test. With a grid only the boxes near the sweep
 * are tested, in the same order as before (the first of two equal hits wins).
 */
function findEarliestHit(
  p: Readonly<Vec3>,
  d: Readonly<Vec3>,
  boxes: readonly Box[],
  e: BodyExtents,
): boolean {
  hit.t = Infinity;
  hit.axis = -1;
  const grid = gridOf(boxes);
  let from = 0;
  if (grid) {
    const reach = e.halfWidth + QUERY_MARGIN;
    rect.x0 = (d.x < 0 ? p.x + d.x : p.x) - reach;
    rect.z0 = (d.z < 0 ? p.z + d.z : p.z) - reach;
    rect.x1 = (d.x > 0 ? p.x + d.x : p.x) + reach;
    rect.z1 = (d.z > 0 ? p.z + d.z : p.z) + reach;
    const n = collect(grid);
    const list = foundBoxes();
    for (let k = 0; k < n; k++) testBox(p, d, boxes[list[k] as number] as Box, e);
    from = grid.count;
  }
  for (let i = from; i < boxes.length; i++) testBox(p, d, boxes[i] as Box, e);
  return hit.axis >= 0;
}

/**
 * Moves the body by `delta`, sliding along surfaces it hits (up to 4 times per call).
 * The velocity component into each hit surface is removed; the tangential part stays.
 */
export function moveAndSlide(
  pos: Vec3,
  vel: Vec3,
  delta: Readonly<Vec3>,
  boxes: readonly Box[],
  e: BodyExtents,
  out: MoveResult,
): void {
  out.hitFloor = false;
  out.hitCeiling = false;
  out.hitWall = false;
  rem.x = delta.x;
  rem.y = delta.y;
  rem.z = delta.z;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    if (rem.x === 0 && rem.y === 0 && rem.z === 0) return;
    if (!findEarliestHit(pos, rem, boxes, e)) {
      pos.x += rem.x;
      pos.y += rem.y;
      pos.z += rem.z;
      return;
    }
    pos.x += rem.x * hit.t;
    pos.y += rem.y * hit.t;
    pos.z += rem.z * hit.t;
    // Sit exactly SKIN outside the face on the hit axis, and drop that axis from the
    // remaining move and from the velocity (if moving into the face).
    const contact = hit.face + hit.sign * SKIN;

    const left = 1 - hit.t;
    rem.x *= left;
    rem.y *= left;
    rem.z *= left;
    if (hit.axis === 0) {
      pos.x = contact;
      rem.x = 0;
      if (vel.x * hit.sign < 0) vel.x = 0;
    } else if (hit.axis === 1) {
      pos.y = contact;
      rem.y = 0;
      if (vel.y * hit.sign < 0) vel.y = 0;
    } else {
      pos.z = contact;
      rem.z = 0;
      if (vel.z * hit.sign < 0) vel.z = 0;
    }

    if (hit.axis === 1) {
      if (hit.sign > 0) out.hitFloor = true;
      else out.hitCeiling = true;
    } else {
      out.hitWall = true;
    }
  }
}

/** Output of `findGround`, reused every call. */
export const groundHit = { found: false, top: 0 };

function groundTest(pos: Readonly<Vec3>, b: Box, e: BodyExtents): void {
  const gap = pos.y - b.max.y;
  if (gap < -T_EPSILON || gap > GROUND_PROBE) return;
  if (pos.x - e.halfWidth >= b.max.x || pos.x + e.halfWidth <= b.min.x) return;
  if (pos.z - e.halfWidth >= b.max.z || pos.z + e.halfWidth <= b.min.z) return;
  if (!groundHit.found || b.max.y > groundHit.top) {
    groundHit.found = true;
    groundHit.top = b.max.y;
  }
}

/**
 * Finds the highest box top the body stands on and writes it to `groundHit`. Standing
 * means the feet are within GROUND_PROBE above a box top and overlap it horizontally.
 */
export function findGround(pos: Readonly<Vec3>, boxes: readonly Box[], e: BodyExtents): boolean {
  groundHit.found = false;
  const grid = gridOf(boxes);
  let from = 0;
  if (grid) {
    const reach = e.halfWidth + QUERY_MARGIN;
    rect.x0 = pos.x - reach;
    rect.z0 = pos.z - reach;
    rect.x1 = pos.x + reach;
    rect.z1 = pos.z + reach;
    const n = collect(grid);
    const list = foundBoxes();
    for (let k = 0; k < n; k++) groundTest(pos, boxes[list[k] as number] as Box, e);
    from = grid.count;
  }
  for (let i = from; i < boxes.length; i++) groundTest(pos, boxes[i] as Box, e);
  return groundHit.found;
}

function overlaps(pos: Readonly<Vec3>, b: Box, e: BodyExtents): boolean {
  return (
    pos.x - e.halfWidth < b.max.x &&
    pos.x + e.halfWidth > b.min.x &&
    pos.y < b.max.y &&
    pos.y + e.height > b.min.y &&
    pos.z - e.halfWidth < b.max.z &&
    pos.z + e.halfWidth > b.min.z
  );
}

/** True if a body with feet at `pos` and the given extents overlaps no box (touching is fine). */
export function fitsAt(pos: Readonly<Vec3>, boxes: readonly Box[], e: BodyExtents): boolean {
  const grid = gridOf(boxes);
  let from = 0;
  if (grid) {
    const reach = e.halfWidth + QUERY_MARGIN;
    rect.x0 = pos.x - reach;
    rect.z0 = pos.z - reach;
    rect.x1 = pos.x + reach;
    rect.z1 = pos.z + reach;
    const n = collect(grid);
    const list = foundBoxes();
    for (let k = 0; k < n; k++) {
      if (overlaps(pos, boxes[list[k] as number] as Box, e)) return false;
    }
    from = grid.count;
  }
  for (let i = from; i < boxes.length; i++) if (overlaps(pos, boxes[i] as Box, e)) return false;
  return true;
}
