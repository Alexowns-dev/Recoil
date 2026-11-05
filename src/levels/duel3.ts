import type { Box, LevelDef, Material, Waypoint } from '../sim/types';
import { shelters } from './spawnCover';

function box(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  material: Material,
): Box {
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, material };
}

/**
 * Bot navigation graph, ground level only: a ring around the center (outside the corner
 * blocks and low walls), a point at each bridge end and three points on each island.
 * Links are checked against the boxes (levels.test.ts).
 */
const points: [number, number][] = [
  [12, 0], // 0 ring east, at the east bridge
  [12, 11], // 1
  [0, 11], // 2 ring north, at the north bridge
  [-12, 11], // 3
  [-12, 0], // 4 ring west
  [-12, -11], // 5
  [0, -11], // 6 ring south
  [12, -11], // 7
  [26, 0], // 8 east island
  [28, 8], // 9
  [28, -8], // 10
  [-26, 0], // 11 west island
  [-28, -8], // 12
  [-28, 8], // 13
  [0, 22], // 14 north island
  [7, 25], // 15
  [-7, 25], // 16
  [0, -22], // 17 south island
  [-7, -25], // 18
  [7, -25], // 19
];
const links: number[][] = [
  [1, 7, 8],
  [0, 2],
  [1, 3, 14],
  [2, 4],
  [3, 5, 11],
  [4, 6],
  [5, 7, 17],
  [6, 0],
  [0, 9, 10],
  [8],
  [8],
  [4, 12, 13],
  [11],
  [11],
  [2, 15, 16],
  [14],
  [14],
  [6, 18, 19],
  [17],
  [17],
];
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: links[i] as number[],
}));

/** Spawn shelters (M22): two on each side island, one under each floating ledge. */
const sheltered = shelters(
  [
    [32.5, 7.3, -1, 0],
    [-32.5, -7.3, 1, 0],
    [32.5, -7.3, -1, 0],
    [-32.5, 7.3, 1, 0],
    [0, 28.5, 0, -1],
    [0, -28.5, 0, 1],
  ],
  waypoints,
);

/**
 * Duel arena 3, "Sky Crown" (M21): the large arena at dusk, about 68 x 60 m. A central
 * island with a tower and a floating crown platform (reached over four 2 m blocks), and
 * four outer islands on 3 m bridges. The 6 m gaps between the islands are a recoil long
 * jump; each side island has a 4 m lookout, the north and south ones a floating ledge.
 */
export const duel3: LevelDef = {
  id: 'duel-3',
  version: 2, // v2 (M22): spawn shelters
  theme: 'dusk',
  boxes: [
    // Central island and its bridges.
    box(-18, -1, -14, 18, 0, 14, 'floor'),
    box(18, -1, -1.5, 24, 0, 1.5, 'floor'),
    box(-24, -1, -1.5, -18, 0, 1.5, 'floor'),
    box(-1.5, -1, 14, 1.5, 0, 20, 'floor'),
    box(-1.5, -1, -20, 1.5, 0, -14, 'floor'),
    // The crown: a tower, four 2 m blocks around it, the platform floating over it.
    box(-1.5, 0, -1.5, 1.5, 7, 1.5, 'wall'),
    box(4.5, 0, 4.5, 7.5, 2, 7.5, 'platform'),
    box(-7.5, 0, 4.5, -4.5, 2, 7.5, 'platform'),
    box(4.5, 0, -7.5, 7.5, 2, -4.5, 'platform'),
    box(-7.5, 0, -7.5, -4.5, 2, -4.5, 'platform'),
    box(-4, 7, -4, 4, 7.5, 4, 'platform'),
    // Low walls on the central island.
    box(9, 0, 7, 11, 1.3, 8.5, 'platform'),
    box(-11, 0, 7, -9, 1.3, 8.5, 'platform'),
    box(9, 0, -8.5, 11, 1.3, -7, 'platform'),
    box(-11, 0, -8.5, -9, 1.3, -7, 'platform'),
    // East and west islands with a lookout each.
    box(24, -1, -12, 34, 0, 12, 'floor'),
    box(30, 0, -2.5, 33, 4, 2.5, 'platform'),
    box(-34, -1, -12, -24, 0, 12, 'floor'),
    box(-33, 0, -2.5, -30, 4, 2.5, 'platform'),
    // North and south islands: covers beside the spawn shelter, a floating ledge over it.
    box(-10, -1, 20, 10, 0, 30, 'floor'),
    box(6.5, 0, 27, 8.5, 1.4, 28.5, 'platform'),
    box(-8.5, 0, 27, -6.5, 1.4, 28.5, 'platform'),
    box(-3, 3, 26, 3, 3.5, 29, 'platform'),
    box(-10, -1, -30, 10, 0, -20, 'floor'),
    box(6.5, 0, -28.5, 8.5, 1.4, -27, 'platform'),
    box(-8.5, 0, -28.5, -6.5, 1.4, -27, 'platform'),
    box(-3, 3, -29, 3, 3.5, -26, 'platform'),
    ...sheltered.boxes,
  ],
  spawn: { x: 32.5, y: 0, z: 7.3 },
  spawnYaw: Math.PI / 2,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [
      ...sheltered.spawns,
      { pos: { x: 5, y: 0, z: 28.5 }, yaw: 0 },
      { pos: { x: -5, y: 0, z: -28.5 }, yaw: Math.PI },
    ],
    waypoints: sheltered.waypoints,
  },
};
