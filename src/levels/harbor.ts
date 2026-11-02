import type { Box, LevelDef, Material, SpawnPoint, Waypoint } from '../sim/types';

/** Container paint (render only). */
const RUST = 0xb4532f;
const BLUE = 0x2f6aa0;
const GREEN = 0x3f7d58;
const YELLOW = 0xd29f2e;
const WHITE = 0xd8d4c8;
const TEAL = 0x2c8585;
/** m: one container's height, the hall's walls, the floors' depth into the water. */
const CH = 2.6;
const HALL_H = 6;
const FLOOR_BOTTOM = -3.5;

const boxes: Box[] = [];

function add(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  material: Material,
  color?: number,
  topColor?: number,
): void {
  const b: Box = { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, material };
  if (color !== undefined) b.color = color;
  if (topColor !== undefined) b.topColor = topColor;
  boxes.push(b);
}

/** A box north of the middle and its mirror image south (the map is mirrored in z). */
function both(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  material: Material,
  color?: number,
  topColor?: number,
): void {
  add(x0, y0, z0, x1, y1, z1, material, color, topColor);
  add(x0, y0, -z1, x1, y1, -z0, material, color, topColor);
}

/** A stack of `levels` containers (each its own box, so the seams show). */
function containers(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  levels: number,
  color: number,
): void {
  for (let k = 0; k < levels; k++) both(x0, k * CH, z0, x1, (k + 1) * CH, z1, 'platform', color);
}

// --- Ground: the quay (west), the yard and the hall (middle, east), the two bases. ---
add(-44, FLOOR_BOTTOM, -30, -24, 0, 30, 'floor');
add(-18, FLOOR_BOTTOM, -30, 46, 0, 30, 'floor');
both(-44, FLOOR_BOTTOM, 30, 46, 0, 50, 'floor');
// Steel bridges over the canal between quay and yard (the connectors at a third).
both(-24.2, -0.6, 13, -17.8, 0, 17, 'floor', 0x58616b, 0x77746c);

// --- West lane, the quay: long sight lines, the water one step away. ---
for (const z of [5, 17, 26]) both(-43.6, 0, z - 0.3, -43, 0.8, z + 0.3, 'platform', 0x2a2e33);
both(-34, 0, 8, -31, 1.2, 10, 'platform', 0x9c7448);
both(-40, 0, 14, -37.5, 1, 16, 'platform', 0x3d6b7a);
both(-28, 0, 20, -25.5, CH, 22.5, 'platform', TEAL);
// The fishing boat moored in the middle: deck, gunwales, a gangway, the wheelhouse.
add(-53, -2.6, -8, -46, -0.5, 8, 'floor', 0x24425a, 0x9b7a55);
add(-51.5, -2.6, 8, -47.5, -0.5, 10.5, 'floor', 0x24425a, 0x9b7a55);
add(-51.5, -2.6, -10.5, -47.5, -0.5, -8, 'floor', 0x24425a, 0x9b7a55);
add(-53.4, -0.5, -8, -53, 0.3, 8, 'platform', 0xe7e2d6);
both(-46, -0.5, 1.5, -45.6, 0.3, 8, 'platform', 0xe7e2d6);
add(-46, -0.8, -1.2, -44, -0.3, 1.2, 'floor', 0x6b5a46, 0x9b7a55);
add(-52, -0.5, -3, -48, 2.3, 1, 'platform', 0xe7e2d6, 0x8a9096);
add(-50.3, 2.3, 2.2, -49.7, 7, 2.8, 'wall', 0xd9d4c8);

// --- Middle lane, the container yard under the gantry crane. ---
containers(-16.5, 4, -14, 10.1, 1, BLUE);
containers(-10, 9, -3.9, 11.5, 2, RUST);
containers(2, 5.5, 8.1, 8, 1, GREEN);
containers(13, 8, 15.5, 14.1, 2, YELLOW);
containers(-13, 18, -6.9, 20.5, 1, TEAL);
containers(-1.25, 15, 1.25, 21.1, 1, WHITE);
containers(5, 19, 11.1, 21.5, 2, RUST);
containers(-16.5, 22, -14, 28.1, 1, GREEN);
containers(13, 23, 15.5, 27, 1, BLUE);
add(-7, 0, -3.05, -4.5, CH, 3.05, 'platform', RUST);
add(4.5, 0, -3.05, 7, CH, 3.05, 'platform', BLUE);
// The crane: four legs, cross beams, the girder (a high, open walkway) and its cabin.
for (const x of [-16, 15]) {
  both(x, 0, 1.2, x + 1, 8, 2.2, 'wall', YELLOW);
  add(x, 7.4, -2.2, x + 1, 8, 2.2, 'wall', YELLOW);
}
add(-17, 8, -1.5, 17, 8.6, 1.5, 'platform', YELLOW, 0x8f8a7e);
add(-2, 5.8, -1.5, 2, 8, 1.5, 'wall', 0xe2ded2);
add(-9, 8.6, -1.5, -7.5, 9.6, 1.5, 'platform', 0x3a3f45);
add(7.5, 8.6, -1.5, 9, 9.6, 1.5, 'platform', 0x3a3f45);

