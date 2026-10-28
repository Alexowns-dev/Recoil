import { findWall, wallHit, type BodyExtents } from './collision';
import type { MovementConfig } from './config';
import type { Box, EntityState } from './types';

/**
 * Wall-kick (SPEC 5.6). Runs after the ground/coyote jump check, so a coyote jump
 * always wins. Needs a fresh or buffered jump press; a held auto-hop key does not kick.
 */
export function tryWallKick(
  e: EntityState,
  m: MovementConfig,
  boxes: readonly Box[],
  extents: BodyExtents,
): boolean {
  if (e.onGround || e.jumpBufferTicks === 0) return false;
  if (!findWall(e.pos, boxes, extents, m.wallKickRange)) return false;
  // Not the same face twice in a row (reset by landing or a kick off another face).
  if (wallHit.face === e.lastWallFace) return false;

  const nx = wallHit.nx;
  const nz = wallHit.nz;
  // Drop the velocity part going into the wall; the part along the wall stays.
  const into = e.vel.x * nx + e.vel.z * nz;
  if (into < 0) {
    e.vel.x -= nx * into;
    e.vel.z -= nz * into;
  }
  e.vel.x += nx * m.wallKickImpulse;
  e.vel.z += nz * m.wallKickImpulse;
  if (e.vel.y < m.wallKickMinUpSpeed) e.vel.y = m.wallKickMinUpSpeed;

  e.lastWallFace = wallHit.face;
  e.jumpBufferTicks = 0;
  e.jumpedSinceGrounded = true;
  e.charges = Math.min(m.maxCharges, e.charges + 1);
  return true;
}
