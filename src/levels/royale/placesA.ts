import { duel1 } from '../duel1';
import { Ground, type Frame, type Kit } from './kit';
import { building, containers, crates, fence, lamp, lift, tower } from './prefabs';
import { barrels, bench, bin, car, planter } from './furniture';

const PLASTER = [0xd9cfb8, 0xe3d6bd, 0xcfc0a2, 0xe6ddcc, 0xc9b79a, 0xd4c2b0] as const;
const ROOFS = [0x9a4a3a, 0x4f6a86, 0x5a5f5c, 0x8a5a3c, 0x6d7d55] as const;
const CONTAINER = [0xb5483a, 0x3f6f9a, 0x4f8a5a, 0xc9a23a, 0x8a8f94, 0xb86a2c] as const;

function pick<T>(kit: Kit, list: readonly T[]): T {
  return list[Math.floor(kit.rng.next() * list.length)] as T;
}

/** A market stall: four posts, a cloth roof, a counter. */
function stall(f: Frame, x: number, z: number, cloth: number): void {
  for (const [px, pz] of [
    [0, 0],
    [3, 0],
    [0, 2.2],
    [3, 2.2],
  ] as const) {
    f.box(x + px - 0.08, 0, z + pz - 0.08, x + px + 0.08, 2.4, z + pz + 0.08, 0x6b5a48, 'wood');
  }
  f.slab(x - 0.3, 2.4, z - 0.3, x + 3.3, 2.55, z + 2.5, cloth);
  f.box(x + 0.2, 0, z + 0.4, x + 2.8, 0.95, z + 1.1, 0x9a7a4e, 'wood', 'platform');
}

/** The statue in the fountain: the game's robot, four storeys tall. */
function robotStatue(f: Frame): void {
  const BODY = 0xb9c0c4;
  const DARK = 0x4a5258;
  // Fountain rim and water.
  for (const [x0, z0, x1, z1] of [
    [-6, -6, 6, -5.2],
    [-6, 5.2, 6, 6],
    [-6, -5.2, -5.2, 5.2],
    [5.2, -5.2, 6, 5.2],
  ] as const) {
    f.box(x0, 0, z0, x1, 0.7, z1, 0xb1aa97, 'stone', 'platform');
  }
  f.slab(-5.2, 0.02, -5.2, 5.2, 0.4, 5.2, 0x4d9aa8);
  f.box(-2.2, 0, -2.2, 2.2, 1.4, 2.2, 0xa59d8a, 'stone', 'platform');
  for (const s of [-1, 1]) {
    f.box(s * 1.1 - 0.55, 1.4, -0.6, s * 1.1 + 0.55, 5.2, 0.6, DARK, 'plaster');
    f.box(s * 2.5 - 0.45, 5.6, -0.5, s * 2.5 + 0.45, 9.4, 0.5, DARK, 'plaster');
  }
  f.box(-1.9, 5.2, -0.9, 1.9, 9.8, 0.9, BODY, 'plaster', 'platform');
  f.box(-1.1, 9.8, -0.8, 1.1, 11.6, 0.8, BODY, 'plaster', 'platform');
  f.slab(-0.8, 10.5, -0.86, -0.25, 10.9, -0.8, 0x7fe8ff, 1.5);
  f.slab(0.25, 10.5, -0.86, 0.8, 10.9, -0.8, 0x7fe8ff, 1.5);
  f.slab(-0.5, 7, -0.96, 0.5, 8, -0.9, 0xffb347, 1.5);
  f.loot(0, 0, 11.6, 2);
}

