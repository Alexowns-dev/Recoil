import { describe, expect, it } from 'vitest';
import { Prng } from './prng';

describe('Prng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = new Prng(42);
    const b = new Prng(42);
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(new Prng(43).next()).not.toBe(seqA[0]);
  });

  it('stays in [0, 1) and spreads evenly', () => {
    const r = new Prng(7);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1);
  });

  it('keeps spread() within 3 sigma', () => {
    const r = new Prng(9);
    for (let i = 0; i < 2000; i++) expect(Math.abs(r.spread(2))).toBeLessThanOrEqual(6);
  });
});
