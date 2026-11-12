import type { Frame } from './kit';

/**
 * Life inside the houses and along the streets (v4 M37 playtest: "houses, streets and squares
 * feel empty and boring"). Furniture stands in the corners of a storey, away from the doors in
 * the middle of the walls and from the paths through the middle (bot routes and loot stay
 * free); big pieces collide, small ones are scenery. Streets get benches, bins, planters,
 * parked cars and barrels. Each piece is a handful of boxes merged into its chunk's mesh.
 */

const WOOD = 0x8a6440;
const DARK_WOOD = 0x5d4633;
const FABRICS = [0x7a3b3b, 0x3f5f7a, 0x6d7d55, 0x8a6c9a, 0xb08a4a] as const;
const CAR_PAINT = [0xb5483a, 0x3f6f9a, 0xe8e2d4, 0x4f8a5a, 0x2e3438, 0xc9a23a] as const;

function pick<T>(f: Frame, list: readonly T[]): T {
  return list[Math.floor(f.kit.rng.next() * list.length)] as T;
}

/** A table with two chairs, its corner at (x, z) (local), reaching +x and +z. */
function dining(f: Frame, x: number, z: number, y: number): void {
  f.box(x + 0.6, y + 0.7, z + 0.4, x + 2.0, y + 0.78, z + 1.3, WOOD, 'wood', 'platform');
  for (const [lx, lz] of [
    [0.7, 0.5],
    [1.9, 0.5],
    [0.7, 1.2],
    [1.9, 1.2],
  ] as const) {
    f.slab(x + lx - 0.04, y, z + lz - 0.04, x + lx + 0.04, y + 0.7, z + lz + 0.04, DARK_WOOD);
  }
  f.hidden(x + 0.65, y, z + 0.45, x + 1.95, y + 0.7, z + 1.25);
  for (const cx of [0.95, 1.65]) {
    f.slab(x + cx - 0.22, y + 0.42, z + 1.5, x + cx + 0.22, y + 0.48, z + 1.9, WOOD);
    f.slab(x + cx - 0.22, y + 0.48, z + 1.86, x + cx + 0.22, y + 0.98, z + 1.92, WOOD);
  }
}

/** A tall shelf against a wall: boards and a few colored boxes on them. */
function shelf(f: Frame, x0: number, z0: number, x1: number, z1: number, y: number): void {
  f.box(x0, y, z0, x1, y + 1.9, z1, DARK_WOOD, 'wood', 'platform');
  const along = x1 - x0 > z1 - z0;
  for (let i = 0; i < 3; i++) {
    const t = 0.25 + i * 0.25;
    const c = pick(f, FABRICS);
    const lx = along ? x0 + (x1 - x0) * t : x0 + (x1 - x0) / 2;
    const lz = along ? z0 + (z1 - z0) / 2 : z0 + (z1 - z0) * t;
    f.slab(lx - 0.15, y + 1.9, lz - 0.12, lx + 0.15, y + 2.15, lz + 0.12, c);
  }
}

/** A bed (upstairs) or a sofa (downstairs) in a corner, along x. */
function rest(f: Frame, x: number, z: number, y: number, bed: boolean): void {
  const c = pick(f, FABRICS);
  if (bed) {
    f.box(x, y, z, x + 2.1, y + 0.5, z + 1.2, WOOD, 'wood', 'platform');
    f.slab(x + 0.05, y + 0.5, z + 0.05, x + 1.6, y + 0.6, z + 1.15, c);
    f.slab(x + 1.65, y + 0.5, z + 0.2, x + 2.05, y + 0.66, z + 1.0, 0xe8e2d4);
  } else {
    f.box(x, y, z, x + 2.2, y + 0.45, z + 0.9, c, 'plaster', 'platform');
    f.box(x, y + 0.45, z, x + 2.2, y + 0.95, z + 0.25, c, 'plaster', 'platform');
  }
}

/** A potted plant and a standing lamp. */
function corner(f: Frame, x: number, z: number, y: number): void {
  f.cyl(x, z, y, y + 0.45, 0.22, 0x9a5a44);
  f.lump(x - 0.45, y + 0.4, z - 0.45, x + 0.45, y + 1.3, z + 0.45, 0x4f8a3c);
  f.slab(x + 0.8 - 0.03, y, z - 0.03, x + 0.8 + 0.03, y + 1.6, z + 0.03, 0x3a3a3c);
  f.slab(x + 0.8 - 0.2, y + 1.6, z - 0.2, x + 0.8 + 0.2, y + 1.85, z + 0.2, 0xffe2a0, 1.3);
}

/**
 * Furniture for one storey of a building on 0..w, 0..d (inner walls at `t`), floor at `y`.
 * Small rooms get less. `upstairs` puts beds instead of sofas.
 */
