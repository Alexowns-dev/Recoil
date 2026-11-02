import type { LevelDef, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph } from './build';

/** Paint (render only). */
const RUST = 0xa8492c;
const BLUE = 0x2c5f92;
const GREEN = 0x3a6e50;
const YELLOW = 0xc99428;
const HULL = 0x1e2a36;
const BOOT = 0x7a2a22;
const DECK = 0x6a3d30;
const WHITE = 0xe6e1d6;
const STEEL = 0x5b636c;
const LAMP = 0xffc06a;
const CRANE = 0xd8692a;
/** m: the floors' depth into the water, the hold's ceiling, the deck's top. */
const FLOOR_BOTTOM = -3.5;
const HOLD_H = 4;
const DECK_Y = 4.4;

const b = new MirrorBuilder();

// --- Ground: concrete quays and aprons; the rail yard in strips (gravel beds, rails). ---
b.add(-50, FLOOR_BOTTOM, -50, 37, 0, 50, 'floor');
let x = 37;
for (const [w, kind] of [
  [2, 'quay'],
  [0.66, 'bed'],
  [0.12, 'rail'],
  [1.44, 'bed'],
  [0.12, 'rail'],
  [0.66, 'bed'],
  [2.5, 'quay'],
  [0.66, 'bed'],
  [0.12, 'rail'],
  [1.44, 'bed'],
  [0.12, 'rail'],
  [0.66, 'bed'],
  [2.5, 'quay'],
] as const) {
  const color = kind === 'rail' ? 0x9a9ca0 : kind === 'bed' ? 0x4a3d33 : undefined;
  b.add(x, FLOOR_BOTTOM, -50, x + w, 0, 50, 'floor', color, color);
  x += w;
}

// --- The freighter across the middle (spans the middle line: placed once). ---
/** A hull wall with the red boot-top below 1 m and the dark hull above. */
const hull = (x0: number, z0: number, x1: number, z1: number, y0 = 0, y1 = HOLD_H): void => {
  if (y0 < 1) b.add(x0, y0, z0, x1, Math.min(1, y1), z1, 'wall', BOOT);
  if (y1 > 1) b.add(x0, Math.max(1, y0), z0, x1, y1, z1, 'wall', HULL);
};
// Long sides with the middle cargo door (x -3..3) and two side ports (x +-15..19).
for (const [z0, z1] of [
  [-8, -7.4],
  [7.4, 8],
] as const) {
  for (const [x0, x1] of [
    [-22, -19],
    [-15, -3],
    [3, 15],
    [19, 30],
  ] as const) {
    hull(x0, z0, x1, z1);
  }
  for (const [x0, x1] of [
    [-19, -15],
    [-3, 3],
    [15, 19],
  ] as const) {
    hull(x0, z0, x1, z1, 3.2, HOLD_H);
  }
}
// Engine room under the stern (solid), the bow in two steps, their deck caps.
hull(-30, -8, -22, 8);
hull(30, -6, 33.5, 6);
hull(33.5, -3.5, 36, 3.5);
b.add(-30, HOLD_H, -8, -22, DECK_Y, 8, 'platform', DECK);
b.add(30, HOLD_H, -6, 33.5, DECK_Y, 6, 'platform', DECK);
b.add(33.5, HOLD_H, -3.5, 36, DECK_Y, 3.5, 'platform', DECK);
// The deck over the hold with three hatches open (x -14..-8, -3..3, 8..14; z -4..4).
b.both(-22, HOLD_H, 4, 30, DECK_Y, 8, 'platform', DECK);
for (const [x0, x1] of [
  [-22, -14],
  [-8, -3],
  [3, 8],
  [14, 30],
] as const) {
  b.add(x0, HOLD_H, -4, x1, DECK_Y, 4, 'platform', DECK);
}
// Bulwarks along the deck edges (waist-high cover), a gap where the steps come up.
b.both(-22, DECK_Y, 7.6, 21.5, DECK_Y + 0.9, 8, 'platform', HULL);
b.both(24.5, DECK_Y, 7.6, 30, DECK_Y + 0.9, 8, 'platform', HULL);
// Deck cargo: a container row aft of the bow.
b.add(23.5, DECK_Y, 4.6, 29.6, DECK_Y + 2.6, 7.1, 'platform', RUST);
b.add(23.5, DECK_Y, -7.1, 29.6, DECK_Y + 2.6, -4.6, 'platform', BLUE);
// Steps inside the hold up through the west and east hatches (0.9 m each).
for (let k = 0; k < 4; k++) {
  b.add(-14, 0, -4 + k * 1.5, -8, 0.9 * (k + 1), -2.5 + k * 1.5, 'platform', STEEL);
  b.add(8, 0, 2.5 - k * 1.5, 14, 0.9 * (k + 1), 4 - k * 1.5, 'platform', STEEL);
}
// Crates in the hold along the walls.
b.both(-6.5, 0, 6.2, -4, 1.2, 7.4, 'platform', 0x8a6a46);
b.both(20, 0, 6.2, 23, 1.2, 7.4, 'platform', 0x8a6a46);
// The superstructure: bridge house, bridge deck with wings, stair landings, funnel, mast.
b.add(-29.5, DECK_Y, -6.5, -22.5, 11, 6.5, 'wall', WHITE, 0x8d9196);
b.add(-30.5, 11, -8.5, -21.5, 11.4, 8.5, 'platform', WHITE, 0x7e8388);
b.both(-22.5, 7.4, 4.5, -19.5, 7.8, 7.5, 'platform', STEEL);
b.add(-28, 11.4, -1.5, -25, 15, 1.5, 'wall', 0x2a2c30);
b.add(-28, 15, -1.5, -25, 16.2, 1.5, 'wall', 0xb02c24);
b.add(33, DECK_Y, -0.2, 33.4, 12, 0.2, 'wall', WHITE);
// Steps up the outside of the hull to the bulwark gap (players; bots stay on the ground).
for (let k = 0; k < 4; k++) {
  b.both(22, 0, 8 + k * 1.5, 24, 3.6 - k * 0.9, 9.5 + k * 1.5, 'platform', STEEL);
}

