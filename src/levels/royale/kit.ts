import { Prng } from '../../sim/prng';
import type { Box, BoxLook, Material, PadDef, PlaceDef, SceneryDef, Vec3 } from '../../sim/types';

/** m: the island map spans -HALF..HALF on x and z. */
export const HALF = 384;
/** m per ground cell (roads are one cell wide). */
export const CELL = 8;
export const CELLS = (2 * HALF) / CELL;
/** m per cell of the "something stands here" raster (trees and rocks keep off). */
const RES = 2;
const RES_N = (2 * HALF) / RES;
/** m/s^2, as in `defaultConfig.movement.gravity` (pads are checked by a sim test). */
const GRAVITY = 22;

/** Marks in the "something stands here" raster. */
const HARD = 1;
const SOFT = 2;

/** Ground surfaces, by index in `Kit.ground` (0: water). */
export const Ground = {
  water: 0,
  meadow: 1,
  meadow2: 2,
  sand: 3,
  snow: 4,
  autumn: 5,
  road: 6,
  paving: 7,
  concrete: 8,
  field: 9,
  rock: 10,
  dune: 11,
  plank: 12,
  court: 13,
  ice: 14,
} as const;

export const GROUND_LOOK: readonly { color: number; look: BoxLook }[] = [
  { color: 0, look: 'dirt' },
  { color: 0x6c9a48, look: 'grass' },
  { color: 0x7ba552, look: 'grass' },
  { color: 0xd9c690, look: 'dirt' },
  { color: 0xe9eef0, look: 'plaster' },
  { color: 0xa38f46, look: 'grass' },
  { color: 0x8c8474, look: 'dirt' },
  { color: 0xbcb39c, look: 'stone' },
  { color: 0x8f918d, look: 'brick' },
  { color: 0x9a7b4c, look: 'dirt' },
  { color: 0x8a8a84, look: 'plaster' },
  { color: 0xcfae72, look: 'dirt' },
  { color: 0x9a7a55, look: 'wood' },
  { color: 0x4d8a78, look: 'plaster' },
  { color: 0xcfe6ee, look: 'plaster' },
];

/** A point of the bot graph before linking (see nav.ts). */
export interface NavNode {
  x: number;
  y: number;
  z: number;
  /** One-way moves: a pad's launch or a drop. */
  jumps: number[];
}

/** Launch velocity (local up and forward) of a pad that lifts `rise` m and carries `dist` m. */
export function padLaunch(rise: number, dist: number, over = 1.5): { up: number; on: number } {
  const up = Math.sqrt(2 * GRAVITY * (rise + over));
  const fall = Math.sqrt(2 * GRAVITY * over);
  return { up, on: (dist * GRAVITY) / (up + fall) };
}

/** Everything the island is made of, collected while the places build themselves. */
export class Kit {
  readonly boxes: Box[] = [];
  readonly scenery: SceneryDef[] = [];
  readonly pads: PadDef[] = [];
  readonly nodes: NavNode[] = [];
  readonly places: PlaceDef[] = [];
  readonly loot: Vec3[] = [];
  /** Per loot spot: 0 in the open, 1 indoors, 2 hidden or hard to reach (better guns). */
  readonly lootRank: number[] = [];
  readonly ground = new Uint8Array(CELLS * CELLS);
  private readonly taken = new Uint8Array(RES_N * RES_N);
  readonly rng = new Prng(3301);

  frame(ox: number, oz: number, rot = 0): Frame {
    return new Frame(this, ox, oz, ((rot % 4) + 4) % 4);
  }

  cellAt(x: number, z: number): number {
    const cx = Math.floor((x + HALF) / CELL);
    const cz = Math.floor((z + HALF) / CELL);
    if (cx < 0 || cz < 0 || cx >= CELLS || cz >= CELLS) return Ground.water;
    return this.ground[cz * CELLS + cx] as number;
  }

