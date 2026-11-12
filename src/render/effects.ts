import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
  type Camera,
  type Scene,
} from 'three';
import type { Box, EntityState, GroundGrid, LevelDef, Vec3 } from '../sim/types';
import { Beams } from './beams';
import { Decals } from './decals';
import { createDustPool, createLightPool, type EmitOptions, type ParticlePool } from './particles';
import { activeStyle } from './style';

const MAX_RINGS = 12;
const RING_LIFE = 0.5;
/** s between two slide-trail puffs of one entity. */
const TRAIL_EVERY = 0.035;
/** m above killY where the cloud sea is (see skyIsles). */
const CLOUD_ABOVE_KILL = 5;

/** Stone-grey dust (big maps): off walls and paving it reads as dust, not as grass. */
const NEUTRAL_DUST = 0xb5ab98;

/**
 * All world effects of shots and movement (M12, render only): beams, impact dust and
 * sparks, landing and jump dust, slide trails, recoil swirls, kill flashes
 * with a shockwave ring, cloud puffs on ring-outs. Pooled: four draw calls, no allocations
 * per frame.
 */
export class Effects {
  private readonly airWalls: readonly Box[];
  private readonly beams: Beams;
  private readonly decals: Decals;
  private readonly dust: ParticlePool;
  private readonly light: ParticlePool;
  private readonly rings: InstancedMesh;
  private readonly ringAge = new Float32Array(MAX_RINGS).fill(Infinity);
  private readonly ringPos: Vector3[] = [];
  private readonly ringSize = new Float32Array(MAX_RINGS);
  private nextRing = 0;
  private readonly cloudY: number;
  private readonly trailClock: number[] = [];
  private readonly prevY: number[] = [];

  private readonly dustColor: Color;
  private impactDustColor: Color;
  private readonly dustDark: Color;
  private readonly glow: Color;
  private readonly enemy: Color;
  private readonly cloud = new Color(0xfff8ee);
  private readonly white = new Color(0xffffff);
  private readonly tmp = new Color();
  private readonly opt: EmitOptions = { life: 1, size0: 1, size1: 1, color: new Color() };
  private readonly m = new Matrix4();
  private readonly q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  private readonly s = new Vector3();
  private readonly zero = new Matrix4().makeScale(0, 0, 0);
  private readonly t1 = new Vector3();
  private readonly ground: GroundGrid | null;
  /** Scratch: the dust color of the last surface asked for. */
  private readonly surface = new Color();
  private readonly t2 = new Vector3();

