import { describe, expect, it } from 'vitest';
import { loudness, muffle, reachOf } from './hearing';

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
