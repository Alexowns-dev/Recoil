import type { Box } from '../../sim/types';
import { CELL, CELLS, Ground, GROUND_LOOK, HALF, type Kit } from './kit';
import { rocks, tree, type TreeKind } from './prefabs';

/** m: chunk size of the island (render only), a multiple of `CELL`. */
export const CHUNK = 128;
/** The lake west of the town. */
export const LAKE = { x: -84, z: 124, rx: 46, rz: 34 };

/** m from the middle to the coast in direction `angle`: a bumpy circle with capes and bays. */
function coast(angle: number): number {
  return (
    322 +
    26 * Math.sin(3 * angle + 1.1) +
    16 * Math.sin(5 * angle + 2.3) +
    10 * Math.sin(9 * angle + 0.7) +
    5 * Math.sin(17 * angle + 4.1)
  );
}

/** m to the coast (positive on land). */
export function inland(x: number, z: number): number {
  return coast(Math.atan2(z, x)) - Math.hypot(x, z);
}

function inLake(x: number, z: number): boolean {
  const dx = (x - LAKE.x) / LAKE.rx;
  const dz = (z - LAKE.z) / LAKE.rz;
  return dx * dx + dz * dz < 1;
}

/** Wavy borders: the biomes do not meet along straight lines. */
function biome(x: number, z: number): number {
  const wx = x + 34 * Math.sin(z / 61 + 0.4);
  const wz = z + 34 * Math.sin(x / 57 + 1.9);
  if (wz < -168) return Ground.snow;
  if (wx < -92 && wz > 104) return Ground.dune;
  if (wx > 96 && wz > 112) return Ground.autumn;
  return Math.sin(x / 23) * Math.cos(z / 19) > 0.25 ? Ground.meadow2 : Ground.meadow;
}

/** Woods: 0 open land .. 1 thick forest. */
function woods(x: number, z: number): number {
  const n =
    Math.sin(x / 53 + 1) * Math.cos(z / 47 + 2) +
    0.55 * Math.sin((x + z) / 31) +
    0.35 * Math.cos((x - z) / 23 + 0.6);
  return n > 0.25 ? 1 : n > -0.1 ? 0.4 : 0.1;
}

/** The island's shape and biomes, before anything is built. */
export function paintBase(kit: Kit): void {
  for (let cz = 0; cz < CELLS; cz++) {
    for (let cx = 0; cx < CELLS; cx++) {
      const x = -HALF + (cx + 0.5) * CELL;
      const z = -HALF + (cz + 0.5) * CELL;
      const d = inland(x, z);
      let s: number = Ground.water;
      if (d > 0 && !inLake(x, z)) {
        s = biome(x, z);
        if (d < 22 && s !== Ground.snow) s = Ground.sand;
        if (d < 22 && s === Ground.snow) s = Ground.rock;
      }
      kit.ground[cz * CELLS + cx] = s;
    }
  }
}

const NATURAL: readonly number[] = [
  Ground.meadow,
  Ground.meadow2,
  Ground.sand,
  Ground.snow,
  Ground.autumn,
  Ground.dune,
  Ground.rock,
];

/** A road along the points: one cell wide, only over natural ground (places keep theirs). */
export function road(kit: Kit, points: readonly (readonly [number, number])[]): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i] as readonly [number, number];
    const [bx, bz] = points[i + 1] as readonly [number, number];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let s = 0; s <= steps; s++) {
      const x = ax + ((bx - ax) * s) / steps;
      const z = az + ((bz - az) * s) / steps;
      const cx = Math.floor((x + HALF) / CELL);
      const cz = Math.floor((z + HALF) / CELL);
      if (cx < 0 || cz < 0 || cx >= CELLS || cz >= CELLS) continue;
      const k = cz * CELLS + cx;
      if (NATURAL.includes(kit.ground[k] as number)) kit.ground[k] = Ground.road;
      kit.reserve(
        -HALF + cx * CELL,
        -HALF + cz * CELL,
        -HALF + (cx + 1) * CELL,
        -HALF + (cz + 1) * CELL,
      );
    }
  }
}

