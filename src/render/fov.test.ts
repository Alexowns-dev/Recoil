import { describe, expect, it } from 'vitest';
import { horizontalToVerticalFovDeg } from './fov';

describe('horizontalToVerticalFovDeg', () => {
  it('is the identity at aspect 1', () => {
    expect(horizontalToVerticalFovDeg(90, 1)).toBeCloseTo(90, 10);
  });

  it('converts 103 deg horizontal at 16:9', () => {
    // 2 * atan(tan(51.5 deg) / (16/9)) = 70.53 deg
    expect(horizontalToVerticalFovDeg(103, 16 / 9)).toBeCloseTo(70.53, 2);
  });

  it('gives a smaller vertical FOV on wider screens', () => {
    expect(horizontalToVerticalFovDeg(103, 21 / 9)).toBeLessThan(
      horizontalToVerticalFovDeg(103, 16 / 9),
    );
  });
});