/** A chessboard with pieces as tall as a player (cover in the park). */
function chess(f: Frame): void {
  const S = 1.6;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const dark = (i + j) % 2 === 1;
      f.slab(i * S, 0.005, j * S, (i + 1) * S, 0.03, (j + 1) * S, dark ? 0x3a3a3c : 0xe8e2d4);
    }
  }
  const piece = (i: number, j: number, h: number, white: boolean): void => {
    const c = white ? 0xece6d8 : 0x2e2e32;
    const x = (i + 0.5) * S;
    const z = (j + 0.5) * S;
    f.box(x - 0.45, 0, z - 0.45, x + 0.45, h, z + 0.45, c, 'plaster', 'platform');
    f.box(x - 0.3, h, z - 0.3, x + 0.3, h + 0.35, z + 0.3, c, 'plaster', 'platform');
  };
  // A game in progress.
  for (const [i, j, h, w] of [
    [4, 0, 2.6, true],
    [3, 0, 2.2, true],
    [0, 0, 1.8, true],
    [1, 1, 1.2, true],
    [5, 1, 1.2, true],
    [6, 2, 1.2, true],
    [2, 3, 1.6, true],
    [4, 7, 2.6, false],
    [3, 5, 2.2, false],
    [7, 7, 1.8, false],
    [2, 6, 1.2, false],
    [6, 6, 1.2, false],
    [5, 4, 1.6, false],
    [1, 5, 1.2, false],
  ] as const) {
    piece(i, j, h, w);
  }
  f.reserve(-1, -1, 8 * S + 1, 8 * S + 1);
}

/** Brightwater: a plaza with the robot fountain, two rings of houses, a clock tower. */
export function town(kit: Kit): void {
  const f = kit.frame(0, 20);
  f.paint(-76, -76, 76, 76, Ground.paving);
  f.reserve(-34, -34, 34, 34);
  kit.place('brightwater', 'Brightwater', 0, 20, 80);
  robotStatue(f);
  for (let r = 0; r < 4; r++) {
    const side = f.sub(0, 0, r);
    // Inner row: fronts on the plaza.
    let x = -30;
    while (x < 22) {
      const w = 9 + Math.floor(kit.rng.next() * 4);
      const d = 8 + Math.floor(kit.rng.next() * 3);
      if (x + w > 31) break;
      building(side.sub(x, -34 - d), {
        w,
        d,
        floors: kit.rng.next() < 0.65 ? 2 : 1,
        color: pick(kit, PLASTER),
        roof: kit.rng.next() < 0.5 ? 'gable' : 'flat',
        roofColor: pick(kit, ROOFS),
        doors: 'n',
        look: kit.rng.next() < 0.25 ? 'brick' : 'plaster',
      });
      x += w + 3 + Math.floor(kit.rng.next() * 3);
    }
    // Outer row: fronts on the back street.
    x = -56;
    while (x < 46) {
      const w = 9 + Math.floor(kit.rng.next() * 5);
      const d = 8 + Math.floor(kit.rng.next() * 3);
      if (x + w > 56) break;
      const flat = kit.rng.next() < 0.5;
      building(side.sub(x, -60 - d), {
        w,
        d,
        floors: kit.rng.next() < 0.5 ? 2 : 1,
        color: pick(kit, PLASTER),
        roof: flat ? 'flat' : 'gable',
        roofColor: pick(kit, ROOFS),
        roofAccess: flat,
        parapet: flat,
        doors: 'n',
      });
      x += w + 4 + Math.floor(kit.rng.next() * 4);
    }
    lamp(side, -26, -30);
    lamp(side, 26, -30);
    // Life on the square and in the street behind (v4 M37): benches facing the fountain,
    // planters, bins, cars parked along the back street.
    bench(side, -0.9, -10.5);
    planter(side, -22, -28.5);
    planter(side, 18, -28.5, 1.8, 1.1);
    bin(side, 23, -27);
    stall(side, -12 + r * 2, -24, pick(kit, CONTAINER));
    stall(side, 6 - r, -22, pick(kit, CONTAINER));
    crates(side, 14, -27, 3);
  }
  // Cars along the back streets, once every house (and its pad) stands.
  for (let r = 0; r < 4; r++) {
    const side = f.sub(0, 0, r);
    for (let c = 0; c < 3; c++) {
      if (kit.rng.next() < 0.7) car(side, -40 + c * 26 + kit.rng.next() * 6, -52.5);
    }
  }
  tower(f.sub(18, 16), 7, 4, 0xc9b79a, 'brick');
  f.slab(20.5, 11, 15.9, 22.5, 13, 16, 0xfff0c0, 1.5);
  chess(f.sub(-28, 10));
}

