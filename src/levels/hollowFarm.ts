import type { LevelDef, PadDef, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph } from './build';

const EDGE = 45;
const WALL = EDGE - 0.6;
const BANK = 17;
const CUT = -2.4;
const TERRACE = 2.4;
const STONE = 0xa49e89;
const GRAVEL = 0xa09277;
const OLIVE = 0x78865c;
const EARTH = 0x75664e;
const WOOD = 0x675446;
const ROOF = 0x474b46;

const b = new MirrorBuilder();
const bands = [
  [-EDGE, -31, CUT, 'grass', OLIVE],
  [-31, -BANK, CUT, 'dirt', GRAVEL],
  [-BANK, -7, 0, 'grass', 0x818965],
  [-7, 7, 0, 'dirt', 0xa4967f],
  [7, BANK, 0, 'grass', 0x818965],
  [BANK, 32, TERRACE, 'stone', 0xb2a991],
  [32, EDGE, TERRACE, 'grass', OLIVE],
] as const;
for (const [x0, x1, y, look, top] of bands) {
  b.add(x0, -4, -EDGE, x1, y, EDGE, 'floor', look === 'stone' ? STONE : EARTH, top, look);
}

// Visible retaining walls mark the playable edge. Their extensions catch high recoil jumps.
for (const [x0, x1, y] of [
  [-EDGE, -BANK, CUT],
  [-BANK, BANK, 0],
  [BANK, EDGE, TERRACE],
] as const) {
  b.both(x0, y, WALL, x1, y + 3.2, EDGE, 'wall', STONE, STONE, 'stone');
  b.hiddenBoth(x0, y + 3.2, WALL, x1, 40, EDGE, false);
}
for (const [x0, x1, y] of [
  [-EDGE, -WALL, CUT],
  [WALL, EDGE, TERRACE],
] as const) {
  b.add(x0, y, -WALL, x1, y + 3.2, WALL, 'wall', STONE, STONE, 'stone');
  b.hidden(x0, y + 3.2, -WALL, x1, 40, WALL, false);
}

// An open packing shed anchors the yard. Both aisles stay open around its service core.
b.add(-7.2, 4.2, -5.5, 7.2, 4.5, 5.5, 'platform', ROOF, ROOF, 'wood');
b.add(-2.4, 4.5, -4.8, 2.4, 5.1, 4.8, 'platform', ROOF, ROOF, 'stone');
b.add(-2.5, 0, -2.2, 2.5, 2.5, 2.2, 'wall', WOOD, WOOD, 'wood');
for (const x of [-6.8, 6.4]) {
  b.both(x, 0, 4.4, x + 0.4, 4.2, 4.8, 'wall', STONE, STONE, 'stone');
}
b.both(-2.4, 0, 12, 2.4, 1.55, 12.65, 'wall', STONE, STONE, 'stone');

// Staggered walls break long shots down the cut and across the upper terrace.
b.both(-33, CUT, 7.7, -22, CUT + 2, 8.4, 'wall', STONE, STONE, 'stone');
b.add(-21.5, CUT, -0.8, -17.6, CUT + 1.65, 0.8, 'wall', STONE, STONE, 'stone');
b.both(21, TERRACE, 9.7, 35, TERRACE + 1.35, 10.4, 'wall', STONE, STONE, 'stone');
b.add(17.6, TERRACE, -0.7, 22, TERRACE + 1.55, 0.7, 'wall', STONE, STONE, 'stone');

// Spawn screens shelter the team starts and leave a route at either end.
b.both(-36, CUT, 31.5, -26.5, CUT + 2.8, 32.2, 'wall', STONE, STONE, 'stone');
b.both(-12, 0, 31.5, -2, 2.8, 32.2, 'wall', STONE, STONE, 'stone');
b.both(2, 0, 31.5, 12, 2.8, 32.2, 'wall', STONE, STONE, 'stone');
b.both(26.5, TERRACE, 31.5, 36, TERRACE + 2.8, 32.2, 'wall', STONE, STONE, 'stone');