// --- West lane, the dry dock: a tug on keel blocks, gantries on pillars along both sides. ---
for (const gx of [-49, -35]) {
  b.add(gx, 3, -28, gx + 3, 3.4, 28, 'platform', STEEL, 0x6f747a);
  for (const pz of [3, 10, 18, 26]) {
    b.both(gx + 1.2, 0, pz - 0.3, gx + 1.8, 3, pz + 0.3, 'wall', STEEL);
  }
}
b.add(-42.5, 0, -5, -38.5, 0.8, 5, 'platform', 0x7a5a3a);
b.add(-43, 0.8, -6, -38, 3.6, 6, 'platform', 0xc4512c, 0x5d4a3c);
b.add(-42, 3.6, -2.5, -39, 5.8, 1.5, 'wall', WHITE, 0x8d9196);
b.both(-45.5, 0, 17, -43.5, 1, 19, 'platform', 0x8a6a46);
b.both(-37.5, 0, 22, -35.6, 2, 24, 'platform', 0x8a6a46);
// Steps up to the gantries at their ends.
for (const gx of [-49, -35]) {
  b.both(gx, 0, 28, gx + 3, 0.9, 29.5, 'platform', STEEL);
  b.both(gx, 0, 29.5, gx + 3, 1.8, 31, 'platform', STEEL);
  b.both(gx, 0, 31, gx + 3, 2.7, 32.5, 'platform', STEEL);
}

// --- East lane, the rail yard: box cars and tank cars on the two tracks. ---
const wagon = (x0: number, z0: number, z1: number, color: number, tank: boolean): void => {
  const top = tank ? 3.4 : 4;
  b.both(x0 + 0.3, 0, z0 + 0.6, x0 + 2.5, 0.8, z0 + 2, 'wall', 0x2a2c30);
  b.both(x0 + 0.3, 0, z1 - 2, x0 + 2.5, 0.8, z1 - 0.6, 'wall', 0x2a2c30);
  b.both(x0, 0.8, z0, x0 + 2.8, top, z1, 'platform', color, tank ? 0x3a3c40 : undefined);
};
wagon(44.6, 13, 25, 0x8c3a2a, false);
wagon(39.1, 4, 14, 0x3f4448, true);
// One box car on the middle line (placed once).
b.add(44.9, 0, -5.4, 47.1, 0.8, -4, 'wall', 0x2a2c30);
b.add(44.9, 0, 4, 47.1, 0.8, 5.4, 'wall', 0x2a2c30);
b.add(44.6, 0.8, -6, 47.4, 4, 6, 'platform', 0x2f5a7a);
b.both(37.5, 0, 2, 38.9, 1, 3.4, 'platform', 0x8a6a46);

// --- The aprons between ship and bases: containers, a portal crane, lamps. ---
b.containers(-27, 22, -21, 24.5, 2, RUST);
b.containers(-12, 18, -6, 20.5, 1, BLUE);
b.containers(2, 12, 8, 14.5, 1, GREEN);
b.containers(14, 20, 20, 22.5, 2, YELLOW);
b.containers(8, 27, 14, 29.5, 1, RUST);
for (const lx of [-7, 6]) {
  b.both(lx, 0, 26, lx + 1, 22, 27, 'wall', CRANE);
  b.both(lx, 0, 35.5, lx + 1, 22, 36.5, 'wall', CRANE);
}
b.both(-7, 22, 26, 7, 23.4, 27, 'wall', CRANE);
b.both(-7, 22, 35.5, 7, 23.4, 36.5, 'wall', CRANE);
b.both(-1.5, 23.4, 9, 1.5, 24.8, 37, 'wall', CRANE);
b.both(-1.5, 20.6, 12, 1.5, 23.4, 14.5, 'wall', WHITE);
for (const [lx, lz] of [
  [-30, 24],
  [12, 16],
  [34, 20],
  [-46, 36],
  [26, 42],
] as const) {
  b.both(lx - 0.15, 0, lz - 0.15, lx + 0.15, 9, lz + 0.15, 'wall', 0x3a3d42);
  b.both(lx - 0.5, 9, lz - 0.3, lx + 0.5, 9.3, lz + 0.3, 'wall', LAMP);
}

