import type { Box, LevelDef, Material, Waypoint } from '../sim/types';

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
  [0, 10], // 0 north
  [7, 9.5], // 1
  [7, 0], // 2 east
  [7, -9.5], // 3
  [0, -10], // 4 south
  [-7, -9.5], // 5
  [-7, 0], // 6 west
  [-7, 9.5], // 7
  [0, 0], // 8 center, under the bridge
];
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: i === 8 ? [0, 4] : [(i + 1) % 8, (i + 7) % 8, ...(i === 0 || i === 4 ? [8] : [])],
}));

/**
 * Duel arena 2, "Twin Spires" (M14): more height than the plaza. Two side terraces (2 m,
 * with a step), a bridge at 4.5 m between two pillars over the middle (cover below, a
 * recoil jump up), four low covers and kick walls at the north and south edges.
 */
export const duel2: LevelDef = {
  id: 'duel-2',
  version: 1,
  boxes: [
    box(-17, -1, -14, 17, 0, 14, 'floor'),
    // Side terraces with a 1 m step in front.
    box(10, 0, -6, 17, 2, 6, 'platform'),
    box(8.5, 0, -2, 10, 1, 2, 'platform'),
    box(-17, 0, -6, -10, 2, 6, 'platform'),
    box(-10, 0, -2, -8.5, 1, 2, 'platform'),
    // Pillars and the bridge between them.
    box(3.25, 0, -0.75, 4.75, 4, 0.75, 'wall'),
    box(-4.75, 0, -0.75, -3.25, 4, 0.75, 'wall'),
    box(-5, 4, -1.25, 5, 4.5, 1.25, 'platform'),
    // Low covers, crouch height.
    box(3, 0, 4.5, 5, 1.2, 5.5, 'platform'),
    box(-5, 0, 4.5, -3, 1.2, 5.5, 'platform'),
    box(3, 0, -5.5, 5, 1.2, -4.5, 'platform'),
    box(-5, 0, -5.5, -3, 1.2, -4.5, 'platform'),
    // Kick walls near the north and south edges.
    box(-3, 0, 12.6, 3, 5, 13.1, 'wall'),
    box(-3, 0, -13.1, 3, 5, -12.6, 'wall'),
  ],
  spawn: { x: -8, y: 0, z: 11 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [
      { pos: { x: -8, y: 0, z: 11 }, yaw: 0 },
      { pos: { x: 8, y: 0, z: 11 }, yaw: 0 },
      { pos: { x: 8, y: 0, z: -11 }, yaw: Math.PI },
      { pos: { x: -8, y: 0, z: -11 }, yaw: Math.PI },
    ],
    waypoints,
  },
};
