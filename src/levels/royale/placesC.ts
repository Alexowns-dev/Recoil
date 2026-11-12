import { Ground, type Frame, type Kit } from './kit';
import {
  building,
  containers,
  crates,
  fence,
  lamp,
  lift,
  rocks,
  silo,
  tower,
  tree,
} from './prefabs';
import { LAKE } from './terrain';

const SAND = 0xd9bf8c;

/** Azure Resort: a hotel on the west beach, a pool, cabanas, a pier with a bar. */
export function resort(kit: Kit): void {
  const f = kit.frame(-232, -14);
  f.paint(-30, -40, 34, 44, Ground.paving);
  f.paint(-22, 6, 2, 30, Ground.court);
  f.reserve(-34, -46, 42, 48);
  kit.place('resort', 'Azure Resort', -232, -14, 60);
  building(f.sub(-28, -36), {
    w: 44,
    d: 14,
    floors: 2,
    color: 0xf0e8da,
    doors: 'n',
    balcony: 's',
    roofAccess: true,
    parapet: true,
    roofColor: 0x4f8a9a,
    floorColor: 0xb89a6a,
  });
  building(f.sub(20, -18), {
    w: 12,
    d: 30,
    floors: 2,
    color: 0xf0e8da,
    doors: 'w',
    balcony: 'e',
    roofColor: 0x4f8a9a,
    roof: 'flat',
    parapet: true,
    roofAccess: true,
  });
  tower(f.sub(22, 22), 9, 4, 0xe6ddcc, 'plaster');
  // Pool: a rim to sit on, loungers, a diving board.
  for (const [x0, z0, x1, z1] of [
    [-23, 5, 3, 6],
    [-23, 30, 3, 31],
    [-23, 6, -22, 30],
    [2, 6, 3, 30],
  ] as const) {
    f.box(x0, 0, z0, x1, 0.4, z1, 0xe8e2d4, 'stone', 'platform');
  }
  f.box(-11, 0.4, 3, -9.6, 0.7, 9, 0xe8e2d4, 'plaster', 'platform');
  for (let i = 0; i < 5; i++) {
    f.box(6, 0, 8 + i * 4, 8, 0.45, 9.2 + i * 4, 0xf4efe2, 'wood', 'platform');
    f.slab(5.2, 2.2, 7.6 + i * 4, 8.8, 2.3, 9.6 + i * 4, [0xe0704a, 0xf4efe2][i % 2] as number);
    f.box(6.95, 0, 8.55 + i * 4, 7.05, 2.2, 8.65 + i * 4, 0x8a8f94, 'plaster');
  }
  for (const [x, z, r] of [
    [-28, 36, 0],
    [-18, 36, 0],
    [-8, 36, 0],
  ] as const) {
    building(f.sub(x, z, r), {
      w: 6,
      d: 6,
      color: 0xe6c9a0,
      look: 'wood',
      doors: 's',
      windows: false,
      roofColor: 0xcf8a3a,
    });
  }
  for (const z of [-18, -6, 6, 18, 30]) tree(f, -30, z, 'palm');
  // The pier and its bar (forced over the sea).
  f.paint(-66, -4, -34, 4, Ground.plank, true);
  const pier = f.sub(0, 2);
  pier.box(-64, 0, -3.4, -57, 1.1, -2.6, 0x8a6c44, 'wood', 'platform');
  pier.box(-64, 0, 2.6, -57, 1.1, 3.4, 0x8a6c44, 'wood', 'platform');
  pier.slab(-65, 2.8, -4, -56, 2.95, 4, 0xcf8a3a);
  for (const [x, z] of [
    [-64.8, -3.8],
    [-56.2, -3.8],
    [-64.8, 3.8],
    [-56.2, 3.8],
  ] as const) {
    pier.box(x - 0.1, 0, z - 0.1, x + 0.1, 2.8, z + 0.1, 0x6b5a48, 'wood');
  }
  pier.loot(-60, 0, 0);
  for (const x of [-38, -50, -60]) pier.node(x, 0, 0);
  for (const [x, z] of [
    [-10, -12],
    [10, -12],
    [10, 2],
    [12, 18],
    [12, 34],
    [-12, 34 - 1],
    [-26, 0],
    [-10, 0],
  ] as const) {
    f.node(x, z, 0);
  }
  lamp(f, 4, -14);
  lamp(f, -24, -14);
}

