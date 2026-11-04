import type { BoxLook, LevelDef, Material, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph } from './build';

/** Paint (render only). */
const WOOD = 0x8a5a3a;
const CARPET = 0x7a2f3a;
const TERRACE = 0xa89c8a;
const PLASTER = 0xdcd5c6;
const OUTSIDE = 0xcdb89a;
const DARK = 0x2f3640;
const BRASS = 0xb08a42;
const MARBLE = 0xe8e2d6;
const PLANT = 0x47803a;
const ROOF = 0x4b5058;

/** m: the outer walls of the building, its two stories. */
const X = 26;
const Z = 20;
const T = 0.4;
const FLOOR2 = 4.5;
const SLAB = 0.4;
const ROOF_Y = 9;
/** m: door height. */
const DOOR = 3.2;

const b = new MirrorBuilder();
const box = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  material: Material,
  look: BoxLook,
  color: number,
  top = color,
): void => b.add(x0, y0, z0, x1, y1, z1, material, color, top, look);
const both = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  material: Material,
  look: BoxLook,
  color: number,
  top = color,
): void => b.both(x0, y0, z0, x1, y1, z1, material, color, top, look);

// --- Floors: parquet inside, a carpet through the middle, terraces outside with open edges. ---
box(-X, -1, -Z, -9, 0, Z, 'floor', 'parquet', DARK, WOOD);
box(9, -1, -Z, X, 0, Z, 'floor', 'parquet', DARK, WOOD);
box(-9, -1, -Z, 9, 0, Z, 'floor', 'plaster', DARK, CARPET);
both(-38, -1, Z, 38, 0, 30, 'floor', 'plaster', DARK, TERRACE);
box(X, -1, -Z, 38, 0, Z, 'floor', 'plaster', DARK, TERRACE);
box(-38, -1, -Z, -X, 0, Z, 'floor', 'plaster', DARK, TERRACE);

// --- Outer walls, ground floor and upper floor, with doors and big openings. ---
const doors = [
  [-23, -17],
  [-3, 3],
  [17, 23],
] as const;
let at = -X;
for (const [d0, d1] of [...doors, [X, X] as const]) {
  if (d0 > at) both(at, 0, Z - T, d0, ROOF_Y, Z, 'wall', 'plaster', OUTSIDE);
  if (d1 > d0) {
    both(d0, DOOR, Z - T, d1, FLOOR2, Z, 'wall', 'plaster', OUTSIDE);
    // The openings upstairs look out over the terrace: step out and you fall.
    both(d0, FLOOR2 + 3, Z - T, d1, ROOF_Y, Z, 'wall', 'plaster', OUTSIDE);
  }
  at = d1;
}
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [X - T, X] : [-X, -X + T];
  // Doors at the middle and at z = +-10..14.
  both(x0, 0, 3, x1, ROOF_Y, 10, 'wall', 'plaster', OUTSIDE);
  both(x0, 0, 14, x1, ROOF_Y, Z - T, 'wall', 'plaster', OUTSIDE);
  both(x0, DOOR, 10, x1, ROOF_Y, 14, 'wall', 'plaster', OUTSIDE);
  box(x0, DOOR, -3, x1, ROOF_Y, 3, 'wall', 'plaster', OUTSIDE);
}

// --- The upper floor around the atrium, the roof around the skylight. ---
const A = 9;
const S = 6;
both(-X + T, FLOOR2 - SLAB, A, X - T, FLOOR2, Z - T, 'platform', 'parquet', PLASTER, WOOD);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [A, X - T] : [-X + T, -A];
  box(x0, FLOOR2 - SLAB, -A, x1, FLOOR2, A, 'platform', 'parquet', PLASTER, WOOD);
}
both(-X, ROOF_Y, S, X, ROOF_Y + SLAB, Z, 'platform', 'plaster', ROOF);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [S, X] : [-X, -S];
  box(x0, ROOF_Y, -S, x1, ROOF_Y + SLAB, S, 'platform', 'plaster', ROOF);
}
// Pillars at the atrium's corners, a fountain in its middle.
for (const s of [-1, 1] as const) {
  both(s * A - 0.5, 0, A - 0.5, s * A + 0.5, ROOF_Y, A + 0.5, 'wall', 'plaster', MARBLE);
}
box(-3, 0, -3, 3, 1.1, 3, 'platform', 'plaster', MARBLE, 0x3f7f95);
box(-0.6, 1.1, -0.6, 0.6, 3, 0.6, 'wall', 'plaster', BRASS);

