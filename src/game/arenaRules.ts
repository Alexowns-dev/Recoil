import { ARENA_ROUND_SECONDS, type GameConfig } from '../sim/config';

/** Resolve once before a live match; recorded configs and custom test sessions stay intact. */
export function applyArenaRoundTimes(config: GameConfig, levelId: string): void {
  const times = ARENA_ROUND_SECONDS[levelId];
  if (!times) return;
  config.rules.duelDuration = times.duel;
  config.rules.brawlDuration = times.brawl;
  config.rules.tdmDuration = times.tdm;
}
