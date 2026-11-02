import { describe, expect, it } from 'vitest';
import { LandingDip } from './landingDip';

describe('landing dip', () => {
  const peakOf = (impact: number): { peak: number; after: number } => {
    const dip = new LandingDip();
    dip.kick(impact);
    let peak = 0;
    for (let t = 0; t < 30; t++) {
      dip.update(1 / 60);
      peak = Math.min(peak, dip.offset);
    }
    return { peak, after: dip.offset };
  };

  it('ignores normal jump landings', () => {
    expect(peakOf(6.5).peak).toBe(0);
  });

  it('dips a little deeper on harder landings, at most 5 cm, and is back fast (v3 M29)', () => {
    const soft = peakOf(10);
    const hard = peakOf(40);
    expect(soft.peak).toBeLessThan(-0.01);
    expect(hard.peak).toBeLessThan(soft.peak);
    expect(hard.peak).toBeGreaterThan(-0.055);
    expect(Math.abs(hard.after)).toBeLessThan(0.002); // back after 0.5 s
  });

  it('can be switched off', () => {
    const dip = new LandingDip();
    dip.enabled = false;
    dip.kick(30);
    dip.update(0.1);
    expect(dip.offset).toBe(0);
  });
});