/** A gantry crane: two legs, a beam high above the quay, a cab. */
function crane(f: Frame, x: number, z: number): void {
  for (const dz of [0, 14]) {
    f.box(x - 0.6, 0, z + dz - 0.6, x + 0.6, 18, z + dz + 0.6, 0xc9a23a, 'plaster');
  }
  f.box(x - 9, 18, z - 1, x + 13, 19.2, z + 15, 0xc9a23a, 'plaster', 'platform');
  // Maintenance steps up a leg: three recoil jumps to the cab, one more onto the beam.
  f.box(x + 0.6, 4.6, z - 1, x + 2.6, 5, z + 1, 0x8a8f94, 'plaster', 'platform');
  f.box(x - 2.6, 9.6, z - 1, x - 0.6, 10, z + 1, 0x8a8f94, 'plaster', 'platform');
  f.box(x + 0.6, 14.2, z - 1, x + 2.6, 14.6, z + 1, 0x8a8f94, 'plaster', 'platform');
  f.box(x + 13, 17.6, z + 4, x + 15, 18, z + 10, 0x8a8f94, 'plaster', 'platform');
  f.box(x + 6, 15.4, z + 5, x + 9, 18, z + 9, 0x3f4448, 'plaster');
  f.slab(x + 7.4, 6, z + 6.9, x + 7.6, 15.4, z + 7.1, 0x2a2a2a);
  f.box(x + 6.2, 4.6, z + 5.7, x + 8.8, 6, z + 8.3, 0x8a8f94, 'plaster', 'platform');
  f.loot(x, z + 7, 19.2, 2);
}

