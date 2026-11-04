import { raycastLevel, rayHit } from '../sim/raycast';
import type { Box, Vec3 } from '../sim/types';

/** s the view takes to sink to the ground from standing height. */
const FALL_TIME = 0.55;
/** Up to this height above the ground the body just folds; higher it falls. */
const FOLD_HEIGHT = 1.8;
/** m/s^2 for a death in the air (a little less than the sim's: it reads calmer). */
const FALL_GRAVITY = 18;
/** s a fall may take at most. */
const MAX_FALL = 1.3;
/** m above the ground the eye comes to rest (never in or under it). */
const REST_HEIGHT = 0.34;
/** rad the view tips over sideways. */
const FALL_ROLL = 0.42;
/** Over the void (nothing below): it stays where it is and only tips a little. */
const VOID_ROLL = 0.14;
/** rad it looks down as it falls, and how far from level the view ends up. */
const FALL_PITCH = 0.2;
const PITCH_DOWN = 0.5;
const PITCH_UP = 0.1;
/** s for the speed of the run to fade out, and the m it carries the body at most. */
const SKID_TAU = 0.14;
const SKID_MAX = 1.1;
/** m it stays off a wall it skids toward. */
const WALL_GAP = 0.4;
/** m below the eye start of the ground probe's reach. */
const PROBE_RANGE = 60;

const DOWN: Readonly<Vec3> = { x: 0, y: -1, z: 0 };
const from: Vec3 = { x: 0, y: 0, z: 0 };
const along: Vec3 = { x: 0, y: 0, z: 0 };

/** Top of the first solid below (x, y, z), or null over the void. */
export function floorBelow(boxes: readonly Box[], x: number, y: number, z: number): number | null {
  from.x = x;
  from.y = y;
  from.z = z;
  if (!raycastLevel(from, DOWN, boxes, PROBE_RANGE)) return null;
  return y - rayHit.t;
}

/**
 * The view while dead (v3 M31 playtest: the floor glitched, the camera fell too far), all
 * render only. At the moment of death it looks for the real ground below: from there it
 * knows how far to sink and rests just above it, whatever height the eye had (a crouch, a
 * slide, in the air). The run's speed fades out over a short skid that stops at walls. The
 * view is taken from the aim at that moment and no longer follows the mouse.
 */
export class DeathCamera {
  /** While `active`: the camera's place and angles. */
  active = false;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Nothing below at the moment of death (a fall out of the map). */
  overVoid = false;
  private age = 0;
  private startY = 0;
  private endY = 0;
  private fallTime = FALL_TIME;
  private falling = false;
  private startX = 0;
  private startZ = 0;
  private skidX = 0;
  private skidZ = 0;
  private startPitch = 0;
  private endPitch = 0;
  private endRoll = 0;
  /** Tips to the left or the right, alternating (not always the same fall). */
  private side = 1;

  constructor(private readonly boxes: () => readonly Box[]) {}

  /**
   * Per frame. `feet`, `vel`: the body now; `eyeHeight`: the eye above the feet, `yaw`,
   * `aimPitch`: the view (all read at the moment of death).
   */
  update(
    dt: number,
    alive: boolean,
    feet: Readonly<Vec3>,
    vel: Readonly<Vec3>,
    eyeHeight: number,
    yaw: number,
    aimPitch: number,
  ): void {
    if (alive) {
      this.active = false;
      return;
    }
    if (!this.active) this.begin(feet, vel, eyeHeight, yaw, aimPitch);
    this.age += dt;
    const t = Math.min(1, this.age / this.fallTime);
    // Folding slows as it reaches the ground; a real fall speeds up until it lands.
    const sink = this.falling ? t * t : 1 - (1 - t) * (1 - t) * (1 - t);
    this.y = this.startY + (this.endY - this.startY) * sink;
    const lean = 1 - (1 - t) * (1 - t);
    this.roll = this.endRoll * lean;
    this.pitch = this.startPitch + (this.endPitch - this.startPitch) * lean;
    const skid = 1 - Math.exp(-this.age / SKID_TAU);
    this.x = this.startX + this.skidX * skid;
    this.z = this.startZ + this.skidZ * skid;
  }

  private begin(
    feet: Readonly<Vec3>,
    vel: Readonly<Vec3>,
    eyeHeight: number,
    yaw: number,
    aimPitch: number,
  ): void {
    this.active = true;
    this.age = 0;
    this.side = -this.side;
    this.yaw = yaw;
    this.startX = feet.x;
    this.startZ = feet.z;
    this.startY = feet.y + eyeHeight;
    this.startPitch = aimPitch;
    const level = Math.max(-PITCH_DOWN, Math.min(PITCH_UP, aimPitch));
    this.endPitch = Math.max(-PITCH_DOWN, level - FALL_PITCH);
    this.skid(vel);
    const floor = floorBelow(
      this.boxes(),
      feet.x + this.skidX,
      feet.y + eyeHeight,
      feet.z + this.skidZ,
    );
    this.overVoid = floor === null;
    if (floor === null) {
      // Out of the map: no sinking, no further fall. The screen fades instead.
      this.skidX = 0;
      this.skidZ = 0;
      this.endY = this.startY;
      this.endRoll = VOID_ROLL * this.side;
      this.fallTime = FALL_TIME;
      this.falling = false;
      return;
    }
    this.endY = Math.min(this.startY, floor + REST_HEIGHT);
    this.endRoll = FALL_ROLL * this.side;
    const height = this.startY - this.endY;
    this.falling = height > FOLD_HEIGHT;
    this.fallTime = this.falling
      ? Math.min(MAX_FALL, Math.sqrt((2 * height) / FALL_GRAVITY))
      : FALL_TIME;
  }

  /** How far the run's speed still carries the body, stopping short of a wall. */
  private skid(vel: Readonly<Vec3>): void {
    this.skidX = 0;
    this.skidZ = 0;
    const speed = Math.hypot(vel.x, vel.z);
    if (speed < 0.5) return;
    const want = Math.min(SKID_MAX, speed * SKID_TAU);
    along.x = vel.x / speed;
    along.y = 0;
    along.z = vel.z / speed;
    from.x = this.startX;
    from.y = this.startY;
    from.z = this.startZ;
    const hit = raycastLevel(from, along, this.boxes(), want + WALL_GAP);
    const room = hit ? Math.max(0, rayHit.t - WALL_GAP) : want;
    this.skidX = along.x * room;
    this.skidZ = along.z * room;
  }

  reset(): void {
    this.active = false;
    this.overVoid = false;
  }
}