  /** Paints the ground cells whose middle lies in the rectangle (water stays water). */
  paint(x0: number, z0: number, x1: number, z1: number, surface: number, force = false): void {
    for (let cz = 0; cz < CELLS; cz++) {
      const z = -HALF + (cz + 0.5) * CELL;
      if (z < z0 || z > z1) continue;
      for (let cx = 0; cx < CELLS; cx++) {
        const x = -HALF + (cx + 0.5) * CELL;
        if (x < x0 || x > x1) continue;
        const i = cz * CELLS + cx;
        if (force || this.ground[i] !== Ground.water) this.ground[i] = surface;
      }
    }
  }

  /** Marks a rectangle as built on (while `softly`: by scattered trees and boulders). */
  reserve(x0: number, z0: number, x1: number, z1: number): void {
    const a = Math.max(0, Math.floor((x0 + HALF) / RES));
    const b = Math.min(RES_N - 1, Math.floor((x1 + HALF) / RES));
    const c = Math.max(0, Math.floor((z0 + HALF) / RES));
    const d = Math.min(RES_N - 1, Math.floor((z1 + HALF) / RES));
    const mark = this.softly ? SOFT : HARD;
    for (let j = c; j <= d; j++) {
      for (let i = a; i <= b; i++) {
        const k = j * RES_N + i;
        if (!this.taken[k] || mark === HARD) this.taken[k] = mark;
      }
    }
  }

  /** Nothing is built within `r` m of the point (`overScatter`: trees and boulders aside). */
  free(x: number, z: number, r = 1, overScatter = false): boolean {
    const a = Math.floor((x - r + HALF) / RES);
    const b = Math.floor((x + r + HALF) / RES);
    const c = Math.floor((z - r + HALF) / RES);
    const d = Math.floor((z + r + HALF) / RES);
    if (a < 0 || c < 0 || b >= RES_N || d >= RES_N) return false;
    for (let j = c; j <= d; j++) {
      for (let i = a; i <= b; i++) {
        const t = this.taken[j * RES_N + i];
        if (t === HARD || (t === SOFT && !overScatter)) return false;
      }
    }
    return true;
  }

  /** Reservations count as scattered (trees, boulders) while true. */
  softly = false;
  /** What the scatter put where: its boxes and scenery by index range (see clearing.ts). */
  readonly scattered: {
    x: number;
    z: number;
    boxes: [number, number];
    scenery: [number, number];
  }[] = [];

  place(id: string, name: string, x: number, z: number, radius: number, y = 0): void {
    this.places.push({ id, name, pos: { x, y, z }, radius });
  }
}

/** A local coordinate frame: an origin on the map and a rotation in quarter turns. */
export class Frame {
  constructor(
    readonly kit: Kit,
    private readonly ox: number,
    private readonly oz: number,
    private readonly rot: number,
  ) {}

  sub(x: number, z: number, rot = 0): Frame {
    return new Frame(this.kit, this.wx(x, z), this.wz(x, z), (this.rot + rot + 4) % 4);
  }

  wx(x: number, z: number): number {
    const r = this.rot;
    return this.ox + (r === 0 ? x : r === 1 ? -z : r === 2 ? -x : z);
  }

  wz(x: number, z: number): number {
    const r = this.rot;
    return this.oz + (r === 0 ? z : r === 1 ? x : r === 2 ? -z : -x);
  }

  /** A local direction on the map. */
  dir(x: number, z: number): [number, number] {
    return [this.wx(x, z) - this.ox, this.wz(x, z) - this.oz];
  }

