import { Ground, type Frame, type Kit } from './kit';
import {
  building,
  crates,
  fence,
  lettering,
  lift,
  plate,
  rocks,
  silo,
  tower,
  tree,
} from './prefabs';

/** A windmill: a tall brick stump, four sails, a lookout under the cap. */
function windmill(f: Frame): void {
  tower(f, 7, 3, 0xe3d6bd, 'plaster');
  f.cyl(5.4, 5.4, 10.2, 12.4, 0.9, 0x8a5a3c, 0x6d4a34);
  f.hidden(4.7, 10.2, 4.7, 6.1, 12.4, 6.1);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const x0 = 3.5 + (dx === 0 ? -0.5 : dx > 0 ? 0.6 : -8);
    const x1 = 3.5 + (dx === 0 ? 0.5 : dx > 0 ? 8 : -0.6);
    const y0 = 9 + (dy === 0 ? -0.5 : dy > 0 ? 0.6 : -8);
    const y1 = 9 + (dy === 0 ? 0.5 : dy > 0 ? 8 : -0.6);
    f.slab(x0, y0, 7.3, x1, y1, 7.45, 0xe8e2d4);
  }
}

/** Hollow Fields: barns, a farmhouse, silos, hay, a windmill and a field with a secret. */
export function farm(kit: Kit): void {
  const f = kit.frame(12, 214);
  f.paint(-44, -30, 44, 34, Ground.road);
  f.paint(-104, -34, -48, 38, Ground.field);
  f.paint(52, -30, 100, 30, Ground.field);
  f.reserve(-46, -32, 46, 36);
  kit.place('farm', 'Hollow Fields', 12, 214, 70);
  building(f.sub(-38, -24), {
    w: 16,
    d: 22,
    h: 6.5,
    color: 0x9a4a3a,
    look: 'wood',
    doors: 'ns',
    doorW: 4.5,
    doorH: 4.2,
    windows: false,
    roof: 'gable',
    roofColor: 0x5a5f5c,
  });
  building(f.sub(18, -22), {
    w: 20,
    d: 14,
    h: 6.5,
    color: 0x927455,
    look: 'wood',
    doors: 'we',
    doorW: 4.5,
    doorH: 4.2,
    windows: false,
    roof: 'gable',
    roofColor: 0x6d4a34,
  });
  building(f.sub(-12, 10), {
    w: 13,
    d: 10,
    floors: 2,
    color: 0xe3d6bd,
    doors: 's',
    roof: 'gable',
    roofColor: 0x9a4a3a,
  });
  silo(f, 30, 8, 3, 11, 0xadb5aa);
  silo(f, 37, 8, 3, 9, 0xadb5aa);
  windmill(f.sub(-6, -24));
  // Hay: bales in the yard and across the west field, one stack to hop up.
  for (const [x, z] of [
    [6, -6],
    [8, -6],
    [7, -4.4],
    [-16, 0],
    [22, 22],
    [24, 22],
  ] as const) {
    f.box(x, 0, z, x + 1.5, 1, z + 1.5, 0xd9b84a, 'dirt', 'platform');
  }
  f.box(6.5, 1, -5.6, 8, 2, -4.1, 0xd9b84a, 'dirt', 'platform');
  for (let i = 0; i < 14; i++) {
    const x = -100 + kit.rng.next() * 48;
    const z = -30 + kit.rng.next() * 64;
    if (Math.hypot(x + 76, z - 2) < 17) continue;
    f.box(x, 0, z, x + 1.6, 1.3, z + 1.6, 0xd9b84a, 'dirt', 'platform');
  }
  // Egg: a crop circle pressed into the west field.
  for (let a = 0; a < 40; a++) {
    const t = (a / 40) * Math.PI * 2;
    for (const r of [6, 12]) {
      const x = -76 + Math.cos(t) * r;
      const z = 2 + Math.sin(t) * r;
      f.slab(x - 0.7, 0.005, z - 0.7, x + 0.7, 0.03, z + 0.7, 0x6f5a36);
    }
  }
  f.slab(-77.2, 0.005, 0.8, -74.8, 0.03, 3.2, 0x6f5a36);
  f.loot(-76, 2, 0, 2);
  // The east field: rows of low crops, crouch behind them.
  for (let x = 56; x < 98; x += 6) f.box(x, 0, -26, x + 0.8, 0.7, 26, 0x7f9a3c, 'grass');
  fence(f, -46, -32, 46, -32, 1.1, 0x927455, 'wood', 16);
  fence(f, -46, 36, 46, 36, 1.1, 0x927455, 'wood', 16);
  crates(f, 12, 26, 3);
  for (const [x, z] of [
    [0, 0],
    [0, -14],
    [-18, 4],
    [12, 4],
    [32, 22],
    [-30, 30],
    [0, 28],
  ] as const) {
    f.node(x, z, 0);
  }
}

