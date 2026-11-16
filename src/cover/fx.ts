import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Texture,
} from 'three';

/** Seeded random for repeatable pictures (cover tool only). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let softTex: Texture | null = null;
let starTex: Texture | null = null;
let puffTex: Texture | null = null;

/** A soft round glow, white in the middle. */
function soft(): Texture {
  if (softTex) return softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  softTex = new CanvasTexture(c);
  return softTex;
}

/** A muzzle flash star: a hot core and uneven spikes. */
function star(): Texture {
  if (starTex) return starTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.translate(128, 128);
  const rand = rng(7);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.3;
    const len = 60 + rand() * 66;
    const w = 7 + rand() * 9;
    g.save();
    g.rotate(a);
    const lg = g.createLinearGradient(0, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0.95)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, -w);
    g.lineTo(len, 0);
    g.lineTo(0, w);
    g.closePath();
    g.fill();
    g.restore();
  }
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 70);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(-128, -128, 256, 256);
  starTex = new CanvasTexture(c);
  return starTex;
}

/** A smoke puff: lumpy, soft edges. */
function puff(): Texture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rand = rng(11);
  for (let i = 0; i < 14; i++) {
    const x = 64 + (rand() - 0.5) * 50;
    const y = 64 + (rand() - 0.5) * 50;
    const rr = 18 + rand() * 26;
    const r = g.createRadialGradient(x, y, 0, x, y, rr);
    r.addColorStop(0, 'rgba(255,255,255,0.35)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }
  puffTex = new CanvasTexture(c);
  return puffTex;
}

/** Cover effects: everything added to `group` (drawn after the world, depth tested). */
export class CoverFx {
  readonly group = new Group();

  private sprite(tex: Texture, color: number, size: number, opacity: number, add: boolean): Sprite {
    const s = new Sprite(
      new SpriteMaterial({
        map: tex,
        color: new Color(color),
        transparent: true,
        opacity,
        depthWrite: false,
        blending: add ? AdditiveBlending : NormalBlending,
      }),
    );
    s.scale.setScalar(size);
    this.group.add(s);
    return s;
  }

  /** A soft glow ball (light of a flash, an eye, a hit). */
  glow(at: Vector3, color: number, size: number, opacity = 1): Sprite {
    const s = this.sprite(soft(), color, size, opacity, true);
    s.position.copy(at);
    return s;
  }

  /** Muzzle flash at `at` firing along `dir`: star, core, a forward cone of fire. */
  flash(at: Vector3, dir: Vector3, color = 0xffc46a, size = 1): void {
    const s = this.sprite(star(), color, 1.3 * size, 1, true);
    s.position.copy(at).addScaledVector(dir, 0.12 * size);
    s.material.rotation = 0.4;
    this.glow(at, 0xffffff, 0.55 * size);
    this.glow(at, color, 2.6 * size, 0.55);
    for (let i = 0; i < 3; i++) {
      const len = (0.55 - i * 0.12) * size;
      const cone = new Mesh(
        new CylinderGeometry(0.0, (0.13 - i * 0.03) * size, len, 10, 1, true),
        new MeshBasicMaterial({
          color: i === 0 ? color : 0xfff3d6,
          transparent: true,
          opacity: 0.55,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      // Cylinder axis is +Y; its tip (radius 0) at +Y: point the tip forward.
      cone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      cone.position.copy(at).addScaledVector(dir, len / 2);
      this.group.add(cone);
    }
  }

  /** A shot's tracer from `a` to `b`: a hot core and a wide faint glow. */
  beam(a: Vector3, b: Vector3, color: number, width = 0.03, opacity = 1): void {
    const d = b.clone().sub(a);
    const len = d.length();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
    const mid = a.clone().addScaledVector(d, 0.5);
    for (const [w, op, col] of [
      [width, 1, 0xffffff],
      [width * 3, 0.55, color],
      [width * 9, 0.16, color],
    ] as const) {
      const m = new Mesh(
        new CylinderGeometry(w, w, len, 8, 1, true),
        new MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: op * opacity,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      m.quaternion.copy(q);
      m.position.copy(mid);
      this.group.add(m);
    }
  }

  /** Motion streaks behind a body moving along `vel`: thin fading wisps. */
  streaks(
    center: Vector3,
    vel: Vector3,
    count: number,
    spread: number,
    len: number,
    seed = 3,
    color = 0xffffff,
    opacity = 0.35,
  ): void {
    const rand = rng(seed);
    const dir = vel.clone().normalize();
    const back = dir.clone().negate();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), back);
    for (let i = 0; i < count; i++) {
      const off = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(spread);
      off.addScaledVector(dir, -off.dot(dir));
      const l = len * (0.5 + rand() * 0.8);
      const w = 0.006 + rand() * 0.016;
      // Thick at the body, thin at the far end (cone tip +Y points back).
      const m = new Mesh(
        new CylinderGeometry(0, w, l, 6, 1, true),
        new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: opacity * (0.4 + rand() * 0.6),
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      m.quaternion.copy(q);
      m.position
        .copy(center)
        .add(off)
        .addScaledVector(back, l / 2 + rand() * 0.6);
      this.group.add(m);
    }
  }

  /** Smoke or dust puffs around `at`, drifting along `drift`. */
  smoke(
    at: Vector3,
    drift: Vector3,
    count: number,
    size: number,
    color = 0xd9cdbd,
    opacity = 0.5,
    seed = 5,
  ): void {
    const rand = rng(seed);
    for (let i = 0; i < count; i++) {
      const k = i / Math.max(1, count - 1);
      const s = this.sprite(
        puff(),
        color,
        size * (0.6 + k * 1.2 + rand() * 0.4),
        opacity * (1 - k * 0.6),
        false,
      );
      s.position
        .copy(at)
        .addScaledVector(drift, k)
        .add(new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(size * 0.7));
      s.material.rotation = rand() * 6.28;
    }
  }

  /** Sparks flying out of `at` into the half-space of `normal`. */
  sparks(
    at: Vector3,
    normal: Vector3,
    count: number,
    reach: number,
    color = 0xffb84d,
    seed = 9,
  ): void {
    const rand = rng(seed);
    for (let i = 0; i < count; i++) {
      const d = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      if (d.dot(normal) < 0) d.addScaledVector(normal, -2 * d.dot(normal));
      const l = reach * (0.15 + rand() * 0.4);
      const m = new Mesh(
        new CylinderGeometry(0.008, 0.0, l, 4, 1, true),
        new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d);
      m.position.copy(at).addScaledVector(d, reach * (0.2 + rand() * 0.6));
      this.group.add(m);
    }
  }

  /** Spent brass in the air near `at`, thrown toward `side`. */
  casings(at: Vector3, side: Vector3, count: number, seed = 13): void {
    const rand = rng(seed);
    const mat = new MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.25 });
    const geo = new BoxGeometry(0.018, 0.018, 0.05);
    for (let i = 0; i < count; i++) {
      const m = new Mesh(geo, mat);
      m.position
        .copy(at)
        .addScaledVector(side, 0.15 + i * 0.16 + rand() * 0.05)
        .add(new Vector3(0, i * 0.07 + rand() * 0.06, 0));
      m.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      this.group.add(m);
    }
  }
}
