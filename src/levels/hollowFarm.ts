import type { BoxLook, LevelDef, Material, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph } from './build';

/** Paint (render only). */
const GRASS = 0x5f9440;
const GRASS_DARK = 0x4b7d36;
const EARTH = 0x7d5f42;
const ROAD = 0x8f7350;
const LEAF = [0x3f7a34, 0x4c8a38, 0x5a8f2f] as const;
const BARK = 0x5a4330;
const BARN = 0x8e3b2c;
const BARN_ROOF = 0x4c3a30;
const HAY = 0xc9a94e;
const STONE = 0x9a968a;
const PLASTER = 0xd9cfb8;
const ROOF_TILE = 0x8a4f35;
const TIMBER = 0x6e5236;
const SILO = 0xb4b7b4;
const HEDGE = 0x356b2e;

/** m: the banks closing the valley (higher than a recoil climb reaches). */
const BANK_H = 9;
const EDGE = 45;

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

// --- The ground: meadow with two dirt tracks along the valley and two across it. ---
const xs = [-EDGE - 4, -28, -24, 24, 28, EDGE + 4];
const zs = [-EDGE - 4, -26, -22, 22, 26, EDGE + 4];
for (let i = 0; i + 1 < xs.length; i++) {
  for (let k = 0; k + 1 < zs.length; k++) {
    const track = i === 1 || i === 3 || k === 1 || k === 3;
    const color = track ? ROAD : (i + k) % 2 === 0 ? GRASS : GRASS_DARK;
    const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[k], zs[k + 1]] as [
      number,
      number,
      number,
      number,
    ];
    box(x0, -2, z0, x1, 0, z1, 'floor', track ? 'dirt' : 'grass', EARTH, color);
  }
}

// --- Earth banks around the valley. ---
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [EDGE, EDGE + 4] : [-EDGE - 4, -EDGE];
  box(x0, 0, -EDGE, x1, BANK_H, EDGE, 'wall', 'grass', EARTH, GRASS_DARK);
}
both(-EDGE - 4, 0, EDGE, EDGE + 4, BANK_H, EDGE + 4, 'wall', 'grass', EARTH, GRASS_DARK);

// Bushes along the banks' foot, so they are no bare walls.
for (const side of [-1, 1] as const) {
  for (let k = 0; k < 9; k++) {
    const z0 = 6 + k * 4.4;
    const h = 1.4 + ((k * 7) % 5) * 0.35;
    const x0 = side > 0 ? 43.4 : -EDGE;
    const x1 = side > 0 ? EDGE : -43.4;
    if (k % 3 !== 2) both(x0, 0, z0, x1, h, z0 + 2.4 + (k % 2), 'wall', 'grass', HEDGE);
  }
}

/** A tree you can stand on: a trunk and three layers of leaves (real boxes, real cover). */
const tree = (x: number, z: number, k: number): void => {
  const leaf = LEAF[k % LEAF.length] as number;
  const grow = 0.2 * (k % 3);
  both(x - 0.4, 0, z - 0.4, x + 0.4, 3.2, z + 0.4, 'wall', 'wood', BARK);
  both(x - 2.2, 3.2, z - 2.2, x + 2.2, 4.3, z + 2.2, 'platform', 'grass', leaf);
  both(x - 1.6, 4.3, z - 1.6, x + 1.6, 5 + grow, z + 1.6, 'platform', 'grass', leaf);
};

