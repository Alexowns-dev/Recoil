import type { BoxLook } from '../../sim/types';
import { furnish } from './furniture';
import { padLaunch, type Frame } from './kit';

/** m from floor to floor in the island's buildings. */
export const FLOOR_H = 3.4;
/** m of wall thickness. */
const T = 0.4;
const SLAB = 0.3;
/** m a balcony reaches out from its wall (a pad's landing needs the room). */
const BALCONY = 3.8;
const GRAVITY = 22;
const PAD_OVER = 1.6;

export type Side = 's' | 'n' | 'w' | 'e';

interface Opening {
  from: number;
  to: number;
  /** m above the wall's foot where the opening starts and ends. */
  sill: number;
  head: number;
}

/** A wall along local x (at z = c) or z (at x = c), `T` thick, with openings. */
function wallRun(
  f: Frame,
  along: 'x' | 'z',
  a0: number,
  a1: number,
  c: number,
  y0: number,
  y1: number,
  openings: Opening[],
  color: number,
  look: BoxLook,
): void {
  const emit = (a: number, b: number, ya: number, yb: number): void => {
    if (b - a < 0.05 || yb - ya < 0.05) return;
    if (along === 'x') f.box(a, ya, c, b, yb, c + T, color, look);
    else f.box(c, ya, a, c + T, yb, b, color, look);
  };
  const sorted = [...openings].sort((p, q) => p.from - q.from);
  let at = a0;
  for (const o of sorted) {
    emit(at, o.from, y0, y1);
    emit(o.from, o.to, y0, y0 + o.sill);
    emit(o.from, o.to, y0 + o.head, y1);
    at = o.to;
  }
  emit(at, a1, y0, y1);
}

/**
 * Where a lift pad stands and how it launches: `edge` m in front of the ledge it lands on,
 * so that from anywhere on the pad the body rises past the ledge first and comes down on it.
 */
export function liftSpec(rise: number): { edge: number; up: number; on: number; reach: number } {
  const up = Math.sqrt(2 * GRAVITY * (rise + PAD_OVER));
  const fall = Math.sqrt(2 * GRAVITY * PAD_OVER);
  const ratio = (up - fall) / (up + fall);
  const edge = (1.5 + 1.8 * ratio) / (1 - ratio);
  const reach = edge + 1.8;
  return { edge, up, on: padLaunch(rise, reach, PAD_OVER).on, reach };
}

/**
 * A pad on the floor at `y` that lifts onto a ledge `rise` m higher whose rim is at
 * (x, z); the pad stands back from it along (-dx, -dz). Returns the bot nodes [pad, landing].
 */
export function lift(
  f: Frame,
  x: number,
  z: number,
  y: number,
  rise: number,
  dx: number,
  dz: number,
): [number, number] {
  const s = liftSpec(rise);
  const px = x - dx * s.edge;
  const pz = z - dz * s.edge;
  f.pad(px, pz, y, s.up, s.on, dx, dz);
  const a = f.node(px, pz, y);
  const b = f.node(x + dx * 1.8, z + dz * 1.8, y + rise);
  f.jump(a, b);
  return [a, b];
}

export interface BuildingOpts {
  w: number;
  d: number;
  floors?: number;
  /** m per floor. */
  h?: number;
  color: number;
  look?: BoxLook;
  roof?: 'flat' | 'gable' | 'open';
  roofColor?: number;
  /** Sides with a door on the ground floor (s: z = 0, n: z = d, w: x = 0, e: x = w). */
  doors?: string;
  doorW?: number;
  doorH?: number;
  windows?: boolean;
  /** Furniture in each storey (v4 M37; default: houses with windows). */
  furnished?: boolean;
  floorColor?: number;
  /** Side of the balcony upstairs (two floors and up); a pad lifts onto it. */
  balcony?: Side;
  /** A second pad on the balcony lifts onto the flat roof. */
  roofAccess?: boolean;
  /** A low wall around a flat roof. */
  parapet?: boolean;
  /** A chimney on a pitched roof (default: some houses). */
  chimney?: boolean;
}

