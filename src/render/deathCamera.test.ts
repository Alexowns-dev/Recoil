import { describe, expect, it } from 'vitest';
import { DeathCamera } from './deathCamera';

describe('death camera (v3 M29)', () => {
  it('sinks and tips over after a death, alternating sides, and is gone when alive', () => {
    const cam = new DeathCamera();
    cam.update(1 / 60, true);
    expect(cam.drop).toBe(0);
    for (let t = 0; t < 60; t++) cam.update(1 / 60, false);
    expect(cam.drop).toBeLessThan(-1);
    expect(Math.abs(cam.roll)).toBeGreaterThan(0.4);
    const first = Math.sign(cam.roll);
    cam.update(1 / 60, true);
    expect(cam.drop).toBe(0);
    expect(cam.roll).toBe(0);
    for (let t = 0; t < 60; t++) cam.update(1 / 60, false);
    expect(Math.sign(cam.roll)).toBe(-first);
  });
});