/** A sandstone house: flat roof to fight on, a cloth awning. */
function sandHouse(f: Frame, w: number, d: number, floors: number, cloth: number): void {
  building(f, {
    w,
    d,
    floors,
    color: 0xd9bb8a,
    look: 'plaster',
    doors: 's',
    roofColor: 0xc9a878,
    parapet: true,
    roofAccess: floors === 2,
    balcony: 'n',
  });
  f.slab(1, 2.6, -2.2, w - 1, 2.7, 0, cloth);
}

/** Dune Bazaar: tight alleys of flat-roofed houses, an oasis, the Sandspire pyramid. */
export function bazaar(kit: Kit): void {
  const f = kit.frame(-166, 168);
  f.paint(-40, -34, 40, 34, Ground.sand);
  f.reserve(-42, -36, 52, 36);
  kit.place('bazaar', 'Dune Bazaar', -166, 168, 50);
  const cloths = [0xb5483a, 0x3f6f9a, 0xc9a23a, 0x7a4a8a, 0x4f8a5a];
  let i = 0;
  for (const north of [true, false]) {
    let x = -38;
    while (x < 26) {
      const w = 8 + Math.floor(kit.rng.next() * 4);
      const d = 8 + Math.floor(kit.rng.next() * 3);
      // Both rows face the market street between them.
      const at = north ? f.sub(x + w, -8, 2) : f.sub(x, 12);
      sandHouse(at, w, d, kit.rng.next() < 0.5 ? 2 : 1, cloths[i++ % cloths.length] as number);
      x += w + 3.5;
    }
  }
  // The market street between the two rows.
  for (let x = -34; x < 34; x += 11) {
    crates(f, x, 2 + (x % 2), 2);
    f.slab(x + 3, 2.5, -3, x + 7, 2.6, 0, cloths[i++ % cloths.length] as number);
    f.box(x + 3.1, 0, -2.9, x + 3.25, 2.5, -2.75, 0x6b5a48, 'wood');
    f.box(x + 6.75, 0, -0.25, x + 6.9, 2.5, -0.1, 0x6b5a48, 'wood');
  }
  for (const x of [-34, -18, -2, 14, 30]) {
    f.node(x, 6, 0);
    f.node(x, -6, 0);
  }
  tower(f.sub(42, -4), 7, 3, 0xcfae7a, 'plaster');

  // Oasis east of the houses: shallow water, palms, reeds of rock.
  const o = kit.frame(-112, 206);
  o.paint(-10, -8, 10, 8, Ground.court);
  kit.place('oasis', 'Oasis', -112, 206, 24);
  for (let a = 0; a < 9; a++) {
    const t = (a / 9) * Math.PI * 2;
    tree(o, Math.cos(t) * 15, Math.sin(t) * 12, 'palm');
  }
  rocks(o, -13, 0, 1, 0xb89a6a);
  o.loot(0, 0, 0, 1);
  o.node(0, 0, 0);

  // Sandspire: eight 1 m steps to the top (hop up), a chamber at its foot.
  const p = kit.frame(-222, 228);
  p.reserve(-26, -26, 26, 26);
  kit.place('pyramid', 'Sandspire', -222, 228, 34, 8);
  for (let k = 0; k < 8; k++) {
    const s = 23 - k * 2.5;
    p.box(-s, k, -s, s, k + 1, s, k % 2 ? SAND : SAND - 0x0c0c0a, 'plaster', 'platform');
  }
  // Egg: a golden skateboard on top (the game used to be called KICKFLIP).
  p.slab(-1.3, 8.35, -0.35, 1.3, 8.45, 0.35, 0xffd24a, 0xffc832);
  for (const x of [-0.8, 0.8]) p.slab(x - 0.12, 8.1, -0.3, x + 0.12, 8.34, 0.3, 0x3a3a3c);
  p.box(-0.5, 8, -0.5, 0.5, 8.1, 0.5, 0xb89a6a, 'plaster', 'platform');
  p.loot(0, 1.6, 8, 2);
  for (const [x, z] of [
    [0, 28],
    [28, 0],
    [0, -28],
    [-28, 0],
  ] as const) {
    p.node(x, z, 0);
  }
  // Statues guard the stair side.
  for (const x of [-8, 8]) {
    p.box(x - 1, 0, 25, x + 1, 2.2, 28, 0xcfae7a, 'plaster', 'platform');
    p.box(x - 0.7, 2.2, 26.6, x + 0.7, 3.6, 28, 0xcfae7a, 'plaster', 'platform');
  }
}

