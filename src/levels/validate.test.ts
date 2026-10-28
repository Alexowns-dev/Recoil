import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { testRoom } from './testRoom';
import { validateLevel } from './validate';

describe('validateLevel', () => {
  it('accepts the test room', () => {
    expect(validateLevel(testRoom, defaultConfig.body)).toEqual([]);
  });

  it('rejects an inverted box', () => {
    const level: LevelDef = {
      ...testRoom,
      boxes: [{ min: { x: 1, y: 0, z: 0 }, max: { x: 0, y: 1, z: 1 }, material: 'wall' }],
    };
    expect(validateLevel(level, defaultConfig.body)).toContain(
      'box 0: min must be smaller than max on every axis',
    );
  });

  it('rejects a dummy inside geometry', () => {
    const level: LevelDef = { ...testRoom, dummies: [{ x: 5, y: 0, z: -7 }] };
    expect(validateLevel(level, defaultConfig.body).some((e) => e.startsWith('dummy 0'))).toBe(
      true,
    );
  });

  it('rejects a spawn inside geometry', () => {
    const level: LevelDef = { ...testRoom, spawn: { x: 5, y: 0, z: -7 } };
    expect(
      validateLevel(level, defaultConfig.body).some((e) => e.startsWith('spawn intersects')),
    ).toBe(true);
  });
});