// --- The bases: a terminal with lit windows, containers screening the spawns. ---
b.both(-30, 0, 43, 30, 8, 50, 'wall', 0x86837c, 0x55585d);
b.both(-28, 4.2, 42.9, 28, 5.2, 43, 'wall', LAMP);
b.both(-18, 0, 31, -12, 2.6, 33.5, 'platform', BLUE);
b.both(12, 0, 31, 18, 2.6, 33.5, 'platform', RUST);
b.both(-44, 0, 31, -38, 2.6, 33.5, 'platform', GREEN);
b.both(30, 0, 44, 36, 3, 48, 'wall', 0x7d7a73, 0x4f5257);

// --- Bot graph (north half, mirrored; the middle line once). Bots stay on the ground. ---
const waypoints = mirroredGraph(
  [
    [-44.5, 9], // 0 dry dock, west of the tug's bow
    [-40.5, 22], // 1 dry dock
    [-28, 17], // 2 apron west
    [-17, 10.5], // 3 outside the west port
    [0, 10.5], // 4 outside the cargo door
    [17, 10.5], // 5 outside the east port
    [-14, 25], // 6
    [2, 22], // 7
    [28, 20], // 8 apron east (by the bow)
    [24, 26], // 9
    [43, 17], // 10 rail yard
    [-17, 5], // 11 hold, west port
    [0, 5], // 12 hold, at the cargo door
    [17, 5], // 13 hold, east port
    [-34, 38], // 14 base west
    [-4, 38], // 15 base middle
    [24, 38], // 16 base east
    [43, 38], // 17 base by the rails
    [-36.5, 9], // 18 dry dock, east of the tug's bow
  ],
  [
    [-44.5, 0], // west of the tug
    [-36.5, 0], // east of the tug
    [0, 0], // hold, under the middle hatch
    [43, 0], // rail yard
  ],
  [
    [0, 1],
    [0, 18],
    [18, 2],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 8],
    [2, 6],
    [6, 7],
    [7, 4],
    [7, 9],
    [9, 8],
    [8, 10],
    [3, 11],
    [11, 12],
    [12, 13],
    [12, 4],
    [13, 5],
    [1, 14],
    [6, 14],
    [14, 15],
    [7, 15],
    [15, 16],
    [9, 16],
    [16, 17],
    [10, 17],
  ],
  [
    [0, 0],
    [18, 1],
    [12, 2],
    [10, 3],
  ],
  [],
);

/** Base spawns, red (north) facing south; blue mirrored. */
const redBase: SpawnPoint[] = [
  [-42, 40],
  [-28, 40],
  [-8, 39],
  [6, 39],
  [22, 40],
  [43, 41],
].map(([sx, sz]) => ({ pos: { x: sx as number, y: 0, z: sz as number }, yaw: 0 }));
const blueBase: SpawnPoint[] = redBase.map((s) => ({
  pos: { x: s.pos.x, y: 0, z: -s.pos.z },
  yaw: Math.PI,
}));
/** Spawns out on the aprons and lanes (used when they are safe, e.g. after a flip). */
const laneNorth: SpawnPoint[] = [
  { pos: { x: -40.5, y: 0, z: 26 }, yaw: 0 },
  { pos: { x: -14, y: 0, z: 28 }, yaw: 0 },
  { pos: { x: 30, y: 0, z: 26 }, yaw: 0 },
  { pos: { x: 43, y: 0, z: 29 }, yaw: 0 },
];
const laneSpawns: SpawnPoint[] = [
  ...laneNorth,
  ...laneNorth.map((s) => ({ pos: { x: s.pos.x, y: 0, z: -s.pos.z }, yaw: Math.PI - s.yaw })),
];

/**
 * "Freighter" (v3 M29, replaces Harbor after the playtest): the Team Deathmatch map, about
 * 100 x 100 m, a dock at dusk with a freighter lying across the middle. Mirrored between
 * the bases (blue south, red north); three lanes like in CoD:
 * - middle, through the freighter: in at the cargo door or a side port, across the hold
 *   under open hatches; steps lead up to the deck, the bridge house towers over the stern
 *   (bridge deck at 11.4 m, recoil-climb from the stair landings);
 * - west, the dry dock: a low road past a tug on keel blocks, steel gantries on pillars
 *   above both sides;
 * - east, the rail yard: box and tank cars on two tracks, cover in a zigzag.
 * The aprons between ship and bases connect the lanes: containers, a portal crane, lamps.
 */
export const freighter: LevelDef = {
  id: 'freighter',
  version: 1,
  theme: 'evening',
  water: -2,
  boxes: b.boxes,
  spawn: { x: -8, y: 0, z: -39 },
  spawnYaw: Math.PI,
  killY: -2.8,
  dummies: [],
  duel: {
    spawns: [...redBase, ...blueBase, ...laneSpawns],
    waypoints,
    teamSpawns: [blueBase, redBase],
    lanes: [-40.5, 0, 43],
    laneAxis: 'z',
  },
};