/** Ironworks: two halls, chimneys, tanks and a pipe bridge between the roofs. */
export function ironworks(kit: Kit): void {
  const f = kit.frame(186, -150);
  f.paint(-52, -44, 52, 44, Ground.concrete);
  f.reserve(-54, -46, 54, 46);
  kit.place('ironworks', 'Ironworks', 186, -150, 66);
  const hall = {
    h: 8,
    look: 'brick' as const,
    doorW: 5,
    doorH: 4.6,
    windows: false,
    roofColor: 0x5a5f5c,
  };
  building(f.sub(-44, -36), { ...hall, w: 34, d: 22, color: 0xa8644a, doors: 'sew' });
  building(f.sub(-44, 12), { ...hall, w: 34, d: 22, color: 0x9a5a44, doors: 'new' });
  // Catwalk between the hall roofs (8.3 m up), reached by a lift in the yard.
  f.box(-30, 8, -14, -27, 8.3, 12, 0x8a8f94, 'plaster', 'platform');
  f.box(-30.2, 8.3, -14, -30, 9.2, 12, 0xc9a23a, 'plaster');
  lift(f, -9.8, -17.5, 0, 8.3, -1, 0);
  f.node(-28.5, 0, 8.3);
  f.node(-18, -24, 8.3);
  f.node(-28.5, -18, 8.3);
  f.node(-28.5, 18, 8.3);
  f.node(-18, 24, 8.3);
  const off = f.node(-11.2, 20, 8.3);
  const yard = f.node(-7, 20, 0);
  f.jump(off, yard);
  f.loot(-28.5, 0, 8.3, 2);
  // Machines inside the halls: cover.
  for (const z of [-30, 18]) {
    f.box(-36, 0, z, -30, 2.4, z + 4, 0x4a5258, 'plaster', 'platform');
    f.box(-24, 0, z + 6, -16, 1.2, z + 9, 0x6a7278, 'plaster', 'platform');
    crates(f, -20, z, 3);
  }
  for (const [x, z, h] of [
    [6, -34, 28],
    [14, -34, 22],
  ] as const) {
    f.cyl(x, z, 0, h, 1.8, 0x9a5a44, 0x2a2a2a);
    f.hidden(x - 1.4, 0, z - 1.4, x + 1.4, h, z + 1.4);
    f.slab(x - 1.9, h - 2, z - 1.9, x + 1.9, h - 1.4, z + 1.9, 0xe8e2d4);
  }
  silo(f, 34, -26, 6, 8, 0xc4c8c4);
  silo(f, 34, -8, 6, 8, 0xc4c8c4);
  silo(f, 20, 30, 4, 12, 0xb5704e);
  // Pipes on trestles across the yard: a second level to run along.
  f.box(2, 4, 6, 44, 4.6, 7.6, 0xb5704e, 'plaster', 'platform');
  for (const x of [4, 16, 28, 42]) f.box(x - 0.25, 0, 6.4, x + 0.25, 4, 7.2, 0x4a5258, 'plaster');
  containers(f, 30, 16, 2, 0x3f6f9a, 12);
  containers(f, 30, 22, 1, 0xb5483a, 12);
  crates(f, 8, 20, 4);
  fence(f, -52, -44, 52, -44, 2.4, 0x8a8f94, 'plaster', 20);
  fence(f, 52, -44, 52, 44, 2.4, 0x8a8f94, 'plaster', 20);
  for (const [x, z] of [
    [0, -20],
    [0, 0],
    [0, 14],
    [22, -18],
    [22, 0],
    [22, 12],
    [44, 0],
    [44, 30],
    [-4, 36],
    [10, 38],
    [-4, -40],
  ] as const) {
    f.node(x, z, 0);
  }
}

/** A wrecked car: body and cabin. */
function wreck(f: Frame, x: number, z: number, y: number, color: number): void {
  f.box(x, y, z, x + 4.4, y + 0.9, z + 1.9, color, 'plaster', 'platform');
  f.box(
    x + 1,
    y + 0.9,
    z + 0.15,
    x + 3.1,
    y + 1.5,
    z + 1.75,
    color - 0x101010,
    'plaster',
    'platform',
  );
}

