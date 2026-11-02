import { describe, expect, it } from 'vitest';
import { runNetDuel } from './testing/netHarness';

describe('online client over a simulated network', () => {
  it('predicts its own movement exactly: no corrections without hits (80 +- 20 ms)', () => {
    const { clients, lateInputs, room } = runNetDuel({
      seconds: 10,
      latencyMs: 80,
      jitterMs: 20,
      seed: 1,
      shooting: false,
    });
    expect(room.isStarted).toBe(true);
    expect(lateInputs).toBe(0);
    for (const c of clients) {
      expect(c.started).toBe(true);
      expect(c.corrections).toEqual([]);
    }
  });

  it('agrees with the server on the score', () => {
    // Hard bots: these tests need action, the netcode does not care how good the bots are.
    // Bot-vs-bot duels can end 0:0, so take the first seed with points (deterministic).
    const run = (seed: number) =>
      runNetDuel({ seconds: 60, latencyMs: 80, jitterMs: 20, seed, botLevel: 'hard' });
    let result = run(9);
    for (const seed of [3, 4, 5, 6, 7]) {
      if (result.room.mode.scores[0] + result.room.mode.scores[1] > 0) break;
      result = run(seed);
    }
    const { clients, room } = result;
    // The last snapshot is at most one round trip old.
    for (const c of clients) {
      const own = room.mode.scores[c.you as 0 | 1];
      const theirs = room.mode.scores[(1 - c.you) as 0 | 1];
      expect(c.scores[0] + c.scores[1]).toBeGreaterThan(0);
      expect(Math.abs(c.scores[0] - own)).toBeLessThanOrEqual(1);
      expect(Math.abs(c.scores[1] - theirs)).toBeLessThanOrEqual(1);
    }
  });

  it('corrects only for explained reasons (hits, deaths/respawns, late inputs)', () => {
    const { clients } = runNetDuel({
      seconds: 30,
      latencyMs: 80,
      jitterMs: 20,
      seed: 3,
      botLevel: 'hard',
    });
    const all = clients.flatMap((c) => c.corrections);
    expect(all.some((c) => c.cause === 'hit')).toBe(true);
    expect(all.filter((c) => c.cause === 'other')).toEqual([]);
  });

  it('plays against a server bot with only explained corrections (80 +- 20 ms)', () => {
    const { clients, room } = runNetDuel({
      seconds: 60,
      latencyMs: 80,
      jitterMs: 20,
      // v3 M29: seed 3 became a 60 s stand-off with the slower, more careful bots.
      seed: 4,
      serverBot: 'hard',
      botLevel: 'hard',
    });
    const [c] = clients;
    expect(clients).toHaveLength(1);
    expect(c!.started).toBe(true);
    expect(room.mode.scores[0] + room.mode.scores[1]).toBeGreaterThan(0);
    expect(c!.corrections.filter((x) => x.cause === 'other')).toEqual([]);
  });

  it('explains corrections after a stalled tab (inputs arrive too late)', () => {
    // A bot that happens to stand still during the stall causes no corrections: take the
    // first seed where it moves (deterministic).
    const run = (seed: number) =>
      runNetDuel({
        seconds: 12,
        latencyMs: 80,
        jitterMs: 20,
        seed,
        shooting: false,
        stall: { atMs: 6000, ms: 400 },
      });
    let result = run(6);
    for (const seed of [1, 2, 3, 4, 5, 7, 8]) {
      if (result.clients[0]!.corrections.some((c) => c.cause === 'late')) break;
      result = run(seed);
    }
    const { clients, lateInputs } = result;
    const own = clients[0]!.corrections;
    expect(lateInputs).toBeGreaterThan(0);
    expect(own.some((c) => c.cause === 'late')).toBe(true);
    expect(own.filter((c) => c.cause === 'other')).toEqual([]);
  });
});
