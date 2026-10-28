import { describe, expect, it } from 'vitest';
import { CameraMotion } from './cameraMotion';

const step = (m: CameraMotion, seconds: number, input: Parameters<CameraMotion['update']>[1]) => {
  for (let t = 0; t < seconds * 60; t++) m.update(1 / 60, input);
};

describe('camera motion', () => {
  it('rolls about 3 degrees into a slide and back', () => {
    const m = new CameraMotion();
    step(m, 0.5, { sliding: true, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(m.roll).toBeCloseTo((-3 * Math.PI) / 180, 3);
    step(m, 0.5, { sliding: false, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(Math.abs(m.roll)).toBeLessThan(1e-3);
  });

  it('bobs only when enabled, on the ground and moving, at most 2.5 cm', () => {
    const m = new CameraMotion();
    step(m, 1, { sliding: false, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(m.bob).toBe(-0);
    m.bobEnabled = true;
    let deepest = 0;
    for (let t = 0; t < 60; t++) {
      m.update(1 / 60, { sliding: false, onGround: true, speed: 9, sprintSpeed: 9 });
      deepest = Math.min(deepest, m.bob);
    }
    expect(deepest).toBeLessThan(-0.015);
    expect(deepest).toBeGreaterThanOrEqual(-0.025);
    step(m, 1, { sliding: false, onGround: false, speed: 9, sprintSpeed: 9 });
    expect(Math.abs(m.bob)).toBeLessThan(1e-3);
  });
});
