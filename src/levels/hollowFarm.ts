import type { BoxLook, LevelDef, PadDef, SceneryDef, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph, pitchedRoof } from './build';

const EDGE = 33;
const STONE = 0xb1aa97;
const PLASTER = 0xd6cdb6;
const WOOD = 0x927455;
const ROOF = 0x535d59;
const OLIVE = 0x789456;
const b = new MirrorBuilder();
const scenery: SceneryDef[] = [
  { kind: 'hills', inner: EDGE, color: 0x7d9267, color2: 0xa1ac82, tree: 0x57794d },
];
const box = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color = STONE,
  look: BoxLook = 'stone',
): void => {
  b.add(x0, y0, z0, x1, y1, z1, 'wall', color, color, look);
};
const both = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color = STONE,
  look: BoxLook = 'stone',
): void => {
  b.both(x0, y0, z0, x1, y1, z1, 'wall', color, color, look);
};

// Gravel courts and a narrow garden strip. No large meadow beneath the buildings.
for (const [x0, x1, color, look] of [
  [-33, -26, OLIVE, 'grass'],
  [-26, -16, 0xb0a58c, 'dirt'],
  [-16, 13, 0xb9b09a, 'stone'],
  [13, 33, 0xafa48c, 'dirt'],
] as const)
  b.add(x0, -1, -EDGE, x1, 0, EDGE, 'floor', STONE, color, look);

// A continuous masonry boundary meets the surrounding earth without floating scenery.
both(-33, 0, 32.4, 33, 3, 33);
box(-33, 0, -32.4, -32.4, 3, 32.4);
box(32.4, 0, -32.4, 33, 3, 32.4);
b.hiddenBoth(-33, 3, 32.4, 33, 40, 33, false);
b.hidden(-33, 3, -32.4, -32.4, 40, 32.4, false);
b.hidden(32.4, 3, -32.4, 33, 40, 32.4, false);

// The barn has generous end doors, side exits and a loft on the west wall.
both(-9, 0, 9.5, -7.5, 7, 10, WOOD, 'wood');
both(5, 0, 9.5, 9, 7, 10, WOOD, 'wood');
both(-7.5, 6, 9.5, 5, 7, 10, WOOD, 'wood');
for (const x of [-9, 8.5]) {
  both(x, 0, 3, x + 0.5, 7, 9.5, PLASTER, 'plaster');
  box(x, 2.6, -3, x + 0.5, 7, 3, PLASTER, 'plaster');
}
box(-9.1, 7, -10.1, 9.1, 7.2, 10.1, WOOD, 'wood');
// Hidden roof steps use the mirrored builder; the visible roof has no internal end caps.
pitchedRoof(b, scenery, -9.5, 0, 9.5, 10.5, 7.2, 9.2, 'z', ROOF, PLASTER);
scenery.splice(1, 2, {
  kind: 'gable',
  min: { x: -9.5, y: 7.2, z: -10.5 },
  max: { x: 9.5, y: 9.2, z: 10.5 },
  axis: 'z',
  color: ROOF,
  end: PLASTER,
});
b.add(-8.5, 2.1, -9.5, 3, 2.4, 9.5, 'platform', WOOD, WOOD, 'wood');
both(2.4, 2.4, 1.8, 3, 3.45, 4, WOOD, 'wood');
box(1.5, 0, -2.5, 4.5, 2, 2.5, WOOD, 'wood');
both(-7.5, 0, 9.5, 3, 2.1, 10, WOOD, 'wood');
// Separate ground and loft exits avoid an isolated high camping platform.
const pads: PadDef[] = [-1, 1].map((s) => ({
  min: { x: -2, y: 0, z: s * 14 - 1.5 },
  max: { x: 2, y: 0.25, z: s * 14 + 1.5 },
  launch: { x: 0, y: 12, z: -s * 8 },
}));

// Two small farmhouses at each base frame three exits into the courts.
for (const [x0, x1] of [
  [-16, -6],
  [7, 17],
] as const) {
  both(x0, 0, 22, x0 + 0.5, 4, 30, PLASTER, 'plaster');
  both(x1 - 0.5, 0, 22, x1, 4, 30, PLASTER, 'plaster');
  const mid = (x0 + x1) / 2;
  for (const z of [22, 29.5]) {
    both(x0 + 0.5, 0, z, mid - 1.4, 4, z + 0.5, PLASTER, 'plaster');
    both(mid + 1.4, 0, z, x1 - 0.5, 4, z + 0.5, PLASTER, 'plaster');
    both(mid - 1.4, 2.7, z, mid + 1.4, 4, z + 0.5, PLASTER, 'plaster');
  }
  both(x0 - 0.1, 4, 21.9, x1 + 0.1, 4.2, 30.1, WOOD, 'wood');
  pitchedRoof(b, scenery, x0 - 0.4, 21.6, x1 + 0.4, 30.4, 4.2, 6, 'z', ROOF, PLASTER);
}
// A well and stacked goods screen the base without sealing its exits.
both(-1.5, 0, 22, 2.5, 2.2, 23, STONE, 'brick');
both(6, 0, 15, 10, 1.35, 17, WOOD, 'wood');
both(-16, 0, 15, -12, 1.3, 17, STONE, 'brick');

