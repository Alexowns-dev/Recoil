import type { MovementConfig } from './config';
import { TICK_DT, secondsToTicks } from './config';
import { Buttons, type EntityState, type InputCmd, type Vec3 } from './types';

// Scratch, reused every tick: unit wish direction and input amount (0..1).
const wish = { x: 0, z: 0, amount: 0 };
/** m/s above sprint speed up to which the gentle coast friction applies (not for bunny-hops). */
const COAST_MARGIN = 0.5;

/**
 * Speed along the slide at `ticksLeft` of `total` ticks (v3 M29, Neon's slide): the burst
 * speed while held, then a smooth ease down to the end speed.
 */
export function slideSpeedAt(ticksLeft: number, total: number, m: MovementConfig): number {
  const elapsed = (total - ticksLeft) * TICK_DT;
  const hold = m.slideHold;
  if (elapsed <= hold) return m.slideSpeed;
  const t = Math.min(1, (elapsed - hold) / Math.max(TICK_DT, m.slideDuration - hold));
  const ease = t * t * (3 - 2 * t);
  return m.slideSpeed + (m.slideEndSpeed - m.slideSpeed) * ease;
}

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

  e.vel.y = m.jumpVelocity * (m.hopFatigue ? hopFatigue(e, m) : 1);
  e.onGround = false;
  e.jumpedSinceGrounded = true;
  e.jumpBufferTicks = 0;
  return true;
}

/**
 * A jump right on a landing chains a bunny hop (v3 M31): past the free hops it costs
 * speed above sprint and returns a lower jump factor. Other jumps cost nothing.
 */
function hopFatigue(e: EntityState, m: MovementConfig): number {
  if (!e.onGround || e.landTicks <= 0) return 1;
  e.hopChain = Math.min(
    e.hopChain + 1,
    m.hopFreeHops + Math.ceil((1 - m.hopMinJump) / m.hopJumpLoss),
  );
  e.hopRestTicks = secondsToTicks(m.hopRecover);
  const steps = e.hopChain - m.hopFreeHops;
  if (steps <= 0) return 1;
  const speed = Math.hypot(e.vel.x, e.vel.z);
  if (speed > m.sprintMaxSpeed) {
    const keep = (m.sprintMaxSpeed + (speed - m.sprintMaxSpeed) * (1 - m.hopSpeedLoss)) / speed;
    e.vel.x *= keep;
    e.vel.z *= keep;
  }
  return Math.max(m.hopMinJump, 1 - steps * m.hopJumpLoss);
}

/** Builds the horizontal wish direction from move axes and yaw (0 looks along -Z) into `wish`. */
export function computeWishDir(cmd: Readonly<InputCmd>, yaw: number): void {
  wishFor(cmd.moveX, cmd.moveZ, yaw);
}

function wishFor(moveX: number, moveZ: number, yaw: number): void {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // forward = (-sin, 0, -cos), right = (cos, 0, -sin)
  const x = -sin * moveZ + cos * moveX;
  const z = -cos * moveZ - sin * moveX;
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
  /** Ground speed factor (aiming down sights slows you, M16). */
  speedFactor = 1,
): void {
  computeWishDir(cmd, e.yaw);
  const amount = wish.amount;
  if (grounded && e.slideTicks > 0) {
    const burst = secondsToTicks(m.slideDuration);
    if (e.slideTicks > burst) {
      // A momentum slide (v3 M30 playtest): it keeps the run's speed, low friction only.
      applyFriction(e.vel, m.slideMomentumFriction, 0);
    } else {
      // Slide (v3 M29): a fixed speed profile along its direction, no steering, no friction.
      const speed = slideSpeedAt(e.slideTicks, burst, m);
      e.vel.x = e.slideDirX * speed;
      e.vel.z = e.slideDirZ * speed;
    }
  } else if (grounded) {
    // Sprint only forward (diagonals included), never while crouched or aiming.
    const sprint =
      !e.crouched &&
      cmd.moveZ > 0 &&
      (cmd.buttons & Buttons.sprint) !== 0 &&
      (cmd.buttons & Buttons.aim) === 0;
    const max = e.crouched ? m.crouchMaxSpeed : sprint ? m.sprintMaxSpeed : m.groundMaxSpeed;
    const wishSpeed = max * amount * speedFactor;
    const speed = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    const coasting =
      amount > 0 && !e.crouched && speed > wishSpeed && speed <= m.sprintMaxSpeed + COAST_MARGIN;
    // Just landed and still moving on: soft friction, the run flows on (v3 M29).
    const landing = e.landTicks > 0 && amount > 0;
    const friction =
      e.staggerTicks > 0
        ? m.knockbackFriction
        : landing
          ? m.landingFriction
          : coasting
            ? m.coastFriction
            : m.friction;
    applyFriction(e.vel, friction, m.stopSpeed);
    if (amount > 0) {
      // Up to walking speed as always; the sprint part on top builds up more slowly.
      const along = e.vel.x * wish.x + e.vel.z * wish.z;
      const accel = sprint && along >= m.groundMaxSpeed * amount ? m.sprintAccel : m.groundAccel;
      accelerate(e.vel, wishSpeed, wishSpeed, accel);
    }
  } else if (amount > 0) {
    const before = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    // Each key axis steers on its own (v3 M30 playtest: after a forward jump W+A did
    // nothing, the diagonal already had more speed than the cap); W+A = W and A.
    for (let axis = 0; axis < 2; axis++) {
      const along = axis === 0 ? cmd.moveZ : cmd.moveX;
      if (along === 0) continue;
      wishFor(axis === 0 ? 0 : cmd.moveX, axis === 0 ? cmd.moveZ : 0, e.yaw);
      const wishSpeed = m.airMaxSpeed * wish.amount;
      accelerate(e.vel, wishSpeed, Math.min(wishSpeed, m.airWishSpeedCap), m.airAccel);
    }
    computeWishDir(cmd, e.yaw);
    // Air control steers, it does not speed up (v3 M29): never faster than before the tick
    // or than the air speed, so strafe-hopping cannot build speed like in Quake.
    const after = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
    const limit = Math.max(before, m.airMaxSpeed);
    if (after > limit) {
      const k = limit / after;
      e.vel.x *= k;
      e.vel.z *= k;
    }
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

/** The unit wish direction of the last `computeWishDir` (x, z, amount 0..1). */
export function lastWish(): Readonly<{ x: number; z: number; amount: number }> {
  return wish;
}
