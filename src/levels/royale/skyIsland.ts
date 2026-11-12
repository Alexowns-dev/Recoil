import type { BoxLook } from '../../sim/types';
import type { Kit } from './kit';

/** The sky island (v4 M34): a floating plaza high over the town, the start of every match. */
export const SKY = { x: 0, y: 220, z: 20, half: 16 };

/**
 * Skyhaven (v4 M37 playtest: "make the top platform cooler, more unusual"): an eight-sided
 * floating island. A paved plaza with a beacon in the middle, a ring of meadow with shrubs,
 * eight wooden diving boards out over the edge with gold lights, two waterfalls pouring off
 * into the haze, roots and rock steps tapering underneath, a few small rocks drifting
 * beside it. Nothing up here casts a shadow onto the island below.
 */
export function skyIsland(kit: Kit): void {
  const { x, y, z, half: h } = SKY;
  const f = kit.frame(x, z);
  const box = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y0: number,
    y1: number,
    color: number,
    look: BoxLook = 'stone',
  ): void => {
    kit.boxes.push({
      min: { x: x + x0, y: y0, z: z + z0 },
      max: { x: x + x1, y: y1, z: z + z1 },
      material: 'platform',
      color,
      topColor: color,
      look,
      noShadow: true,
    });
  };
  const PAVING = 0xd8cbb0;
  const GRASS = 0x7ba552;
  const EARTH = 0x8a6c4a;
  const ROCK = 0x8a8676;
  // An octagon from a square and four short arms; meadow round a paved plaza.
  const arm = h * 0.42;
  // The main band split in three: meadow, the paved plaza flush with it, meadow.
  box(-h, -h + arm, -9, h - arm, y - 1.4, y, GRASS, 'grass');
  box(-9, -h + arm, 9, h - arm, y - 1.4, y, PAVING, 'stone');
  box(9, -h + arm, h, h - arm, y - 1.4, y, GRASS, 'grass');
  box(-h + arm, -h, h - arm, -h + arm, y - 1.4, y, GRASS, 'grass');
  box(-h + arm, h - arm, h - arm, h, y - 1.4, y, GRASS, 'grass');
  // Earth sides under the turf, a little inset, then rock stepping inward.
  box(-h + 0.6, -h + arm + 0.6, h - 0.6, h - arm - 0.6, y - 4, y - 1.4, EARTH, 'dirt');
  box(-h + arm + 0.6, -h + 0.6, h - arm - 0.6, h - 0.6, y - 4, y - 1.4, EARTH, 'dirt');
  f.lump(-h + 2, y - 16, -h + 2, h - 2, y - 3, h - 2, ROCK);
  f.lump(-h * 0.6, y - 30, -h * 0.6, h * 0.6, y - 12, h * 0.6, ROCK - 0x0a0a08);
  f.lump(-h * 0.3, y - 42, -h * 0.3, h * 0.3, y - 26, h * 0.3, ROCK - 0x141410);
  // Roots hanging out of the earth.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const r = h * (0.55 + (0.25 * ((i * 7) % 3)) / 2);
    const len = 6 + ((i * 5) % 7);
    f.cyl(Math.cos(a) * r, Math.sin(a) * r, y - 4 - len, y - 3, 0.18, 0x5d4633);
  }
  // The beacon: a stone column, a cyan core, gold rings, banners in the game's colors.
  box(-1.4, -1.4, 1.4, 1.4, y, y + 1.2, 0xb8b0a0, 'brick');
  box(-0.9, -0.9, 0.9, 0.9, y + 1.2, y + 7, 0xd8d0be, 'plaster');
  f.slab(-0.55, y + 7, -0.55, 0.55, y + 9.4, 0.55, 0x6fe0ff, 1.4);
  for (const ry of [y + 3, y + 6.6, y + 9.6])
    f.slab(-1.15, ry, -1.15, 1.15, ry + 0.25, 1.15, 0xe0b040, 1.1);
  const banners = [0xd8423f, 0x3f7fd8, 0xffc94a, 0x4caf50];
  (
    [
      [0, -0.92],
      [0.92, 0],
      [0, 0.92],
      [-0.92, 0],
    ] as const
  ).forEach(([bx, bz], i) => {
    const wide = bz === 0;
    f.slab(
      bx - (wide ? 0.02 : 0.45),
      y + 3.4,
      bz - (wide ? 0.45 : 0.02),
      bx + (wide ? 0.02 : 0.45),
      y + 6.2,
      bz + (wide ? 0.45 : 0.02),
      banners[i] as number,
    );
  });
  // Benches and shrubs round the plaza: something to stand behind while waiting.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = Math.cos(a) * 12.6;
    const bz = Math.sin(a) * 12.6;
    f.lump(bx - 1.1, y, bz - 1.1, bx + 1.1, y + 1.5, bz + 1.1, i % 2 ? 0x4f8a3c : 0x5c9645);
  }
  // Eight diving boards out over the edge, each with a gold light at its tip.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // From the meadow edge outward: a board lying on the turf flickered (two faces in one plane).
    const r0 = h;
    const r1 = h + 5;
    const w = 0.9;
    // Boards on the four sides; on the diagonals a deck filling the octagon's cut corner.
    const ax = Math.abs(c) > 0.9;
    const az = Math.abs(s) > 0.9;
    if (ax || az) {
      const [x0, x1] = ax ? [Math.min(c * r0, c * r1), Math.max(c * r0, c * r1)] : [-w, w];
      const [z0, z1] = az ? [Math.min(s * r0, s * r1), Math.max(s * r0, s * r1)] : [-w, w];
      box(x0, z0, x1, z1, y - 0.3, y, 0x8a6c44, 'wood');
      f.slab(c * r1 - 0.25, y, s * r1 - 0.25, c * r1 + 0.25, y + 0.9, s * r1 + 0.25, 0xffc94a, 1.4);
    } else {
      const sx = Math.sign(c);
      const sz = Math.sign(s);
      const inner = h - arm;
      const outer = inner + 4.6;
      box(
        Math.min(sx * inner, sx * outer),
        Math.min(sz * inner, sz * outer),
        Math.max(sx * inner, sx * outer),
        Math.max(sz * inner, sz * outer),
        y - 0.3,
        y,
        0x8a6c44,
        'wood',
      );
      const lx = sx * (outer - 0.4);
      const lz = sz * (outer - 0.4);
      f.slab(lx - 0.25, y, lz - 0.25, lx + 0.25, y + 0.9, lz + 0.25, 0xffc94a, 1.4);
    }
  }
  // Two waterfalls off the meadow's edge, fading into the haze far below.
  for (const s of [-1, 1]) {
    const wx = s * (h - arm - 1);
    f.slab(wx - 1.2, y - 70, s * h - 0.05, wx + 1.2, y - 0.2, s * h + 0.05, 0x9fd8ff, 1.15);
    f.lump(wx - 1.6, y - 1.2, s * h - 1, wx + 1.6, y + 0.4, s * h + 0.6, 0x9fd8ff);
  }
  // Small rocks drifting beside the island, each with a tuft of grass.
  for (const [rx, ry, rz, r] of [
    [-28, -6, -10, 3.2],
    [30, 4, 8, 2.4],
    [-12, -14, 30, 2.8],
    [16, -10, -30, 2],
  ] as const) {
    f.lump(rx - r, y + ry - r * 1.3, rz - r, rx + r, y + ry, rz + r, ROCK);
    f.lump(
      rx - r * 0.8,
      y + ry - 0.2,
      rz - r * 0.8,
      rx + r * 0.8,
      y + ry + 0.6,
      rz + r * 0.8,
      GRASS,
    );
  }
}
