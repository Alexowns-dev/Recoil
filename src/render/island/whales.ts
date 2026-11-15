import {
  BoxGeometry,
  Color,
  ConeGeometry,
  Mesh,
  SphereGeometry,
  type BufferGeometry,
  type Scene,
} from 'three';
import type { GroundGrid } from '../../sim/types';
import type { ParticlePool } from '../particles';
import { merge, paint, propMaterial } from './shapes';

/** s between two whales, rolled between these. */
const GAP_MIN = 30;
const GAP_SPAN = 45;
/** s a whale is up (rise, blow, roll, dive); a breach is shorter. */
const SURFACE = 11;
const BREACH = 6;
/** m from the camera a whale comes up at, rolled between these. */
const NEAR = 110;
const FAR = 320;
const SPRAY = new Color(0xf2f6f8);

/**
 * A humpback, about 12 m: a long dark body with a pale belly, a small dorsal fin, long
 * pectoral fins and broad flukes. Origin at its middle; it swims toward -z.
 */
function whaleGeometry(): BufferGeometry {
  const back = 0x34414e;
  const belly = 0xa7b0b6;
  const body = new SphereGeometry(1, 20, 12).scale(1.35, 1.15, 6);
  const under = new SphereGeometry(1, 16, 10).scale(1.2, 0.8, 5.2).translate(0, -0.42, -0.3);
  const fin = new ConeGeometry(0.35, 0.8, 4).scale(0.4, 1, 1.4).translate(0, 1.25, 2.2);
  const flipper = (side: number): BufferGeometry =>
    new BoxGeometry(2.8, 0.12, 0.7)
      .rotateY(side * 0.5)
      .rotateZ(side * -0.35)
      .translate(side * 2.2, -0.45, -1.8);
  const fluke = (side: number): BufferGeometry =>
    new BoxGeometry(1.9, 0.12, 1.1).rotateY(side * -0.45).translate(side * 1.0, 0, 6.6);
  const stock = new SphereGeometry(1, 10, 8).scale(0.45, 0.4, 1.4).translate(0, 0, 5.6);
  return merge([
    paint(body, back),
    paint(under, belly),
    paint(fin, back),
    paint(flipper(1), belly),
    paint(flipper(-1), belly),
    paint(stock, back),
    paint(fluke(1), back),
    paint(fluke(-1), back),
  ]);
}

/**
 * Whales off the coast (island life, render only): now and then a humpback comes up in the
 * open sea somewhere the camera faces, blows a spout, rolls its back through the waves and
 * dives with its flukes up; now and then one leaps clear and crashes back. Calls and the
 * spout carry far (sounds placed by the caller).
 */
export class Whales {
  private readonly mesh: Mesh;
  private next = GAP_MIN * 0.5;
  private start = -1;
  private breach = false;
  private x = 0;
  private z = 0;
  private heading = 0;
  private blown = false;
  private splashed = false;
  onSong: ((x: number, y: number, z: number) => void) | null = null;
  onSpout: ((x: number, y: number, z: number) => void) | null = null;
  onSplash: ((x: number, y: number, z: number) => void) | null = null;

