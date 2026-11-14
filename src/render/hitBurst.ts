import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import type { Vec3 } from '../sim/types';

const MAX_SPARKS = 96;
const LIFE = 0.45;
const SIZE = 0.07;
const GRAVITY = 12;
const BODY = new Color(0xffd23d);
const HEAD = new Color(0xff5a36);
/** Battle Royale: sparks off a shield are blue. */
const SHIELD = new Color(0x62c6ff);

/**
 * Spark burst at a hit point (render-only, so Math.random is fine here). One
 * InstancedMesh for all sparks: one draw call, no allocations per frame.
 */
export class HitBurst {
  private readonly mesh: InstancedMesh;
  private readonly pos = new Float32Array(MAX_SPARKS * 3);
  private readonly vel = new Float32Array(MAX_SPARKS * 3);
  private readonly age = new Float32Array(MAX_SPARKS).fill(Infinity);
  private next = 0;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(
      new BoxGeometry(SIZE, SIZE, SIZE),
      new MeshBasicMaterial(),
      MAX_SPARKS,
    );
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, BODY);
    }
    scene.add(this.mesh);
  }

  /** Sparks fly back against the shot direction `dir` (unit) and outwards. */
  spawn(point: Readonly<Vec3>, dir: Readonly<Vec3>, head: boolean, shield = false): void {
    const color = shield ? SHIELD : head ? HEAD : BODY;
    const count = head ? 18 : 10;
    const speed = head ? 6 : 4.5;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (i + 1) % MAX_SPARKS;
      const o = i * 3;
      this.pos[o] = point.x;
      this.pos[o + 1] = point.y;
      this.pos[o + 2] = point.z;
      this.vel[o] = -dir.x * 2 + (Math.random() - 0.5) * speed;
      this.vel[o + 1] = -dir.y * 2 + Math.random() * speed * 0.6 + 1.5;
      this.vel[o + 2] = -dir.z * 2 + (Math.random() - 0.5) * speed;
      this.age[i] = 0;
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < MAX_SPARKS; i++) {
      const age = (this.age[i] as number) + dt;
      this.age[i] = age;
      const life = 1 - age / LIFE;
      const o = i * 3;
      if (life > 0) {
        this.vel[o + 1] = (this.vel[o + 1] as number) - GRAVITY * dt;
        this.pos[o] = (this.pos[o] as number) + (this.vel[o] as number) * dt;
        this.pos[o + 1] = (this.pos[o + 1] as number) + (this.vel[o + 1] as number) * dt;
        this.pos[o + 2] = (this.pos[o + 2] as number) + (this.vel[o + 2] as number) * dt;
      }
      const s = life > 0 ? life : 0;
      this.position.set(
        this.pos[o] as number,
        this.pos[o + 1] as number,
        this.pos[o + 2] as number,
      );
      this.scale.set(s, s, s);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.rotation, this.scale));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
