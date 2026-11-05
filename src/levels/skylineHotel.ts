import type { BoxLook, LevelDef, Material, PadDef, SceneryDef, SpawnPoint } from '../sim/types';
import { MirrorBuilder, mirrored, mirroredGraph } from './build';

/** Paint (render only). */
const WOOD = 0x8a5a3a;
const CARPET = 0x7a2f3a;
const TERRACE = 0xb5a994;
const PLASTER = 0xe2dbcb;
const OUTSIDE = 0xd6c3a6;
const DARK = 0x2f3640;
const BRASS = 0xb08a42;
const MARBLE = 0xe8e2d6;
const SOIL = 0x3c3026;
const PLANT = 0x47803a;
const ROOF = 0x4b5058;
const GLASS = 0x8fb4cc;
const LAMP = 0xffd6a0;
const WAINSCOT = 0x6b4630;
const RAIL = 0x5c3a28;

/** m: the outer walls of the building, its two stories. */
const X = 26;
const Z = 20;
const T = 0.4;
const FLOOR2 = 4.5;
const SLAB = 0.4;
const ROOF_Y = 9;
/** m: door height. */
const DOOR = 3.2;
/** m/s: a pad's kick: straight up onto the floor above, a little forward. */
const PAD_UP = 15.6;
const PAD_ON = 3.8;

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

/** A detail north and south: never collides, thin enough to not look solid. */
const detail = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color: number,
  glow?: number,
): void => {
  const s: SceneryDef = {
    kind: 'slab',
    min: { x: x0, y: y0, z: z0 },
    max: { x: x1, y: y1, z: z1 },
    color,
  };
  if (glow !== undefined) s.glow = glow;
  scenery.push(...mirrored(s));
};
/** The same on the middle line, once. */
const once = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color: number,
  glow?: number,
): void => {
  const s: SceneryDef = {
    kind: 'slab',
    min: { x: x0, y: y0, z: z0 },
    max: { x: x1, y: y1, z: z1 },
    color,
  };
  if (glow !== undefined) s.glow = glow;
  scenery.push(s);
};

// --- Floors: parquet inside, a carpet through the middle, terraces outside with open edges. ---
box(-X, -1, -Z, -9, 0, Z, 'floor', 'parquet', DARK, WOOD);
box(9, -1, -Z, X, 0, Z, 'floor', 'parquet', DARK, WOOD);
box(-9, -1, -Z, 9, 0, Z, 'floor', 'plaster', DARK, CARPET);
both(-38, -1, Z, 38, 0, 30, 'floor', 'stone', DARK, TERRACE);
box(X, -1, -Z, 38, 0, Z, 'floor', 'stone', DARK, TERRACE);
box(-38, -1, -Z, -X, 0, Z, 'floor', 'stone', DARK, TERRACE);

// --- Outer walls, ground floor and upper floor, with doors and big openings. ---
const doors = [
  [-23, -17],
  [-3, 3],
  [17, 23],
] as const;
let at = -X;
for (const [d0, d1] of [...doors, [X, X] as const]) {
  if (d0 > at) both(at, 0, Z - T, d0, ROOF_Y, Z, 'wall', 'plaster', OUTSIDE);
  if (d1 > d0) {
    both(d0, DOOR, Z - T, d1, FLOOR2, Z, 'wall', 'plaster', OUTSIDE);
    // The openings upstairs look out over the terrace: step out and you fall.
    both(d0, FLOOR2 + 3, Z - T, d1, ROOF_Y, Z, 'wall', 'plaster', OUTSIDE);
  }
  at = d1;
}
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [X - T, X] : [-X, -X + T];
  // Doors at the middle and at z = +-10..14.
  both(x0, 0, 3, x1, ROOF_Y, 10, 'wall', 'plaster', OUTSIDE);
  both(x0, 0, 14, x1, ROOF_Y, Z - T, 'wall', 'plaster', OUTSIDE);
  both(x0, DOOR, 10, x1, ROOF_Y, 14, 'wall', 'plaster', OUTSIDE);
  box(x0, DOOR, -3, x1, ROOF_Y, 3, 'wall', 'plaster', OUTSIDE);
}

