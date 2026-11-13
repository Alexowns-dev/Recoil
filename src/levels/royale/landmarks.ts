import type { BoxLook } from '../../sim/types';
import { Ground, type Frame, type Kit } from './kit';
import { findSpot, NATURAL, unscatter } from './clearing';

const STONE = 0x948b7a;
const SANDSTONE = 0xc9a56a;
const PLANK = 0x6e5236;
const SNOW = 0xeef3f4;
const ICE = 0xbfe0ea;

/** A wall along local x or z, 0.5 m thick, from a0 to a1, with gaps [from, to]. */
function wallLine(
  f: Frame,
  along: 'x' | 'z',
  c: number,
  a0: number,
  a1: number,
  h: number,
  color: number,
  look: BoxLook,
  gaps: readonly (readonly [number, number])[] = [],
): void {
  let at = a0;
  for (const [g0, g1] of [...gaps, [a1, a1] as const]) {
    if (g0 - at > 0.05) {
      if (along === 'x') f.box(at, 0, c - 0.25, g0, h, c + 0.25, color, look);
      else f.box(c - 0.25, 0, at, c + 0.25, h, g0, color, look);
    }
    at = g1;
  }
}

/** A round thing that collides: a cylinder around a hidden box. */
function drum(f: Frame, x: number, z: number, r: number, h: number, color: number): void {
  f.cyl(x, z, 0, h, r, color, color - 0x101010);
  f.hidden(x - r * 0.75, 0, z - r * 0.75, x + r * 0.75, h, z + r * 0.75);
}

/** Shepherd's Rest: a roofless cottage, a half-fallen barn, a walled pen, a well. */
function shepherds(f: Frame): void {
  // Cottage: door to the north, windows south and west, the east wall half down.
  wallLine(f, 'x', -12, -12, -2, 2.8, STONE, 'stone', [[-9, -8]]);
  wallLine(f, 'x', -5, -12, -2, 2.8, STONE, 'stone', [[-7.9, -6.1]]);
  wallLine(f, 'z', -12, -11.75, -5.25, 2.8, STONE, 'stone', [[-9.2, -8.2]]);
  wallLine(f, 'z', -2, -11.75, -8.5, 2.8, STONE, 'stone');
  wallLine(f, 'z', -2, -8.5, -5.25, 1.4, STONE, 'stone');
  f.node(-7, -8.5);
  f.node(-7, -3.2);
  f.loot(-9.5, -10.2, 0, 1);
  // Barn: tall walls on two sides, the rest fallen.
  wallLine(f, 'z', 3, -14, -4, 3.4, 0x8a6c4a, 'wood', [[-10.4, -7.6]]);
  wallLine(f, 'x', -14, 3.25, 15, 3.4, 0x8a6c4a, 'wood');
  wallLine(f, 'x', -4, 3.25, 8, 3.4, 0x8a6c4a, 'wood');
  wallLine(f, 'z', 15, -13.75, -6, 1.4, 0x8a6c4a, 'wood');
  for (let i = 0; i < 2; i++)
    f.box(11 + i * 1.4, 0, -13.4, 12.3 + i * 1.4, 1.0, -12.3, 0xd6b65a, 'dirt', 'platform');
  f.box(11.7, 1.0, -13.4, 13, 2.0, -12.3, 0xdcbc60, 'dirt', 'platform');
  f.node(9, -9);
  f.node(1.2, -9);
  f.loot(8, -11, 0, 1);
  // The pen: dry-stone walls with gaps.
  wallLine(f, 'x', 3, -12, 4, 1.2, STONE, 'stone', [[-5, -2.6]]);
  wallLine(f, 'x', 14, -12, 4, 1.2, STONE, 'stone', [[-1, 1.4]]);
  wallLine(f, 'z', -12, 3.25, 13.75, 1.2, STONE, 'stone', [[7, 9.4]]);
  wallLine(f, 'z', 4, 3.25, 13.75, 1.2, STONE, 'stone');
  f.node(-4, 8.5);
  f.loot(-6, 10, 0, 0);
  // The well, its little roof, a trough.
  drum(f, 10, 6, 1.1, 1.0, STONE);
  for (const x of [9.0, 11.0]) f.box(x - 0.08, 1.0, 5.92, x + 0.08, 2.6, 6.08, PLANK, 'wood');
  f.gable(8.6, 2.6, 4.9, 11.4, 3.3, 7.1, 'x', 0x7a4a3a, PLANK);
  f.box(12.6, 0, 9, 15, 0.9, 10, PLANK, 'wood', 'platform');
  f.loot(10, 9.5, 0, 0);
  f.node(10, 12.5);
  f.node(0, 0);
}

