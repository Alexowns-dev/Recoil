import type { BotLevel } from '../sim/config';
import { loadProfile, updateProfile } from './profile';
import { markRewards } from './economy/rewards';

/** XP per deed (v2 M26): small and simple, everything counts a little. */
export const XP = {
  kill: 10,
  headshot: 5,
  duelWin: { easy: 30, medium: 50, hard: 75, insane: 100 } as Record<BotLevel, number>,
  duelPlayed: 15,
  brawlPlayed: 20,
  /** 1st, 2nd, 3rd place in a Brawl. */
  brawlPlace: [60, 40, 25],
  /** Team Deathmatch (v3 M28): played, won, each assist. */
  tdmPlayed: 25,
  tdmWin: 60,
  assist: 5,
  trialFinish: 20,
  medal: { gold: 40, silver: 25, bronze: 15 } as Record<string, number>,
  aimRound: 10,
};

export interface LevelInfo {
  level: number;
  /** XP into the current level and needed for the next. */
  into: number;
  need: number;
}

/** Level 1 needs 100 XP to the next, every level 50 more. */
export function levelFor(xp: number): LevelInfo {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  let need = 100;
  while (left >= need) {
    left -= need;
    level++;
    need += 50;
  }
  return { level, into: left, need };
}

export function addXp(amount: number): void {
  if (amount <= 0) return;
  updateProfile((p) => {
    p.xp += amount;
  });
}

/** XP at the start of the current round (what a result screen shows as gained). */
let roundStart = loadProfile().xp;

export function markRound(): void {
  roundStart = loadProfile().xp;
  markRewards();
}

/** XP gained since `markRound`, and the level now. */
export function roundGain(): { gained: number; info: LevelInfo; before: LevelInfo } {
  const xp = loadProfile().xp;
  return { gained: xp - roundStart, info: levelFor(xp), before: levelFor(roundStart) };
}
