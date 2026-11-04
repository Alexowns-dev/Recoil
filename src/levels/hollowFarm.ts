import type { BoxLook, LevelDef, Material, SceneryDef, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirroredGraph, mirrored, pitchedRoof } from './build';

/** Paint (render only). */
const GRASS = 0x5f9440;
const EARTH = 0x6e5439;
const ROAD = 0x8f7350;
const LEAF = [0x3c7431, 0x4a8236, 0x5a8a30] as const;
const BARK = 0x4f3b2a;
const BARN = 0x8e3b2c;
const BARN_ROOF = 0x4a403a;
const HAY = 0xc9a94e;
const STONE = 0x9a968a;
const PLASTER = 0xdcd2bc;
const ROOF_TILE = 0x8f4f35;
const TIMBER = 0x5f4630;
const SILO = 0xb9bcb8;
const HEDGE = 0x33682c;

/** m: the valley's floor reaches here; beyond it hedges and hills, and a wall nobody sees. */
const EDGE = 45;
const AIR_WALL_H = 40;

const b = new MirrorBuilder();
const scenery: SceneryDef[] = [];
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

/** A plain detail on both sides of the middle line (a beam, a rail); never collides. */
const detail = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color: number,
): void => {
  scenery.push(
    ...mirrored({
      kind: 'slab',
      min: { x: x0, y: y0, z: z0 },
      max: { x: x1, y: y1, z: z1 },
      color,
    }),
  );
};

// --- The ground: one meadow, with dirt tracks along the valley and across it. ---
const xs = [-EDGE - 4, -28, -24, 24, 28, EDGE + 4];
const zs = [-EDGE - 4, -26, -22, 22, 26, EDGE + 4];
for (let i = 0; i + 1 < xs.length; i++) {
  for (let k = 0; k + 1 < zs.length; k++) {
    const track = i === 1 || i === 3 || k === 1 || k === 3;
    const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[k], zs[k + 1]] as [
      number,
      number,
      number,
      number,
    ];
    box(x0, -2, z0, x1, 0, z1, 'floor', track ? 'dirt' : 'grass', EARTH, track ? ROAD : GRASS);
  }
}

// --- Around the valley: hills, a hedge at their foot, and a wall you never get to see. ---
scenery.push({ kind: 'hills', inner: EDGE, color: 0x54853a, color2: 0x749a48, tree: 0x356b2e });
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [EDGE, EDGE + 4] : [-EDGE - 4, -EDGE];
  b.hidden(x0, 0, -EDGE, x1, AIR_WALL_H, EDGE, false);
}
b.hiddenBoth(-EDGE - 4, 0, EDGE, EDGE + 4, AIR_WALL_H, EDGE + 4, false);

const hedgeAt = (x: number, z: number, along: 'x' | 'z', k: number): void => {
  const long = 2.1 + (k % 3) * 0.35;
  const h = 2.3 + ((k * 7) % 5) * 0.28;
  const [hx, hz] = along === 'z' ? [1.1, long] : [long, 1.1];
  scenery.push({
    kind: 'lump',
    min: { x: x - hx, y: -0.2, z: z - hz },
    max: { x: x + hx, y: h, z: z + hz },
    color: k % 2 === 0 ? HEDGE : 0x3c7431,
  });
};
for (let k = 0; k < 28; k++) {
  const a = -EDGE + 1.6 + k * 3.25;
  // Their faces stay just behind the valley's edge: nothing to walk into but the wall.
  hedgeAt(EDGE + 1.1, a, 'z', k);
  hedgeAt(-EDGE - 1.1, a, 'z', k + 5);
  hedgeAt(a, EDGE + 1.1, 'x', k + 9);
  hedgeAt(a, -EDGE - 1.1, 'x', k + 14);
}

/**
 * A tree: a real trunk and a crown you cannot get into. Solid inside is a cross of boxes
 * under the rounded leaves, in the shape of an octagon, close under their surface.
 */
