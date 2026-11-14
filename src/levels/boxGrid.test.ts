import { describe, expect, it } from 'vitest';
import { levels } from './index';
import { findGround, fitsAt, groundHit, moveAndSlide, type MoveResult } from '../sim/collision';
import { cloneConfig, defaultConfig } from '../sim/config';
import { gridOf, indexBoxes } from '../sim/grid';
import { Prng } from '../sim/prng';
import { rayHit, raycastLevel } from '../sim/raycast';
import type { Box, LevelDef, Vec3 } from '../sim/types';
import { createWorld } from '../sim/world';

/** The grid must change nothing but speed: every query, compared with the loop over all boxes. */
const body = { halfWidth: 0.4, height: 1.8 };
const QUERIES = 1500;

function bounds(boxes: readonly Box[]): { min: Vec3; max: Vec3 } {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const b of boxes) {
    for (const k of ['x', 'y', 'z'] as const) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  }
  return { min, max };
}

function unit(rng: Prng): Vec3 {
  const kind = rng.next();
  // Axis-aligned and vertical rays are the ones a grid walk gets wrong first.
  if (kind < 0.08) return { x: rng.next() < 0.5 ? 1 : -1, y: 0, z: 0 };
  if (kind < 0.16) return { x: 0, y: 0, z: rng.next() < 0.5 ? 1 : -1 };
  if (kind < 0.24) return { x: 0, y: rng.next() < 0.5 ? 1 : -1, z: 0 };
  for (;;) {
    const v = { x: rng.next() * 2 - 1, y: rng.next() * 2 - 1, z: rng.next() * 2 - 1 };
    const len = Math.hypot(v.x, v.y, v.z);
    if (len > 0.1 && len <= 1) return { x: v.x / len, y: v.y / len, z: v.z / len };
  }
}

function point(rng: Prng, b: { min: Vec3; max: Vec3 }, snap: number | null): Vec3 {
  const pad = 6;
  const at = (lo: number, hi: number): number => lo - pad + rng.next() * (hi - lo + 2 * pad);
  const p = { x: at(b.min.x, b.max.x), y: at(b.min.y, b.max.y), z: at(b.min.z, b.max.z) };
  if (snap !== null) {
    // Exactly on a cell border.
    p.x = Math.round(p.x / snap) * snap;
    p.z = Math.round(p.z / snap) * snap;
  }
  return p;
}