/** Local helpers per side: the wall's line and the outward direction. */
function sideInfo(side: Side, w: number, d: number) {
  if (side === 's') return { along: 'x' as const, c: 0, len: w, out: [0, -1] as const, edge: 0 };
  if (side === 'n') return { along: 'x' as const, c: d - T, len: w, out: [0, 1] as const, edge: d };
  if (side === 'w') return { along: 'z' as const, c: 0, len: d, out: [-1, 0] as const, edge: 0 };
  return { along: 'z' as const, c: w - T, len: d, out: [1, 0] as const, edge: w };
}

/** A point `a` along a side's wall, `off` m outside it (negative: inside). */
function sidePoint(side: Side, w: number, d: number, a: number, off: number): [number, number] {
  const s = sideInfo(side, w, d);
  return s.along === 'x' ? [a, s.edge + s.out[1] * off] : [s.edge + s.out[0] * off, a];
}

/**
 * A building on the local rectangle 0..w, 0..d: walls with doors and windows, floors,
 * a roof, bot nodes at doors and in rooms, loot spots; from two floors up a balcony with
 * a lift pad, the way up for everyone (a recoil jump works too).
 */
export function building(f: Frame, o: BuildingOpts): void {
  const { w, d, color } = o;
  const floors = o.floors ?? 1;
  const h = o.h ?? FLOOR_H;
  const look = o.look ?? 'plaster';
  const doors = o.doors ?? 's';
  const doorW = o.doorW ?? 1.8;
  const doorH = Math.min(o.doorH ?? 2.4, h - 0.4);
  const windows = o.windows ?? true;
  const balcony: Side | null =
    floors >= 2 ? (o.balcony ?? (doors.includes('n') ? 's' : 'n')) : null;
  const top = floors * h;
  f.reserve(-1, -1, w + 1, d + 1);

  for (let k = 0; k < floors; k++) {
    const y0 = k * h;
    for (const side of ['s', 'n', 'w', 'e'] as const) {
      const s = sideInfo(side, w, d);
      const open: Opening[] = [];
      const mid = s.len / 2;
      const door = (k === 0 && doors.includes(side)) || (k === 1 && side === balcony);
      if (door) open.push({ from: mid - doorW / 2, to: mid + doorW / 2, sill: 0, head: doorH });
      if (windows) {
        const n = Math.floor((s.len - 2) / 4.5);
        for (let i = 0; i < n; i++) {
          const c = ((i + 0.5) * s.len) / n;
          if (door && Math.abs(c - mid) < doorW / 2 + 1.4) continue;
          open.push({ from: c - 0.75, to: c + 0.75, sill: 1.1, head: Math.min(2.3, h - 0.5) });
        }
      }
      const a0 = s.along === 'x' ? 0 : T;
      wallRun(f, s.along, a0, s.len - a0, s.c, y0, y0 + h, open, color, look);
    }
    // The floor upstairs, and the rooms' bot nodes and loot.
    if (k > 0) {
      f.box(T, y0 - SLAB, T, w - T, y0, d - T, o.floorColor ?? 0x8f7352, 'wood', 'platform');
    }
    const nx = Math.max(1, Math.round((w - 3) / 7));
    const nz = Math.max(1, Math.round((d - 3) / 7));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = T + 1.1 + ((i + 0.5) * (w - 2 * T - 2.2)) / nx;
        const z = T + 1.1 + ((j + 0.5) * (d - 2 * T - 2.2)) / nz;
        f.node(x, z, y0);
        f.loot(x + 0.9, z + 0.7, y0, k === 0 ? 1 : 2);
      }
    }
    if (o.furnished ?? windows) furnish(f, w, d, T, y0, k > 0);
    if (k === 0) {
      for (const side of doors) {
        const s = sideInfo(side as Side, w, d);
        f.node(...sidePoint(side as Side, w, d, s.len / 2, 1.7), 0);
        f.node(...sidePoint(side as Side, w, d, s.len / 2, -1.3), 0);
      }
    }
  }

  if (balcony) {
    const s = sideInfo(balcony, w, d);
    const mid = s.len / 2;
    const half = Math.min(s.len / 2, 4.2);
    const at = (a: number, off: number): [number, number] => sidePoint(balcony, w, d, a, off);
    const [bx0, bz0] = at(mid - half, 0);
    const [bx1, bz1] = at(mid + half, BALCONY);
    f.box(bx0, h - SLAB, bz0, bx1, h, bz1, o.floorColor ?? 0x8f7352, 'wood', 'platform');
    for (const a of [mid - half + 0.2, mid + half - 0.2]) {
      const [px, pz] = at(a, BALCONY - 0.2);
      f.box(px - 0.18, 0, pz - 0.18, px + 0.18, h - SLAB, pz + 0.18, 0x6b5a48, 'wood');
    }
    f.reserve(
      Math.min(bx0, bx1) - 1,
      Math.min(bz0, bz1) - 1,
      Math.max(bx0, bx1) + 1,
      Math.max(bz0, bz1) + 1,
    );
    // Up: a pad in front of the balcony's rim, left of the door. Down: step off its end.
    const [rx, rz] = at(mid - half * 0.55, BALCONY);
    lift(f, rx, rz, 0, h, s.out[0] * -1, s.out[1] * -1);
    f.node(...at(mid, -1.3), h);
    f.node(...at(mid, 1.2), h);
    const rim = f.node(...at(mid + 0.3, BALCONY - 0.9), h);
    const below = f.node(...at(mid + 0.3, BALCONY + 2.2), 0);
    f.jump(rim, below);
    if (o.roofAccess && (o.roof ?? 'flat') === 'flat') {
      // A second pad at the balcony's rim throws back onto the roof above the wall.
      const rise = top + SLAB - h;
      const spec = liftSpec(rise);
      const back = Math.min(BALCONY - 0.6, spec.edge + 0.2);
      // Clear of the parapet of the next wall, also from the pad's far corner.
      const side = mid + Math.min(half * 0.6, s.len / 2 - 2.2);
      const [qx, qz] = at(side, back);
      const on = padLaunch(rise, back + 1.9, PAD_OVER).on;
      f.pad(qx, qz, h, spec.up, on, -s.out[0], -s.out[1]);
      const a = f.node(qx, qz, h);
      const b = f.node(...at(side, -1.9), top + SLAB);
      f.jump(a, b);
      const off = f.node(...at(mid - half * 0.4, -0.9), top + SLAB);
      const down = f.node(...at(mid - half * 0.4, 1.3), h);
      f.jump(off, down);
    }
  }

  const roof = o.roof ?? 'flat';
  const roofColor = o.roofColor ?? 0x6a6660;
  if (roof === 'flat') {
    f.box(-0.2, top, -0.2, w + 0.2, top + SLAB, d + 0.2, roofColor, 'stone', 'platform');
    if (o.parapet) {
      for (const side of ['s', 'n', 'w', 'e'] as const) {
        if (side === balcony) continue;
        const s = sideInfo(side, w, d);
        if (s.along === 'x') f.box(0, top + SLAB, s.c, w, top + SLAB + 0.7, s.c + T, color, look);
        else f.box(s.c, top + SLAB, T, s.c + T, top + SLAB + 0.7, d - T, color, look);
      }
    }
    f.node(w / 2, d / 2, top + SLAB);
    f.loot(w / 2 + 1, d / 2 + 1, top + SLAB, 1);
  } else if (roof === 'gable') {
    pitchedRoof(f, w, d, top, color, look, roofColor, o.chimney ?? (w * 7 + d * 3) % 5 < 2);
  }
}

