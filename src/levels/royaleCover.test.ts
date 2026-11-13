import { describe, expect, it } from 'vitest';
import { findGround, fitsAt } from '../sim/collision';
import { indexBoxes } from '../sim/grid';
import { raycastLevel } from '../sim/raycast';
import type { Box } from '../sim/types';
import { royale } from './royale';

const level = royale();
indexBoxes(level.boxes);
const BODY = { halfWidth: 0.4, height: 1.8 };
const up = { x: 0, y: 1, z: 0 };

/** Ground spots under open sky every 8 m, and how far each is from cover. */
function spots(): { x: number; z: number; place: boolean; cover: number }[] {
  const cover = level.boxes.filter(
    (b: Box) =>
      b.material !== 'floor' &&
      b.min.y <= 0.6 &&
      b.max.y >= 1 &&
      Math.max(b.max.x - b.min.x, b.max.z - b.min.z) >= 0.9,
  );
  const out: { x: number; z: number; place: boolean; cover: number }[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (let z = -380; z < 380; z += 8) {
    for (let x = -380; x < 380; x += 8) {
      p.x = x;
      p.y = 0;
      p.z = z;
      if (!fitsAt(p, level.boxes, BODY) || !findGround(p, level.boxes, BODY)) continue;
      p.y = 1.7;
      if (raycastLevel(p, up, level.boxes, 40)) continue;
      let best = Infinity;
      for (const b of cover) {
        if (b.min.x - x > best || x - b.max.x > best) continue;
        const ex = Math.max(b.min.x - x, 0, x - b.max.x);
        const ez = Math.max(b.min.z - z, 0, z - b.max.z);
        best = Math.min(best, Math.hypot(ex, ez));
      }
      const place = (level.places ?? []).some(
        (q) => Math.hypot(q.pos.x - x, q.pos.z - z) < q.radius,
      );
      out.push({ x, z, place, cover: best });
    }
  }
  return out;
}

describe('cover on the island (2026-11-13: too open and empty)', () => {
  const all = spots();
  const share = (list: typeof all): number =>
    list.filter((s) => s.cover <= 6).length / Math.max(1, list.length);

  it('has cover within 6 m of most open ground, between the places too', () => {
    // Before: 27 % of all open ground, 15 % between the places.
    expect(all.length).toBeGreaterThan(3500);
    expect(share(all)).toBeGreaterThan(0.55);
    expect(share(all.filter((s) => !s.place))).toBeGreaterThan(0.45);
  });

  it('has four small new places with loot and bot nodes', () => {
    for (const id of ['shepherds', 'wreck', 'caravan', 'frostcamp']) {
      const p = level.places?.find((q) => q.id === id);
      expect(p, id).toBeDefined();
      if (!p) continue;
      const near = (v: { x: number; z: number }): boolean =>
        Math.hypot(v.x - p.pos.x, v.z - p.pos.z) < p.radius;
      expect((level.loot ?? []).filter(near).length, id).toBeGreaterThanOrEqual(3);
      expect(level.duel?.waypoints.filter((w) => near(w.pos)).length, id).toBeGreaterThan(3);
    }
    expect(level.places?.length).toBe(25);
  });

  it('keeps the bot graph whole', () => {
    // Before the cover: 2396 waypoints, 7145 links (2026-11-13).
    const wps = level.duel?.waypoints ?? [];
    const links = wps.reduce((n, w) => n + w.links.length, 0) / 2;
    expect(wps.length).toBeGreaterThan(2350);
    expect(links).toBeGreaterThan(6000);
  });
});