  constructor(
    scene: Scene,
    private readonly ground: GroundGrid,
    private readonly water: number,
    private readonly spray: ParticlePool,
  ) {
    this.mesh = new Mesh(whaleGeometry(), propMaterial(0.55, 0.05));
    this.mesh.rotation.order = 'YXZ';
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Open sea: no land within 40 m around (x, z). */
  private openSea(x: number, z: number): boolean {
    const g = this.ground;
    for (let a = 0; a < 8; a++) {
      for (const r of [0, 20, 40]) {
        const px = x + Math.cos(a * 0.785) * r;
        const pz = z + Math.sin(a * 0.785) * r;
        const cx = Math.floor((px + g.half) / g.cell);
        const cz = Math.floor((pz + g.half) / g.cell);
        const inside = cx >= 0 && cz >= 0 && cx < g.count && cz < g.count;
        if (inside && g.cells[cz * g.count + cx] !== 0) return false;
      }
    }
    return true;
  }

  /** `yaw`: where the camera looks (a whale comes up in front of it, if there is sea there). */
  update(now: number, camera: { x: number; z: number }, yaw: number): void {
    if (this.start < 0) {
      this.mesh.visible = false;
      if (now < this.next) return;
      for (let tries = 0; tries < 12; tries++) {
        const a = yaw + (Math.random() - 0.5) * 1.8;
        const d = NEAR + Math.random() * (FAR - NEAR);
        const x = camera.x - Math.sin(a) * d;
        const z = camera.z - Math.cos(a) * d;
        if (!this.openSea(x, z)) continue;
        this.x = x;
        this.z = z;
        this.heading = Math.random() * Math.PI * 2;
        this.start = now;
        this.breach = Math.random() < 0.2;
        this.blown = false;
        this.splashed = false;
        this.onSong?.(x, this.water, z);
        return;
      }
      this.next = now + 4;
      return;
    }
    const length = this.breach ? BREACH : SURFACE;
    const u = (now - this.start) / length;
    if (u >= 1) {
      this.start = -1;
      this.next = now + GAP_MIN + Math.random() * GAP_SPAN;
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    if (this.breach) this.leap(u);
    else this.swim(u, now);
  }

  /** Up, a blow at the top, the back rolling over, down tail last with the flukes up. */
  private swim(u: number, now: number): void {
    const w = this.water;
    const ahead = 2.2 * u * SURFACE;
    const x = this.x - Math.sin(this.heading) * ahead;
    const z = this.z - Math.cos(this.heading) * ahead;
    // Depth of its middle: up through the surface, along it, under again.
    const rise = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    const y = w - 2.4 + 2.15 * rise;
    // Nose up rising, level, nose down diving: the flukes come up at the end.
    const pitch = u < 0.35 ? 0.18 * (1 - u / 0.35) : -0.75 * Math.max(0, (u - 0.55) / 0.45);
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(pitch, this.heading, Math.sin(now * 0.6) * 0.05);
    if (!this.blown && u > 0.22) {
      this.blown = true;
      const hx = x - Math.sin(this.heading) * 3.5;
      const hz = z - Math.cos(this.heading) * 3.5;
      for (let i = 0; i < 26; i++) {
        this.spray.emit(
          hx,
          w + 0.6,
          hz,
          (Math.random() - 0.5) * 1.2,
          7 + Math.random() * 4,
          (Math.random() - 0.5) * 1.2,
          {
            life: 2.2 + Math.random(),
            size0: 0.6,
            size1: 2.8,
            color: SPRAY,
            alpha: 0.45,
            gravity: 4.5,
            drag: 1.4,
          },
        );
      }
      this.onSpout?.(hx, w + 2, hz);
    }
  }

  /** Straight up out of the sea, a half turn in the air, a crash and a ring of spray. */
  private leap(u: number): void {
    const w = this.water;
    const h = Math.sin(Math.min(1, u * 1.25) * Math.PI);
    this.mesh.position.set(this.x, w - 7 + 12 * h, this.z);
    this.mesh.rotation.set(1.2 - 1.9 * u, this.heading, u * 2.2);
    if (!this.splashed && u > 0.72) {
      this.splashed = true;
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        this.spray.emit(
          this.x,
          w + 0.3,
          this.z,
          Math.cos(a) * 6,
          5 + Math.random() * 6,
          Math.sin(a) * 6,
          {
            life: 1.8 + Math.random(),
            size0: 1,
            size1: 3.5,
            color: SPRAY,
            alpha: 0.5,
            gravity: 9,
            drag: 0.8,
          },
        );
      }
      this.onSplash?.(this.x, w, this.z);
    }
  }
}
