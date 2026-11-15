import { levels } from '../levels';
import { TICK_RATE } from '../sim/config';
import { loadAimBest } from './modes/aimTraining';
import { loadProfile, type Profile } from './profile';
import { medalFor, RecordStore } from './records';
import { levelFor } from './xp';

/** What the old (M17 to v2 M26) skin unlocks were checked against. */
export interface Progress {
  profile: Profile;
  /** A gold medal on any time trial. */
  goldMedal: boolean;
  /** Best flick score in aim training (0 if none). */
  flickBest: number;
}

const level = (p: Progress): number => levelFor(p.profile.xp).level;
const wins = (p: Progress, from: 'medium' | 'hard' | 'insane'): number => {
  const w = p.profile.wins;
  if (from === 'medium') return w.medium + w.hard + w.insane;
  return from === 'hard' ? w.hard + w.insane : w.insane;
};
const LEGENDARY_ARENAS = ['duel-1', 'duel-2', 'duel-3'];

/**
 * The unlock rules of the skins before the locker milestone (2026-11-15). Only used once,
 * to carry over what a player had already unlocked: skins now come from the daily shop and
 * from contracts.
 */
const LEGACY: Record<string, (p: Progress) => boolean> = {
  arctic: (p) => p.profile.kills >= 10,
  toxic: (p) => wins(p, 'medium') >= 1,
  oni: (p) => p.profile.headshots >= 25,
  circuit: (p) => level(p) >= 5,
  neon: (p) => p.flickBest >= 25,
  phantom: (p) => p.goldMedal,
  prime: (p) => wins(p, 'hard') >= 1,
  solar: (p) => level(p) >= 10,
  dragonfire: (p) => wins(p, 'insane') >= 1,
  ascendant: (p) => LEGENDARY_ARENAS.every((id) => p.profile.insaneArenas.includes(id)),
};

/** Skin ids the old rules had unlocked. */
export function legacyUnlocked(p: Progress): string[] {
  return Object.keys(LEGACY).filter((id) => LEGACY[id]?.(p));
}

/** Reads the profile, time-trial records and aim-training bests from this browser. */
export function loadProgress(): Progress {
  const records = new RecordStore();
  const goldMedal = Object.values(levels).some((l) => {
    if (!l.course) return false;
    const best = records.load(l);
    return best !== null && medalFor(best.ticks / TICK_RATE, l.course.medals) === 'gold';
  });
  return { profile: loadProfile(), goldMedal, flickBest: loadAimBest('flick') ?? 0 };
}

/** What the old rules unlocked and which skin was worn: the loadout's starting point. */
export function legacyLoadout(): { unlocked: string[]; equipped: string } {
  const p = loadProgress();
  return { unlocked: legacyUnlocked(p), equipped: p.profile.skin };
}
