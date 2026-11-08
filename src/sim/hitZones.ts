import type { BodyConfig } from './config';
import type { Vec3 } from './types';

/** Where a shot strikes a body: damage per gun in `GunConfig`. */
export const Zone = { head: 0, shoulders: 1, body: 2, legs: 3 } as const;
export type Zone = (typeof Zone)[keyof typeof Zone];

/**
 * The zone of a shot along `dir` from `origin`, entering the box at distance `t`. `pos`: the
 * target's feet as the shooter saw them, `height`: its (crouch-aware) box height.
 *
 * The hit box is a wide column and the robot's head fills only its top middle. A head hit
 * takes the ray crossing a thin upright cylinder there, so a shot past the ear or at the
 * shoulders is none. Everything else goes by the height the ray enters at.
 */
export function hitZone(
  origin: Readonly<Vec3>,
  dir: Readonly<Vec3>,
  t: number,
  pos: Readonly<Vec3>,
  height: number,
  body: Readonly<BodyConfig>,
): Zone {
  const top = pos.y + height;
  const headFrom = top - body.headZone;
  const entry = origin.y + dir.y * t;
  // Configs from before the zones (old replays): the top of the box was the head, nothing else.
  if (body.headRadius === undefined || body.shoulderZone === undefined) {
    return entry >= headFrom ? Zone.head : Zone.body;
  }
  if (crossesHead(origin, dir, t, pos, headFrom, top, body.headRadius)) return Zone.head;
  if (entry >= headFrom - body.shoulderZone) return Zone.shoulders;
  // A crouching body folds its legs: their share of the height stays the same.
  const legs = (body.legHeight ?? 0) * (height / body.height);
  return entry - pos.y <= legs ? Zone.legs : Zone.body;
}

function crossesHead(
  o: Readonly<Vec3>,
  d: Readonly<Vec3>,
  t: number,
  pos: Readonly<Vec3>,
  from: number,
  top: number,
  radius: number,
): boolean {
  const r2 = radius * radius;
  const flat = d.x * d.x + d.z * d.z;
  // Straight down or up: only where it enters counts.
  if (flat < 1e-9) {
    const ex = o.x + d.x * t - pos.x;
    const ez = o.z + d.z * t - pos.z;
    const y = o.y + d.y * t;
    return ex * ex + ez * ez <= r2 && y >= from;
  }
  const closest = ((pos.x - o.x) * d.x + (pos.z - o.z) * d.z) / flat;
  const cx = o.x + d.x * closest - pos.x;
  const cz = o.z + d.z * closest - pos.z;
  const off = cx * cx + cz * cz;
  if (off > r2) return false;
  const half = Math.sqrt((r2 - off) / flat);
  const leave = closest + half;
  if (leave < t) return false;
  const yIn = o.y + d.y * Math.max(t, closest - half);
  const yOut = o.y + d.y * leave;
  return Math.max(yIn, yOut) >= from && Math.min(yIn, yOut) <= top;
}