/** m of a pitched roof's overhang past the walls. */
const EAVES = 0.5;
/** m per step of a pitched roof's collider (the slope a body stands on, under the tiles). */
const ROOF_STEP = 0.25;

/**
 * A pitched roof over the walls 0..w, 0..d at `top` (v4 M35: you could walk through the old
 * one). The ceiling slab, the tiled gable as scenery, and inside it a stack of thin hidden
 * boxes that follows the slope step by step: shots and bodies stop at the tiles, you can stand
 * on the roof and hop up to the ridge. A ridge beam, fascia boards along the eaves and maybe a
 * chimney finish it.
 */
function pitchedRoof(
  f: Frame,
  w: number,
  d: number,
  top: number,
  color: number,
  look: BoxLook,
  roofColor: number,
  chimney: boolean,
): void {
  const base = top + 0.2;
  f.box(-0.2, top, -0.2, w + 0.2, base, d + 0.2, color, look, 'platform');
  const alongX = w >= d;
  const span = (alongX ? d : w) + 2 * EAVES;
  const len = (alongX ? w : d) + 2 * EAVES;
  const rise = Math.min(w, d) * 0.4;
  f.gable(
    -EAVES,
    base,
    -EAVES,
    w + EAVES,
    base + rise,
    d + EAVES,
    alongX ? 'x' : 'z',
    roofColor,
    color,
  );
  // Steps: each one as wide as the roof is at the step's top, so nothing pokes out.
  const steps = Math.max(1, Math.round(rise / ROOF_STEP));
  for (let i = 0; i < steps; i++) {
    const y0 = base + (i * rise) / steps;
    const y1 = base + ((i + 1) * rise) / steps;
    const half = (span / 2) * (1 - (i + 1) / steps) + 0.02;
    const mid = (alongX ? d : w) / 2;
    if (half < 0.05) break;
    if (alongX) f.hidden(-EAVES, y0, mid - half, w + EAVES, y1, mid + half);
    else f.hidden(mid - half, y0, -EAVES, mid + half, y1, d + EAVES);
  }
  const mid = (alongX ? d : w) / 2;
  const ridge = base + rise;
  const dark = roofColor - 0x101010;
  // Ridge beam and fascia boards (drawn only: inside or flush with the collider).
  if (alongX) {
    f.slab(
      -EAVES - 0.05,
      ridge - 0.1,
      mid - 0.14,
      w + EAVES + 0.05,
      ridge + 0.08,
      mid + 0.14,
      dark,
    );
    for (const z of [-EAVES, d + EAVES]) {
      f.slab(-EAVES, base - 0.18, z - 0.04, w + EAVES, base + 0.02, z + 0.04, 0x6b5a48);
    }
  } else {
    f.slab(
      mid - 0.14,
      ridge - 0.1,
      -EAVES - 0.05,
      mid + 0.14,
      ridge + 0.08,
      d + EAVES + 0.05,
      dark,
    );
    for (const x of [-EAVES, w + EAVES]) {
      f.slab(x - 0.04, base - 0.18, -EAVES, x + 0.04, base + 0.02, d + EAVES, 0x6b5a48);
    }
  }
  if (chimney) {
    // On one slope, a third along the ridge: a brick stack that collides, a dark cap.
    const a = len * 0.3 - EAVES;
    const c = mid + span * 0.18 - EAVES * 0;
    const [cx, cz] = alongX ? [a, c] : [c, a];
    f.box(cx - 0.45, base, cz - 0.45, cx + 0.45, ridge + 0.9, cz + 0.45, 0x9a5a44, 'brick');
    f.box(
      cx - 0.55,
      ridge + 0.9,
      cz - 0.55,
      cx + 0.55,
      ridge + 1.05,
      cz + 0.55,
      0x3a3a3c,
      'plaster',
    );
  }
}

