import { fitsAt } from '../../sim/collision';
import { indexBoxes } from '../../sim/grid';
import { Prng } from '../../sim/prng';
import type { Box, Vec3 } from '../../sim/types';
import {
  autumnHedge,
  baleStack,
  barriers,
  blastWalls,
  boat,
  boulders,
  breakwater,
  cart,
  crateStack,
  drift,
  hedge,
  hide,
  log,
  pillar,
  planterBed,
  roundBales,
  ruin,
  sandbags,
  Site,
  sunkenWall,
  wall,
  type Piece,
} from './coverKit';
import { BuiltIndex, CoverIndex, PointIndex, SegmentIndex } from './coverMap';
import { Ground, HALF, type Kit } from './kit';
import { inland } from './terrain';

/** m between the spots where a piece of cover is tried (each jittered). */
const GRID = 8;
/** m: no new piece where cover already stands this close. */
const NEAR = 5.5;
/** m kept free between a piece and anything built (doors, walls, trees, pads). */
const ROOM = 1.5;
/** m kept free around loot spots and bot nodes. */
const KEEP = 2.5;
/** The bot graph's lattice on open ground (see nav.ts): its points stay free. */
const LATTICE = 16;
const LATTICE_KEEP = 1.6;
/** m from the coast a piece keeps (the beach stays walkable along the water). */
const COAST = 5;
/** m kept free around lift pads (their run-up). */
const PAD_KEEP = 4;
/** m kept free on each side of a walk of the bot graph that starts or ends at a place node. */
const WALK_KEEP = 0.6;
/** m: the bot graph links nodes this far apart at most (nav.ts). */
const MAX_WALK = 23;
const BODY = { halfWidth: 0.4, height: 1.8 };

type Table = readonly (readonly [Piece, number])[];

const SNOW_ROCK = 0xa9b0b4;
const MEADOW_ROCK = 0x8f8c84;
const SAND_ROCK = 0xb89a6a;

/** The pieces that suit each ground, with weights. */
const BY_GROUND = new Map<number, Table>([
  [
    Ground.meadow,
    [
      [wall, 3],
      [hedge, 3],
      [boulders(MEADOW_ROCK), 2],
      [log(0x5d4633), 2],
      [ruin, 1],
      [roundBales, 1],
    ],
  ],
  [
    Ground.autumn,
    [
      [autumnHedge, 3],
      [log(0x5d4633), 3],
      [wall, 2],
      [boulders(MEADOW_ROCK), 2],
      [ruin, 1],
    ],
  ],
  [
    Ground.snow,
    [
      [boulders(SNOW_ROCK, 1.1), 3],
      [drift, 3],
      [log(0x4c4037), 2],
      [hide, 2],
    ],
  ],
  [
    Ground.rock,
    [
      [boulders(SNOW_ROCK, 1.2), 3],
      [drift, 2],
    ],
  ],
  [
    Ground.sand,
    [
      [boat, 2],
      [log(0xb8a888, false), 2],
      [breakwater, 2],
      [boulders(SAND_ROCK), 3],
    ],
  ],
  [
    Ground.dune,
    [
      [pillar, 2],
      [sunkenWall, 3],
      [cart, 2],
      [boulders(SAND_ROCK, 1.1), 3],
    ],
  ],
  [
    Ground.field,
    [
      [baleStack, 2],
      [roundBales, 2],
    ],
  ],
  [
    Ground.concrete,
    [
      [barriers, 3],
      [blastWalls, 2],
      [crateStack, 3],
      [sandbags, 1],
    ],
  ],
  [
    Ground.paving,
    [
      [planterBed, 2],
      [crateStack, 1],
    ],
  ],
  [Ground.plank, [[crateStack, 1]]],
]);
BY_GROUND.set(Ground.meadow2, BY_GROUND.get(Ground.meadow) as Table);

/**
 * Places whose open ground gets cover too (their areas are reserved for the place, so only
 * real boxes keep the pieces off there). Town, plaza, mesa, castle, stone ring and pyramid
 * were covered enough already (64-88 % of their ground within 6 m of cover).
 */
const OPEN_PLACES = new Set([
  'port',
  'depot',
  'farm',
  'northwatch',
  'resort',
  'bazaar',
  'oasis',
  'ironworks',
  'rustyard',
  'skyfield',
  'roost',
  'chapel',
  'lighthouse',
  'lake',
  'saucer',
]);

/**
 * Cover over the open land (playtest 2026-11-13: fighters were seen and shot from far across
 * bare ground): every GRID m, where no cover stands within NEAR m, a piece that suits the
 * ground: dry-stone walls, hedges, boulders and fallen trunks on the meadows, drifts and
 * hides in the snow, boats and breakwaters on the beach, ruins and carts in the dunes, bales
 * on the fields, barriers, blast walls and crates on concrete. Runs after the trees, with its
 * own random numbers per spot: the rest of the island stays as it was. Pieces keep clear of
 * buildings, roads, the coast, pads, loot spots and the bot graph's nodes. Returns how many
 * pieces it placed.
 */
