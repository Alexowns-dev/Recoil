import type { Prng } from '../../sim/prng';
import type { Frame } from './kit';

/**
 * Cover pieces for the open land (playtest 2026-11-13: "some areas are too open and empty").
 * Every piece is real collision: plain boxes, or a hidden collider under a scenery shape
 * (hedges, drifts, bales), like the trees. Low pieces (1.1-1.3 m) hide a crouching body,
 * high ones (1.9 m and up) a standing one. Each piece builds around its frame's origin and
 * first asks its site whether the whole footprint is free; then it builds or does nothing.
 * Material "wall" throughout: their low tops on the ground are reachable anyway, so the
 * reachability check may leave them out.
 */
export class Site {
  constructor(
    readonly f: Frame,
    readonly r: Prng,
    private readonly clear: (x0: number, z0: number, x1: number, z1: number) => boolean,
  ) {}

  /** The local rectangle is free to build on (map checks: see cover.ts). */
  fits(x0: number, z0: number, x1: number, z1: number): boolean {
    const ax = this.f.wx(x0, z0);
    const az = this.f.wz(x0, z0);
    const bx = this.f.wx(x1, z1);
    const bz = this.f.wz(x1, z1);
    return this.clear(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.r.next() * list.length)] as T;
  }

  /** The first length of `lengths` whose footprint (-l/2..l/2 by -d..d) fits, or 0. */
  length(lengths: readonly number[], d: number): number {
    for (const l of lengths) if (this.fits(-l / 2, -d, l / 2, d)) return l;
    return 0;
  }
}

export type Piece = (s: Site) => boolean;

const DRYSTONE = [0x8f8778, 0x9a9282, 0x857d6e];
const HEDGE = [0x3f7a34, 0x4a8a3c, 0x386e30];
const AUTUMN_HEDGE = [0xa86a2c, 0x8a7a34, 0xb0582a];
const SANDSTONE = [0xc9a56a, 0xbf9a5e, 0xd2b07a];
const CONCRETE = 0xb3afa4;
const BALE = 0xd6b65a;
const WOOD = 0x8a6c44;

/** A dry-stone wall at crouch height, sometimes with a short return at one end. */
export const wall: Piece = (s) => {
  const len = s.length([8, 6, 4], 0.4);
  if (!len) return false;
  const color = s.pick(DRYSTONE);
  const h = 1.15 + s.r.next() * 0.2;
  s.f.box(-len / 2, 0, -0.35, len / 2, h, 0.35, color, 'stone');
  const end = s.r.next() < 0.5 ? -len / 2 : len / 2 - 0.7;
  if (s.r.next() < 0.6 && s.fits(end, 0.35, end + 0.7, 3.5)) {
    s.f.box(end, 0, 0.35, end + 0.7, h, 3.5, color, 'stone');
  }
  return true;
};

function hedgeOf(colors: readonly number[]): Piece {
  return (s) => {
    const len = s.length([7, 5, 3.5], 0.9);
    if (!len) return false;
    s.f.hidden(-len / 2, 0, -0.55, len / 2, 1.9, 0.55);
    const n = Math.ceil(len / 2.2);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + ((i + 0.5) * len) / n;
      const h = 2.0 + s.r.next() * 0.35;
      s.f.lump(x - 1.35, -0.1, -0.8, x + 1.35, h, 0.8, s.pick(colors));
    }
    return true;
  };
}

/** A hedge row as tall as a body. */
export const hedge = hedgeOf(HEDGE);
export const autumnHedge = hedgeOf(AUTUMN_HEDGE);

/** The corner of a roofless cottage: a window wall and a broken side wall. */
export const ruin: Piece = (s) => {
  if (!s.fits(-3.2, -3.8, 3.2, 0.5)) return false;
  const c = s.pick(DRYSTONE) + 0x101008;
  s.f.box(-3, 0, -0.25, -0.7, 2.8, 0.25, c, 'stone');
  s.f.box(-0.7, 0, -0.25, 0.7, 1.0, 0.25, c, 'stone');
  s.f.box(-0.7, 2.0, -0.25, 0.7, 2.8, 0.25, c, 'stone');
  s.f.box(0.7, 0, -0.25, 1.9, 2.8, 0.25, c, 'stone');
  s.f.box(1.9, 0, -0.25, 3, 1.5, 0.25, c, 'stone');
  s.f.box(-3, 0, -3.6, -2.5, 2.2, -0.25, c, 'stone');
  s.f.box(0.6, 0, -2.6, 1.5, 0.55, -1.8, c - 0x101010, 'stone');
  return true;
};