export function furnish(
  f: Frame,
  w: number,
  d: number,
  t: number,
  y: number,
  upstairs: boolean,
): void {
  if (w < 6 || d < 6) return;
  const r = f.kit.rng.next();
  // A rug under the middle (flat, nothing to trip on).
  f.slab(w * 0.3, y + 0.005, d * 0.3, w * 0.7, y + 0.02, d * 0.7, pick(f, FABRICS));
  shelf(f, t + 0.1, t + 0.1, t + 1.7, t + 0.55, y);
  rest(f, w - t - 2.3, d - t - 1.3, y, upstairs);
  if (r < 0.75) dining(f, t + 0.1, d - t - 2.1, y);
  corner(f, w - t - 1.3, t + 0.5, y);
}

/** A bench, along local x. */
export function bench(f: Frame, x: number, z: number): void {
  f.box(x, 0.4, z, x + 1.8, 0.48, z + 0.5, WOOD, 'wood', 'platform');
  f.box(x, 0.48, z + 0.42, x + 1.8, 0.9, z + 0.5, WOOD, 'wood');
  for (const lx of [0.15, 1.55])
    f.box(x + lx, 0, z + 0.05, x + lx + 0.1, 0.4, z + 0.45, 0x3a3a3c, 'plaster');
}

/** A litter bin. */
export function bin(f: Frame, x: number, z: number): void {
  f.cyl(x, z, 0, 0.9, 0.28, 0x4f6a5a, 0x2e3438);
  f.hidden(x - 0.22, 0, z - 0.22, x + 0.22, 0.9, z + 0.22);
}

/** A raised flower bed. */
export function planter(f: Frame, x: number, z: number, w = 2.4, d = 1.2): void {
  f.box(x, 0, z, x + w, 0.45, z + d, 0xa59d8a, 'stone', 'platform');
  f.box(x + 0.1, 0.45, z + 0.1, x + w - 0.1, 0.5, z + d - 0.1, 0x6b4a32, 'dirt', 'platform');
  const flowers = [0xd8423f, 0xffc94a, 0xd2cdd8, 0xbd7288];
  for (let i = 0; i < Math.round(w * 2); i++) {
    const fx = x + 0.3 + (i / Math.round(w * 2)) * (w - 0.6);
    f.lump(
      fx - 0.25,
      0.5,
      z + 0.2,
      fx + 0.25,
      0.95,
      z + d - 0.2,
      i % 3 ? 0x4f8a3c : pick(f, flowers),
    );
  }
}

/** A parked car along local x: body, cabin, windows and wheels. Cover in the street. */
export function car(f: Frame, x: number, z: number): void {
  // Only where nothing stands yet (a pad, a door, a stall): parked, not crashed.
  for (const [cx, cz] of [
    [x, z],
    [x + 4.2, z],
    [x, z + 1.8],
    [x + 4.2, z + 1.8],
    [x + 2.1, z + 0.9],
  ] as const) {
    if (!f.kit.free(f.wx(cx, cz), f.wz(cx, cz), 1.5)) return;
  }
  f.reserve(x - 1, z - 1, x + 5.2, z + 2.8);
  const paint = pick(f, CAR_PAINT);
  f.box(x, 0.3, z, x + 4.2, 1.1, z + 1.8, paint, 'plaster', 'platform');
  f.box(x + 1.0, 1.1, z + 0.12, x + 3.1, 1.7, z + 1.68, paint, 'plaster', 'platform');
  f.slab(x + 1.05, 1.15, z + 0.1, x + 3.05, 1.6, z + 0.12, 0x2a3440);
  f.slab(x + 1.05, 1.15, z + 1.68, x + 3.05, 1.6, z + 1.7, 0x2a3440);
  f.slab(x + 3.1, 1.15, z + 0.2, x + 3.12, 1.6, z + 1.6, 0x2a3440);
  for (const [wx, wz] of [
    [0.8, -0.02],
    [3.4, -0.02],
    [0.8, 1.72],
    [3.4, 1.72],
  ] as const) {
    f.slab(x + wx - 0.35, 0, z + wz, x + wx + 0.35, 0.65, z + wz + 0.1, 0x1c1c1e);
  }
  f.slab(x - 0.02, 0.6, z + 0.25, x, 0.8, z + 0.55, 0xfff0c0, 1.3);
  f.slab(x - 0.02, 0.6, z + 1.25, x, 0.8, z + 1.55, 0xfff0c0, 1.3);
  f.slab(x + 4.2, 0.6, z + 0.25, x + 4.22, 0.8, z + 0.55, 0xd8342c, 1.2);
  f.slab(x + 4.2, 0.6, z + 1.25, x + 4.22, 0.8, z + 1.55, 0xd8342c, 1.2);
}

/** A few barrels. */
export function barrels(f: Frame, x: number, z: number, n = 3): void {
  const colors = [0x3f6f9a, 0xb5483a, 0x4f8a5a, 0x8a8f94];
  for (let i = 0; i < n; i++) {
    const bx = x + (i % 2) * 0.75;
    const bz = z + Math.floor(i / 2) * 0.75;
    f.cyl(bx, bz, 0, 1.1, 0.32, pick(f, colors), 0x3a3a3c);
    f.hidden(bx - 0.25, 0, bz - 0.25, bx + 0.25, 1.1, bz + 0.25);
  }
}
