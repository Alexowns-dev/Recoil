import { levels } from '../levels';
import { TICK_RATE } from '../sim/config';
import type { GunColors } from '../render/gunModels';
import { loadAimBest } from './modes/aimTraining';
import { loadProfile, type Profile } from './profile';
import { medalFor, RecordStore } from './records';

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

/** Weapon skins: colors for stone, frame, brass and the glowing core of all three guns. */
export const SKINS: readonly Skin[] = [
  { id: 'sandstone', name: 'Sandstone', colors: null, unlock: null },
  {
    id: 'obsidian',
    name: 'Obsidian',
    colors: { light: 0x2a2b31, dark: 0x111215, metal: 0x70747e, core: 0xb26bff },
    unlock: null,
  },
  {
    id: 'ivory',
    name: 'Ivory',
    colors: { light: 0xe6dfd0, dark: 0x8a7f6c, metal: 0xc8a24a, core: 0xfff3d6 },
    unlock: { label: 'Defeat 10 opponents', progress: (p) => [p.profile.kills, 10] },
  },
  {
    id: 'jade',
    name: 'Jade',
    colors: { light: 0x2f6b55, dark: 0x173a2e, metal: 0xd4b06a, core: 0x6dffb5 },
    unlock: {
      label: 'Win a duel against Medium',
      progress: (p) => {
        const w = p.profile.wins;
        return [Math.min(1, w.medium + w.hard + w.insane), 1];
      },
    },
  },
  {
    id: 'crimson',
    name: 'Crimson',
    colors: { light: 0x7a1f24, dark: 0x2a0d10, metal: 0x2b2b30, core: 0xff4d4d },
    unlock: { label: 'Land 25 headshots', progress: (p) => [p.profile.headshots, 25] },
  },
  {
    id: 'frost',
    name: 'Frost',
    colors: { light: 0xbcd7e6, dark: 0x3b5566, metal: 0xe8f4ff, core: 0x7fe7ff },
    unlock: { label: 'Score 25 in Flick aim training', progress: (p) => [p.flickBest, 25] },
  },
  {
    id: 'prism',
    name: 'Prism',
    colors: { light: 0x24253a, dark: 0x0d0e18, metal: 0xff4fd8, core: 0x40f0ff },
    unlock: {
      label: 'Earn a gold medal in a time trial',
      progress: (p) => [p.goldMedal ? 1 : 0, 1],
    },
  },
  {
    id: 'royal',
    name: 'Royal',
    colors: { light: 0x3a2a5e, dark: 0x1a1230, metal: 0xf2c14e, core: 0xffd86b },
    unlock: {
      label: 'Win a duel against Hard',
      progress: (p) => [Math.min(1, p.profile.wins.hard + p.profile.wins.insane), 1],
    },
  },
  {
    id: 'inferno',
    name: 'Inferno',
    colors: { light: 0x2a1410, dark: 0x120806, metal: 0xff7a1a, core: 0xff3b1f },
    unlock: {
      label: 'Win a duel against Insane',
      progress: (p) => [Math.min(1, p.profile.wins.insane), 1],
    },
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