const tree = (x: number, z: number, k: number): void => {
  const leaf = LEAF[k % LEAF.length] as number;
  const grow = 0.2 * (k % 3);
  b.hiddenBoth(x - 0.3, 0, z - 0.3, x + 0.3, 3.4, z + 0.3);
  scenery.push(
    ...mirrored({ kind: 'cylinder', x, z, y0: 0, y1: 3.6, r: 0.36, color: BARK }),
    ...mirrored({
      kind: 'lump',
      min: { x: x - 2.75, y: 2.9, z: z - 2.75 },
      max: { x: x + 2.75, y: 5.4 + grow, z: z + 2.75 },
      color: leaf,
    }),
    ...mirrored({
      kind: 'lump',
      min: { x: x - 2, y: 4.1 + grow * 0.5, z: z - 1.9 },
      max: { x: x + 1.7, y: 6.6 + grow, z: z + 2 },
      color: leaf,
    }),
  );
  b.hiddenBoth(x - 2.2, 3.4, z - 0.9, x + 2.2, 4.9, z + 0.9);
  b.hiddenBoth(x - 0.9, 3.4, z - 2.2, x + 0.9, 4.9, z + 2.2);
  b.hiddenBoth(x - 1.1, 4.9, z - 1.1, x + 1.1, 5.9 + grow, z + 1.1);
};

// --- The barn in the middle: doors on all four sides, a hay loft. ---
const WALL = 0.5;
const BARN_H = 6;
const X = 10;
const Z = 8;
both(-X, 0, Z - WALL, -2.5, BARN_H, Z, 'wall', 'wood', BARN);
both(2.5, 0, Z - WALL, X, BARN_H, Z, 'wall', 'wood', BARN);
both(-2.5, 3.2, Z - WALL, 2.5, BARN_H, Z, 'wall', 'wood', BARN);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [X - WALL, X] : [-X, -X + WALL];
  both(x0, 0, 2.5, x1, BARN_H, Z - WALL, 'wall', 'wood', BARN);
  box(x0, 3.2, -2.5, x1, BARN_H, 2.5, 'wall', 'wood', BARN);
  // White frames around the big doors on the short sides.
  const out = s > 0 ? X : -X - 0.06;
  scenery.push(
    {
      kind: 'slab',
      min: { x: out, y: 0, z: 2.5 },
      max: { x: out + 0.06, y: 3.3, z: 2.75 },
      color: 0xe8e2d4,
    },
    {
      kind: 'slab',
      min: { x: out, y: 0, z: -2.75 },
      max: { x: out + 0.06, y: 3.3, z: -2.5 },
      color: 0xe8e2d4,
    },
    {
      kind: 'slab',
      min: { x: out, y: 3.2, z: -2.75 },
      max: { x: out + 0.06, y: 3.45, z: 2.75 },
      color: 0xe8e2d4,
    },
  );
}
detail(-2.75, 0, Z, -2.5, 3.3, Z + 0.06, 0xe8e2d4);
detail(2.5, 0, Z, 2.75, 3.3, Z + 0.06, 0xe8e2d4);
detail(-2.75, 3.2, Z, 2.75, 3.45, Z + 0.06, 0xe8e2d4);
// A flat ceiling inside, the pitched roof over it, the ridge along the barn.
box(-X - 0.1, BARN_H, -Z - 0.1, X + 0.1, BARN_H + 0.2, Z + 0.1, 'platform', 'wood', TIMBER);
scenery.push({
  kind: 'gable',
  min: { x: -X - 0.7, y: BARN_H + 0.2, z: -Z - 0.8 },
  max: { x: X + 0.7, y: BARN_H + 3, z: Z + 0.8 },
  axis: 'x',
  color: BARN_ROOF,
  end: BARN,
});
for (let k = 0; k < 5; k++) {
  const half = (Z + 0.8) * (1 - ((k + 1) * 0.55) / 2.8);
  const y0 = BARN_H + 0.2 + k * 0.55;
  b.hidden(-X - 0.7, y0, -half, X + 0.7, y0 + 0.55, half);
}
// Packed earth inside: no meadow under a roof.
scenery.push({
  kind: 'slab',
  min: { x: -X + WALL, y: 0, z: -Z + WALL },
  max: { x: X - WALL, y: 0.015, z: Z - WALL },
  color: 0x6e5a42,
});
// The loft along the west wall; hay bales lead up to it.
box(-X + WALL, 2.7, -Z + WALL, -4, 3, Z - WALL, 'platform', 'wood', TIMBER);
for (const px of [-7, -4.2] as const) {
  both(px - 0.12, 0, Z - WALL - 1.4, px + 0.12, 2.7, Z - WALL - 1.1, 'wall', 'wood', TIMBER);
}
both(-4, 0, 3, -2.6, 2, 4.4, 'platform', 'dirt', HAY);
both(-2.6, 0, 3, -1.2, 1, 4.4, 'platform', 'dirt', HAY);
both(5, 0, 3.4, 8, 1.1, 5.2, 'platform', 'dirt', HAY);