/** Rustyard: rows of stacked wrecks, a crusher, a magnet crane. */
export function scrapyard(kit: Kit): void {
  const f = kit.frame(262, -78);
  f.paint(-30, -30, 30, 30, Ground.road);
  f.reserve(-32, -32, 32, 32);
  kit.place('rustyard', 'Rustyard', 262, -78, 40);
  const paint = [0xb5483a, 0x3f6f9a, 0xc9a23a, 0x6d7d55, 0x8a8f94, 0xe8e2d4, 0x7a4a8a];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const x = -27 + col * 8;
      const z = -26 + row * 8;
      if (col === 2 && row > 0 && row < 3) continue;
      const n = 1 + Math.floor(kit.rng.next() * 3);
      for (let k = 0; k < n; k++) {
        wreck(
          f,
          x + kit.rng.spread(0.2),
          z + kit.rng.spread(0.15),
          k * 1.5,
          paint[Math.floor(kit.rng.next() * paint.length)] as number,
        );
      }
      if (kit.rng.next() < 0.4) f.loot(x + 2.2, z + 3.4, 0);
    }
  }
  // The crusher: a pit of plates you can stand in, a press above it.
  f.box(14, 0, 8, 26, 1, 9, 0x4a5258, 'plaster', 'platform');
  f.box(14, 0, 19, 26, 1, 20, 0x4a5258, 'plaster', 'platform');
  f.box(14, 3.4, 9, 26, 4.6, 19, 0xc9a23a, 'plaster', 'platform');
  for (const [x, z] of [
    [14, 9],
    [25.4, 9],
    [14, 18.4],
    [25.4, 18.4],
  ] as const) {
    f.box(x, 0, z, x + 0.6, 3.4, z + 0.6, 0x4a5258, 'plaster');
  }
  f.loot(20, 14, 0, 1);
  // The magnet crane holds a car over the yard.
  f.box(-2.5, 0, 12, -1.5, 14, 13, 0xb86a2c, 'plaster');
  f.box(-2.5, 14, 6, -1.5, 15, 28, 0xb86a2c, 'plaster', 'platform');
  f.slab(-2.1, 9, 24.9, -1.9, 14, 25.1, 0x2a2a2a);
  f.box(-3.4, 8.4, 24.2, -0.6, 9, 25.8, 0x3a3a3c, 'plaster', 'platform');
  wreck(f, -4.2, 24, 6.9, 0xb5483a);
  building(f.sub(-28, 14), {
    w: 9,
    d: 8,
    color: 0x8a8f94,
    doors: 'e',
    windows: true,
    roofColor: 0x9a5a44,
  });
  fence(f, -30, -30, 30, -30, 2.2, 0x8a6c44, 'wood', 18);
  fence(f, -30, 30, 30, 30, 2.2, 0x8a6c44, 'wood', 18);
  for (const [x, z] of [
    [-10, -29 + 7],
    [-10, -6],
    [-10, 2],
    [6, -6],
    [6, 2],
    [-10, 20],
    [6, 24],
    [22, -6],
    [22, 2],
    [-22, 2],
    [-22, -6],
  ] as const) {
    f.node(x, z + 0.5, 0);
  }
}

/** Skyfield: a runway, two hangars, a control tower and a plane you can walk on. */
export function airfield(kit: Kit): void {
  const f = kit.frame(204, 134);
  f.paint(-8, -66, 8, 66, Ground.concrete);
  f.paint(-40, -30, -8, 40, Ground.concrete);
  f.reserve(-42, -68, 12, 68);
  kit.place('skyfield', 'Skyfield', 204, 134, 70);
  for (let z = -60; z < 60; z += 12) f.slab(-0.4, 0.005, z, 0.4, 0.03, z + 6, 0xf4efe2);
  const hangar = {
    w: 24,
    d: 20,
    h: 8,
    color: 0x8f9aa2,
    look: 'plaster' as const,
    doors: 'e',
    doorW: 12,
    doorH: 6,
    windows: false,
    roofColor: 0x5a6a78,
  };
  building(f.sub(-40, -28), hangar);
  building(f.sub(-40, 6), hangar);
  tower(f.sub(-22, 44), 7, 4, 0xe3e6e8, 'plaster');
  f.slab(-22.4, 13.8, 43.6, -14.6, 14, 51.4, 0x3f6f9a);
  // The plane on the apron: fuselage, a wing to run along, a tail.
  f.box(-3.2, 1.2, -44, -0.2, 4, -26, 0xe8e2d4, 'plaster', 'platform');
  f.box(-12.5, 2, -38, 9.5, 2.5, -33.5, 0xdcd6c8, 'plaster', 'platform');
  f.box(-2, 4, -28.6, -1.4, 7, -26, 0xb5483a, 'plaster');
  f.box(-5.2, 3.4, -28, 1.8, 3.7, -26.2, 0xdcd6c8, 'plaster', 'platform');
  f.box(-2, 0, -41, -1.4, 1.2, -40.4, 0x3a3a3c, 'plaster');
  f.box(-8, 0, -36, -7.4, 2, -35.4, 0x3a3a3c, 'plaster');
  f.box(5.6, 0, -36, 6.2, 2, -35.4, 0x3a3a3c, 'plaster');
  f.slab(-2.6, 2.6, -44.06, -0.8, 3.4, -44, 0x2a3440);
  f.loot(-1.7, -35, 4, 2);
  // Inside a hangar: a small plane's worth of crates and a tug.
  crates(f, -34, -22, 4);
  crates(f, -30, 16, 3);
  f.box(-30, 0, -14, -27, 1.3, -12, 0xc9a23a, 'plaster', 'platform');
  containers(f, -6, 50, 1, 0x4f8a5a, 6);
  // A windsock.
  f.box(6.9, 0, 59.9, 7.1, 6, 60.1, 0xe8e2d4, 'plaster');
  f.slab(7.1, 5.3, 59.8, 9.4, 5.9, 60.2, 0xe0704a);
  for (const z of [-60, -44, -20, -4, 12, 28, 44, 60]) f.node(4, z, 0);
  for (const [x, z] of [
    [-12, -18],
    [-12, 0],
    [-12, 16],
    [-12, 36],
  ] as const) {
    f.node(x, z, 0);
  }
}