export function cover(kit: Kit): number {
  // Walks from and to the places' own nodes (doors, rooms, yards) to other nodes and to the
  // lattice within the graph's reach stay open if they were open before; walks between
  // lattice points on open land may be cut (the lattice has many). A walk is checked only
  // when a piece would cross it (the whole graph took 150 ms here).
  const before = kit.boxes.slice();
  indexBoxes(before);
  const walks = new SegmentIndex();
  const ends: [number, number, number, number][] = [];
  const ground = kit.nodes.filter((q) => Math.abs(q.y) < 0.01);
  const lattice: Vec3[] = [];
  for (let z = -HALF + 4; z < HALF; z += LATTICE)
    for (let x = -HALF + 4; x < HALF; x += LATTICE) lattice.push({ x, y: 0, z });
  const others = new PointIndex([...ground, ...lattice]);
  const order = new Map<Vec3, number>(ground.map((q, i) => [q, i]));
  ground.forEach((a, i) => {
    others.each(a.x, a.z, MAX_WALK, (b) => {
      const j = order.get(b) ?? -1;
      if (j >= 0 && j <= i) return;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > MAX_WALK || d < 0.01) return;
      walks.add(a.x, a.z, b.x, b.z);
      ends.push([a.x, a.z, b.x, b.z]);
    });
  });
  const open = new Int8Array(ends.length);
  const p = { x: 0, y: 0, z: 0 };
  const walkable = (id: number): boolean => {
    if (open[id] === 0) {
      const [ax, az, bx, bz] = ends[id] as [number, number, number, number];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
      let ok = true;
      for (let s = 0; s <= steps && ok; s++) {
        p.x = ax + ((bx - ax) * s) / steps;
        p.z = az + ((bz - az) * s) / steps;
        ok = kit.cellAt(p.x, p.z) !== Ground.water && fitsAt(p, before, BODY);
      }
      open[id] = ok ? 1 : -1;
    }
    return open[id] === 1;
  };

  const index = new CoverIndex();
  const built = new BuiltIndex();
  for (const b of kit.boxes) {
    index.add(b);
    built.add(b);
  }
  const loot = new PointIndex(kit.loot);
  const nodes = new PointIndex(kit.nodes);
  const pads = new PointIndex(
    kit.pads.map((p) => ({ x: (p.min.x + p.max.x) / 2, y: 0, z: (p.min.z + p.max.z) / 2 })),
  );
  const places = kit.places.filter((p) => OPEN_PLACES.has(p.id));
  const corner = (x: number, z: number): boolean => {
    const s = kit.cellAt(x, z);
    return s !== Ground.water && s !== Ground.road && inland(x, z) > COAST;
  };
  const clear = (x0: number, z0: number, x1: number, z1: number): boolean => {
    if (!corner(x0, z0) || !corner(x1, z0) || !corner(x0, z1) || !corner(x1, z1)) return false;
    if (loot.near(x0, z0, x1, z1, KEEP) || nodes.near(x0, z0, x1, z1, KEEP)) return false;
    if (pads.near(x0, z0, x1, z1, PAD_KEEP)) return false;
    if (walks.crosses(x0, z0, x1, z1, WALK_KEEP, walkable)) return false;
    // The lattice points nearest the rectangle.
    const lx0 = Math.floor((x0 + HALF - 4) / LATTICE);
    const lz0 = Math.floor((z0 + HALF - 4) / LATTICE);
    for (let j = lz0; j <= lz0 + 2; j++) {
      for (let i = lx0; i <= lx0 + 2; i++) {
        const px = -HALF + 4 + i * LATTICE;
        const pz = -HALF + 4 + j * LATTICE;
        const ex = Math.max(x0 - px, 0, px - x1);
        const ez = Math.max(z0 - pz, 0, pz - z1);
        if (ex * ex + ez * ez < LATTICE_KEEP * LATTICE_KEEP) return false;
      }
    }
    if (built.bumps(x0, z0, x1, z1, ROOM) || built.roofed(x0, z0, x1, z1)) return false;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    if (places.some((p) => Math.hypot(p.pos.x - cx, p.pos.z - cz) < p.radius)) return true;
    return kit.free(cx, cz, Math.max(x1 - x0, z1 - z0) / 2 + ROOM);
  };

  let placed = 0;
  let n = 0;
  for (let z = -HALF + GRID / 2; z < HALF; z += GRID) {
    for (let x = -HALF + GRID / 2; x < HALF; x += GRID) {
      // Own numbers per spot: a change at one spot never moves the others.
      const r = new Prng(0x5eed + n++ * 7919);
      const px = x + (r.next() - 0.5) * GRID * 0.7;
      const pz = z + (r.next() - 0.5) * GRID * 0.7;
      const rot = Math.floor(r.next() * 4);
      const roll = r.next();
      const table = BY_GROUND.get(kit.cellAt(px, pz));
      if (!table || inland(px, pz) < COAST || index.near(px, pz, NEAR)) continue;
      const total = table.reduce((t, [, w]) => t + w, 0);
      let at = roll * total;
      let piece = (table[0] as (typeof table)[number])[0];
      for (const [p, w] of table) {
        at -= w;
        if (at < 0) {
          piece = p;
          break;
        }
      }
      const before = kit.boxes.length;
      if (!piece(new Site(kit.frame(px, pz, rot), r, clear))) continue;
      for (let i = before; i < kit.boxes.length; i++) {
        index.add(kit.boxes[i] as Box);
        built.add(kit.boxes[i] as Box);
      }
      placed++;
    }
  }
  return placed;
}