/**
 * Echo Mesa: six 1 m terraces to hop up, two gorges cut in at ground level with a lift at
 * their end, temple ruins on top, and the game's name on the south slope.
 */
export function mesa(kit: Kit): void {
  const f = kit.frame(-92, -112);
  const ROCK = 0xb89a6a;
  const TOP = 0xa9a06a;
  f.reserve(-48, -48, 48, 48);
  kit.place('mesa', 'Echo Mesa', -92, -112, 55, 6);
  // Gorges: 7 m wide, from the south and from the east, ending at the foot of the top.
  const gorges: [number, number, number, number][] = [
    [-3.5, 19, 3.5, 60],
    [19, -3.5, 60, 3.5],
  ];
  for (let i = 1; i <= 6; i++) {
    const s = 44 - (i - 1) * 5;
    plate(
      f,
      -s,
      -s,
      s,
      s,
      i - 1,
      i,
      i < 6 ? gorges : [],
      i % 2 ? ROCK : ROCK - 0x0a0a08,
      'dirt',
      'platform',
    );
  }
  f.slab(-19, 6.001, -19, 19, 6.02, 19, TOP);
  // The lifts stand left of the gorge's middle; the drop comes down on the right.
  const south = lift(f, -1.6, 19, 0, 6, 0, -1);
  const east = lift(f, 19, -1.6, 0, 6, -1, 0);
  void south;
  void east;
  const d1 = f.node(1.9, 18, 6);
  const g1 = f.node(1.9, 22, 0);
  f.jump(d1, g1);
  const d2 = f.node(18, 1.9, 6);
  const g2 = f.node(22, 1.9, 0);
  f.jump(d2, g2);
  for (const z of [30, 40, 52]) f.node(0, z, 0);
  for (const x of [30, 40, 52]) f.node(x, 0, 0);
  // Temple: two rows of columns, some fallen, an altar.
  const STONE = 0xd8cfb4;
  for (let i = 0; i < 5; i++) {
    for (const z of [-7, 7]) {
      const x = -12 + i * 6;
      const broken = (i * 3 + (z > 0 ? 1 : 0)) % 4 === 0;
      f.box(x - 0.6, 6, z - 0.6, x + 0.6, broken ? 8.2 : 11.5, z + 0.6, STONE, 'stone');
    }
  }
  f.box(-12.8, 11.5, -7.7, 6.8, 12.3, -6.3, STONE, 'stone', 'platform');
  f.box(-6.8, 11.5, 6.3, 12.8, 12.3, 7.7, STONE, 'stone', 'platform');
  f.box(13, 6, -2.5, 14.2, 7.1, 4, STONE, 'stone', 'platform');
  f.box(-1.6, 6, -1.2, 1.6, 7, 1.2, STONE, 'stone', 'platform');
  f.slab(-0.5, 7, -0.5, 0.5, 7.25, 0.5, 0xffd24a, 0xffd24a);
  f.loot(0, 2.4, 6, 2);
  f.loot(-10, 0, 6);
  f.loot(-3, -7, 12.3, 2);
  for (const [x, z] of [
    [0, 4],
    [-9, 0],
    [9, 0],
    [0, -13],
    [-14, 13],
    [13, -13],
  ] as const) {
    f.node(x, z, 6);
  }
  // Egg: RECOIL in letters as tall as a house, on the third terrace of the south slope.
  f.box(-4.5, 2.2, 31.2, 4.5, 3, 32.8, 0x6b5a48, 'wood', 'platform');
  lettering(f, 'RECOIL', -17.5, 31.5, 3, 1, 0xf4efe2);
}

