import { describe, expect, it } from 'vitest';
import {
  ANGLE_STEPS,
  MAX_PITCH_STEPS,
  clampMove,
  dequantizeAngle,
  quantizePitch,
  quantizeYaw,
} from './input';

describe('angle quantization', () => {
  it('round-trips within half a step', () => {
    const halfStep = Math.PI / ANGLE_STEPS;
    for (const rad of [0, 0.1234, 1, 2.5, 3.1, 6]) {
      expect(Math.abs(dequantizeAngle(quantizeYaw(rad)) - rad)).toBeLessThanOrEqual(halfStep);
    }
  });

  it('wraps yaw into [0, 65535]', () => {
    expect(quantizeYaw(-0.001)).toBeGreaterThan(ANGLE_STEPS - 20);
    expect(quantizeYaw(2 * Math.PI)).toBe(0);
    expect(quantizeYaw(4 * Math.PI + 1)).toBe(quantizeYaw(1));
  });

  it('clamps pitch to +-89 deg', () => {
    expect(quantizePitch(Math.PI)).toBe(MAX_PITCH_STEPS);
    expect(quantizePitch(-Math.PI)).toBe(-MAX_PITCH_STEPS);
    expect((dequantizeAngle(MAX_PITCH_STEPS) * 180) / Math.PI).toBeCloseTo(89, 2);
  });

  it('clamps movement axes to -1, 0, 1', () => {
    expect([clampMove(5), clampMove(-0.2), clampMove(0)]).toEqual([1, -1, 0]);
  });
});
