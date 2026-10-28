import type { Box, Vec3 } from './types';
import { vec3 } from './vec';

/** Gap kept between a body and the surface it touches, so the next sweep starts outside. */
export const SKIN = 0.001;
/** Max distance between feet and a box top that still counts as standing on it. */
export const GROUND_PROBE = 0.01;
const MAX_ITERATIONS = 4;
/** Tolerance for sweeps that start a hair inside a surface due to float error. */
const T_EPSILON = 1e-7;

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

/**
 * Finds the earliest hit of the body (feet point `p`, moving by `d`) against all boxes.
 * Each box is grown by the body extents (Minkowski sum), so the body becomes a point
 * and the sweep becomes a ray-vs-box slab test.
 */
function findEarliestHit(
  p: Readonly<Vec3>,
  d: Readonly<Vec3>,
  boxes: readonly Box[],
  e: BodyExtents,
): boolean {
  hit.t = Infinity;
  hit.axis = -1;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    let tEnter = -Infinity;
    let tExit = Infinity;
    let enterAxis = -1;
    let enterFace = 0;
    let miss = false;
    for (let axis = 0; axis < 3; axis++) {
      // Direct field reads: V8 boxes doubles returned from helper calls it does not inline.
      const lo =
        axis === 0
          ? b.min.x - e.halfWidth
          : axis === 1
            ? b.min.y - e.height
            : b.min.z - e.halfWidth;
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
    if (miss || enterAxis < 0 || tEnter >= tExit || tEnter > 1 || tEnter < -T_EPSILON) continue;
    if (tEnter < hit.t) {
      hit.t = tEnter < 0 ? 0 : tEnter;
      hit.axis = enterAxis;
      hit.face = enterFace;
      hit.sign = (enterAxis === 0 ? d.x : enterAxis === 1 ? d.y : d.z) > 0 ? -1 : 1;
    }
  }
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

/**
 * Finds the highest box top the body stands on and writes it to `groundHit`. Standing
 * means the feet are within GROUND_PROBE above a box top and overlap it horizontally.
 */
export function findGround(pos: Readonly<Vec3>, boxes: readonly Box[], e: BodyExtents): boolean {
  groundHit.found = false;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    const gap = pos.y - b.max.y;
    if (gap < -T_EPSILON || gap > GROUND_PROBE) continue;
    if (pos.x - e.halfWidth >= b.max.x || pos.x + e.halfWidth <= b.min.x) continue;
    if (pos.z - e.halfWidth >= b.max.z || pos.z + e.halfWidth <= b.min.z) continue;
    if (!groundHit.found || b.max.y > groundHit.top) {
      groundHit.found = true;
      groundHit.top = b.max.y;
    }
  }
  return groundHit.found;
}

/** True if a body with feet at `pos` and the given extents overlaps no box (touching is fine). */
export function fitsAt(pos: Readonly<Vec3>, boxes: readonly Box[], e: BodyExtents): boolean {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    if (
      pos.x - e.halfWidth < b.max.x &&
      pos.x + e.halfWidth > b.min.x &&
      pos.y < b.max.y &&
      pos.y + e.height > b.min.y &&
      pos.z - e.halfWidth < b.max.z &&
      pos.z + e.halfWidth > b.min.z
    ) {
      return false;
    }
  }
  return true;
}

/** Wall face ids: box index * 4 + side (0: +X face, 1: -X face, 2: +Z face, 3: -Z face). */
export function wallFaceId(boxIndex: number, side: number): number {
  return boxIndex * 4 + side;
}

/** Output of `findWall`, reused every call. `nx`/`nz` is the face normal (away from the wall). */
export const wallHit = { found: false, face: -1, nx: 0, nz: 0, gap: 0 };

/**
 * Finds the nearest vertical box face within `range` of the body's sides that overlaps
 * the body vertically and along the face, and writes it to `wallHit`.
 */
export function findWall(
  pos: Readonly<Vec3>,
  boxes: readonly Box[],
  e: BodyExtents,
  range: number,
): boolean {
  wallHit.found = false;
  wallHit.gap = Infinity;
  const hw = e.halfWidth;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    if (!(pos.y < b.max.y && pos.y + e.height > b.min.y)) continue;
    const overlapsZ = pos.z - hw < b.max.z && pos.z + hw > b.min.z;
    const overlapsX = pos.x - hw < b.max.x && pos.x + hw > b.min.x;
    if (overlapsZ) {
      considerWall(pos.x - hw - b.max.x, wallFaceId(i, 0), 1, 0, range);
      considerWall(b.min.x - (pos.x + hw), wallFaceId(i, 1), -1, 0, range);
    }
    if (overlapsX) {
      considerWall(pos.z - hw - b.max.z, wallFaceId(i, 2), 0, 1, range);
      considerWall(b.min.z - (pos.z + hw), wallFaceId(i, 3), 0, -1, range);
    }
  }
  return wallHit.found;
}

function considerWall(gap: number, face: number, nx: number, nz: number, range: number): void {
  if (gap < -T_EPSILON || gap > range || gap >= wallHit.gap) return;
  wallHit.found = true;
  wallHit.face = face;
  wallHit.nx = nx;
  wallHit.nz = nz;
  wallHit.gap = gap;
}
