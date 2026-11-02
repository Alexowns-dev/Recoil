import { describe, expect, it } from 'vitest';
import { CameraMotion } from './cameraMotion';

const step = (m: CameraMotion, seconds: number, input: Parameters<CameraMotion['update']>[1]) => {
  for (let t = 0; t < seconds * 60; t++) m.update(1 / 60, input);
};

describe('camera motion', () => {
  it('rolls about 4 degrees into a slide, toward its side, widens the view, and back', () => {
    const m = new CameraMotion();
    step(m, 0.5, { sliding: true, slideSide: 0, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(m.roll).toBeCloseTo((-4 * Math.PI) / 180, 3);
    expect(m.fov).toBeGreaterThan(5);
    const right = new CameraMotion();
    step(right, 0.5, { sliding: true, slideSide: 1, onGround: true, speed: 9, sprintSpeed: 9 });
    const left = new CameraMotion();
    step(left, 0.5, { sliding: true, slideSide: -1, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(Math.sign(right.roll)).toBe(-Math.sign(left.roll));
    step(m, 0.5, { sliding: false, slideSide: 0, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(Math.abs(m.roll)).toBeLessThan(1e-3);
    expect(m.fov).toBeLessThan(0.05);
  });

  it('bobs only when enabled, on the ground and moving, at most 2.5 cm', () => {
    const m = new CameraMotion();
    step(m, 1, { sliding: false, slideSide: 0, onGround: true, speed: 9, sprintSpeed: 9 });
    expect(m.bob).toBe(-0);
    m.bobEnabled = true;
    let deepest = 0;
    for (let t = 0; t < 60; t++) {
      m.update(1 / 60, { sliding: false, slideSide: 0, onGround: true, speed: 9, sprintSpeed: 9 });
      deepest = Math.min(deepest, m.bob);
    }
    expect(deepest).toBeLessThan(-0.015);
    expect(deepest).toBeGreaterThanOrEqual(-0.025);
    step(m, 1, { sliding: false, slideSide: 0, onGround: false, speed: 9, sprintSpeed: 9 });
    expect(Math.abs(m.bob)).toBeLessThan(1e-3);
  });
});