/** Frostkeep: a walled castle in the snow, a keep, four towers, a sword nobody pulled out. */
export function castle(kit: Kit): void {
  const f = kit.frame(-196, -172);
  const STONE = 0xa9aaa4;
  const S = 34;
  /** m of wall thickness: room to land on behind the battlements. */
  const WT = 3.6;
  f.paint(-S - 4, -S - 4, S + 4, S + 4, Ground.rock);
  f.reserve(-S - 8, -S - 8, S + 8, S + 16);
  kit.place('castle', 'Frostkeep', -196, -172, 50);
  // Curtain wall: 6 m high, 3.6 m thick, walk on top behind the battlements. Gate south.
  const wall = (x0: number, z0: number, x1: number, z1: number): void => {
    f.box(x0, 0, z0, x1, 6, z1, STONE, 'brick', 'platform', 0x8f918d);
  };
  wall(-S, -S, S, -S + WT);
  wall(-S, S - WT, -4, S);
  wall(4, S - WT, S, S);
  wall(-S, -S + WT, -S + WT, S - WT);
  wall(S - WT, -S + WT, S, S - WT);
  f.box(-4, 4.2, S - WT, 4, 6, S, STONE, 'brick', 'platform', 0x8f918d);
  for (let a = -S; a < S; a += 3) {
    f.box(a, 6, -S, a + 1.5, 6.9, -S + 0.5, STONE, 'brick');
    if (a < -4 || a >= 4) f.box(a, 6, S - 0.5, a + 1.5, 6.9, S, STONE, 'brick');
    f.box(-S, 6, a, -S + 0.5, 6.9, a + 1.5, STONE, 'brick');
    f.box(S - 0.5, 6, a, S, 6.9, a + 1.5, STONE, 'brick');
  }
  // Up onto the wall from the courtyard, east and west; down beside the gate.
  lift(f, -S + WT, -18, 0, 6, -1, 0);
  lift(f, S - WT, -14, 0, 6, 1, 0);
  for (const [x, z] of [
    [-S + 1.8, -S + 1.8],
    [S - 1.8, -S + 1.8],
    [-S + 1.8, S - 1.8],
    [S - 1.8, S - 1.8],
    [-S + 1.8, 0],
    [S - 1.8, 0],
    [0, -S + 1.8],
    [-S + 1.8, -16],
    [-S + 1.8, 16],
    [S - 1.8, -16],
    [S - 1.8, 16],
    [-17, -S + 1.8],
    [17, -S + 1.8],
    [-24, S - 1.8],
    [24, S - 1.8],
    [-14, S - 1.8],
    [14, S - 1.8],
  ] as const) {
    f.node(x, z, 6);
  }
  const off = f.node(-6, S - 1.8, 6);
  const down = f.node(-6, S - 6.6, 0);
  f.jump(off, down);
  // Two towers flank the gate outside the south corners, doors and lifts facing away.
  tower(f.sub(-S + 2, S + 8, 2), 7, 3, STONE, 'brick');
  tower(f.sub(S + 5, S + 8, 2), 7, 3, STONE, 'brick');
  // The keep, stables, a well.
  building(f.sub(-9, -24), {
    w: 18,
    d: 16,
    floors: 2,
    color: 0x9a9c98,
    look: 'brick',
    doors: 'n',
    balcony: 'e',
    roofAccess: true,
    parapet: true,
    roofColor: 0x6a6660,
  });
  building(f.sub(-28, 2), {
    w: 10,
    d: 16,
    color: 0x8a6c44,
    look: 'wood',
    doors: 'e',
    windows: false,
    doorW: 4,
    roof: 'gable',
    roofColor: 0x5a5f5c,
  });
  f.box(14, 0, 8, 17, 1, 11, STONE, 'brick', 'platform');
  f.slab(14.5, 1, 8.5, 16.5, 1.02, 10.5, 0x1c2a34);
  crates(f, 20, -4, 3);
  // Egg: the sword in the stone.
  f.box(-1.2, 0, 13.2, 1.2, 1, 15.2, 0x7d7f7c, 'plaster', 'platform');
  f.slab(-0.09, 1, 14.15, 0.09, 2.6, 14.25, 0xdfe8ee, 0xbfe8ff);
  f.slab(-0.5, 2.5, 14.1, 0.5, 2.68, 14.3, 0xc9a23a);
  f.slab(-0.1, 2.68, 14.12, 0.1, 3.2, 14.28, 0x5d4633);
  f.loot(0, 12, 0, 2);
  for (const [x, z] of [
    [0, 4],
    [0, 22],
    [0, S + 6],
    [-16, 20],
    [18, 20],
    [22, -20],
    [-22, -10],
    [-14, 10],
    [14, -6],
  ] as const) {
    f.node(x, z, 0);
  }
}

/** A snowman (egg): three balls, a carrot, coal eyes. */
function snowman(f: Frame, x: number, z: number, k: number): void {
  f.lump(x - 0.9 * k, 0, z - 0.9 * k, x + 0.9 * k, 1.5 * k, z + 0.9 * k, 0xf4f7f8);
  f.lump(x - 0.65 * k, 1.2 * k, z - 0.65 * k, x + 0.65 * k, 2.3 * k, z + 0.65 * k, 0xf4f7f8);
  f.lump(x - 0.42 * k, 2.1 * k, z - 0.42 * k, x + 0.42 * k, 2.9 * k, z + 0.42 * k, 0xf4f7f8);
  f.slab(x - 0.06, 2.45 * k, z + 0.36 * k, x + 0.06, 2.55 * k, z + 0.75 * k, 0xe07a2c);
  f.hidden(x - 0.6 * k, 0, z - 0.6 * k, x + 0.6 * k, 2.7 * k, z + 0.6 * k);
}

