import type { LevelDef } from '../sim/types';
import { duel1 } from './duel1';
import { duel2 } from './duel2';
import { duel3 } from './duel3';
import { foundry } from './foundry';
import { freighter } from './freighter';
import { hollowFarm } from './hollowFarm';
import { royale } from './royale';
import { skylineHotel } from './skylineHotel';

/** The fights a map is made for (v3 M28: the big ones host Team Deathmatch). */
export type ArenaMode = 'duel' | 'brawl' | 'tdm';

/** Menu facts about a duel arena (M21). */
export interface ArenaInfo {
  level: LevelDef;
  name: string;
  size: 'Small' | 'Medium' | 'Large' | 'Huge';
  mood: string;
  blurb: string;
  /** Bots in a Brawl here (v2 M24 playtest: fewer on the smaller maps). */
  brawlBots: number;
  tdmTeamSize?: number;
  modes: readonly ArenaMode[];
}

export const ARENAS: readonly ArenaInfo[] = [
  {
    level: duel1,
    name: 'Plaza',
    size: 'Small',
    mood: 'Noon',
    blurb: 'Tight and fast. Open edges everywhere: every hit can be a ring-out.',
    brawlBots: 4,
    modes: ['duel', 'brawl'],
  },
  {
    level: duel2,
    name: 'Twin Spires',
    size: 'Medium',
    mood: 'Sunset',
    blurb: 'Terraces, a bridge between two spires and sniper nests in the corners.',
    brawlBots: 5,
    modes: ['duel', 'brawl'],
  },
  {
    level: duel3,
    name: 'Sky Crown',
    size: 'Large',
    mood: 'Dusk',
    blurb: 'Five islands, a floating crown in the middle. Recoil-jump the gaps.',
    brawlBots: 6,
    modes: ['duel', 'brawl'],
  },
  {
    level: foundry,
    name: 'Foundry',
    size: 'Huge',
    mood: 'Haze',
    blurb: 'Two factory halls, a container yard and a bridge between the roofs. Made for Brawl.',
    brawlBots: 8,
    tdmTeamSize: 5,
    modes: ['duel', 'brawl', 'tdm'],
  },
  {
    level: freighter,
    name: 'Freighter',
    size: 'Huge',
    mood: 'Dusk',
    blurb:
      'A freighter across the middle of the dock. Through the hold or over the deck, past the dry dock or through the rail yard.',
    brawlBots: 10,
    tdmTeamSize: 6,
    modes: ['duel', 'brawl', 'tdm'],
  },
  {
    level: hollowFarm,
    name: 'Hollow Farm',
    size: 'Huge',
    mood: 'Morning',
    blurb: 'A compact farm around a two-level barn, a walled garden and a silo court.',
    brawlBots: 9,
    tdmTeamSize: 5,
    modes: ['duel', 'brawl', 'tdm'],
  },
  {
    level: skylineHotel,
    name: 'Skyline Hotel',
    size: 'Huge',
    mood: 'Golden hour',
    blurb:
      'Two floors around an atrium above the clouds, jump pads and a bridge between them. Terraces with open edges. Mind the drop.',
    brawlBots: 10,
    tdmTeamSize: 5,
    modes: ['duel', 'brawl', 'tdm'],
  },
];

/**
 * The Battle Royale island (v4 M34) as a menu entry. Not one of `ARENAS`: the menu warms
 * and bakes every arena behind it, and the island is far too big for that. Its level is
 * built only when asked for.
 */
export const ROYALE_INFO: ArenaInfo = {
  get level(): LevelDef {
    return royale();
  },
  name: 'Halcyon Isle',
  size: 'Huge',
  mood: 'Noon',
  blurb:
    'An island of 21 places: a town, a port, a castle in the snow, a pyramid in the dunes. Jump from the sky island, find guns, outlast the zone.',
  brawlBots: 30,
  modes: [],
};

/** The arenas made for `mode`. */
export function arenasFor(mode: ArenaMode): ArenaInfo[] {
  return ARENAS.filter((a) => a.modes.includes(mode));
}

/** Bots in a Brawl on `levelId` (6 on a level without menu facts). */
export function brawlBotsFor(levelId: string): number {
  return ARENAS.find((a) => a.level.id === levelId)?.brawlBots ?? 6;
}

export function tdmTeamSizeFor(levelId: string): number {
  return ARENAS.find((a) => a.level.id === levelId)?.tdmTeamSize ?? 4;
}

/** Width x depth of a level's floors in meters (for the menu). */
export function footprint(level: LevelDef): [number, number] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of level.boxes) {
    if (b.material !== 'floor') continue;
    minX = Math.min(minX, b.min.x);
    maxX = Math.max(maxX, b.max.x);
    minZ = Math.min(minZ, b.min.z);
    maxZ = Math.max(maxZ, b.max.z);
  }
  return [Math.round(maxX - minX), Math.round(maxZ - minZ)];
}