/** Wreck Cove: a ship's hull broken open on the sand, its mast fallen beside it. */
function wreck(f: Frame): void {
  const HULL = 0x6a4e34;
  wallLine(f, 'x', -3.3, -12, 12, 3.4, HULL, 'wood', [[-2, 1]]);
  wallLine(f, 'x', 3.3, -12, -3, 3.4, HULL, 'wood');
  wallLine(f, 'x', 3.3, 4, 12, 2.2, HULL, 'wood');
  f.box(-12.4, 0, -3.55, -12, 4.4, 3.55, HULL - 0x080808, 'wood');
  f.box(-12, 2.3, -3.05, -8.5, 2.6, 3.05, 0x8a6c44, 'wood', 'platform');
  f.box(12, 0, -2.6, 13.6, 3.4, 2.6, HULL, 'wood');
  f.box(13.6, 0, -1.4, 15, 3.0, 1.4, HULL, 'wood');
  for (let x = -8; x <= 10; x += 3) f.slab(x, 3.2, -3.3, x + 0.25, 3.45, 3.3, 0x4c3a28);
  f.box(-1, 0, 4.2, 1.6, 0.9, 5.4, HULL, 'wood', 'platform');
  // Cargo inside.
  f.box(-5, 0, -2.7, -3.8, 1.2, -1.5, 0x9a7a4e, 'wood', 'platform');
  f.box(-3.7, 0, -2.7, -2.5, 1.2, -1.5, 0x9a7a4e, 'wood', 'platform');
  f.box(-4.4, 1.2, -2.6, -3.3, 2.3, -1.6, 0x8a6c44, 'wood', 'platform');
  drum(f, 6, 1.8, 0.35, 1.1, 0x3f6f9a);
  drum(f, 6.8, 2.2, 0.35, 1.1, 0xb5483a);
  f.box(8, 0, -2.6, 9.2, 1.2, -1.4, 0x9a7a4e, 'wood', 'platform');
  f.node(-6, 0.5);
  f.node(4, -0.5);
  f.node(-0.5, -1.2);
  f.node(-0.5, -6);
  f.node(0.5, 6.5);
  f.loot(-6.5, 1.8, 0, 1);
  f.loot(10, 0.5, 0, 1);
  f.loot(-10.2, 0, 2.6, 2);
  // The mast and its sail on the sand, a rowboat, a fire.
  f.box(-12, 0, 5.6, -2, 0.95, 6.4, 0x7a5c3c, 'wood', 'platform');
  f.slab(-11, 0.02, 6.6, -4, 0.06, 8.6, 0xe8e2d4);
  f.box(-10, 0, -7.4, -6, 1.05, -5.8, 0x3f6f9a, 'wood', 'platform');
  f.slab(-10.1, 1.05, -6.68, -5.9, 1.2, -6.52, 0x5a4632);
  f.slab(7.6, 0.01, -7.4, 8.4, 0.4, -6.6, 0xff8a2c, 1.5);
  f.loot(10, -6, 0, 0);
}

