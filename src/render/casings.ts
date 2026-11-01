import { CylinderGeometry, Mesh, MeshStandardMaterial, Vector3, type Scene } from 'three';

const POOL = 8;
const LIFE = 0.7;
/** View-space gravity (m/s²): casings drop out of the picture fast. */
const GRAVITY = 7;

interface Casing {
  mesh: Mesh;
  vel: Vector3;
  spin: Vector3;
  age: number;
}

/**
 * Spent casings flying out of the first-person gun (v2 M23): brass cylinders thrown up
 * and to the right from the ejection port, spinning, gone in under a second. A small pool
 * in the weapon's own scene (view space), so they never touch the world.
 */
export class Casings {
  private readonly casings: Casing[] = [];
  private next = 0;

  constructor(scene: Scene, scale: number) {
    const geometry = new CylinderGeometry(0.006 * scale, 0.006 * scale, 0.02 * scale, 8);
    const brass = new MeshStandardMaterial({ color: 0xd4a84f, metalness: 0.9, roughness: 0.3 });
    for (let i = 0; i < POOL; i++) {
      const mesh = new Mesh(geometry, brass);
      mesh.visible = false;
      scene.add(mesh);
      this.casings.push({ mesh, vel: new Vector3(), spin: new Vector3(), age: LIFE });
    }
  }

  /** Throws one casing from `at` (view space); `power` scales the throw (sniper: more). */
  eject(at: Vector3, power = 1): void {
    const c = this.casings[this.next] as Casing;
    this.next = (this.next + 1) % POOL;
    c.mesh.position.copy(at);
    c.mesh.rotation.set(Math.random() * 3, 0, Math.PI / 2);
    c.vel.set(0.9 + Math.random() * 0.5, 0.8 + Math.random() * 0.5, 0.15 + Math.random() * 0.2);
    c.vel.multiplyScalar(power);
    c.spin.set(14 + Math.random() * 10, 6 * (Math.random() - 0.5), 18 + Math.random() * 10);
    c.age = 0;
    c.mesh.visible = true;
  }

  /** Shows or hides the whole pool (only for compiling shaders up front). */
  setVisible(on: boolean): void {
    for (const c of this.casings) c.mesh.visible = on;
  }

  update(dt: number): void {
    for (const c of this.casings) {
      if (c.age >= LIFE) continue;
      c.age += dt;
      c.vel.y -= GRAVITY * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      c.mesh.rotation.z += c.spin.z * dt;
      if (c.age >= LIFE) c.mesh.visible = false;
    }
  }
}
