import { describe, expect, it } from 'vitest';
import {
  behindness,
  lateral,
  loudness,
  muffle,
  nearMix,
  reachOf,
  shade,
  shadeGain,
  wetness,
} from './hearing';

describe('hearing by distance (v4 M36)', () => {
  it('is loud nearby, fades and goes silent at each sound reach', () => {
    const step = reachOf('enemyStep');
    const sniper = reachOf('enemySniper');
    expect(loudness(1, step)).toBeGreaterThan(0.8);
    expect(loudness(15, step)).toBeLessThan(loudness(5, step));
    expect(loudness(step.far, step)).toBe(0);
    expect(loudness(60, step)).toBe(0);
    // A sniper carries much further than a step.
    expect(loudness(100, sniper)).toBeGreaterThan(0.05);
    expect(loudness(100, reachOf('enemyShot'))).toBeLessThan(loudness(100, sniper));
  });

  it('gets duller with distance', () => {
    const shot = reachOf('enemyShot');
    expect(muffle(5, shot)).toBeGreaterThan(muffle(80, shot));
    expect(muffle(shot.far, shot)).toBeGreaterThan(500);
  });
});

describe('direction and distance cues (2026-11-14)', () => {
  it('fades shots from the near layer into the far one', () => {
    const shot = reachOf('enemyShot');
    expect(shot.layer).toBe('enemyShotFar');
    expect(nearMix(10, shot)).toBe(1);
    expect(nearMix(50, shot)).toBeGreaterThan(0);
    expect(nearMix(50, shot)).toBeLessThan(1);
    expect(nearMix(100, shot)).toBe(0);
    expect(reachOf('enemyStep').layer).toBeUndefined();
  });

  it('keeps more room than bang far away', () => {
    const shot = reachOf('enemyShot');
    expect(wetness(2, shot)).toBeLessThan(1);
    expect(wetness(120, shot)).toBeGreaterThan(2 * wetness(2, shot));
  });

  it('tells behind from in front (looking along -z)', () => {
    expect(behindness(0, -10, 0, -1)).toBe(0);
    expect(behindness(0, 10, 0, -1)).toBeCloseTo(1);
    expect(behindness(10, 0, 0, -1)).toBeCloseTo(0);
    expect(behindness(5, 5, 0, -1)).toBeCloseTo(Math.SQRT1_2);
    // Right on top of the listener: no direction.
    expect(behindness(0.1, 0.1, 0, -1)).toBe(0);
  });

  it('darkens sounds behind and behind walls, and walls make them quieter', () => {
    expect(shade(18000, 0, 0)).toBe(18000);
    expect(shade(18000, 1, 0)).toBe(4500);
    expect(shade(18000, 0, 1)).toBe(900);
    expect(shade(18000, 0, 0.5)).toBeGreaterThan(900);
    expect(shade(600, 1, 1)).toBe(600); // already darker than both
    expect(shadeGain(0)).toBe(1);
    expect(shadeGain(1)).toBeCloseTo(0.56);
  });

  it('knows left from right (looking along -z, right is +x)', () => {
    expect(lateral(10, 0, 0, -1)).toBeCloseTo(1);
    expect(lateral(-10, 0, 0, -1)).toBeCloseTo(-1);
    expect(lateral(0, -10, 0, -1)).toBeCloseTo(0);
    expect(lateral(0, 10, 0, -1)).toBeCloseTo(0);
    // Looking along +x, right is +z.
    expect(lateral(0, 10, 1, 0)).toBeCloseTo(1);
  });
});