// --- Tall windows on the outside and inside of the long walls, between the doors. ---
for (const [w0, w1] of [
  [-15.5, -12.5],
  [-10, -7],
  [-5, -3.6],
  [3.6, 5],
  [7, 10],
  [12.5, 15.5],
] as const) {
  for (const [y0, y1] of [
    [1, 3.2],
    [5.5, 8],
  ] as const) {
    // Separate planes: no rear face coincides with the wall or lies inside the frame.
    detail(w0, y0, Z + 0.06, w1, y1, Z + 0.06, GLASS);
    detail(w0 - 0.09, y0 - 0.09, Z + 0.03, w1 + 0.09, y1 + 0.09, Z + 0.03, BRASS);
    detail(w0, y0, Z - T - 0.06, w1, y1, Z - T - 0.06, LAMP, 1.15);
  }
}
for (const s of [-1, 1] as const) {
  const outside = s * (X + 0.06);
  const inside = s * (X - T - 0.06);
  for (const [y0, y1] of [
    [1, 3],
    [5.5, 8],
  ] as const) {
    for (const [z0, z1] of [
      [4, 6.2],
      [7.4, 9.4],
      [14.6, 18.6],
    ] as const) {
      detail(outside, y0, z0, outside, y1, z1, GLASS);
      detail(inside, y0, z0, inside, y1, z1, LAMP, 1.15);
    }
  }
}

// --- The upper floor around the atrium, the roof around the skylight. ---
const A = 9;
const S = 6;
both(-X + T, FLOOR2 - SLAB, A, X - T, FLOOR2, Z - T, 'platform', 'parquet', PLASTER, WOOD);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [A, X - T] : [-X + T, -A];
  box(x0, FLOOR2 - SLAB, -A, x1, FLOOR2, A, 'platform', 'parquet', PLASTER, WOOD);
}
both(-X, ROOF_Y, S, X, ROOF_Y + SLAB, Z, 'platform', 'plaster', PLASTER, ROOF);
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [S, X] : [-X, -S];
  box(x0, ROOF_Y, -S, x1, ROOF_Y + SLAB, S, 'platform', 'plaster', PLASTER, ROOF);
}
// The skylight's bars over the atrium, a lamp ring hanging out of reach under it.
for (let k = -2; k <= 2; k++) {
  once(k * 2.4 - 0.06, ROOF_Y, -S, k * 2.4 + 0.06, ROOF_Y + 0.2, S, DARK);
  once(-S, ROOF_Y, k * 2.4 - 0.06, S, ROOF_Y + 0.2, k * 2.4 + 0.06, DARK);
}
// Pillars at the atrium's corners, a fountain in its middle.
for (const s of [-1, 1] as const) {
  both(s * A - 0.5, 0, A - 0.5, s * A + 0.5, ROOF_Y, A + 0.5, 'wall', 'plaster', MARBLE);
}
box(-3, 0, -3, 3, 1.1, 3, 'platform', 'plaster', MARBLE, 0x3f7f95);
box(-0.6, 1.1, -0.6, 0.6, 3, 0.6, 'wall', 'plaster', BRASS);