function compare(name: string, indexed: readonly Box[], plain: readonly Box[], seed: number): void {
  const grid = gridOf(indexed);
  expect(grid, name).toBeDefined();
  expect(gridOf(plain)).toBeUndefined();
  const rng = new Prng(seed);
  const b = bounds(indexed);
  const cell = grid?.cell ?? 8;

  for (let q = 0; q < QUERIES; q++) {
    const o = point(rng, b, q % 7 === 0 ? cell : null);
    const d = unit(rng);
    const maxT = 0.5 + rng.next() * (q % 3 === 0 ? 400 : 40);
    raycastLevel(o, d, plain, maxT);
    const want = { ...rayHit };
    raycastLevel(o, d, indexed, maxT);
    expect({ ...rayHit }, `${name} ray ${q}`).toEqual(want);
  }
  // Sight lines as the bots cast them, which skip the cells they pass above (start-stutter
  // fix): from eye height over one box top, or from high over the level, to another top.
  const pick = (): Box => indexed[Math.floor(rng.next() * indexed.length)] as Box;
  const on = (box: Box, y: number): Vec3 => ({
    x: box.min.x + rng.next() * (box.max.x - box.min.x),
    y,
    z: box.min.z + rng.next() * (box.max.z - box.min.z),
  });
  for (let q = 0; q < QUERIES; q++) {
    const a = pick();
    const o = on(a, q % 3 === 0 ? b.max.y + rng.next() * 200 : a.max.y + 1.6);
    const z = pick();
    const t = on(z, z.max.y + (q % 2 === 0 ? 0 : 0.9));
    const len = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
    if (len < 1e-6) continue;
    const d = { x: (t.x - o.x) / len, y: (t.y - o.y) / len, z: (t.z - o.z) / len };
    raycastLevel(o, d, plain, len);
    const want = { ...rayHit };
    raycastLevel(o, d, indexed, len);
    expect({ ...rayHit }, `${name} sight ${q}`).toEqual(want);
  }

  const resultA: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
  const resultB: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
  for (let q = 0; q < QUERIES; q++) {
    // Start on top of some box, where bodies really are, a little off now and then.
    const on = indexed[Math.floor(rng.next() * indexed.length)] as Box;
    const start = {
      x: on.min.x + rng.next() * (on.max.x - on.min.x),
      y: on.max.y + (q % 4 === 0 ? rng.next() * 3 : 0.001),
      z: on.min.z + rng.next() * (on.max.z - on.min.z),
    };
    const size = q % 5 === 0 ? 12 : 1.2;
    const delta = {
      x: (rng.next() * 2 - 1) * size,
      y: (rng.next() * 2 - 1) * (q % 2 === 0 ? 0.6 : 0),
      z: (rng.next() * 2 - 1) * size,
    };
    const posA = { ...start };
    const posB = { ...start };
    const velA = { x: delta.x * 60, y: delta.y * 60, z: delta.z * 60 };
    const velB = { ...velA };
    moveAndSlide(posA, velA, delta, plain, body, resultA);
    moveAndSlide(posB, velB, delta, indexed, body, resultB);
    expect([posB, velB, resultB], `${name} move ${q}`).toEqual([posA, velA, resultA]);

    const foundA = findGround(posA, plain, body);
    const topA = groundHit.top;
    expect(findGround(posA, indexed, body), `${name} ground ${q}`).toBe(foundA);
    if (foundA) expect(groundHit.top).toBe(topA);
    expect(fitsAt(start, indexed, body), `${name} fits ${q}`).toBe(fitsAt(start, plain, body));
  }
}

describe('box grid', () => {
  const all = Object.values(levels) as LevelDef[];

  it.each(all.map((l) => [l.id, l] as const))('%s: same answers as the loop', (id, level) => {
    indexBoxes(level.boxes);
    compare(id, level.boxes, [...level.boxes], 11);
  });

  it('worlds index their level, and movers and gates behind the grid still count', () => {
    for (const level of all.filter((l) => (l.movers?.length ?? 0) + (l.gates?.length ?? 0) > 0)) {
      const world = createWorld(level, cloneConfig(defaultConfig));
      const solids = world.dynamic.solids;
      expect(gridOf(solids)?.count).toBe(level.boxes.length);
      expect(solids.length).toBeGreaterThan(level.boxes.length);
      compare(`${level.id} solids`, solids, [...solids], 23);
    }
  });

  it('a far-away box makes bigger cells, not millions of them', () => {
    const far: Box[] = [
      { min: { x: 0, y: 0, z: 0 }, max: { x: 4, y: 1, z: 4 }, material: 'floor' },
      { min: { x: 90000, y: 0, z: 0 }, max: { x: 90004, y: 1, z: 4 }, material: 'floor' },
    ];
    indexBoxes(far);
    const g = gridOf(far);
    expect((g?.nx ?? 0) * (g?.nz ?? 0)).toBeLessThan(600 * 600);
    compare('far', far, [...far], 5);
  });

  it('boxes added behind the grid afterwards are still hit', () => {
    const boxes: Box[] = [
      { min: { x: -5, y: -1, z: -5 }, max: { x: 5, y: 0, z: 5 }, material: 'floor' },
    ];
    indexBoxes(boxes);
    boxes.push({ min: { x: -1, y: 0, z: -9 }, max: { x: 1, y: 3, z: -8 }, material: 'wall' });
    expect(raycastLevel({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, boxes, 50)).toBe(true);
    expect(rayHit.box).toBe(1);
  });
});