/** Port Halcyon: a quay of containers, two warehouses, cranes, a moored freighter. */
export function port(kit: Kit): void {
  const f = kit.frame(296, 30);
  f.paint(-56, -74, 60, 74, Ground.concrete, true);
  for (const z of [-44, 28]) f.paint(60, z - 4, 86, z + 4, Ground.plank, true);
  kit.place('port', 'Port Halcyon', 296, 30, 80);
  f.reserve(-56, -74, 86, 74);
  // Container rows with lanes between them.
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 4; col++) {
      if (kit.rng.next() < 0.18) continue;
      const x = -46 + col * 15 + (row % 2) * 3;
      const z = -66 + row * 9;
      containers(f, x, z, 1 + Math.floor(kit.rng.next() * 3), pick(kit, CONTAINER), 12);
      if (kit.rng.next() < 0.5) f.loot(x + 13, z + 1.2, 0);
    }
  }
  for (const [x, z] of [
    [-36, -18],
    [-16, -18],
    [4, -18],
    [24, -18],
  ] as const) {
    f.node(x, z, 0);
  }
  // A single container beside the lane: the first step of a recoil climb onto the stacks.
  containers(f, 16, -22, 1, 0x8a8f94, 6);
  building(f.sub(-50, -6), {
    w: 26,
    d: 16,
    h: 7,
    color: 0xa8644a,
    look: 'brick',
    doors: 'ew',
    doorW: 4.5,
    doorH: 4.4,
    windows: false,
    roofColor: 0x5a5f5c,
  });
  building(f.sub(-50, 22), {
    w: 26,
    d: 18,
    h: 7,
    color: 0x8f918d,
    look: 'plaster',
    doors: 'es',
    doorW: 4.5,
    doorH: 4.4,
    windows: false,
    roofColor: 0x4f6a86,
  });
  crates(f, -44, 0, 4);
  crates(f, -38, 30, 4);
  barrels(f, -26, -12, 4);
  barrels(f, -22, 18, 3);
  car(f, 10, -10);
  building(f.sub(-10, 48), {
    w: 12,
    d: 9,
    floors: 2,
    color: 0xd9cfb8,
    doors: 'n',
    roofAccess: true,
    parapet: true,
  });
  crane(f, 38, -30);
  crane(f, 38, 20);
  fence(f, -56, -74, 30, -74, 2.2, 0x8a8f94, 'plaster', 22);
  // The freighter at the south pier: a hop onto the deck, a bridge house aft.
  const HULL = 0x3a4a5a;
  const ship = f.sub(0, -1.8);
  ship.box(62, -1.6, 34, 88, 1, 48, HULL, 'plaster', 'platform', 0x8a6c44);
  ship.box(83, 1, 35, 87.5, 2, 47, HULL, 'plaster', 'platform', 0x8a6c44);
  ship.box(64, 1, 36, 72, 4.4, 46, 0xe8e2d4, 'plaster', 'platform', 0x9aa0a4);
  ship.cyl(68, 41, 4.4, 8, 1.3, 0xb5483a, 0x2a2a2a);
  containers(ship, 74, 36, 2, 0x3f6f9a, 6);
  containers(ship, 74, 43, 1, 0xc9a23a, 6);
  ship.loot(81, 41, 1, 1);
  ship.loot(68, 41, 4.4, 2);
  for (const x of [66, 76, 84]) f.node(x, -44, 0);
  for (const x of [66, 76]) f.node(x, 28, 0);
  // Egg: a wreck off the quay; only its masts and the crow's nest stand out of the sea.
  f.box(70, -1.6, -8, 70.6, 9, -7.4, 0x5d4633, 'wood');
  f.box(67.5, 5.2, -10.5, 73.1, 5.6, -4.9, 0x6b5a48, 'wood', 'platform');
  f.box(62.5, -1.6, -9, 65, 0, -6.5, 0x5d4633, 'wood', 'platform');
  f.box(78, -1.6, -4, 78.5, 8, -3.5, 0x5d4633, 'wood');
  f.slab(70.6, 7.6, -7.75, 73, 8.8, -7.65, 0x1c1c1e);
  f.loot(69, -9, 5.6, 2);
}

/** Cinder Depot: a station, two platforms and a train of box cars. */
export function depot(kit: Kit): void {
  const f = kit.frame(150, 52);
  f.paint(-30, -52, 30, 52, Ground.concrete);
  f.reserve(-30, -52, 30, 52);
  kit.place('depot', 'Cinder Depot', 150, 52, 55);
  // Rails (drawn, flat) and a train on the east track.
  for (const x of [-6.7, -5.3, 5.3, 6.7]) f.slab(x - 0.08, 0.01, -52, x + 0.08, 0.12, 52, 0x3a3a3c);
  for (let z = -50; z < 52; z += 2.4) {
    f.slab(-7.2, 0.005, z, -4.8, 0.06, z + 0.4, 0x6b5a48);
    f.slab(4.8, 0.005, z, 7.2, 0.06, z + 0.4, 0x6b5a48);
  }
  let z = -40;
  f.box(4.4, 0.5, z, 7.6, 3.6, z + 9, 0x2e3438, 'plaster', 'platform');
  f.cyl(6, z + 1.5, 3.6, 5, 0.5, 0x1c1c1e);
  z += 10.5;
  for (let i = 0; i < 5; i++) {
    const open = i === 2;
    f.box(4.5, 0.6, z, 7.5, open ? 1.2 : 3.6, z + 11, pick(kit, CONTAINER), 'plaster', 'platform');
    if (open) f.loot(6, z + 5, 1.2, 1);
    z += 12.2;
  }
  // A lone wagon on the west track, its doors open: walk through it.
  f.box(-7.5, 0.6, -20, -4.5, 1, -8, 0x8a5a3c, 'wood', 'platform');
  f.box(-7.5, 1, -20, -4.5, 3.6, -19.6, 0x8a5a3c, 'wood');
  f.box(-7.5, 1, -8.4, -4.5, 3.6, -8, 0x8a5a3c, 'wood');
  f.box(-7.5, 3.4, -20, -4.5, 3.6, -8, 0x6b5a48, 'wood', 'platform');
  // Platforms (a hop up) and the station house.
  f.box(-3.6, 0, -30, 3.6, 0.9, 30, 0xb1aa97, 'stone', 'platform');
  for (const pz of [-24, -8, 8, 24]) {
    f.box(-0.15, 0.9, pz - 0.15, 0.15, 4, pz + 0.15, 0x3f4448, 'plaster');
  }
  f.box(-3.2, 4, -28, 3.2, 4.25, 28, 0x4f6a86, 'plaster', 'platform');
  building(f.sub(-28, -10), {
    w: 14,
    d: 22,
    floors: 2,
    color: 0xb5704e,
    look: 'brick',
    doors: 'es',
    balcony: 'w',
    roof: 'gable',
    roofColor: 0x5a5f5c,
  });
  building(f.sub(14, 20), {
    w: 12,
    d: 10,
    color: 0x8f918d,
    doors: 'w',
    windows: false,
    roofColor: 0x5a5f5c,
  });
  crates(f, 16, -6, 4);
  crates(f, 18, -2, 2);
  for (const nz of [-44, -28, -12, 4, 20, 36, 48]) {
    f.node(-12, nz, 0);
    f.node(11, nz, 0);
  }
  f.node(0, -40, 0);
  f.node(0, 40, 0);
  lamp(f, -10, -34);
  lamp(f, -10, 34);
}

