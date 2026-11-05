import { describe, expect, it } from 'vitest';
import type { Box, LevelDef } from '../sim/types';
import { hollowFarm } from './hollowFarm';
import { skylineHotel } from './skylineHotel';

const AXES = ['x', 'y', 'z'] as const;

/** Two drawn faces in one plane, facing the same way, over the same area: they flicker. */
function flickering(level: LevelDef): string[] {
  const boxes = level.boxes.filter((b) => !b.hidden);
  const out: string[] = [];
  boxes.forEach((a: Box, i) => {
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j] as Box;
      for (let n = 0; n < 3; n++) {
        const w = AXES[n] as 'x' | 'y' | 'z';
        const u = AXES[(n + 1) % 3] as 'x' | 'y' | 'z';
        const v = AXES[(n + 2) % 3] as 'x' | 'y' | 'z';
        const du = Math.min(a.max[u], b.max[u]) - Math.max(a.min[u], b.min[u]);
        const dv = Math.min(a.max[v], b.max[v]) - Math.max(a.min[v], b.min[v]);
        if (du <= 0.01 || dv <= 0.01) continue;
        for (const side of ['min', 'max'] as const) {
          if (Math.abs(a[side][w] - b[side][w]) < 1e-4) {
            out.push(`${side} ${w}=${a[side][w]} at ${JSON.stringify(a.min)}`);
          }
        }
      }
    }
  });
  return out;
}

describe('maps without flicker (v3 M31 playtest)', () => {
  it('hotel windows are single planes separated from walls and frames by at least 2 cm', () => {
    const slabs = skylineHotel.scenery!.filter((s) => s.kind === 'slab');
    const windows = slabs.filter((s) => s.color === 0x8fb4cc || s.glow === 1.15);
    expect(windows.length).toBeGreaterThan(40);
    for (const pane of windows) {
      const axis = AXES.find((a) => pane.min[a] === pane.max[a]);
      expect(axis, 'a window must not have a coplanar rear face').toBeDefined();
      const n = axis!;
      const across = AXES.filter((a) => a !== n);
      for (const other of [...skylineHotel.boxes.filter((b) => !b.hidden), ...slabs]) {
        if (other === pane) continue;
        if (
          !across.every(
            (a) => Math.min(pane.max[a], other.max[a]) - Math.max(pane.min[a], other.min[a]) > 0.01,
          )
        )
          continue;
        for (const side of ['min', 'max'] as const) {
          expect(Math.abs(pane.min[n] - other[side][n])).toBeGreaterThanOrEqual(0.02);
        }
      }
    }
  });
  for (const level of [hollowFarm, skylineHotel]) {
    it(`${level.id}: no two faces share a plane and an area`, () => {
      expect(flickering(level)).toEqual([]);
    });
  }
});

describe('scenery has something solid inside (v3 M31 playtest)', () => {
  it('no leaves or roof over open air a body could walk into', () => {
    const solids = hollowFarm.boxes;
    for (const s of hollowFarm.scenery ?? []) {
      if (s.kind !== 'lump' || s.max.y < 3) continue;
      // The middle of each crown is solid, or its lower crown carries it.
      const x = (s.min.x + s.max.x) / 2;
      const z = (s.min.z + s.max.z) / 2;
      const inside = solids.some(
        (b) =>
          b.hidden &&
          x > b.min.x &&
          x < b.max.x &&
          z > b.min.z &&
          z < b.max.z &&
          b.max.y > s.min.y &&
          b.min.y < s.max.y,
      );
      expect(inside, `crown at ${x}, ${z}`).toBe(true);
    }
  });
});
