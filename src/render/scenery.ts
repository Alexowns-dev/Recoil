import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import { Prng } from '../sim/prng';
import type { LevelDef, SceneryDef, Vec3 } from '../sim/types';
import { gfxMode } from './gfxMode';
import { rockMaterial } from './rocks';
import { PLAIN_LAYER, SHOWPIECE_LAYER } from './sceneryShader';
import { SHOWPIECE_COLOR, sceneryLayer } from './sceneryLayer';
import type { StyleDef } from './style';

/** m between the corners of the hills' grid, and how far they reach from their foot. */
const HILL_STEP = 4;
const HILL_REACH = 180;
const HILL_TREES = 130;

/** Growing triangle soup: position and color per corner, flat shaded by the shader. */
class Soup {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly lay: number[] = [];
  private readonly c = new Color();
  /** Surface layer of what is added now (sceneryShader.ts; render only). */
  layer = PLAIN_LAYER;

  tri(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    color: Color,
  ): void {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let i = 0; i < 3; i++) {
      this.col.push(color.r, color.g, color.b);
      this.lay.push(this.layer);
    }
  }

  quad(a: number[], b: number[], c: number[], d: number[], color: Color): void {
    const [ax, ay, az] = a as [number, number, number];
    const [bx, by, bz] = b as [number, number, number];
    const [cx, cy, cz] = c as [number, number, number];
    const [dx, dy, dz] = d as [number, number, number];
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, color);
    this.tri(ax, ay, az, cx, cy, cz, dx, dy, dz, color);
  }

  tint(hex: number, k: number): Color {
    return this.c.setHex(hex).multiplyScalar(k);
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  mesh(style: StyleDef, fog: { near: number; far: number }): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    geometry.setAttribute('aLayer', new BufferAttribute(new Float32Array(this.lay), 1));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, rockMaterial(style, fog));
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

const SPHERE = new IcosahedronGeometry(1, 2).toNonIndexed();
const SMALL_SPHERE = new IcosahedronGeometry(1, 1).toNonIndexed();

/** The same small bump for the same corner, so the facets stay closed. */
function bump(x: number, y: number, z: number, seed: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
  return s - Math.floor(s);
}

const v = new Vector3();
const u = new Vector3();
const w = new Vector3();

/** A leafy mass: a bumpy ball filling the box, darker underneath, each facet a bit different. */
function lump(
  soup: Soup,
  sphere: BufferGeometry,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  color: number,
  seed: number,
): void {
  const pos = sphere.getAttribute('position');
  const corner = (i: number, out: Vector3): void => {
    out.fromBufferAttribute(pos, i);
    const k = 0.88 + 0.12 * bump(out.x, out.y, out.z, seed);
    out.set(cx + out.x * rx * k, cy + out.y * ry * k, cz + out.z * rz * k);
  };
  for (let i = 0; i < pos.count; i += 3) {
    corner(i, v);
    corner(i + 1, u);
    corner(i + 2, w);
    const up = ((v.y + u.y + w.y) / 3 - cy) / ry;
    const shade = 0.62 + 0.3 * (up * 0.5 + 0.5) + 0.16 * bump(v.x, u.y, w.z, seed);
    soup.tri(v.x, v.y, v.z, u.x, u.y, u.z, w.x, w.y, w.z, soup.tint(color, shade));
  }
}

function cylinder(soup: Soup, s: Extract<SceneryDef, { kind: 'cylinder' }>): void {
  const sides = s.r > 1 ? 16 : 7;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const [x0, z0] = [s.x + Math.cos(a0) * s.r, s.z + Math.sin(a0) * s.r];
    const [x1, z1] = [s.x + Math.cos(a1) * s.r, s.z + Math.sin(a1) * s.r];
    const c = soup.tint(s.color, 0.94 + 0.06 * (i % 2));
    soup.quad([x0, s.y0, z0], [x1, s.y0, z1], [x1, s.y1, z1], [x0, s.y1, z0], c);
    soup.tri(s.x, s.y1, s.z, x0, s.y1, z0, x1, s.y1, z1, soup.tint(s.top ?? s.color, 1));
  }
}

/** Rows of a pitched roof's tiles or boards, each a little different. */
const ROOF_ROWS = 8;

