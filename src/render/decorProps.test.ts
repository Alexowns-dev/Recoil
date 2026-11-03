import { describe, expect, it } from 'vitest';
import { levelById } from '../levels';
import { levelProps } from './decorProps';
import { levelTrims } from './decor';
import type { ColoredBox } from './levelMesh';
import { themedStyle } from './style';

describe('arena props', () => {
  for (const id of ['duel-1', 'duel-2', 'duel-3']) {
    it(`${id}: only flat things on faces, never anything that looks solid`, () => {
      const level = levelById(id);
      const props = levelProps(level, themedStyle(level));
      expect(props.length).toBeGreaterThan(50);
      for (const p of props) {
        const thinnest = Math.min(p.max.x - p.min.x, p.max.y - p.min.y, p.max.z - p.min.z);
        expect(thinnest).toBeLessThanOrEqual(0.12);
      }
    });
  }

  for (const id of ['duel-1', 'duel-2', 'duel-3']) {
    it(`${id}: no two faces close behind each other where they overlap (flicker)`, () => {
      const level = levelById(id);
      // Props and trims together: a prop must not sit just in front of a trim either.
      const all = levelTrims(level, themedStyle(level));
      const clashes: string[] = [];
      const axes = ['x', 'y', 'z'] as const;
      // Every face of every box that looks the same way, compared with the others'.
      for (const axis of axes) {
        const [u, v] = axes.filter((a) => a !== axis) as ['x' | 'y' | 'z', 'x' | 'y' | 'z'];
        for (const end of ['min', 'max'] as const) {
          // The broad faces only: those across a box's thin axis (the tiny edges of a
          // 3 cm slab never show a flicker).
          const thin = (b: ColoredBox): boolean =>
            axes.every((k) => b.max[axis] - b.min[axis] <= b.max[k] - b.min[k]);
          const faces = all.filter(thin).map((b: ColoredBox) => ({ b, at: b[end][axis] }));
          for (let i = 0; i < faces.length; i++) {
            for (let j = i + 1; j < faces.length; j++) {
              const f = faces[i]!;
              const g = faces[j]!;
              const gap = Math.abs(f.at - g.at);
              if (gap < 1e-4 || gap >= 0.015) continue;
              const overlap = (k: 'x' | 'y' | 'z'): number =>
                Math.min(f.b.max[k], g.b.max[k]) - Math.max(f.b.min[k], g.b.min[k]);
              if (overlap(u) > 0.01 && overlap(v) > 0.01)
                clashes.push(`${axis} ${end} ${f.at.toFixed(3)}`);
            }
          }
        }
      }
      expect(clashes.slice(0, 5)).toEqual([]);
    });
  }

  it('leaves the other maps alone', () => {
    const level = levelById('foundry');
    expect(levelProps(level, themedStyle(level))).toEqual([]);
  });
});
