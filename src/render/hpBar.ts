import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Camera, type Scene } from 'three';
import type { Vec3 } from '../sim/types';

const WIDTH = 0.9;
const HEIGHT = 0.09;

/** Health bar floating above a figure, always facing the camera. */
export class HpBar {
  private readonly group = new Group();
  private readonly fill: Mesh;

  constructor(scene: Scene) {
    const bg = new Mesh(
      new PlaneGeometry(WIDTH + 0.04, HEIGHT + 0.04),
      new MeshBasicMaterial({ color: 0x10141a, transparent: true, opacity: 0.7 }),
    );
    const fillGeometry = new PlaneGeometry(WIDTH, HEIGHT);
    fillGeometry.translate(WIDTH / 2, 0, 0); // scale from the left edge
    this.fill = new Mesh(fillGeometry, new MeshBasicMaterial({ color: 0x5dff8f }));
    this.fill.position.set(-WIDTH / 2, 0, 0.001);
    this.group.add(bg, this.fill);
    this.group.visible = false;
    scene.add(this.group);
  }

  update(
    visible: boolean,
    feet: Readonly<Vec3>,
    top: number,
    hp: number,
    maxHp: number,
    camera: Camera,
  ): void {
    this.group.visible = visible;
    if (!visible) return;
    this.group.position.set(feet.x, feet.y + top + 0.35, feet.z);
    this.group.quaternion.copy(camera.quaternion);
    const k = Math.max(0, Math.min(1, hp / maxHp));
    this.fill.scale.x = Math.max(0.001, k);
    (this.fill.material as MeshBasicMaterial).color.setHex(
      k > 0.5 ? 0x5dff8f : k > 0.25 ? 0xffc933 : 0xff5a36,
    );
  }
}
