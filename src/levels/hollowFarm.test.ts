import { describe, expect, it } from 'vitest';
import { hollowFarm } from './hollowFarm';
import { createScenario, run, runUntil } from '../sim/scenario';

describe('Hollow Farm courtyard routes', () => {
  it.each([
    { name: 'barn', x: -6, y: 8.7, z: 0, endX: 6 },
    { name: 'west house', x: -14, y: 5.7, z: 26, endX: -7.5 },
    { name: 'east house', x: 9, y: 5.7, z: -26, endX: 15.5 },
  ])('can run across the $name roof without jumping', ({ x, y, z, endX }) => {
    const s = createScenario({ ...hollowFarm, spawn: { x, y, z }, spawnYaw: 0 });
    s.cmd.moveX = 1;
    runUntil(s, () => s.player.pos.x >= endX, 160);
    expect(s.player.pos.x).toBeGreaterThanOrEqual(endX);
    expect(s.player.onGround).toBe(true);
    expect(s.player.pos.y).toBeCloseTo(y, 2);
  });

  it('every waypoint can reach every other waypoint, including loft entrances and exits', () => {
    const points = hollowFarm.duel!.waypoints;
    for (let start = 0; start < points.length; start++) {
      const seen = new Set([start]);
      const queue = [start];
      for (let i = 0; i < queue.length; i++) {
        const point = points[queue[i]!]!;
        for (const next of [...point.links, ...(point.jumps ?? [])]) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.size, `start ${start}`).toBe(points.length);
    }
  });

  for (const [i, pad] of hollowFarm.pads!.entries()) {
    for (const dx of [-2.3, 0, 2.3]) {
      for (const dz of [-1.8, 0, 1.8]) {
        it(`lift ${i} reaches the loft from offset ${dx}, ${dz}`, () => {
          const s = createScenario({
            ...hollowFarm,
            spawn: {
              x: (pad.min.x + pad.max.x) / 2 + dx,
              y: 0,
              z: (pad.min.z + pad.max.z) / 2 + dz,
            },
          });
          let airborne = !s.player.onGround;
          runUntil(
            s,
            () => {
              if (!s.player.onGround) airborne = true;
              return airborne && s.player.onGround;
            },
            180,
          );
          expect(s.player.onGround).toBe(true);
          expect(s.player.pos.y).toBeCloseTo(2.4, 2);
          expect(Math.abs(s.player.pos.z)).toBeLessThan(9.5);
        });
      }
    }
  }

  for (const z of [-6, 6]) {
    it(`the loft drop at ${z} leads back into the barn`, () => {
      const s = createScenario({ ...hollowFarm, spawn: { x: 2, y: 2.4, z } });
      s.cmd.yaw = 0;
      s.cmd.moveX = 1;
      run(s, 45);
      s.cmd.moveX = 0;
      run(s, 60);
      expect(s.player.onGround).toBe(true);
      expect(s.player.pos.y).toBeCloseTo(0, 2);
      expect(s.player.pos.x).toBeGreaterThan(3);
    });
  }
});
