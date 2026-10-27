import type { Box, Vec3 } from './types';
import { getAxis, setAxis, vec3 } from './vec';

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

// Scratch state, reused every call (no allocations per tick).
const rem = vec3();
let hitT = 0;
let hitAxis = -1;
let hitFace = 0;
let hitSign = 0;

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
  hitT = Infinity;
  hitAxis = -1;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    let tEnter = -Infinity;
    let tExit = Infinity;
    let enterAxis = -1;
    let enterFace = 0;
    let miss = false;
    for (let axis = 0; axis < 3; axis++) {
      const lo = getAxis(b.min, axis) - (axis === 1 ? e.height : e.halfWidth);
      const hi = getAxis(b.max, axis) + (axis === 1 ? 0 : e.halfWidth);
      const pa = getAxis(p, axis);
      const da = getAxis(d, axis);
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
    if (tEnter < hitT) {
      hitT = tEnter < 0 ? 0 : tEnter;
      hitAxis = enterAxis;
      hitFace = enterFace;
      hitSign = getAxis(d, enterAxis) > 0 ? -1 : 1;
    }
  }
  return hitAxis >= 0;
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
    pos.x += rem.x * hitT;
    pos.y += rem.y * hitT;
    pos.z += rem.z * hitT;
    // Sit exactly SKIN outside the face on the hit axis.
    setAxis(pos, hitAxis, hitFace + hitSign * SKIN);

    const left = 1 - hitT;
    rem.x *= left;
    rem.y *= left;
    rem.z *= left;
    setAxis(rem, hitAxis, 0);
    if (getAxis(vel, hitAxis) * hitSign < 0) setAxis(vel, hitAxis, 0);

    if (hitAxis === 1) {
      if (hitSign > 0) out.hitFloor = true;
      else out.hitCeiling = true;
    } else {
      out.hitWall = true;
    }
  }
}

/**
 * Returns the top of the box the body stands on, or NaN. Standing means the feet are
 * within GROUND_PROBE above a box top and overlap it horizontally.
 */
export function findGround(pos: Readonly<Vec3>, boxes: readonly Box[], e: BodyExtents): number {
  let best = NaN;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i] as Box;
    const gap = pos.y - b.max.y;
    if (gap < -T_EPSILON || gap > GROUND_PROBE) continue;
    if (pos.x - e.halfWidth >= b.max.x || pos.x + e.halfWidth <= b.min.x) continue;
    if (pos.z - e.halfWidth >= b.max.z || pos.z + e.halfWidth <= b.min.z) continue;
    if (Number.isNaN(best) || b.max.y > best) best = b.max.y;
  }
  return best;
}
