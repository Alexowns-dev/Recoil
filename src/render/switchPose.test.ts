import { describe, expect, it } from 'vitest';
import { switchPose, type SwitchPose } from './switchPose';

const pose = (): SwitchPose => ({ x: 0, y: 0, pitch: 0, yaw: 0, roll: 0 });

describe('weapon switch pose (v3 M29)', () => {
  it('holsters from rest to down and away', () => {
    expect(switchPose('holster', 0, pose())).toEqual({ x: 0, y: -0, pitch: -0, yaw: 0, roll: -0 });
    const out = switchPose('holster', 1, pose());
    expect(out.y).toBeLessThan(-0.15);
    expect(out.pitch).toBeLessThan(-0.5);
  });

  it('draws from below, overshoots a little, and rests at the end', () => {
    const start = switchPose('draw', 0, pose());
    expect(start.y).toBeLessThan(-0.15);
    let over = false;
    for (let t = 0; t <= 1; t += 0.02) if (switchPose('draw', t, pose()).y > 0.001) over = true;
    expect(over).toBe(true);
    const end = switchPose('draw', 1, pose());
    for (const v of Object.values(end)) expect(Math.abs(v)).toBeLessThan(1e-9);
  });
});
