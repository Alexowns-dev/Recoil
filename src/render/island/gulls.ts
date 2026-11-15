import {
  BoxGeometry,
  ConeGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import type { Box } from '../../sim/types';
import { merge, paint, propMaterial, surfaceAt } from './shapes';

/** Where flocks roost (map x, z): piers, beaches, roofs and wrecks along the coast. */
const ROOSTS: readonly (readonly [number, number])[] = [
  [292, 40],
  [306, 8],
  [-246, -20],
  [200, 228],
  [8, 264],
  [-80, 86],
  [262, -74],
  [204, 128],
  [-226, 26],
  [4, 34],
];
const PER_FLOCK = 11;
/** m: a shot (its start or where it hit) this close scares a flock up; a body this close too. */
const SCARE_SHOT = 45;
const SCARE_NEAR = 7;
/** s a flock stays up, rolled between these; s for all of it to settle again. */
const AIR_MIN = 16;
const AIR_SPAN = 12;
/** m: flocks farther from the camera are not animated (they sit still or circle unseen). */
const LIVE = 380;

/** What a gull does. */
const Rest = 0;
const Fly = 1;
const Land = 2;

interface Flock {
  x: number;
  z: number;
  /** Per bird: its perch (feet), angle on its circle, circle radius and height. */
  perch: Vector3[];
  until: number;
  state: number;
  /** s since the state began. */
  t: number;
}

/**
 * A gull: white body and head, a yellow beak, grey wings with dark tips, a short tail. Its
 * origin is between its feet; it looks down -z. The wings are the vertices beyond 0.07 m
 * of the middle: the shader flaps and folds them.
 */
function gullGeometry(): BufferGeometry {
  const parts = [
    paint(new BoxGeometry(0.16, 0.15, 0.44).translate(0, 0.17, 0.02), 0xf4f4f0),
    paint(new BoxGeometry(0.13, 0.13, 0.13).translate(0, 0.26, -0.21), 0xf8f8f4),
    paint(new ConeGeometry(0.03, 0.1, 4).rotateX(-Math.PI / 2).translate(0, 0.25, -0.32), 0xf0c040),
    paint(new BoxGeometry(0.12, 0.03, 0.12).translate(0, 0.19, 0.28), 0x9aa0a6),
    // Wings: an inner grey part and a dark tip on each side.
    paint(new BoxGeometry(0.42, 0.02, 0.17).translate(0.29, 0.21, 0.02), 0xa9b0b6),
    paint(new BoxGeometry(0.42, 0.02, 0.17).translate(-0.29, 0.21, 0.02), 0xa9b0b6),
    paint(new BoxGeometry(0.16, 0.02, 0.12).translate(0.58, 0.21, 0.04), 0x2a2d30),
    paint(new BoxGeometry(0.16, 0.02, 0.12).translate(-0.58, 0.21, 0.04), 0x2a2d30),
  ];
  return merge(parts);
}

/**
 * Gulls (island life, render only): flocks sit on piers, roofs and wrecks along the coast;
 * a shot or a landing nearby, or someone walking up, scares a flock into the air, crying;
 * it circles a while and settles again. A flock going up far away shows a fight there.
 * One instanced mesh; wings flap in the vertex shader.
 */
export class Gulls {
  private readonly mesh: InstancedMesh;
  private readonly wing: InstancedBufferAttribute;
  private readonly flocks: Flock[] = [];
  private readonly time = { value: 0 };
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private readonly up = new Vector3(0, 1, 0);
  private readonly ahead = new Vector3(0, 0, 1);
  private readonly bank = new Quaternion();
  /** A flock took off (sounds): its middle. */
  onTakeOff: ((x: number, y: number, z: number) => void) | null = null;
  /** A gull cries (sounds). */
  onCry: ((x: number, y: number, z: number) => void) | null = null;

  constructor(scene: Scene, boxes: readonly Box[]) {
    for (const [x, z] of ROOSTS) {
      const perch: Vector3[] = [];
      for (let k = 0; k < 60 && perch.length < PER_FLOCK; k++) {
        const a = k * 2.399;
        const r = 1.5 + (k % 7) * 0.9;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        const y = surfaceAt(boxes, px, pz);
        if (y !== null && y > -0.5) perch.push(new Vector3(px, y, pz));
      }
      if (perch.length >= 4) this.flocks.push({ x, z, perch, until: 0, state: Rest, t: 0 });
    }
    const count = this.flocks.reduce((n, f) => n + f.perch.length, 0);
    const geometry = gullGeometry();
    // Per bird: wing phase, flap strength, how open the wings are.
    this.wing = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('aWing', this.wing);
    const material = propMaterial(0.8);
    const time = this.time;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 aWing;\nuniform float uTime;',
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `vec3 transformed = vec3(position);
          float span = max(abs(position.x) - 0.07, 0.0);
          if (span > 0.0) {
            float side = sign(position.x);
            float ang = aWing.y * sin(uTime * 11.0 + aWing.x) + 0.12 * aWing.z;
            float r = span * mix(0.32, 1.0, aWing.z);
            transformed.x = side * (0.07 + r * cos(ang));
            transformed.y += r * sin(ang);
            transformed.z += (1.0 - aWing.z) * span * 0.55;
          }`,
        );
    };
    this.mesh = new InstancedMesh(geometry, material, Math.max(1, count));
    this.mesh.frustumCulled = false;
    this.mesh.count = count;
    let i = 0;
    for (const f of this.flocks) {
      for (const p of f.perch) {
        this.place(i, p.x, p.y, p.z, (i * 2.399) % (Math.PI * 2), 0);
        this.wing.setXYZ(i, i * 1.7, 0, 0);
        i++;
      }
    }
    scene.add(this.mesh);
  }

  /** A shot from (ox, oz) that ended at (ex, ez), or a landing (both the same point). */
  scare(ox: number, oz: number, ex: number, ez: number, now: number): void {
    for (const f of this.flocks) {
      const near =
        Math.hypot(ox - f.x, oz - f.z) < SCARE_SHOT || Math.hypot(ex - f.x, ez - f.z) < SCARE_SHOT;
      if (near) this.takeOff(f, now);
    }
  }

  /** Someone at (x, z): a flock they walk into goes up. */
  near(x: number, z: number, now: number): void {
    for (const f of this.flocks) {
      if (Math.abs(x - f.x) > 14 || Math.abs(z - f.z) > 14) continue;
      for (const p of f.perch) {
        if (Math.hypot(p.x - x, p.z - z) < SCARE_NEAR) {
          this.takeOff(f, now);
          break;
        }
      }
    }
  }

  private takeOff(f: Flock, now: number): void {
    if (f.state === Fly) {
      f.until = Math.max(f.until, now + AIR_MIN);
      return;
    }
    f.state = Fly;
    f.t = 0;
    f.until = now + AIR_MIN + ((f.x * 7.3 + now) % 1) * AIR_SPAN;
    this.onTakeOff?.(f.x, (f.perch[0]?.y ?? 0) + 1, f.z);
  }

  update(dt: number, now: number, camera: { x: number; z: number }): void {
    this.time.value = now;
    let i = 0;
    let changed = false;
    for (const f of this.flocks) {
      const n = f.perch.length;
      const far = Math.hypot(camera.x - f.x, camera.z - f.z) > LIVE;
      f.t += dt;
      if (f.state === Fly && now > f.until) {
        f.state = Land;
        f.t = 0;
      }
      if (f.state === Land && f.t > 5) {
        f.state = Rest;
        f.t = 0;
        changed = true;
        for (let k = 0; k < n; k++) {
          const p = f.perch[k] as Vector3;
          this.place(i + k, p.x, p.y, p.z, ((i + k) * 2.399) % (Math.PI * 2), 0);
          this.wing.setXYZ(i + k, (i + k) * 1.7, 0, 0);
        }
      }
      if (f.state === Rest || far) {
        i += n;
        continue;
      }
      changed = true;
      for (let k = 0; k < n; k++) {
        this.bird(f, i + k, k, now);
      }
      if (f.state === Fly && Math.random() < dt * 0.9) {
        const p = f.perch[0] as Vector3;
        this.onCry?.(f.x, p.y + 14, f.z);
      }
      i += n;
    }
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.wing.needsUpdate = true;
    }
  }

  /** One bird of a flock in the air: up off its perch, round the flock's circle, back down. */
  private bird(f: Flock, i: number, k: number, now: number): void {
    const p = f.perch[k] as Vector3;
    const lag = (k % 5) * 0.12;
    const radius = 9 + (k % 4) * 3.5;
    const height = 10 + (k % 3) * 4;
    const dir = k % 2 ? 1 : -1;
    const a = dir * (now * (0.45 + (k % 3) * 0.06)) + k * 1.3;
    const cx = f.x + Math.cos(a) * radius;
    const cz = f.z + Math.sin(a) * radius;
    const cy = p.y + height + Math.sin(now * 0.7 + k) * 1.5;
    // 0 on its perch .. 1 on the circle: up in 2.5 s, down again in 5 s.
    const t = Math.max(0, f.t - lag);
    const k01 = f.state === Fly ? Math.min(1, t / 2.5) : Math.max(0, 1 - t / 4.5);
    const e = k01 * k01 * (3 - 2 * k01);
    const x = p.x + (cx - p.x) * e;
    const y = p.y + (cy - p.y) * e;
    const z = p.z + (cz - p.z) * e;
    // Facing along the circle (its tangent); banked into the turn.
    const yaw = f.state === Rest ? 0 : Math.atan2(dir * Math.sin(a), -dir * Math.cos(a));
    this.place(i, x, y, z, yaw, dir * 0.35 * e);
    // Flapping hard taking off and landing, gliding with a beat now and then on the circle.
    const flap = e < 0.98 ? 0.85 : Math.sin(now * 0.8 + k) > 0.6 ? 0.55 : 0.08;
    this.wing.setXYZ(i, k * 1.7, flap * Math.min(1, e * 4), Math.min(1, e * 3));
  }

  private place(i: number, x: number, y: number, z: number, yaw: number, roll: number): void {
    this.q.setFromAxisAngle(this.up, yaw);
    if (roll !== 0) this.q.multiply(this.bank.setFromAxisAngle(this.ahead, roll));
    this.p.set(x, y, z);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }
}
