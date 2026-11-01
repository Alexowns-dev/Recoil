import { levels } from '../levels';
import { TICK_RATE } from '../sim/config';
import type { GunColors } from '../render/gunModels';
import { loadAimBest } from './modes/aimTraining';
import { loadProfile, type Profile } from './profile';
import { medalFor, RecordStore } from './records';
import { levelFor } from './xp';

/** Everything unlocks are checked against (M17). */
export interface Progress {
  profile: Profile;
  /** A gold medal on any time trial. */
  goldMedal: boolean;
  /** Best flick score in aim training (0 if none). */
  flickBest: number;
}

export interface Skin {
  id: string;
  name: string;
  /** Null: the active style's own weapon colors. */
  colors: GunColors | null;
  /** Colors run through the spectrum and the core pulses (M22). */
  animated?: boolean;
  /** How to unlock it (null: always available). */
  unlock: {
    label: string;
    /** [current, goal] for a progress bar. */
    progress: (p: Progress) => [number, number];
  } | null;
}

const level = (p: Progress): number => levelFor(p.profile.xp).level;
const wonAtLeast = (p: Progress, from: 'medium' | 'hard' | 'insane'): number => {
  const w = p.profile.wins;
  const n =
    from === 'medium'
      ? w.medium + w.hard + w.insane
      : from === 'hard'
        ? w.hard + w.insane
        : w.insane;
  return Math.min(1, n);
};

/**
 * Weapon skins (redone in v2 M26, Valorant-like: a clean body, a contrasting trim and a
 * glowing core): colors for body, frame, trim and core of every gun. `sandstone` stays
 * the id of the default so stored choices keep working.
 */
export const SKINS: readonly Skin[] = [
  { id: 'sandstone', name: 'Standard', colors: null, unlock: null },
  {
    id: 'carbon',
    name: 'Carbon',
    colors: { light: 0x2b2e33, dark: 0x16181b, metal: 0x8e959e, core: 0x3fe0ff },
    unlock: null,
  },
  {
    id: 'arctic',
    name: 'Arctic',
    colors: { light: 0xe9eef2, dark: 0x8d98a2, metal: 0xcfd6dc, core: 0x6fd0ff },
    unlock: { label: 'Defeat 10 opponents', progress: (p) => [p.profile.kills, 10] },
  },
  {
    id: 'toxic',
    name: 'Toxic',
    colors: { light: 0x2a2d2b, dark: 0x141615, metal: 0x9dff3a, core: 0x6dff5a },
    unlock: { label: 'Win a duel against Medium', progress: (p) => [wonAtLeast(p, 'medium'), 1] },
  },
  {
    id: 'oni',
    name: 'Oni',
    colors: { light: 0xb3262c, dark: 0x1a1214, metal: 0xf0ece4, core: 0xff3b3b },
    unlock: { label: 'Land 25 headshots', progress: (p) => [p.profile.headshots, 25] },
  },
  {
    id: 'circuit',
    name: 'Circuit',
    colors: { light: 0x10232b, dark: 0x081419, metal: 0x26d3c4, core: 0x40fff0 },
    unlock: { label: 'Reach level 5', progress: (p) => [Math.min(level(p), 5), 5] },
  },
  {
    id: 'neon',
    name: 'Neon Pulse',
    colors: { light: 0x1b1840, dark: 0x0d0b22, metal: 0xff3fb4, core: 0x40e0ff },
    unlock: { label: 'Score 25 in Flick aim training', progress: (p) => [p.flickBest, 25] },
  },
  {
    id: 'phantom',
    name: 'Phantom',
    colors: { light: 0x1a1420, dark: 0x0c090f, metal: 0xc8ccd8, core: 0xa45cff },
    unlock: {
      label: 'Earn a gold medal in a time trial',
      progress: (p) => [p.goldMedal ? 1 : 0, 1],
    },
  },
  {
    id: 'prime',
    name: 'Prime',
    colors: { light: 0xf2efe8, dark: 0x2a2620, metal: 0xe2b448, core: 0xffd36b },
    unlock: { label: 'Win a duel against Hard', progress: (p) => [wonAtLeast(p, 'hard'), 1] },
  },
  {
    id: 'solar',
    name: 'Solar',
    colors: { light: 0xf6f1e7, dark: 0x3a2a20, metal: 0xff8a2a, core: 0xffb347 },
    unlock: { label: 'Reach level 10', progress: (p) => [Math.min(level(p), 10), 10] },
  },
  {
    id: 'dragonfire',
    name: 'Dragonfire',
    colors: { light: 0x3a0f0c, dark: 0x150605, metal: 0xe8a33a, core: 0xff4a1a },
    unlock: { label: 'Win a duel against Insane', progress: (p) => [wonAtLeast(p, 'insane'), 1] },
  },
  {
    id: 'ascendant',
    name: 'Ascendant',
    colors: { light: 0x1c1330, dark: 0x0b0716, metal: 0xff4fd8, core: 0x40f0ff },
    animated: true,
    unlock: {
      label: 'Beat Insane on Plaza, Twin Spires and Sky Crown',
      progress: (p) => [insaneArenas(p), LEGENDARY_ARENAS.length],
    },
  },
];

/**
 * The three duel arenas of the legendary skin (fixed in v2 M24: a new arena must not take
 * an unlocked skin away again).
 */
const LEGENDARY_ARENAS = ['duel-1', 'duel-2', 'duel-3'];

/** Arenas of the legendary skin where Insane was beaten. */
function insaneArenas(p: Progress): number {
  return LEGENDARY_ARENAS.filter((id) => p.profile.insaneArenas.includes(id)).length;
}

export function isUnlocked(skin: Skin, p: Progress): boolean {
  if (!skin.unlock) return true;
  const [current, goal] = skin.unlock.progress(p);
  return current >= goal;
}

/** The selected skin if it is unlocked, else the default. */
export function activeSkin(p: Progress): Skin {
  const chosen = SKINS.find((s) => s.id === p.profile.skin);
  return chosen && isUnlocked(chosen, p) ? chosen : (SKINS[0] as Skin);
}

/** Reads the profile, time-trial records and aim-training bests from this browser. */
export function loadProgress(): Progress {
  const records = new RecordStore();
  const goldMedal = Object.values(levels).some((level) => {
    if (!level.course) return false;
    const best = records.load(level);
    return best !== null && medalFor(best.ticks / TICK_RATE, level.course.medals) === 'gold';
  });
  return { profile: loadProfile(), goldMedal, flickBest: loadAimBest('flick') ?? 0 };
}