// Garden lane: staggered dry-stone walls, a few planted beds, no broad empty lawn.
both(-32.4, 0, 8, -24, 1.8, 8.6, STONE, 'brick');
both(-19, 0, 3.8, -13, 2.4, 4.4, STONE, 'brick');
both(-31, 0, 18, -27, 0.55, 23, STONE, 'brick');
both(-30.7, 0.55, 18.3, -27.3, 0.7, 22.7, OLIVE, 'grass');

// Service lane: the silo is a landmark, with an open loading shelter and flanking gaps.
b.hiddenBoth(24.4, 0, 1, 27.6, 6.8, 3);
b.hiddenBoth(25, 0, 0.4, 27, 6.8, 3.6);
for (const z of [-2, 2])
  scenery.push({ kind: 'cylinder', x: 26, z, y0: 0, y1: 6.8, r: 2, color: 0xadb5aa });
both(15, 0, 8, 20, 2.2, 9, PLASTER, 'plaster');
both(27, 0, 12, 31, 1.4, 14, WOOD, 'wood');
for (const x of [21, 29.5]) both(x, 0, 18.5, x + 0.3, 3.6, 18.8, WOOD, 'wood');
both(20.6, 3.6, 15.5, 30.2, 3.85, 19.2, ROOF, 'wood');

const waypoints = mirroredGraph(
  [
    [0, 28],
    [0, 25],
    [-3.5, 25],
    [4.5, 25], // 0..3 base screen
    [-3.5, 19],
    [4.5, 19],
    [-21, 19],
    [23, 21], // 4..7 cross routes
    [-21, 28],
    [23, 28],
    [-11, 26],
    [12, 26], // 8..11 houses and flanks
    [-11, 31.3],
    [12, 31.3],
    [0, 31.3], // 12..14 rear connection
    [-21, 11],
    [-21, 6],
    [-22, 1], // 15..17 garden dogleg
    [23, 12],
    [23, 6],
    [20, 1], // 18..20 service dogleg
    [0, 17],
    [0, 6],
    [0, 14],
    [0, 7, 2.4], // 21..24 barn and loft lift
    [0, 3, 2.4],
    [2, 6, 2.4],
    [5, 6], // 25..27 loft drop
    [-13, 1],
    [12, 1], // 28..29 side doors
    [-11, 20],
    [12, 20],
    [6, 6], // 30..32 house doors and barn aisle
  ],
  [
    [-22, 0],
    [20, 0],
    [0, 0],
    [0, 0, 2.4],
    [-5, 0],
    [6, 0],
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
    [6, 8],
    [7, 9],
    [6, 30],
    [30, 10],
    [7, 31],
    [31, 11],
    [10, 12],
    [11, 13],
    [12, 14],
    [13, 14],
    [14, 0],
    [6, 15],
    [15, 16],
    [16, 17],
    [7, 18],
    [18, 19],
    [19, 20],
    [4, 21],
    [5, 21],
    [21, 23],
    [4, 23],
    [23, 21],
    [24, 25],
    [24, 26],
    [27, 22],
    [17, 28],
    [20, 29],
    [22, 32],
  ],
  [
    [17, 0],
    [20, 1],
    [22, 2],
    [25, 3],
    [28, 4],
    [29, 5],
    [32, 5],
  ],
  [[4, 2]],
  [
    [23, 24],
    [26, 27],
  ],
);
const north: SpawnPoint[] = [
  [-21, 28],
  [23, 28],
  [-11, 26],
  [12, 26],
  [0, 28],
  [-3, 31],
  [4, 31],
].map(([x, z]) => ({ pos: { x: x as number, y: 0, z: z as number }, yaw: 0 }));
const mirror = (s: SpawnPoint): SpawnPoint => ({ pos: { ...s.pos, z: -s.pos.z }, yaw: Math.PI });
const south = north.map(mirror);
const field: SpawnPoint[] = [
  { pos: { x: -29, y: 0, z: 13 }, yaw: 0 },
  { pos: { x: 30, y: 0, z: 6 }, yaw: 0 },
  { pos: { x: -6, y: 2.4, z: 6 }, yaw: 0 },
];

/** A compact farm: central barn and loft, walled garden and service court. */
export const hollowFarm: LevelDef = {
  id: 'hollow-farm',
  version: 4,
  theme: 'meadow',
  boxes: b.boxes,
  scenery,
  pads,
  spawn: { x: 0, y: 0, z: -28 },
  spawnYaw: Math.PI,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [...north, ...south, ...field, ...field.map(mirror)],
    waypoints,
    teamSpawns: [south, north],
    lanes: [-21, 0, 23],
    laneAxis: 'z',
  },
};
