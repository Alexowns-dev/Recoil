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
 * Bot navigation graph, ground level only: a loop around the covers and pillars, and the
 * lane under the bridge (north - center - south). Links are checked against the boxes
 * (levels.test.ts): the pillars block the east-west line through the center.
 */
const points: [number, number][] = [
  [0, 12.2], // 0 north
  [9, 12.2], // 1
  [9, 0], // 2 east
  [9, -12.2], // 3
  [0, -12.2], // 4 south
  [-9, -12.2], // 5
  [-9, 0], // 6 west
  [-9, 12.2], // 7
  [0, 0], // 8 center, under the bridge
];
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: i === 8 ? [0, 4] : [(i + 1) % 8, (i + 7) % 8, ...(i === 0 || i === 4 ? [8] : [])],
}));

/**
 * Duel arena 2, "Twin Spires" (M14, larger in M21): a medium arena at sunset, 44 x 36 m.
 * Two 2.5 m side terraces with a step, a bridge at 5.5 m between two pillars over the
 * middle (cover below, a recoil jump up), four low covers and two 4 m sniper nests in
 * opposite corners.
 */
/** Spawn shelters (v2 M22): six along the long edges (the corner ones open inward). */
const sheltered = shelters(
  [
    [-9, 16.6, 0, -1],
    [3, 16.6, 0, -1],
    [9, -16.6, 0, 1],
    [-3, -16.6, 0, 1],
    [-18.5, 16.6, 0, -1, 0, 1],
    [18.5, -16.6, 0, 1, 0, 1],
  ],
  waypoints,
);

export const duel2: LevelDef = {
  id: 'duel-2',
  version: 4, // v4 (M22): spawn shelters
  theme: 'sunset',
  boxes: [
    box(-22, -1, -18, 22, 0, 18, 'floor'),
    // Side terraces with a step in front.
    box(13, 0, -8, 22, 2.5, 8, 'platform'),
    box(11, 0, -2.5, 13, 1.2, 2.5, 'platform'),
    box(-22, 0, -8, -13, 2.5, 8, 'platform'),
    box(-13, 0, -2.5, -11, 1.2, 2.5, 'platform'),
    // Pillars and the bridge between them.
    box(4.25, 0, -1, 6, 5, 1, 'wall'),
    box(-6, 0, -1, -4.25, 5, 1, 'wall'),
    box(-6.5, 5, -1.5, 6.5, 5.5, 1.5, 'platform'),
    // Low covers, crouch height.
    box(4, 0, 6, 6.5, 1.2, 7.5, 'platform'),
    box(-6.5, 0, 6, -4, 1.2, 7.5, 'platform'),
    box(4, 0, -7.5, 6.5, 1.2, -6, 'platform'),
    box(-6.5, 0, -7.5, -4, 1.2, -6, 'platform'),
    // Sniper nests in opposite corners.
    box(15, 0, 12, 20, 4, 16, 'platform'),
    box(-20, 0, -16, -15, 4, -12, 'platform'),
    ...sheltered.boxes,
  ],
  spawn: { x: -9, y: 0, z: 16.6 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: sheltered.spawns,
    waypoints: sheltered.waypoints,
  },
};
