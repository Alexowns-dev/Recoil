import { describe, expect, it } from 'vitest';
import { royale } from '../../levels/royale';
import { cloneConfig, defaultConfig } from '../../sim/config';
import { wet } from './royaleEndSpots';
import { RoyaleZone } from './royaleZone';

const level = royale();
const waypoints = level.duel?.waypoints ?? [];
const rules = cloneConfig(defaultConfig).rules;
const middle = { x: 0, z: 20, r: 380 };

/** The nearest named place of the island to (x, z). */
function placeAt(x: number, z: number): string {
  let best = '';
  let bestD = Infinity;
  for (const p of level.places ?? []) {
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d < bestD) {
      bestD = d;
      best = p.name;
    }
  }
  return best;
}

describe('the zone on Halcyon Isle (island life)', () => {
  it('closes in many places over the seeds, none of them taking over', () => {
    const zone = new RoyaleZone(rules);
    const count = new Map<string, number>();
    const seeds = 300;
    for (let seed = 1; seed <= seeds; seed++) {
      zone.reset(0, middle, waypoints, seed, level.ground);
      const end = zone.circles[zone.circles.length - 1]!;
      const name = placeAt(end.x, end.z);
      count.set(name, (count.get(name) ?? 0) + 1);
    }
    // Before: 13 places, Brightwater 151 of 300.
    expect(count.size).toBeGreaterThanOrEqual(18);
    expect(Math.max(...count.values())).toBeLessThanOrEqual(seeds * 0.14);
  });

  it('nests every circle, centres each on dry walkable ground and keeps the end inside', () => {
    const zone = new RoyaleZone(rules);
    const ground = new Set(
      waypoints.filter((w) => w.pos.y < 0.5).map((w) => `${w.pos.x},${w.pos.z}`),
    );
    for (let seed = 1; seed <= 120; seed++) {
      zone.reset(0, middle, waypoints, seed, level.ground);
      expect(zone.circles.length).toBe(rules.royaleZonePhases + 1);
      const end = zone.circles[zone.circles.length - 1]!;
      expect(end.r).toBe(0);
      expect(end.x).toBe(zone.end.x);
      expect(wet(level.ground, end.x, end.z)).toBe(false);
      for (let k = 1; k < zone.circles.length; k++) {
        const a = zone.circles[k - 1]!;
        const b = zone.circles[k]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z) + b.r).toBeLessThanOrEqual(a.r + 1e-6);
        expect(Math.hypot(end.x - b.x, end.z - b.z)).toBeLessThanOrEqual(b.r + 1e-6);
        expect(ground.has(`${b.x},${b.z}`)).toBe(true);
      }
      // The last circle before the close is land all round.
      const last = zone.circles[zone.circles.length - 2]!;
      for (let a = 0; a < 16; a++) {
        const t = (a / 16) * Math.PI * 2;
        expect(
          wet(level.ground, last.x + Math.cos(t) * last.r, last.z + Math.sin(t) * last.r),
        ).toBe(false);
      }
    }
  });

  it('plays the same circles for the same seed', () => {
    const a = new RoyaleZone(rules);
    const b = new RoyaleZone(rules);
    a.reset(0, middle, waypoints, 77, level.ground);
    b.reset(0, middle, waypoints, 77, level.ground);
    expect(b.circles).toEqual(a.circles);
    b.reset(0, middle, waypoints, 78, level.ground);
    expect(b.circles).not.toEqual(a.circles);
  });
});