  constructor(scene: Scene, level: LevelDef) {
    // Only the invisible walls round a map (the sky island casts no shadow, but is solid).
    this.airWalls = level.boxes.filter((b) => b.noShadow && b.hidden);
    this.ground = level.ground ?? null;
    const style = activeStyle();
    this.beams = new Beams(scene);
    this.decals = new Decals(scene, new Color(style.weapon.core));
    this.dust = createDustPool(scene);
    this.light = createLightPool(scene);
    // Dust is unlit: a little darker than the sunlit floor, so it does not glow.
    this.dustColor = new Color(style.world ? (style.topColors?.floor ?? 0xd2b98f) : 0xc8ccd2);
    this.dustColor.multiplyScalar(0.8);
    this.impactDustColor =
      level.id === 'hollow-farm' ? new Color(0xafa48c).multiplyScalar(0.8) : this.dustColor;
    this.dustDark = this.dustColor.clone().multiplyScalar(0.75);
    // A big map's dust takes the color of what it comes off (v4 M37 playtest: green dust
    // everywhere): its ground surface, or a neutral stone dust off walls and floors.
    if (this.ground) {
      this.dustColor.setHex(NEUTRAL_DUST).multiplyScalar(0.8);
      this.dustDark.copy(this.dustColor).multiplyScalar(0.75);
      this.impactDustColor = this.dustColor;
    }
    this.glow = new Color(style.weapon.core);
    this.enemy = new Color(style.opponent).lerp(new Color(0xff8a5a), 0.35);
    this.cloudY = level.killY + CLOUD_ABOVE_KILL;

    this.rings = new InstancedMesh(
      new RingGeometry(0.9, 1, 48),
      new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }),
      MAX_RINGS,
    );
    this.rings.frustumCulled = false;
    for (let i = 0; i < MAX_RINGS; i++) {
      this.ringPos.push(new Vector3());
      this.rings.setMatrixAt(i, this.zero);
      this.rings.setColorAt(i, this.white);
    }
    scene.add(this.rings);
  }

  private emit(
    pool: ParticlePool,
    p: Readonly<Vec3>,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    color: Color,
    alpha: number,
    gravity: number,
    drag: number,
  ): void {
    const o = this.opt;
    o.life = life;
    o.size0 = size0;
    o.size1 = size1;
    o.color = color;
    o.alpha = alpha;
    o.gravity = gravity;
    o.drag = drag;
    pool.emit(p.x, p.y, p.z, vx, vy, vz, o);
  }

  /** A shot beam; own beams glow in the accent color, the opponent's in theirs. */
  /** `weight`: tracer size (1 pistol, thin for the SMG, fat for the sniper). */
  shot(from: Readonly<Vec3>, to: Readonly<Vec3>, own: boolean, weight = 1): void {
    this.beams.spawn(from, to, own ? this.glow : this.enemy, weight);
  }

  /** The air a charged shot pushes out of the muzzle: a short cone of light. */
  recoilBlast(origin: Readonly<Vec3>, dir: Readonly<Vec3>): void {
    for (let n = 0; n < 10; n++) {
      const speed = 5 + Math.random() * 7;
      const spread = 2.2;
      this.t1.set(origin.x + dir.x * 0.8, origin.y + dir.y * 0.8, origin.z + dir.z * 0.8);
      this.emit(
        this.light,
        this.t1,
        dir.x * speed + (Math.random() - 0.5) * spread,
        dir.y * speed + (Math.random() - 0.5) * spread,
        dir.z * speed + (Math.random() - 0.5) * spread,
        0.22 + Math.random() * 0.1,
        0.18,
        0.5,
        this.glow,
        0.35,
        0,
        6,
      );
    }
  }

  /**
   * A shot hits the level: a dust puff out of the surface, a few sparks and a bullet mark
   * of `mark` m (0: none).
   */
  impact(point: Readonly<Vec3>, normal: Readonly<Vec3>, mark = 0.14): void {
    // The invisible wall around a map stops a bullet, but shows no hole in the air.
    for (const b of this.airWalls) {
      if (
        point.x >= b.min.x - 0.05 &&
        point.x <= b.max.x + 0.05 &&
        point.z >= b.min.z - 0.05 &&
        point.z <= b.max.z + 0.05
      ) {
        return;
      }
    }
    if (mark > 0) this.decals.add(point, normal, mark);
    for (let n = 0; n < 7; n++) {
      const out = 1.5 + Math.random() * 2.5;
      this.emit(
        this.dust,
        point,
        normal.x * out + (Math.random() - 0.5) * 1.6,
        normal.y * out + (Math.random() - 0.5) * 1.6 + 0.5,
        normal.z * out + (Math.random() - 0.5) * 1.6,
        0.6 + Math.random() * 0.4,
        0.15,
        0.65,
        normal.y > 0.5
          ? this.dustAt(point.x, point.y, point.z, this.impactDustColor)
          : this.impactDustColor,
        0.75,
        1.5,
        3,
      );
    }
    for (let n = 0; n < 5; n++) {
      const out = 4 + Math.random() * 4;
      this.emit(
        this.light,
        point,
        normal.x * out + (Math.random() - 0.5) * 4,
        normal.y * out + (Math.random() - 0.5) * 4 + 1,
        normal.z * out + (Math.random() - 0.5) * 4,
        0.25,
        0.1,
        0.04,
        this.glow,
        1,
        12,
        1,
      );
    }
    this.emit(this.light, point, 0, 0, 0, 0.1, 0.2, 0.7, this.glow, 0.8, 0, 0);
  }

  /** Dust for a point on a big map's ground: its surface, a little toward stone dust. */
  private dustAt(x: number, y: number, z: number, fallback: Color): Color {
    const g = this.ground;
    if (!g || Math.abs(y) > 0.15) return fallback;
    const cx = Math.floor((x + g.half) / g.cell);
    const cz = Math.floor((z + g.half) / g.cell);
    const k =
      cx >= 0 && cz >= 0 && cx < g.count && cz < g.count
        ? (g.cells[cz * g.count + cx] as number)
        : 0;
    const look = g.looks[k];
    if (!look || k === 0) return fallback;
    return this.surface.setHex(look.color).lerp(this.neutral, 0.45).multiplyScalar(0.8);
  }
  private readonly neutral = new Color(NEUTRAL_DUST);

  /** Dust ring on landing, bigger for harder landings (`speed` = impact speed in m/s). */
  landing(feet: Readonly<Vec3>, speed: number): void {
    if (speed < 4) return;
    const k = Math.min(1, (speed - 4) / 14);
    const count = 6 + Math.round(10 * k);
    for (let n = 0; n < count; n++) {
      const a = (n / count) * Math.PI * 2 + Math.random() * 0.4;
      const out = 1.5 + 3 * k + Math.random();
      // Start on a small circle and high enough that the puffs do not cut into the floor
      // (no soft particles), and not right in front of one's own eyes.
      this.t1.set(feet.x + Math.cos(a) * 0.55, feet.y + 0.3, feet.z + Math.sin(a) * 0.55);
      this.emit(
        this.dust,
        this.t1,
        Math.cos(a) * out,
        0.3 + Math.random() * 0.4,
        Math.sin(a) * out,
        0.45 + 0.3 * k,
        0.2,
        0.55 + 0.45 * k,
        this.dustAt(feet.x, feet.y, feet.z, Math.random() < 0.5 ? this.dustColor : this.dustDark),
        0.4 + 0.2 * k,
        0,
        4,
      );
    }
  }

  /** A small puff where a jump leaves the ground. */
  jump(feet: Readonly<Vec3>): void {
    for (let n = 0; n < 5; n++) {
      const a = Math.random() * Math.PI * 2;
      this.t1.set(feet.x, feet.y + 0.05, feet.z);
      this.emit(
        this.dust,
        this.t1,
        Math.cos(a) * 1.4,
        0.3,
        Math.sin(a) * 1.4,
        0.4,
        0.2,
        0.55,
        this.dustAt(feet.x, feet.y, feet.z, this.dustColor),
        0.45,
        0,
        4,
      );
    }
  }

  /** A defeated figure: a bright flash and a shockwave ring on the ground. */
  kill(feet: Readonly<Vec3>): void {
    this.t1.set(feet.x, feet.y + 1.1, feet.z);
    this.emit(this.light, this.t1, 0, 0, 0, 0.25, 0.6, 3.2, this.white, 0.9, 0, 0);
    for (let n = 0; n < 16; n++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 6;
      this.emit(
        this.light,
        this.t1,
        Math.cos(a) * 7,
        up,
        Math.sin(a) * 7,
        0.4,
        0.15,
        0.05,
        this.glow,
        1,
        10,
        1,
      );
    }
    this.ring(feet, 4.5);
  }

  private ring(feet: Readonly<Vec3>, size: number): void {
    const i = this.nextRing;
    this.nextRing = (i + 1) % MAX_RINGS;
    (this.ringPos[i] as Vector3).set(feet.x, feet.y + 0.06, feet.z);
    this.ringSize[i] = size;
    this.ringAge[i] = 0;
  }

  /**
   * Per frame, from the entity states: slide dust trails and cloud puffs where something
   * falls into the cloud sea. `positions(i, out)` gives the rendered position.
   */
  track(
    entities: readonly EntityState[],
    positions: (index: number, out: Vector3) => Vector3,
    dt: number,
  ): void {
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      if (this.trailClock.length <= i) {
        this.trailClock.push(0);
        this.prevY.push(e.pos.y);
      }
      const p = positions(i, this.t2);
      if (e.alive && e.slideTicks > 0 && e.onGround) {
        this.trailClock[i] = (this.trailClock[i] as number) - dt;
        if ((this.trailClock[i] as number) <= 0) {
          this.trailClock[i] = TRAIL_EVERY;
          // High enough that the puff does not cut into the floor (no soft particles).
          this.t1.set(p.x - e.vel.x * 0.04, p.y + 0.3, p.z - e.vel.z * 0.04);
          this.emit(
            this.dust,
            this.t1,
            -e.vel.x * 0.15 + (Math.random() - 0.5),
            0.5 + Math.random() * 0.5,
            -e.vel.z * 0.15 + (Math.random() - 0.5),
            0.5,
            0.2,
            0.6,
            Math.random() < 0.5 ? this.dustColor : this.dustDark,
            0.45,
            0,
            3,
          );
        }
      }
      const prev = this.prevY[i] as number;
      if (prev >= this.cloudY && e.pos.y < this.cloudY) this.cloudPuff(p);
      this.prevY[i] = e.pos.y;
    }
  }

  private cloudPuff(at: Readonly<Vec3>): void {
    for (let n = 0; n < 16; n++) {
      const a = (n / 16) * Math.PI * 2;
      this.t1.set(at.x, this.cloudY + 0.5, at.z);
      this.emit(
        this.dust,
        this.t1,
        Math.cos(a) * (2 + Math.random() * 2),
        1 + Math.random() * 2,
        Math.sin(a) * (2 + Math.random() * 2),
        1.1,
        1.2,
        4,
        this.cloud,
        0.85,
        -0.5,
        1.5,
      );
    }
  }

  update(dt: number, camera: Camera): void {
    this.beams.update(dt, camera);
    this.decals.update(dt);
    this.dust.update(dt, camera);
    this.light.update(dt, camera);
    for (let i = 0; i < MAX_RINGS; i++) {
      const age = (this.ringAge[i] as number) + dt;
      this.ringAge[i] = age;
      if (age >= RING_LIFE) {
        if (age - dt < RING_LIFE) this.rings.setMatrixAt(i, this.zero);
        continue;
      }
      const t = age / RING_LIFE;
      const r = (this.ringSize[i] as number) * (0.2 + 0.8 * Math.sqrt(t));
      this.s.set(r, r, r);
      this.rings.setMatrixAt(i, this.m.compose(this.ringPos[i] as Vector3, this.q, this.s));
      this.rings.setColorAt(i, this.tmp.copy(this.glow).multiplyScalar(0.7 * (1 - t) * (1 - t)));
    }
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }

  /** Living particles (tests and budgets). */
  get activeParticles(): number {
    return this.dust.active + this.light.active;
  }
}