/** Two or three boulders, some as tall as a body. */
export function boulders(tint: number, size = 1): Piece {
  return (s) => {
    const reach = 2.6 * size;
    if (!s.fits(-reach, -reach, reach, reach)) return false;
    const n = 2 + Math.floor(s.r.next() * 2);
    for (let i = 0; i < n; i++) {
      const w = (0.7 + s.r.next() * 0.7) * size;
      const d = (0.7 + s.r.next() * 0.7) * size;
      const h = (i === 0 ? 1.7 + s.r.next() * 0.8 : 0.9 + s.r.next() * 0.9) * size;
      const ox = i === 0 ? 0 : (s.r.next() - 0.5) * 2.2 * size;
      const oz = i === 0 ? 0 : (s.r.next() - 0.5) * 2.2 * size;
      const x0 = Math.max(-reach, ox - w);
      const z0 = Math.max(-reach, oz - d);
      s.f.box(
        x0,
        0,
        z0,
        Math.min(reach, ox + w),
        h,
        Math.min(reach, oz + d),
        tint - (i % 2) * 0x080808,
        'plaster',
      );
    }
    return true;
  };
}

/** A fallen trunk at crouch height with its root plate standing up at one end. */
export function log(bark: number, roots = true): Piece {
  return (s) => {
    const len = s.length([7, 5.5, 4], 1.2);
    if (!len) return false;
    s.f.box(-len / 2, 0, -0.45, len / 2, 0.95, 0.45, bark, 'wood');
    if (roots) s.f.box(len / 2, 0, -1.1, len / 2 + 0.5, 2.0, 1.1, 0x6b5238, 'dirt');
    return true;
  };
}

/** Round hay bales in a row. */
export const roundBales: Piece = (s) => {
  const n = 2 + Math.floor(s.r.next() * 2);
  const half = n * 1.0;
  if (!s.fits(-half, -1, half, 1)) return false;
  for (let i = 0; i < n; i++) {
    const x = -half + 1 + i * 2;
    s.f.cyl(x, 0, 0, 1.6, 0.85, BALE, 0xc9a64a);
    s.f.hidden(x - 0.62, 0, -0.62, x + 0.62, 1.6, 0.62);
  }
  return true;
};

/** Square bales stacked two high: a step to climb and cover for a standing body. */
export const baleStack: Piece = (s) => {
  if (!s.fits(-2.1, -0.6, 2.1, 0.6)) return false;
  for (let i = 0; i < 3; i++) {
    const x = -2.05 + i * 1.37;
    s.f.box(x, 0, -0.55, x + 1.3, 1.0, 0.55, BALE - (i % 2) * 0x0a0a04, 'dirt');
  }
  for (let i = 0; i < 2; i++) {
    const x = -1.37 + i * 1.37;
    s.f.box(x, 1.0, -0.55, x + 1.3, 2.0, 0.55, BALE + 0x060604, 'dirt');
  }
  return true;
};

/** A drift of snow banked up as high as a crouching body. */
export const drift: Piece = (s) => {
  const len = s.length([6, 4.5], 1.4);
  if (!len) return false;
  s.f.hidden(-len / 2, 0, -0.8, len / 2, 1.3, 0.8);
  s.f.lump(-len / 2 - 0.6, -0.3, -1.3, len / 2 + 0.6, 1.55, 1.3, 0xeef3f4);
  return true;
};

/** A hunter's hide: three plank walls to crouch behind. */
export const hide: Piece = (s) => {
  if (!s.fits(-1.5, -1.5, 1.5, 1.3)) return false;
  s.f.box(-1.4, 0, -1.4, 1.4, 1.3, -1.1, 0x7a5c3c, 'wood');
  s.f.box(-1.4, 0, -1.1, -1.1, 1.3, 1.2, 0x7a5c3c, 'wood');
  s.f.box(1.1, 0, -1.1, 1.4, 1.3, 1.2, 0x7a5c3c, 'wood');
  s.f.slab(-1.5, 1.3, -1.5, 1.5, 1.42, -1.0, 0xeef3f4);
  return true;
};

/** A rowboat pulled up and turned over. */
export const boat: Piece = (s) => {
  if (!s.fits(-2.2, -1, 2.2, 1.6)) return false;
  const paint = s.pick([0x3f6f9a, 0xb5483a, 0xe8e2d4, 0x4f8a5a]);
  s.f.box(-2, 0, -0.8, 2, 1.05, 0.8, paint, 'wood');
  s.f.slab(-2.1, 1.05, -0.08, 2.1, 1.2, 0.08, 0x5a4632);
  s.f.slab(-0.9, 0, 1.0, 1.3, 0.08, 1.2, 0x9a7a55);
  return true;
};

/** A concrete breakwater block with two cubes tumbled beside it. */
export const breakwater: Piece = (s) => {
  if (!s.fits(-3.1, -0.5, 3.1, 2)) return false;
  s.f.box(-3, 0, -0.45, 3, 1.2, 0.45, CONCRETE, 'plaster');
  s.f.box(-1.4, 0, 0.7, -0.2, 1.2, 1.9, CONCRETE - 0x0a0a0a, 'plaster');
  s.f.box(1.0, 0, 0.8, 2.0, 1.0, 1.8, CONCRETE - 0x060606, 'plaster');
  return true;
};

