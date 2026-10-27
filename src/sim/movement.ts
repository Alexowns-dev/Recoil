import type { MovementConfig } from './config';
import { TICK_DT, secondsToTicks } from './config';
import { Buttons, type EntityState, type InputCmd, type Vec3 } from './types';
import { vec3 } from './vec';

const wishDir = vec3();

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

/**
 * Builds the horizontal wish direction from move axes and yaw (0 looks along -Z).
 * Returns the input magnitude (0..1); `wishDir` holds the unit direction.
 */
function computeWishDir(cmd: Readonly<InputCmd>, yaw: number): number {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // forward = (-sin, 0, -cos), right = (cos, 0, -sin)
  const x = -sin * cmd.moveZ + cos * cmd.moveX;
  const z = -cos * cmd.moveZ - sin * cmd.moveX;
  const len = Math.hypot(x, z);
  if (len === 0) {
    wishDir.x = 0;
    wishDir.z = 0;
    return 0;
  }
  wishDir.x = x / len;
  wishDir.z = z / len;
  return Math.min(len, 1);
}

/**
 * Ground friction: speed drops by friction * max(speed, stopSpeed) per second, so
 * fast bodies slow down proportionally and slow ones stop in a short, fixed time.
 */
export function applyFriction(vel: Vec3, m: MovementConfig): void {
  const speed = Math.hypot(vel.x, vel.z);
  if (speed === 0) return;
  const drop = Math.max(speed, m.stopSpeed) * m.friction * TICK_DT;
  const k = Math.max(speed - drop, 0) / speed;
  vel.x *= k;
  vel.z *= k;
}

/**
 * Adds speed along `wishDir` only until the velocity's projection onto it reaches
 * `limit`. Speed in other directions is untouched, which is what makes strafing work.
 */
function accelerate(vel: Vec3, wishSpeed: number, limit: number, accel: number): void {
  const current = vel.x * wishDir.x + vel.z * wishDir.z;
  const missing = limit - current;
  if (missing <= 0) return;
  const add = Math.min(accel * wishSpeed * TICK_DT, missing);
  vel.x += wishDir.x * add;
  vel.z += wishDir.z * add;
}

/** Horizontal acceleration and friction for one tick (SPEC 5.1 step 4, before gravity). */
export function applyHorizontal(
  e: EntityState,
  cmd: Readonly<InputCmd>,
  m: MovementConfig,
  grounded: boolean,
): void {
  const amount = computeWishDir(cmd, e.yaw);
  if (grounded) {
    applyFriction(e.vel, m);
    if (amount > 0) {
      const wishSpeed = m.groundMaxSpeed * amount;
      accelerate(e.vel, wishSpeed, wishSpeed, m.groundAccel);
    }
  } else if (amount > 0) {
    const wishSpeed = m.groundMaxSpeed * amount;
    accelerate(e.vel, wishSpeed, Math.min(wishSpeed, m.airWishSpeedCap), m.airAccel);
  }
  applySoftCap(e.vel, m);
}

/** Removes `softCapRate` of the horizontal excess above `softCapSpeed` per second. */
export function applySoftCap(vel: Vec3, m: MovementConfig): void {
  const speed = Math.hypot(vel.x, vel.z);
  if (speed <= m.softCapSpeed) return;
  const next = speed - (speed - m.softCapSpeed) * m.softCapRate * TICK_DT;
  const k = next / speed;
  vel.x *= k;
  vel.z *= k;
}