// --- East lane, the fish hall: rooms, counters, a mezzanine; close quarters. ---
const HALL = 0xd6d0c2;
/** Standing-seam roof, blue-gray metal. */
const ROOF = 0x5f7682;
add(45.4, 0, -26, 46, HALL_H, 26, 'wall', HALL);
both(18, 0, 1.5, 18.6, HALL_H, 13.5, 'wall', HALL);
both(18, 0, 16.5, 18.6, HALL_H, 25.4, 'wall', HALL);
both(18, 3.2, 13.5, 18.6, HALL_H, 16.5, 'wall', HALL);
add(18, 3.2, -1.5, 18.6, HALL_H, 1.5, 'wall', HALL);
both(18, 0, 25.4, 29, HALL_H, 26, 'wall', HALL);
both(35, 0, 25.4, 46, HALL_H, 26, 'wall', HALL);
both(29, 4, 25.4, 35, HALL_H, 26, 'wall', HALL);
// Roof with two skylights per half.
add(18, HALL_H, -4, 46, HALL_H + 0.5, 4, 'wall', HALL, ROOF);
for (const [z0, z1, open] of [
  [4, 8, false],
  [8, 12, true],
  [12, 18, false],
  [18, 22, true],
  [22, 26, false],
] as const) {
  if (!open) both(18, HALL_H, z0, 46, HALL_H + 0.5, z1, 'wall', HALL, ROOF);
  else {
    both(18, HALL_H, z0, 28, HALL_H + 0.5, z1, 'wall', HALL, ROOF);
    both(36, HALL_H, z0, 46, HALL_H + 0.5, z1, 'wall', HALL, ROOF);
  }
}
// On the roof: vents and a plant room (only seen from the crane and from afar).
both(21, HALL_H + 0.5, 15, 24, HALL_H + 1.6, 17, 'wall', 0x9aa0a6);
both(40, HALL_H + 0.5, 6, 44, HALL_H + 2.4, 10, 'wall', 0xcfc8b8, 0x6c7378);
add(22, HALL_H + 0.5, -1, 25, HALL_H + 1.4, 1, 'wall', 0x9aa0a6);

// Partitions at z = +-12 with two doorways each.
for (const [x0, x1] of [
  [18.6, 22],
  [25, 31],
  [34, 38],
]) {
  both(x0 as number, 0, 11.7, x1 as number, HALL_H, 12.3, 'wall', HALL);
}
both(22, 3.2, 11.7, 25, HALL_H, 12.3, 'wall', HALL);
both(31, 3.2, 11.7, 34, HALL_H, 12.3, 'wall', HALL);
// Cold rooms along the east wall, a corridor between them.
both(38, 0, 4, 45.4, 4.5, 11, 'wall', 0xdfe4e6);
both(38, 0, 17, 45.4, 4.5, 24, 'wall', 0xdfe4e6);
// Steel counters and a pillar.
both(23, 0, 5.5, 31, 1.1, 6.5, 'platform', 0x9aa3a8);
both(23, 0, 19, 30, 1.1, 20, 'platform', 0x9aa3a8);
both(26, 0, 1.8, 30, 1.1, 2.6, 'platform', 0x9aa3a8);
both(30, 0, 16.5, 30.8, HALL_H, 17.3, 'wall', HALL);
// The mezzanine over the middle of the hall: steps up from the west, a parapet.
add(30, 0, -4, 32.5, 0.9, -2, 'platform', 0x7a6a58);
add(32.5, 0, -4, 35, 1.8, -2, 'platform', 0x7a6a58);
add(35, 0, -4, 37, 2.7, -2, 'platform', 0x7a6a58);
add(37, 3, -4, 45.4, 3.4, 4, 'platform', 0x6d737a, 0x8d8a82);
add(37, 3.4, -1, 37.4, 4.4, 4, 'platform', 0x6d737a);
both(37, 0, 3.4, 37.6, 3, 4, 'wall', HALL);

// --- The bases: a terminal building at the back, containers screening the spawns. ---
both(-22, 0, 44, 22, 7, 50, 'wall', 0xc9c1b2, 0x7f8388);
both(-14, 0, 31, -8, CH, 33.5, 'platform', BLUE);
both(8, 0, 31, 14, CH, 33.5, 'platform', RUST);
both(-40, 0, 31, -34, CH, 33.5, 'platform', GREEN);
both(24, 0, 38, 30, 3, 42, 'wall', 0xbfb6a6, 0x6f747a);
for (const x of [-43.6, 45.4]) both(x, 0, 47, x + 0.6, 0.8, 47.6, 'platform', 0x2a2e33);