// --- West: the orchard behind dry-stone walls with gaps at the track. ---
both(-38, 0, 11.75, -30, 1.1, 12.25, 'wall', 'brick', STONE);
both(-22, 0, 11.75, -13, 1.1, 12.25, 'wall', 'brick', STONE);
[
  [-36, 6],
  [-31.5, 17],
  [-20, 6.5],
  [-15, 17.5],
  [-37.5, 18.5],
  [-21, 17.5],
].forEach(([x, z], k) => tree(x as number, z as number, k));

// --- East: the round silo, the open machine shed, a hay wagon. ---
// The silo stands on a cross of boxes under its round wall: no corner sticks out of it.
b.hiddenBoth(30.5, 0, 10.2, 34.5, 8, 11.8);
b.hiddenBoth(31.7, 0, 9, 33.3, 8, 13);
scenery.push(...mirrored({ kind: 'cylinder', x: 32.5, z: 11, y0: 0, y1: 8, r: 2.15, color: SILO }));
for (let k = 1; k < 4; k++) {
  scenery.push(
    ...mirrored({
      kind: 'cylinder',
      x: 32.5,
      z: 11,
      y0: k * 2,
      y1: k * 2 + 0.08,
      r: 2.2,
      color: 0x8c8f8c,
    }),
  );
}
for (const [px, pz] of [
  [22.4, 8.4],
  [29.6, 8.4],
  [22.4, 15.6],
  [29.6, 15.6],
] as const) {
  both(px - 0.15, 0, pz - 0.15, px + 0.15, 2.8, pz + 0.15, 'wall', 'wood', TIMBER);
}
both(22, 2.8, 8, 30.4, 3.05, 16, 'platform', 'wood', BARN_ROOF);
both(36, 0, 16, 40, 1.2, 18.4, 'platform', 'wood', TIMBER);
both(36.6, 1.2, 16.4, 39.4, 2.2, 18, 'platform', 'dirt', HAY);

/** A fence (hop it at speed): collision in one thin slab, posts and rails to see. */
const fence = (x0: number, x1: number, z: number): void => {
  b.hiddenBoth(x0, 0, z - 0.06, x1, 1, z + 0.06);
  for (const y of [0.45, 0.85]) detail(x0, y, z - 0.04, x1, y + 0.1, z + 0.04, TIMBER);
  for (let x = x0; x <= x1; x += 1.8) detail(x, 0, z - 0.08, x + 0.14, 1.05, z + 0.08, TIMBER);
};
fence(15, 22, 18.1);
fence(31, 39.5, 20.1);
[
  [17, 5.5],
  [39.5, 6.5],
].forEach(([x, z], k) => tree(x as number, z as number, k + 1));

// --- Middle: between barn and bases a well and stacked bales as cover over the crossing. ---
both(-1.6, 0, 16.2, 1.6, 0.95, 18.8, 'wall', 'brick', STONE);
both(-8, 0, 15, -4.4, 1.15, 16.8, 'platform', 'dirt', HAY);
both(-7.4, 1.15, 15.2, -5.2, 2.2, 16.6, 'platform', 'dirt', HAY);
both(4.8, 0, 18.4, 8.6, 1.15, 20.2, 'platform', 'dirt', HAY);