/** Timber Roost: platforms in giant trees, plank bridges between them, a cabin in the air. */
export function treehouses(kit: Kit): void {
  const f = kit.frame(-150, 56);
  f.reserve(-34, -30, 34, 30);
  kit.place('roost', 'Timber Roost', -150, 56, 44, 6);
  const trunks: [number, number][] = [
    [-22, -14],
    [0, -18],
    [22, -12],
    [-20, 14],
    [2, 16],
    [22, 14],
  ];
  const Y = 6;
  const WOOD = 0x8a6c44;
  trunks.forEach(([x, z], i) => {
    f.box(x - 1, 0, z - 1, x + 1, 13, z + 1, 0x5d4633, 'wood');
    f.box(x - 3.5, Y - 0.3, z - 3.5, x + 3.5, Y, z + 3.5, WOOD, 'wood', 'platform');
    f.lump(x - 6, 11, z - 6, x + 6, 19, z + 6, i % 2 ? 0x4f8a3c : 0x437a36);
    f.hidden(x - 3, 13, z - 3, x + 3, 17, z + 3);
    for (const [dx, dz] of [
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ] as const) {
      f.node(x + dx * 2.2, z + dz * 2.2, Y);
    }
    if (i % 2 === 0) f.loot(x - 2.2, z + 2.2, Y);
  });
  // Bridges: 1.6 m wide planks, no rails.
  const bridge = (a: number, b: number): void => {
    const [ax, az] = trunks[a] as [number, number];
    const [bx, bz] = trunks[b] as [number, number];
    if (Math.abs(bx - ax) > Math.abs(bz - az)) {
      const z = (az + bz) / 2;
      f.box(
        Math.min(ax, bx) + 3.5,
        Y - 0.3,
        z - 0.8,
        Math.max(ax, bx) - 3.5,
        Y,
        z + 0.8,
        WOOD,
        'wood',
        'platform',
      );
      f.node(Math.min(ax, bx) + 2.5, z, Y);
      f.node(Math.max(ax, bx) - 2.5, z, Y);
    } else {
      const x = (ax + bx) / 2;
      f.box(
        x - 0.8,
        Y - 0.3,
        Math.min(az, bz) + 3.5,
        x + 0.8,
        Y,
        Math.max(az, bz) - 3.5,
        WOOD,
        'wood',
        'platform',
      );
      f.node(x, Math.min(az, bz) + 2.5, Y);
      f.node(x, Math.max(az, bz) - 2.5, Y);
    }
  };
  bridge(0, 1);
  bridge(1, 2);
  bridge(3, 4);
  bridge(4, 5);
  bridge(0, 3);
  bridge(2, 5);
  // A cabin on the middle north platform, a crow's nest above the south one.
  f.box(-3.5, Y, -21.5, 3.5, Y + 2.6, -21.2, WOOD, 'wood');
  f.box(-3.5, Y, -21.2, -3.2, Y + 2.6, -16, WOOD, 'wood');
  f.box(3.2, Y, -21.2, 3.5, Y + 2.6, -16, WOOD, 'wood');
  f.box(-3.7, Y + 2.6, -21.7, 3.7, Y + 2.8, -14.8, 0x6d4a34, 'wood', 'platform');
  f.box(-0.5, 11, 13.5, 4.5, 11.3, 18.5, WOOD, 'wood', 'platform');
  f.loot(3.6, 17.6, 11.3, 2);
  // Up: a lift onto the south-west platform. Down: step off the east side.
  lift(f, -22, 17.5, 0, Y, 0, -1);
  const off = f.node(24.6, 14, Y);
  const down = f.node(29, 14, 0);
  f.jump(off, down);
  for (const [x, z] of [
    [-10, 0],
    [10, 0],
    [0, 28],
    [-30, 0],
    [30, 0],
    [0, -28],
  ] as const) {
    f.node(x, z, 0);
  }
  crates(f, 8, 2, 2);
}

