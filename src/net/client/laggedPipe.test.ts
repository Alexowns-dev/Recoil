import { describe, expect, it } from 'vitest';
import type { ClientMsg, ServerMsg } from '../protocol';
import { LaggedPipe, lagFromUrl } from './laggedPipe';

describe('lagged pipe (?lag=)', () => {
  it('delays both directions within lag +- jitter and keeps the order', () => {
    let now = 0;
    const out: [number, number][] = [];
    const inc: [number, number][] = [];
    const pipe = new LaggedPipe(
      80,
      20,
      7,
      (m) => out.push([(m as { id: number }).id, now]),
      (m) => inc.push([(m as { id: number }).id, now]),
      () => now,
    );
    for (now = 0; now < 2000; now++) {
      if (now % 10 === 0 && now < 1000) {
        pipe.send({ t: 'ping', id: now } as ClientMsg);
        pipe.receive({ t: 'pong', id: now, serverTick: 0 } as ServerMsg);
      }
      pipe.pump();
    }
    for (const list of [out, inc]) {
      expect(list).toHaveLength(100);
      expect(list.map(([id]) => id)).toEqual([...list.map(([id]) => id)].sort((a, b) => a - b));
      for (const [id, at] of list) {
        // Order is kept, so a message may wait for a slower one before it (up to +2 x jitter).
        expect(at - id).toBeGreaterThanOrEqual(60);
        expect(at - id).toBeLessThanOrEqual(141);
      }
    }
  });

  it('reads lag and jitter from the URL, clamped', () => {
    expect(lagFromUrl('?online=bot-medium')).toBeNull();
    expect(lagFromUrl('?lag=80&jitter=20')).toEqual({ lagMs: 80, jitterMs: 20 });
    expect(lagFromUrl('?lag=80')).toEqual({ lagMs: 80, jitterMs: 0 });
    expect(lagFromUrl('?lag=5000&jitter=9000')).toEqual({ lagMs: 1000, jitterMs: 1000 });
    expect(lagFromUrl('?lag=abc')).toBeNull();
    expect(lagFromUrl('?lag=-5')).toBeNull();
  });
});