  private span(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const ax = this.wx(x0, z0);
    const az = this.wz(x0, z0);
    const bx = this.wx(x1, z1);
    const bz = this.wz(x1, z1);
    return {
      min: { x: Math.min(ax, bx), y: Math.min(y0, y1), z: Math.min(az, bz) },
      max: { x: Math.max(ax, bx), y: Math.max(y0, y1), z: Math.max(az, bz) },
    };
  }

  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: number,
    look: BoxLook = 'plaster',
    material: Material = 'wall',
    top = color,
  ): void {
    const s = this.span(x0, y0, z0, x1, y1, z1);
    this.kit.boxes.push({ ...s, material, color, topColor: top, look });
    if (y0 < 2.2) this.kit.reserve(s.min.x - 0.6, s.min.z - 0.6, s.max.x + 0.6, s.max.z + 0.6);
  }

  /** Collides and shades, is not drawn (a scenery shape shows what is there). */
  hidden(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const s = this.span(x0, y0, z0, x1, y1, z1);
    this.kit.boxes.push({ ...s, material: 'wall', hidden: true });
    if (y0 < 2.2) this.kit.reserve(s.min.x - 0.6, s.min.z - 0.6, s.max.x + 0.6, s.max.z + 0.6);
  }

  slab(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: number,
    glow?: number,
  ): void {
    const s = this.span(x0, y0, z0, x1, y1, z1);
    this.kit.scenery.push(
      glow === undefined ? { kind: 'slab', ...s, color } : { kind: 'slab', ...s, color, glow },
    );
  }

  lump(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: number,
  ): void {
    this.kit.scenery.push({ kind: 'lump', ...this.span(x0, y0, z0, x1, y1, z1), color });
  }

  cyl(x: number, z: number, y0: number, y1: number, r: number, color: number, top?: number): void {
    const c: SceneryDef = {
      kind: 'cylinder',
      x: this.wx(x, z),
      z: this.wz(x, z),
      y0,
      y1,
      r,
      color,
    };
    if (top !== undefined) c.top = top;
    this.kit.scenery.push(c);
  }

  /** A pitched roof; `along` is the ridge's local axis. */
  gable(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    along: 'x' | 'z',
    color: number,
    end: number,
  ): void {
    const turned = this.rot % 2 === 1;
    const axis = turned ? (along === 'x' ? 'z' : 'x') : along;
    this.kit.scenery.push({
      kind: 'gable',
      ...this.span(x0, y0, z0, x1, y1, z1),
      axis,
      color,
      end,
    });
  }

  /** A jump pad on the floor at `y`, launching `up` m/s and `on` m/s along local (dx, dz). */
  pad(x: number, z: number, y: number, up: number, on: number, dx: number, dz: number): void {
    const s = this.span(x - 0.5, y, z - 0.5, x + 0.5, y + 0.25, z + 0.5);
    const [lx, lz] = this.dir(dx * on, dz * on);
    this.kit.pads.push({ ...s, launch: { x: lx, y: up, z: lz } });
    // Room around a pad: no rock or tree may crowd its run-up (bots path onto it).
    this.kit.reserve(s.min.x - 3.5, s.min.z - 3.5, s.max.x + 3.5, s.max.z + 3.5);
  }

  node(x: number, z: number, y = 0): number {
    this.kit.nodes.push({ x: this.wx(x, z), y, z: this.wz(x, z), jumps: [] });
    return this.kit.nodes.length - 1;
  }

  jump(from: number, to: number): void {
    (this.kit.nodes[from] as NavNode).jumps.push(to);
  }

  /** A loot spot; `rank` 0 open, 1 indoors, 2 hidden or hard to reach. */
  loot(x: number, z: number, y = 0, rank = 0): void {
    this.kit.loot.push({ x: this.wx(x, z), y, z: this.wz(x, z) });
    this.kit.lootRank.push(rank);
  }

  paint(x0: number, z0: number, x1: number, z1: number, surface: number, force = false): void {
    const s = this.span(x0, 0, z0, x1, 0, z1);
    this.kit.paint(s.min.x, s.min.z, s.max.x, s.max.z, surface, force);
  }

  reserve(x0: number, z0: number, x1: number, z1: number): void {
    const s = this.span(x0, 0, z0, x1, 0, z1);
    this.kit.reserve(s.min.x, s.min.z, s.max.x, s.max.z);
  }
}
