import { describe, expect, it } from 'vitest';
import { arenasFor } from '../levels/arenas';
import { resolveRandom, voteOptions } from './matchVote';

describe('map vote (v3 M29)', () => {
  it('offers two other maps of the mode and Random', () => {
    for (let i = 0; i < 20; i++) {
      const o = voteOptions('duel-1', 'brawl');
      expect(o).toHaveLength(3);
      expect(o[2]!.random).toBe(true);
      expect(o[0]!.level).not.toBe(o[1]!.level);
      for (const pick of o.slice(0, 2)) {
        expect(pick.level).not.toBe('duel-1');
        expect(arenasFor('brawl').some((a) => a.level.id === pick.level)).toBe(true);
      }
    }
  });

  it('Team Deathmatch offers two other maps (v3 M31: there are enough now)', () => {
    const o = voteOptions('freighter', 'tdm')
      .slice(0, 2)
      .map((x) => x.level);
    expect(o).toHaveLength(2);
    expect(o).not.toContain('freighter');
    expect(new Set(o).size).toBe(2);
  });

  it('a won Random is a map that was not on the cards', () => {
    const o = voteOptions('duel-2', 'brawl');
    for (let i = 0; i < 20; i++) {
      const r = resolveRandom(o, 'brawl');
      expect(o.some((x) => x.level === r.level)).toBe(false);
    }
  });
});
