import { describe, expect, it } from 'vitest';
import { Unstuck } from '../bot/unstuck';

/** Runs `ticks` updates with positions from `at(tick)`; returns the ticks it said "avoid". */
function run(u: Unstuck, ticks: number, at: (t: number) => number): number[] {
  const avoid: number[] = [];
  for (let t = 1; t <= ticks; t++) if (u.update({ x: at(t), y: 0, z: 0 })) avoid.push(t);
  return avoid;
}

describe('getting unstuck on an errand (bots-endgame)', () => {
  it('hops after a second, avoids its waypoint after two, runs straight after four', () => {
    const u = new Unstuck();
    u.reset({ x: 0, y: 0, z: 0 });
    run(u, 59, () => 0);
    expect(u.hop).toBe(false);
    run(u, 1, () => 0);
    expect(u.hop).toBe(true);
    expect(run(u, 60, () => 0)).toEqual([60]);
    expect(u.straight).toBe(0);
    run(u, 120, () => 0);
    expect(u.straight).toBeGreaterThan(0);
  });

  it('counts pacing back and forth as stuck, a steady walk never', () => {
    const pacing = new Unstuck();
    pacing.reset({ x: 0, y: 0, z: 0 });
    // 1.2 m back and forth every half second: it moves, but gets nowhere.
    run(pacing, 120, (t) => (Math.floor(t / 30) % 2) * 1.2);
    expect(pacing.hop).toBe(true);
    const walking = new Unstuck();
    walking.reset({ x: 0, y: 0, z: 0 });
    // 3 m/s.
    expect(run(walking, 600, (t) => (t / 60) * 3)).toEqual([]);
    expect(walking.hop).toBe(false);
    expect(walking.straight).toBe(0);
  });
});