/** Sunken Caravan: a sandstone gate, the walls of a caravan yard, wagons, a stall. */
function caravan(f: Frame): void {
  f.box(-5, 0, -14, -2, 5, -11, SANDSTONE, 'stone');
  f.box(2, 0, -14, 5, 5, -11, SANDSTONE, 'stone');
  f.box(-5.3, 4.2, -13.6, 5.3, 5.2, -11.4, SANDSTONE + 0x080808, 'stone', 'platform');
  wallLine(f, 'x', -8, -12, 12, 2.2, SANDSTONE, 'stone', [[-2, 2]]);
  wallLine(f, 'x', 10, -12, 12, 2.2, SANDSTONE, 'stone', [[4, 7]]);
  wallLine(f, 'z', -12, -7.75, 9.75, 2.2, SANDSTONE, 'stone', [[-1, 3]]);
  wallLine(f, 'z', 12, -7.75, 9.75, 1.3, SANDSTONE - 0x080808, 'stone', [[0, 2.6]]);
  for (const [x0, z0, x1, z1] of [
    [-12.6, -8.8, 12.6, -7.2],
    [12, -8, 13.4, 10],
  ] as const) {
    f.lump(x0, -0.4, z0, x1, 0.8, z1, 0xcfae72);
  }
  // Wagons under cloth.
  for (const [x, z, cloth] of [
    [-7, -3.5, 0xd8c8a8],
    [-7, 4, 0xb5483a],
    [6.5, -1, 0x3f6f9a],
  ] as const) {
    f.box(x - 1.6, 0, z - 0.85, x + 1.6, 1.25, z + 0.85, 0x8a6c44, 'wood', 'platform');
    f.gable(x - 1.5, 1.25, z - 0.9, x + 1.5, 2.3, z + 0.9, 'x', cloth, cloth - 0x101010);
    f.hidden(x - 1.4, 1.25, z - 0.7, x + 1.4, 2.0, z + 0.7);
  }
  // Columns, one standing, one broken with its drum.
  f.box(-9.7, 0, 6.3, -8.3, 3.2, 7.7, SANDSTONE, 'stone');
  f.box(8.3, 0, -6.2, 9.7, 1.6, -4.8, SANDSTONE, 'stone', 'platform');
  // A stall: posts and a cloth roof over a counter.
  f.box(2, 0, 7, 6, 1.0, 7.6, PLANK, 'wood', 'platform');
  for (const [x, z] of [
    [2, 5],
    [6, 5],
    [2, 9],
    [6, 9],
  ] as const) {
    f.box(x - 0.08, 0, z - 0.08, x + 0.08, 2.5, z + 0.08, PLANK, 'wood');
  }
  f.slab(1.8, 2.5, 4.8, 6.2, 2.62, 9.2, 0xc9a23a);
  f.node(0, -10);
  f.node(0, -4);
  f.node(0, 4);
  f.node(-6, 8);
  f.node(8, 4);
  f.loot(0, 1, 0, 0);
  f.loot(-4.5, 0.5, 0, 1);
  f.loot(4, 6.2, 0, 1);
  f.loot(0, -12.5, 5.2, 2);
}

