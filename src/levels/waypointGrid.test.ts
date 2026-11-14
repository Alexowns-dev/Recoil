import { describe, expect, it } from 'vitest';
import { royale } from './royale';
import { Prng } from '../sim/prng';
import type { Vec3, Waypoint } from '../sim/types';
import { floorDist, gridOf } from '../bot/waypointGrid';

type Buckets = Map<number, number[]>;

function bucketsOf(waypoints: readonly Waypoint[]): Buckets {
  const buckets: Buckets = new Map();
  waypoints.forEach((w, i) => {
    const k = Math.floor(w.pos.z / 24) * 4096 + Math.floor(w.pos.x / 24);
    buckets.set(k, [...(buckets.get(k) ?? []), i]);
  });
  return buckets;
}

/** Where a walk starts, as the scan over all waypoints found the tries' candidates before. */
function beyond(waypoints: readonly Waypoint[], p: Vec3, after: number): [number, number] {
  let best = -1;
  let bestDist = Infinity;
  waypoints.forEach((w, i) => {
    const d = floorDist(w.pos, p);
    if (d > after && d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return [best, bestDist];
}

/**
 * The nearest waypoint as `Navigator.nearest` found it on a big graph before the start-stutter
 * fix (2026-11-15): the 3 x 3 buckets around the point, else every waypoint.
 */
function before(waypoints: readonly Waypoint[], buckets: Buckets, p: Vec3): number {
  let best = 0;
  let bestDist = Infinity;
  const bx = Math.floor(p.x / 24);
  const bz = Math.floor(p.z / 24);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (const i of buckets.get((bz + dz) * 4096 + bx + dx) ?? []) {
        const d = floorDist((waypoints[i] as Waypoint).pos, p);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    }
  }
  if (bestDist <= 24) return best;
  bestDist = Infinity;
  waypoints.forEach((w, i) => {
    const d = floorDist(w.pos, p);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

describe('waypoint grid', () => {
  const waypoints = royale().duel?.waypoints ?? [];

  it('finds the same nearest waypoint as before, on the ground, up high and over the sea', () => {
    expect(waypoints.length).toBeGreaterThan(1500);
    const grid = gridOf(waypoints);
    const buckets = bucketsOf(waypoints);
    const rng = new Prng(5);
    for (let q = 0; q < 3000; q++) {
      const w = waypoints[Math.floor(rng.next() * waypoints.length)] as Waypoint;
      const kind = q % 5;
      const p =
        kind === 0
          ? // On a waypoint, or right above it.
            { x: w.pos.x, y: w.pos.y + (q % 2) * 30, z: w.pos.z }
          : kind === 1
            ? // Exactly on a bucket border.
              { x: Math.round(w.pos.x / 24) * 24, y: w.pos.y, z: Math.round(w.pos.z / 24) * 24 }
            : {
                // Anywhere over the island and the sea, from the ground to the sky island.
                x: (rng.next() * 2 - 1) * 450,
                y: kind === 2 ? rng.next() * 8 : rng.next() * 260,
                z: (rng.next() * 2 - 1) * 450,
              };
      expect(grid.nearest(p), `point ${q} ${JSON.stringify(p)}`).toBe(
        before(waypoints, buckets, p),
      );
      if (q % 10 !== 0) continue;
      // The start of a walk tries the nearest, then the next further one, and so on.
      let after = -1;
      for (let tries = 0; tries < 6; tries++) {
        const [want, wantDist] = beyond(waypoints, p, after);
        expect(grid.nearestBeyond(p, after), `point ${q} try ${tries}`).toBe(want);
        if (want < 0) break;
        expect(grid.lastDist).toBe(wantDist);
        after = wantDist;
      }
    }
  });

  it('is shared by every navigator of one waypoint list', () => {
    expect(gridOf(waypoints)).toBe(gridOf(waypoints));
  });
});