/**
 * A lookout tower on 0..s, 0..s: `floors` storeys with windows, a door on the south, a
 * roof platform behind a parapet. A strong pad outside throws up onto the roof; holes in
 * the floors lead down again.
 */
export function tower(
  f: Frame,
  s: number,
  floors: number,
  color: number,
  look: BoxLook = 'brick',
): void {
  const h = FLOOR_H;
  const top = floors * h;
  f.reserve(-1, -1, s + 1, s + 1);
  for (let k = 0; k < floors; k++) {
    const y0 = k * h;
    const mid = s / 2;
    const win: Opening = { from: mid - 0.7, to: mid + 0.7, sill: 1.1, head: 2.3 };
    const door: Opening = { from: mid - 2.5, to: mid - 0.7, sill: 0, head: 2.4 };
    wallRun(f, 'x', 0, s, 0, y0, y0 + h, [k === 0 ? door : win], color, look);
    wallRun(f, 'x', 0, s, s - T, y0, y0 + h, [win], color, look);
    wallRun(f, 'z', T, s - T, 0, y0, y0 + h, [win], color, look);
    wallRun(f, 'z', T, s - T, s - T, y0, y0 + h, [win], color, look);
    f.node(mid, mid + 0.6, y0);
    f.loot(mid + 0.8, mid - 0.6, y0, 1);
  }
  f.node(s / 2 - 1.6, -1.7, 0);
  f.node(s / 2 - 1.6, 1.3, 0);
  // Floors and the roof with a drop hole in one corner (alternating).
  for (let k = 1; k <= floors; k++) {
    const y = k * h;
    const east = (floors - k) % 2 === 1;
    const hx0 = east ? s - T - 2 : T;
    const hx1 = hx0 + 2;
    const col = k === floors ? 0x6a6660 : 0x8f7352;
    const lk: BoxLook = k === floors ? 'stone' : 'wood';
    f.box(T, y - SLAB, T + 2, s - T, y, s - T, col, lk, 'platform');
    f.box(east ? T : hx1, y - SLAB, T, east ? hx0 : s - T, y, T + 2, col, lk, 'platform');
    const edge = f.node(east ? hx0 - 0.9 : hx1 + 0.9, T + 1, y);
    // (k - 1) * h, not y - h: the same number the floor below was built with.
    const below = f.node((hx0 + hx1) / 2, T + 1, (k - 1) * h);
    f.jump(edge, below);
  }
  for (const [x0, z0, x1, z1] of [
    [0, s - T, s, s],
    [0, 0, T, s - T],
    [s - T, 0, s, s - T],
  ] as const) {
    f.box(x0, top, z0, x1, top + 0.8, z1, color, look);
  }
  // The pad lands over the south wall, where the parapet is open.
  lift(f, s / 2 + 1.6, 0, 0, top, 0, 1);
  f.node(s / 2, s / 2 + 0.8, top);
  f.loot(s / 2 - 1, s / 2 + 1, top, 2);
}