// --- The barn in the middle: doors on all sides, a hay loft, a skylight. ---
const WALL = 0.5;
const BARN_H = 6;
const X = 10;
const Z = 8;
// Long walls with the door (3.2 m high) in the middle, on both sides.
both(-X, 0, Z - WALL, -2.5, BARN_H, Z, 'wall', 'wood', BARN);
both(2.5, 0, Z - WALL, X, BARN_H, Z, 'wall', 'wood', BARN);
both(-2.5, 3.2, Z - WALL, 2.5, BARN_H, Z, 'wall', 'wood', BARN);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [X - WALL, X] : [-X, -X + WALL];
  both(x0, 0, 2.5, x1, BARN_H, Z - WALL, 'wall', 'wood', BARN);
  box(x0, 3.2, -2.5, x1, BARN_H, 2.5, 'wall', 'wood', BARN);
}
// The roof around the skylight.
both(-X - 0.6, BARN_H, 3, X + 0.6, BARN_H + 0.5, Z + 0.6, 'platform', 'wood', BARN_ROOF);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [3, X + 0.6] : [-X - 0.6, -3];
  box(x0, BARN_H, -3, x1, BARN_H + 0.5, 3, 'platform', 'wood', BARN_ROOF);
}
// The loft along the west wall; hay bales lead up to it.
box(-X + WALL, 2.7, -Z + WALL, -4, 3, Z - WALL, 'platform', 'wood', TIMBER);
both(-4, 0, 3, -2.6, 2, 4.4, 'platform', 'dirt', HAY);
both(-2.6, 0, 3, -1.2, 1, 4.4, 'platform', 'dirt', HAY);
// Bales along the east wall as cover.
both(5, 0, 3.4, 8, 1.1, 5.2, 'platform', 'dirt', HAY);

// --- West: the orchard behind dry-stone walls. ---
both(-38, 0, 11.6, -29, 1.1, 12.4, 'wall', 'brick', STONE);
both(-23, 0, 11.6, -12, 1.1, 12.4, 'wall', 'brick', STONE);
[
  [-36, 6],
  [-31, 17],
  [-20, 6.5],
  [-15.5, 17],
  [-36, 18.5],
  [-19.5, 17.5],
].forEach(([x, z], k) => tree(x as number, z as number, k));

// --- East: the silo and the machine shed; a hay wagon. ---
both(30.5, 0, 9, 34.5, 8, 13, 'wall', 'brick', SILO, 0x8c8f8c);
for (const [px, pz] of [
  [22.4, 8.4],
  [29.6, 8.4],
  [22.4, 15.6],
  [29.6, 15.6],
] as const) {
  both(px - 0.2, 0, pz - 0.2, px + 0.2, 2.8, pz + 0.2, 'wall', 'wood', TIMBER);
}
both(22, 2.8, 8, 30.4, 3.2, 16, 'platform', 'wood', BARN_ROOF);
both(36, 0, 16, 40, 1.2, 18.4, 'platform', 'wood', TIMBER);
both(36.6, 1.2, 16.4, 39.4, 2.2, 18, 'platform', 'dirt', HAY);
// Fence along the track (hop it at speed).
both(15, 0, 18, 22, 1, 18.2, 'wall', 'wood', TIMBER);
both(31, 0, 20, 39.5, 1, 20.2, 'wall', 'wood', TIMBER);
[
  [17, 6],
  [39, 7],
].forEach(([x, z], k) => tree(x as number, z as number, k + 1));

// --- Middle north and south: a low rise of two terraces over the tracks' crossing. ---
both(-8, 0, 14, 8, 1, 20, 'platform', 'grass', EARTH, GRASS);
both(-5, 1, 15.5, 5, 2, 18.5, 'platform', 'grass', EARTH, GRASS_DARK);

