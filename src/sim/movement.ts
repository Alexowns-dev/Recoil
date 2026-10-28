import type { MovementConfig } from './config';
import { TICK_DT, secondsToTicks } from './config';
import { Buttons, type EntityState, type InputCmd, type Vec3 } from './types';

// Scratch, reused every tick: unit wish direction and input amount (0..1).
const wish = { x: 0, z: 0, amount: 0 };

/**
 * Jump phase of a tick (SPEC 5.1 step 2). Handles press buffering, auto-hop and
 * coyote time. Returns true if the entity jumped this tick.
 */
export function tryJump(e: EntityState, cmd: Readonly<InputCmd>, m: MovementConfig): boolean {
  const held = (cmd.buttons & Buttons.jump) !== 0;
  const pressed = held && (e.prevButtons & Buttons.jump) === 0;
  if (pressed) e.jumpBufferTicks = secondsToTicks(m.jumpBuffer);

  const wants = e.jumpBufferTicks > 0 || (m.autoHop && held);
  const coyote = e.ticksSinceGrounded <= secondsToTicks(m.coyoteTime) && !e.jumpedSinceGrounded;
  if (!wants || !(e.onGround || coyote)) return false;

  e.vel.y = m.jumpVelocity;
  e.onGround = false;
  e.jumpedSinceGrounded = true;
  e.jumpBufferTicks = 0;
  return true;
}

/** Builds the horizontal wish direction from move axes and yaw (0 looks along -Z) into `wish`. */
function computeWishDir(cmd: Readonly<InputCmd>, yaw: number): void {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // forward = (-sin, 0, -cos), right = (cos, 0, -sin)
  const x = -sin * cmd.moveZ + cos * cmd.moveX;
  const z = -cos * cmd.moveZ - sin * cmd.moveX;
  const len = Math.sqrt(x * x + z * z);
  if (len === 0) {
    wish.x = 0;
    wish.z = 0;
    wish.amount = 0;
    return;
  }
  wish.x = x / len;
  wish.z = z / len;
  wish.amount = len < 1 ? len : 1;
}

/**
 * Ground friction: speed drops by friction * max(speed, stopSpeed) per second, so
 * fast bodies slow down proportionally and slow ones stop in a short, fixed time.
 */
export function applyFriction(vel: Vec3, friction: number, stopSpeed: number): void {
  const speed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
  if (speed === 0) return;
  const drop = Math.max(speed, stopSpeed) * friction * TICK_DT;
  const k = Math.max(speed - drop, 0) / speed;
  vel.x *= k;
  vel.z *= k;
}

/**
 * Adds speed along the wish direction only until the velocity's projection onto it reaches
 * `limit`. Speed in other directions is untouched, which is what makes strafing work.
 */
function accelerate(vel: Vec3, wishSpeed: number, limit: number, accel: number): void {
  const current = vel.x * wish.x + vel.z * wish.z;
  const missing = limit - current;
  if (missing <= 0) return;
  const add = Math.min(accel * wishSpeed * TICK_DT, missing);
  vel.x += wish.x * add;
  vel.z += wish.z * add;
}

/** Horizontal acceleration and friction for one tick (SPEC 5.1 step 4, before gravity). */
export function applyHorizontal(
  e: EntityState,
  cmd: Readonly<InputCmd>,
  m: MovementConfig,
  grounded: boolean,
): void {
  computeWishDir(cmd, e.yaw);
  const amount = wish.amount;
  if (grounded && e.slideTicks > 0) {
    // Slide: low friction, no input acceleration (no speed bonus, no steering).
    applyFriction(e.vel, m.slideFriction, m.stopSpeed);
  } else if (grounded) {
    applyFriction(e.vel, m.friction, m.stopSpeed);
    if (amount > 0) {
      // Sprint only forward (diagonals included), never while crouched.
      const sprint = !e.crouched && cmd.moveZ > 0 && (cmd.buttons & Buttons.sprint) !== 0;
      const max = e.crouched ? m.crouchMaxSpeed : sprint ? m.sprintMaxSpeed : m.groundMaxSpeed;
      const wishSpeed = max * amount;
      accelerate(e.vel, wishSpeed, wishSpeed, m.groundAccel);
    }
  } else if (amount > 0) {
    const wishSpeed = m.airMaxSpeed * amount;
    accelerate(e.vel, wishSpeed, Math.min(wishSpeed, m.airWishSpeedCap), m.airAccel);
  }
  applySoftCap(e.vel, m);
}

/** Removes `softCapRate` of the horizontal excess above `softCapSpeed` per second. */
export function applySoftCap(vel: Vec3, m: MovementConfig): void {
  const speed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
  if (speed <= m.softCapSpeed) return;
  const next = speed - (speed - m.softCapSpeed) * m.softCapRate * TICK_DT;
  const k = next / speed;
  vel.x *= k;
  vel.z *= k;
}
