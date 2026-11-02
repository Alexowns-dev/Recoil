import { describe, expect, it } from 'vitest';
import { arenasFor } from '../levels/arenas';
import { playlist, resolveRandom, voteOptions } from './matchVote';

describe('map vote (v3 M29)', () => {
  it('offers two other maps of the mode and Random', () => {
    for (let i = 0; i < 20; i++) {
      const o = voteOptions('duel-1', 'brawl', false);
      expect(o).toHaveLength(3);
      expect(o[2]!.random).toBe(true);
      expect(o[0]!.level).not.toBe(o[1]!.level);
      for (const pick of o.slice(0, 2)) {
        expect(pick.level).not.toBe('duel-1');
        expect(arenasFor('brawl').some((a) => a.level.id === pick.level)).toBe(true);
      }
    }
  });

  it('offers the map again only when the mode has no other (Team Deathmatch)', () => {
    const o = voteOptions('freighter', 'tdm', false);
    expect(o.slice(0, 2).map((x) => x.level).sort()).toEqual(['foundry', 'freighter']);
  });

  it('Quick Play mixes every map in every mode it is made for', () => {
    const list = playlist('duel', true);
    expect(new Set(list.map((o) => o.mode))).toEqual(new Set(['duel', 'brawl', 'tdm']));
    expect(list.some((o) => o.level === 'freighter' && o.mode === 'duel')).toBe(false);
    const o = voteOptions('foundry', 'tdm', true);
    expect(o.slice(0, 2).every((x) => !(x.level === 'foundry' && x.mode === 'tdm'))).toBe(true);
  });

  it('a won Random is a match that was not on the cards', () => {
    const o = voteOptions('duel-2', 'duel', false);
    for (let i = 0; i < 20; i++) {
      const r = resolveRandom(o, 'duel', false);
      expect(o.some((x) => x.level === r.level && x.mode === r.mode)).toBe(false);
    }
  });
});
