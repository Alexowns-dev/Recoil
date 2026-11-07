import { Vector3, type Group } from 'three';

/** View-space motion relative to the accepted knife stance. Times are visual seconds. */
type Keyframe = readonly [number, number, number, number, number, number, number, number, number];
const DRAW: readonly Keyframe[] = [
  [0, 0.06, -0.18, 0.06, -0.35, 0, -0.25, 0, 0],
  [0.15, 0.03, 0.09, -0.03, 0.15, -0.12, 0.15, 0, 0.15],
  [0.28, 0.015, 0.16, -0.04, 0.12, -0.55, -0.4, Math.PI * 0.5, 1],
  [0.42, 0.01, 0.15, -0.04, 0.15, -0.35, -0.3, Math.PI * 1.5, 1],
  [0.54, 0, 0.08, -0.015, 0.05, 0, 0, Math.PI * 2, 0.15],
  [0.72, 0, 0, 0, 0, 0, 0, Math.PI * 2, 0],
];
const SLASH: readonly Keyframe[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.06, 0.025, 0.025, 0.01, 0, -0.1, -0.1, 0, 0],
  [0.17, -0.1, 0.035, -0.2, 0.08, -0.25, 0.45, 0, 0],
  [0.23, -0.18, -0.015, -0.16, -0.05, -0.15, 0.35, 0, 0],
  [0.38, 0, 0, 0, 0, 0, 0, 0, 0],
];
const STAB: readonly Keyframe[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.07, 0.025, 0.01, 0.035, 0, -0.12, 0.08, 0, 0],
  [0.16, -0.2, 0.105, -0.31, -0.5, -1.7, 0.1, 0, 0],
  [0.22, -0.17, 0.085, -0.25, -0.4, -1.45, 0.08, 0, 0],
  [0.38, 0, 0, 0, 0, 0, 0, 0, 0],
];
const AXES = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'flip', 'open'] as const;
type Pose = Record<(typeof AXES)[number], number>;
const pose = (): Pose => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, flip: 0, open: 0 });
const smooth = (t: number): number => t * t * (3 - 2 * t);
const UP = new Vector3(0, 1, 0);
const ELBOW = new Vector3(0.34, -0.32, 0.4);

/** The wrist drives the hand; a straight sleeve connects its cuff to a fixed elbow. */
export class KnifeMotion {
  private age = Infinity;
  private keys = DRAW;
  private readonly current = pose();
  private readonly from = pose();
  private readonly cuffPosition = new Vector3();
  private readonly armDirection = new Vector3();

  draw(): void {
    for (const axis of AXES) this.current[axis] = 0;
    this.start(DRAW);
  }

  strike(secondary: boolean): void {
    this.start(secondary ? STAB : SLASH);
  }

  private start(keys: readonly Keyframe[]): void {
    for (const axis of AXES) this.from[axis] = this.current[axis];
    // Interrupting a flip catches the knife by the shortest turn, without a full extra spin.
    this.from.flip -= Math.round(this.from.flip / (2 * Math.PI)) * 2 * Math.PI;
    this.keys = keys;
    this.age = 0;
  }

  update(
    dt: number,
    wrist: Group,
    flip: Group,
    fingers: Group,
    cuff?: Group,
    forearm?: Group,
  ): void {
    this.age += dt;
    let a = this.keys[0] as Keyframe;
    let b = a;
    for (const key of this.keys) {
      b = key;
      if (key[0] >= this.age) break;
      a = key;
    }
    const k = smooth(b[0] > a[0] ? Math.max(0, Math.min(1, (this.age - a[0]) / (b[0] - a[0]))) : 1);
    const blend = smooth(Math.min(1, this.age / 0.06));
    for (let i = 0; i < AXES.length; i++) {
      const axis = AXES[i] as (typeof AXES)[number];
      const target = (a[i + 1] as number) + ((b[i + 1] as number) - (a[i + 1] as number)) * k;
      this.current[axis] = this.from[axis] + (target - this.from[axis]) * blend;
    }
    const p = this.current;
    wrist.position.set(p.x, p.y, p.z);
    wrist.rotation.set(p.pitch, p.yaw, p.roll);
    flip.rotation.x = p.flip;
    flip.position.set(-p.open * 0.025, p.open * 0.025, -p.open * 0.025);
    fingers.position.set(-p.open * 0.009, -p.open * 0.012, p.open * 0.008);
    fingers.rotation.z = p.open * 0.95;
    if (cuff && forearm?.parent) {
      cuff.getWorldPosition(this.cuffPosition);
      forearm.parent.worldToLocal(this.cuffPosition);
      this.armDirection.subVectors(this.cuffPosition, ELBOW);
      const length = this.armDirection.length();
      forearm.position.copy(ELBOW).add(this.cuffPosition).multiplyScalar(0.5);
      forearm.scale.set(1, length, 1);
      forearm.quaternion.setFromUnitVectors(UP, this.armDirection.normalize());
    }
  }
}
