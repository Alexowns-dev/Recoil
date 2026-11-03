import { fitsAt, type BodyExtents } from './collision';
import { secondsToTicks, type GameConfig, type MovementConfig } from './config';
import { computeWishDir, lastWish } from './movement';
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
  // Slides come back one at a time.
  if (e.slideCharges < m.slideCharges) {
    if (e.slideRechargeTicks > 0) e.slideRechargeTicks--;
    if (e.slideRechargeTicks === 0) {
      e.slideCharges++;
      if (e.slideCharges < m.slideCharges) e.slideRechargeTicks = secondsToTicks(m.slideRecharge);
    }
  }

  const wants = (cmd.buttons & Buttons.crouch) !== 0;
  // A slide is committed: the body stays low until it is over.
  if (wants || e.slideTicks > 0) {
    e.crouched = true;
  } else if (e.crouched) {
    // Stand up only if the full-height box fits here.
    standing.halfWidth = config.body.width / 2;
    standing.height = config.body.height;
    if (fitsAt(e.pos, boxes, standing)) e.crouched = false;
  }

  if (e.slideTicks > 0) {
    if (!e.onGround) endSlide(e, m);
  } else if (
    wants &&
    // A fresh press, or crouch held through a landing (slide out of a jump).
    ((e.prevButtons & Buttons.crouch) === 0 || e.landTicks >= secondsToTicks(m.landingTime) - 1) &&
    e.onGround &&
    e.slideCooldownTicks === 0 &&
    e.slideCharges > 0
  ) {
    // On the move (v3 M30 playtest: also out of a walk, no sprint needed) with a move key
    // held, or faster than a sprint; a crouch standing (or drifting) stays a crouch.
    const speed = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    const moving = cmd.moveX !== 0 || cmd.moveZ !== 0 || speed > m.sprintMaxSpeed + 0.5;
    if (moving && speed >= m.slideMinSpeed) startSlide(e, cmd, m, speed);
  }
}

/**
 * Starts a slide (v3 M29, like Neon's): along the move keys (W forward, A left, also
 * diagonal or back), or along the run without keys. It costs a charge (none in practice).
 * Faster than the burst it is a momentum slide along the run (`slideMomentumTime`).
 */
function startSlide(
  e: EntityState,
  cmd: Readonly<InputCmd>,
  m: MovementConfig,
  speed: number,
): void {
  computeWishDir(cmd, e.yaw);
  const w = lastWish();
  if (speed > m.slideSpeed) {
    e.slideDirX = e.vel.x / speed;
    e.slideDirZ = e.vel.z / speed;
    e.slideTicks = secondsToTicks(m.slideDuration) + secondsToTicks(m.slideMomentumTime);
  } else if (w.amount > 0) {
    e.slideDirX = w.x;
    e.slideDirZ = w.z;
  } else {
    e.slideDirX = e.vel.x / speed;
    e.slideDirZ = e.vel.z / speed;
  }
  if (speed <= m.slideSpeed) e.slideTicks = secondsToTicks(m.slideDuration);
  if (m.infiniteSlides) return;
  if (e.slideCharges === m.slideCharges) e.slideRechargeTicks = secondsToTicks(m.slideRecharge);
  e.slideCharges--;
}

export function endSlide(e: EntityState, m: MovementConfig): void {
  e.slideTicks = 0;
  e.slideCooldownTicks = secondsToTicks(m.slideCooldown);
}

/**
 * End-of-tick slide timer: after `slideDuration` the slide turns into a normal crouch. A
 * momentum slide (more ticks than `slideDuration`) ends when its time is up or it is down
 * to `slideEndSpeed`, never running into the burst profile.
 */
export function tickSlide(e: EntityState, m: MovementConfig): void {
  if (e.slideTicks <= 0) return;
  e.slideTicks--;
  const burst = secondsToTicks(m.slideDuration);
  if (e.slideTicks >= burst) {
    const speed = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    if (e.slideTicks === burst || speed <= m.slideEndSpeed) endSlide(e, m);
  } else if (e.slideTicks === 0) endSlide(e, m);
}