/** Trees and boulders over the natural ground, thicker in the woods. */
export function scatter(kit: Kit): void {
  const f = kit.frame(0, 0);
  const r = kit.rng;
  const STEP = 6;
  // Soft: a landmark may take a tree or boulder out again (see Kit.unscatter).
  kit.softly = true;
  for (let z = -HALF + 4; z < HALF; z += STEP) {
    for (let x = -HALF + 4; x < HALF; x += STEP) {
      const px = x + r.spread(1.6);
      const pz = z + r.spread(1.6);
      const roll = r.next();
      const pick = r.next();
      const s = kit.cellAt(px, pz);
      if (!NATURAL.includes(s) || inland(px, pz) < 3) continue;
      if (!kit.free(px, pz, 1.6)) continue;
      const w = woods(px, pz);
      let kind: TreeKind | null = null;
      let rock = 0.012;
      if (s === Ground.snow) {
        if (roll < 0.1 + 0.4 * w) kind = pick < 0.85 ? 'snowpine' : 'dead';
        rock = 0.03;
      } else if (s === Ground.autumn) {
        if (roll < 0.16 + 0.42 * w) kind = pick < 0.7 ? 'autumn' : pick < 0.9 ? 'birch' : 'dead';
      } else if (s === Ground.dune) {
        if (roll < 0.018) kind = pick < 0.6 ? 'palm' : 'dead';
        rock = 0.035;
      } else if (s === Ground.sand) {
        if (roll < 0.035) kind = 'palm';
        rock = 0.02;
      } else if (s === Ground.rock) {
        rock = 0.09;
      } else if (roll < 0.03 + 0.5 * w * w) {
        kind = pick < 0.55 ? 'oak' : pick < 0.8 ? 'birch' : 'pine';
      }
      const b0 = kit.boxes.length;
      const s0 = kit.scenery.length;
      if (kind) {
        tree(f, px, pz, kind);
        kit.reserve(px - 1, pz - 1, px + 1, pz + 1);
      } else if (r.next() < rock && kit.free(px, pz, 4)) {
        const tint =
          s === Ground.dune || s === Ground.sand
            ? 0xb89a6a
            : s === Ground.snow
              ? 0xa9b0b4
              : 0x8f8c84;
        rocks(f, px, pz, 0.8 + r.next() * 0.9, tint);
        kit.reserve(px - 4, pz - 4, px + 4, pz + 4);
      }
      if (kit.boxes.length > b0 || kit.scenery.length > s0) {
        kit.scattered.push({
          x: px,
          z: pz,
          boxes: [b0, kit.boxes.length],
          scenery: [s0, kit.scenery.length],
        });
      }
    }
  }
  kit.softly = false;
}

/** The ground as boxes: per chunk and row, runs of cells with the same surface. */
export function groundBoxes(kit: Kit, out: Box[] = kit.boxes): void {
  const per = CHUNK / CELL;
  for (let cz = 0; cz < CELLS; cz++) {
    let run = -1;
    for (let cx = 0; cx <= CELLS; cx++) {
      const s = cx < CELLS ? (kit.ground[cz * CELLS + cx] as number) : -1;
      const prev = run >= 0 ? (kit.ground[cz * CELLS + run] as number) : -1;
      if (run >= 0 && (s !== prev || cx % per === 0)) {
        if (prev !== Ground.water) {
          const look = GROUND_LOOK[prev] as (typeof GROUND_LOOK)[number];
          out.push({
            min: { x: -HALF + run * CELL, y: -1.6, z: -HALF + cz * CELL },
            max: { x: -HALF + cx * CELL, y: 0, z: -HALF + (cz + 1) * CELL },
            material: 'floor',
            color: look.color,
            topColor: look.color,
            look: look.look,
          });
        }
        run = -1;
      }
      if (run < 0 && cx < CELLS) run = cx;
    }
  }
}
