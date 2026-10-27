import { describe, expect, it } from 'vitest';
import { TICK_DT } from '../sim/config';
import { FixedLoop } from './loop';

function totalTicks(loop: FixedLoop, frameSeconds: number, frames: number): number {
  let ticks = 0;
  for (let i = 0; i < frames; i++) ticks += loop.advance(frameSeconds);
  return ticks;
}

describe('FixedLoop', () => {
  it('runs 60 ticks per second regardless of frame rate', () => {
    for (const fps of [30, 60, 144, 240]) {
      const ticks = totalTicks(new FixedLoop(TICK_DT, 5), 1 / fps, fps * 10);
      expect(ticks).toBeGreaterThanOrEqual(599);
      expect(ticks).toBeLessThanOrEqual(600);
    }
  });

  it('runs at most 5 ticks per frame and drops the backlog', () => {
    const loop = new FixedLoop(TICK_DT, 5);
    expect(loop.advance(2)).toBe(5);
    expect(loop.alpha).toBe(0);
    expect(loop.advance(TICK_DT)).toBe(1);
  });

  it('keeps alpha within [0, 1)', () => {
    const loop = new FixedLoop(TICK_DT, 5);
    for (let i = 0; i < 500; i++) {
      loop.advance(1 / 144);
      expect(loop.alpha).toBeGreaterThanOrEqual(0);
      expect(loop.alpha).toBeLessThan(1);
    }
  });
});
