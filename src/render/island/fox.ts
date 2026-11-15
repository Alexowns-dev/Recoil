import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import type { EmitOptions, ParticlePool } from '../particles';
import { merge, paint, propMaterial } from './shapes';

/** Paw prints kept at once; m between two; s a print glows before it is gone. */
const PRINTS = 360;
const STEP = 0.42;
const PRINT_LIFE = 120;
const PRINT_COLOR = new Color(0xffc45a);
/** How bright a fresh print glows (added light, so it shows on light paving too). */
const PRINT_GLOW = 1.1;
const DIRT: EmitOptions = {
  life: 0.9,
  size0: 0.16,
  size1: 0.3,
  color: new Color(0x6a5238),
  alpha: 0.7,
  gravity: 9,
  drag: 0.6,
};

/**
 * A red fox, about 1 m nose to tail: orange body, white chest and tail tip, dark legs,
 * pointed ears. Origin between its feet; it looks down -z. Its legs are the vertices under
 * 0.24 m (the shader swings them), its tail those behind 0.3 m (it sways).
 */
function foxGeometry(): BufferGeometry {
  const fur = 0xd2662a;
  const dark = 0x2b2420;
  const white = 0xf2ece2;
  const parts: BufferGeometry[] = [
    paint(new SphereGeometry(1, 14, 10).scale(0.15, 0.14, 0.34).translate(0, 0.36, 0), fur),
    paint(new SphereGeometry(1, 10, 8).scale(0.1, 0.1, 0.12).translate(0, 0.33, -0.22), white),
    paint(new SphereGeometry(1, 12, 10).scale(0.12, 0.11, 0.13).translate(0, 0.5, -0.34), fur),
    paint(new ConeGeometry(0.06, 0.16, 6).rotateX(-Math.PI / 2).translate(0, 0.47, -0.5), fur),
    paint(new SphereGeometry(0.025, 6, 4).translate(0, 0.47, -0.58), dark),
    paint(new ConeGeometry(0.045, 0.12, 4).translate(-0.06, 0.64, -0.33), fur),
    paint(new ConeGeometry(0.045, 0.12, 4).translate(0.06, 0.64, -0.33), fur),
    paint(new ConeGeometry(0.02, 0.04, 4).translate(-0.06, 0.69, -0.33), dark),
    paint(new ConeGeometry(0.02, 0.04, 4).translate(0.06, 0.69, -0.33), dark),
    paint(new SphereGeometry(0.018, 6, 4).translate(-0.05, 0.53, -0.45), dark),
    paint(new SphereGeometry(0.018, 6, 4).translate(0.05, 0.53, -0.45), dark),
    paint(
      new SphereGeometry(1, 10, 8).scale(0.08, 0.08, 0.24).rotateX(0.45).translate(0, 0.36, 0.46),
      fur,
    ),
    paint(
      new SphereGeometry(1, 8, 6).scale(0.06, 0.06, 0.08).rotateX(0.45).translate(0, 0.26, 0.66),
      white,
    ),
  ];
  for (const [x, z] of [
    [-0.07, -0.2],
    [0.07, -0.2],
    [-0.07, 0.2],
    [0.07, 0.2],
  ] as const) {
    parts.push(paint(new BoxGeometry(0.05, 0.3, 0.05).translate(x, 0.15, z), dark));
  }
  return merge(parts);
}

/**
 * The fox and its trail (island life, render only): it sits and watches, trots ahead with
 * its legs swinging and its tail swaying, stops and looks back when left behind, digs at
 * the end (dirt flying) and trots off, fading. Faint golden paw prints mark where it ran;
 * a mound of earth shows where the chest came up. The sim moves it (`RoyaleFox`).
 */
export class FoxView {
  private readonly fox: Mesh;
  private readonly material = propMaterial(0.85);
  private readonly stride = { value: 0 };
  private readonly time = { value: 0 };
  private readonly prints: InstancedMesh;
  private readonly printAt = new Float32Array(PRINTS).fill(-1e9);
  private next = 0;
  private walked = 0;
  private lastX = 0;
  private lastZ = 0;
  private left = false;
  private readonly mound: Mesh;
  private printClock = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private readonly c = new Color();
  private readonly up = new Vector3(0, 1, 0);