/** A sandstone arch, or a broken column with its fallen drum. */
export const pillar: Piece = (s) => {
  const c = s.pick(SANDSTONE);
  if (s.r.next() < 0.5) {
    if (!s.fits(-2.7, -0.7, 2.7, 0.7)) return false;
    s.f.box(-2.6, 0, -0.6, -1.4, 3.4, 0.6, c, 'stone');
    s.f.box(1.4, 0, -0.6, 2.6, 3.4, 0.6, c, 'stone');
    s.f.box(-2.8, 3.4, -0.7, 2.8, 4.1, 0.7, c + 0x080808, 'stone');
    return true;
  }
  if (!s.fits(-0.8, -0.8, 3.6, 0.8)) return false;
  s.f.box(-0.7, 0, -0.7, 0.7, 2.6 + s.r.next(), 0.7, c, 'stone');
  s.f.box(1.3, 0, -0.6, 3.5, 1.2, 0.6, c - 0x080808, 'stone');
  return true;
};

/** A wall half buried in the sand. */
export const sunkenWall: Piece = (s) => {
  if (!s.fits(-3.2, -1, 3.4, 1)) return false;
  const c = s.pick(SANDSTONE);
  s.f.box(-3, 0, -0.4, -0.5, 1.9, 0.4, c, 'stone');
  s.f.box(0.6, 0, -0.4, 3.2, 1.3, 0.4, c, 'stone');
  s.f.lump(-3.4, -0.4, -1, 3.4, 0.7, 1, 0xcfae72);
  return true;
};

/** A broken-down cart under a cloth cover. */
export const cart: Piece = (s) => {
  if (!s.fits(-1.8, -1.1, 1.8, 1.1)) return false;
  const cloth = s.pick([0xd8c8a8, 0xb5483a, 0x3f6f9a]);
  s.f.box(-1.6, 0.35, -0.85, 1.6, 1.25, 0.85, WOOD, 'wood');
  for (const z of [-0.95, 0.85]) s.f.slab(-1.3, 0, z, -0.3, 1.0, z + 0.1, 0x4c3a28);
  s.f.box(0.6, 0, -0.85, 1.6, 0.35, 0.85, 0xcfae72, 'dirt');
  s.f.gable(-1.5, 1.25, -0.9, 1.5, 2.3, 0.9, 'x', cloth, cloth - 0x101010);
  s.f.hidden(-1.4, 1.25, -0.7, 1.4, 2.0, 0.7);
  return true;
};

/** Concrete road barriers in a broken line. */
export const barriers: Piece = (s) => {
  if (!s.fits(-4.6, -0.4, 4.6, 0.4)) return false;
  for (const x of [-4.5, -1.3, 1.9]) {
    s.f.box(x, 0, -0.35, x + 2.6, 1.05, 0.35, 0xc2beb2, 'plaster');
  }
  return true;
};

/** Two blast walls, offset, as tall as a body and more. */
export const blastWalls: Piece = (s) => {
  if (!s.fits(-2.6, -0.4, 5.6, 3.4)) return false;
  s.f.box(-2.5, 0, -0.3, 2.5, 2.6, 0.3, 0x9a9890, 'plaster');
  s.f.box(0.5, 0, 2.7, 5.5, 2.6, 3.3, 0x9a9890, 'plaster');
  return true;
};

/** Crates in a pile, one on top. */
export const crateStack: Piece = (s) => {
  if (!s.fits(-1.9, -0.7, 1.9, 0.7)) return false;
  for (const x of [-1.85, -0.6, 0.65]) {
    s.f.box(x, 0, -0.6, x + 1.2, 1.2, 0.6, 0x9a7a4e, 'wood');
  }
  s.f.box(-1.2, 1.2, -0.55, -0.1, 2.3, 0.55, 0x8a6c44, 'wood');
  return true;
};

/** A ring of sandbags open at the back. */
export const sandbags: Piece = (s) => {
  if (!s.fits(-1.9, -0.4, 1.9, 2.1)) return false;
  s.f.box(-1.8, 0, -0.3, 1.8, 1.15, 0.3, 0xa89a6a, 'dirt');
  s.f.box(-1.8, 0, 0.3, -1.2, 1.15, 2, 0xa89a6a, 'dirt');
  s.f.box(1.2, 0, 0.3, 1.8, 1.15, 2, 0xa89a6a, 'dirt');
  return true;
};

/** A stone planter with shrubs. */
export const planterBed: Piece = (s) => {
  if (!s.fits(-1.4, -0.6, 1.4, 0.6)) return false;
  s.f.box(-1.3, 0, -0.5, 1.3, 1.0, 0.5, 0xa59d8a, 'stone');
  s.f.lump(-1.2, 0.9, -0.45, 1.2, 1.7, 0.45, s.pick(HEDGE));
  return true;
};
