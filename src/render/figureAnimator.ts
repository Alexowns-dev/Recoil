import { Part, type Pose } from './figures';

/** m per full step cycle (two steps). */
const STRIDE = 1.9;
/** Speed at which the walk cycle and lean are full. */
const FULL_SPEED = 9;
const SWING = 0.7;
const LEAN = 0.16;
/** s: how fast the pose follows its target (keeps changes soft). */
const TAU = 0.07;

export interface AnimInput {
  velX: number;
  velZ: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  sliding: boolean;
  /** Figures that hold a weapon raise the right arm along their aim. */
  aims: boolean;
  /** s, for idle breathing. */
  time: number;
}

/**
 * Turns a figure's movement into a pose (render only, M11): walk cycle in step with the
 * speed, lean into the run, aim with head, torso and arm, jump and slide poses.
 */
export class FigureAnimator {
  private phase = 0;
  private readonly target = new Float32Array(7);

  update(dt: number, s: AnimInput, pose: Pose): void {
    const speed = Math.sqrt(s.velX * s.velX + s.velZ * s.velZ);
    const forward = -Math.sin(s.yaw) * s.velX - Math.cos(s.yaw) * s.velZ;
    const t = this.target;
    const breathe = Math.sin(s.time * 1.8) * 0.02;
    const aimArm = Math.PI / 2 + s.pitch * 0.85;

    if (s.sliding) {
      t[Part.torso] = -0.38 + s.pitch * 0.2;
      t[Part.head] = 0.3 + s.pitch * 0.5;
      t[Part.legL] = 0.6;
      t[Part.legR] = 0.6;
      t[Part.armL] = -0.6;
      t[Part.armR] = s.aims ? aimArm + 0.3 : -0.6;
    } else if (!s.onGround) {
      t[Part.torso] = 0.1 + s.pitch * 0.25;
      t[Part.head] = s.pitch * 0.6;
      t[Part.legL] = 0.65;
      t[Part.legR] = -0.2;
      t[Part.armL] = -0.9;
      t[Part.armR] = s.aims ? aimArm : 0.5;
    } else {
      const amount = Math.min(1, speed / FULL_SPEED);
      if (speed > 0.3) {
        const dir = forward >= -0.3 ? 1 : -1;
        this.phase = (this.phase + ((dir * speed * dt) / STRIDE) * 2 * Math.PI) % (2 * Math.PI);
      }
      const swing = Math.sin(this.phase) * SWING * amount;
      t[Part.torso] =
        Math.max(-1, Math.min(1, forward / FULL_SPEED)) * LEAN + breathe + s.pitch * 0.25;
      t[Part.head] = s.pitch * 0.6;
      t[Part.legL] = swing;
      t[Part.legR] = -swing;
      t[Part.armL] = -swing * 0.8;
      t[Part.armR] = s.aims ? aimArm : swing * 0.8;
    }
    t[Part.fixed] = 0;

    const k = 1 - Math.exp(-dt / TAU);
    for (let i = 0; i < pose.length; i++) {
      pose[i] = (pose[i] as number) + ((t[i] as number) - (pose[i] as number)) * k;
    }
  }

  /** Jumps straight to the target pose (respawn, first frame). */
  snap(pose: Pose): void {
    pose.set(this.target);
  }
}