// --- Bot graph (north half, mirrored; the middle row once). ---
const north: [number, number][] = [
  [-38, 10], // 0 quay
  [-29, 15], // 1 quay at the bridge
  [-31, 27], // 2 quay near the base
  [-21, 15], // 3 bridge
  [-12, 14], // 4 yard west
  [-3, 13], // 5 yard middle
  [10, 15], // 6 yard east
  [-4, 25], // 7 yard near the base
  [9, 26], // 8
  [16.5, 15], // 9 outside the hall's north door
  [21, 15], // 10 inside it
  [23.5, 12], // 11 doorway in the partition
  [21.5, 8], // 12
  [32.5, 15], // 13 north room
  [32.5, 12], // 14 second doorway
  [32.5, 8], // 15
  [41.5, 14], // 16 corridor between the cold rooms
  [32, 22], // 17 north end of the hall
  [-30, 37], // 18 base west
  [-4, 37], // 19 base middle
  [19, 36], // 20 base east
  [32, 34], // 21 before the hall's end door
];
const middle: [number, number][] = [
  [-38, 0], // quay
  [-11, 0], // yard west of the crane
  [0, 0], // under the girder, between the containers
  [11, 0], // yard east
  [16.5, 0], // outside the hall's middle door
  [21, 0], // inside it
  [33, 0], // before the steps
  [41, 0], // under the mezzanine
];
const northLinks: [number, number][] = [
  [0, 1],
  [1, 2],
  [1, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [5, 7],
  [7, 8],
  [6, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [10, 13],
  [13, 14],
  [14, 15],
  [12, 15],
  [13, 16],
  [13, 17],
  [17, 21],
  [2, 18],
  [18, 19],
  [7, 19],
  [8, 19],
  [19, 20],
  [20, 21],
];
// Links from a north point to a middle point (mirrored for the south).
const toMiddle: [number, number][] = [
  [0, 0],
  [4, 1],
  [5, 2],
  [6, 3],
  [12, 5],
];
const middleLinks: [number, number][] = [
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
];
const n = north.length;
// Index: north 0..n-1, south n..2n-1, middle 2n..2n+m-1.
const points: [number, number][] = [
  ...north,
  ...north.map(([x, z]): [number, number] => [x, -z]),
  ...middle,
];
const links: number[][] = points.map(() => []);
const link = (a: number, b: number): void => {
  (links[a] as number[]).push(b);
  (links[b] as number[]).push(a);
};
for (const [a, b] of northLinks) {
  link(a, b);
  link(a + n, b + n);
}
for (const [a, b] of toMiddle) {
  link(a, 2 * n + b);
  link(a + n, 2 * n + b);
}
for (const [a, b] of middleLinks) link(2 * n + a, 2 * n + b);
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: links[i] as number[],
}));

/** Base spawns, red (north) facing south; blue mirrored. */
const redBase: SpawnPoint[] = [
  [-38, 40],
  [-30, 41],
  [-6, 40],
  [4, 40],
  [16, 40],
  [34, 40],
].map(([x, z]) => ({ pos: { x: x as number, y: 0, z: z as number }, yaw: 0 }));
const blueBase: SpawnPoint[] = redBase.map((s) => ({
  pos: { x: s.pos.x, y: 0, z: -s.pos.z },
  yaw: Math.PI,
}));
/** Spawns out in the lanes (used when they are safe, e.g. after a flip). */
const laneNorth: SpawnPoint[] = [
  { pos: { x: -40, y: 0, z: 24 }, yaw: 0 },
  { pos: { x: -10, y: 0, z: 27 }, yaw: 0 },
  { pos: { x: 24, y: 0, z: 22 }, yaw: 0 },
  { pos: { x: 42, y: 0, z: 14 }, yaw: Math.PI / 2 },
];
const laneSpawns: SpawnPoint[] = [
  ...laneNorth,
  ...laneNorth.map((s) => ({
    pos: { x: s.pos.x, y: 0, z: -s.pos.z },
    yaw: Math.PI - s.yaw,
  })),
];

/**
 * "Harbor" (v3 M28): the Team Deathmatch map, about 100 x 100 m, a container port in the
 * morning sun with water all around (falling in is a ring-out). Mirrored between the two
 * bases (blue south, red north), three lanes run between them like in CoD:
 * - west, the quay: long and open along the water, bollards and crates, a fishing boat
 *   moored halfway (its wheelhouse is a perch); the sniper lane;
 * - middle, the container yard: stacks in one and two levels, and over the middle a
 *   gantry crane whose girder is the high, exposed power position (recoil-climb up from
 *   the containers below it);
 * - east, the fish hall: rooms, doorways, counters, cold rooms and a mezzanine; close
 *   quarters.
 * Steel bridges over the canal and the hall's west doors connect the lanes at a third.
 */
export const harbor: LevelDef = {
  id: 'harbor',
  version: 1,
  theme: 'harbor',
  water: -2,
  boxes,
  spawn: { x: -6, y: 0, z: -40 },
  spawnYaw: Math.PI,
  killY: -2.8,
  dummies: [],
  duel: {
    spawns: [...redBase, ...blueBase, ...laneSpawns],
    waypoints,
    teamSpawns: [blueBase, redBase],
    lanes: [-34, 0, 31],
    laneAxis: 'z',
  },
};
