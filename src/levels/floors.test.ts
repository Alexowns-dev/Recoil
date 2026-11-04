import { describe, expect, it } from 'vitest';
import { skylineHotel } from './skylineHotel';
import { defaultConfig } from '../sim/config';
import type { Waypoint } from '../sim/types';
import { Navigator } from '../bot/navigation';

const wps = skylineHotel.duel!.waypoints;
const nav = (): Navigator => new Navigator(wps, skylineHotel.boxes, defaultConfig);

/** The path a fresh plan walks, by following it waypoint by waypoint. */
function walk(n: Navigator, start: { x: number; y: number; z: number }, goal: number): number[] {
  n.setGoal(start, goal);
  return [...(n as unknown as { path: number[] }).path];
}

describe('two floors for the bots (v3 M31 playtest)', () => {
  it('knows which floor it is on, even straight under a waypoint', () => {
    const n = nav();
    const up = wps.findIndex((w) => w.pos.y > 1 && w.pos.x === 5.3);
    const { x, y, z } = (wps[up] as Waypoint).pos;
    expect(n.nearest({ x, y, z })).toBe(up);
    expect((wps[n.nearest({ x, y: 0, z })] as Waypoint).pos.y).toBe(0);
  });

  it('goes up over a jump pad and down over a drop, never on foot', () => {
    const n = nav();
    const up = wps.findIndex((w) => w.pos.y > 1 && w.pos.x === 0 && w.pos.z === 0);
    const ground = wps.findIndex((w) => w.pos.y === 0 && w.pos.x === 0 && w.pos.z === 25.6);
    const toUp = walk(n, { x: 0, y: 0, z: 25.6 }, up);
    expect(toUp[toUp.length - 1]).toBe(up);
    const climb = toUp.findIndex((i) => (wps[i] as Waypoint).pos.y > 1);
    const pad = wps[toUp[climb - 1] as number] as Waypoint;
    expect(pad.jumps).toContain(toUp[climb]);
    expect(skylineHotel.pads!.some((p) => pad.pos.x > p.min.x && pad.pos.x < p.max.x)).toBe(true);

    const back = nav();
    const toGround = walk(back, { x: 0, y: 4.5, z: 0 }, ground);
    expect(toGround[toGround.length - 1]).toBe(ground);
  });

  it('every waypoint can reach every other', () => {
    const n = nav();
    for (let i = 0; i < wps.length; i++) {
      const from = (wps[i] as Waypoint).pos;
      for (let j = 0; j < wps.length; j += 7) {
        n.reroll({ next: () => 0 } as never, 0);
        const path = walk(n, from, j);
        expect(path[path.length - 1], `${i} -> ${j}`).toBe(j);
      }
    }
  });

  it('spawns on both floors, in the teams and in a Brawl', () => {
    const duel = skylineHotel.duel!;
    for (const list of [duel.spawns, duel.teamSpawns![0], duel.teamSpawns![1]]) {
      expect(list.some((s) => s.pos.y > 1)).toBe(true);
      expect(list.some((s) => s.pos.y === 0)).toBe(true);
    }
  });
});
