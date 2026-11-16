import { ARM_YAW_L, ARM_YAW_R, FIRST_GUN, LAST_GUN, PART_COUNT, Part, TWIST } from './figureParts';
import type { Pose } from './figures';

/**
 * m per full step cycle at walking and at sprinting speed (two steps). M15: longer strides
 * and a lower cadence (~5 steps/s), so the feet roughly keep pace with the ground.
 */
const STRIDE_WALK = 2.2;
const STRIDE_SPRINT = 3.0;
const SWING_WALK = 0.62;
const SWING_SPRINT = 0.82;
/** m the body rises between steps (smooth, two bumps per cycle). */
const BOUNCE = 0.035;
/** rad of torso pitch per m/s^2 of acceleration (lean into a start, back on a stop). */
const ACCEL_LEAN = 0.012;
const MAX_ACCEL_LEAN = 0.16;
const ACCEL_TAU = 0.08;
/**
 * rad the arms turn in at the shoulder while aiming (M19): the left hand reaches across
 * to the gun, the right arm brings it in front of the chest.
 */
const HOLD_YAW_L = -0.6;
const HOLD_YAW_R = 0.28;
/** s: how fast the pose and the hip follow their targets (soft, never snapping). */
const POSE_TAU = 0.075;
const HIP_TAU = 0.12;
const AIM_TAU = 0.045;
/** 1/s: the critically damped spring that lowers and raises the body (crouch, landing). */
const DROP_SPRING = 22;
/**
 * rad the elbows bend (crew robots, 2026-11-16): holding the gun up, hanging relaxed, extra
 * in a sprint, and the bracing left arm in a slide. The upper arm turns back by as much,
 * so the forearm (and the gun) still points where it did without an elbow.
 */
const ELBOW_AIM = 0.35;
const ELBOW_RELAXED = 0.12;
const ELBOW_SPRINT = 0.55;
const ELBOW_SLIDE = 0.45;
/** rad per (m/s / sprint speed) the body leans forward in fast flight (recoil jumps). */
const FLIGHT_LEAN = 0.035;
const MAX_FLIGHT_LEAN = 0.16;
/**
 * Standing still, the weight shifts slowly from foot to foot (rad of roll) and the head drifts
 * a little (rad of pitch); both fade out as the figure starts to move. Rates in rad/s.
 */
const IDLE_SWAY = 0.022;
const IDLE_SWAY_RATE = 0.55;
const IDLE_HEAD = 0.035;
const IDLE_HEAD_RATE = 0.31;
/** s: frames longer than this count as this long (a tab switch must not fling the pose). */
const MAX_DT = 0.05;
/** rad: the upper body twists at most this far from where the legs point. */
const MAX_TWIST = 1.1;
/** rad: standing still, the feet only turn once the aim is this far off (like a shuffle). */
const IDLE_TURN = 0.8;
/** m the hip drops when crouching and sliding. */
export const CROUCH_DROP = 0.42;
const SLIDE_DROP = 0.5;

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export interface AnimInput {
  velX: number;
  velY: number;
  velZ: number;
  /** Where the figure aims (view yaw and pitch). */
  yaw: number;
  pitch: number;
  onGround: boolean;
  crouched: boolean;
  sliding: boolean;
  /** Figures that hold a weapon raise the right arm along their aim (not while sprinting). */
  aims: boolean;
  /** Held gun (`WeaponId`, M16); -1 shows none. */
  weapon: number;
  walkSpeed: number;
  sprintSpeed: number;
  /** s, for idle breathing. */
  time: number;
}

/**
 * Turns a figure's movement into a pose (render only): the legs and hip point where it
 * runs, the upper body twists to where it aims; stride and swing follow the speed; walking,
 * sprinting, crouching, sliding, jumping and landing each have their own shape, and every
 * change eases in.
 */
export class FigureAnimator {
  /** Facing of hip and legs (radians, like yaw). */
  bodyYaw = 0;
  /** Upper body relative to the hip (radians about the vertical axis). */
  twist = 0;
  /** m the whole figure is lowered (crouch, slide, landing). */
  drop = 0;
  /** m the figure rises at mid-stride while running (0 when standing). */
  bounce = 0;
  /** rad of sideways lean into strafes and turns. */
  roll = 0;
  private phase = 0;
  /** The aim yaw, smoothed: bots and remote players turn in 60 Hz steps. */
  private aimYaw = 0;
  private dropTarget = 0;
  private landing = 0;
  private wasOnGround = true;
  private started = false;
  /** Smoothed acceleration along the hip direction (m/s^2), for the weight shift. */
  private accel = 0;
  private lastAlong = 0;
  private lastVertical = 0;
  private dropVelocity = 0;
  private armYawL = 0;
  private armYawR = 0;
  private readonly target = new Float32Array(PART_COUNT);