  constructor(
    scene: Scene,
    private readonly dirt: ParticlePool,
  ) {
    const stride = this.stride;
    const time = this.time;
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uStride = stride;
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uStride;\nuniform float uTime;',
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `vec3 transformed = vec3(position);
          if (position.y < 0.24) {
            // Diagonal pairs swing together (a trot).
            float phase = (position.z < 0.0 ? 0.0 : 3.1416) + (position.x < 0.0 ? 0.0 : 3.1416);
            transformed.z += sin(uTime * 15.0 + phase) * (0.24 - position.y) * 0.9 * uStride;
          }
          if (position.z > 0.3) transformed.x += sin(uTime * 7.0) * (position.z - 0.3) * 0.25;`,
        );
    };
    this.material.transparent = true;
    this.fox = new Mesh(foxGeometry(), this.material);
    this.fox.visible = false;
    this.prints = new InstancedMesh(
      new CircleGeometry(0.06, 10).rotateX(-Math.PI / 2).scale(1, 1, 1.4),
      new MeshBasicMaterial({
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      PRINTS,
    );
    this.prints.frustumCulled = false;
    this.prints.count = 0;
    for (let i = 0; i < PRINTS; i++) this.prints.setColorAt(i, this.c.setRGB(0, 0, 0));
    this.mound = new Mesh(
      merge([paint(new SphereGeometry(1, 16, 8).scale(1.1, 0.28, 1.1), 0x5e4630)]),
      propMaterial(0.95),
    );
    this.mound.visible = false;
    scene.add(this.fox, this.prints, this.mound);
  }

  /**
   * `stage` as `FoxStage`; `since`: s in it; `pos`, `yaw`, `moving` from the sim; `chest`:
   * where the dug-up chest lies (null before).
   */
  update(
    now: number,
    dt: number,
    stage: number,
    since: number,
    pos: Vector3,
    yaw: number,
    moving: boolean,
    chest: Vector3 | null,
  ): void {
    this.time.value = now;
    const shown = stage >= 1 && stage <= 4;
    this.fox.visible = shown;
    if (shown) {
      this.stride.value += ((moving ? 1 : 0) - this.stride.value) * Math.min(1, dt * 8);
      this.fox.position.set(
        pos.x,
        pos.y + (moving ? Math.abs(Math.sin(now * 15)) * 0.03 : 0),
        pos.z,
      );
      // Sitting: hind end down, head up. Digging: nose down, bobbing.
      const pitch = stage === 1 ? 0.32 : stage === 3 ? -0.25 + Math.sin(now * 18) * 0.1 : 0;
      this.fox.rotation.set(pitch, yaw, 0, 'YXZ');
      this.material.opacity = stage === 4 ? Math.max(0, 1 - since / 4) : 1;
      if (stage === 3 && Math.random() < dt * 25) {
        this.dirt.emit(
          pos.x,
          pos.y + 0.1,
          pos.z,
          (Math.random() - 0.5) * 2.5,
          2.5 + Math.random() * 2,
          (Math.random() - 0.5) * 2.5,
          DIRT,
        );
      }
      if (moving) this.track(pos, yaw, now);
      else {
        this.lastX = pos.x;
        this.lastZ = pos.z;
      }
    }
    this.mound.visible = chest !== null;
    if (chest) this.mound.position.set(chest.x, chest.y - 0.05, chest.z);
    // The prints fade (their color, additive: black is gone), a few times a second.
    this.printClock += dt;
    if (this.printClock > 0.4 && this.prints.count > 0) {
      this.printClock = 0;
      for (let i = 0; i < this.prints.count; i++) {
        const age = now - (this.printAt[i] as number);
        const k = age > PRINT_LIFE ? 0 : PRINT_GLOW * (1 - age / PRINT_LIFE);
        this.prints.setColorAt(i, this.c.copy(PRINT_COLOR).multiplyScalar(k));
      }
      if (this.prints.instanceColor) this.prints.instanceColor.needsUpdate = true;
    }
  }

  /** A print every `STEP` m along the way it runs, left and right in turn. */
  private track(pos: Vector3, yaw: number, now: number): void {
    this.walked += Math.hypot(pos.x - this.lastX, pos.z - this.lastZ);
    this.lastX = pos.x;
    this.lastZ = pos.z;
    if (this.walked < STEP) return;
    this.walked = 0;
    this.left = !this.left;
    const side = this.left ? 0.07 : -0.07;
    const i = this.next;
    this.next = (i + 1) % PRINTS;
    this.prints.count = Math.max(this.prints.count, i + 1);
    this.q.setFromAxisAngle(this.up, yaw);
    this.p.set(pos.x + Math.cos(yaw) * side, pos.y + 0.03, pos.z - Math.sin(yaw) * side);
    this.m.compose(this.p, this.q, this.s);
    this.prints.setMatrixAt(i, this.m);
    this.printAt[i] = now;
    this.prints.setColorAt(i, this.c.copy(PRINT_COLOR).multiplyScalar(PRINT_GLOW));
    this.prints.instanceMatrix.needsUpdate = true;
    if (this.prints.instanceColor) this.prints.instanceColor.needsUpdate = true;
  }

  /** A new match: no prints, no fox. */
  reset(): void {
    this.prints.count = 0;
    this.next = 0;
    this.printAt.fill(-1e9);
    this.fox.visible = false;
    this.mound.visible = false;
  }
}
