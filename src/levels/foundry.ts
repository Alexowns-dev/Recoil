import type { Box, LevelDef, Material, SpawnPoint, Waypoint } from '../sim/types';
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

/** m: hall walls, their thickness, the roof slab. */
const WALL_H = 6;
const T = 0.6;
const ROOF = 0.6;

/**
 * One factory hall, mirrored for the east side (`s` = -1 west, +1 east): walls with two
 * doors toward the yard and one door north and south, a roof with a skylight, four
 * pillars and some crates inside.
 */
function hall(s: 1 | -1): Box[] {
  const x0 = 12 * s;
  const x1 = 36 * s;
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  // Inner (yard-side) wall at |x| = 12 with doors at z -8.5..-5.5 and 5.5..8.5.
  const inner = s > 0 ? [lo, lo + T] : [hi - T, hi];
  const outer = s > 0 ? [hi - T, hi] : [lo, lo + T];
  const [ix0, ix1] = inner as [number, number];
  const [ox0, ox1] = outer as [number, number];
  const doorX = 24 * s;
  const boxes: Box[] = [
    box(ix0, 0, -14, ix1, WALL_H, -8.5, 'wall'),
    box(ix0, 0, -5.5, ix1, WALL_H, 5.5, 'wall'),
    box(ix0, 0, 8.5, ix1, WALL_H, 14, 'wall'),
    box(ox0, 0, -14, ox1, WALL_H, 14, 'wall'),
    // North and south walls with a 3 m door at x = +-24.
    box(lo, 0, 13.4, Math.min(doorX - 1.5, doorX + 1.5), WALL_H, 14, 'wall'),
    box(Math.max(doorX - 1.5, doorX + 1.5), 0, 13.4, hi, WALL_H, 14, 'wall'),
    box(lo, 0, -14, Math.min(doorX - 1.5, doorX + 1.5), WALL_H, -13.4, 'wall'),
    box(Math.max(doorX - 1.5, doorX + 1.5), 0, -14, hi, WALL_H, -13.4, 'wall'),
    // Lintels over the doors (the walls run on above them).
    box(ix0, 3, -8.5, ix1, WALL_H, -5.5, 'wall'),
    box(ix0, 3, 5.5, ix1, WALL_H, 8.5, 'wall'),
    box(doorX - 1.5, 3, 13.4, doorX + 1.5, WALL_H, 14, 'wall'),
    box(doorX - 1.5, 3, -14, doorX + 1.5, WALL_H, -13.4, 'wall'),
    // Concrete roof around a 8 x 8 m skylight in the middle.
    box(lo, WALL_H, -14, hi, WALL_H + ROOF, -4, 'wall'),
    box(lo, WALL_H, 4, hi, WALL_H + ROOF, 14, 'wall'),
    box(lo, WALL_H, -4, doorX - 4, WALL_H + ROOF, 4, 'wall'),
    box(doorX + 4, WALL_H, -4, hi, WALL_H + ROOF, 4, 'wall'),
  ];
  // Pillars and crates inside (bot paths run at z = +-7 and x = +-15 / +-31).
  for (const px of [19, 29]) {
    for (const pz of [-3.5, 3.5]) {
      boxes.push(box(px * s - 0.5, 0, pz - 0.5, px * s + 0.5, WALL_H, pz + 0.5, 'wall'));
    }
  }
  boxes.push(
    box(24 * s - 1, 0, -1, 24 * s + 1, 1.2, 1, 'platform'),
    box(Math.min(33 * s, 34.5 * s), 0, 1.5, Math.max(33 * s, 34.5 * s), 1.2, 4.5, 'platform'),
  );
  return boxes;
}

/**
 * Bot navigation graph, ground level: a row north and south of the halls, the yard on
 * both sides of the middle, and paths through each hall's doors. Mirrored east-west.
 */
