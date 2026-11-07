import { Euler, Quaternion, type Group } from 'three';
import type { KnifeFingers } from './knifeFingers';
import type { KnifeSleeve } from './knifeSleeve';

/** View-space motion relative to the accepted knife stance. Times are visual seconds. */
type Keyframe = readonly [
  time: number,
  x: number,
  y: number,
  z: number,
  pitch: number,
  yaw: number,
  roll: number,
  gripRoll: number,
  fingerOpen: number,
];
interface Motion {
  frames: readonly Keyframe[];
  rotations: readonly Quaternion[];
}
const motion = (frames: readonly Keyframe[]): Motion => ({
  frames,
  rotations: frames.map((f) => new Quaternion().setFromEuler(new Euler(f[4], f[5], f[6]))),
});
const DRAW = motion([
  [0, 0.04, -0.19, 0.03, -0.3, 0, -0.2, 0, 0],
  [0.12, 0.04, -0.02, 0, 0.25, -0.1, -0.15, 0, 0],
  [0.22, 0.04, 0.085, -0.02, 0.35, -0.3, -0.4, 1.8, 0.8],
  [0.3, 0.04, 0.15, -0.045, 0.45, -0.55, -0.7, 3, 1],
  [0.4, 0.035, 0.16, -0.045, 0.4, -0.45, -0.65, 4.7, 1],
  [0.49, 0.02, 0.14, -0.03, 0.32, -0.3, -0.5, 5.65, 0.7],
  [0.57, 0.005, 0.1, -0.01, 0.2, -0.1, -0.22, Math.PI * 2, 0.35],
  [0.66, -0.01, 0.025, 0, 0.07, 0, -0.05, Math.PI * 2, 0],
  [0.78, 0.005, -0.02, 0.005, -0.03, 0.02, 0.02, Math.PI * 2, 0],
  [0.9, 0, 0, 0, 0, 0, 0, Math.PI * 2, 0],
]);
const SLASH = motion([
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.045, 0.02, 0.015, 0.015, 0.2, -0.2, -0.12, 0, 0],
  [0.11, -0.1, 0.08, -0.18, -0.9, -0.3, -2.65, 0, 0],
  [0.2, -0.38, 0.02, -0.13, -0.8, -0.2, -2.45, 0, 0],
  [0.28, -0.34, -0.2, 0.02, -0.4, -1.2, 0.3, 0, 0],
  [0.43, 0.03, -0.13, 0, 0.2, 0.2, 0, 0, 0],
  [0.55, 0, 0, 0, 0, 0, 0, 0, 0],
]);
const STAB = motion([
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.035, 0, 0.015, 0.025, 0.05, -0.25, -0.05, 0, 0],
  [0.105, -0.19, 0.075, -0.25, 0.3, -0.3, 2.45, 0, 0],
  [0.17, -0.34, 0.105, -0.22, -1.5, -2.4, 1.95, 0, 0],
  [0.24, -0.43, 0.06, -0.08, -1.5, -2.4, 1.95, 0, 0],
  [0.34, -0.36, -0.23, 0.03, -0.1, -0.9, 0.1, 0, 0],
  [0.5, -0.04, -0.15, 0, 0.1, -0.1, -0.1, 0, 0],
  [0.66, 0, 0, 0, 0, 0, 0, 0, 0],
]);
const AXES = ['x', 'y', 'z', 'flip', 'open'] as const;
const SLOTS = [1, 2, 3, 7, 8] as const;
type Pose = Record<(typeof AXES)[number], number>;
const pose = (): Pose => ({ x: 0, y: 0, z: 0, flip: 0, open: 0 });
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Authored hand paths, a rolling grip, and one sleeve surface through the wrist. */
export class KnifeMotion {
  private age = Infinity;
  private keys = DRAW;
  private readonly current = pose();
  private readonly from = pose();
  private readonly rotation = new Quaternion();
  private readonly fromRotation = new Quaternion();
  private readonly sampledRotation = new Quaternion();

  draw(): void {
    for (let i = 0; i < AXES.length; i++)
      this.current[AXES[i] as (typeof AXES)[number]] = DRAW.frames[0]?.[SLOTS[i] as number] ?? 0;
    this.rotation.copy(DRAW.rotations[0] as Quaternion);
    this.start(DRAW);
  }

  strike(secondary: boolean): void {
    this.start(secondary ? STAB : SLASH);
  }

  private start(keys: Motion): void {
    for (const axis of AXES) this.from[axis] = this.current[axis];
    // Interrupting a flip catches the knife by the shortest turn, without a full extra spin.
    this.from.flip -= Math.round(this.from.flip / (2 * Math.PI)) * 2 * Math.PI;
    this.keys = keys;
    this.fromRotation.copy(this.rotation);
    this.age = 0;
  }

  update(dt: number, wrist: Group, flip: Group, fingers: KnifeFingers, sleeve?: KnifeSleeve): void {
    this.age += dt;
    const frames = this.keys.frames;
    let index = 0;
    while (index < frames.length - 2 && this.age > (frames[index + 1] as Keyframe)[0]) index++;
    const a = frames[index] as Keyframe;
    const b = frames[index + 1] as Keyframe;
    const prev = frames[Math.max(0, index - 1)] as Keyframe;
    const next = frames[Math.min(frames.length - 1, index + 2)] as Keyframe;
    const span = b[0] - a[0];
    const k = Math.max(0, Math.min(1, (this.age - a[0]) / span));
    const blend = smooth(Math.min(1, this.age / 0.06));
    for (let i = 0; i < AXES.length; i++) {
      const axis = AXES[i] as (typeof AXES)[number];
      const slot = SLOTS[i] as number;
      const av = a[slot] as number;
      const bv = b[slot] as number;
      const m0 = index === 0 ? 0 : ((bv - (prev[slot] as number)) / (b[0] - prev[0])) * span;
      const m1 =
        index + 2 === frames.length ? 0 : (((next[slot] as number) - av) / (next[0] - a[0])) * span;
      const target =
        (2 * k ** 3 - 3 * k * k + 1) * av +
        (k ** 3 - 2 * k * k + k) * m0 +
        (-2 * k ** 3 + 3 * k * k) * bv +
        (k ** 3 - k * k) * m1;
      this.current[axis] = this.from[axis] + (target - this.from[axis]) * blend;
    }
    const p = this.current;
    wrist.position.set(p.x, p.y, p.z);
    this.sampledRotation.slerpQuaternions(
      this.keys.rotations[index] as Quaternion,
      this.keys.rotations[index + 1] as Quaternion,
      smooth(k),
    );
    this.rotation.slerpQuaternions(this.fromRotation, this.sampledRotation, blend);
    wrist.quaternion.copy(this.rotation);
    flip.rotation.set(
      p.flip,
      Math.sin(p.flip) * p.open * 0.18 - 0.9 * Math.sin(p.flip / 2) ** 2,
      -Math.sin(p.flip) * p.open * 0.15,
    );
    fingers.setOpen(p.open);
    sleeve?.update();
  }
}
