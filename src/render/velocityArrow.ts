import { ArrowHelper, Vector3, type Scene } from 'three';
import type { Vec3 } from '../sim/types';

/** Meters of arrow per m/s of speed. */
const SCALE = 0.25;
const MAX_LENGTH = 8;

/** Debug arrow at the player's feet showing the full 3D velocity vector. */
export class VelocityArrow {
  private readonly arrow = new ArrowHelper(
    new Vector3(0, 0, -1),
    new Vector3(),
    1,
    0xff3d7f,
    0.3,
    0.15,
  );
  private readonly dir = new Vector3();

  constructor(scene: Scene) {
    this.arrow.visible = false;
    this.arrow.renderOrder = 10;
    scene.add(this.arrow);
  }

  update(visible: boolean, feet: Readonly<Vec3>, vel: Readonly<Vec3>): void {
    const speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
    this.arrow.visible = visible && speed > 0.05;
    if (!this.arrow.visible) return;
    this.arrow.position.set(feet.x, feet.y + 0.05, feet.z);
    this.dir.set(vel.x / speed, vel.y / speed, vel.z / speed);
    this.arrow.setDirection(this.dir);
    this.arrow.setLength(Math.min(speed * SCALE, MAX_LENGTH), 0.3, 0.15);
  }
}