// --- The bases: two farmhouses with a door front and back, hedges and low walls. ---
const house = (x0: number, x1: number, z0: number, z1: number): void => {
  const H = 4;
  const door0 = (x0 + x1) / 2 - 1.3;
  const door1 = door0 + 2.6;
  for (const [a, c] of [
    [z0, z0 + WALL],
    [z1 - WALL, z1],
  ] as const) {
    both(x0, 0, a, door0, H, c, 'wall', 'plaster', PLASTER, ROOF_TILE);
    both(door1, 0, a, x1, H, c, 'wall', 'plaster', PLASTER, ROOF_TILE);
    both(door0, 2.9, a, door1, H, c, 'wall', 'plaster', PLASTER, ROOF_TILE);
  }
  both(x0, 0, z0 + WALL, x0 + WALL, H, z1 - WALL, 'wall', 'plaster', PLASTER, ROOF_TILE);
  both(x1 - WALL, 0, z0 + WALL, x1, H, z1 - WALL, 'wall', 'plaster', PLASTER, ROOF_TILE);
  both(x0 - 0.1, H, z0 - 0.1, x1 + 0.1, H + 0.2, z1 + 0.1, 'platform', 'wood', TIMBER);
  // Timber beams on the corners and over the door.
  for (const x of [x0 - 0.06, x1 - 0.14]) {
    detail(x, 0, z0 - 0.06, x + 0.2, H, z0 + 0.14, TIMBER);
    detail(x, 0, z1 - 0.14, x + 0.2, H, z1 + 0.06, TIMBER);
  }
  detail(door0 - 0.15, 2.85, z0 - 0.05, door1 + 0.15, 3.05, z0, TIMBER);
  detail(door0 - 0.15, 2.85, z1, door1 + 0.15, 3.05, z1 + 0.05, TIMBER);
  pitchedRoof(
    b,
    scenery,
    x0 - 0.6,
    z0 - 0.6,
    x1 + 0.6,
    z1 + 0.6,
    H + 0.2,
    H + 2.8,
    'x',
    ROOF_TILE,
    PLASTER,
  );
};
house(-18, -6, 31, 40);
house(6, 18, 31, 40);

const hedge = (x0: number, x1: number, z: number): void => {
  b.hiddenBoth(x0, 0, z - 0.5, x1, 1.9, z + 0.5);
  for (let x = x0 + 1; x < x1; x += 1.7) {
    scenery.push(
      ...mirrored({
        kind: 'lump',
        min: { x: x - 1.15, y: -0.1, z: z - 0.8 },
        max: { x: x + 1.15, y: 2.3, z: z + 0.8 },
        color: HEDGE,
      }),
    );
  }
};
hedge(-39.5, -30, 29.6);
hedge(30, 39.5, 29.6);
both(-5, 0, 27.75, -2, 1.2, 28.25, 'wall', 'brick', STONE);
both(2, 0, 27.75, 5, 1.2, 28.25, 'wall', 'brick', STONE);
[
  [-40, 40],
  [-33, 41.5],
  [25, 41],
  [40, 40.5],
].forEach(([x, z], k) => tree(x as number, z as number, k + 2));

const waypoints = mirroredGraph(
  [
    [-26, 5], // 0 west track
    [-26, 12], // 1 through the gap in the orchard wall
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
    [42, 12], // 14
    [-41.5, 12], // 15
    [-26, 36], // 16 base
    [-41.5, 34], // 17
    [0, 33], // 18 between the houses
    [26, 36], // 19
    [41.5, 34], // 20
    [0, 5], // 21 in the barn
    [-12, 28.5], // 22 before a house's front door
    [-12, 35.5], // 23 in the house
    [-12, 42.5], // 24 behind it
    [12, 28.5], // 25
    [12, 35.5], // 26
    [12, 42.5], // 27
    [0, 42.5], // 28 behind the bases
  ],
  [
    [0, 0], // barn
    [-26, 0],
    [26, 0],
    [-41.5, 0],
    [42, 0],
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
    [4, 22],
    [22, 23],
    [23, 24],
    [24, 28],
    [18, 28],
    [6, 25],
    [25, 26],
    [26, 27],
    [27, 28],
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
  [1, 42],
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
 * "Hollow Farm" (v3 M31 playtest: a natural map after all the stone; rebuilt: no blocks to
 * walk through, rounded trees, roofs and hills): a farm in a green valley, about 90 x 90 m,
 * mirrored between the bases (blue south, red north). Three lanes: west the orchard behind
 * dry-stone walls; middle the barn with its loft, doors on all sides; east the silo and the
 * open shed. The straight dirt tracks are made for slides and bunny hops; low walls and
 * fences to hop at speed. Every shape that is no box has hidden boxes close inside it.
 */
export const hollowFarm: LevelDef = {
  id: 'hollow-farm',
  version: 2,
  theme: 'meadow',
  boxes: b.boxes,
  scenery,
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