// --- Warm lamps along the ceilings, carpets along the corridors. ---
for (const s of [-1, 1] as const) {
  for (const x of [13, 17, 21]) {
    for (const z of [-5, 0, 5]) {
      once(
        s * x - 0.8,
        FLOOR2 - SLAB - 0.03,
        z - 0.3,
        s * x + 0.8,
        FLOOR2 - SLAB,
        z + 0.3,
        LAMP,
        2,
      );
      once(s * x - 0.8, ROOF_Y - 0.03, z - 0.3, s * x + 0.8, ROOF_Y, z + 0.3, LAMP, 2);
    }
  }
  const [c0, c1] = s > 0 ? [9.5, X - T] : [-X + T, -9.5];
  once(c0, 0, -1.8, c1, 0.012, 1.8, CARPET);
  once(c0, FLOOR2, -1.8, c1, FLOOR2 + 0.012, 1.8, CARPET);
}
for (const x of [-9, -3, 3, 9]) {
  detail(x - 0.8, FLOOR2 - SLAB - 0.03, 13.8, x + 0.8, FLOOR2 - SLAB, 14.4, LAMP, 2);
  detail(x - 0.8, ROOF_Y - 0.03, 13.8, x + 0.8, ROOF_Y, 14.4, LAMP, 2);
}
detail(-3, FLOOR2, 10, 3, FLOOR2 + 0.012, Z - T, CARPET);
// Dark wood along the foot of the long walls inside.
detail(-X + T, 0, Z - T - 0.04, -23, 1, Z - T, WAINSCOT);
detail(-17, 0, Z - T - 0.04, -3, 1, Z - T, WAINSCOT);
detail(3, 0, Z - T - 0.04, 17, 1, Z - T, WAINSCOT);
detail(23, 0, Z - T - 0.04, X - T, 1, Z - T, WAINSCOT);

// --- Stairs: four flights up the atrium's sides (hop up, 1 m a step). ---
for (const [x0, x1] of [
  [6.5, 8.5],
  [-8.5, -6.5],
] as const) {
  both(x0, 0, 1, x1, 1, 3, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 3, x1, 2, 5, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 5, x1, 3, 7, 'platform', 'parquet', MARBLE, WOOD);
  both(x0, 0, 7, x1, 4, 8.5, 'platform', 'parquet', MARBLE, WOOD);
}

// --- Jump pads beside the stairs: the fast way up, for everyone. ---
const pads: PadDef[] = [];
for (const sx of [-1, 1] as const) {
  for (const sz of [-1, 1] as const) {
    const [x0, x1] = sx > 0 ? [4.5, 6.1] : [-6.1, -4.5];
    const [z0, z1] = sz > 0 ? [5.6, 7.4] : [-7.4, -5.6];
    pads.push({
      min: { x: x0, y: 0, z: z0 },
      max: { x: x1, y: 0.25, z: z1 },
      launch: { x: 0, y: PAD_UP, z: sz * PAD_ON },
    });
  }
}

// --- A bridge across the atrium upstairs, the railing around it as cover. ---
box(-A, FLOOR2 - SLAB, -1.5, A, FLOOR2, 1.5, 'platform', 'parquet', PLASTER, WOOD);
for (const z0 of [-1.7, 1.5]) {
  box(-A, FLOOR2, z0, A, FLOOR2 + 1, z0 + 0.2, 'wall', 'wood', RAIL);
  once(-A, FLOOR2 + 1, z0 - 0.03, A, FLOOR2 + 1.05, z0 + 0.23, BRASS);
}
both(-4, FLOOR2, A - 0.1, 4, FLOOR2 + 1, A + 0.1, 'wall', 'wood', RAIL);
detail(-4, FLOOR2 + 1, A - 0.13, 4, FLOOR2 + 1.05, A + 0.13, BRASS);
for (const s of [-1, 1] as const) {
  const [x0, x1] = [s * A - 0.1, s * A + 0.1] as [number, number];
  both(Math.min(x0, x1), FLOOR2, 1.7, Math.max(x0, x1), FLOOR2 + 1, 4, 'wall', 'wood', RAIL);
  detail(
    Math.min(x0, x1) - 0.03,
    FLOOR2 + 1,
    1.7,
    Math.max(x0, x1) + 0.03,
    FLOOR2 + 1.05,
    4,
    BRASS,
  );
}

