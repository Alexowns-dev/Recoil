import { expect, it } from 'vitest';
import { ARENAS, arenasFor, tdmTeamSizeFor } from './arenas';
import { BrawlMatch } from '../game/brawlMatch';
import { TdmMatch } from '../game/tdmMatch';
import { botDifficulties, cloneConfig, defaultConfig } from '../sim/config';

it('all seven arenas support duel and Brawl, only the four largest host TDM', () => {
  expect(arenasFor('duel')).toHaveLength(7);
  expect(arenasFor('brawl')).toHaveLength(7);
  expect(arenasFor('tdm').map((a) => a.level.id)).toEqual([
    'foundry',
    'freighter',
    'hollow-farm',
    'skyline-hotel',
  ]);
  expect(ARENAS.map((a) => a.brawlBots)).toEqual([4, 5, 6, 8, 10, 9, 10]);
  expect(arenasFor('tdm').map((a) => tdmTeamSizeFor(a.level.id))).toEqual([5, 6, 5, 5]);
});

it('every configured population starts on distinct spawns with complete teams', () => {
  for (const arena of ARENAS) {
    const matches = [
      new BrawlMatch(
        arena.level,
        cloneConfig(defaultConfig),
        botDifficulties.hard,
        arena.brawlBots,
        1,
      ),
    ];
    const tdm = arena.tdmTeamSize
      ? new TdmMatch(
          arena.level,
          cloneConfig(defaultConfig),
          botDifficulties.hard,
          1,
          undefined,
          arena.tdmTeamSize,
        )
      : null;
    for (const match of tdm ? [...matches, tdm] : matches) {
      const entities = match.session.world.entities;
      const spots = new Set(entities.map((e) => `${e.pos.x},${e.pos.y},${e.pos.z}`));
      expect(spots.size, arena.name).toBe(entities.length);
    }
    if (tdm)
      for (const team of [0, 1])
        expect(tdm.mode.scores.filter((s) => s.team === team)).toHaveLength(arena.tdmTeamSize!);
  }
});
