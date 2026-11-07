import { describe, expect, it } from 'vitest';
import { ARENAS } from '../levels/arenas';
import { cloneConfig, defaultConfig } from '../sim/config';
import { Room } from '../server/room';
import { applyArenaRoundTimes } from './arenaRules';

describe('arena round limits', () => {
  it.each(ARENAS)('uses the approved limits in $name and in its online room', ({ level }) => {
    const expected =
      level.id === 'duel-1' || level.id === 'duel-2'
        ? [120, 300, 600]
        : level.id === 'duel-3'
          ? [180, 360, 600]
          : [240, 480, 600];
    const config = cloneConfig(defaultConfig);
    applyArenaRoundTimes(config, level.id);
    expect([
      config.rules.duelDuration,
      config.rules.brawlDuration,
      config.rules.tdmDuration,
    ]).toEqual(expected);
    const room = new Room('123456', level, cloneConfig(defaultConfig));
    expect(room.config.rules).toEqual(config.rules);
    expect(defaultConfig.rules.duelDuration).toBe(60);
  });

  it('keeps practice and custom level limits intact', () => {
    const config = cloneConfig(defaultConfig);
    config.rules.duelDuration = 17;
    applyArenaRoundTimes(config, 'playground');
    expect(config.rules.duelDuration).toBe(17);
  });
});
