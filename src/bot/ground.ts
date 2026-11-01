import { raycastLevel } from '../sim/raycast';
import type { Box, EntityState, InputCmd, Vec3 } from '../sim/types';

/**
 * m below the feet that still count as ground ahead: a drop from a wall, a lookout or the
 * bridge, not the void (arenas float far above their kill height).
 */
const MAX_DROP = 8;
const probe = { x: 0, y: 0, z: 0 };
const DOWN = { x: 0, y: -1, z: 0 };

/** Is there ground `ahead` m (default: by speed) in the direction (dx, dz)? */
export function groundAhead(
  boxes: readonly Box[],
  me: EntityState,
  dx: number,
  dz: number,
  ahead = Math.max(1.2, Math.hypot(me.vel.x, me.vel.z) * 0.25),
): boolean {
  const len = Math.hypot(dx, dz);
  if (len === 0) return true;
  probe.x = me.pos.x + (dx / len) * ahead;
  probe.y = me.pos.y + 0.5;
  probe.z = me.pos.z + (dz / len) * ahead;
  return raycastLevel(probe, DOWN, boxes, MAX_DROP + 0.5);
}

/** Ground ahead at 3 and 6 m, to both sides and behind: room for a boost's landing. */
export function safeAround(
  boxes: readonly Box[],
  me: EntityState,
  dx: number,
  dz: number,
): boolean {
  if (dx === 0 && dz === 0) return false;
  return (
    groundAhead(boxes, me, dx, dz, 3) &&
    groundAhead(boxes, me, dx, dz, 6) &&
    groundAhead(boxes, me, -dz, dx, 3) &&
    groundAhead(boxes, me, dz, -dx, 3) &&
    groundAhead(boxes, me, -dx, -dz, 3)
  );
}

/**
 * Like a human, never step off an edge on purpose: follow the path instead, and stand
 * still if even that has no ground ahead; drifting toward an edge (recoil, a hit), push
 * against the motion. Changes `wish`; true if the wanted direction was refused.
 */
export function keepOnGround(
  boxes: readonly Box[],
  me: EntityState,
  wish: { x: number; z: number },
  waypoint: Readonly<Vec3> | null,
): boolean {
  let refused = false;
  if (!groundAhead(boxes, me, wish.x, wish.z)) {
    refused = true;
    wish.x = waypoint ? waypoint.x - me.pos.x : 0;
    wish.z = waypoint ? waypoint.z - me.pos.z : 0;
    if (!groundAhead(boxes, me, wish.x, wish.z)) {
      wish.x = 0;
      wish.z = 0;
    }
  }
  const drift = Math.hypot(me.vel.x, me.vel.z);
  if (drift > 2 && !groundAhead(boxes, me, me.vel.x, me.vel.z, drift * 0.3 + 0.8)) {
    wish.x = -me.vel.x;
    wish.z = -me.vel.z;
  }
  return refused;
}

/** Input directions are quantized to 8 sectors: |cos| above this counts as that axis. */
const AXIS = 0.38;

/** World wish direction -> move axes relative to the view `yaw`. */
export function moveAxes(c: InputCmd, yaw: number, wish: { x: number; z: number }): void {
  const len = Math.hypot(wish.x, wish.z);
  if (len <= 0.3) return;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const fwd = (-sin * wish.x - cos * wish.z) / len;
  const right = (cos * wish.x - sin * wish.z) / len;
  c.moveZ = fwd > AXIS ? 1 : fwd < -AXIS ? -1 : 0;
  c.moveX = right > AXIS ? 1 : right < -AXIS ? -1 : 0;
}