// --- The bases: a farmhouse and a cottage, hedges for cover, trees along the bank. ---
const house = (x0: number, x1: number, z0: number, z1: number): void => {
  const H = 4;
  const door0 = (x0 + x1) / 2 - 1.3;
  const door1 = door0 + 2.6;
  both(x0, 0, z0, door0, H, z0 + WALL, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(door1, 0, z0, x1, H, z0 + WALL, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(door0, 2.9, z0, door1, H, z0 + WALL, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(x0, 0, z1 - WALL, x1, H, z1, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(x0, 0, z0 + WALL, x0 + WALL, H, z1 - WALL, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(x1 - WALL, 0, z0 + WALL, x1, H, z1 - WALL, 'wall', 'brick', PLASTER, ROOF_TILE);
  both(x0 - 0.5, H, z0 - 0.5, x1 + 0.5, H + 0.5, z1 + 0.5, 'platform', 'brick', ROOF_TILE);
};
house(-16, -4, 31, 40);
house(6, 18, 31, 40);
both(-39.5, 0, 29, -30, 2.2, 30.2, 'wall', 'grass', HEDGE);
both(30, 0, 29, 39.5, 2.2, 30.2, 'wall', 'grass', HEDGE);
both(-8, 0, 27.5, -3, 1.3, 28.5, 'wall', 'brick', STONE);
both(3, 0, 27.5, 8, 1.3, 28.5, 'wall', 'brick', STONE);
[
  [-40, 40],
  [-34, 42],
  [24, 41],
  [40, 41],
].forEach(([x, z], k) => tree(x as number, z as number, k + 2));

const waypoints = mirroredGraph(
  [
    [-26, 5], // 0 west track
    [-26, 12], // 1
    [-26, 24], // 2 crossing
    [-41.5, 24], // 3
    [-11, 24], // 4
    [0, 24.5], // 5 before the bases' wall
    [11, 24], // 6
    [26, 24], // 7 crossing
    [41.5, 24], // 8 east edge (behind the fence)
    [26, 12], // 9 under the shed
    [26, 5], // 10
    [0, 11], // 11 before the barn door
    [-11, 11], // 12
    [11, 11], // 13
    [41.5, 12], // 14
    [-41.5, 12], // 15
    [-26, 36], // 16 base
    [-41.5, 34], // 17
    [0, 33], // 18 between the houses
    [26, 36], // 19
    [41.5, 34], // 20
    [0, 5], // 21 in the barn
  ],
  [
    [0, 0], // barn
    [-26, 0],
    [26, 0],
    [-41.5, 0],
    [41.5, 0],
    [-14, 0],
    [14, 0],
  ],
  [
    [0, 1],
    [1, 2],
    [2, 3],
    [2, 4],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 9],
    [9, 10],
    [11, 12],
    [11, 13],
    [12, 4],
    [13, 6],
    [11, 21],
    [3, 15],
    [2, 16],
    [16, 17],
    [3, 17],
    [5, 18],
    [7, 19],
    [19, 20],
    [8, 20],
    [8, 14],
    [7, 8],
  ],
  [
    [0, 1],
    [10, 2],
    [15, 3],
    [14, 4],
    [21, 0],
  ],
  [
    [0, 5],
    [5, 1],
    [0, 6],
    [6, 2],
    [1, 3],
    [2, 4],
  ],
);

/** Base spawns, north facing south; south mirrored. */
const north: SpawnPoint[] = [
  [-38, 36],
  [-27, 38],
  [-22, 33],
  [0, 36],
  [1, 41],
  [23, 33],
  [27, 38],
  [38, 36],
].map(([sx, sz]) => ({ pos: { x: sx as number, y: 0, z: sz as number }, yaw: 0 }));
const south: SpawnPoint[] = north.map((s) => ({
  pos: { x: s.pos.x, y: 0, z: -s.pos.z },
  yaw: Math.PI,
}));
const fieldNorth: SpawnPoint[] = [
  { pos: { x: -41, y: 0, z: 17 }, yaw: 0 },
  { pos: { x: -8, y: 0, z: 26 }, yaw: 0 },
  { pos: { x: 12, y: 0, z: 27 }, yaw: 0 },
  { pos: { x: 41, y: 0, z: 26 }, yaw: 0 },
];
const fieldSpawns: SpawnPoint[] = [
  ...fieldNorth,
  ...fieldNorth.map((s) => ({ pos: { x: s.pos.x, y: 0, z: -s.pos.z }, yaw: Math.PI })),
];

/**
 * "Hollow Farm" (v3 M31 playtest: a natural map after all the stone): a farm in a green
 * valley, about 90 x 90 m, mirrored between the bases (blue south, red north). Grass and
 * dirt tracks, earth banks around it. Three lanes: west the orchard behind dry-stone walls,
 * trees you can climb; middle the barn with its hay loft and skylight over a low rise;
 * east the silo (the long sight line, via the shed roof) and the shed. The straight dirt
 * tracks are made for slides and bunny hops; low walls and fences to hop at speed.
 */
export const hollowFarm: LevelDef = {
  id: 'hollow-farm',
  version: 1,
  theme: 'meadow',
  boxes: b.boxes,
  spawn: { x: 0, y: 0, z: -36 },
  spawnYaw: Math.PI,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [...north, ...south, ...fieldSpawns],
    waypoints,
    teamSpawns: [south, north],
    lanes: [-26, 0, 26],
    laneAxis: 'z',
  },
};
