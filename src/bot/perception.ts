import type { GameConfig } from '../sim/config';
import { raycastLevel } from '../sim/raycast';
import type { Box, EntityState } from '../sim/types';
import { vec3 } from '../sim/vec';

const eye = vec3();
const dir = vec3();

/** Eye position of an entity (crouch-aware), written into `out`. */
export function eyeOf(e: EntityState, config: GameConfig, out = eye): typeof eye {
  out.x = e.pos.x;
  out.y = e.pos.y + (e.crouched ? config.body.crouchEyeHeight : config.body.eyeHeight);
  out.z = e.pos.z;
  return out;
}

/** m below the top of the hit box a bot aims at when only the head shows. */
const HEAD_BELOW_TOP = 0.15;

/**
 * The height above `target`'s feet a bot can see and aim at (v3 M29 playtest): its usual
 * `preferred` height (the chest), else the head when only the head shows (someone up on
 * a deck behind a rail); -1 when neither is in sight.
 */
export function visibleHeight(
  self: EntityState,
  target: EntityState,
  preferred: number,
  boxes: readonly Box[],
  config: GameConfig,
): number {
  if (canSee(self, target, preferred, boxes, config)) return preferred;
  const top = target.crouched ? config.body.crouchHitHeight : config.body.height;
  const head = top - HEAD_BELOW_TOP;
  return head > preferred && canSee(self, target, head, boxes, config) ? head : -1;
}

/**
 * Line of sight from `self`'s eye to `target` at `height` above its feet: true if no
 * level box is in between. Bots only know where you are while this holds (no wallhack).
 */
export function canSee(
  self: EntityState,
  target: EntityState,
  height: number,
  boxes: readonly Box[],
  config: GameConfig,
): boolean {
  if (!target.alive) return false;
  eyeOf(self, config, eye);
  dir.x = target.pos.x - eye.x;
  dir.y = target.pos.y + height - eye.y;
  dir.z = target.pos.z - eye.z;
  const dist = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z);
  if (dist < 1e-6) return true;
  dir.x /= dist;
  dir.y /= dist;
  dir.z /= dist;
  return !raycastLevel(eye, dir, boxes, dist);
}
