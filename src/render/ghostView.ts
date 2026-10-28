import { BoxGeometry, Mesh, MeshBasicMaterial, type Scene } from 'three';
import type { BodyConfig } from '../sim/config';
import type { Vec3 } from '../sim/types';

/** The best run's ghost: a translucent body that never writes depth. */
export class GhostView {
  private readonly mesh: Mesh;

  constructor(scene: Scene, body: BodyConfig) {
    const geometry = new BoxGeometry(body.width, body.height, body.width);
    geometry.translate(0, body.height / 2, 0); // origin at the feet
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({
        color: 0x8fdcff,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(visible: boolean, feet: Readonly<Vec3>): void {
    this.mesh.visible = visible;
    if (visible) this.mesh.position.set(feet.x, feet.y, feet.z);
  }
}
