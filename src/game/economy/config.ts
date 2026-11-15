import type { BotLevel } from '../../sim/config';

/** Rarity tiers of skins and robot finishes (locker milestone, 2026-11-15). */
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary'];

/**
 * Every value of the points economy ("Bolts"), in one place. Meta game only: nothing here
 * reaches the sim. Proposed in the locker plan and approved by the user on 2026-11-15.
 */
export const ECONOMY = {
  /** A finished match in a fight mode (duel, Brawl, TDM, Battle Royale, online). */
  matchPlayed: 20,
  kill: 5,
  /** On top of `kill` when the killing shot hit the head. */
  headshotKill: 3,
  duelWin: { easy: 10, medium: 25, hard: 45, insane: 75 } as Record<BotLevel, number>,
  /** Brawl 1st, 2nd, 3rd place. */
  brawlPlace: [50, 30, 15] as readonly number[],
  tdmWin: 40,
  royaleWin: 150,
  royaleTop3: 80,
  royaleTop10: 40,
  /** Online duel against a person (a server bot pays like an offline duel of its level). */
  onlinePlayed: 30,
  onlineWin: 60,
  trialFinish: 10,
  trialFinishesPerDay: 10,
  /** First medal of each kind on each course, once. */
  medal: { bronze: 50, silver: 100, gold: 200 } as Record<string, number>,
  aimRound: 5,
  aimRoundsPerDay: 20,
  firstWinOfDay: 100,
  /** First look into the daily shop each day (2026-11-15: 0 -> 50). */
  dailyVisit: 50,
  /** One-time start credit, plus this much per player level for existing players. */
  welcome: 500,
  welcomePerLevel: 25,
  /** Gun skin prices (one gun each) and robot finish prices. */
  gunPrice: { common: 300, rare: 700, epic: 1500, legendary: 3000 } as Record<Rarity, number>,
  robotPrice: { common: 400, rare: 900, epic: 1800, legendary: 3500 } as Record<Rarity, number>,
  /** Daily shop: chances of the featured slot and of the four regular gun slots. */
  featuredOdds: { common: 0, rare: 0.15, epic: 0.6, legendary: 0.25 } as Record<Rarity, number>,
  regularOdds: { common: 0.45, rare: 0.4, epic: 0.15, legendary: 0 } as Record<Rarity, number>,
  robotOdds: { common: 0.4, rare: 0.35, epic: 0.18, legendary: 0.07 } as Record<Rarity, number>,
  regularSlots: 4,
  /** Kills from at least this far count as long shots (m). */
  longShot: 50,
  /** Ledger entries kept for the locker's "last earnings" list. */
  ledgerSize: 30,
} as const;