function gable(soup: Soup, s: Extract<SceneryDef, { kind: 'gable' }>): void {
  const { min, max } = s;
  // In (along, across, height): the ridge runs along `along`.
  const put = (along: number, across: number, y: number): number[] =>
    s.axis === 'x' ? [along, y, across] : [across, y, along];
  const [a0, a1] = s.axis === 'x' ? [min.x, max.x] : [min.z, max.z];
  const [c0, c1] = s.axis === 'x' ? [min.z, max.z] : [min.x, max.x];
  const mid = (c0 + c1) / 2;
  for (const edge of [c0, c1]) {
    for (let r = 0; r < ROOF_ROWS; r++) {
      const t0 = r / ROOF_ROWS;
      const t1 = (r + 1) / ROOF_ROWS;
      const k = 0.9 + 0.14 * bump(r, edge, a0, 3);
      soup.quad(
        put(a0, edge + (mid - edge) * t0, min.y + (max.y - min.y) * t0),
        put(a1, edge + (mid - edge) * t0, min.y + (max.y - min.y) * t0),
        put(a1, edge + (mid - edge) * t1, min.y + (max.y - min.y) * t1),
        put(a0, edge + (mid - edge) * t1, min.y + (max.y - min.y) * t1),
        soup.tint(s.color, k),
      );
    }
  }
  for (const along of [a0, a1]) {
    const c = soup.tint(s.end, 1);
    const [ax, ay, az] = put(along, c0, min.y) as [number, number, number];
    const [bx, by, bz] = put(along, c1, min.y) as [number, number, number];
    const [tx, ty, tz] = put(along, mid, max.y) as [number, number, number];
    soup.tri(ax, ay, az, bx, by, bz, tx, ty, tz, c);
  }
}

function slab(soup: Soup, s: Extract<SceneryDef, { kind: 'slab' }>): void {
  const { min: a, max: b } = s;
  // The letters turn to metal only with the new graphics (the classic look stays as it was).
  const showpiece = soup.layer === SHOWPIECE_LAYER && gfxMode() === 'next';
  const c = soup.tint(showpiece ? SHOWPIECE_COLOR : s.color, s.glow ?? 1);
  // Flush details are single double-sided quads, not two coincident box faces.
  if (a.z === b.z) {
    soup.quad([a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, b.y, a.z], [a.x, b.y, a.z], c);
    return;
  }
  if (a.x === b.x) {
    soup.quad([a.x, a.y, a.z], [a.x, a.y, b.z], [a.x, b.y, b.z], [a.x, b.y, a.z], c);
    return;
  }
  if (a.y === b.y) {
    soup.quad([a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, a.y, b.z], [a.x, a.y, b.z], c);
    return;
  }
  soup.quad([a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, b.y, a.z], [a.x, b.y, a.z], c);
  soup.quad([a.x, a.y, b.z], [b.x, a.y, b.z], [b.x, b.y, b.z], [a.x, b.y, b.z], c);
  soup.quad([a.x, a.y, a.z], [a.x, a.y, b.z], [a.x, b.y, b.z], [a.x, b.y, a.z], c);
  soup.quad([b.x, a.y, a.z], [b.x, a.y, b.z], [b.x, b.y, b.z], [b.x, b.y, a.z], c);
  soup.quad([a.x, b.y, a.z], [b.x, b.y, a.z], [b.x, b.y, b.z], [a.x, b.y, b.z], c);
  soup.quad([a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, a.y, b.z], [a.x, a.y, b.z], c);
}

/** m: how high the hills stand `d` m from their foot, never under the valley's floor. */
export function hillHeight(x: number, z: number, d: number): number {
  const rise = (1 - Math.exp(-d / 30)) * 30;
  const roll =
    3.2 * Math.sin(x * 0.047 + 1.3) * Math.cos(z * 0.041) +
    1.6 * Math.sin(x * 0.11 + z * 0.09) +
    0.6 * Math.sin(x * 0.27 - z * 0.23);
  return Math.max(0, rise + roll * Math.min(1, d / 12));
}

function hills(soup: Soup, s: Extract<SceneryDef, { kind: 'hills' }>, compactFarm: boolean): void {
  const { inner } = s;
  const n = Math.ceil(HILL_REACH / HILL_STEP);
  const at = (i: number): number => (i < 0 ? -inner + i * HILL_STEP : inner + i * HILL_STEP);
  const axis: number[] = [];
  for (let i = -n; i < 0; i++) axis.push(at(i));
  axis.push(-inner);
  for (let i = -Math.ceil(inner / HILL_STEP) + 1; i * HILL_STEP < inner; i++) {
    axis.push(i * HILL_STEP);
  }
  for (let i = 0; i <= n; i++) axis.push(at(i));
  const height = (x: number, z: number): number =>
    hillHeight(x, z, Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - inner)) *
    (compactFarm ? 0.45 : 1);
  const a = new Color(s.color);
  const b = new Color(s.color2);
  const c = new Color();
  for (let i = 0; i + 1 < axis.length; i++) {
    for (let k = 0; k + 1 < axis.length; k++) {
      const [x0, x1, z0, z1] = [axis[i], axis[i + 1], axis[k], axis[k + 1]] as [
        number,
        number,
        number,
        number,
      ];
      if (Math.max(Math.abs(x0), Math.abs(x1)) <= inner) {
        if (Math.max(Math.abs(z0), Math.abs(z1)) <= inner) continue;
      }
      const h00 = height(x0, z0);
      const h10 = height(x1, z0);
      const h11 = height(x1, z1);
      const h01 = height(x0, z1);
      const mix = 0.5 + 0.5 * Math.sin(x0 * 0.06 + 0.7) * Math.cos(z0 * 0.07);
      c.copy(a)
        .lerp(b, mix)
        .multiplyScalar(0.94 + 0.1 * bump(x0, 0, z0, 1));
      soup.quad([x0, h00, z0], [x1, h10, z0], [x1, h11, z1], [x0, h01, z1], c);
    }
  }
  // Woods over the hills, thicker near the valley.
  const rng = new Prng(4711);
  for (let i = 0; i < (compactFarm ? 32 : HILL_TREES); i++) {
    const out = inner + (compactFarm ? 24 : 8) + rng.next() * rng.next() * (HILL_REACH - 30);
    const along = rng.spread(1) * out;
    const side = Math.floor(rng.next() * 4);
    const x = side < 2 ? (side === 0 ? out : -out) : along;
    const z = side < 2 ? along : side === 2 ? out : -out;
    const r = 2.4 + rng.next() * 2.6;
    const y = height(x, z);
    // Standing in the slope, a little different in shade each.
    const color = c
      .setHex(s.tree)
      .multiplyScalar(0.85 + rng.next() * 0.45)
      .getHex();
    lump(soup, SMALL_SPHERE, x, y + r * 0.95, z, r, r * 1.25, r, color, i);
  }
}

