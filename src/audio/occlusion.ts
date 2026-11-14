import { raycastLevel } from '../sim/raycast';
import type { Box, Vec3 } from '../sim/types';

/** m above the aimed point of the second ray: a low wall blocks one ray, a building both. */
const UPPER = 0.8;
/** m short of the source the rays stop (the ground or wall it stands against is no wall). */
const SHORT = 0.35;

const from: Vec3 = { x: 0, y: 0, z: 0 };
const dir: Vec3 = { x: 0, y: 0, z: 0 };

function blocked(
  boxes: readonly Box[],
  ear: Readonly<Vec3>,
  x: number,
  y: number,
  z: number,
): boolean {
  const dx = x - ear.x;
  const dy = y - ear.y;
  const dz = z - ear.z;
  const len = Math.hypot(dx, dy, dz);
  if (len <= SHORT + 0.1) return false;
  from.x = ear.x;
  from.y = ear.y;
  from.z = ear.z;
  dir.x = dx / len;
  dir.y = dy / len;
  dir.z = dz / len;
  return raycastLevel(from, dir, boxes, len - SHORT);
}

/**
 * How much the level's static boxes stand between the listener and a sound at (x, y, z)
 * (2026-11-14): 0 open, 0.5 half (one of two rays blocked: a low wall, a corner), 1 behind
 * a wall or floor. Two rays through the box grid; nothing is allocated.
 */
export function occlusion(
  boxes: readonly Box[],
  ear: Readonly<Vec3>,
  x: number,
  y: number,
  z: number,
): number {
  const low = blocked(boxes, ear, x, y, z);
  const high = blocked(boxes, ear, x, y + UPPER, z);
  return (low ? 0.5 : 0) + (high ? 0.5 : 0);
}
