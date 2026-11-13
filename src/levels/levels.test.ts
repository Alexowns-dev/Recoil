import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { levels } from './index';
import { computeReachLimits, findUnreachable } from './reach';
import { validateLevel } from './validate';
import { createScenario, runUntil } from '../sim/scenario';

const limits = computeReachLimits(defaultConfig);

describe('reach limits from the sim', () => {
  it('match the metrics (two charges, sprinting jump)', () => {
    expect(limits.maxRise).toBeGreaterThan(6.5);
    expect(limits.maxRise).toBeLessThan(7.5);
    expect(limits.maxGap).toBeCloseTo(4.69, 1); // 7.4 m/s sprint x 0.63 s airtime
    expect(limits.jumpHeight).toBeCloseTo(1.05, 2);
    expect(limits.maxBoostGap).toBeGreaterThan(10);
  });
});

describe.each(Object.values(levels))('level $id', (level) => {
  it('passes validation', () => {
    expect(validateLevel(level, defaultConfig.body)).toEqual([]);
  });

  // The island takes about 3 s since its cover (2026-11-13): more under a loaded suite.
  it('has every surface reachable from the spawn', { timeout: 20_000 }, () => {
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
});

describe('jump pads land on something (v2 M25, real sim)', () => {
  const withPads = Object.values(levels).flatMap((level) =>
    (level.pads ?? []).map((pad, i) => ({ level, pad, i })),
  );
  it.each(withPads)('$level.id pad $i', ({ level, pad }) => {
    const s = createScenario({
      ...level,
      spawn: { x: (pad.min.x + pad.max.x) / 2, y: pad.min.y, z: (pad.min.z + pad.max.z) / 2 },
    });
    let left = false;
    runUntil(s, () => {
      if (!s.player.onGround) left = true;
      return left && s.player.onGround;
    });
    // Landed well above the pad, not in the void.
    expect(s.player.onGround).toBe(true);
    if (level.id === 'hollow-farm') expect(s.player.pos.y).toBeCloseTo(pad.min.y + 2.4, 2);
    else expect(s.player.pos.y).toBeGreaterThan(pad.min.y + 3);
  });
});