/** Ember Chapel: a chapel with a bell tower among autumn trees, a graveyard. */
export function chapel(kit: Kit): void {
  const f = kit.frame(150, 236);
  f.reserve(-24, -22, 26, 24);
  kit.place('chapel', 'Ember Chapel', 150, 236, 32);
  building(f.sub(-8, -16), {
    w: 12,
    d: 20,
    h: 6,
    color: 0xcfc6b4,
    look: 'stone',
    doors: 'n',
    roof: 'gable',
    roofColor: 0x4a4a52,
    doorW: 2.4,
    doorH: 3.4,
  });
  tower(f.sub(6, -14), 7, 4, 0xcfc6b4, 'plaster');
  f.slab(8.6, 14.8, -11.4, 10.4, 16.2, -9.6, 0xc9a23a, 0xffd88a);
  // Pews and an altar inside.
  for (let z = -8; z < 0; z += 2.2) {
    f.box(-6.6, 0, z, -3.4, 0.6, z + 0.6, 0x6b5a48, 'wood', 'platform');
    f.box(-0.6, 0, z, 2.6, 0.6, z + 0.6, 0x6b5a48, 'wood', 'platform');
  }
  f.box(-3.4, 0, -14.6, -0.6, 1.1, -13.6, 0xe8e2d4, 'stone', 'platform');
  f.loot(-2, -12.6, 0, 2);
  // Graves in rows; one is open (egg: the name on it is the old game's).
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const x = -20 + i * 4;
      const z = 8 + j * 5;
      f.box(x, 0, z, x + 1.2, 1.1 + ((i + j) % 3) * 0.2, z + 0.35, 0x8f8f8a, 'plaster', 'platform');
    }
  }
  f.slab(-4.3, 0.005, 8.6, -3.1, 0.03, 11, 0x2a2420);
  f.box(-4.3, 0, 8, -3.1, 1.5, 8.35, 0x8f8f8a, 'plaster', 'platform');
  f.slab(-4.1, 0.9, 8.36, -3.3, 1.3, 8.4, 0xffb347, 0xffb347);
  fence(f, -24, 24, 26, 24, 1.2, 0x7d7f7c, 'brick', 12);
  fence(f, -24, 4, -24, 24, 1.2, 0x7d7f7c, 'brick', 12);
  lamp(f, 2, 6);
  for (const [x, z] of [
    [-2, 8 - 2],
    [10, 8],
    [-14, 5.5],
    [-10, 20],
    [18, 16],
  ] as const) {
    f.node(x, z, 0);
  }
}

/**
 * Last Light: the lighthouse on the south cape with a lift to its gallery, and above it
 * the Sky Throne (egg): three floating slabs, recoil jumps only, a crown at the top.
 */
export function lighthouse(kit: Kit): void {
  const f = kit.frame(0, 276);
  f.paint(-12, -12, 12, 12, Ground.rock);
  f.reserve(-14, -18, 14, 14);
  kit.place('lighthouse', 'Last Light', 0, 276, 26);
  f.cyl(0, 0, 0, 20, 3.4, 0xf0ece2, 0xb5483a);
  for (const y of [4, 10, 16]) f.cyl(0, 0, y, y + 2, 3.45, 0xb5483a);
  f.hidden(-2.4, 0, -2.4, 2.4, 20, 2.4);
  f.hidden(-3.3, 0, -1, 3.3, 20, 1);
  f.hidden(-1, 0, -3.3, 1, 20, 3.3);
  f.box(-5, 20, -5, 5, 20.4, 5, 0x3f4448, 'plaster', 'platform');
  f.cyl(0, 0, 20.4, 23.4, 1.6, 0xfff0c0, 0xb5483a);
  f.slab(-1.5, 21, -1.5, 1.5, 22.8, 1.5, 0xfff6d8, 0xfff0b0);
  f.hidden(-1.2, 20.4, -1.2, 1.2, 23.4, 1.2);
  lift(f, 0, -5, 0, 20.4, 0, 1);
  f.node(3.6, 0, 20.4);
  f.node(-3.6, 0, 20.4);
  const off = f.node(0, 3.9, 20.4);
  const down = f.node(0, 9, 0);
  f.jump(off, down);
  f.loot(3.6, 3.6, 20.4, 2);
  f.box(8, 26, -3, 11.5, 26.4, 0.5, 0xdcd6c8, 'stone', 'platform');
  f.box(14, 31.5, 4, 17, 31.9, 7, 0xdcd6c8, 'stone', 'platform');
  f.box(7, 37, 9, 11, 37.4, 13, 0xdcd6c8, 'stone', 'platform');
  f.box(8.2, 37.4, 11.4, 9.8, 38.6, 12.6, 0xc9a23a, 'plaster', 'platform');
  f.slab(8.4, 38.6, 11.6, 9.6, 39, 12.4, 0xffd24a, 0xffc832);
  f.loot(9, 10, 37.4, 2);
  f.node(0, -14, 0);
  f.node(9, 0, 0);
  f.node(-9, 0, 0);
  building(f.sub(-12, -16, 0), {
    w: 7,
    d: 6,
    color: 0xf0ece2,
    doors: 'e',
    roofColor: 0xb5483a,
    roof: 'gable',
  });
}

