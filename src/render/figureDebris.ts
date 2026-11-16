import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import type { CrewTint } from './figureShader';
import type { FigureGeometry } from './figures';

/** Room for about three crew robots (47 pieces each) breaking at once. */
const MAX_PIECES = 144;
/** s a piece lives. */
const LIFE = 1.6;
/** s at the end of the life in which pieces shrink away. */
const SHRINK = 0.45;
const GRAVITY = 20;
const BOUNCE = 0.35;

interface Piece {
  age: number;
  pos: Vector3;
  vel: Vector3;
  axis: Vector3;
  spin: number;
  angle: number;
  size: Vector3;
  floor: number;
}

/**
 * A defeated figure breaks into its blocks, which fly apart, bounce on the floor and shrink
 * away (render only, M11). All pieces share one instanced mesh: one draw call.
 */
export class FigureDebris {
  private readonly mesh: InstancedMesh;
  private readonly pieces: Piece[] = [];
  private next = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly c = new Color();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), MAX_PIECES);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MAX_PIECES; i++) {
      this.mesh.setMatrixAt(i, this.hidden);
      this.mesh.setColorAt(i, this.c.set(0xffffff));
      this.pieces.push({
        age: LIFE,
        pos: new Vector3(),
        vel: new Vector3(),
        axis: new Vector3(1, 0, 0),
        spin: 0,
        angle: 0,
        size: new Vector3(),
        floor: 0,
      });
    }
    this.mesh.count = MAX_PIECES;
    scene.add(this.mesh);
  }

  /** Breaks a figure standing at `feet` facing `yaw` with velocity `vel`. */
  burst(
    figure: FigureGeometry,
    feet: Vector3,
    yaw: number,
    vel: { x: number; y: number; z: number },
    color: Color,
    /** Height of the ground the pieces land on. */
    floor: number,
    /** A crew robot's dye: painted pieces keep their paint, the garment takes the dye. */
    tint: CrewTint | null = null,
  ): void {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    for (const p of figure.pieces) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_PIECES;
      const piece = this.pieces[i] as Piece;
      const [lx, ly, lz] = p.center;
      // Local -> world (rotation about Y by yaw).
      const wx = lx * cos + lz * sin;
      const wz = -lx * sin + lz * cos;
      piece.age = 0;
      piece.pos.set(feet.x + wx, feet.y + ly, feet.z + wz);
      const out = 2.5 + Math.random() * 3;
      const len = Math.hypot(wx, wz) || 1;
      piece.vel.set(
        vel.x * 0.5 + (wx / len) * out + (Math.random() - 0.5) * 2,
        Math.max(0, vel.y * 0.3) + 3 + Math.random() * 4,
        vel.z * 0.5 + (wz / len) * out + (Math.random() - 0.5) * 2,
      );
      piece.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      piece.spin = (Math.random() - 0.5) * 16;
      piece.angle = 0;
      piece.size.set(...p.size);
      piece.floor = floor;
      if (p.paint === null) this.c.copy(color).multiplyScalar(p.shade);
      else this.c.setHex(p.paint);
      if (p.dye && tint) this.c.lerp(tint.color.value, tint.strength.value);
      this.mesh.setColorAt(i, this.c);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    let changed = false;
    for (let i = 0; i < MAX_PIECES; i++) {
      const p = this.pieces[i] as Piece;
      if (p.age >= LIFE) continue;
      changed = true;
      p.age += step;
      if (p.age >= LIFE) {
        this.mesh.setMatrixAt(i, this.hidden);
        continue;
      }
      p.vel.y -= GRAVITY * step;
      p.pos.addScaledVector(p.vel, step);
      const bottom = p.pos.y - p.size.y / 2;
      if (bottom < p.floor && p.vel.y < 0 && p.floor - bottom < 1.5) {
        p.pos.y = p.floor + p.size.y / 2;
        p.vel.y = -p.vel.y * BOUNCE;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
        p.spin *= 0.6;
      }
      p.angle += p.spin * step;
      const k = Math.min(1, (LIFE - p.age) / SHRINK);
      this.q.setFromAxisAngle(p.axis, p.angle);
      this.s.copy(p.size).multiplyScalar(k);
      this.m.compose(p.pos, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
