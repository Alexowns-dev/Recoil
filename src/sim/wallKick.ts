import { findWall, wallHit, type BodyExtents } from './collision';
import type { GameConfig, MovementConfig } from './config';
import type { Box, EntityState } from './types';

/**
 * True if a jump press now would wall-kick: in the air, a wall face within range, and
 * not the face of the previous kick (reset by landing or a kick off another face).
 * Leaves the chosen face in `wallHit`.
 */
export function canWallKick(
  e: EntityState,
  m: MovementConfig,
  boxes: readonly Box[],
  extents: BodyExtents,
): boolean {
  if (e.onGround || !findWall(e.pos, boxes, extents, m.wallKickRange)) return false;
  return wallHit.face !== e.lastWallFace;
}

/**
 * Wall-kick (SPEC 5.6). Runs after the ground/coyote jump check, so a coyote jump
 * always wins. Needs a fresh or buffered jump press, or (with wallKickOnHold) a held
 * jump key once the rise of the last jump has slowed down.
 */
export function tryWallKick(
  e: EntityState,
  config: GameConfig,
  boxes: readonly Box[],
  extents: BodyExtents,
  jumpHeld = false,
): boolean {
  const m = config.movement;
  const held = jumpHeld && m.wallKickOnHold && e.vel.y < m.wallKickMinUpSpeed;
  if ((e.jumpBufferTicks === 0 && !held) || !canWallKick(e, m, boxes, extents)) return false;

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
  e.charges = Math.min(config.weapon.maxCharges, e.charges + 1);
  return true;
}
