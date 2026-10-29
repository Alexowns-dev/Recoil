import {
  AdditiveBlending,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Camera,
  type Scene,
} from 'three';
import type { Vec3 } from '../sim/types';
import { activeStyle } from './style';

/** s a hit target takes to burst (grow and fade). */
const POP_TIME = 0.2;

function disc(radius: number, gold: number, red: number): Group {
  const g = new Group();
  const add = (mesh: Mesh, z: number): void => {
    mesh.position.z = z;
    g.add(mesh);
  };
  add(new Mesh(new CircleGeometry(1, 40), new MeshBasicMaterial({ color: 0xf6ecdc })), 0);
  add(new Mesh(new RingGeometry(0.55, 0.78, 40), new MeshBasicMaterial({ color: red })), 0.01);
  add(new Mesh(new CircleGeometry(0.36, 32), new MeshBasicMaterial({ color: gold })), 0.02);
  // A soft halo so targets read against the bright sky.
  add(
    new Mesh(
      new RingGeometry(1, 1.35, 40),
      new MeshBasicMaterial({
        color: gold,
        transparent: true,
        opacity: 0.35,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    ),
    -0.01,
  );
  g.scale.setScalar(radius);
  return g;
}

/**
 * The aim-training target (M13): a disc with a gold center that always faces the player,
 * and a copy that bursts where the last target was hit. A few meshes, no textures.
 */
export class TargetView {
  private readonly target: Group;
  private readonly pop: Group;
  private popAge = Infinity;
  private popScale = 1;

  constructor(scene: Scene, radius: number) {
    const style = activeStyle();
    const gold = style.weapon.core;
    const red = style.opponent;
    this.target = disc(radius, gold, red);
    this.pop = disc(radius, gold, red);
    this.pop.visible = false;
    this.popScale = radius;
    for (const child of this.pop.children) {
      const m = (child as Mesh).material as MeshBasicMaterial;
      m.transparent = true;
      m.depthWrite = false;
    }
    scene.add(this.target, this.pop);
  }

  burst(at: Readonly<Vec3>): void {
    this.pop.position.set(at.x, at.y, at.z);
    this.pop.quaternion.copy(this.target.quaternion);
    this.popAge = 0;
  }

  update(dt: number, camera: Camera, at: Readonly<Vec3>, visible: boolean): void {
    this.target.visible = visible;
    this.target.position.set(at.x, at.y, at.z);
    this.target.lookAt(camera.position);
    this.popAge += dt;
    const t = this.popAge / POP_TIME;
    this.pop.visible = t < 1;
    if (this.pop.visible) {
      this.pop.scale.setScalar(this.popScale * (1 + t * 1.2));
      for (const child of this.pop.children) {
        ((child as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    }
  }
}