// --- Rooms in the four corners, downstairs and up, with two doors each. ---
for (const s of [-1, 1] as const) {
  const [x0, x1, d0, d1] = (s > 0 ? [12, X - T, 15, 19] : [-X + T, -12, -19, -15]) as [
    number,
    number,
    number,
    number,
  ];
  // The room's corridor side at z = 10, its door at x 15..19.
  both(x0, 0, 10, d0, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  both(d1, 0, 10, x1, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  both(d0, DOOR, 10, d1, FLOOR2 - SLAB, 10.3, 'wall', 'plaster', PLASTER);
  // Its side toward the middle corridor, open near the outer wall.
  const [wx0, wx1] = s > 0 ? [12, 12.3] : [-12.3, -12];
  both(wx0, 0, 10.3, wx1, FLOOR2 - SLAB, 15, 'wall', 'plaster', PLASTER);
  // Upstairs the same room, a door toward the gallery too.
  both(x0, FLOOR2, 10, d0, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  both(d1, FLOOR2, 10, x1, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  both(d0, FLOOR2 + DOOR, 10, d1, ROOF_Y, 10.3, 'wall', 'plaster', PLASTER);
  both(wx0, FLOOR2, 10.3, wx1, ROOF_Y, 14, 'wall', 'plaster', PLASTER);
  both(wx0, FLOOR2, 17, wx1, ROOF_Y, Z - T, 'wall', 'plaster', PLASTER);
  both(wx0, FLOOR2 + DOOR, 14, wx1, ROOF_Y, 17, 'wall', 'plaster', PLASTER);
  // A desk and a sofa to slide past.
  const cx = s * 21;
  both(cx - 1.4, 0, 17.6, cx + 1.4, 1.05, 18.8, 'platform', 'wood', WOOD);
  both(cx - 1.4, FLOOR2, 15, cx + 1.4, FLOOR2 + 1.05, 16.2, 'platform', 'wood', WOOD);
}
// The reception desk north and south of the atrium.
both(-5, 0, 13.5, 2, 1.1, 14.5, 'platform', 'wood', WOOD, MARBLE);
detail(-5.02, 1.1, 13.48, 2.02, 1.14, 14.52, BRASS);

/** A planter with a real bush: soil in the box, leaves over it, a solid core inside them. */
const planter = (x0: number, z0: number, x1: number, z1: number): void => {
  both(x0, 0, z0, x1, 1.1, z1, 'platform', 'plaster', OUTSIDE, SOIL);
  const n = Math.max(1, Math.round((x1 - x0) / 1.4));
  const w = (x1 - x0) / n;
  for (let k = 0; k < n; k++) {
    const cx = x0 + w * (k + 0.5);
    const cz = (z0 + z1) / 2;
    scenery.push(
      ...mirrored({
        kind: 'lump',
        min: { x: cx - w * 0.62, y: 0.95, z: cz - 0.72 },
        max: { x: cx + w * 0.62, y: 2.25 + (k % 2) * 0.3, z: cz + 0.72 },
        color: PLANT,
      }),
    );
  }
  b.hiddenBoth(x0 + 0.1, 1.1, z0 + 0.1, x1 - 0.1, 1.95, z1 - 0.1);
};

// --- Outside: planters on the terraces, low edges in parts; the rest is open air. ---
for (const [x0, z0, x1, z1] of [
  [-32, 22, -28, 23.2],
  [-12, 24, -8, 25.2],
  [8, 22.4, 12, 23.6],
  [28, 24, 32, 25.2],
  [-3, 27.4, 3, 28.6],
] as const) {
  planter(x0, z0, x1, z1);
}
for (const s of [-1, 1] as const) {
  const [x0, x1] = s > 0 ? [30, 33] : [-33, -30];
  planter(x0, 7, x1, 8.2);
  planter(x0, 15, x1, 16.2);
  // Low parapets along part of the edge: the gaps between them are the way down.
  const [p0, p1] = s > 0 ? [37.6, 38] : [-38, -37.6];
  both(p0, 0, 3, p1, 0.7, 12, 'wall', 'plaster', OUTSIDE);
}
// A balcony over each main door, reached from the openings upstairs.
both(-5, FLOOR2 - SLAB, Z, 5, FLOOR2, 23, 'platform', 'plaster', OUTSIDE, TERRACE);
detail(-5, FLOOR2, 22.92, -3.5, FLOOR2 + 1, 23, BRASS);
detail(3.5, FLOOR2, 22.92, 5, FLOOR2 + 1, 23, BRASS);
// Out over the void, a dash or a hop from the terraces: a sun deck and a helipad.
box(42, -1, -7, 50, 0, 7, 'floor', 'parquet', DARK, WOOD);
box(44, 0, -2, 47, 1.1, 2, 'platform', 'plaster', MARBLE);
box(-52, -1, -8, -42, 0, 8, 'floor', 'plaster', DARK, 0x565c66);
box(-48, 0, -8, -46, 1, -6.6, 'wall', 'plaster', BRASS);
box(-48, 0, 6.6, -46, 1, 8, 'wall', 'plaster', BRASS);
// The helipad's H.
once(-49, 0, -2.5, -48.2, 0.012, 2.5, 0xe8e2d6);
once(-45.8, 0, -2.5, -45, 0.012, 2.5, 0xe8e2d6);
once(-48.2, 0, -0.4, -45.8, 0.012, 0.4, 0xe8e2d6);

const UP = FLOOR2;
const waypoints = mirroredGraph(
  [
    [0, 25.6], // 0 terrace before the middle door
    [-20, 26], // 1
    [20, 26], // 2
    [-34, 26], // 3
    [34, 26], // 4
    [0, 18], // 5 lobby behind the door
    [-17, 15], // 6 room
    [17, 15], // 7 room
    [-17, 7], // 8 corridor
    [17, 7], // 9
    [-10.8, 11], // 10
    [7, 11], // 11 before the atrium
    [10.8, 11], // 12
    [-3.6, 7], // 13
    [3.6, 7], // 14
    [-35, 12], // 15 side terrace
    [35, 12], // 16
    [-35, 18], // 17
    [35, 18], // 18
    [-22, 12], // 19 at the side door
    [22, 12], // 20
    [-11, 8], // 21 corridor corner
    [11, 8], // 22
    [5.3, 6.5], // 23 on a jump pad
    [-5.3, 6.5], // 24
    // Upstairs: the galleries around the atrium.
    [5.3, 11.5, UP], // 25 where a pad lands
    [-5.3, 11.5, UP], // 26
    [0, 12, UP], // 27
    [10.5, 11.8, UP], // 28
    [-10.5, 11.8, UP], // 29
    [10.5, 15.5, UP], // 30 before a room's door
    [-10.5, 15.5, UP], // 31
    [17, 15.5, UP], // 32 in the room
    [-17, 15.5, UP], // 33
    [17, 7, UP], // 34 wing
    [-17, 7, UP], // 35
    [11, 6.5, UP], // 36 over the atrium's side
    [-11, 6.5, UP], // 37
    [0, 18, UP], // 38 toward the balcony
    [0, 21.5, UP], // 39 balcony
    [20, 18.5, UP], // 40 at a big window
    [-20, 18.5, UP], // 41
  ],
  [
    [4.7, 0], // atrium, either side of the fountain
    [-4.7, 0],
    [10.5, 0],
    [-10.5, 0],
    [20, 0],
    [-20, 0],
    [35, 0],
    [-35, 0],
    // Upstairs: the wings and the bridge.
    [10.5, 0, UP], // 8
    [-10.5, 0, UP], // 9
    [0, 0, UP], // 10 bridge
    [17, 0, UP], // 11
    [-17, 0, UP], // 12
  ],
  [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 4],
    [0, 5],
    [5, 11],
    [11, 10],
    [11, 12],
    [11, 13],
    [11, 14],
    [10, 21],
    [21, 8],
    [12, 22],
    [22, 9],
    [8, 6],
    [9, 7],
    [6, 1],
    [7, 2],
    [6, 19],
    [7, 20],
    [19, 15],
    [20, 16],
    [15, 17],
    [16, 18],
    [17, 3],
    [18, 4],
    [14, 23],
    [13, 24],
    // Upstairs.
    [25, 27],
    [26, 27],
    [25, 28],
    [26, 29],
    [28, 30],
    [29, 31],
    [30, 32],
    [31, 33],
    [32, 34],
    [33, 35],
    [34, 36],
    [35, 37],
    [28, 36],
    [29, 37],
    [27, 38],
    [38, 39],
    [32, 40],
    [33, 41],
  ],
  [
    [14, 0],
    [13, 1],
    [8, 5],
    [9, 4],
    [15, 7],
    [16, 6],
    [36, 8],
    [37, 9],
    [34, 11],
    [35, 12],
  ],
  [
    [0, 2],
    [1, 3],
    [2, 4],
    [3, 5],
    [4, 6],
    [5, 7],
    [8, 10],
    [9, 10],
    [8, 11],
    [9, 12],
  ],
  [
    // Up on the pads.
    [23, 25],
    [24, 26],
    // Down: out of the big windows, off the balcony, over the gallery's edge.
    [40, 2],
    [41, 1],
    [39, 0],
    [36, 14],
    [37, 13],
  ],
);

const spot = (x: number, y: number, z: number, yaw: number): SpawnPoint => ({
  pos: { x, y, z },
  yaw,
});
const flipped = (s: SpawnPoint): SpawnPoint => spot(s.pos.x, s.pos.y, -s.pos.z, Math.PI);

/** Base spawns on the terrace and in the upper rooms, north facing south; south mirrored. */
const north: SpawnPoint[] = [
  spot(-35, 0, 28, 0),
  spot(-24, 0, 28.5, 0),
  spot(-14, 0, 27, 0),
  spot(-6, 0, 28.5, 0),
  spot(6, 0, 28.5, 0),
  spot(14, 0, 27, 0),
  spot(24, 0, 28.5, 0),
  spot(35, 0, 28, 0),
  spot(-17, UP, 17.5, 0),
  spot(17, UP, 17.5, 0),
  spot(0, UP, 16, 0),
];
const south = north.map(flipped);
const inNorth: SpawnPoint[] = [
  spot(-16, 0, 18, 0),
  spot(16, 0, 18, 0),
  spot(-8, 0, 17, 0),
  spot(8, 0, 17, 0),
  spot(-20, UP, 6, 0),
  spot(20, UP, 6, 0),
  spot(-7, UP, 13, 0),
  spot(7, UP, 13, 0),
];
const inSpawns: SpawnPoint[] = [...inNorth, ...inNorth.map(flipped)];

/**
 * "Skyline Hotel" (v3 M31 playtest: an indoor map with outdoor parts you can fall from; the
 * upper floor now is part of the fight): the top of a hotel tower above the clouds, about
 * 76 x 60 m plus two decks. Mirrored between the bases on the north and south terraces.
 * Two stories around a skylit atrium with a fountain: jump pads and stairs up its sides, a
 * bridge across it upstairs, parquet corridors and corner rooms on both floors, the carpet
 * through the middle for slides. Outside: terraces with open edges; the big openings
 * upstairs and the balconies drop you onto them; over the void a dash or hop away a sun deck
 * in the east, a helipad in the west.
 */
export const skylineHotel: LevelDef = {
  id: 'skyline-hotel',
  version: 2,
  theme: 'skyline',
  boxes: b.boxes,
  scenery,
  pads,
  spawn: { x: 0, y: 0, z: -25.5 },
  spawnYaw: Math.PI,
  killY: -24,
  dummies: [],
  duel: {
    spawns: [...north, ...south, ...inSpawns],
    waypoints,
    teamSpawns: [south, north],
    lanes: [-20, 0, 20],
    laneAxis: 'z',
  },
};