// Short lifts at the cross routes. Downhill links use separate, unpowered ledges.
const pads: PadDef[] = [];
for (const z of [-20, 20]) {
  for (const [x, y] of [
    [-22, CUT],
    [12, 0],
  ] as const) {
    pads.push({
      min: { x: x - 1.5, y, z: z - 1.6 },
      max: { x: x + 1.5, y: y + 0.25, z: z + 1.6 },
      launch: { x: 9, y: 12, z: 0 },
    });
  }
}

const waypoints = mirroredGraph(
  [
    [0, 38], // 0: yard base and exits
    [0, 30],
    [-5, 27],
    [5, 27],
    [-5, 20],
    [5, 20],
    [-5, 9],
    [5, 9],
    [-5, 3],
    [5, 3],
    [-25, 36, CUT], // 10: cut base and dogleg
    [-25, 28, CUT],
    [-25, 20, CUT],
    [-20, 12, CUT],
    [-20, 5, CUT],
    [-25, 3, CUT],
    [-22, 20, CUT], // 16: lower lift and yard arrival
    [-13, 20],
    [-15.5, 28], // 18: cut drop and arrival
    [-20, 28, CUT],
    [25, 36, TERRACE], // 20: terrace base and dogleg
    [25, 28, TERRACE],
    [25, 20, TERRACE],
    [19, 14, TERRACE],
    [19, 6, TERRACE],
    [25, 3, TERRACE],
    [12, 20], // 26: yard lift and terrace arrival
    [21, 20, TERRACE],
    [18.5, 28, TERRACE], // 28: terrace drop and arrival
    [14, 28],
  ],
  [
    [-25, 0, CUT],
    [-5, 0],
    [5, 0],
    [25, 0, TERRACE],
  ],
  [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 5],
    [4, 5],
    [4, 6],
    [5, 7],
    [6, 7],
    [6, 8],
    [7, 9],
    [10, 11],
    [11, 12],
    [12, 13],
    [13, 14],
    [14, 15],
    [12, 16],
    [17, 4],
    [2, 18],
    [19, 11],
    [20, 21],
    [21, 22],
    [22, 23],
    [23, 24],
    [24, 25],
    [5, 26],
    [27, 22],
    [21, 28],
    [29, 3],
  ],
  [
    [15, 0],
    [8, 1],
    [9, 2],
    [25, 3],
  ],
  [],
  [
    [16, 17],
    [18, 19],
    [26, 27],
    [28, 29],
  ],
);

function mirror(spawn: SpawnPoint): SpawnPoint {
  return { pos: { ...spawn.pos, z: -spawn.pos.z }, yaw: Math.PI - spawn.yaw };
}

const north: SpawnPoint[] = (
  [
    [-33, 36, CUT],
    [-29, 39, CUT],
    [-9, 37, 0],
    [-5, 40, 0],
    [5, 40, 0],
    [9, 37, 0],
    [29, 39, TERRACE],
    [33, 36, TERRACE],
  ] as const
).map(([x, z, y]) => ({ pos: { x, y, z }, yaw: 0 }));
const south = north.map(mirror);
const field: SpawnPoint[] = [
  { pos: { x: -35, y: CUT, z: 12 }, yaw: 0.3 },
  { pos: { x: 36, y: TERRACE, z: 12 }, yaw: 0.3 },
  { pos: { x: -11, y: 0, z: 14 }, yaw: -0.5 },
  { pos: { x: 11, y: 0, z: 14 }, yaw: 0.5 },
];

/** Hollow Farm: a terraced packing yard between a dry cut and an upper stone terrace. */
export const hollowFarm: LevelDef = {
  id: 'hollow-farm',
  version: 3,
  theme: 'meadow',
  boxes: b.boxes,
  scenery: [{ kind: 'hills', inner: EDGE, color: 0x70795d, color2: 0x88917a, tree: 0x505f47 }],
  pads,
  spawn: { x: 0, y: 0, z: -37 },
  spawnYaw: Math.PI,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [...north, ...south, ...field, ...field.map(mirror)],
    waypoints,
    teamSpawns: [south, north],
    lanes: [-25, 0, 25],
    laneAxis: 'z',
  },
};
