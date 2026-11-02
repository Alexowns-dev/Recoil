import { describe, expect, it } from 'vitest';
import type { Box, CourseHint, LevelDef } from '../sim/types';
import { course1 } from './course1';
import { rooftops } from './rooftops';
import { spireRun } from './spireRun';

const within = (v: number, lo: number, hi: number): boolean => v >= lo - 1e-6 && v <= hi + 1e-6;

/**
 * A floor arrow lies on a box top; a wall icon on a box face looking +Z, inside it; a
 * shoot icon right under a gate's target.
 */
function placed(level: LevelDef, h: CourseHint): boolean {
  const { x, y, z } = h.at;
  if (h.kind === 'shoot') {
    return (level.gates ?? []).some(
      ({ target: t }) =>
        Math.abs(t.max.z - z) < 0.01 &&
        within(x, t.min.x, t.max.x) &&
        y < t.min.y &&
        y > t.min.y - 2,
    );
  }
  const on = (b: Box): boolean =>
    h.kind === 'arrow'
      ? Math.abs(b.max.y - y) < 0.01 && within(x, b.min.x, b.max.x) && within(z, b.min.z, b.max.z)
      : Math.abs(b.max.z - z) < 0.01 && within(x, b.min.x, b.max.x) && within(y, b.min.y, b.max.y);
  return level.boxes.some(on);
}

describe('course route signs', () => {
  for (const level of [course1, spireRun, rooftops]) {
    it(`${level.id}: every sign sits on a surface or wall face`, () => {
      const hints = level.course?.hints ?? [];
      expect(hints.length).toBeGreaterThan(10);
      const loose = hints
        .filter((h) => !placed(level, h))
        .map((h) => `${h.kind} ${JSON.stringify(h.at)}`);
      expect(loose).toEqual([]);
    });
  }
});