export type TreeKind = 'oak' | 'pine' | 'snowpine' | 'palm' | 'autumn' | 'birch' | 'dead';

/** A tree: the trunk and the crown's core collide and shade. */
export function tree(f: Frame, x: number, z: number, kind: TreeKind, scale = 1): void {
  const r = f.kit.rng;
  const k = scale * (0.85 + r.next() * 0.4);
  const bark = kind === 'birch' ? 0xd8d4c8 : kind === 'palm' ? 0x9a8562 : 0x5d4633;
  if (kind === 'dead') {
    const hgt = 4 * k;
    f.cyl(x, z, 0, hgt, 0.3, 0x4c4037);
    f.hidden(x - 0.3, 0, z - 0.3, x + 0.3, hgt, z + 0.3);
    f.slab(x - 1.2, hgt * 0.6, z - 0.08, x + 1.2, hgt * 0.6 + 0.16, z + 0.08, 0x4c4037);
    return;
  }
  if (kind === 'pine' || kind === 'snowpine') {
    const hgt = 9 * k;
    f.cyl(x, z, 0, hgt * 0.35, 0.32, bark);
    f.hidden(x - 0.3, 0, z - 0.3, x + 0.3, hgt * 0.35, z + 0.3);
    const green = [0x33603c, 0x2c5536, 0x3a6a45][Math.floor(r.next() * 3)] as number;
    for (let i = 0; i < 3; i++) {
      const w = (2.6 - i * 0.7) * k;
      const y0 = hgt * (0.22 + i * 0.25);
      const col = kind === 'snowpine' && i > 0 ? 0xeef3f4 : green;
      f.lump(x - w, y0, z - w, x + w, y0 + hgt * 0.36, z + w, col);
    }
    // Solid from the lowest branches' underside (v4 M37 playtest: a jump under a tree put the
    // head into the crown): a core under the middle, a wider band where the bottom lump is wide.
    f.hidden(x - 1.1 * k, hgt * 0.24, z - 1.1 * k, x + 1.1 * k, hgt * 0.95, z + 1.1 * k);
    f.hidden(x - 1.6 * k, hgt * 0.31, z - 1.6 * k, x + 1.6 * k, hgt * 0.5, z + 1.6 * k);
    return;
  }
  if (kind === 'palm') {
    const hgt = 7 * k;
    f.cyl(x, z, 0, hgt, 0.22, bark);
    f.hidden(x - 0.25, 0, z - 0.25, x + 0.25, hgt, z + 0.25);
    f.lump(x - 2.6, hgt - 0.5, z - 2.6, x + 2.6, hgt + 0.9, z + 2.6, 0x5f9a4a);
    return;
  }
  const hgt = (kind === 'birch' ? 7.5 : 6.5) * k;
  const w = (kind === 'birch' ? 1.9 : 2.9) * k;
  const colors =
    kind === 'autumn'
      ? [0xc8742c, 0xd79a2e, 0xb04a28, 0xcf8a3a]
      : kind === 'birch'
        ? [0x9fbf58, 0xb5c860]
        : [0x4f8a3c, 0x5c9645, 0x437a36];
  const leaf = colors[Math.floor(r.next() * colors.length)] as number;
  f.cyl(x, z, 0, hgt * 0.5, kind === 'birch' ? 0.2 : 0.34, bark);
  f.hidden(x - 0.3, 0, z - 0.3, x + 0.3, hgt * 0.5, z + 0.3);
  f.lump(x - w, hgt * 0.36, z - w, x + w, hgt, z + w, leaf);
  // The crown is an ellipsoid from hgt * 0.36 up: solid from just above its underside (a jump
  // under it bumps the head on the leaves, not into them), a core and a wider band.
  f.hidden(x - w * 0.42, hgt * 0.38, z - w * 0.42, x + w * 0.42, hgt * 0.97, z + w * 0.42);
  f.hidden(x - w * 0.62, hgt * 0.47, z - w * 0.62, x + w * 0.62, hgt * 0.9, z + w * 0.62);
}