/**
 * The Old Plaza (egg): the game's first duel arena, rebuilt at full size inside a small
 * stadium with stands on two sides.
 */
export function stadium(kit: Kit): void {
  const f = kit.frame(96, -72);
  f.paint(-30, -30, 30, 30, Ground.paving);
  f.reserve(-30, -30, 30, 30);
  kit.place('plaza', 'The Old Plaza', 96, -72, 34);
  for (const b of duel1.boxes) {
    if (b.min.y < 0 || b.material === 'floor') continue;
    f.box(
      b.min.x,
      b.min.y,
      b.min.z,
      b.max.x,
      b.max.y,
      b.max.z,
      0xdcc7a4,
      'stone',
      b.material,
      0x86a65a,
    );
  }
  // Stands east and west: 1 m steps, hop up for the view.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const x0 = s * (19 + k * 2.4);
      const x1 = s * (19 + (k + 1) * 2.4 + (k === 3 ? 2.4 : 0));
      f.box(Math.min(x0, x1), 0, -16, Math.max(x0, x1), k + 1, 16, 0xb1aa97, 'stone', 'platform');
    }
    lift(f, s * 28.6, s * 16, 0, 4, 0, -s);
    f.node(s * 28.6, 0, 4);
    // Down again at the far end of the stand.
    const off = f.node(s * 28.6, -s * 15, 4);
    const down = f.node(s * 28.6, -s * 19, 0);
    f.jump(off, down);
    f.loot(s * 28.6, s * -8, 4, 1);
  }
  for (const [x, z] of [
    [0, 16],
    [0, -16],
    [14, 14],
    [-14, -14],
    [14, -14],
    [-14, 14],
    [0, 26],
    [0, -26],
  ] as const) {
    f.node(x, z, 0);
  }
  // Gate walls north and south.
  for (const s of [-1, 1]) {
    f.box(-31, 0, s * 28 - 0.3, -4, 4, s * 28 + 0.3, 0xcfc0a2, 'brick');
    f.box(4, 0, s * 28 - 0.3, 31, 4, s * 28 + 0.3, 0xcfc0a2, 'brick');
    f.box(-4, 3, s * 28 - 0.3, 4, 4, s * 28 + 0.3, 0xcfc0a2, 'brick');
  }
  f.loot(0, 22, 0);
}
