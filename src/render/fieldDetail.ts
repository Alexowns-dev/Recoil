import { Color } from 'three';
import { Prng } from '../sim/prng';
import type { Box, LevelDef } from '../sim/types';
import type { ColoredBox } from './levelMesh';

/** Tufts and flowers on a meadow map (few: each is a small box). */
const TUFTS = 420;

/** Is (x, z) free ground on the level's floor? */
function freeGround(boxes: readonly Box[], x: number, z: number): boolean {
  let onGrass = false;
  for (const b of boxes) {
    if (x < b.min.x - 0.2 || x > b.max.x + 0.2 || z < b.min.z - 0.2 || z > b.max.z + 0.2) continue;
    if (b.max.y > 0.01) return false;
    if (b.max.y === 0 && b.look === 'grass') onGrass = true;
  }
  return onGrass;
}

/**
 * Knee-low grass tufts and flowers on Hollow Farm (v3 M31): render only and under the height
 * anything could hide or stand on, so nothing there misleads. Not in the light bake.
 */
export function fieldDetail(level: LevelDef): ColoredBox[] {
  if (level.theme !== 'meadow') return [];
  const rng = new Prng(1234);
  const out: ColoredBox[] = [];
  const greens = [0x3f6e2c, 0x4c7d33, 0x365f28, 0x5a8638].map((c) => new Color(c));
  const flowers = [0xcfc680, 0xc6c1cf, 0xb56c80].map((c) => new Color(c));
  for (let i = 0; i < TUFTS * 3 && out.length < TUFTS * 3; i++) {
    const x = rng.spread(1) * 44;
    const z = rng.spread(1) * 44;
    if (!freeGround(level.boxes, x, z)) continue;
    const flower = rng.next() < 0.1;
    const color = (
      flower
        ? flowers[Math.floor(rng.next() * flowers.length)]
        : greens[Math.floor(rng.next() * greens.length)]
    ) as Color;
    // A few thin blades around the spot, not one block.
    for (let k = flower ? 1 : 3; k > 0; k--) {
      const bx = x + rng.spread(0.12);
      const bz = z + rng.spread(0.12);
      const w = flower ? 0.05 : 0.025 + rng.next() * 0.025;
      const h = flower ? 0.34 : 0.16 + rng.next() * 0.24;
      out.push({
        min: { x: bx - w, y: 0, z: bz - w },
        max: { x: bx + w, y: h, z: bz + w },
        side: color,
        top: color,
      });
    }
  }
  return out;
}