/** Mirror Lake: a pier, stepping stones to the islet, a boat house, and a very big duck. */
export function lake(kit: Kit): void {
  const f = kit.frame(LAKE.x, LAKE.z);
  kit.place('lake', 'Mirror Lake', LAKE.x, LAKE.z, 56);
  // The islet in the middle and stepping stones from the east shore (running jumps).
  f.box(-5, -1.6, -5, 5, 0, 5, 0x6c9a48, 'grass', 'floor');
  tree(f, -2, -2, 'birch');
  f.box(1, 0, 1, 2.6, 1, 2.6, 0x9a7a4e, 'wood', 'platform');
  f.loot(2.6, -1.4, 0);
  f.loot(-1, 3, 0, 1);
  for (let i = 0; i < 14; i++) {
    const x = 9 + i * 4.2;
    const z = (i % 2) * 1.6 - 0.8;
    if (kit.cellAt(f.wx(x + 1.1, z), f.wz(x, z + 1.1)) !== Ground.water) break;
    if (kit.cellAt(f.wx(x + 1.1, z), f.wz(x, z - 1.1)) !== Ground.water) break;
    f.box(x - 1, -1.6, z - 1, x + 1, 0, z + 1, 0x8f8c84, 'plaster', 'platform');
  }
  // Egg: the duck. Stand on its back.
  const DUCK = 0xf2cc3a;
  f.lump(-30, -1.2, -16, -20, 4.4, -6, DUCK);
  f.lump(-24.5, 2.6, -13.5, -19.5, 7.4, -8.5, DUCK);
  f.slab(-19.6, 4.3, -11.9, -17.6, 5, -10.1, 0xe07a2c);
  f.slab(-20.6, 5.4, -12.6, -20.3, 5.9, -12.2, 0x1c1c1e);
  f.slab(-20.6, 5.4, -9.8, -20.3, 5.9, -9.4, 0x1c1c1e);
  f.hidden(-28.5, -1.6, -14.5, -21.5, 3.6, -7.5);
  f.hidden(-23.6, 3.6, -12.6, -20.4, 6.8, -9.4);
  f.loot(-25, -11, 3.6, 2);
  // A pier from the north shore and the boat house beside it.
  const n = kit.frame(LAKE.x + 4, LAKE.z - LAKE.rz - 6);
  n.paint(-4, 0, 4, 26, Ground.plank, true);
  n.node(0, 6, 0);
  n.node(0, 20, 0);
  n.box(-3.2, -1.6, 17, -1.8, 0.5, 23, 0x9a4a3a, 'wood', 'platform');
  building(n.sub(-19, -5), {
    w: 9,
    d: 8,
    color: 0x7a5c3c,
    look: 'wood',
    doors: 'e',
    roof: 'gable',
    roofColor: 0x4f6a86,
  });
  n.loot(0, 23, 0);
}

/**
 * Small things between the places (eggs and waypoints for the eye): a crashed saucer, a
 * door that leads nowhere, watchtowers along the roads, sheds, a campsite.
 */
