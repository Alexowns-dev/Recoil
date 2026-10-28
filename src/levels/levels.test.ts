import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { levels } from './index';
import { computeReachLimits, findUnreachable } from './reach';
import { validateLevel } from './validate';

const limits = computeReachLimits(defaultConfig);

describe('reach limits from the sim', () => {
  it('match the metrics (two charges, sprinting jump)', () => {
    expect(limits.maxRise).toBeGreaterThan(7);
    expect(limits.maxRise).toBeLessThan(8);
    expect(limits.maxGap).toBeCloseTo(5.85, 1); // 9 m/s sprint x 0.65 s airtime (M10)
    expect(limits.jumpHeight).toBeCloseTo(1.06, 2);
    expect(limits.maxBoostGap).toBeGreaterThan(10);
  });
});

describe.each(Object.values(levels))('level $id', (level) => {
  it('passes validation', () => {
    expect(validateLevel(level, defaultConfig.body)).toEqual([]);
  });

  it('has every surface reachable from the spawn', () => {
    expect(findUnreachable(level, limits)).toEqual([]);
  });
});

describe('duel validation', () => {
  it('reports a waypoint link through a wall', () => {
    const duel1 = levels['duel-1']!;
    const blocked = {
      ...duel1,
      boxes: [
        ...duel1.boxes,
        { min: { x: -1, y: 0, z: 7 }, max: { x: 1, y: 3, z: 8 }, material: 'wall' as const },
      ],
    };
    expect(validateLevel(blocked, defaultConfig.body).some((e) => e.startsWith('link 0->8'))).toBe(
      true,
    );
  });
});

describe('reachability check', () => {
  const base: LevelDef = {
    id: 'reach',
    version: 1,
    boxes: [{ min: { x: -10, y: -1, z: -10 }, max: { x: 10, y: 0, z: 10 }, material: 'floor' }],
    spawn: { x: 0, y: 0, z: 0 },
    spawnYaw: 0,
    killY: -20,
    dummies: [],
  };

  it('reports a platform that is too high', () => {
    const level = {
      ...base,
      boxes: [
        ...base.boxes,
        { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 9, z: 2 }, material: 'platform' as const },
      ],
    };
    expect(findUnreachable(level, limits)).toEqual(['box 1 (top 9 m)']);
  });

  it('reports a platform beyond even a recoil long jump', () => {
    const level = {
      ...base,
      boxes: [
        ...base.boxes,
        { min: { x: 30, y: -1, z: 0 }, max: { x: 32, y: 0, z: 2 }, material: 'floor' as const },
      ],
    };
    expect(findUnreachable(level, limits)).toEqual(['box 1 (top 0 m)']);
  });

  it('accepts a high platform next to a wall-kick shaft', () => {
    const level = {
      ...base,
      boxes: [
        ...base.boxes,
        { min: { x: 0, y: 0, z: 0 }, max: { x: 0.5, y: 12, z: 4 }, material: 'wall' as const },
        { min: { x: 3, y: 0, z: 0 }, max: { x: 3.5, y: 12, z: 4 }, material: 'wall' as const },
        {
          min: { x: 3.5, y: 12, z: 0 },
          max: { x: 6, y: 12.5, z: 4 },
          material: 'platform' as const,
        },
      ],
    };
    expect(findUnreachable(level, limits)).toEqual([]);
  });
});
