import { describe, expect, it } from 'vitest';
import { Navigator } from '../bot/navigation';
import { findGround, fitsAt } from '../sim/collision';
import { defaultConfig } from '../sim/config';
import { indexBoxes } from '../sim/grid';
import { createScenario, runUntil } from '../sim/scenario';
import type { Waypoint } from '../sim/types';
import { arrival } from './places';
import { royale } from './royale';

const level = royale();
const waypoints = level.duel?.waypoints ?? [];
const BODY = { halfWidth: defaultConfig.body.width / 2, height: defaultConfig.body.height };
indexBoxes(level.boxes);

describe('the island (v4 M33)', () => {
  it('is big, varied and the same every time it is built', () => {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const b of level.boxes) {
      if (b.material !== 'floor') continue;
      minX = Math.min(minX, b.min.x);
      maxX = Math.max(maxX, b.max.x);
    }
    expect(maxX - minX).toBeGreaterThan(600);
    expect(level.places?.length).toBeGreaterThanOrEqual(20);
    expect(level.loot?.length).toBeGreaterThan(250);
    expect(level.boxes.length).toBeLessThan(9000);
    // Built once and kept: a second call hands out the same level.
    expect(royale()).toBe(level);
  });

  it('has a free spot to stand at every place', () => {
    for (const p of level.places ?? []) {
      expect(arrival(level, p.id), p.name).not.toBeNull();
    }
    expect(arrival(level, 'nowhere')).toBeNull();
  });

  it('keeps every loot spot on solid ground with room for a body', () => {
    const bad = (level.loot ?? []).filter(
      (p) => !fitsAt(p, level.boxes, BODY) || !findGround(p, level.boxes, BODY),
    );
    expect(bad).toEqual([]);
  });
});

describe('the island bot graph', () => {
  it('covers every place', () => {
    expect(waypoints.length).toBeGreaterThan(1500);
    for (const p of level.places ?? []) {
      const near = waypoints.some(
        (w) => Math.hypot(w.pos.x - p.pos.x, w.pos.z - p.pos.z) < p.radius,
      );
      expect(near, p.name).toBe(true);
    }
  });

  it('reaches the high places and comes down again', () => {
    // Roofs, the mesa, the castle wall, the lighthouse gallery, the tree houses.
    const high = waypoints.filter((w) => w.pos.y > 3).length;
    expect(high).toBeGreaterThan(150);
    for (const [name, y] of [
      ['mesa', 6],
      ['lighthouse', 20.4],
      ['roost', 6],
      ['castle', 6],
    ] as const) {
      const p = level.places?.find((q) => q.id === name);
      const up = waypoints.some(
        (w) =>
          Math.abs(w.pos.y - y) < 0.01 &&
          Math.hypot(w.pos.x - (p?.pos.x ?? 0), w.pos.z - (p?.pos.z ?? 0)) < (p?.radius ?? 0),
      );
      expect(up, name).toBe(true);
    }
  });

  it('plans a path across the whole island', () => {
    const nav = new Navigator(waypoints, level.boxes, defaultConfig);
    const from = arrival(level, 'castle');
    const to = arrival(level, 'port');
    if (!from || !to) throw new Error('places missing');
    const goal = nav.nearest(to);
    nav.setGoal(from, goal);
    // Walk the path waypoint by waypoint: it ends at the goal after a sane number of steps.
    let at = { ...from };
    let steps = 0;
    for (; steps < 400; steps++) {
      const next = nav.steer(at);
      if (!next || nav.arrived(at)) break;
      at = { ...next };
    }
    expect(steps).toBeGreaterThan(20);
    expect(steps).toBeLessThan(400);
    expect(Math.hypot(at.x - to.x, at.z - to.z)).toBeLessThan(30);
  });
});

describe('island lift pads (real sim)', () => {
  // The waypoint on each pad and where its jump leads: the ledge the pad must reach.
  const lifts = (level.pads ?? []).map((pad, i) => {
    const cx = (pad.min.x + pad.max.x) / 2;
    const cz = (pad.min.z + pad.max.z) / 2;
    const on = waypoints.find(
      (w) =>
        w.jumps &&
        Math.hypot(w.pos.x - cx, w.pos.z - cz) < 0.1 &&
        Math.abs(w.pos.y - pad.min.y) < 0.01,
    );
    const target = on?.jumps ? (waypoints[on.jumps[0] as number] as Waypoint) : null;
    return { i, pad, cx, cz, target };
  });

  it('every pad is part of the bot graph', () => {
    expect(lifts.filter((l) => !l.target).map((l) => l.i)).toEqual([]);
  });

  // From the pad's middle and from as far off it as a body can stand and still be launched.
  const OFF = 0.85;
  it.each(lifts)('pad $i lands on its ledge from anywhere on it', ({ pad, cx, cz, target }) => {
    if (!target) return;
    for (const [dx, dz] of [
      [0, 0],
      [OFF, OFF],
      [OFF, -OFF],
      [-OFF, OFF],
      [-OFF, -OFF],
    ] as const) {
      const s = createScenario({
        ...level,
        spawn: { x: cx + dx, y: pad.min.y, z: cz + dz },
      });
      let left = false;
      runUntil(s, () => {
        if (!s.player.onGround) left = true;
        return left && s.player.onGround;
      });
      expect(s.player.pos.y, `from (${dx}, ${dz})`).toBeCloseTo(target.pos.y, 1);
    }
  });
});