export function oddities(kit: Kit): void {
  // The saucer in the dunes: scorched sand, a tilted disc to climb, lights still on.
  const u = kit.frame(-252, 148);
  u.paint(-10, -10, 10, 10, Ground.rock);
  u.reserve(-12, -12, 12, 12);
  kit.place('saucer', 'Crash Site', -252, 148, 18);
  u.cyl(0, 0, 1.4, 2.6, 7.5, 0x9aa4ac, 0xb8c2c8);
  u.cyl(0, 0, 0.6, 1.4, 4, 0x6a7278);
  u.lump(-3, 2.2, -3, 3, 5, 3, 0x7fd8e8);
  u.hidden(-5.4, 1.4, -5.4, 5.4, 2.6, 5.4);
  u.hidden(-7.4, 1.4, -2.2, 7.4, 2.6, 2.2);
  u.hidden(-2.2, 1.4, -7.4, 2.2, 2.6, 7.4);
  u.hidden(-2.8, 0, -2.8, 2.8, 1.4, 2.8);
  u.hidden(-1.8, 2.6, -1.8, 1.8, 4.6, 1.8);
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2;
    const x = Math.cos(t) * 6.6;
    const z = Math.sin(t) * 6.6;
    u.slab(x - 0.3, 1.25, z - 0.3, x + 0.3, 1.4, z + 0.3, 0x8fffd0, 0x7fffc8);
  }
  rocks(u, 10, 4, 1.1, 0x4a4038);
  rocks(u, -9, -6, 0.9, 0x4a4038);
  u.loot(0, 9.5, 0);
  u.loot(0, 3.6, 2.6, 2);
  u.node(0, 11, 0);

  // A door in the woods: a frame, a door ajar, nothing behind it. Walk through anyway.
  const d = kit.frame(-204, 62);
  d.reserve(-4, -4, 4, 4);
  d.box(-1.1, 0, -0.15, -0.8, 2.6, 0.15, 0xe8e2d4, 'wood');
  d.box(0.8, 0, -0.15, 1.1, 2.6, 0.15, 0xe8e2d4, 'wood');
  d.box(-1.1, 2.6, -0.15, 1.1, 2.9, 0.15, 0xe8e2d4, 'wood');
  d.box(0.72, 0, 0.15, 0.8, 2.5, 1.6, 0xb5483a, 'wood');
  d.slab(-0.8, 0.005, -0.6, 0.8, 0.03, 0.6, 0x9a4a3a);
  d.loot(0, 1.4, 0, 2);
  d.node(0, 2.4, 0);
  d.node(0, -2.4, 0);

  // Watchtowers where roads meet.
  for (const [x, z] of [
    [86, 96],
    [-62, -22],
    [118, -118],
    [-128, -52],
    [64, -204],
    [-66, 214],
    [228, 38],
  ] as const) {
    if (!kit.free(x + 3.5, z + 3.5, 6)) continue;
    tower(kit.frame(x, z), 7, 3, 0xb89a7a, 'wood');
  }

  // Sheds and camps on free ground: a reason to cross the open land.
  const sheds = [0x8a6c44, 0x9a4a3a, 0x7a8a6a, 0xa8a49a];
  let made = 0;
  for (let tries = 0; tries < 400 && made < 22; tries++) {
    const x = -300 + kit.rng.next() * 600;
    const z = -300 + kit.rng.next() * 600;
    const s = kit.cellAt(x, z);
    if (s === Ground.water || s === Ground.road || s === Ground.sand || !kit.free(x, z, 13))
      continue;
    if (kit.cellAt(x - 12, z - 12) === Ground.water || kit.cellAt(x + 12, z + 12) === Ground.water)
      continue;
    const g = kit.frame(x, z, Math.floor(kit.rng.next() * 4));
    if (made % 3 === 2) {
      // A campsite: two tents (cloth over a pole), a fire, crates.
      for (const tx of [-5, 3]) {
        g.gable(
          tx,
          0,
          -2,
          tx + 3,
          1.9,
          2,
          'z',
          [0xb5483a, 0x3f6f9a, 0xc9a23a][made % 3] as number,
          0x2a2a2a,
        );
        g.hidden(tx + 0.9, 0, -1.8, tx + 2.1, 1.3, 1.8);
      }
      g.slab(-0.4, 0.01, 3.6, 0.4, 0.4, 4.4, 0xff9a3c, 0xff8a2c);
      crates(g, -1, -5, 2);
      g.loot(0, 1.5, 0);
      g.node(0, 0, 0);
    } else {
      building(g.sub(-4, -3.5), {
        w: 8,
        d: 7,
        color: sheds[made % sheds.length] as number,
        look: 'wood',
        doors: 's',
        roof: made % 2 ? 'gable' : 'flat',
        roofColor: 0x5a5f5c,
      });
      crates(g, 5.5, -2, 2);
    }
    g.reserve(-10, -10, 10, 10);
    made++;
  }
}
