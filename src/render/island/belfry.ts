import {
  BoxGeometry,
  ConeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
  type Scene,
} from 'three';
import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import { merge, paint, propMaterial } from './shapes';

/** m: the bell tower's roof, the yoke the bell hangs from (the bell's middle is in secrets.ts). */
const ROOF = 13.6;
const YOKE = 16.75;
/** s for a ring to die down; radians of the first swing. */
const SETTLE = 2.4;
const SWING = 0.55;

/** A bronze bell's outline (radius, height) from the lip up to the crown, 1.1 m tall. */
function bellShape(): Vector2[] {
  return [
    [0.0, 0.0],
    [0.62, 0.0],
    [0.6, 0.08],
    [0.5, 0.2],
    [0.42, 0.42],
    [0.38, 0.7],
    [0.36, 0.9],
    [0.3, 1.02],
    [0.16, 1.08],
    [0.0, 1.1],
  ].map(([r, y]) => new Vector2(r, y));
}

/**
 * Ember Chapel's belfry (island life, render only): four wooden posts and a slate pyramid
 * roof on the bell tower, a bronze bell on a yoke that swings and settles each time it is
 * rung (the sim counts the rings, `RoyaleSecrets.bellAt`).
 */
export class Belfry {
  private readonly pivot = new Group();
  private ringAt = -1e9;
  private side = 1;

  constructor(scene: Scene) {
    const { x, z } = ISLAND_SECRETS.bell;
    const wood = 0x6b4a32;
    const parts = [];
    for (const [px, pz] of [
      [-1.25, -1.25],
      [1.25, -1.25],
      [-1.25, 1.25],
      [1.25, 1.25],
    ] as const) {
      parts.push(paint(new BoxGeometry(0.24, 3.5, 0.24).translate(px, ROOF + 1.75, pz), wood));
    }
    for (const s of [-1.25, 1.25]) {
      parts.push(paint(new BoxGeometry(2.74, 0.22, 0.22).translate(0, ROOF + 3.4, s), wood));
      parts.push(paint(new BoxGeometry(0.22, 0.22, 2.74).translate(s, ROOF + 3.4, 0), wood));
    }
    parts.push(paint(new BoxGeometry(2.6, 0.2, 0.2).translate(0, YOKE + 0.12, 0), 0x4e3524));
    parts.push(
      paint(
        new ConeGeometry(2.25, 1.5, 4, 1).rotateY(Math.PI / 4).translate(0, ROOF + 3.5 + 0.75, 0),
        0x4a4a52,
      ),
    );
    const frame = new Mesh(merge(parts), propMaterial(0.8));
    frame.position.set(x, 0, z);
    const bronze = new MeshStandardMaterial({ color: 0xa8834f, metalness: 0.85, roughness: 0.34 });
    const bell = new Mesh(
      merge([
        paint(new LatheGeometry(bellShape(), 24).translate(0, -1.2, 0), 0xffffff),
        paint(new SphereGeometry(0.12, 10, 8).translate(0, -1.12, 0), 0x8a8a8a),
        paint(new BoxGeometry(0.16, 0.12, 0.16).translate(0, -0.06, 0), 0x6a6a6a),
      ]),
      bronze,
    );
    bronze.vertexColors = true;
    this.pivot.position.set(x, YOKE, z);
    this.pivot.add(bell);
    scene.add(frame, this.pivot);
  }

  update(now: number, rungAt: number): void {
    if (rungAt !== this.ringAt) {
      if (now - rungAt < 0.5) this.side = -this.side;
      this.ringAt = rungAt;
    }
    const t = now - this.ringAt;
    const a = t < SETTLE * 3 ? SWING * Math.exp(-t / SETTLE) * Math.sin(t * 4.2) * this.side : 0;
    this.pivot.rotation.x = a;
  }
}