/** A few boulders: cover in the open. */
export function rocks(f: Frame, x: number, z: number, size = 1, color = 0x8f8c84): void {
  const r = f.kit.rng;
  const n = 1 + Math.floor(r.next() * 3);
  for (let i = 0; i < n; i++) {
    const w = (0.8 + r.next() * 1.4) * size;
    const d = (0.8 + r.next() * 1.4) * size;
    const h = (0.7 + r.next() * 1.5) * size;
    const ox = i === 0 ? 0 : r.spread(1.2) * size;
    const oz = i === 0 ? 0 : r.spread(1.2) * size;
    const tint = color - (i % 2) * 0x080808;
    f.box(x + ox - w, 0, z + oz - d, x + ox + w, h, z + oz + d, tint, 'plaster');
  }
}

/** Stacked shipping containers along local x. */
export function containers(
  f: Frame,
  x: number,
  z: number,
  levels: number,
  color: number,
  long = 6,
): void {
  for (let k = 0; k < levels; k++) {
    f.box(x, k * 2.6, z, x + long, (k + 1) * 2.6, z + 2.5, color, 'plaster', 'platform');
  }
}

/** Wooden crates in a small pile. */
export function crates(f: Frame, x: number, z: number, n = 2): void {
  const r = f.kit.rng;
  let at = 0;
  for (let i = 0; i < n; i++) {
    const s = 0.9 + r.next() * 0.5;
    f.box(x + at, 0, z, x + at + s, s, z + s, 0x9a7a4e, 'wood', 'platform');
    if (r.next() < 0.35)
      f.box(
        x + at + 0.1,
        s,
        z + 0.1,
        x + at + s - 0.1,
        s * 1.8,
        z + s - 0.1,
        0x8a6c44,
        'wood',
        'platform',
      );
    at += s + 0.15;
  }
}