/** Northwatch: an observatory with a dome, a radio mast, cabins and a frozen pond. */
export function northwatch(kit: Kit): void {
  const f = kit.frame(18, -262);
  f.paint(-14, 26, 22, 50, Ground.ice);
  f.reserve(-40, -36, 44, 52);
  kit.place('northwatch', 'Northwatch', 18, -262, 60);
  tower(f.sub(-5, -20), 10, 3, 0xdfe3e4, 'plaster');
  f.lump(0.5, 10.4, -15.2, 4.7, 14.6, -10.6, 0xf2f4f5);
  f.hidden(0.9, 10.2, -14.7, 4.3, 13.8, -11.1);
  f.slab(2.1, 12.6, -10.75, 3.1, 14, -10.55, 0x2a3440);
  // The mast: a landmark you see from half the island.
  f.box(27.6, 0, -24.4, 28.4, 34, -23.6, 0xb5483a, 'plaster');
  for (let y = 6; y < 34; y += 7) f.slab(26, y, -24.1, 30, y + 0.2, -23.9, 0xe8e2d4);
  f.slab(27.5, 34, -24.5, 28.5, 34.6, -23.5, 0xff5040, 0xff4030);
  f.box(25, 0, -27, 31, 0.5, -21, 0x8f918d, 'brick', 'platform');
  for (const [x, z, r] of [
    [-32, -6, 0],
    [-30, 14, 1],
    [22, 2, 3],
    [28, 20, 2],
  ] as const) {
    building(f.sub(x, z, r), {
      w: 9,
      d: 8,
      color: 0x8a6c44,
      look: 'wood',
      doors: 's',
      roof: 'gable',
      roofColor: 0xeef3f4,
    });
  }
  building(f.sub(-12, 2), {
    w: 14,
    d: 10,
    floors: 2,
    color: 0x7a5c3c,
    look: 'wood',
    doors: 's',
    balcony: 'n',
    roof: 'gable',
    roofColor: 0xeef3f4,
  });
  // Eggs: a snowman family at the pond; the small one wears a bucket.
  snowman(f, -18, 30, 1.2);
  snowman(f, -20.5, 31.5, 0.9);
  snowman(f, -17, 33, 0.55);
  f.slab(-17.3, 1.55, 32.7, -16.7, 1.95, 33.3, 0x3f6f9a);
  // A campfire between the cabins.
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    f.box(
      6 + dx * 2.6 - 0.9,
      0,
      12 + dz * 2.6 - 0.3,
      6 + dx * 2.6 + 0.9,
      0.5,
      12 + dz * 2.6 + 0.3,
      0x5d4633,
      'wood',
      'platform',
    );
  }
  f.slab(5.5, 0.01, 11.5, 6.5, 0.5, 12.5, 0xff9a3c, 0xff8a2c);
  crates(f, 12, -8, 3);
  for (const [x, z] of [
    [6, 6],
    [6, 20],
    [-6, 38],
    [14, 38],
    [-22, 6],
    [18, -10],
    [-14, -10],
    [36, -8],
  ] as const) {
    f.node(x, z, 0);
  }
  f.loot(4, 38, 0);
}

/** The Stone Ring: standing stones, lintels to run along, a glowing altar. */
export function henge(kit: Kit): void {
  const f = kit.frame(-8, -150);
  kit.place('ring', 'Stone Ring', -8, -150, 22);
  f.reserve(-18, -18, 18, 18);
  const STONE = 0x8f8f8a;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * 13 * 2) / 2;
    const z = Math.round(Math.sin(a) * 13 * 2) / 2;
    const h = i % 5 === 3 ? 2.4 : 5;
    f.box(x - 0.9, 0, z - 0.9, x + 0.9, h, z + 0.9, STONE, 'plaster', 'platform');
  }
  for (const [x0, z0, x1, z1] of [
    [12, -7.4, 14, 7.4],
    [-14, -7.4, -12, 7.4],
    [-7.4, 12, 7.4, 14],
  ] as const) {
    f.box(x0, 5, z0, x1, 5.8, z1, STONE, 'plaster', 'platform');
  }
  f.box(-1.5, 0, -1, 1.5, 1, 1, STONE, 'plaster', 'platform');
  f.slab(-0.6, 1, -0.4, 0.6, 1.12, 0.4, 0x8fffd0, 0x7fffc8);
  f.loot(0, 2.2, 0, 2);
  f.loot(13, 0, 5.8, 1);
  for (const [x, z] of [
    [0, 5],
    [0, -6],
    [7, 0],
    [-7, 0],
  ] as const) {
    f.node(x, z, 0);
  }
  rocks(f, 20, 6, 1.2);
  tree(f, -21, -8, 'dead');
}
