import { Color, Group, Mesh, MeshStandardMaterial, SphereGeometry, type Scene } from 'three';
import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import type { EmitOptions, ParticlePool } from '../particles';
import { merge, paint, propMaterial } from './shapes';

const YELLOW = 0xf2cc3a;
const SPLASH: EmitOptions = {
  life: 1.1,
  size0: 0.5,
  size1: 1.6,
  color: new Color(0xe8f2f4),
  alpha: 0.4,
  gravity: 7,
  drag: 1,
};
const SPARKLE: EmitOptions = {
  life: 1.1,
  size0: 0.11,
  size1: 0.02,
  color: new Color(0xffd86a),
  alpha: 1,
  gravity: -0.4,
  drag: 0.8,
};

/**
 * Mirror Lake's very big duck (island life; before, plain scenery): a rubber duck about
 * 10 m long, bobbing on the lake. Each hit makes it wobble, squash and turn a little; when
 * it lays its egg (`RoyaleSecrets.eggAt`) a golden egg sits on its back until someone opens
 * it. Its hidden boxes (stand on its back) stay part of the island.
 */
export class Duck {
  private readonly body = new Group();
  private readonly egg: Mesh;
  private hitAt = -1e9;
  private hits = 0;
  private turn = 0;

  constructor(
    scene: Scene,
    private readonly spray: ParticlePool,
    private readonly glow: ParticlePool,
  ) {
    const d = ISLAND_SECRETS.duck;
    // Built around its middle at the water line (the old scenery's boxes as ellipsoids).
    const bx = d.body.x;
    const bz = d.body.z;
    const shape = merge([
      // The back's top at 3.6 m: where its hidden box lets you stand.
      paint(new SphereGeometry(1, 28, 18).scale(5.1, 2.4, 5).translate(0, 1.2, 0), YELLOW),
      paint(new SphereGeometry(1, 10, 8).scale(1.6, 1.1, 2.4).translate(-4.4, 2.6, 0), YELLOW),
      paint(
        new SphereGeometry(1, 24, 16).scale(2.55, 2.45, 2.55).translate(d.head.x - bx, 5.0, 0),
        YELLOW,
      ),
      paint(
        new SphereGeometry(1, 16, 10)
          .scale(1.25, 0.42, 1.1)
          .translate(d.head.x - bx + 2.55, 4.55, 0),
        0xe07a2c,
      ),
      paint(new SphereGeometry(0.26, 10, 8).translate(d.head.x - bx + 1.55, 5.75, -1.55), 0x1c1c1e),
      paint(new SphereGeometry(0.26, 10, 8).translate(d.head.x - bx + 1.55, 5.75, 1.55), 0x1c1c1e),
      paint(new SphereGeometry(0.09, 6, 4).translate(d.head.x - bx + 1.72, 5.86, -1.66), 0xffffff),
      paint(new SphereGeometry(0.09, 6, 4).translate(d.head.x - bx + 1.72, 5.86, 1.66), 0xffffff),
    ]);
    // Its belly just in the lake (the water line is at -1.3 m).
    const mesh = new Mesh(shape, propMaterial(0.42, 0.02));
    this.body.add(mesh);
    this.body.position.set(bx, 0, bz);
    this.egg = new Mesh(
      merge([
        paint(
          new SphereGeometry(1, 20, 14).scale(0.34, 0.44, 0.34).translate(0, 0.42, 0),
          0xffffff,
        ),
      ]),
      // Polished gold with a little glow of its own: it must read as gold in any light.
      new MeshStandardMaterial({
        color: 0xffd36a,
        metalness: 0.8,
        roughness: 0.28,
        emissive: 0x6a4500,
        vertexColors: true,
      }),
    );
    this.egg.position.set(d.egg.x, d.egg.y, d.egg.z);
    this.egg.visible = false;
    scene.add(this.body, this.egg);
  }

  /** `hits`: the sim's count of hits; `egg`: the egg lies there (laid, not opened). */
  update(now: number, dt: number, hits: number, egg: boolean): void {
    if (hits !== this.hits) {
      if (hits > this.hits) {
        this.hitAt = now;
        this.turn += 0.22 * (hits % 2 ? 1 : -1);
        const d = ISLAND_SECRETS.duck.body;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.spray.emit(
            d.x + Math.cos(a) * 5,
            -1.2,
            d.z + Math.sin(a) * 5,
            Math.cos(a) * 2,
            2.5,
            Math.sin(a) * 2,
            SPLASH,
          );
        }
      }
      this.hits = hits;
    }
    const t = now - this.hitAt;
    const wobble = t < 3 ? Math.exp(-t * 1.6) * Math.sin(t * 9) : 0;
    this.turn *= 0.995;
    this.body.position.y = Math.sin(now * 0.8) * 0.12 - Math.max(0, wobble) * 0.25;
    this.body.rotation.set(
      Math.sin(now * 0.55) * 0.025 + wobble * 0.12,
      Math.sin(now * 0.3) * 0.04 + this.turn,
      wobble * 0.08,
    );
    this.body.scale.set(1 + wobble * 0.05, 1 - wobble * 0.07, 1 + wobble * 0.05);
    this.egg.visible = egg;
    if (egg) {
      this.egg.rotation.y = now * 0.8;
      // Nestled into the back (its surface there is a little under the stand-on height).
      this.egg.position.y = ISLAND_SECRETS.duck.egg.y - 0.1 + this.body.position.y;
      if (Math.random() < dt * 5) {
        const e = ISLAND_SECRETS.duck.egg;
        this.glow.emit(
          e.x + (Math.random() - 0.5) * 0.8,
          e.y + 0.3 + Math.random() * 0.6,
          e.z + (Math.random() - 0.5) * 0.8,
          0,
          0.3,
          0,
          SPARKLE,
        );
      }
    }
  }
}