/** A low wall or fence line with gaps, from (x0, z0) to (x1, z1) (axis-aligned). */
export function fence(
  f: Frame,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  h: number,
  color: number,
  look: BoxLook = 'brick',
  gapEvery = 14,
): void {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1);
  const a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  let at = a0;
  while (at < a1 - 0.5) {
    const end = Math.min(a1, at + gapEvery - 2.4);
    if (alongX) f.box(at, 0, z0 - 0.2, end, h, z0 + 0.2, color, look);
    else f.box(x0 - 0.2, 0, at, x0 + 0.2, h, end, color, look);
    at = end + 2.4;
  }
}

/** A street lamp (a thin post that collides, a glowing head). */
export function lamp(f: Frame, x: number, z: number): void {
  f.box(x - 0.1, 0, z - 0.1, x + 0.1, 3.6, z + 0.1, 0x3f4448, 'plaster');
  f.slab(x - 0.3, 3.6, z - 0.3, x + 0.3, 3.85, z + 0.3, 0xffe9a8, 1.5);
}

/** A flat plate on the rectangle with rectangular holes cut out (each [x0, z0, x1, z1]). */
export function plate(
  f: Frame,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y0: number,
  y1: number,
  holes: readonly (readonly [number, number, number, number])[],
  color: number,
  look: BoxLook,
  material: 'wall' | 'platform' | 'floor' = 'platform',
): void {
  const xs = [x0, x1];
  for (const h of holes) for (const x of [h[0], h[2]]) if (x > x0 && x < x1) xs.push(x);
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) {
    const xa = xs[i] as number;
    const xb = xs[i + 1] as number;
    if (xb - xa < 0.01) continue;
    const cuts = holes
      .filter((h) => h[0] <= xa + 1e-6 && h[2] >= xb - 1e-6)
      .map((h) => [Math.max(z0, h[1]), Math.min(z1, h[3])] as const)
      .sort((a, b) => a[0] - b[0]);
    let at = z0;
    for (const [a, b] of cuts) {
      if (a - at > 0.01) f.box(xa, y0, at, xb, y1, a, color, look, material);
      at = Math.max(at, b);
    }
    if (z1 - at > 0.01) f.box(xa, y0, at, xb, y1, z1, color, look, material);
  }
}

const FONT: Record<string, readonly string[]> = {
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
};

/** Big block letters standing on `y` along local x, `size` m per pixel, 1 m thick. */
export function lettering(
  f: Frame,
  text: string,
  x: number,
  z: number,
  y: number,
  size: number,
  color: number,
): void {
  let at = x;
  for (const ch of text) {
    const rows = FONT[ch];
    if (rows) {
      rows.forEach((row, j) => {
        let run = -1;
        for (let i = 0; i <= row.length; i++) {
          const on = row[i] === '#';
          if (on && run < 0) run = i;
          if (!on && run >= 0) {
            const yy = y + (rows.length - 1 - j) * size;
            // Plain blocks (scenery) around a collider: no stone trims on a letter.
            f.hidden(at + run * size, yy, z, at + i * size, yy + size, z + 1);
            f.slab(at + run * size, yy, z, at + i * size, yy + size, z + 1, color);
            run = -1;
          }
        }
      });
    }
    at += 6 * size;
  }
}

/** A silo or tank: a cylinder with a collider inside. */
export function silo(f: Frame, x: number, z: number, r: number, h: number, color: number): void {
  f.cyl(x, z, 0, h, r, color, color - 0x101010);
  f.hidden(x - r * 0.72, 0, z - r * 0.72, x + r * 0.72, h, z + r * 0.72);
  f.hidden(x - r, 0, z - r * 0.3, x + r, h, z + r * 0.3);
  f.hidden(x - r * 0.3, 0, z - r, x + r * 0.3, h, z + r);
}