/** Tufts and flowers on a meadow (few blades each): knee-low, nothing to hide behind. */
const TUFTS = 900;

function isGrass(level: LevelDef, x: number, z: number): boolean {
  let grass = false;
  for (const b of level.boxes) {
    if (b.min.y > 2) continue;
    if (x < b.min.x - 0.2 || x > b.max.x + 0.2 || z < b.min.z - 0.2 || z > b.max.z + 0.2) continue;
    if (b.max.y > 0.01) return false;
    if (b.max.y === 0 && b.look === 'grass') grass = true;
  }
  return grass;
}

function tufts(soup: Soup, level: LevelDef, reach: number): void {
  const rng = new Prng(1234);
  const greens = [0x3f6e2c, 0x4c7d33, 0x365f28, 0x5a8638, 0x6a9440];
  const flowers = [0xd8cf86, 0xd2cdd8, 0xbd7288];
  for (let i = 0; i < TUFTS; i++) {
    const x = rng.spread(1) * reach;
    const z = rng.spread(1) * reach;
    const flower = rng.next() < 0.07;
    const blades = flower ? 2 : 4 + Math.floor(rng.next() * 3);
    if (!isGrass(level, x, z)) continue;
    for (let k = 0; k < blades; k++) {
      const a = rng.next() * Math.PI * 2;
      const w = flower ? 0.05 : 0.02 + rng.next() * 0.02;
      const h = (flower ? 0.3 : 0.14 + rng.next() * 0.22) * (0.8 + rng.next() * 0.4);
      const bx = x + rng.spread(0.22);
      const bz = z + rng.spread(0.22);
      const dx = Math.cos(a) * w;
      const dz = Math.sin(a) * w;
      const list = flower ? flowers : greens;
      const color = soup.tint(list[Math.floor(rng.next() * list.length)] as number, 1);
      // A blade leans a little: its tip is off its foot.
      soup.tri(
        bx - dx,
        0,
        bz - dz,
        bx + dx,
        0,
        bz + dz,
        bx + rng.spread(0.1),
        h,
        bz + rng.spread(0.1),
        color,
      );
    }
  }
}

/** The scenery of `level`: `near` in the level's fog, `far` (hills) in the far fog. */
export function buildScenery(
  level: LevelDef,
  style: StyleDef,
  farFog: { near: number; far: number },
): Mesh[] {
  const near = new Soup();
  const far = new Soup();
  (level.scenery ?? []).forEach((s, i) => {
    near.layer = sceneryLayer(s);
    far.layer = near.layer;
    if (s.kind === 'lump') {
      const c = center(s.min, s.max);
      lump(
        near,
        SPHERE,
        c.x,
        c.y,
        c.z,
        (s.max.x - s.min.x) / 2,
        (s.max.y - s.min.y) / 2,
        (s.max.z - s.min.z) / 2,
        s.color,
        i,
      );
    } else if (s.kind === 'cylinder') cylinder(near, s);
    else if (s.kind === 'gable') gable(near, s);
    else if (s.kind === 'slab') slab(near, s);
    else {
      hills(far, s, level.id === 'hollow-farm');
      if (level.id !== 'hollow-farm') tufts(near, level, s.inner);
    }
  });
  const out: Mesh[] = [];
  // Trees stay green across the valley, like the floors under them.
  if (!near.empty) out.push(near.mesh(style, farFog));
  if (!far.empty) out.push(far.mesh(style, farFog));
  return out;
}

function center(a: Vec3, b: Vec3): Vec3 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}
