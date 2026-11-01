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
 * Bot navigation graph: an outer ring (radius 10) and an inner square around the center
 * block, ground level only. Links were checked against the boxes below (no link crosses
 * an obstacle; see levels.test.ts).
 */
const R = 9.5;
const D = Math.round(R * Math.SQRT1_2 * 10) / 10; // 7.1
const I = 5;
const ring: [number, number][] = [
  [0, R],
  [D, D],
  [R, 0],
  [D, -D],
  [0, -R],
  [-D, -D],
  [-R, 0],
  [-D, D],
];
const inner: [number, number][] = [
  [0, I],
  [I, 0],
  [0, -I],
  [-I, 0],
];
const waypoints: Waypoint[] = [
  ...ring.map(([x, z], i) => ({
    pos: { x, y: 0, z },
    links: [(i + 1) % 8, (i + 7) % 8, ...(i % 2 === 0 ? [8 + i / 2] : [])],
  })),
  ...inner.map(([x, z], i) => ({
    pos: { x, y: 0, z },
    links: [2 * i, 8 + ((i + 1) % 4), 8 + ((i + 3) % 4)],
  })),
];

/**
 * Duel arena 1 (SPEC M7), the small one: 30 x 30 m over the void, open edges for ring-outs, a 1.5 m center
 * block, two low covers, and a 3 m and a 5 m platform.
 */
/** Spawn shelters at the four edge midpoints (M22): spawns out of sight of the arena. */
const sheltered = shelters(
  [
    [0, 13, 0, -1],
    [0, -13, 0, 1],
    [13, 0, -1, 0],
    [-13, 0, 1, 0],
  ],
  waypoints,
);

export const duel1: LevelDef = {
  id: 'duel-1',
  version: 3, // v3 (M22): spawn shelters
  theme: 'noon',
  boxes: [
    box(-15, -1, -15, 15, 0, 15, 'floor'),
    // Center block: cover, and a jump + shot target.
    box(-2, 0, -2, 2, 1.5, 2, 'platform'),
    // Low covers, crouch height.
    box(3, 0, -6.5, 5, 1.2, -5.5, 'platform'),
    box(-5, 0, 5.5, -3, 1.2, 6.5, 'platform'),
    // Raised spots: 3 m (south-west), 5 m floating (north-east).
    box(-14, 0, 9, -8, 3, 14, 'platform'),
    box(8, 4, -14, 14, 5, -8, 'platform'),
    ...sheltered.boxes,
  ],
  spawn: { x: 0, y: 0, z: 13 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [
      ...sheltered.spawns,
      { pos: { x: 6, y: 0, z: 12 }, yaw: 0 },
      { pos: { x: -6, y: 0, z: -12 }, yaw: Math.PI },
    ],
    waypoints: sheltered.waypoints,
  },
};