  update(frameDt: number, s: AnimInput, pose: Pose): void {
    const dt = Math.max(0, Math.min(MAX_DT, frameDt));
    const speed = Math.sqrt(s.velX * s.velX + s.velZ * s.velZ);
    if (!this.started) {
      this.bodyYaw = s.yaw;
      this.aimYaw = s.yaw;
      this.started = true;
    }
    this.aimYaw = wrap(this.aimYaw + wrap(s.yaw - this.aimYaw) * (1 - Math.exp(-dt / AIM_TAU)));
    const aim = this.aimYaw;

    // Hip direction: along the run (backwards runs keep facing the aim), else toward the aim.
    const moveYaw = Math.atan2(-s.velX, -s.velZ);
    let hipTarget = this.bodyYaw;
    let backwards = false;
    if (speed > 1.2) {
      const off = wrap(moveYaw - aim);
      backwards = Math.abs(off) > 1.9;
      hipTarget = backwards ? moveYaw + Math.PI : moveYaw;
    } else if (Math.abs(wrap(aim - this.bodyYaw)) > IDLE_TURN) {
      hipTarget = aim;
    }
    // Never twist the spine further than a person could.
    const fromAim = wrap(hipTarget - aim);
    if (fromAim > MAX_TWIST) hipTarget = aim + MAX_TWIST;
    else if (fromAim < -MAX_TWIST) hipTarget = aim - MAX_TWIST;
    const kHip = 1 - Math.exp(-dt / HIP_TAU);
    this.bodyYaw = wrap(this.bodyYaw + wrap(hipTarget - this.bodyYaw) * kHip);
    this.twist = wrap(aim - this.bodyYaw);

    // Speed along the hip direction drives the stride; sideways speed leans the body.
    const along = -Math.sin(this.bodyYaw) * s.velX - Math.cos(this.bodyYaw) * s.velZ;
    const side = Math.cos(this.bodyYaw) * s.velX - Math.sin(this.bodyYaw) * s.velZ;
    if (dt > 0) {
      const a = s.onGround ? (along - this.lastAlong) / dt : 0;
      this.accel += (a - this.accel) * (1 - Math.exp(-dt / ACCEL_TAU));
    }
    this.lastAlong = along;
    const lean = Math.max(-MAX_ACCEL_LEAN, Math.min(MAX_ACCEL_LEAN, this.accel * ACCEL_LEAN));
    const sprint = Math.max(
      0,
      Math.min(1, (speed - s.walkSpeed) / Math.max(0.1, s.sprintSpeed - s.walkSpeed)),
    );
    const amount = Math.min(1, speed / s.walkSpeed);
    const t = this.target;
    const breathe = Math.sin(s.time * 1.8) * 0.02;
    const idle = s.onGround && !s.sliding ? 1 - amount : 0;
    const aimArm = Math.PI / 2 + s.pitch * 0.85;
    const holdsAim = s.aims && (!s.onGround || sprint < 0.5);

    // Landing: a short knee bend scaled by the fall speed (the frame before touching down:
    // the sim zeroes the vertical speed on landing).
    if (s.onGround && !this.wasOnGround)
      this.landing = Math.min(0.18, Math.max(0, -this.lastVertical) * 0.02 + 0.05);
    this.wasOnGround = s.onGround;
    this.lastVertical = s.velY;
    this.landing *= Math.exp(-dt / 0.12);

    let bounce = 0;
    if (s.sliding) {
      this.dropTarget = SLIDE_DROP;
      t[Part.torso] = -0.32 + s.pitch * 0.2;
      t[Part.head] = 0.3 + s.pitch * 0.5;
      // Legs out in front, nearly straight: feet first along the ground.
      t[Part.legL] = 1.25;
      t[Part.legR] = 1.15;
      t[Part.shinL] = -0.15;
      t[Part.shinR] = -0.25;
      t[Part.armL] = -0.5;
      t[Part.armR] = s.aims ? aimArm + 0.25 : -0.4;
    } else if (!s.onGround) {
      // Tucked while rising, legs reaching down while falling.
      const rising = s.velY > 0;
      const flightLean = Math.min(
        MAX_FLIGHT_LEAN,
        (speed / Math.max(1, s.sprintSpeed)) * FLIGHT_LEAN,
      );
      this.dropTarget = 0;
      t[Part.torso] = 0.12 + s.pitch * 0.25 - flightLean;
      t[Part.head] = s.pitch * 0.6;
      t[Part.legL] = rising ? 0.75 : 0.3;
      t[Part.legR] = rising ? -0.25 : -0.05;
      t[Part.shinL] = rising ? -1.2 : -0.45;
      t[Part.shinR] = rising ? -0.9 : -0.3;
      t[Part.armL] = holdsAim ? aimArm * 0.82 : rising ? -1.0 : -0.6;
      t[Part.armR] = holdsAim ? aimArm : 0.6;
    } else {
      if (speed > 0.3) {
        const stride = STRIDE_WALK + (STRIDE_SPRINT - STRIDE_WALK) * sprint;
        const dir = backwards ? -1 : 1;
        this.phase = (this.phase + ((dir * speed * dt) / stride) * 2 * Math.PI) % (2 * Math.PI);
      }
      const swingAmp = (SWING_WALK + (SWING_SPRINT - SWING_WALK) * sprint) * amount;
      const swing = Math.sin(this.phase) * swingAmp;
      // The body rises at mid-stride and sinks at each step (smooth, no kink at contact).
      bounce = (0.5 + 0.5 * Math.cos(2 * this.phase)) * BOUNCE * amount;
      // Crouched: thighs forward and knees bent so the feet stay on the ground under the hip.
      const crouchBase = s.crouched ? 1.1 : 0;
      this.dropTarget = s.crouched ? CROUCH_DROP : 0;
      t[Part.torso] =
        Math.max(-1, Math.min(1, along / s.sprintSpeed)) * (0.12 + 0.14 * sprint) +
        (s.crouched ? 0.3 : 0) +
        lean +
        breathe +
        s.pitch * 0.25;
      t[Part.head] =
        s.pitch * 0.6 - sprint * 0.1 + idle * IDLE_HEAD * Math.sin(s.time * IDLE_HEAD_RATE + 1);
      t[Part.legL] = crouchBase + swing * (s.crouched ? 0.4 : 1);
      t[Part.legR] = crouchBase - swing * (s.crouched ? 0.4 : 1);
      // The knee bends most while a leg swings back up behind the body; harder in a sprint.
      const knee = (0.55 + 0.85 * sprint) * amount;
      const bendL = Math.max(0, -Math.sin(this.phase - 0.6));
      const bendR = Math.max(0, Math.sin(this.phase - 0.6));
      t[Part.shinL] = (s.crouched ? -1.9 : 0) - knee * bendL - 0.06 * amount;
      t[Part.shinR] = (s.crouched ? -1.9 : 0) - knee * bendR - 0.06 * amount;
      // Aiming, both hands hold the weapon (the left arm supports it, a little lower).
      t[Part.armL] = holdsAim ? aimArm * 0.82 : -swing * (0.8 + 0.4 * sprint);
      t[Part.armR] = holdsAim ? aimArm : swing * (0.8 + 0.4 * sprint);
    }
    const elbow = holdsAim ? ELBOW_AIM : ELBOW_RELAXED + sprint * ELBOW_SPRINT;
    const elbowL = s.sliding ? ELBOW_SLIDE : elbow;
    t[Part.forearmL] = elbowL;
    t[Part.forearmR] = elbow;
    t[Part.armL] = (t[Part.armL] as number) - elbowL;
    t[Part.armR] = (t[Part.armR] as number) - elbow;
    t[Part.fixed] = 0;
    for (let g = FIRST_GUN; g <= LAST_GUN; g++) t[g] = g - FIRST_GUN === s.weapon ? 1 : 0;
    // Landing: knees give way for a moment.
    t[Part.legL] = (t[Part.legL] as number) + this.landing * 3;
    t[Part.legR] = (t[Part.legR] as number) + this.landing * 3;
    t[Part.shinL] = (t[Part.shinL] as number) - this.landing * 5;
    t[Part.shinR] = (t[Part.shinR] as number) - this.landing * 5;

    const k = 1 - Math.exp(-dt / POSE_TAU);
    for (let i = 0; i < PART_COUNT; i++) {
      pose[i] = (pose[i] as number) + ((t[i] as number) - (pose[i] as number)) * k;
    }
    // Two-handed hold while aiming (not in a slide, where the left arm braces).
    const twoHands = holdsAim && !s.sliding;
    this.armYawL += ((twoHands ? HOLD_YAW_L : 0) - this.armYawL) * k;
    this.armYawR += ((twoHands ? HOLD_YAW_R : 0) - this.armYawR) * k;
    pose[ARM_YAW_L] = this.armYawL;
    pose[ARM_YAW_R] = this.armYawR;
    // The upper body blades a little to the right so the gun, turned in with the right
    // arm, still points along the aim.
    pose[TWIST] = this.twist - this.armYawR;

    // The body's weight settles on an exact critically damped spring (the same at any frame
    // rate, no overshoot from rest).
    const targetDrop = this.dropTarget + this.landing;
    const offset = this.drop - targetDrop;
    const impulse = this.dropVelocity + DROP_SPRING * offset;
    const decay = Math.exp(-DROP_SPRING * dt);
    this.drop = targetDrop + (offset + impulse * dt) * decay;
    this.dropVelocity = (this.dropVelocity - DROP_SPRING * impulse * dt) * decay;
    this.bounce += (bounce - this.bounce) * k;
    const rollTarget =
      s.onGround && !s.sliding
        ? Math.max(-0.12, Math.min(0.12, -side * 0.015)) +
          idle * IDLE_SWAY * Math.sin(s.time * IDLE_SWAY_RATE)
        : 0;
    this.roll += (rollTarget - this.roll) * kHip;
  }

  /** Jumps straight to the target pose (respawn). */
  snap(pose: Pose, yaw: number): void {
    pose.set(this.target);
    pose[TWIST] = 0;
    this.bodyYaw = yaw;
    this.aimYaw = yaw;
    this.twist = 0;
    this.drop = this.dropTarget;
    this.dropVelocity = 0;
    this.accel = 0;
    this.lastAlong = 0;
    this.lastVertical = 0;
    this.wasOnGround = true;
    this.landing = 0;
    this.armYawL = 0;
    this.armYawR = 0;
  }
}