// --- Stairs: four flights up the atrium's sides (hop up, 1 m a step). ---
for (const [x0, x1] of [
  [6.5, 8.5],
  [-8.5, -6.5],
] as const) {
  both(x0, 0, 1, x1, 1, 3, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 3, x1, 2, 5, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 5, x1, 3, 7, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 7, x1, 4, 8.5, 'platform', 'parquet', MARBLE, WOOD);
}
// The railing around the atrium upstairs, as cover (a gap at each stair).
both(-4, FLOOR2, A - 0.1, 4, FLOOR2 + 1, A + 0.1, 'wall', 'plaster', BRASS);
for (const s of [-1, 1] as const) {
  box(s * A - 0.1, FLOOR2, -4, s * A + 0.1, FLOOR2 + 1, 4, 'wall', 'plaster', BRASS);
}

// --- Rooms in the four corners, downstairs and up, with a door each. ---
for (const s of [-1, 1] as const) {
  const [x0, x1, d0, d1] = (s > 0 ? [12, X - T, 15, 19] : [-X + T, -12, -19, -15]) as [
    number,
    number,
    number,
    number,
  ];
  // The room's corridor side at z = 10, its door at x 15..19.
  both(x0, 0, 10, d0, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  both(d1, 0, 10, x1, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  both(d0, DOOR, 10, d1, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  // Its side toward the middle corridor, a door near the outer wall.
  const [wx0, wx1] = s > 0 ? [12, 12.3] : [-12.3, -12];
  both(wx0, 0, 10.3, wx1, FLOOR2 - SLAB, 15, 'wall', 'plaster', PLASTER);
  // Upstairs the same room, the door the other way.
  both(x0, FLOOR2, 10, d0, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  both(d1, FLOOR2, 10, x1, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  both(d0, FLOOR2 + DOOR, 10, d1, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  // A desk and a sofa to slide past.
  const cx = s * 21;
  both(cx - 1.4, 0, 17.6, cx + 1.4, 1.05, 18.8, 'platform', 'wood', WOOD);
  both(cx - 1.4, FLOOR2, 15, cx + 1.4, FLOOR2 + 1.05, 16.2, 'platform', 'wood', WOOD);
}
// The reception desk north and south of the atrium.
both(-5, 0, 13.5, 2, 1.1, 14.5, 'platform', 'wood', WOOD, MARBLE);

// --- Outside: planters on the terraces, low edges in parts; the rest is open air. ---
for (const [x0, z0, x1, z1] of [
  [-32, 22, -28, 23.2],
  [-12, 24, -8, 25.2],
  [8, 22.4, 12, 23.6],
  [28, 24, 32, 25.2],
  [-3, 27.4, 3, 28.6],
] as const) {
  both(x0, 0, z0, x1, 1.1, z1, 'platform', 'plaster', OUTSIDE, PLANT);
}
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [30, 33] : [-33, -30];
  both(x0, 0, 7, x1, 1.1, 8.2, 'platform', 'plaster', OUTSIDE, PLANT);
  both(x0, 0, 15, x1, 1.1, 16.2, 'platform', 'plaster', OUTSIDE, PLANT);
  // Low parapets along part of the edge: the gaps between them are the way down.
  const [p0, p1] = s > 0 ? [37.6, 38] : [-38, -37.6];
  both(p0, 0, 3, p1, 0.7, 12, 'wall', 'plaster', OUTSIDE);
}
// A balcony over each main door, reached from the openings upstairs.
both(-5, FLOOR2 - SLAB, Z, 5, FLOOR2, 23, 'platform', 'plaster', OUTSIDE, TERRACE);
// Out over the void, a dash or a hop from the terraces: a sun deck and a helipad.
box(42, -1, -7, 50, 0, 7, 'floor', 'parquet', DARK, WOOD);
box(44, 0, -2, 47, 1.1, 2, 'platform', 'plaster', MARBLE);
box(-52, -1, -8, -42, 0, 8, 'floor', 'plaster', DARK, 0x565c66);
box(-48, 0, -8, -46, 1, -6.6, 'wall', 'plaster', BRASS);
box(-48, 0, 6.6, -46, 1, 8, 'wall', 'plaster', BRASS);

const waypoints = mirroredGraph(
  [
    [0, 25.6], // 0 terrace before the middle door
    [-20, 26], // 1
    [20, 26], // 2
    [-34, 26], // 3
    [34, 26], // 4
    [0, 18], // 5 lobby behind the door
    [-17, 15], // 6 room
    [17, 15], // 7 room
    [-17, 7], // 8 corridor
    [17, 7], // 9
    [-10.8, 11], // 10
    [7, 11], // 11 before the atrium
    [10.8, 11], // 12
    [-4.7, 7], // 13
    [4.7, 7], // 14
    [-35, 12], // 15 side terrace
    [35, 12], // 16
    [-35, 18], // 17
    [35, 18], // 18
    [-22, 12], // 19 at the side door
    [22, 12], // 20
    [-11, 8], // 21 corridor corner
    [11, 8], // 22
  ],
  [
    [4.7, 0], // atrium, either side of the fountain
    [-4.7, 0],
    [10.5, 0],
    [-10.5, 0],
    [20, 0],
    [-20, 0],
    [35, 0],
    [-35, 0],
  ],
  [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 4],
    [0, 5],
    [5, 11],
    [11, 10],
    [11, 12],
    [11, 13],
    [11, 14],
    [10, 21],
    [21, 8],
    [12, 22],
    [22, 9],
    [8, 6],
    [9, 7],
    [6, 1],
    [7, 2],
    [6, 19],
    [7, 20],
    [19, 15],
    [20, 16],
    [15, 17],
    [16, 18],
    [17, 3],
    [18, 4],
  ],
  [
    [14, 0],
    [13, 1],
    [8, 5],
    [9, 4],
    [15, 7],
    [16, 6],
  ],
  [
    [0, 2],
    [1, 3],
    [2, 4],
    [3, 5],
    [4, 6],
    [5, 7],
  ],
);

/** Base spawns on the terrace, north facing south; south mirrored. */
const north: SpawnPoint[] = [
  [-35, 28],
  [-24, 28.5],
  [-14, 27],
  [-6, 28.5],
  [6, 28.5],
  [14, 27],
  [24, 28.5],
  [35, 28],
].map(([sx, sz]) => ({ pos: { x: sx as number, y: 0, z: sz as number }, yaw: 0 }));
const south: SpawnPoint[] = north.map((s) => ({
  pos: { x: s.pos.x, y: 0, z: -s.pos.z },
  yaw: Math.PI,
}));
const inNorth: SpawnPoint[] = [
  { pos: { x: -16, y: 0, z: 18 }, yaw: 0 },
  { pos: { x: 16, y: 0, z: 18 }, yaw: 0 },
  { pos: { x: -8, y: 0, z: 17 }, yaw: 0 },
  { pos: { x: 8, y: 0, z: 17 }, yaw: 0 },
];
const inSpawns: SpawnPoint[] = [
  ...inNorth,
  ...inNorth.map((s) => ({ pos: { x: s.pos.x, y: 0, z: -s.pos.z }, yaw: Math.PI })),
];

/**
 * "Skyline Hotel" (v3 M31 playtest: an indoor map with outdoor parts you can fall from): the
 * top of a hotel tower above the clouds, about 76 x 60 m plus two decks. Mirrored between
 * the bases on the north and south terraces. Inside two stories around a skylit atrium
 * with a fountain: hop up the stairs on its sides, take the parquet corridors and corner
 * rooms below, the carpet through the middle for slides. Outside: terraces with open
 * edges; the big openings upstairs drop you onto them; and over the void a dash or hop
 * away a sun deck in the east, a helipad in the west.
 */
export const skylineHotel: LevelDef = {
  id: 'skyline-hotel',
  version: 1,
  theme: 'skyline',
  boxes: b.boxes,
  spawn: { x: 0, y: 0, z: -25.5 },
  spawnYaw: Math.PI,
  killY: -24,
  dummies: [],
  duel: {
    spawns: [...north, ...south, ...inSpawns],
    waypoints,
    teamSpawns: [south, north],
    lanes: [-20, 0, 20],
    laneAxis: 'z',
  },
};
