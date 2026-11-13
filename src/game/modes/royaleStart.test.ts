import { describe, expect, it } from 'vitest';
import { royale } from '../../levels/royale';
import { findGround, fitsAt } from '../../sim/collision';
import { dealSkySpots, skySpots } from './royaleStart';

const level = royale();
const BODY = { halfWidth: 0.4, height: 1.8 };

describe('Battle Royale start spots on the sky island', () => {
  it('are free, on the floor and spread out for a full match', () => {
    expect(skySpots(level).length).toBeGreaterThanOrEqual(64);
    const spots = dealSkySpots(level, 45, 1);
    for (const s of spots) {
      expect(fitsAt(s, level.boxes, BODY)).toBe(true);
      expect(findGround(s, level.boxes, BODY)).toBe(true);
    }
    let closest = Infinity;
    spots.forEach((a, i) =>
      spots.forEach((b, j) => {
        if (i < j) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
      }),
    );
    expect(closest).toBeGreaterThanOrEqual(3.5);
  });

  it('use the whole island even for a few fighters', () => {
    const spots = dealSkySpots(level, 6, 1);
    let closest = Infinity;
    spots.forEach((a, i) =>
      spots.forEach((b, j) => {
        if (i < j) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
      }),
    );
    expect(closest).toBeGreaterThan(12);
  });

  it('put the player somewhere else from match to match, the same for the same seed', () => {
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = dealSkySpots(level, 41, seed)[0];
      firsts.add(`${s?.x},${s?.z}`);
    }
    expect(firsts.size).toBeGreaterThanOrEqual(8);
    expect(dealSkySpots(level, 41, 5)).toEqual(dealSkySpots(level, 41, 5));
  });
});
