import { describe, expect, it } from 'vitest';
import { horizontalToVerticalFovDeg, speedFovDeg } from './fov';
import { speedLineStrength } from './speedLines';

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

describe('speedFovDeg', () => {
  it('adds nothing at walking speed and at most 8 deg', () => {
    expect(speedFovDeg(103, 8)).toBe(103);
    expect(speedFovDeg(103, 12)).toBe(103);
    expect(speedFovDeg(103, 18.5)).toBeCloseTo(107, 9);
    expect(speedFovDeg(103, 40)).toBe(111);
  });
});

describe('speedLineStrength', () => {
  it('starts at 15 m/s and is full at 25 m/s', () => {
    expect(speedLineStrength(14.9)).toBe(0);
    expect(speedLineStrength(20)).toBeCloseTo(0.5, 9);
    expect(speedLineStrength(30)).toBe(1);
  });
});