const points: [number, number][] = [];
const links: number[][] = [];
function point(x: number, z: number): number {
  points.push([x, z]);
  links.push([]);
  return points.length - 1;
}
function link(a: number, b: number): void {
  (links[a] as number[]).push(b);
  (links[b] as number[]).push(a);
}
const northRow = [-34, -24, -12, 0, 12, 24, 34].map((x) => point(x, 19));
const southRow = [-34, -24, -12, 0, 12, 24, 34].map((x) => point(x, -19));
for (const row of [northRow, southRow]) {
  for (let i = 0; i + 1 < row.length; i++) link(row[i] as number, row[i + 1] as number);
}
// The yard: columns at x = +-9 and the middle under the catwalk.
const centerN = point(0, 7);
const centerS = point(0, -7);
for (const s of [-1, 1] as const) {
  const yN = point(9 * s, 12);
  const yDoorN = point(9 * s, 7);
  const yDoorS = point(9 * s, -7);
  const yS = point(9 * s, -12);
  link(yN, yDoorN);
  link(yDoorN, yDoorS);
  link(yDoorS, yS);
  link(yN, northRow[3 + s] as number);
  link(yS, southRow[3 + s] as number);
  link(yDoorN, centerN);
  link(yDoorS, centerS);
  // Through the hall: in at the yard doors, out at the north and south doors.
  const inN = point(15 * s, 7);
  const inS = point(15 * s, -7);
  const midN = point(24 * s, 7);
  const midS = point(24 * s, -7);
  const backN = point(31 * s, 7);
  const backS = point(31 * s, -7);
  const doorN = point(24 * s, 11);
  const doorS = point(24 * s, -11);
  link(yDoorN, inN);
  link(yDoorS, inS);
  link(inN, midN);
  link(inS, midS);
  link(inN, inS);
  link(midN, backN);
  link(midS, backS);
  link(backN, backS);
  link(midN, doorN);
  link(midS, doorS);
  link(doorN, northRow[3 + 2 * s] as number);
  link(doorS, southRow[3 + 2 * s] as number);
}
const baseWaypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: links[i] as number[],
}));

/** Spawn shelters on the open north and south edges. */
const sheltered = shelters(
  [
    [-24, 34, 0, -1],
    [0, 34, 0, -1],
    [24, 34, 0, -1],
    [-24, -34, 0, 1],
    [0, -34, 0, 1],
    [24, -34, 0, 1],
  ],
  baseWaypoints,
);

/** Spawns in the back corners of the halls (the walls hide them). */
const hallSpawns: SpawnPoint[] = [
  { pos: { x: -33, y: 0, z: 10.5 }, yaw: -Math.PI / 2 },
  { pos: { x: -33, y: 0, z: -10.5 }, yaw: -Math.PI / 2 },
  { pos: { x: 33, y: 0, z: 10.5 }, yaw: Math.PI / 2 },
  { pos: { x: 33, y: 0, z: -10.5 }, yaw: Math.PI / 2 },
  { pos: { x: -20, y: 0, z: 11.5 }, yaw: Math.PI },
  { pos: { x: -20, y: 0, z: -11.5 }, yaw: 0 },
  { pos: { x: 20, y: 0, z: 11.5 }, yaw: Math.PI },
  { pos: { x: 20, y: 0, z: -11.5 }, yaw: 0 },
];

/**
 * "Foundry" (v2 M24): the large arena for Brawl (and duels), about 80 x 72 m. Two factory
 * halls with roofs, skylights and doors; between them a yard with containers and a
 * floating catwalk; a bridge links the hall roofs (recoil-jump up via the containers).
 * Open ground north and south with crates and low walls; the edges are open for ring-outs.
 */
export const foundry: LevelDef = {
  id: 'foundry',
  version: 1,
  theme: 'industrial',
  boxes: [
    box(-40, -1, -36, 40, 0, 36, 'floor'),
    ...hall(-1),
    ...hall(1),
    // The yard: three containers, the catwalk on a pillar, the roof bridge.
    box(-6, 0, -13, -3.5, 2.5, -8.8, 'platform'),
    box(3.5, 0, 8.8, 6, 2.5, 13, 'platform'),
    box(-3, 0, 10, 2, 2.5, 12.5, 'platform'),
    box(-0.75, 0, -0.75, 0.75, 3, 0.75, 'wall'),
    box(-4, 3, -4, 4, 3.5, 4, 'platform'),
    box(-12, WALL_H, -1.5, 12, WALL_H + 0.5, 1.5, 'wall'),
    // North and south: low walls and crates.
    box(-21, 0, 22, -16, 1.3, 23, 'platform'),
    box(16, 0, 22, 21, 1.3, 23, 'platform'),
    box(6, 0, 23, 8, 1.2, 25, 'platform'),
    box(-15, 0, 27, -13, 2, 29, 'platform'),
    box(13, 0, 27, 15, 2, 29, 'platform'),
    box(-21, 0, -23, -16, 1.3, -22, 'platform'),
    box(16, 0, -23, 21, 1.3, -22, 'platform'),
    box(-8, 0, -25, -6, 1.2, -23, 'platform'),
    box(-15, 0, -29, -13, 2, -27, 'platform'),
    box(13, 0, -29, 15, 2, -27, 'platform'),
    ...sheltered.boxes,
  ],
  spawn: { x: 0, y: 0, z: 34 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [...sheltered.spawns, ...hallSpawns],
    waypoints: sheltered.waypoints,
  },
};
