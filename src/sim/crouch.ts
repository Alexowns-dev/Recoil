import { fitsAt, type BodyExtents } from './collision';
import { secondsToTicks, type GameConfig, type MovementConfig } from './config';
import { Buttons, type Box, type EntityState, type InputCmd } from './types';

const standing: BodyExtents = { halfWidth: 0, height: 0 };

/** Writes the entity's hit box (taller than the collision box while crouched, v3 M29). */
export function hitExtents(e: EntityState, config: GameConfig, out: BodyExtents): BodyExtents {
  out.halfWidth = config.body.width / 2;
  out.height = e.crouched ? config.body.crouchHitHeight : config.body.height;
  return out;
}

/** Writes the entity's current collision extents (crouch height while crouched or sliding). */
export function bodyExtents(e: EntityState, config: GameConfig, out: BodyExtents): BodyExtents {
  out.halfWidth = config.body.width / 2;
  out.height = e.crouched ? config.body.crouchHeight : config.body.height;
  return out;
}

/**
 * Crouch, stand-up check and slide start/stop (SPEC 5.1 step 2, before jumps).
 * The box shrinks from the top, so feet stay where they are, on the ground and in the air.
 */
export function updateCrouch(
  e: EntityState,
  cmd: Readonly<InputCmd>,
  config: GameConfig,
  boxes: readonly Box[],
): void {
  const m = config.movement;
  if (e.slideCooldownTicks > 0) e.slideCooldownTicks--;

  const wants = (cmd.buttons & Buttons.crouch) !== 0;
  if (wants) {
    e.crouched = true;
  } else if (e.crouched) {
    // Stand up only if the full-height box fits here.
    standing.halfWidth = config.body.width / 2;
    standing.height = config.body.height;
    if (fitsAt(e.pos, boxes, standing)) e.crouched = false;
  }

  if (e.slideTicks > 0) {
    if (!e.crouched || !e.onGround) endSlide(e, m);
  } else if (wants && e.onGround && e.slideCooldownTicks === 0) {
    const speed = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    if (speed >= m.slideMinSpeed) {
      e.slideTicks = secondsToTicks(m.slideDuration);
      // A short push into the slide (M10).
      const k = (speed + m.slideBoost) / speed;
      e.vel.x *= k;
      e.vel.z *= k;
    }
  }
}

export function endSlide(e: EntityState, m: MovementConfig): void {
  e.slideTicks = 0;
  e.slideCooldownTicks = secondsToTicks(m.slideCooldown);
}

/** End-of-tick slide timer: after `slideDuration` the slide turns into a normal crouch. */
export function tickSlide(e: EntityState, m: MovementConfig): void {
  if (e.slideTicks > 0) {
    e.slideTicks--;
    if (e.slideTicks === 0) endSlide(e, m);
  }
}