/** Frost Camp: two huts, a ring of ice blocks round a fire, a snowcat, a radio mast. */
function frostCamp(f: Frame): void {
  const HUT = 0x7a5c3c;
  const hut = (x0: number, z0: number, door: [number, number], doorX: number): void => {
    wallLine(f, 'x', z0, x0, x0 + 8, 2.6, HUT, 'wood');
    wallLine(f, 'x', z0 + 7, x0, x0 + 8, 2.6, HUT, 'wood');
    wallLine(f, 'z', x0, z0 + 0.25, z0 + 6.75, 2.6, HUT, 'wood', doorX === x0 ? [door] : []);
    wallLine(
      f,
      'z',
      x0 + 8,
      z0 + 0.25,
      z0 + 6.75,
      2.6,
      HUT,
      'wood',
      doorX === x0 + 8 ? [door] : [],
    );
    f.box(x0 - 0.4, 2.6, z0 - 0.65, x0 + 8.4, 2.9, z0 + 7.65, HUT, 'wood', 'wall', SNOW);
    f.lump(x0 - 0.2, 2.75, z0 - 0.4, x0 + 8.2, 3.3, z0 + 7.4, SNOW);
  };
  hut(-12, -12, [-9.5, -7.7], -4);
  f.node(-7.5, -8.6);
  f.node(-2.2, -8.6);
  f.loot(-10, -10.4, 0, 1);
  hut(4, 5, [7.6, 9.4], 4);
  f.node(8, 8.5);
  f.node(2.2, 8.5);
  f.loot(10.3, 10.6, 0, 1);
  // Ice blocks round the fire.
  for (const [x0, z0, x1, z1] of [
    [-3, -7.1, 2, -6.2],
    [-2, 6.2, 2.4, 7.1],
    [6.2, -3, 7.1, 2],
    [-7.1, -1, -6.2, 4],
  ] as const) {
    f.box(x0, 0, z0, x1, 1.3, z1, ICE, 'plaster', 'platform');
  }
  f.slab(-0.4, 0.01, -0.4, 0.4, 0.4, 0.4, 0xff8a2c, 1.5);
  f.node(0, 2.5);
  f.node(0, -10);
  f.loot(2.5, -2.5, 0, 0);
  // The snowcat: body, cabin, tracks.
  f.box(3.5, 0, -13.2, 8.5, 1.5, -10.6, 0xd8742c, 'plaster', 'platform');
  f.box(6, 1.5, -13, 8.4, 2.6, -10.8, 0xd8742c, 'plaster', 'platform');
  f.slab(6.05, 1.65, -13.02, 8.35, 2.4, -13.0, 0x2a3440);
  f.slab(3.4, 0, -13.5, 8.6, 0.7, -13.2, 0x2a2a2a);
  f.slab(3.4, 0, -10.6, 8.6, 0.7, -10.3, 0x2a2a2a);
  f.loot(7.2, -11.9, 2.6, 2);
  // Radio mast with a light, crates.
  f.cyl(-12, 11, 0, 12, 0.15, 0x8a8f94);
  f.hidden(-12.15, 0, 10.85, -11.85, 12, 11.15);
  f.slab(-12.3, 12, 10.7, -11.7, 12.4, 11.3, 0xff4030, 1.5);
  f.box(11, 0, -4, 12.2, 1.2, -2.8, 0x9a7a4e, 'wood', 'platform');
  f.box(11, 0, -2.6, 12.2, 1.2, -1.4, 0x9a7a4e, 'wood', 'platform');
  f.box(-13, 0, 2, -11.8, 1.2, 3.2, 0x9a7a4e, 'wood', 'platform');
}

/**
 * Four small new places in the most open stretches (2026-11-13, measured with
 * `npm run royalecover`): a shepherd's ruin in the west meadow, a wreck on the east beach,
 * a caravan yard in the southern dunes, an expedition camp on the snowfield. Each has a
 * little loot, its bot nodes and a name on the map. Built after the trees on free ground.
 */
export function landmarks(kit: Kit): void {
  const meadow = [Ground.meadow, Ground.meadow2];
  const desert = [Ground.dune, Ground.sand];
  // Each: where it is wanted, its half size, the grounds it may stand on (all of it, its
  // middle), and where its drawing's middle lies in its own coordinates.
  const all: readonly (readonly [
    string,
    string,
    number,
    number,
    number,
    number,
    readonly number[],
    readonly number[],
    (f: Frame) => void,
    number,
    number,
  ])[] = [
    ['shepherds', "Shepherd's Rest", -176, -64, 17, 17, meadow, meadow, shepherds, 0, 0],
    ['wreck', 'Wreck Cove', 196, 230, 14.5, 9, NATURAL, [Ground.sand], wreck, 1.3, 0.6],
    ['caravan', 'Sunken Caravan', -90, 272, 14, 12.5, desert, desert, caravan, 0, -2],
    ['frostcamp', 'Frost Camp', 56, -176, 15, 15, [Ground.snow], [Ground.snow], frostCamp, 0, 0],
  ];
  for (const [id, name, x, z, hx, hz, grounds, middle, build, ox, oz] of all) {
    const spot = findSpot(kit, x, z, hx, hz, grounds, middle);
    if (!spot) continue;
    const ax = spot.rot % 2 ? hz : hx;
    const az = spot.rot % 2 ? hx : hz;
    unscatter(kit, spot.x - ax, spot.z - az, spot.x + ax, spot.z + az);
    const f = kit.frame(spot.x, spot.z, spot.rot);
    f.reserve(-hx, -hz, hx, hz);
    kit.place(id, name, spot.x, spot.z, 22);
    build(f.sub(-ox, -oz));
  }
}
